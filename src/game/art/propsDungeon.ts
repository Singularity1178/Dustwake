// Dungeon prop sprites: furniture, fittings, light sources, the ritual
// workshop, armory and treasury props. Registered into PROP_ART by
// art/props.ts. Presentation only — sprite anchors and footprints preserved.
import type { PropArt } from "./common";
import { MARKET_ART } from "./market";
import { STONE_PROP_ART } from "./propsDungeonStone";
import { FURN_PROP_ART } from "./propsDungeonFurn";
import { SANCTUM_PROP_ART } from "./propsSanctum";
import { QUARRY_PROP_ART } from "./propsQuarry";
import { OK, ST, AS, FE, RU, AU, PA, TC, cast, woodTop, ironBand, stoneChip, web } from "./propsDungeonPal";

const WORKSHOP_ARMORY_ART: Record<string, PropArt> = {
  // ---------- the artificery (starting room) & shared crafting stations
  workbench: (_v, _alt, M) =>
    // Master artificer's pegged oak bench (also buildable CRAFTING BENCH). Center-left open for chisel (itemDx: -6, itemZ: 12).
    M(32, 30, (p, r) => {
      cast(p, 1, 28, 30, 2);
      // back pegged toolboard mounted behind bench
      p.r(1, 0, 30, 11, OK.o);
      p.r(2, 1, 28, 9, OK.d);
      p.r(2, 1, 28, 1, OK.l);
      for (const sx of [9, 16, 23]) p.r(sx, 2, 1, 8, OK.c);
      p.r(2, 2, 28, 1, OK.c);
      // hanging tools: hammer, iron mallet, calipers, wood saw, gouge
      p.r(5, 3, 1, 6, OK.h); p.r(3, 2, 4, 2, FE.m); p.r(3, 2, 3, 1, FE.g); // hammer
      p.r(10, 3, 1, 6, OK.l); p.r(9, 2, 3, 2, FE.l); p.p(9, 2, FE.g); // wrench/t-bar
      p.r(14, 3, 5, 5, "#100b08"); p.r(14, 3, 5, 1, FE.l); p.p(15, 5, AU.m); p.p(17, 6, FE.h); // recessed parts cubby
      p.line(21, 3, 25, 8, FE.l); p.line(22, 3, 26, 8, FE.g); p.r(21, 2, 2, 2, OK.s); // hand saw
      p.r(27, 3, 1, 5, FE.h); p.p(27, 2, AU.l); // awl
      // lower shelf stretcher & mortised legs
      p.r(5, 25, 22, 2, OK.o); p.r(5, 25, 22, 1, OK.d); p.r(7, 25, 6, 1, OK.m);
      for (const lx of [2, 27]) {
        p.r(lx, 23, 3, 7, OK.o);
        p.r(lx + 1, 23, 1, 6, lx < 10 ? OK.l : OK.m);
      }
      // thick laminated heavy oak benchtop
      p.r(0, 10, 32, 15, OK.o);
      p.r(1, 21, 30, 3, OK.d); p.r(1, 21, 30, 1, OK.c); p.r(1, 22, 14, 1, OK.m);
      p.r(10, 22, 10, 1, OK.w); p.p(14, 22, AU.l); // front drawer pull
      woodTop(p, 1, 11, 30, 10, r, true);
      // heavy forged-iron bench vise bolted on right with screw bar
      p.r(23, 12, 8, 6, FE.o);
      p.r(24, 13, 6, 4, FE.m); p.r(24, 13, 6, 1, FE.g); p.r(24, 14, 2, 2, FE.l); p.r(26, 14, 2, 2, FE.c);
      p.r(29, 15, 2, 1, FE.h); p.p(30, 14, FE.g); // vise screw handle
      // small parchment blueprint scrap, iron rivets & pale wood shavings on left
      p.r(3, 13, 6, 3, PA.h); p.p(3, 13, PA.g); p.r(4, 14, 4, 1, PA.d);
      p.r(4, 18, 3, 2, FE.d); p.p(4, 18, FE.h);
      p.p(15, 19, OK.s); p.p(17, 18, PA.h); p.p(19, 19, OK.s);
    }),

  // The smelter (kind `forge`): coursed heat-darkened masonry furnace under a riveted iron-banded hood,
  // fire rune alive on its keystone, pleated leather bellows (left), tapping spout & cold iron ingot mould (right).
  forge: (_v, _alt, M) =>
    M(32, 34, (p, r) => {
      cast(p, 0, 32, 32, 2);
      // stone chimney flue & riveted tapered hood
      p.r(10, 0, 12, 6, ST.o);
      p.r(11, 1, 10, 4, ST.m); p.r(11, 1, 3, 4, ST.h); p.r(18, 1, 3, 4, ST.d);
      p.r(12, 0, 8, 1, "#0b0706"); // dark flue throat
      p.r(6, 5, 20, 6, ST.o);
      p.r(7, 6, 18, 4, ST.l); p.r(7, 6, 18, 1, ST.g); p.r(20, 6, 5, 4, ST.d);
      ironBand(p, 6, 9, 20, 3, false); p.p(21, 9, FE.l);
      // main coursed stone smelter body
      p.r(1, 10, 30, 21, ST.o);
      p.r(2, 11, 28, 19, ST.m);
      p.r(2, 11, 28, 1, ST.g); p.r(22, 11, 8, 1, ST.l);
      p.r(2, 12, 4, 17, ST.h); p.r(25, 12, 5, 17, ST.d);
      for (const y of [16, 22, 27]) { p.r(2, y, 28, 1, ST.c); p.r(2, y + 1, 6, 1, ST.h); }
      for (const [x, y] of [[6, 12], [14, 12], [24, 12], [4, 17], [26, 17], [6, 23], [25, 23]] as const) p.r(x, y, 1, 4, ST.c);
      for (let i = 0; i < 14; i++) p.p(2 + ((r() * 28) | 0), 12 + ((r() * 16) | 0), r() < 0.55 ? ST.d : ST.l);
      // firebrick-and-soot arched furnace mouth
      p.r(9, 12, 14, 3, "#2a2024"); p.r(10, 12, 12, 1, "#3b2c2a");
      p.r(8, 15, 16, 11, "#0b0605"); p.p(8, 15, "#5c3424"); p.p(23, 15, "#3e2218");
      p.r(8, 16, 1, 10, "#4a2a1e"); p.r(23, 16, 1, 10, "#2c1812"); // baked brick cheeks
      // glowing inner coal hearth & warm fireback bounce
      p.r(10, 18, 12, 4, "#240c04");
      p.g(10, 21, 12, 2, "#6c1e06"); p.g(9, 23, 14, 2, "#a8380a");
      const embers: [number, number, string][] = [
        [10, 24, "#9e3008"], [11, 23, "#dd5610"], [12, 24, "#ff8224"], [13, 22, "#e86416"],
        [14, 24, "#ff9e2c"], [15, 23, "#ffd468"], [16, 24, "#ff8a24"], [17, 22, "#d85010"],
        [18, 24, "#f06e18"], [19, 23, "#b83c0a"], [20, 24, "#d04c0e"], [21, 24, "#742206"],
      ];
      for (const [ex, ey, ec] of embers) p.gp(ex, ey, ec);
      // heavy iron furnace grate bars (catching subtle warm bounce!)
      p.r(9, 18, 14, 1, FE.c); p.r(10, 18, 4, 1, FE.m);
      for (const gx of [11, 14, 17, 20]) { p.r(gx, 18, 1, 8, FE.c); p.p(gx, 23, "#4c2614"); p.p(gx, 19, FE.m); }
      p.r(9, 25, 14, 1, FE.m); p.r(10, 25, 4, 1, FE.h); p.p(15, 25, "#a86238");
      // carved keystone glowing fire rune
      p.r(14, 12, 4, 4, ST.d); p.p(14, 12, ST.l);
      p.gp(15, 13, "#ff9634"); p.gp(16, 13, "#ffde80"); p.gp(15, 14, "#d45814"); p.gp(16, 14, "#ff7c20");
      // pleated leather bellows & brass nozzle on left
      p.r(0, 16, 6, 10, OK.o);
      p.r(1, 17, 4, 8, "#4c2f1c"); p.r(1, 17, 4, 1, OK.h); p.r(1, 19, 4, 1, "#2a180d");
      p.r(1, 21, 4, 1, "#6a442a"); p.r(1, 23, 4, 1, "#2a180d");
      p.r(4, 21, 4, 2, FE.m); p.r(4, 21, 3, 1, AU.l); p.p(7, 21, FE.h);
      // iron tapping spout & cast ingot mould holding two cold iron bars on right
      p.r(24, 18, 6, 3, FE.o); p.r(24, 19, 5, 1, FE.h); p.r(24, 20, 5, 1, RU.m); p.r(28, 21, 1, 2, FE.d);
      p.r(23, 25, 9, 6, FE.o); p.r(24, 26, 7, 4, FE.d); p.r(24, 26, 7, 1, FE.m);
      p.r(25, 27, 2, 2, FE.h); p.p(25, 27, FE.g); p.r(28, 27, 2, 2, FE.l); p.p(28, 27, FE.h);
      // wide projecting stone hearth lip at base
      p.r(0, 29, 32, 3, ST.o); p.r(1, 30, 30, 1, ST.h); p.r(10, 30, 12, 1, "#5c4a44"); p.r(1, 31, 30, 1, ST.d);
    }),

  // Horned anvil on an iron-hooped oak stump with burnished face and smith's hammer (shared with Westwake smithy!).
  anvil: (_v, _alt, M) =>
    M(18, 16, (p) => {
      cast(p, 2, 14, 14, 2);
      // heavy cracked oak stump with double riveted iron hoops
      p.r(3, 9, 12, 7, OK.o);
      p.r(4, 10, 10, 5, OK.m); p.r(4, 10, 3, 5, OK.h); p.r(11, 10, 3, 5, OK.d);
      p.p(6, 11, OK.c); p.p(9, 13, OK.c); p.p(10, 14, OK.c); // wood checking cracks
      ironBand(p, 3, 11, 12, 2, false);
      ironBand(p, 3, 14, 12, 3, true);
      // chamfered iron anvil foot & waist
      p.r(4, 7, 10, 3, FE.o); p.r(5, 8, 8, 1, FE.m); p.r(5, 8, 3, 1, FE.l);
      p.r(5, 6, 8, 2, FE.d); p.p(6, 6, FE.m);
      // anvil heel, burnished face & tapered bick horn
      p.r(2, 2, 14, 5, FE.o);
      p.r(3, 3, 12, 1, FE.g); p.r(4, 3, 5, 1, "#dce6ee"); p.p(13, 3, FE.c); // hardy hole
      p.r(3, 4, 12, 1, FE.l); p.r(11, 4, 4, 1, FE.m);
      p.r(4, 5, 10, 1, FE.d);
      // pointed tapered horn on left
      p.r(0, 3, 3, 2, FE.o); p.r(1, 3, 2, 1, FE.h); p.p(0, 3, FE.l); p.p(1, 4, FE.d);
      // smith's hammer resting across the face
      p.r(10, 1, 7, 2, OK.o); p.r(11, 1, 5, 1, OK.s); p.p(15, 1, OK.w);
      p.r(7, 0, 4, 3, FE.o); p.r(8, 0, 2, 2, FE.h); p.p(8, 0, FE.g); p.p(9, 2, FE.d);
    }),

  cradle: (_v, _alt, M) =>
    // Iconic iron golem-assembly gantry right where the player wakes! Open center so the golem shines inside it.
    M(30, 34, (p) => {
      cast(p, 0, 32, 30, 2);
      // chamfered dressed stone anchor plinth with recessed iron foot-plates
      p.r(0, 29, 30, 5, ST.o);
      p.r(1, 30, 28, 1, ST.g); p.r(22, 30, 7, 1, ST.l);
      p.r(1, 31, 28, 2, ST.m); p.r(1, 31, 4, 2, ST.h); p.r(24, 31, 5, 2, ST.d);
      for (const bx of [1, 24]) { p.r(bx, 30, 5, 2, FE.d); p.p(bx + 1, 30, FE.h); p.p(bx + 3, 30, FE.l); }
      // riveted channel-iron gantry uprights with diagonal top knee-braces
      for (const ux of [2, 24]) {
        p.r(ux, 0, 4, 31, FE.o);
        p.r(ux + 1, 1, 1, 29, ux < 10 ? FE.h : FE.l);
        p.r(ux + 2, 1, 1, 29, ux < 10 ? FE.m : FE.d);
        for (let ry = 6; ry < 29; ry += 5) { p.p(ux + 1, ry, FE.g); p.p(ux + 2, ry, ry === 16 ? RU.w : FE.c); }
      }
      // corner gusset braces
      p.line(6, 8, 9, 5, FE.o); p.line(6, 7, 8, 5, FE.l);
      p.line(23, 8, 20, 5, FE.o); p.line(23, 7, 21, 5, FE.m);
      // heavy crossbeam with riveted top flange & pulley hoist trolley
      p.r(0, 1, 30, 5, FE.o);
      p.r(1, 2, 28, 1, FE.g); p.r(21, 2, 8, 1, FE.l);
      p.r(1, 3, 28, 1, FE.m); p.r(1, 4, 28, 1, FE.d);
      for (let rx = 3; rx < 28; rx += 4) p.p(rx, 3, rx === 19 ? RU.l : FE.h);
      // central pulley wheel housing
      p.r(12, 0, 6, 7, FE.o); p.r(13, 1, 4, 5, FE.m); p.r(13, 1, 2, 2, AU.l); p.p(14, 3, AU.h);
      // hanging articulated hoist chains & curved open golem-lifting shackles
      for (const [cx, len] of [[9, 10], [20, 7]] as const) {
        p.r(cx - 1, 5, 3, 2, FE.o); p.p(cx, 5, FE.h);
        for (let j = 0; j < len; j++) {
          p.p(cx, 7 + j, j % 2 === 0 ? FE.h : j === 5 ? RU.l : FE.m);
          if (j % 2 === 0) p.p(cx - 1, 7 + j, FE.o);
        }
        const sy = 7 + len;
        p.r(cx - 2, sy, 5, 4, FE.o);
        p.r(cx - 1, sy, 3, 1, FE.h); p.p(cx - 1, sy + 1, FE.l); p.p(cx + 1, sy + 1, FE.d);
        p.p(cx - 1, sy + 2, RU.m); p.p(cx + 1, sy + 2, FE.m);
      }
      // stray short guide hook under pulley
      p.r(14, 7, 2, 3, FE.d); p.p(14, 7, FE.h); p.p(15, 9, FE.l);
    }),

  slab: (_v, _alt, M) =>
    // Heavy stone assembly table bearing a cracked, dormant ochre-slate golem husk.
    M(38, 20, (p) => {
      cast(p, 1, 18, 36, 2);
      // thick carved stone trestle legs & lower tie-beam
      p.r(5, 16, 28, 2, ST.o); p.r(5, 16, 28, 1, ST.d);
      for (const lx of [2, 31]) {
        p.r(lx, 13, 5, 7, ST.o);
        p.r(lx + 1, 14, 2, 5, lx < 10 ? ST.l : ST.m);
        p.r(lx + 3, 14, 1, 5, ST.d);
      }
      // bevelled dressed stone operating slab with brass clamp brackets & carved runnel
      p.r(0, 4, 38, 11, ST.o);
      p.r(1, 5, 36, 7, ST.l); p.r(1, 5, 36, 1, ST.g); p.r(1, 6, 36, 1, ST.h);
      p.r(2, 10, 34, 1, ST.m); p.r(1, 12, 36, 2, ST.d); p.r(1, 12, 10, 1, ST.m);
      for (const bx of [2, 34]) { p.r(bx, 5, 2, 2, AU.m); p.p(bx, 5, AU.h); }
      // supine cracked stone-and-clay golem husk (echoes the player golem's silhouette!)
      // legs / lower casing (left)
      p.r(3, 4, 7, 7, "#201b16");
      p.r(4, 5, 5, 2, "#6c6152"); p.r(4, 5, 4, 1, "#8e816e");
      p.r(4, 8, 5, 2, "#584f43"); p.r(4, 8, 3, 1, "#726758");
      // broad bevelled torso barrel with exposed dark hollow core socket
      p.r(9, 1, 18, 11, "#201b16");
      p.r(10, 2, 16, 9, "#6a5f50");
      p.r(10, 2, 16, 2, "#928470"); p.r(11, 2, 8, 1, "#aca08a");
      p.r(10, 9, 16, 2, "#463e34");
      // brass/iron chest strap & empty core cavity
      p.r(14, 2, 2, 9, FE.d); p.p(14, 2, FE.h); p.p(14, 9, RU.m);
      p.r(18, 4, 4, 4, "#100c08"); p.r(18, 4, 4, 1, AU.m); p.p(18, 4, AU.h); p.p(21, 7, AU.d);
      // jagged fracture across torso
      p.line(12, 4, 16, 8, "#18130e"); p.line(16, 8, 15, 10, "#18130e"); p.p(13, 4, "#aca08a");
      // rounded visored golem head (right)
      p.r(26, 2, 8, 9, "#201b16");
      p.r(27, 3, 6, 7, "#6e6354"); p.r(27, 3, 5, 2, "#968874"); p.r(27, 8, 6, 2, "#463e34");
      p.r(29, 5, 1, 4, "#0d0b0a"); p.p(30, 5, FE.l); // dark visor slit
      // detached dangling arm iron rod on front lip
      p.r(12, 11, 8, 1, FE.m); p.p(13, 11, FE.h);
    }),

  parts: (_v, _alt, M) =>
    // Heap of spare sculpted golem head, curved shoulder pauldron, forearm casing, iron axle & stone chips.
    M(20, 12, (p) => {
      cast(p, 0, 10, 20, 2);
      stoneChip(p, 0, 5, 6, 5, ST);
      // iron axle rod protruding under heap
      p.r(1, 9, 10, 2, FE.o); p.r(2, 9, 8, 1, FE.l); p.p(3, 9, FE.g); p.p(7, 9, RU.w);
      // spare visored stone golem head tilted up
      p.r(5, 0, 9, 8, "#201b16");
      p.r(6, 1, 7, 6, "#6c6152"); p.r(6, 1, 6, 2, "#988a76"); p.r(6, 1, 3, 1, "#b4a690");
      p.r(11, 3, 2, 4, "#4a4238");
      p.r(7, 4, 4, 1, "#0d0a08"); p.p(10, 3, AU.m); // visor slit & brass brow rivet
      p.p(9, 2, "#201b16"); p.p(9, 5, "#201b16"); // crack
      // curved terracotta-iron pauldron & forearm shell
      p.r(12, 5, 8, 6, "#201b16");
      p.r(13, 6, 6, 4, TC.m); p.r(13, 6, 5, 1, TC.h); p.r(17, 7, 2, 3, TC.d);
      p.r(13, 8, 6, 1, FE.m); p.p(14, 8, FE.h);
    }),

  toolboard: (_v, _alt, M) => {
    const PALE = "rgba(222,212,188,0.44)";
    return M(26, 15, (p) => {
      // wall drop shadow
      p.r(1, 14, 25, 1, "rgba(0,0,0,0.34)");
      // dark aged tongue-and-groove framed oak board with iron corner plates
      p.r(0, 1, 26, 13, OK.o);
      p.r(1, 2, 24, 11, "#442f1e");
      p.r(1, 2, 24, 1, OK.h); p.r(1, 12, 24, 1, OK.c);
      p.r(1, 3, 1, 9, OK.l); p.r(24, 3, 1, 9, OK.c);
      for (const bx of [7, 13, 19]) p.r(bx, 3, 1, 9, "#312014");
      for (const [cx, cy] of [[1, 2], [24, 2], [1, 12], [24, 12]]) p.p(cx, cy, FE.l);
      // iron hanging pegs with tiny rust drip underneath
      for (const x of [4, 10, 14, 19, 23]) { p.p(x, 3, FE.g); p.p(x, 4, RU.d); }
      // pale painted outlines of the missing tools
      p.r(3, 4, 3, 2, PALE); p.r(4, 6, 1, 5, PALE);                        // hammer
      p.line(9, 4, 10, 11, PALE); p.line(11, 4, 10, 11, PALE);             // tongs
      p.r(19, 4, 1, 5, PALE); p.r(18, 8, 3, 4, PALE);                      // shovel
      p.r(21, 5, 4, 1, PALE); p.r(23, 5, 1, 7, PALE);                      // pick
      // the one cross-hatched steel file still hanging on its peg
      p.r(14, 4, 1, 6, RU.m); p.p(14, 5, FE.l); p.p(14, 7, RU.l); p.p(15, 5, "rgba(0,0,0,0.3)");
      p.r(13, 9, 3, 3, OK.o); p.r(13, 9, 2, 2, OK.l); p.p(13, 9, OK.s); p.p(14, 11, AU.m);
      // tiny rust flakes along lower ledge
      p.p(2, 11, RU.w); p.p(6, 11, RU.m); p.p(14, 12, RU.m);
    });
  },

  runetable: (_v, _alt, M) =>
    // Rune-cutter's carved slate bench: scored guide circle, iron vise holding a glowing half-cut rune tablet.
    M(30, 26, (p) => {
      cast(p, 1, 24, 28, 2);
      // sturdy carved stone legs & tie stretcher
      p.r(5, 22, 20, 2, AS.o); p.r(5, 22, 20, 1, AS.d);
      for (const lx of [2, 24]) {
        p.r(lx, 19, 4, 7, AS.o);
        p.r(lx + 1, 20, 1, 5, lx < 10 ? AS.l : AS.m);
        p.r(lx + 2, 20, 1, 5, AS.d);
      }
      // thick dark blue-violet slate slab top
      p.r(0, 8, 30, 13, AS.o);
      p.r(1, 9, 28, 9, AS.m);
      p.r(1, 9, 28, 1, AS.g); p.r(21, 9, 8, 1, AS.l);
      p.r(1, 10, 4, 7, AS.l); p.r(25, 10, 4, 7, AS.d);
      p.r(1, 18, 28, 2, AS.x); p.r(1, 18, 10, 1, AS.d);
      // incised geometric compass guide lines & stone carving dust
      p.r(3, 12, 8, 1, AS.h); p.r(3, 15, 8, 1, AS.d); p.r(6, 11, 1, 6, AS.d);
      p.p(4, 11, AS.rl); p.p(8, 16, AS.r);
      // wooden carver's mallet & steel chisel laid down on the left
      p.r(3, 10, 4, 3, OK.o); p.r(3, 10, 3, 2, OK.l); p.p(3, 10, OK.s);
      p.r(7, 11, 4, 1, OK.w); p.p(10, 11, OK.m);
      p.line(10, 13, 13, 16, FE.g); p.p(10, 13, OK.s); p.p(11, 14, OK.w);
      // heavy forged-iron screw vise clamp holding the rune stone
      p.r(12, 7, 11, 7, FE.o);
      p.r(13, 8, 9, 5, FE.d); p.r(13, 8, 9, 1, FE.h); p.r(13, 12, 9, 1, FE.m);
      p.r(22, 9, 3, 3, FE.o); p.r(22, 10, 2, 1, FE.g); // crank screw
      // standing half-cut rune tablet with live glowing violet sigil!
      p.r(14, 2, 8, 9, AS.o);
      p.r(15, 3, 6, 7, AS.d); p.r(15, 3, 6, 1, AS.g); p.r(15, 4, 1, 6, AS.l);
      const glowPts: [number, number, string][] = [
        [17, 4, "#dfc8ff"], [18, 5, "#c49eff"], [16, 6, "#9c78f0"],
        [17, 6, "#f0e4ff"], [18, 7, "#b68eff"], [17, 8, "#8e66e4"],
      ];
      for (const [gx, gy, gc] of glowPts) p.gp(gx, gy, gc);
      // stacked uncut slate blanks on the right
      p.r(23, 13, 6, 4, AS.o); p.r(24, 14, 4, 2, AS.d); p.r(24, 14, 4, 1, AS.h);
      p.r(24, 10, 5, 4, AS.o); p.r(25, 11, 3, 2, AS.m); p.r(25, 11, 3, 1, AS.g);
      // pale stone-chipping dust flecks
      p.p(9, 16, PA.g); p.p(10, 16, PA.l); p.p(12, 15, PA.h); p.p(20, 15, PA.g); p.p(15, 16, PA.l);
    }),

  clayvat: (_v, _alt, M) =>
    // Rounded coopered oak tub filled with deeply mud-cracked dried terracotta slip clay.
    M(16, 14, (p) => {
      cast(p, 1, 12, 14, 2);
      // curved barrel body
      p.r(1, 3, 14, 10, OK.o); p.r(0, 5, 16, 6, OK.o);
      const staves = [OK.w, OK.l, OK.s, OK.l, OK.d, OK.l, OK.w, OK.d, OK.m, OK.w, OK.d, OK.m, OK.d, OK.c];
      staves.forEach((c, i) => p.r(1 + i, 4, 1, 8, c));
      // two riveted iron hoops casting faint shade lines
      ironBand(p, 0, 6, 16, 3, false); p.r(1, 7, 14, 1, "rgba(0,0,0,0.3)");
      ironBand(p, 0, 10, 16, 3, true);
      // dried clay splatters on rim & staves
      p.p(5, 5, TC.l); p.p(10, 8, TC.m); p.p(6, 9, TC.h);
      // sunken circular clay cake seen from above, deeply cracked dry
      p.r(2, 0, 12, 5, OK.o); p.r(1, 1, 14, 3, OK.o);
      p.r(2, 1, 12, 3, OK.h); p.r(2, 1, 12, 1, OK.s);
      p.r(3, 1, 10, 3, TC.m); p.r(3, 1, 5, 2, TC.l); p.r(4, 1, 2, 1, TC.h); p.r(10, 2, 3, 2, TC.s);
      for (const [cx, cy] of [[5, 2], [6, 1], [6, 3], [8, 2], [9, 1], [10, 2], [11, 3], [4, 3]] as const) p.p(cx, cy, TC.o);
    }),

  husk: (_v, _alt, M) =>
    // Unfinished worker golem clay body on its wooden casting stand, split down the front from drying too fast.
    M(14, 25, (p) => {
      cast(p, 1, 23, 12, 2);
      // heavy wooden casting stand plinth
      p.r(0, 20, 14, 4, OK.o);
      p.r(1, 21, 12, 1, OK.h); p.r(9, 21, 4, 1, OK.m);
      p.r(1, 22, 12, 1, OK.d);
      // vertical iron plumb/armature rod rising out of neck
      p.r(6, 0, 2, 6, FE.o); p.r(6, 0, 1, 5, FE.l);
      p.r(4, 0, 6, 1, FE.m); p.p(4, 0, FE.h);
      // clay stump legs
      for (const lx of [3, 8]) {
        p.r(lx, 17, 3, 5, TC.o);
        p.r(lx + 1, 17, 1, 4, lx < 6 ? TC.l : TC.m);
        p.p(lx + 1, 17, TC.h);
      }
      // kiln-clay barrel torso (matching worker golem proportions!)
      p.r(1, 7, 12, 11, TC.o);
      p.r(2, 8, 10, 9, TC.m);
      p.r(2, 8, 3, 8, TC.l); p.r(2, 8, 2, 4, TC.h);
      p.r(9, 8, 3, 9, TC.s); p.r(11, 9, 1, 8, TC.d);
      // empty shoulder sockets
      p.r(1, 9, 1, 3, TC.o); p.r(12, 9, 1, 3, TC.o);
      // forged iron neck ring & waist hoop
      p.r(4, 5, 6, 3, FE.o); p.r(5, 6, 4, 1, FE.h); p.p(8, 6, FE.m); p.p(5, 5, FE.g);
      ironBand(p, 1, 14, 12, 3, true);
      // recessed dark empty core hatch
      p.r(5, 9, 4, 4, TC.o); p.r(6, 10, 2, 2, "#0c0705"); p.p(5, 9, AU.m); p.p(8, 9, AU.d);
      // deep jagged shrinkage crack splitting down the torso
      p.line(9, 8, 7, 13, TC.o); p.line(7, 14, 6, 17, TC.o);
      p.p(8, 8, TC.h); p.p(8, 15, TC.h);
    }),

  // ---------- the armory
  weaponrack: (v, _alt, M) =>
    // Long timber weapon rack, nearly stripped bare. v0: one pitted rusted sword & snapped spear shaft. v1: broken rail & fallen blade.
    M(26, 24, (p) => {
      cast(p, 1, 22, 24, 2);
      // splayed timber foot bases & upright posts
      p.r(0, 21, 5, 3, OK.o); p.r(1, 22, 3, 1, OK.m); p.p(1, 22, OK.h);
      p.r(21, 21, 5, 3, OK.o); p.r(22, 22, 3, 1, OK.d); p.p(22, 22, OK.w);
      for (const ux of [1, 22]) {
        p.r(ux, 2, 3, 20, OK.o);
        p.r(ux + 1, 3, 1, 18, ux < 10 ? OK.l : OK.m);
        p.p(ux + 1, 3, ux < 10 ? OK.s : OK.h);
      }
      // lower notched cross-rail
      p.r(0, 16, 26, 4, OK.o);
      p.r(1, 17, 24, 1, OK.h); p.r(1, 18, 24, 1, OK.m);
      // upper notched cross-rail (snapped on v=1)
      const top = v === 1 ? 14 : 25;
      p.r(0, 4, top + 1, 4, OK.o);
      p.r(1, 5, top - 1, 1, OK.s); p.r(1, 6, top - 1, 1, OK.w);
      for (const nx of [5, 9, 13, 17, 21]) {
        if (nx < top) p.p(nx, 5, OK.o);
        p.p(nx, 17, OK.o);
      }
      if (v === 1) {
        // snapped top rail drooping by bright pale splinters + rusted blade lying on floor
        p.line(14, 6, 20, 12, OK.o); p.line(14, 5, 20, 11, OK.w); p.p(14, 5, OK.s); p.p(19, 10, OK.h);
        p.r(5, 21, 12, 2, RU.o); p.r(5, 21, 11, 1, RU.w); p.p(6, 21, RU.h); p.p(10, 21, FE.l);
        p.r(16, 19, 1, 4, FE.d); p.p(16, 19, FE.h); p.r(17, 21, 3, 1, OK.d);
      } else {
        // one remaining longsword racked hilt-up, heavily pitted with rust
        p.r(8, 0, 2, 1, AU.l); p.p(8, 0, AU.g); // pommel
        p.r(8, 1, 2, 3, "#3b2418"); p.p(8, 2, OK.w); // leather grip
        p.r(6, 4, 6, 2, FE.o); p.r(7, 4, 4, 1, FE.h); p.p(10, 4, RU.l); // crossguard
        p.r(8, 6, 2, 13, RU.o); p.r(8, 6, 1, 12, RU.w); p.r(9, 6, 1, 12, RU.d);
        p.p(8, 8, FE.l); p.p(8, 12, RU.h); p.p(8, 15, FE.m);
        // butt of a snapped wooden pike/spear leaning beside it
        p.r(16, 8, 2, 13, OK.o); p.r(16, 9, 1, 11, OK.l); p.p(16, 8, OK.s); p.p(17, 8, OK.h);
      }
      web(p, [[21, 8, 0.34], [22, 9, 0.3], [20, 9, 0.24], [21, 10, 0.24], [22, 11, 0.2], [19, 10, 0.16], [19, 8, 0.22]]);
    }),

  limbrack: (_v, alt, M) =>
    // Forged-iron golem harness rack holding the iconic iron arm (itemZ: 10). Center stays open so the arm pops!
    M(22, 28, (p) => {
      cast(p, 0, 26, 22, 2);
      // heavy stepped iron-bound foot base
      p.r(0, 23, 22, 5, FE.o);
      p.r(1, 24, 20, 1, FE.h); p.r(15, 24, 6, 1, FE.m);
      p.r(1, 25, 20, 2, FE.d); p.r(1, 25, 4, 2, FE.m);
      for (const rx of [2, 18]) p.p(rx, 24, AU.l);
      // riveted channel-iron side uprights
      for (const ux of [1, 17]) {
        p.r(ux, 1, 4, 24, FE.o);
        p.r(ux + 1, 2, 1, 22, ux < 10 ? FE.h : FE.l);
        p.r(ux + 2, 2, 1, 22, ux < 10 ? FE.m : FE.d);
        for (let ry = 7; ry < 22; ry += 5) p.p(ux + 1, ry, ry === 12 ? RU.l : FE.g);
      }
      // arched heavy suspension crossbar with top brass finials
      p.r(0, 1, 22, 5, FE.o);
      p.r(1, 2, 20, 1, FE.g); p.r(15, 2, 6, 1, FE.l);
      p.r(1, 3, 20, 2, FE.m); p.r(14, 3, 7, 2, FE.d);
      p.r(2, 0, 2, 1, AU.h); p.r(18, 0, 2, 1, AU.m);
      // hanging forged iron limb-sling hooks
      for (const hx of [6, 10, 14]) {
        p.r(hx, 6, 2, 3, FE.o); p.r(hx, 6, 1, 2, FE.h); p.p(hx + 1, 8, FE.l);
      }
      if (alt) {
        // empty dangling sling chain & leather strap once the iron arm is taken
        p.p(6, 9, FE.l); p.p(6, 10, FE.m); p.p(6, 11, RU.w); p.p(7, 12, FE.h);
        p.p(14, 9, OK.w); p.p(14, 10, OK.d);
      }
      web(p, [[15, 6, 0.25], [16, 7, 0.28], [16, 8, 0.2]]);
    }),

  armorstand: (v, _alt, M) => {
    if (v === 1) {
      // knocked-over wooden cross-stand with rusted bucket helm rolled clear
      return M(20, 10, (p) => {
        cast(p, 0, 8, 20, 2);
        p.r(0, 5, 16, 3, OK.o); p.r(1, 6, 14, 1, OK.l); p.p(2, 6, OK.s); p.r(0, 4, 2, 5, OK.d);
        p.r(4, 1, 3, 9, OK.o); p.r(5, 2, 1, 7, OK.l); p.p(5, 2, OK.s);
        // rolled rusted iron helm with dark visor slit
        p.r(12, 1, 8, 7, RU.o);
        p.r(13, 2, 6, 5, RU.m); p.r(13, 2, 5, 2, RU.l); p.p(14, 2, RU.h); p.p(17, 2, FE.l);
        p.r(14, 4, 5, 1, "#0d0908"); p.r(16, 5, 1, 2, "#0d0908");
        p.r(13, 6, 6, 1, RU.d);
      });
    }
    return M(14, 24, (p) => {
      cast(p, 2, 22, 10, 2);
      // cross-foot wooden base & central post with head peg
      p.r(2, 20, 10, 3, OK.o); p.r(3, 21, 8, 1, OK.w); p.r(3, 21, 4, 1, OK.h);
      p.r(5, 2, 4, 19, OK.o); p.r(6, 3, 1, 18, OK.l); p.r(7, 3, 1, 18, OK.m);
      p.r(4, 0, 6, 3, OK.o); p.r(5, 1, 4, 1, OK.s); p.p(8, 1, OK.w);
      // shoulder crossbar
      p.r(0, 7, 14, 4, OK.o); p.r(1, 8, 12, 1, OK.h); p.r(1, 9, 12, 1, OK.m);
      if (v === 2) {
        // bare stand with hanging rotting leather strap & cobweb
        p.r(2, 10, 1, 4, "#3b2518"); p.p(2, 11, OK.w);
        web(p, [[8, 11, 0.34], [9, 12, 0.3], [10, 11, 0.28], [11, 11, 0.24], [9, 13, 0.22], [8, 14, 0.18], [10, 13, 0.18]]);
        return;
      }
      // holed & rusted iron breastplate still hanging from leather straps
      p.r(2, 8, 10, 11, RU.o);
      p.r(3, 9, 8, 9, RU.m);
      p.r(3, 9, 3, 7, RU.w); p.r(3, 9, 2, 3, RU.h); p.p(4, 10, FE.l); // trace of old steel
      p.r(9, 10, 2, 8, RU.d);
      p.r(5, 8, 4, 1, OK.w); // neck cutout
      // rusted-through holes & jagged lower tasset edge
      p.r(5, 12, 2, 3, "#0d0908"); p.p(5, 12, RU.o); p.p(8, 15, "#0d0908"); p.p(7, 10, RU.o);
      p.r(2, 10, 1, 5, "#3b2518"); p.r(11, 10, 1, 4, "#2c1b12"); // hanging straps
      p.r(3, 18, 7, 1, RU.d); p.p(4, 19, RU.w); p.p(9, 19, RU.d);
    });
  },

  staffrack: (_v, _alt, M) =>
    // Wardens' socketed staff rack: one dead grey-crystal staff standing, one snapped stump, one rolled below.
    M(22, 26, (p) => {
      cast(p, 1, 24, 20, 2);
      // side uprights
      for (const ux of [1, 18]) {
        p.r(ux, 8, 3, 17, OK.o);
        p.r(ux + 1, 9, 1, 15, ux < 10 ? OK.l : OK.m);
      }
      // upper & lower thick socketed rails
      for (const ry of [6, 18]) {
        p.r(0, ry, 22, 5, OK.o);
        p.r(1, ry + 1, 20, 1, OK.s); p.r(1, ry + 2, 20, 1, OK.w); p.r(1, ry + 3, 20, 1, OK.d);
        for (const sx of [4, 8, 12, 16]) p.r(sx, ry + 1, 2, 1, "#100a06");
      }
      // surviving warden's staff on the left with dull cracked focus stone in brass prongs
      p.r(4, 3, 2, 20, OK.o); p.r(4, 4, 1, 19, OK.h); p.r(5, 4, 1, 19, OK.d);
      p.r(3, 3, 4, 1, AU.m); p.p(3, 3, AU.h);
      p.r(3, 0, 4, 4, AS.o); p.r(4, 1, 2, 2, "#6c6c7c"); p.p(4, 1, "#a8a8b8"); p.p(5, 2, "#42424e");
      // snapped staff stump in third socket
      p.r(12, 12, 2, 11, OK.o); p.r(12, 13, 1, 9, OK.w); p.p(12, 12, OK.s); p.p(13, 13, OK.h);
      // broken upper length lying on floor in front
      p.r(7, 23, 11, 2, OK.o); p.r(8, 24, 9, 1, OK.l); p.p(17, 24, "#8a8a9a");
      web(p, [[16, 11, 0.32], [17, 12, 0.28], [15, 12, 0.22], [16, 13, 0.22], [17, 14, 0.18]]);
    }),

  wallhooks: (v, _alt, M) => {
    const PALE = "rgba(208,202,216,0.22)";
    return M(18, 14, (p) => {
      p.r(0, 3, 18, 1, "rgba(0,0,0,0.32)");
      // iron rail bolted to armory wall
      p.r(0, 1, 18, 2, FE.o); ironBand(p, 0, 2, 18, 2, true);
      for (const x of [2, 6, 12, 16]) { p.r(x, 3, 1, 2, FE.m); p.p(x, 4, FE.g); }
      // pale dust silhouettes where weapons used to hang
      p.r(6, 5, 1, 8, PALE); p.r(5, 6, 3, 1, PALE);
      p.r(16, 5, 1, 7, PALE); p.r(15, 6, 3, 1, PALE);
      if (v === 1) {
        // one rusted shortsword & a split iron-bossed round buckler
        p.r(2, 5, 1, 2, OK.w); p.r(1, 7, 3, 1, FE.l); p.r(2, 8, 1, 6, RU.w); p.p(2, 10, RU.h); p.p(2, 13, RU.d);
        p.r(9, 5, 7, 8, RU.o); p.r(10, 6, 5, 6, RU.m); p.r(10, 6, 4, 2, RU.l); p.p(10, 6, RU.h);
        p.r(12, 8, 2, 2, FE.h); p.p(12, 8, FE.g); // center boss
        p.line(11, 6, 13, 12, "#0d0908"); // axe-split cleft
      } else {
        p.r(2, 5, 1, 8, PALE); p.r(1, 6, 3, 1, PALE); p.r(10, 6, 5, 6, PALE);
      }
    });
  },

  armorpile: (_v, _alt, M) =>
    // Heap of fallen plate, riveted mail links, and dented helm fused with rust.
    M(18, 12, (p) => {
      cast(p, 0, 10, 18, 2);
      // pauldrons & mail skirt underneath
      p.r(0, 5, 10, 6, RU.o); p.r(1, 6, 8, 4, RU.d); p.r(1, 6, 6, 1, RU.w); p.p(2, 6, RU.h); p.p(3, 8, "#0d0908");
      // mail ring glints spilling in front
      for (const [mx, my] of [[2, 9], [4, 10], [6, 9], [8, 10], [10, 10], [3, 10]] as const) p.p(mx, my, (mx + my) % 2 ? FE.l : FE.m);
      // domed rusted cuirass resting atop
      p.r(5, 1, 9, 9, RU.o); p.r(6, 2, 7, 7, RU.m); p.r(6, 2, 5, 2, RU.l); p.p(7, 2, RU.h); p.p(6, 4, FE.l);
      p.r(9, 6, 2, 2, "#0d0908"); p.r(11, 4, 2, 5, RU.d);
      // dented steel-and-rust helm tucked on right
      p.r(11, 5, 7, 6, FE.o); p.r(12, 6, 5, 4, FE.d); p.r(12, 6, 4, 1, FE.h); p.p(13, 7, RU.w);
      p.r(12, 8, 5, 1, "#0b0908"); // visor slit
      p.p(15, 10, RU.l); p.p(1, 10, RU.w);
    }),
};

export const DUNGEON_PROP_ART: Record<string, PropArt> = {
  ...STONE_PROP_ART,
  ...FURN_PROP_ART,
  ...SANCTUM_PROP_ART,
  ...QUARRY_PROP_ART,
  ...WORKSHOP_ARMORY_ART,
  barrel: MARKET_ART.barrel,
  crate: MARKET_ART.crate,
  sack: MARKET_ART.sack,
};
