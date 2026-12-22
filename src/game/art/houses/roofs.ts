// Roofs. A covering (slates, clay tiles, shingles, thatch, reed, turf) is a function of where a pixel is on the slope:
// `u` along the ridge, `v` down from it, in px. The two roof shapes lay a covering over their slopes and finish it: the
// ridge, the verges, the thickness of the eave, the sag of an old house's back. Presentation only.
//
// Light falls from the upper left, as everywhere: a long slope is brightest under its ridge and dims toward the eave;
// of two slopes falling east and west, the west one is lit and the east one is in its own shade.
import type { Building, RoofKind } from "../../content/town";
import { ridgeY } from "../../content/town";
import { clamp, hash2 } from "../../util";
import type { Raster } from "../raster";
import { css, cushion, mix, mul, noise, OAK, OUT, type C3 } from "./kit";

type Cover = (u: number, v: number, s: number) => C3;

/** Which upright joint a pixel falls after, for courses of uneven pieces: [piece, px into it, its width]. */
function piece(u: number, course: number, s: number, wide: number, vary: number): [number, number, number] {
  const off = Math.floor(hash2(course, s, 11) * wide);
  const edge = (k: number) => k * wide + off + Math.floor(hash2(k, course * 3 + s, 12) * vary) - (vary >> 1);
  let k = Math.floor((u - off) / wide);
  if (u < edge(k)) k--; else if (u >= edge(k + 1)) k++;
  return [k, u - edge(k), edge(k + 1) - edge(k)];
}

// ---------------------------------------------------------------- coverings
const SLATES: C3[][] = [
  [[64, 74, 88], [56, 66, 80], [74, 84, 97], [60, 68, 86], [70, 79, 85], [52, 60, 74]],
  [[72, 68, 88], [62, 60, 80], [82, 78, 97], [70, 64, 84], [65, 69, 89], [56, 54, 72]],
];
const slate = (pal: C3[]): Cover => (u, v, s) => {
  const j = Math.floor(v / 5), r = v - j * 5, [k, a, w] = piece(u, j, s, 7, 4), id = k * 31 + j * 977 + s;
  let f = [0.58, 0.92, 1, 1.06, 1.22][r];
  if (a === w - 1) f *= r ? 0.66 : 0.9; else if (a === 0 && r) f *= 1.08;
  const q = hash2(id, 2, 14);
  if (q < 0.06) f *= 0.76; else if (q > 0.95) f *= 1.15;
  if (r === 4 && a < 2 && hash2(id, 3, 15) < 0.14) f = 0.6; // a broken corner
  let c = mul(pal[(hash2(id, 1, 13) * pal.length) | 0], f * (0.93 + noise(u, v, 23, 17, s + 16) * 0.14));
  if (r > 0 && noise(u, v, 11, 7, s + 17) > 0.76 && hash2(u >> 1, v, 18) < 0.4) c = mix(c, [122, 126, 98], 0.34); // lichen
  return c;
};

const CLAY: C3[][] = [
  [[142, 68, 42], [128, 58, 36], [156, 80, 48], [116, 52, 36], [150, 74, 42], [134, 64, 44], [168, 96, 60]],
  [[146, 82, 46], [130, 68, 38], [160, 94, 54], [118, 60, 36], [152, 86, 48], [138, 78, 50], [172, 108, 66]],
];
const clay = (pal: C3[]): Cover => (u, v, s) => {
  // plain tiles, each rounded at the foot: laid over one another they read as scales
  const j = Math.floor(v / 5), r = v - j * 5, x = u + (j & 1 ? 3 : 0), k = Math.floor(x / 6), a = x - k * 6, id = k * 37 + j * 811 + s;
  let f = [0.6, 0.9, 1, 1.07, 1.2][r];
  if (r === 4 && (a === 0 || a === 5)) f = 0.5;
  else if (r === 3 && (a === 0 || a === 5)) f *= 0.78;
  else if (a === 0) f *= 1.05; else if (a === 5) f *= 0.8;
  const q = hash2(id, 2, 24);
  if (q < 0.07) f *= 0.72; // burnt dark in the kiln
  let c = mul(pal[(hash2(id, 1, 23) * pal.length) | 0], f * (0.9 + noise(u, v, 19, 15, s + 25) * 0.2));
  if ((r === 0 || a === 5) && noise(u, v, 15, 11, s + 26) > 0.62 && hash2(u, v, 27) < 0.55) c = mix(c, [74, 96, 42], 0.7); // moss in the laps
  return c;
};

