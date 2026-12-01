import { TS, T, isOpaqueT } from "./content/tiles";
import { propDef } from "./content/props";
import type { GolemLight } from "./content/gear";
import type { LightHabit } from "./content/daycycle";

/**
 * Anything with a tile grid and its dimensions (an Area). `tvar` and `propsIn` (an Area has both) let soft light
 * blocking see broken pillars and the props that stand in a light's way; without them only tiles block.
 */
export interface TileGrid {
  grid: Uint8Array; w: number; h: number;
  tvar?: Uint8Array;
  propsIn?: (x0: number, y0: number, x1: number, y1: number) => Iterable<{ id: string; kind: string; x: number; y: number }>;
}

/**
 * Presentation options of the light trace (Settings > Display > Graphics: view/gfx.ts sets them). `soft`: soft light
 * blocking, so pillars, rubble and the tall props (shelves, statues, forges, trees...) dim the light behind them
 * instead of stopping it dead or letting it through. It is traced into `Light.svis` beside the hard `vis`, which
 * stays exactly as it was: golem vision, the sim's reads and the tests see no change.
 */
export const lightOpts = { soft: false };

/** How much light a tall prop lets past (soft light blocking): a bookshelf is nearly a wall, a crate a low obstacle. */
export const PROP_LIGHT_TRANS: Record<string, number> = {
  bookshelf: 0.34, shelfrow: 0.4, statue: 0.38, keepstatue: 0.38, marketcross: 0.42,
  forge: 0.32, smithforge: 0.32, fireplace: 0.36, hearth: 0.38, throne: 0.4, altar: 0.45,
  well: 0.44, stonestack: 0.42, boulder: 0.42, outcrop: 0.4, wallstub: 0.4, standingstone: 0.42,
  tree: 0.52, towntree: 0.52, stall: 0.5, wagon: 0.55, cart: 0.58, counter: 0.52, bar: 0.5,
  crate: 0.62, barrel: 0.64, chest: 0.66, storage_chest: 0.66, workbench: 0.62, table: 0.66,
  longtable: 0.64, maptable: 0.64, runetable: 0.64, loom: 0.58, kegrack: 0.5, armordisplay: 0.58,
};
/** Soft light blocking by tile: a pillar lets a little past its edges, a broken one half, a heap of rubble more. */
const PILLAR_TRANS = 0.16, BROKEN_PILLAR_TRANS = 0.5, RUBBLE_TRANS = 0.56;
/** What stops light dead even with soft blocking. */
const hardOpaque = (t: number) => t === T.WALL || t === T.CRACKED || t === T.LOCKED || t === T.THICKET;
let transBuf = new Float32Array(0);

