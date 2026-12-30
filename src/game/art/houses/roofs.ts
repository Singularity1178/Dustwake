// The roof of the golem stands (index.ts): shingles on one long slope to the street. The covering is a function of where a
// pixel is on the slope (`u` along the ridge, `v` down from it, in px); the roof lays it, and finishes it: the ridge, the
// verges, the sag of an old back. Light falls from the upper left, as everywhere. Presentation only.
import { ridgeY, type Building } from "../../content/town";
import { clamp, hash2 } from "../../util";
import type { Raster } from "../raster";
import { cushion, mul, noise, OUT, type C3 } from "./kit";

type Cover = (u: number, v: number, s: number) => C3;

/** Which upright joint a pixel falls after, for courses of uneven pieces: [piece, px into it, its width]. */
function piece(u: number, course: number, s: number, wide: number, vary: number): [number, number, number] {
  const off = Math.floor(hash2(course, s, 11) * wide);
  const edge = (k: number) => k * wide + off + Math.floor(hash2(k, course * 3 + s, 12) * vary) - (vary >> 1);
  let k = Math.floor((u - off) / wide);
  if (u < edge(k)) k--; else if (u >= edge(k + 1)) k++;
  return [k, u - edge(k), edge(k + 1) - edge(k)];
}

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

const COVERS = BOARDS.map(shingle), RIDGE: C3[] = [[152, 126, 90], [106, 84, 58], [60, 46, 34]];

/** How far a roof overhangs its walls at the sides, and how far its eave hangs below the top of the front (px). */
export const overhang = (_b: Building) => 3;
const eaveDrop = (b: Building) => 2 + (b.low ? 6 : 0);

export function shingleRoof(p: Raster, b: Building, W: number, RH: number, seed: number) {
  const cover = COVERS[b.tint % COVERS.length], ov = overhang(b), foot = RH + eaveDrop(b), ridge = ridgeY(b), x0 = -ov, x1 = W + ov, [hi, md, lo] = RIDGE;
  // an old roof sinks in the middle
  const sag = (x: number) => Math.round(Math.sin(Math.PI * clamp((x - x0) / (x1 - x0), 0, 1)) * 1.4), len = foot - ridge;
  for (let x = x0; x < x1; x++) {
    const dy = sag(x), side = 1.05 - ((x - x0) / (x1 - x0)) * 0.12;
    for (let yy = 0; yy <= foot; yy++) {
      const y = yy + dy >= foot ? yy : yy + dy; // (the eave stays level; only what is above it sinks)
      const c = yy < ridge - 1 ? mul(cover(x, Math.round((ridge - yy) * 1.5), seed + 5), 0.62 + 0.1 * (yy / ridge)) : mul(cover(x, yy - ridge + 1, seed), side * (1.1 - 0.24 * ((yy - ridge) / len)));
      p.dot(x, y, c[0], c[1], c[2]);
    }
    // the ridge
    const y = ridge + dy, z = (((x - x0) % 17) + 17) % 17;
    [mul(hi, 0.86), hi, md, lo].forEach((c, k) => { const q = mul(c, z === 16 ? 0.6 : (z === 0 ? 1.1 : 1) * (0.94 + hash2(x, k, seed + 63) * 0.12)); p.dot(x, y - 2 + k, q[0], q[1], q[2]); });
    p.dot(x, y + 2, 24, 18, 20); p.tone(x, y + 3, 1, 1, 0.66); p.tone(x, y + 4, 1, 1, 0.86);
  }
  verges(p, x0, x1, ridge, foot, sag);
  outline(p, x0, x1, 0, foot + 1);
  weather(p, x0 + 4, x1 - 5, ridge + 9, foot - 5, seed);
  // the dark line under the eave (the front is already painted behind it), its shade, and the ends of the rafters
  for (let x = x0; x < x1; x++) {
    if (p.has(x, foot)) p.p(x, foot, OUT);
    if (x >= 0 && x < W) for (let j = 1; j <= 6; j++) p.tone(x, foot + j, 1, 1, [0.4, 0.5, 0.62, 0.74, 0.86, 0.94][j - 1]);
  }
  for (let x = 4; x < W - 4; x += 7) { p.r(x, foot + 1, 2, 2, "#4a3220"); p.p(x, foot + 1, "#7a5634"); }
}

/** The boards that finish the two open ends of the roof, and a finial on each end of its ridge. */
function verges(p: Raster, x0: number, x1: number, ridge: number, foot: number, sag: (x: number) => number) {
  const l = ["#8c6640", "#6f4e30", "#4a3220"], r = ["#573a22", "#4a3220", "#2e2014"];
  for (let y = 0; y <= foot; y++) {
    const seam = y === ridge + 1;
    for (let i = 0; i < 3; i++) { p.p(x0 + i, y + sag(x0), seam ? "#4a4640" : l[i]); p.p(x1 - 3 + i, y + sag(x1), seam ? "#3a3632" : r[i]); }
    p.tone(x0 + 3, y, 1, 1, 0.7);
  }
  for (const x of [x0, x1 - 5]) { p.r(x, ridge - 5, 5, 6, OUT); p.r(x + 1, ridge - 4, 3, 4, "#6f4e30"); p.r(x + 1, ridge - 4, 1, 4, "#a07c50"); p.r(x + 1, ridge - 4, 3, 1, "#b08a5a"); }
}

/** A dark line wherever the painted roof stops, heavier below than above. */
function outline(p: Raster, x0: number, x1: number, y0: number, y1: number) {
  const edge: [number, number][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x < x1; x++) {
    if (!p.has(x, y)) continue;
    if (!p.has(x, y - 1) || !p.has(x - 1, y) || !p.has(x + 1, y)) edge.push([x, y]);
  }
  for (const [x, y] of edge) p.p(x, y, OUT);
}

/** Moss where the wet sits, in drifts rather than specks; a fern or two on the oldest. */
function weather(p: Raster, x0: number, x1: number, y0: number, y1: number, seed: number) {
  for (let y = y0; y < y1; y += 5) for (let x = x0; x < x1; x += 7) {
    const k = noise(x, y, 26, 14, seed + 81), h = hash2(x, y, seed + 82);
    if (k < 0.6 || h > (k - 0.52) * 2.2) continue;
    cushion(p, x + ((h * 97) % 5 | 0), y + ((h * 53) % 4 | 0), 2 + ((h * 31) % 3 | 0), 1 + ((h * 71) % 2 | 0), seed + x);
    if (h < 0.2) cushion(p, x + 4 + ((h * 41) % 3 | 0), y + 1 + ((h * 37) % 3 | 0), 3, 1, seed + y);
  }
}