const BOARDS: C3[][] = [
  [[110, 90, 64], [96, 78, 56], [122, 102, 76], [86, 70, 50], [104, 94, 76], [78, 64, 48]],
  [[98, 92, 78], [86, 80, 66], [110, 104, 90], [76, 70, 58], [94, 84, 66], [68, 64, 54]],
];
const shingle = (pal: C3[]): Cover => (u, v, s) => {
  // cleft boards of every width, none cut quite to the same length
  let j = Math.floor(v / 6);
  let [k, a, w] = piece(u, j, s, 5, 4);
  let r = v - j * 6;
  if (r === 0) { // the board above may hang a pixel lower than its neighbours
    const up = piece(u, j - 1, s, 5, 4);
    if (hash2(up[0], j - 1 + s, 34) < 0.45) { j--; [k, a, w] = up; r = 6; }
  }
  const id = k * 41 + j * 613 + s, long = r === 6 || (r === 5 && hash2(k, j + s, 34) >= 0.45);
  let f = long ? 1.2 : [0.5, 0.82, 0.97, 1, 1.04, 1.08][Math.min(5, r)];
  if (a === w - 1) f *= 0.62; else if (a === 0 && r > 1) f *= 1.09;
  if (hash2(u, id, 33) < 0.24) f *= 0.88; // grain
  if (hash2(id, 2, 35) < 0.05) f *= 0.62;
  return mul(pal[(hash2(id, 1, 32) * pal.length) | 0], f * (0.92 + noise(u, v, 21, 17, s + 36) * 0.16));
};

/** Straw ramps, deep shade to sunlit tip, with what new straw and damp straw pull them toward. */
interface Straw { ramp: C3[]; fresh: C3; damp: C3 }
const STRAWS: Record<"thatch" | "reed", Straw[]> = {
  thatch: [
    { ramp: [[62, 48, 22], [98, 78, 36], [130, 106, 50], [158, 132, 66], [188, 162, 88]], fresh: [206, 172, 86], damp: [74, 76, 40] },
    { ramp: [[56, 48, 30], [88, 76, 46], [116, 102, 62], [142, 127, 80], [168, 153, 102]], fresh: [184, 160, 90], damp: [66, 74, 44] },
  ],
  reed: [
    { ramp: [[50, 46, 34], [80, 74, 54], [108, 101, 74], [134, 127, 96], [162, 154, 120]], fresh: [176, 158, 108], damp: [58, 70, 50] },
    { ramp: [[54, 46, 32], [86, 74, 50], [114, 99, 68], [142, 125, 88], [170, 152, 110]], fresh: [186, 160, 100], damp: [62, 70, 46] },
  ],
};
const straw = ({ ramp, fresh, damp }: Straw, step: number): Cover => (u, v, s) => {
  // bundles laid in courses, each ending in a ragged fringe over the shade it throws on the one below
  const tip = (j: number) => (j + 1) * step + Math.floor(hash2(u >> 1, j + s, 41) * 4) + (hash2(u, j + s, 42) < 0.4 ? 1 : 0);
  let j = Math.floor(v / step) - 1;
  while (v >= tip(j)) j++;
  const above = tip(j) - 1 - v, below = v - tip(j - 1);
  const strand = hash2(u, Math.floor((v + hash2(u, 5, 43) * 9) / 5) + j * 17 + s, 44);
  const bundle = noise(u, j * 9, 5, 1, s + 45) - 0.5;
  let t = 2 + (strand - 0.5) * 2.7 + bundle * 1.5;
  if (above === 0) t += 1.1; else if (above === 1) t += 0.6;
  if (below === 0) t -= 2.1; else if (below === 1) t -= 1.4; else if (below === 2) t -= 0.6;
  let c = ramp[clamp(Math.round(t), 0, 4)];
  if (below === 0) c = mul(c, 0.74);
  const age = noise(u, v, 27, 19, s + 46);
  if (age > 0.68) c = mix(c, mul(fresh, 0.62 + t * 0.12), clamp((age - 0.68) * 2.4, 0, 0.5));
  else if (age < 0.34) c = mix(c, damp, clamp((0.34 - age) * 2, 0, 0.42));
  return c;
};

