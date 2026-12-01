// How player zones look in the world, drawn on the world layer so they sit exactly on its pixels (RimWorld's look):
//
//   - every zone is a flat see-through wash of its colour, painted with the ground: whatever stands on it is drawn
//     over it, shadows fall across it, and a little of it glows so it still reads in the dark,
//   - the picked zone is outlined in white round its edge, over everything,
//   - a drag shows the tiles it would take (or clear) and its box.
//
// What to show is the zone interface's to say (view/zoneUi.ts: `ZoneView`).
import { TS } from "../content/tiles";
import { ZONE_COLORS, cellKey, cellX, cellY, zonesInArea, type PlayerZone } from "../world/playerZones";
import type { Game } from "../game";
import type { TileBox } from "../sim/zoning";

export const ZONE_LOOK = {
  /** The wash on the ground, and the part of it that shines whatever the light. */
  fill: 0.24, glow: 0.13,
  /** The picked zone's wash is this much stronger. */
  picked: 0.12,
  erase: "#ff4a3a", outline: "#ffffff",
} as const;

export interface ZoneView {
  /** Is the overlay up? */
  show: boolean;
  /** The picked zone, outlined. */
  picked: number | null;
  /** A drag in progress: its box, the tiles it would change and their colour. */
  drag: { box: TileBox; cells: ReadonlySet<number>[]; color: string; erase: boolean } | null;
  /** The tile under the pointer while drawing zones (no drag). */
  cursor: { tx: number; ty: number } | null;
}

/** The zones' wash, onto the scene and emissive buffers, under everything that stands. */
export function drawZoneGround(g: Game, sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, camX: number, camY: number) {
  const ui = g.hud?.zones;
  if (!ui?.showing) return;
  const zones = zonesInArea(g.world.zoning, g.area.id);
  if (!zones.length) return;
  const x0 = Math.floor(camX / TS), x1 = Math.floor((camX + g.vw - 1) / TS), y0 = Math.floor(camY / TS), y1 = Math.floor((camY + g.vh - 1) / TS);
  const was = ec.globalCompositeOperation;
  ec.globalCompositeOperation = "lighter";
  for (const z of zones) {
    const extra = z.id === ui.outlined ? ZONE_LOOK.picked : 0;
    sc.fillStyle = ec.fillStyle = ZONE_COLORS[z.color % ZONE_COLORS.length];
    sc.globalAlpha = ZONE_LOOK.fill + extra; ec.globalAlpha = ZONE_LOOK.glow + extra / 2;
    runs(z, x0, x1, y0, y1, (tx, ty, n) => {
      sc.fillRect(tx * TS - camX, ty * TS - camY, n * TS, TS);
      ec.fillRect(tx * TS - camX, ty * TS - camY, n * TS, TS);
    });
  }
  sc.globalAlpha = 1; ec.globalAlpha = 1; ec.globalCompositeOperation = was;
}

/** The zone's tiles in view, as runs along each row. */
function runs(z: PlayerZone, x0: number, x1: number, y0: number, y1: number, f: (tx: number, ty: number, n: number) => void) {
  for (let ty = y0; ty <= y1; ty++) {
    let from = -1;
    for (let tx = x0; tx <= x1 + 1; tx++) {
      const on = tx <= x1 && z.cells.has(cellKey(tx, ty));
      if (on && from < 0) from = tx;
      else if (!on && from >= 0) { f(from, ty, tx - from); from = -1; }
    }
  }
}

/** A one-pixel line round the outside of a set of tiles. */
function edges(ctx: CanvasRenderingContext2D, cells: ReadonlySet<number>, camX: number, camY: number, w: number, h: number) {
  for (const k of cells) {
    const tx = cellX(k), ty = cellY(k), x = tx * TS - camX, y = ty * TS - camY;
    if (x < -TS || y < -TS || x > w || y > h) continue;
    if (!cells.has(cellKey(tx, ty - 1))) ctx.fillRect(x, y, TS, 1);
    if (!cells.has(cellKey(tx, ty + 1))) ctx.fillRect(x, y + TS - 1, TS, 1);
    if (tx === 0 || !cells.has(cellKey(tx - 1, ty))) ctx.fillRect(x, y, 1, TS);
    if (!cells.has(cellKey(tx + 1, ty))) ctx.fillRect(x + TS - 1, y, 1, TS);
  }
}

/** The picked zone's outline and the drag's preview, onto the finished (lit) world frame. */
export function drawZoneMarks(g: Game, ctx: CanvasRenderingContext2D, camX: number, camY: number) {
  const v = g.hud?.zones.view();
  if (!v) return;
  const w = g.vw, h = g.vh;
  const picked = v.show ? zonesInArea(g.world.zoning, g.area.id).find((z) => z.id === v.picked) : undefined;
  if (picked) { ctx.fillStyle = ZONE_LOOK.outline; edges(ctx, picked.cells, camX, camY, w, h); }
  const d = v.drag;
  if (d) {
    ctx.fillStyle = d.color;
    ctx.globalAlpha = 0.45;
    for (const set of d.cells) for (const k of set) ctx.fillRect(cellX(k) * TS - camX, cellY(k) * TS - camY, TS, TS);
    ctx.globalAlpha = 1;
    for (const set of d.cells) edges(ctx, set, camX, camY, w, h);
    const x = d.box.x0 * TS - camX, y = d.box.y0 * TS - camY, bw = (d.box.x1 - d.box.x0 + 1) * TS, bh = (d.box.y1 - d.box.y0 + 1) * TS;
    ctx.fillStyle = d.erase ? ZONE_LOOK.erase : ZONE_LOOK.outline;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x, y, bw, 1); ctx.fillRect(x, y + bh - 1, bw, 1); ctx.fillRect(x, y, 1, bh); ctx.fillRect(x + bw - 1, y, 1, bh);
    ctx.globalAlpha = 1;
  } else if (v.cursor) {
    const x = v.cursor.tx * TS - camX, y = v.cursor.ty * TS - camY;
    ctx.fillStyle = ZONE_LOOK.outline;
    ctx.globalAlpha = 0.7;
    ctx.fillRect(x, y, TS, 1); ctx.fillRect(x, y + TS - 1, TS, 1); ctx.fillRect(x, y + 1, 1, TS - 2); ctx.fillRect(x + TS - 1, y + 1, 1, TS - 2);
    ctx.globalAlpha = 1;
  }
}
