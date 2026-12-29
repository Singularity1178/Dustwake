// What stands in the old quarry and at the ways between levels (content/props.ts: QUARRY_PROPS): ladders and shafts, the
// hole the last chamber fell in by, the quarrymen's gear, and the crystals mana has grown. Merged into DUNGEON_PROP_ART by
// art/propsDungeon.ts. Presentation only.
import type { Pen, Rng } from "../util";
import type { PropArt } from "./common";
import { OUT, OK, ST, FE, RU, MS, cast, stoneChip } from "./propsDungeonPal";
import { crystal, FULL } from "./propsSanctum";

const ROPE = { o: "#3a2f1c", d: "#5e4c2c", m: "#7c683e", l: "#9c8456", h: "#b89e6c" } as const;
const SOIL = { o: "#1a110b", d: "#2f2116", m: "#46311f", l: "#614630", h: "#7d5d3f" } as const;

/** A ladder's two rails and its rungs, from y0 down to y1; it goes up into the dark, losing its light on the way. */
function ladder(p: Pen, x: number, y0: number, y1: number, w: number, fade: number, gone: readonly number[] = []) {
  for (let y = y0; y < y1; y++) {
    const a = Math.min(1, (y - y0 + 1) / Math.max(1, fade));
    p.ctx.globalAlpha = a;
    for (const i of [0, w - 3]) { p.p(x + i - 1, y, OK.o); p.p(x + i, y, OK.l); p.p(x + i + 1, y, OK.m); p.p(x + i + 2, y, OK.o); }
    if ((y1 - y) % 6 === 4 && !gone.includes((y1 - y) / 6 | 0)) { p.r(x + 2, y, w - 5, 1, OK.h); p.r(x + 2, y + 1, w - 5, 1, OK.d); }
  }
  p.ctx.globalAlpha = 1;
}
const coil = (p: Pen, x: number, y: number) => { p.r(x, y + 1, 11, 4, ROPE.o); p.r(x + 1, y, 9, 1, ROPE.h); p.r(x + 1, y + 1, 9, 1, ROPE.m); p.r(x + 2, y + 2, 7, 1, ROPE.l); p.r(x + 1, y + 3, 9, 1, ROPE.d); p.r(x + 4, y + 2, 3, 1, ROPE.o); };
/** A squared block of the quarry's own stone. */
const block = (p: Pen, x: number, y: number, w: number, h: number, top: number) => {
  p.r(x, y, w, h, ST.o); p.r(x + 1, y + 1, w - 2, top, ST.h); p.r(x + 1, y + 1, w - 2, 1, ST.g);
  p.r(x + 1, y + 1 + top, w - 2, h - top - 2, ST.m); p.r(x + 1, y + 1 + top, 1, h - top - 2, ST.l); p.r(x + w - 2, y + 1 + top, 1, h - top - 2, ST.x); p.r(x + 1, y + h - 2, w - 2, 1, ST.d);
};
const shard = (p: Pen, r: Rng, x: number, y: number, w: number, h: number, lean: number) => crystal(p, r, x, y, w, h, lean, FULL, 0.9);

