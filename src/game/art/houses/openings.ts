// Windows and doors. Where they are and how big is content/town.ts's business (WIN, UPWIN, DOOR): the lit panes, the
// lamps and the signs are sprites laid over this painting at the same places. Presentation only.
import { DOOR, WIN, type Building } from "../../content/town";
import { hash2, hex, shade, type Rng } from "../../util";
import { GD, IR } from "../palette";
import type { Raster } from "../raster";
import { css, mul, OUT, PAINT, type C3 } from "./kit";
import { beamsOf, STONE } from "./walls";

const isStone = (b: Building) => b.wall === "stone" || b.wall === "rubble" || b.wall === "brick" || b.wall === "tower";
const dressed = (b: Building): C3 => (b.wall === "rubble" ? [156, 148, 130] : b.wall === "brick" ? [136, 130, 118] : hex(STONE[b.tint % STONE.length]));

/** Panes in the dark: the sky caught in the upper left of each. */
function pane(p: Raster, x: number, y: number, w: number, h: number) {
  p.r(x, y, w, h, "#131c27"); p.r(x, y, w, 1, "#1e2c3a"); p.p(x, y, "#7896ac"); p.p(x + 1, y, "#45607a"); p.p(x, y + 1, "#45607a");
  if (w > 2 && h > 2) p.p(x + w - 1, y + h - 1, "#0b1118");
}

