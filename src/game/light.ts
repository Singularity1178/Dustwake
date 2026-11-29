import { TS, isOpaqueT } from "./content/tiles";
import type { GolemLight } from "./content/gear";
import type { LightHabit } from "./content/daycycle";

/** Anything with a tile grid and its dimensions (an Area). */
export interface TileGrid { grid: Uint8Array; w: number; h: number }

export interface Light {
  x: number; y: number; rad: number;
  r: number; g: number; b: number;
  int: number; flick: number;
  id?: string;
  on: boolean;
  cur: number;
  seed: number;
  vis: Float32Array;
  ox: number; oy: number; n: number;
  vx: number; vy: number;
  /** Strength multiplier on top of `cur` (the golem's glow: a rune of glow burns brighter). Absent: 1. */
  glow?: number;
  /** The prop that emits this light and how its kind is tended (set only in `tended` areas): the host dims it by the hour. */
  owner?: string; habit?: LightHabit;
  /** Sky light: the colour it was authored with (its night colour). The host recolours it by the hour. */
  sky?: [number, number, number];
  /** Strength multiplier from the time of day (a tended lamp put out, a sunbeam's gain). Absent: 1. */
  day?: number;
}

export function makeLight(x: number, y: number, rad: number, col: [number, number, number], int: number, flick: number, id?: string): Light {
  return { x, y, rad, r: col[0], g: col[1], b: col[2], int, flick, id, on: true, cur: int, seed: Math.random() * 100, vis: new Float32Array(0), ox: 0, oy: 0, n: 0, vx: -999, vy: -999 };
}

/**
 * Give a light the golem's current glow (sim/gear.ts: golemGlow: its standard
 * glow, or what a worn rune of glow makes of it): radius, colour and strength.
 * A change of reach invalidates the traced visibility (`vx`), so the next trace
 * covers the new radius. Returns true if the radius or colour changed.
 */
export function applyGlow(L: Light, g: GolemLight): boolean {
  const changed = L.rad !== g.rad || L.r !== g.col[0] || L.g !== g.col[1] || L.b !== g.col[2];
  L.rad = g.rad; L.r = g.col[0]; L.g = g.col[1]; L.b = g.col[2];
  L.glow = g.int;
  if (changed) L.vx = -999;
  return changed;
}

export function computeVis(L: Light, area: TileGrid) {
  const { grid, w: MW, h: MH } = area;
  const R = Math.ceil(L.rad / TS) + 1;
  const ltx = Math.floor(L.x / TS), lty = Math.floor(L.y / TS);
  const n = 2 * R + 1;
  L.ox = ltx - R; L.oy = lty - R; L.n = n;
  if (L.vis.length !== n * n) L.vis = new Float32Array(n * n);
  const vis = L.vis;
  L.vx = L.x; L.vy = L.y;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const tx = L.ox + i, ty = L.oy + j;
      let v = 0;
      if (tx >= 0 && ty >= 0 && tx < MW && ty < MH) {
        const t = grid[ty * MW + tx];
        const x0 = tx * TS, y0 = ty * TS;
        let px: number, py: number;
        if (isOpaqueT(t)) {
          px = Math.min(Math.max(L.x, x0 + 1), x0 + 14);
          py = Math.min(Math.max(L.y, y0 + 1), y0 + 14);
        } else { px = x0 + 8; py = y0 + 8; }
        const dx = px - L.x, dy = py - L.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= L.rad + 16) {
          v = 1;
          const steps = Math.ceil(dist / 3);
          for (let s = 1; s < steps; s++) {
            const sx = L.x + (dx * s) / steps, sy = L.y + (dy * s) / steps;
            const cx = Math.floor(sx / TS), cy = Math.floor(sy / TS);
            if (cx === tx && cy === ty) break;
            if (cx === ltx && cy === lty) continue;
            if (isOpaqueT(grid[cy * MW + cx])) { v = 0; break; }
          }
        }
      }
      vis[j * n + i] = v;
    }
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** Contact shadow by receiver (floor, sprite, face, top): full on the floor, a touch on a sprite's foot, some up a wall's face. */
const AO_BY_RECV = new Float32Array([1, 0.4, 0.6, 0]);
/** Emissive brightness (0..255) below which nothing blooms. */
const BLOOM_KNEE = 90;
/** The most the bloom adds to a channel (0..255). */
const BLOOM_CAP = 84;

export class Lighting {
  ar: Float32Array; ag: Float32Array; ab: Float32Array;
  constructor(public W: number, public H: number) {
    this.ar = new Float32Array(W * H);
    this.ag = new Float32Array(W * H);
    this.ab = new Float32Array(W * H);
  }

