// Monumental stone, iron, ritual, light-source, and organic dungeon props.
// Merged into DUNGEON_PROP_ART by art/propsDungeon.ts. Presentation only.
import { rgb, type Pen } from "../util";
import type { PropArt } from "./common";
import { stairRGB } from "./stairs";
import { paintStairFall } from "./fall";
import { OUT, OK, ST, RS, SS, AS, FE, RU, CR, AU, MS, BO, PA, cast, stoneChip, web } from "./propsDungeonPal";

/** Moulded knightly statue pedestal shared across intact and headless variants. */
function statuePedestal(p: Pen) {
  cast(p, 0, 36, 20, 2);
  // lower base moulding
  p.r(0, 34, 20, 4, ST.o);
  p.r(1, 34, 18, 1, ST.h); p.r(16, 34, 3, 1, ST.m);
  p.r(1, 35, 18, 2, ST.d); p.r(1, 35, 2, 2, ST.l); p.r(15, 35, 4, 2, ST.x);
  // dado block with recessed front tablet
  p.r(1, 29, 18, 6, ST.o);
  p.r(2, 30, 16, 4, ST.m); p.r(2, 30, 2, 4, ST.h); p.r(16, 30, 2, 4, ST.x);
  p.r(4, 31, 12, 2, ST.d); p.r(4, 31, 12, 1, ST.c); p.r(5, 32, 10, 1, ST.l); p.p(14, 32, ST.x);
  // upper cornice slab (seen from above)
  p.r(0, 26, 20, 4, ST.o);
  p.r(1, 27, 18, 1, ST.g); p.r(15, 27, 4, 1, ST.l);
  p.r(1, 28, 18, 1, ST.l); p.r(14, 28, 5, 1, ST.d);
  // 20 years of damp moss creeping up the lower left & joint crack
  p.r(2, 35, 3, 2, MS.m); p.p(2, 35, MS.l); p.p(4, 36, MS.d); p.p(3, 34, MS.l);
  p.p(14, 36, MS.d); p.p(15, 36, MS.m);
  p.p(11, 27, ST.c); p.p(11, 28, ST.x);
}

