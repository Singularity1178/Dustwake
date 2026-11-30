// Surface prop sprites (trees, rocks, foliage, ruins in the wild, the buried
// gate) plus the dungeon's collapsed-gate rock piles, which share the stone and
// overgrowth helpers. Registered into PROP_ART by art/props.ts.
import type { Pen, Rng } from "../util";
import { S, WD, IR } from "./palette";
import { stoneBlob, type PropArt } from "./common";
import { MOSS, mossOver, ivyOn, tufts, fernTuft, leafBlob } from "./overgrowth";
import { TREE_ART } from "./trees";
import { paintRock, rockForm, ROCK_SEEDS, IRONSTONE, ORE } from "./rocks";
import { paintStairHead, paintRockPile } from "./fall";

// overgrowth helpers (moss, ivy, tufts, ferns, leaf blobs): art/overgrowth.ts

/** What a rock leaves when it is broken up: a few angular chips, lit on top, and grit between them (flecked with ore for a vein). */
function shards(p: Pen, r: Rng, ore: boolean) {
  for (let i = 0; i < 7; i++) p.p(1 + ((r() * 16) | 0), 3 + ((r() * 5) | 0), ore && i % 3 === 0 ? ORE[1] : i % 2 ? S.d : S.m);
  ([[1, 4, 4], [7, 2, 3], [12, 5, 4], [6, 6, 3], [14, 2, 2]] as [number, number, number][]).forEach(([x, y, w], i) => {
    const ox = x + ((r() * 2) | 0);
    p.r(ox, y + 1, w, 1, S.d); p.r(ox, y, w - 1, 1, S.l); p.p(ox, y, S.h); p.p(ox + w - 1, y + 1, S.o);
    if (ore && i % 2 === 0) p.p(ox + 1, y, ORE[2]);
  });
}

