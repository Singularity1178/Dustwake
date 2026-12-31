// The roof of a house, and the panes in its walls. The roofs and the windows are PLACEHOLDER ART: flat colours, one per roof,
// and plain rectangles. Whoever paints them properly does it here, and nowhere else:
//
//   houseShell(b)   building `b` with its roof on, at its own size. THE GAME DOES NOT SHOW IT: a house is seen as its walls,
//                   with what is inside them under a haze (view/roofs.ts). The debug menu lays the roofs on (VIEW > ROOFS).
//   ringPix         a wall tile of a house on its street side, as it is always seen: the wall, or a pane in it.
// The wall itself, on the shell and on the tile, is houses/street.ts; the doors are houses/doors.ts.
//
// Its shape is the tiles' own, and has to stay so: the roof covers the footprint, all of it raised by the height a
// wall's top is drawn at (WALL_RISE), and the front is what is left below: the wall's face and that rise.
import { TS, T, WALL_RISE } from "../../content/tiles";
import { HOUSE_WALLS, houseWS, type HouseWallKind } from "../../content/houseWalls";
import { DOOR_TILES, WINDOW_FOOT, chimneyPx, type Building, type RoofKind } from "../../content/town";
import { Raster } from "../raster";
import { doorFacePix } from "./doors";
import { streetPix } from "./street";

type C3 = [number, number, number];
const hex = (c: string): C3 => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** Px of street front: the wall's face, and its top's height above it. */
export const SHELL_FRONT = TS + WALL_RISE;

/** Flat roof colours: the slope toward the viewer, the slope away from it, and the outline. */
const ROOFS: Record<RoofKind, { near: string; far: string; edge: string }> = {
  slate: { near: "#5f6a78", far: "#4b5563", edge: "#2b313a" },
  tile: { near: "#a5563c", far: "#87442f", edge: "#4c251a" },
  thatch: { near: "#b39a5c", far: "#947e49", edge: "#574a2b" },
  shingle: { near: "#7d6549", far: "#665239", edge: "#3a2e20" },
  flat: { near: "#8b867c", far: "#7a756c", edge: "#45413b" },
  reed: { near: "#a09a72", far: "#857f5c", edge: "#4c4834" },
  turf: { near: "#6f7f45", far: "#5a6938", edge: "#333c1f" },
};
const PANE = { frame: "#3d2c20", glass: "#51646e", shine: "#7f97a1" };
const GLASS = { pane: "#9fc0c4", shine: "#c6dedf", bar: "#5d6f70" };
/** Where a window sits in the street front (px down from the front's top). All of it is on the wall's face, clear of its top. */
const WIN_BOX = { x: 3, w: 10, y: SHELL_FRONT - WINDOW_FOOT - 8, h: 9 }, GLASS_TOP = WALL_RISE;

export interface HouseShell {
  /** Px: the building's width, and its height with the rise. Its top row is `WALL_RISE` above the footprint's. */
  w: number; h: number;
  /** RGBA, opaque all over. */
  d: Uint8ClampedArray;
  /** The row its street front begins at. */
  front: number;
}