export const STONE_PROP_ART: Record<string, PropArt> = {
  torch: (_v, alt, M) =>
    M(8, 16, (p) => {
      // soft wall drop shadow behind the sconce
      p.r(3, 6, 4, 9, "rgba(0,0,0,0.32)");
      // iron mounting backplate & rivets
      p.r(2, 11, 4, 4, FE.o); p.r(3, 12, 2, 2, FE.m); p.p(3, 12, FE.h); p.p(4, 13, FE.d);
      // forged stem bracket
      p.r(2, 8, 4, 4, FE.o); p.r(3, 8, 1, 4, FE.l); p.r(4, 8, 1, 4, FE.d);
      // tapered oak torch shaft
      p.r(2, 2, 4, 6, OK.o); p.r(3, 2, 1, 5, OK.h); p.r(4, 2, 1, 5, OK.m);
      // iron retaining collar & cage cup (with rim highlight)
      p.r(1, 4, 6, 4, FE.o);
      p.r(2, 5, 4, 2, FE.m); p.r(2, 5, 1, 2, FE.h); p.r(5, 5, 1, 2, FE.d);
      p.p(3, 6, FE.c); p.p(4, 6, FE.l);
      p.r(2, 7, 4, 1, FE.d); p.p(2, 7, FE.l);
      // pitch-soaked torch head (lines up under drawFlame at p.y - 15, stays below wall coping)
      if (!alt) {
        p.r(2, 1, 4, 3, FE.o);
        p.r(3, 1, 2, 2, "#1c1614"); p.p(3, 1, "#3e342f"); p.p(4, 2, "#120d0b");
      } else {
        p.r(2, 1, 4, 3, "#3a1406");
        p.g(2, 1, 4, 2, "#e86a1c");
        p.g(3, 0, 2, 2, "#ffb84a");
        p.gp(3, 1, "#ffe896");
      }
    }),

  banner: (v, _alt, M) =>
    // 14x16 so the brass mounting rod sits squarely inside the wall frieze below the coping stones.
    M(14, 16, (p, r) => {
      const fresh = v >= 3;
      p.r(1, 3, 12, 1, "rgba(0,0,0,0.34)");
      for (let x = 2; x < 12; x++) {
        let cut = 14;
        if (fresh) {
          const d = Math.abs(x - 6.5);
          cut = d < 1.6 ? 12 : d < 3 ? 13 : 14;
        } else if (v === 0) {
          cut = 12 + ((r() * 3) | 0) - (x % 3 === 0 ? 2 : 0);
        } else if (v === 1) {
          cut = x < 6 ? 8 + ((r() * 2) | 0) : 13 - ((r() * 2) | 0);
        } else {
          cut = Math.min(13, 4 + x + (r() < 0.35 ? -1 : 0));
        }
        const fold = [0, 1, 2, 1, 0, 1, 2, 1, 0, -1][x - 2];
        for (let y = 3; y <= cut; y++) {
          if (y === cut && !fresh && r() < 0.4) { p.p(x, y, CR.o); continue; }
          const border = x === 2 || x === 11;
          const hem = y === cut - 1 && (fresh || r() < 0.25);
          const topTrim = y === 3;
          let c: string;
          if (topTrim) c = fold > 0 ? AU.h : AU.m;
          else if (border) c = x === 2 ? (y % 4 === 0 ? AU.m : AU.l) : (y % 4 === 0 ? AU.o : AU.d);
          else if (hem) c = fold > 0 ? AU.l : AU.d;
          else {
            c = fold === 2 ? CR.h : fold === 1 ? CR.l : fold === 0 ? CR.m : CR.d;
            if (!fresh && r() < 0.14) c = CR.f;
            if (!fresh && y === cut) c = CR.d;
          }
          if (!fresh && x > 3 && x < 10 && y > 8 && y < cut - 1 && r() < 0.06) continue;
          p.p(x, y, c);
        }
        if (!fresh && cut < 14 && (x % 2 === 0 || r() < 0.45)) p.p(x, cut + 1, x === 2 || x === 11 ? AU.d : CR.d);
        if (cut + 1 < 16) p.p(x, Math.min(15, cut + 1), "rgba(0,0,0,0.28)");
      }
      for (let y = 3; y < 13; y++) {
        if (v === 2 && y > 7) continue;
        p.p(1, y, "rgba(20,10,12,0.52)");
        p.p(12, y, "rgba(0,0,0,0.34)");
      }
      // golden eye-in-triangle house sigil
      if (v !== 2) {
        p.r(6, 5, 2, 1, AU.g);
        p.p(5, 6, AU.h); p.r(6, 6, 2, 1, CR.o); p.p(8, 6, AU.m);
        p.p(4, 7, AU.h); p.p(5, 7, PA.g); p.p(6, 7, CR.o); p.p(7, 7, AU.h); p.p(8, 7, PA.l); p.p(9, 7, AU.d);
        p.r(4, 8, 6, 1, AU.m); p.p(4, 8, AU.l); p.p(9, 8, AU.d);
        p.r(5, 10, 4, 1, fresh ? AU.l : AU.d);
      } else {
        p.p(8, 6, AU.m); p.p(9, 7, AU.d); p.r(8, 8, 2, 1, AU.d);
      }
      // top rod & brass finials (y = 1..2, staying below wall coping)
      p.r(0, 1, 14, 2, FE.o);
      p.r(1, 1, 12, 1, fresh ? AU.l : FE.l);
      p.r(2, 1, 5, 1, fresh ? AU.h : FE.h);
      p.r(1, 2, 12, 1, fresh ? AU.d : FE.d);
      p.p(0, 1, AU.h); p.p(1, 1, AU.m); p.p(12, 1, AU.m); p.p(13, 1, AU.d);
      for (const x of [3, 6, 7, 10]) p.p(x, 2, AU.m);
    }),

  chains: (_v, _alt, M) =>
    M(12, 16, (p) => {
      // damp rust streak behind mounting bar
      p.r(2, 3, 1, 12, "rgba(60,30,14,0.22)");
      p.r(9, 3, 1, 12, "rgba(60,30,14,0.22)");
      // iron wall mounting bar with anchor bolts
      p.r(1, 0, 10, 3, FE.o);
      p.r(2, 1, 8, 1, FE.m); p.p(2, 1, FE.h); p.p(9, 1, FE.l);
      p.p(5, 1, RU.m); p.p(6, 1, RU.d);
      // anchor rings
      p.r(1, 2, 3, 2, FE.o); p.p(2, 2, FE.h);
      p.r(8, 2, 3, 2, FE.o); p.p(9, 2, FE.l);
      // interlocking drooping chain links (left slightly longer than right)
      for (let j = 0; j < 7; j++) {
        const ly = 4 + j;
        const wide = j % 2 === 0;
        p.p(3, ly + 1, "rgba(0,0,0,0.28)");
        if (wide) {
          p.p(1, ly, FE.o); p.p(2, ly, j === 4 ? RU.l : FE.h); p.p(3, ly, FE.d);
        } else {
          p.p(2, ly, j === 3 ? RU.m : FE.m);
        }
      }
      for (let j = 0; j < 6; j++) {
        const ry = 4 + j;
        const wide = j % 2 === 1;
        p.p(10, ry + 1, "rgba(0,0,0,0.28)");
        if (wide) {
          p.p(8, ry, FE.o); p.p(9, ry, j === 5 ? RU.w : FE.l); p.p(10, ry, FE.d);
        } else {
          p.p(9, ry, j === 2 ? RU.m : FE.m);
        }
      }
      // heavy hinged wrist manacles (left closed, right sprung ajar)
      p.r(0, 11, 5, 4, FE.o); p.r(1, 12, 3, 2, "rgba(0,0,0,0.35)");
      p.r(1, 11, 3, 1, FE.h); p.p(0, 12, FE.l); p.p(0, 13, FE.m); p.p(4, 12, FE.d); p.p(4, 13, RU.m); p.r(1, 14, 3, 1, FE.d);
      p.r(7, 10, 5, 4, FE.o); p.r(8, 11, 3, 2, "rgba(0,0,0,0.35)");
      p.r(8, 10, 3, 1, FE.l); p.p(7, 11, FE.h); p.p(7, 12, RU.l); p.p(11, 11, FE.d); p.p(8, 13, FE.m); p.p(10, 13, RU.d);
    }),

  statue: (v, _alt, M) =>
    M(20, 38, (p) => {
      statuePedestal(p);
      // armoured greaves & carved pleated surcoat between legs
      p.r(3, 21, 14, 6, ST.o);
      p.r(4, 21, 4, 5, ST.m); p.r(4, 21, 2, 5, ST.h); p.p(4, 22, ST.g); p.r(7, 22, 1, 4, ST.d);
      p.r(12, 21, 4, 5, ST.d); p.r(12, 21, 1, 5, ST.l); p.r(15, 22, 1, 4, ST.x);
      // draped tabard fold behind blade
      p.r(8, 20, 4, 5, ST.x); p.p(8, 22, ST.d);
      // sculpted cape silhouette framing shoulders
      p.r(1, 12, 18, 10, ST.o);
      // pauldrons & arms angled inward to grip the planted sword
      p.r(1, 11, 4, 9, ST.l); p.r(1, 11, 2, 4, ST.g); p.r(2, 11, 1, 8, ST.h); p.r(1, 15, 3, 1, ST.c); p.r(4, 14, 1, 6, ST.d);
      p.r(15, 11, 4, 9, ST.d); p.r(15, 11, 2, 3, ST.l); p.r(17, 12, 2, 8, ST.x); p.r(16, 15, 3, 1, ST.c);
      // torso cuirass: strong upper-left plane, chamfered waist, embossed crest
      p.r(4, 10, 12, 11, ST.o);
      p.r(5, 11, 10, 9, ST.m);
      p.r(5, 11, 5, 5, ST.h); p.r(5, 11, 3, 2, ST.g); p.r(12, 12, 3, 8, ST.d); p.r(14, 13, 1, 7, ST.x);
      // gorget collar & waist belt
      p.r(6, 10, 8, 1, ST.g); p.r(11, 10, 3, 1, ST.l);
      p.r(5, 19, 10, 1, ST.c); p.r(5, 20, 10, 1, ST.l); p.r(12, 20, 3, 1, ST.d);
      // gauntlets clasping the hilt at center chest/waist
      p.r(6, 17, 8, 3, ST.o); p.r(7, 18, 2, 1, ST.g); p.r(11, 18, 2, 1, ST.l);
      // tall planted weathered iron greatsword resting down onto the plinth
      p.r(8, 15, 4, 13, FE.o);
      p.r(9, 14, 2, 2, AU.m); p.p(9, 14, AU.h); // tarnished pommel
      p.r(9, 16, 2, 3, OK.d); // leather grip
      p.r(5, 19, 10, 2, FE.o); p.r(6, 19, 8, 1, FE.h); p.r(11, 19, 3, 1, FE.m); // crossguard
      p.r(9, 21, 1, 13, FE.h); p.r(10, 21, 1, 13, FE.m); // tapered blade & fuller
      p.p(9, 25, FE.g); p.p(10, 28, RU.m); p.p(9, 31, FE.l); p.p(10, 33, FE.d);
      p.r(8, 21, 1, 13, "rgba(0,0,0,0.35)"); p.r(11, 21, 1, 13, "rgba(0,0,0,0.28)");
      if (v === 1) {
        // headless statue: jagged sheared neck stump, chest fissure, chipped pauldron & lichen
        p.r(6, 7, 8, 4, ST.o);
        p.r(7, 8, 3, 2, ST.g); p.r(10, 9, 3, 1, ST.m); p.p(8, 7, ST.h); p.p(10, 8, ST.c); p.p(12, 8, ST.o);
        p.p(11, 12, ST.o); p.p(11, 13, ST.c); p.p(10, 14, ST.o); p.p(12, 14, ST.h); p.p(9, 15, ST.c);
        p.p(17, 11, ST.o); p.p(18, 11, "rgba(0,0,0,0)"); p.p(16, 12, ST.g); // chipped right shoulder
        p.p(2, 11, MS.l); p.p(3, 12, MS.m); p.p(6, 11, MS.d);
      } else {
        // knightly crested greathelm with angled brow and dark visor slit
        p.r(6, 1, 8, 2, ST.o); p.r(7, 1, 6, 1, ST.h); p.p(8, 0, ST.o); p.r(9, 0, 2, 1, ST.g); // crest
        p.r(5, 2, 10, 9, ST.o);
        p.r(6, 3, 8, 7, ST.l);
        p.r(6, 3, 4, 3, ST.g); p.r(6, 3, 2, 6, ST.h);
        p.r(11, 3, 3, 7, ST.d); p.r(13, 4, 1, 6, ST.x);
        // brow bevel & shadowed visor T-slit
        p.r(6, 5, 8, 1, ST.g); p.r(11, 5, 3, 1, ST.m);
        p.r(7, 6, 6, 1, "#120f17"); p.r(9, 7, 2, 2, "#120f17");
        p.p(7, 8, ST.c); p.p(12, 8, ST.c); // breather slots
        p.p(6, 9, MS.m);
      }
    }),

  statue_fallen: (v, _alt, M) =>
    M(36, 18, (p) => {
      cast(p, 1, 15, 33, 2);
      // snapped stone blade & hilt fragment under the chest
      p.r(12, 13, 12, 3, FE.o); p.r(13, 14, 10, 1, FE.l); p.p(15, 14, FE.h); p.p(20, 14, RU.m);
      // toppled armoured torso lying lengthwise (shoulders right, waist left)
      p.r(2, 5, 23, 11, ST.o);
      p.r(3, 6, 21, 9, ST.m);
      p.r(3, 6, 20, 2, ST.g); p.r(3, 8, 18, 2, ST.h);
      p.r(3, 12, 21, 2, ST.d); p.r(3, 14, 21, 1, ST.x);
      // carved chest plate seam, waist belt, & greave stump on the left
      p.r(0, 7, 4, 7, ST.o); p.r(1, 8, 2, 5, ST.l); p.p(1, 8, ST.g); p.r(2, 11, 1, 2, ST.d);
      p.r(7, 6, 2, 9, ST.c); p.r(9, 6, 1, 9, ST.h);
      // raised rounded shoulder pauldron
      p.r(17, 2, 8, 6, ST.o); p.r(18, 3, 6, 4, ST.l); p.r(18, 3, 5, 1, ST.g); p.r(22, 4, 2, 3, ST.d);
      // deep diagonal fracture running across breastplate + moss tuft
      p.line(12, 6, 15, 12, ST.o); p.line(15, 12, 14, 15, ST.c);
      p.p(13, 7, ST.g); p.p(14, 9, ST.g); p.p(16, 12, ST.l);
      p.r(5, 13, 3, 2, MS.m); p.p(6, 13, MS.l); p.p(19, 14, MS.d);
      // snapped jagged neck end on right
      p.r(24, 6, 2, 7, ST.o); p.p(24, 7, ST.h); p.p(24, 10, ST.d);
      if (v === 0) {
        // detached knightly greathelm rolled off to the east
        p.r(27, 6, 9, 8, ST.o);
        p.r(28, 7, 7, 6, ST.l); p.r(28, 7, 6, 2, ST.g); p.r(28, 11, 7, 2, ST.d);
        p.r(30, 8, 1, 5, "#120f17"); p.r(31, 10, 2, 1, "#120f17"); // sideways visor slit
        p.p(33, 8, ST.m);
      } else {
        stoneChip(p, 27, 8, 6, 5, ST);
      }
      // scattered angular masonry rubble
      stoneChip(p, 23, 12, 5, 5, ST);
      stoneChip(p, 30, 13, 5, 4, ST);
      stoneChip(p, 8, 14, 4, 3, ST);
    }),

  throne: (_v, _alt, M) =>
    // Warm rose-slate dressed stone (RS) harmonised directly with the Throne Hall's three-stepped dais.
    M(34, 38, (p, r) => {
      // flush contact shadow onto the dais top platform
      p.r(1, 36, 32, 2, "rgba(0,0,0,0.42)");
      p.r(0, 37, 34, 1, "rgba(0,0,0,0.24)");
      // stepped carved plinth base matching the dais nosing
      p.r(1, 29, 32, 8, RS.o);
      p.r(2, 30, 30, 2, RS.g); p.r(25, 30, 7, 2, RS.l);
      p.r(2, 32, 30, 1, RS.c);
      p.r(2, 33, 30, 3, RS.m); p.r(2, 33, 3, 3, RS.h); p.r(26, 33, 6, 3, RS.d);
      for (const x of [9, 24]) { p.r(x, 33, 1, 3, RS.c); p.p(x + 1, 33, RS.h); }
      // recessed carved stone front panel with tarnished brass medallion boss (sits flush on bare rose-slate dais)
      p.r(11, 33, 12, 3, RS.d); p.r(11, 33, 12, 1, RS.c); p.r(12, 35, 10, 1, RS.l);
      p.r(15, 34, 4, 1, AU.m); p.r(16, 34, 2, 1, AU.h);

      // towering arched stone throne back (rows 0..22), right shoulder fractured away
      for (let y = 0; y < 23; y++) {
        for (let x = 6; x < 28; x++) {
          // stepped Gothic/crowned top silhouette
          if (y === 0 && (x < 10 || x > 23)) continue;
          if (y === 1 && (x < 8 || x > 25)) continue;
          // jagged broken top-right corner (20 years after the fall)
          if (x > 19 && y < (x - 19) * 1.15 + ((x % 2) ? 0 : 1)) continue;
          const borderL = x === 6 || (y === 1 && x === 8) || (y === 0 && x === 10);
          const borderR = x === 27;
          const borderT = y === 0 || (y === 1 && x < 10) || (y === 2 && x < 8);
          const brokeEdge = x >= 19 && y <= (x - 19) * 1.15 + 2;
          if (borderL || borderR || borderT) { p.p(x, y, RS.o); continue; }
          if (brokeEdge) {
            p.p(x, y, y <= (x - 19) * 1.15 + 0.9 ? RS.o : x % 2 === 0 ? RS.g : RS.l);
            continue;
          }
          // inner gold frame & royal crimson velvet cushion back
          if (x >= 9 && x <= 24 && y >= 4 && y <= 20) {
            if (x === 9 || x === 24 || y === 4) {
              p.p(x, y, x === 9 || y === 4 ? AU.h : AU.d);
            } else if (x === 10 || x === 23) {
              p.p(x, y, x === 10 ? AU.m : AU.o);
            } else {
              // quilted diamond damask velvet in crimson (matches runner)
              const q = ((x + y) % 4 === 0 || (x - y + 32) % 4 === 0);
              const shadeX = x < 15 ? (q ? CR.m : CR.l) : x > 20 ? CR.d : (q ? CR.d : CR.m);
              p.p(x, y, r() < 0.12 ? CR.f : shadeX);
            }
          } else {
            // sculpted rose-slate stone uprights with fluted bevel
            let c: string = x < 10 ? RS.h : x > 24 ? RS.d : y < 4 ? RS.h : RS.m;
            if (x === 7 && y > 2) c = RS.g;
            if (x === 26 && y > 8) c = RS.x;
            if (y === 2 && x >= 9 && x <= 19) c = RS.g;
            if (r() < 0.08) c = RS.d;
            p.p(x, y, c);
          }
        }
      }
      // golden crown-finial crest on the surviving center-top of the back
      p.r(14, 0, 6, 4, AU.o);
      p.r(15, 0, 4, 1, AU.g); p.r(15, 1, 4, 2, AU.h); p.r(16, 2, 2, 1, CR.h); p.p(17, 2, AU.g);
      p.r(15, 3, 4, 1, AU.m);
      // deep weathered sword-slash / structural crack splitting the crimson velvet back
      for (const [cx, cy] of [[18, 6], [17, 7], [17, 8], [16, 9], [16, 10], [17, 11], [17, 12], [18, 13], [17, 14], [16, 15], [16, 16], [15, 17], [15, 18]]) {
        p.p(cx, cy, CR.o);
        p.p(cx - 1, cy, CR.d);
        if (cy % 3 === 0) p.p(cx + 1, cy, "#9e8a72"); // pale stuffing/backing peeking through
      }
      // gilded brass studs along the surviving stone posts
      for (const y of [6, 11, 16]) { p.p(8, y, AU.g); if (y >= 11) p.p(25, y, AU.m); }

      // recessed stone seat deck & deep velvet cushion
      p.r(4, 19, 26, 11, RS.o);
      p.r(5, 20, 24, 6, CR.m);
      p.r(5, 20, 24, 1, CR.o); // shadow from backrest
      p.r(6, 21, 22, 1, CR.h); p.r(6, 22, 18, 2, CR.l); p.r(20, 23, 8, 2, CR.d);
      p.p(15, 22, CR.o); p.p(16, 23, CR.f); // tear & dust on cushion
      // carved front seat apron with gilt trim band
      p.r(5, 26, 24, 1, AU.h); p.r(20, 26, 9, 1, AU.m);
      p.r(5, 27, 24, 2, RS.l); p.r(5, 27, 4, 2, RS.g); p.r(23, 27, 6, 2, RS.d);
      p.r(13, 27, 8, 2, RS.m); p.r(16, 27, 2, 1, AU.l);

      // left ornate volute stone armrest (intact) with brass lion-cap finial
      p.r(1, 14, 6, 16, RS.o);
      p.r(2, 15, 4, 2, AU.l); p.r(2, 15, 3, 1, AU.g); p.p(5, 16, AU.d); // gilt armrest cap
      p.r(2, 17, 4, 12, RS.l); p.r(2, 17, 2, 12, RS.h); p.p(2, 18, RS.g); p.r(5, 17, 1, 12, RS.d);
      p.r(3, 21, 2, 5, RS.m); p.p(3, 21, RS.c); // carved side recess
      // right armrest (sheared off short, revealing bright fractured stone & fallen chips)
      p.r(27, 21, 6, 9, RS.o);
      p.r(28, 21, 2, 1, RS.g); p.r(28, 22, 4, 1, RS.h); p.p(31, 21, RS.o); p.p(30, 22, RS.c);
      p.r(28, 23, 4, 6, RS.d); p.r(28, 23, 1, 6, RS.m); p.r(31, 24, 1, 5, RS.x);
      // tiny fallen chunk resting beside broken right arm
      p.r(29, 34, 3, 2, RS.o); p.p(29, 34, RS.h); p.p(30, 34, RS.m);
    }),

  altar: (_v, _alt, M) =>
    // Warm ochre sandstone (SS) matching the Chapel's paving and arched niches.
    M(32, 22, (p) => {
      cast(p, 0, 20, 32, 2);
      // stepped sandstone foot plinth
      p.r(0, 18, 32, 3, SS.o);
      p.r(1, 18, 30, 1, SS.l); p.r(24, 18, 7, 1, SS.d);
      p.r(1, 19, 30, 1, SS.d); p.r(1, 19, 4, 1, SS.m);
      // carved altar body with blind-arch relief panels flanking the frontal cloth
      p.r(1, 9, 30, 10, SS.o);
      p.r(2, 10, 28, 8, SS.m);
      p.r(2, 10, 3, 8, SS.h); p.r(27, 10, 3, 8, SS.d);
      // recessed side niches
      for (const nx of [4, 23]) {
        p.r(nx, 12, 5, 5, SS.x);
        p.r(nx + 1, 11, 3, 1, SS.c);
        p.r(nx + 1, 12, 3, 4, SS.d);
        p.p(nx + 1, 13, nx < 15 ? SS.m : SS.x);
        p.r(nx, 16, 5, 1, SS.l);
      }
      // thick overhanging bevelled mensa (altar tabletop)
      p.r(0, 4, 32, 6, SS.o);
      p.r(1, 5, 30, 3, SS.h); p.r(1, 5, 30, 1, SS.g); p.r(24, 6, 7, 2, SS.l);
      p.r(1, 8, 30, 1, SS.m); p.r(22, 8, 9, 1, SS.d);
      p.r(2, 9, 28, 1, SS.c); // deep shadow lip under mensa
      // weathered crack on the left slab
      p.p(8, 5, SS.c); p.p(9, 6, SS.c); p.p(9, 7, SS.x);
      // draped royal crimson altar runner / frontal with tarnished gold fringe & house cross-eye
      p.r(10, 5, 12, 15, CR.o);
      p.r(11, 5, 10, 3, CR.l); p.r(11, 5, 10, 1, CR.h); // across mensa top
      p.r(11, 8, 10, 1, CR.d); // fold over lip
      p.r(11, 9, 10, 9, CR.m);
      p.r(12, 9, 2, 9, CR.l); p.r(19, 9, 2, 9, CR.d); // gentle cloth pleat
      p.r(11, 5, 1, 13, AU.l); p.r(20, 5, 1, 13, AU.d); // gilt edging
      // gold fringe along bottom
      for (let x = 11; x <= 20; x++) p.p(x, 18, x % 2 === 0 ? AU.h : AU.m);
      // embroidered golden cross / triangle-eye emblem
      p.r(15, 11, 2, 5, AU.h); p.r(13, 13, 6, 1, AU.h); p.p(15, 11, AU.g); p.p(18, 13, AU.m); p.p(16, 15, AU.m);
      p.p(15, 13, CR.h);
      // melted wax drips down the stone slab edges
      p.r(3, 7, 1, 3, PA.h); p.p(4, 8, PA.l); p.r(25, 7, 1, 2, PA.h); p.p(28, 8, PA.l);
      // beeswax pillar candles (3 still miraculously lit, 1 stubbed out) framing glyph3
      const litCandles: [number, number, number][] = [[3, 1, 6], [6, 2, 5], [24, 1, 6]];
      for (const [cx, cy, ch] of litCandles) {
        p.r(cx, cy + 1, 2, ch, PA.m);
        p.r(cx, cy + 1, 1, ch, PA.g);
        p.p(cx + 1, cy + 1, PA.h);
        p.gp(cx, cy, "#ffae38");
        p.gp(cx + 1, cy, "#fff0a8");
        p.gp(cx, cy - 1, "#ff8020");
      }
      // burned-out fourth stub
      p.r(27, 4, 2, 3, PA.m); p.p(27, 4, PA.h); p.p(27, 3, "#1f1812");
      // subtle creeping lichen on plinth corner
      p.p(2, 19, MS.m); p.p(3, 19, MS.d);
    }),

  fountain: (_v, _alt, M) =>
    // Centered so the elliptical stone basin's center falls at sprite row 18 (752 - 26 + 18 = 744 = HALL_ANCHORS.fountain.y).
    M(36, 26, (p, r) => {
      // soft ambient shadow hugging the outer drum
      for (let y = 10; y < 26; y++) for (let x = 0; x < 36; x++) {
        const dx = (x - 17.5) / 18, dy = (y - 18) / 8;
        if (dx * dx + dy * dy <= 1) p.p(x, y, "rgba(0,0,0,0.3)");
      }
      // outer vertical carved stone drum (rows 15..24)
      for (let y = 13; y < 25; y++) for (let x = 1; x < 35; x++) {
        const dx = (x - 17.5) / 16.5, dy = (y - 17.5) / 6.8;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        if (d > 0.86) { p.p(x, y, ST.o); continue; }
        let c: string = x < 10 ? ST.l : x < 19 ? ST.m : x < 28 ? ST.d : ST.x;
        // dressed block vertical joints around the curve
        if (y > 17 && (x === 7 || x === 13 || x === 21 || x === 28)) c = ST.c;
        if (y > 21 && (x < 9 || x > 26) && r() < 0.35) c = MS.m;
        if (y === 23) c = ST.c;
        p.p(x, y, c);
      }
      // wide moulded stone coping rim & deep silty basin (centered at y = 14.5)
      for (let y = 6; y < 22; y++) for (let x = 0; x < 36; x++) {
        const dx = (x - 17.5) / 17.5, dy = (y - 14.5) / 7.2;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        // chipped notch knocked out of south-east coping rim
        if (x >= 25 && x <= 28 && y >= 18 && y <= 20 && d > 0.62) {
          p.p(x, y, y === 19 ? ST.g : ST.c);
          continue;
        }
        if (d > 0.88) { p.p(x, y, ST.o); continue; }
        if (d > 0.60) {
          // coping top surface (lit upper-left, shaded lower-right)
          const radial = Math.atan2(dy, dx);
          const joint = Math.abs(((radial * 4) / Math.PI) - Math.round((radial * 4) / Math.PI)) < 0.06;
          if (joint) { p.p(x, y, ST.c); continue; }
          let c: string = dx * 0.6 + dy < -0.3 ? "#c6c0ce" : dx * 0.6 + dy < 0.15 ? ST.g : dx * 0.6 + dy < 0.55 ? ST.l : ST.m;
          if (d < 0.66) c = dy > 0 ? ST.g : ST.c; // crisp inner bevel edge
          if (r() < 0.07) c = ST.d;
          p.p(x, y, c);
        } else if (d > 0.50) {
          // inner vertical basin wall in deep shade
          p.p(x, y, dy < 0 ? ST.c : ST.x);
        } else {
          // sunken dry floor of basin: damp dark silt, stagnant green rainwater puddle & dead leaves
          let c = "#23251f";
          if (dx > -0.35 && dx < 0.45 && dy > -0.1 && dy < 0.45) {
            c = "#1a2926"; // murky rainwater residue
            if (dx < 0.05 && dy < 0.15 && r() < 0.22) c = "#40625c"; // tiny glossy glint
          } else if (r() < 0.2) c = "#323026";
          else if (r() < 0.12) c = MS.d;
          else if (r() < 0.05) c = MS.m;
          else if (r() < 0.04) c = "#7a5832"; // fallen autumn leaf
          p.p(x, y, c);
        }
      }
      // small moss tufts clinging to rim & base
      p.r(4, 17, 2, 2, MS.m); p.p(4, 16, MS.l); p.p(5, 19, MS.d);
      p.r(29, 13, 2, 2, MS.m); p.p(30, 12, MS.l);
      p.p(12, 22, MS.l); p.r(11, 23, 3, 1, MS.d);
      // fluted broken central fountain pedestal & upper catch-bowl stump
      p.r(13, 12, 10, 4, ST.o); p.r(14, 13, 8, 2, ST.m); p.r(14, 13, 3, 1, ST.h); // octagonal foot
      p.r(14, 5, 8, 9, ST.o);
      p.r(15, 6, 1, 7, ST.g); p.r(16, 6, 1, 7, ST.h); p.r(17, 6, 1, 7, ST.m);
      p.r(18, 6, 1, 7, ST.l); p.r(19, 6, 1, 7, ST.d); p.r(20, 6, 1, 7, ST.x);
      // algal water-run streaks beneath old spout
      p.r(17, 10, 1, 3, MS.m); p.p(16, 12, MS.d);
      // flared mid collar & jagged snapped finial spout
      p.r(12, 4, 12, 3, ST.o); p.r(13, 5, 10, 1, ST.g); p.r(20, 5, 3, 1, ST.m);
      p.r(15, 1, 6, 4, ST.o); p.r(16, 2, 2, 2, ST.h); p.r(18, 3, 2, 1, ST.d);
      p.p(16, 1, ST.g); p.p(17, 1, ST.h); p.p(19, 1, "rgba(0,0,0,0)"); p.p(20, 1, "rgba(0,0,0,0)");
      p.p(17, 2, ST.c); // dry spout bore
    }),

  pedestal: (_v, _alt, M) =>
    // Ornate carved dark blue-violet slate (AS) matching the Translocation Circle's rings.
    // Preserves topY = p.y - 15 so slotted glyphs sit snugly inside the top obsidian cradle.
    M(14, 18, (p) => {
      cast(p, 0, 16, 14, 2);
      // stepped chamfered octagonal base
      p.r(0, 13, 14, 4, AS.o);
      p.r(1, 14, 12, 1, AS.h); p.r(9, 14, 4, 1, AS.m);
      p.r(1, 15, 12, 1, AS.d); p.r(1, 15, 3, 1, AS.l); p.r(10, 15, 3, 1, AS.x);
      // fluted shaft with inlaid vertical amethyst glyph channel
      p.r(2, 6, 10, 8, AS.o);
      p.r(3, 6, 2, 7, AS.h); p.p(3, 6, AS.g);
      p.r(5, 6, 1, 7, AS.x);
      p.r(6, 6, 2, 7, AS.m);
      p.r(8, 6, 1, 7, AS.x);
      p.r(9, 6, 2, 7, AS.d); p.r(10, 6, 1, 7, AS.c);
      // faint arcane slate inlay line down center face
      p.p(6, 8, AS.rl); p.p(7, 9, AS.r); p.p(6, 10, AS.r); p.p(7, 11, AS.rl);
      // flared moulded cap & recessed glyph cradle
      p.r(0, 1, 14, 6, AS.o);
      p.r(1, 2, 12, 3, AS.l); p.r(1, 2, 12, 1, AS.g); p.r(10, 2, 3, 3, AS.d);
      p.r(1, 5, 12, 1, AS.d); p.r(1, 5, 3, 1, AS.l); p.r(2, 6, 10, 1, AS.c);
      // carved silver-violet corner notches
      p.p(1, 2, AS.rl); p.p(12, 2, AS.r);
      // recessed dark socket well
      p.r(3, 2, 8, 3, "#0d0b14");
      p.r(4, 3, 6, 1, "#1c172b");
      p.p(6, 3, AS.r); p.p(7, 3, AS.r);
    }),

  brazier: (v, alt, M) =>
    // Forged-iron tripod bowl with bright-core dark-outlined splayed legs (reads crisply on both dark marble and wet cobbles).
    M(16, 18, (p) => {
      const K = FE.o;
      cast(p, 1, 16, 14, 2);
      p.r(4, 15, 8, 1, "rgba(0,0,0,0.28)");
      // decorative cross-ring brace tying the three legs behind
      p.r(3, 12, 10, 2, K);
      p.r(4, 13, 8, 1, FE.m); p.r(4, 13, 3, 1, FE.l);
      // splayed forged side legs (curved outward to wide feet)
      for (const [x, y, h] of [[3, 10, 2], [2, 12, 2], [1, 14, 3], [12, 10, 2], [13, 12, 2], [14, 14, 3]]) {
        p.r(x - 1, y, 3, h, K);
        p.r(x, y, 1, h, x < 8 ? FE.h : FE.l);
        if (v === 1 && y === 12) p.p(x, y, RU.l);
      }
      // front central leg with bright left bevel
      p.r(6, 10, 4, 7, K); p.r(7, 10, 1, 7, FE.g); p.r(8, 10, 1, 7, FE.m);
      // clawed/forged pad feet
      p.r(0, 16, 3, 2, K); p.r(0, 17, 2, 1, FE.h); p.p(2, 17, FE.m);
      p.r(13, 16, 3, 2, K); p.r(13, 17, 2, 1, FE.l); p.p(15, 17, FE.d);
      p.r(6, 16, 4, 2, K); p.r(7, 17, 2, 1, FE.h);
      // scalloped riveted iron fire-bowl narrowing underneath
      p.r(2, 9, 12, 2, K); p.r(3, 9, 10, 1, FE.d); p.r(4, 9, 3, 1, FE.m);
      p.r(0, 4, 16, 5, K);
      p.r(1, 5, 14, 1, FE.g); p.r(10, 5, 5, 1, FE.l); // rolled bright rim lip
      p.r(1, 6, 14, 2, FE.m); p.r(1, 6, 4, 2, FE.l); p.r(11, 6, 4, 2, FE.d);
      p.r(2, 8, 12, 1, FE.c);
      // decorative vertical ribs & rivets around the bowl belly
      for (const rx of [3, 7, 11]) { p.p(rx, 6, FE.h); p.p(rx, 7, FE.c); }
      if (alt) {
        // glowing bed of live coals & warm rim bounce
        p.g(2, 3, 12, 2, "#b4360a");
        p.g(3, 3, 10, 1, "#ee6818");
        p.gp(4, 2, "#ffb43c"); p.gp(5, 3, "#ffe488"); p.gp(8, 2, "#ff9024"); p.gp(10, 3, "#ffc854"); p.gp(7, 3, "#ff6818");
        p.p(4, 5, "#d89c6a"); p.p(8, 5, "#d89c6a"); // subtle warm reflection on lip
      } else {
        // cold mounded wood ash & charred cinder lumps
        p.r(2, 3, 12, 2, "#2e2b2a");
        p.r(3, 3, 9, 1, "#4c4846");
        p.p(5, 2, "#625d5a"); p.p(6, 2, "#4c4846"); p.p(9, 3, "#1d1a1a"); p.p(11, 4, "#3a3634");
      }
      if (v === 1) {
        // spilled ash & rust crust on older abandoned brazier
        p.r(10, 16, 3, 1, "#4c4846"); p.p(11, 15, "#68625e"); p.p(3, 16, "#3a3634"); p.p(5, 17, "#4c4846");
        p.p(2, 7, RU.m); p.p(12, 6, RU.w); p.p(13, 7, RU.d);
      }
    }),

  mushrooms: (_v, _alt, M) =>
    M(14, 12, (p) => {
      // tiny damp moss & mycelium patch anchoring the cluster
      p.r(1, 10, 12, 2, "rgba(0,0,0,0.28)");
      p.r(2, 10, 9, 1, MS.d); p.p(3, 10, MS.m); p.p(7, 10, MS.m); p.p(10, 10, MS.d);
      // curved translucent pale stalks
      const stems: [number, number, number][] = [
        [3, 7, 10], [6, 4, 10], [10, 7, 10], [1, 9, 10], [8, 8, 10],
      ];
      for (const [sx, y0, y1] of stems) {
        for (let y = y0; y <= y1; y++) {
          const bend = sx === 3 && y < 9 ? -1 : sx === 10 && y < 9 ? 1 : 0;
          p.p(sx + bend, y, y === y0 ? "#5cc8b4" : y > y1 - 2 ? "#6e867a" : "#9cbcb0");
        }
      }
      // tall center bioluminescent domed cap
      p.p(5, 1, "#1e7a6c"); p.r(6, 1, 2, 1, "#3cc6ae");
      p.g(4, 2, 5, 1, "#26aa94"); p.gp(5, 2, "#8efce6"); p.gp(6, 2, "#c6fff4");
      p.g(4, 3, 5, 1, "#1c8a78"); p.gp(6, 3, "#60f0d6");
      p.p(5, 4, "#a6ffee"); p.p(7, 4, "#3ab8a0"); // luminous underside gills
      // left medium cap
      p.g(1, 5, 3, 1, "#2cb49c"); p.gp(2, 5, "#8efce6");
      p.g(0, 6, 4, 1, "#1d8c78"); p.gp(1, 6, "#66f2da");
      // right medium cap
      p.g(9, 5, 4, 1, "#28ae98"); p.gp(10, 5, "#9cfeea");
      p.g(9, 6, 4, 1, "#1b8270"); p.gp(11, 6, "#58e8ce");
      // tiny lower glowing pinhead buds
      p.gp(8, 7, "#66f2da"); p.gp(7, 8, "#269e8a");
      p.gp(1, 8, "#58e8ce");
    }),

  skeleton: (v, _alt, M) =>
    M(18, 15, (p) => {
      // subtle slumped shadow & dusty tattered rag scraps
      cast(p, 2, 13, 14, 2);
      p.r(5, 8, 8, 4, "rgba(44,38,32,0.45)");
      // pelvic girdle & splayed femurs/tibiae
      p.r(5, 11, 8, 2, BO.o); p.r(6, 11, 6, 1, BO.m); p.p(7, 11, BO.l); p.p(10, 11, BO.s); p.p(8, 12, BO.d); p.p(9, 12, BO.d);
      p.line(5, 12, 2, 14, BO.m); p.p(4, 12, BO.l); p.p(2, 14, BO.s);
      p.line(12, 12, 15, 14, BO.m); p.p(13, 12, BO.l); p.p(15, 14, BO.d);
      p.p(1, 14, BO.d); p.p(16, 14, BO.d);
      // spine & curved anatomical ribcage (some ribs cracked/missing)
      p.r(6, 5, 6, 6, "#1f1912");
      for (let y = 5; y <= 10; y++) p.p(8, y, y % 2 ? BO.s : BO.d);
      // collarbones
      p.r(5, 5, 8, 1, BO.l); p.p(8, 5, BO.s); p.p(12, 5, BO.m);
      // arched ribs left & right
      for (const [ry, span] of [[6, 3], [8, 3], [10, 2]] as const) {
        p.r(8 - span, ry, span, 1, BO.m); p.p(8 - span + 1, ry, BO.l); p.p(8 - span, ry, BO.s);
        if (!(ry === 10 && v === 0)) {
          p.r(9, ry, span, 1, BO.m); p.p(9 + span - 1, ry, BO.d);
        }
      }
      // articulated arms (drooping at sides, or raised to manacles on v=2)
      if (v === 2) {
        // shackled gaol prisoner: chains bolted above & drooping to wrist cuffs
        for (let y = 0; y < 6; y++) {
          p.p(2, y, y % 2 ? FE.l : RU.m);
          p.p(15, y, y % 2 ? FE.m : RU.d);
        }
        p.r(1, 5, 3, 2, FE.o); p.p(2, 5, FE.h); p.p(3, 6, RU.w);
        p.r(14, 5, 3, 2, FE.o); p.p(15, 5, FE.l); p.p(14, 6, RU.m);
        p.line(5, 5, 3, 6, BO.m); p.p(4, 5, BO.l);
        p.line(12, 5, 14, 6, BO.m); p.p(13, 5, BO.s);
      } else {
        p.line(5, 6, 3, 9, BO.m); p.p(4, 7, BO.l); p.line(3, 9, 4, 11, BO.s);
        p.line(12, 6, 14, 9, BO.m); p.p(13, 7, BO.s); p.line(14, 9, 13, 11, BO.m);
      }
      // slightly tilted shaded cranium with brow ridge, dark orbits & jaw
      const sx = v === 1 ? 6 : 7;
      p.r(sx - 1, 0, 6, 5, BO.o);
      p.r(sx, 0, 4, 1, BO.g);
      p.r(sx - 1, 1, 6, 2, BO.l); p.p(sx, 1, BO.g); p.p(sx + 4, 1, BO.m); p.p(sx + 4, 2, BO.s);
      p.p(sx, 2, BO.o); p.p(sx + 3, 2, BO.o); // dark eye sockets
      p.r(sx, 3, 4, 1, BO.m); p.p(sx + 1, 3, BO.d); p.p(sx + 2, 3, BO.d); // nasal/teeth
      p.r(sx + 1, 4, 2, 1, BO.s); // chin
      if (v === 0) {
        // faint tarnished belt clasp hint (gaol key bearer / fallen guard)
        p.p(8, 11, AU.m); p.p(9, 11, AU.l);
      }
      if (v === 1) {
        // dead arcane scholar clutching a yellowed parchment journal with red wax seal
        p.r(12, 9, 6, 5, OK.o);
        p.r(13, 10, 4, 3, PA.h); p.p(13, 10, PA.g); p.r(13, 12, 4, 1, PA.m);
        p.p(14, 11, PA.d); p.p(16, 10, PA.d);
        p.p(15, 12, CR.h); // wax seal
      }
    }),

  candles: (v, _alt, M) =>
    // Hammered iron saucer dish with three burnt-down beeswax stubs, curled charred wicks, and spilled wax drips.
    M(12, 12, (p) => {
      p.r(0, 11, 12, 1, "rgba(0,0,0,0.48)");
      // dark wrought-iron saucer body contrasting crisply against pale pooled wax decals
      p.r(0, 8, 12, 3, FE.o);
      p.r(1, 9, 10, 1, FE.d); p.r(1, 9, 4, 1, FE.l); p.p(1, 9, FE.h); p.r(8, 9, 3, 1, FE.c);
      p.r(2, 10, 8, 1, FE.o); p.r(3, 10, 3, 1, FE.d);
      p.p(11, 9, FE.m); // thumb-loop glint
      // pooled wax inside dish
      p.r(2, 8, 8, 1, PA.m); p.p(4, 8, PA.h);
      const heights: [number, number][] = v === 1 ? [[2, 5], [5, 6], [8, 3]] : [[2, 6], [5, 2], [8, 4]];
      for (const [cx, cy] of heights) {
        const ch = 9 - cy;
        p.r(cx, cy, 2, ch, PA.m);
        p.r(cx, cy, 1, ch, PA.h);
        p.p(cx, cy, PA.g); // melted cup rim
        p.p(cx + 1, cy + 1, PA.d); // side shadow
        p.p(cx, cy - 1, "#1e1610"); // burnt wick
        if (ch >= 4) p.p(cx + 1, cy + 2, PA.h); // running wax bead
      }
      // thick melted wax dripping over the front rim
      p.p(4, 9, PA.g); p.p(4, 10, PA.h); p.p(5, 10, PA.l);
      p.p(9, 9, PA.h);
    }),

  stairpost: (v, _alt, M) =>
    M(12, 19, (p) => {
      const g = (t: number) => { const c = stairRGB(t); return rgb(c[0], c[1], c[2]); };
      if (!(v & 1)) {
        p.o(0, 0, 12, 8, g(132), OUT);
        p.r(1, 1, 10, 1, g(168)); p.r(1, 2, 1, 5, g(154)); p.r(1, 6, 10, 1, g(108));
        p.p(4, 3, g(146)); p.p(8, 4, g(114)); p.p(9, 5, g(102));
        p.o(1, 7, 10, 12, g(74), OUT);
        p.r(2, 8, 8, 1, g(44)); p.r(2, 9, 1, 9, g(100)); p.r(9, 9, 1, 9, g(54));
        p.r(2, 13, 8, 1, g(40)); p.p(6, 10, g(50)); p.p(6, 11, g(50)); p.p(4, 15, g(50)); p.p(4, 16, g(50));
        p.r(2, 17, 8, 1, g(52)); p.p(3, 17, "#4e3c2a"); p.p(7, 17, "#5a4630"); p.p(2, 16, MS.m); p.p(3, 16, MS.d);
      } else {
        p.o(1, 7, 10, 12, g(70), OUT);
        p.r(1, 7, 10, 2, OUT); p.r(1, 6, 5, 1, OUT); p.r(1, 5, 3, 1, OUT);
        p.r(2, 7, 4, 1, g(144)); p.r(2, 6, 2, 1, g(156)); p.r(2, 8, 7, 1, g(126));
        p.r(6, 9, 4, 1, g(108)); p.p(9, 9, OUT); p.p(5, 8, g(84)); p.p(4, 7, g(96));
        p.r(2, 10, 1, 8, g(96)); p.r(9, 10, 1, 8, g(50)); p.r(2, 13, 8, 1, g(38));
        p.p(7, 10, g(46)); p.p(7, 11, g(46)); p.p(6, 12, g(46)); p.p(5, 15, g(50)); p.p(5, 16, g(50));
        p.r(2, 17, 8, 1, g(50)); p.p(4, 17, "#5a4630"); p.p(8, 17, "#4e3c2a"); p.p(8, 16, MS.d);
      }
      web(p, [[2, 9, 0.16], [3, 9, 0.12]]);
    }),

  staircheek: (_v, _alt, M) => M(2, 2, () => {}),
  stairfall: (_v, _alt, M) => M(40, 11, (p) => paintStairFall(p)),
  stairlight: (_v, _alt, M) => M(2, 2, () => {}),
};
