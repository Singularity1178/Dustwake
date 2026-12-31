// The street side of a house's walls, a pixel at a time, in the eight materials houses are built of (content/houseWalls.ts:
// HOUSE_WALLS). One painter for both places it is seen: the front of a house with its roof on (houses/shell.ts) and the
// wall tile itself, with the roof off or built by the golem on its own (tiles.ts). Presentation only.
//
// `y` runs 0..23 down the front: 0..7 is what is under the eaves, 8..23 the face of the wall tile.
import { WS } from "../../content/tiles";
import { HOUSE_WALL_KINDS, type HouseWallKind } from "../../content/houseWalls";
import { hash2 } from "../../core/rng";
import { type C3, add, cobbles, course, mix, mod, vn } from "../halls/noise";
import type { TopStuff } from "../topStuff";

const kindOf = (style: number): HouseWallKind => HOUSE_WALL_KINDS[style - WS.HOUSE] ?? "timber";

/** The room wall whose cut top goes with each (art/rooms.ts: cutPix), so a wall is of one material all round. */
const TOPS: Record<HouseWallKind, number> = {
  timber: WS.PLASTER, stone: WS.STONE, brick: WS.BRICK, plank: WS.PANEL, daub: WS.PLASTER, rubble: WS.RUBBLE, log: WS.LOGS, lapped: WS.TARRED,
};
export const streetTop = (style: number) => TOPS[kindOf(style)];
const STUFF: Partial<Record<HouseWallKind, TopStuff>> = { plank: "boards", daub: "daub", rubble: "fieldstone" };
/** The street walls whose top is their own material and not their room wall's (art/topStuff.ts). */
export const streetStuff = (style: number) => STUFF[kindOf(style)];

const scale = (c: C3, f: number): C3 => [c[0] * f, c[1] * f, c[2] * f];

/** Laid stone or brick, `H` px a course and about `L` long. */
function laid(wx: number, y: number, H: number, L: number, base: C3, joint: C3, spread: number, seed: number): C3 {
  const s = course(wx, y, H, L, Math.floor(L / 3), seed);
  if (s.v === s.h - 1 || s.u === s.w - 1) return joint;
  return add(base, (hash2(s.id, 2, seed + 1) - 0.5) * spread + (s.v === 0 ? 12 : s.v === s.h - 2 ? -9 : 0) + (s.u === 0 ? 5 : 0));
}
const OAK: C3 = [104, 74, 46];
/** A squared oak timber: `a` px across it of `w`, `along` it. */
function beam(a: number, w: number, along: number, seed: number): C3 {
  const f = (a === 0 ? 1.22 : a === w - 1 ? 0.58 : 0.96) * (0.92 + vn(along, a * 3 + seed, 6, 521) * 0.18);
  return scale(OAK, f);
}