/** A ground-floor window: its panes at cx-4..cx+3, top+1..top+7. `near`: windows close on its left / right, which leave no room for a shutter. */
export function windowAt(p: Raster, r: Rng, b: Building, cx: number, top: number, near: readonly [boolean, boolean]) {
  const x = cx - 5, stone = isStone(b), m = beamsOf(b), paint = PAINT[(b.tint + 2) % PAINT.length];
  if (stone) {
    const s = dressed(b), hi = css(mul(s, 1.36)), md = css(mul(s, 1.14)), lo = css(mul(s, 0.72));
    p.r(x - 3, top - 4, 16, WIN.h + 8, OUT);
    // dressed jambs, a lintel with its keystone, a sill that throws the rain clear
    p.r(x - 2, top - 3, 14, WIN.h + 5, md); p.r(x - 2, top - 3, 1, WIN.h + 5, hi); p.r(x + 11, top - 3, 1, WIN.h + 5, lo);
    for (const j of [2, 6]) { p.r(x - 2, top + j, 2, 1, lo); p.r(x + 10, top + j, 2, 1, lo); }
    p.r(x - 2, top - 3, 14, 1, hi); p.r(x + 1, top - 3, 1, 2, lo); p.r(x + 8, top - 3, 1, 2, lo); p.r(x + 3, top - 4, 4, 4, OUT); p.r(x + 4, top - 4, 2, 3, hi);
    p.r(x - 3, top + WIN.h, 16, 3, OUT); p.r(x - 2, top + WIN.h, 14, 1, hi); p.r(x - 2, top + WIN.h + 1, 14, 1, md);
    p.tone(x - 2, top + WIN.h + 3, 14, 2, 0.74);
  } else {
    p.r(x - 1, top - 2, 12, WIN.h + 4, OUT);
    p.r(x - 2, top - 3, 14, 2, m.l); p.r(x - 2, top - 3, 14, 1, m.g); p.r(x - 2, top - 1, 14, 1, "rgba(0,0,0,0.4)");
    p.r(x - 2, top + WIN.h, 14, 2, m.l); p.r(x - 2, top + WIN.h, 14, 1, m.g); p.r(x - 2, top + WIN.h + 2, 14, 1, OUT);
    p.tone(x - 1, top + WIN.h + 3, 12, 2, 0.8);
  }
  p.r(x, top, WIN.w, WIN.h, stone ? "#3a3f46" : m.m); p.r(x, top, WIN.w, 1, stone ? "#565d66" : m.h); p.r(x, top, 1, WIN.h, stone ? "#565d66" : m.l);
  for (const [i, j] of [[1, 1], [6, 1], [1, 5], [6, 5]]) pane(p, x + i, top + j, 3, 3);
  p.r(x + 4, top + 1, 2, 7, stone ? "#4a5058" : m.l); p.r(x + 5, top + 1, 1, 7, stone ? "#24282e" : m.d); p.r(x + 1, top + 4, 8, 1, stone ? "#4a5058" : m.l);
  // a scrap of curtain, where people live
  if (!b.sign && b.wall !== "plank" && hash2(cx, b.x, 101) < 0.7) { const c = ["#c8b890", "#a86a52", "#8a9a78"][(hash2(b.x, b.y, 102) * 3) | 0]; for (const i of [1, 8]) { p.r(x + i, top + 1, 1, 3, c); p.p(x + i, top + 3, shade(c, 0.7)); } }
  if (stone) return;
  // shutters folded back on the wall: boards, two ledges, an iron pin
  for (const right of [false, true]) {
    if (near[right ? 1 : 0]) continue;
    const sx = right ? x + 11 : x - 5;
    p.r(sx, top - 1, 4, WIN.h + 2, OUT); p.r(sx + (right ? 0 : 1), top, 3, WIN.h, paint);
    const a = sx + (right ? 0 : 1);
    p.r(a, top, 1, WIN.h, shade(paint, right ? 1.12 : 1.42)); p.r(a + 2, top, 1, WIN.h, shade(paint, 0.7)); p.r(a, top, 3, 1, shade(paint, 1.5));
    for (const j of [2, 6]) { p.r(a, top + j, 3, 1, shade(paint, 0.55)); p.p(a + (right ? 0 : 2), top + j, IR.l); }
  }
  // a box of flowers on the sills of those with time for one
  if (b.light !== "none" && !b.sign && r() < 0.62) {
    const by = top + WIN.h;
    p.r(x - 1, by, 12, 4, OUT); p.r(x, by + 1, 10, 2, "#6a4830"); p.r(x, by + 1, 10, 1, "#8c6442");
    const bloom = [["#d8586a", "#f0909a"], ["#e0c060", "#f6e29a"], ["#c8c4ec", "#f0eefc"], ["#d87a3a", "#f4ae6a"]][(r() * 4) | 0];
    for (let i = 0; i < 11; i++) { p.p(x - 1 + i, by, ["#3a5e2c", "#4e7a3a", "#628e44"][(r() * 3) | 0]); if (r() < 0.75) p.p(x - 1 + i, by - 1, r() < 0.5 ? "#4e7a3a" : "#6a9640"); if (r() < 0.42) { p.p(x - 1 + i, by - 1, bloom[0]); if (r() < 0.6) p.p(x - 1 + i, by - 2, bloom[1]); } }
    for (const i of [1, 6, 9]) if (r() < 0.7) p.r(x + i, by + 1, 1, 2, "#4e7a3a");
  }
}

/** One of the small windows under the eave: panes at cx-2..cx+1, y+1..y+5. */
export function upperWindow(p: Raster, b: Building, cx: number, y: number) {
  const stone = isStone(b), m = beamsOf(b), s = dressed(b);
  p.r(cx - 4, y - 1, 8, 9, OUT);
  p.r(cx - 3, y, 6, 7, stone ? css(mul(s, 1.2)) : m.l); p.r(cx - 3, y, 6, 1, stone ? css(mul(s, 1.42)) : m.g);
  pane(p, cx - 2, y + 1, 4, 5); p.r(cx - 2, y + 3, 4, 1, stone ? "#4a5058" : m.m);
  p.r(cx - 4, y + 7, 8, 1, stone ? css(mul(s, 1.3)) : m.g);
}