const TURF: C3[] = [[34, 50, 24], [48, 72, 30], [66, 96, 40], [90, 122, 52], [122, 150, 70]];
const turf: Cover = (u, v, s) => {
  // sods of long grass hanging down the slope, with whatever has seeded itself in them
  const step = 7, tip = (j: number) => (j + 1) * step + Math.floor(hash2(u >> 1, j + s, 51) * 5) - (hash2(u, j + s, 52) < 0.35 ? 2 : 0);
  let j = Math.floor(v / step) - 1;
  while (v >= tip(j)) j++;
  const above = tip(j) - 1 - v, below = v - tip(j - 1);
  let t = 1.7 + (hash2(u, (v >> 1) + j * 9 + s, 53) - 0.5) * 2.4 + (noise(u, v, 9, 7, s + 54) - 0.5) * 2.4;
  if (above <= 1) t += 1; if (below <= 0) t -= 1.7; else if (below === 1) t -= 1;
  let c = TURF[clamp(Math.round(t), 0, 4)];
  const dry = noise(u, v, 17, 13, s + 55);
  if (dry > 0.66) c = mix(c, [128, 112, 62], 0.4);
  const f = hash2(u, v, s + 56);
  if (f > 0.994) return [214, 206, 184]; if (f > 0.989) return [204, 168, 84]; if (f > 0.985) return [140, 100, 150];
  return c;
};

const COVERS: Record<Exclude<RoofKind, "flat">, Cover[]> = {
  slate: SLATES.map(slate), tile: CLAY.map(clay), shingle: BOARDS.map(shingle),
  thatch: STRAWS.thatch.map((x) => straw(x, 9)), reed: STRAWS.reed.map((x) => straw(x, 11)), turf: [turf],
};
const RIDGE: Record<Exclude<RoofKind, "flat">, [C3, C3, C3]> = {
  slate: [[148, 144, 138], [108, 106, 104], [66, 66, 70]], tile: [[196, 122, 78], [150, 80, 50], [92, 44, 32]],
  shingle: [[152, 126, 90], [106, 84, 58], [60, 46, 34]], thatch: [[206, 180, 104], [150, 124, 60], [84, 66, 32]],
  reed: [[180, 168, 128], [128, 116, 82], [70, 62, 44]], turf: [[204, 194, 176], [150, 138, 120], [84, 74, 62]],
};
/** Soft coverings are thick, round at the corners, and sag with the house. */
const isSoft = (k: RoofKind) => k === "thatch" || k === "reed" || k === "turf";

/** How far a roof overhangs its walls at the sides, and how far its eave hangs below the top of the front (px). */
export const overhang = (b: Building) => (isSoft(b.roof) ? 4 : 3);
export const eaveDrop = (b: Building) => (isSoft(b.roof) ? 4 : 2) + (b.low ? 6 : 0);