const FACES: Record<HouseWallKind, (wx: number, y: number) => C3> = {
  // an oak frame filled with limewashed plaster
  timber(wx, y) {
    const s = mod(wx, 24), bay = Math.floor(wx / 24);
    if (y >= 20) return beam(y - 20, 3, wx, 1);
    if (y >= 8 && y < 11) return beam(y - 8, 3, wx, 2);
    if (s < 3) return beam(s, 3, y, bay);
    // a brace in every third bay
    if (mod(bay, 3) === 1 && y > 10) { const at = 3 + (19 - y) * 1.6, d = s - at; if (d >= 0 && d < 3) return beam(Math.floor(d), 3, y, bay + 9); }
    const f = 0.95 + (vn(wx, y, 9, 522) - 0.5) * 0.14 - (s === 3 ? 0.14 : 0) - (y === 11 ? 0.16 : 0) - (y > 17 ? 0.06 : 0);
    return scale([200, 182, 146], f);
  },
  // dressed ashlar over a plinth
  stone(wx, y) {
    if (y >= 20) return y === 20 ? [166, 158, 144] : mod(wx, 21) === 20 ? [58, 54, 50] : [104, 98, 90];
    return laid(wx, y + 1, 5, 15, [142, 135, 123], [74, 69, 63], 20, 531);
  },
  brick(wx, y) {
    if (y >= 20) return y === 20 ? [150, 142, 128] : [104, 97, 88];
    return laid(wx, y, 3, 8, [142, 78, 58], [66, 46, 42], 34, 541);
  },
  // upright boards, nailed top and bottom
  plank(wx, y) {
    const u = mod(wx, 6), k = Math.floor(wx / 6);
    if (u === 5 || y === 8) return [48, 33, 22];
    if ((y === 11 || y === 19) && u === 2) return [44, 38, 38];
    if (y >= 21) return scale([96, 70, 45], y === 21 ? 0.86 : 0.6);
    return scale([138, 102, 66], (0.84 + hash2(k, 3, 551) * 0.26) * (u === 0 ? 1.12 : 1) * (vn(wx * 2, y, 5, 552) > 0.7 ? 0.88 : 1));
  },
  // clay and straw over wattle, patched, and fallen away here and there
  daub(wx, y) {
    if (y >= 20) { const k = cobbles(wx, y * 1.4, 6, 561); return k.d2 - k.d1 < 1.1 ? [58, 50, 40] : add([122, 112, 96], (hash2(k.id, 1, 562) - 0.5) * 26); }
    const bare = vn(wx, y * 1.5, 7, 563);
    if (bare > 0.8) return mod(y, 3) === 0 ? [62, 44, 28] : mod(wx + (mod(y, 6) < 3 ? 0 : 3), 6) < 2 ? [122, 90, 56] : [92, 66, 42];
    const straw = hash2(wx >> 1, y, 564) < 0.07 ? 16 : 0;
    return add([196, 176, 134], (vn(wx, y, 8, 565) - 0.5) * 30 + straw - (y === 8 ? 20 : 0));
  },
  // fieldstone, limewashed till only the joints are dark
  rubble(wx, y) {
    const k = cobbles(wx, y * 1.35, 7, 571);
    if (k.d2 - k.d1 < 1.2) return [118, 108, 92];
    return add(y >= 20 ? [150, 144, 126] : [190, 182, 162], (hash2(k.id, 1, 572) - 0.5) * 24 - (k.dx + k.dy) * 2.2);
  },
  // round logs, moss between them
  log(wx, y) {
    const v = mod(y, 5), k = Math.floor(y / 5), s = Math.floor((wx + k * 37) / 61);
    if (v === 4) return vn(wx, k * 9, 5, 581) > 0.5 ? [74, 84, 44] : [36, 26, 18];
    if (mod(wx + k * 37, 61) === 0) return [40, 28, 20];
    return scale([140, 101, 63], [1.2, 1.04, 0.86, 0.62][v] * (0.88 + hash2(s, k, 582) * 0.22) * (vn(wx, y, 9, 583) > 0.72 ? 0.86 : 1));
  },
  // tarred weatherboard, lapped, with a tide mark near the ground
  lapped(wx, y) {
    const v = mod(y, 4), k = Math.floor(y / 4), at = mod(wx + k * 23, 41);
    const c = scale([92, 80, 66], (v === 0 ? 1.3 : v === 3 ? 0.5 : 0.98) * (at === 0 ? 0.55 : 1) * (0.86 + hash2(Math.floor((wx + k * 23) / 41), k, 591) * 0.26));
    return y > 17 ? mix(c, [116, 122, 106], Math.max(0, vn(wx, y, 9, 592) - 0.42) * 0.8) : c;
  },
};

/** A pixel of a street front (`style`: WS.HOUSE + the wall's kind), `y` 0..23 down it. */
export function streetPix(style: number, wx: number, y: number): C3 {
  // (it stands in its own shade: a dark line where it meets the ground)
  if (y >= 23) return scale(FACES[kindOf(style)](wx, 22), 0.55);
  return add(FACES[kindOf(style)](wx, y), (hash2(wx, y, 511) - 0.5) * 7);
}
