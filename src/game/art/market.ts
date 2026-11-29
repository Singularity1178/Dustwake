// The market square's furniture, and the rune lamps that light the town's paved streets: stalls, the charter stone,
// the notice board, the banner poles, planters, the carrier's wagon, and the goods stacked round them (crates,
// barrels, sacks). Presentation only.
//
// Registered under the same kinds as before (art/propsTown.ts, art/propsDungeon.ts), so a kind redrawn here is
// redrawn wherever it stands: a crate in the halls is the crate in the square. Sprite sizes and anchors are the
// old ones; nothing moves, blocks differently or reaches further.
//
// Drawn the way the rocks and the trees are: light from the upper left, a dark outline round the silhouette, a ramp
// of tones to each material, a shadow where one part lies over another. Glowing pixels go through p.g / p.gp.
import { hash2, shade, type Pen, type Rng } from "../util";
import { WD, IR, GD } from "./palette";
import type { PropArt } from "./common";

const OUT = "#141016";
/** Dressed stone: shade to glint. */
const ST = { x: "#37332f", d: "#4a4640", m: "#6e685e", l: "#8a847a", h: "#a8a296", g: "#beb8aa" };
/** The pale fittings that hold a light rune: silvered metal, cool in the shadows. */
const SV = { o: "#1a1c26", d: "#404a5c", m: "#667286", l: "#929eb2", h: "#c4d0dc" };
/** The glass of a light rune, from the deep corners to the heart of the cut. Kept dark: the lighting adds it twice. */
const RG = { B: "#102650", b: "#183e7a", c: "#3472bc", C: "#86c4ee", W: "#e4f6ff" };
const MOSS = ["#3e5e2a", "#527636", "#2e4a22"];
const LEAF = ["#2c5226", "#3e6e30", "#589a40", "#7cb850"];
const WOOD_GLINT = "#b08a5a";

/** Paint a pixel map: one character a pixel, "." clear; characters in `glow` go to the emissive layer too. */
function stamp(p: Pen, ox: number, oy: number, rows: readonly string[], pal: Record<string, string>, glow = "") {
  for (let y = 0; y < rows.length; y++)
    for (let x = 0; x < rows[y].length; x++) {
      const c = rows[y][x];
      if (c === ".") continue;
      if (glow.includes(c)) p.gp(ox + x, oy + y, pal[c]);
      else p.p(ox + x, oy + y, pal[c]);
    }
}

/** The contact shadow under a standing thing: darkest in the middle, a lighter fringe round it. */
function cast(p: Pen, x: number, y: number, w: number) {
  p.r(x + 2, y, w - 4, 1, "rgba(0,0,0,0.34)");
  p.r(x, y + 1, w, 1, "rgba(0,0,0,0.3)");
  p.r(x + 2, y + 2, w - 4, 1, "rgba(0,0,0,0.2)");
}

function tufts(p: Pen, r: Rng, x: number, y: number, w: number, k: number) {
  for (let i = 0; i < k; i++) {
    const bx = x + ((r() * w) | 0), h = 1 + ((r() * 3) | 0);
    p.r(bx, y - h, 1, h, ["#4e7a3a", "#628e44", "#3a5e2c"][(r() * 3) | 0]);
  }
}

// ---------------------------------------------------------------------------------------------------- light runes
const RUNE_PAL: Record<string, string> = {
  o: SV.o, d: SV.d, m: SV.m, l: SV.l, h: SV.h, ...RG,
  O: OUT, s: ST.d, t: ST.m, T: ST.l, H: ST.h, G: ST.g,
};
const RUNE_GLOW = "BbcCW";

/** The street lamp: a rune stone behind glass under a peaked hood, on a slim silvered post and a stepped plinth. */
const LAMP = [
  "......oo......",
  ".....ohmo.....",
  "....oohmoo....",
  "...ohhllmmo...",
  ".ohhhlllmmmdo.",
  ".oddddddddddo.",
  "..olBbWWbBdo..",
  "..olbCbbCbdo..",
  "..olCbWWbCdo..",
  "..olbCbbCbdo..",
  "..olbbCCbbdo..",
  "..olbbCCbbdo..",
  "..olBCbbCBdo..",
  "..ohllmmmmdo..",
  "...oddmmddo...",
  ".ol.ohlmdo.do.",
  "..olohlmdodo..",
  "...oohlmdoo...",
  ".....ohmo.....",
  ".....olmo.....",
  "....ohlmdo....",
  ".....oddo.....",
  ".....obbo.....",
  ".....oCCo.....",
  ".....obbo.....",
  ".....olmo.....",
  ".....olmo.....",
  "....ohlmdo....",
  "...oohlmdoo...",
  "...OGGHHTtO...",
  "...OTTTttsO...",
  "..OGGHHHHTTO..",
  "..OHTTsTTtsO..",
  "..OTttsTttsO..",
  "..OOOOOOOOOO..",
];

/** The door lamp: the same lantern, small, on a wall bracket. */
const SCONCE = [
  "...oo...",
  "..ohmo..",
  ".ohhlmo.",
  "ohllmmdo",
  "olBWWBdo",
  "olCbbCdo",
  "olbWWbdo",
  "olCbbCdo",
  "olbCCbdo",
  "olBCCBdo",
  "ohlmmmdo",
  ".oddddo.",
  "...lm...",
];

const rune_lamp: PropArt = (_v, _alt, M) => M(14, 36, (p) => {
  cast(p, 1, 33, 12);
  stamp(p, 0, 0, LAMP, RUNE_PAL, RUNE_GLOW);
});

const rune_sconce: PropArt = (_v, _alt, M) => M(8, 13, (p) => stamp(p, 0, 0, SCONCE, RUNE_PAL, RUNE_GLOW));

// ---------------------------------------------------------------------------------------------------- the charter stone
/** The great rune at the head of the charter stone, 10 x 9. */
const GREAT_RUNE = [
  "BBbbWWbbBB",
  "BbbCccCbbB",
  "bbCcbbcCbb",
  "bCcbWWbcCb",
  "WccWWWWccW",
  "bCcbWWbcCb",
  "bbCcbbcCbb",
  "BbbCccCbbB",
  "BBbbWWbbBB",
];