export interface Light {
  x: number; y: number; rad: number;
  r: number; g: number; b: number;
  int: number; flick: number;
  id?: string;
  on: boolean;
  cur: number;
  seed: number;
  vis: Float32Array;
  /** Soft light blocking (lightOpts.soft): the same grid as `vis`, dimmed by pillars, rubble and tall props. */
  svis?: Float32Array;
  ox: number; oy: number; n: number;
  vx: number; vy: number;
  /** Strength multiplier on top of `cur` (the golem's glow: a rune of glow burns brighter). Absent: 1. */
  glow?: number;
  /** The prop that emits this light and how its kind is tended (set only in `tended` areas): the host dims it by the hour. */
  owner?: string; habit?: LightHabit;
  /** The prop or actor that holds this light (its caster id): it throws no shadow from it (view/shadows.ts: ShadowPass.lamps). */
  src?: string;
  /**
   * Where the light stands on the ground (area px, y), when that is not where it shines from: a lamp's head is drawn
   * above the foot of its post, and shadows lean away from the foot, not the head. Absent: `y`.
   */
  gy?: number;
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
  (L as any).ver = ((L as any).ver ?? 0) + 1;
  // soft light blocking: how much each tile of the window lets through (tiles, then the props standing on them)
  const soft = lightOpts.soft;
  let svis: Float32Array | null = null, trans: Float32Array | null = null;
  if (soft) {
    if (!L.svis || L.svis.length !== n * n) L.svis = new Float32Array(n * n);
    svis = L.svis;
    if (transBuf.length < n * n) transBuf = new Float32Array(n * n);
    trans = transBuf;
    trans.fill(1, 0, n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const tx = L.ox + i, ty = L.oy + j;
      if (tx < 0 || ty < 0 || tx >= MW || ty >= MH) continue;
      const t = grid[ty * MW + tx];
      if (t === T.PILLAR) trans[j * n + i] = area.tvar?.[ty * MW + tx] === 1 ? BROKEN_PILLAR_TRANS : PILLAR_TRANS;
      else if (t === T.RUBBLE) trans[j * n + i] = RUBBLE_TRANS;
    }
    if (area.propsIn) {
      const pad = L.rad + 16;
      for (const p of area.propsIn(L.x - pad, L.y - pad, L.x + pad, L.y + pad)) {
        const tr = PROP_LIGHT_TRANS[p.kind];
        if (tr === undefined || p.id === (L.src ?? L.owner)) continue;
        const box = propDef(p.kind).box;
        if (!box) continue;
        const hw = box[0] * 0.46, hd = Math.max(4, box[1]);
        const x0 = p.x - hw, x1 = p.x + hw, y0 = p.y - hd, y1 = p.y;
        // (a light inside the thing's own footprint, a candle on a table, is not blocked by it)
        if (L.x >= x0 - 2 && L.x <= x1 + 2 && L.y >= y0 - 2 && L.y <= y1 + 2) continue;
        const i0 = Math.floor((x0 + 2) / TS) - L.ox, i1 = Math.floor((x1 - 2) / TS) - L.ox, j0 = Math.floor((y0 + 1) / TS) - L.oy, j1 = Math.floor((y1 - 1) / TS) - L.oy;
        for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) if (trans[j * n + i] > tr) trans[j * n + i] = tr;
      }
    }
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const tx = L.ox + i, ty = L.oy + j;
      let v = 0, sv = 0;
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
          v = 1; sv = 1;
          let last = -1;
          const steps = Math.ceil(dist / 3);
          for (let s = 1; s < steps; s++) {
            const sx = L.x + (dx * s) / steps, sy = L.y + (dy * s) / steps;
            const cx = Math.floor(sx / TS), cy = Math.floor(sy / TS);
            if (cx === tx && cy === ty) break;
            if (cx === ltx && cy === lty) continue;
            const ct = grid[cy * MW + cx];
            if (!trans) { if (isOpaqueT(ct)) { v = 0; break; } continue; }
            // (soft: the hard answer as before, and beside it the light dimmed by each soft tile it passes once)
            if (isOpaqueT(ct)) { v = 0; if (hardOpaque(ct)) { sv = 0; break; } }
            const ci = (cy - L.oy) * n + (cx - L.ox);
            if (ci !== last) { last = ci; sv *= trans[ci]; if (sv < 0.02) { sv = 0; if (v === 0) break; } }
          }
        }
      }
      vis[j * n + i] = v;
      if (svis) svis[j * n + i] = sv;
    }
}

const SH = new Float32Array(4096).map((_, i) => 1.1 + 0.6 * (1 - Math.exp((-(i + 0.5) / 512) * 1.6667)));
/** The 4x4 ordered dither the light bands are cut with (also read by the GPU compose: view/gpu/shaders.ts). */
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/**
 * The lamplight left of `lit` (one channel) under the lamps' shadows. `blocked` is the light the shadows keep off the
 * pixel, each its own light's (the physical shadow: the other lights still fill it). `floor` is the least share of the
 * lamplight the shadows there take whatever else shines on it (view/shadows.ts): a lamp far off adds little beside a
 * near one, and taking exactly that little away is a shadow nobody sees, though the eye reads even a faint second
 * shadow. The shadows take the larger of the two, so a lamp alone casts just what the throw drew, and light arriving
 * from elsewhere never makes a shadow take less. `k`: how much a full shadow takes. The GPU compose does the same
 * (view/gpu/shaders.ts).
 */
export const unshadowed = (lit: number, blocked: number, floor: number, k: number) => lit - k * Math.max(Math.min(blocked, lit), floor * lit);

