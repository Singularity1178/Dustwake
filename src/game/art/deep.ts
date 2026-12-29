// The rock under the world, a pixel at a time: the face and the broken top of a wall nobody built, and what is in it
// (content/geology.ts), which shows wherever the rock is open to the air. Presentation only.
//
// Lodes are painted OVER whatever wall holds them, so a seam runs on from bare rock through a face the quarrymen cut and
// looks like one seam. Everything counts in the area's px, so veins join up across tiles.
import { hash2, makeCanvas } from "../util";
import { LODES, type LodeId } from "../content/geology";
import { HW } from "../content/halls";
import { type C3, add, cobbles, mix, mod, vn } from "./halls/noise";
import type { TopOpen } from "./halls/walls";

export const isRockWS = (s: number) => s === HW.ROCK || s === HW.CUT;

/** Big, shouldered lumps of rock lying on each other, lit from above. */
function lumps(wx: number, wy: number, seed: number): C3 {
  const k = cobbles(wx + (vn(wx, wy, 6, seed + 7) - 0.5) * 5, wy * 1.35, 13, seed), gap = k.d2 - k.d1;
  if (gap < 1.1) return [31, 28, 33];
  let c: C3 = add([75, 71, 76], (hash2(k.id, 1, seed + 1) - 0.5) * 17 - k.dy * 2.3 - k.dx * 0.9);
  if (gap < 2.2) c = add(c, k.dy < 0 ? 11 : -13);
  // hair cracks, and a bed of paler stone here and there
  const bed = vn(wx * 0.4, wy * 1.6, 15, seed + 2);
  if (bed > 0.68) c = mix(c, [118, 109, 102], Math.min(0.32, (bed - 0.68) * 2));
  return c;
}

/** A south face of bare rock. */
export function rockFacePix(tx: number, ty: number, lx: number, ly: number, openL: boolean, openR: boolean): C3 {
  const wx = tx * 16 + lx, wy = ty * 16 + ly, n = (hash2(wx, wy, 8) - 0.5) * 9;
  // the head: a broken lip that wanders, not a course of stones
  const lip = 1 + Math.floor(vn(wx, ty * 9, 5, 811) * 3);
  if (ly < lip) return add([112, 105, 107], (ly === 0 ? 12 : -8) + (vn(wx, ty, 3, 812) - 0.5) * 26 + n);
  if (ly === lip) return add([30, 26, 32], n * 0.4);
  let c = add(lumps(wx, wy, 813), n * 0.8);
  // the ends of it are shouldered off
  if (openL && lx < 3) c = add(c, lx === 0 ? 20 : 8); if (openR && lx > 12) c = add(c, lx === 15 ? -30 : -14);
  // wet, in runs
  const run = vn(wx, ly * 0.3 + ty * 11, 6, 815);
  if (run > 0.72) c = mix(c, [34, 40, 46], Math.min(0.5, (run - 0.72) * 3.2));
  // grit gathered at its foot
  if (ly >= 13) { const heap = 16 - ly + (vn(wx, ty * 5, 4, 816) - 0.5) * 4; c = heap < 1.6 ? add([84, 77, 76], (hash2(wx >> 1, ly, 817) - 0.5) * 34) : add(c, -13); }
  return c;
}

/** The mass of it from above: broken edge wherever it looks down on something, dark behind. */
export function rockTopPix(tx: number, ty: number, lx: number, ly: number, o: TopOpen): C3 {
  const wx = tx * 16 + lx, wy = ty * 16 + ly, n = (hash2(wx, wy, 9) - 0.5) * 7, d = rimDepth(lx, ly, o), rim = 3 + vn(wx, wy, 5, 821) * 4.4;
  if (d < rim) {
    const lit = (o.u && ly < 7) || (o.l && lx < 7) ? 4 : -9;
    let c = add([96, 90, 93], lit - d * 6.5 + (vn(wx, wy, 3, 822) - 0.5) * 30 + n);
    if (d === 0) c = add(c, lit > 0 ? 9 : -12);
    return c;
  }
  if (d < rim + 1.2) return add([22, 19, 25], n * 0.4);
  const k = cobbles(wx, wy, 14, 823);
  if (k.d2 - k.d1 < 1.4) return add([11, 9, 13], n * 0.3);
  const t = (hash2(k.id, 1, 824) - 0.5) * 5 - (k.dx + k.dy) * 0.4;
  return [18 + t + n * 0.35, 16 + t + n * 0.35, 21 + t + n * 0.35];
}

