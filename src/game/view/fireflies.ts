// Fireflies: they keep to a few distinct pockets of the open ground (a damp hollow, the edge of a thicket, a patch
// of long grass) instead of speckling the whole screen. Where the pockets are is a pure function of the area and
// the place (no state, nothing saved), so the same hollow glows on every visit, and the view only has to ask which
// pockets are near the camera. Presentation only: nothing in sim/ reads this.
import { FS, T, TS } from "../content/tiles";
import { hash01 } from "../content/daycycle";
import type { Area } from "../world/area";

/** The ground is divided into cells this wide (px); a cell holds at most one pocket. */
export const FIREFLY_CELL = 160;
/** The share of cells that hold a pocket. Most of the land has none. */
export const FIREFLY_CHANCE = 0.1;
/** The ground styles a pocket may sit on: soft, damp, green. */
const DAMP_GROUND = new Set<number>([FS.GRASS, FS.MOSS, FS.LEAF, FS.MUD]);

export interface FireflyPocket { x: number; y: number; r: number }

/** The pocket in cell (cx, cy) of `area`, if there is one. */
export function fireflyPocketAt(area: Area, cx: number, cy: number): FireflyPocket | null {
  const key = `${area.id}:${cx},${cy}`;
  if (hash01(key, 71) >= FIREFLY_CHANCE) return null;
  const x = (cx + 0.15 + hash01(key, 72) * 0.7) * FIREFLY_CELL, y = (cy + 0.15 + hash01(key, 73) * 0.7) * FIREFLY_CELL;
  const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  // only over open, soft ground (not a wall, a road or a floor indoors)
  if (area.tile(tx, ty) !== T.FLOOR || !DAMP_GROUND.has(area.style[ty * area.w + tx])) return null;
  return { x, y, r: 16 + hash01(key, 74) * 16 };
}

/** The pockets whose glow can reach the box (x0, y0)-(x1, y1). */
export function fireflyPockets(area: Area, x0: number, y0: number, x1: number, y1: number): FireflyPocket[] {
  const out: FireflyPocket[] = [], m = 40;
  const c0 = Math.floor((x0 - m) / FIREFLY_CELL), c1 = Math.floor((x1 + m) / FIREFLY_CELL);
  const r0 = Math.floor((y0 - m) / FIREFLY_CELL), r1 = Math.floor((y1 + m) / FIREFLY_CELL);
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
    const p = fireflyPocketAt(area, cx, cy);
    if (p && p.x + p.r >= x0 && p.x - p.r <= x1 && p.y + p.r >= y0 && p.y - p.r <= y1) out.push(p);
  }
  return out;
}