/** One step of a plinth: its top face seen from above, a lit nosing, and a front of dressed blocks. */
function step(p: Pen, r: Rng, x: number, y: number, w: number, top: number, face: number, joints: number[]) {
  p.r(x, y, w, top + face + 2, OUT);
  p.r(x + 1, y + 1, w - 2, top, ST.h);
  p.r(x + 1, y + 1, w - 2, 1, ST.l);
  p.r(x + 1, y + top, w - 2, 1, ST.g);
  const fy = y + top + 1;
  p.r(x + 1, fy, w - 2, face, ST.m);
  p.r(x + 1, fy, w - 2, 1, ST.l);
  p.r(x + 1, fy + face - 1, w - 2, 1, ST.d);
  p.r(x + 1, fy, 1, face - 1, ST.l);
  p.r(x + w - 3, fy, 2, face, ST.d);
  for (const j of joints) { p.r(x + j, fy, 1, face, ST.x); p.r(x + j + 1, fy + 1, 1, face - 2, ST.l); p.p(x + j, y + top, ST.m); }
  for (let i = 0; i < w >> 2; i++) {
    const px = x + 2 + ((r() * (w - 5)) | 0);
    p.p(px, fy + 1 + ((r() * Math.max(1, face - 2)) | 0), r() < 0.6 ? ST.d : ST.l);
    if (r() < 0.35) p.p(px, y + 1 + ((r() * top) | 0), ST.l);
  }
}

const marketcross: PropArt = (_v, _alt, M) => M(34, 58, (p, r) => {
  cast(p, 0, 55, 34);
  step(p, r, 1, 46, 32, 2, 6, [8, 23]);
  step(p, r, 5, 40, 24, 2, 4, [7, 16]);
  step(p, r, 9, 35, 16, 1, 3, [8]);
  // the shaft: a fluted square pillar between a moulded foot and a neck ring
  p.r(12, 17, 10, 19, OUT);
  [ST.h, ST.g, ST.h, ST.l, ST.l, ST.m, ST.m, ST.d].forEach((c, i) => p.r(13 + i, 18, 1, 17, c));
  p.r(15, 21, 1, 11, ST.m); p.r(19, 21, 1, 11, ST.x);
  // runes cut down its face, still faintly alive
  p.r(16, 21, 2, 11, ST.d);
  for (const [x, y] of [[16, 22], [17, 23], [16, 24], [16, 26], [17, 26], [17, 28], [16, 29], [17, 30]]) p.gp(x, y, y % 3 ? RG.b : RG.c);
  for (const y of [18, 33]) {
    p.r(11, y, 12, 3, OUT); p.r(12, y, 10, 1, ST.g); p.r(12, y + 1, 10, 1, ST.l); p.r(19, y + 1, 3, 1, ST.m);
  }
  // the lantern: stone corner posts, the great rune between them
  p.r(9, 4, 16, 14, OUT);
  p.r(10, 5, 2, 9, ST.l); p.r(10, 5, 1, 9, ST.g); p.r(22, 5, 2, 9, ST.m); p.r(23, 5, 1, 9, ST.d);
  stamp(p, 12, 5, GREAT_RUNE, RUNE_PAL, RUNE_GLOW);
  p.r(10, 14, 14, 1, ST.h); p.r(10, 15, 14, 1, ST.m); p.r(20, 15, 4, 1, ST.d);
  p.r(12, 16, 10, 1, ST.l); p.r(19, 16, 3, 1, ST.d);
  // the hood and its silver finial
  p.r(7, 2, 20, 3, OUT); p.r(8, 3, 18, 1, ST.h); p.r(20, 3, 6, 1, ST.m); p.r(10, 4, 14, 1, ST.x);
  p.r(10, 1, 14, 2, OUT); p.r(11, 2, 12, 1, ST.g); p.r(19, 2, 4, 1, ST.l);
  p.r(13, 1, 8, 1, ST.h); p.r(15, 0, 4, 1, OUT); p.p(16, 0, SV.h); p.p(17, 0, SV.l);
  // the grant, cast in bronze
  p.r(10, 48, 14, 6, OUT); p.r(11, 49, 12, 4, GD.d); p.r(11, 49, 12, 1, GD.l); p.r(11, 49, 1, 4, GD.m);
  p.r(13, 50, 8, 1, GD.m); p.r(13, 52, 3, 1, GD.m); p.r(17, 52, 4, 1, GD.m); p.p(21, 50, GD.l);
  for (const [x, y] of [[11, 49], [22, 49], [11, 52], [22, 52]]) p.p(x, y, "#fff0c0");
  // moss in the joints, thickest at the foot and on the shaded side
  for (let i = 0; i < 18; i++) {
    const x = 2 + ((r() * 30) | 0), y = 52 + ((r() * 3) | 0);
    if (x >= 10 && x <= 23 && y < 54) continue;
    p.p(x, y, MOSS[(r() * 3) | 0]);
  }
  for (const [x, y] of [[6, 45], [7, 45], [7, 44], [26, 45], [27, 44], [10, 39], [23, 39]]) p.p(x, y, MOSS[(x + y) % 3]);
});

// ---------------------------------------------------------------------------------------------------- the market stall
/** Awning cloth: the two stripes. */
const AWNING = [["#a83a34", "#e0d4b8"], ["#2e5a8a", "#e0d4b8"], ["#3a7a4a", "#e0d4b8"], ["#b8862e", "#7a4426"]];

/** One round fruit, 3 x 3 with its corners open, lit from the upper left. */
function fruit(p: Pen, x: number, y: number, c: string) {
  p.p(x + 1, y, shade(c, 1.2));
  p.p(x, y + 1, shade(c, 1.45)); p.p(x + 1, y + 1, c); p.p(x + 2, y + 1, shade(c, 0.7));
  p.p(x + 1, y + 2, shade(c, 0.6)); p.p(x + 2, y + 2, shade(c, 0.32)); p.p(x, y + 2, shade(c, 0.32));
}