// ---------------------------------------------------------------- the long slope to the street (ridge east-west)
export function roofEW(p: Raster, b: Building, W: number, RH: number, seed: number, brows: readonly number[]) {
  const kind = b.roof as Exclude<RoofKind, "flat">, cover = COVERS[kind][b.tint % COVERS[kind].length], soft = isSoft(kind);
  const ov = overhang(b), foot = RH + eaveDrop(b), ridge = ridgeY(b), x0 = -ov, x1 = W + ov, [hi, md, lo] = RIDGE[kind];
  // an old roof sinks in the middle: straw and turf most, shingles a little, slate and tile not at all
  const sink = soft ? 2.4 : kind === "shingle" ? 1.4 : 0;
  const sag = (x: number) => Math.round(Math.sin(Math.PI * clamp((x - x0) / (x1 - x0), 0, 1)) * sink);
  /** Thatch lifts over the windows tucked under it. */
  const brow = (x: number) => { let k = 0; if (soft && !b.low) for (const c of brows) k = Math.max(k, 3.4 * (1 - ((x + 0.5 - c) / 8) ** 2)); return Math.max(0, Math.round(k)); };
  const inset = (x: number, y: number, bottom: number) => {
    if (!soft) return false;
    const d = Math.min(x - x0, x1 - 1 - x), t = bottom - y;
    return d < [7, 5, 3, 2, 2, 1, 1, 0][Math.min(7, Math.max(0, y))] || d < [4, 2, 1, 0][Math.min(3, Math.max(0, t))];
  };
  const len = foot - ridge;
  for (let x = x0; x < x1; x++) {
    const dy = sag(x), bottom = foot - brow(x), side = 1.05 - ((x - x0) / (x1 - x0)) * 0.12;
    for (let yy = 0; yy <= bottom; yy++) {
      const y = yy + dy >= bottom ? yy : yy + dy; // (the eave stays level; only what is above it sinks)
      if (inset(x, yy, bottom)) continue;
      const back = yy < ridge - 1;
      let c = back ? mul(cover(x, Math.round((ridge - yy) * 1.5), seed + 5), 0.62 + 0.1 * (yy / ridge)) : cover(x, yy - ridge + 1, seed);
      if (!back) {
        c = mul(c, side * (1.1 - 0.24 * ((yy - ridge) / len)));
        if (soft) {
          // the thickness of the eave: it catches the light where it turns over, then goes into its own shade
          const t = bottom - yy;
          if (t === 5) c = mul(c, 1.16); else if (t === 4) c = mul(c, 1.24);
          else if (t === 3) c = mul(c, 0.82); else if (t === 2) c = hash2(x, 2, seed) < 0.45 ? mul(md, 0.8) : mul(lo, 0.72);
          else if (t === 1) c = hash2(x, 3, seed) < 0.4 ? mul(lo, 0.95) : mul(lo, 0.5);
        }
      }
      p.dot(x, y, c[0], c[1], c[2]);
    }
    // the ridge
    const y = ridge + dy;
    if (soft && kind !== "turf") {
      // a second coat of straw along the ridge, cut in scallops at its lower edge and pinned with hazel
      const scallop = [0, 1, 2, 3, 3, 2, 1, 0][((x - x0) % 8 + 8) % 8], hem = y + 5 + scallop;
      for (let yy = y - 3; yy <= hem; yy++) {
        const s = hash2(x, (yy + (x & 3)) >> 2, seed + 61), k = yy < y ? 0.72 : yy === y ? 1.14 : 1.06 - (yy - y) * 0.025;
        const c = mul(mix(hi, md, s), k); p.dot(x, yy, c[0], c[1], c[2]);
      }
      p.dot(x, hem, lo[0] * 0.8, lo[1] * 0.8, lo[2] * 0.8); p.tone(x, hem + 1, 1, 1, 0.6); p.tone(x, hem + 2, 1, 1, 0.82);
      if (((x - x0) % 8 + 8) % 8 < 7) { p.r(x, y + 1, 1, 1, "#5a4020"); p.r(x, y + 5, 1, 1, "#5a4020"); }
      const z = ((x - x0) % 8 + 8) % 8; if (z > 0 && z < 4) p.p(x, y + 1 + z, "#6e5028"); else if (z >= 4 && z < 7) p.p(x, y + 8 - z, "#6e5028");
    } else if (kind === "turf") {
      // birch poles laid along the top to hold the sods down
      for (let k = 0; k < 4; k++) { const c = mul([hi, md, hi, lo][k], hash2(x >> 1, k, seed + 62) < 0.22 ? 0.5 : 1); p.dot(x, y - 2 + k, c[0], c[1], c[2]); }
      p.tone(x, y + 2, 1, 1, 0.6);
    } else {
      const step = kind === "shingle" ? 17 : 8, z = (((x - x0) % step) + step) % step, joint = z === step - 1;
      const rows: C3[] = kind === "tile" ? [md, hi, md, lo] : [mul(hi, 0.86), hi, md, lo];
      rows.forEach((c, k) => { const q = mul(c, joint ? 0.6 : (z === 0 ? 1.1 : 1) * (0.94 + hash2(x, k, seed + 63) * 0.12)); p.dot(x, y - 2 + k, q[0], q[1], q[2]); });
      p.dot(x, y + 2, 24, 18, 20); p.tone(x, y + 3, 1, 1, 0.66); p.tone(x, y + 4, 1, 1, 0.86);
    }
  }
  if (kind === "turf") for (let x = x0 + 5; x < x1 - 4; x += 13) for (let k = -4; k <= 5; k++) { p.p(x + (k >> 1), ridge + sag(x) + k, "#a89a84"); p.p(x + (k >> 1) + 1, ridge + sag(x) + k, "#4e4438"); }
  if (!soft) verges(p, b, x0, x1, ridge, foot, sag);
  outline(p, x0, x1, 0, foot + 1, soft);
  if (kind === "shingle" || soft) weather(p, b, x0 + 4, x1 - 5, ridge + 9, foot - 5, seed);
  else if (kind === "tile") weather(p, b, x0 + 5, x1 - 6, foot - 14, foot - 4, seed);
}