/** The outside of a building. The caller keeps it (view/roofs.ts). */
export function houseShell(b: Building): HouseShell {
  const w = b.w * TS, h = b.h * TS + WALL_RISE, front = h - SHELL_FRONT, p = new Raster(w, h);
  const roof = ROOFS[b.roof], wall = HOUSE_WALLS[b.wall as HouseWallKind] ?? HOUSE_WALLS.timber;
  // the roof: two flat slopes either side of the ridge, and an outline
  if (b.ridge === "ns") { p.r(0, 0, w, front, roof.far); p.r(w >> 1, 0, w - (w >> 1), front, roof.near); p.r((w >> 1) - 1, 0, 2, front, roof.edge); }
  else { const r = Math.round(front * 0.36); p.r(0, 0, w, r, roof.far); p.r(0, r, w, front - r, roof.near); p.r(0, r, w, 1, roof.edge); }
  if (b.chimney !== undefined) { const x = b.chimney * TS + 3, y = chimneyPx(b)!.y - b.y * TS + WALL_RISE; p.r(x, y, 10, 11, "#2c2724"); p.r(x + 1, y + 1, 8, 6, "#8a8077"); p.r(x + 3, y + 2, 4, 3, "#231d1b"); p.r(x + 1, y + 7, 8, 3, "#665d55"); }
  // the front, and the eave's line over it
  const style = houseWS(b.wall);
  for (let y = 0; y < SHELL_FRONT; y++) for (let x = 0; x < w; x++) { const c = streetPix(style, b.x * TS + x, y), o = ((front + y) * w + x) * 4; p.d[o] = c[0]; p.d[o + 1] = c[1]; p.d[o + 2] = c[2]; p.d[o + 3] = 255; }
  p.r(0, front, w, 2, roof.edge);
  for (const c of b.win ?? []) { const x = c * TS + WIN_BOX.x, y = front + WIN_BOX.y; p.r(x, y, WIN_BOX.w, WIN_BOX.h, PANE.frame); p.r(x + 1, y + 1, WIN_BOX.w - 2, WIN_BOX.h - 2, PANE.glass); p.r(x + 1, y + 1, 3, 3, PANE.shine); p.r(x + 4, y + 1, 1, WIN_BOX.h - 2, PANE.frame); }
  if (b.glass) { const x = b.glass.col * TS, gw = b.glass.w * TS, y = front + GLASS_TOP; p.r(x, y, gw, h - 3 - y, GLASS.pane); for (let i = 0; i <= b.glass.w; i++) p.r(Math.min(x + gw - 1, x + i * TS), y, 1, h - 3 - y, GLASS.bar); for (let i = 0; i < b.glass.w; i++) p.r(x + i * TS + 3, y + 2, 2, 9, GLASS.shine); }
  if (b.door) for (let n = DOOR_TILES[b.door.kind ?? "plain"], i = 0; i < n; i++) for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const c = doorFacePix(false, x, y, i > 0, i < n - 1), o = ((front + WALL_RISE + y) * w + (b.door.col + i) * TS + x) * 4;
    p.d[o] = c[0]; p.d[o + 1] = c[1]; p.d[o + 2] = c[2];
  }
  // the outline
  p.r(0, 0, w, 1, roof.edge); p.r(0, 0, 1, front, roof.edge); p.r(w - 1, 0, 1, front, roof.edge); p.r(0, front, 1, SHELL_FRONT, wall.edge); p.r(w - 1, front, 1, SHELL_FRONT, wall.edge);
  return { w, h, d: p.d, front };
}
/** The part of a house's front its door fills (px, from the house's own left edge and its front's top). */
export const doorRect = (b: Building) => (b.door ? { x: b.door.col * TS, y: WALL_RISE, w: DOOR_TILES[b.door.kind ?? "plain"] * TS, h: TS } : null);

const PANE_FRAME = hex(PANE.frame), PANE_GLASS = hex(PANE.glass), PANE_SHINE = hex(PANE.shine), G_PANE = hex(GLASS.pane), G_BAR = hex(GLASS.bar), G_SHINE = hex(GLASS.shine);
/** A pixel of a wall tile on a house's street side (its style: content/houseWalls.ts). */
export function ringPix(t: number, style: number, tx: number, lx: number, ly: number, openL = false, openR = false): C3 {
  const wx = tx * TS + lx, fy = ly + WALL_RISE, wall = streetPix(style, wx, fy);
  if (t === T.GLASS && ly <= 12) return lx === 0 || lx === 15 ? G_BAR : lx > 2 && lx < 5 && ly < 5 ? G_SHINE : G_PANE;
  if (t === T.WINDOW && lx >= WIN_BOX.x && lx < WIN_BOX.x + WIN_BOX.w && fy >= WIN_BOX.y && fy < WIN_BOX.y + WIN_BOX.h)
    return lx === WIN_BOX.x || lx === WIN_BOX.x + WIN_BOX.w - 1 || lx === WIN_BOX.x + 4 || fy === WIN_BOX.y || fy === WIN_BOX.y + WIN_BOX.h - 1 ? PANE_FRAME : lx < 7 && fy < WIN_BOX.y + 4 ? PANE_SHINE : PANE_GLASS;
  // (the corner where the wall ends)
  return (openL && lx === 0) || (openR && lx === 15) ? [wall[0] * 0.55, wall[1] * 0.55, wall[2] * 0.55] : wall;
}
