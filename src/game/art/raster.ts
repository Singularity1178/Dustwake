// A pen that paints into memory instead of onto a canvas. A house is tens of thousands of single pixels, each its own
// colour: as fillRect calls that is a visible hitch when a street comes into view, as bytes it is a few milliseconds.
// It is still a Pen, so every shared part (art/townKit.ts: posts, beams, blocks, moss) draws into it unchanged.
// Presentation only.
import { makeCanvas, Pen } from "../util";

const NOWHERE = { fillStyle: "", fillRect() {} } as unknown as CanvasRenderingContext2D;

type RGBA = readonly [number, number, number, number];
const known = new Map<string, RGBA>();
/** "#rrggbb", "#rrggbbaa", "rgb(...)" or "rgba(...)" as numbers (alpha 0..1). */
function parse(c: string): RGBA {
  let v = known.get(c);
  if (v) return v;
  if (c[0] === "#") {
    const n = parseInt(c.slice(1, 7), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255, c.length > 7 ? parseInt(c.slice(7, 9), 16) / 255 : 1];
  } else {
    const m = c.slice(c.indexOf("(") + 1, -1).split(",").map(Number);
    v = [m[0], m[1], m[2], m[3] ?? 1];
  }
  known.set(c, v);
  return v;
}

export class Raster extends Pen {
  readonly d: Uint8ClampedArray;
  /** `ox`, `oy`: where the painting's own (0, 0) lies, so there is room to paint left of it and above it. */
  constructor(readonly w: number, readonly h: number, ox = 0, oy = 0) {
    super(NOWHERE, false);
    this.d = new Uint8ClampedArray(w * h * 4);
    this.ox = ox; this.oy = oy;
  }
  private at(x: number, y: number): number {
    const px = Math.round(this.ox + x), py = Math.round(this.oy + y);
    return px < 0 || py < 0 || px >= this.w || py >= this.h ? -1 : (py * this.w + px) * 4;
  }
  r(x: number, y: number, w: number, h: number, c: string) {
    if (w <= 0 || h <= 0) return;
    const [r, g, b, a] = parse(c), d = this.d;
    const x0 = Math.max(0, Math.round(this.ox + x)), y0 = Math.max(0, Math.round(this.oy + y));
    const x1 = Math.min(this.w, Math.round(this.ox + x) + Math.round(w)), y1 = Math.min(this.h, Math.round(this.oy + y) + Math.round(h));
    for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
      const i = (py * this.w + px) * 4;
      if (a >= 1) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; continue; }
      const under = (d[i + 3] / 255) * (1 - a), out = a + under;
      if (out <= 0) continue;
      d[i] = (r * a + d[i] * under) / out; d[i + 1] = (g * a + d[i + 1] * under) / out; d[i + 2] = (b * a + d[i + 2] * under) / out;
      d[i + 3] = out * 255;
    }
  }
  g(x: number, y: number, w: number, h: number, c: string) { this.r(x, y, w, h, c); }
  /** One solid pixel, from numbers. */
  dot(x: number, y: number, r: number, g: number, b: number) {
    const i = this.at(x, y);
    if (i < 0) return;
    this.d[i] = r; this.d[i + 1] = g; this.d[i + 2] = b; this.d[i + 3] = 255;
  }
  /** Darken or lighten what is already painted there. */
  tone(x: number, y: number, w: number, h: number, k: number) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = this.at(x + i, y + j);
      if (o < 0 || !this.d[o + 3]) continue;
      this.d[o] *= k; this.d[o + 1] *= k; this.d[o + 2] *= k;
    }
  }
  /** Pull what is painted there toward a colour by `k`. */
  tint(x: number, y: number, r: number, g: number, b: number, k: number) {
    const o = this.at(x, y);
    if (o < 0 || !this.d[o + 3]) return;
    this.d[o] += (r - this.d[o]) * k; this.d[o + 1] += (g - this.d[o + 1]) * k; this.d[o + 2] += (b - this.d[o + 2]) * k;
  }
  /** Is anything (solid) painted there? */
  has(x: number, y: number): boolean {
    const o = this.at(x, y);
    return o >= 0 && this.d[o + 3] > 200;
  }
  canvas(): HTMLCanvasElement {
    const k = makeCanvas(this.w, this.h), img = k.ctx.createImageData(this.w, this.h);
    img.data.set(this.d);
    k.ctx.putImageData(img, 0, 0);
    return k.c;
  }
}
