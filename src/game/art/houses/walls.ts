// What a street front is built of. Each material is a function of the pixel, so a gable is the same masonry as the wall
// under it; `dressWall` then adds what is laid over the material: the timber frame, quoins and string courses, the
// plinth, the piles a marsh house stands on. Presentation only.
import type { Building } from "../../content/town";
import { hash2, hex, type Rng } from "../../util";
import type { Raster } from "../raster";
import { css, mix, mul, noise, OAK, OUT, type C3 } from "./kit";

export type Wall = (x: number, y: number) => C3;

export const STONE = ["#8c8478", "#868a90", "#9a8c72", "#9c968c", "#7c7880"];
export const PLASTER = ["#c9bc98", "#c8a870", "#c4a694", "#cdc6b6", "#aeb48e", "#a6b0ba"];
const LIME = ["#c8c0a8", "#c6b083", "#c9aa94"];
/** Oak gone silver on the houses nobody oils. */
const GREY = { d: "#2c241e", m: "#463a2e", l: "#62523f", h: "#7c6a52", g: "#988468" };
export const beamsOf = (b: Building) => (b.light === "rune" || b.sign ? OAK : b.tint % 2 ? GREY : OAK);

// ---------------------------------------------------------------- materials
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
const FIELD: C3[] = [[148, 136, 112], [134, 126, 108], [160, 148, 122], [124, 118, 106], [144, 128, 100], [114, 110, 102], [152, 142, 126]];

