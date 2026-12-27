// Discovery by sight: which tiles the golem has seen (world/explored.ts). Pure; no DOM.
//
// Its reach is whatever is on the player's screen, not the golem's light: the caller passes the view's rectangle.
// Within it, a tile is seen if there is a clear line from the golem to some part of it. Walls, shut doors, cracked
// walls and fallen stone stop the line. Pillars do not: they are thin enough to look round, and would leave black
// wedges all over a room the golem is standing in.
import { T, TS } from "../content/tiles";
import { exploredGrid } from "../world/explored";
import type { World } from "../world/world";
import type { Area } from "../world/area";

export const blocksSight = (t: number) => t === T.WALL || t === T.LOCKED || t === T.CRACKED || t === T.RUBBLE || t === T.THICKET;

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
