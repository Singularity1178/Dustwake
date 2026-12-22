// What the house painters share: noise, the outline, the growth that takes hold of old walls. Presentation only.
import { hash2, type Rng } from "../../util";
import type { Raster } from "../raster";

export type C3 = [number, number, number];
export const OUT = "#141016";
/** Room round a house's footprint for what overhangs it: eaves at the sides, the ridge behind, the doorstep in front (px). */
export const PAD = { l: 8, t: 8, r: 8, b: 12 } as const;

export const OAK = { d: "#2a1c12", m: "#3e2a1a", l: "#573a22", h: "#6f4e30", g: "#8c6640" };
export const PAINT = ["#6e2a2a", "#2e4a6a", "#3a5a3a", "#7a5e24", "#4a3266", "#2e5a5a"];
export const LEAVES = ["#24401c", "#345a26", "#4a7632", "#6a9640", "#8ab252"];

export const mul = (c: C3, k: number): C3 => [c[0] * k, c[1] * k, c[2] * k];
export const mix = (a: C3, b: C3, k: number): C3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const css = (c: C3) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

/** Smooth value noise in [0, 1], a lattice point every (kx, ky) px. */
export function noise(x: number, y: number, kx: number, ky: number, s: number): number {
  const fx = x / kx, fy = y / ky, x0 = Math.floor(fx), y0 = Math.floor(fy);
  let u = fx - x0, v = fy - y0;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** A cushion of moss: domed, lit from the upper left, its shade falling below it. Only lands on what is already painted. */
export function cushion(p: Raster, x: number, y: number, rx: number, ry: number, seed: number) {
  for (let j = -ry; j <= ry + 1; j++) for (let i = -rx; i <= rx; i++) {
    const wob = (hash2(x + i, y + j, seed) - 0.5) * 0.5, e = (i * i) / (rx * rx + 0.4) + (j * j) / (ry * ry + 0.4) + wob;
    if (!p.has(x + i, y + j)) continue;
    if (j === ry + 1) { if (Math.abs(i) < rx * 0.8) p.tone(x + i, y + j, 1, 1, 0.68); continue; }
    if (e > 1) continue;
    const l = -i * 0.35 - j * 0.6 + (hash2(x + i, y + j, seed + 1) - 0.5) * 1.6;
    const [r, g, b] = l > 1.2 ? [110, 126, 62] : l > 0.2 ? [84, 102, 48] : l > -0.8 ? [64, 82, 38] : [44, 60, 30];
    p.tint(x + i, y + j, r, g, b, 0.82);
  }
}

/** Ivy up a wall from (x, foot): a stem that forks as it climbs, thick with leaves at the bottom and thin at the top. */
export function ivy(p: Raster, r: Rng, x: number, foot: number, tall: number, spread: number, lean: number) {
  const leaf = (lx: number, ly: number) => {
    if (!p.has(lx, ly)) return;
    const k = (r() * 5) | 0;
    p.p(lx + 1, ly + 1, "#182c14"); p.p(lx, ly, LEAVES[k]);
    if (r() < 0.6) p.p(lx + 1, ly, LEAVES[Math.max(0, k - 1)]);
    if (r() < 0.45) p.p(lx, ly + 1, LEAVES[Math.max(0, k - 2)]);
  };
  for (let y = 0; y < tall; y++) {
    const t = y / tall, wide = spread * (1 - t * 0.55) * (0.7 + noise(y, x, 5, 5, 61) * 0.7), cx = x + lean * t * tall * 0.25;
    if (hash2(x, y, 60) < 0.7) p.p(Math.round(cx), foot - y, "#3a2a1a");
    for (let k = 0; k < 1 + wide * 0.62; k++) leaf(Math.round(cx + (r() - 0.5) * wide * 1.7), foot - y);
  }
}

/** Grass, dock and small stones along the foot of a wall, so that a house grows out of its ground. */
export function footing(p: Raster, r: Rng, x0: number, x1: number, y: number, thick: number, gaps: readonly [number, number][]) {
  for (let x = x0; x < x1; x++) {
    if (gaps.some(([a, b]) => x >= a && x <= b)) continue;
    const k = r();
    if (k < thick) {
      const h = 1 + ((r() * 4) | 0), c = [["#3a5e2c", "#5c8a40"], ["#4e7a3a", "#7aa04e"], ["#2f4d24", "#4a7034"]][(r() * 3) | 0];
      p.r(x, y - h + 1, 1, h, c[0]); p.p(x, y - h + 1, c[1]);
      if (r() < 0.3) p.p(x + (r() < 0.5 ? 1 : -1), y - h, c[1]);
    } else if (k > 0.965) {
      p.r(x, y, 3, 2, "#5e5850"); p.r(x, y, 2, 1, "#8a847a"); p.r(x, y + 2, 3, 1, "rgba(0,0,0,0.3)");
    }
  }
}