/** A woven basket, its mouth at row y. */
function basket(p: Pen, x: number, y: number, w: number, h: number) {
  p.r(x, y, w, h, OUT);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const weave = ((i >> 1) + j) & 1;
      p.p(x + i, y + j, i >= w - 3 ? (weave ? WD.m : WD.d) : weave ? "#a47c4a" : "#7a5634");
    }
  p.r(x + 1, y + 1, w - 2, 1, "#c09a62"); p.r(x + w - 3, y + 1, 2, 1, WOOD_GLINT);
}

/** A glazed pot with a neck and a lip; `h` is its whole height, standing on row `foot`. */
function pot(p: Pen, x: number, foot: number, w: number, h: number, c: string, handle: boolean) {
  const y = foot - h + 1;
  p.r(x + 1, y + 2, w - 2, h - 2, OUT); p.r(x, y + 3, w, h - 4, OUT);
  p.r(x + 1, y + 3, w - 2, h - 4, c); p.r(x + 2, y + 2, w - 4, 1, c);
  p.r(x + 2, y + 3, 1, h - 5, shade(c, 1.45)); p.r(x + w - 2, y + 3, 1, h - 4, shade(c, 0.68));
  p.r(x + 1, foot - 1, w - 2, 1, shade(c, 0.8));
  p.r(x + 1, y, w - 2, 2, OUT); p.r(x + 2, y, w - 4, 1, shade(c, 1.3)); p.r(x + 2, y + 1, w - 4, 1, shade(c, 0.75));
  p.r(x + 1, y + 5, w - 2, 1, "#e0c8a8"); p.p(x + w - 2, y + 5, "#a8906c");
  if (handle) { p.p(x + w, y + 3, OUT); p.p(x + w, y + 4, shade(c, 0.8)); p.p(x + w, y + 5, OUT); }
}

/** A folded bolt of cloth, 9 x 4. */
function bolt(p: Pen, x: number, y: number, c: string) {
  p.r(x, y, 9, 4, OUT);
  p.r(x + 1, y, 7, 1, shade(c, 1.4)); p.r(x + 1, y + 1, 7, 1, c); p.r(x + 1, y + 2, 7, 1, shade(c, 0.74));
  p.p(x + 6, y + 1, shade(c, 0.7)); p.p(x + 6, y + 2, shade(c, 0.5)); p.p(x + 2, y + 1, shade(c, 1.2));
  p.p(x + 7, y + 1, "#d8ccb0");
}

/** The goods on the counter: 0 greengrocer, 1 draper, 2 potter, 3 baker and cheesemonger. */
function wares(p: Pen, r: Rng, v: number) {
  if (v === 0) {
    // a string of onions, and one of garlic, off the awning rail
    for (const [x, c] of [[9, "#c8884a"], [33, "#d8d0bc"]] as const) {
      p.r(x + 1, 13, 1, 2, "#c8b088");
      for (let k = 0; k < 2; k++) { p.r(x, 14 + k * 3, 3, 2, c); p.p(x, 14 + k * 3, shade(c, 1.35)); p.p(x + 2, 15 + k * 3, shade(c, 0.6)); }
    }
    // apples, cabbages and gourds, each heap in three ripenesses so the fruit stand apart
    for (const [bx, tones] of [[6, ["#d23c30", "#b02a2c", "#e4643a"]], [17, ["#6cac3e", "#4e8a34", "#94c454"]], [28, ["#ecb432", "#d48a24", "#f4d04c"]]] as const) {
      basket(p, bx, 18, 10, 5);
      p.r(bx + 1, 16, 8, 2, shade(tones[1], 0.6));
      for (const [x, y] of [[2, 13], [5, 14], [0, 15], [3, 15], [7, 15], [1, 17], [5, 17]]) fruit(p, bx + x, y, tones[(r() * 3) | 0]);
      p.p(bx + 4, 13, LEAF[2]); p.p(bx + 5, 12, LEAF[3]);
    }
  } else if (v === 1) {
    // ribbons and scarves hung to catch the light
    for (const [x, c, len] of [[10, "#a83a34", 6], [16, "#c8a040", 5], [27, "#3a7a4a", 7], [33, "#6a3a8a", 5]] as const) {
      p.r(x, 13, 2, len, c); p.r(x, 13, 1, len, shade(c, 1.3)); p.p(x, 13 + len, shade(c, 0.8)); p.p(x + 1, 14 + len, shade(c, 0.6));
    }
    bolt(p, 5, 19, "#6a3a8a"); bolt(p, 6, 16, "#d8ccb0");
    bolt(p, 15, 19, "#2e6a8a");
    bolt(p, 25, 19, "#a83a34"); bolt(p, 24, 16, "#c8a040"); bolt(p, 25, 13, "#3a7a4a");
    // a bolt stood on end, its tail run out over the counter
    p.r(35, 14, 4, 9, OUT); p.r(36, 15, 1, 7, "#8a5aaa"); p.r(37, 15, 1, 7, "#6a3a8a"); p.r(35, 15, 3, 1, "#d8ccb0");
    p.r(16, 22, 5, 3, "#2e6a8a"); p.r(16, 22, 5, 1, "#5a9ab8"); p.p(17, 25, "#c8a040"); p.p(19, 25, "#c8a040");
  } else if (v === 2) {
    // ladles and a pan on hooks
    p.r(10, 13, 1, 5, IR.l); p.r(9, 18, 3, 2, IR.m); p.p(9, 18, IR.h);
    p.r(32, 13, 1, 3, IR.l); p.r(30, 16, 5, 3, IR.d); p.r(31, 16, 3, 1, IR.l); p.p(31, 17, IR.h);
    pot(p, 5, 22, 7, 8, "#7a929e", false);
    pot(p, 12, 22, 7, 11, "#b4663a", true);
    pot(p, 21, 22, 7, 9, "#5e8a72", false);
    pot(p, 28, 22, 6, 7, "#b4663a", true);
    // nested bowls
    for (let k = 0; k < 3; k++) { const y = 21 - k * 2; p.r(35, y, 5, 2, k & 1 ? "#b4663a" : "#a8b4bc"); p.r(35, y, 5, 1, k & 1 ? "#d88a58" : "#cad4da"); p.p(39, y + 1, OUT); }
  } else {
    // sausages looped from the rail
    for (const x of [9, 13, 31]) { p.r(x, 13, 1, 2, "#c8b088"); p.r(x - 1, 15, 2, 4, "#8a3a2a"); p.p(x - 1, 15, "#b85a42"); p.p(x, 18, "#5a2218"); p.p(x - 1, 17, "#5a2218"); }
    // round loaves, scored
    for (const [x, y, c] of [[5, 18, "#c89050"], [14, 18, "#b87c40"], [9, 15, "#d0a060"]] as const) {
      p.r(x + 1, y, 7, 5, OUT); p.r(x, y + 1, 9, 4, OUT); p.r(x + 1, y + 1, 7, 3, c); p.r(x + 2, y + 1, 4, 1, shade(c, 1.3));
      p.r(x + 6, y + 3, 2, 1, shade(c, 0.7)); p.p(x + 3, y + 2, "#f0d8a0"); p.p(x + 5, y + 2, "#f0d8a0");
    }
    // a wheel of cheese with a wedge taken out, and the wedge beside it
    p.r(23, 16, 11, 7, OUT); p.r(24, 17, 9, 2, "#f0d478"); p.r(24, 19, 9, 3, "#d8ac3c"); p.r(24, 17, 4, 1, "#ffe8a0"); p.r(30, 19, 3, 3, "#a87c24");
    p.r(28, 17, 3, 5, "#6a4c18"); p.r(29, 18, 2, 4, "#f8e098"); p.p(25, 20, "#b88c2c"); p.p(31, 18, "#c89c34");
    for (let k = 0; k < 4; k++) p.r(35 + (3 - k), 19 + k, k + 2, 1, k ? "#e8c050" : "#fff0b0");
    p.p(37, 21, "#a87c24"); p.r(35, 22, 5, 1, "#a87c24");
  }
}

