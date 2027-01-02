// What stands by the roads (wayside.ts): the wayhouse that stands in for a place that is not built yet, and the gatehouse
// across each road out of the Empire. Both are fronts with a way through them wide enough for a wagon: the mouth is left
// clear, so that whoever goes in is seen through it until the lintel hides them, over the dark (`waymouth`) that lies on
// the ground inside. In the style of the villages' buildings (art/townKit.ts). Presentation only.
import { hash2, shade, type Pen, type Rng } from "../util";
import { beam, block, boards, cast, DARKWOOD, grit, IRON, moss, OUT, PALE, post, STONE, STRAW, tufts, WOOD } from "./townKit";
import type { PropArt } from "./common";

/** The mouth: its left edge and width, and the row its lintel starts at. */
const MOUTH = { x: 31, w: 34, y: 27 };
/** The row the front stands on. */
const FOOT = 57;
/** The Throne's colours, as they fly from every banner pole in Westwake. */
const THRONE = { d: "#5c1218", m: "#8a1c24", l: "#b2343a", g: "#d2a844" };

/** A roof of split shingles from row y0 to y1, hipped in at the top by `hip` px a side. */
function shingles(p: Pen, x0: number, x1: number, y0: number, y1: number, hip: number, col: string, seed: number) {
  for (let y = y0; y < y1; y++) {
    const k = (y - y0) / (y1 - y0), in_ = Math.round(hip * (1 - k)), row = (y - y0) >> 2, t = (y - y0) & 3;
    for (let x = x0 + in_; x < x1 - in_; x++) {
      const i = Math.floor((x + (row & 1 ? 3 : 0)) / 6), seam = (x + (row & 1 ? 3 : 0)) % 6 === 0, q = hash2(i, row, seed);
      p.p(x, y, x === x0 + in_ || x === x1 - in_ - 1 ? OUT : shade(col, (t === 3 ? 0.52 : t === 0 ? 1.3 : 1.02) * (seam ? 0.66 : 1) * (0.84 + q * 0.3) * (1.1 - (x - x0) / (x1 - x0) * 0.24) * (0.86 + 0.2 * k)));
    }
  }
}
/** A wall of daub between dark posts, on a footing of fieldstone. */
function daub(p: Pen, r: Rng, x: number, y: number, w: number, h: number) {
  p.r(x, y, w, h, OUT);
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) p.p(x + i, y + j, shade("#b9a583", (1.08 - (i / w) * 0.2) * (j < 4 ? 0.6 + j * 0.09 : 1) * (0.95 + hash2((x + i) >> 1, (y + j) >> 1, 41) * 0.1)));
  for (let i = 0; i < w; i += 6) block(p, x + i, y + h - 7, Math.min(7, w - i), 7, 1, STONE);
  moss(p, r, x, y + h - 7, w, 6, 6);
}
function lantern(p: Pen, x: number, y: number) {
  p.r(x, y, 1, 3, IRON.d); p.r(x - 2, y + 3, 5, 7, OUT); p.r(x - 1, y + 2, 3, 1, IRON.l);
  p.g(x - 1, y + 4, 3, 5, "#ffb050"); p.g(x, y + 5, 1, 3, "#fff0b0"); p.r(x - 2, y + 9, 5, 1, IRON.d);
}

