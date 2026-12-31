// The top of a wall, whatever it is built of: which pixels are top, and how far each is from the wall's edges. Every
// painter of a wall's top (halls/walls.ts, deep.ts, tilesTown.ts, rooms.ts) goes by this, so all walls have the same shape
// and differ only in what they are painted as. Presentation only, and a pure function of the map.
//
// The shape is content/tiles.ts: WALL_RISE. A tile's top is counted here in its own rows, `r` 0..15 from its far edge, and
// lies on the map WALL_RISE px above the tile itself. With more wall south of the tile all 16 rows of it show and run on
// into the next tile's; with open ground there only the first 8 do, and below them is the face.
import { TS, WALL_RISE, isWallMassT, wallRises } from "../content/tiles";

export interface WallMap { w: number; h: number; grid: ArrayLike<number>; tvar?: ArrayLike<number> }

/** Further from an edge than any painter looks. */
export const FAR = 99;

/** Where a pixel of a top is: px in from each edge that looks down on something (FAR: none near). */
export interface Rim {
  l: number; r: number; u: number; dn: number;
  /** The nearest of them, or of an inside corner where only the diagonal looks down (`corner`), and which way it lies. */
  d: number; side: "l" | "r" | "u" | "d"; corner: boolean;
  /** A wall one tile thick here, whichever way it runs: solid all the way across, with no dark middle. */
  thin: boolean;
  /** The sides of the whole tile that are open, and how many rows its top has. */
  open: { l: boolean; r: boolean; u: boolean; d: boolean }; rows: number;
}
export const NO_RIM: Rim = { l: FAR, r: FAR, u: FAR, dn: FAR, d: FAR, side: "u", corner: false, thin: false, open: { l: false, r: false, u: false, d: false }, rows: TS };

const HALF = WALL_RISE;
const mass = (m: WallMap, x: number, y: number) => x < 0 || y < 0 || x >= m.w || y >= m.h || isWallMassT(m.grid[y * m.w + x]);
/** Is half a tile's top (`hy` counts halves down the map: 2 a tile) there to be seen? */
function shows(m: WallMap, x: number, hy: number): boolean {
  const y = hy >> 1;
  return mass(m, x, y) && (hy & 1 ? mass(m, x, y + 1) : mass(m, x, y - 1) || wallRises(m, x, y));
}

// (a bake visits a tile's pixels together, so what is round each half of it is worked out once)
let memoM: WallMap | null = null, memoX = -1, memoH = -1;
const near = { l: false, r: false, u: false, u2: false, d: false, d2: false, ul: false, ur: false, dl: false, dr: false };
const rim: Rim = { ...NO_RIM, open: { ...NO_RIM.open } };
/** Before a bake: the map may have changed since the last. */
export function resetRim() { memoM = null; }

/** The place of pixel (lx, r) of the top of wall tile (tx, ty). The answer is reused: read it before asking again. */
export function rimAt(m: WallMap, tx: number, ty: number, lx: number, r: number): Rim {
  const low = r >= HALF, hy = ty * 2 + (low ? 1 : 0), v = low ? r - HALF : r;
  if (m !== memoM || tx !== memoX || hy !== memoH) {
    memoM = m; memoX = tx; memoH = hy;
    const s = (dx: number, dy: number) => !shows(m, tx + dx, hy + dy);
    near.l = s(-1, 0); near.r = s(1, 0); near.u = s(0, -1); near.u2 = s(0, -2); near.d = s(0, 1); near.d2 = s(0, 2);
    near.ul = !near.l && !near.u && s(-1, -1); near.ur = !near.r && !near.u && s(1, -1); near.dl = !near.l && !near.d && s(-1, 1); near.dr = !near.r && !near.d && s(1, 1);
    const o = rim.open;
    o.l = !mass(m, tx - 1, ty); o.r = !mass(m, tx + 1, ty); o.u = !mass(m, tx, ty - 1); o.d = !mass(m, tx, ty + 1);
    rim.rows = o.d ? HALF : TS;
    // (thin: nowhere part of a block of wall two tiles each way)
    const W = (dx: number, dy: number) => mass(m, tx + dx, ty + dy);
    rim.thin = ![[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([dx, dy]) => W(dx, 0) && W(0, dy) && W(dx, dy));
  }
  const q = rim, e = TS - 1 - lx, w = HALF - 1 - v;
  q.l = near.l ? lx : FAR; q.r = near.r ? e : FAR;
  q.u = near.u ? v : near.u2 ? v + HALF : FAR; q.dn = near.d ? w : near.d2 ? w + HALF : FAR;
  q.d = Math.min(q.l, q.r, q.u, q.dn);
  q.side = q.d === q.l ? "l" : q.d === q.r ? "r" : q.d === q.u ? "u" : "d";
  q.corner = false;
  const up = Math.min(near.ul ? Math.max(lx, v) : FAR, near.ur ? Math.max(e, v) : FAR), down = Math.min(near.dl ? Math.max(lx, w) : FAR, near.dr ? Math.max(e, w) : FAR);
  if (Math.min(up, down) < q.d) { q.d = Math.min(up, down); q.side = up <= down ? "u" : "d"; q.corner = true; }
  return q;
}
