// A body going through a rune. It does not rise and vanish: it comes apart into
// motes of light, pixel by pixel, which pour into the rune; at the other end the
// rune gives them back and they settle into the body again.
//
//   depart   the body lights up, then unravels from the head down. Each pixel
//            drifts up and out, swirls, and is swallowed by the carvings.
//   arrive   motes rise out of the carvings and fly to their places. The body
//            builds from the feet up, still glowing, and cools to its colours.
//
// Everything here is a function of the sprite's pixels and a progress 0..1, with
// no state of its own: the host reads the progress off the actor's task (the
// sim's `channel` and `materialise`), so it keeps step with the game speed,
// freezes when paused, survives a save and works for any body that can travel.
// Only `captureBody` and the two draw functions touch a canvas.
import { hash2 } from "../core/rng";
import { makeCanvas, clamp } from "../util";
import { RUNE_PASSAGE } from "../content/tasks";

export type TransitPhase = "depart" | "arrive";

/** Timings, as fractions of the effect's duration. */
export const TRANSIT = {
  /** Departure: the body only brightens until the first mote leaves, then releases are spread over `spread`. */
  charge: RUNE_PASSAGE.charge, spread: RUNE_PASSAGE.spread,
  /** A mote's flight, shortest and longest. */
  flight: [0.24, 0.34] as const,
  /** How long before its release a pixel starts to burn. */
  kindle: 0.14,
  /** Arrival: the first pixel lands here, the rest over `build`; each cools to its own colour over `cool`. */
  land: RUNE_PASSAGE.land, build: RUNE_PASSAGE.build, cool: 0.2,
} as const;

type RGB = readonly [number, number, number];
/** The colours of the rune's light a body turns into. */
export const MOTE_COLOURS: readonly RGB[] = [[192, 160, 255], [128, 224, 255], [232, 224, 255], [160, 112, 255]];

/** One pixel of a body, relative to its feet (y is negative above them): its colour, and what it glows, if it does. */
export interface BodyPixel { x: number; y: number; col: RGB; glow: RGB | null }
export interface Body { pixels: BodyPixel[]; top: number; bottom: number }

/** Where the rune lies from the body's feet (px), and how far out on it the motes go (the radius they land within). */
export interface TransitRune { x: number; y: number; reach: number }

export interface Mote {
  /** Relative to the body's feet. */
  x: number; y: number;
  /** `home`: still (or again) part of the body. `flight`: between the body and the rune. `sink`: the rune swallowing it. */
  state: "home" | "flight" | "sink";
  /** How far it has turned to light, 0..1. */
  light: number;
  alpha: number;
  /** In flight: where it was a moment ago. */
  trail?: { x: number; y: number };
}

export const bodyOf = (pixels: BodyPixel[]): Body => ({
  pixels, top: pixels.reduce((m, p) => Math.min(m, p.y), 0), bottom: pixels.reduce((m, p) => Math.max(m, p.y), -1),
});

const smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const rnd = (i: number, n: number) => hash2(i, n, 517);

/** When pixel `i` leaves (depart) or lands (arrive), and how long its flight is. */
export function schedule(body: Body, i: number, phase: TransitPhase): { at: number; flight: number } {
  const p = body.pixels[i], T = TRANSIT;
  const down = (p.y - body.top) / Math.max(1, body.bottom - body.top); // 0 at the head, 1 at the feet
  const flight = T.flight[0] + (T.flight[1] - T.flight[0]) * rnd(i, 2);
  const at = phase === "depart"
    ? T.charge + T.spread * (0.78 * down + 0.22 * rnd(i, 1))
    : T.land + T.build * (0.78 * (1 - down) + 0.22 * rnd(i, 1));
  return { at, flight };
}