  accumulate(lights: Light[], camX: number, camY: number) {
    const { W, H, ar, ag, ab } = this;
    ar.fill(0); ag.fill(0); ab.fill(0);
    for (const L of lights) {
      const k = L.cur * (L.glow ?? 1) * (L.day ?? 1);
      if (!L.on || L.cur <= 0.01 || k <= 0.004) continue;
      const rad = L.rad, rad2 = rad * rad;
      const x0 = Math.max(0, Math.floor(L.x - rad - camX)), x1 = Math.min(W - 1, Math.ceil(L.x + rad - camX));
      const y0 = Math.max(0, Math.floor(L.y - rad - camY)), y1 = Math.min(H - 1, Math.ceil(L.y + rad - camY));
      if (x0 > x1 || y0 > y1) continue;
      const n = L.n, vis = L.vis, ox = L.ox, oy = L.oy;
      const lr = L.r * k, lg = L.g * k, lb = L.b * k;
      for (let sy = y0; sy <= y1; sy++) {
        const wy = sy + camY;
        const dy = wy - L.y;
        const dy2 = dy * dy;
        if (dy2 >= rad2) continue;
        const gy = wy / TS - 0.5 - oy;
        const gy0 = Math.floor(gy);
        if (gy0 < 0 || gy0 >= n - 1) continue;
        const fy = gy - gy0;
        const r0 = gy0 * n, r1 = r0 + n;
        let i = sy * W + x0;
        for (let sx = x0; sx <= x1; sx++, i++) {
          const wx = sx + camX;
          const dx = wx - L.x;
          const d2 = dx * dx + dy2;
          if (d2 >= rad2) continue;
          const gx = wx / TS - 0.5 - ox;
          const gx0 = Math.floor(gx);
          if (gx0 < 0 || gx0 >= n - 1) continue;
          const fx = gx - gx0;
          const a0 = vis[r0 + gx0], a1 = vis[r0 + gx0 + 1], b0 = vis[r1 + gx0], b1 = vis[r1 + gx0 + 1];
          let v = (a0 + (a1 - a0) * fx) * (1 - fy) + (b0 + (b1 - b0) * fx) * fy;
          if (v <= 0.001) continue;
          v = v * v * (3 - 2 * v);
          let f = 1 - Math.sqrt(d2) / rad;
          f = f * f * v;
          ar[i] += f * lr; ag[i] += f * lg; ab[i] += f * lb;
        }
      }
    }
  }

  // ---- the bloom: the emissive layer, quartered, blurred, and laid back over the frame as a soft halo
  private bw = 0; private bh = 0;
  private bl = new Float32Array(0); private bt = new Float32Array(0); private bon = new Uint8Array(0);
  private bxi = new Int32Array(0); private bxw = new Float32Array(0);
  private vig: Float32Array | null = null;