const stall: PropArt = (variant, _alt, M) => M(44, 38, (p, r) => {
  const v = variant & 3, A = AWNING[v];
  cast(p, 2, 35, 40);
  // the posts that carry the awning
  for (const x of [3, 37]) { p.r(x, 11, 4, 12, OUT); p.r(x + 1, 11, 1, 12, WD.l); p.r(x + 2, 11, 1, 12, x < 20 ? WD.m : WD.d); }
  // the counter: legs and a stretcher, a front of upright boards, a top worn pale
  for (const x of [4, 36]) { p.r(x, 29, 4, 7, OUT); p.r(x + 1, 30, 1, 5, WD.m); p.r(x + 2, 30, 1, 5, WD.d); }
  p.r(8, 32, 28, 2, WD.o); p.r(8, 32, 28, 1, WD.d);
  p.r(2, 24, 40, 7, OUT);
  for (let i = 0, x = 3; x < 41; i++, x += 6) {
    const w = Math.min(6, 41 - x), c = [WD.m, "#664428", WD.m, "#533720"][(i + v) & 3];
    p.r(x, 25, w, 5, c); p.r(x, 25, 1, 5, WD.l); p.r(x + w - 1, 25, 1, 5, WD.o);
    for (let k = 0; k < 3; k++) p.p(x + 1 + ((r() * Math.max(1, w - 2)) | 0), 26 + ((r() * 4) | 0), r() < 0.7 ? WD.d : WD.h);
    p.p(x + 2, 26, IR.l);
  }
  p.r(3, 25, 38, 1, "rgba(0,0,0,0.35)");
  p.r(3, 29, 38, 1, "rgba(0,0,0,0.25)");
  for (const x of [3, 39]) { p.r(x, 25, 2, 5, IR.d); p.p(x, 26, IR.h); p.p(x, 28, IR.l); }
  p.r(1, 22, 42, 3, OUT); p.r(2, 22, 40, 1, WOOD_GLINT); p.r(2, 23, 40, 1, WD.l); p.r(30, 22, 12, 1, WD.h);
  for (let x = 9; x < 40; x += 13) p.p(x, 23, WD.m);
  // the draper and the potter dress their fronts with a cloth
  if (v === 1 || v === 2) {
    p.r(13, 24, 18, 6, shade(A[0], 0.72)); p.r(14, 24, 16, 5, A[0]); p.r(14, 24, 16, 1, shade(A[0], 1.35));
    for (const x of [17, 22, 27]) { p.r(x, 25, 1, 4, shade(A[0], 0.75)); p.r(x + 1, 25, 1, 3, shade(A[0], 1.18)); }
    for (let x = 14; x < 30; x += 2) p.p(x, 30, "#e0c060");
  }
  wares(p, r, v);
  // the awning: a ridge pole, sloping cloth that sags between its ribs, a scalloped valance
  p.r(0, 1, 44, 9, OUT);
  for (let x = 1; x < 43; x++) {
    const k = (x - 1) % 6, c = (((x - 1) / 6) | 0) & 1 ? A[1] : A[0];
    const fold = [0.84, 1.08, 1.12, 1.02, 0.96, 0.88][k];
    [1.28, 1.14, 1.08, 0.86, 1.06, 0.98, 0.9, 0.72].forEach((f, j) => p.p(x, 2 + j, shade(c, f * fold)));
    // the valance hangs from its own seam, each stripe ending in a rounded tongue
    const drop = [1, 2, 3, 3, 2, 1][k];
    p.p(x, 10, k % 2 ? shade(c, 1.2) : "#f0e4c0");
    p.r(x, 11, 1, drop - 1, shade(c, fold * 0.86));
    p.p(x, 10 + drop, shade(c, fold * 0.62));
    p.p(x, 11 + drop, OUT);
  }
  p.r(0, 10, 1, 2, OUT); p.r(43, 10, 1, 2, OUT);
  for (let i = 0; i < 26; i++) { const x = 2 + ((r() * 40) | 0), y = 3 + ((r() * 6) | 0); p.p(x, y, "rgba(40,24,10,0.2)"); }
  if (v === 1 || v === 3) {
    // a patch, stitched on after some storm
    const c = v === 1 ? "#45709c" : "#9c722a", x = v === 1 ? 25 : 13;
    p.r(x, 4, 5, 4, c); p.r(x, 4, 5, 1, shade(c, 1.3));
    for (const [i, j] of [[0, 0], [2, 0], [4, 0], [0, 3], [2, 3], [4, 3]]) p.p(x + i, 4 + j, "#c8b890");
  }
  for (const x of [1, 21, 40]) { p.r(x, 0, 3, 2, OUT); p.p(x + 1, 0, WD.h); }
  p.r(7, 14, 30, 1, "rgba(0,0,0,0.2)"); p.r(1, 15, 2, 1, "rgba(0,0,0,0.2)");
});