export const SURFACE_PROP_ART: Record<string, PropArt> = {
  // ---------- surface
  // The tree and its stumps are drawn together (art/trees.ts) so that all three have the same trunk.
  tree: TREE_ART.tree,
  // An iron vein: a broken tooth of dark ironstone standing out of the ground, a shelf against it and a piece
  // fallen from it. The ore is in the rock, not on it: rust-red seams run through the mass and show on every
  // face they cut, with brighter metal where a seam is richest and rust washed down the stone beneath.
  ironore: (v, alt, M) => {
    if (alt) return M(18, 8, (p, r) => shards(p, r, true));
    return M(22, 18, (p, r) => {
      p.r(3, 15, 17, 2, "rgba(0,0,0,0.35)"); p.r(5, 17, 14, 1, "rgba(0,0,0,0.35)");
      paintRock(p, r, 22, 18, rockForm("ironore", ROCK_SEEDS.ironore[v % ROCK_SEEDS.ironore.length]), { ramp: IRONSTONE, cracks: 1, ore: { cols: ORE, seams: 2, pockets: 1 } });
      tufts(p, r, 1, 17, 20, 3);
    });
  },
  // A rock to be broken for stone: one angular block with clean faces (a lit top, a front, a side in shade), a
  // piece or two already split from it, and fractures down its lit faces. Four shapes; the forest's (2, 3) are mossed.
  rock: (v, alt, M) => {
    if (alt) return M(18, 8, (p, r) => shards(p, r, false));
    return M(22, 18, (p, r) => {
      p.r(3, 15, 17, 2, "rgba(0,0,0,0.35)"); p.r(5, 17, 14, 1, "rgba(0,0,0,0.35)");
      paintRock(p, r, 22, 18, rockForm("rock", ROCK_SEEDS.rock[v % ROCK_SEEDS.rock.length]), { cracks: 2, moss: v >= 2 ? { cols: MOSS, dens: 0.6 } : undefined });
      tufts(p, r, 1, 17, 20, v >= 2 ? 5 : 2);
    });
  },
  torch_post: (_v, alt, M) => M(8, 20, (p) => {
    p.r(1, 18, 6, 2, S.o); p.r(3, 6, 2, 13, WD.m); p.r(3, 6, 1, 13, WD.l);
    p.r(2, 3, 4, 3, IR.m); p.r(2, 3, 4, 1, IR.l);
    if (!alt) p.r(3, 2, 2, 2, "#120e0c"); else p.g(3, 2, 2, 2, "#ff9a3a");
  }),
  cart: (_v, _alt, M) => M(34, 22, (p) => {
    p.r(2, 19, 30, 3, "rgba(0,0,0,0.35)");
    p.o(3, 6, 24, 9, WD.m, WD.o); p.r(4, 7, 22, 1, WD.l); for (let x = 7; x < 26; x += 6) p.r(x, 8, 1, 6, WD.d);
    p.o(6, 12, 10, 10, WD.d, WD.o); p.r(10, 16, 2, 2, IR.m);
    p.r(26, 9, 8, 2, WD.m); p.r(20, 16, 9, 4, WD.o); p.r(21, 17, 7, 2, WD.d); // toppled second wheel
  }),
  // The buried surface gate: no arch, no opening. A low grassy swell where the
  // arch top lies, with one weathered lintel corner just breaking the turf.
  // The head of the old stair, by how far it has been dug (the variant is its dig stage, content/digging.ts;
  // the pictures are art/fall.ts).
  buriedgate: (v, _alt, M) => M(72, 58, (p, r) => paintStairHead(p, r, v)),
  // ---------- surface overgrowth
  bush: (v, _alt, M) => M(22, 17, (p, r) => {
    const pal = [[MOSS[0], "#2e5226", "#3e6a30", "#5a8a40"], ["#24361a", "#365022", "#4a6a2c", "#6a8a3e"], ["#1a3226", "#284a34", "#386442", "#4e8456"], ["#22381c", "#335026", "#466a30", "#628a3c"]][v & 3];
    p.r(4, 14, 14, 3, "rgba(0,0,0,0.3)");
    leafBlob(p, r, 11, 10, 7, pal); leafBlob(p, r, 6, 11, 5, pal); leafBlob(p, r, 16, 11, 5, pal); leafBlob(p, r, 10, 6, 5, pal);
    if ((v & 3) === 3) for (let i = 0; i < 5; i++) p.p(4 + ((r() * 14) | 0), 5 + ((r() * 8) | 0), r() < 0.5 ? "#a83040" : "#d04858");
    if ((v & 3) === 1) for (let i = 0; i < 4; i++) p.p(4 + ((r() * 14) | 0), 4 + ((r() * 8) | 0), "#d8d0e8");
  }),
  fern: (v, _alt, M) => M(20, 13, (p, r) => {
    const cols = v & 1 ? ["#2e5226", "#4a7a32", "#6a9a44"] : ["#28482a", "#3e6a3a", "#5a8a4e"];
    const fronds = 5 + (v % 3);
    for (let f = 0; f < fronds; f++) {
      const a = Math.PI * (0.08 + (0.84 * f) / (fronds - 1)) + (r() - 0.5) * 0.2, len = 6 + ((r() * 4) | 0);
      for (let s = 1; s <= len; s++) {
        const fx = 10 - Math.cos(a) * s, fy = 12 - Math.sin(a) * s * 0.9 + (s * s) / (len * 2.2);
        p.p(Math.round(fx), Math.round(fy), cols[0]);
        if (s > 1 && s < len) { p.p(Math.round(fx), Math.round(fy) - 1, cols[1]); if (s % 2 === 0) p.p(Math.round(fx - Math.sin(a)), Math.round(fy + Math.cos(a)) - 1, cols[2]); }
      }
    }
    p.p(10, 12, "#2a3a1c");
  }),
  tallgrass: (v, _alt, M) => M(16, 13, (p, r) => {
    const cols = ["#4e7a3a", "#628e44", "#3a5e2c", "#76984c", "#8a9a50"];
    const k = 9 + (v % 3) * 2;
    for (let i = 0; i < k; i++) {
      const bx = 2 + ((r() * 12) | 0), h = 5 + ((r() * 7) | 0), lean = r() < 0.5 ? -1 : 1;
      for (let j = 0; j < h; j++) p.p(bx + (j > h * 0.55 ? lean : 0) + (j > h * 0.85 ? lean : 0), 12 - j, cols[(r() * 4) | 0]);
      if (v === 2 && r() < 0.4) p.p(bx + lean * 2, 12 - h, "#b0a060");
    }
  }),
  sapling: (v, _alt, M) => M(14, 22, (p, r) => {
    const pal = v & 1 ? ["#24361a", "#365022", "#4a6a2c", "#6a8a3e"] : ["#1e3a1c", "#2e5226", "#3e6a30", "#5a8a40"];
    p.r(4, 20, 6, 2, "rgba(0,0,0,0.3)");
    p.r(7, 9, 1, 12, WD.m); p.p(6, 13, WD.l); p.p(8, 15, WD.d);
    leafBlob(p, r, 7, 7, 4, pal); leafBlob(p, r, 4, 10, 3, pal); leafBlob(p, r, 10, 9, 3, pal);
  }),
  stump: TREE_ART.stump,
  log: (v, alt, M) => {
    if (alt) return M(30, 9, (p, r) => {
      for (let i = 0; i < 6; i++) { const x = (r() * 24) | 0, y = 3 + ((r() * 5) | 0); p.r(x, y, 4, 1, WD.m); p.p(x, y, WD.l); p.p(x + 3, y + 1, WD.o); }
      mossOver(p, r, 2, 4, 24, 4, 0.12);
    });
    return M(36, 16, (p, r) => {
      p.r(3, 13, 30, 3, "rgba(0,0,0,0.32)");
      p.o(3, 4, 28, 10, WD.d, WD.o);
      for (let x = 4; x < 30; x++) { p.p(x, 5, r() < 0.6 ? WD.l : WD.m); if (r() < 0.3) p.p(x, 6 + ((r() * 6) | 0), WD.o); p.p(x, 12, "#2a1c10"); }
      // cut end: growth rings
      p.o(29, 4, 6, 10, "#8a6a44", WD.o); p.r(31, 7, 2, 4, "#6a4e30"); p.p(31, 8, "#a08050"); p.p(32, 10, WD.d);
      if (v & 1) { p.r(10, 1, 2, 4, WD.m); p.p(10, 0, WD.l); } else { p.r(18, 13, 1, 3, WD.d); }
      mossOver(p, r, 4, 4, 24, 4, 0.4);
      if (v % 3 === 2) { p.r(14, 9, 3, 2, "#c8b088"); p.p(14, 9, "#e0d0a8"); p.r(19, 10, 2, 1, "#c8b088"); }
      ivyOn(p, r, 6 + ((v * 7) % 14), 4, 8);
      tufts(p, r, 2, 14, 30, 6);
    });
  },
  // Scenery, not a resource: an old stone long settled, broad and many-faced with its shoulders worn off, under moss.
  boulder: (v, _alt, M) => M(28, 22, (p, r) => {
    p.r(3, 18, 22, 4, "rgba(0,0,0,0.32)");
    paintRock(p, r, 28, 22, rockForm("boulder", ROCK_SEEDS.boulder[v % ROCK_SEEDS.boulder.length]), { cracks: 1, moss: { cols: MOSS, dens: 0.75 } });
    tufts(p, r, 1, 20, 26, 6);
  }),
  // Bedrock breaking the surface: one tilted mass with ledges stepping down either side of it.
  outcrop: (v, _alt, M) => M(48, 32, (p, r) => {
    p.r(4, 27, 40, 5, "rgba(0,0,0,0.32)");
    paintRock(p, r, 48, 32, rockForm("outcrop", ROCK_SEEDS.outcrop[v % ROCK_SEEDS.outcrop.length]), { cracks: 4, moss: { cols: MOSS, dens: 0.7 } });
    fernTuft(p, r, 3, 30); fernTuft(p, r, 42, 30); tufts(p, r, 2, 30, 44, 10);
  }),
  // ---------- remains breaking the surface
  wallstub: (v, _alt, M) => M(34, 24, (p, r) => {
    p.r(2, 21, 30, 3, "rgba(0,0,0,0.3)");
    // two or three courses of dressed stone; the top is broken and uneven
    const tops = [5, 3, 6, 9, 4, 7, 11, 8][v & 7];
    for (let c = 0; c < 4; c++) {
      const bx = 2 + c * 8, top = c === 1 ? tops - 2 : tops + ((c * 5 + v * 3) % 4) * 2;
      for (let y = top; y < 21; y += 4) {
        const off = ((y >> 2) & 1) * 3;
        p.o(bx + off - 1, y, 9, 5, (c + (y >> 2)) & 1 ? "#6a645c" : "#5e5850", "#24201e");
        p.r(bx + off, y + 1, 7, 1, "#8a847a");
      }
    }
    // earth heaped against its foot, moss on the broken top, ivy hanging down
    for (let x = 0; x < 34; x++) { const h = 3 + Math.round(Math.sin(x * 0.4 + v) * 1.5 + r() * 2); p.r(x, 21 - h, 1, h, x & 1 ? "#5a4630" : "#6a5440"); p.p(x, 21 - h, "#4e7a3a"); }
    mossOver(p, r, 1, tops - 2, 32, 6, 0.6);
    ivyOn(p, r, 7 + (v & 1) * 12, tops, 12); ivyOn(p, r, 24 - (v & 1) * 10, tops + 2, 9);
    tufts(p, r, 0, 22, 34, 7);
  }),
  masonry: (v, _alt, M) => M(24, 20, (p, r) => {
    p.r(2, 17, 20, 3, "rgba(0,0,0,0.3)");
    // a dressed block, fallen and leaning, half sunk into the soil
    const lean = v & 1 ? 1 : -1;
    for (let y = 2; y < 16; y++) {
      const sh = Math.round(((y - 2) / 14) * 3 * lean), x0 = 4 + sh;
      p.r(x0, y, 15, 1, y === 2 ? "#24201e" : y < 6 ? "#8a847a" : "#6a645c");
      p.p(x0, y, "#24201e"); p.p(x0 + 14, y, "#24201e");
      if (y === 9) p.r(x0 + 2, y, 9, 1, "#4e4a44");
    }
    p.r(9, 6, 1, 6, "#4e4a44");
    for (let x = 1; x < 23; x++) { const h = 2 + ((r() * 3) | 0); p.r(x, 17 - h, 1, h, x & 1 ? "#5a4630" : "#6a5440"); }
    mossOver(p, r, 3, 2, 17, 6, 0.6); ivyOn(p, r, 6 + v * 3, 3, 10);
    tufts(p, r, 0, 18, 24, 6);
  }),
  stoneslab: (v, _alt, M) => M(30, 13, (p, r) => {
    // a paving slab lying flush with the turf, cracked across, grass creeping over its edges
    p.o(2, 2, 26, 9, "#6e685e", "#2a2420"); p.r(3, 3, 24, 1, "#8a847a");
    p.line(10 + v * 4, 2, 15 + v * 2, 10, "#2a2420"); p.p(16 + v * 2, 7, "#4e4a44");
    mossOver(p, r, 3, 3, 24, 7, 0.28);
    for (let x = 0; x < 30; x++) { if (r() < 0.45) p.p(x, 1 + ((r() * 2) | 0), "#4e7a3a"); if (r() < 0.55) p.p(x, 10 + ((r() * 2) | 0), r() < 0.5 ? "#3a5e2c" : "#628e44"); }
    tufts(p, r, 0, 12, 8, 3); tufts(p, r, 22, 12, 8, 3);
  }),
  cairn: (v, _alt, M) => M(18, 22, (p, r) => {
    p.r(2, 19, 14, 3, "rgba(0,0,0,0.3)");
    stoneBlob(p, 1, 13, 16, 8, r); stoneBlob(p, 3, 8, 12, 7, r); stoneBlob(p, 5, 4, 8, 6, r);
    if (v & 1) stoneBlob(p, 7, 1, 5, 4, r);
    mossOver(p, r, 2, 4, 14, 12, 0.35);
    tufts(p, r, 0, 21, 18, 5);
  }),
  standingstone: (v, _alt, M) => M(16, 32, (p, r) => {
    p.r(2, 29, 12, 3, "rgba(0,0,0,0.32)");
    const lean = v & 1 ? 1 : 0;
    for (let y = 2; y < 29; y++) {
      const w = y < 5 ? 6 + y : y > 24 ? 12 : 11, x0 = Math.round(8 - w / 2 + (lean * (29 - y)) / 9);
      p.r(x0, y, w, 1, "#24201e");
      p.r(x0 + 1, y, w - 2, 1, y < 6 ? "#8a8478" : (y * 7 + v) % 9 === 0 ? "#4e4a44" : "#6a645c");
      p.p(x0 + 1, y, "#8a8478"); p.p(x0 + w - 2, y, "#4e4a44");
    }
    for (let i = 0; i < 6; i++) p.p(5 + ((r() * 6) | 0), 8 + ((r() * 16) | 0), "#a0a070");
    mossOver(p, r, 3, 2, 10, 8, 0.45); mossOver(p, r, 2, 22, 12, 6, 0.5);
    ivyOn(p, r, 6 + lean * 2, 10, 18);
    tufts(p, r, 0, 31, 16, 6);
  }),
  statue_toppled: (v, _alt, M) => M(38, 18, (p, r) => {
    p.r(2, 15, 34, 3, "rgba(0,0,0,0.32)");
    // the body lies on its side, sunk to the shoulders; the head rolled clear
    p.o(4, 5, 22, 10, "#6a645c", "#24201e"); p.r(5, 6, 20, 2, "#8a847a");
    p.r(8, 9, 12, 1, "#4e4a44"); p.r(22, 7, 1, 7, "#4e4a44"); p.r(6, 12, 3, 2, "#5e5850");
    p.o(27, 8, 7, 7, "#6a645c", "#24201e"); p.r(28, 9, 5, 2, "#8a847a"); p.p(29, 11, "#24201e"); p.p(32, 11, "#24201e");
    if (v & 1) { p.r(4, 2, 4, 4, "#24201e"); p.r(5, 3, 2, 2, "#6a645c"); }
    for (let x = 0; x < 38; x++) { const h = 1 + ((r() * 3) | 0); p.r(x, 15 - h, 1, h, x & 1 ? "#5a4630" : "#6a5440"); }
    mossOver(p, r, 4, 5, 22, 5, 0.6); mossOver(p, r, 27, 8, 7, 3, 0.5);
    ivyOn(p, r, 12, 5, 9); ivyOn(p, r, 20, 6, 7);
    tufts(p, r, 0, 16, 38, 8);
  }),
  capstone: (v, _alt, M) => M(16, 10, (p, r) => {
    // the squared top of a buried block, just breaking the soil; grass laps its edges
    p.r(2, 3, 11, 5, "#24201e"); p.r(3, 3, 9, 3, "#6e685e"); p.r(3, 3, 9, 1, "#8a847a");
    if (v & 1) { p.p(11, 4, "#24201e"); p.p(3, 5, "#4e4a44"); }
    mossOver(p, r, 3, 3, 9, 3, 0.4);
    for (let x = 0; x < 16; x++) if (r() < 0.6) p.p(x, 7 + ((r() * 2) | 0), r() < 0.5 ? "#3a5e2c" : "#4e7a3a");
    tufts(p, r, 0, 9, 16, 4);
  }),
  // ---------- dungeon: the collapsed surface gate
  rockpile: (v, _alt, M) => M(26, 26, (p) => paintRockPile(p, v)),
};
