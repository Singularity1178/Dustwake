// The shell of a lived-in room (townInteriors.ts): its north wall, two tiles high from skirting to wall plate, in the
// house's own material, and the cut tops of the walls round it, so that a room reads as the inside of a building and not
// as a floor with a strip of paint above it. Presentation only, and a pure function of the map and the pixel's place.
//
// How the builder lays one out: the row of wall next to the floor is T.FRONT in the room's wall style (solid, but light
// passes it, so a lamp lights the wall right up to the ceiling), the row above it is T.WALL in the same style, and a ring
// of T.WALL in that style goes round the lot. A wall standing in the room, one tile of T.WALL with floor in front of it
// (the end of a partition), is as high as one tile: the lower half of the same wall for its face, and its cut top behind. Which part a tile is follows from its neighbours.
import { TS, T, WS, wallRises } from "../content/tiles";
import { hash2 } from "../util";

type C3 = [number, number, number];
interface RoomMap { w: number; h: number; grid: Uint8Array; style: Uint8Array }

export const isRoomWS = (s: number) => s >= WS.PLASTER && s < 40 && s !== WS.RAMPART;
const k3 = (c: C3, f: number): C3 => [c[0] * f, c[1] * f, c[2] * f];
const mix = (a: C3, b: C3, k: number): C3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function noise(x: number, y: number, kx: number, ky: number, s: number): number {
  const fx = x / kx, fy = y / ky, x0 = Math.floor(fx), y0 = Math.floor(fy);
  let u = fx - x0, v = fy - y0;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
/** Pieces of uneven length along a run: [which, px into it, its length]. */
function piece(x: number, row: number, wide: number, vary: number, s: number): [number, number, number] {
  const off = Math.floor(hash2(row, s, 301) * wide), edge = (k: number) => k * wide + off + Math.floor(hash2(k, row * 5 + s, 302) * vary) - (vary >> 1);
  let k = Math.floor((x - off) / wide);
  if (x < edge(k)) k--; else if (x >= edge(k + 1)) k++;
  return [k, x - edge(k), edge(k + 1) - edge(k)];
}

const INK: C3 = [20, 15, 15];
/** An oak wall plate along the top of the wall, `y` 0..5 down it: the joists of the floor above rest in it. */
function plate(wx: number, y: number, warm: number): C3 {
  const g = 1 + (noise(wx, y, 19, 2, 303) - 0.5) * 0.22, f = g * warm;
  if (wx % 26 < 6 && y > 0 && y < 5) return k3([70, 48, 30], (wx % 26 === 0 ? 1.5 : wx % 26 === 5 ? 0.6 : y === 1 ? 1.4 : 1) * f);
  return k3([[146, 108, 68], [118, 85, 53], [100, 71, 44], [88, 61, 37], [66, 45, 28], [38, 26, 18]][y] as C3, f);
}
const STUD: C3[] = [[128, 94, 59], [108, 77, 48], [96, 67, 41], [82, 57, 35], [48, 33, 21]];

/** A pixel of a room's north wall, `y` 0 (ceiling) .. 31 (floor). */
export function wallPix(st: number, wx: number, y: number): C3 {
  const n = (hash2(wx, y, 304) - 0.5) * 7;
  if (y < 1 || y === 31) return INK;
  // the light in a room is low down: every wall is dimmer under the ceiling
  const high = 0.72 + Math.min(1, (y - 5) / 15) * 0.28;
  switch (st) {
    case WS.PLASTER: {
      if (y < 7) return plate(wx, y - 1, 1);
      const s = ((wx % 48) + 48) % 48;
      if (y < 22) {
        if (s < 5) return k3(STUD[s], y < 9 ? 0.7 : 1);
        // a curved brace up from every other stud to the plate
        const b = ((Math.floor(wx / 48) & 1) ? s - 5 : 47 - s), arch = Math.round(9 - (b / 13) ** 1.6 * 9) + 7;
        if (b < 13 && y < 20 && y >= arch + 3 - 3 && y <= arch + 3 && y > 6) return k3(STUD[y - arch], 0.94);
        let f = high * (0.95 + (noise(wx, y, 13, 7, 305) - 0.5) * 0.16) * (s === 5 ? 0.8 : s === 47 ? 1.03 : 1) * (y < 9 ? 0.78 : 1);
        if (hash2(wx >> 1, y >> 1, 306) < 0.03) f *= 0.9;
        return [204 * f + n, 188 * f + n, 156 * f + n * 0.8];
      }
      if (y < 25) return [[152, 112, 70], [106, 75, 46], [46, 31, 21]][y - 22] as C3;
      if (y === 30) return [58, 40, 26];
      const a = ((wx % 6) + 6) % 6, q = hash2(Math.floor(wx / 6), 7, 307);
      return k3([96, 67, 41], (a === 0 ? 1.26 : a === 5 ? 0.5 : 0.92 + q * 0.18) * (y === 25 ? 0.7 : 1) * (0.94 + hash2(wx, y >> 2, 308) * 0.12));
    }
    case WS.PANEL: {
      // walnut, floor to ceiling: a moulded cornice, tall raised fields, a dado, low fields under it
      if (y < 5) return y === 1 ? [146, 104, 66] : y === 2 ? [110, 76, 48] : y === 3 ? ((wx >> 1) & 1 ? [128, 90, 57] : [46, 31, 22]) : [36, 25, 18];
      if (y === 20) return [146, 104, 66]; if (y === 21) return [104, 72, 45]; if (y === 22) return [38, 26, 19]; if (y >= 29) return y === 29 ? [104, 72, 45] : [70, 48, 31];
      const a = ((wx % 18) + 18) % 18, top = y < 20 ? 5 : 23, bot = y < 20 ? 19 : 28, r = y - top, q = bot - y;
      if (a < 3) return k3([92, 63, 40], a === 0 ? 1.24 : a === 2 ? 0.74 : 1);
      if (r < 1 || q < 1) return k3([92, 63, 40], r < 1 ? 1.1 : 0.86);
      if (a === 3 || r === 1) return [40, 27, 20];
      if (a === 17 || q === 1) return [122, 86, 55];
      if (a === 5 || r === 3) return k3([116, 81, 51], high);
      if (a === 15 || q === 3) return k3([58, 39, 26], 1);
      const grain = Math.sin(y * 0.9 + Math.sin(wx * 0.5) * 1.4 + hash2(Math.floor(wx / 18), 2, 309) * 20) * 0.08;
      return k3([84, 57, 36], (1 + grain) * high + n * 0.004);
    }
    case WS.BRICK: {
      if (y < 7) return k3(plate(wx, y - 1, 1), 0.62);
      if (y > 27) return y === 28 ? [138, 130, 116] : y === 29 ? [104, 98, 88] : [72, 67, 61];
      const j = Math.floor((y - 7) / 3), r = (y - 7) % 3, sh = wx + (j & 1 ? 4 : 0), a = ((sh % 8) + 8) % 8, k = Math.floor(sh / 8);
      const soot = 1 - Math.max(0, (20 - y) / 20) * 0.5 * (0.5 + noise(wx, y, 23, 9, 310));
      if (r === 2 || a === 7) return k3([52, 40, 37], soot);
      const q = hash2(k, j, 311), base: C3 = q < 0.14 ? [88, 54, 50] : q > 0.86 ? [160, 98, 70] : [134, 74, 55];
      return k3(base, (0.86 + hash2(k, j, 312) * 0.24) * (r === 0 ? 1.14 : 0.94) * (a === 0 ? 1.06 : 1) * soot);
    }
    case WS.LOGS: {
      if (y < 5) return plate(wx, y, 0.92);
      const j = Math.floor((y - 5) / 7), r = (y - 5) % 7, [k, a, w] = piece(wx, j, 84, 30, 313), f = (0.9 + hash2(k, j, 314) * 0.2) * high;
      if (r === 6) return noise(wx, j, 6, 1, 315) > 0.52 ? k3([82, 88, 48], 0.8) : [32, 22, 16]; // moss for caulking
      if (a === 0 || a === w - 1) return [36, 25, 18];
      return k3([142, 102, 63], f * [1.2, 1.12, 1, 0.86, 0.7, 0.52][r] * (hash2(wx >> 2, j * 9 + r, 316) < 0.18 ? 0.86 : 1) * (noise(wx, j * 5 + r, 17, 2, 317) > 0.72 ? 0.84 : 1));
    }
    case WS.TARRED: {
      if (y < 6) return plate(wx, y, 0.72);
      const s = ((wx % 64) + 64) % 64;
      if (s < 5) return k3(STUD[s], 0.78);
      const j = Math.floor((y - 6) / 5), r = (y - 6) % 5, [k, a] = piece(wx, j, 34, 12, 318);
      const f = (0.88 + hash2(k, j, 319) * 0.26) * [0.5, 0.92, 1, 1.02, 1.3][r] * (a === 0 ? 0.5 : 1) * high * (s === 5 ? 0.7 : 1);
      // tide marks: the marsh has been in here, more than once
      return mix(k3([98, 78, 58], f), k3([110, 116, 104], f), y > 21 ? Math.max(0, noise(wx, y, 15, 3, 320) - 0.4) * 0.8 : 0);
    }
    case WS.RUBBLE: {
      // fieldstone under so many coats of limewash that only the joints still show
      if (y < 6) return plate(wx, y, 0.9);
      const j = Math.floor((y - 6) / 6), r = (y - 6) % 6, [k, a, w] = piece(wx, j, 12, 7, 321), id = k * 31 + j;
      const wash: C3 = [198, 190, 170], base = 0.86 + hash2(id, 1, 322) * 0.16, damp = y > 24 ? 1 - (y - 24) * 0.05 : 1;
      if (r === 5 || a === w - 1 || ((r === 0 || r === 4) && (a === 0 || a === w - 2) && hash2(id, r, 323) < 0.6)) return k3([142, 132, 114], high * damp * (0.9 + n * 0.012));
      const f = base * high * damp * (r === 0 ? 1.08 : r === 4 ? 0.88 : 1) * (a === 0 ? 1.03 : a === w - 2 ? 0.93 : 1);
      return hash2(wx >> 1, y >> 1, 324) < 0.04 ? k3([128, 118, 100], f) : k3(wash, f);
    }
  }
  // WS.STONE: warm dressed ashlar between a moulded cornice and a plinth
  if (y < 6) return ([[190, 180, 160], [162, 152, 134], [126, 118, 103], [92, 85, 75], [50, 45, 41]] as C3[])[y - 1];
  if (y > 27) return y === 28 ? [172, 162, 144] : y === 29 ? [128, 120, 105] : [96, 89, 78];
  const j = Math.floor((y - 6) / 7), r = (y - 6) % 7, h = Math.min(7, 22 - j * 7), [k, a, w] = piece(wx, j, 17, 6, 325), id = k * 31 + j;
  if (r === h - 1 || a === w - 1) return k3([72, 65, 57], high);
  let f = (0.92 + hash2(id, 1, 326) * 0.16) * high * (0.96 + noise(wx, y, 9, 5, 327) * 0.08);
  if (r === 0) f *= 1.13; else if (r === h - 2) f *= 0.86;
  if (a === 0) f *= 1.07; else if (a === w - 2) f *= 0.9;
  return [138 * f + n * 0.5, 128 * f + n * 0.5, 112 * f + n * 0.4];
}

/** The top of a wall, cut through: what it is made of, seen from above. `d` px out from the room, `along` px down its run. */
export function cutPix(st: number, d: number, along: number): C3 {
  if (d === 0) return INK;
  if (d > 8) { const f = Math.max(0, 1 - (d - 9) / 5); return [15 + f * 5, 12 + f * 4, 17 + f * 4]; }
  if (d === 8) return [14, 11, 13];
  const lit = d === 1 ? 1.26 : d === 7 ? 0.68 : 1, g = 0.93 + hash2(along, d, 331) * 0.12;
  if (st === WS.STONE || st === WS.RUBBLE || st === WS.BRICK) {
    const [k, a, w] = piece(along, 1, st === WS.BRICK ? 5 : 13, st === WS.BRICK ? 1 : 6, 332), c: C3 = st === WS.BRICK ? [120, 70, 54] : st === WS.RUBBLE ? [146, 138, 120] : [136, 127, 112];
    if (a === w - 1) return k3([58, 52, 47], 1);
    return k3(c, lit * g * (0.88 + hash2(k, 2, 333) * 0.2) * (a === 0 ? 1.08 : 1));
  }
  // an oak plate, scarfed and pegged; tarred in the marsh, a rounded log in the wood
  const c: C3 = st === WS.TARRED ? [84, 67, 50] : st === WS.LOGS ? [128, 92, 57] : st === WS.PANEL ? [96, 66, 42] : [116, 83, 52], s = ((along % 58) + 58) % 58;
  if (s === 0) return k3(c, 0.4);
  if ((s === 4 || s === 53) && d === 4) return k3(c, 0.36);
  return k3(c, lit * g * (st === WS.LOGS ? [1, 1.05, 1.16, 1.12, 1, 0.84, 0.7][d - 1] : 1) * (noise(along, d, 15, 2, 334) > 0.66 ? 0.86 : 1));
}

/** The colour of a wall tile that belongs to a room's shell, or null for one that does not. */
export function roomPix(m: RoomMap, tx: number, ty: number, lx: number, ly: number): C3 | null {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= m.w || y >= m.h ? -1 : y * m.w + x), i = at(tx, ty), st = m.style[i];
  if (!isRoomWS(st)) return null;
  const face = (x: number, y: number) => { const j = at(x, y); return j >= 0 && m.grid[j] === T.FRONT && isRoomWS(m.style[j]); };
  if (m.grid[i] === T.FRONT) return wallPix(st, tx * TS + lx, ly + TS);
  if (m.grid[i] !== T.WALL) return null;
  if (face(tx, ty + 1)) return wallPix(st, tx * TS + lx, ly);
  const floor = (x: number, y: number) => { const j = at(x, y); return j >= 0 && m.grid[j] === T.FLOOR; };
  const front = (x: number, y: number) => { const j = at(x, y); return j >= 0 && m.grid[j] === T.WALL && isRoomWS(m.style[j]) && floor(x, y + 1); };
  if (front(tx, ty)) return (lx === 0 && floor(tx - 1, ty)) || (lx === 15 && floor(tx + 1, ty)) ? INK : wallPix(st, tx * TS + lx, ly + TS);
  const open = (x: number, y: number) => { const j = at(x, y); return j >= 0 && ((m.grid[j] === T.FLOOR && !wallRises(m, x, y + 1)) || face(x, y) || (m.grid[j] === T.WALL && face(x, y + 1))); };
  const L = open(tx - 1, ty) || front(tx - 1, ty), R = open(tx + 1, ty) || front(tx + 1, ty), U = open(tx, ty - 1), D = open(tx, ty + 1) || front(tx, ty + 1);
  let d = 99;
  if (L) d = Math.min(d, lx); if (R) d = Math.min(d, 15 - lx); if (U) d = Math.min(d, ly); if (D) d = Math.min(d, 15 - ly);
  if (!L && !U && open(tx - 1, ty - 1)) d = Math.min(d, Math.max(lx, ly));
  if (!R && !U && open(tx + 1, ty - 1)) d = Math.min(d, Math.max(15 - lx, ly));
  if (!L && !D && open(tx - 1, ty + 1)) d = Math.min(d, Math.max(lx, 15 - ly));
  if (!R && !D && open(tx + 1, ty + 1)) d = Math.min(d, Math.max(15 - lx, 15 - ly));
  return d === 99 ? null : cutPix(st, d, (L || R) && !(U || D) ? ty * TS + ly : tx * TS + lx);
}
