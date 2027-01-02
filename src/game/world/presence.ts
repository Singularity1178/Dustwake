// Who is where, as lists built once per tick (pure; no DOM).
//
// `World.actors` is one flat array. With a few dozen actors every system could
// afford to walk all of it for every question ("whose bodies block this step",
// "who else is in this street"); with hundreds of residents across many
// settlements that is quadratic. These lists are derived once per tick (and
// again whenever someone changes area, or an actor is added) and shared:
//
//   solidActors(w)   the bodies that block movement (golems, workers, NPCs);
//                    townsfolk, keepers, labour golems, animals and wagons are soft and never in it.
//   actorsIn(w, id)  everyone in an area, in `World.actors` order.
//
// The lists are caches, never state: nothing is saved, and the order within
// each is the order of `World.actors`, so results are the same as walking the
// whole array.
import type { Actor, World } from "./world";

interface Cache { actors: Actor[]; time: number; n: number; epoch: number; solid: Actor[]; byArea: Map<string, Actor[]> }
const caches = new WeakMap<World, Cache>();
const EMPTY: readonly Actor[] = [];
let epoch = 0;

/** Someone changed area by a way the lists cannot see for themselves (call after setting `actor.area`). */
export const presenceChanged = () => { epoch++; };

function cacheOf(w: World): Cache {
  let c = caches.get(w);
  if (c && c.actors === w.actors && c.time === w.time && c.n === w.actors.length && c.epoch === epoch) return c;
  const solid: Actor[] = [], byArea = new Map<string, Actor[]>();
  let last = "", mine: Actor[] | undefined;
  for (const a of w.actors) {
    if (a.kind !== "folk" && a.kind !== "keeper" && a.kind !== "hauler" && a.kind !== "slime" && a.kind !== "wildlife" && a.kind !== "skeleton" && a.kind !== "beast" && a.kind !== "rig") solid.push(a);
    // (most stand in the same area as the one before)
    if (a.area !== last || !mine) { last = a.area; mine = byArea.get(last); if (!mine) byArea.set(last, (mine = [])); }
    mine.push(a);
  }
  c = { actors: w.actors, time: w.time, n: w.actors.length, epoch, solid, byArea };
  caches.set(w, c);
  return c;
}

/** Actors with a body that blocks (sim/collision.ts: actorBox), in every area. Callers filter by area. */
export const solidActors = (w: World): readonly Actor[] => cacheOf(w).solid;
/** The actors in an area. Always re-check `actor.area` when it matters: someone may have left since the list was made. */
export const actorsIn = (w: World, area: string): readonly Actor[] => cacheOf(w).byArea.get(area) ?? EMPTY;

// ---------------------------------------------------------------- who is what
//
// What somebody IS (a keeper, a goblin, a slime) is settled when they are made, so the list of each sort is kept for
// as long as the same actors are there, and a system that ticks one sort never walks the rest of the world to find it.
// (One sort does change: a shopkeeper is a keeper at the counter and one of the townsfolk away from it. sim/shops.ts says
// so when it happens: `sortsChanged`.)
interface Kept { n: number; first: Actor | undefined; last: Actor | undefined }
const keptFor = (k: Kept, src: Actor[]) => k.n === src.length && k.first === src[0] && k.last === src[src.length - 1];
const keep = (src: Actor[]): Kept => ({ n: src.length, first: src[0], last: src[src.length - 1] });

const sorts = new WeakMap<Actor[], { kept: Kept; lists: Map<(a: Actor) => boolean, Actor[]> }>();
/** Somebody is of another sort than they were: the lists of each are made afresh. */
export const sortsChanged = (w: World) => { sorts.delete(w.actors); };
/**
 * Everyone `is` holds for, in every area, in `World.actors` order. `is` must be one function kept by the caller (the
 * list goes by it), and ask only what never changes about somebody: not where they are or what they are doing.
 */
export function actorsWho(w: World, is: (a: Actor) => boolean): readonly Actor[] {
  let c = sorts.get(w.actors);
  if (!c || !keptFor(c.kept, w.actors)) sorts.set(w.actors, (c = { kept: keep(w.actors), lists: new Map() }));
  let list = c.lists.get(is);
  if (!list) c.lists.set(is, (list = w.actors.filter(is)));
  return list;
}

const names = new WeakMap<Actor[], { kept: Kept; byId: Map<string, Actor> }>();
/** The actor with this id (the first, if it could be two). */
export function actorNamed(w: World, id: string): Actor | undefined {
  const src = w.actors;
  let c = names.get(src);
  if (!c || !keptFor(c.kept, src)) {
    // (people are made one at a time, and asked after in between: those new at the end are added to what is known)
    const grown = !!c && c.kept.n > 0 && src.length > c.kept.n && src[0] === c.kept.first && src[c.kept.n - 1] === c.kept.last;
    const byId = grown ? c!.byId : new Map<string, Actor>();
    for (let i = grown ? c!.kept.n : 0; i < src.length; i++) if (!byId.has(src[i].id)) byId.set(src[i].id, src[i]);
    names.set(src, (c = { kept: keep(src), byId }));
  }
  return c.byId.get(id);
}

