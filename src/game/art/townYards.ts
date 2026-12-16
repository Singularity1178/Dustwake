// Westwake out of doors, retextured to match the market square (art/market.ts): the well, fences and yard clutter,
// the stone yard, the roadside stones and the street's smaller fittings. Presentation only: sprite sizes and anchors
// are the old ones, so nothing moves, blocks differently or reaches further.
import { shade, type Pen } from "../util";
import type { PropArt } from "./common";
import { OUT, WOOD, DARKWOOD, PALE, STONE, IRON, GOLD, STRAW, BRICK, FIRE, cast, tufts, moss, post, beam, block, boards, grit, of } from "./townKit";
import { S } from "./palette";

const ROPE = "#c8b088", ROPE_D = "#8a7248";

/** A sawn log end, 5 x 5: bark round pale rings. */
function logEnd(p: Pen, x: number, y: number) {
  p.r(x + 1, y, 3, 5, OUT); p.r(x, y + 1, 5, 3, OUT);
  p.r(x + 1, y + 1, 3, 3, PALE.h);
  p.p(x + 1, y + 1, PALE.g); p.p(x + 2, y + 2, PALE.d); p.p(x + 3, y + 3, PALE.m); p.p(x + 3, y + 2, PALE.l); p.p(x + 2, y + 3, PALE.l);
}

/** A dressed block with a lifting ring let into its top. */
function ashlar(p: Pen, x: number, y: number, ring: boolean) {
  block(p, x, y, 10, 9, 2, STONE);
  p.p(x + 3, y + 5, STONE.d); p.p(x + 6, y + 6, STONE.m); p.p(x + 4, y + 7, STONE.h);
  if (ring) { p.r(x + 3, y - 2, 4, 4, OUT); p.r(x + 4, y - 2, 2, 1, IRON.h); p.p(x + 3, y - 1, IRON.l); p.p(x + 6, y - 1, IRON.m); p.r(x + 4, y + 1, 2, 1, IRON.l); }
}

function bale(p: Pen, r: () => number, x: number, y: number) {
  block(p, x, y, 16, 10, 3, STRAW);
  for (let i = 0; i < 22; i++) p.r(x + 1 + ((r() * 13) | 0), y + 1 + ((r() * 8) | 0), 2, 1, [STRAW.d, STRAW.m, STRAW.h, STRAW.g][(r() * 4) | 0]);
  for (const bx of [4, 11]) { p.r(x + bx, y + 1, 1, 8, "#5a4420"); p.r(x + bx + 1, y + 4, 1, 4, STRAW.d); p.p(x + bx, y + 1, "#8a6a34"); }
}

