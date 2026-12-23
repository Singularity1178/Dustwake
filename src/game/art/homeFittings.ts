// What people have at home (homeInteriors.ts): beds, tables, hearths, the clutter of a kitchen and the corner of the room
// that is somebody's trade. Presentation only. Drawn as the shops' fittings are (art/townFittings.ts): light from the
// upper left, a dark outline, a ramp to each material, and whatever glows kept to the emissive layer.
//
// Beds are painted empty and made. Whoever is asleep in one is a townsperson's own `lie` sprite laid over it
// (folkArt.ts), pillow on pillow, so the sheet starts where their blanket does.
import { hash2, shade, type Pen, type Rng } from "../util";
import { PEGS } from "../content/homes";
import type { PropArt } from "./common";
import { BRICK, DARKWOOD, FIRE, GOLD, IRON, OUT, PALE, STONE, STRAW, WOOD, beam, block, boards, cast, grit, of, post, type Ramp } from "./townKit";

const STEEL = "#e2e9f0", LINEN = "#efe8d6", LINEN_D = "#c4baa2", CLAY = "#b0683e", CREAM = "#e4dcc4";
const PATCH = ["#a8443c", "#3e6a8a", "#c89a44", "#5a7e4a", "#8a5a86", "#d0c4a4", "#4a4a6e", "#b8703e"];
type Rect = (x: number, y: number, w: number, h: number, c: string) => void;
/** Paint mirrored: for what is the same thing seen from its other side. */
const side = (p: Pen, W: number, flip: boolean): Rect => (x, y, w, h, c) => p.r(flip ? W - x - w : x, y, w, h, c);

function jug(p: Pen, x: number, foot: number, c: string) {
  const m = of(c);
  p.r(x, foot - 7, 6, 7, OUT); p.r(x + 1, foot - 9, 4, 2, OUT); p.r(x + 6, foot - 6, 2, 1, OUT); p.r(x + 7, foot - 5, 1, 2, OUT);
  p.r(x + 1, foot - 6, 4, 5, m.l); p.r(x + 1, foot - 6, 1, 5, m.g); p.r(x + 4, foot - 5, 1, 4, m.m); p.r(x + 2, foot - 8, 2, 2, m.h); p.r(x + 1, foot - 3, 4, 1, CREAM);
}
function bowl(p: Pen, x: number, y: number, c: string, broth?: string) {
  const m = of(c);
  p.r(x, y, 7, 3, OUT); p.r(x + 1, y + 3, 5, 1, OUT); p.r(x + 1, y, 5, 1, broth ?? m.d); p.r(x + 1, y + 1, 5, 2, m.l); p.r(x + 1, y + 1, 2, 1, m.g); p.p(x + 5, y + 2, m.m);
}
function loaf(p: Pen, x: number, y: number, w = 9) {
  p.r(x + 1, y, w - 2, 1, OUT); p.r(x, y + 1, w, 4, OUT); p.r(x + 1, y + 1, w - 2, 3, "#b87c40"); p.r(x + 1, y + 1, w - 3, 1, "#e0b070"); p.r(x + 1, y + 3, w - 2, 1, "#8a5628");
  for (let i = 3; i < w - 1; i += 3) p.p(x + i, y + 2, "#f0d8a0");
}
/** A candle in a dish, `y` the top of its flame. */
function candle(p: Pen, x: number, y: number, h = 5) {
  p.r(x - 2, y + h + 2, 6, 2, OUT); p.r(x - 1, y + h + 2, 4, 1, GOLD.l); p.p(x - 1, y + h + 2, GOLD.g);
  p.r(x, y + 2, 2, h, "#f0e8d0"); p.r(x + 1, y + 3, 1, h - 1, "#b8ac90");
  p.gp(x, y, FIRE.mid); p.gp(x, y + 1, FIRE.hot); p.gp(x + 1, y + 1, FIRE.mid);
}
function plate(p: Pen, x: number, y: number, c: string) {
  const m = of(c);
  p.r(x + 1, y, 5, 7, OUT); p.r(x, y + 1, 7, 5, OUT); p.r(x + 1, y + 1, 5, 5, m.l); p.r(x + 2, y + 1, 3, 1, m.g); p.r(x + 1, y + 2, 1, 3, m.h); p.r(x + 2, y + 2, 3, 3, m.h); p.r(x + 3, y + 3, 2, 2, m.l); p.r(x + 5, y + 3, 1, 3, m.m);
}

