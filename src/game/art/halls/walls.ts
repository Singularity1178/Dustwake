// The halls' walls (content/halls.ts HW), a pixel at a time: the south-facing
// elevation of each room's masonry, and the coping stones seen from above along
// every side of a wall that meets a floor. Presentation only.
//
// A face is one tile: rows 0..2 its capping stones, 3..13 the wall itself,
// 14..15 the plinth. Twenty years show on all of them: water has run down from
// the vault, mortar has failed, facing stones have dropped out, and moss climbs
// from the foot wherever it stays damp.
import { hash2 } from "../../util";
import { HW, HALL_ANCHORS as A } from "../../content/halls";
import { type C3, add, course, cobbles, mix, mod, vn } from "./noise";

interface WallLook {
  /** Capping stones: along the head of a face and round every side seen from above. */
  cap: C3;
  plinth: C3;
  joint: C3;
  /** The wall itself, rows 3..13. */
  body: (wx: number, ly: number, ty: number) => C3;
  /** How much water, spalling and moss the face has taken. */
  damp: number; spall: number; moss: number;
}

const blocks = (wx: number, ly: number, ty: number, H: number, L: number, base: C3, joint: C3, spread: number, seed: number): C3 => {
  const s = course(wx, ly - 3 + ty * 64 * H, H, L, Math.floor(L / 3), seed);
  if (s.v === s.h - 1 || s.u === s.w - 1) return joint;
  const t = (hash2(s.id, 2, seed + 3) - 0.5) * spread;
  let k = 0;
  if (s.v === 0 || s.u === 0) k = 10; else if (s.v === s.h - 2 || s.u === s.w - 2) k = -8;
  return add(base, t + k);
};

function royal(wx: number, ly: number, ty: number): C3 {
  // pilasters every three tiles, set out from the axis, under a course that was once gilt
  const p = mod(wx - A.axisX - 24 + 5, 48);
  if (ly === 3) return hash2(wx >> 2, ty, 301) < 0.24 ? [76, 68, 66] : mod(wx, 4) === 0 ? [196, 160, 78] : [150, 116, 52];
  if (ly === 4) return [48, 40, 40];
  if (p < 10) {
    if (ly === 5) return [138, 128, 134];
    if (ly === 6 || ly === 13) return p === 0 || p === 9 ? [76, 70, 80] : [112, 104, 112];
    if (p === 0 || p === 9) return [46, 40, 50];
    return p === 1 ? [126, 116, 124] : p >= 7 ? [68, 62, 74] : p === 3 || p === 5 ? [82, 75, 86] : [106, 98, 108];
  }
  if (p === 10 || p === 11 || p === 47) return [46, 40, 50];
  return blocks(wx, ly - 2, ty, 6, 18, [86, 76, 86], [44, 38, 48], 12, 302);
}

function colonnade(wx: number, ly: number, ty: number): C3 {
  // blind arches, one every two tiles, with a dressed ring of stones over each
  const d = Math.abs(mod(wx - A.axisX, 32) - 15.5);
  const top = 5 + (d < 8 ? 7.5 - Math.sqrt(Math.max(0, 56 - d * d * 0.9)) : 99);
  if (ly >= top) {
    if (ly < top + 1) return [26, 25, 36];
    const shade = d > 6 ? -5 : 0;
    return add(blocks(wx, ly, ty, 4, 11, [48, 50, 66], [32, 32, 44], 8, 311), shade + (ly < top + 3 ? -10 : 0));
  }
  if (d < 9.5 && ly >= top - 2) return Math.floor(d) % 4 === 3 ? [48, 48, 62] : [108, 108, 126];
  return blocks(wx, ly, ty, 5, 15, [78, 80, 96], [40, 40, 52], 12, 312);
}

/** The signs cut into the translocation room's panels, 5 x 7. */
const SIGNS = [
  ["..#..", ".#.#.", "#...#", "..#..", "..#..", ".#.#.", "#...#"],
  ["#####", "..#..", ".###.", "#.#.#", ".###.", "..#..", "..#.."],
  [".###.", "#...#", "#.#.#", "#..##", "#....", "#...#", ".###."],
  ["#...#", ".#.#.", "..#..", "#####", "..#..", ".#.#.", "..#.."],
  ["..#..", ".###.", "#.#.#", "..#..", "#.#.#", ".###.", "..#.."],
];