const brickwork = (seed: number, y0: number): Wall => (x, y) => {
  const j = Math.floor((y + 900) / 3), r = (y + 900) % 3, sh = x + (j & 1 ? 3 : 0) + 600, a = sh % 6, k = Math.floor(sh / 6);
  if (r === 2 || a === 5) return mul([66, 48, 42], 0.9 + hash2(x, y, seed) * 0.2);
  const q = hash2(k, j + seed, 73), base: C3 = q < 0.12 ? [92, 56, 50] : q > 0.86 ? [164, 100, 70] : [140, 76, 56];
  // black from the forge under the eave, thinning down the wall
  const soot = Math.max(0, 1 - (y - y0) / 20) * 0.45 * (0.6 + noise(x, y, 13, 9, seed + 1) * 0.8);
  return mul(base, (0.86 + hash2(k, j, seed + 2) * 0.24) * (r === 0 ? 1.12 : 0.94) * (1 - soot));
};
/** Limewash: brushed on by hand, rained on since. */
const wash = (c: C3, seed: number, foot: number, wear: number): Wall => (x, y) => {
  let f = 0.95 + (noise(x, y, 11, 6, seed) - 0.5) * 0.14 + (noise(x, y, 3, 9, seed + 1) - 0.5) * 0.06 * wear;
  const g = hash2(x, y, seed + 2);
  if (g < 0.04) f -= 0.07; else if (g > 0.965) f += 0.05;
  const up = foot - y;
  const base = mul(c, f);
  // splashed with the street's own dirt along the bottom
  return up < 9 ? mix(base, [112, 92, 66], Math.max(0, (9 - up) / 9) * (0.18 + noise(x, y, 5, 4, seed + 3) * 0.4)) : base;
};
const upright = (c: C3, wide: number, seed: number, foot: number): Wall => (x, y) => {
  const k = Math.floor(x / wide), a = x - k * wide, tone = 0.84 + hash2(k, seed, 74) * 0.32;
  let f = tone * (a === 0 ? 1.16 : a === wide - 1 ? 0.44 : a === wide - 2 ? 0.92 : 1);
  if (a < wide - 1 && hash2(x, (y + Math.floor(hash2(x, seed, 75) * 9)) >> 3, 76) < 0.26) f *= 0.86;
  const ky = Math.floor(hash2(k, seed, 77) * 46) - 12 + foot - 32, kx = 1 + Math.floor(hash2(k, seed, 78) * (wide - 3));
  if (hash2(k, seed, 79) < 0.42) { if (a === kx && y === ky) f *= 0.45; else if (Math.abs(a - kx) + Math.abs(y - ky) === 1 && a < wide - 1) f *= 0.8; }
  const up = foot - y;
  if (up < 11) f *= 0.8 + up * 0.018; // the wet gets into the ends
  const q = mul(c, f);
  return noise(x, y, 17, 9, seed + 4) > 0.68 ? mix(q, [112, 112, 104], 0.22) : q; // silvered by the weather
};
const logs = (seed: number, y0: number): Wall => (x, y) => {
  const h = 6, j = Math.floor((y - y0 + 600) / h), r = (y - y0 + 600) % h, tone = 0.86 + hash2(j, seed, 84) * 0.26;
  if (r === h - 1) return noise(x, j, 5, 1, seed + 1) > 0.55 ? [54, 70, 34] : [28, 20, 16]; // moss for caulking, or the gap
  let f = tone * [1.2, 1.12, 0.96, 0.8, 0.6][r];
  if (hash2(x >> 2, j * 9 + r, seed + 2) < 0.2) f *= 0.84;
  const bark = noise(x, j * 7, 13, 5, seed + 3);
  return bark > 0.62 ? mul([84, 66, 50], f * (0.84 + hash2(x >> 1, y, seed + 4) * 0.3)) : mul([126, 92, 58], f);
};
const lapped = (c: C3, seed: number, y0: number): Wall => (x, y) => {
  const h = 4, j = Math.floor((y - y0 + 600) / h), r = (y - y0 + 600) % h, sh = x + Math.floor(hash2(j, seed, 85) * 26), k = Math.floor(sh / 26);
  let f = (0.88 + hash2(k, j + seed, 86) * 0.26) * [0.6, 0.94, 1.02, 1.26][r];
  if (sh % 26 === 0 && r) f *= 0.5;
  if (hash2(x >> 1, y, seed + 1) < 0.14) f *= 0.86;
  const q = mul(c, f), bare = noise(x, y, 15, 5, seed + 2);
  return bare > 0.66 ? mix(q, mul([132, 126, 112], f), clamp01((bare - 0.66) * 3.4) * 0.6) : q; // tar worn off to grey wood
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const TAR: C3[] = [[74, 66, 62], [70, 74, 80], [92, 70, 52]];
export const DEAL: C3[] = [[116, 88, 58], [98, 84, 64], [122, 96, 62]];

/** The wall of a house, from `top` (the point of its gable, if it has one) to its foot. */
export function wallOf(b: Building, top: number, y0: number, H: number, seed: number): { at: Wall; tone: C3 } {
  const s = hex(STONE[b.tint % STONE.length]);
  switch (b.wall) {
    case "stone": return { at: coursed(seed, top, H, [5, 6, 5], 11, 4, spread(STONE[b.tint % STONE.length]), mul(s, 0.5), 0.12), tone: s };
    case "tower": return { at: coursed(seed, top, H, [7, 7, 6], 14, 4, spread(STONE[b.tint % STONE.length]), mul(s, 0.46), 0.1), tone: s };
    case "rubble": return { at: coursed(seed, top, H, [5, 4, 6, 5], 8, 5, FIELD, [72, 64, 52], 0.62), tone: [144, 132, 110] };
    case "brick": return { at: brickwork(seed, y0), tone: [138, 76, 56] };
    case "plank": return { at: upright(DEAL[b.tint % 3], 5, seed, H), tone: DEAL[b.tint % 3] };
    case "log": return { at: logs(seed, y0), tone: [120, 88, 56] };
    case "lapped": return { at: lapped(TAR[b.tint % 3], seed, y0), tone: TAR[b.tint % 3] };
    case "daub": { const c = hex(LIME[b.tint % 3]); return { at: wash(c, seed, H, 1.6), tone: c }; }
    default: { const c = hex(PLASTER[b.tint % PLASTER.length]); return { at: wash(c, seed, H, 1), tone: c }; }
  }
}

// ---------------------------------------------------------------- what is laid over them
type Beam = { d: string; m: string; l: string; h: string; g: string };
/** A level timber, `h` px deep, lit along its top, with the line of shade it lays on the panel under it. */
function rail(p: Raster, x: number, y: number, w: number, h: number, m: Beam) {
  p.r(x, y, w, h, m.m); p.r(x, y, w, 1, m.h); if (h > 2) p.r(x, y + 1, w, 1, m.l); p.r(x, y + h - 1, w, 1, m.d);
  p.tone(x, y + h, w, 1, 0.7); p.tone(x, y + h + 1, w, 1, 0.88);
}
function stud(p: Raster, x: number, y: number, h: number, m: Beam, w = 3) {
  p.r(x, y, w, h, m.m); p.r(x, y, 1, h, m.h); p.r(x + w - 1, y, 1, h, m.d); if (w > 2) p.r(x + 1, y, 1, h, m.l);
  p.tone(x + w, y, 1, h, 0.82);
  for (let k = 1; k < h; k += 7) p.p(x + 1, y + k, m.d);
}
/** A slanting or curving timber: `bow` px of belly. */
function brace(p: Raster, x0: number, y0: number, x1: number, y1: number, bow: number, m: Beam) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) {
    const t = i / n, k = Math.sin(Math.PI * t) * bow, x = Math.round(x0 + (x1 - x0) * t + k), y = Math.round(y0 + (y1 - y0) * t);
    p.p(x, y, m.h); p.p(x + 1, y, m.m); p.p(x + 2, y, m.d); p.tone(x + 3, y, 1, 1, 0.84);
  }
}

