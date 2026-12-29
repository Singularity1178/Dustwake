// The halls' floors, a pixel at a time (art/tiles.ts calls this for the styles
// of content/halls.ts HF). Each room is paved its own way, and all of them have
// had twenty years: dust has settled in drifts, slabs have split, and where
// water gets in the stone is stained and the wood is rotten. Presentation only.
import { dugFloorPix } from "../deep";
import { hash2 } from "../../util";
import { HF, HALL_ANCHORS as A } from "../../content/halls";
import { type C3, add, course, cobbles, mix, mod, slabCrack, vn } from "./noise";

const DUST: C3 = [96, 84, 68];

/** Drifts of dust and loose grit over a finished floor colour. */
function settle(c: C3, wx: number, wy: number, k: number): C3 {
  const d = vn(wx, wy, 37, 201) * 0.68 + vn(wx, wy, 11, 202) * 0.32;
  if (d > 0.54) {
    // dithered edge, so a drift fades out in grains rather than in a clean line
    const t = Math.min(1, (d - 0.54) * 3.4) * k;
    c = mix(c, DUST, t * 0.42 + (hash2(wx, wy, 203) < t * 0.18 ? 0.16 : 0));
  }
  const g = hash2(wx, wy, 204);
  if (g < 0.0055 * k) return add(c, 24);
  if (hash2(wx, wy - 1, 204) < 0.0055 * k) return add(c, -17);
  return add(c, (vn(wx, wy, 23, 205) - 0.5) * 9);
}

/** A dressed slab's joint, bevel and (now and then) its crack, over its own colour. */
function dress(base: C3, c: ReturnType<typeof course>, joint: C3, seed: number, crackP: number, bevel = 9): C3 {
  if (c.u === c.w - 1 || c.v === c.h - 1) return joint;
  if (hash2(c.id, 1, seed) < crackP) {
    const k = slabCrack(c, seed);
    if (k === 1) return mix(joint, base, 0.2);
    if (k === 2) return add(base, 11);
  }
  // a corner knocked off, now and then
  if (hash2(c.id, 2, seed) < 0.11 && c.u + (c.h - 1 - c.v) < 4) return joint;
  let k = 0;
  if (c.u === 0 || c.v === 0) k = bevel;
  else if (c.u === c.w - 2 || c.v === c.h - 2) k = -bevel * 0.75;
  return add(base, k);
}

function throne(wx: number, wy: number, n: number): C3 {
  const S = 32, x = wx - A.axisX, y = wy - 32;
  const ix = Math.floor(x / S), iy = Math.floor(y / S), u = mod(x, S), v = mod(y, S);
  const du = Math.min(u, S - u), dv = Math.min(v, S - v);
  let c: C3;
  if (du + dv <= 6) {
    // the dark stone set where four slabs meet
    c = du + dv === 6 ? [122, 104, 76] : du + dv === 5 ? [30, 28, 34] : [44, 44, 54];
    if (du + dv < 5 && u < S / 2 && v < S / 2) c = add(c, 8);
  } else if (u === 0 || v === 0) c = [36, 31, 37];
  else {
    const dark = (ix + iy) & 1;
    const age = (hash2(ix, iy, 3) - 0.5) * 10;
    c = add(dark ? [64, 57, 68] : [96, 87, 92], age);
    // veins: the contour lines of a warped field, each slab cut from its own block
    const s = Math.abs((ix * 53 + iy * 97) | 0);
    const f = vn(wx + vn(wx, wy, 9, 31) * 14, wy, 17, 40 + (s % 11)) * 3.2;
    const vein = Math.abs(f - Math.floor(f) - 0.5);
    if (vein < 0.035) c = add(c, dark ? 17 : -17);
    else if (vein < 0.085) c = add(c, dark ? 6 : -6);
    // what is left of the polish
    c = add(c, (S - u - v) * 0.13);
    if (u === 1 || v === 1) c = add(c, 9);
    if (u === S - 1 || v === S - 1) c = add(c, -8);
    if (hash2(ix, iy, 5) < 0.3) {
      const k = slabCrack({ id: s + 1, u, v, w: S, h: S }, 6);
      if (k === 1) c = [34, 30, 36]; else if (k === 2) c = add(c, 12);
    }
  }
  return settle(add(c, n * 0.35), wx, wy, 0.85);
}