/** A point of the flight from `from` to `to` (a curve bellied up and out into one of three turning streams). */
function path(i: number, k: number, from: { x: number; y: number }, to: { x: number; y: number }, e: number, u: number, wide: number) {
  const turn = (i % 3) * ((Math.PI * 2) / 3) + k * 5;
  const cx = (from.x + to.x) / 2 + Math.cos(turn) * 15 * wide, cy = (from.y + to.y) / 2 + Math.sin(turn) * 7 * wide - 13 - 10 * rnd(i, 4);
  const a = (1 - e) * (1 - e), b = 2 * (1 - e) * e, c = e * e;
  const swirl = 2.5 * Math.sin(Math.PI * u), ang = rnd(i, 5) * 6.283 + u * 8;
  return { x: a * from.x + b * cx + c * to.x + Math.cos(ang) * swirl, y: a * from.y + b * cy + c * to.y + Math.sin(ang) * swirl * 0.6 };
}

/** The circle's carved rings, as shares of the reach (circle.ts draws them about 17, 44 and 56 px out). */
const RINGS = [0.31, 0.78, 0.78, 1, 1] as const;

/** Pixel `i` of `body` at progress `k`, or null where there is nothing of it to see (gone into the rune, or not yet out). */
export function moteAt(body: Body, i: number, phase: TransitPhase, k: number, rune: TransitRune): Mote | null {
  const p = body.pixels[i], T = TRANSIT, { at, flight } = schedule(body, i, phase);
  // its place on the rune: a point on one of the circle's carved rings, so the light visibly goes into the lines
  const a = rnd(i, 3) * Math.PI * 2, r = rune.reach * RINGS[Math.floor(rnd(i, 6) * RINGS.length)];
  const sink = { x: rune.x + Math.cos(a) * r, y: rune.y + Math.sin(a) * r };
  const wide = clamp(rune.reach / 18, 0.8, 2.4);
  if (phase === "depart") {
    if (k < at) {
      const light = Math.max(0.4 * smooth(k / T.charge), smooth((k - (at - T.kindle)) / T.kindle));
      return { x: p.x, y: p.y, state: "home", light, alpha: 1 };
    }
    const u = (k - at) / flight;
    if (u < 1) {
      const ease = (v: number) => Math.max(0, v) ** 1.7;
      const q = path(i, k, p, sink, ease(u), u, wide), was = path(i, k, p, sink, ease(u - 0.08), Math.max(0, u - 0.08), wide);
      return { ...q, state: "flight", light: 1, alpha: u > 0.9 ? 1 - (u - 0.9) * 4 : 1, trail: was };
    }
    const s = (u - 1) / 0.14;
    return s < 1 && rnd(i, 7) < 0.4 ? { ...sink, state: "sink", light: 1, alpha: 1 - s } : null;
  }
  const u = (k - (at - flight)) / flight;
  if (u < 0) return null;
  if (u < 1) {
    const ease = (v: number) => 1 - (1 - clamp(v, 0, 1)) ** 1.9;
    const q = path(i, k, sink, p, ease(u), u, wide), was = path(i, k, sink, p, ease(u - 0.08), Math.max(0, u - 0.08), wide);
    return { ...q, state: "flight", light: 1, alpha: Math.min(1, 0.2 + u * 6), trail: was };
  }
  return { x: p.x, y: p.y, state: "home", light: 1 - smooth((k - at) / T.cool), alpha: 1 };
}

/** How much of the body is there to cast a shadow and carry its light, 0..1. */
export const solidity = (phase: TransitPhase, k: number) =>
  phase === "depart" ? 1 - clamp((k - TRANSIT.charge) / TRANSIT.spread, 0, 1) : clamp((k - TRANSIT.land) / TRANSIT.build, 0, 1);

/** What the rune holds of the body, 0..1: filling as it swallows a departing one, spent as it gives an arriving one back. */
export const runeCharge = (phase: TransitPhase, k: number) =>
  phase === "depart" ? Math.max(0.3 * smooth(k / TRANSIT.charge), smooth((k - 0.28) / 0.62)) : 1 - smooth(k / 0.85);

/** The beam off the rune, 0..1: a departing body sent on its way at the end; an arriving one coming in at the start. */
export const runeBeam = (phase: TransitPhase, k: number) =>
  phase === "depart" ? smooth((k - 0.74) / 0.22) : smooth(k / 0.05) * (1 - smooth((k - 0.08) / 0.5));

