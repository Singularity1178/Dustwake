// Prop sprites of the market town (Westwake): street light, signs, the market,
// the yards where the labour golems work, and the fittings of the six shops.
// Registered into PROP_ART by art/props.ts, after the surface and the dungeon.
//
// Two lights, kept apart on purpose. Light runes glow a steady blue-white
// (RUNE): they stand in the paved streets and hang in the shops that can pay.
// Everything else that glows is fire (FIRE). Glowing pixels are drawn with
// p.g / p.gp so they land in the emissive layer.
//
// Most kinds are drawn elsewhere and registered here: the market square in art/market.ts, the yards and street
// fittings in art/townYards.ts, the shops' insides in art/townFittings.ts.
import type { Pen } from "../util";
import { WD, IR, GD } from "./palette";
import type { PropArt } from "./common";
import { MARKET_ART } from "./market";
import { TOWN_YARD_ART, signBoard } from "./townYards";
import { TOWN_FITTING_ART } from "./townFittings";

const sh = (p: Pen, x: number, y: number, w: number, h = 3) => p.r(x, y, w, h, "rgba(0,0,0,0.32)");
/** The device painted on a hanging sign, in a 12x11 field at (ox, oy). */
function device(p: Pen, v: number, ox: number, oy: number) {
  const P = (x: number, y: number, w: number, h: number, c: string) => p.r(ox + x, oy + y, w, h, c);
  switch (v) {
    case 0: P(1, 3, 9, 2, "#1a1a1e"); P(0, 3, 2, 1, "#1a1a1e"); P(4, 5, 4, 2, "#1a1a1e"); P(3, 7, 6, 2, "#1a1a1e"); P(2, 3, 8, 1, "#5a5a66"); break;
    case 1: P(3, 1, 6, 5, GD.m); P(4, 6, 4, 2, GD.m); P(5, 8, 2, 1, GD.d); P(3, 1, 2, 4, GD.l); P(6, 3, 1, 2, "#fff0c0"); P(8, 2, 1, 4, GD.d); break;
    case 2: P(4, 2, 4, 1, "#d8f6ff"); P(3, 3, 6, 2, "#70d0f0"); P(4, 5, 4, 1, "#40a0d0"); P(5, 6, 2, 2, "#2a78b0"); P(4, 3, 1, 1, "#ffffff"); P(2, 9, 8, 1, GD.m); break;
    case 3: p.line(ox + 2, oy + 8, ox + 9, oy + 1, "#d8dce4"); P(9, 1, 1, 1, "#ffffff"); P(5, 7, 5, 1, "#b8c0d0"); P(10, 4, 1, 3, "#b8c0d0"); P(9, 3, 1, 1, "#b8c0d0"); P(4, 8, 1, 1, "#b8c0d0"); break;
    case 4:
      P(2, 3, 8, 3, GD.m); P(2, 2, 1, 1, GD.l); P(5, 1, 2, 2, GD.l); P(9, 2, 1, 1, GD.l); P(4, 4, 1, 1, "#c83040"); P(7, 4, 1, 1, "#c83040");
      P(0, 7, 12, 4, "#284a78"); for (let i = 0; i < 12; i++) P(i, 6 + (i % 4 < 2 ? 0 : 1), 1, 1, "#6aa0d8"); P(2, 8, 8, 1, "#3a6a98"); break;
    case 5:
      P(0, 0, 12, 11, "#1e2a4a"); P(5, 1, 2, 9, "#c8a84a"); P(1, 4, 10, 2, "#c8a84a"); P(5, 4, 2, 2, "#fff0c0");
      p.line(ox + 1, oy + 9, ox + 10, oy, "#e4e8ee"); P(2, 6, 3, 1, "#8a6a2a"); P(3, 7, 1, 2, "#8a6a2a"); break;
    case 6: P(2, 4, 8, 4, "#c89a58"); P(3, 3, 6, 1, "#d8b070"); P(3, 8, 6, 1, "#8a6030"); P(4, 4, 1, 2, "#8a6030"); P(6, 4, 1, 2, "#8a6030"); P(8, 4, 1, 2, "#8a6030"); break;
    case 7: P(3, 5, 6, 3, "#8a9a8a"); P(4, 8, 4, 1, "#5e6e5e"); P(3, 5, 6, 1, "#b0c0b0"); p.line(ox + 5, oy + 5, ox + 9, oy + 1, "#d8d0c0"); P(1, 2, 2, 1, "#4e8a3a"); P(2, 1, 1, 1, "#6ab050"); break;
    case 8: P(1, 3, 4, 4, GD.m); P(2, 4, 2, 2, "#3a2818"); P(5, 4, 6, 1, GD.m); P(8, 5, 1, 2, GD.d); P(10, 5, 1, 2, GD.d); P(1, 3, 4, 1, GD.l); break;
    case 9: P(4, 3, 4, 7, "#8a8a92"); P(4, 2, 1, 1, "#a8a8b0"); P(6, 2, 1, 1, "#a8a8b0"); P(7, 2, 1, 1, "#a8a8b0"); P(5, 7, 2, 3, "#1a1a1e"); P(5, 4, 1, 2, "#ffc868"); break;
    case 10: P(3, 2, 1, 7, "#b0b4bc"); P(8, 2, 1, 7, "#b0b4bc"); P(4, 1, 4, 1, "#b0b4bc"); P(3, 9, 2, 1, "#8a8e96"); P(7, 9, 2, 1, "#8a8e96"); P(3, 4, 1, 1, "#1a1a1e"); P(8, 4, 1, 1, "#1a1a1e"); break;
    case 11: P(3, 1, 6, 1, "#3a2818"); P(3, 9, 6, 1, "#3a2818"); P(2, 2, 1, 7, "#3a2818"); P(9, 2, 1, 7, "#3a2818"); P(5, 2, 2, 7, "#7a5634"); P(3, 5, 6, 1, "#7a5634"); P(5, 5, 2, 1, IR.l); break;
    default: P(2, 2, 8, 7, "#8a6a44"); P(2, 2, 8, 1, "#b08a5a"); P(2, 5, 8, 1, "#3a2818"); P(5, 2, 1, 7, "#3a2818"); P(2, 8, 8, 1, "#3a2818");
  }
}