/** Contact shadow by receiver (floor, sprite, face, top): full on the floor, a touch on a sprite's foot, some up a wall's face. */
export const AO_BY_RECV = new Float32Array([1, 0.4, 0.6, 0]);
/** Emissive brightness (0..255) below which nothing blooms. */
export const BLOOM_KNEE = 90;
/** The most the bloom adds to a channel (0..255). */
export const BLOOM_CAP = 84;

/**
 * How far past its own circle (px) a light's shadows can run into what is drawn: a thing lit near the edge throws its
 * shadow on beyond it (view/shadows.ts: ShadowPass.lamps). Lights this near the view are traced and cast, so no shadow
 * appears only when its lamp's light scrolls into sight.
 */
export const LAMP_OVERRUN = 64;

/** A light's falloff times its traced visibility, per pixel of its reach (area px, its first pixel at `x0`, `y0`). */
export interface FalloffMap {
  x: number; y: number; rad: number; ver: number; vis: Float32Array; x0: number; y0: number; size: number;
  /** The share of the light's strength that reaches each pixel, and that over distance (for surface relief). */
  f: Float32Array; g: Float32Array;
  /** Per row: the first and last pixel it lights (lo > hi: none). */
  lo: Int16Array; hi: Int16Array;
}

const falloffs = new WeakMap<Light, FalloffMap>();
/**
 * The falloff map of `L` (soft: through its soft visibility), made again only when the light moves, changes reach or is
 * traced again. The lamp sum (Lighting.accumulate) and the lamps' shadows (view/shadows.ts) read the same one, so a
 * shadow takes from a pixel exactly what that light gave it.
 */
export function falloffMap(L: Light, soft: boolean): FalloffMap {
  const vis = soft && L.svis && L.svis.length === L.vis.length ? L.svis : L.vis;
  const ver: number = (L as any).ver;
  const old = falloffs.get(L);
  if (old && old.x === L.x && old.y === L.y && old.rad === L.rad && old.ver === ver && old.vis === vis) return old;
  const rad = L.rad, x0 = Math.floor(L.x - rad), y0 = Math.floor(L.y - rad), S = Math.ceil(rad * 2) + 2, n = L.n;
  const m: FalloffMap = { x: L.x, y: L.y, rad, ver, vis, x0, y0, size: S, f: new Float32Array(S * S), g: new Float32Array(S * S), lo: new Int16Array(S).fill(S), hi: new Int16Array(S).fill(-1) };
  for (let j = 0; j < S; j++) {
    const dy = y0 + j - L.y, gy = (y0 + j) / TS - 0.5 - L.oy, gy0 = Math.floor(gy);
    if (dy * dy >= rad * rad || gy0 < 0 || gy0 >= n - 1) continue;
    const fy = gy - gy0, r0 = gy0 * n, r1 = r0 + n;
    for (let i = 0; i < S; i++) {
      const dx = x0 + i - L.x, d2 = dx * dx + dy * dy, gx = (x0 + i) / TS - 0.5 - L.ox, gx0 = Math.floor(gx);
      if (d2 >= rad * rad || gx0 < 0 || gx0 >= n - 1) continue;
      const fx = gx - gx0, a0 = vis[r0 + gx0], a1 = vis[r0 + gx0 + 1], b0 = vis[r1 + gx0], b1 = vis[r1 + gx0 + 1];
      let v = (a0 + (a1 - a0) * fx) * (1 - fy) + (b0 + (b1 - b0) * fx) * fy;
      if (v <= 0.001) continue;
      v = v * v * (3 - 2 * v);
      const d = Math.sqrt(d2); let f = 1 - d / rad; f = f * f * v;
      m.f[j * S + i] = f; m.g[j * S + i] = f / (d + 4);
      if (i < m.lo[j]) m.lo[j] = i; m.hi[j] = i;
    }
  }
  falloffs.set(L, m);
  return m;
}

export class Lighting {
  ar: Float32Array; ag: Float32Array; ab: Float32Array;
  constructor(public W: number, public H: number) {
    this.ar = new Float32Array(W * H);
    this.ag = new Float32Array(W * H);
    this.ab = new Float32Array(W * H);
  }

  /** Where the lamplight comes from, per pixel (Graphics > Surface relief): the light-weighted sum of unit vectors toward the lights. */
  dX = new Float32Array(0); dY = new Float32Array(0);