// ---------------------------------------------------------------------------------------------------- the wagon
/** A spoked cart wheel with an iron tyre, 11 x 11. */
function wheel(p: Pen, x: number, y: number) {
  for (let j = 0; j < 11; j++)
    for (let i = 0; i < 11; i++) {
      const dx = i - 5, dy = j - 5, d = Math.hypot(dx, dy);
      if (d > 5.6) continue;
      const lit = dx + dy < -2, shaded = dx + dy > 3;
      let c: string;
      if (d > 4.7) c = OUT;
      else if (d > 3.8) c = lit ? IR.h : shaded ? IR.d : IR.m;
      else if (d > 2.8) c = lit ? WD.h : shaded ? WD.d : WD.l;
      else if (d <= 1.1) c = dx + dy < 0 ? IR.h : IR.l;
      else if (d <= 1.6) c = IR.d;
      else if (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy)) c = shaded ? WD.m : WD.l;
      else c = "#140d08";
      p.p(x + i, y + j, c);
    }
}

/** A sack stood on end in a load, 9 x 8, its neck tied. */
function loadSack(p: Pen, x: number, y: number, c: string) {
  stamp(p, x, y, [
    "...ooo...",
    "...ohmo..",
    "..orrro..",
    ".ohhlmmo.",
    "ohhllmmdo",
    "ohllmdmdo",
    "ollmmmddo",
    "olmmdmmdo",
  ], { o: OUT, r: "#6a4a28", h: shade(c, 1.28), l: shade(c, 1.1), m: c, d: shade(c, 0.74) });
}

const wagon: PropArt = (variant, _alt, M) => M(44, 28, (p, r) => {
  const v = variant & 3;
  cast(p, 2, 25, 38);
  // the pole, shod with iron where the traces take it
  p.r(36, 13, 8, 6, OUT); p.r(36, 14, 7, 1, WD.h); p.r(36, 15, 7, 1, WD.m); p.r(36, 16, 7, 2, WD.d); p.r(41, 14, 2, 4, IR.m); p.p(41, 14, IR.h);
  // the load, behind the near side
  if (v === 0) {
    loadSack(p, 5, 3, "#a8966e"); loadSack(p, 13, 4, "#b4a47c"); loadSack(p, 21, 3, "#9c8a64");
    p.r(29, 3, 7, 9, OUT); p.r(30, 4, 5, 2, WD.h); p.r(30, 6, 5, 5, WD.l); p.r(30, 8, 5, 1, WD.d); p.line(30, 10, 34, 7, WD.m); p.p(30, 4, IR.h); p.p(34, 4, IR.h);
  } else if (v === 1) {
    for (const x of [6, 16, 26]) {
      p.r(x + 1, 1, 7, 11, OUT); p.r(x, 3, 9, 8, OUT);
      [WD.m, "#93704a", WOOD_GLINT, "#93704a", WD.m, WD.l, WD.d].forEach((c, i) => p.r(x + 1 + i, 3, 1, 8, c));
      p.r(x + 2, 2, 5, 2, "#a8845a"); p.r(x + 2, 2, 5, 1, "#c8a070"); p.p(x + 4, 3, WD.d);
      for (const y of [5, 9]) { p.r(x + 1, y, 7, 1, IR.m); p.p(x + 3, y, IR.h); p.r(x + 6, y, 2, 1, IR.d); }
    }
  } else if (v === 2) {
    for (const [x, y, w, h] of [[5, 3, 12, 9], [17, 4, 11, 8], [27, 6, 9, 6]]) {
      p.r(x, y, w, h, OUT); p.r(x + 1, y + 1, w - 2, 2, ST.h); p.r(x + 1, y + 1, w - 2, 1, ST.g); p.r(x + 1, y + 3, w - 2, h - 4, ST.m);
      p.r(x + 1, y + 3, 1, h - 4, ST.l); p.r(x + w - 3, y + 3, 2, h - 4, ST.d);
      for (let i = 0; i < 6; i++) p.p(x + 2 + ((r() * (w - 4)) | 0), y + 4 + ((r() * Math.max(1, h - 5)) | 0), r() < 0.5 ? ST.d : ST.l);
    }
    // lifting irons
    for (const x of [9, 21]) { p.r(x, 1, 4, 3, OUT); p.r(x + 1, 1, 2, 1, IR.h); p.p(x + 1, 3, IR.l); p.p(x + 2, 3, IR.l); }
  } else {
    // a heap of hay, higher in the middle, straws hanging out all round
    for (let x = 4; x < 37; x++) {
      const top = Math.round(8 - Math.sin(((x - 4) / 33) * Math.PI) * 5.5 + (hash2(x, 3, 41) - 0.5) * 2);
      for (let y = top; y < 12; y++) {
        const h = hash2((x + y) >> 1, y, 42);
        p.p(x, y, y === top ? "#e0cc78" : h < 0.22 ? "#7a6830" : h < 0.55 ? "#9a843e" : h < 0.86 ? "#b8a252" : "#d8c46c");
      }
    }
    for (let i = 0; i < 20; i++) { const x = 5 + ((r() * 30) | 0), y = 2 + ((r() * 7) | 0); p.line(x, y + 1, x + 2, y - (r() < 0.5 ? 0 : 1), r() < 0.5 ? "#e0cc78" : "#b8a252"); }
  }
  // the bed: two long planks between iron-strapped stakes
  p.r(3, 10, 35, 10, OUT);
  p.r(4, 11, 33, 1, WOOD_GLINT); p.r(4, 12, 33, 3, WD.l); p.r(4, 14, 33, 1, WD.m); p.r(4, 15, 33, 1, WD.o); p.r(4, 16, 33, 2, WD.m); p.r(4, 18, 33, 1, WD.d);
  for (let i = 0; i < 22; i++) { const x = 5 + ((r() * 29) | 0), y = [12, 13, 14, 16, 17][(r() * 5) | 0]; p.r(x, y, 2 + ((r() * 3) | 0), 1, r() < 0.65 ? WD.d : WD.h); }
  for (const x of [3, 18, 34]) {
    p.r(x, 8, 4, 12, OUT); p.r(x + 1, 9, 1, 10, WD.h); p.r(x + 2, 9, 1, 10, WD.m);
    p.r(x + 1, 11, 2, 1, IR.m); p.r(x + 1, 17, 2, 1, IR.m); p.p(x + 1, 11, IR.h); p.p(x + 1, 17, IR.h);
  }
  if (v === 3) for (let i = 0; i < 9; i++) { const x = 6 + ((r() * 28) | 0); p.r(x, 10, 1, 1 + ((r() * 3) | 0), r() < 0.5 ? "#b8a252" : "#9a843e"); }
  wheel(p, 6, 15); wheel(p, 27, 15);
});