export const TOWN_PROP_ART: Record<string, PropArt> = {
  // ---------- light runes
  rune_lamp: MARKET_ART.rune_lamp,
  rune_sconce: MARKET_ART.rune_sconce,
  // ---------- fire
  // the Aligarch colours: crimson, a gold sun-wheel, swallow-tailed
  bannerpole: MARKET_ART.bannerpole,
  // a lit window: 0 firelight, 1 rune light (ground floor, 8x7 panes); 2 and 3 the same for the small upper windows
  winglow: (v, _alt, M) => {
    const c = v & 1 ? ["#86b8ee", "#c4e2ff", "#f0f8ff"] : ["#e8963a", "#ffc868", "#ffe6a8"];
    if (v < 2) return M(8, 7, (p) => {
      p.g(0, 0, 8, 7, c[0]); p.g(1, 0, 6, 6, c[1]); p.g(1, 4, 2, 2, c[2]);
      if (!(v & 1)) { p.g(0, 0, 1, 7, "#a85a1c"); p.g(7, 0, 1, 7, "#a85a1c"); p.g(6, 5, 1, 2, "#c87428"); }
      p.r(3, 0, 2, 7, "#2a1c12"); p.r(0, 3, 8, 1, "#2a1c12");
    });
    return M(4, 5, (p) => { p.g(0, 0, 4, 5, c[0]); p.g(1, 0, 2, 2, c[1]); p.g(1, 3, 2, 1, c[1]); p.r(0, 2, 4, 1, "#2a1c12"); });
  },
  // a board on an iron arm; the shops on the bright side gild the frame
  shopsign: (v, _alt, M) => M(18, 20, (p) => {
    const rich = v === 1 || v === 2 || v === 3 || v === 5 || v === 8;
    signBoard(p, v, rich);
    device(p, v, 3, 5);
  }),
  // ---------- landmarks
  marketcross: MARKET_ART.marketcross,
  noticeboard: MARKET_ART.noticeboard,
  // ---------- streets, market, yards
  stall: MARKET_ART.stall,
  wagon: MARKET_ART.wagon,
  planter: MARKET_ART.planter,
  quench: (_v, _alt, M) => M(20, 15, (p) => {
    sh(p, 0, 13, 20, 2);
    // heavy wet iron-banded oak quench trough (shared by Artificery & Westwake smithy)
    p.r(1, 4, 18, 10, WD.o);
    // bevelled damp top rim
    p.r(2, 5, 16, 1, "#aa8458"); p.r(13, 5, 5, 1, WD.l);
    p.r(2, 6, 1, 7, WD.l); p.r(17, 6, 1, 7, WD.d);
    // dark glassy oily quench water with sky/steel reflection & ripple glint
    p.r(3, 6, 14, 3, "#12202c");
    p.r(3, 6, 14, 1, "#1c3244");
    p.r(4, 6, 6, 1, "#4c7898"); p.p(5, 6, "#88b8d6");
    p.r(10, 7, 4, 1, "#2a4a62"); p.p(6, 8, "#30546e");
    // front stave boards with water-darkened seams
    p.r(2, 9, 16, 4, WD.m); p.r(2, 9, 5, 4, WD.l); p.r(13, 9, 5, 4, WD.d);
    for (const sx of [5, 9, 13]) p.r(sx, 9, 1, 4, WD.o);
    p.r(2, 9, 16, 1, "rgba(0,0,0,0.3)");
    // twin forged iron hoops with specular glint & corner rivets
    p.r(1, 10, 18, 1, IR.m); p.r(2, 10, 4, 1, IR.h); p.r(14, 10, 4, 1, IR.d); p.p(3, 10, "#c4ced8");
    p.r(1, 12, 18, 1, IR.d); p.r(2, 12, 3, 1, IR.l); p.p(16, 12, "#1c2026");
    // crossed blacksmith tongs resting diagonally in the water
    p.line(10, 8, 16, 1, "#121418"); p.line(11, 8, 17, 0, IR.h); p.p(17, 0, "#c4ced8");
    p.line(12, 8, 18, 2, "#121418"); p.line(13, 7, 18, 2, IR.l);
    p.p(14, 4, IR.h); // rivet joint of tongs
  }),
  coalbin: (_v, _alt, M) => M(18, 14, (p, r) => {
    sh(p, 0, 12, 18, 2);
    // heaped faceted anthracite coal mound rising behind front lip
    for (let y = 1; y < 7; y++)
      for (let x = 2; x < 16; x++) {
        const dx = (x - 8.5) / (3.2 + y * 1.15);
        if (dx * dx > 1) continue;
        const h = r();
        const c = y === 1 || Math.abs(dx) > 0.85 ? "#0d0d11"
          : x < 8 && h < 0.28 ? "#4c5060"
          : h < 0.48 ? "#282a34"
          : h < 0.82 ? "#18181f" : "#101015";
        p.p(x, y, c);
      }
    // crisp specular coal-facet flecks
    for (const [cx, cy] of [[6, 3], [8, 2], [5, 5], [11, 4], [9, 5]]) p.p(cx, cy, "#646c7c");
    // coal-dusted oak shovel handle sticking out of the mound
    p.line(12, 5, 16, 0, WD.o); p.line(13, 5, 17, 0, WD.h); p.p(17, 0, "#b89262");
    // braced soot-darkened timber bunker front
    p.r(1, 5, 16, 8, WD.o);
    p.r(2, 6, 14, 1, WD.l); p.r(11, 6, 5, 1, WD.m);
    p.r(2, 7, 14, 5, WD.d); p.r(2, 7, 4, 5, WD.m);
    for (const sx of [5, 9, 13]) p.r(sx, 7, 1, 5, WD.o);
    p.r(2, 9, 14, 1, "#20150d");
    // corner iron straps & crossband
    p.r(1, 10, 16, 1, IR.d); p.r(2, 10, 4, 1, IR.l); p.p(3, 10, IR.h);
    p.r(2, 6, 1, 6, IR.m); p.r(15, 6, 1, 6, IR.d);
    // spilled coal crumbs at the foot
    p.p(3, 13, "#262830"); p.p(5, 13, "#141418"); p.p(13, 13, "#2c2e38");
  }),
  // the yards, fences, roadside stones and street fittings (art/townYards.ts), and the shops' insides (art/townFittings.ts)
  ...TOWN_YARD_ART,
  ...TOWN_FITTING_ART,
};