function arcane(wx: number, ly: number, ty: number): C3 {
  const x = wx - A.circle.x + 12, k = Math.floor(x / 24), u = mod(x, 24);
  if (ly === 3) return [92, 88, 120];
  if (ly === 4 || ly === 13) return [34, 32, 48];
  if (u < 3) return u === 0 ? [88, 86, 112] : u === 1 ? [66, 66, 90] : [34, 32, 48];
  if (u === 3 || u === 23) return [32, 30, 46];
  let c: C3 = add([52, 54, 74], (hash2(k, ty, 321) - 0.5) * 12 + (hash2(wx >> 1, ly >> 1, 322) < 0.12 ? 6 : 0));
  if (ly === 5 || u === 4) c = add(c, -8);
  const gx = u - 11, gy = ly - 5;
  if (gx >= 0 && gx < 5 && gy >= 0 && gy < 7) {
    const sign = SIGNS[Math.floor(hash2(k, ty, 323) * SIGNS.length)];
    if (sign[gy][gx] === "#") return hash2(k, 7, 324) < 0.22 ? [150, 118, 214] : [110, 100, 148];
    if (gy > 0 && sign[gy - 1][gx] === "#") return [30, 28, 42];
  }
  return c;
}

function wainscot(wx: number, ly: number, ty: number): C3 {
  if (ly <= 6) {
    // old plaster, browned, and come away from the laths here and there
    const bare = vn(wx, ly * 2 + ty * 40, 9, 331);
    if (bare > 0.7) return bare > 0.74 && mod(ly, 2) === 0 ? [88, 62, 38] : [44, 34, 28];
    return add([122, 108, 86], (vn(wx, ly + ty * 20, 13, 332) - 0.5) * 26 - (ly === 3 ? 14 : 0));
  }
  if (ly === 7) return [128, 92, 56];
  if (ly === 8) return [42, 28, 18];
  const u = mod(wx, 14), k = Math.floor(wx / 14);
  const t = (hash2(k, ty, 333) - 0.5) * 12;
  if (u < 2) return add([86, 58, 36], u === 0 ? 10 : -6);
  if (u === 2 || u === 13 || ly === 13) return [40, 26, 17];
  if (ly === 9 || u === 3) return [44, 29, 18];
  if (ly === 12 || u === 12) return add([100, 70, 44], t);
  return add([70, 47, 29], t + (hash2(wx, ly >> 2, 334) < 0.2 ? -6 : 0));
}

function forge(wx: number, ly: number, ty: number): C3 {
  const row = Math.floor((ly - 3) / 4), off = row & 1 ? 4 : 0;
  const bx = Math.floor((wx + off) / 9);
  let c: C3;
  if (mod(wx + off, 9) === 8 || mod(ly - 3, 4) === 3) c = [44, 34, 30];
  else {
    const t = (hash2(bx, row + ty * 5, 341) - 0.5) * 24;
    c = [104 + t, 62 + t * 0.6, 46 + t * 0.4];
    if (mod(ly - 3, 4) === 0) c = add(c, 12);
    if (hash2(bx, row + ty * 5, 342) < 0.1) c = add(c, -26); // a burnt header
  }
  // smoke: thickest over the smelter, and hanging under the cap all along
  const smoke = Math.max(0, 1 - Math.abs(wx - 96) / 54) * 0.78 + Math.max(0, (8 - ly) / 8) * 0.42 + (vn(wx, ly, 8, 343) - 0.5) * 0.3;
  return smoke > 0 ? mix(c, [18, 15, 16], Math.min(0.82, smoke)) : c;
}

function niche(wx: number, ly: number, ty: number): C3 {
  const dx = wx + 0.5 - A.chapelX, k = Math.floor((dx + 16) / 32), d = Math.abs(mod(dx + 16, 32) - 16);
  const top = 4 + d * 1.15; // a pointed head
  if (d < 6 && ly >= top && ly <= 12) {
    if (ly < top + 1) return [34, 24, 20];
    // a stub of candle left on the sill of some
    if (hash2(k, ty, 351) < 0.55 && d < 1.5 && ly >= 10) return ly === 10 && d < 0.6 ? [70, 52, 40] : [196, 184, 156];
    return [52 - d, 40 - d, 34 - d];
  }
  if (ly === 13 && d < 7) return [142, 118, 88];
  if (d < 7.5 && ly >= top - 1.5 && ly < 13) return [136, 114, 86];
  return blocks(wx, ly, ty, 5, 14, [100, 82, 62], [56, 44, 34], 14, 352);
}