/** How far in from the nearest open edge a pixel of a wall's top is (99: it has none). */
function rimDepth(lx: number, ly: number, o: TopOpen): number {
  const d = Math.min(o.l ? lx : 99, o.r ? 15 - lx : 99, o.u ? ly : 99, o.d ? 15 - ly : 99);
  if (d < 99) return d;
  return Math.min(o.ul ? Math.max(lx, ly) : 99, o.ur ? Math.max(15 - lx, ly) : 99, o.dl ? Math.max(lx, 15 - ly) : 99, o.dr ? Math.max(15 - lx, 15 - ly) : 99);
}

const rgb = (hex: string): C3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as C3;
const LOOK = Object.fromEntries(Object.entries(LODES).map(([id, l]) => [id, l.look.map(rgb)])) as unknown as Record<LodeId, [C3, C3, C3]>;
/** Where the gems of a tile are set, from its own hash: a handful of points well inside it. */
const points = (tx: number, ty: number, n: number, seed: number) => Array.from({ length: n }, (_, k) => ({ x: 2 + Math.floor(hash2(tx * 7 + k, ty, seed) * 11), y: Math.floor(hash2(tx, ty * 7 + k, seed + 1) * 100) / 100, s: hash2(tx + k, ty - k, seed + 2) }));

/** What is in the rock, over the pixel `c` it would have been. */
export function lodePix(lode: LodeId, face: boolean, tx: number, ty: number, lx: number, ly: number, o: TopOpen, c: C3): C3 {
  const [dark, body, lit] = LOOK[lode], lies = LODES[lode].lies, wx = tx * 16 + lx, wy = ty * 16 + ly;
  if (!face) {
    // from above it shows along the broken edge, and in the edge's own light
    const d = rimDepth(lx, ly, o);
    if (d > 6) return c;
    if (lies === "seam") { const s = vn(wx, wy, 5, 831); return s > 0.52 ? mix(c, s > 0.66 ? lit : body, d < 4 ? 0.8 : 0.45) : c; }
    for (const p of points(tx, ty, 5, 833)) {
      // (each stone sits on the nearest open edge, whichever that is)
      const at = [o.u ? [p.x, 1 + p.y * 3] : null, o.l ? [1 + p.y * 3, p.x] : null, o.r ? [14 - p.y * 3, p.x] : null, o.d ? [p.x, 14 - p.y * 3] : null].filter(Boolean) as number[][];
      for (const [x, y] of at) { const dx = lx - Math.floor(x), dy = ly - Math.floor(y); if (dx >= 0 && dy >= 0 && dx < 2 && dy < 2) return dx + dy === 0 ? lit : dx + dy === 2 ? dark : body; }
    }
    return c;
  }
  if (ly < 3) return lies === "seam" && vn(wx, wy, 5, 831) > 0.56 ? mix(c, body, 0.7) : c;
  if (lies === "seam") {
    // two beds of it, wandering together, with rust run down from them
    for (const [y0, w] of [[5.5, 1.9], [10.5, 1.5]] as const) {
      const at = y0 + (vn(wx, ty * 3 + y0, 11, 835) - 0.5) * 6, d = ly - at;
      if (Math.abs(d) < w * (0.55 + vn(wx, ty + y0, 5, 836) * 0.8)) return hash2(wx >> 1, wy, 837) < 0.18 ? lit : d < -0.3 ? mix(body, lit, 0.35) : d > 0.8 ? dark : body;
      if (d > 0 && d < 5 && hash2(wx, ty, 838) < 0.16) c = mix(c, dark, 0.5);
    }
    return c;
  }
  if (lies === "stones") {
    for (const p of points(tx, ty, 4, 841)) {
      const r = p.s > 0.6 ? 2 : 1.5, dx = lx - p.x - 0.5, dy = ly - (5 + p.y * 7), d = Math.hypot(dx, dy);
      if (d < r) return dx + dy < -0.6 ? lit : dx + dy > 1.2 ? dark : body;
      if (d < r + 1) c = mix(c, [20, 17, 22], 0.7);
    }
    return c;
  }
  // crystals: points standing out of the face, from a bed near its foot
  for (const p of points(tx, ty, 4, 843)) {
    const foot = 13 - Math.floor(p.y * 5), tall = 4 + Math.floor(p.s * 5), up = foot - ly, dx = lx - p.x - Math.round((p.s - 0.5) * up * 0.5);
    if (up < 0 || up > tall) continue;
    const half = up > tall - 2 ? 0 : 1;
    if (dx < -half || dx > half) { if (dx === half + 1 || dx === -half - 1) c = mix(c, [18, 15, 24], 0.6); continue; }
    return dx < 0 || up === tall ? lit : dx === 0 ? mix(body, lit, up > tall / 2 ? 0.4 : 0.1) : dark;
  }
  return mod(wx + ly, 7) === 0 && ly > 10 ? mix(c, body, 0.4) : c;
}