// ---------------------------------------------------------------------------------------------------- beds
/** The frame and the cover, by who sleeps there: 0 patchwork, 1 a poor pallet, 2 blue wool, 3 green, 4 the watch's cot, 5 Bracken's check, 6 Dale's fleeces, 7 Marsh End's reed frame. */
const FRAMES: Ramp[] = [WOOD, DARKWOOD, WOOD, WOOD, IRON, PALE, WOOD, STRAW];
function cover(p: Pen, r: Rng, k: number, x: number, y: number, w: number, h: number) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edge = i === 0 ? 1.16 : i > w - 3 ? 0.74 : 1, fall = 1.06 - (j / h) * 0.16;
    let c: string, f = 1;
    switch (k) {
      case 0: { const u = (i / 4) | 0, v = (j / 4) | 0; c = PATCH[(hash2(u, v, 911) * PATCH.length) | 0]; if (i % 4 === 3 || j % 4 === 3) f = 0.72; else if (i % 4 === 0 && j % 4 === 0) f = 1.3; break; }
      case 1: c = (i > 7 && i < 13 && j > 3 && j < 8) ? "#7c6a48" : "#6a5038"; if ((i > 7 && i < 13 && (j === 4 || j === 7)) || (i + j * 3) % 7 === 0) f = 0.84; break;
      case 2: c = j === h - 3 || j === h - 5 ? CREAM : "#3e5c84"; if ((i + j) & 1) f = 0.93; break;
      case 3: c = j === h - 3 || j === h - 4 ? "#c8a04c" : "#46704a"; if ((i + j) & 1) f = 0.93; break;
      case 4: c = j === h - 3 ? GOLD.h : "#7c2a30"; if (i === (w >> 1)) f = 0.86; break;
      case 5: { const a = ((i / 3) | 0) & 1, b = ((j / 3) | 0) & 1; c = a && b ? "#7a2a26" : a || b ? "#ac463c" : "#dcc8a6"; break; }
      case 6: c = "#dcd2ba"; f = 0.9 + hash2(i >> 1, j >> 1, 912) * 0.24; if (hash2(i, j, 913) < 0.16) f = 0.74; break;
      default: c = j % 5 === 4 ? "#a4c0b0" : "#3f7072"; if ((i + j) & 1) f = 0.92;
    }
    p.p(x + i, y + j, shade(c, f * edge * fall));
  }
  void r;
}
const homebed: PropArt = (v, _alt, M) => M(18, 32, (p, r) => {
  const k = v & 7, m = FRAMES[k], poor = k === 1;
  p.r(1, 31, 16, 1, "rgba(0,0,0,0.35)");
  p.r(0, 3, 18, 28, OUT);
  p.r(1, 5, 1, 24, m.h); p.r(16, 5, 1, 24, m.d);
  // the mattress, and the sheet over it
  p.r(2, 5, 14, 23, poor ? "#b8a878" : LINEN_D); p.r(2, 5, 13, 22, poor ? "#cbbc8c" : "#ddd4be");
  // a pillow with last night's head still in it
  p.r(3, 6, 12, 7, "rgba(60,50,40,0.5)"); p.r(4, 6, 10, 6, LINEN_D); p.r(4, 6, 10, 4, LINEN); p.r(6, 8, 6, 2, "#d8cfb8"); p.r(4, 6, 3, 1, "#fffaf0");
  // the cover, its edge turned down
  cover(p, r, k, 2, 15, 14, 13);
  if (!poor) { p.r(2, 13, 14, 2, LINEN); p.r(2, 14, 14, 1, "#d0c6ae"); p.r(12, 13, 4, 2, LINEN_D); }
  p.r(2, 15, 14, 1, "rgba(0,0,0,0.25)");
  // head and foot
  if (poor) {
    beam(p, 0, 1, 18, 4, m);
    for (const [x, y] of [[2, 27], [5, 28], [13, 26], [15, 12], [2, 11]]) { p.p(x, y, STRAW.g); p.p(x + 1, y, STRAW.l); }
  } else {
    p.r(0, 0, 18, 6, OUT); p.r(1, 1, 16, 4, m.l); p.r(1, 1, 16, 1, m.g); p.r(1, 4, 16, 1, m.m);
    if (k === 7) for (let i = 2; i < 16; i += 2) p.r(i, 1, 1, 4, STRAW.d); else { p.r(4, 2, 10, 2, m.m); p.r(4, 2, 10, 1, m.d); p.p(9, 2, m.g); p.p(8, 2, m.g); }
    for (const x of [0, 15]) { p.r(x, 0, 3, 7, OUT); p.r(x + 1, 0, 1, 6, x ? m.m : m.g); }
  }
  beam(p, 0, 27, 18, 4, m);
  if (k === 5) for (const x of [1, 15]) { p.r(x, 27, 2, 4, OUT); p.r(x, 28, 2, 2, PALE.g); p.p(x, 28, PALE.l); }
});
/** Two can sleep in it: 0 crimson, 1 blue. Turned posts and gilt, for people with a housekeeper once a week. */
const doublebed: PropArt = (v, _alt, M) => M(32, 36, (p) => {
  const q = of(v & 1 ? "#2e4a7e" : "#8a2a38");
  p.r(1, 35, 30, 1, "rgba(0,0,0,0.38)");
  p.r(1, 4, 30, 30, OUT); p.r(2, 6, 1, 26, DARKWOOD.h); p.r(29, 6, 1, 26, DARKWOOD.d);
  p.r(3, 6, 26, 26, "#ddd4be");
  for (const x of [4, 17]) { p.r(x, 7, 11, 6, LINEN_D); p.r(x, 7, 11, 4, LINEN); p.r(x + 2, 9, 7, 2, "#d8cfb8"); p.r(x, 7, 3, 1, "#fffaf0"); }
  for (let y = 16; y < 32; y++) for (let x = 3; x < 29; x++) {
    const d = (x + y) % 8, e = (x - y + 80) % 8, dot = ((x + y) >> 3) % 2 === 0 && d === 4 && e === 4;
    p.p(x, y, dot ? GOLD.h : d === 0 || e === 0 ? q.d : shade(q.l, (x < 6 ? 1.2 : x > 25 ? 0.74 : 1) * (1.08 - (y - 16) * 0.012)));
  }
  p.r(3, 13, 26, 3, LINEN); p.r(3, 15, 26, 1, "#d0c6ae"); p.r(3, 16, 26, 1, "rgba(0,0,0,0.28)");
  p.r(2, 0, 28, 7, OUT); p.r(3, 1, 26, 5, DARKWOOD.l); p.r(3, 1, 26, 1, DARKWOOD.g); p.r(3, 5, 26, 1, DARKWOOD.d); p.r(8, 2, 16, 3, q.l); p.r(8, 2, 16, 1, q.g); p.p(16, 3, GOLD.g); p.p(15, 3, GOLD.g);
  beam(p, 1, 31, 30, 4, DARKWOOD);
  for (const [x, y, h] of [[0, 0, 9], [28, 0, 9], [0, 27, 8], [28, 27, 8]]) { p.r(x, y, 4, h, OUT); p.r(x + 1, y + 1, 1, h - 2, DARKWOOD.g); p.r(x + 2, y + 1, 1, h - 2, DARKWOOD.l); p.r(x + 1, y, 2, 1, GOLD.g); }
});
const nightstand: PropArt = (_v, _alt, M) => M(12, 20, (p) => {
  cast(p, 0, 17, 12);
  block(p, 0, 9, 12, 10, 2, WOOD); p.r(2, 14, 8, 3, OUT); p.r(3, 14, 6, 2, WOOD.h); p.p(5, 15, GOLD.g); p.p(6, 15, GOLD.l);
  candle(p, 5, 0);
});
const washstand: PropArt = (_v, _alt, M) => M(18, 24, (p) => {
  cast(p, 0, 21, 18);
  post(p, 1, 12, 3, 11); post(p, 14, 12, 3, 11, DARKWOOD); beam(p, 1, 18, 16, 3, DARKWOOD);
  p.r(0, 9, 18, 5, OUT); p.r(1, 10, 16, 1, WOOD.g); p.r(1, 11, 16, 2, WOOD.h); p.r(1, 13, 16, 1, WOOD.m);
  // the basin, with this morning's water in it
  p.r(1, 6, 10, 5, OUT); p.r(2, 7, 8, 1, "#6a98ac"); p.r(3, 7, 4, 1, "#a8d0dc"); p.r(2, 8, 8, 2, CREAM); p.r(2, 9, 8, 1, "#5a7aa8"); p.r(8, 8, 2, 2, "#b8ae96");
  jug(p, 11, 11, "#d8d0bc"); p.r(12, 7, 4, 1, "#5a7aa8");
  p.r(4, 14, 7, 6, OUT); p.r(5, 14, 5, 5, LINEN); p.r(5, 17, 5, 1, "#a8443c"); p.r(9, 14, 1, 5, LINEN_D);
});
/** 0 plain oak, 1 painted with flowers, 2 walnut and gilt. */
const wardrobe: PropArt = (v, _alt, M) => M(26, 38, (p, r) => {
  const k = v % 3, m = k === 2 ? DARKWOOD : k === 1 ? of("#4e6e5e") : WOOD;
  cast(p, 0, 35, 26);
  p.r(1, 3, 24, 34, OUT);
  p.r(0, 0, 26, 5, OUT); p.r(1, 1, 24, 2, m.h); p.r(1, 1, 24, 1, m.g); p.r(1, 3, 24, 1, m.d);
  for (const x of [2, 13]) {
    p.r(x, 5, 11, 26, m.l); p.r(x, 5, 1, 26, m.h); p.r(x + 10, 5, 1, 26, m.d);
    for (const [y, h] of [[7, 9], [18, 11]]) { p.r(x + 2, y, 7, h, OUT); p.r(x + 3, y + 1, 5, h - 2, m.m); p.r(x + 3, y + 1, 5, 1, m.d); p.r(x + 3, y + h - 2, 5, 1, m.h); }
    if (k === 1) for (const [fx, fy, c] of [[5, 11, "#e0b84c"], [5, 23, "#d86a58"], [4, 26, "#e8dcc0"]] as const) { p.p(x + fx, fy, c); p.p(x + fx - 1, fy + 1, c); p.p(x + fx + 1, fy + 1, c); p.p(x + fx, fy + 1, "#fff0c0"); p.p(x + fx, fy + 2, "#8ab068"); }
    if (k === 2) { p.r(x + 3, 9, 5, 1, GOLD.l); p.r(x + 3, 20, 5, 1, GOLD.l); }
  }
  if (!k) grit(p, r, 3, 6, 20, 24, 26, WOOD);
  p.r(12, 5, 1, 26, OUT); p.p(11, 17, GOLD.g); p.p(14, 17, GOLD.g); p.p(11, 18, GOLD.d); p.p(14, 18, GOLD.d);
  p.r(2, 31, 22, 4, m.l); p.r(2, 31, 22, 1, m.h); p.r(2, 34, 22, 1, m.d); p.r(5, 32, 16, 2, m.m); p.r(12, 32, 2, 1, GOLD.l);
  for (const x of [1, 21]) p.r(x, 35, 4, 3, OUT);
});
const trunk: PropArt = (v, _alt, M) => M(20, 15, (p, r) => {
  const c = of(["#6a4a30", "#4a5e6e", "#6e3a34", "#5a6a40"][v & 3]);
  cast(p, 0, 12, 20);
  p.r(0, 1, 20, 13, OUT); p.r(1, 0, 18, 1, OUT);
  p.r(1, 1, 18, 4, c.h); p.r(1, 1, 18, 1, c.g); p.r(1, 5, 18, 1, OUT); boards(p, r, 1, 6, 18, 7, 5, c);
  for (const x of [3, 15]) { p.r(x, 1, 2, 12, IRON.m); p.r(x, 1, 1, 12, IRON.l); p.p(x, 2, IRON.g); p.p(x, 7, IRON.g); }
  p.r(8, 4, 4, 4, OUT); p.r(9, 5, 2, 2, GOLD.h); p.p(9, 5, GOLD.g);
});