function frieze(wx: number, ly: number, ty: number): C3 {
  if (ly === 3 || ly === 7) return [52, 46, 54];
  if (ly >= 4 && ly <= 6) {
    // a running key pattern, broken where facing has dropped
    if (hash2(wx >> 4, ty, 361) < 0.12) return [46, 40, 44];
    const u = mod(wx - A.axisX, 8), v = ly - 4;
    const cut = (v === 0 && u > 0 && u < 6) || (v === 1 && (u === 1 || u === 5 || u === 3)) || (v === 2 && (u === 1 || u === 3 || u === 4 || u === 5));
    return cut ? [62, 54, 64] : [132, 122, 126];
  }
  return blocks(wx, ly + 2, ty, 4, 16, [108, 100, 104], [58, 52, 60], 12, 362);
}

function strong(wx: number, ly: number, ty: number): C3 {
  if (ly === 5 || ly === 6 || ly === 11 || ly === 12) {
    const top = ly === 5 || ly === 11;
    if (mod(wx, 9) === 4) return top ? [150, 138, 120] : [36, 30, 30];
    const rust = vn(wx, ly + ty * 9, 5, 371) > 0.6;
    return add(rust ? [100, 62, 40] : [72, 68, 70], top ? 12 : -12);
  }
  return blocks(wx, ly, ty, 6, 22, [72, 78, 90], [36, 38, 48], 12, 372);
}

function pegrail(wx: number, ly: number, ty: number): C3 {
  if (ly === 6) return [132, 98, 62];
  if (ly === 7) return [84, 58, 36];
  if (ly === 8 && mod(wx, 7) < 2) return [66, 46, 30];
  if (ly === 9 && mod(wx, 7) === 0) {
    return hash2(Math.floor(wx / 7), ty, 381) < 0.18 ? [150, 156, 164] : [40, 32, 28]; // a buckle still hanging
  }
  if (ly === 8) return [34, 30, 30];
  const c = blocks(wx, ly, ty, 5, 13, [86, 80, 76], [46, 42, 42], 14, 382);
  // rust run down from the pegs
  if (ly > 9 && mod(wx, 7) < 1 && hash2(Math.floor(wx / 7), ty, 383) < 0.5 && ly < 10 + hash2(wx, ty, 384) * 5) return mix(c, [112, 62, 34], 0.5);
  return c;
}

function billet(wx: number, ly: number, ty: number): C3 {
  if (ly <= 6) return blocks(wx, ly, ty, 4, 12, [84, 74, 64], [46, 39, 34], 16, 391);
  if (ly === 7) return [124, 90, 56];
  const u = mod(wx, 7), k = Math.floor(wx / 7);
  // a board sprung or gone
  if (hash2(k, ty, 392) < 0.06 && ly > 8 + hash2(k, ty, 393) * 3) return [24, 18, 15];
  if (u === 6 || ly === 8) return [40, 28, 18];
  return add([78, 54, 35], (hash2(k, ty, 394) - 0.5) * 20 + (u === 0 ? 10 : 0) + (ly === 10 && u === 3 ? -34 : 0));
}

function dungeon(wx: number, ly: number, ty: number): C3 {
  const k = cobbles(wx, (ly + ty * 29) * 1.35, 8, 401);
  let c: C3;
  if (k.d2 - k.d1 < 1.3) c = [30, 28, 30];
  else {
    const t = (hash2(k.id, 1, 402) - 0.5) * 20;
    c = add([70, 68, 70], t - (k.dx + k.dy) * 1.9);
  }
  // green slime where the water never stops
  const run = vn(wx, ly * 0.3 + ty * 11, 6, 403) + (ly - 8) * 0.018;
  if (run > 0.66) c = mix(c, [42, 66, 44], Math.min(0.75, (run - 0.66) * 4));
  // an iron ring, and the stain under it
  const r = mod(wx - 8, 44), pick = hash2(Math.floor((wx - 8) / 44), ty, 404) < 0.7;
  if (pick) {
    if (r < 5 && ly >= 6 && ly <= 10) {
      const ring = (ly === 6 || ly === 10) ? r > 0 && r < 4 : r === 0 || r === 4;
      if (ring) return ly < 8 ? [128, 124, 128] : [86, 74, 68];
    }
    if (r === 2 && ly === 5) return [140, 134, 138];
    if (r === 2 && ly > 10) return mix(c, [104, 60, 38], 0.55);
  }
  return c;
}