/** The bays with neither window nor door in them. */
export const blank = (b: Building, c: number) => c >= 0 && c < b.w && !b.win?.includes(c) && c !== b.door?.col && !(b.door?.kind === "hauler" && c === b.door.col + 1);

function timbers(p: Raster, b: Building, W: number, y0: number, H: number, top: number) {
  const m = beamsOf(b), rich = b.light === "rune";
  if (b.ridge === "ns") {
    // the gable's own frame: a king post, a collar, and struts down to the eave
    const cx = W >> 1, g = y0 - top;
    rail(p, cx - Math.round(cx * 0.52), y0 - Math.round(g * 0.42), Math.round(cx * 1.04), 3, m);
    stud(p, cx - 1, top, g, m);
    brace(p, cx - 4, y0 - Math.round(g * 0.38), Math.round(cx * 0.4), y0 - 1, -2, m); brace(p, cx + 3, y0 - Math.round(g * 0.38), Math.round(cx * 1.6), y0 - 1, 2, m);
    rail(p, 0, y0 - 1, W, 3, m);
  }
  for (let c = 0; c < b.w; c++) {
    const x = c * 16;
    if (!blank(b, c)) continue;
    const k = hash2(c, b.x + b.y, 71);
    // upstairs
    if (!b.low) { if (rich) { brace(p, x + 3, y0 + 9, x + 7, y0 + 2, -1, m); brace(p, x + 11, y0 + 9, x + 7, y0 + 2, 1, m); } else if (k < 0.5) brace(p, x + 3, y0 + 9, x + 11, y0 + 2, 1, m); else brace(p, x + 11, y0 + 9, x + 3, y0 + 2, -1, m); }
    // down
    if (rich) { brace(p, x + 3, H - 8, x + 12, y0 + 14, 2, m); brace(p, x + 11, H - 8, x + 2, y0 + 14, -2, m); }
    else if (k < 0.36) brace(p, x + 3, H - 8, x + 12, y0 + 14, 2, m);
    else if (k < 0.72) brace(p, x + 11, H - 8, x + 2, y0 + 14, -2, m);
    else { stud(p, x + 7, y0 + 13, H - y0 - 20, m, 2); p.r(x + 3, y0 + 18, 12, 1, m.l); p.r(x + 3, y0 + 19, 12, 1, m.d); }
  }
  for (let c = 0; c <= b.w; c++) stud(p, c === 0 ? 0 : c === b.w ? W - 3 : c * 16 - 1, y0, H - y0 - 5, m);
  if (!b.low) {
    // the storey rail, standing a little proud on the ends of its joists
    rail(p, 0, y0 + 10, W, 3, m);
    for (let x = 6; x < W - 4; x += 8) { p.r(x, y0 + 13, 3, 2, m.d); p.r(x, y0 + 13, 2, 1, m.g); }
  }
  rail(p, 0, H - 8, W, 2, m);
}