const cracked = new Map<number, HTMLCanvasElement>();
/** What a wall that has been worked, and not opened yet, shows over its face: splits run out from where the pick goes in. `stage` 1..3. */
export function rockCrackSprite(stage: 1 | 2 | 3, v: number): HTMLCanvasElement {
  const key = stage * 8 + (v & 7), was = cracked.get(key);
  if (was) return was;
  const { c: canvas, ctx } = makeCanvas(16, 16), px = (x: number, y: number, c: string) => { if (x >= 0 && y >= 0 && x < 16 && y < 16) { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); } };
  for (let k = 0; k < 2 + stage * 2; k++) {
    // (each stage has the splits of the one before, grown longer, and more of them)
    let a = (k * 2.4 + hash2(v, k, 861) * 1.2) % (Math.PI * 2), x = 8, y = 8;
    for (let i = 0; i < 3 + stage * 2; i++) {
      a += (hash2(v * 7 + k, i, 862) - 0.5) * 1.5; x += Math.cos(a); y += Math.sin(a) * 0.9;
      px(Math.round(x) + 1, Math.round(y) + 1, "rgba(150,142,146,0.35)"); px(Math.round(x), Math.round(y), "#131018");
    }
  }
  // the bite the pick has taken out
  for (let y = -stage; y <= stage; y++) for (let x = -stage; x <= stage; x++) if (Math.hypot(x, y) < stage * 0.8 + 0.4 + (hash2(x + v * 9, y, 863) - 0.5) * 0.8) px(8 + x, 8 + y, y < 0 ? "#0f0c13" : "#1d1920");
  cracked.set(key, canvas);
  return canvas;
}

/** The floor a pick leaves: rough rock, its high spots knocked off, in its own chips and dust. */
export function dugFloorPix(wx: number, wy: number, n: number): C3 {
  const k = cobbles(wx, wy * 1.25, 11, 851), gap = k.d2 - k.d1;
  let c: C3 = add([67, 63, 68], (hash2(k.id, 1, 852) - 0.5) * 13 - (k.dx + k.dy) * 0.9);
  if (gap < 0.9) c = add(c, -19); else if (gap < 1.9 && k.dx + k.dy < 0) c = add(c, 9);
  if (hash2(wx >> 1, wy >> 1, 853) < 0.045) c = add([104, 97, 98], n); // chips
  const damp = vn(wx, wy, 27, 854);
  if (damp > 0.62) c = mix(c, [38, 38, 46], Math.min(0.42, (damp - 0.62) * 2.2));
  const dust = vn(wx, wy, 15, 855);
  if (dust > 0.64) c = mix(c, [112, 104, 100], Math.min(0.24, (dust - 0.64) * 1.6));
  return add(c, n * 0.7);
}