function scullery(wx: number, ly: number, ty: number): C3 {
  if (ly <= 7) {
    const off = vn(wx, ly * 2 + ty * 31, 11, 411);
    if (off > 0.68) { // limewash down to the brick
      if (mod(ly, 3) === 2 || mod(wx + (Math.floor(ly / 3) & 1) * 4, 8) === 7) return [52, 40, 34];
      return [108, 66, 48];
    }
    const grease = Math.max(0, 1 - Math.abs(wx - 976) / 60) * 0.7;
    return mix(add([146, 134, 112], (vn(wx, ly + ty * 9, 15, 412) - 0.5) * 24), [40, 32, 28], grease);
  }
  if (ly === 8) return [58, 48, 40];
  const u = mod(wx, 5), v = mod(ly - 9, 5), k = Math.floor(wx / 5), r = Math.floor((ly - 9) / 5);
  if (u === 4 || v === 4) return [52, 46, 40];
  if (hash2(k, r + ty * 7, 413) < 0.07) return [88, 62, 48]; // a tile gone
  return add([82, 112, 108], (hash2(k, r + ty * 7, 414) - 0.5) * 22 + (u === 0 && v === 0 ? 40 : 0));
}

function rough(wx: number, ly: number, ty: number): C3 {
  const s = course(wx, ly - 3 + ty * 64, 4, 10, 6, 421);
  const hh = s.v === s.h - 1 || s.u === s.w - 1;
  if (hh) return [38, 32, 32];
  const t = (hash2(s.id, 2, 422) - 0.5) * 24;
  const corner = (s.u === 0 || s.u === s.w - 2) && s.v === 0;
  if (corner) return [48, 42, 40];
  return add([80, 71, 66], t + (s.v === 0 ? 9 : s.v === s.h - 2 ? -7 : 0));
}

// ---- the works (works.ts)

function ribbed(wx: number, ly: number, ty: number): C3 {
  // black stone between ribs, with a channel let into it at the height of a hand: mana was led round the walls once
  const u = mod(wx, 28), k = Math.floor(wx / 28);
  if (ly === 3) return [84, 80, 104];
  if (ly === 4) return [28, 26, 38];
  if (u < 5) return u === 0 ? [92, 88, 114] : u === 4 ? [36, 34, 48] : ly === 7 || ly === 10 ? [58, 55, 74] : [72, 69, 90];
  if (u === 5) return [24, 22, 33];
  if (ly === 8 || ly === 9) {
    const lit = vn(wx, ty * 5, 15, 461);
    if (ly === 9) return [40, 36, 54];
    return lit > 0.68 ? mix([44, 34, 68], [146, 110, 222], Math.min(1, (lit - 0.68) * 5)) : [22, 19, 32];
  }
  if (ly === 7 || ly === 10) return [66, 62, 82];
  return add([45, 43, 58], (hash2(k, ly > 9 ? ty + 9 : ty, 462) - 0.5) * 9 + (hash2(wx >> 1, ly, 463) < 0.1 ? 6 : 0));
}

function larder(wx: number, ly: number, ty: number): C3 {
  // a rail of hooks, and the storekeeper's tallies scratched under it
  const u = mod(wx, 11), k = Math.floor(wx / 11);
  if (ly === 5) return hash2(k, ty, 471) < 0.12 ? [44, 36, 30] : [104, 74, 46];
  if (ly === 6) return u === 5 ? [138, 134, 138] : [58, 41, 27];
  if (ly === 7 && u === 5) return [104, 100, 104];
  if (ly === 8 && (u === 5 || u === 6)) return [84, 78, 80];
  if (ly >= 9 && ly <= 11 && hash2(Math.floor(wx / 26), ty, 472) < 0.4) {
    const t = mod(wx, 26);
    if (t > 4 && t < 16 && (mod(t, 2) === 0 || ly === 10) && t !== 14) return [138, 130, 114];
  }
  return blocks(wx, ly, ty, 6, 21, [94, 86, 75], [50, 44, 37], 13, 473);
}

