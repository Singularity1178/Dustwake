// Where the tests find the dungeon now that it is a place on floor 1 (src/game/underOne.ts), not a map of its own. The tests
// name its tiles as they are on its drawing (map.ts: buildDungeon), and add where the drawing lies in the world.
import { DUNGEON_AT } from "../../src/game/content/geography";
import { TS } from "../../src/game/content/tiles";
import type { Area } from "../../src/game/world/area";

/** The drawing's corner in the world, in tiles and in px. */
export const DX = DUNGEON_AT.x, DY = DUNGEON_AT.y, PX = DX * TS, PY = DY * TS;
/** A tile of the drawing, as arguments for whatever takes a tile of the floor: `a.tile(...dt(51, 25))`. */
export const dt = (x: number, y: number): [number, number] => [x + DX, y + DY];
/** The px middle of a tile of the drawing (or any other point in it), in the world. */
export const dpx = (tx: number, ty: number, ox = 8, oy = 8) => ({ x: (tx + DX) * TS + ox, y: (ty + DY) * TS + oy });
/** Something given in world tiles (a rect, a point), on the drawing. */
export const drawn = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x - DX, y: p.y - DY });
/** Every tile of the drawing, on the floor: its place there and on the drawing. */
export function* dungeonTiles(): Generator<{ x: number; y: number; dx: number; dy: number }> {
  for (let dy = 0; dy < 76; dy++) for (let dx = 0; dx < 72; dx++) yield { x: dx + DX, y: dy + DY, dx, dy };
}
/** What of the grid differs from an earlier copy of it (tile indices). */
export function changedTiles(a: Area, before: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < before.length; i++) if (a.grid[i] !== before[i]) out.push(i);
  return out;
}
