// The painter the living things are drawn with (folkArt.ts, wildlifeArt.ts, slimeArt.ts). Presentation only.
//
// A sprite is built from a few solid forms (balls, tapered limbs, flat cuts) on a small pixel grid, then finished:
//
//  - ONE LIGHT, upper left and a little toward the viewer (the rocks' and trees' light). Every form picks its tones
//    from its own surface angle, so a body reads as volume rather than a flat patch of colour.
//  - HUE-SHIFTED RAMPS: shadows lean cool and violet, lights lean warm. `ramp` makes one from a single colour.
//  - SEAMS: where one mass stands in front of another, the one behind darkens along the edge.
//  - AN OUTLINE round the silhouette, the same near-black as the hand-drawn props.
//
// A sprite facing the other way is painted mirrored (`flip`) BEFORE it is lit, so the light never changes sides.
// Forms are given in pixels from the feet: x 0 is the middle column, y -1 the ground row.
import type { Pen } from "../util";
import { clamp, hex } from "../util";
import { LIGHT } from "./rocks";

export const OUTLINE = "#1a1418";

/** Deep, shade, base, light, shine. */
export type Ramp = readonly [string, string, string, string, string];

const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("")}`;
const mix = (c: string, to: [number, number, number], k: number, f: number) => {
  const [r, g, b] = hex(c);
  return toHex((r + (to[0] - r) * k) * f, (g + (to[1] - g) * k) * f, (b + (to[2] - b) * k) * f);
};
const ramps = new Map<string, Ramp>();
/** A five-tone ramp round a base colour ("#rrggbb"). */
export function ramp(base: string): Ramp {
  let r = ramps.get(base);
  if (!r) {
    const cool: [number, number, number] = [52, 28, 72], warm: [number, number, number] = [255, 232, 180];
    ramps.set(base, (r = [mix(base, cool, 0.36, 0.72), mix(base, cool, 0.2, 0.85), base, mix(base, warm, 0.17, 1.07), mix(base, warm, 0.34, 1.14)]));
  }
  return r;
}

/** The middle of a standing body (px above its feet), which is what comes to lie at the origin; and how far below the origin its midline lies. */
export const LAY_MID = 12, LAY_OFF = -4;
/** Where the pixel (x, y) of a standing thing goes when it is laid down (Sculpt.lay). */
export const laid = (lay: -1 | 1, x: number, y: number): [number, number] => (lay > 0 ? [-y - LAY_MID, x + LAY_OFF] : [y + LAY_MID, -x + LAY_OFF]);

export interface FormOpt {
  /** Forms of one group are one mass: no seam between them. Each form is its own group otherwise. */
  group?: number;
  /** Tones darker (-) or lighter (+): the far limbs, the underside. */
  bias?: number;
  /** False: takes no outline (thin strings, motes). */
  line?: boolean;
}

export class Sculpt {
  c: (string | null)[];
  g: Uint8Array;
  private lined: Uint8Array;
  private group: Int16Array;
  private tone: Int8Array;
  private mat: (Ramp | null)[];
  private depth: Float32Array;
  private next = 1000;
  /** Mirror everything painted from here on (about column 0), lit as it then stands. */
  flip = false;
  /**
   * Laid on the ground: everything painted from here on is turned a quarter turn, head to the right (1) or to the left
   * (-1), and lit as it then lies. A thing painted standing is so painted lying, with no other picture of it.
   */
  lay: -1 | 0 | 1 = 0;

  constructor(readonly w: number, readonly h: number, readonly ox: number, readonly oy: number) {
    const n = w * h;
    this.c = new Array(n).fill(null);
    this.g = new Uint8Array(n);
    this.lined = new Uint8Array(n);
    this.group = new Int16Array(n);
    this.tone = new Int8Array(n);
    this.depth = new Float32Array(n);
    this.mat = new Array(n).fill(null);
  }

  private at(x: number, y: number): number {
    if (this.flip) x = -x;
    if (this.lay) [x, y] = laid(this.lay, x, y);
    const X = this.ox + x, Y = this.oy + y;
    return X < 0 || Y < 0 || X >= this.w || Y >= this.h ? -1 : Y * this.w + X;
  }

  private put(i: number, mat: Ramp | null, tone: number, col: string | null, o: FormOpt, group: number, glow = false) {
    this.mat[i] = mat; this.tone[i] = tone; this.c[i] = mat ? mat[tone] : col;
    this.group[i] = group; this.lined[i] = o.line === false ? 0 : 1; this.g[i] = glow ? 1 : 0;
  }

  private lit(mat: Ramp, i: number, nx: number, ny: number, nz: number, o: FormOpt, group: number, radius: number) {
    // within one mass the surface nearest the eye is what shows, so forms that overlap join smoothly
    const z = nz * (radius + 0.5);
    if (this.c[i] !== null && this.mat[i] !== null && this.group[i] === group && this.depth[i] >= z) return;
    this.depth[i] = z;
    if (this.flip) nx = -nx;
    if (this.lay) [nx, ny] = this.lay > 0 ? [-ny, nx] : [ny, -nx];
    const s = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / (Math.hypot(nx, ny, nz) || 1);
    let t = s > 0.93 ? 4 : s > 0.76 ? 3 : s > 0.34 ? 2 : s > 0.02 ? 1 : 0;
    t = clamp(t + (o.bias ?? 0), 0, 4);
    this.put(i, mat, t, null, o, group);
  }

  private grp(o: FormOpt) { return o.group ?? this.next++; }

  /** An ellipsoid: centre and half sizes (pixel centres, halves allowed). */
  ball(cx: number, cy: number, rx: number, ry: number, mat: Ramp, o: FormOpt = {}) {
    const g = this.grp(o);
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const u = (x - cx) / (rx + 0.25), v = (y - cy) / (ry + 0.25), d = u * u + v * v;
      if (d > 1) continue;
      const i = this.at(x, y);
      if (i >= 0) this.lit(mat, i, u, v, Math.sqrt(1 - d), o, g, Math.min(rx, ry));
    }
  }

  /** A tapered round limb from one point to another, radius r0 to r1 (0.5 is one pixel wide). */
  limb(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, mat: Ramp, o: FormOpt = {}) {
    const g = this.grp(o), R = Math.max(r0, r1), dx = x1 - x0, dy = y1 - y0, len = dx * dx + dy * dy;
    for (let y = Math.floor(Math.min(y0, y1) - R); y <= Math.ceil(Math.max(y0, y1) + R); y++)
      for (let x = Math.floor(Math.min(x0, x1) - R); x <= Math.ceil(Math.max(x0, x1) + R); x++) {
        const k = len ? clamp(((x - x0) * dx + (y - y0) * dy) / len, 0, 1) : 0;
        const r = r0 + (r1 - r0) * k, ex = x - (x0 + dx * k), ey = y - (y0 + dy * k), d = Math.hypot(ex, ey);
        if (d > r + 0.12) continue;
        const i = this.at(x, y);
        if (i < 0) continue;
        const u = ex / (r + 0.35), v = ey / (r + 0.35);
        this.lit(mat, i, u, v, Math.sqrt(Math.max(0, 1 - u * u - v * v)), o, g, r);
      }
  }

  /**
   * A block rounded across its width, lit from the left, its top edge catching the light: cloth, boards, bodies.
   * `rows` are [left, right] columns (inclusive) from row `y` down.
   */
  loft(y: number, rows: readonly (readonly [number, number])[], mat: Ramp, o: FormOpt = {}) {
    const g = this.grp(o);
    rows.forEach(([a, b], j) => {
      const mid = (a + b) / 2, half = (b - a) / 2 + 0.5;
      for (let x = a; x <= b; x++) {
        const i = this.at(x, y + j);
        if (i < 0) continue;
        const u = ((x - mid) / half) * 0.95, v = j === 0 && rows.length > 1 ? -0.55 : j === rows.length - 1 && rows.length > 2 ? 0.35 : -0.05;
        this.depth[i] = -1;
        this.lit(mat, i, u, v, Math.sqrt(Math.max(0, 1 - u * u)), o, g, half);
      }
    });
  }

  /** A rectangle of a material, lit as a loft. */
  block(x: number, y: number, w: number, h: number, mat: Ramp, o: FormOpt = {}) {
    if (w <= 0 || h <= 0) return;
    this.loft(y, Array.from({ length: h }, () => [x, x + w - 1] as const), mat, o);
  }

  /** A detail in exactly this colour, unlit (eyes, buckles, steel). It joins the mass under it. */
  px(x: number, y: number, col: string, line = true, glow = false) {
    const i = this.at(x, y);
    if (i < 0) return;
    const under = this.c[i] ? this.group[i] : this.next++;
    this.put(i, null, 2, col, { line }, under, glow);
  }
  rect(x: number, y: number, w: number, h: number, col: string, line = true) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, col, line); }
  line(x0: number, y0: number, x1: number, y1: number, col: string, line = false, glow = false) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let k = 0; k < 96; k++) {
      this.px(x0, y0, col, line, glow);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /** Darken (or lighten) whatever material is already there: stripes, folds, dapples, a shadow cast. */
  tint(x: number, y: number, d: number) {
    const i = this.at(x, y);
    if (i < 0) return;
    const m = this.mat[i];
    if (m) { this.tone[i] = clamp(this.tone[i] + d, 0, 4); this.c[i] = m[this.tone[i]]; }
  }
  /** Repaint a pixel that is already painted in another material, keeping its shading: markings. */
  mark(x: number, y: number, mat: Ramp, d = 0) {
    const i = this.at(x, y);
    if (i < 0 || !this.c[i]) return;
    this.mat[i] = mat; this.tone[i] = clamp(this.tone[i] + d, 0, 4); this.c[i] = mat[this.tone[i]];
  }

  /** Seams between masses, then the outline round the whole. */
  finish(): this {
    const { w, h, c, group } = this;
    // no orphan pixels: a tone that none of its neighbours share joins the commonest one beside it
    const calm: [number, number][] = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, m = this.mat[i];
      if (!m || !c[i]) continue;
      const near = [i - 1, i + 1, i - w, i + w].filter((j) => this.mat[j] === m && c[j]).map((j) => this.tone[j]);
      if (near.length < 2 || near.includes(this.tone[i])) continue;
      const count = (t: number) => near.filter((v) => v === t).length;
      calm.push([i, near.reduce((a, b) => (count(b) > count(a) ? b : a))]);
    }
    for (const [i, t] of calm) { this.tone[i] = t; this.c[i] = this.mat[i]![t]; }
    const seam: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!c[i] || !this.mat[i]) continue;
      // a mass painted later stands in front: it casts a line onto what is left of it, right of it and under it
      const over = (j: number) => c[j] !== null && this.mat[j] !== null && group[j] > group[i];
      if ((x > 0 && over(i - 1)) || (x < w - 1 && over(i + 1)) || (y > 0 && over(i - w))) seam.push(i);
    }
    for (const i of seam) { this.tone[i] = Math.max(0, this.tone[i] - 1); this.c[i] = this.mat[i]![this.tone[i]]; }
    const add: number[] = [];
    const { lined } = this;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (c[i]) continue;
      if ((x > 0 && lined[i - 1]) || (x < w - 1 && lined[i + 1]) || (y > 0 && lined[i - w]) || (y < h - 1 && lined[i + w])) add.push(i);
    }
    for (const i of add) { c[i] = OUTLINE; this.g[i] = 0; }
    return this;
  }

  /** The picture as runs of pixels, for a Pen (cheap to keep and to redraw). */
  runs(): Runs {
    const out: Runs = [];
    for (let y = 0; y < this.h; y++) {
      let x = 0;
      while (x < this.w) {
        const i = y * this.w + x, c = this.c[i];
        if (!c) { x++; continue; }
        let n = 1;
        while (x + n < this.w && this.c[i + n] === c && this.g[i + n] === this.g[i]) n++;
        out.push([x - this.ox, y - this.oy, n, c, this.g[i]]);
        x += n;
      }
    }
    return out;
  }
}

export type Runs = [x: number, y: number, w: number, c: string, glow: number][];

/** Draw cached runs with the feet at the pen's origin. */
export function drawRuns(p: Pen, runs: Runs) {
  for (const [x, y, w, c, glow] of runs) if (glow) p.g(x, y, w, 1, c); else p.r(x, y, w, 1, c);
}