// ---------------------------------------------------------------- who is beside whom
//
//   actorsNear(w, id, x, y, r)   everyone in an area within r of a point, in `World.actors` order.
//
// Asked by everybody in a street of everybody in it, that is the square of the crowd. While the townsfolk are being
// stepped (sim/folk.ts: tickFolk) the player's area is therefore kept as a grid of NEAR_CELL cells, and only the cells
// round the point are looked in. `openNear` / `closeNear` bracket that time, and in it whoever moves is reported
// (`movedFrom`; `nearLost` for anybody set down somewhere else). Outside it, and for any other area, the whole list is
// walked: the answer is the same, only slower. docs/sim/lod.md.
const NEAR_CELL = 48;
/** Added to the distance looked in (never to the answer): somebody may be moved a hair by another's turn and not say so. */
const NEAR_SLACK = 4;
const near = {
  w: null as World | null, area: "",
  /** The lists the grid was made from; null: make it afresh when next asked. */
  from: null as Cache | null, list: EMPTY,
  /** By bucket, the first index into `list` (-1: none); by index, the next in its bucket, and its cell. */
  mask: 0, head: new Int32Array(0), next: new Int32Array(0), cx: new Int32Array(0), cy: new Int32Array(0),
};
const cellOf = (v: number) => Math.floor(v / NEAR_CELL);
const bucketOf = (cx: number, cy: number) => (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & near.mask;

/** From here to `closeNear`, `actorsNear` is quick in `area`, and everybody who moves there has to be reported. */
export function openNear(w: World, area: string) { near.w = w; near.area = area; near.from = null; }
export function closeNear() { near.w = null; near.from = null; near.list = EMPTY; }
/** Somebody was put down somewhere else by a way `movedFrom` will not hear of: the grid is made afresh. */
export const nearLost = () => { near.from = null; };

function link(i: number, a: Actor) {
  const x = near.cx[i] = cellOf(a.x), y = near.cy[i] = cellOf(a.y), b = bucketOf(x, y);
  near.next[i] = near.head[b]; near.head[b] = i;
}

function makeNear(c: Cache) {
  const list = c.byArea.get(near.area) ?? EMPTY;
  near.from = c; near.list = list;
  let size = 64;
  while (size < list.length * 2) size *= 2;
  if (near.head.length < size) near.head = new Int32Array(size);
  if (near.next.length < list.length) { near.next = new Int32Array(size); near.cx = new Int32Array(size); near.cy = new Int32Array(size); }
  near.mask = near.head.length - 1;
  near.head.fill(-1);
  for (let i = 0; i < list.length; i++) link(i, list[i]);
}

/** `a` has moved, from (x, y) to where it now is. */
export function movedFrom(w: World, a: Actor, x: number, y: number) {
  if (near.w !== w || !near.from || a.area !== near.area) return;
  const cx = cellOf(x), cy = cellOf(y);
  if (cx === cellOf(a.x) && cy === cellOf(a.y)) return;
  const b = bucketOf(cx, cy);
  for (let i = near.head[b], was = -1; i >= 0; was = i, i = near.next[i]) {
    if (near.list[i] !== a) continue;
    if (was < 0) near.head[b] = near.next[i]; else near.next[was] = near.next[i];
    link(i, a);
    return;
  }
  near.from = null; // (not where it said it was)
}

/** Everyone in `area` no further than `r` from (x, y), in `World.actors` order; whoever is asking is among them. */
export function actorsNear(w: World, area: string, x: number, y: number, r: number): readonly Actor[] {
  if (near.w !== w || near.area !== area) return actorsIn(w, area).filter((a) => a.area === area && Math.hypot(a.x - x, a.y - y) <= r);
  const c = cacheOf(w);
  if (near.from !== c) makeNear(c);
  const { list, head, next } = near, R = r + NEAR_SLACK;
  const x0 = cellOf(x - R), x1 = cellOf(x + R), y0 = cellOf(y - R), y1 = cellOf(y + R);
  let found: number[] | null = null;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    for (let i = head[bucketOf(cx, cy)]; i >= 0; i = next[i]) {
      if (near.cx[i] !== cx || near.cy[i] !== cy) continue; // (another cell's, in the same bucket)
      const a = list[i], dx = a.x - x, dy = a.y - y;
      if (dx > r || dx < -r || dy > r || dy < -r) continue;
      if (a.area === area && Math.hypot(dx, dy) <= r) (found ??= []).push(i);
    }
  }
  if (!found) return EMPTY;
  if (found.length > 1) found.sort((i, j) => i - j);
  return found.map((i) => list[i]);
}