  /**
   * Sum the lamps into `ar`, `ag`, `ab`. `dir`: also gather where the light comes from (`dX`, `dY`, for surface relief).
   * With soft light blocking (lightOpts.soft) a light reads its soft visibility. What does not change along a column
   * (the grid cell and the distance across) is worked out once per light, the same sums as before, so the result is
   * the same to the bit.
   */
  accumulate(lights: Light[], camX: number, camY: number, dir = false, recv: Uint8Array | null = null) {
    const { W, H, ar, ag, ab } = this;
    ar.fill(0); ag.fill(0); ab.fill(0);
    if (dir) {
      if (this.dX.length !== W * H) { this.dX = new Float32Array(W * H); this.dY = new Float32Array(W * H); }
      else { this.dX.fill(0); this.dY.fill(0); }
    }
    const dXb = this.dX, dYb = this.dY, soft = lightOpts.soft;
    for (const L of lights) {
      const k = L.cur * (L.glow ?? 1) * (L.day ?? 1);
      if (!L.on || L.cur <= 0.01 || k <= 0.004) continue;
      const rad = L.rad;
      const x0 = Math.max(0, Math.floor(L.x - rad - camX)), x1 = Math.min(W - 1, Math.ceil(L.x + rad - camX));
      const y0 = Math.max(0, Math.floor(L.y - rad - camY)), y1 = Math.min(H - 1, Math.ceil(L.y + rad - camY));
      if (x0 > x1 || y0 > y1) continue;
      const m = falloffMap(L, soft), F = m.f, G = m.g, S = m.size;
      const lr = L.r * k, lg = L.g * k, lb = L.b * k, lsum = lr + lg + lb;
      for (let sy = y0; sy <= y1; sy++) {
        const my = sy + camY - m.y0;
        if (my < 0 || my >= S) continue;
        const a = Math.max(x0, m.x0 - camX + m.lo[my]), z = Math.min(x1, m.x0 - camX + m.hi[my]);
        let i = sy * W + a, j = my * S + a + camX - m.x0;
        const dy = sy + camY - L.y;
        for (let sx = a; sx <= z; sx++, i++, j++) {
          const f = F[j];
          if (f === 0) continue;
          ar[i] += f * lr; ag[i] += f * lg; ab[i] += f * lb;
          if (dir && (recv === null || recv[i] !== 0)) { const w = G[j] * lsum; dXb[i] -= (sx + camX - L.x) * w; dYb[i] -= dy * w; }
        }
      }
    }
  }

  // ---- the bloom: the emissive layer, quartered, blurred, and laid back over the frame as a soft halo
  private bw = 0; private bh = 0; private box = -1;
  private bl = new Float32Array(0); private bt = new Float32Array(0); private bon = new Uint8Array(0);
  private bxi = new Int32Array(0); private bxw = new Float32Array(0);
  private vig: Float32Array | null = null;

  /** The wide halo (Graphics > Wide bloom): the tight bloom blurred twice more, at the same quarter size. */
  private bl2 = new Float32Array(0);