// ---------------------------------------------------------------------------------------------------- the kitchen
/** 0 roots and greens, 1 eels, 2 a joint, 3 honey, all part way to being supper. */
const worktop: PropArt = (v, _alt, M) => M(34, 25, (p, r) => {
  cast(p, 0, 22, 34);
  p.r(1, 12, 32, 12, OUT); boards(p, r, 2, 13, 14, 10, 5); boards(p, r, 18, 13, 14, 10, 5, DARKWOOD);
  p.r(7, 17, 3, 1, OUT); p.r(7, 17, 3, 1, IRON.l); p.r(23, 17, 3, 1, IRON.l);
  p.r(0, 8, 34, 5, OUT); p.r(1, 9, 32, 1, PALE.g); p.r(1, 10, 32, 2, PALE.h); p.r(1, 12, 32, 1, PALE.m); for (let x = 7; x < 32; x += 9) p.p(x, 11, PALE.d);
  jug(p, 25, 10, CLAY);
  // the board, and what is on it
  p.r(2, 6, 14, 4, OUT); p.r(3, 7, 12, 1, WOOD.g); p.r(3, 8, 12, 1, WOOD.l);
  p.r(13, 5, 6, 2, OUT); p.r(14, 5, 4, 1, STEEL); p.r(18, 5, 3, 2, OUT); p.p(19, 5, WOOD.h);
  const k = v & 3;
  if (k === 0) { p.r(4, 2, 7, 6, OUT); p.r(3, 3, 9, 4, OUT); p.r(4, 3, 7, 4, "#5e9040"); p.r(4, 3, 4, 1, "#a8cc70"); p.r(6, 4, 1, 3, "#c8dc98"); p.r(9, 5, 2, 2, "#3e6a2c"); for (const x of [18, 21]) { p.r(x, 7, 3, 3, OUT); p.r(x, 7, 2, 2, "#d8783a"); p.p(x, 6, "#6a9a3a"); } }
  else if (k === 1) for (let j = 0; j < 3; j++) { p.r(3, 2 + j * 2, 11, 2, OUT); for (let i = 0; i < 9; i++) p.p(4 + i, 2 + j * 2 + (Math.sin(i * 0.9 + j) > 0 ? 0 : 1), i & 1 ? "#7a8a78" : "#54645a"); p.p(12, 2 + j * 2, "#c8d4c0"); }
  else if (k === 2) { p.r(3, 2, 10, 6, OUT); p.r(4, 3, 8, 4, "#9a3e34"); p.r(4, 3, 8, 1, "#e0b09a"); p.r(6, 4, 3, 2, "#c86a58"); p.r(12, 4, 3, 2, OUT); p.r(12, 4, 3, 1, "#e8e0d0"); }
  else for (const x of [3, 8]) { p.r(x, 2, 5, 6, OUT); p.r(x + 1, 3, 3, 4, "#d8902a"); p.r(x + 1, 3, 1, 4, "#ffd870"); p.r(x + 1, 2, 3, 1, CREAM); }
});
/** 0 slipware, 1 pewter and a gilt cup. */
const dresser: PropArt = (v, _alt, M) => M(34, 40, (p, r) => {
  const rich = (v & 1) === 1, m = rich ? DARKWOOD : WOOD, ware = rich ? ["#a8b0b8", "#c4ccd4", "#a8b0b8"] : ["#b0683e", "#d8cba8", "#5a7a8a"];
  cast(p, 0, 37, 34);
  p.r(1, 0, 32, 24, OUT); p.r(3, 2, 28, 22, "#22160e");
  p.r(1, 0, 32, 3, OUT); p.r(2, 1, 30, 1, m.g); p.r(2, 2, 30, 1, m.m);
  for (const y of [11, 20]) { p.r(2, y, 30, 3, OUT); p.r(3, y, 28, 1, m.h); p.r(3, y + 1, 28, 1, m.m); }
  for (let i = 0; i < 3; i++) plate(p, 5 + i * 9, 4, ware[i]);
  for (let i = 0; i < 4; i++) { const x = 5 + i * 7; if (rich && i === 2) { p.r(x, 14, 5, 6, OUT); p.r(x + 1, 14, 3, 2, GOLD.h); p.r(x + 2, 16, 1, 2, GOLD.l); p.r(x + 1, 18, 3, 1, GOLD.m); } else bowl(p, x, 16, ware[(i + 1) % 3]); }
  post(p, 0, 0, 3, 26, m); post(p, 31, 0, 3, 26, m);
  p.r(0, 23, 34, 16, OUT); p.r(1, 24, 32, 1, m.g); p.r(1, 25, 32, 1, m.h);
  for (const x of [2, 18]) { p.r(x, 27, 14, 10, m.l); p.r(x, 27, 1, 10, m.h); p.r(x + 13, 27, 1, 10, m.d); p.r(x + 3, 29, 8, 6, OUT); p.r(x + 4, 30, 6, 4, m.m); p.r(x + 4, 30, 6, 1, m.d); p.p(x + 7, 31, GOLD.g); }
  if (!rich) grit(p, r, 3, 27, 28, 9, 14, WOOD);
});
/** Food on it always, and a candle: 0 broth and a loaf, 1 a cloth and plate, 2 cheese and a jug. */
const hometable: PropArt = (v, _alt, M) => M(38, 27, (p) => {
  const k = v % 3, m = k === 1 ? DARKWOOD : WOOD;
  cast(p, 1, 24, 36);
  for (const x of [3, 31]) post(p, x, 16, 4, 10, m);
  beam(p, 6, 20, 26, 3, DARKWOOD);
  p.r(0, 6, 38, 13, OUT); p.r(1, 7, 36, 9, m.h); p.r(1, 7, 36, 1, m.g); p.r(1, 10, 36, 1, m.l); p.r(1, 13, 36, 1, m.l); p.r(1, 16, 36, 2, m.m); p.r(30, 8, 7, 8, m.l);
  if (k === 1) { // a linen cloth, its hem embroidered
    p.r(4, 6, 30, 14, OUT); p.r(5, 7, 28, 9, LINEN); p.r(5, 7, 28, 1, "#fffaf0"); p.r(5, 16, 28, 3, LINEN_D); p.r(27, 8, 6, 8, "#ddd4be"); for (let x = 6; x < 32; x += 3) p.p(x, 17, "#8a2a38");
    for (const x of [6, 25]) { p.r(x, 9, 7, 5, OUT); p.r(x + 1, 9, 5, 4, "#c4ccd4"); p.r(x + 2, 10, 3, 2, "#a8b0b8"); p.p(x + 1, 9, "#f4f8fc"); }
    for (const x of [14, 22]) { p.r(x, 7, 3, 5, OUT); p.r(x, 7, 3, 2, GOLD.h); p.p(x + 1, 9, GOLD.l); p.p(x, 7, GOLD.g); }
    candle(p, 18, 0, 6);
  } else if (k === 0) { bowl(p, 4, 10, CLAY, "#c8963e"); bowl(p, 27, 10, CLAY, "#c8963e"); loaf(p, 12, 11, 8); p.r(22, 9, 1, 4, WOOD.d); candle(p, 19, 0, 5); }
  else { p.r(5, 9, 9, 5, OUT); p.r(6, 9, 7, 2, "#f0d478"); p.r(6, 11, 7, 2, "#d8ac3c"); p.p(11, 9, "#fff0b0"); p.r(11, 11, 2, 2, "#a87c24"); jug(p, 25, 14, "#5e7e6a"); bowl(p, 15, 11, CLAY); candle(p, 19, 0, 5); }
});
/** `v & 3`: the way it faces: 0 the viewer, 1 away, 2 right, 3 left. `v & 4`: cushioned. */
const homechair: PropArt = (v, _alt, M) => M(12, 18, (p) => {
  const dir = v & 3, rich = !!(v & 4), m = rich ? DARKWOOD : WOOD, c = of("#8a2a38"), q = side(p, 12, dir === 3);
  p.r(1, 17, 10, 1, "rgba(0,0,0,0.32)");
  if (dir === 0) {
    for (const x of [1, 8]) post(p, x, 0, 3, 11, m);
    for (const y of [1, 5]) { p.r(3, y, 6, 3, OUT); p.r(3, y + 1, 6, 1, m.h); }
    for (const x of [1, 8]) p.r(x, 12, 3, 6, OUT), p.r(x + 1, 13, 1, 4, m.l);
    p.r(0, 9, 12, 5, OUT); p.r(1, 10, 10, 2, rich ? c.h : STRAW.l); p.r(1, 10, 10, 1, rich ? c.g : STRAW.g); p.r(1, 12, 10, 1, m.m);
  } else if (dir === 1) {
    // (its back to us, and no higher than a pair of shoulders, so that whoever is on it still shows)
    for (const x of [1, 8]) post(p, x, 6, 3, 11, m);
    for (const y of [7, 11]) { p.r(3, y, 6, 3, OUT); p.r(3, y + 1, 6, 1, y === 7 ? m.g : rich ? c.l : m.h); }
    p.r(3, 15, 6, 1, m.d);
  } else {
    q(1, 0, 3, 17, OUT); q(2, 1, 1, 15, m.h); q(3, 3, 1, 6, m.d);
    q(8, 12, 3, 6, OUT); q(9, 13, 1, 4, m.l); q(3, 14, 6, 1, m.d);
    q(1, 9, 11, 5, OUT); q(2, 10, 9, 2, rich ? c.h : STRAW.l); q(2, 10, 9, 1, rich ? c.g : STRAW.g); q(2, 12, 9, 1, m.m);
  }
});
/** By the fire: 0 faces left, 1 right. */
const rocker: PropArt = (v, _alt, M) => M(18, 23, (p) => {
  const q = side(p, 18, !!(v & 1)), c = of(v & 2 ? "#4a6a5a" : "#7a4a62");
  p.r(2, 22, 14, 1, "rgba(0,0,0,0.32)");
  q(13, 0, 3, 14, OUT); q(14, 1, 1, 12, WOOD.h); q(11, 1, 3, 11, OUT); for (const y of [2, 5, 8]) q(11, y, 2, 2, WOOD.l);
  q(4, 7, 9, 3, OUT); q(5, 8, 8, 1, WOOD.h); q(4, 9, 2, 5, OUT); q(4, 9, 1, 4, WOOD.l);
  q(3, 12, 13, 5, OUT); q(4, 13, 10, 2, c.l); q(4, 13, 10, 1, c.g); q(4, 15, 11, 1, WOOD.m); q(10, 3, 2, 9, c.l); q(10, 3, 1, 9, c.h);
  for (const x of [5, 12]) { q(x, 16, 3, 5, OUT); q(x + 1, 16, 1, 4, WOOD.l); }
  // the runners, turned up at the ends
  q(2, 20, 14, 2, OUT); q(3, 20, 12, 1, WOOD.h); q(0, 18, 3, 3, OUT); q(1, 19, 1, 1, WOOD.g); q(15, 18, 3, 3, OUT); q(16, 19, 1, 1, WOOD.l);
});
const logbasket: PropArt = (_v, _alt, M) => M(14, 14, (p) => {
  cast(p, 0, 11, 14);
  for (const [x, y, c] of [[2, 1, 0], [6, 0, 1], [9, 2, 2], [4, 3, 1]] as const) { p.r(x, y, 5, 5, OUT); p.r(x + 1, y, 3, 1, OUT); p.r(x + 1, y + 1, 3, 3, ["#a8824e", "#c09a62", "#94703f"][c]); p.p(x + 1, y + 1, "#dcb880"); p.p(x + 2, y + 2, "#6a4a28"); }
  p.r(0, 6, 14, 7, OUT); for (let j = 0; j < 5; j++) for (let i = 0; i < 12; i++) p.p(1 + i, 7 + j, ((i >> 1) + j) & 1 ? (i > 8 ? "#7a5a34" : "#a47c4a") : i > 8 ? "#5e4426" : "#7a5634");
  p.r(1, 6, 12, 1, "#c09a62");
});

