// The flight of a fresh drop (world/area.ts: Toss): an arc from where it was thrown to where it lies, then one small
// bounce. Timed on world time, so it holds while the world is paused, and a drop made long ago is simply at rest.
// Presentation only: the stack is already in the world at its landing spot.
import { hash2 } from "../core/rng";
import { TS, WALL_RISE, wallRises } from "../content/tiles";
import type { LooseInst, Toss } from "../world/area";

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

/** How far from its true spot a drop may be drawn, each way, in px. Small, so it stays on its tile and in reach. */
export const SCATTER = { x: 5, y: 3 };

const nudge = (a: number, b: number) => ({
  dx: Math.round((hash2(a, b, 311) * 2 - 1) * SCATTER.x),
  dy: Math.round((hash2(a, b, 312) * 2 - 1) * SCATTER.y),
});

/**
 * Where a loose stack is drawn: a little off its true spot, so drops don't keep landing on the very same pixel. Fixed
 * for the life of the stack (its id), so it never jitters. Items placed by the map stay exactly where they were put.
 * `m`: the area it lies in. Behind a one-tile wall it is drawn up against the back edge of the wall's top, in sight.
 */
export function restSpot(l: LooseInst, m?: Ground): { x: number; y: number } {
  if (!l.dyn) return inSight({ x: l.x, y: l.y }, m);
  const { dx, dy } = nudge(Number(/\d+$/.exec(l.id)?.[0] ?? 0), 0);
  return inSight({ x: l.x + dx, y: l.y + dy }, m);
}

type Ground = Parameters<typeof wallRises>[0];
/** The spot, or if the top of a wall stands over it (content/tiles.ts: wallRises), the nearest one that shows. */
function inSight(at: { x: number; y: number }, m?: Ground) {
  if (!m) return at;
  const ty = Math.floor(at.y / TS), edge = (ty + 1) * TS - WALL_RISE;
  // (an icon's foot is drawn 2 px under its spot)
  return at.y + 2 > edge && wallRises(m, Math.floor(at.x / TS), ty + 1) ? { x: at.x, y: edge - 2 } : at;
}

/** Where this throw comes down: pieces joining a stack each land somewhere new (by when they were thrown). */
export function landSpot(l: LooseInst, m?: Ground): { x: number; y: number } {
  if (!l.toss?.merged) return restSpot(l, m);
  const { dx, dy } = nudge(Math.round(l.toss.at * 1000), 1);
  return inSight({ x: l.x + dx, y: l.y + dy }, m);
}