/** A door, foot at H - 2, with its frame, ironwork and step. */
export function doorAt(p: Raster, b: Building, cx: number, H: number) {
  const kind = b.door?.kind ?? "plain", d = DOOR[kind], x = cx - d.w / 2, top = H - 2 - d.h, stone = isStone(b), m = beamsOf(b);
  const c = kind === "hauler" ? "#6a4c30" : PAINT[b.tint % PAINT.length];
  // the frame: dressed stone with a voussoir head, or two posts and a heavy lintel
  if (stone) {
    const s = dressed(b), hi = css(mul(s, 1.34)), md = css(mul(s, 1.12)), lo = css(mul(s, 0.7));
    p.r(x - 4, top - 5, d.w + 8, d.h + 5, OUT); p.r(x - 3, top - 4, d.w + 6, d.h + 4, md); p.r(x - 3, top - 4, 1, d.h + 4, hi); p.r(x + d.w + 2, top - 4, 1, d.h + 4, lo);
    p.r(x - 3, top - 4, d.w + 6, 1, hi);
    for (let y = top + 1; y < H - 3; y += 5) { p.r(x - 3, y, 2, 1, lo); p.r(x + d.w + 1, y, 2, 1, lo); }
    for (let i = 3; i < d.w; i += 5) p.r(x + i, top - 3, 1, 2, lo);
    p.r(cx - 2, top - 6, 4, 6, OUT); p.r(cx - 1, top - 5, 2, 4, hi);
  } else {
    p.r(x - 4, top - 4, d.w + 8, d.h + 4, OUT); p.r(x - 3, top - 3, d.w + 6, d.h + 3, m.m); p.r(x - 3, top, 1, d.h, m.h); p.r(x + d.w + 2, top, 1, d.h, m.d);
    p.r(x - 4, top - 4, d.w + 8, 3, m.l); p.r(x - 4, top - 4, d.w + 8, 1, m.g); p.r(x - 4, top - 2, d.w + 8, 1, m.d);
  }
  p.r(x - 1, top - 1, d.w + 2, d.h + 1, OUT);
  // the leaf: upright boards, each with a lit edge and a gap, in the shade of its own frame at the top
  for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) {
    const a = i % 4, k = i >> 2;
    let f = (0.92 + hash2(k, b.x + b.y, 104) * 0.18) * (a === 0 ? 1.24 : a === 3 ? 0.62 : 1);
    if (hash2(x + i, (j + k * 3) >> 2, 105) < 0.18) f *= 0.86;
    if (j === 0) f *= 0.55; else if (j === 1) f *= 0.76; else if (j > d.h - 4) f *= 0.86;
    p.p(x + i, top + j, shade(c, f));
  }
  if (stone && kind !== "hauler") for (const [i, j] of [[0, 0], [1, 0], [0, 1], [d.w - 1, 0], [d.w - 2, 0], [d.w - 1, 1]]) p.p(x + i, top + j, OUT);
  if (kind !== "plain") p.r(cx - 1, top, 2, d.h, OUT), p.r(cx + 1, top + 1, 1, d.h - 1, shade(c, 1.3));
  const strap = (sx: number, sy: number, w: number, dir: 1 | -1) => {
    p.r(sx, sy, w, 2, IR.d); p.r(sx, sy, w, 1, IR.l); p.p(dir > 0 ? sx + w : sx - 1, sy, IR.m); p.p(sx + (dir > 0 ? 1 : w - 2), sy, "#c4ced8"); p.p(sx + (dir > 0 ? w - 2 : 1), sy, IR.h);
  };
  if (kind === "plain") {
    strap(x, top + 4, 7, 1); strap(x, top + d.h - 6, 7, 1);
    p.r(x + d.w - 4, top + 9, 3, 4, OUT); p.p(x + d.w - 3, top + 9, GD.l); p.p(x + d.w - 3, top + 10, GD.m); p.p(x + d.w - 3, top + 11, GD.d);
    if (b.light === "rune") { p.r(x + 2, top + 2, 8, 5, OUT); pane(p, x + 3, top + 3, 6, 3); p.r(x + 5, top + 3, 1, 3, "#3a3f46"); p.p(x + 6, top + 3, "#7896ac"); }
  } else if (kind === "double") {
    for (const y of [top + 4, top + d.h - 6]) { strap(x, y, 7, 1); strap(x + d.w - 7, y, 7, -1); }
    for (const hx of [cx - 5, cx + 3]) { p.r(hx, top + 10, 3, 4, OUT); p.p(hx + 1, top + 10, GD.l); p.p(hx, top + 12, GD.m); p.p(hx + 2, top + 12, GD.d); p.p(hx + 1, top + 13, GD.m); }
  } else {
    // cut for labour golems: braced leaves, ring pulls set high, kick plates scuffed bright
    for (const s of [0, 1]) {
      const lx = s ? cx + 2 : x, lw = d.w / 2 - 2;
      for (let i = 0; i < lw; i++) { const y = Math.round(s ? top + d.h - 9 - (i / lw) * (d.h - 14) : top + 5 + (i / lw) * (d.h - 14)); p.r(lx + i, y, 1, 3, shade(c, 1.12)); p.p(lx + i, y, shade(c, 1.5)); p.p(lx + i, y + 3, shade(c, 0.45)); }
      for (const y of [top + 2, top + d.h - 8]) { p.r(lx, y, lw, 3, shade(c, 1.05)); p.r(lx, y, lw, 1, shade(c, 1.45)); p.r(lx, y + 3, lw, 1, shade(c, 0.45)); for (const i of [1, lw - 2]) p.p(lx + i, y + 1, IR.h); }
      const rx = s ? cx + 4 : cx - 7; p.r(rx, top + 8, 4, 4, OUT); p.r(rx + 1, top + 8, 2, 1, "#c4ced8"); p.p(rx, top + 9, IR.h); p.p(rx + 3, top + 9, IR.l); p.r(rx + 1, top + 11, 2, 1, IR.l); p.r(rx + 1, top + 9, 2, 2, shade(c, 0.6));
    }
    p.r(x, H - 6, d.w, 4, IR.m); p.r(x, H - 6, d.w, 1, IR.h); p.r(x, H - 3, d.w, 1, IR.d); p.r(cx - 1, H - 6, 2, 4, OUT);
    for (let i = 1; i < d.w; i += 3) p.p(x + i, H - 5 + (i & 1), i & 2 ? "#c4ced8" : IR.l);
  }
  // the step, worn hollow where everyone treads; boards up from the wet where the house stands on piles
  const w = d.w + 8, sx = cx - w / 2;
  if (b.stilts) {
    for (let k = 0; k < 3; k++) { const y = H - 3 + k * 3, i = 1 - k; p.r(sx + i - 1, y, w - i * 2 + 2, 4, OUT); p.r(sx + i, y, w - i * 2, 2, "#8a7254"); p.r(sx + i, y, w - i * 2, 1, "#ae9674"); for (let q = 5; q < w - 4; q += 7) p.r(sx + i + q, y, 1, 2, "#4e3e2c"); }
    return;
  }
  p.r(sx - 1, H - 2, w + 2, 6, OUT);
  p.r(sx, H - 2, w, 3, "#968f82"); p.r(sx, H - 2, w, 1, "#b2ab9d"); p.r(sx + 4, H - 1, w - 8, 1, "#7f796d"); p.r(sx, H + 1, w, 2, "#5e5850"); p.r(sx, H + 1, w, 1, "#7a746a");
  p.r(Math.round(sx + w * 0.38), H - 2, 1, 5, "#5a544c"); p.p(sx + w - 2, H, "#7c766c"); p.p(sx + 2, H + 2, "#527636");
  if (kind === "hauler") for (const i of [6, w - 13]) { p.r(sx + i, H - 2, 7, 3, "#7c766c"); p.r(sx + i, H - 2, 7, 1, "#5e5850"); }
}