// ---------------------------------------------------------------------------------------------------- fires
/** The pot, on its hook or its three legs. */
function pot(p: Pen, x: number, y: number) {
  p.r(x + 1, y, 9, 8, OUT); p.r(x, y + 1, 11, 6, OUT); p.r(x + 1, y + 2, 9, 4, IRON.m); p.r(x + 1, y + 2, 3, 4, IRON.l); p.p(x + 2, y + 2, IRON.g); p.r(x + 8, y + 3, 2, 3, IRON.d); p.r(x + 1, y + 1, 9, 1, IRON.h); p.r(x + 2, y + 1, 7, 1, "#a8743a");
}
/** Lit: a cook's fire. Not: raked over, and only the embers awake. */
function fire(p: Pen, x: number, y: number, w: number, lit: boolean) {
  if (!lit) { p.r(x + 1, y + 6, w - 2, 3, "#3a302c"); p.r(x + 3, y + 5, w - 7, 1, "#4a3e38"); for (const [i, j] of [[4, 6], [w - 6, 7], [(w >> 1) - 1, 6], [(w >> 1) + 3, 7]]) p.gp(x + i, y + j, "#8a2c12"); return; }
  p.g(x, y + 4, w, 5, FIRE.low); p.g(x + 2, y + 2, w - 4, 6, FIRE.mid); p.g(x + 5, y + 3, w - 10, 5, FIRE.hot);
  p.g(x + 1, y + 1, 2, 3, FIRE.low); p.g(x + w - 4, y, 2, 4, FIRE.low); p.g(x + (w >> 1) - 4, y - 1, 2, 3, FIRE.mid); p.g(x + (w >> 1) + 3, y, 2, 3, FIRE.mid);
}
/** 0 fieldstone, 1 brick. */
const homehearth: PropArt = (v, lit, M) => M(44, 40, (p, r) => {
  const m = v & 1 ? BRICK : STONE;
  p.r(0, 9, 44, 31, OUT);
  for (let y = 13, j = 0; y < 39; y += v & 1 ? 3 : 5, j++) for (let x = j & 1 ? -3 : 1; x < 43; x += v & 1 ? 6 : 9) {
    const xx = Math.max(1, x), w = Math.min(x + (v & 1 ? 5 : 8), 43) - xx, h = Math.min(v & 1 ? 2 : 4, 39 - y);
    if (w <= 0) continue;
    p.r(xx, y, w, h, shade(xx > 32 ? m.m : m.l, 0.92 + hash2(x, y, 921) * 0.18)); p.r(xx, y, w, 1, m.h); if (h > 2) p.r(xx, y + h - 1, w, 1, m.d);
  }
  if (!(v & 1)) grit(p, r, 1, 14, 42, 24, 46);
  beam(p, 0, 8, 44, 6);
  // the mantel: a clock would be too much to hope for
  jug(p, 4, 9, "#5a7a8a"); plate(p, 13, 2, "#d8cba8"); p.r(24, 4, 4, 5, OUT); p.r(25, 5, 2, 3, "#d8902a"); p.p(25, 5, "#ffd870"); candle(p, 34, 0, 4);
  p.r(6, 17, 32, 22, OUT); p.r(8, 19, 28, 19, "#0c0808"); p.r(10, 17, 24, 2, "#0c0808"); p.r(8, 19, 2, 19, "#2a1a14"); p.r(34, 19, 2, 19, "#1c100c");
  beam(p, 11, 34, 22, 4, DARKWOOD);
  fire(p, 13, 28, 18, lit);
  // the crane, and supper
  p.r(9, 20, 1, 14, IRON.l); p.r(9, 20, 14, 1, IRON.h); p.r(20, 21, 1, 3, IRON.l); pot(p, 15, 23);
  block(p, 2, 37, 40, 3, 1, STONE);
});
const firepan: PropArt = (_v, lit, M) => M(24, 27, (p) => {
  cast(p, 1, 24, 22);
  block(p, 1, 21, 22, 6, 2, STONE);
  p.r(3, 15, 18, 7, OUT); p.r(4, 18, 16, 3, IRON.d); p.r(4, 18, 16, 1, IRON.l); for (let x = 6; x < 20; x += 3) p.r(x, 18, 1, 3, IRON.m);
  p.r(4, 15, 16, 3, "#1a1210");
  if (lit) { p.g(5, 14, 14, 4, FIRE.low); p.g(7, 14, 10, 3, FIRE.mid); p.g(10, 14, 4, 2, FIRE.hot); p.gp(4, 13, FIRE.mid); p.gp(18, 12, FIRE.low); } else for (const x of [7, 11, 16]) p.gp(x, 16, "#8a2c12");
  p.line(5, 15, 8, 5, IRON.l); p.line(18, 15, 15, 5, IRON.m); p.r(11, 13, 1, 3, IRON.l);
  pot(p, 6, 4); p.line(7, 4, 11, 0, IRON.h); p.line(12, 0, 16, 4, IRON.m);
});
const bakeoven: PropArt = (_v, lit, M) => M(46, 46, (p) => {
  cast(p, 0, 43, 46);
  for (let y = 0; y < 32; y++) {
    const half = Math.round(22 * Math.sqrt(Math.max(0, 1 - ((31 - y) / 31.5) ** 2)));
    p.r(23 - half, y, half * 2, 1, OUT);
    if (!y || half < 3) continue;
    for (let x = 24 - half; x < 22 + half; x++) {
      const j = (y / 3) | 0, a = (x + (j & 1 ? 3 : 0)) % 7, t = (x - 23 + half) / (half * 2);
      p.p(x, y, y % 3 === 2 || a === 0 ? BRICK.d : shade(t < 0.3 ? BRICK.h : t < 0.7 ? BRICK.l : BRICK.m, 0.9 + hash2((x / 7) | 0, j, 922) * 0.22));
    }
  }
  p.r(1, 30, 44, 15, OUT);
  for (let y = 31, j = 0; y < 44; y += 3, j++) for (let x = j & 1 ? -2 : 2; x < 44; x += 6) { const xx = Math.max(2, x), w = Math.min(x + 5, 44) - xx; if (w > 0) { p.r(xx, y, w, 2, x > 32 ? BRICK.m : BRICK.l); p.r(xx, y, w, 1, BRICK.h); } }
  // the mouth, arched in keep stone; the peel leaning by it
  p.r(12, 13, 22, 18, OUT); p.r(14, 11, 18, 2, OUT); p.r(13, 14, 2, 16, STONE.h); p.r(31, 14, 2, 16, STONE.m); p.r(15, 12, 16, 2, STONE.g); p.r(15, 15, 16, 15, "#0e0806");
  if (lit) { p.g(16, 22, 14, 7, FIRE.low); p.g(18, 24, 10, 5, FIRE.mid); p.g(20, 25, 6, 3, FIRE.hot); p.g(17, 20, 2, 3, FIRE.low); p.g(26, 19, 2, 4, FIRE.low); } else for (const x of [18, 23, 27]) p.gp(x, 27, "#8a2c12");
  p.r(18, 24, 6, 3, "rgba(60,30,10,0.55)");
  block(p, 10, 29, 26, 4, 2, STONE);
  p.r(14, 35, 18, 9, OUT); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { p.r(15 + i * 4, 36 + j * 4, 4, 4, OUT); p.r(15 + i * 4, 36 + j * 4, 3, 3, (i + j) & 1 ? "#a8824e" : "#c09a62"); p.p(16 + i * 4, 37 + j * 4, "#6a4a28"); }
  p.line(41, 44, 38, 12, PALE.h); p.line(42, 44, 39, 12, OUT); p.r(34, 4, 8, 10, OUT); p.r(35, 5, 6, 8, PALE.l); p.r(35, 5, 2, 8, PALE.g);
});