function grotto(wx: number, ly: number, ty: number): C3 {
  if (ly >= 11) { // the footing: three courses of brick, green with wet
    if (ly === 11) return [58, 62, 46];
    return mod(wx + (ly & 1) * 4, 8) === 7 ? [36, 36, 28] : add([84, 64, 48], (hash2(Math.floor((wx + (ly & 1) * 4) / 8), ly + ty, 481) - 0.5) * 22);
  }
  const k = cobbles(wx, (ly + ty * 37) * 1.5, 12, 482);
  let c: C3 = add([66, 72, 66], (hash2(k.id, 1, 483) - 0.5) * 14 - (k.dx + k.dy) * 1.5);
  if (k.d2 - k.d1 < 1.1) c = [28, 32, 28];
  // roots, and what grows where the wet runs
  const root = Math.abs(mod(wx + Math.round((vn(ly, wx >> 5, 4, 484) - 0.5) * 7), 32) - 11 - hash2(wx >> 5, ty, 485) * 9);
  if (root < 1 && hash2(wx >> 5, ty, 486) < 0.55) return ly & 1 ? [92, 70, 48] : [74, 55, 38];
  const run = vn(wx, ly * 0.35 + ty * 13, 7, 487);
  if (run > 0.6) c = mix(c, [54, 86, 48], Math.min(0.7, (run - 0.6) * 3.4));
  return c;
}

function quarried(wx: number, ly: number, ty: number): C3 {
  // the face as it was cut: long lifts, and the picks' strokes slanting down each
  const lift = Math.floor((ly - 3) / 5), v = mod(ly - 3, 5);
  const jog = Math.floor(hash2(Math.floor(wx / 19), lift + ty * 3, 491) * 19);
  let c: C3 = add([88, 83, 84], (hash2(Math.floor((wx + jog) / 19), lift + ty * 3, 492) - 0.5) * 16);
  if (v === 4) return add(c, -34);
  if (v === 0) c = add(c, 12);
  const s = mod(wx + ly * 2 + lift * 3, 6);
  if (s === 0) c = add(c, -15); else if (s === 1) c = add(c, 9);
  return c;
}

const LOOKS: Record<number, WallLook> = {
  [HW.ROYAL]: { cap: [128, 118, 126], plinth: [72, 64, 74], joint: [40, 34, 44], body: royal, damp: 0.5, spall: 0.5, moss: 0.15 },
  [HW.COLONNADE]: { cap: [112, 112, 130], plinth: [62, 62, 76], joint: [34, 34, 46], body: colonnade, damp: 0.6, spall: 0.6, moss: 0.35 },
  [HW.ARCANE]: { cap: [90, 90, 118], plinth: [46, 46, 66], joint: [26, 24, 38], body: arcane, damp: 0.3, spall: 0.25, moss: 0.1 },
  [HW.WAINSCOT]: { cap: [112, 90, 64], plinth: [58, 40, 26], joint: [30, 20, 14], body: wainscot, damp: 0.8, spall: 0, moss: 0.45 },
  [HW.FORGE]: { cap: [104, 80, 66], plinth: [54, 40, 36], joint: [28, 22, 22], body: forge, damp: 0.2, spall: 0.4, moss: 0.05 },
  [HW.NICHE]: { cap: [138, 116, 88], plinth: [78, 62, 46], joint: [40, 32, 24], body: niche, damp: 0.45, spall: 0.35, moss: 0.25 },
  [HW.FRIEZE]: { cap: [136, 126, 130], plinth: [78, 70, 76], joint: [42, 36, 44], body: frieze, damp: 0.7, spall: 0.65, moss: 0.4 },
  [HW.STRONG]: { cap: [100, 106, 118], plinth: [50, 54, 64], joint: [26, 28, 36], body: strong, damp: 0.25, spall: 0.2, moss: 0 },
  [HW.PEGRAIL]: { cap: [112, 104, 96], plinth: [56, 50, 46], joint: [32, 28, 28], body: pegrail, damp: 0.5, spall: 0.45, moss: 0.15 },
  [HW.BILLET]: { cap: [112, 96, 78], plinth: [52, 38, 27], joint: [32, 25, 20], body: billet, damp: 0.5, spall: 0.2, moss: 0.2 },
  [HW.DUNGEON]: { cap: [96, 92, 92], plinth: [46, 46, 44], joint: [26, 26, 26], body: dungeon, damp: 0.9, spall: 0.3, moss: 0.7 },
  [HW.SCULLERY]: { cap: [128, 108, 86], plinth: [60, 48, 38], joint: [36, 30, 24], body: scullery, damp: 0.55, spall: 0, moss: 0.15 },
  [HW.ROUGH]: { cap: [108, 98, 92], plinth: [52, 45, 42], joint: [30, 26, 26], body: rough, damp: 0.75, spall: 0.5, moss: 0.5 },
  [HW.RIBBED]: { cap: [86, 82, 106], plinth: [42, 40, 54], joint: [23, 21, 32], body: ribbed, damp: 0.35, spall: 0.4, moss: 0.05 },
  [HW.LARDER]: { cap: [120, 110, 95], plinth: [62, 55, 47], joint: [36, 31, 27], body: larder, damp: 0.4, spall: 0.4, moss: 0.15 },
  [HW.GROTTO]: { cap: [90, 98, 84], plinth: [46, 50, 38], joint: [27, 30, 25], body: grotto, damp: 1, spall: 0.1, moss: 0.9 },
  [HW.QUARRIED]: { cap: [112, 107, 106], plinth: [58, 54, 55], joint: [34, 31, 32], body: quarried, damp: 0.4, spall: 0.15, moss: 0.1 },
  [HW.CUT]: { cap: [104, 98, 99], plinth: [62, 58, 59], joint: [38, 34, 37], body: quarried, damp: 0.55, spall: 0.35, moss: 0.12 },
};
const look = (ws: number) => LOOKS[ws] ?? LOOKS[HW.ROUGH];