/** The boards (or, on a stone house, the coping) that finish the two open ends of a hard roof. */
function verges(p: Raster, b: Building, x0: number, x1: number, ridge: number, foot: number, sag: (x: number) => number) {
  const coped = b.wall === "stone" || b.wall === "rubble" || b.wall === "brick";
  for (let y = 0; y <= foot; y++) {
    const seam = coped ? y % 9 === 8 : y === ridge + 1;
    const l = coped ? ["#beb8aa", "#a8a296", "#8a847a"] : ["#8c6640", "#6f4e30", "#4a3220"], rr = coped ? ["#8a847a", "#746e66", "#544f4a"] : ["#573a22", "#4a3220", "#2e2014"];
    for (let i = 0; i < 3; i++) { p.p(x0 + i, y + sag(x0), seam ? "#4a4640" : l[i]); p.p(x1 - 3 + i, y + sag(x1), seam ? "#3a3632" : rr[i]); }
    p.tone(x0 + 3, y, 1, 1, 0.7);
  }
  // the ends of the ridge: a finial, or the coping's apex stone; and a kneeler where the coping meets the eave
  for (const x of [x0, x1 - 5]) {
    if (coped) { p.r(x - 1, ridge - 4, 7, 6, OUT); p.r(x, ridge - 3, 5, 4, "#a8a296"); p.r(x, ridge - 3, 5, 1, "#ccc6b8"); p.r(x + 3, ridge - 2, 2, 3, "#7c766c"); p.r(x - 1, foot - 3, 7, 5, OUT); p.r(x, foot - 2, 5, 3, "#a8a296"); p.r(x, foot - 2, 5, 1, "#ccc6b8"); }
    else { p.r(x, ridge - 5, 5, 6, OUT); p.r(x + 1, ridge - 4, 3, 4, "#6f4e30"); p.r(x + 1, ridge - 4, 1, 4, "#a07c50"); p.r(x + 1, ridge - 4, 3, 1, "#b08a5a"); }
  }
}

// ---------------------------------------------------------------- two slopes and a gable to the street (ridge north-south)
/** How far the gable rises above the top of the front. */
export const gableRise = (b: Building, RH: number) => Math.max(12, Math.min(RH - 12, Math.round(b.w * 16 * 0.21)));