// ---------------------------------------------------------------------------------------------------- the corner that is work
const doughtrough: PropArt = (_v, _alt, M) => M(34, 23, (p, r) => {
  cast(p, 0, 20, 34);
  for (const x of [3, 27]) post(p, x, 12, 4, 10); beam(p, 5, 16, 24, 3, DARKWOOD);
  p.r(0, 5, 34, 10, OUT); boards(p, r, 1, 10, 32, 4, 8, PALE); p.r(1, 6, 32, 4, PALE.d); p.r(1, 6, 32, 1, PALE.g);
  p.r(3, 3, 15, 6, OUT); p.r(4, 4, 13, 4, "#e8dcc0"); p.r(4, 4, 8, 1, "#fff8e8"); p.r(12, 6, 5, 2, "#c4b490"); p.r(7, 6, 3, 1, "#cabd9c");
  for (const x of [20, 26]) { p.r(x, 5, 6, 4, OUT); p.r(x + 1, 5, 4, 3, "#e0d0ac"); p.r(x + 1, 5, 3, 1, "#f8ecd0"); }
  for (let i = 0; i < 22; i++) p.p(1 + ((r() * 32) | 0), 8 + ((r() * 6) | 0), "rgba(248,240,224,0.7)");
});
const breadrack: PropArt = (_v, _alt, M) => M(28, 32, (p) => {
  cast(p, 0, 29, 28);
  p.r(2, 2, 24, 28, "#20140c");
  for (let j = 0; j < 3; j++) { beam(p, 1, 9 + j * 9, 26, 3, PALE); for (let i = 0; i < 2 + (j & 1); i++) loaf(p, 3 + i * (j & 1 ? 8 : 11), 4 + j * 9, j & 1 ? 7 : 10); }
  post(p, 0, 0, 3, 31); post(p, 25, 0, 3, 31, DARKWOOD);
});
const spinwheel: PropArt = (_v, _alt, M) => M(26, 28, (p) => {
  cast(p, 1, 25, 24);
  p.line(4, 26, 8, 16, WOOD.l); p.line(5, 26, 9, 16, OUT); p.line(21, 26, 17, 16, WOOD.m); beam(p, 2, 17, 22, 4);
  for (let y = 0; y < 17; y++) for (let x = 0; x < 17; x++) {
    const dx = x - 8, dy = y - 8, d = Math.hypot(dx, dy);
    if (d > 8.5) continue;
    if (d > 7.6) p.p(8 + x, 1 + y, OUT); else if (d > 6.2) p.p(8 + x, 1 + y, dx + dy < -2 ? WOOD.g : dx + dy > 4 ? WOOD.m : WOOD.h); else if (d > 5.4) p.p(8 + x, 1 + y, OUT);
    else if (d < 1.8) p.p(8 + x, 1 + y, d < 1 ? GOLD.h : OUT); else if (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy)) p.p(8 + x, 1 + y, WOOD.l);
  }
  post(p, 2, 8, 3, 10); p.r(0, 5, 7, 4, OUT); p.r(1, 6, 5, 2, "#e8dcc0"); p.p(1, 6, "#fffaf0"); p.line(6, 7, 12, 3, "#e8dcc0");
  p.r(18, 21, 7, 5, OUT); p.r(19, 21, 5, 4, "#d8ccb0"); p.r(19, 21, 3, 1, "#fffaf0"); p.r(20, 23, 3, 1, "#a8303a");
});
/** A lamb by the fire, in hurdles and straw. */
const lambpen: PropArt = (_v, _alt, M) => M(34, 25, (p, r) => {
  cast(p, 0, 22, 34);
  p.r(1, 6, 32, 17, "#6a5a30");
  for (let i = 0; i < 70; i++) p.r(2 + ((r() * 28) | 0), 7 + ((r() * 14) | 0), 3, 1, [STRAW.d, STRAW.l, STRAW.g, STRAW.m][(r() * 4) | 0]);
  beam(p, 0, 3, 34, 3, PALE);
  // folded up, chin on its knees
  p.r(9, 9, 15, 9, OUT); p.r(8, 11, 17, 6, OUT);
  for (let y = 0; y < 7; y++) for (let x = 0; x < 13; x++) p.p(10 + x, 10 + y, shade("#e8e0cc", (x + y < 6 ? 1.06 : x + y > 13 ? 0.76 : 0.94) * (hash2(x >> 1, y >> 1, 923) < 0.3 ? 0.86 : 1.04)));
  p.r(4, 11, 7, 6, OUT); p.r(5, 12, 5, 4, "#3a3236"); p.r(5, 12, 5, 1, "#5a5056"); p.p(6, 13, "#f0e8d0"); p.r(8, 10, 3, 2, OUT); p.p(9, 11, "#3a3236"); p.p(4, 14, "#8a7a80");
  p.r(10, 17, 4, 2, "#3a3236");
  for (const x of [0, 15, 30]) post(p, x, 1, 4, 23, PALE);
  for (const y of [13, 18]) { p.r(1, y, 32, 2, OUT); p.r(1, y, 32, 1, y === 13 ? "rgba(192,160,112,0.95)" : PALE.l); }
});
const shavehorse: PropArt = (_v, _alt, M) => M(34, 25, (p, r) => {
  cast(p, 0, 22, 32);
  for (const [a, b] of [[4, 2], [8, 9], [24, 23], [28, 30]]) { p.line(a, 14, b, 23, OUT); p.line(a + 1, 14, b + 1, 23, WOOD.m); }
  beam(p, 1, 11, 26, 4); p.r(5, 2, 5, 10, OUT); p.r(6, 3, 3, 8, WOOD.l); p.r(6, 3, 3, 1, WOOD.g); beam(p, 9, 7, 13, 3, PALE); p.r(12, 5, 8, 2, OUT); p.r(13, 5, 6, 1, STEEL);
  // the cask it is all for, one hoop on
  p.r(23, 3, 11, 19, OUT); [WOOD.l, WOOD.g, WOOD.h, WOOD.l, WOOD.h, WOOD.l, WOOD.m, WOOD.l, WOOD.m].forEach((c, i) => p.r(24 + i, 3 + (i * 3) % 4, 1, 18 - (i * 3) % 4, c)); p.r(23, 16, 11, 2, IRON.m); p.r(24, 16, 4, 1, IRON.g);
  for (let i = 0; i < 16; i++) { const x = 2 + ((r() * 20) | 0), y = 19 + ((r() * 4) | 0); p.r(x, y, 2, 1, "#dcc090"); p.p(x + 2, y - 1, "#b89458"); }
});