  /**
   * Fill the bloom buffer from the emissive pixels. Returns false when nothing glows (the compose skips it).
   * Every pixel of each 4x4 cell is summed and the cell grid is anchored to world coordinates (`camX & 3`, `camY & 3`),
   * so 1-px emissive strokes (rune grooves, glyph patterns on pedestals) never flicker or step as the camera moves.
   */
  bloomFrom(emit: Uint8ClampedArray, wide = false, camX = 0, camY = 0): boolean {
    const { W, H } = this, F = 4;
    const ox = camX & 3, oy = camY & 3;
    const bw = Math.max(2, ((W + 2) >> 2) + 1), bh = Math.max(2, ((H + 2) >> 2) + 1);
    if (bw !== this.bw || bh !== this.bh) {
      this.bw = bw; this.bh = bh; this.box = -1;
      this.bl = new Float32Array(bw * bh * 3); this.bt = new Float32Array(bw * bh * 3); this.bon = new Uint8Array(bw * bh);
      this.bxi = new Int32Array(W); this.bxw = new Float32Array(W);
    }
    if (ox !== this.box) {
      this.box = ox;
      for (let x = 0; x < W; x++) {
        const f = (x + ox + 0.5) / F - 0.5, i = Math.max(0, Math.min(bw - 2, Math.floor(f)));
        this.bxi[x] = i; this.bxw[x] = Math.max(0, Math.min(1, f - i));
      }
    }
    const bl = this.bl, bt = this.bt, KN = BLOOM_KNEE;
    bl.fill(0);
    let any = false;
    for (let y = 0; y < H; y++) {
      const row = ((y + oy) >> 2) * bw * 3;
      let o = y * W * 4;
      for (let x = 0; x < W; x++, o += 4) {
        const r = emit[o], g = emit[o + 1], b = emit[o + 2];
        // a soft threshold: only what glows bright (a flame, a lamp, a lit window, a rune) blooms; a broad faint glow
        // (a moonbeam, a dim ember) does not wash out into haze
        if (r <= KN && g <= KN && b <= KN) continue;
        const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
        const s = (mx - KN) / mx, k = row + ((x + ox) >> 2) * 3;
        bl[k] += r * s; bl[k + 1] += g * s; bl[k + 2] += b * s; any = true;
      }
    }
    if (!any) return false;
    // one pass of a separable 5-tap box (running sums, edges clamped) at quarter size: a tight halo, ~20 px across
    const n5 = 1 / (5 * F * F), n5b = 1 / 5;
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
    // the wide halo: two more passes of the same box over a copy (about three times as wide, and much fainter)
    let b2: Float32Array | null = null;
    if (wide) {
      if (this.bl2.length !== bl.length) this.bl2 = new Float32Array(bl.length);
      b2 = this.bl2;
      b2.set(bl);
      this.box5(b2, bw, bh); this.box5(b2, bw, bh);
    }
    // which cells (with their right and lower neighbours) hold any bloom worth adding: the compose skips the rest
    const on = this.bon;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      let m = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const k = (Math.min(bh - 1, y + j) * bw + Math.min(bw - 1, x + i)) * 3;
        m = Math.max(m, bl[k], bl[k + 1], bl[k + 2]);
        if (b2) m = Math.max(m, b2[k] * 2, b2[k + 1] * 2, b2[k + 2] * 2);
      }
      on[y * bw + x] = m > 0.6 ? 1 : 0;
    }
    return true;
  }

  /** One separable 5-tap box over a quarter-size buffer, in place (edges clamped). */
  private box5(b: Float32Array, bw: number, bh: number) {
    const bt = this.bt, k = 1 / 5;
    for (let y = 0; y < bh; y++) {
      const r0 = y * bw * 3;
      for (let c = 0; c < 3; c++) {
        let s = b[r0 + c] * 3 + b[r0 + Math.min(1, bw - 1) * 3 + c] + b[r0 + Math.min(2, bw - 1) * 3 + c];
        for (let x = 0; x < bw; x++) {
          bt[r0 + x * 3 + c] = s * k;
          s += b[r0 + Math.min(bw - 1, x + 3) * 3 + c] - b[r0 + Math.max(0, x - 2) * 3 + c];
        }
      }
    }
    const st = bw * 3;
    for (let x = 0; x < bw; x++) for (let c = 0; c < 3; c++) {
      const col = x * 3 + c;
      let s = bt[col] * 3 + bt[Math.min(1, bh - 1) * st + col] + bt[Math.min(2, bh - 1) * st + col];
      for (let y = 0; y < bh; y++) {
        b[y * st + col] = s * k;
        s += bt[Math.min(bh - 1, y + 3) * st + col] - bt[Math.max(0, y - 2) * st + col];
      }
    }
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
  compose(scene: Uint8ClampedArray, emit: Uint8ClampedArray, out: Uint8ClampedArray, amb: [number, number, number], steps = 6, gain = 1, fx?: ComposeFx, camX = 0, camY = 0) {
    if (fx?.epic) { this.composeEpic(scene, emit, out, amb, steps, gain, fx, fx.epic, camX, camY); return; }
    if (fx) { this.composeFx(scene, emit, out, amb, steps, gain, fx, camX, camY); return; }
    const { W, H, ar, ag, ab } = this;
    const ox = camX & 3, oy = camY & 3;
    for (let y = 0; y < H; y++) {
      const brow = ((y + oy) & 3) * 4;
      for (let x = 0; x < W; x++) {
        const i = y * W + x, o = i * 4;
        const b = BAYER[brow + ((x + ox) & 3)];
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
   * a touch blue, as shade is lit by the sky), the lamplight less what each lamp's shadows take of its own light (on
   * the floor: `fx.lamp`, r g b per pixel, through `unshadowed`), both
   * less the contact shadow, a soft shoulder instead of a hard clip at the bright end, finer
   * dithered steps, a faint vignette, and the emissive layer's bloom laid over the top.
   */
  private composeFx(scene: Uint8ClampedArray, emit: Uint8ClampedArray, out: Uint8ClampedArray, amb: [number, number, number], steps: number, gain: number, fx: ComposeFx, camX = 0, camY = 0) {
    const { W, H, ar, ag, ab } = this;
    const sun = fx.any.sun ? fx.sun : null, lamp = fx.any.lamp ? fx.lamp : null, ao = fx.any.ao ? fx.ao : null, recv = fx.recv;
    const sunK = fx.sunK, aoK = fx.aoK, lampK = fx.lampK;
    const vig = fx.vignette ? this.vignette() : null;
    const bloom = fx.bloomK > 0 && this.bloomFrom(emit, false, camX, camY) ? this.bl : null;
    const bw = this.bw, bxi = this.bxi, bxw = this.bxw, bK = fx.bloomK, F = 4;
    const ox = camX & 3, oy = camY & 3;
    const AO_BY = AO_BY_RECV, bon = this.bon;
    for (let y = 0; y < H; y++) {
      const brow = ((y + oy) & 3) * 4;
      let by0 = 0, bwy = 0;
      if (bloom) { const f = (y + oy + 0.5) / F - 0.5; by0 = Math.max(0, Math.min(this.bh - 2, Math.floor(f))); bwy = Math.max(0, Math.min(1, f - by0)); }
      for (let x = 0; x < W; x++) {
        const i = y * W + x, o = i * 4;
        const rc = recv[i];
        let aR = amb[0], aG = amb[1], aB = amb[2];
        if (sun && rc === 0) { const s = sun[i] * sunK; if (s > 0) { aR *= 1 - s; aG *= 1 - s * 0.94; aB *= 1 - s * 0.8; } }
        let pr = ar[i], pg = ag[i], pb = ab[i];
        if (lamp && rc === 0) {
          const j = i * 4, least = lamp[j + 3];
          if (least > 0 || lamp[j] + lamp[j + 1] + lamp[j + 2] > 0) { pr = unshadowed(pr, lamp[j], least, lampK); pg = unshadowed(pg, lamp[j + 1], least, lampK); pb = unshadowed(pb, lamp[j + 2], least, lampK); }
        }
        let lr = aR + pr * gain, lg = aG + pg * gain, lb = aB + pb * gain;
        let m = 1;
        if (ao) m -= ao[i] * aoK * AO_BY[rc];
        if (vig) m *= vig[i];
        lr *= m; lg *= m; lb *= m;
        // a soft shoulder: past a little over full brightness light keeps rising, ever more slowly, to about 1.7
        if (lr > 1.1) lr = SH[lr < 9 ? (((lr - 1.1) * 512) | 0) : 4095];
        if (lg > 1.1) lg = SH[lg < 9 ? (((lg - 1.1) * 512) | 0) : 4095];
        if (lb > 1.1) lb = SH[lb < 9 ? (((lb - 1.1) * 512) | 0) : 4095];
        const b = BAYER[brow + ((x + ox) & 3)];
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

  /**
   * The Epic compose (Graphics: Sky and sun split, Surface relief, Wide bloom, and the sprites' building shadow). The
   * full compose with, per pixel:
   *  - outdoors, the ambient split into the cool light of the sky (what shade is lit by) and the direct light of the
   *    sun or moon, warm and golden at dawn and dusk (`split`): a sun shadow takes the direct part, the sky's stays;
   *  - sprites in the shade of a house or a wall (`spr`: the shadow on the ground at their foot) take it too;
   *  - walls, roofs and sprites lit by which way they face the sun and the lamps (`nx`, `ny` against the sun's
   *    direction and the lamps' gathered one, `dX`, `dY`; the floor's own relief is baked: art/tiles.ts);
   *  - the bloom with a second, wider and fainter halo.
   * A separate loop, so the other presets' compose is not slowed by a test per pixel.
   */
  private composeEpic(scene: Uint8ClampedArray, emit: Uint8ClampedArray, out: Uint8ClampedArray, amb: [number, number, number], steps: number, gain: number, fx: ComposeFx, ep: EpicFx, camX = 0, camY = 0) {
    const { W, H, ar, ag, ab } = this;
    const sun = fx.any.sun ? fx.sun : null, lamp = fx.any.lamp ? fx.lamp : null, ao = fx.any.ao ? fx.ao : null, recv = fx.recv;
    const sunK = fx.sunK, aoK = fx.aoK, lampK = fx.lampK, sprK = ep.sprK;
    const spr = sun && ep.spr && ep.spr.length === W * H ? ep.spr : null;
    const vig = fx.vignette ? this.vignette() : null;
    let bloom = fx.bloomK > 0 && this.bloomFrom(emit, ep.wide, camX, camY) ? this.bl : null;
    // (the wide halo is laid into the tight one at quarter size, so a pixel samples one buffer, not two)
    if (bloom && ep.wide) { const b2 = this.bl2; for (let k = 0; k < b2.length; k++) b2[k] = bloom[k] + b2[k] * 0.55; bloom = b2; }
    const bw = this.bw, bxi = this.bxi, bxw = this.bxw, bK = fx.bloomK, F = 4;
    const ox = camX & 3, oy = camY & 3;
    const AO_BY = ep.aoBy ?? AO_BY_RECV, bon = this.bon;
    const nxb = ep.nx && ep.nx.length === W * H ? ep.nx : null, nyb = nxb ? ep.ny! : null;
    const dX = nxb && ep.dX && ep.dX.length === W * H ? ep.dX : null, dY = dX ? ep.dY! : null;
    const sdx = ep.sunDir[0], sdy = ep.sunDir[1];
    const split = ep.split;
    const sR = split ? split.sky[0] : amb[0], sG = split ? split.sky[1] : amb[1], sB = split ? split.sky[2] : amb[2];
    const dR = split ? split.dir[0] : 0, dG = split ? split.dir[1] : 0, dB = split ? split.dir[2] : 0;
    const I127 = 1 / 127, inv = 1 / steps;
    for (let y = 0; y < H; y++) {
      const brow = ((y + oy) & 3) * 4;
      let by0 = 0, bwy = 0;
      if (bloom) { const f = (y + oy + 0.5) / F - 0.5; by0 = Math.max(0, Math.min(this.bh - 2, Math.floor(f))); bwy = Math.max(0, Math.min(1, f - by0)); }
      for (let x = 0; x < W; x++) {
        const i = y * W + x, o = i * 4;
        const rc = recv[i];
        // the shadow this pixel stands in: the floor's own, or for a sprite the one at its foot
        let s = 0;
        if (sun) { if (rc === 0) s = sun[i] * sunK; else if (spr !== null && rc === 1) s = spr[i] * sprK; }
        // which way it faces the sun (walls, roofs, sprites)
        let nX = 0, nY = 0, sunN = 1;
        if (nxb !== null && rc !== 0) {
          nX = nxb[i] * I127; nY = nyb![i] * I127;
          sunN = 1 + 0.45 * (nX * sdx + nY * sdy);
          sunN = sunN < 0.6 ? 0.6 : sunN > 1.3 ? 1.3 : sunN;
        }
        let aR: number, aG: number, aB: number;
        if (split) {
          const kd = (1 - s) * sunN, ks = 1 - s * 0.12;
          aR = sR * ks + dR * kd; aG = sG * ks + dG * kd; aB = sB * ks + dB * kd;
        } else {
          aR = amb[0]; aG = amb[1]; aB = amb[2];
          if (s > 0) { aR *= 1 - s; aG *= 1 - s * 0.94; aB *= 1 - s * 0.8; }
          if (sunN !== 1) { const q = 1 + (sunN - 1) * 0.5; aR *= q; aG *= q; aB *= q; }
        }
        let lf = gain;
        let pr = ar[i], pg = ag[i], pb = ab[i];
        if (lamp && rc === 0) {
          const j = i * 4, least = lamp[j + 3];
          if (least > 0 || lamp[j] + lamp[j + 1] + lamp[j + 2] > 0) { pr = unshadowed(pr, lamp[j], least, lampK); pg = unshadowed(pg, lamp[j + 1], least, lampK); pb = unshadowed(pb, lamp[j + 2], least, lampK); }
        }
        // which way it faces the lamps
        if (dX !== null && rc !== 0) {
          const tot = ar[i] + ag[i] + ab[i];
          if (tot > 0.004) {
            let wv = 1 + 0.55 * ((nX * dX[i] + nY * dY![i]) / tot);
            wv = wv < 0.5 ? 0.5 : wv > 1.45 ? 1.45 : wv;
            lf *= wv;
          }
        }
        let lr = aR + pr * lf, lg = aG + pg * lf, lb = aB + pb * lf;
        let m = 1;
        if (ao) m -= ao[i] * aoK * AO_BY[rc];
        if (vig) m *= vig[i];
        lr *= m; lg *= m; lb *= m;
        if (lr > 1.1) lr = SH[lr < 9 ? (((lr - 1.1) * 512) | 0) : 4095];
        if (lg > 1.1) lg = SH[lg < 9 ? (((lg - 1.1) * 512) | 0) : 4095];
        if (lb > 1.1) lb = SH[lb < 9 ? (((lb - 1.1) * 512) | 0) : 4095];
        // (light is never negative here, so truncating is flooring)
        const b = BAYER[brow + ((x + ox) & 3)];
        const qr = ((lr * steps + b) | 0) * inv, qg = ((lg * steps + b) | 0) * inv, qb = ((lb * steps + b) | 0) * inv;
        let er = emit[o], eg = emit[o + 1], eb = emit[o + 2];
        if (bloom && bon[by0 * bw + bxi[x]]) {
          const bx0 = bxi[x], wx = bxw[x];
          const k00 = (by0 * bw + bx0) * 3, k01 = k00 + 3, k10 = k00 + bw * 3, k11 = k10 + 3;
          const w00 = (1 - wx) * (1 - bwy), w01 = wx * (1 - bwy), w10 = (1 - wx) * bwy, w11 = wx * bwy;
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
  /**
   * `sun` and `ao` are one value a pixel (the share taken). `lamp` is four: r g b, the light the lamps' shadows keep
   * off, in the units of the lamp sum, each shadow adding only its own light's; and the least share of the lamplight
   * they take (`unshadowed`).
   */
  /** How much of the sky light a full sun shadow takes, how much of its light a full lamp shadow takes, how dark a full contact shadow is. */
  sunK: number; lampK: number; aoK: number;
  /** Bloom strength (0: none). */
  bloomK: number;
  vignette: boolean;
  /** Any of the Epic options: the compose takes its own loop (composeEpic). */
  epic?: EpicFx | null;
}

/** What the Epic compose reads on top of the full one (view/worldRenderer.ts fills it in). */
export interface EpicFx {
  /** Contact shadow by receiver (floor, sprite, face, top); absent: the full compose's. */
  aoBy?: Float32Array;
  /** Outdoors: the ambient split into the sky's light and the sun's or moon's (Sky and sun split). */
  split?: { sky: [number, number, number]; dir: [number, number, number] } | null;
  /** The building shadow at each sprite's foot (view/shadows.ts: ShadowPass.surface), and how much of the light it takes. */
  spr?: Float32Array | null; sprK: number;
  /** Surface normals (ShadowPass.surface), the lamps' direction (Lighting.accumulate with `dir`). */
  nx?: Int8Array | null; ny?: Int8Array | null; dX?: Float32Array | null; dY?: Float32Array | null;
  /** The direction of the sun or moon across the ground (x, y: toward it, shorter the higher it stands). */
  sunDir: [number, number];
  /** The wide bloom halo. */
  wide: boolean;
}
