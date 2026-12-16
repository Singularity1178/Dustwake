// Shared parts for the retextured Westwake sprites (art/townYards.ts, art/townFittings.ts), in the style of
// art/market.ts: light from the upper left, a dark outline round the silhouette, a ramp of tones to each material.
import { shade, type Pen, type Rng } from "../util";
import { WD, IR, GD } from "./palette";

export const OUT = "#141016";
/** A material, from its outline to its glint. */
export interface Ramp { o: string; d: string; m: string; l: string; h: string; g: string }
export const WOOD: Ramp = { o: OUT, d: WD.d, m: WD.m, l: WD.l, h: WD.h, g: "#b08a5a" };
export const DARKWOOD: Ramp = { o: OUT, d: "#2e1e12", m: WD.d, l: WD.m, h: WD.l, g: WD.h };
export const PALE: Ramp = { o: OUT, d: "#6a4e30", m: "#8a6a44", l: "#a08050", h: "#c0a070", g: "#d8c8a0" };
export const STONE: Ramp = { o: OUT, d: "#4a4640", m: "#6e685e", l: "#8a847a", h: "#a8a296", g: "#beb8aa" };
export const IRON: Ramp = { o: OUT, d: IR.d, m: IR.m, l: IR.l, h: IR.h, g: "#c4ced8" };
export const GOLD: Ramp = { o: OUT, d: GD.d, m: "#93702a", l: GD.m, h: GD.l, g: "#fff0c0" };
export const STRAW: Ramp = { o: "#3a2e10", d: "#7a6830", m: "#9a843e", l: "#b8a252", h: "#d8c46c", g: "#ecdc8c" };
export const BRICK: Ramp = { o: OUT, d: "#5a2c22", m: "#7a3e2e", l: "#8a4a36", h: "#a8603f", g: "#c87a4a" };
export const of = (c: string): Ramp => ({ o: OUT, d: shade(c, 0.55), m: shade(c, 0.76), l: c, h: shade(c, 1.22), g: shade(c, 1.48) });

export const MOSS = ["#3e5e2a", "#527636", "#2e4a22"];
export const FIRE = { hot: "#ffe0a0", mid: "#ff9a3a", low: "#d8521a" };

export function cast(p: Pen, x: number, y: number, w: number) {
  p.r(x + 2, y, w - 4, 1, "rgba(0,0,0,0.34)");
  p.r(x, y + 1, w, 1, "rgba(0,0,0,0.3)");
  p.r(x + 2, y + 2, w - 4, 1, "rgba(0,0,0,0.2)");
}

export function tufts(p: Pen, r: Rng, x: number, y: number, w: number, k: number) {
  for (let i = 0; i < k; i++) {
    const bx = x + ((r() * w) | 0), h = 1 + ((r() * 3) | 0);
    p.r(bx, y - h, 1, h, ["#4e7a3a", "#628e44", "#3a5e2c"][(r() * 3) | 0]);
  }
}

export function moss(p: Pen, r: Rng, x: number, y: number, w: number, h: number, k: number) {
  for (let i = 0; i < k; i++) p.p(x + ((r() * w) | 0), y + ((r() * h) | 0), MOSS[(r() * 3) | 0]);
}

/** An upright member: outlined, rounded by its tones from a lit west edge to a shaded east one. */
export function post(p: Pen, x: number, y: number, w: number, h: number, m: Ramp = WOOD) {
  p.r(x, y, w, h, m.o);
  const n = w - 2;
  for (let i = 0; i < n; i++) {
    const t = n < 2 ? 0 : i / (n - 1);
    p.r(x + 1 + i, y + 1, 1, h - 2, n === 1 ? m.l : t < 0.25 ? m.h : t < 0.6 ? m.l : t < 0.85 ? m.m : m.d);
  }
  if (n > 0) p.r(x + 1, y + 1, n, 1, m.g);
}

/** A level member: outlined, lit along the top, shaded along the bottom. */
export function beam(p: Pen, x: number, y: number, w: number, h: number, m: Ramp = WOOD) {
  p.r(x, y, w, h, m.o);
  const n = h - 2;
  for (let j = 0; j < n; j++) p.r(x + 1, y + 1 + j, w - 2, 1, j === 0 ? m.h : j === n - 1 && n > 1 ? m.m : m.l);
  p.p(x + 1, y + 1, m.g);
}

/** A block seen from the south and above: a lit top face `top` rows deep over a front with a shaded east side. */
export function block(p: Pen, x: number, y: number, w: number, h: number, top: number, m: Ramp) {
  p.r(x, y, w, h, m.o);
  p.r(x + 1, y + 1, w - 2, top, m.h);
  p.r(x + 1, y + top, w - 2, 1, m.g);
  const fy = y + top + 1, fh = h - top - 2;
  p.r(x + 1, fy, w - 2, fh, m.l);
  p.r(x + w - 3, fy, 2, fh, m.m);
  p.r(x + 1, fy + fh - 1, w - 2, 1, m.d);
}

/** Upright boards filling a box, each with a lit edge, a seam and a little grain. */
export function boards(p: Pen, r: Rng, x: number, y: number, w: number, h: number, step: number, m: Ramp = WOOD) {
  for (let i = 0, bx = x; bx < x + w; i++, bx += step) {
    const bw = Math.min(step, x + w - bx);
    p.r(bx, y, bw, h, i & 1 ? m.m : shade(m.l, 0.9));
    p.r(bx, y, 1, h, m.l);
    if (bw > 1) p.r(bx + bw - 1, y, 1, h, m.d);
    if (bw > 2 && h > 2) for (let k = 0; k < h >> 2; k++) p.p(bx + 1 + ((r() * (bw - 2)) | 0), y + ((r() * h) | 0), r() < 0.7 ? m.d : m.h);
  }
}

/** Flecks of wear over a stone face. */
export function grit(p: Pen, r: Rng, x: number, y: number, w: number, h: number, k: number, m: Ramp = STONE) {
  for (let i = 0; i < k; i++) p.p(x + ((r() * w) | 0), y + ((r() * h) | 0), r() < 0.6 ? m.d : m.g);
}