/** A course of footing stones along the bottom of a wall, `h` px deep. */
function plinth(p: Raster, W: number, H: number, h: number, seed: number) {
  p.r(0, H - h, W, h, "#37332f");
  for (let x = 0, k = 0; x < W; k++) {
    const w = Math.min(W - x, 6 + Math.floor(hash2(k, seed, 95) * 6)), f = 0.86 + hash2(k, seed, 96) * 0.26;
    p.r(x, H - h, w - 1, h - 1, css(mul([110, 104, 94], f))); p.r(x, H - h, w - 1, 1, css(mul([150, 143, 131], f))); p.r(x, H - 2, w - 1, 1, css(mul([74, 70, 64], f)));
    x += w;
  }
  for (let x = 0; x < W; x++) if (noise(x, 3, 9, 3, seed + 97) > 0.58) for (let j = 0; j < h; j++) if (hash2(x, j, seed + 98) < 0.24 + j * 0.13) p.p(x, H - h + j, ["#3e5e2a", "#527636", "#2e4a22"][(hash2(x, j, 99) * 3) | 0]);
  p.tone(0, H - h - 1, W, 1, 0.78);
}

/** Piles, the black under the floor, and a line of water lying in it. */
function piles(p: Raster, W: number, H: number, seed: number) {
  p.r(0, H - 5, W, 5, "#0d1214");
  for (let x = 1; x < W - 3; x++) if (noise(x, 2, 7, 3, seed) > 0.56) p.p(x, H - 1, hash2(x, 1, seed) < 0.3 ? "#4c7478" : "#1f3a3e");
  p.r(0, H - 7, W, 2, "#4a3a2c"); p.r(0, H - 7, W, 1, "#7a6248"); p.r(0, H - 5, W, 1, "#1a1410");
  for (let x = 1; x < W - 3; x += 14) { p.r(x, H - 6, 4, 7, OUT); p.r(x + 1, H - 6, 1, 6, "#7e6a50"); p.r(x + 2, H - 6, 1, 6, "#4e4032"); p.p(x + 1, H - 1, "#4a6a3a"); p.p(x + 2, H, "#35502e"); }
}

/** Dressed corners: long and short, up both ends of a stone front. */
function quoins(p: Raster, W: number, y0: number, H: number, c: C3) {
  for (let y = y0, j = 0; y < H - 5; y += 5, j++) for (const right of [false, true]) {
    const w = j & 1 ? 9 : 6, x = right ? W - w : 0, k = right ? 1.02 : 1.2;
    p.r(x, y, w, 5, css(mul(c, 0.5))); p.r(x, y, w - (right ? 0 : 1), 4, css(mul(c, k))); p.r(x, y, w - 1, 1, css(mul(c, k * 1.16))); p.r(x, y + 3, w - 1, 1, css(mul(c, k * 0.82)));
  }
}