// ---------------------------------------------------------------------------------------------------- walls, papers, small things
/** What hangs by the door says who lives there (content/homes.ts: PEGS). */
const tradepegs: PropArt = (v, _alt, M) => M(32, 24, (p) => {
  const who = PEGS[v % PEGS.length];
  const cloak = (x: number, c: string, h = 17) => { const m = of(c); p.r(x + 2, 2, 6, 3, OUT); p.r(x + 1, 4, 8, h - 2, OUT); p.r(x, 9, 10, h - 7, OUT); p.r(x + 2, 5, 6, h - 4, m.l); p.r(x + 1, 10, 8, h - 9, m.l); p.r(x + 2, 5, 2, h - 4, m.h); p.r(x + 1, 10, 1, h - 9, m.g); p.r(x + 5, 6, 1, h - 5, m.d); p.r(x + 7, 9, 2, h - 8, m.m); };
  const hat = (x: number, c: string, brim: number) => { const m = of(c); p.r(x + 2, 4, 6, 4, OUT); p.r(x + 3, 5, 4, 3, m.l); p.r(x + 3, 5, 2, 1, m.g); p.r(x + 5 - brim, 8, brim * 2, 3, OUT); p.r(x + 6 - brim, 9, brim * 2 - 2, 1, m.h); };
  const stick = (x: number, m: Ramp, top = 2) => { p.r(x - 1, top, 3, 22 - top, OUT); p.r(x, top + 1, 1, 20 - top, m.h); };
  const apron = (x: number, c: string) => { const m = of(c); p.r(x + 1, 4, 7, 4, OUT); p.r(x, 7, 9, 12, OUT); p.r(x + 2, 5, 5, 3, m.l); p.r(x + 1, 8, 7, 10, m.l); p.r(x + 1, 8, 2, 10, m.h); p.r(x + 2, 12, 5, 3, m.m); };
  p.r(0, 1, 32, 4, OUT); p.r(1, 2, 30, 1, WOOD.g); p.r(1, 3, 30, 1, WOOD.l);
  switch (who) {
    case "resident": cloak(1, "#6e8a5e"); hat(11, "#b89a5a", 5); p.r(22, 5, 9, 1, "#8a6238"); p.r(23, 6, 8, 8, OUT); p.r(24, 7, 6, 6, "#a47c4a"); p.r(24, 7, 6, 1, "#d8b880"); break;
    case "watch": cloak(1, "#33548a"); p.r(13, 5, 9, 8, OUT); p.r(14, 6, 7, 5, IRON.l); p.r(14, 6, 3, 2, IRON.g); p.r(13, 10, 9, 2, IRON.d); p.p(17, 4, "#c84a3a"); stick(27, WOOD, -1); p.r(26, -1, 3, 3, STEEL); break;
    case "labourer": cloak(1, "#8a6a4a", 14); hat(11, "#7c5a38", 4); stick(26, WOOD); p.r(23, 15, 7, 7, OUT); p.r(24, 16, 5, 5, IRON.l); p.r(24, 16, 2, 5, IRON.g); break;
    case "shepherd": { cloak(1, "#dcd2ba", 15); for (const [x, y] of [[3, 7], [6, 9], [3, 12], [7, 14]]) p.p(x, y, "#a89c80"); hat(11, "#6a5e54", 5); stick(26, PALE, 3); p.r(26, 1, 4, 2, OUT); p.r(27, 1, 2, 1, PALE.g); p.r(29, 2, 2, 4, OUT); p.p(29, 3, PALE.h); break; }
    case "apiarist": hat(1, "#dcbc66", 5); p.r(2, 10, 8, 9, "rgba(228,220,196,0.55)"); cloak(12, "#d0bd89", 15); p.r(24, 6, 6, 8, OUT); p.r(25, 7, 4, 6, "#8a4a36"); p.r(26, 4, 2, 3, OUT); p.p(26, 5, IRON.h); break;
    case "coaler": cloak(1, "#3c3638"); hat(11, "#2e2a2c", 4); stick(26, WOOD); p.r(22, 18, 9, 3, OUT); p.r(23, 18, 7, 1, IRON.m); for (const x of [23, 26, 29]) p.r(x, 20, 1, 3, IRON.m); break;
    case "eeler": cloak(1, "#4e6e70"); hat(11, "#3e5658", 5); stick(26, PALE, 5); for (const x of [24, 26, 28]) { p.r(x, 0, 1, 6, IRON.h); } p.r(24, 5, 5, 1, IRON.l); break;
    case "reed": hat(1, "#dcbc66", 5); cloak(12, "#788044", 15); p.r(25, 4, 2, 8, WOOD.h); p.line(26, 12, 30, 17, IRON.h); p.line(30, 17, 26, 21, IRON.g); p.line(27, 13, 30, 16, OUT); break;
    case "mutton": apron(1, "#d8ccb8"); p.r(3, 13, 3, 3, "#8a3a34"); p.r(13, 5, 7, 9, OUT); p.r(14, 6, 5, 7, IRON.h); p.r(14, 6, 5, 1, STEEL); p.r(15, 14, 3, 6, OUT); p.r(16, 14, 1, 5, WOOD.h); p.r(23, 5, 7, 14, OUT); p.r(24, 7, 5, 10, "#a8584a"); p.r(24, 7, 2, 10, "#d89080"); p.r(25, 5, 3, 2, CREAM); break;
    case "baker": apron(1, "#ece4ce"); hat(11, LINEN, 4); stick(26, PALE, 6); p.r(23, 1, 7, 8, OUT); p.r(24, 2, 5, 6, PALE.h); break;
    case "rich": { cloak(1, "#4a2050"); p.r(2, 5, 7, 1, GOLD.h); hat(11, "#2e2a3a", 5); p.line(15, 6, 20, 2, "#e8e0f0"); stick(25, DARKWOOD, 4); p.r(24, 3, 3, 2, GOLD.h); p.r(28, 5, 3, 11, OUT); p.r(28, 6, 2, 9, "#8a2a38"); break; }
    case "elder": cloak(1, "#76647a", 15); p.r(13, 5, 9, 11, OUT); p.r(14, 6, 7, 9, "#b8a882"); for (let y = 7; y < 15; y += 2) p.r(14, y, 7, 1, "#9a8a64"); stick(26, WOOD, 5); p.r(24, 4, 4, 2, OUT); p.p(25, 4, WOOD.g); break;
    default: apron(1, "#6a4a36"); hat(11, "#7c5a38", 4); p.line(24, 5, 30, 19, IRON.h); p.line(25, 5, 31, 19, OUT); p.r(22, 6, 5, 2, GOLD.m); p.line(28, 12, 31, 13, IRON.l);
  }
  for (const x of [5, 15, 26]) { p.p(x, 1, OUT); p.p(x, 2, IRON.h); }
});
const keepshelf: PropArt = (_v, _alt, M) => M(28, 17, (p) => {
  beam(p, 0, 12, 28, 3); p.r(3, 15, 2, 2, WOOD.d); p.r(23, 15, 2, 2, WOOD.d);
  p.r(2, 6, 7, 6, OUT); p.r(3, 7, 5, 4, "#a87848"); p.r(6, 5, 3, 3, OUT); p.p(7, 6, "#c89a62"); p.p(9, 6, GOLD.h); p.r(3, 7, 3, 1, "#d8b07c");
  p.r(11, 4, 3, 8, OUT); p.r(12, 5, 1, 7, STONE.h); p.r(14, 6, 3, 6, OUT); p.r(15, 7, 1, 5, STONE.g); p.r(11, 10, 6, 2, STONE.l);
  p.r(19, 7, 7, 5, OUT); p.r(20, 8, 5, 3, "#4a6a8a"); p.p(20, 8, "#8ab0c8"); p.r(21, 3, 1, 5, "#6a9a4a"); p.p(20, 3, "#d86a78"); p.p(22, 2, "#e8a0a8"); p.p(21, 2, "#d86a78"); p.r(23, 5, 1, 3, "#589a40"); p.p(23, 4, "#e8c860");
});
const dutyboard: PropArt = (_v, _alt, M) => M(34, 20, (p) => {
  p.r(0, 0, 24, 18, OUT); p.r(1, 1, 22, 16, WOOD.l); p.r(1, 1, 22, 1, WOOD.g); p.r(2, 2, 20, 14, "#2c343c");
  for (let y = 4; y < 15; y += 2) { p.r(4, y, 7 - (y % 3), 1, "#b8c0c4"); p.r(14, y, 5 + (y % 4 ? 1 : -1), 1, "#8e989e"); } p.r(12, 3, 1, 12, "#6a747a"); p.r(4, 14, 9, 1, "#d8b060");
  // the keys of the town
  p.r(26, 1, 8, 3, OUT); p.r(27, 2, 6, 1, WOOD.h);
  for (const [x, h, c] of [[27, 8, IRON.h], [30, 10, GOLD.h], [32, 7, IRON.l]] as const) { p.r(x, 4, 1, h, c); p.r(x - 1, 4, 3, 2, c); p.p(x, 5, OUT); p.p(x + 1, 3 + h, c); }
});
const homebooks: PropArt = (v, _alt, M) => M(26, 38, (p) => {
  cast(p, 0, 35, 26);
  p.r(1, 1, 24, 36, OUT); p.r(3, 3, 20, 31, "#1c120c");
  for (let j = 0; j < 4; j++) {
    const y = 10 + j * 8;
    for (let x = 3, i = 0; x < 22; i++) { const w = 1 + ((hash2(i + v * 9, j, 924) * 2.4) | 0), h = 5 + ((hash2(i, j + v, 925) * 2.2) | 0), c = of(["#7a2a30", "#2e4a6e", "#4a6a3e", "#8a6a34", "#5a3a66", "#c0b48e"][(hash2(i + v, j, 926) * 6) | 0]); if (x + w > 23) break; if (hash2(i, j, 927 + v) < 0.12) { x += 2; continue; } p.r(x, y - h, w, h, c.l); p.r(x, y - h, 1, h, c.h); p.p(x, y - h + 2, GOLD.l); x += w; }
    beam(p, 2, y, 22, 2, DARKWOOD); p.r(3, y, 20, 1, DARKWOOD.h);
  }
  post(p, 0, 0, 3, 37, DARKWOOD); post(p, 23, 0, 3, 37, DARKWOOD); p.r(0, 0, 26, 3, OUT); p.r(1, 1, 24, 1, DARKWOOD.g);
});
const homedesk: PropArt = (_v, _alt, M) => M(32, 28, (p) => {
  cast(p, 0, 25, 32);
  for (const x of [1, 21]) { block(p, x, 13, 10, 14, 1, DARKWOOD); for (const y of [16, 21]) { p.r(x + 2, y, 6, 3, OUT); p.r(x + 3, y, 4, 2, DARKWOOD.h); p.p(x + 5, y + 1, GOLD.g); } }
  p.r(0, 8, 32, 7, OUT); p.r(1, 9, 30, 1, DARKWOOD.g); p.r(1, 10, 30, 3, DARKWOOD.h); p.r(1, 13, 30, 1, DARKWOOD.m);
  p.r(0, 1, 32, 5, OUT); p.r(1, 2, 30, 3, DARKWOOD.l); for (let x = 2; x < 30; x += 6) { p.r(x, 2, 5, 3, "#1c120c"); if (x % 4) p.r(x + 1, 3, 3, 2, CREAM); } p.r(1, 1, 30, 1, DARKWOOD.g); p.r(1, 5, 1, 4, DARKWOOD.l); p.r(30, 5, 1, 4, DARKWOOD.m);
  p.r(6, 9, 8, 4, OUT); p.r(7, 9, 6, 3, LINEN); p.r(8, 10, 4, 1, "#6a6458"); p.r(15, 8, 4, 4, OUT); p.r(16, 9, 2, 2, "#2a3a5a"); p.line(17, 8, 20, 4, "#f4f0e0"); p.r(12, 11, 5, 2, "#a8303a"); candle(p, 24, 0, 6);
});
const cat: PropArt = (v, _alt, M) => M(15, 10, (p) => {
  const m = of(["#5a5058", "#b8743a", "#d8ccb4", "#3a3438"][v & 3]);
  p.r(1, 9, 13, 1, "rgba(0,0,0,0.3)");
  p.r(3, 2, 9, 7, OUT); p.r(1, 4, 13, 4, OUT); p.r(3, 3, 9, 5, m.l); p.r(2, 5, 11, 2, m.l); p.r(4, 3, 5, 1, m.g); p.r(9, 6, 3, 2, m.m); for (const x of [5, 7, 9]) p.p(x, 4, m.d);
  p.r(1, 3, 6, 5, OUT); p.r(2, 4, 4, 3, m.h); p.p(1, 2, OUT); p.p(2, 3, m.l); p.p(5, 2, OUT); p.p(5, 3, m.l); p.p(3, 5, m.d); p.p(5, 5, m.d);
  p.r(3, 8, 9, 1, m.m); p.r(2, 8, 2, 1, m.h);
});
const boots: PropArt = (v, _alt, M) => M(11, 8, (p) => {
  const m = of(["#5a3e28", "#3e3a3c", "#4e6058", "#7a4a34"][v & 3]);
  p.r(0, 7, 11, 1, "rgba(0,0,0,0.3)");
  for (const x of [0, 5]) { p.r(x + 1, 0, 4, 7, OUT); p.r(x, 4, 5, 3, OUT); p.r(x + 2, 1, 2, 5, m.l); p.p(x + 2, 1, m.g); p.r(x + 1, 5, 3, 1, m.h); }
});
const broom: PropArt = (_v, _alt, M) => M(8, 28, (p) => {
  p.line(5, 0, 3, 19, OUT); p.line(6, 0, 4, 19, PALE.h); p.line(7, 0, 5, 19, OUT);
  p.r(1, 18, 6, 9, OUT); p.r(0, 22, 8, 5, OUT); p.r(2, 19, 4, 7, STRAW.l); p.r(1, 23, 6, 3, STRAW.m); p.r(2, 19, 1, 7, STRAW.g); p.r(2, 20, 4, 1, "#a8303a");
});

