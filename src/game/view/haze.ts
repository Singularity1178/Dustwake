// The haze that lies in a house where the golem cannot see (view/roofs.ts lays it; docs/world/buildings.md: what is seen of a
// house). A pale, slow murk: it says "you cannot see in here", where a flat dark said "there is nothing here".
//
// It is a square of cloud that repeats, tied to the world and not to the screen, in a few flat tones parted by the pattern
// the light bands are cut with. It takes the colour of the hour, and no lamp's light. Pure; no DOM.
import { BAYER } from "../light";
import { hash2 } from "../util";

/** Px across the square that repeats. */
export const HAZE = 128;
/** The thinnest and the thickest of it in full daylight. (No part of it may reach light.ts: BLOOM_KNEE, or it would glow.) */
const THIN = [45, 49, 59], THICK = [76, 81, 90];
/** Flat tones it is drawn in, and px a second it drifts. */
const TONES = 5, DRIFT = 2.5;
/** The share of its daylight colour it keeps in no light at all. */
const LEAST = 0.14;

/** Smooth noise that repeats every HAZE px, `nx` by `ny` lumps to the square. */
function lumps(nx: number, ny: number, seed: number): Float32Array {
  const out = new Float32Array(HAZE * HAZE), s = (k: number) => k * k * (3 - 2 * k), v = (x: number, y: number) => hash2((x % nx) + seed * 57, (y % ny) + seed * 131);
  for (let y = 0; y < HAZE; y++) for (let x = 0; x < HAZE; x++) {
    const fx = (x / HAZE) * nx, fy = (y / HAZE) * ny, ix = Math.floor(fx), iy = Math.floor(fy), kx = s(fx - ix), ky = s(fy - iy);
    const a = v(ix, iy), b = v(ix, iy + 1), top = a + (v(ix + 1, iy) - a) * kx;
    out[y * HAZE + x] = top + (b + (v(ix + 1, iy + 1) - b) * kx - top) * ky;
  }
  return out;
}

export class Haze {
  /** Its colour by px (0xBBGGRR), rows of HAZE; and a number that changes with it. */
  readonly px = new Uint32Array(HAZE * HAZE);
  ver = 0;
  private key = "";
  private layers: [Float32Array, Float32Array] | null = null;

  /** Bring it up to the time `t` (s) and to the light of the hour (r, g, b: 1 is full day). */
  update(t: number, light: readonly number[]) {
    const step = Math.floor(t * DRIFT), grey = (light[0] + light[1] + light[2]) / 3;
    // (it takes less of the hour's colour than the ground does, and is never so dark that it reads as a hole)
    const tone = (k: number, c: number) => Math.round((THIN[c] + (THICK[c] - THIN[c]) * k) * Math.min(1, LEAST + (1 - LEAST) * (grey + (light[c] - grey) * 0.4)));
    const tones = Array.from({ length: TONES }, (_, i) => (tone(i / (TONES - 1), 2) << 16) | (tone(i / (TONES - 1), 1) << 8) | tone(i / (TONES - 1), 0));
    const key = `${step}|${tones.join()}`;
    if (key === this.key) return;
    this.key = key; this.ver++;
    const [a, b] = (this.layers ??= [lumps(3, 5, 1), lumps(6, 10, 2)]), M = HAZE - 1;
    // (two layers going past each other, so that it turns over and does not merely slide)
    const ax = step & M, bx = (HAZE * 4096 - (step >> 1)) & M, by = (step >> 2) & M;
    for (let y = 0; y < HAZE; y++) for (let x = 0; x < HAZE; x++) {
      const v = a[y * HAZE + ((x + ax) & M)] * 0.62 + b[((y + by) & M) * HAZE + ((x + bx) & M)] * 0.38;
      const k = Math.min(1, Math.max(0, (v - 0.22) / 0.56)) * (TONES - 1);
      this.px[y * HAZE + x] = tones[Math.min(TONES - 1, Math.floor(k * 0.999 + BAYER[(y & 3) * 4 + (x & 3)]))];
    }
  }
}
