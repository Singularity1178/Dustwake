// Discovery by sight: which tiles the golem has seen (world/explored.ts). Pure; no DOM.
//
// Its reach is whatever is on the player's screen, not the golem's light: the caller passes the view's rectangle.
// Within it, a tile is seen if there is a clear line from the golem to some part of it. Walls, shut doors, cracked
// walls and fallen stone stop the line. Pillars do not: they are thin enough to look round, and would leave black
// wedges all over a room the golem is standing in.
import { HOLE_SHOWS, SEE_THROUGH, T, TS } from "../content/tiles";
import { exploredGrid } from "../world/explored";
import { houseOn, isRing, ringOf, type House } from "../world/houses";
import type { World } from "../world/world";
import type { Area } from "../world/area";

export const blocksSight = (t: number) => t === T.WALL || t === T.LOCKED || t === T.CRACKED || t === T.RUBBLE || t === T.THICKET || t === T.DOOR || t === T.SIDE_DOOR;

/** Points of a tile a line is tried to (px from its corner): the middle, then near each corner. */
const AT = [[8, 8], [2, 2], [14, 2], [2, 14], [14, 14]] as const;

/** Is there a clear line from (x, y) to the px point (px, py)? Walks every tile the line crosses. */
function clearLine(area: Area, x: number, y: number, px: number, py: number): boolean {
  let tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  const ex = Math.floor(px / TS), ey = Math.floor(py / TS), dx = px - x, dy = py - y;
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const stepX = dx ? TS / Math.abs(dx) : Infinity, stepY = dy ? TS / Math.abs(dy) : Infinity;
  let nextX = dx ? ((dx > 0 ? tx + 1 : tx) * TS - x) / dx : Infinity, nextY = dy ? ((dy > 0 ? ty + 1 : ty) * TS - y) / dy : Infinity;
  for (let n = Math.abs(ex - tx) + Math.abs(ey - ty); n > 0; n--) {
    if (nextX < nextY) { tx += sx; nextX += stepX; } else { ty += sy; nextY += stepY; }
    if (tx === ex && ty === ey) return true;
    if (blocksSight(area.grid[ty * area.w + tx])) return false;
  }
  return true;
}

/** Mark what can be seen from (x, y) inside the px rectangle [x0, x1) x [y0, y1). Nothing is ever forgotten. */
export function exploreFrom(w: World, area: Area, x: number, y: number, x0: number, y0: number, x1: number, y1: number): void {
  const seen = exploredGrid(w.explored, area.id, area.grid.length), W = area.w;
  const tx0 = Math.max(0, Math.floor(x0 / TS)), ty0 = Math.max(0, Math.floor(y0 / TS));
  const tx1 = Math.min(W - 1, Math.ceil(x1 / TS) - 1), ty1 = Math.min(area.h - 1, Math.ceil(y1 / TS) - 1);
  // open ground first
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const i = ty * W + tx;
    if (!seen[i] && !blocksSight(area.grid[i]) && AT.some(([ax, ay]) => clearLine(area, x, y, tx * TS + ax, ty * TS + ay))) seen[i] = 1;
  }
  // then whatever stands round it: a wall is seen with the floor it bounds, so a room comes with its walls and corners
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const i = ty * W + tx;
    if (seen[i] || !blocksSight(area.grid[i])) continue;
    for (let ny = Math.max(0, ty - 1); ny <= Math.min(area.h - 1, ty + 1) && !seen[i]; ny++)
      for (let nx = Math.max(0, tx - 1); nx <= Math.min(W - 1, tx + 1); nx++) {
        const j = ny * W + nx;
        if (seen[j] && !blocksSight(area.grid[j])) { seen[i] = 1; break; }
      }
  }
}

/** Cells to a tile's side in what is seen into a house, and the px across one. */
export const SEEN_PER = 4;
const SEEN_CELL = TS / SEEN_PER;
/**
 * What of a house's floor somebody out of doors at (x, y) can see: 1 for each cell of the floor inside its walls (rows of
 * `(h.w - 2) * SEEN_PER`) that a clear line comes to through a gap in its walls, a window, a stretch of glass or a door that
 * stands open, each no further off than it shows things from (content/tiles.ts: SEE_THROUGH, HOLE_SHOWS). By cells and not
 * by tiles, so that it has the shape of a line of sight. Null: nothing.
 */
export function seenInto(area: Area, h: House, x: number, y: number): Uint8Array | null {
  // is any opening near enough to look through?
  if (![...ringOf(h)].some(([tx, ty]) => { const reach = opens(area.grid[ty * area.w + tx]); return reach > 0 && Math.hypot(tx * TS + 8 - x, ty * TS + 8 - y) <= reach * TS; })) return null;
  const cw = (h.w - 2) * SEEN_PER, ch = (h.h - 2) * SEEN_PER, x0 = (h.x + 1) * TS, y0 = (h.y + 1) * TS;
  let out: Uint8Array | null = null;
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    const px = x0 + (cx + 0.5) * SEEN_CELL, py = y0 + (cy + 0.5) * SEEN_CELL;
    if (!blocksSight(area.grid[Math.floor(py / TS) * area.w + Math.floor(px / TS)]) && lineInto(area, x, y, px, py)) (out ??= new Uint8Array(cw * ch))[cy * cw + cx] = 1;
  }
  return out;
}
/** From how near (tiles) a wall tile that has been broken through, or that is glass, shows what is behind it. 0: it does not. */
const opens = (t: number) => (t === T.FLOOR ? HOLE_SHOWS : SEE_THROUGH[t] ?? 0);

/** `clearLine`, where every pane and doorway on the way has to be near enough to (x, y) to be looked through. */
function lineInto(area: Area, x: number, y: number, px: number, py: number): boolean {
  let tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  const ex = Math.floor(px / TS), ey = Math.floor(py / TS), dx = px - x, dy = py - y;
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, stepX = dx ? TS / Math.abs(dx) : Infinity, stepY = dy ? TS / Math.abs(dy) : Infinity;
  let nextX = dx ? ((dx > 0 ? tx + 1 : tx) * TS - x) / dx : Infinity, nextY = dy ? ((dy > 0 ? ty + 1 : ty) * TS - y) / dy : Infinity;
  for (let n = Math.abs(ex - tx) + Math.abs(ey - ty); n > 0; n--) {
    if (nextX < nextY) { tx += sx; nextX += stepX; } else { ty += sy; nextY += stepY; }
    if (tx === ex && ty === ey) return true;
    const t = area.grid[ty * area.w + tx];
    if (blocksSight(t)) return false;
    const reach = SEE_THROUGH[t];
    if (reach !== undefined && Math.hypot(tx * TS + 8 - x, ty * TS + 8 - y) > reach * TS) return false;
    if (t === T.FLOOR && Math.hypot(tx * TS + 8 - x, ty * TS + 8 - y) > HOLE_SHOWS * TS) { const o = houseOn(area, tx, ty); if (o && isRing(o, tx, ty)) return false; }
  }
  return true;
}
