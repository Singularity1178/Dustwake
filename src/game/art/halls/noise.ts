// Shared helpers for the halls' paving and masonry. Presentation only.
import { hash2 } from "../../util";

export type C3 = [number, number, number];

export const mod = (a: number, b: number) => ((a % b) + b) % b;
export const mix = (a: C3, b: C3, k: number): C3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** `c` lifted (or lowered) by `k` on every channel. */
export const add = (c: C3, k: number): C3 => [c[0] + k, c[1] + k, c[2] + k];

/** Smooth value noise, 0..1, with features about `s` px across. */
export function vn(x: number, y: number, s: number, seed: number): number {
  const gx = x / s, gy = y / s, ix = Math.floor(gx), iy = Math.floor(gy);
  let fx = gx - ix, fy = gy - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** One slab of a running course: its id, the pixel's place in it, and its size. */
export interface Slab { id: number; u: number; v: number; w: number; h: number }

/**
 * Courses `H` px deep, cut into slabs about `L` px long whose ends wander by up
 * to `J` px (J < L), every course starting somewhere else.
 */
export function course(x: number, y: number, H: number, L: number, J: number, seed: number): Slab {
  const row = Math.floor(y / H);
  const xx = x + Math.floor(hash2(row, 3, seed) * L);
  const end = (k: number) => k * L + Math.floor((hash2(k, row, seed + 1) - 0.5) * J);
  let k = Math.floor(xx / L);
  if (xx < end(k)) k--; else if (xx >= end(k + 1)) k++;
  const x0 = end(k);
  return { id: (k * 7919 + row * 3037) | 0, u: xx - x0, v: mod(y, H), w: end(k + 1) - x0, h: H };
}

/** Irregular rounded stones about `cs` px across: distance to the nearest and second nearest seed, and the nearest's offset. */
export function cobbles(x: number, y: number, cs: number, seed: number) {
  const cx = Math.floor(x / cs), cy = Math.floor(y / cs);
  let d1 = 1e9, d2 = 1e9, id = 0, dx = 0, dy = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const px = (cx + i + hash2(cx + i, cy + j, seed)) * cs, py = (cy + j + hash2(cx + i, cy + j, seed + 1)) * cs;
    const d = Math.hypot(x - px, y - py);
    if (d < d1) { d2 = d1; d1 = d; id = (cx + i) * 131 + (cy + j); dx = x - px; dy = y - py; }
    else if (d < d2) d2 = d;
  }
  return { d1, d2, id, dx, dy };
}

/** Is this pixel on the crack running across a slab (from one long side to the other)? 1 the crack, 2 its lit lip. */
export function slabCrack(c: Slab, seed: number): 0 | 1 | 2 {
  const a = 0.15 + hash2(c.id, 7, seed) * 0.7, b = 0.15 + hash2(c.id, 8, seed) * 0.7;
  const wide = c.w >= c.h;
  const t = wide ? c.v / c.h : c.u / c.w;
  const across = wide ? c.u : c.v, size = wide ? c.w : c.h;
  const at = (a + (b - a) * t) * size + (vn(wide ? c.v : c.u, c.id & 255, 3, seed + 5) - 0.5) * 5;
  const d = across - Math.round(at);
  return d === 0 ? 1 : d === 1 ? 2 : 0;
}