function court(wx: number, wy: number, n: number): C3 {
  const s = course(wx, wy, 18, 34, 16, 61);
  const t = (hash2(s.id, 3, 62) - 0.5) * 15, cool = hash2(s.id, 4, 62);
  const base: C3 = cool < 0.2 ? [64 + t, 70 + t, 78 + t] : cool > 0.86 ? [82 + t, 76 + t, 78 + t] : [72 + t, 72 + t, 83 + t];
  // tooling marks the masons left
  const tool = hash2((wx + wy) >> 2, (wx - wy) >> 1, 63) < 0.07 ? -7 : 0;
  return settle(add(dress(base, s, [36, 34, 43], 64, 0.17), n * 0.45 + tool), wx, wy, 0.95);
}

function slate(wx: number, wy: number, n: number): C3 {
  const dx = wx - A.circle.x, dy = wy - A.circle.y, r = Math.hypot(dx, dy);
  const joint: C3 = [28, 27, 37];
  let c: C3;
  if (r < 104) {
    // rings of wedge stones round the circle
    if (r >= 90 && r < 97) c = r < 91 || r >= 96 ? joint : add([76, 66, 96], (hash2(Math.floor(Math.atan2(dy, dx) * 15), 1, 71) - 0.5) * 12);
    else if (r < 15) c = r >= 14 ? joint : [56, 55, 72];
    else {
      const rr = r - 15, ring = Math.floor(rr / 15), inRing = rr - ring * 15;
      const rm = 15 + ring * 15 + 7, count = Math.max(6, Math.round((Math.PI * 2 * rm) / 21));
      const at = ((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * count + (ring & 1) * 0.5;
      const k = Math.floor(at), across = (at - k) * ((Math.PI * 2 * r) / count);
      if (inRing < 1 || across < 1) c = joint;
      else {
        const t = (hash2(ring, mod(k, count), 72) - 0.5) * 17;
        c = [53 + t, 54 + t, 70 + t * 1.1];
        if (inRing < 2 || across < 2) c = add(c, 7);
      }
    }
  } else {
    const s = course(wx, wy, 20, 22, 8, 73);
    const t = (hash2(s.id, 3, 74) - 0.5) * 15;
    c = dress([49 + t, 52 + t, 65 + t], s, joint, 75, 0.16, 7);
  }
  // slate cleaves in flakes
  if (vn(wx * 0.6 + wy * 0.4, wy, 5, 76) > 0.72) c = add(c, 6);
  return settle(add(c, n * 0.4), wx, wy, 0.55);
}

/** How wet the library floor is at a point: the leaks are along its west side, under the drips. */
function libraryWet(wx: number, wy: number): number {
  let k = 0;
  for (const [x, y, r] of [[80, 456, 70], [118, 486, 46], [66, 424, 40], [206, 340, 26]] as const) k = Math.max(k, 1 - Math.hypot(wx - x, (wy - y) * 1.3) / r);
  return k <= 0 ? 0 : Math.min(1, k + (vn(wx, wy, 8, 81) - 0.5) * 0.55);
}

function plank(wx: number, wy: number, n: number): C3 {
  const s = course(wx, wy, 7, 58, 34, 82);
  const t = (hash2(s.id, 3, 83) - 0.5) * 20;
  let c: C3 = [84 + t, 57 + t * 0.75, 37 + t * 0.55];
  // grain: long wavering lines down each board, and a knot here and there
  const g = Math.sin(s.v * 2.1 + vn(wx, wy, 19, 84 + (s.id & 7)) * 9 + hash2(s.id, 4, 85) * 6);
  c = add(c, g > 0.55 ? -8 : g < -0.7 ? 6 : 0);
  if (hash2(s.id, 5, 86) < 0.3) {
    const kx = 6 + Math.floor(hash2(s.id, 6, 87) * Math.max(1, s.w - 12)), d = Math.hypot((s.u - kx) * 0.6, s.v - 3);
    if (d < 1.3) c = [40, 25, 16]; else if (d < 2.6) c = add(c, -12);
  }
  if (s.v === 0) c = add(c, 9);
  // nails at the board ends
  if ((s.u === 2 || s.u === s.w - 4) && (s.v === 1 || s.v === 4)) c = [32, 28, 28];
  if (s.v === s.h - 1 || s.u === s.w - 1) c = [31, 20, 13];
  const wet = libraryWet(wx, wy);
  if (wet > 0) {
    // sodden boards go grey and black, then green, then give way
    c = mix(c, [42, 41, 32], Math.min(0.78, wet * 1.1));
    if (wet > 0.28 && hash2(wx >> 1, wy >> 1, 88) < (wet - 0.28) * 0.35) c = mix(c, [58, 74, 40], 0.6);
    if (wet > 0.5 && hash2(s.id, 9, 89) < 0.3 && s.v >= 1 && s.v < s.h - 2) c = hash2(s.u >> 2, s.id, 90) < 0.8 ? [16, 11, 10] : [50, 36, 24];
    // a tide line where it has stood and dried
    if (wet > 0.12 && wet < 0.17) c = add(c, 17);
  }
  return settle(add(c, n * 0.45), wx, wy, wet > 0.2 ? 0.1 : 0.62);
}

function works(wx: number, wy: number, n: number): C3 {
  const s = course(wx, wy, 15, 25, 14, 101);
  const t = (hash2(s.id, 3, 102) - 0.5) * 16;
  const base: C3 = [74 + t, 67 + t, 60 + t * 0.9];
  let c = dress(base, s, [36, 31, 28], 103, 0.2);
  // spatter from years of hot work: pits, and bright flecks of old metal
  const h = hash2(wx, wy, 104);
  if (h < 0.025) c = add(c, -16); else if (h > 0.9975) c = [132, 106, 70];
  // black smoke and cinders worked into the floor round the smelter
  const soot = 1 - Math.hypot(wx - 96, (wy - 618) * 1.25) / 62 + (vn(wx, wy, 9, 105) - 0.5) * 0.4;
  if (soot > 0) c = mix(c, [24, 20, 20], Math.min(0.72, soot * 0.85));
  return settle(add(c, n * 0.5), wx, wy, 0.8);
}

function chapel(wx: number, wy: number, n: number): C3 {
  const ax = Math.abs(wx + 0.5 - A.chapelX);
  let c: C3;
  if (ax < 20) {
    // the processional way: dark stone between two red edge courses
    if (ax >= 19 || (ax >= 14 && ax < 15)) c = [38, 30, 30];
    else if (ax >= 15) c = add([102, 62, 50], (hash2(Math.floor(wy / 9), wx < A.chapelX ? 0 : 1, 111) - 0.5) * 16 + (mod(wy, 9) === 0 ? -34 : 0));
    else {
      const s = course(wx - A.chapelX + 14, wy, 14, 28, 0, 112);
      const t = (hash2(s.id, 3, 113) - 0.5) * 12;
      c = dress([72 + t, 62 + t, 62 + t], s, [36, 30, 31], 114, 0.2);
    }
  } else {
    const s = course(wx, wy, 13, 19, 8, 115);
    const t = (hash2(s.id, 3, 116) - 0.5) * 18;
    c = dress([98 + t, 82 + t * 0.9, 62 + t * 0.7], s, [50, 40, 31], 117, 0.15);
  }
  return settle(add(c, n * 0.5), wx, wy, 0.75);
}

function rose(wx: number, wy: number, n: number): C3 {
  const dx = wx - A.fountain.x, dy = wy - A.fountain.y, r = Math.hypot(dx, dy * 1.15);
  const joint: C3 = [40, 37, 44];
  let c: C3;
  if (r < 46) {
    if (r >= 40) c = r < 41 || r >= 45 ? joint : [70, 58, 70];
    else {
      const at = ((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 16, k = Math.floor(at);
      c = k & 1 ? [104, 97, 96] : [70, 66, 78];
      // the points of the rose
      if (r < 28 + (1 - Math.abs((at - k) * 2 - 1)) * 10 && r >= 20) c = k & 1 ? [90, 66, 70] : [60, 54, 66];
      if ((at - k) * ((Math.PI * 2 * r) / 16) < 1 || Math.abs(r - 20) < 0.6) c = joint;
    }
  } else {
    const D = 24, u = wx - A.axisX + wy, v = wx - A.axisX - wy;
    const iu = Math.floor(u / D), iv = Math.floor(v / D), a = mod(u, D), b = mod(v, D);
    const t = (hash2(iu, iv, 121) - 0.5) * 11;
    c = (iu + iv) & 1 ? [101 + t, 95 + t, 98 + t] : [74 + t, 70 + t, 81 + t];
    if (a < 2 || b < 2) c = joint;
    else if (a < 4 || b < 4) c = add(c, 7);
    else if (hash2(iu, iv, 122) < 0.2 && Math.abs(a - b + Math.round((vn(a, iu * 7 + iv, 4, 123) - 0.5) * 7)) < 1) c = add(c, -30);
  }
  return settle(add(c, n * 0.4), wx, wy, 1);
}

function vault(wx: number, wy: number, n: number): C3 {
  const strapY = mod(wy - 12, 32), strapX = mod(wx - 8, 48);
  const rust = vn(wx, wy, 6, 131);
  let c: C3;
  if (strapY < 4 || strapX < 3) {
    c = rust > 0.62 ? [96, 60, 40] : [62, 58, 60];
    if (strapY === 0 || (strapX === 0 && strapY >= 4)) c = add(c, 18);
    if (strapY === 3 || (strapX === 2 && strapY >= 4)) c = add(c, -22);
    if (strapY === 1 && mod(wx, 8) === 4) c = [140, 126, 108];
    if (strapY === 2 && mod(wx, 8) === 4) c = [34, 28, 28];
  } else {
    const s = course(wx, wy, 16, 24, 0, 132);
    const t = (hash2(s.id, 3, 133) - 0.5) * 11;
    c = dress([66 + t, 71 + t, 80 + t], s, [34, 35, 42], 134, 0.08, 8);
    if (strapY === 4 && rust > 0.55) c = mix(c, [92, 58, 38], 0.45);
  }
  return settle(add(c, n * 0.4), wx, wy, 0.7);
}

function setts(wx: number, wy: number, n: number): C3 {
  const s = course(wx, wy, 8, 10, 4, 141);
  const t = (hash2(s.id, 3, 142) - 0.5) * 19;
  let c: C3 = [76 + t, 71 + t, 67 + t * 0.9];
  const corner = (s.u === 0 || s.u === s.w - 2) && (s.v === 0 || s.v === s.h - 2);
  if (s.u === s.w - 1 || s.v === s.h - 1 || corner) c = [38, 33, 30];
  else if (s.u === 0 || s.v === 0) c = add(c, 10);
  else if (s.u === s.w - 2 || s.v === s.h - 2) c = add(c, -8);
  // rust bled out of everything that has lain here
  const rust = vn(wx, wy, 15, 143) * 0.7 + vn(wx, wy, 5, 144) * 0.3;
  if (rust > 0.58) c = mix(c, [108, 62, 34], Math.min(0.55, (rust - 0.58) * 2.6));
  return settle(add(c, n * 0.55), wx, wy, 0.7);
}

function boards(wx: number, wy: number, n: number): C3 {
  const s = course(wy, wx, 9, 66, 34, 151); // (turned: u runs down the board, v across it)
  const t = (hash2(s.id, 3, 152) - 0.5) * 17;
  let c: C3 = [76 + t, 55 + t * 0.75, 40 + t * 0.55];
  const g = Math.sin(s.v * 1.8 + vn(wy, wx, 21, 153 + (s.id & 7)) * 9 + hash2(s.id, 4, 154) * 6);
  c = add(c, g > 0.55 ? -7 : g < -0.7 ? 5 : 0);
  // the way trodden down the middle of the room
  const aisle = 1 - Math.abs(wy - 304) / 40 + (vn(wx, wy, 13, 155) - 0.5) * 0.5;
  if (aisle > 0) c = mix(c, [108, 90, 70], Math.min(0.42, aisle * 0.5));
  if (s.v === 0) c = add(c, 8);
  if ((s.u === 2 || s.u === s.w - 4) && (s.v === 2 || s.v === 6)) c = [30, 26, 26];
  if (s.v === s.h - 1 || s.u === s.w - 1) c = [30, 21, 15];
  // an end split along the grain
  if (hash2(s.id, 10, 156) < 0.08 && s.u < 12 - hash2(s.id, 3, 157) * 5 && s.v === 2 + Math.floor(hash2(s.id, 4, 158) * 4)) c = [34, 24, 17];
  return settle(add(c, n * 0.45), wx, wy, 0.9);
}

function cell(wx: number, wy: number, n: number): C3 {
  const k = cobbles(wx, wy, 10, 161);
  const wet = vn(wx, wy, 31, 164) * 0.7 + vn(wx, wy, 10, 165) * 0.3;
  let c: C3;
  if (k.d2 - k.d1 < 1.6) c = wet > 0.6 ? [24, 31, 28] : [33, 30, 28];
  else {
    const t = (hash2(k.id, 1, 162) - 0.5) * 19;
    const lit = -(k.dx + k.dy) * 2.1;
    c = [66 + t + lit, 64 + t + lit, 62 + t + lit];
    if (hash2(k.id, 2, 163) < 0.12) c = add(c, -12);
  }
  if (wet > 0.56) {
    const w = Math.min(1, (wet - 0.56) * 4);
    c = mix(c, [32, 40, 46], w * 0.55);
    if (k.dx < -1 && k.dy < -1 && hash2(wx, wy, 166) < w * 0.18) c = [104, 128, 138];
  }
  return add(c, n * 0.6 + (vn(wx, wy, 23, 167) - 0.5) * 8);
}

function quarry(wx: number, wy: number, n: number): C3 {
  const S = 12, ix = Math.floor(wx / S), iy = Math.floor(wy / S), u = mod(wx, S), v = mod(wy, S);
  const joint: C3 = [66, 56, 46];
  let c: C3;
  if (u === S - 1 || v === S - 1) c = joint;
  else if (hash2(ix, iy, 171) < 0.035) c = add([80, 70, 58], mod(wx + wy, 4) === 0 ? -14 : 0); // a tile lifted: the combed bed under it
  else {
    const t = (hash2(ix, iy, 172) - 0.5) * 24, k = hash2(ix, iy, 173);
    c = k < 0.12 ? [92 + t, 58 + t * 0.6, 48 + t * 0.4] : k > 0.9 ? [132 + t, 96 + t * 0.8, 68 + t * 0.5] : [116 + t, 72 + t * 0.7, 52 + t * 0.5];
    if (u === 0 || v === 0) c = add(c, 11); else if (u === S - 2 || v === S - 2) c = add(c, -9);
    if (hash2(ix, iy, 174) < 0.12) {
      const cr = slabCrack({ id: ix * 31 + iy, u, v, w: S - 1, h: S - 1 }, 175);
      if (cr === 1) c = joint;
    }
    // grease trodden in
    const g = vn(wx, wy, 19, 176);
    if (g > 0.6) c = mix(c, [52, 36, 28], Math.min(0.5, (g - 0.6) * 1.7));
  }
  // soot before the hearth
  const soot = 1 - Math.hypot(wx - 976, (wy - 708) * 1.4) / 48 + (vn(wx, wy, 9, 177) - 0.5) * 0.4;
  if (soot > 0) c = mix(c, [26, 21, 20], Math.min(0.7, soot * 0.85));
  return settle(add(c, n * 0.5), wx, wy, 0.8);
}

function passage(wx: number, wy: number, n: number): C3 {
  const s = course(wx, wy, 13, 19, 12, 181);
  const t = (hash2(s.id, 3, 182) - 0.5) * 17;
  const warm = hash2(s.id, 4, 183);
  const base: C3 = warm < 0.18 ? [60 + t, 60 + t, 60 + t] : [70 + t, 62 + t, 55 + t * 0.9];
  let c = dress(base, s, [33, 29, 27], 184, 0.2);
  const damp = vn(wx, wy, 29, 185);
  if (damp > 0.66) c = mix(c, [38, 44, 36], Math.min(0.5, (damp - 0.66) * 2.5));
  return settle(add(c, n * 0.6), wx, wy, 0.85);
}

// ---- the works (works.ts). They lie north of the halls, so wy runs below 0 up there: `mod` and Math.floor only.

/** Six-sided blocks `S` px across the flats: the block, and how near its edge the pixel is (px). */
function hexes(x: number, y: number, S: number) {
  const H = S * 0.866, row = Math.floor(y / H);
  let best = 1e9, next = 1e9, id = 0;
  for (let j = row - 1; j <= row + 1; j++) {
    const off = mod(j, 2) * (S / 2), col = Math.floor((x - off) / S);
    for (let i = col - 1; i <= col + 1; i++) {
      const d = Math.hypot(x - (i * S + off + S / 2), y - (j * H + H / 2));
      if (d < best) { next = best; best = d; id = i * 911 + j * 57; } else if (d < next) next = d;
    }
  }
  return { id, edge: (next - best) / 2 };
}

function basalt(wx: number, wy: number, n: number): C3 {
  const h = hexes(wx, wy, 17), t = (hash2(h.id, 3, 211) - 0.5) * 13;
  let c: C3 = [47 + t, 46 + t, 60 + t * 1.1];
  if (h.edge < 0.9) {
    // what mana has soaked in where the joints run: dull, and only here and there
    const v = vn(wx, wy, 26, 212);
    c = v > 0.63 ? mix([24, 21, 34], [96, 70, 150], Math.min(0.7, (v - 0.63) * 3.4)) : [24, 22, 33];
  } else if (h.edge < 1.9) c = add(c, 8);
  else if (hash2(h.id, 5, 213) < 0.1) c = add(c, -11); // a block sunk a little
  return settle(add(c, n * 0.4), wx, wy, 0.6);
}

function store(wx: number, wy: number, n: number): C3 {
  const s = course(wx, wy, 22, 25, 6, 221);
  const t = (hash2(s.id, 3, 222) - 0.5) * 14;
  let c = dress([83 + t, 76 + t, 66 + t * 0.9], s, [40, 35, 30], 223, 0.22);
  // scored pale by everything that was ever dragged across it
  const drag = Math.abs(mod(wy + Math.round((vn(wx, 3, 40, 224) - 0.5) * 9), 37) - 18);
  if (drag < 1 && vn(wx, wy >> 4, 19, 225) > 0.56) c = add(c, 15);
  return settle(add(c, n * 0.5), wx, wy, 1);
}

function path(wx: number, wy: number, n: number): C3 {
  const s = course(wx, wy, 14, 17, 9, 231);
  const t = (hash2(s.id, 3, 232) - 0.5) * 15;
  const edge = Math.min(s.u, s.v, s.w - 1 - s.u, s.h - 1 - s.v);
  let c: C3 = dress([64 + t, 70 + t, 66 + t], s, [34, 42, 28], 233, 0.12, 7);
  // moss creeps in from the joints
  const m = vn(wx, wy, 13, 234) * 0.7 + vn(wx, wy, 4, 235) * 0.3;
  if (m + (3 - edge) * 0.055 > 0.66) c = hash2(wx, wy, 236) < 0.16 ? [92, 112, 56] : hash2(wx >> 1, wy >> 1, 237) < 0.4 ? [50, 68, 36] : [61, 82, 43];
  // a skin of water on the stones
  else if (vn(wx, wy, 21, 238) > 0.58) c = add(mix(c, [36, 52, 58], 0.4), hash2(wx, wy, 239) < 0.02 ? 46 : 0);
  return add(c, n * 0.45);
}

function bed(wx: number, wy: number, n: number): C3 {
  // heaped in long low ridges that have slumped: the crest crumbles one way and the furrow silts up the other
  const y = wy + (vn(wx, wy, 21, 241) - 0.5) * 7 + (vn(wx, wy, 5, 246) - 0.5) * 4, v = mod(y, 9) / 9;
  const k = Math.sin(v * Math.PI * 2) * 0.6 + (vn(wx, wy, 3, 247) - 0.5) * 1.3;
  let c: C3 = add([46, 35, 26], k * 13);
  const clod = vn(wx, wy, 4, 242);
  if (clod > 0.74) c = add(c, hash2(wx, wy, 248) < 0.5 ? 13 : 6); else if (clod < 0.24) c = add(c, -10);
  // the threads the caps come up from, and bits of straw and bone turned in
  const web = Math.abs(vn(wx, wy, 9, 243) - 0.5);
  if (web < 0.018 && hash2(wx >> 1, wy >> 1, 244) < 0.55) c = mix(c, [150, 146, 128], 0.42);
  const h = hash2(wx, wy, 245);
  if (h < 0.006) c = [116, 96, 62]; else if (h > 0.997) c = [128, 122, 104];
  return add(c, n * 0.6);
}

function hewn(wx: number, wy: number, n: number): C3 {
  // facets of living rock, and the short slanting strokes of the picks that levelled it
  const k = cobbles(wx, wy * 1.2, 23, 251), t = (hash2(k.id, 1, 252) - 0.5) * 15;
  let c: C3 = add([80, 76, 78], t - (k.dx + k.dy) * 0.5);
  if (k.d2 - k.d1 < 0.8) c = add(c, -22); else if (k.d2 - k.d1 < 1.8 && k.dx + k.dy < 0) c = add(c, 10);
  const u = wx + wy, a = Math.floor(u / 5), b = Math.floor((wx - wy) / 11 + hash2(a, 3, 253) * 7);
  if (hash2(a, b, 254) < 0.24) { const m = mod(u, 5); if (m === 0) c = add(c, -17); else if (m === 1) c = add(c, 11); }
  // stone dust, pale, in everything
  const d = vn(wx, wy, 17, 255);
  if (d > 0.55) c = mix(c, [136, 130, 122], Math.min(0.34, (d - 0.55) * 1.5));
  return settle(add(c, n * 0.7), wx, wy, 0.35);
}

const FLOORS: Record<number, (wx: number, wy: number, n: number) => C3> = {
  [HF.THRONE]: throne, [HF.COURT]: court, [HF.SLATE]: slate, [HF.PLANK]: plank, [HF.WORKS]: works,
  [HF.CHAPEL]: chapel, [HF.ROSE]: rose, [HF.VAULT]: vault, [HF.SETTS]: setts, [HF.BOARDS]: boards,
  [HF.CELL]: cell, [HF.QUARRY]: quarry, [HF.PASSAGE]: passage,
  [HF.BASALT]: basalt, [HF.STORE]: store, [HF.PATH]: path, [HF.BED]: bed, [HF.HEWN]: hewn, [HF.DUG]: dugFloorPix,
};

export function hallFloorPix(style: number, wx: number, wy: number, n: number): C3 {
  return (FLOORS[style] ?? passage)(wx, wy, n);
}
