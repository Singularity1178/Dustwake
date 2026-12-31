// Things that can be built, seen from their other sides (content/facing.ts). As its front is drawn in its own file, so here
// are its back (`n`, turned away from the viewer) and its side (`e`, turned to face east); west is east in a mirror.
// What has no picture for a side here is the same from there as from the front. Presentation only.
//
// What hangs on a wall is drawn from the edge of the wall it hangs on: on the east of one its left edge is the wall; on the
// north of one it is behind the wall, and what is low on it is seen through the wall's top (view/seeThrough.ts).
import type { Side } from "../content/facing";
import { makeCanvas, makeSprite, type Pen, type Rng, type Sprite } from "../util";
import { AU, CR, FE, OK, ST, cast, ironBand } from "./propsDungeonPal";

type Draw = (p: Pen, r: Rng) => void;
/** [width, height, painter, its anchor from the left (default the middle), from the top (default the foot)] */
type View = readonly [number, number, Draw, number?, number?];
type Turn = (v: number, alt: boolean) => View;

/** Upright planks running away from the viewer: a table's or a bench's top, seen end on. */
function planksAway(p: Pen, x: number, y: number, w: number, h: number, r: Rng) {
  p.r(x, y, w, h, OK.w); p.r(x, y, w, 1, OK.h); p.r(x, y, 1, h, OK.l); p.r(x + w - 1, y + 1, 1, h - 1, OK.m); p.r(x, y + h - 1, w, 1, OK.d);
  for (let i = x + 3; i < x + w - 1; i += 4) { p.r(i, y, 1, h, OK.d); if (i + 1 < x + w - 1) p.r(i + 1, y + 1, 1, h - 2, OK.l); }
  for (let i = 0; i < (w * h) >> 5; i++) p.r(x + 1 + ((r() * (w - 2)) | 0), y + 2 + ((r() * (h - 7)) | 0), 1, 2 + ((r() * 3) | 0), r() < 0.55 ? OK.m : OK.l);
}
/** Coursed stone. */
function stones(p: Pen, x: number, y: number, w: number, h: number, step: number) {
  p.r(x, y, w, h, ST.o); p.r(x + 1, y + 1, w - 2, h - 2, ST.m); p.r(x + 1, y + 1, w - 2, 1, ST.g); p.r(x + 1, y + 2, 3, h - 3, ST.h); p.r(x + w - 4, y + 2, 3, h - 3, ST.d);
  for (let i = y + step, k = 0; i < y + h - 2; i += step, k++) { p.r(x + 1, i, w - 2, 1, ST.c); for (let j = x + 4 + (k & 1) * 4; j < x + w - 2; j += 8) p.r(j, i + 1, 1, step - 1, ST.c); }
}
/** One sharpened stake, standing at (x, y). */
function stake(p: Pen, x: number, y: number) {
  p.r(x, y + 2, 4, 14, OK.o); p.r(x + 1, y + 3, 1, 12, OK.l); p.r(x + 2, y + 3, 1, 12, OK.d);
  p.r(x + 1, y + 1, 2, 2, OK.s); p.p(x + 1, y, "#dfc494"); p.p(x + 2, y + 2, OK.h);
}

