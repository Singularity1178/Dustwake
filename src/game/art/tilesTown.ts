// Per-pixel tile styles of the market town: its pavings and floors (FS.SETT and
// up, indoors and out) and the wall round it (WS.RAMPART). art/tiles.ts calls in
// here for styles it does not know, so the dungeon's and the wild's pixels never
// move. The walls of its rooms are art/rooms.ts's.
// Presentation only.
import { TS, FS } from "../content/tiles";
import { hash2 } from "../util";

type C3 = [number, number, number];
const clampTo = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** Smooth value noise in [0, 1], a lattice point every (kx, ky) px. */
function soft(x: number, y: number, kx: number, ky: number, s: number): number {
  const fx = x / kx, fy = y / ky, x0 = Math.floor(fx), y0 = Math.floor(fy);
  let u = fx - x0, v = fy - y0;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** Town pavings and floors. Null for a style that is not one of them. `n` is the bake's per-pixel grain. */
export function townFloorPix(style: number, tx: number, ty: number, lx: number, ly: number, n: number): C3 | null {
  const wx = tx * TS + lx, wy = ty * TS + ly;
  switch (style) {
    case FS.SETT: {
      // dressed setts in running bond; the odd one sunk, the odd one polished pale by feet
      const row = Math.floor(wy / 5), off = row & 1 ? 4 : 0;
      const u = (wx + off) % 8, v = wy % 5;
      if (u === 7 || v === 4) return [40 + n * 0.3, 37, 36];
      const b = Math.floor((wx + off) / 8);
      const t = (hash2(b, row, 61) - 0.5) * 20;
      const k = (u === 0 || v === 0 ? 9 : 0) + (hash2(b, row, 62) < 0.07 ? -14 : 0) + (hash2(b, row, 63) > 0.93 ? 10 : 0);
      return [98 + t + n + k, 92 + t + n + k, 84 + t * 0.9 + n + k];
    }
    case FS.WEAVE: {
      // basket-weave brick: pairs of bricks, turned a quarter each block
      const bx = wx >> 3, by = wy >> 3, hz = (bx + by) & 1, u = wx & 7, v = wy & 7;
      if (hz ? v === 3 || v === 7 || u === 7 : u === 3 || u === 7 || v === 7) return [44, 34, 30];
      const id = hz ? v >> 2 : u >> 2;
      const t = (hash2(bx * 2 + id, by * 2 + hz, 64) - 0.5) * 26;
      const k = (hash2(bx * 2 + id, by, 65) < 0.1 ? -16 : 0) + ((hz ? v === 0 || v === 4 : u === 0 || u === 4) ? 8 : 0);
      return [118 + t + n + k, 78 + t * 0.7 + n + k, 60 + t * 0.5 + n + k];
    }
    case FS.BOARD: {
      // broad waxed boards laid east-west: butt joints staggered, long grain with a knot in it, a worn sheen down the middle
      const row = Math.floor(wy / 7), v = wy - row * 7, q0 = wx + Math.floor(hash2(row, 1, 66) * 46), seg = Math.floor(q0 / 46), q = q0 - seg * 46, id = seg * 17 + row * 5;
      if (v === 6) return [40, 26, 17];
      if (q === 0) return [46, 30, 19];
      const kx = 8 + Math.floor(hash2(id, 3, 70) * 30), knot = hash2(id, 2, 70) < 0.4 ? Math.hypot((q - kx) * 0.5, v - 3) : 9;
      const grain = soft(wx, wy * 3 + id * 40 + (knot < 4 ? (4 - knot) * 3 : 0), 17, 4, 67), t = (hash2(id, 1, 68) - 0.5) * 0.24;
      let f = 0.96 + t + (grain - 0.5) * 0.34 + (soft(wx, wy, 37, 29, 71) - 0.5) * 0.12;
      if (v === 0) f *= 1.14; else if (v === 5) f *= 0.86;
      if (knot < 0.8) f *= 0.5; else if (knot < 1.6) f *= 0.78;
      if ((q === 2 || q === 44) && (v === 1 || v === 4)) return [52, 40, 32];
      if (hash2(wx >> 2, wy, 69) < 0.05) f *= 0.88;
      return [122 * f + n * 0.4, 86 * f + n * 0.3, 53 * f + n * 0.3];
    }
    case FS.TILE: {
      // pale glazed octagons with a small blue stone set where four of them meet; the glaze throws back a broken streak of light
      const S = 12, u = ((wx % S) + S) % S, v = ((wy % S) + S) % S, du = Math.min(u, S - u), dv = Math.min(v, S - v), ix = Math.floor(wx / S), iy = Math.floor(wy / S);
      if (du + dv <= 3) return du + dv === 3 ? [58, 52, 60] : u + v < 3 || (u > 9 && v > 9) || dv === 0 ? [72, 96, 150] : [46, 64, 112];
      if (u === 0 || v === 0) return [98, 90, 84];
      const t = (hash2(ix, iy, 69) - 0.5) * 14, vein = Math.abs(Math.sin(wx * 0.23 + wy * 0.31 + Math.sin(wy * 0.4 + ix * 2) * 1.6)) < 0.08 ? -11 : 0;
      const k = t + vein + n * 0.4 + (u === 1 || v === 1 ? 12 : u === S - 1 || v === S - 1 ? -13 : 0) + (Math.abs(((wx + wy * 2) % 41) - 20) < 1.5 && hash2(wx >> 2, wy >> 1, 72) < 0.6 ? 11 : 0);
      return [160 + k, 152 + k, 138 + k];
    }
    case FS.SLAB: {
      // big flags in courses, no two the same length, their edges rubbed round and their faces dished by feet
      const row = Math.floor(wy / 15), v = wy - row * 15, off = Math.floor(hash2(row, 1, 73) * 24), edge = (k: number) => k * 24 + off + Math.floor(hash2(k, row, 74) * 13) - 6;
      let k = Math.floor((wx - off) / 24); if (wx < edge(k)) k--; else if (wx >= edge(k + 1)) k++;
      const u = wx - edge(k), w = edge(k + 1) - edge(k), id = k * 37 + row * 11, corner = Math.min(u, w - 2 - u) + Math.min(v, 13 - v) < 1;
      if (v === 14 || u === w - 1 || corner) return hash2(wx, wy, 75) < 0.12 ? [70, 72, 52] : [47, 43, 40];
      let f = 0.93 + hash2(id, 1, 76) * 0.16 + (soft(wx, wy, 15, 11, 77) - 0.5) * 0.14;
      if (v === 0 || u === 0) f *= 1.12; else if (v === 13 || u === w - 2) f *= 0.85;
      const dish = Math.hypot((u - w / 2) / (w / 2), (v - 7) / 7); if (dish < 0.55) f *= 1.04;
      const split = hash2(id, 2, 78); // one in a dozen is cracked, each its own way
      if (split < 0.08) { const lean = (split / 0.08 - 0.5) * 1.6, at = 7 + Math.round((u - w / 2) * lean + Math.sin(u * 0.9 + id) * 1.1); if (v === at) f *= 0.66; else if (v === at + 1) f *= 1.07; }
      const warm = hash2(id, 3, 79) - 0.5;
      return [(106 + warm * 9) * f + n * 0.6, (99 + warm * 4) * f + n * 0.6, (89 - warm * 6) * f + n * 0.5];
    }
    case FS.PAVER: {
      // engineering brick, laid in stretcher bond and trodden black; drifts of grey ash, a clinker here and there
      const row = Math.floor(wy / 6), v = wy - row * 6, sh = wx + (row & 1 ? 6 : 0), k = Math.floor(sh / 12), u = sh - k * 12, q = hash2(k, row, 80);
      const drift = clampTo((soft(wx, wy, 19, 13, 81) - 0.62) * 1.5, 0, 0.34), ash = v === 5 || u === 11 ? drift : hash2(wx, wy, 90) < drift * 1.3 ? 0.5 : 0;
      const mixIn = (c: C3): C3 => [c[0] + (108 - c[0]) * ash, c[1] + (103 - c[1]) * ash, c[2] + (98 - c[2]) * ash];
      if (v === 5 || u === 11) return mixIn([30, 25, 24]);
      let f = 0.84 + q * 0.32; if (v === 0) f *= 1.2; else if (v === 4) f *= 0.82; if (u === 0) f *= 1.08; else if (u === 10) f *= 0.88;
      if (hash2(wx, wy, 82) < 0.05) f *= 0.7;
      const c: C3 = q > 0.86 ? [104, 70, 58] : q < 0.2 ? [62, 55, 56] : [80, 63, 57];
      return mixIn([c[0] * f + n * 0.5, c[1] * f + n * 0.5, c[2] * f + n * 0.5]);
    }
    case FS.FENBOARD: {
      // wide dark planks, silver where they are dry; in the gaps between, now and then, the water underneath
      const row = Math.floor(wy / 9), v = wy - row * 9, q0 = wx + Math.floor(hash2(row, 1, 83) * 60), seg = Math.floor(q0 / 60), q = q0 - seg * 60, id = seg * 19 + row * 7;
      if (v === 8) return soft(wx, row, 13, 1, 84) > 0.66 ? (hash2(wx >> 1, row, 85) < 0.3 ? [96, 132, 128] : [30, 58, 62]) : [17, 14, 13];
      if (q === 0) return [20, 16, 14];
      const grain = soft(wx, wy * 3 + id * 30, 21, 4, 86), wet = clampTo((soft(wx, wy, 29, 19, 87) - 0.5) * 2.4, 0, 1);
      let f = 0.92 + (hash2(id, 1, 88) - 0.5) * 0.24 + (grain - 0.5) * 0.4;
      if (v === 0) f *= 1.16; else if (v === 7) f *= 0.8;
      if ((q === 3 || q === 57) && (v === 2 || v === 5)) return [38, 34, 32];
      const dry: C3 = [104 * f, 90 * f, 74 * f], damp: C3 = [66 * f, 55 * f, 46 * f], sheen = wet > 0.6 && hash2(wx >> 2, wy, 89) < 0.1 ? 18 : 0;
      return [dry[0] + (damp[0] - dry[0]) * wet + n * 0.4 + sheen, dry[1] + (damp[1] - dry[1]) * wet + n * 0.4 + sheen, dry[2] + (damp[2] - dry[2]) * wet + n * 0.4 + sheen];
    }
  }
  return null;
}

/** The south face of the town wall (16 px, top to bottom). A room's walls are art/rooms.ts's. */
export function rampartFacePix(tx: number, ty: number, lx: number, ly: number): C3 {
  const wx = tx * TS + lx, n = (hash2(wx, ty * 16 + ly, 8) - 0.5) * 8;
  // big weathered ashlar under a drip course: every block with its own tone and a lit arris, rain-streaked, moss creeping up from the foot
  if (ly < 3) return ly === 0 ? [150, 143, 130] : ly === 1 ? [112, 106, 96] : [44, 40, 38];
  const wy = ty * TS + ly, r = Math.floor((ly - 3) / 7), v = (ly - 3) % 7, off = r & 1 ? 9 : 0, edge = (k: number) => k * 18 + off + Math.floor(hash2(k, ty * 3 + r, 85) * 7) - 3;
  let k = Math.floor((wx - off) / 18); if (wx < edge(k)) k--; else if (wx >= edge(k + 1)) k++;
  const u = wx - edge(k), w = edge(k + 1) - edge(k), id = k * 7 + ty * 3 + r;
  const green = ly > 8 && soft(wx, wy, 9, 5, 91) > 0.74 - (ly - 8) * 0.045;
  if (v === 6 || u === w - 1) return green ? [44, 58, 32] : [38, 34, 33];
  if (green && hash2(wx, wy, 86) < 0.72) { const g = 0.8 + hash2(wx >> 1, wy >> 1, 92) * 0.5; return [60 * g, 80 * g, 40 * g]; }
  let f = 0.88 + hash2(id, 1, 93) * 0.22 + (soft(wx, wy, 11, 7, 94) - 0.5) * 0.14 - (hash2(wx >> 1, 5, 95) < 0.14 ? 0.1 : 0);
  if (v === 0) f *= 1.16; else if (v === 5) f *= 0.84;
  if (u === 0) f *= 1.08; else if (u === w - 2) f *= 0.88;
  return [116 * f + n * 0.5, 110 * f + n * 0.5, 100 * f + n * 0.4];
}

/** Neighbour bits for rampartTopPix: the sides and corners of a wall-walk tile that drop away from it. */
export const RAMPART_OPEN = { L: 1, R: 2, U: 4, D: 8, UL: 16, UR: 32, DL: 64, DR: 128 } as const;

/**
 * The top of the town wall: a paved wall-walk inside its parapets. `open` (RAMPART_OPEN bits) says which
 * sides are not wall-walk: each gets a 4 px parapet of merlons and gaps, and an inner corner of the ring
 * (only the diagonal open) gets the block that joins the two runs meeting there.
 */
export function rampartTopPix(tx: number, ty: number, lx: number, ly: number, open: number): C3 {
  const wx = tx * TS + lx, wy = ty * TS + ly, O = RAMPART_OPEN;
  const l = (open & O.L) !== 0 && lx < 4, r = (open & O.R) !== 0 && lx > 11, u = (open & O.U) !== 0 && ly < 4, d = (open & O.D) !== 0 && ly > 11;
  if (l || r || u || d) {
    // parapet: merlons and gaps, 4 px each along the run of the wall
    const along = l || r ? wy : wx;
    const outer = (l && lx === 0) || (r && lx === 15) || (u && ly === 0) || (d && ly === 15);
    const inner = (l && lx === 3) || (r && lx === 12) || (u && ly === 3) || (d && ly === 12);
    if (outer) return [30, 28, 28];
    // merlons eight px long with a gap of four between them, each capped, lit on its west and north
    const p = ((along % 12) + 12) % 12, k = 0.92 + hash2(Math.floor(along / 12), l ? 1 : r ? 2 : u ? 3 : 4, 96) * 0.18;
    if (p < 8) return p === 0 ? [168 * k, 160 * k, 146 * k] : p === 7 ? [72, 67, 63] : inner ? [82 * k, 77 * k, 72 * k] : [138 * k, 131 * k, 120 * k];
    return inner ? [44, 41, 40] : [86, 81, 75];
  }
  const cx = lx < 4 ? -1 : lx > 11 ? 1 : 0, cy = ly < 4 ? -1 : ly > 11 ? 1 : 0;
  if (cx && cy && open & (cy < 0 ? (cx < 0 ? O.UL : O.UR) : cx < 0 ? O.DL : O.DR)) {
    // the corner post where two parapets meet on the inside of the ring
    const edge = lx === 0 || lx === 15 || ly === 0 || ly === 15, lip = lx === 3 || lx === 12 || ly === 3 || ly === 12;
    return edge ? [30, 28, 28] : lip ? [70, 66, 62] : [128, 122, 112];
  }
  // the walk: flags in broken courses, dished down the middle by the watch, moss where nobody treads
  const row = Math.floor(wy / 9), v = wy - row * 9, sh = wx + (row & 1 ? 6 : 0), k = Math.floor(sh / 13), q = sh - k * 13;
  const moss = soft(wx, wy, 13, 11, 97);
  if (v === 8 || q === 12) return moss > 0.62 ? [52, 64, 38] : [48, 45, 43];
  if (moss > 0.78 && hash2(wx, wy, 98) < 0.4) return [68, 82, 48];
  let f = 0.88 + hash2(k, row, 88) * 0.2 + (soft(wx, wy, 17, 13, 99) - 0.5) * 0.12 + (hash2(wx, wy, 100) - 0.5) * 0.08;
  if (v === 0 || q === 0) f *= 1.12; else if (v === 7 || q === 11) f *= 0.87;
  // (the parapet stands over it: its shade falls along the wall's inner side)
  if ((open & O.L && lx < 7) || (open & O.U && ly < 7)) f *= 0.78;
  return [100 * f, 95 * f, 88 * f];
}