export const TOWN_YARD_ART: Record<string, PropArt> = {
  well: (_v, _alt, M) => M(28, 34, (p, r) => {
    cast(p, 1, 31, 26);
    // the drum: a coped rim round black water, over three courses of rubble stone
    p.r(5, 16, 18, 1, OUT); p.r(3, 17, 22, 15, OUT); p.r(2, 19, 24, 11, OUT); p.r(5, 32, 18, 1, OUT);
    p.r(4, 18, 20, 5, STONE.h); p.r(3, 20, 22, 2, STONE.h); p.r(5, 17, 18, 1, STONE.g);
    p.r(6, 19, 16, 4, OUT); p.r(7, 19, 14, 4, "#0a121c"); p.r(9, 20, 6, 1, "#2a4a6a"); p.p(10, 20, "#6a9ab8"); p.r(15, 21, 3, 1, "#1c3450");
    for (const x of [9, 15, 20]) p.p(x, 17, STONE.m);
    p.r(3, 23, 22, 1, STONE.l);
    p.r(3, 24, 22, 6, STONE.m); p.r(4, 30, 20, 1, STONE.d); p.r(21, 24, 4, 6, STONE.d);
    for (let j = 0; j < 3; j++) {
      const y = 24 + j * 2;
      p.r(3, y + 1, 22, 1, STONE.d);
      for (let x = 5 + (j & 1) * 3; x < 24; x += 6) { p.p(x, y, STONE.d); p.r(x + 1, y, 3, 1, x < 18 ? STONE.l : STONE.m); }
    }
    moss(p, r, 3, 27, 22, 4, 20);
    // the frame, the windlass with its rope, and the bucket
    post(p, 3, 6, 4, 15); post(p, 21, 6, 4, 15, DARKWOOD);
    beam(p, 6, 10, 16, 4);
    p.r(11, 11, 6, 2, ROPE); p.p(12, 12, ROPE_D); p.p(14, 12, ROPE_D); p.p(16, 12, ROPE_D);
    p.r(13, 14, 1, 3, ROPE);
    p.r(11, 16, 6, 5, OUT); p.r(12, 17, 4, 3, WOOD.l); p.r(12, 17, 1, 3, WOOD.h); p.r(12, 18, 4, 1, IRON.m); p.p(12, 18, IRON.h);
    p.r(25, 10, 2, 1, IRON.h); p.r(26, 10, 1, 4, IRON.m); p.r(25, 14, 3, 1, WOOD.h);
    // a shingled roof
    p.r(3, 0, 22, 2, OUT); p.r(1, 1, 26, 8, OUT);
    for (let row = 0; row < 3; row++) {
      const y = 2 + row * 2, x0 = 4 - row, w = 20 + row * 2;
      p.r(x0, y, w, 1, ["#92785a", "#7a6446", "#68553c"][row]); p.r(x0, y + 1, w, 1, ["#68553c", "#52412f", "#43362a"][row]);
      for (let x = x0 + 2 + (row & 1) * 2; x < x0 + w; x += 4) p.r(x, y, 1, 2, "#2e241a");
    }
    p.r(5, 1, 18, 1, "#a8906c");
    moss(p, r, 3, 5, 8, 2, 5);
    tufts(p, r, 0, 33, 28, 7);
  }),

  waymark: (v, _alt, M) => M(18, 26, (p, r) => {
    cast(p, 4, 23, 12);
    for (let y = 5; y < 25; y++) {
      const x = 8 + Math.round((25 - y) / 12);
      p.p(x, y, OUT); p.p(x + 1, y, WOOD.h); p.p(x + 2, y, WOOD.m); p.p(x + 3, y, OUT);
    }
    p.r(9, 4, 4, 2, OUT); p.p(10, 4, WOOD.g);
    // the arm, cut to a point, its lettering long weathered
    p.r(2, 6, 13, 5, OUT); p.r(1, 7, 1, 3, OUT); p.p(0, 8, OUT);
    p.r(2, 7, 12, 1, WOOD.g); p.r(1, 8, 13, 1, WOOD.h); p.r(2, 9, 12, 1, WOOD.l);
    for (const x of [4, 6, 7, 9, 11]) p.p(x, 8, WOOD.d);
    p.p(12, 7, IRON.h);
    if (v & 1) { p.r(10, 12, 7, 5, OUT); p.p(17, 14, OUT); p.r(11, 13, 5, 1, WOOD.h); p.r(11, 14, 6, 1, WOOD.l); p.r(11, 15, 5, 1, WOOD.m); p.p(13, 14, WOOD.d); p.p(15, 14, WOOD.d); }
    moss(p, r, 3, 5, 10, 2, 5);
    tufts(p, r, 3, 26, 13, 7);
  }),

  milestone: (_v, _alt, M) => M(12, 15, (p, r) => {
    cast(p, 0, 12, 12);
    p.r(4, 0, 4, 1, OUT); p.r(2, 1, 8, 13, OUT);
    p.r(4, 1, 4, 1, STONE.g); p.r(3, 2, 6, 11, STONE.l); p.r(3, 2, 1, 10, STONE.h); p.r(4, 2, 3, 1, STONE.h); p.r(8, 3, 1, 10, STONE.m); p.r(3, 12, 6, 1, STONE.m);
    for (const [x, y, w] of [[4, 5, 4], [4, 7, 3], [5, 10, 3]]) { p.r(x, y, w, 1, STONE.d); p.r(x, y + 1, w, 1, STONE.h); }
    moss(p, r, 3, 10, 6, 3, 8);
    tufts(p, r, 0, 15, 12, 6);
  }),

  golempad: (v, _alt, M) => M(26, 14, (p, r) => {
    block(p, 0, 1, 26, 13, 9, STONE);
    grit(p, r, 2, 3, 22, 6, 16);
    // two footprints worn into the slab, shaded on their north wall
    for (const x of [5, 15]) { p.r(x - 1, 4, 8, 6, STONE.m); p.r(x, 4, 6, 5, STONE.d); p.r(x, 4, 6, 1, "#34302c"); p.r(x, 9, 6, 1, STONE.g); p.p(x, 5, "#34302c"); }
    p.r(20, 2, 4, 4, OUT); p.r(21, 3, 2, 2, IRON.h); p.p(21, 3, IRON.g);
    for (let k = 0; k <= (v & 3); k++) p.r(3 + k * 2, 11, 1, 2, "#e4dcc4");
    moss(p, r, 1, 11, 24, 2, 6);
  }),

  yokerack: (_v, _alt, M) => M(28, 28, (p, r) => {
    cast(p, 0, 25, 28);
    post(p, 1, 2, 4, 26); post(p, 23, 2, 4, 26, DARKWOOD);
    beam(p, 0, 2, 28, 4);
    p.r(5, 6, 18, 1, "rgba(0,0,0,0.3)");
    beam(p, 4, 7, 20, 5, PALE);
    for (const x of [4, 20]) post(p, x, 10, 4, 6, PALE);
    p.r(11, 8, 6, 2, PALE.g); p.r(11, 10, 6, 1, "#e8dcb8");
    for (const x of [6, 21]) { p.r(x, 16, 1, 4, IRON.m); p.p(x, 17, IRON.h); p.r(x - 1, 19, 3, 2, OUT); p.p(x, 19, IRON.g); }
    beam(p, 5, 19, 18, 5);
    p.r(12, 20, 5, 2, ROPE); p.p(13, 21, ROPE_D); p.p(15, 21, ROPE_D);
    block(p, 15, 21, 10, 7, 2, WOOD);
    p.r(16, 25, 8, 1, IRON.m); p.p(17, 25, IRON.h);
    tufts(p, r, 0, 28, 14, 4);
  }),

  tallyboard: (_v, _alt, M) => M(18, 24, (p, r) => {
    cast(p, 1, 21, 16);
    post(p, 2, 10, 4, 14); post(p, 12, 10, 4, 14, DARKWOOD);
    p.r(0, 0, 18, 15, OUT);
    p.r(1, 1, 16, 13, WOOD.l); p.r(1, 1, 16, 1, WOOD.g); p.r(1, 1, 1, 13, WOOD.h); p.r(16, 2, 1, 12, WOOD.m); p.r(1, 13, 16, 1, WOOD.d);
    p.r(2, 2, 14, 11, "#242a30"); p.r(2, 2, 14, 1, "#161a1e"); p.r(12, 9, 3, 3, "#2e363e");
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 5 - row; k++) p.r(3 + k * 2, 3 + row * 4, 1, 2, k & 1 ? "#c0c0b8" : "#e8e8e0");
      p.r(2, 4 + row * 4, 9 - row * 2, 1, "#9a9a94"); p.r(13, 3 + row * 4, 2, 1, "#b8b8b0");
    }
    tufts(p, r, 0, 24, 18, 4);
  }),

  stonestack: (v, _alt, M) => M(30, 22, (p, r) => {
    cast(p, 0, 19, 30);
    for (const x of [0, 10, 20]) ashlar(p, x, 11, false);
    p.r(1, 11, 28, 1, OUT);
    for (const x of v & 1 ? [5] : [5, 15]) ashlar(p, x, 3, true);
    p.r(14, 11, 1, 3, ROPE); p.r(9, 11, 6, 1, ROPE_D);
    moss(p, r, 1, 17, 28, 2, 7);
    tufts(p, r, 0, 22, 30, 4);
  }),

  timberstack: (_v, _alt, M) => M(36, 18, (p, r) => {
    cast(p, 0, 15, 36);
    for (const x of [4, 26]) block(p, x, 14, 4, 4, 1, DARKWOOD);
    for (let j = 0; j < 3; j++) {
      const y = 11 - j * 5, x = 1 + j * 2, w = 33 - j * 3;
      beam(p, x, y, w - 4, 5);
      for (let k = 0; k < 7; k++) p.r(x + 2 + ((r() * (w - 11)) | 0), y + 2 + ((r() * 2) | 0), 2 + ((r() * 3) | 0), 1, r() < 0.7 ? WOOD.d : WOOD.g);
      logEnd(p, x + w - 5, y);
    }
    // chalked counts
    for (const [x, y, w] of [[6, 8, 2], [9, 8, 1], [11, 13, 3]]) p.r(x, y, w, 1, "#e8e8e0");
  }),

  scaffold: (_v, _alt, M) => M(44, 46, (p) => {
    cast(p, 0, 43, 44);
    p.line(6, 27, 20, 18, WOOD.m); p.line(6, 28, 20, 19, OUT); p.line(24, 43, 38, 34, WOOD.m); p.line(24, 44, 38, 35, OUT);
    for (const [x, m] of [[2, WOOD], [20, WOOD], [38, DARKWOOD]] as const) post(p, x, 0, 4, 46, m);
    for (const y of [12, 28]) {
      p.r(0, y, 44, 6, OUT);
      p.r(1, y + 1, 42, 2, PALE.h); p.r(1, y + 1, 42, 1, PALE.g); p.r(1, y + 3, 42, 2, PALE.m); p.r(1, y + 3, 42, 1, PALE.l);
      for (let x = 10; x < 42; x += 11) p.r(x, y + 1, 1, 4, PALE.d);
      p.r(1, y + 6, 42, 1, "rgba(0,0,0,0.25)");
      // lashings where each plank crosses a pole
      for (const x of [2, 20, 38]) { p.r(x, y - 1, 4, 1, ROPE); p.p(x + 1, y, ROPE_D); p.p(x + 3, y + 1, ROPE_D); }
    }
    // the ladder
    for (const x of [8, 14]) { p.r(x, 30, 2, 15, OUT); p.r(x, 30, 1, 15, WOOD.h); }
    for (let y = 33; y < 45; y += 3) { p.r(10, y, 4, 1, WOOD.l); p.r(10, y + 1, 4, 1, OUT); }
    // a block left hanging on its sling
    p.r(28, 0, 6, 3, OUT); p.r(29, 1, 4, 1, IRON.h);
    p.r(31, 3, 1, 16, ROPE);
    p.r(29, 18, 5, 4, OUT); p.r(30, 19, 3, 1, IRON.g); p.p(30, 20, IRON.l); p.p(32, 20, IRON.m);
    block(p, 26, 21, 11, 8, 2, STONE);
  }),

  crane: (_v, _alt, M) => M(42, 56, (p, r) => {
    cast(p, 4, 53, 34);
    block(p, 6, 49, 30, 6, 2, DARKWOOD);
    block(p, 8, 43, 26, 8, 3, WOOD);
    for (const x of [15, 26]) p.r(x, 47, 1, 3, WOOD.d);
    // the jib, the mast and its two braces
    for (let i = 0; i < 21; i++) {
      const x = 20 + i, y = Math.round(9 - i * 0.38);
      p.p(x, y - 1, OUT); p.p(x, y, WOOD.g); p.p(x, y + 1, WOOD.l); p.p(x, y + 2, WOOD.d); p.p(x, y + 3, OUT);
    }
    for (let k = 0; k < 2; k++) { p.line(17, 40 + k, 10, 47 + k, k ? OUT : WOOD.h); p.line(23, 40 + k, 30, 47 + k, k ? OUT : WOOD.m); }
    post(p, 17, 6, 6, 41);
    for (const y of [14, 25]) { p.r(17, y, 6, 2, OUT); p.r(18, y, 4, 1, IRON.l); p.p(18, y, IRON.g); }
    p.line(39, 2, 24, 44, ROPE_D);
    p.r(39, 3, 1, 26, ROPE);
    p.r(37, 28, 5, 4, OUT); p.r(38, 29, 3, 1, IRON.h); p.r(38, 30, 3, 1, IRON.m); p.r(39, 32, 1, 3, IRON.h); p.r(37, 34, 3, 1, IRON.l); p.p(37, 33, IRON.m);
    // the capstan bar, its ends pale from pushing
    beam(p, 4, 28, 32, 4);
    for (const x of [5, 30]) { p.r(x, 29, 5, 1, PALE.g); p.r(x, 30, 5, 1, PALE.h); }
    p.r(14, 33, 12, 11, OUT); p.r(15, 34, 10, 9, IRON.d); p.r(16, 35, 8, 7, IRON.m); p.r(16, 35, 8, 1, IRON.h); p.r(16, 35, 1, 7, IRON.l);
    for (let y = 37; y < 42; y += 2) p.r(17, y, 6, 1, ROPE_D);
    p.r(19, 38, 2, 2, IRON.g);
    moss(p, r, 6, 52, 30, 2, 6);
  }),

  haybale: (v, _alt, M) => M(18, v & 1 ? 22 : 14, (p, r) => {
    const top = v & 1 ? 8 : 0;
    cast(p, 0, top + 11, 18);
    bale(p, r, 1, top + 2);
    if (v & 1) { p.r(2, top + 2, 15, 1, "rgba(0,0,0,0.3)"); bale(p, r, 2, 0); }
    for (let i = 0; i < 6; i++) p.r((r() * 16) | 0, top + 12 + ((r() * 2) | 0), 2, 1, STRAW.h);
  }),

  trough: (_v, _alt, M) => M(24, 13, (p, r) => {
    cast(p, 0, 10, 24);
    for (const x of [2, 18]) block(p, x, 8, 4, 5, 1, DARKWOOD);
    block(p, 0, 2, 24, 9, 5, WOOD);
    p.r(2, 3, 20, 4, OUT); p.r(3, 4, 18, 3, "#1c3044"); p.r(3, 4, 18, 1, "#12202c"); p.r(5, 5, 6, 1, "#4c7898"); p.p(6, 5, "#88b8d6"); p.r(14, 6, 4, 1, "#2a4662");
    boards(p, r, 1, 8, 22, 1, 7);
    p.r(1, 9, 22, 1, IRON.m); p.r(2, 9, 5, 1, IRON.h); p.r(17, 9, 6, 1, IRON.d);
  }),

  hitchpost: (_v, _alt, M) => M(22, 15, (p, r) => {
    cast(p, 0, 12, 22);
    beam(p, 0, 4, 22, 4);
    post(p, 1, 1, 5, 14); post(p, 16, 1, 5, 14, DARKWOOD);
    beam(p, 5, 4, 12, 4);
    for (const x of [8, 13]) { p.r(x - 1, 8, 3, 3, OUT); p.p(x, 8, IRON.g); p.p(x, 9, IRON.l); }
    tufts(p, r, 0, 15, 22, 5);
  }),

  woodpile: (_v, _alt, M) => M(24, 17, (p, r) => {
    cast(p, 0, 14, 24);
    p.r(3, 5, 18, 11, "#1a110b");
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) logEnd(p, 3 + i * 5 - (j & 1), 11 - j * 4);
    post(p, 0, 2, 4, 15); post(p, 20, 2, 4, 15, DARKWOOD);
    p.r(6, 2, 7, 2, OUT); p.r(7, 2, 5, 1, WOOD.h);
    for (let i = 0; i < 5; i++) p.p(2 + ((r() * 20) | 0), 16, PALE.h);
  }),

  // 0 a paling fence, 1 a rough yard rail. Both tile edge to edge, so nothing is outlined across x = 0 or 15.
  fence: (v, _alt, M) => M(16, 14, (p, r) => {
    p.r(0, 12, 16, 2, "rgba(0,0,0,0.25)");
    if (v & 1) {
      for (const y of [4, 8]) { p.r(0, y, 16, 4, OUT); p.r(0, y + 1, 16, 1, y === 4 ? WOOD.h : WOOD.l); p.r(0, y + 2, 16, 1, y === 4 ? WOOD.l : WOOD.m); p.p((r() * 4) | 0, y + 2, WOOD.d); p.p(11 + ((r() * 4) | 0), y + 1, WOOD.g); }
      post(p, 5, 0, 6, 14);
      p.p(7, 5, IRON.h); p.p(7, 9, IRON.l);
      return;
    }
    for (const y of [5, 9]) { p.r(0, y, 16, 1, WOOD.m); p.r(0, y + 1, 16, 1, OUT); }
    for (let x = 0; x < 16; x += 4) {
      p.r(x, 2, 4, 11, OUT); p.r(x + 1, 1, 2, 1, OUT);
      p.r(x + 1, 2, 1, 10, WOOD.h); p.r(x + 2, 2, 1, 10, WOOD.m); p.p(x + 1, 2, WOOD.g);
      p.p(x + 1, 5, IRON.h); p.p(x + 1, 9, IRON.l);
    }
    moss(p, r, 0, 11, 16, 2, 4);
  }),

  fence_v: (v, _alt, M) => M(6, 24, (p) => {
    p.r(2, 5, 4, 19, "rgba(0,0,0,0.2)");
    p.r(1, 4, 4, 18, OUT); p.r(2, 4, 1, 18, v & 1 ? WOOD.h : WOOD.l); p.r(3, 4, 1, 18, v & 1 ? WOOD.m : WOOD.d);
    for (const y of [0, 9, 18]) block(p, 0, y, 6, 6, 2, WOOD);
  }),

  coop: (_v, _alt, M) => M(22, 19, (p, r) => {
    cast(p, 0, 16, 22);
    p.r(1, 5, 20, 13, OUT);
    boards(p, r, 2, 6, 18, 11, 3);
    p.r(2, 7, 18, 1, "rgba(0,0,0,0.35)");
    p.r(7, 9, 8, 9, OUT); p.r(8, 10, 6, 7, "#0e0a08"); p.r(9, 15, 4, 2, STRAW.m); p.p(10, 15, STRAW.h);
    p.line(14, 17, 19, 14, WOOD.h);
    p.r(1, 1, 20, 2, OUT); p.r(0, 2, 22, 6, OUT);
    for (let row = 0; row < 2; row++) {
      const y = 2 + row * 2;
      p.r(2 - row, y, 18 + row * 2, 1, row ? "#7a6446" : "#92785a"); p.r(2 - row, y + 1, 18 + row * 2, 1, row ? "#43362a" : "#52412f");
      for (let x = 4 + row * 2; x < 20; x += 4) p.r(x, y, 1, 2, "#2e241a");
    }
    // the hen on the step
    p.r(14, 12, 6, 5, OUT); p.r(17, 10, 4, 4, OUT);
    p.r(15, 13, 4, 3, "#e8e0d0"); p.r(15, 13, 2, 1, "#fffaf0"); p.r(17, 15, 2, 1, "#b8b0a0"); p.r(18, 11, 2, 2, "#e8e0d0");
    p.p(19, 10, "#c83040"); p.p(19, 11, OUT); p.p(20, 13, "#e0a030"); p.p(16, 17, "#e0a030"); p.p(18, 17, "#e0a030");
  }),

  laundry: (_v, _alt, M) => M(46, 24, (p, r) => {
    post(p, 0, 1, 4, 23); post(p, 42, 1, 4, 23, DARKWOOD);
    const sag = (x: number) => 4 + Math.round(Math.sin(((x - 3) / 40) * Math.PI) * 2);
    for (let x = 4; x < 42; x++) { p.p(x, sag(x), ROPE); p.p(x, sag(x) + 1, ROPE_D); }
    const cloth = (x: number, y: number, w: number, h: number, c: string) => {
      const m = of(c);
      p.r(x, y, w, h, OUT); p.r(x + 1, y + 1, w - 2, h - 2, m.l); p.r(x + 1, y + 1, w - 2, 1, m.g);
      for (let i = 2; i < w - 2; i += 3) { p.r(x + i, y + 2, 1, h - 3, m.h); p.r(x + i + 1, y + 2, 1, h - 3, m.m); }
      p.r(x + 1, y + h - 2, w - 2, 1, m.m);
    };
    cloth(3, 5, 4, 6, "#d8d4c8"); cloth(13, 5, 4, 6, "#d8d4c8"); cloth(5, 5, 10, 10, "#d8d4c8"); p.r(9, 6, 2, 2, "#8a8680");
    cloth(17, 6, 8, 13, "#4a6a9a"); p.r(20, 12, 2, 7, OUT);
    cloth(26, 6, 9, 9, "#a83a34");
    cloth(35, 5, 4, 8, "#d8ccb0"); cloth(38, 5, 4, 7, "#d8ccb0");
    for (const x of [7, 12, 20, 30, 37]) { p.r(x, sag(x) - 1, 1, 3, PALE.g); p.p(x, sag(x) + 2, PALE.d); }
    tufts(p, r, 0, 24, 8, 3); tufts(p, r, 38, 24, 8, 3);
  }),

  chimney: (_v, _alt, M) => M(8, 6, (p) => {
    p.r(0, 0, 8, 6, OUT);
    p.r(1, 0, 6, 1, BRICK.g); p.r(2, 0, 4, 1, "#1a1210");
    p.r(1, 1, 6, 1, BRICK.h);
    p.r(1, 2, 2, 3, BRICK.h); p.r(3, 2, 2, 3, BRICK.l); p.r(5, 2, 2, 3, BRICK.m);
    p.r(1, 3, 6, 1, BRICK.d); p.p(3, 2, BRICK.d); p.p(5, 4, BRICK.d); p.p(1, 2, BRICK.g);
  }),

  lantern: (_v, _alt, M) => M(9, 14, (p) => {
    p.r(0, 0, 8, 2, OUT); p.r(1, 0, 6, 1, IRON.h); p.r(0, 0, 2, 4, OUT); p.p(1, 2, IRON.l); p.r(5, 1, 1, 3, IRON.m);
    p.r(4, 3, 3, 1, OUT); p.r(3, 4, 5, 1, IRON.h); p.r(1, 5, 9, 1, IRON.m); p.p(2, 5, IRON.g);
    p.r(2, 6, 7, 6, OUT);
    p.g(3, 6, 5, 5, FIRE.mid); p.g(3, 9, 5, 2, FIRE.low); p.g(4, 7, 3, 3, FIRE.hot);
    p.r(5, 6, 1, 1, IRON.d); p.r(5, 10, 1, 1, IRON.d);
    p.r(2, 11, 7, 2, OUT); p.r(3, 11, 5, 1, IRON.l); p.r(4, 13, 3, 1, OUT);
  }),

  keepstone: (v, _alt, M) => M(14, 10, (p, r) => {
    const m = { o: S.o, d: S.d, m: S.m, l: S.l, h: S.h, g: shade(S.h, 1.2) };
    block(p, 0, 0, 14, 10, 1, m);
    grit(p, r, 2, 3, 10, 5, 8, m);
    p.r(4, 3, 6, 1, S.d); p.r(3, 4, 1, 3, S.d); p.r(10, 4, 1, 3, S.d); p.r(4, 7, 6, 1, S.d);
    p.r(4, 4, 6, 1, m.g); p.r(4, 8, 6, 1, S.h);
    p.r(6, 5, 2, 2, v & 1 ? m.g : S.d);
    p.p(9, 2, S.o); p.p(10, 3, S.o); p.p(11, 5, S.o); p.p(10, 2, m.g);
  }),

  grindstone: (_v, _alt, M) => M(18, 19, (p) => {
    cast(p, 1, 16, 16);
    post(p, 2, 8, 4, 11); post(p, 12, 8, 4, 11, DARKWOOD);
    block(p, 1, 12, 16, 6, 2, DARKWOOD);
    p.r(3, 13, 12, 1, "#1c3044"); p.p(5, 13, "#4c7898");
    for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
      const dx = x - 6, dy = y - 6, d = Math.hypot(dx, dy);
      if (d > 6.3) continue;
      p.p(x + 2, y, d > 5.3 ? OUT : d > 4.3 ? (dx + dy < 0 ? STONE.g : STONE.m) : dx + dy < -3 ? STONE.h : dx + dy > 3 ? STONE.m : STONE.l);
    }
    p.r(6, 4, 4, 4, OUT); p.r(7, 5, 2, 2, IRON.l); p.p(7, 5, IRON.g);
    p.r(15, 5, 3, 2, OUT); p.r(15, 5, 2, 1, IRON.h); p.r(16, 6, 2, 5, OUT); p.r(17, 6, 1, 4, IRON.l); p.r(15, 9, 3, 2, OUT); p.p(16, 9, WOOD.g);
  }),

  ingots: (_v, _alt, M) => M(16, 11, (p) => {
    p.r(0, 9, 16, 2, "rgba(0,0,0,0.3)");
    for (const [x, y] of [[0, 5], [8, 5], [4, 0]]) {
      block(p, x, y, 8, 6, 2, IRON);
      p.r(x + 3, y + 4, 2, 1, IRON.d);
    }
  }),

  torch_post: (_v, alt, M) => M(8, 20, (p) => {
    p.r(0, 17, 8, 3, OUT); p.r(1, 17, 6, 1, STONE.h); p.r(1, 18, 4, 1, STONE.l); p.r(5, 18, 2, 1, STONE.m);
    post(p, 2, 5, 4, 13);
    p.r(1, 2, 6, 5, OUT); p.r(2, 3, 4, 1, IRON.h); p.r(2, 4, 4, 1, IRON.l); p.r(3, 5, 2, 1, IRON.m);
    p.r(2, 10, 4, 1, IRON.m); p.p(3, 10, IRON.h);
    if (!alt) { p.r(2, 0, 4, 3, OUT); p.r(3, 1, 2, 2, "#241a14"); }
    else { p.g(2, 1, 4, 2, FIRE.low); p.g(3, 0, 2, 3, FIRE.mid); p.gp(3, 2, FIRE.hot); }
  }),
};

/** A shop's board on its iron arm, without the device (art/propsTown.ts paints that); the bright side gilds the frame. */
export function signBoard(p: Pen, v: number, rich: boolean) {
  const f = rich ? GOLD : WOOD;
  p.r(0, 0, 18, 3, OUT); p.r(1, 1, 16, 1, IRON.l); p.p(16, 1, IRON.g); p.r(0, 0, 2, 6, OUT); p.r(0, 1, 1, 4, IRON.m); p.p(2, 3, IRON.m);
  for (const x of [5, 13]) { p.p(x, 2, IRON.h); p.p(x, 3, IRON.m); }
  p.r(2, 4, 14, 13, OUT);
  p.r(3, 5, 12, 11, f.l); p.r(3, 5, 12, 1, f.g); p.r(3, 5, 1, 11, f.h); p.r(14, 6, 1, 10, f.m); p.r(3, 15, 12, 1, f.d);
  p.r(4, 6, 10, 9, v === 5 ? "#1e2a4a" : rich ? "#2a2018" : "#c8b890");
  p.r(4, 6, 10, 1, "rgba(0,0,0,0.3)");
  p.r(3, 17, 12, 1, "rgba(0,0,0,0.25)");
}