// ---------------------------------------------------------------------------------------------------- the cell
/** An iron bar, lit down its near side. */
const bar = (p: Pen, x: number, y: number, h: number) => { p.r(x, y, 3, h, OUT); p.r(x + 1, y, 1, h, IRON.g); p.r(x + 2, y, 1, h, IRON.m); };
/** A flat iron rail, riveted where the bars go through it. */
function rail(p: Pen, x: number, y: number, w: number, rivets: readonly number[]) {
  p.r(x, y, w, 4, OUT); p.r(x, y + 1, w, 2, IRON.l); p.r(x, y + 1, w, 1, IRON.h);
  for (const i of rivets) p.p(i, y + 1, STEEL);
}
/** One tile of the front of the cell. They run on from one to the next. */
const cellbars: PropArt = (_v, _alt, M) => M(16, 34, (p) => {
  p.r(0, 32, 16, 2, "rgba(0,0,0,0.34)");
  for (const x of [1, 6, 11]) bar(p, x, 0, 33);
  rail(p, 0, 2, 16, [2, 7, 12]); rail(p, 0, 28, 16, [2, 7, 12]);
});
/** The side of it, seen end on: one bar behind another. */
const cellrail: PropArt = (_v, _alt, M) => M(4, 84, (p) => {
  p.r(0, 0, 4, 84, OUT); p.r(1, 0, 1, 83, IRON.h); p.r(2, 0, 1, 83, IRON.m);
  for (let y = 3; y < 82; y += 7) { p.r(1, y, 2, 2, IRON.l); p.p(1, y, STEEL); }
});
/** Shut: two uprights, a lock plate as big as a hand. Open (`alt`): swung in against the bars, edge on. */
const celldoor: PropArt = (_v, alt, M) => M(20, 36, (p) => {
  const posts = () => { for (const x of [0, 17]) { p.r(x, 0, 3, 36, OUT); p.r(x + 1, 1, 1, 34, IRON.g); p.r(x, 0, 3, 2, OUT); } };
  if (alt) {
    p.r(0, 0, 20, 4, OUT); p.r(1, 1, 18, 2, IRON.l); p.r(1, 1, 18, 1, IRON.h);
    posts();
    p.r(3, 5, 4, 28, OUT); p.r(4, 6, 1, 26, IRON.h); p.r(5, 6, 1, 26, IRON.m);
    for (const y of [8, 19, 29]) p.r(3, y, 4, 2, IRON.l);
    p.r(6, 17, 3, 6, OUT); p.r(6, 18, 2, 4, GOLD.l); p.p(6, 18, GOLD.g);
    return;
  }
  p.r(0, 34, 20, 2, "rgba(0,0,0,0.36)");
  for (const x of [4, 8, 12]) bar(p, x, 2, 32);
  p.r(0, 0, 20, 4, OUT); p.r(1, 1, 18, 2, IRON.l); p.r(1, 1, 18, 1, IRON.h);
  rail(p, 2, 9, 16, [5, 9, 13]); rail(p, 2, 29, 16, [5, 9, 13]);
  posts();
  p.r(10, 16, 8, 9, OUT); p.r(11, 17, 6, 7, IRON.h); p.r(11, 17, 6, 1, IRON.g); p.r(11, 23, 6, 1, IRON.d); p.r(13, 19, 2, 3, OUT); p.p(13, 19, GOLD.g); p.p(14, 19, GOLD.l);
});
/** A plank hung from two chains, a straw pallet, and a blanket somebody has given up on. */
const cellcot: PropArt = (_v, _alt, M) => M(30, 20, (p) => {
  p.r(1, 18, 28, 2, "rgba(0,0,0,0.36)");
  for (const x of [1, 26]) for (let y = 0; y < 8; y += 2) { p.r(x, y, 3, 2, OUT); p.p(x + 1, y, IRON.g); }
  p.r(0, 7, 30, 11, OUT); p.r(1, 8, 28, 6, STRAW.m);
  for (let i = 0; i < 28; i++) for (let j = 0; j < 6; j++) if (hash2(i, j, 951) < 0.42) p.p(1 + i, 8 + j, hash2(i, j, 952) < 0.5 ? STRAW.l : STRAW.d);
  p.r(2, 8, 7, 5, LINEN_D); p.r(2, 8, 7, 1, LINEN); p.r(8, 9, 1, 4, "#a89e86");
  p.r(12, 8, 17, 6, "#5c5a52"); p.r(12, 8, 17, 1, "#7c7a70"); p.r(12, 11, 17, 1, "#48463f"); p.r(12, 8, 1, 6, "#8a887c");
  p.r(1, 14, 28, 3, DARKWOOD.l); p.r(1, 14, 28, 1, DARKWOOD.g); p.r(1, 16, 28, 1, DARKWOOD.d);
});
const slopbucket: PropArt = (_v, _alt, M) => M(11, 13, (p) => {
  p.r(0, 11, 11, 2, "rgba(0,0,0,0.34)");
  p.r(1, 3, 9, 9, OUT); p.r(2, 4, 7, 7, WOOD.l); p.r(2, 4, 1, 7, WOOD.g); p.r(8, 4, 1, 7, WOOD.d); p.r(5, 4, 1, 7, WOOD.m);
  p.r(2, 5, 7, 1, IRON.h); p.r(2, 9, 7, 1, IRON.h); p.r(2, 3, 7, 1, "#2a2620"); p.r(1, 0, 1, 4, OUT); p.r(9, 0, 1, 4, OUT); p.r(2, 0, 7, 1, IRON.l);
});

