// The flight of a fresh drop (world/area.ts: Toss): an arc from where it was thrown to where it lies, then one small
// bounce. Timed on world time, so it holds while the world is paused, and a drop made long ago is simply at rest.
// Presentation only: the stack is already in the world at its landing spot.
import type { Toss } from "../world/area";

export const TOSS = { dur: 0.45, peak: 14, bounce: 0.16, hop: 3 };

/** Where a tossed drop is at world time `now`: its spot on the ground and height above it. Null: it has come to rest. */
export function tossAt(toss: Toss, to: { x: number; y: number }, now: number): { x: number; y: number; z: number } | null {
  const t = Math.max(0, now - toss.at);
  if (t >= TOSS.dur + TOSS.bounce) return null;
  if (t >= TOSS.dur) {
    const k = (t - TOSS.dur) / TOSS.bounce;
    return { x: to.x, y: to.y, z: 4 * TOSS.hop * k * (1 - k) };
  }
  const k = t / TOSS.dur;
  return { x: toss.x + (to.x - toss.x) * k, y: toss.y + (to.y - toss.y) * k, z: toss.z * (1 - k) + 4 * TOSS.peak * k * (1 - k) };
}