const wayhouse: PropArt = (_v, _alt, M) => M(96, 60, (p, r) => {
  cast(p, 2, 56, 30); cast(p, 64, 56, 30);
  // ---- the two bays, and the way through between them
  daub(p, r, 4, 24, 28, 34); daub(p, r, 64, 24, 28, 34);
  for (const x of [3, 89]) post(p, x, 24, 4, 34, DARKWOOD);
  for (const x of [MOUTH.x - 5, MOUTH.x + MOUTH.w]) { post(p, x, 24, 5, 34, WOOD); p.r(x + 1, 54, 3, 3, STONE.m); p.r(x + 1, 54, 3, 1, STONE.h); }
  // braces, and a board along the wall
  p.line(7, 40, 13, 30, DARKWOOD.m); p.line(88, 40, 82, 30, DARKWOOD.m);
  // left: the common room's window, its shutters folded back, somebody's candle in it
  p.r(10, 32, 14, 12, OUT); p.r(11, 33, 12, 10, PALE.m); p.r(12, 34, 10, 8, "#2a1a10");
  p.g(12, 34, 10, 8, "#8a4a1c"); p.g(13, 37, 8, 5, "#d8862e"); p.g(15, 38, 3, 3, "#ffce70");
  p.r(16, 34, 1, 8, PALE.d); p.r(12, 37, 10, 1, PALE.d);
  for (const x of [7, 24]) { p.r(x, 32, 3, 12, OUT); p.r(x, 33, 2, 10, "#5a3a30"); p.r(x, 33, 1, 10, "#7a5040"); }
  p.r(9, 44, 16, 2, OUT); p.r(10, 44, 14, 1, PALE.h);
  // right: a loose box, the top leaf of its door open on straw and the dark
  p.r(71, 33, 16, 25, OUT); p.r(72, 34, 14, 10, "#0f0c0c"); p.r(73, 41, 12, 3, STRAW.d); p.r(74, 40, 9, 1, STRAW.l); p.p(76, 39, STRAW.h); p.p(81, 39, STRAW.h);
  boards(p, r, 72, 44, 14, 13, 4, WOOD); beam(p, 71, 43, 16, 3, PALE); p.line(73, 55, 84, 47, WOOD.d);
  // ---- the roof, and the gable over the way in that a loaded wagon needs
  shingles(p, 0, 96, 5, 27, 8, "#6c5442", 61);
  p.r(7, 4, 82, 3, OUT); p.r(8, 4, 80, 1, "#a08468"); p.r(8, 5, 80, 1, "#7a6250");
  p.r(0, 26, 96, 2, OUT); for (let x = 2; x < 94; x++) if (x < MOUTH.x - 5 || x > MOUTH.x + MOUTH.w + 4) p.r(x, 28, 1, 2, "rgba(0,0,0,0.32)");
  for (let i = -24; i <= 24; i++) {
    const top = 1 + Math.round(Math.abs(i) * 0.86), x = 48 + i;
    p.r(x, top, 1, Math.max(2, 27 - top), OUT);
    if (top + 5 < 26) for (let y = top + 5; y < 26; y++) p.p(x, y, shade((y >> 2) & 1 ? "#9a8360" : "#8c7656", 1.1 - (i + 24) * 0.006));
    for (let y = top + 1; y < Math.min(26, top + 5); y++) p.p(x, y, shade(i < 0 ? "#8a6c50" : "#6a5340", y === top + 1 ? 1.35 : 1.05 - (y - top) * 0.1));
  }
  // the lintel, and the sign over it: a wheel, for anybody who cannot read
  beam(p, MOUTH.x - 5, 23, MOUTH.w + 10, 5, WOOD);
  p.r(42, 9, 13, 13, OUT); p.r(43, 10, 11, 11, PALE.l); p.r(43, 10, 11, 1, PALE.g); p.r(43, 20, 11, 1, PALE.d);
  for (let a = 0; a < 40; a++) { const t = (a / 40) * 6.283; p.p(Math.round(48 + Math.cos(t) * 4), Math.round(15 + Math.sin(t) * 4), "#4a2c18"); }
  p.r(44, 15, 9, 1, "#4a2c18"); p.r(48, 11, 1, 9, "#4a2c18"); p.p(48, 15, "#b07a40");
  lantern(p, 68, 29);
  moss(p, r, 6, 8, 30, 14, 16); moss(p, r, 64, 10, 28, 14, 10);
  tufts(p, r, 2, 59, 28, 9); tufts(p, r, 66, 59, 28, 9);
}, FOOT + 1);