const TURNED: Record<string, Partial<Record<"n" | "e", Turn>>> = {
  chair: {
    n: () => [12, 17, (p) => {
      cast(p, 1, 15, 10, 2);
      for (const x of [1, 9]) { p.r(x, 11, 2, 6, OK.o); p.r(x, 12, 1, 4, OK.m); }
      p.r(1, 2, 10, 11, OK.o); p.r(2, 3, 8, 9, OK.m); p.r(2, 3, 8, 1, OK.h); p.r(2, 4, 1, 8, OK.l); p.r(9, 4, 1, 8, OK.d);
      p.r(4, 4, 1, 7, OK.d); p.r(7, 4, 1, 7, OK.d); p.r(2, 10, 8, 1, OK.d); p.p(3, 3, OK.c); p.p(8, 3, OK.c);
    }],
    e: () => [12, 17, (p) => {
      cast(p, 1, 15, 10, 2);
      p.r(1, 1, 3, 16, OK.o); p.r(2, 2, 1, 14, OK.l); p.p(2, 2, OK.s); // the back, edge on
      p.r(8, 10, 3, 7, OK.o); p.r(9, 11, 1, 5, OK.m);
      p.r(3, 13, 6, 1, OK.d);
      p.r(1, 8, 10, 4, OK.o); p.r(2, 9, 8, 1, OK.h); p.r(2, 10, 8, 1, OK.w);
    }],
  },
  table: {
    e: () => [14, 36, (p, r) => {
      cast(p, 1, 34, 12, 2);
      for (const x of [1, 10]) { p.r(x, 29, 3, 7, OK.o); p.r(x + 1, 30, 1, 5, x < 5 ? OK.w : OK.m); }
      p.r(0, 0, 14, 32, OK.o); p.r(1, 29, 12, 2, OK.d); p.r(1, 29, 12, 1, OK.c); p.r(1, 30, 5, 1, OK.m);
      planksAway(p, 1, 1, 12, 28, r);
    }],
  },
  workbench: {
    n: () => [32, 30, (p) => {
      cast(p, 1, 28, 30, 2);
      for (const x of [2, 27]) { p.r(x, 22, 3, 8, OK.o); p.r(x + 1, 22, 1, 7, x < 10 ? OK.l : OK.m); }
      p.r(5, 25, 22, 2, OK.o); p.r(5, 25, 22, 1, OK.d);
      // the bench's back rail, and the boards the tools hang on from behind, braced
      p.r(0, 13, 32, 11, OK.o); p.r(1, 14, 30, 9, OK.d); p.r(1, 14, 30, 1, OK.l); p.r(1, 18, 30, 1, OK.c); p.r(1, 19, 14, 1, OK.m);
      p.r(1, 1, 30, 14, OK.o); p.r(2, 2, 28, 12, OK.m); p.r(2, 2, 28, 1, OK.h);
      for (const x of [8, 15, 22]) { p.r(x, 2, 1, 12, OK.c); p.r(x + 1, 3, 1, 11, OK.w); }
      for (const x of [4, 25]) { p.r(x, 1, 3, 20, OK.o); p.r(x + 1, 2, 1, 18, OK.l); }
      p.p(5, 4, FE.h); p.p(26, 4, FE.h); p.p(5, 11, FE.h); p.p(26, 11, FE.h);
    }],
    e: () => [18, 42, (p, r) => {
      cast(p, 1, 40, 16, 2);
      for (const x of [3, 14]) { p.r(x, 34, 3, 8, OK.o); p.r(x + 1, 35, 1, 6, OK.m); }
      p.r(3, 5, 15, 32, OK.o); p.r(4, 34, 13, 2, OK.d); p.r(4, 34, 13, 1, OK.c); p.r(4, 35, 5, 1, OK.m);
      planksAway(p, 4, 6, 13, 28, r);
      // the board behind it, edge on, and the heads of what hangs there
      p.r(0, 0, 5, 36, OK.o); p.r(1, 1, 3, 34, OK.m); p.r(1, 1, 3, 1, OK.h); p.r(1, 2, 1, 33, OK.l); p.r(3, 2, 1, 33, OK.d);
      for (const y of [6, 13, 20]) { p.r(4, y, 3, 2, FE.m); p.p(4, y, FE.g); p.r(4, y + 2, 1, 5, OK.h); }
      // vise, paper, shavings
      p.r(10, 24, 7, 7, FE.o); p.r(11, 25, 5, 5, FE.m); p.r(11, 25, 5, 1, FE.g); p.r(12, 27, 3, 2, FE.c); p.r(16, 27, 2, 1, FE.h);
      p.r(9, 9, 5, 6, "#d5caa6"); p.r(9, 9, 5, 1, "#ebe2c6"); p.r(10, 11, 3, 1, "#5b503c"); p.r(10, 13, 2, 1, "#5b503c");
      p.p(8, 19, OK.s); p.p(13, 21, OK.s);
    }],
  },
  forge: {
    n: () => [32, 34, (p) => {
      cast(p, 0, 32, 32, 2);
      stones(p, 10, 0, 12, 7, 3); p.r(12, 0, 8, 1, "#0b0706");
      p.r(6, 5, 20, 6, ST.o); p.r(7, 6, 18, 4, ST.l); p.r(7, 6, 18, 1, ST.g); p.r(20, 6, 5, 4, ST.d); ironBand(p, 6, 9, 20, 3, false);
      stones(p, 1, 10, 30, 21, 5);
      // soot has come through the joints at the back
      p.r(12, 14, 9, 6, "rgba(12,8,8,0.4)"); p.r(14, 12, 5, 11, "rgba(12,8,8,0.35)");
      p.r(0, 29, 32, 3, ST.o); p.r(1, 30, 30, 1, ST.h); p.r(1, 31, 30, 1, ST.d);
    }],
    e: () => [20, 44, (p) => {
      cast(p, 0, 42, 20, 2);
      stones(p, 3, 0, 10, 9, 4); p.r(5, 0, 6, 1, "#0b0706");
      p.r(1, 7, 16, 8, ST.o); p.r(2, 8, 14, 6, ST.l); p.r(2, 8, 14, 1, ST.g); p.r(12, 9, 4, 5, ST.d); ironBand(p, 1, 13, 16, 3, false);
      stones(p, 0, 14, 18, 28, 5);
      // its mouth is on the far side of that edge: the glow of it comes round
      p.r(14, 22, 4, 13, "#0b0605"); p.r(14, 22, 1, 13, "#4a2a1e");
      p.g(15, 30, 3, 3, "#a8380a"); p.g(16, 28, 2, 3, "#dd5610"); p.gp(17, 31, "#ffd468"); p.gp(16, 32, "#ff9e2c");
      p.r(16, 24, 1, 10, FE.c); p.p(16, 26, FE.m);
      p.r(17, 38, 3, 4, ST.o); p.r(17, 39, 2, 2, ST.h);
      p.r(4, 24, 7, 8, OK.o); p.r(5, 25, 5, 6, "#4c2f1c"); p.r(5, 25, 5, 1, OK.h); p.r(5, 27, 5, 1, "#2a180d"); p.r(5, 29, 5, 1, "#2a180d"); // bellows
    }],
  },
  anvil: {
    e: () => [14, 20, (p) => {
      cast(p, 1, 18, 12, 2);
      p.r(2, 12, 10, 8, OK.o); p.r(3, 13, 8, 6, OK.m); p.r(3, 13, 2, 6, OK.h); p.r(9, 13, 2, 6, OK.d); p.r(2, 15, 10, 1, FE.m); p.p(4, 15, FE.h);
      // end on: the horn toward the far side, the heel toward the viewer
      p.r(5, 0, 4, 4, FE.o); p.r(6, 1, 2, 3, FE.h);
      p.r(3, 3, 8, 8, FE.o); p.r(4, 4, 6, 5, FE.l); p.r(4, 4, 6, 1, FE.g); p.r(4, 5, 1, 4, FE.h); p.r(9, 5, 1, 4, FE.m);
      p.r(4, 9, 6, 2, FE.d); p.r(5, 11, 4, 2, FE.o); p.r(6, 11, 2, 1, FE.c); p.p(6, 7, FE.o);
    }],
  },
  chest: {
    n: (_v, open) => [16, 14, (p) => {
      cast(p, 0, 12, 16, 2);
      p.r(0, 1, 16, 13, OK.o);
      if (open) { p.r(1, 0, 14, 7, OK.o); p.r(2, 1, 12, 5, OK.w); p.r(2, 1, 12, 1, OK.s); p.r(2, 4, 12, 1, OK.d); }
      else { p.r(1, 2, 14, 1, OK.s); p.r(1, 3, 14, 2, OK.l); p.r(1, 5, 14, 1, OK.m); }
      p.r(1, 6, 14, 1, OK.c);
      p.r(1, 7, 14, 6, OK.m); p.r(1, 7, 4, 5, OK.w); p.r(11, 7, 4, 6, OK.d); p.r(1, 10, 14, 1, OK.d); p.r(1, 12, 14, 1, OK.c);
      for (const x of [3, 12]) { p.r(x, 1, 2, 12, FE.d); p.r(x, 2, 1, 10, x < 6 ? FE.h : FE.l); p.r(x, 5, 2, 3, FE.o); p.p(x, 6, FE.g); } // its hinges
    }],
    e: (_v, open) => [13, 16, (p) => {
      cast(p, 0, 14, 13, 2);
      if (open) { p.r(0, 0, 5, 9, OK.o); p.r(1, 1, 3, 7, OK.w); p.r(1, 1, 3, 1, OK.s); p.r(4, 6, 8, 2, "#0d0805"); }
      p.r(0, open ? 7 : 4, 13, open ? 9 : 12, OK.o);
      if (!open) { p.r(1, 2, 11, 3, OK.o); p.r(2, 3, 9, 1, OK.s); p.r(1, 4, 11, 2, OK.l); p.r(1, 6, 11, 1, OK.m); }
      p.r(1, 7, 11, 1, OK.c); p.r(1, 8, 11, 7, OK.m); p.r(1, 8, 3, 6, OK.w); p.r(9, 8, 3, 7, OK.d); p.r(1, 11, 11, 1, OK.d);
      // the bands go round it, and the lock is on the edge it faces
      ironBand(p, 0, 9, 13, 2, false); ironBand(p, 0, 13, 13, 2, false);
      p.r(5, 9, 3, 3, FE.o); p.r(6, 10, 1, 1, FE.h); // a ring to carry it by
      p.r(11, 6, 2, 4, AU.o); p.r(11, 7, 2, 2, AU.m); p.p(11, 7, AU.g);
    }],
  },
  barricade: {
    e: () => [10, 28, (p) => {
      cast(p, 1, 26, 8, 2);
      stake(p, 2, 0);
      p.r(6, 5, 2, 18, OK.o); p.r(6, 6, 1, 16, OK.h);
      stake(p, 3, 5); stake(p, 2, 11);
      for (const y of [8, 14, 20]) { p.r(5, y, 3, 2, "#6b5a3c"); p.p(5, y, "#c4b082"); p.p(7, y + 1, "#9e8a60"); }
    }],
  },
  torch: {
    e: (_v, lit) => [10, 17, (p) => {
      p.r(0, 8, 2, 7, FE.o); p.r(0, 9, 1, 5, FE.m); p.p(0, 9, FE.h);
      p.r(1, 11, 4, 2, FE.o); p.p(2, 11, FE.l); p.p(3, 10, FE.l); p.r(3, 9, 3, 2, FE.o); p.p(4, 9, FE.d);
      p.r(4, 3, 3, 8, OK.o); p.r(5, 4, 1, 6, OK.h);
      p.r(3, 5, 6, 4, FE.o); p.r(4, 6, 4, 2, FE.m); p.p(4, 6, FE.h); p.p(7, 7, FE.d);
      head(p, 4, 2, lit);
    }, 0, 17],
    n: (_v, lit) => [8, 18, (p) => {
      // from behind the wall: the head and the cage over it, the shaft and its bracket low down on the far side
      p.r(3, 6, 2, 11, OK.o); p.r(3, 7, 1, 9, OK.m);
      p.r(2, 12, 4, 4, FE.o); p.r(3, 13, 2, 2, FE.d);
      p.r(1, 4, 6, 4, FE.o); p.r(2, 5, 4, 2, FE.d); p.r(2, 5, 1, 2, FE.l);
      head(p, 2, 1, lit);
    }, 4, 17],
  },
  banner: {
    e: () => [6, 18, (p) => {
      p.r(0, 1, 5, 2, FE.o); p.r(0, 1, 4, 1, AU.l); p.p(4, 1, AU.h); p.p(4, 2, AU.d);
      p.r(1, 3, 3, 12, CR.o); p.r(1, 3, 1, 12, CR.m); p.r(2, 3, 1, 12, CR.h); p.r(3, 4, 1, 10, CR.l); p.r(1, 3, 3, 1, AU.m); p.r(1, 14, 3, 1, AU.d); p.p(2, 15, AU.d);
    }, 0, 17],
    n: () => [14, 19, (p) => {
      for (let x = 2; x < 12; x++) for (let y = 3; y < 16; y++) p.p(x, y, x === 2 || x === 11 ? AU.d : y === 14 ? AU.d : (x >> 1) & 1 ? CR.d : CR.m);
      p.r(0, 1, 14, 2, FE.o); p.r(1, 1, 12, 1, AU.d); p.p(0, 1, AU.l); p.p(13, 1, AU.d); for (const x of [3, 6, 7, 10]) p.p(x, 2, AU.m);
    }, 7, 16],
  },
};
function head(p: Pen, x: number, y: number, lit: boolean) {
  if (!lit) { p.r(x, y, 4, 3, FE.o); p.r(x + 1, y, 2, 2, "#1c1614"); p.p(x + 1, y, "#3e342f"); return; }
  p.r(x, y, 4, 3, "#3a1406"); p.g(x, y, 4, 2, "#e86a1c"); p.g(x + 1, y - 1, 2, 2, "#ffb84a"); p.gp(x + 1, y, "#ffe896");
}