  /** Fill the bloom buffer from the emissive pixels. Returns false when nothing glows (the compose skips it). */
  bloomFrom(emit: Uint8ClampedArray): boolean {
    const { W, H } = this, F = 4;
    const bw = Math.ceil(W / F), bh = Math.ceil(H / F);
    if (bw !== this.bw || bh !== this.bh) {
      this.bw = bw; this.bh = bh; this.bl = new Float32Array(bw * bh * 3); this.bt = new Float32Array(bw * bh * 3); this.bon = new Uint8Array(bw * bh);
      this.bxi = new Int32Array(W); this.bxw = new Float32Array(W);
      for (let x = 0; x < W; x++) { const f = (x + 0.5) / F - 0.5, i = Math.max(0, Math.min(bw - 2, Math.floor(f))); this.bxi[x] = i; this.bxw[x] = Math.max(0, Math.min(1, f - i)); }
    }
    const bl = this.bl, bt = this.bt, KN = BLOOM_KNEE;
    bl.fill(0);
    let any = false;
    // (every other pixel of every other row: the blur that follows cannot tell, and it is a quarter of the reads)
    for (let y = 0; y < H; y += 2) {
      const row = (y >> 2) * bw * 3;
      let o = y * W * 4;
      for (let x = 0; x < W; x += 2, o += 8) {
        const r = emit[o], g = emit[o + 1], b = emit[o + 2];
        // a soft threshold: only what glows bright (a flame, a lamp, a lit window, a rune) blooms; a broad faint glow
        // (a moonbeam, a dim ember) does not wash out into haze
        const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
        if (mx <= KN) continue;
        const s = (mx - KN) / mx, k = row + (x >> 2) * 3;
        bl[k] += r * s; bl[k + 1] += g * s; bl[k + 2] += b * s; any = true;
      }
    }
    if (!any) return false;
    // one pass of a separable 5-tap box (running sums, edges clamped) at quarter size: a tight halo, ~20 px across
    const n5 = 4 / (5 * F * F), n5b = 1 / 5;
    for (let pass = 0; pass < 1; pass++) {
      const kh = pass === 0 ? n5 : n5b;
      for (let y = 0; y < bh; y++) {
        const r0 = y * bw * 3;
        for (let c = 0; c < 3; c++) {
          let s = bl[r0 + c] * 3 + bl[r0 + Math.min(1, bw - 1) * 3 + c] + bl[r0 + Math.min(2, bw - 1) * 3 + c];
          for (let x = 0; x < bw; x++) {
            bt[r0 + x * 3 + c] = s * kh;
            s += bl[r0 + Math.min(bw - 1, x + 3) * 3 + c] - bl[r0 + Math.max(0, x - 2) * 3 + c];
          }
        }
      }
      for (let x = 0; x < bw; x++) for (let c = 0; c < 3; c++) {
        const col = x * 3 + c, st = bw * 3;
        let s = bt[col] * 3 + bt[Math.min(1, bh - 1) * st + col] + bt[Math.min(2, bh - 1) * st + col];
        for (let y = 0; y < bh; y++) {
          bl[y * st + col] = s * n5b;
          s += bt[Math.min(bh - 1, y + 3) * st + col] - bt[Math.max(0, y - 2) * st + col];
        }
      }
    }
    // which cells (with their right and lower neighbours) hold any bloom worth adding: the compose skips the rest
    const on = this.bon;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      let m = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const k = (Math.min(bh - 1, y + j) * bw + Math.min(bw - 1, x + i)) * 3;
        m = Math.max(m, bl[k], bl[k + 1], bl[k + 2]);
      }
      on[y * bw + x] = m > 0.6 ? 1 : 0;
    }
    return true;
  }

  /** A gentle darkening toward the corners (1 in the middle). */
  private vignette(): Float32Array {
    const { W, H } = this;
    if (this.vig && this.vig.length === W * H) return this.vig;
    const v = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = (x + 0.5) / W * 2 - 1, dy = (y + 0.5) / H * 2 - 1, r = Math.sqrt(dx * dx * 0.85 + dy * dy * 1.1);
      const t = Math.max(0, Math.min(1, (r - 0.45) / 0.85));
      v[y * W + x] = 1 - 0.12 * t * t * (3 - 2 * t);
    }
    return (this.vig = v);
  }

  /** `gain` scales every light against the ambient (daylight: a lamp at noon adds little; content/daycycle.ts: lampGain). */
  compose(scene: Uint8ClampedArray, emit: Uint8ClampedArray, out: Uint8ClampedArray, amb: [number, number, number], steps = 6, gain = 1, fx?: ComposeFx) {
    if (fx) { this.composeFx(scene, emit, out, amb, steps, gain, fx); return; }
    const { W, H, ar, ag, ab } = this;
    for (let y = 0; y < H; y++) {
      const brow = (y & 3) * 4;
      for (let x = 0; x < W; x++) {
        const i = y * W + x, o = i * 4;
        const b = BAYER[brow + (x & 3)];
        let qr = Math.floor((amb[0] + ar[i] * gain) * steps + b) / steps;
        let qg = Math.floor((amb[1] + ag[i] * gain) * steps + b) / steps;
        let qb = Math.floor((amb[2] + ab[i] * gain) * steps + b) / steps;
        if (qr > 1.5) qr = 1.5; if (qg > 1.5) qg = 1.5; if (qb > 1.5) qb = 1.5;
        out[o] = scene[o] * qr + emit[o];
        out[o + 1] = scene[o + 1] * qg + emit[o + 1];
        out[o + 2] = scene[o + 2] * qb + emit[o + 2];
        out[o + 3] = 255;
      }
    }
  }

  /**
   * The full compose (view/shadows.ts): the sky light less what the sun's shadows take (only on the floor, and
   * a touch blue, as shade is lit by the sky), the lamplight less what the lamps' shadows take (on the floor), both
   * less the contact shadow, a soft shoulder instead of a hard clip at the bright end, finer
   * dithered steps, a faint vignette, and the emissive layer's bloom laid over the top.
   */
  private composeFx(scene: Uint8ClampedArray, emit: Uint8ClampedArray, out: Uint8ClampedArray, amb: [number, number, number], steps: number, gain: number, fx: ComposeFx) {
    const { W, H, ar, ag, ab } = this;
    const sun = fx.any.sun ? fx.sun : null, lamp = fx.any.lamp ? fx.lamp : null, ao = fx.any.ao ? fx.ao : null, recv = fx.recv;
    const sunK = fx.sunK, aoK = fx.aoK, lampK = fx.lampK;
    const vig = fx.vignette ? this.vignette() : null;
    const bloom = fx.bloomK > 0 && this.bloomFrom(emit) ? this.bl : null;
    const bw = this.bw, bxi = this.bxi, bxw = this.bxw, bK = fx.bloomK, F = 4;
    const AO_BY = AO_BY_RECV, bon = this.bon;
    for (let y = 0; y < H; y++) {
      const brow = (y & 3) * 4;
      let by0 = 0, bwy = 0;
      if (bloom) { const f = (y + 0.5) / F - 0.5; by0 = Math.max(0, Math.min(this.bh - 2, Math.floor(f))); bwy = Math.max(0, Math.min(1, f - by0)); }
      for (let x = 0; x < W; x++) {
        const i = y * W + x, o = i * 4;
        const rc = recv[i];
        let aR = amb[0], aG = amb[1], aB = amb[2];
        if (sun && rc === 0) { const s = sun[i] * sunK; if (s > 0) { aR *= 1 - s; aG *= 1 - s * 0.94; aB *= 1 - s * 0.8; } }
        let lf = gain;
        if (lamp && rc === 0) lf *= 1 - lamp[i] * lampK;
        let lr = aR + ar[i] * lf, lg = aG + ag[i] * lf, lb = aB + ab[i] * lf;
        let m = 1;
        if (ao) m -= ao[i] * aoK * AO_BY[rc];
        if (vig) m *= vig[i];
        lr *= m; lg *= m; lb *= m;
        // a soft shoulder: past a little over full brightness light keeps rising, ever more slowly, to about 1.7
        if (lr > 1.1) lr = 1.1 + 0.6 * (1 - Math.exp((1.1 - lr) * 1.6667));
        if (lg > 1.1) lg = 1.1 + 0.6 * (1 - Math.exp((1.1 - lg) * 1.6667));
        if (lb > 1.1) lb = 1.1 + 0.6 * (1 - Math.exp((1.1 - lb) * 1.6667));
        const b = BAYER[brow + (x & 3)];
        const qr = Math.floor(lr * steps + b) / steps, qg = Math.floor(lg * steps + b) / steps, qb = Math.floor(lb * steps + b) / steps;
        let er = emit[o], eg = emit[o + 1], eb = emit[o + 2];
        if (bloom && bon[by0 * bw + bxi[x]]) {
          const bx0 = bxi[x], wx = bxw[x];
          const k00 = (by0 * bw + bx0) * 3, k01 = k00 + 3, k10 = k00 + bw * 3, k11 = k10 + 3;
          const w00 = (1 - wx) * (1 - bwy), w01 = wx * (1 - bwy), w10 = (1 - wx) * bwy, w11 = wx * bwy;
          // (capped: a broad bright glow, a lit circle, gets a halo, not a white-out)
          const gr = (bloom[k00] * w00 + bloom[k01] * w01 + bloom[k10] * w10 + bloom[k11] * w11) * bK;
          const gg = (bloom[k00 + 1] * w00 + bloom[k01 + 1] * w01 + bloom[k10 + 1] * w10 + bloom[k11 + 1] * w11) * bK;
          const gb = (bloom[k00 + 2] * w00 + bloom[k01 + 2] * w01 + bloom[k10 + 2] * w10 + bloom[k11 + 2] * w11) * bK;
          er += gr < BLOOM_CAP ? gr : BLOOM_CAP; eg += gg < BLOOM_CAP ? gg : BLOOM_CAP; eb += gb < BLOOM_CAP ? gb : BLOOM_CAP;
        }
        out[o] = scene[o] * qr + er;
        out[o + 1] = scene[o + 1] * qg + eg;
        out[o + 2] = scene[o + 2] * qb + eb;
        out[o + 3] = 255;
      }
    }
  }
}

/** What the full compose reads (view/shadows.ts: ShadowPass holds the masks; the world renderer sets the strengths). */
export interface ComposeFx {
  sun: Float32Array; lamp: Float32Array; ao: Float32Array; recv: Uint8Array;
  any: { sun: boolean; lamp: boolean; ao: boolean };
  /** How much of the sky light a full sun shadow takes, how much of the lamplight a full lamp shadow takes, how dark a full contact shadow is. */
  sunK: number; lampK: number; aoK: number;
  /** Bloom strength (0: none). */
  bloomK: number;
  vignette: boolean;
}