// ---------------------------------------------------------------------------------------------------- the square's fittings
/** A pinned sheet: its shadow, a turned corner, lines of writing. */
function sheet(p: Pen, x: number, y: number, w: number, h: number, c: string, lines: number[], pin: string) {
  p.r(x + 1, y + 1, w, h, "rgba(0,0,0,0.38)");
  p.r(x, y, w, h, c); p.r(x, y, w, 1, shade(c, 1.08)); p.r(x, y + h - 1, w - 1, 1, shade(c, 0.84));
  p.p(x + w - 1, y + h - 1, "#8a7a58"); p.p(x + w - 2, y + h - 1, "#fff8e0");
  lines.forEach((len, i) => { const ly = y + 2 + i * 2; if (ly < y + h - 1) { p.r(x + 1, ly, len, 1, "#6a6050"); if (len > 2) p.p(x + 2 + (i % 2), ly, shade(c, 0.8)); } });
  p.p(x + (w >> 1), y, pin); p.p(x + (w >> 1), y - 1, shade(pin, 1.4));
}

const noticeboard: PropArt = (_v, _alt, M) => M(26, 28, (p, r) => {
  cast(p, 1, 25, 24);
  for (const x of [2, 20]) { p.r(x, 5, 4, 23, OUT); p.r(x + 1, 6, 1, 21, WD.l); p.r(x + 2, 6, 1, 21, WD.d); }
  p.line(6, 23, 8, 21, WD.m); p.line(19, 23, 17, 21, WD.d);
  // the board in its frame
  p.r(0, 6, 26, 16, OUT); p.r(1, 7, 24, 14, WD.l); p.r(1, 20, 24, 1, WD.d); p.r(24, 8, 1, 13, WD.d); p.r(1, 7, 1, 13, WD.h);
  p.r(2, 8, 22, 12, "#5a432c");
  for (let i = 0; i < 40; i++) p.p(2 + ((r() * 22) | 0), 8 + ((r() * 12) | 0), r() < 0.6 ? "#473422" : "#745a3c");
  p.r(2, 8, 22, 1, "rgba(0,0,0,0.4)");
  sheet(p, 3, 10, 6, 8, "#e0d8c0", [4, 3, 4], "#c83040");
  sheet(p, 10, 11, 6, 5, "#d0c4a0", [4, 3], IR.l);
  sheet(p, 17, 10, 6, 9, "#e8e0c8", [4, 2, 4, 3], "#c83040");
  sheet(p, 11, 17, 5, 3, "#c8ac68", [3], IR.l);
  p.r(20, 17, 2, 2, "#a83a34"); p.p(20, 17, "#d86050"); p.p(20, 19, "#7a2420");
  // a little shingled roof against the rain
  p.r(1, 0, 24, 2, OUT); p.r(0, 1, 26, 6, OUT);
  p.r(2, 1, 22, 1, "#8e7454");
  for (let row = 0; row < 2; row++) {
    const y = 2 + row * 2;
    p.r(1, y, 24, 1, row ? "#68553c" : "#7a6446"); p.r(1, y + 1, 24, 1, row ? "#43362a" : "#52412f");
    for (let x = 3 + row * 2; x < 25; x += 4) { p.r(x, y, 1, 2, "#2e241a"); if (x < 24) p.p(x + 1, y, "#92785a"); }
  }
  p.r(3, 5, 3, 1, MOSS[1]); p.p(4, 4, MOSS[0]); p.p(21, 3, MOSS[0]);
  tufts(p, r, 1, 28, 7, 3); tufts(p, r, 18, 28, 7, 3);
});

/** The sun-wheel of the Aligarch Throne, 5 x 7. */
const SUNWHEEL = [
  "..m..",
  "d.l.d",
  ".lLl.",
  "mlLlm",
  ".lll.",
  "d.l.d",
  "..m..",
];