export const HOME_ART: Record<string, PropArt> = {
  cellbars, cellrail, celldoor, cellcot, slopbucket,
  homebed, doublebed, nightstand, washstand, wardrobe, trunk, worktop, dresser, hometable, homechair, rocker, logbasket, homehearth, firepan, bakeoven,
  doughtrough, breadrack, spinwheel, lambpen, shavehorse, tradepegs, keepshelf, dutyboard, homebooks, homedesk, cat, boots, broom,
};

// ---------------------------------------------------------------------------------------------------- on the floor
const BRAIDS = [["#8a3a34", "#c89a4a", "#3e5c74", "#d8ccb0"], ["#4e6e4a", "#d8ccb0", "#8a5a3a", "#b8a060"], ["#3e5c84", "#d8ccb0", "#6a3a5a", "#7a90a4"], ["#6a4a34", "#a8824e", "#4a3a30", "#c8ac78"]];
/** Extent of a home's floor coverings relative to their (x, y), their top left corner; null for any other kind. */
export function homeDecalExtent(kind: string, w: number, h: number): [number, number, number, number] | null {
  return kind === "ragrug" || kind === "fleecerug" || kind === "rushmat" ? [-1, -1, w + 2, h + 2] : null;
}
/** A braided rag rug, a sheepskin, a plaited rush mat. False if it is none of them. */
export function drawHomeDecal(p: Pen, kind: string, x: number, y: number, w: number, h: number, v: number): boolean {
  if (!homeDecalExtent(kind, w, h)) return false;
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    if (kind === "rushmat") {
      if (i >= w || j >= h) { p.p(x + i, y + j, "rgba(0,0,0,0.25)"); continue; }
      const u = (i / 4) | 0, k = (j / 4) | 0, over = (u + k) & 1, a = over ? j % 4 : i % 4, rim = i === 0 || j === 0 || i === w - 1 || j === h - 1;
      p.p(x + i, y + j, rim ? "#5e4e28" : shade(["#a8945a", "#94824c", "#b4a068"][(hash2(u, k, 931) * 3) | 0], a === 0 ? 1.18 : a === 3 ? 0.66 : 1));
      continue;
    }
    const dx = (i - cx) / (cx + 0.5), dy = (j - cy) / (cy + 0.5);
    if (kind === "fleecerug") {
      const d = Math.hypot(dx, dy) + (hash2((Math.atan2(dy, dx) * 3) | 0, 7, 932) - 0.5) * 0.24;
      if (d > 1) { if (d < 1.08 && j > cy) p.p(x + i, y + j, "rgba(0,0,0,0.3)"); continue; }
      p.p(x + i, y + j, shade("#ddd3bc", (d > 0.88 ? 0.72 : 1) * (0.86 + hash2((i + x) >> 1, (j + y) >> 1, 933) * 0.24)));
      continue;
    }
    const d = Math.hypot(dx, dy);
    if (d > 1) { if (d < 1.07 && dx + dy > 0) p.p(x + i, y + j, "rgba(0,0,0,0.32)"); continue; }
    const px = d * Math.min(cx, cy) * (Math.abs(dy) > Math.abs(dx) ? 1 : 1), ring = (px / 3) | 0, C = BRAIDS[v & 3], along = Math.atan2(dy, dx) * (6 + ring * 4);
    p.p(x + i, y + j, shade(C[ring % C.length], (px % 3 < 1 ? 0.7 : 1.05) * (Math.floor(along) & 1 ? 0.88 : 1.08) * (0.94 + hash2(i, j, 934) * 0.1)));
  }
  return true;
}