// ---------------------------------------------------------------- canvas
const BW = 64, BH = 72, FX = 32, FY = 60;
let pad: { a: ReturnType<typeof makeCanvas>; e: ReturnType<typeof makeCanvas> } | null = null;

/**
 * The pixels of a body as its painter draws it this moment: `draw` paints it into an albedo and an emissive context
 * with its feet at (x, y). Soft shading under it (anything half transparent) is not part of it.
 */
export function captureBody(draw: (sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, x: number, y: number) => void): Body {
  pad ??= { a: makeCanvas(BW, BH), e: makeCanvas(BW, BH) };
  pad.a.ctx.clearRect(0, 0, BW, BH); pad.e.ctx.clearRect(0, 0, BW, BH);
  draw(pad.a.ctx, pad.e.ctx, FX, FY);
  const a = pad.a.ctx.getImageData(0, 0, BW, BH).data, e = pad.e.ctx.getImageData(0, 0, BW, BH).data;
  const pixels: BodyPixel[] = [];
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
    const i = (y * BW + x) * 4;
    const solid = a[i + 3] >= 200, glows = e[i + 3] >= 200 && e[i] + e[i + 1] + e[i + 2] > 24;
    if (!solid && !glows) continue;
    const glow: RGB | null = glows ? [e[i], e[i + 1], e[i + 2]] : null;
    pixels.push({ x: x - FX, y: y - FY, col: solid ? [a[i], a[i + 1], a[i + 2]] : glow!, glow });
  }
  return bodyOf(pixels);
}

const mix = (a: RGB, b: RGB, t: number) => `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
const BLACK: RGB = [0, 0, 0];

/** The part of the body still (or already) standing, feet at (x, y) on screen: drawn in the scene's depth order. */
export function drawTransitBody(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, body: Body, phase: TransitPhase, k: number, rune: TransitRune, x: number, y: number) {
  for (let i = 0; i < body.pixels.length; i++) {
    const m = moteAt(body, i, phase, k, rune);
    if (!m || m.state !== "home") continue;
    const p = body.pixels[i], lit = MOTE_COLOURS[i % MOTE_COLOURS.length];
    // (lit from within, but not so far that the shape washes out into its own bloom)
    sc.fillStyle = mix(p.col, lit, m.light * 0.75); sc.fillRect(x + m.x, y + m.y, 1, 1);
    ec.fillStyle = mix(p.glow ?? BLACK, lit, m.light * m.light * 0.5); ec.fillRect(x + m.x, y + m.y, 1, 1);
  }
}

/** The motes in the air and the ones the rune is swallowing: light, drawn over everything. */
export function drawTransitMotes(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, body: Body, phase: TransitPhase, k: number, rune: TransitRune, x: number, y: number) {
  ec.globalCompositeOperation = "lighter";
  for (let i = 0; i < body.pixels.length; i++) {
    const m = moteAt(body, i, phase, k, rune);
    if (!m || m.state === "home") continue;
    const p = body.pixels[i], lit = MOTE_COLOURS[i % MOTE_COLOURS.length];
    // fresh off the body it is still its own colour; the further it goes, the more it is light
    const gone = Math.abs(m.x - p.x) + Math.abs(m.y - p.y), col = m.state === "sink" ? "#ffffff" : mix(p.col, lit, clamp(gone / 9, 0.25, 1));
    const mx = Math.round(x + m.x), my = Math.round(y + m.y), alpha = clamp(m.alpha, 0, 1);
    sc.globalAlpha = alpha; sc.fillStyle = col; sc.fillRect(mx, my, 1, 1);
    ec.globalAlpha = alpha; ec.fillStyle = col; ec.fillRect(mx, my, 1, 1);
    if (m.trail) { ec.globalAlpha = alpha * 0.4; ec.fillStyle = mix(lit, lit, 0); ec.fillRect(Math.round(x + m.trail.x), Math.round(y + m.trail.y), 1, 1); }
  }
  sc.globalAlpha = 1; ec.globalAlpha = 1; ec.globalCompositeOperation = "source-over";
}
