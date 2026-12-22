// The villages' signs: the board on the road that says which way (an amber bee, a white fleece, a blue eel), and the same
// device hung by the door of the house that lets travellers in. Presentation only.
import { hash2, shade, type Pen } from "../../util";
import type { PropArt } from "../common";
import { cast, IRON, moss, OUT, post, STONE, tufts, WOOD } from "../townKit";

const FIELDS = ["#5e3a1a", "#33502e", "#1c4252"];

/** The device, in a 16 x 11 field at (x, y). */
function device(p: Pen, v: number, x: number, y: number) {
  const P = (i: number, j: number, w: number, h: number, c: string) => p.r(x + i, y + j, w, h, c);
  if (v === 0) {
    // a bee from above, head up and to the right: striped, round, two pairs of wings spread
    P(1, 1, 5, 3, "#efe6cf"); P(0, 2, 6, 1, "#efe6cf"); P(1, 1, 4, 1, "#ffffff"); P(2, 5, 4, 2, "#cfc3a4");
    P(10, 1, 5, 3, "#dccfb0"); P(10, 2, 6, 1, "#dccfb0"); P(10, 1, 4, 1, "#f6eed8"); P(10, 5, 4, 2, "#b8ac8c");
    P(6, 0, 4, 2, "#241608"); P(5, 0, 1, 1, "#e8ac38"); P(10, 0, 1, 1, "#e8ac38"); P(5, 2, 6, 7, "#241608"); P(6, 9, 4, 1, "#241608"); P(7, 10, 2, 1, "#241608");
    P(6, 2, 4, 1, "#f8d470"); P(5, 4, 6, 1, "#f0b840"); P(5, 6, 6, 1, "#e0a030"); P(6, 8, 4, 1, "#c88a24"); P(6, 2, 1, 1, "#fff0b8"); P(5, 4, 1, 1, "#ffe08a");
  } else if (v === 1) {
    // a fleece slung by its middle, as they hang in the Hall
    P(7, 0, 2, 2, "#e0c060"); P(2, 2, 12, 5, "#efe7d4"); P(3, 1, 10, 1, "#fffaf0"); P(1, 3, 2, 4, "#d8cdb4"); P(13, 3, 2, 4, "#c0b498"); P(3, 7, 3, 3, "#d8cdb4"); P(10, 7, 3, 3, "#c0b498"); P(6, 7, 4, 1, "#c0b498");
    for (const [i, j] of [[4, 3], [8, 4], [11, 3], [6, 5], [10, 6]]) { P(i, j, 2, 1, "#c4b89c"); P(i, j - 1, 1, 1, "#fffaf0"); }
  } else {
    // an eel, one long turn
    const c = ["#8cd4d0", "#5aa8ac", "#36767e"];
    for (let i = 0; i < 14; i++) { const j = 5 + Math.round(Math.sin(i * 0.62) * 3); P(1 + i, j, 1, 3, c[1]); P(1 + i, j, 1, 1, c[0]); P(1 + i, j + 2, 1, 1, c[2]); }
    P(13, 1, 3, 4, c[1]); P(13, 1, 3, 1, c[0]); P(14, 2, 1, 1, "#0c1c22"); P(1, 9, 5, 1, "#36767e"); P(8, 10, 5, 1, "#36767e");
  }
}
function board(p: Pen, v: number, x: number, y: number) {
  p.r(x, y, 22, 17, OUT); p.r(x + 1, y + 1, 20, 15, WOOD.l); p.r(x + 1, y + 1, 20, 1, WOOD.g); p.r(x + 1, y + 1, 1, 15, WOOD.h); p.r(x + 20, y + 2, 1, 14, WOOD.m); p.r(x + 1, y + 15, 20, 1, WOOD.d);
  p.r(x + 2, y + 2, 18, 13, OUT);
  for (let j = 0; j < 11; j++) for (let i = 0; i < 16; i++) p.p(x + 3 + i, y + 3 + j, shade(FIELDS[v % 3], 1.16 - j * 0.03 + (hash2(i >> 1, j, 201 + v) - 0.5) * 0.14));
  device(p, v % 3, x + 3, y + 3);
  for (const [i, j] of [[1, 1], [20, 1], [1, 15], [20, 15]]) p.p(x + i, y + j, IRON.g);
}

export const SIGN_ART: Record<string, PropArt> = {
  /** On the road: a post in a cairn, the board, a finger cut to a point under it. */
  fingerpost: (v, _alt, M) => M(30, 42, (p, r) => {
    cast(p, 7, 39, 17);
    post(p, 12, 0, 6, 38, WOOD); p.r(11, 0, 8, 3, OUT); p.r(12, 0, 6, 1, WOOD.g); p.r(12, 1, 6, 1, WOOD.m);
    board(p, v, 4, 4);
    p.r(2, 23, 25, 6, OUT); p.r(0, 25, 3, 2, OUT); p.r(3, 24, 23, 1, WOOD.g); p.r(2, 25, 24, 1, WOOD.h); p.r(1, 25, 1, 1, WOOD.h); p.r(3, 26, 23, 2, WOOD.l); p.r(25, 24, 1, 4, WOOD.d); for (const x of [6, 8, 9, 11, 19, 21, 22]) p.r(x, 25, 1, 2, WOOD.d); p.p(14, 24, IRON.g); p.p(15, 27, IRON.l);
    p.r(12, 31, 6, 2, FIELDS[v % 3]); p.r(12, 31, 6, 1, shade(FIELDS[v % 3], 1.6));
    for (const [x, y, w] of [[7, 35, 7], [15, 35, 8], [10, 33, 6], [5, 37, 6], [18, 37, 6], [11, 37, 7]] as const) { p.r(x, y, w, 4, OUT); p.r(x + 1, y + 1, w - 2, 2, STONE.l); p.r(x + 1, y + 1, w - 3, 1, STONE.h); p.p(x + w - 2, y + 2, STONE.d); }
    moss(p, r, 6, 35, 17, 5, 8); tufts(p, r, 3, 41, 24, 8);
  }, 41),
  /** By the door: the board on an iron arm. */
  tradeplate: (v, _alt, M) => M(18, 20, (p) => {
    // (no wider than the bay it hangs in: the door is on one side of it and a window on the other)
    p.r(0, 0, 18, 3, OUT); p.r(1, 1, 16, 1, IRON.l); p.r(1, 1, 6, 1, IRON.g); p.p(17, 0, IRON.h);
    for (const x of [3, 14]) { p.r(x - 1, 3, 3, 3, OUT); p.p(x, 3, IRON.g); p.p(x, 4, IRON.h); }
    p.r(0, 6, 18, 14, OUT); p.r(1, 7, 16, 12, WOOD.l); p.r(1, 7, 16, 1, WOOD.g);
    for (let j = 0; j < 11; j++) for (let i = 0; i < 16; i++) p.p(1 + i, 8 + j, shade(FIELDS[v % 3], 1.16 - j * 0.03 + (hash2(i >> 1, j, 201 + v) - 0.5) * 0.14));
    device(p, v % 3, 1, 8);
  }),
};
