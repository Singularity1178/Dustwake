// The golem's attack: a punch at the cursor, chained between its arms. It is not a Task (a task holds the body still):
// the swing is its own small state on the actor, so the golem walks while it punches. Plain data, so a punch saved
// mid-swing lands after loading. Numbers are content/combat.ts: PUNCH. Pure sim.
import { PUNCH } from "../content/combat";
import { FLAGS } from "../content/flags";
import { capable } from "../content/actors";
import { actorHasFlag, areaOf, emit, type Actor, type World } from "../world/world";
import { strike } from "./tasks";

export interface Punch {
  /** Seconds since this punch began. */
  t: number;
  /** Which arm: 0 the sound stone arm (first in the chain), 1 the iron arm (second). */
  arm: 0 | 1;
  /** Aim, a unit vector fixed when the punch begins. */
  ax: number; ay: number;
  /** The fist has arrived and the blow has been applied. */
  fired: boolean;
  /** How far the arms were up in guard (0 hanging .. 1 raised) when this punch began, so they come up from there. Absent: fully up. */
  from?: number;
  /** A click taken while this punch was still recovering: the aim of the punch that follows it. */
  next?: { ax: number; ay: number };
}

type Facing = Actor["facing"];

export interface Aim { x: number; y: number }

const EPS = 1e-6;
const FACE: Record<Facing, Aim> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

function unit(a: Actor, aim?: Aim) {
  const v = aim && Math.hypot(aim.x, aim.y) > EPS ? aim : FACE[a.facing], m = Math.hypot(v.x, v.y);
  return { ax: v.x / m, ay: v.y / m };
}
const facingOf = (ax: number, ay: number): Facing => (Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? "right" : "left") : ay > 0 ? "down" : "up");

/** Seconds from the start of one punch to the start of the next: a beat per arm, and a missing arm's beat is waited out. */
export const punchCooldown = (a: Actor) => PUNCH.beat * (actorHasFlag(a, FLAGS.golemArm) ? 1 : 2);

const smooth = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

/**
 * How far the arms are up in guard now, 0 hanging .. 1 raised, for the art. Both arms rest in the same guard between and
 * after swings (the fist at its drawn-back start), so passing the punch from one arm to the other, or waiting out a
 * missing arm's beat, never moves either of them; they only come up when a punch opens from rest and go down when the
 * chain runs out.
 */
export function punchGuard(a: Actor): number {
  const p = a.punch;
  if (!p) return 0;
  const from = p.from ?? 1;
  const up = from + (1 - from) * smooth(p.t / PUNCH.raise);
  const down = smooth((punchCooldown(a) + PUNCH.chain - p.t) / PUNCH.lower);
  return Math.min(up, down);
}

/** Where the fist of a punch aimed (ax, ay) lands, on the ground plane. */
export const punchPoint = (a: Actor, ax: number, ay: number) => ({ x: a.x + ax * PUNCH.reachX, y: a.y - 3 + ay * PUNCH.reachY });

function begin(w: World, a: Actor, dir: { ax: number; ay: number }) {
  const p = a.punch;
  // the second arm follows a first punch that is still fresh; anything else opens the chain again
  const arm: 0 | 1 = actorHasFlag(a, FLAGS.golemArm) && p?.arm === 0 && p.t < punchCooldown(a) + PUNCH.chain ? 1 : 0;
  a.punch = { t: 0, arm, ...dir, fired: false, from: punchGuard(a) };
  a.facing = facingOf(dir.ax, dir.ay);
  emit(w, { t: "punchSwing", actor: a.id, arm });
}

/** A click. Punches now if the golem is ready, else is remembered for the moment it is (the latest click's aim wins). */
export function requestPunch(w: World, a: Actor, aim?: Aim) {
  if (a.task || !capable(a, "attack")) return;
  const dir = unit(a, aim), p = a.punch;
  if (p && p.t + EPS < punchCooldown(a)) p.next = dir;
  else begin(w, a, dir);
}

/**
 * The button still down: throws the next punch the moment the golem is ready, and re-aims one a click has queued. It
 * queues nothing of its own, so letting go stops the attack with the punch already in the air.
 */
export function holdPunch(w: World, a: Actor, aim: Aim) {
  if (a.task || !capable(a, "attack")) return;
  const p = a.punch;
  if (!p || p.t + EPS >= punchCooldown(a)) begin(w, a, unit(a, aim));
  else if (p.next) p.next = unit(a, aim);
}

/** Advance the punch in progress. Call after locomotion, so the swing keeps the golem facing its aim while it walks. */
export function tickPunch(w: World, a: Actor, dt: number) {
  const p = a.punch;
  if (!p) return;
  if (a.task) { delete a.punch; return; } // other work has taken the body
  p.t += dt;
  if (p.t < punchCooldown(a)) a.facing = facingOf(p.ax, p.ay); // held through a missing arm's beat too, so kiting never flips the golem round
  if (!p.fired && p.t + EPS >= PUNCH.hit) {
    p.fired = true;
    const at = punchPoint(a, p.ax, p.ay);
    strike(w, a, areaOf(w, a), at, PUNCH.radius, (hit) => emit(w, { t: "punch", actor: a.id, x: at.x, y: at.y, hit }));
    if (a.punch !== p) return;
  }
  const cd = punchCooldown(a);
  if (p.next && p.t + EPS >= cd) begin(w, a, p.next);
  else if (p.t >= cd + PUNCH.chain) delete a.punch;
}
