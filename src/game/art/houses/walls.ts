// The masonry of the towers (index.ts): coursed stone, a function of the pixel. Presentation only.
import { hash2, hex } from "../../util";
import { mul, noise, type C3 } from "./kit";

export type Wall = (x: number, y: number) => C3;

export const STONE = ["#8c8478", "#868a90", "#9a8c72", "#9c968c", "#7c7880"];

/** Coursed stone. `heights`: the courses there are to choose from (joint included); `round`: corners knocked off, as in fieldstone. */
function coursed(seed: number, top: number, bottom: number, heights: number[], wide: number, vary: number, tones: C3[], joint: C3, round: number): Wall {
  const n = Math.max(1, bottom - top), row = new Int16Array(n), at = new Int16Array(n), tall = new Int16Array(n);
  for (let y = 0, j = 0; y < n; j++) {
    const h = heights[(hash2(j, seed, 21) * heights.length) | 0];
    for (let i = 0; i < h && y + i < n; i++) { row[y + i] = j; at[y + i] = i; tall[y + i] = h; }
    y += h;
  }
  return (x, y) => {
    const q = Math.min(n - 1, Math.max(0, y - top)), j = row[q], r = at[q], h = tall[q];
    const off = Math.floor(hash2(j, seed, 22) * wide), edge = (k: number) => k * wide + off + Math.floor(hash2(k, j * 7 + seed, 23) * vary) - (vary >> 1);
    let k = Math.floor((x - off) / wide);
    if (x < edge(k)) k--; else if (x >= edge(k + 1)) k++;
    const a = x - edge(k), w = edge(k + 1) - edge(k), id = k * 29 + j * 613 + seed;
    const dirt = 0.9 + noise(x, y, 9, 7, seed + 24) * 0.2;
    if (r === h - 1 || a === w - 1) return mul(joint, dirt);
    const corner = (r === 0 || r === h - 2) && (a === 0 || a === w - 2);
    if (corner && hash2(id, r * 3 + a, 25) < round) return mul(joint, dirt);
    let f = (0.9 + hash2(id, 1, 26) * 0.22) * (0.94 + noise(x, y, 27, 15, seed + 27) * 0.12);
    if (r === 0) f *= 1.15; else if (r === h - 2) f *= 0.84;
    if (a === 0) f *= 1.07; else if (a === w - 2) f *= 0.9;
    const g = hash2(x, y, seed + 28);
    if (g < 0.07) f *= 0.87; else if (g > 0.95) f *= 1.1;
    return mul(tones[(hash2(id, 2, 29) * tones.length) | 0], f);
  };
}
const spread = (c: string): C3[] => { const [r, g, b] = hex(c); return [[r, g, b], [r * 0.93, g * 0.93, b * 0.97], [r * 1.07, g * 1.05, b], [r * 0.98, g * 0.95, b * 0.9], [r * 1.03, g * 1.04, b * 1.06]]; };
/** A tower's front, from `top` to its foot, in the stone of its tint. */
export const ashlar = (tint: number, top: number, foot: number, seed: number): Wall =>
  coursed(seed, top, foot, [7, 7, 6], 14, 4, spread(STONE[tint % STONE.length]), mul(hex(STONE[tint % STONE.length]), 0.46), 0.1);