const bannerpole: PropArt = (v, _alt, M) => M(16, 44, (p) => {
  cast(p, 2, 41, 12);
  // a dressed stone foot
  p.r(4, 36, 8, 7, OUT); p.r(5, 37, 6, 2, ST.h); p.r(5, 37, 6, 1, ST.g); p.r(5, 39, 6, 3, ST.m); p.r(5, 39, 1, 3, ST.l); p.r(9, 39, 2, 3, ST.d);
  p.p(5, 41, MOSS[1]); p.p(10, 41, MOSS[0]);
  // the staff, ringed with brass
  p.r(6, 3, 4, 34, OUT); p.r(7, 3, 1, 34, WD.h); p.r(8, 3, 1, 34, WD.m);
  for (let y = 9; y < 34; y += 7) p.p(8, y, WD.d);
  for (const y of [27, 35]) { p.r(6, y, 4, 2, OUT); p.p(7, y, GD.l); p.p(8, y, GD.m); }
  const c = v & 1 ? "#2e3a6a" : "#8a1c24";
  // the cloth in its folds, with a gold border and a swallow tail
  p.r(9, 5, 7, 18, OUT); p.r(9, 23, 3, 3, OUT); p.r(13, 23, 3, 3, OUT);
  [1.3, 1.12, 0.82, 1, 1.18, 0.7].forEach((f, i) => {
    const x = 9 + i, tail = i < 2 || i > 3, drop = i === 0 || i === 5 ? 2 : tail ? 1 : 0;
    p.r(x, 6, 1, 17, shade(c, f));
    if (tail) p.r(x, 23, 1, drop, shade(c, f * 0.85));
    p.p(x, 21 + (tail ? drop + 1 : 0), shade(GD.m, f));
  });
  p.r(9, 7, 6, 1, GD.m); p.p(10, 7, GD.l); p.p(14, 7, GD.d);
  stamp(p, 9, 10, SUNWHEEL, { d: GD.d, m: GD.m, l: GD.l, L: "#fff0c0" });
  p.r(9, 18, 6, 1, "rgba(0,0,0,0.22)");
  // the cross-arm and the spearhead
  p.r(6, 3, 10, 3, OUT); p.r(7, 4, 8, 1, GD.m); p.p(7, 4, GD.l); p.p(14, 4, GD.l);
  stamp(p, 5, 0, ["..lm..", ".llmd.", "..md.."], { l: GD.l, m: GD.m, d: GD.d });
});

const planter: PropArt = (variant, _alt, M) => M(16, 13, (p, r) => {
  const v = variant & 3;
  p.r(1, 12, 14, 1, "rgba(0,0,0,0.3)");
  // a stone trough in two blocks, with a proud rim
  p.r(1, 6, 14, 6, OUT); p.r(2, 7, 12, 4, ST.m); p.r(2, 7, 1, 4, ST.l); p.r(12, 7, 2, 4, ST.d); p.r(2, 10, 12, 1, ST.d); p.r(7, 8, 1, 3, ST.x); p.r(8, 8, 1, 2, ST.l);
  p.r(0, 5, 16, 3, OUT); p.r(1, 5, 14, 1, ST.g); p.r(1, 6, 14, 1, ST.l); p.r(12, 6, 3, 1, ST.m);
  p.p(4, 9, ST.d); p.p(10, 8, ST.l);
  // leaves heaped over the soil
  p.r(2, 4, 12, 1, "#2a1c10");
  for (let i = 0; i < 30; i++) {
    const x = 1 + ((r() * 13) | 0), y = 2 + ((r() * 3) | 0), t = x < 6 ? 2 : x < 11 ? 1 : 0;
    p.r(x, y, 2, 1, LEAF[t]); p.p(x, y, LEAF[t + 1]); p.p(x + 1, y + 1, LEAF[0]);
  }
  // blooms: petals round a heart, no two at one height
  const [petal, glint, heart] = [["#c84858", "#f0909c", "#f0d070"], ["#e0b838", "#fcec90", "#a8601c"], ["#a890d0", "#e4dcf8", "#f0d060"], ["#e07830", "#f8b870", "#7a2c14"]][v];
  for (const [x, y] of [[3, 2], [7, 1], [12, 2], [9, 3], [5, 4]]) {
    const dy = ((x + v) % 3 === 0 ? 1 : 0), by = Math.min(4, y + dy);
    p.p(x, by - 1, glint); p.p(x - 1, by, glint); p.p(x + 1, by, petal); p.p(x, by + 1, shade(petal, 0.72)); p.p(x, by, heart);
  }
  // a trail over the rim
  for (const [x, y, t] of [[3, 5, 2], [3, 6, 1], [4, 7, 2], [12, 5, 1], [12, 6, 0], [13, 7, 1], [13, 8, 0]]) p.p(x, y, LEAF[t]);
});

// ---------------------------------------------------------------------------------------------------- crates, barrels, sacks
/** 0 a nailed crate, 1 one stove in. */
const crate: PropArt = (v, _alt, M) => {
  if (v === 1)
    return M(16, 14, (p, r) => {
      p.r(1, 3, 14, 11, OUT);
      // the inside, the far boards just catching the light, packing straw left in the bottom
      p.r(2, 4, 12, 5, "#160e08"); p.r(2, 4, 12, 1, WD.d); for (const x of [5, 9]) p.r(x, 4, 1, 3, WD.o);
      for (let i = 0; i < 14; i++) p.r(3 + ((r() * 9) | 0), 6 + ((r() * 3) | 0), 2, 1, ["#9a843e", "#b8a252", "#6a5628"][(r() * 3) | 0]);
      // what is left of the front, broken to splinters
      const tops = [6, 6, 7, 8, 9, 10, 9, 10, 10, 9, 7, 6];
      tops.forEach((t, i) => {
        const x = 2 + i, c = i < 2 ? WD.l : i > 9 ? WD.d : WD.m;
        p.r(x, t, 1, 13 - t, c); p.p(x, t, WOOD_GLINT); p.p(x, t - 1, OUT);
      });
      p.r(2, 11, 12, 1, WD.o); p.r(2, 12, 12, 1, WD.l); p.r(10, 12, 4, 1, WD.m);
      p.p(3, 12, IR.h); p.p(12, 12, IR.l); p.p(3, 8, IR.h);
      // a board sprung loose across it, and the lid in pieces
      p.line(4, 12, 11, 9, WD.o); p.line(4, 11, 11, 8, WD.h); p.p(11, 7, WD.o);
      p.r(0, 0, 7, 3, OUT); p.r(1, 1, 5, 1, WOOD_GLINT); p.p(6, 2, WD.l); p.p(2, 1, IR.l);
      p.r(10, 1, 6, 3, OUT); p.r(11, 2, 4, 1, WD.l); p.p(14, 2, IR.l);
    });
  return M(14, 15, (p, r) => {
    // the front: a recessed panel of boards inside a frame, braced corner to corner
    p.r(0, 4, 14, 11, OUT);
    p.r(1, 5, 12, 9, WD.m);
    for (const y of [8, 11]) p.r(3, y, 8, 1, WD.o);
    for (let i = 0; i < 9; i++) p.p(3 + ((r() * 8) | 0), 7 + ((r() * 6) | 0), r() < 0.6 ? WD.d : WD.l);
    for (let i = 0; i < 8; i++) { const x = 3 + i, y = 12 - Math.round((i * 6) / 7); p.r(x, y - 1, 1, 1, WOOD_GLINT); p.r(x, y, 1, 1, WD.l); p.p(x, y + 1, WD.o); }
    p.r(1, 5, 12, 1, WD.h); p.r(1, 6, 12, 1, "rgba(0,0,0,0.3)");
    p.r(1, 13, 12, 1, WD.d); p.r(1, 12, 12, 1, WD.l);
    p.r(1, 5, 2, 9, WD.l); p.r(1, 5, 1, 9, WD.h); p.r(3, 7, 1, 5, WD.o);
    p.r(11, 5, 2, 9, WD.m); p.r(12, 5, 1, 9, WD.d);
    for (const [x, y] of [[1, 6], [11, 6], [1, 12], [11, 12]]) { p.p(x, y, IR.h); p.p(x + 1, y, IR.d); }
    // the lid, seen from above
    p.r(0, 0, 14, 5, OUT);
    p.r(1, 1, 12, 3, WD.l); p.r(1, 1, 12, 1, WOOD_GLINT); p.r(1, 3, 12, 1, WD.m);
    for (const x of [4, 9]) p.r(x, 1, 1, 3, WD.d);
    p.p(2, 2, IR.h); p.p(11, 2, IR.l); p.r(6, 2, 2, 1, WD.h);
  });
};

