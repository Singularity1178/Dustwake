// Bodies in each other's way (sim): the golem and NPCs, and NPCs and each other. No DOM, no Math.random, nothing saved.
// content/bodies.ts says how big and how heavy each is; nothing here knows a guard from a deer.
//
//   the player   walking into a body pushes it along (sim/step.ts: move calls `leanOn`), slowly, both at one pace.
//                What cannot be pushed stops it as a wall does (`inWay`). At a run it goes through whoever is
//                lighter than it, slower, and they are knocked aside.
//   NPCs         are kept apart after everyone has moved (`tickBodies`): two that overlap are pushed off each other, the
//                lighter further, so a street or a pack of guards never stands stacked in one spot.
//
// This is apart from sim/collision.ts, whose boxes are what walks are PLANNED round and things are set down clear of
// (props, workers, the Guardian). People move, so nobody plans round them: they are met, and got past. A powered
// worker is planned round by NPCs like any box, but the golem meets it as it meets a person.
//
// Nobody can be walled in by somebody else's body. People step out of the golem's way of their own accord if they can
// (sim/folk.ts: makeWay); somebody who cannot be pushed on (a wall behind them) slides off to the side, or is squeezed
// past after a moment; and whoever ends up overlapping can always walk out of it. Whoever is after the golem gives no
// way, though the golem can still shove them a little.
import { BODIES_RULES as R, BUILDS, BUILD_BY_ARCHETYPE, BUILD_BY_DEFINITION, type Build } from "../content/bodies";
import { actorDef, capable } from "../content/actors";
import { actorsIn } from "../world/presence";
import { getArea, player, type Actor, type World } from "../world/world";
import { powered } from "./actorStats";
import { actorBoxes, boxFree } from "./collision";
import { golemDead } from "./combat";
import { SEATED, folkPresent } from "./folk";
import { lodTier } from "./lod";
import { navGrid } from "./navigation";
import { keeperPresent } from "./shops";
import { animalAlive } from "./wildlife";

export const buildOf = (a: Actor): Build => BUILDS[BUILD_BY_ARCHETYPE[a.person?.archetype ?? ""] ?? BUILD_BY_DEFINITION[a.definition] ?? "person"];

/** Is there a body there to walk into: about, alive, and on their feet or in a chair (not in bed, nor behind a door, nor up on a horse that is there itself)? */
export const bodied = (a: Actor): boolean =>
  folkPresent(a) && !a.riding && keeperPresent(a) && (!a.animal || animalAlive(a)) && a.life?.pose !== "lie";

/** In a fight on their feet: one of the watch (sim/folk.ts) or a goblin (sim/goblins.ts). */
const brawling = (a: Actor): boolean => !!a.life?.fight || !!a.life?.raid;
/** Has it in for the golem, and is after it now. */
export const hostile = (w: World, a: Actor): boolean => brawling(a) || (!!a.skeleton && a.skeleton.target === w.playerId);

/** Would `mover`, at a run, go through `other`? */
export const outweighs = (mover: Actor, other: Actor) => buildOf(mover).heft > buildOf(other).heft;

/** How far apart two bodies are, 1 being touching. */
const apart = (a: Actor, b: Actor, x = a.x, y = a.y) => {
  const A = buildOf(a), B = buildOf(b);
  return Math.hypot((b.x - x) / (A.rx + B.rx), (b.y - y) / (A.ry + B.ry));
};
export const touching = (a: Actor, b: Actor) => apart(a, b) < 1;

// ---------------------------------------------------------------- the golem among them
interface Press { id: string; t: number; at: number; dx: number; dy: number }
interface Contact { t: number; at: number }
/** What is remembered from tick to tick: who the golem is leaning on, who it is squeezing past, and which two NPCs are in a jam. */
interface Memory { press: Press | null; past: Set<string>; jams: Map<string, Contact> }
const memories = new WeakMap<World, Memory>();
const memoryOf = (w: World) => { let m = memories.get(w); if (!m) memories.set(w, (m = { press: null, past: new Set(), jams: new Map() })); return m; };

/** A powered worker: met and pushed like anybody else. A dormant one stands where it stands, as solid as a chest. */
export const yieldingWorker = (a: Actor): boolean => capable(a, "worker") && powered(a);

