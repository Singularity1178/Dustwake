// The fittings of Westwake's six shops, retextured to match the market square (art/market.ts). Presentation only:
// sprite sizes and anchors are the old ones, and whatever glowed before glows in the same place.
import { shade, type Pen } from "../util";
import type { PropArt } from "./common";
import { BN } from "./palette";
import { OUT, WOOD, DARKWOOD, PALE, STONE, IRON, GOLD, STRAW, BRICK, FIRE, cast, post, beam, block, boards, grit, of, type Ramp } from "./townKit";

const CLOTH = ["#6a3a8a", "#2e6a8a", "#a83a34", "#c8a040", "#3a7a4a", "#d8ccb0"];
const VELVET = of("#4a2050");

function mug(p: Pen, x: number, y: number) {
  p.r(x, y, 5, 5, OUT); p.r(x + 5, y + 1, 1, 3, OUT);
  p.r(x + 1, y + 1, 3, 1, "#f8f0d8"); p.r(x + 1, y + 2, 1, 2, "#d8b880"); p.r(x + 2, y + 2, 1, 2, "#b89868"); p.r(x + 3, y + 2, 1, 2, "#8a6a40");
}
function bottle(p: Pen, x: number, foot: number, c: string) {
  const m = of(c);
  p.r(x, foot - 5, 4, 5, OUT); p.r(x + 1, foot - 7, 2, 2, OUT);
  p.r(x + 1, foot - 4, 1, 3, m.g); p.r(x + 2, foot - 4, 1, 3, m.l); p.p(x + 1, foot - 6, "#b8a888");
}
function helm(p: Pen, x: number, y: number, m: Ramp, plume?: string) {
  p.r(x + 1, y, 4, 1, OUT); p.r(x, y + 1, 6, 5, OUT);
  p.r(x + 1, y + 1, 4, 1, m.g); p.r(x + 1, y + 2, 2, 1, m.h); p.r(x + 3, y + 2, 2, 1, m.m); p.r(x + 1, y + 4, 2, 1, m.l); p.r(x + 3, y + 4, 2, 1, m.d);
  if (plume) { p.r(x + 2, y - 2, 2, 2, plume); p.p(x + 2, y - 2, shade(plume, 1.4)); }
}
function gem(p: Pen, x: number, y: number, c: string) {
  p.gp(x, y, c);
}
/** A shield, 9 x 13, with a pale or gilt device. */
function shield(p: Pen, x: number, y: number, c: string, device: (m: Ramp) => void) {
  const m = of(c);
  p.r(x, y, 9, 8, OUT); p.r(x + 1, y + 8, 7, 3, OUT); p.r(x + 3, y + 11, 3, 2, OUT);
  p.r(x + 1, y + 1, 7, 7, m.l); p.r(x + 2, y + 8, 5, 2, m.l); p.r(x + 3, y + 10, 3, 1, m.m); p.p(x + 4, y + 11, m.d);
  p.r(x + 1, y + 1, 7, 1, m.g); p.r(x + 1, y + 2, 1, 6, m.h); p.r(x + 6, y + 2, 2, 6, m.m);
  device(m);
}
/** A body on a stand, 14 wide: shoulders, a chest tapering to the waist, arms. */
function torso(p: Pen, m: Ramp) {
  p.r(1, 6, 12, 4, OUT); p.r(2, 7, 3, 2, m.g); p.r(5, 7, 4, 2, m.h); p.r(9, 7, 3, 2, m.m);
  p.r(0, 8, 4, 9, OUT); p.r(1, 9, 2, 7, m.h); p.r(10, 8, 4, 9, OUT); p.r(11, 9, 2, 7, m.m);
  p.r(3, 9, 8, 10, OUT); p.r(4, 9, 2, 9, m.h); p.r(6, 9, 2, 9, m.l); p.r(8, 9, 2, 9, m.m);
  p.r(3, 18, 8, 4, OUT); p.r(4, 18, 6, 1, m.l); p.r(4, 19, 6, 2, m.d);
}