/** From where a wall torch hangs to where its flame burns, by the side of the wall it is on, less where one on the south burns (view/worldRenderer.ts: drawFlame). */
export const FLAME_AT: Readonly<Record<Side, readonly [number, number]>> = { s: [0, 0], e: [6, 0], w: [-6, 0], n: [0, -1] };

function mirrored(s: Sprite): Sprite {
  const flip = (from: HTMLCanvasElement) => {
    const { c, ctx } = makeCanvas(s.w, s.h), a = from.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, s.w, s.h), b = ctx.createImageData(s.w, s.h);
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) for (let k = 0; k < 4; k++) b.data[(y * s.w + s.w - 1 - x) * 4 + k] = a.data[(y * s.w + x) * 4 + k];
    ctx.putImageData(b, 0, 0);
    return c;
  };
  return { a: flip(s.a), e: flip(s.e), w: s.w, h: s.h, ax: s.w - s.ax, ay: s.ay };
}

/** The sprite of a kind (`art`: whose picture it uses) turned to `dir`. Null: from there it looks as it does from the front. */
export function turnedSprite(art: string, v: number, alt: boolean, dir: Side): Sprite | null {
  if (dir === "s") return null;
  const view = TURNED[art]?.[dir === "n" ? "n" : "e"]?.(v, alt);
  if (!view) return null;
  const [w, h, draw, ax = Math.floor(w / 2), ay = h] = view, s = makeSprite(w, h, ax, ay, art.length * 131 + v * 13 + (alt ? 7 : 0), draw);
  return dir === "w" ? mirrored(s) : s;
}