/**
 * Can the golem push `a` along? Not out of a seat or a bed, from behind a counter, off a stand it has sunk onto, or
 * away from work it is in the middle of: those keep their place, and are squeezed past. Nor somebody's horse or wagon.
 */
function pushable(a: Actor): boolean {
  const L = a.life;
  return !a.keeper && !a.task && !a.beast && !a.rig && !(L && (L.on || SEATED.has(L.pose))) && a.hauler?.state !== "parked" && a.animal?.state !== "rest";
}
/** How fast `a` is pushed (px/s). */
const leanRate = (w: World, a: Actor) => (hostile(w, a) ? R.leanHostile[buildOf(a).heft] : R.lean);

export interface InWay {
  /** Can `mover` stand at (x, y), as far as other bodies go? (Getting further out of one it already overlaps is always allowed.) */
  free(x: number, y: number): boolean;
  /** The body that stopped it, if any: the first, which is the one in its straight way and not one a corner nudge felt for. */
  hit(): Actor | null;
  /** At a run, and going through somebody. */
  barging: boolean;
  /** Those that can stop it this step (`leanOn` takes out whoever it pushes), and everybody near enough to be pushed into. */
  near: Actor[]; about: Actor[];
}

/** The bodies in the way of the player's next step. `run`: it is sprinting. */
export function inWay(w: World, mover: Actor, run: boolean): InWay {
  const M = memoryOf(w), near: Actor[] = [], about: Actor[] = [];
  let barging = false, last: Actor | null = null;
  for (const id of M.past) { const b = w.actors.find((x) => x.id === id); if (!b || b.area !== mover.area || hostile(w, b) || apart(mover, b) > 1.15) M.past.delete(id); }
  for (const b of actorsIn(w, mover.area)) {
    // (the Guardian and a dormant golem are stopped at their boxes: sim/collision.ts)
    if (b === mover || b.area !== mover.area || (b.kind === "npc" && !yieldingWorker(b)) || Math.abs(b.x - mover.x) > 48 || Math.abs(b.y - mover.y) > 40 || !bodied(b)) continue;
    about.push(b);
    if (run && outweighs(mover, b)) { if (touching(mover, b)) barging = true; continue; }
    if (!M.past.has(b.id)) near.push(b);
  }
  return {
    barging, near, about,
    free(x, y) {
      for (const b of near) {
        const d = apart(mover, b, x, y);
        if (d < 1 && d < apart(mover, b) - 1e-6) { last ??= b; return false; }
      }
      return true;
    },
    hit: () => last,
  };
}

/** Would `a`, moved by (dx, dy), come up against `b`? */
const into = (a: Actor, b: Actor, dx: number, dy: number) => { const d = apart(a, b, a.x + dx, a.y + dy); return d < 1 && d < apart(a, b) - 1e-9; };

/** Has `a` ground to be moved on to, by (dx, dy)? Never into a wall, a prop, water or a solid body. */
function stands(w: World, a: Actor, dx: number, dy: number): boolean {
  const area = getArea(w, a.area), grid = navGrid(area, a);
  // (on a stool, or squeezed between things: not a place to be pushed about in)
  if (!grid.free(a.x, a.y)) return false;
  const x = a.x + dx, y = a.y + dy;
  return grid.free(x, y) && boxFree(area, x, y, actorBoxes(w, a.area, a.id, yieldingWorker), actorDef(a).body.box);
}

function shift(a: Actor, dx: number, dy: number) {
  a.x += dx; a.y += dy;
  // (a slime's hop is drawn from where it set off: pushed, it comes down where it is)
  if (a.slime?.state === "hop") { a.slime.state = "rest"; a.slime.t = 0; }
}

/**
 * The golem walks on into somebody, going (ix, iy): they are pushed along that way, and whoever they are pushed into,
 * and the golem goes at the pace of the push (its velocity is set to what they moved, so the two never part or
 * overlap). `free`: can the golem itself stand at (x, y), bodies aside. Where the push cannot go (a wall behind them,
 * somebody seated), one caught off centre or square against it slides off to the side, and otherwise the golem is
 * left to be stopped by them.
 */