export function roofNS(p: Raster, b: Building, W: number, RH: number, seed: number) {
  const kind = b.roof as Exclude<RoofKind, "flat">, cover = COVERS[kind][b.tint % COVERS[kind].length], soft = isSoft(kind);
  const ov = overhang(b), G = gableRise(b, RH), drop = eaveDrop(b), hw = W / 2 + ov, cx = W / 2, [hi, md, lo] = RIDGE[kind];
  const thick = soft ? 6 : 4, behind = Math.min(8, G - 4), x0 = -ov, x1 = W + ov;
  const coped = b.wall === "stone" || b.wall === "rubble";
  for (let x = x0; x < x1; x++) {
    const d = Math.abs(x + 0.5 - cx), f = d / hw, west = x < cx;
    const top = Math.round(behind * (soft ? f * f : f)) + (soft && f > 0.93 ? 2 : 0), rake = Math.round(RH - G + (G + drop) * f);
    for (let y = top; y <= rake; y++) {
      const t = rake - y;
      let c: C3;
      if (t < thick) {
        // the raking edge over the gable: cut straw ends, a stone coping or a carved board
        if (soft) c = t === thick - 1 ? mul(hi, west ? 1 : 0.76) : t === thick - 2 ? mul(md, west ? 1.05 : 0.74) : mul(hash2(x, t, seed) < 0.45 ? md : lo, (west ? 0.86 : 0.66) * (t < 2 ? 0.66 : 1));
        else if (coped) c = mul([[84, 80, 74], [128, 122, 112], [160, 154, 143], [190, 184, 172]][t] as C3, (west ? 1 : 0.74) * (y % 7 === 0 ? 0.6 : 1));
        else c = mul([[42, 28, 18], [87, 58, 34], [111, 78, 48], [146, 108, 68]][t] as C3, west ? 1 : 0.7);
      } else {
        c = mul(cover(y - top + 60, Math.floor(d), seed + (west ? 0 : 50)), west ? 1.12 - f * 0.14 : 0.76 - f * 0.1);
        if (t === thick) c = mul(c, 0.7);
        if (y - top < 2) c = mul(c, 0.8);
      }
      p.dot(x, y, c[0], c[1], c[2]);
    }
    // the shade of the overhang on the gable wall
    for (let k = 1; k <= 5; k++) p.tone(x, rake + k, 1, 1, [0.42, 0.52, 0.66, 0.8, 0.92][k - 1]);
  }
  // the ridge, seen from above: a lit side and a dark one
  const c0 = Math.floor(cx);
  for (let y = 0; y < RH - G - 1; y++) {
    const w = soft ? 5 : 3, z = y % (soft ? 8 : 9), hem = soft ? [0, 1, 2, 2, 2, 1, 0, 0][z] : 0;
    for (let i = -w - hem; i < w + hem; i++) {
      const edge = i === -w - hem || i === w + hem - 1;
      const c = edge ? mul(lo, 0.8) : mul(i < 0 ? (i > -2 ? hi : mix(hi, md, 0.4)) : i < 2 ? md : mix(md, lo, 0.4), !soft && z === 8 ? 0.62 : 0.94 + hash2(i, y >> 1, seed + 71) * 0.12);
      p.dot(c0 + i, y, c[0], c[1], c[2]);
    }
    p.tone(c0 + w + hem, y, 2, 1, 0.68);
    if (soft && kind !== "turf" && z < 7) { p.p(c0 - 4, y, "#6e5028"); p.p(c0 + 3, y, "#4a3418"); }
  }
  outline(p, x0, x1, 0, RH + drop + 1, soft);
  // the apex: crossed barge ends, or a ball of stone
  const ay = RH - G;
  if (coped) { p.r(c0 - 3, ay - 4, 6, 7, OUT); p.r(c0 - 2, ay - 3, 4, 5, "#a8a296"); p.r(c0 - 2, ay - 3, 3, 1, "#d0cabc"); p.r(c0 + 1, ay - 2, 1, 4, "#7c766c"); }
  else if (!soft) { p.r(c0 - 2, ay - 5, 4, 8, OUT); p.r(c0 - 1, ay - 4, 2, 6, "#8c6640"); p.p(c0 - 1, ay - 4, "#c09a68"); }
  if (kind === "shingle" || soft) weather(p, b, x0 + 4, x1 - 5, 8, RH - G - 2, seed);
}

// ---------------------------------------------------------------- shared finishing
/** A dark line wherever the painted roof stops, heavier below than above. */
function outline(p: Raster, x0: number, x1: number, y0: number, y1: number, soft: boolean) {
  const edge: [number, number, boolean][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x < x1; x++) {
    if (!p.has(x, y)) continue;
    if (!p.has(x, y - 1) || !p.has(x - 1, y)) edge.push([x, y, false]);
    else if (!p.has(x + 1, y)) edge.push([x, y, true]);
  }
  for (const [x, y, dark] of edge) p.p(x, y, dark || !soft ? OUT : "#2a2214");
}