const roadgate: PropArt = (v, _alt, M) => M(96, 60, (p, r) => {
  cast(p, 2, 56, 30); cast(p, 64, 56, 30);
  const wall = (x: number, y: number, w: number, h: number, seed: number) => {
    p.r(x, y, w, h, OUT);
    for (let j = 0; j * 5 < h - 2; j++) for (let i = -1; i * 9 < w; i++) {
      const x0 = Math.max(x + 1, x + 1 + i * 9 + (j & 1 ? 4 : 0)), x1 = Math.min(x + w - 1, x + 1 + (i + 1) * 9 + (j & 1 ? 4 : 0)), y0 = y + 1 + j * 5, hh = Math.min(5, y + h - 1 - y0);
      if (x1 <= x0 || hh < 1) continue;
      const c = shade("#8a847a", (0.84 + hash2(i, j, seed) * 0.26) * (1.1 - (x0 - x) / w * 0.24));
      p.r(x0, y0, x1 - x0, hh, shade(c, 0.6)); p.r(x0, y0, x1 - x0 - 1, hh - 1, c); p.r(x0, y0, x1 - x0 - 1, 1, shade(c, 1.24));
    }
  };
  const teeth = (x: number, w: number, y: number) => { for (let i = 0; i < w; i += 8) { p.r(x + i, y, 6, 7, OUT); p.r(x + i + 1, y + 1, 4, 5, STONE.l); p.r(x + i + 1, y + 1, 4, 2, STONE.g); } };
  // ---- the wall over the way through, then a tower either side of it
  wall(28, 9, 40, MOUTH.y - 8, 71); teeth(29, 38, 4);
  for (const x of [1, 65]) { wall(x, 8, 30, FOOT - 7, 72 + x); p.r(x - 1, 8, 32, 3, OUT); p.r(x, 9, 30, 1, STONE.g); teeth(x, 30, 2); p.r(x + 13, 20, 4, 11, OUT); p.r(x + 14, 21, 2, 9, "#14100f"); grit(p, r, x + 2, 12, 26, 42, 34); moss(p, r, x + 1, 44, 28, 12, 18); }
  // the arch: the stones over it, and the iron teeth it can be shut with
  for (let i = 0; i < MOUTH.w; i++) { const k = (i - MOUTH.w / 2 + 0.5) / (MOUTH.w / 2), dy = Math.round(4 * k * k); p.r(MOUTH.x + i, MOUTH.y - 4, 1, 4 + dy, i % 6 === 0 ? STONE.d : STONE.h); p.p(MOUTH.x + i, MOUTH.y - 1 + dy, OUT); if (i % 4 === 1) p.r(MOUTH.x + i, MOUTH.y + dy, 1, 4, IRON.m); }
  if (v === 1) { // from this side it is only its back: the leaves are shut
    p.r(MOUTH.x, MOUTH.y + 1, MOUTH.w, FOOT - MOUTH.y, OUT); boards(p, r, MOUTH.x + 1, MOUTH.y + 2, MOUTH.w - 2, FOOT - MOUTH.y - 2, 5, DARKWOOD);
    for (const y of [33, 48]) { p.r(MOUTH.x + 1, y, MOUTH.w - 2, 2, IRON.d); p.r(MOUTH.x + 1, y, MOUTH.w - 2, 1, IRON.l); } p.r(MOUTH.x + 16, MOUTH.y + 2, 2, FOOT - MOUTH.y - 2, OUT);
  }
  // the Throne's colours over the way through
  p.r(41, 6, 14, 15, OUT); p.r(42, 7, 12, 13, THRONE.m); p.r(42, 7, 3, 13, THRONE.l); p.r(51, 7, 3, 13, THRONE.d); p.r(42, 7, 12, 1, THRONE.g); p.r(42, 19, 12, 1, THRONE.g);
  p.r(47, 10, 2, 6, THRONE.g); p.r(45, 12, 6, 2, THRONE.g); p.p(47, 12, "#fff0c0");
  lantern(p, 27, 30); lantern(p, 68, 30);
  tufts(p, r, 2, 59, 28, 8); tufts(p, r, 66, 59, 28, 8);
}, FOOT + 1);

/** The dark inside a mouth: an earth floor that goes back into it. */
const waymouth: PropArt = (_v, _alt, M) => M(MOUTH.w + 2, 40, (p) => {
  for (let y = 0; y < 40; y++) { const k = y / 39; p.r(0, y, MOUTH.w + 2, 1, shade("#4a3626", 0.1 + k * k * 0.62)); }
  for (let i = 0; i < 26; i++) { const x = Math.floor(hash2(i, 3, 91) * 34), y = 20 + Math.floor(hash2(i, 5, 92) * 19); p.p(x, y, shade("#8a7440", 0.3 + (y - 20) / 34)); }
}, 39);

export const WAY_PROP_ART: Record<string, PropArt> = { wayhouse, roadgate, waymouth };