export function leanOn(w: World, way: InWay, mover: Actor, ix: number, iy: number, dt: number, free: (x: number, y: number) => boolean) {
  const speed = Math.hypot(mover.vx, mover.vy);
  // (looks a little past the next step: one it has just been stopped against is still being leaned on)
  const probe = Math.max(speed * dt, 1.2), first = way.near.filter((b) => into(mover, b, ix * probe, iy * probe));
  if (!first.length) return;
  // one pushed into the next pushes that one too, and so on down the row
  const row = [...first];
  for (let i = 0; i < row.length; i++) for (const c of way.about) if (!row.includes(c) && way.near.includes(c) && into(row[i], c, ix * probe, iy * probe)) row.push(c);
  if (row.every(pushable)) {
    // the row goes at the pace of the one hardest to shift
    const step = Math.min(speed, ...row.map((b) => leanRate(w, b))) * dt;
    const rest = way.near.filter((b) => !row.includes(b));
    const clear = (x: number, y: number) => free(x, y) && rest.every((b) => !into(mover, b, x - mover.x, y - mover.y));
    const dx = clear(mover.x + ix * step, mover.y) ? ix * step : 0, dy = clear(mover.x + dx, mover.y + iy * step) ? iy * step : 0;
    // as it is going; failing that, along whichever side of a wall the row can be slid
    for (const [x, y] of [[dx, dy], [dx, 0], [0, dy]]) {
      if ((!x && !y) || !row.every((b) => stands(w, b, x, y))) continue;
      for (const b of row) shift(b, x, y);
      mover.vx = x / dt; mover.vy = y / dt;
      way.near.splice(0, way.near.length, ...rest);
      return;
    }
  }
  // no way on: aside, to the side of the golem's line they are on already (either, if square on it)
  for (const b of first) {
    if (!pushable(b)) continue;
    const off = (b.x - mover.x) * -iy + (b.y - mover.y) * ix, step = leanRate(w, b) * dt;
    for (const side of Math.abs(off) < 0.5 ? [1, -1] : [Math.sign(off)]) {
      const x = -iy * side * step, y = ix * side * step;
      if (apart(b, mover, b.x + x, b.y + y) < apart(b, mover) || way.about.some((c) => c !== b && into(b, c, x, y)) || !stands(w, b, x, y)) continue;
      shift(b, x, y);
      break;
    }
  }
}

/** The golem walked on into `b` and could not push them on, going (ix, iy). Kept up, they are asked to move, and then squeezed past. */
export function pressOn(w: World, b: Actor, ix: number, iy: number, dt: number) {
  const M = memoryOf(w), p = M.press, on = p?.id === b.id && w.time - p.at < 0.2;
  M.press = { id: b.id, t: (on ? p.t : 0) + dt, at: w.time, dx: ix, dy: iy };
  if (M.press.t >= R.squeeze && !hostile(w, b)) { M.past.add(b.id); M.press = null; }
}
const STAY = { dx: 0, dy: 0 };
/**
 * Is `a` asked to get out of the golem's way, and which way is it going? (Null: not asked, and they may still step
 * aside of their own accord.) Somebody on a post who can be pushed gives no way at all until pushing has got nowhere:
 * they are leaned off it and walk back, rather than hopping aside at a gate, which can be the far side of its wall.
 */
export function pressedBy(w: World, a: Actor): { dx: number; dy: number } | null {
  const p = memories.get(w)?.press;
  if (p && p.id === a.id && p.t >= R.ask && w.time - p.at < 0.2) return p;
  return a.life?.post && !player(w).sprinting && pushable(a) ? STAY : null;
}

// ---------------------------------------------------------------- everyone else
/** Will not be moved: sitting, behind a counter, manning a gate, or built that way. */
function planted(a: Actor): boolean {
  const L = a.life;
  return !!buildOf(a).planted || !!a.keeper || !!a.npc || !!a.task || !!(a.job && a.job.status !== "done") || (!!L && (!!L.on || SEATED.has(L.pose) || (!!L.post && L.state === "do" && !brawling(a))));
}
/** How much of the shove each of two takes. */
const give = (a: Actor) => (planted(a) ? 0 : 1 / buildOf(a).heft ** 2);

