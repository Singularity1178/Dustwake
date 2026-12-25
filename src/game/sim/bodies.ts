// Bodies in each other's way (sim): the golem and NPCs, and NPCs and each other. No DOM, no Math.random, nothing saved.
// content/bodies.ts says how big and how heavy each is; nothing here knows a guard from a deer.
//
//   the player   is stopped by a body as by a wall (sim/step.ts: move asks `inWay`), unless it is at a run and the
//                other is lighter than it: then it goes through, slower, and they are knocked aside.
//   NPCs         are kept apart after everyone has moved (`tickBodies`): two that overlap are pushed off each other, the
//                lighter further, so a street or a pack of guards never stands stacked in one spot.
//
// This is apart from sim/collision.ts, whose boxes are what walks are PLANNED round and things are set down clear of
// (props, workers, the Guardian). People move, so nobody plans round them: they are met, and got past.
//
// Nobody can be walled in by somebody else's body. Walked at, a person steps aside (sim/folk.ts: makeWay); one who has
// nowhere to step to is squeezed past after a moment; and whoever ends up overlapping can always walk out of it.
// Whoever is after the golem gives no way at all.
import { BODIES_RULES as R, BUILDS, BUILD_BY_ARCHETYPE, BUILD_BY_DEFINITION, type Build } from "../content/bodies";
import { actorsIn } from "../world/presence";
import { getArea, player, type Actor, type World } from "../world/world";
import { golemDead } from "./combat";
import { SEATED, folkPresent } from "./folk";
import { lodTier } from "./lod";
import { navGrid } from "./navigation";
import { keeperPresent } from "./shops";
import { animalAlive } from "./wildlife";

export const buildOf = (a: Actor): Build => BUILDS[BUILD_BY_ARCHETYPE[a.person?.archetype ?? ""] ?? BUILD_BY_DEFINITION[a.definition] ?? "person"];

/** Is there a body there to walk into: about, alive, and on their feet or in a chair (not in bed, nor behind a door)? */
export const bodied = (a: Actor): boolean =>
  folkPresent(a) && keeperPresent(a) && (!a.animal || animalAlive(a)) && a.life?.pose !== "lie";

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

export interface InWay {
  /** Can `mover` stand at (x, y), as far as other bodies go? (Getting further out of one it already overlaps is always allowed.) */
  free(x: number, y: number): boolean;
  /** The body that stopped it last, if any. */
  hit(): Actor | null;
  /** At a run, and going through somebody. */
  barging: boolean;
}

/** The bodies in the way of the player's next step. `run`: it is sprinting. */
export function inWay(w: World, mover: Actor, run: boolean): InWay {
  const M = memoryOf(w), near: Actor[] = [];
  let barging = false, last: Actor | null = null;
  for (const id of M.past) { const b = w.actors.find((x) => x.id === id); if (!b || b.area !== mover.area || hostile(w, b) || apart(mover, b) > 1.15) M.past.delete(id); }
  for (const b of actorsIn(w, mover.area)) {
    // (kinds with a box of their own are stopped at that: sim/collision.ts)
    if (b === mover || b.area !== mover.area || b.kind === "npc" || b.kind === "worker" || Math.abs(b.x - mover.x) > 28 || Math.abs(b.y - mover.y) > 24 || !bodied(b)) continue;
    if (run && outweighs(mover, b)) { if (touching(mover, b)) barging = true; continue; }
    if (!M.past.has(b.id)) near.push(b);
  }
  return {
    barging,
    free(x, y) {
      for (const b of near) {
        const d = apart(mover, b, x, y);
        if (d < 1 && d < apart(mover, b) - 1e-6) { last = b; return false; }
      }
      return true;
    },
    hit: () => last,
  };
}

/** The golem walked on into `b`, going (ix, iy). Kept up, they are asked to move, and then squeezed past. */
export function pressOn(w: World, b: Actor, ix: number, iy: number, dt: number) {
  const M = memoryOf(w), p = M.press, on = p?.id === b.id && w.time - p.at < 0.2;
  M.press = { id: b.id, t: (on ? p.t : 0) + dt, at: w.time, dx: ix, dy: iy };
  if (M.press.t >= R.squeeze && !hostile(w, b)) { M.past.add(b.id); M.press = null; }
}
/** Is the golem leaning on `a`, meaning to get by? Which way it is going, if so. */
export function pressedBy(w: World, a: Actor): { dx: number; dy: number } | null {
  const p = memories.get(w)?.press;
  return p && p.id === a.id && p.t >= R.ask && w.time - p.at < 0.2 ? p : null;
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

/** Keep bodies off each other (stepWorld calls this once everyone has moved): those near enough to the player to be seen. */
export function tickBodies(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  const M = memoryOf(w), list = actorsIn(w, pl.area).filter((a) => a.area === pl.area && bodied(a) && (a !== pl || !golemDead(a)) && (!w.lod || lodTier(w, a, pl) === "active"));
  const cells = new Map<number, number[]>(), S = 24, key = (x: number, y: number) => Math.floor(x / S) * 100003 + Math.floor(y / S);
  list.forEach((a, i) => { const k = key(a.x, a.y), c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); });
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) for (const j of cells.get(key(a.x + gx * S, a.y + gy * S)) ?? []) if (j > i) part(w, M, a, list[j], pl, dt);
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
