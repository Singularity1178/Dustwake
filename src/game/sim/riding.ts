// Riding and driving (sim): who is on the back of a beast, or on the bench of a wagon. No DOM.
//
// Rider and mount are two actors with a sprite each (docs/sim/riding.md). `Actor.riding` on the rider names what they are
// on, and nothing on the mount knows of it. They are kept together here: whoever rides is where their mount is, so they
// are seen, heard, talked to and struck there; view/actors.ts lifts them into the seat.
import { SEATS, type SeatDef } from "../content/mounts";
import { actorNamed } from "../world/presence";
import { getArea, type Actor, type World } from "../world/world";
import { nearestFree } from "./collision";

/** Where somebody sits on `m`, if anybody can. */
export const seatOf = (m: Actor): SeatDef | undefined => SEATS[m.definition];
/** What `a` is on, while it is on something and that is there. */
export const mountOf = (w: World, a: Actor): Actor | undefined => (a.riding ? actorNamed(w, a.riding) : undefined);

/** How high over the ground somebody is sitting (px): 0 for whoever is on their own feet. What a stride adds to it is the painter's. */
export const liftOf = (w: World, a: Actor): number => { const m = mountOf(w, a); return (m && seatOf(m)?.up) ?? 0; };

/** The ground under that seat: where whoever gets up on it goes up from. */
export function stepUp(m: Actor): { x: number; y: number } {
  const s = seatOf(m);
  return { x: m.x + (!s ? 0 : m.facing === "right" ? s.ahead : m.facing === "left" ? -s.ahead : 0), y: m.y };
}

/** Put `a` up on `m`. False: nobody can sit on that. */
export function mount(a: Actor, m: Actor): boolean {
  if (!seatOf(m)) return false;
  a.riding = m.id;
  carry(a, m);
  return true;
}

/** Down again: on free ground beside it, on the side nearer to (x, y) if that is given. */
export function dismount(w: World, a: Actor, toward?: { x: number; y: number }) {
  const m = mountOf(w, a);
  delete a.riding;
  if (!m) return;
  const up = m.facing === "up" || m.facing === "down", side = toward ? (up ? Math.sign(toward.x - m.x) : Math.sign(toward.y - m.y)) || 1 : 1;
  const at = nearestFree(getArea(w, a.area), m.x + (up ? 16 * side : 0), m.y + (up ? 0 : 10 * side), [], [8, 4]);
  if (at) { a.x = at.x; a.y = at.y; }
  if (a.life) a.life.pose = "stand";
  a.moving = false; a.vx = 0; a.vy = 0;
}

/** Whoever is on `m` is where it is, going the way it goes. The hair's breadth up or down is which of them is drawn over the other. */
export function carry(a: Actor, m: Actor) {
  const s = seatOf(m)!;
  a.area = m.area; a.facing = m.facing;
  a.x = stepUp(m).x;
  a.y = m.y + (m.facing === s.hides ? -0.4 : 0.4);
  a.vx = m.vx; a.vy = m.vy; a.moving = m.moving;
  if (a.life) { a.life.pose = s.pose; a.life.carry = false; }
}