export const QUARRY_PROP_ART: Record<string, PropArt> = {
  // the foot of the shaft: the ladder up it, on a footing of cut stone, and the hoist's hook on what is left of its rope
  quarryladder: (_v, _alt, M) =>
    M(46, 74, (p) => {
      cast(p, 6, 70, 34, 3);
      block(p, 8, 62, 30, 10, 4);
      ladder(p, 16, 0, 66, 15, 34, [4]);
      p.r(31, 12, 1, 30, ROPE.d); p.r(32, 16, 1, 26, ROPE.l); p.p(31, 42, ROPE.m); p.p(33, 43, ROPE.h); p.p(30, 44, ROPE.d);
      coil(p, 32, 67); p.r(4, 68, 5, 2, FE.o); p.r(5, 67, 3, 2, FE.m); p.p(5, 67, FE.h); p.p(8, 68, RU.w);
      stoneChip(p, 1, 69, 5, 4);
    }),

  // one that somebody has dug: a hole kerbed with timber, and the head of the ladder standing out of it
  shaftdown: (_v, _alt, M) =>
    M(24, 27, (p, r) => {
      cast(p, 1, 24, 22, 3);
      p.r(1, 9, 22, 16, OK.o);
      p.r(2, 10, 20, 3, OK.l); p.r(2, 10, 20, 1, OK.s); p.r(2, 12, 20, 1, OK.d);
      p.r(2, 13, 3, 9, OK.w); p.r(2, 13, 1, 9, OK.h); p.r(19, 13, 3, 9, OK.m); p.r(21, 13, 1, 9, OK.c);
      p.r(2, 21, 20, 3, OK.w); p.r(2, 21, 20, 1, OK.h); p.r(2, 23, 20, 1, OK.d);
      p.r(5, 13, 14, 8, OUT);
      for (let x = 5; x < 19; x++) { p.p(x, 13, r() < 0.5 ? SOIL.m : SOIL.d); p.p(x, 14, r() < 0.6 ? SOIL.d : SOIL.o); }
      ladder(p, 8, 1, 20, 9, 1); p.r(9, 17, 6, 3, OUT); p.r(7, 18, 11, 3, "rgba(12,9,14,0.62)");
      for (const x of [3, 20]) { p.p(x, 11, FE.h); p.p(x, 22, FE.m); }
    }),
  shaftup: (_v, _alt, M) =>
    M(22, 52, (p) => {
      cast(p, 3, 49, 16, 3);
      ladder(p, 7, 0, 50, 10, 24);
      stoneChip(p, 1, 46, 6, 5); stoneChip(p, 16, 47, 5, 4); p.r(5, 50, 12, 1, SOIL.d);
    }),

  // where the roof of the quarry's last chamber went: a hole in the wood, its south side slumped into a way down
  sinkhole: (_v, _alt, M) =>
    M(116, 76, (p, r) => {
      const cx = 58, cy = 40, rag = Array.from({ length: 64 }, () => r());
      const edge = (a: number) => { const t = ((a / (Math.PI * 2)) * 64 + 64) % 64, i = Math.floor(t), f = t - i; return 0.9 + 0.13 * (rag[i] * (1 - f) + rag[(i + 1) % 64] * f); };
      for (let y = 0; y < 76; y++) for (let x = 0; x < 116; x++) {
        const dx = (x - cx) / 54, dy = (y - cy) / 33, d = Math.hypot(dx, dy) / edge(Math.atan2(dy, dx));
        if (d > 1) continue;
        // the lip, then what it is cut through: turf, soil with stones in it, pale rock, and the dark
        const wall = Math.max(0, (1 - d) * 33), n = r(), north = dy < 0.3 + 0.16 * (rag[(x >> 1) & 63] - 0.5) + 0.05 * n;
        // the south side has gone down in one piece: earth all the way into it
        const reach = 0.3 + 0.34 * Math.max(0, dy) + 0.13 * (rag[(y >> 1) & 63] - 0.5), out = Math.abs(dx) / reach;
        const slump = out < 1 && dy > -0.1 - 0.12 * out;
        let c: string;
        if (slump) { const k = (dy + 0.1) / 1.05; c = k > 0.72 ? (n < 0.5 ? SOIL.l : SOIL.h) : k > 0.42 ? (n < 0.6 ? SOIL.m : SOIL.l) : k > 0.2 ? (n < 0.7 ? SOIL.d : SOIL.m) : n < 0.6 ? SOIL.o : SOIL.d; if (out > 0.9) c = SOIL.o; else if (out > 0.74 && k < 0.9) c = n < 0.55 ? SOIL.d : SOIL.o; if (n > 0.97) c = ST.l; }
        else if (d > 0.965) c = SOIL.o;
        else if (north && wall < 5) c = n < 0.5 ? SOIL.h : SOIL.l;
        else if (north && wall < 11) c = n < 0.12 ? ST.l : n < 0.6 ? SOIL.m : SOIL.d;
        else if (north && wall < 19) c = (x + (y >> 2)) % 9 === 0 ? ST.c : n < 0.4 ? ST.x : ST.d;
        else if (wall < 3) c = SOIL.d;
        else c = wall < 24 && north ? "#17131b" : "#0c0a10";
        p.p(x, y, c);
      }
      // roots, and grass hanging over the edge
      for (let i = 0; i < 9; i++) { const x = 18 + i * 10 + Math.floor(r() * 5), y0 = 12 + Math.floor(Math.abs(x - cx) / 5), n = 6 + Math.floor(r() * 9); for (let k = 0; k < n; k++) p.p(x + (k > n / 2 ? (i % 2 ? 1 : -1) : 0), y0 + k, k < 2 ? MS.l : k % 3 ? "#5a4630" : "#3a2c1c"); }
      for (let i = 0; i < 40; i++) { const a = -Math.PI + (i / 40) * Math.PI, x = Math.round(cx + Math.cos(a) * 53), y = Math.round(cy + Math.sin(a) * 32); p.p(x, y, MS.h); p.p(x, y + 1, i % 2 ? MS.l : MS.m); if (i % 3 === 0) p.p(x + 1, y + 2, MS.d); }
      // stones that went down with it, and stuck
      stoneChip(p, 40, 50, 8, 6); stoneChip(p, 68, 45, 9, 7); stoneChip(p, 55, 37, 6, 5); stoneChip(p, 62, 62, 6, 5);
    }),
  // the heap under it: what was a piece of the wood, with things growing on it already
  sinkslope: (_v, _alt, M) =>
    M(84, 56, (p, r) => {
      const top = Array.from({ length: 84 }, (_, x) => { const d = Math.abs(x - 42) / 40; return Math.round(8 + 40 * Math.pow(d, 1.5) + r() * 2.4); });
      // (its foot runs out over the floor in a curve, ragged, with clods beyond it)
      const foot = Array.from({ length: 84 }, (_, x) => Math.round(43 + 11 * Math.sqrt(Math.max(0, 1 - ((x - 42) / 41) ** 2)) - r() * 2));
      for (let x = 3; x < 81; x++) p.r(x, foot[x], 1, 2, "rgba(0,0,0,0.3)");
      for (let k = 0; k < 16; k++) { const x = 4 + Math.floor(r() * 74); p.r(x, foot[x] + 1 + Math.floor(r() * 2), 2, 1, r() < 0.5 ? SOIL.m : SOIL.d); }
      for (let x = 2; x < 82; x++) for (let y = top[x]; y < foot[x]; y++) {
        const k = (y - top[x]) / 40, side = (x - 42) / 40, n = r(), lit = 1 - k * 0.8 - side * 0.35;
        let c: string = lit > 0.95 ? SOIL.h : lit > 0.7 ? (n < 0.4 ? SOIL.h : SOIL.l) : lit > 0.45 ? (n < 0.5 ? SOIL.l : SOIL.m) : n < 0.6 ? SOIL.m : SOIL.d;
        if (n > 0.975) c = ST.l;
        if (y === top[x]) c = SOIL.o; else if (y < top[x] + 3 && r() < 0.6) c = r() < 0.5 ? MS.l : MS.m;
        p.p(x, y, c);
      }
      // the way up: trodden by whatever has come and gone by it
      for (let k = 0; k < 9; k++) { const y = 50 - k * 4.4, w = 16 - k; p.r(42 - (w >> 1) + (k % 2), Math.round(y), w, 1, SOIL.h); p.r(42 - (w >> 1) + (k % 2), Math.round(y) + 1, w, 1, SOIL.d); }
      stoneChip(p, 14, 40, 10, 8); stoneChip(p, 60, 36, 11, 9); stoneChip(p, 26, 24, 7, 6); stoneChip(p, 68, 41, 7, 6); stoneChip(p, 52, 47, 6, 5);
      for (const [x, y] of [[20, 33], [33, 17], [55, 22], [66, 33], [12, 42], [48, 12]]) { p.r(x, y - 2, 1, 3, MS.h); p.r(x + 2, y - 3, 1, 4, MS.l); p.r(x + 4, y - 1, 1, 2, MS.m); }
    }),

  // a sledge blocks were dragged on: loaded, empty and split, or grown over
  blocksledge: (v, _alt, M) =>
    M(38, 28, (p, r) => {
      cast(p, 2, 24, 34, 3);
      for (const y of [16, 22]) { p.r(1, y, 36, 3, OK.o); p.r(2, y, 34, 2, OK.m); p.r(2, y, 34, 1, OK.l); p.p(1, y - 1, OK.l); p.p(0, y - 2, OK.m); }
      for (const x of [6, 17, 28]) { p.r(x, 14, 4, 11, OK.o); p.r(x + 1, 14, 2, 10, OK.w); p.r(x + 1, 14, 1, 10, OK.h); }
      if (v !== 1) {
        block(p, 5, 4, 25, 16, 6); p.r(12, 5, 2, 14, ROPE.d); p.r(12, 5, 1, 14, ROPE.h); p.r(22, 5, 2, 14, ROPE.d); p.r(22, 5, 1, 9, ROPE.h); p.p(22, 15, ROPE.h); p.p(24, 17, ROPE.l);
      } else { p.r(15, 15, 5, 12, "rgba(12,9,14,0.7)"); p.r(20, 20, 9, 2, OK.h); p.r(20, 22, 9, 1, OK.o); coil(p, 24, 12); }
      if (v === 2) { shard(p, r, 9, 9, 6, 14, -2); shard(p, r, 25, 8, 7, 17, 2); shard(p, r, 17, 7, 4, 9, 0); shard(p, r, 32, 25, 5, 11, 2); shard(p, r, 4, 25, 4, 8, -1); }
    }),
  // a block being cut out of the floor, the channels round it sunk and the wedges still in them
  cutblock: (v, _alt, M) =>
    M(34, 22, (p) => {
      p.r(0, 3, 34, 18, OUT); p.r(1, 4, 32, 1, ST.d); p.r(1, 19, 32, 1, ST.x);
      block(p, 3, 2, v ? 22 : 28, 17, 9);
      for (const x of v ? [8, 15] : [9, 17, 25]) { p.r(x, 9, 2, 4, FE.o); p.r(x, 8, 2, 3, RU.w); p.p(x, 8, RU.h); }
      if (v) { p.r(26, 6, 6, 11, ST.x); p.r(26, 6, 6, 1, ST.l); stoneChip(p, 26, 11, 7, 6); }
      p.r(4, 5, 7, 1, ST.g); p.p(20, 6, ST.l); p.p(14, 4, ST.m);
    }),
  // a post and its cap, wedged up under the roof
  pitprop: (v, _alt, M) =>
    M(18, 38, (p) => {
      cast(p, 4, 35, 11, 2);
      const lean = v ? 3 : 0;
      for (let y = 5; y < 36; y++) { const x = 7 + Math.round((lean * (36 - y)) / 31); p.p(x - 1, y, OK.o); p.p(x, y, OK.l); p.p(x + 1, y, y % 7 === 3 ? OK.d : OK.w); p.p(x + 2, y, OK.m); p.p(x + 3, y, OK.o); }
      if (v) { for (let k = 0; k < 6; k++) p.p(9 + (k % 3), 17 + k, OK.o); p.p(12, 18, OK.s); p.p(8, 21, OK.s); p.r(5, 2, 9, 4, OK.o); p.r(6, 3, 7, 1, OK.h); p.r(6, 4, 7, 1, OK.d); }
      else { p.r(1, 1, 16, 5, OK.o); p.r(2, 2, 14, 3, OK.w); p.r(2, 2, 14, 1, OK.h); p.r(2, 4, 14, 1, OK.d); p.r(6, 0, 5, 1, OK.l); }
      p.r(5, 35, 8, 1, ST.d); p.r(5, 34, 2, 1, ST.l);
    }),
  // blocks counted by the day, five strokes to a bundle, cut into the rock itself
  quarrytally: (_v, _alt, M) =>
    M(30, 16, (p) => {
      const cut = (x: number, y: number, h: number) => { p.r(x, y, 1, h, "#17131b"); p.r(x + 1, y, 1, h, "rgba(182,175,192,0.5)"); };
      for (let row = 0; row < 3; row++) for (let k = 0; k < (row === 2 ? 3 : 5); k++) {
        const x = 1 + k * 6, y = 1 + row * 5;
        const whole = !(row === 2 && k === 2);
        for (let i = 0; i < (whole ? 4 : 2); i++) cut(x + i + (i > 1 ? 0 : 0), y, 3);
        if (whole) for (let i = 0; i < 5; i++) p.p(x + i, y + 2 - Math.round(i / 2.5), "rgba(214,208,222,0.75)");
      }
    }),
  // mana that ran down through the rock and set where it stopped
  crystalspur: (v, _alt, M) =>
    M(26, 30, (p, r) => {
      cast(p, 3, 26, 20, 3);
      p.r(4, 25, 18, 4, ST.o); p.r(5, 25, 16, 2, ST.d); p.r(5, 25, 9, 1, ST.l);
      if (v === 0) { shard(p, r, 13, 27, 8, 24, 1); shard(p, r, 7, 28, 6, 15, -3); shard(p, r, 19, 28, 6, 17, 3); shard(p, r, 12, 29, 4, 8, -1); }
      else { shard(p, r, 11, 27, 6, 14, -1); shard(p, r, 17, 28, 5, 11, 3); shard(p, r, 6, 28, 4, 7, -2); }
    }),
};
