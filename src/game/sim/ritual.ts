// The translocation circle in the halls. Three things make it work, in any order: the aether core in its middle, the gap
// in its carvings cut, and mana. It is a user on the mana works like any other (content/mana.ts: runesite), and it works
// while it gets ALL it draws, and only while it does. Short of that it glows with what it gets (`runePower`), core or no
// core. No DOM.
import { RUNE_NODES } from "../content/runes";
import { FLAGS } from "../content/flags";
import { CORE_SLOT, type Task } from "../content/tasks";
import { clearFlag, emit, hasFlag, setFlag, type Actor, type World } from "../world/world";
import type { Area } from "../world/area";
import { faceTo } from "./tasks";
import { manaShare } from "./mana";

/** How much of the mana it draws the circle of an area is getting, 0..1. */
export const runePower = (area: Area) => (area.ritual ? manaShare(area, RUNE_NODES.dungeon.prop) : 0);
/** (Two halves come to a whole, however the sum was made.) */
export const runePowered = (area: Area) => runePower(area) > 1 - 1e-6;

/** Light the circle, or let it go out, as what it needs is there or not. Every tick (sim/step.ts), and after an area is caught up with. */
export function checkRune(w: World, area: Area) {
  const r = area.ritual;
  if (!r) return;
  const on = r.core && r.carved && runePowered(area);
  if (on === r.active) return;
  area.updateRitual({ active: on, actT: 0 });
  // The circle is this area's node in the rune network: the node is lit while the circle is.
  if (on) setFlag(w, RUNE_NODES.dungeon.flag); else clearFlag(w, RUNE_NODES.dungeon.flag);
  emit(w, { t: on ? "runeActivated" : "runeDeactivated" });
}

/**
 * Is the aether core home in the socket at the middle of the circle (not floating over it)? It goes in as the first
 * jump opens and never comes out. (A world that crossed before there was a socket to sit in counts too.)
 */
export const coreSeated = (w: World, area: Area) => !!area.ritual?.core && (!!area.ritual.seated || hasFlag(w, FLAGS.tutorialDone));

/** Where the golem stands while the core goes in: where it was, pushed straight out from the middle if it was too near (south, if it was dead on it). */
export function slotStand(c: { x: number; y: number }, from: { x: number; y: number }) {
  const dx = from.x - c.x, dy = from.y - c.y, d = Math.hypot(dx, dy), R = CORE_SLOT.standR;
  if (d >= R) return { x: from.x, y: from.y };
  return d < 4 ? { x: c.x, y: c.y + R } : { x: c.x + (dx / d) * R, y: c.y + (dy / d) * R };
}

/** Is the golem on its feet and moving at this point of the opening (for its walk cycle)? */
export function slotWalking(c: { x: number; y: number }, task: Task): boolean {
  const S = CORE_SLOT, from = task.from;
  if (!task.lead || !from) return false;
  if (task.t >= S.walk && task.t < S.arrive) return true;
  const stand = slotStand(c, from);
  return task.t < S.back && Math.hypot(stand.x - from.x, stand.y - from.y) > 2;
}

/**
 * One step of the first jump's opening (content/tasks.ts: CORE_SLOT): the golem stands off the middle and watches the
 * core go into the socket, then steps up onto it, which is where every traveller leaves from and arrives.
 */
export function stepCoreSlot(w: World, a: Actor, area: Area, task: Task, dt: number) {
  const r = area.ritual;
  if (!r || task.target?.propId !== RUNE_NODES.dungeon.prop) return;
  const S = CORE_SLOT, c = area.ritualPos, t = Math.min(task.t, S.lead);
  const from = (task.from ??= { x: a.x, y: a.y });
  const stand = slotStand(c, from), base = { x: c.x + RUNE_NODES.dungeon.arrive.dx, y: c.y + RUNE_NODES.dungeon.arrive.dy };
  const ease = (x: number) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
  const [p, q, k] = t < S.walk ? [from, stand, ease(t / S.back)] : [stand, base, ease((t - S.walk) / (S.arrive - S.walk))];
  a.x = p.x + (q.x - p.x) * k;
  a.y = p.y + (q.y - p.y) * k;
  a.vx = 0; a.vy = 0;
  if (t < S.arrive) faceTo(a, c.x, c.y);
  else a.facing = "down";
  // a footfall every third of a second on the way up
  const stride = (at: number) => Math.floor((Math.min(at, S.arrive) - S.walk) / 0.34);
  if (task.t >= S.walk && task.t - dt < S.arrive && stride(task.t) > stride(task.t - dt)) emit(w, { t: "step", actor: a.id, heavy: stride(task.t) % 2 === 0 });
  if (!r.core) return;
  if (task.t >= S.lift && task.t - dt < S.lift && !r.seated) emit(w, { t: "coreStirred", x: c.x, y: c.y });
  if (task.t >= S.seat && !r.seated) {
    area.updateRitual({ seated: true });
    emit(w, { t: "coreSeated", x: c.x, y: c.y });
  }
}