/** The dark line under a level eave (the wall is already painted behind it, so there is no silhouette to find). */
export function eaveLine(p: Raster, b: Building, W: number, RH: number, brows: readonly number[]) {
  const soft = isSoft(b.roof), ov = overhang(b), foot = RH + eaveDrop(b);
  for (let x = -ov; x < W + ov; x++) {
    let k = 0;
    if (soft && !b.low) for (const c of brows) k = Math.max(k, 3.4 * (1 - ((x + 0.5 - c) / 8) ** 2));
    const y = foot - Math.max(0, Math.round(k));
    if (p.has(x, y)) p.p(x, y, OUT);
    if (x >= 0 && x < W) for (let j = 1; j <= 6; j++) p.tone(x, y + j, 1, 1, [0.4, 0.5, 0.62, 0.74, 0.86, 0.94][j - 1]);
  }
  // rafter ends under a hard eave
  if (!soft && b.wall !== "stone" && b.wall !== "brick") for (let x = 4; x < W - 4; x += 7) { p.r(x, foot + 1, 2, 2, "#4a3220"); p.p(x, foot + 1, "#7a5634"); }
}

/** Moss where the wet sits, in drifts rather than specks; a fern or two on the oldest. */
function weather(p: Raster, b: Building, x0: number, x1: number, y0: number, y1: number, seed: number) {
  const lush = b.roof === "turf" ? 0.4 : b.roof === "tile" ? 0.5 : 1;
  for (let y = y0; y < y1; y += 5) for (let x = x0; x < x1; x += 7) {
    const k = noise(x, y, 26, 14, seed + 81), h = hash2(x, y, seed + 82);
    if (k < 0.6 || h > (k - 0.52) * 2.2 * lush) continue;
    cushion(p, x + ((h * 97) % 5 | 0), y + ((h * 53) % 4 | 0), 2 + ((h * 31) % 3 | 0), 1 + ((h * 71) % 2 | 0), seed + x);
    if (h < 0.2) cushion(p, x + 4 + ((h * 41) % 3 | 0), y + 1 + ((h * 37) % 3 | 0), 3, 1, seed + y);
  }
}

/** Soot down the slope from a stack, and the shade the stack throws to its right. */
export function stackShade(p: Raster, cx: number, y: number, foot: number) {
  for (let i = 0; i < 16 && y + i < foot; i++) {
    const k = 1 - i / 16;
    for (let x = 0; x < 11; x++) p.tone(cx - 4 + x + Math.round(i * 0.75), y + i, 1, 1, 1 - 0.36 * k);
    for (let x = -4; x < 4; x++) if (hash2(cx + x, y + i, 83) < k * 0.5) p.tone(cx + x, y + i, 1, 1, 0.84);
  }
}