export function dressWall(p: Raster, r: Rng, b: Building, W: number, top: number, y0: number, H: number, tone: C3, seed: number) {
  switch (b.wall) {
    case "timber": timbers(p, b, W, y0, H, top); break;
    case "stone": {
      quoins(p, W, y0, H, tone);
      if (!b.low) { // a moulded string course between the storeys, and a cornice under the eave
        p.r(0, y0 + 10, W, 3, css(mul(tone, 1.16))); p.r(0, y0 + 10, W, 1, css(mul(tone, 1.4))); p.r(0, y0 + 12, W, 1, css(mul(tone, 0.72))); p.tone(0, y0 + 13, W, 1, 0.62); p.tone(0, y0 + 14, W, 1, 0.84);
        for (let x = 2; x < W - 2; x += 5) { p.r(x, y0 + 2, 3, 2, css(mul(tone, 1.2))); p.r(x, y0 + 4, 3, 1, css(mul(tone, 0.6))); }
      }
      break;
    }
    case "rubble": quoins(p, W, y0 + 6, H + 4, [150, 142, 124]); break;
    case "brick": {
      // stone at the corners, and iron stars where tie rods hold the walls in
      quoins(p, W, y0, H, [128, 122, 112]);
      for (let c = 0; c < b.w; c++) if (blank(b, c) && c > 0 && c < b.w - 1) { const x = c * 16 + 8; p.r(x - 2, y0 + 8, 5, 1, OUT); p.r(x, y0 + 6, 1, 5, OUT); p.p(x, y0 + 8, "#9aa4ae"); p.p(x - 1, y0 + 7, "#4c535c"); p.p(x + 1, y0 + 9, "#2c3036"); }
      break;
    }
    case "plank": {
      const m = GREY;
      rail(p, 0, y0 + 10, W, 3, m); if (b.ridge === "ns") rail(p, 0, y0 - 2, W, 3, m);
      for (let x = 2; x < W; x += 5) { p.p(x, y0 + 11, "#17120e"); p.p(x, H - 9, "#17120e"); }
      if (b.w >= 7) for (const c of [0, b.w - 1]) if (blank(b, c)) { brace(p, c * 16 + 2, H - 7, c * 16 + 12, y0 + 14, 0, m); stud(p, c * 16 + (c ? 0 : 13), y0 + 13, H - y0 - 19, m); }
      stud(p, 0, y0, H - y0 - 5, m); stud(p, W - 3, y0, H - y0 - 5, m);
      break;
    }
    case "log":
      // the ends of the crossing logs, sawn pale, standing out at both corners
      for (let y = y0 - 1, j = 0; y < H - 5; y += 6, j++) for (const x of [0, W - 6]) {
        if (j & 1) { p.r(x, y, 6, 6, "#1c1410"); continue; }
        p.r(x + 1, y, 4, 6, OUT); p.r(x, y + 1, 6, 4, OUT); p.r(x + 1, y + 1, 4, 4, "#a8824e"); p.p(x + 1, y + 1, "#d0ac74"); p.p(x + 2, y + 1, "#c09a62"); p.r(x + 2, y + 2, 2, 2, "#7a5a34"); p.p(x + 4, y + 4, "#7e5e38");
      }
      break;
    case "lapped":
      stud(p, 0, y0, H - y0 - 5, GREY, 4); stud(p, W - 4, y0, H - y0 - 5, GREY, 4);
      if (b.ridge === "ns") rail(p, 0, y0 - 2, W, 3, GREY);
      break;
    case "daub": {
      // where the wet has got in at the foot the plaster has let go, and the woven withies show
      const spots = [...Array(b.w).keys()].filter((c) => blank(b, c));
      const at = spots.length ? spots[(r() * spots.length) | 0] * 16 + 1 : 0;
      if (spots.length) for (let i = 0; i < 15; i++) {
        const tall = Math.round(noise(i, at, 3.4, 1, seed + 5) * 5.4 * Math.min(1, (Math.min(i, 14 - i) + 1) / 4)), foot = H - 7;
        for (let j = 0; j < tall; j++) p.p(at + i, foot - j, j & 1 ? "#4a3a28" : i % 5 === 2 ? "#5a4630" : ((i >> 1) + (j >> 1)) & 1 ? "#8c7450" : "#74603f");
        if (tall > 0) p.tint(at + i, foot - tall, 90, 72, 50, 0.5);
      }
      for (let k = 0; k < b.w >> 1; k++) { let x = 6 + r() * (W - 12), y = y0 + 6 + r() * 6; for (let i = 0; i < 8; i++) { p.tone(Math.round(x), Math.round(y), 1, 1, 0.76); x += r() * 2 - 1; y += 1; } }
      break;
    }
  }
  if (b.stilts) piles(p, W, H, seed);
  else if (b.wall === "rubble") { p.tone(0, H - 3, W, 3, 0.86); for (let x = 0; x < W; x++) if (noise(x, 5, 9, 3, seed + 97) > 0.55) for (let j = 0; j < 7; j++) if (hash2(x, j, seed + 98) < 0.1 + j * 0.08) p.p(x, H - 7 + j, "#4a6a30"); }
  else if (b.wall === "daub") plinth(p, W, H, 6, seed);
  else plinth(p, W, H, b.wall === "stone" || b.wall === "brick" ? 5 : 6, seed);
}