/** A face pixel. `openL` / `openR`: the wall ends here (floor beside the face tile), so its corner stones show. */
export function hallFacePix(ws: number, tx: number, ty: number, lx: number, ly: number, openL: boolean, openR: boolean): C3 {
  const L = look(ws), wx = tx * 16 + lx;
  const n = (hash2(wx, ty * 16 + ly, 8) - 0.5) * 9;
  // the capping stones along the head
  const capJoint = mod(wx + ty * 5, 13) === 12;
  if (ly === 0) return add(capJoint ? L.joint : add(L.cap, 18), n);
  if (ly === 1) return add(capJoint ? L.joint : add(L.cap, -10), n);
  if (ly === 2) return L.joint;
  // the end of a wall: corner stones, long and short in turn
  if ((openL && lx < 4) || (openR && lx > 11)) {
    const inner = openL ? lx === 3 : lx === 12, edge = openL ? lx === 0 : lx === 15;
    if (mod(ly, 4) === 2 || (inner && (ly >> 2) & 1)) return L.joint;
    return add(L.cap, (edge ? (openL ? 8 : -30) : -16) + n);
  }
  if (ly >= 14) {
    const c = ly === 14 ? add(L.plinth, 10) : add(L.plinth, -18);
    if (mod(wx, 19) === 0) return L.joint;
    return L.moss > 0 && vn(wx, ty * 3, 7, 431) > 1 - L.moss * 0.52 && hash2(wx, ly, 432) < 0.7 ? [52 + n, 70 + n, 36 + n] : add(c, n);
  }
  let c = add(L.body(wx, ly, ty), n * 0.8);
  // water that has come down the face from the vault: a dark run, paling at its edges
  if (L.damp > 0) {
    const col = Math.floor(wx / 21), pick = hash2(col, ty, 433);
    if (pick < L.damp * 0.5) {
      const at = col * 21 + 4 + Math.floor(hash2(col, ty, 434) * 13), len = 6 + hash2(col, ty, 435) * 11, d = Math.abs(wx - at);
      const wob = d + (vn(ly, col, 3, 436) - 0.5) * 2.4;
      if (ly < 3 + len && wob < 2.2) c = mix(c, [24, 28, 30], wob < 1 ? 0.45 : 0.25);
      else if (ly < 3 + len && wob < 3.1) c = add(c, 6);
    }
  }
  // facing fallen away to the core
  if (L.spall > 0) {
    const s = vn(wx, ly * 1.7 + ty * 53, 6, 437) * 0.7 + vn(wx, ly + ty * 71, 17, 438) * 0.3;
    if (s > 0.8 - L.spall * 0.07) {
      const up = vn(wx, (ly - 1) * 1.7 + ty * 53, 6, 437) * 0.7 + vn(wx, ly - 1 + ty * 71, 17, 438) * 0.3;
      return up <= 0.8 - L.spall * 0.07 ? [20, 16, 18] : add([52, 43, 37], (hash2(wx >> 1, ly >> 1, 439) - 0.5) * 26);
    }
  }
  // moss climbing from the foot
  if (L.moss > 0) {
    const reach = (vn(wx, ty * 7, 9, 440) - (1 - L.moss * 0.7)) * 22;
    if (reach > 0 && 13 - ly < reach && hash2(wx, ly + ty * 16, 441) < 0.62) c = mix(c, hash2(wx, ly, 442) < 0.2 ? [92, 112, 52] : [50, 70, 36], 0.82);
  }
  // a settlement crack
  if (hash2(tx, ty, 443) < 0.085) {
    const at = 3 + Math.floor(hash2(tx, ty, 444) * 10) + Math.round((vn(ly, tx, 2.5, 445) - 0.5) * 5);
    if (lx === at && ly < 3 + 5 + hash2(tx, ty, 446) * 8) return [18, 14, 18];
    if (lx === at + 1 && ly < 8) c = add(c, 12);
  }
  // the foot of the wall sits in its own shade
  if (ly >= 12) c = add(c, ly === 13 ? -12 : -6);
  return c;
}