/** A dormer: a small gable standing out of the long slope over one window (its panes at cx-2..cx+1, sill-5..sill). */
export function dormer(p: Raster, b: Building, cx: number, sill: number, seed: number, wall: C3) {
  const kind = b.roof as Exclude<RoofKind, "flat">, cover = COVERS[kind][b.tint % COVERS[kind].length], [hi, , lo] = RIDGE[kind];
  // its shade on the slope, then the cheeks and front
  for (let j = 0; j < 14; j++) for (let i = 0; i < 6; i++) p.tone(cx + 8 + i, sill - 9 + j, 1, 1, 0.56 + i * 0.07);
  p.r(cx - 7, sill - 9, 14, 12, OUT);
  for (let y = sill - 9; y <= sill + 1; y++) for (let x = cx - 6; x < cx + 6; x++) { const c = mul(wall, (x < cx - 4 ? 1.08 : x > cx + 3 ? 0.76 : 0.94) * (0.95 + hash2(x, y, seed) * 0.1)); p.dot(x, y, c[0], c[1], c[2]); }
  // the roof over it, its two little slopes meeting at a ridge that runs back into the big one
  for (let i = -9; i <= 8; i++) {
    const d = i < 0 ? -i - 1 : i, rake = sill - 15 + Math.round(d * 0.95), top = sill - 21 + Math.round(d * 0.7);
    for (let y = top; y <= rake; y++) {
      const t = rake - y, c = t === 0 ? [20, 16, 22] as C3 : t < 3 ? mul(t === 2 ? hi : lo, i < 0 ? 1 : 0.72) : mul(cover(y + 40, d, seed + 9), i < 0 ? 1.16 : 0.74);
      p.dot(cx + i, y, c[0], c[1], c[2]);
    }
    p.p(cx + i, top - 1, OUT);
    if (d < 6) { p.tone(cx + i, rake + 1, 1, 1, 0.5); p.tone(cx + i, rake + 2, 1, 1, 0.76); }
  }
  p.r(cx - 1, sill - 21, 1, 7, css(hi)); p.r(cx, sill - 21, 1, 7, css(mul(hi, 0.7)));
  // the window
  p.r(cx - 4, sill - 7, 8, 8, OUT); p.r(cx - 3, sill - 6, 6, 6, OAK.l); p.r(cx - 3, sill - 6, 6, 1, OAK.g);
  p.r(cx - 2, sill - 5, 4, 5, "#141e2a"); p.r(cx - 2, sill - 3, 4, 1, OAK.m); p.p(cx - 2, sill - 5, "#6a8aa2"); p.p(cx - 1, sill - 5, "#3e566c"); p.p(cx - 2, sill - 4, "#3e566c");
  p.r(cx - 5, sill + 1, 10, 1, "#a8a296"); p.r(cx - 5, sill + 2, 10, 1, OUT);
  // lead dressed over the slates at its foot
  p.r(cx - 7, sill + 3, 14, 1, "#7a8490"); p.r(cx - 7, sill + 4, 14, 1, "rgba(0,0,0,0.35)");
}

/** A brick (or, on a stone house, a stone) stack with a corbelled cap. `ty` is the top of its cap. */
export function stack(p: Raster, b: Building, cx: number, ty: number) {
  const stone = b.wall === "stone" || b.wall === "rubble", c: C3 = stone ? [126, 120, 110] : [116, 68, 54];
  p.r(cx - 6, ty + 2, 12, 15, OUT);
  for (let y = ty + 3; y < ty + 16; y++) for (let x = cx - 5; x < cx + 5; x++) {
    const j = Math.floor((y - ty) / 3), r = (y - ty) % 3, a = (x - cx + 5 + (j & 1 ? 2 : 0)) % 5;
    const k = r === 2 || a === 4 ? 0.52 : (0.84 + hash2(Math.floor((x - cx + 5 + (j & 1 ? 2 : 0)) / 5), j + b.x, 91) * 0.36) * (r === 0 ? 1.12 : 1);
    const soot = 1 - Math.max(0, 1 - (y - ty) / 11) * 0.34 * (0.6 + hash2(x, y, 92) * 0.7);
    const q = mul(c, k * soot * (x < cx - 3 ? 1.2 : x > cx + 1 ? 0.7 : 1)); p.dot(x, y, q[0], q[1], q[2]);
  }
  // the cap, two courses out from the shaft, sooty round the flue; lead at the foot
  p.r(cx - 7, ty - 1, 14, 5, OUT); p.r(cx - 6, ty, 12, 2, stone ? "#aca698" : "#96604a"); p.r(cx - 6, ty, 12, 1, stone ? "#c8c2b4" : "#b47c5e"); p.r(cx - 6, ty + 2, 12, 1, stone ? "#7c766c" : "#6e3a2a");
  p.r(cx + 3, ty, 3, 3, "rgba(20,12,16,0.3)"); p.r(cx - 3, ty, 6, 1, "#2a201e");
  p.r(cx - 6, ty + 16, 12, 2, "#5e6874"); p.r(cx - 6, ty + 16, 12, 1, "#8c98a4"); p.r(cx - 6, ty + 18, 12, 1, OUT);
}