export const TOWN_FITTING_ART: Record<string, PropArt> = {
  shoprack: (_v, _alt, M) => M(24, 22, (p) => {
    post(p, 0, 2, 4, 20, DARKWOOD); post(p, 20, 2, 4, 20, DARKWOOD);
    beam(p, 0, 3, 24, 4);
    // a mace, a spear and a sword left leaning
    post(p, 5, 2, 3, 19); p.r(4, 0, 5, 5, OUT); p.r(5, 1, 3, 3, IRON.l); p.p(5, 1, IRON.g); p.p(7, 3, IRON.d);
    post(p, 15, 3, 3, 18, PALE); p.r(14, 0, 5, 4, OUT); p.r(16, 0, 1, 3, IRON.g); p.p(15, 2, IRON.h); p.p(17, 2, IRON.m);
    p.line(9, 6, 12, 19, OUT); p.line(10, 6, 13, 19, IRON.h); p.line(11, 6, 14, 19, OUT); p.r(8, 5, 5, 2, GOLD.l); p.p(8, 5, GOLD.g);
    beam(p, 0, 14, 24, 4);
  }),

  shopstand: (v, _alt, M) => {
    if (v === 1)
      return M(18, 10, (p) => {
        beam(p, 0, 5, 16, 4);
        helm(p, 11, 0, IRON); p.r(11, 6, 7, 1, "rgba(0,0,0,0.3)");
      });
    return M(12, 22, (p) => {
      cast(p, 0, 19, 12);
      post(p, 4, 5, 4, 16); beam(p, 0, 8, 12, 4); block(p, 1, 18, 10, 4, 1, DARKWOOD);
      helm(p, 3, 0, IRON);
    });
  },

  // glass kept dark, as the street lamps' is: the lighting adds a glowing pixel to itself
  runestand: (_v, _alt, M) => M(10, 24, (p) => {
    cast(p, 0, 21, 10);
    block(p, 1, 19, 8, 5, 2, GOLD);
    post(p, 3, 9, 4, 11, GOLD);
    p.r(1, 7, 8, 3, OUT); p.r(2, 8, 6, 1, GOLD.h); p.p(2, 8, GOLD.g);
    p.r(1, 0, 8, 8, OUT);
    p.g(2, 1, 6, 6, "#183e7a"); p.g(3, 2, 4, 4, "#3472bc"); p.g(4, 2, 2, 4, "#86c4ee"); p.g(4, 3, 2, 2, "#e4f6ff");
    p.r(2, 0, 6, 1, GOLD.g);
  }),

  candlestand: (_v, _alt, M) => M(12, 26, (p) => {
    cast(p, 0, 23, 12);
    block(p, 2, 21, 8, 5, 2, IRON);
    post(p, 4, 7, 4, 15, IRON);
    p.r(0, 7, 12, 3, OUT); p.r(1, 8, 10, 1, IRON.h); p.p(1, 8, IRON.g);
    for (const [x, y] of [[1, 3], [5, 1], [10, 3]]) {
      p.r(x, y + 2, 1, 4, "#f0e8d0"); p.p(x, y + 5, "#b8ac90");
      p.gp(x, y, FIRE.mid); p.gp(x, y + 1, FIRE.hot);
    }
    p.r(6, 3, 1, 5, "#d8ccb0"); p.gp(6, 1, FIRE.mid); p.gp(6, 2, FIRE.hot);
  }),

  // 0 smith, 1 jeweller (glass top), 2 tailor, 3 armourer, 4 the Guild's desk
  counter: (v, _alt, M) => M(48, 23, (p, r) => {
    const rich = v === 1 || v === 3 || v === 4;
    cast(p, 0, 20, 48);
    p.r(0, 8, 48, 15, OUT);
    boards(p, r, 1, 10, 46, 11, 6, DARKWOOD);
    for (let x = 3; x < 44; x += 11) {
      p.r(x, 12, 9, 8, OUT); p.r(x + 1, 13, 7, 6, WOOD.m); p.r(x + 1, 13, 7, 1, WOOD.d); p.r(x + 1, 13, 1, 6, WOOD.d); p.r(x + 2, 18, 6, 1, WOOD.h);
      if (rich) { p.r(x + 3, 15, 3, 2, GOLD.l); p.p(x + 3, 15, GOLD.g); }
    }
    p.r(1, 10, 46, 1, "rgba(0,0,0,0.35)");
    p.r(0, 4, 48, 6, OUT); p.r(1, 5, 46, 1, WOOD.g); p.r(1, 6, 46, 2, WOOD.h); p.r(1, 8, 46, 1, WOOD.l);
    for (let x = 9; x < 46; x += 13) p.p(x, 7, WOOD.m);
    switch (v % 5) {
      case 0:
        beam(p, 4, 2, 10, 4, PALE); block(p, 10, 0, 6, 6, 2, IRON);
        p.r(19, 1, 7, 6, OUT); p.r(20, 2, 1, 4, IRON.h); p.r(24, 2, 1, 4, IRON.l); p.r(21, 2, 3, 1, IRON.h);
        block(p, 30, 1, 12, 6, 3, of("#d8d0b8")); p.r(33, 3, 6, 1, "#6a6458");
        break;
      case 1:
        p.r(1, 4, 46, 6, OUT); p.r(2, 5, 44, 1, "#e8f8ff"); p.r(2, 6, 44, 3, VELVET.d); p.r(2, 6, 44, 1, "#7a9ab0");
        for (const [x, c] of [[6, "#ff6080"], [13, "#60e0ff"], [20, "#ffe080"], [27, "#80ff90"], [34, "#ff80e0"], [41, "#ffffff"]] as const) { p.p(x, 7, GOLD.l); gem(p, x, 8, c); p.p(x + 1, 8, GOLD.h); }
        for (let x = 12; x < 46; x += 11) { p.r(x, 5, 1, 4, GOLD.l); p.p(x, 5, GOLD.g); }
        break;
      case 2:
        for (const [x, y, w, h, c] of [[3, 0, 15, 7, CLOTH[0]], [18, 1, 13, 6, CLOTH[1]]] as const) {
          const m = of(c);
          p.r(x, y, w, h, OUT); p.r(x + 1, y + 1, w - 2, 1, m.g); p.r(x + 1, y + 2, w - 2, h - 4, m.l); p.r(x + 1, y + h - 2, w - 2, 1, m.m); p.r(x + w - 3, y + 2, 2, h - 3, m.d);
        }
        p.r(33, 5, 11, 2, OUT); p.r(33, 5, 10, 1, GOLD.h); for (const x of [35, 38, 41]) p.p(x, 5, OUT);
        p.line(32, 0, 38, 3, IRON.h); p.line(32, 3, 38, 0, IRON.l);
        break;
      case 3:
        helm(p, 5, 0, IRON, "#a83a34");
        block(p, 17, 1, 9, 6, 2, IRON);
        p.line(29, 5, 43, 2, OUT); p.line(29, 4, 43, 1, IRON.g); p.r(28, 2, 3, 5, OUT); p.r(29, 3, 1, 3, GOLD.h);
        break;
      default:
        p.r(16, 0, 16, 7, OUT); p.r(17, 1, 7, 5, "#f0ead8"); p.r(24, 1, 7, 5, "#d8d0b8"); p.r(23, 1, 1, 5, "#8a8478");
        for (const y of [2, 4]) { p.r(18, y, 4, 1, "#6a6458"); p.r(26, y, 4, 1, "#6a6458"); }
        p.r(33, 2, 5, 5, OUT); p.r(34, 3, 3, 3, "#1a1a2a"); p.p(34, 3, "#4a4a6a"); p.line(36, 3, 40, -1, "#f0ead8");
        block(p, 6, 0, 6, 7, 2, GOLD);
        block(p, 40, 2, 7, 5, 2, of("#d0c8a8"));
    }
  }),

  bar: (_v, _alt, M) => M(80, 25, (p, r) => {
    cast(p, 0, 22, 80);
    p.r(0, 8, 80, 16, OUT);
    boards(p, r, 1, 10, 78, 12, 6);
    p.r(1, 10, 78, 1, "rgba(0,0,0,0.35)");
    for (const y of [12, 18]) { p.r(1, y, 78, 2, IRON.m); p.r(1, y, 78, 1, IRON.l); for (let x = 5; x < 78; x += 12) p.p(x, y, IRON.g); }
    p.r(2, 22, 76, 1, GOLD.l);
    p.r(0, 4, 80, 6, OUT); p.r(1, 5, 78, 1, WOOD.g); p.r(1, 6, 78, 2, WOOD.h); p.r(1, 8, 78, 1, WOOD.l);
    for (let x = 11; x < 78; x += 17) p.p(x, 7, WOOD.m);
    for (const x of [8, 15, 44, 62]) mug(p, x, 1);
    for (const x of [26, 32]) { post(p, x - 1, -2, 4, 8, DARKWOOD); p.r(x - 1, -2, 4, 2, GOLD.h); p.r(x - 2, 4, 6, 2, GOLD.l); }
    bottle(p, 51, 6, "#2e5a3a"); bottle(p, 56, 6, "#8a4a26");
    block(p, 68, 2, 9, 5, 2, of("#d8ccb0"));
  }),

  // 0 bottles and mugs, 1 folded cloth, 2 ironwork, 3 helms, 4 velvet busts and boxes
  goodshelf: (v, _alt, M) => M(32, 16, (p) => {
    for (const y of [6, 13]) { beam(p, 0, y, 32, 3); p.r(2, y + 2, 2, 1, WOOD.d); p.r(28, y + 2, 2, 1, WOOD.d); }
    for (let row = 0; row < 2; row++) for (let i = 0; i < 5; i++) {
      const x = 2 + i * 6, y = row ? 13 : 6, k = (i + row * 2) % 5;
      switch (v % 5) {
        case 0: if (k & 1) mug(p, x, y - 5); else bottle(p, x, y, ["#2e5a3a", "#8a4a26", "#2e4a6a"][k % 3]); break;
        case 1: {
          const a = of(CLOTH[k]), b = of(CLOTH[(k + 2) % 6]);
          p.r(x, y - 5, 6, 5, OUT); p.r(x + 1, y - 4, 4, 1, a.g); p.r(x + 1, y - 3, 4, 1, a.l); p.r(x + 1, y - 2, 4, 1, b.h); p.r(x + 1, y - 1, 4, 1, b.m);
          break;
        }
        case 2:
          if (k % 3 === 0) { p.r(x, y - 6, 5, 6, OUT); p.r(x + 1, y - 5, 1, 5, IRON.h); p.r(x + 3, y - 5, 1, 5, IRON.l); p.p(x + 2, y - 5, IRON.g); }
          else if (k % 3 === 1) { block(p, x, y - 5, 6, 5, 1, WOOD); p.r(x + 1, y - 5, 4, 1, IRON.g); }
          else { p.r(x, y - 6, 6, 6, OUT); p.r(x + 1, y - 5, 2, 3, IRON.g); p.r(x + 1, y - 2, 4, 1, IRON.h); p.r(x + 3, y - 1, 2, 1, IRON.m); }
          break;
        case 3: helm(p, x, y - 6, IRON, k === 0 ? "#a83a34" : undefined); break;
        default:
          if (k & 1) { block(p, x, y - 4, 6, 4, 1, VELVET); p.p(x + 2, y - 2, GOLD.g); }
          else {
            p.r(x, y - 7, 5, 7, OUT); p.r(x + 1, y - 6, 3, 6, VELVET.m); p.r(x + 1, y - 6, 3, 1, VELVET.h);
            p.p(x + 1, y - 3, GOLD.h); gem(p, x + 2, y - 2, ["#ff6080", "#60e0ff", "#80ff90"][k % 3]); p.p(x + 3, y - 3, GOLD.h);
          }
      }
    }
  }),

  displaycase: (v, _alt, M) => M(16, 23, (p) => {
    cast(p, 0, 20, 16);
    block(p, 0, 11, 16, 12, 2, WOOD);
    p.r(2, 16, 12, 1, GOLD.l); p.r(4, 18, 8, 3, OUT); p.r(5, 19, 6, 1, WOOD.m); p.p(7, 19, GOLD.g);
    p.r(0, 0, 16, 13, OUT); p.r(1, 1, 14, 11, "#34485a"); p.r(2, 2, 12, 10, "#1c2430");
    p.r(2, 9, 12, 3, VELVET.d); p.r(2, 9, 12, 1, VELVET.l);
    if (v % 3 === 0) { p.r(5, 5, 1, 3, GOLD.l); p.r(10, 5, 1, 3, GOLD.l); p.r(6, 8, 4, 1, GOLD.h); p.gp(7, 9, "#ff5070"); p.gp(8, 9, "#ff90a0"); }
    else if (v % 3 === 1) { for (const x of [4, 7, 10]) { p.r(x, 8, 2, 2, GOLD.l); p.p(x, 9, GOLD.d); p.gp(x, 7, ["#60e0ff", "#ffe080", "#80ff90"][(x - 4) / 3]); } }
    else { p.r(4, 7, 8, 2, GOLD.l); p.r(4, 8, 8, 1, GOLD.d); p.p(4, 6, GOLD.h); p.r(7, 5, 2, 2, GOLD.h); p.p(11, 6, GOLD.h); p.gp(7, 7, "#60e0ff"); p.gp(5, 7, "#ff6080"); p.gp(10, 7, "#ff6080"); }
    p.r(3, 2, 1, 6, "#b8dce8"); p.p(4, 2, "#e8f8ff"); p.p(5, 3, "#7a9ab0"); p.p(12, 10, "#7a9ab0"); p.r(1, 1, 14, 1, "#8ab0c4");
  }),

  // 0 a gown, 1 a doublet, 2 a fur-collared cloak, 3 the bare form, pinned
  mannequin: (v, _alt, M) => M(14, 28, (p) => {
    cast(p, 1, 25, 12);
    block(p, 3, 23, 8, 5, 2, DARKWOOD); post(p, 5, 16, 4, 9); post(p, 5, 0, 4, 5, PALE);
    const k = v & 3, m = of(["#6a3a8a", "#2e6a6a", "#8a2a34", "#d8ccb0"][k]);
    if (k === 0 || k === 2) {
      const y0 = k ? 5 : 11, y1 = k ? 23 : 25;
      if (!k) { p.r(2, 3, 10, 9, OUT); p.r(3, 4, 8, 2, m.h); p.r(4, 6, 2, 6, m.h); p.r(6, 6, 2, 6, m.l); p.r(8, 6, 2, 6, m.m); }
      for (let y = y0; y < y1; y++) {
        const w = (k ? 10 : 8) + Math.round((y - y0) * (k ? 0.22 : 0.45)), a = Math.max(0, 7 - (w >> 1)), b = Math.min(13, 6 + (w >> 1));
        p.p(a, y, OUT); p.p(b, y, OUT);
        for (let x = a + 1; x < b; x++) { const t = (x - a) / (b - a); p.p(x, y, (x - a) % 3 === 2 ? m.d : t < 0.3 ? m.g : t < 0.65 ? m.l : m.m); }
      }
      p.r(1, y1, 12, 1, OUT);
      if (k) { p.r(1, 2, 12, 5, OUT); p.r(2, 3, 10, 3, "#d8d0c0"); p.r(2, 3, 5, 1, "#fffaf0"); for (const x of [4, 8, 10]) p.p(x, 5, "#8a8270"); p.p(7, 7, GOLD.g); p.p(7, 8, GOLD.l); }
      else { p.r(4, 9, 6, 1, GOLD.h); p.r(2, 23, 10, 1, GOLD.l); }
    } else if (k === 1) {
      torso(p, m);
      for (let y = 10; y < 17; y += 2) p.p(7, y, GOLD.g);
      p.r(4, 17, 6, 1, "#3a2818"); p.p(7, 17, GOLD.h);
    } else {
      p.r(2, 3, 10, 15, OUT); p.r(3, 4, 8, 3, m.g); p.r(3, 7, 3, 10, m.h); p.r(6, 7, 3, 10, m.l); p.r(9, 7, 2, 10, m.m);
      for (const [x, y] of [[5, 8], [8, 11], [6, 14]]) { p.p(x, y, IRON.g); p.p(x, y + 1, IRON.d); }
      p.r(4, 10, 3, 1, m.d); p.r(6, 12, 3, 1, m.d);
    }
  }),

  clothrack: (_v, _alt, M) => M(32, 27, (p) => {
    cast(p, 0, 24, 32);
    p.r(3, 3, 26, 23, "#2a1c10");
    for (let j = 0; j < 3; j++) {
      beam(p, 2, 8 + j * 8, 28, 3, DARKWOOD);
      for (let i = 0; i < 4; i++) {
        const x = 3 + i * 6 + (j & 1), y = 2 + j * 8, m = of(CLOTH[(i + j * 2) % 6]);
        p.r(x, y, 6, 7, OUT); p.r(x + 1, y + 1, 4, 1, m.g); p.r(x + 1, y + 2, 2, 4, m.h); p.r(x + 3, y + 2, 2, 4, m.m); p.p(x + 2, y + 4, m.d); p.p(x + 3, y + 4, "#f0e8d0");
      }
    }
    post(p, 0, 0, 4, 27); post(p, 28, 0, 4, 27, DARKWOOD); beam(p, 0, 0, 32, 3);
  }),

  loom: (_v, _alt, M) => M(32, 33, (p) => {
    cast(p, 0, 30, 32);
    p.r(5, 4, 22, 17, "#241a12");
    for (let x = 6; x < 27; x += 2) p.r(x, 4, 1, 16, x % 4 === 0 ? "#f0e8d8" : "#a8a090");
    beam(p, 4, 10, 24, 3); beam(p, 4, 14, 24, 3, DARKWOOD);
    block(p, 13, 10, 8, 4, 1, PALE);
    const m = of(CLOTH[0]);
    p.r(4, 19, 24, 7, OUT); p.r(5, 20, 22, 1, m.g); p.r(5, 21, 22, 3, m.l); p.r(5, 24, 22, 1, m.m);
    for (let x = 6; x < 26; x += 3) { p.p(x, 21, GOLD.h); p.p(x + 1, 23, GOLD.l); }
    for (const [x, rm] of [[7, DARKWOOD], [18, DARKWOOD]] as const) block(p, x, 27, 7, 4, 1, rm);
    beam(p, 3, 25, 26, 4);
    post(p, 1, 1, 5, 32); post(p, 26, 1, 5, 32, DARKWOOD);
    beam(p, 0, 0, 32, 5);
  }),

  mirror: (_v, _alt, M) => M(10, 20, (p) => {
    p.r(0, 0, 10, 20, OUT);
    p.r(1, 1, 8, 18, GOLD.l); p.r(1, 1, 8, 1, GOLD.g); p.r(1, 1, 1, 18, GOLD.h); p.r(8, 2, 1, 17, GOLD.m); p.r(1, 18, 8, 1, GOLD.d);
    p.r(2, 2, 6, 16, "#7a9aae"); p.r(2, 2, 6, 6, "#9ab8c8"); p.r(2, 2, 6, 1, "#5a7888"); p.r(2, 2, 1, 16, "#5a7888");
    p.line(3, 8, 6, 3, "#e8f8ff"); p.line(3, 10, 6, 5, "#c8e0e8"); p.line(4, 15, 7, 10, "#c0dce8");
    p.r(4, 0, 2, 1, "#ffffff");
  }),

  screen: (_v, _alt, M) => M(28, 27, (p) => {
    cast(p, 0, 24, 28);
    for (const [x, y, c] of [[0, 2, "#7a2428"], [18, 2, "#6a1c20"], [9, 0, "#8e3036"]] as const) {
      const m = of(c);
      p.r(x, y, 10, 25, OUT); p.r(x + 1, y + 1, 8, 23, m.l); p.r(x + 1, y + 1, 1, 23, m.h); p.r(x + 7, y + 2, 2, 22, m.m);
      p.r(x + 1, y + 1, 8, 1, GOLD.h); p.p(x + 1, y + 1, GOLD.g); p.r(x + 1, y + 23, 8, 1, GOLD.m);
      p.line(x + 2, y + 16, x + 5, y + 6, GOLD.l); p.line(x + 5, y + 6, x + 7, y + 12, GOLD.l); p.p(x + 5, y + 5, GOLD.g);
      p.p(x + 3, y + 10, "#f0e8ff"); p.p(x + 7, y + 9, "#f0e8ff"); p.p(x + 3, y + 11, "#a898c0");
      p.r(x + 2, y + 20, 6, 1, m.d);
    }
  }),

  kegrack: (_v, _alt, M) => M(36, 27, (p) => {
    cast(p, 0, 24, 36);
    beam(p, 0, 11, 36, 4, DARKWOOD); beam(p, 0, 22, 36, 5, DARKWOOD);
    const keg = (x: number, y: number, tap: boolean) => {
      for (let j = 0; j < 11; j++) for (let i = 0; i < 11; i++) {
        const dx = i - 5, dy = j - 5, d = Math.hypot(dx, dy);
        if (d > 5.5) continue;
        const s = dx + dy;
        p.p(x + i, y + j, d > 4.6 ? OUT : d > 3.6 ? (s < -2 ? IRON.h : s > 3 ? IRON.d : IRON.m) : s < -3 ? PALE.g : s > 3 ? PALE.m : dx & 1 ? PALE.l : PALE.h);
      }
      p.p(x + 5, y + 4, OUT);
      if (tap) { p.r(x + 4, y + 7, 3, 3, OUT); p.p(x + 5, y + 7, GOLD.g); p.p(x + 5, y + 8, GOLD.l); }
    };
    keg(6, 0, false); keg(19, 0, false); keg(1, 12, true); keg(12, 12, true); keg(24, 12, true);
    post(p, 0, 3, 3, 24); post(p, 33, 3, 3, 24, DARKWOOD);
  }),

  // 0 mugs and a plate, 1 a candle (lit), 2 cards and coin, 3 bare, ringed with old stains
  roundtable: (v, _alt, M) => M(22, 19, (p) => {
    cast(p, 1, 16, 20);
    post(p, 8, 10, 6, 7, DARKWOOD); block(p, 5, 14, 12, 4, 1, DARKWOOD);
    for (let y = 1; y < 13; y++) for (let x = 0; x < 22; x++) {
      const dx = (x - 10.5) / 10.6, dy = (y - 6.5) / 5.7, d = dx * dx + dy * dy, lo = (x - 10.5) ** 2 / 112 + (y - 8.3) ** 2 / 26;
      if (d <= 1) p.p(x, y, d > 0.82 ? OUT : dx + dy < -0.6 ? WOOD.g : dx + dy > 0.55 ? WOOD.l : y === 6 || y === 9 ? WOOD.l : WOOD.h);
      else if (lo <= 1) p.p(x, y, lo > 0.8 ? OUT : WOOD.d);
    }
    const k = v & 3;
    if (k === 0) { mug(p, 4, 1); mug(p, 13, 3); p.r(8, 7, 6, 2, "#e8e0d0"); p.p(10, 7, "#8a6030"); p.r(9, 9, 4, 1, "#a8a090"); }
    else if (k === 1) {
      mug(p, 3, 3); p.r(14, 6, 4, 2, "#e8e0d0");
      p.r(9, 6, 5, 2, OUT); p.r(10, 6, 3, 1, GOLD.l); p.r(10, 2, 2, 4, "#f0e8d0"); p.p(11, 5, "#b8ac90");
      p.gp(10, 0, FIRE.mid); p.gp(10, 1, FIRE.hot); p.gp(11, 1, FIRE.mid);
    } else if (k === 2) {
      for (const [x, y, c] of [[5, 3, "#a83a34"], [9, 5, OUT]] as const) { p.r(x, y, 4, 3, "#f0ead8"); p.r(x, y + 3, 4, 1, "rgba(0,0,0,0.3)"); p.p(x + 1, y + 1, c); }
      for (const [x, y] of [[14, 6], [15, 5], [5, 8]]) { p.p(x, y, GOLD.g); p.p(x + 1, y, GOLD.l); }
    } else {
      for (const [x, y] of [[7, 4], [8, 4], [9, 4], [6, 5], [10, 5], [7, 6], [8, 6], [9, 6], [14, 7], [15, 7], [13, 8], [16, 8], [14, 9], [15, 9]]) p.p(x, y, WOOD.m);
    }
  }),

  stool: (_v, _alt, M) => M(8, 9, (p) => {
    p.r(0, 8, 8, 1, "rgba(0,0,0,0.3)");
    for (const [x, c] of [[1, WOOD.l], [5, WOOD.m]] as const) { p.r(x, 5, 2, 4, OUT); p.r(x, 5, 1, 3, c); }
    p.r(1, 1, 6, 6, OUT); p.r(0, 2, 8, 4, OUT);
    p.r(1, 2, 6, 1, WOOD.g); p.r(1, 3, 6, 1, WOOD.h); p.r(5, 3, 2, 1, WOOD.l); p.r(1, 5, 6, 1, WOOD.d);
  }),

  stairs_up: (_v, _alt, M) => M(22, 30, (p) => {
    p.r(0, 0, 22, 30, OUT); p.r(2, 0, 18, 4, "#0c0a0a");
    for (let i = 0; i < 7; i++) {
      const y = 26 - i * 4, f = 1.05 - i * 0.1;
      p.r(3, y, 16, 1, shade(WOOD.g, f)); p.r(3, y + 1, 16, 1, shade(WOOD.h, f)); p.r(3, y + 2, 16, 1, shade(WOOD.m, f)); p.r(3, y + 3, 16, 1, OUT);
      p.r(3, y + 1, 1, 2, shade(WOOD.d, f)); p.r(8, y + 1, 6, 1, shade(WOOD.g, f * 0.95));
    }
    post(p, 0, 1, 4, 29); post(p, 18, 1, 4, 29, DARKWOOD);
    block(p, 0, 24, 4, 6, 2, WOOD); block(p, 18, 24, 4, 6, 2, WOOD);
  }),

  fireplace: (_v, _alt, M) => M(44, 34, (p, r) => {
    p.r(0, 5, 44, 29, OUT);
    for (let y = 9, j = 0; y < 33; y += 5, j++) for (let x = j & 1 ? -4 : 1; x < 43; x += 9) {
      const xx = Math.max(1, x), w = Math.min(x + 8, 43) - xx, h = Math.min(4, 33 - y);
      if (w <= 0 || h <= 0) continue;
      p.r(xx, y, w, h, xx > 32 ? STONE.m : STONE.l); p.r(xx, y, w, 1, STONE.h); if (h > 2) p.r(xx, y + h - 1, w, 1, STONE.d);
    }
    grit(p, r, 1, 10, 42, 22, 50);
    block(p, 4, 0, 36, 7, 2, STONE);
    beam(p, 0, 5, 44, 5);
    p.r(6, 12, 32, 21, OUT); p.r(8, 14, 28, 18, "#0c0808"); p.r(10, 12, 24, 2, "#0c0808");
    p.r(8, 14, 2, 18, "#2a1a14"); p.r(34, 14, 2, 18, "#1c100c");
    beam(p, 11, 27, 22, 5, DARKWOOD);
    p.g(13, 23, 18, 6, FIRE.low); p.g(15, 20, 14, 8, FIRE.mid); p.g(18, 19, 8, 8, FIRE.hot);
    p.g(14, 20, 2, 3, FIRE.low); p.g(28, 19, 2, 4, FIRE.low); p.g(21, 15, 2, 4, FIRE.mid); p.g(17, 17, 2, 3, FIRE.mid); p.g(25, 16, 2, 3, FIRE.mid);
    p.gp(12, 27, FIRE.mid); p.gp(31, 28, FIRE.mid); p.gp(20, 30, FIRE.low); p.gp(26, 30, FIRE.low);
    for (const x of [10, 33]) { p.r(x, 24, 1, 8, IRON.l); p.p(x, 23, IRON.g); }
    block(p, 2, 31, 40, 3, 1, STONE);
    p.r(3, 1, 5, 5, OUT); p.r(4, 2, 3, 3, BRICK.g); bottle(p, 35, 6, "#2e5a3a"); p.r(39, 1, 4, 5, OUT); p.r(40, 2, 2, 3, GOLD.h);
  }),

  smithforge: (_v, _alt, M) => M(40, 38, (p, r) => {
    p.r(1, 13, 38, 25, OUT);
    p.r(2, 21, 36, 16, BRICK.d);
    for (let y = 21, j = 0; y < 37; y += 3, j++) for (let x = j & 1 ? 0 : 3; x < 38; x += 6) {
      const xx = Math.max(2, x), w = Math.min(x + 5, 38) - xx, c = x > 29 ? BRICK.m : r() < 0.35 ? BRICK.h : BRICK.l;
      if (w <= 0) continue;
      p.r(xx, y, w, 2, c); p.r(xx, y, w, 1, shade(c, 1.18));
    }
    p.r(2, 14, 36, 7, "#1a1210"); p.r(2, 14, 36, 1, STONE.h); p.r(2, 20, 36, 1, STONE.m);
    p.g(7, 16, 26, 4, FIRE.low); p.g(10, 16, 20, 3, FIRE.mid); p.g(15, 16, 10, 2, FIRE.hot);
    for (let i = 0; i < 12; i++) p.r(6 + ((r() * 27) | 0), 15 + ((r() * 5) | 0), 2, 1, "#1a1210");
    p.gp(9, 15, FIRE.mid); p.gp(30, 15, FIRE.mid); p.gp(20, 14, FIRE.hot);
    // the hood: riveted iron plates, lit down its west side
    for (let y = 0; y < 14; y++) {
      const w = 22 + y, a = 20 - (w >> 1);
      p.r(a, y, w, 1, OUT);
      if (y === 0 || y === 13) continue;
      p.r(a + 1, y, 5, 1, IRON.l); p.r(a + 6, y, w - 14, 1, IRON.m); p.r(a + w - 8, y, 7, 1, IRON.d);
    }
    for (const x of [15, 25]) p.r(x, 1, 1, 11, OUT);
    for (let x = 9; x < 32; x += 4) { p.p(x, 10, IRON.g); p.p(x, 11, OUT); }
    p.r(11, 1, 18, 1, IRON.h); p.r(4, 12, 32, 1, IRON.h);
    p.r(14, 26, 12, 10, OUT); p.r(15, 27, 10, 8, IRON.m); p.r(16, 28, 8, 6, "#120c0a"); p.r(15, 27, 10, 1, IRON.h);
    p.g(17, 32, 6, 2, FIRE.low); p.gp(19, 31, FIRE.mid);
    p.line(31, 15, 37, 6, IRON.h); p.line(32, 15, 38, 6, OUT); p.line(33, 15, 38, 8, IRON.l);
  }),

  bellows: (_v, _alt, M) => M(28, 26, (p) => {
    cast(p, 1, 23, 26);
    p.r(0, 16, 8, 4, OUT); p.r(1, 17, 6, 1, IRON.g); p.r(1, 18, 6, 1, IRON.m);
    for (let y = 0; y < 10; y++) {
      const w = 9 + y, a = 22 - w;
      p.r(a, 12 + y, w, 1, OUT);
      p.r(a + 1, 12 + y, w - 2, 1, y % 3 === 2 ? "#2e1c14" : y % 3 ? "#6a4630" : "#94684a");
    }
    beam(p, 5, 9, 18, 4); beam(p, 3, 20, 20, 5);
    post(p, 21, 1, 4, 25); block(p, 17, 21, 10, 5, 1, DARKWOOD);
    beam(p, 2, 2, 24, 4);
    p.r(2, 2, 7, 4, OUT); p.r(3, 3, 5, 1, "#f0e4c0"); p.r(3, 4, 5, 1, PALE.g);
    p.r(14, 6, 1, 3, IRON.h); block(p, 19, 0, 9, 7, 2, IRON);
  }),

  toolrack: (_v, _alt, M) => M(30, 16, (p) => {
    p.r(0, 4, 30, 1, "rgba(0,0,0,0.3)");
    post(p, 2, 3, 3, 10); block(p, 0, 10, 7, 5, 2, IRON);
    for (const x of [8, 10]) { p.r(x, 3, 2, 11, OUT); p.r(x, 3, 1, 10, IRON.h); }
    p.p(10, 6, IRON.g); p.r(8, 13, 4, 2, OUT); p.r(9, 13, 2, 1, IRON.h);
    post(p, 14, 3, 3, 7, PALE); block(p, 13, 8, 5, 5, 1, IRON);
    p.r(18, 3, 3, 10, OUT); p.r(19, 3, 1, 9, IRON.g); p.p(19, 12, WOOD.h);
    for (const x of [21, 25]) { p.r(x, 3, 5, 7, OUT); p.r(x + 1, 4, 1, 5, IRON.h); p.r(x + 3, 4, 1, 5, IRON.l); p.r(x + 1, 3, 3, 1, IRON.g); }
    beam(p, 0, 0, 30, 4);
  }),

  shieldwall: (_v, _alt, M) => M(30, 17, (p) => {
    for (const [a, b] of [[10, 20], [20, 10]]) { p.line(a - 1, 15, b - 1, 1, OUT); p.line(a, 15, b, 1, IRON.g); p.line(a + 1, 15, b + 1, 1, IRON.m); }
    for (const x of [8, 18]) { p.r(x, 12, 5, 3, OUT); p.r(x + 1, 13, 3, 1, GOLD.h); }
    shield(p, 1, 1, "#3a5a86", () => { p.r(5, 2, 1, 9, "#e8e0c8"); p.r(2, 6, 7, 1, "#e8e0c8"); p.r(4, 5, 3, 3, IRON.h); p.p(4, 5, IRON.g); });
    shield(p, 21, 1, "#9a2e38", () => { p.r(25, 2, 2, 10, GOLD.l); p.r(25, 2, 1, 9, GOLD.h); });
  }),

  // 0 plate, 1 mail under a tabard, 2 gilt parade armour, 3 a brigandine
  armordisplay: (v, _alt, M) => M(14, 28, (p) => {
    cast(p, 1, 25, 12);
    block(p, 3, 23, 8, 5, 2, DARKWOOD); post(p, 5, 19, 4, 6);
    const k = v & 3, m = k === 2 ? GOLD : k === 3 ? of("#6a4230") : IRON;
    torso(p, m);
    helm(p, 4, 0, m, k === 2 ? "#a83a34" : undefined);
    if (k === 1) {
      const t = of("#8a2a34");
      p.r(3, 9, 8, 13, OUT); p.r(4, 10, 2, 11, t.h); p.r(6, 10, 2, 11, t.l); p.r(8, 10, 2, 11, t.m); p.r(6, 12, 2, 4, GOLD.h);
      for (let y = 10; y < 16; y += 2) { p.p(1, y, IRON.d); p.p(12, y, IRON.d); }
    } else if (k === 3) {
      for (let y = 10; y < 18; y += 2) for (let x = 5; x < 10; x += 2) p.p(x, y, GOLD.h);
    } else {
      p.r(4, 14, 6, 1, m.d); p.r(4, 15, 6, 1, m.g); p.p(6, 11, "#ffffff");
    }
  }),

  gembench: (_v, _alt, M) => M(32, 21, (p) => {
    cast(p, 0, 18, 32);
    p.r(0, 9, 32, 12, OUT); p.r(1, 10, 30, 10, WOOD.m);
    for (const x of [2, 12, 22]) for (const y of [11, 15]) {
      p.r(x, y, 9, 5, OUT); p.r(x + 1, y + 1, 7, 3, WOOD.l); p.r(x + 1, y + 1, 7, 1, WOOD.h); p.p(x + 4, y + 2, GOLD.g);
    }
    p.r(0, 5, 32, 6, OUT); p.r(1, 6, 30, 1, WOOD.g); p.r(1, 7, 30, 2, WOOD.h); p.r(1, 9, 30, 1, WOOD.l);
    p.r(3, 3, 11, 5, OUT); p.r(4, 4, 9, 3, VELVET.m); p.r(4, 4, 9, 1, VELVET.h);
    gem(p, 6, 5, "#ff6080"); gem(p, 8, 5, "#60e0ff"); gem(p, 10, 5, "#80ff90"); gem(p, 11, 6, "#ffe080");
    p.r(14, -1, 7, 5, OUT); p.r(15, 0, 5, 3, "#b8dce8"); p.p(16, 0, "#e8f8ff"); p.r(17, 3, 1, 4, GOLD.l);
    p.r(24, 1, 1, 6, GOLD.l); p.r(21, 2, 7, 1, GOLD.h); p.r(21, 3, 1, 2, GOLD.m); p.r(27, 3, 1, 2, GOLD.m); p.r(20, 5, 3, 1, GOLD.g); p.r(26, 5, 3, 1, GOLD.g);
  }),

  trophy: (v, _alt, M) => M(18, 15, (p) => {
    p.r(5, 5, 8, 10, OUT); p.r(4, 7, 10, 6, OUT); p.r(6, 6, 6, 8, WOOD.l); p.r(5, 8, 8, 4, WOOD.l); p.r(6, 6, 6, 1, WOOD.g); p.r(10, 8, 3, 4, WOOD.m);
    if (v & 1) {
      p.line(5, 5, 1, 1, BN.m); p.line(12, 5, 16, 1, BN.m); p.line(5, 6, 1, 2, OUT); p.line(12, 6, 16, 2, OUT); p.p(1, 0, BN.l); p.p(16, 0, BN.l);
      p.r(5, 2, 8, 9, OUT); p.r(6, 3, 6, 4, BN.l); p.r(7, 7, 4, 3, BN.m); p.r(6, 3, 3, 1, "#fffaf0"); p.p(7, 5, OUT); p.p(10, 5, OUT); p.r(8, 9, 2, 1, BN.d);
    } else {
      p.r(7, 4, 4, 6, OUT); p.r(8, 5, 2, 4, BN.m); p.p(8, 5, BN.l);
      for (const s of [-1, 1]) { p.line(9 + s, 5, 9 + s * 6, 1, BN.l); p.line(9 + s, 6, 9 + s * 6, 2, BN.d); p.line(9 + s * 4, 2, 9 + s * 4, 0, BN.l); p.line(9 + s * 6, 1, 9 + s * 8, 0, BN.l); }
    }
  }),

  crownplaque: (_v, _alt, M) => M(14, 12, (p) => {
    p.r(0, 0, 14, 12, OUT); p.r(1, 1, 12, 10, WOOD.l); p.r(1, 1, 12, 1, WOOD.g); p.r(1, 1, 1, 10, WOOD.h); p.r(12, 2, 1, 9, WOOD.m); p.r(1, 10, 12, 1, WOOD.d);
    p.r(2, 3, 10, 7, OUT); p.r(3, 6, 8, 3, "#a8b0b8"); p.r(3, 6, 8, 1, "#e8f0f8"); p.p(3, 5, "#c8d0d8"); p.r(6, 4, 2, 2, "#c8d0d8"); p.p(10, 5, "#c8d0d8"); p.p(5, 7, "#4a5058"); p.p(8, 7, "#4a5058");
    for (const [x, y] of [[1, 2], [12, 2], [1, 9], [12, 9]]) p.p(x, y, IRON.g);
  }),

  cellarhatch: (_v, _alt, M) => M(30, 18, (p, r) => {
    p.r(0, 0, 30, 18, OUT);
    p.r(1, 1, 28, 16, STONE.l); p.r(1, 1, 28, 1, STONE.g); p.r(1, 16, 28, 1, STONE.d);
    p.r(2, 2, 26, 14, OUT);
    for (const x of [3, 16]) {
      boards(p, r, x, 3, 11, 12, 3);
      for (const y of [5, 12]) { p.r(x, y, 11, 1, IRON.l); p.r(x, y + 1, 11, 1, IRON.d); }
      p.r(x + 4, 3, 3, 12, "rgba(216,200,160,0.25)");
    }
    for (const x of [10, 16]) { p.r(x, 7, 4, 4, OUT); p.r(x + 1, 8, 2, 2, IRON.h); p.p(x + 1, 8, IRON.g); }
  }),

  questboard: (_v, _alt, M) => M(40, 18, (p, r) => {
    p.r(0, 0, 40, 17, OUT); p.r(1, 1, 38, 15, WOOD.l); p.r(1, 1, 38, 1, WOOD.g); p.r(1, 1, 1, 15, WOOD.h); p.r(38, 2, 1, 14, WOOD.m); p.r(1, 15, 38, 1, WOOD.d);
    p.r(2, 2, 36, 13, "#7a5c38"); p.r(2, 2, 36, 1, "rgba(0,0,0,0.4)");
    for (let i = 0; i < 60; i++) p.p(2 + ((r() * 36) | 0), 3 + ((r() * 12) | 0), r() < 0.6 ? "#5a432c" : "#9a7c50");
    for (let i = 0; i < 9; i++) {
      const x = 3 + i * 4 + ((r() * 2) | 0), y = 3 + ((r() * 5) | 0), w = 4 + ((r() * 2) | 0), h = Math.min(5 + ((r() * 3) | 0), 14 - y);
      const c = i === 7 ? "#c8b070" : ["#e8e0c8", "#d8d0b8", "#f0ead8"][i % 3];
      p.r(x + 1, y + 1, w, h, "rgba(0,0,0,0.38)");
      p.r(x, y, w, h, c); p.r(x, y + h - 1, w, 1, shade(c, 0.8));
      p.r(x + 1, y + 2, w - 2, 1, "#6a6458"); if (h > 5) p.r(x + 1, y + 4, w - 3, 1, "#6a6458");
      p.p(x + (w >> 1), y, i % 3 === 0 ? "#e04050" : IRON.g);
      if (i % 4 === 1) p.p(x + w - 1, y + h - 1, "#a83a34");
    }
    p.r(14, 0, 12, 4, OUT); p.r(15, 1, 10, 2, DARKWOOD.l); p.r(17, 1, 6, 1, GOLD.h);
  }),

  dummy: (_v, _alt, M) => M(16, 27, (p, r) => {
    cast(p, 2, 24, 12);
    post(p, 6, 16, 4, 10); block(p, 3, 22, 10, 5, 2, DARKWOOD);
    beam(p, 0, 9, 16, 4);
    p.r(0, 8, 2, 5, STRAW.h); p.r(14, 8, 2, 5, STRAW.m);
    block(p, 3, 8, 10, 12, 2, STRAW);
    for (let i = 0; i < 16; i++) p.r(4 + ((r() * 7) | 0), 10 + ((r() * 9) | 0), 2, 1, [STRAW.d, STRAW.h, STRAW.g][(r() * 3) | 0]);
    p.r(4, 14, 8, 1, "#5a4420"); p.line(5, 10, 10, 17, STRAW.o);
    p.r(5, 0, 6, 1, OUT); p.r(4, 1, 8, 8, OUT); p.r(5, 1, 6, 7, "#c8b088"); p.r(5, 1, 3, 2, "#e8d8b0"); p.r(9, 3, 2, 5, "#9a8258");
    p.p(6, 4, "#a83a34"); p.p(9, 4, "#a83a34"); p.r(7, 6, 2, 1, "#5a4420");
  }),
};