/** Which sides of a wall-top tile look down on something: floor or a face there gets coping along that edge. */
export interface TopOpen { l: boolean; r: boolean; u: boolean; d: boolean; ul: boolean; ur: boolean; dl: boolean; dr: boolean }

/** Width of the coping seen from above, px. */
const COPE = 5;

export function hallTopPix(ws: number, tx: number, ty: number, lx: number, ly: number, o: TopOpen): C3 {
  const L = look(ws), wx = tx * 16 + lx, wy = ty * 16 + ly;
  const n = (hash2(wx, wy, 9) - 0.5) * 7;
  // depth in from each open edge
  const dl = o.l ? lx : 99, dr = o.r ? 15 - lx : 99, du = o.u ? ly : 99, dd = o.d ? 15 - ly : 99;
  let d = Math.min(dl, dr, du, dd);
  let side = d === dl ? "l" : d === dr ? "r" : d === du ? "u" : "d";
  if (d >= COPE) {
    // outside corners: only the diagonal looks down
    const c = [o.ul ? Math.max(lx, ly) : 99, o.ur ? Math.max(15 - lx, ly) : 99, o.dl ? Math.max(lx, 15 - ly) : 99, o.dr ? Math.max(15 - lx, 15 - ly) : 99];
    const m = Math.min(...c);
    if (m < COPE) { d = m; side = m === c[0] || m === c[1] ? "u" : "d"; }
  }
  if (d < COPE) {
    const along = side === "l" || side === "r" ? wy + tx * 5 : wx + ty * 7;
    const stone = Math.floor(along / 11);
    const t = (hash2(stone, ty * 3 + tx, 451) - 0.5) * 6 + (hash2(stone, side === "l" || side === "r" ? tx : ty, 452) - 0.5) * 12;
    if (d === COPE - 1) return add([20, 17, 22], n * 0.4);
    if (mod(along, 11) === 10) return L.joint;
    // a capstone gone, now and then
    if (hash2(stone, side === "l" || side === "r" ? tx : ty, 453) < 0.045 && d > 0) return add([26, 21, 22], n);
    const lift = d === 0 ? 4 : d === 1 ? -10 : d === 2 ? -18 : -30;
    let c = add(L.cap, lift + t + n);
    if ((side === "d" || side === "r") && d === 0) c = add(c, -14);
    if (L.moss > 0 && vn(wx, wy, 8, 454) > 1 - L.moss * 0.4 && hash2(wx, wy, 455) < 0.5) c = mix(c, [58, 76, 40], 0.7);
    return c;
  }
  // the mass of the wall: packed rubble, barely to be made out
  const k = cobbles(wx, wy, 11, 456);
  if (k.d2 - k.d1 < 1.5) return add([12, 10, 14], n * 0.3);
  const t = (hash2(k.id, 1, 457) - 0.5) * 5 - (k.dx + k.dy) * 0.5;
  return [19 + t + n * 0.35, 16 + t + n * 0.35, 22 + t + n * 0.35];
}