/** Move `a` by (dx, dy) if the ground allows it, else along whichever side of it does. */
function nudge(w: World, a: Actor, dx: number, dy: number) {
  const free = navGrid(getArea(w, a.area), a).free;
  // (on a stool, or squeezed between things: not a place to be pushed about in)
  if (!free(a.x, a.y)) return;
  for (const [x, y] of [[dx, dy], [dx, 0], [0, dy]]) {
    if ((!x && !y) || !free(a.x + x, a.y + y)) continue;
    a.x += x; a.y += y;
    // standing about: this will do as well as where they were. (A walker's way is planned afresh if the push has spoilt it: sim/folk.ts: walk)
    const L = a.life;
    if (L?.goal && L.state === "do" && !L.post && !a.reaction && !brawling(a)) { L.goal.x += x; L.goal.y += y; }
    return;
  }
}

/** No two bodies touch from further apart than this, whatever they are. */
const WIDE = 2 * Math.max(...Object.values(BUILDS).map((b) => b.rx)), TALL = 2 * Math.max(...Object.values(BUILDS).map((b) => b.ry));

/** Keep bodies off each other (stepWorld calls this once everyone has moved): those near enough to the player to be seen. */
export function tickBodies(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  const M = memoryOf(w), list = actorsIn(w, pl.area).filter((a) => a.area === pl.area && (!w.lod || lodTier(w, a, pl) === "active") && bodied(a) && (a !== pl || !golemDead(a)));
  const cells = new Map<number, number[]>(), S = Math.max(24, WIDE), key = (x: number, y: number) => Math.floor(x / S) * 100003 + Math.floor(y / S);
  list.forEach((a, i) => { const k = key(a.x, a.y), c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); });
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) for (const j of cells.get(key(a.x + gx * S, a.y + gy * S)) ?? []) {
      if (j <= i) continue;
      const b = list[j];
      if (Math.abs(b.x - a.x) < WIDE && Math.abs(b.y - a.y) < TALL) part(w, M, a, b, pl, dt);
    }
  }
  for (const [k, c] of M.jams) if (w.time - c.at > 0.5) M.jams.delete(k);
}

function part(w: World, M: Memory, a: Actor, b: Actor, pl: Actor, dt: number) {
  const d = apart(a, b);
  if (d >= 1) return;
  const golem = a === pl || b === pl, other = a === pl ? b : a;
  if (golem && M.past.has(other.id)) return;
  // the golem is not pushed about; and neither can be: they stay as they are
  const ga = a === pl ? 0 : give(a), gb = b === pl ? 0 : give(b);
  if (!ga && !gb) return;
  const id = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
  // (the golem standing where somebody means to walk is got past like anybody else: it cannot shut them in by being there)
  if (golem ? other.moving && !hostile(w, other) : (a.moving || b.moving) && !(brawling(a) && brawling(b))) {
    const c = M.jams.get(id) ?? { t: 0, at: w.time };
    c.t += dt; c.at = w.time; M.jams.set(id, c);
    if (c.t > R.jam) return; // (edging past each other)
  }
  const A = buildOf(a), B = buildOf(b), rx = A.rx + B.rx, ry = A.ry + B.ry;
  // straight apart, as the ground is seen; exactly on top of each other, to either side
  let ux = b.x - a.x, uy = b.y - a.y;
  if (Math.hypot(ux, uy) < 0.01) { ux = a.id < b.id ? 1 : -1; uy = 0; }
  const m = Math.hypot(ux, uy); ux /= m; uy /= m;
  const gap = (1 - d) / Math.hypot(ux / rx, uy / ry); // px still to go, that way
  const quick = golem && pl.sprinting ? R.shove : R.push, move = Math.min(gap + 0.05, quick * dt);
  for (const [who, share, k] of [[a, ga, -1], [b, gb, 1]] as const) {
    if (!share) continue;
    const s = share / (ga + gb) * move;
    let x = ux * k * s, y = uy * k * s;
    // walking into somebody turns them to the side they are on already, so two who meet go round each other
    if (who.moving) {
      const side = who.vx * -y + who.vy * x >= 0 ? 1 : -1;
      const sx = -y * side * R.slip, sy = x * side * R.slip;
      x += sx; y += sy;
    }
    nudge(w, who, x, y);
  }
}