/** The tones across a barrel's belly, west to east. */
const STAVES = [WD.m, "#93704a", WOOD_GLINT, "#93704a", WD.d, "#93704a", WD.l, WD.d, WD.m, WD.d];

/** 0 a hooped barrel, 1 one burst open. */
const barrel: PropArt = (v, _alt, M) => {
  if (v === 1)
    return M(14, 12, (p) => {
      // the far staves still standing, dark inside
      p.r(2, 4, 10, 7, OUT); p.r(3, 5, 8, 5, "#160e08");
      for (const [x, t] of [[4, 2], [6, 4], [8, 1]]) { p.r(x - 1, t, 3, 6 - t, OUT); p.r(x, t + 1, 1, 5 - t, WD.m); }
      // the near ones snapped off at their several heights
      [3, 5, 6, 8, 7, 7, 4, 5].forEach((t, i) => {
        const x = 3 + i, c = [WD.l, WOOD_GLINT, "#93704a", WD.d, "#93704a", WD.l, WD.m, WD.d][i];
        p.r(x, t, 1, 11 - t, c); p.p(x, t, "#d0ac78"); p.p(x, t - 1, OUT);
      });
      p.r(3, 9, 8, 1, IR.m); p.p(4, 9, IR.h); p.p(5, 9, IR.l); p.r(9, 9, 2, 1, IR.d);
      p.r(3, 11, 8, 1, OUT);
      // a stave lying where it fell, and a hoop sprung off
      p.r(0, 9, 5, 3, OUT); p.r(1, 10, 3, 1, WOOD_GLINT); p.p(0, 10, WD.l);
      for (const [x, y, c] of [[11, 8, IR.l], [12, 7, IR.h], [13, 8, IR.m], [13, 9, IR.m], [12, 10, IR.d], [11, 11, IR.d]] as const) p.p(x, y, c);
    });
  return M(12, 15, (p) => {
    // the belly: narrow at the head and the foot, full between
    p.r(1, 2, 10, 12, OUT); p.r(0, 4, 12, 9, OUT); p.r(2, 14, 8, 1, OUT);
    STAVES.forEach((c, i) => {
      const x = 1 + i, wide = i > 0 && i < 9;
      p.r(x, wide ? 3 : 4, 1, wide ? 11 : 9, c);
    });
    for (const x of [1, 10]) p.r(x, 5, 1, 7, x === 1 ? WD.l : "#2e1e12");
    // two iron hoops, each throwing a line of shade
    for (const y of [5, 11]) {
      p.r(0, y, 12, 1, IR.m); p.p(0, y, IR.l); p.r(2, y, 2, 1, IR.h); p.r(8, y, 4, 1, IR.d);
      p.r(1, y + 1, 10, 1, "rgba(0,0,0,0.3)"); p.p(5, y, IR.h);
    }
    p.r(6, 8, 2, 2, WD.o); p.p(6, 8, WD.h);
    // the head, sunk inside its rim
    p.r(2, 0, 8, 1, OUT); p.r(1, 1, 10, 3, OUT); p.r(2, 4, 8, 1, WD.o);
    p.r(2, 1, 8, 1, WOOD_GLINT); p.r(2, 2, 8, 1, WD.l); p.r(3, 3, 6, 1, WD.h); p.p(2, 3, WD.l); p.p(9, 3, WD.m);
    p.r(3, 2, 6, 1, WD.m); p.p(5, 2, WD.d); p.p(7, 2, WD.d); p.p(3, 2, WD.l);
  });
};

const sack: PropArt = (_v, _alt, M) => M(10, 9, (p) => {
  stamp(p, 0, 0, [
    "...oo.o...",
    "...ohlo...",
    "..orRrro..",
    ".ohhllmo..",
    "ohhllmmmo.",
    "ohllmmmmdo",
    "ollmdppsdo",
    "olmmdpmddo",
    ".oooooooo.",
  ], { o: "#241a0e", h: "#bca676", l: "#9e8a5e", m: "#7e6c48", d: "#5a4a30", r: "#6a4424", R: "#a8743c", p: "#94603c", s: "#d8c494" });
});

/** The kinds drawn here, by prop kind. */
export const MARKET_ART = {
  rune_lamp, rune_sconce, marketcross, stall, wagon, noticeboard, bannerpole, planter, crate, barrel, sack,
};
