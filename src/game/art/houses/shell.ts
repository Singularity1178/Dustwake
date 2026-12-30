// A house as it is seen from outside: its roof, and the street front under it. PLACEHOLDER ART: flat colours, one per
// roof and one per wall (content/houseWalls.ts), plain rectangles for the door and the windows. Whoever paints the houses
// properly does it here, and nowhere else:
//
//   houseShell(b)   the whole outside of building `b`, at its own size. The view lays it over the house and takes it off
//                   again when the golem goes in (view/roofs.ts), so it is a picture of its own and not part of the ground.
//   ringPix         a wall tile of a house as the ground shows it with the roof off: its street face, a door, a pane.
//   ringTopPix      the top of such a wall, over the floor behind it.
//
// Its shape is the tiles' own, and has to stay so: the roof covers the footprint, all of it raised by the height a
// wall's top is drawn at (WALL_RISE), and the front is what is left below: the wall's face and that rise.
import { TS, T, WALL_RISE } from "../../content/tiles";
import { HOUSE_WALLS, houseWallOf, type HouseWallKind } from "../../content/houseWalls";
import { DOOR_TILES, WINDOW_FOOT, chimneyPx, type Building, type RoofKind } from "../../content/town";
import { Raster } from "../raster";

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
const DOOR_C = { leaf: "#6b4a2e", dark: "#3a2718", line: "#855f3c" };
const PANE = { frame: "#3d2c20", glass: "#51646e", shine: "#7f97a1" };
const GLASS = { pane: "#9fc0c4", shine: "#c6dedf", bar: "#5d6f70" };
/** Where a window sits in the street front, and a door (px down from the front's top). */
const WIN_BOX = { x: 3, w: 10, y: SHELL_FRONT - WINDOW_FOOT - 8, h: 9 }, DOOR_TOP = 6, GLASS_TOP = 5;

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
  p.r(0, front, w, SHELL_FRONT, wall.face); p.r(0, h - 3, w, 3, wall.edge); p.r(0, front, w, 2, roof.edge);
  for (const c of b.win ?? []) { const x = c * TS + WIN_BOX.x, y = front + WIN_BOX.y; p.r(x, y, WIN_BOX.w, WIN_BOX.h, PANE.frame); p.r(x + 1, y + 1, WIN_BOX.w - 2, WIN_BOX.h - 2, PANE.glass); p.r(x + 1, y + 1, 3, 3, PANE.shine); p.r(x + 4, y + 1, 1, WIN_BOX.h - 2, PANE.frame); }
  if (b.glass) { const x = b.glass.col * TS, gw = b.glass.w * TS, y = front + GLASS_TOP; p.r(x, y, gw, h - 3 - y, GLASS.pane); for (let i = 0; i <= b.glass.w; i++) p.r(Math.min(x + gw - 1, x + i * TS), y, 1, h - 3 - y, GLASS.bar); for (let i = 0; i < b.glass.w; i++) p.r(x + i * TS + 3, y + 2, 2, 9, GLASS.shine); }
  if (b.door) { const dw = DOOR_TILES[b.door.kind ?? "plain"] * TS, x = b.door.col * TS, y = front + DOOR_TOP; p.r(x + 1, y, dw - 2, h - y, DOOR_C.dark); p.r(x + 2, y + 1, dw - 4, h - y - 1, DOOR_C.leaf); for (let i = x + 6; i < x + dw - 3; i += 5) p.r(i, y + 1, 1, h - y - 1, DOOR_C.line); if (dw > TS) p.r(x + (dw >> 1), y + 1, 1, h - y - 1, DOOR_C.dark); }
  // the outline
  p.r(0, 0, w, 1, roof.edge); p.r(0, 0, 1, front, roof.edge); p.r(w - 1, 0, 1, front, roof.edge); p.r(0, front, 1, SHELL_FRONT, wall.edge); p.r(w - 1, front, 1, SHELL_FRONT, wall.edge);
  return { w, h, d: p.d, front };
}
/** The part of a house's front its door fills (px, from the house's own left edge and its front's top). */
export const doorRect = (b: Building) => (b.door ? { x: b.door.col * TS + 1, y: DOOR_TOP, w: DOOR_TILES[b.door.kind ?? "plain"] * TS - 2, h: SHELL_FRONT - DOOR_TOP } : null);

const DOOR_LEAF = hex(DOOR_C.leaf), DOOR_DARK = hex(DOOR_C.dark), DOOR_LINE = hex(DOOR_C.line), SILL: C3 = [74, 62, 48];
const PANE_FRAME = hex(PANE.frame), PANE_GLASS = hex(PANE.glass), PANE_SHINE = hex(PANE.shine), G_PANE = hex(GLASS.pane), G_BAR = hex(GLASS.bar), G_SHINE = hex(GLASS.shine);
const faces = new Map<number, { face: C3; edge: C3; top: C3 }>();
function coloursOf(style: number) {
  let c = faces.get(style);
  if (!c) { const w = houseWallOf(style), e = hex(w.edge); faces.set(style, (c = { face: hex(w.face), edge: e, top: [e[0] * 1.3, e[1] * 1.3, e[2] * 1.3] })); }
  return c;
}
/** A pixel of a wall tile on a house's street side (its style: content/houseWalls.ts). */
export function ringPix(t: number, style: number, lx: number, ly: number): C3 {
  const c = coloursOf(style), fy = ly + WALL_RISE;
  if (t === T.DOORWAY) return lx < 2 || lx > 13 ? DOOR_DARK : SILL;
  if (t === T.DOOR) return lx === 0 || lx === 15 ? c.edge : lx === 1 || lx === 14 ? DOOR_DARK : lx % 5 === 1 ? DOOR_LINE : DOOR_LEAF;
  if (ly > 12) return c.edge;
  if (t === T.GLASS) return lx === 0 || lx === 15 ? G_BAR : lx > 2 && lx < 5 && ly < 5 ? G_SHINE : G_PANE;
  if (t === T.WINDOW && lx >= WIN_BOX.x && lx < WIN_BOX.x + WIN_BOX.w && fy < WIN_BOX.y + WIN_BOX.h) return lx === WIN_BOX.x || lx === WIN_BOX.x + WIN_BOX.w - 1 || lx === WIN_BOX.x + 4 || fy === WIN_BOX.y + WIN_BOX.h - 1 ? PANE_FRAME : lx < 7 && ly < 2 ? PANE_SHINE : PANE_GLASS;
  return c.face;
}
/** A pixel of its top: `r` rows down from the top's far edge, open ground or a room to its left and right where `l`, `rt`. */
export function ringTopPix(style: number, lx: number, r: number, l: boolean, rt: boolean): C3 {
  const c = coloursOf(style);
  return r === 0 || r === WALL_RISE - 1 || (l && lx === 0) || (rt && lx === 15) ? c.edge : c.top;
}
