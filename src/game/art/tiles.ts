// Tiles: the background bake (floors, walls, surface ground, thicket, plus the
// decal pass over them) and the sprites that stand on tiles and depth-sort with
// props (rubble, the cracked wall, pillars, the locked door, gaol bars).
// Presentation only.
import type { AreaData, DecalDef } from "../map";
import { TS, T, FS, WS, TV, WALL_RISE, isDoorT, isOpenDoorT, isOpeningT, isSideDoorT, isWallMassT, isGroundFS, wallRises } from "../content/tiles";
import { hash2, makeSprite, Sprite, Pen, clamp } from "../util";
import { S, WD, IR, GD } from "./palette";
import { cached, stoneBlob } from "./common";
import { decalsNear, drawDecal } from "./decals";
import { FRONT_H } from "../content/town";
import { houseShape, PAD, type HouseShape } from "./houses";
import { ALL_BUILDINGS as BUILDINGS } from "../content/villages";
import { townFloorPix, rampartFacePix, rampartTopPix } from "./tilesTown";
import { flightPix } from "./stairs";
import { townGroundPix, resetTownGround } from "./townGround";
import { trailPix, trailsNear } from "./trail";
import { byWater, shorePix, waterPix } from "./water";
import { INK, cutPix, isRoomWS, wallPix } from "./rooms";
import { doorFacePix, sideLeafPix, sideSillPix } from "./houses/doors";
import { ringPix } from "./houses/shell";
import { streetStuff, streetTop } from "./houses/street";
import { stuffTopPix } from "./topStuff";
import { FAR, NO_RIM, rimAt, resetRim } from "./wallTop";
import { isHouseWS } from "../content/houseWalls";
import { isHallFS, isHallWS, HALL_WALL_OF, HF, HW } from "../content/halls";
import { lodeAt } from "../content/geology";
import { isRockWS, lodePix, rockFacePix, rockTopPix } from "./deep";
import { hallFloorPix } from "./halls/floors";
import { hallFacePix, hallTopPix } from "./halls/walls";

// ---------------- Background baking ----------------
/** What background baking reads from an area. */
export type BakeSource = Pick<AreaData, "w" | "h" | "grid" | "style" | "decals"> & Partial<Pick<AreaData, "tvar" | "trails" | "artAt" | "houses">> & {
  /** Was the wall on this tile put up in play, on what was open ground (world/area.ts)? What lies on that ground is under it. */
  raised?(tx: number, ty: number): boolean;
  /** Which of `decals` have been cleaned away, and the mess that has come since (world/messes.ts). */
  mess?: { readonly swept: ReadonlySet<number>; readonly live: readonly DecalDef[] };
};
type C3 = [number, number, number];
const isWall = (m: BakeSource, x: number, y: number) =>
  x < 0 || y < 0 || x >= m.w || y >= m.h ? true : isWallMassT(m.grid[y * m.w + x]);

function floorPix(style: number, tx: number, ty: number, lx: number, ly: number): C3 {
  const wx = tx * TS + lx, wy = ty * TS + ly;
  const n = (hash2(wx, wy, 7) - 0.5) * 12;
  if (isGroundFS(style)) return groundPix(style, tx, ty, wx, wy, n);
  // the old halls' paving (art/halls/floors.ts)
  if (isHallFS(style)) return hallFloorPix(style, wx, wy, n);
  // where a wall was mined away: the tile keeps the wall's style, and is what the pick left of it (sim/mining.ts)
  if (isHallWS(style)) return hallFloorPix(HF.DUG, wx, wy, n);
  // the market town's pavings and floors (art/tilesTown.ts)
  if (style >= FS.SETT) { const c = townFloorPix(style, tx, ty, lx, ly, n); if (c) return c; }
  if (style === FS.MARBLE) {
    if (lx === 15 || ly === 15) return [34 + n * 0.3, 32, 40];
    const light = (tx + ty) & 1;
    const base: C3 = light ? [86, 82, 94] : [50, 47, 58];
    const v = Math.sin(wx * 0.31 + wy * 0.17 + Math.sin(wy * 0.21 + tx * 3) * 2.4);
    let k = Math.abs(v) < 0.07 ? (light ? -16 : 14) : 0;
    if (hash2(wx >> 1, wy >> 1, 9) < 0.015) k -= 18;
    const age = 0.82 + hash2(tx, ty, 3) * 0.18;
    if (lx === 0 || ly === 0) k += 8;
    return [(base[0] + k + n) * age, (base[1] + k + n) * age, (base[2] + k + n) * age];
  }
  if (style === FS.BRICK) {
    const row = Math.floor(wy / 8);
    const off = row & 1 ? 4 : 0;
    if ((wx + off) % 8 === 7 || wy % 8 === 7) return [28, 24, 23];
    const b = Math.floor((wx + off) / 8);
    const t = (hash2(b, row, 4) - 0.5) * 16;
    const bev = (wx + off) % 8 === 0 || wy % 8 === 0 ? 7 : 0;
    return [54 + t + n + bev, 48 + t + n + bev, 44 + t + n + bev];
  }
  if (style === FS.WOOD) {
    const row = Math.floor(wy / 4);
    if (wy % 4 === 3) return [28, 19, 13];
    const off = Math.floor(hash2(row, 0, 11) * 24);
    const seg = Math.floor((wx + off) / 24);
    if ((wx + off) % 24 === 0) return [30, 21, 15];
    if (hash2(seg, row, 12) < 0.07) return [18, 13, 10];
    const g = Math.sin(wx * 0.7 + hash2(seg, row, 13) * 20) * 5;
    const t = (hash2(seg, row, 14) - 0.5) * 18;
    return [72 + g + t + n * 0.6, 50 + g * 0.7 + t * 0.7 + n * 0.5, 33 + g * 0.5 + t * 0.5 + n * 0.4];
  }
  if (style === FS.COBBLE) {
    const cs = 6;
    const cx = Math.floor(wx / cs), cy = Math.floor(wy / cs);
    let d1 = 99, d2 = 99, id = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const px = (cx + i) * cs + hash2(cx + i, cy + j, 21) * cs;
        const py = (cy + j) * cs + hash2(cx + i, cy + j, 22) * cs;
        const d = Math.hypot(wx - px, wy - py);
        if (d < d1) { d2 = d1; d1 = d; id = (cx + i) * 131 + (cy + j); }
        else if (d < d2) d2 = d;
      }
    if (d2 - d1 < 1.2) return [26, 24, 23];
    const t = (hash2(id, 1, 23) - 0.5) * 20;
    return [64 + t - d1 * 2 + n, 59 + t - d1 * 2 + n, 55 + t - d1 * 2 + n];
  }
  // FLAG
  const layout = Math.floor(hash2(tx, ty, 1) * 4);
  let sx0 = 0, sy0 = 0, sw = 16, sh = 16;
  const sp = 6 + Math.floor(hash2(tx, ty, 2) * 5);
  if (layout === 1) { if (ly < sp) sh = sp; else { sy0 = sp; sh = 16 - sp; } }
  else if (layout === 2) { if (lx < sp) sw = sp; else { sx0 = sp; sw = 16 - sp; } }
  else if (layout === 3) {
    if (lx < 8) sw = 8; else { sx0 = 8; sw = 8; }
    if (ly < 8) sh = 8; else { sy0 = 8; sh = 8; }
  }
  if (lx === sx0 + sw - 1 || ly === sy0 + sh - 1) return [32, 28, 26];
  const sid = tx * 977 + ty * 131 + sx0 * 7 + sy0;
  const t = (hash2(sid, 3, 5) - 0.5) * 16;
  let bev = 0;
  if (lx === sx0 || ly === sy0) bev = 9;
  else if (lx === sx0 + sw - 2 || ly === sy0 + sh - 2) bev = -7;
  return [60 + t + n + bev, 55 + t + n + bev, 50 + t * 0.9 + n + bev];
}

// ---- surface ground
const LEAF_PAL: C3[] = [[78, 56, 32], [96, 70, 36], [66, 46, 28], [88, 52, 30], [104, 82, 44], [52, 64, 32]];
let patchTx = -1, patchTy = -1, patchV = 0;
function groundPix(style: number, tx: number, ty: number, wx: number, wy: number, n: number): C3 {
  // per-tile brightness patch (memoised: the bake visits a tile's pixels together)
  if (tx !== patchTx || ty !== patchTy) { patchTx = tx; patchTy = ty; patchV = hash2(tx >> 1, ty >> 1, 41) * 0.5 + hash2(tx, ty, 42) * 0.5; }
  return groundTexture(style, wx, wy, n, patchV);
}
/** One natural ground style at a pixel, at a given patch brightness (0..1). */
function groundTexture(style: number, wx: number, wy: number, n: number, patch: number): C3 {
  switch (style) {
    case FS.DIRT: {
      const peb = hash2(wx, wy, 43) < 0.04 ? 14 : 0;
      return [74 + n + patch * 10 + peb, 60 + n + patch * 6 + peb, 44 + n * 0.8 + peb];
    }
    case FS.ROAD: {
      // a metalled road gone soft with age: small rounded cobbles packed in earth, dust-grey and warm, the odd one sunk
      // or missing (earth showing), so that it sits between the verge's earth and the meadow rather than against them
      const cs = 5, cx = Math.floor(wx / cs), cy = Math.floor(wy / cs);
      let d1 = 99, d2 = 99, id = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const px = (cx + i) * cs + hash2(cx + i, cy + j, 121) * cs, py = (cy + j) * cs + hash2(cx + i, cy + j, 122) * cs;
        const d = Math.hypot(wx - px, wy - py);
        if (d < d1) { d2 = d1; d1 = d; id = (cx + i) * 131 + (cy + j); } else if (d < d2) d2 = d;
      }
      const lost = hash2(id, 3, 124) < 0.1;
      if (lost || d2 - d1 < 1.1) { const e = hash2(wx, wy, 125) < 0.06 ? 8 : 0; return [66 + n * 0.6 + e + patch * 6, 55 + n * 0.5 + e + patch * 4, 42 + n * 0.4 + e]; }
      const t = (hash2(id, 1, 123) - 0.5) * 22, dust = hash2(wx >> 1, wy >> 1, 126) < 0.12 ? 7 : 0;
      return [104 + t - d1 * 3 + n + dust + patch * 6, 94 + t - d1 * 3 + n + dust + patch * 5, 80 + t * 0.9 - d1 * 3 + n * 0.8 + dust + patch * 3];
    }
    case FS.EARTH: {
      // bare packed earth: lighter, pebbly, with hairline drying cracks
      const h = hash2(wx, wy, 101);
      const peb = h < 0.035 ? 16 : h > 0.985 ? -14 : 0;
      const crack = hash2(wx >> 3, wy, 102) < 0.05 && hash2(wx, wy >> 2, 103) < 0.5 ? -12 : 0;
      const k = peb + crack + patch * 8;
      return [80 + n + k, 64 + n * 0.9 + k * 0.85, 47 + n * 0.7 + k * 0.6];
    }
    case FS.MOSS: {
      // cushion moss: soft clumps with bright tips and dark seams between them
      const clump = hash2(wx >> 2, wy >> 2, 104), tip = hash2(wx, wy, 105);
      const seam = (wx & 3) === 0 && (wy & 3) === 0 && clump < 0.4 ? -14 : 0;
      const hi = tip > 0.93 ? 16 : tip < 0.05 ? -10 : 0;
      const k = (clump - 0.5) * 10 + seam + hi;
      return [44 + n * 0.5 + k * 0.6 + patch * 6, 72 + n + k + patch * 10, 30 + n * 0.4 + k * 0.3];
    }
    case FS.LEAF: {
      // leaf litter: overlapping 2-3px leaves in autumn browns, a few still green
      const lx = (wx + ((wy >> 1) & 1)) >> 1, ly = wy >> 1;
      const lf = hash2(lx, ly, 106);
      if (lf < 0.12) return [30 + n * 0.5, 24 + n * 0.4, 18 + n * 0.3];
      const c = LEAF_PAL[Math.floor(hash2(lx, ly, 107) * LEAF_PAL.length)];
      const vein = hash2(wx, wy, 108) < 0.1 ? -10 : 0;
      return [c[0] + n * 0.6 + vein, c[1] + n * 0.6 + vein, c[2] + n * 0.4 + vein];
    }
    case FS.MUD: {
      // dark wet mud with a faint sheen and the odd water film
      const sheen = hash2(wx >> 1, wy, 109) < 0.025 ? 26 : 0;
      const wet = hash2(wx >> 3, wy >> 2, 110) < 0.25 ? -8 : 0;
      const k = sheen + wet + patch * 6;
      return [46 + n * 0.6 + k * 0.8, 38 + n * 0.5 + k * 0.85, 30 + n * 0.5 + k];
    }
  }
  const blade = hash2(wx, wy >> 1, 44);
  const b = blade < 0.12 ? 12 : blade > 0.9 ? -10 : 0;
  return [40 + n * 0.6 + patch * 8 + b * 0.4, 64 + n + patch * 14 + b, 34 + n * 0.5 + patch * 4];
}

/**
 * Natural ground styles meet along ragged, noise-warped borders instead of tile
 * edges: each pixel samples the style of a jittered neighbour (4px blocks plus
 * a 1px dither), so meadows, moss, leaf litter and mud bleed into each other.
 */
function warpedGroundStyle(m: BakeSource, st: number, tx: number, ty: number, wx: number, wy: number): number {
  const d1 = (Math.imul(wx, 73856093) ^ Math.imul(wy, 19349663)) >>> 0;
  const jx = Math.floor((hash2(wx >> 2, wy >> 2, 111) - 0.5) * 11 + ((d1 & 3) - 1.5));
  const jy = Math.floor((hash2(wx >> 2, wy >> 2, 113) - 0.5) * 11 + (((d1 >> 2) & 3) - 1.5));
  const nx = (wx + jx) >> 4, ny = (wy + jy) >> 4;
  if ((nx === tx && ny === ty) || nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) return st;
  const k = ny * m.w + nx;
  if (m.grid[k] !== T.FLOOR) return st;
  const s2 = m.style[k];
  return isGroundFS(s2) ? s2 : st;
}

/** Does any neighbouring floor tile have a different natural ground style? (Only those tiles need the warped border.) */
function groundBorder(m: BakeSource, st: number, tx: number, ty: number): boolean {
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const x = tx + i, y = ty + j;
    if ((i === 0 && j === 0) || x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
    const k = y * m.w + x;
    if (m.grid[k] === T.FLOOR && m.style[k] !== st && isGroundFS(m.style[k])) return true;
  }
  return false;
}

/**
 * A stair tile (FS.STAIR): one pixel of the flight it is part of (art/stairs.ts). The flight is the run of stair
 * tiles this one stands in, whatever lies on them: its walls are at the run's two sides, its wear down the run's
 * middle, and its steps are laid out over the run's length, foot at the north end and top at the south. A fall
 * of rubble on a step does not end the run (the steps are there under it). Memoised: the bake visits a tile's
 * pixels together.
 */
let stairM: BakeSource | null = null, stairTx = -1, stairTy = -1, stairX0 = 0, stairW = 0, stairY0 = 0, stairH = 0;
function stairPix(m: BakeSource, tx: number, ty: number, lx: number, ly: number): C3 {
  if (m !== stairM || tx !== stairTx || ty !== stairTy) {
    const is = (x: number, y: number) => x >= 0 && y >= 0 && x < m.w && y < m.h && m.style[y * m.w + x] === FS.STAIR && !isWallMassT(m.grid[y * m.w + x]);
    let x0 = tx, x1 = tx, y0 = ty, y1 = ty;
    while (is(x0 - 1, ty)) x0--;
    while (is(x1 + 1, ty)) x1++;
    while (is(tx, y0 - 1)) y0--;
    while (is(tx, y1 + 1)) y1++;
    stairM = m; stairTx = tx; stairTy = ty; stairX0 = x0; stairW = (x1 - x0 + 1) * TS; stairY0 = y0; stairH = (y1 - y0 + 1) * TS;
  }
  return flightPix((tx - stairX0) * TS + lx, (ty - stairY0) * TS + ly, stairW, stairH);
}

function thicketPix(tx: number, ty: number, lx: number, ly: number): C3 {
  const wx = tx * TS + lx, wy = ty * TS + ly;
  const leaf = hash2(wx >> 1, wy >> 1, 45), n = (hash2(wx, wy, 46) - 0.5) * 8;
  const hi = leaf > 0.82 ? 18 : leaf < 0.2 ? -8 : 0;
  return [16 + n + hi * 0.5, 32 + n + hi, 20 + n + hi * 0.4];
}

function wallFacePix(tx: number, ty: number, lx: number, ly: number): C3 {
  const wx = tx * TS + lx;
  const n = (hash2(wx, ty * 16 + ly, 8) - 0.5) * 10;
  if (ly === 0) return [104, 97, 110];
  if (ly === 1) return [84, 78, 90];
  if (ly === 2) return [30, 27, 34];
  const r = Math.floor((ly - 3) / 4);
  const off = r & 1 ? 4 : 0;
  if ((wx + off) % 8 === 7 || (ly - 3) % 4 === 3) return [28, 24, 30];
  const b = Math.floor((wx + off) / 8);
  const bid = b * 31 + ty * 7 + r;
  if (hash2(bid, 1, 33) < 0.05) return [14, 12, 16];
  let t = (hash2(bid, 2, 34) - 0.5) * 18;
  if ((ly - 3) % 4 === 0) t += 8;
  if (ly >= 14) t -= 14;
  if (ly > 9 && hash2(bid, 5, 35) < 0.22 && hash2(wx, ly, 36) < 0.6) return [48 + n, 62 + n, 38 + n];
  return [66 + t + n, 60 + t + n, 70 + t + n];
}

/**
 * The wall style of a tile that bakes as wall in the old halls, or 0 if it is not one of theirs. A cracked wall and a
 * locked door carry a floor style (what shows once they are gone), so theirs is the style that goes with that floor.
 */
function hallWall(st: number): number {
  return isHallWS(st) ? st : isHallFS(st) ? HALL_WALL_OF[st] ?? HW.ROUGH : 0;
}
/** Is a tile wall that is painted here: masonry, a door or a pane, and not a building with a picture of its own? */
const isBuilt = (m: BakeSource, i: number) => { const t = m.grid[i]; return (t === T.WALL || t === T.CRACKED || (isOpeningT(t) && !isSideDoorT(t))) && m.tvar?.[i] !== TV.HOUSE; };
/** What a wall tile is built of. A cracked one matches the masonry it stands in, without changing the floor it hides. */
function builtOf(m: BakeSource, i: number): number {
  if (m.grid[i] === T.CRACKED) return hallWall(m.style[m.grid[i - m.w] === T.WALL ? i - m.w : i + m.w]) || hallWall(m.style[i]);
  return m.grid[i] === T.WALL ? hallWall(m.style[i]) || m.style[i] : m.style[i];
}
const lodeIn = (m: BakeSource, i: number) => (m.grid[i] === T.WALL ? lodeAt(m.tvar?.[i]) : undefined);

/** A pixel of a wall tile's face: the south side of it, which fills its tile (content/tiles.ts: WALL_RISE has the shape of a wall). */
function facePix(m: BakeSource, tx: number, ty: number, lx: number, ly: number): C3 {
  const i = ty * m.w + tx, t = m.grid[i], st = builtOf(m, i), openL = !isWall(m, tx - 1, ty), openR = !isWall(m, tx + 1, ty);
  // (whatever the wall is of, and whichever side of the house it is, a door is a door)
  if (isDoorT(t)) return doorFacePix(isOpenDoorT(t), lx, ly, tx > 0 && isDoorT(m.grid[i - 1]), tx + 1 < m.w && isDoorT(m.grid[i + 1]));
  // (the leaf of a door in a side wall stands up in front of the end of the wall behind it)
  const leaf = ty + 1 < m.h && m.grid[i + m.w] === T.SIDE_DOOR ? sideLeafPix(lx, ly - TS) : null;
  if (leaf) return leaf;
  if (isHallWS(st)) {
    const X = tx - (m.artAt?.x ?? 0), Y = ty - (m.artAt?.y ?? 0), lode = lodeIn(m, i);
    const c = st === HW.ROCK ? rockFacePix(X, Y, lx, ly, openL, openR) : hallFacePix(st, X, Y, lx, ly, openL, openR);
    return lode ? lodePix(lode, true, X, Y, lx, ly, NO_RIM, c) : c;
  }
  if (isHouseWS(st)) return ringPix(t, st, tx, lx, ly, openL, openR);
  if (isRoomWS(st)) return (lx === 0 && openL) || (lx === 15 && openR) ? INK : wallPix(st, tx * TS + lx, ly + TS);
  return st === WS.RAMPART ? rampartFacePix(tx, ty, lx, ly) : isOpeningT(t) ? ringPix(t, st, tx, lx, ly, openL, openR) : wallFacePix(tx, ty, lx, ly);
}

/** A pixel of the top of wall tile (tx, ty), `r` rows down it. (The top lies WALL_RISE px up the map from its tile.) */
function topPix(m: BakeSource, tx: number, ty: number, lx: number, r: number): C3 {
  const i = ty * m.w + tx, q = rimAt(m, tx, ty, lx, r), st = builtOf(m, i);
  if (isHallWS(st)) {
    const X = tx - (m.artAt?.x ?? 0), Y = ty - (m.artAt?.y ?? 0), lode = lodeIn(m, i);
    const c = isRockWS(st) ? rockTopPix(X, Y, lx, r, q) : hallTopPix(st, X, Y, lx, r, q);
    return lode ? lodePix(lode, false, X, Y, lx, r, q, c) : c;
  }
  if (st === WS.RAMPART) return rampartTopPix(tx, ty, lx, r, q);
  const cut = isHouseWS(st) ? streetTop(st) : isRoomWS(st) ? st : 0;
  // (a wall one tile thick is one plank or one course all the way across: it has no dark middle)
  if (cut && (q.thin || q.d < FAR)) {
    const d = q.thin ? Math.min(q.d, 6) : q.d, stuff = isHouseWS(st) ? streetStuff(st) : st === WS.RUBBLE ? "fieldstone" : undefined;
    // (inside its inked edge and short of the dark middle, as cutPix has them)
    if (stuff && d > 0 && d < 8) return stuffTopPix(stuff, tx * TS + lx, ty * TS + r, d - 1, q);
    return cutPix(cut, d, q.side === "l" || q.side === "r" ? ty * TS + r : tx * TS + lx);
  }
  const n = hash2(tx * TS + lx, ty * TS + r, 9) * 4;
  return q.d === 0 ? [50, 45, 56] : q.d === 1 ? [30, 26, 34] : [16 + n, 13 + n, 19 + n];
}

/** All of a wall tile as it is seen, into `d` (RGBA, TS x (TS + WALL_RISE)): its top from WALL_RISE px above the tile, and its face (art/wallSprite.ts). */
export function wallImage(m: BakeSource, tx: number, ty: number, d: Uint8ClampedArray) {
  resetRim();
  const face = !isWall(m, tx, ty + 1);
  for (let y = 0, k = 0; y < TS + WALL_RISE; y++) for (let lx = 0; lx < TS; lx++, k += 4) {
    const c = y >= WALL_RISE && face ? facePix(m, tx, ty, lx, y - WALL_RISE) : y < TS ? topPix(m, tx, ty, lx, y) : topPix(m, tx, ty + 1, lx, y - TS);
    d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
  }
}

/** What of a wall's top stands over the ground behind it (wallRises): its first WALL_RISE rows, put down over the tile to the north. */
function bakeRise(ctx: CanvasRenderingContext2D, m: BakeSource, tx: number, ty: number, ox: number, oy: number) {
  const img = ctx.createImageData(TS, WALL_RISE);
  for (let r = 0, k = 0; r < WALL_RISE; r++) for (let lx = 0; lx < TS; lx++, k += 4) {
    const c = topPix(m, tx, ty, lx, r);
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, tx * TS - ox, ty * TS - WALL_RISE - oy);
}

/** Ambient occlusion at the foot of a wall (rows down from it) and beside one (columns out from it). */
const AO_FOOT = [0.4, 0.52, 0.63, 0.73, 0.81, 0.88, 0.94, 0.98];
const AO_SIDE = [0.6, 0.74, 0.85, 0.93, 0.98];

/**
 * How the floor is baked (Settings > Display > Graphics; view/gfx.ts sets it, and the view re-bakes its chunks when it
 * changes). `wallShade`: "soft", the shade above, with its radial inner corners; "classic", the narrower shade this was
 * before (4 rows down, 2 columns out, no corner shade); "off", none. `townBlend`: Westwake's open ground as one blended
 * surface (townGround.ts); off, its tiles bake with their own floor art, as they did before.
 */
export type WallShade = "soft" | "deep" | "classic" | "off";
export const bakeStyle: { wallShade: WallShade; townBlend: boolean; relief: boolean } = { wallShade: "soft", townBlend: true, relief: false };
interface ShadeStyle {
  foot: readonly number[]; side: readonly number[]; corners: boolean;
  /** Deep only: the shade on the ground just north of a wall (rows up from it), how far inner corners reach (px), the
   * pooled shade in the corners of rooms, and the ground round houses (bakeHouseShade). */
  south?: readonly number[]; cornerR?: number; pools?: boolean; houses?: boolean;
}
const WALL_SHADE: Record<WallShade, ShadeStyle> = {
  soft: { foot: AO_FOOT, side: AO_SIDE, corners: true },
  // (the Epic preset's: the old overhaul's multi-radius wall and corner darkening, baked into the floor once instead of
  // worked out on every frame, so it costs nothing to draw)
  deep: {
    foot: [0.34, 0.43, 0.51, 0.58, 0.64, 0.7, 0.75, 0.8, 0.84, 0.88, 0.91, 0.94, 0.96, 0.98],
    side: [0.5, 0.6, 0.68, 0.75, 0.81, 0.86, 0.9, 0.94, 0.97, 0.99],
    corners: true, south: [0.7, 0.76, 0.82, 0.87, 0.91, 0.94, 0.96, 0.98], cornerR: 9, pools: true, houses: true,
  },
  classic: { foot: [0.45, 0.6, 0.75, 0.88], side: [0.7, 0.85], corners: false },
  off: { foot: [], side: [], corners: false },
};

/** The houses that reach into a rect of tiles. */
const housesIn = (m: BakeSource, x0: number, y0: number, x1: number, y1: number) => (m.houses ?? []).filter((q) => q.x <= x1 && q.y <= y1 && q.x + q.w > x0 && q.y + q.h > y0);

// (`ox`, `oy`: where the destination canvas's own (0, 0) lies in the area, px. The view bakes into chunk canvases
// (view/areaView.ts), each a small window on a large area; with the origin at 0 this is the bake it always was,
// and with any other the same pixels land `ox`, `oy` up and left. Tiles go down with putImageData, which takes no
// transform, so the origin is subtracted there; decals draw through the context, so it is translated for them.)
// (`tops` false: the ground as it is behind the walls, without what stands over it. The view shows that through a wall's
// top while a building tool is in hand: view/seeThrough.ts.)
export function bakeRegion(ctx: CanvasRenderingContext2D, m: BakeSource, x0: number, y0: number, x1: number, y1: number, ox = 0, oy = 0, tops = true) {
  const MW = m.w; x0 = clamp(x0, 0, m.w - 1); y0 = clamp(y0, 0, m.h - 1); x1 = clamp(x1, 0, m.w - 1); y1 = clamp(y1, 0, m.h - 1);
  const w = (x1 - x0 + 1) * TS, h = (y1 - y0 + 1) * TS;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  resetTownGround(); resetRim();
  const shade = WALL_SHADE[bakeStyle.wallShade];
  // the tile the art counts from (AreaData.artAt): stone and boards are cut from noise and set out from fixed points in
  // those tiles, so what is painted for a place does not change when the place is moved about on its map
  const ax = m.artAt?.x ?? 0, ay = m.artAt?.y ?? 0;
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      const t = m.grid[ty * MW + tx];
      const index = ty * MW + tx;
      const shore = t === T.FLOOR && byWater(m, tx, ty);
      // a cracked wall bakes as the wall it is part of; its damage is the tile sprite drawn over it (rubbleSprite)
      const wall = t === T.WALL || t === T.CRACKED, face = !isWall(m, tx, ty + 1);
      const st = m.style[ty * MW + tx];
      // (what of a wall's top lies on this tile: the lower half of its own, and the upper half of the next one's)
      const built = isBuilt(m, index), next = built && !face && ty + 1 < m.h && isBuilt(m, index + MW) ? ty + 1 : ty;
      // (the edge of the map casts no shadow: where ground runs to it, the tiles simply end)
      const aoU = !wall && ty > 0 && isWall(m, tx, ty - 1);
      // (a house's painting brings its own shade down its sides: art/houses)
      const beside = (x: number) => isWall(m, x, ty) && m.tvar?.[ty * MW + x] !== TV.HOUSE;
      const aoL = !wall && tx > 0 && beside(tx - 1);
      const aoR = !wall && tx < MW - 1 && beside(tx + 1);
      // an inner corner: wall on the diagonal only (the two walls' shade meets there and fills the corner)
      const aoUL = shade.corners && !wall && !aoU && !aoL && tx > 0 && ty > 0 && isWall(m, tx - 1, ty - 1);
      const aoUR = shade.corners && !wall && !aoU && !aoR && tx < MW - 1 && ty > 0 && isWall(m, tx + 1, ty - 1);
      // (deep: a wall to the south shades the ground behind it a little, and the lower inner corners too)
      // (not behind a house: its shade follows the line of its roof, not of its tiles; bakeHouseShade)
      const behind = (x: number) => isWall(m, x, ty + 1) && m.tvar?.[(ty + 1) * MW + x] !== TV.HOUSE;
      const aoD = !!shade.south && !wall && ty < m.h - 1 && behind(tx);
      const aoDL = !!shade.south && !wall && !aoD && !aoL && tx > 0 && ty < m.h - 1 && behind(tx - 1);
      const aoDR = !!shade.south && !wall && !aoD && !aoR && tx < MW - 1 && ty < m.h - 1 && behind(tx + 1);
      const covered = aoD && wallRises(m, tx, ty + 1), cr = shade.cornerR ?? 5;
      const dirty = t === T.RUBBLE || t === T.CRACKED;
      // the market town's open ground is one blended surface (art/townGround.ts), not styles picked tile by tile
      const tv = m.tvar?.[ty * MW + tx], village = tv === TV.VILLAGE_GROUND;
      const town = bakeStyle.townBlend && !wall && (tv === TV.TOWN_GROUND || village);
      // a house's own footprint: the ground shows wherever its painting is not (behind the far corners of a sloping
      // roof), and it is the ground behind the house running on, the same surface with no seam
      const under = wall && tv === TV.HOUSE, over = ty > 0 ? m.tvar?.[index - MW] : undefined;
      const underTown = under && bakeStyle.townBlend && (over === TV.TOWN_GROUND || over === TV.VILLAGE_GROUND);
      const ground = !town && t === T.FLOOR && isGroundFS(st) && groundBorder(m, st, tx, ty);
      // worn paths lie over natural ground only: paving, boards and stairs are never worn through
      const trail = m.trails && t === T.FLOOR && (!town || village) && st !== FS.ROAD && isGroundFS(st) ? trailsNear(m.trails, tx, ty) : null;
      for (let ly = 0; ly < TS; ly++)
        for (let lx = 0; lx < TS; lx++) {
          let c: C3;
          if (t === T.THICKET) c = thicketPix(tx, ty, lx, ly);
          else if (built) c = face ? facePix(m, tx, ty, lx, ly) : ly < TS - WALL_RISE ? topPix(m, tx, ty, lx, ly + WALL_RISE) : next === ty ? topPix(m, tx, ty, lx, ly) : topPix(m, tx, next, lx, ly + WALL_RISE - TS);
          else if (t === T.WATER) c = waterPix(m, groundTexture, tx * TS + lx, ty * TS + ly);
          else if (under) c = underTown ? townGroundPix(m, groundTexture, tx, ty, lx, ly) : floorPix(isGroundFS(st) ? st : FS.DIRT, tx, ty, lx, ly);
          else {
            c = isSideDoorT(t) ? sideSillPix(lx, ly) : town ? townGroundPix(m, groundTexture, tx, ty, lx, ly) : st === FS.STAIR ? stairPix(m, tx, ty, lx, ly) : floorPix(ground ? warpedGroundStyle(m, st, tx, ty, tx * TS + lx, ty * TS + ly) : st, tx - ax, ty - ay, lx, ly);
            if (trail) c = trailPix(trail, groundTexture, c, tx * TS + lx, ty * TS + ly);
            if (shore) c = shorePix(m, groundTexture, c, tx * TS + lx, ty * TS + ly);
            let f = 1;
            // the foot of a wall is in its own shade: deep at the wall, easing out over most of half a tile
            if (aoU && ly < shade.foot.length) f *= shade.foot[ly];
            if (aoL && lx < shade.side.length) f *= shade.side[lx];
            if (aoR && 15 - lx < shade.side.length) f *= shade.side[15 - lx];
            if (aoUL || aoUR) { const d = Math.hypot(aoUL ? lx : 15 - lx, ly); if (d < cr) f *= (cr > 5 ? 0.55 : 0.62) + (cr > 5 ? 0.45 : 0.38) * (d / cr); }
            if (shade.south) {
              // (from the edge of the top that stands over it, and all of what is under that)
              if (aoD) { const up = Math.max(0, 15 - ly - (covered ? WALL_RISE : 0)); if (up < shade.south.length) f *= shade.south[up]; }
              if (aoDL || aoDR) { const d = Math.hypot(aoDL ? lx : 15 - lx, 15 - ly); if (d < 8) f *= 0.72 + 0.28 * (d / 8); }
              // the corners of a room pool a little more shade where its two walls meet
              if (shade.pools && aoU && (aoL || aoR)) { const d = Math.hypot(aoL ? lx : 15 - lx, ly); if (d < 12) f *= 0.8 + 0.2 * (d / 12); }
            }
            if (dirty) f *= 0.7;
            c = [c[0] * f, c[1] * f, c[2] * f];
            if (t === T.SIDE_DOOR) c = sideLeafPix(lx, ly) ?? c;
          }
          const i = (((ty - y0) * TS + ly) * w + (tx - x0) * TS + lx) * 4;
          d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
        }
    }
  if (bakeStyle.relief) bakeRelief(d, w, h, m, x0, y0);
  ctx.putImageData(img, x0 * TS - ox, y0 * TS - oy);
  ctx.save();
  if (ox || oy) ctx.translate(-ox, -oy);
  ctx.beginPath();
  ctx.rect(x0 * TS, y0 * TS, w, h);
  ctx.clip();
  const p = new Pen(ctx, false);
  const X0 = x0 * TS - 1, X1 = (x1 + 1) * TS + 1, Y0 = y0 * TS - 1, Y1 = (y1 + 1) * TS + 1;
  // the decals that reach this region, in the order they were laid (art/decals.ts: a grid index, not a walk of every decal in the area)
  if (ax || ay) ctx.translate(ax * TS, ay * TS);
  const lay = (dc: BakeSource["decals"][number]) => drawDecal(p, ax || ay ? { ...dc, x: dc.x - ax * TS, y: dc.y - ay * TS } : dc);
  const M = m.mess, near = decalsNear(m.decals, X0, Y0, X1, Y1).filter((i) => !M?.swept.has(i)).map((i) => m.decals[i]);
  if (M?.live.length) for (const i of decalsNear(M.live, X0, Y0, X1, Y1)) near.push(M.live[i]);
  const houses = near.length ? housesIn(m, x0, y0, x1, y1) : [];
  /** Put tiles back as they were before anything was laid on them. */
  const putBack = (tx: number, ty: number, tw: number, th: number) => {
    const qw = tw * TS, qh = th * TS, back = ctx.createImageData(qw, qh);
    for (let y = 0; y < qh; y++) { const from = (((ty - y0) * TS + y) * w + (tx - x0) * TS) * 4; back.data.set(d.subarray(from, from + qw * 4), y * qw * 4); }
    ctx.putImageData(back, tx * TS - ox, ty * TS - oy);
  };
  if (!houses.length) for (const dc of near) lay(dc);
  else {
    // what lies in the street stops at a house's wall, and what lies in a house at its threshold: the street's go
    // down first, the houses' own tiles are put back over them, and then what is laid inside
    const own = (dc: { x: number; y: number }) => houses.some((q) => dc.x >= q.x * TS && dc.y >= q.y * TS && dc.x < (q.x + q.w) * TS && dc.y < (q.y + q.h) * TS);
    for (const dc of near) if (!own(dc)) lay(dc);
    for (const q of houses) {
      const qx = Math.max(q.x, x0), qy = Math.max(q.y, y0);
      putBack(qx, qy, Math.min(q.x + q.w - 1, x1) - qx + 1, Math.min(q.y + q.h - 1, y1) - qy + 1);
    }
    for (const dc of near) if (own(dc)) lay(dc);
  }
  // a wall built in play stands on whatever lay there. (Not so the builder's own walls: banners, webs and ivy hang on those)
  if (near.length && m.raised) for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (m.raised(tx, ty)) putBack(tx, ty, 1, 1);
  ctx.restore();
  if (bakeStyle.wallShade !== "off") bakeHouseShade(ctx, m, x0 * TS, y0 * TS, w, h, ox, oy, !!shade.houses);
  // the walls' tops, over the ground behind them and whatever lies on it
  if (tops) for (let ty = y0 + 1; ty <= Math.min(m.h - 1, y1 + 1); ty++) for (let tx = x0; tx <= x1; tx++) if (wallRises(m, tx, ty)) bakeRise(ctx, m, tx, ty, ox, oy);
}

/**
 * Surface relief (Graphics): the floor's stones, boards and earth read as a faint bevel lit from the upper left, from
 * the texture's own light and dark (only the ground; walls have their own shading). It depends on nothing but the
 * art, so it is baked with it rather than worked out each frame.
 */
function bakeRelief(d: Uint8ClampedArray, w: number, h: number, m: BakeSource, x0: number, y0: number) {
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    const ty = y0 + (y >> 4);
    for (let x = 1; x < w - 1; x++) {
      const t = m.grid[ty * m.w + x0 + (x >> 4)];
      if (isWallMassT(t) || t === T.THICKET) continue;
      const o = (y * w + x) * 4;
      const bev = (src[o - 4] + src[o - 3] - src[o + 4] - src[o + 5]) * 0.00022 + (src[o - w * 4] + src[o - w * 4 + 1] - src[o + w * 4] - src[o + w * 4 + 1]) * 0.00026;
      const k = bev < -0.07 ? 0.93 : bev > 0.07 ? 1.07 : 1 + bev;
      d[o] = src[o] * k; d[o + 1] = src[o + 1] * k; d[o + 2] = src[o + 2] * k;
    }
  }
}

/** The shade on the ground just behind a house, by the px from its roof's edge: soft, a crease; deep, a pool. */
/** The furthest a roof's edge falls below its footprint's top, and its shade reaches above it (px). */
const BACK_REACH = 14;
const BACK_SOFT = [0.4, 0.29, 0.2, 0.13, 0.07, 0.03];
const backShade = (d: number, deep: boolean) => (deep ? (d <= 10 ? 0.72 * Math.pow(1 - (d - 1) / 9.5, 1.65) : 0) : BACK_SOFT[Math.ceil(d) - 1] ?? 0);

/**
 * The shade houses give the ground, which goes by where a house is painted and not by its tiles: behind it, along the
 * line of its roof (every style), so that the ground showing past a sloping roof's far corners is one with the ground
 * behind. The rest is the deep wall shading: the ground round a house's foot (deepest along its street front),
 * the narrow alleys beside it and the strip behind it, the shade under its eaves and the crease at the bottom of its
 * front. Houses are baked into the floor as decals, so this is baked with them, over the region just drawn
 * (area px X0, Y0, size w x h; the canvas's own origin at ox, oy). Only for what is still painted whole (houses/index.ts);
 * a house with a room in it is walls, and shaded as they are.
 */
function bakeHouseShade(ctx: CanvasRenderingContext2D, m: BakeSource, X0: number, Y0: number, w: number, h: number, ox: number, oy: number, deep: boolean) {
  const houses: { bx: number; by: number; bw: number; bh: number; frontY: number; frame: boolean; shape: HouseShape | null }[] = [];
  for (const i of decalsNear(m.decals, X0 - 16, Y0 - 16, X0 + w + 16, Y0 + h + 16)) {
    const dc = m.decals[i] as { kind: string; x: number; y: number; v?: number; w?: number; h?: number };
    if (dc.kind !== "building") continue;
    const b = BUILDINGS[dc.v ?? 0], bw = dc.w ?? (b ? b.w * TS : 0), bh = dc.h ?? (b ? b.h * TS : 0);
    if (bw <= 0 || bh <= 0) continue;
    houses.push({ bx: dc.x, by: dc.y, bw, bh, frontY: dc.y + bh - FRONT_H, frame: b?.wall === "frame", shape: b ? houseShape(b) : null });
  }
  // (a soft shade is only behind them: a region with nothing but their fronts or roofs in it has none)
  if (!houses.some((o) => deep || (Y0 <= o.by + BACK_REACH && Y0 + h >= o.by - BACK_REACH))) return;
  const img = ctx.getImageData(X0 - ox, Y0 - oy, w, h), d = img.data;
  type House = (typeof houses)[number];
  /** Is house `o` painted there (its eaves and its chimney with it)? */
  const paints = (o: House, x: number, y: number) => {
    if (!o.shape) return x >= o.bx && x < o.bx + o.bw && y >= o.by && y < o.by + o.bh;
    const lx = x - o.bx + PAD.l, ly = y - o.by + PAD.t;
    return lx >= 0 && ly >= 0 && lx < o.shape.w && ly < o.shape.h && o.shape.cls[ly * o.shape.w + lx] !== 0;
  };
  const painted = (x: number, y: number) => houses.some((o) => paints(o, x, y));
  /** The row its roof begins at, over column `x` (a column beside it: its nearest). */
  const backOf = (o: House, x: number) => o.by + (o.shape ? Math.min(BACK_REACH, o.shape.back[Math.max(0, Math.min(o.bw - 1, x - o.bx))]) : 0);
  for (let y = 0; y < h; y++) {
    const wy = Y0 + y;
    for (let x = 0; x < w; x++) {
      const wx = X0 + x;
      let occ = 0;
      const own = painted(wx, wy);
      for (const o of houses) {
        const footY = o.by + o.bh, back = backOf(o, wx);
        if (wx >= o.bx && wx < o.bx + o.bw && wy >= back && wy < footY) {
          if (!deep) continue;
          // on its own front: under the eaves, and the crease along the bottom
          if (wy < o.frontY) continue;
          const fy = wy - o.frontY;
          if (fy < 7 && !o.frame) occ = Math.max(occ, (1 - fy / 7) * 0.34);
          if (fy >= FRONT_H - 3) occ = Math.max(occ, ((fy - (FRONT_H - 4)) / 3) * 0.24);
          continue;
        }
        if (own) continue;
        const tx = Math.floor(wx / TS), ty = Math.floor(wy / TS);
        if (tx >= 0 && ty >= 0 && tx < m.w && ty < m.h && isWallMassT(m.grid[ty * m.w + tx]) && m.tvar?.[ty * m.w + tx] !== TV.HOUSE) continue;
        const dx = wx < o.bx ? o.bx - wx : wx >= o.bx + o.bw ? wx - (o.bx + o.bw - 1) : 0;
        const dy = wy < back ? back - wy : wy >= footY ? wy - (footY - 1) : 0;
        if (dx > 14 || dy > 13) continue;
        let v = 0;
        if (wy < back) v = backShade(Math.hypot(dx, dy), deep);
        else if (!deep) continue;
        else if (wy >= footY && dx <= 12) {
          // its street front: deepest at the wall, softer past the corners
          const endK = dx === 0 ? 1 : Math.max(0, 1 - dx / 12);
          if (dy <= 2) v = (0.76 - (dy - 1) * 0.14) * endK;
          else if (dy <= 12) v = 0.48 * Math.pow(1 - (dy - 2) / 10.5, 1.65) * endK;
        } else if (dy === 0 && dx > 0) v = 0.58 * Math.pow(Math.max(0, 1 - (dx - 1) / 13.5), 1.55);
        else if (dx > 0 && dy > 0) { const r = Math.hypot(dx, dy); if (r < 11) v = 0.44 * Math.pow(1 - r / 11, 1.65); }
        if (v > occ) occ = v;
      }
      if (occ <= 0.005) continue;
      const k = 1 - occ * 0.72, i = (y * w + x) * 4;
      d[i] *= k; d[i + 1] *= k; d[i + 2] *= k * 1.02 > 1 ? k : k * 1.02;
    }
  }
  ctx.putImageData(img, X0 - ox, Y0 - oy);
}

// ---------------- Tile sprites ----------------
/** Six interlocking pieces of the throne passage fracture, in reading order. */
export function crackedSprite(tx: number, ty: number): Sprite {
  return rubbleSprite((ty % 2) * 3 + (tx + 2) % 3, true);
}

export function rubbleSprite(v: number, cracked: boolean): Sprite {
  return cached(`rub${v}${cracked}`, () =>
    makeSprite(22, 26, 11, 24, 100 + v * 17 + (cracked ? 5 : 0), (p, r) => {
      if (cracked) {
        // Transparent overlay: the real wall bake supplies the coping, joints, moss and exposed faces.
        // Two staggered faults cross the six stones. Endpoints meet across tile seams; no emissive ink.
        const faults = [
          [9,9,10,10,11,10,9,8,8,7,6,6,7,7,8,8],
          [8,7,7,6,5,5,6,7,7,8,9,9,10,10,9,9],
          [9,9,8,7,7,6,6,5,6,7,7,8,8,7,6,6],
          [6,6,7,8,8,9,10,10,9,8,8,7,6,5,5,5],
          [5,5,6,7,7,8,7,7,8,9,10,11,11,10,10,9],
          [9,8,8,7,6,6,7,8,9,10,10,11,11,10,9,9],
        ];
        const fault = faults[v], split = [7, 10, 5, 8, 9, 6][v];
        const voidInk = "#08070b", shade = "#362f30", stone = "#73685b", fresh = "#a39680";
        // Broken lower lip catches the same warm light as a coping bevel. Leave gaps in the highlight.
        for (let i = 0; i < 16; i++) {
          const x = i + 3, y = fault[i] + 8;
          p.p(x, y - 1, shade);
          p.p(x, y, voidInk);
          p.p(x, y + 1, r() < 0.3 ? shade : stone);
          if (i && fault[i] > fault[i - 1]) p.p(x, y + 2, shade);
          if (r() < 0.2) p.p(x, y + 1, fresh);
        }
        // A wedge has come away at each fork. Stagger the branches rather than repeating a stamp.
        const x = split + 3, y = fault[split] + 8, dir = v % 2 ? -1 : 1;
        p.r(x - 1, y, 3, 2, voidInk);
        p.r(x, y + 2, 2, 1, stone); p.p(x, y + 2, fresh);
        for (let i = 1; i <= 5; i++) {
          const bx = x + dir * (i >> 1), by = y - i;
          p.p(bx, by, voidInk); p.p(bx + dir, by, i < 3 ? stone : shade);
        }
        for (let i = 0; i < 4; i++) {
          const bx = x - dir * (i + 1), by = y + 2 + (i >> 1);
          p.p(bx, by, voidInk); p.p(bx, by + 1, i < 2 ? stone : shade);
        }
        // Small angular spalls where the fault cuts the dressed outside rim.
        if (v % 3 !== 1) {
          const left = v % 3 === 0, edge = left ? 3 : 18, step = left ? 1 : -1;
          const cy = 8 + fault[left ? 0 : 15];
          p.r(edge, cy - 2, 1, 4, voidInk); p.p(edge + step, cy - 1, voidInk);
          p.p(edge + step, cy + 1, fresh); p.p(edge + step * 2, cy + 2, stone);
          p.p(edge + step, cy - 3, shade); p.p(edge + step * 2, cy - 3, stone);
        }
        return;
      }
      const n = 7 + ((r() * 3) | 0);
      const rocks: [number, number, number, number][] = [];
      for (let i = 0; i < n; i++) {
        const w = 5 + ((r() * 6) | 0), h = 4 + ((r() * 5) | 0);
        const t = i / n;
        rocks.push([((r() * (22 - w)) | 0), Math.round(2 + t * 16 + r() * 3), w, h]);
      }
      rocks.sort((a, b) => a[1] + a[3] - (b[1] + b[3]));
      if (v === 1) { p.r(2, 9, 18, 3, WD.o); p.r(3, 10, 16, 1, WD.m); p.p(19, 9, WD.d); }
      for (const [x, y, w, h] of rocks) stoneBlob(p, x, Math.min(y, 25 - h), w, h, r);
      if (v === 2) { p.r(4, 14, 3, 1, WD.d); p.r(16, 18, 4, 1, WD.l); }
    })
  );
}

/** The halls' columns: a moulded capital, a fluted drum that has cracked and gone green at the foot, a square plinth. */
export function pillarSprite(broken: boolean): Sprite {
  // (the shaft's flutes, left to right: lit from the upper left, turning into shade)
  const FLUTE = [S.l, "#9b94a6", "#6e677a", "#8c8598", "#665f72", "#7a7386", "#565062", "#625c6e", "#47414f", "#4e4858", "#37323f", S.d];
  const shaft = (p: Pen, y0: number, i: number, h: number) => p.r(4 + i, y0, 1, h, FLUTE[i]);
  const plinth = (p: Pen, y: number) => {
    p.r(1, y, 18, 8, S.o); p.r(2, y + 1, 16, 2, "#9a93a4"); p.r(2, y + 3, 16, 4, S.m); p.r(2, y + 3, 16, 1, S.o);
    p.r(2, y + 4, 1, 3, S.l); p.r(16, y + 4, 2, 3, S.d); p.r(12, y + 4, 1, 3, S.d);
    p.p(3, y + 6, "#4e6630"); p.r(4, y + 6, 3, 1, "#3c5026"); p.p(5, y + 5, "#566e34");
  };
  return cached(`pil${broken}`, () =>
    broken
      ? makeSprite(20, 22, 10, 20, 7, (p, r) => {
          plinth(p, 12);
          p.r(3, 11, 14, 2, S.o); p.r(4, 11, 12, 1, S.l);
          // the stump: snapped on the slant, its flutes ending ragged
          for (let i = 0; i < 12; i++) {
            const top = 2 + Math.round(i * 0.45) + ((r() * 3) | 0);
            shaft(p, top, i, 11 - top);
            p.p(4 + i, top, i > 8 ? S.m : "#b4adbc"); p.p(4 + i, top - 1, S.o);
          }
          p.r(3, 5, 1, 7, S.o); p.r(16, 8, 1, 4, S.o);
          p.p(8, 7, S.o); p.p(9, 8, S.o); p.p(9, 9, S.o); p.p(10, 10, S.o);
          stoneBlob(p, 0, 16, 6, 5, r); stoneBlob(p, 15, 15, 5, 6, r);
        })
      : makeSprite(20, 48, 10, 44, 8, (p) => {
          plinth(p, 37);
          // the base mouldings
          p.r(3, 34, 14, 4, S.o); p.r(4, 35, 12, 1, "#8e879a"); p.r(4, 36, 12, 1, S.m);
          // the shaft
          p.r(3, 9, 14, 26, S.o);
          for (let i = 0; i < 12; i++) shaft(p, 9, i, 25);
          // a joint between its drums
          p.r(4, 21, 12, 1, "#2a2532"); p.r(4, 22, 8, 1, "#a8a1b2");
          // the capital: a square abacus over a flared bell
          p.r(0, 0, 20, 4, S.o); p.r(1, 1, 18, 1, "#aca5b6"); p.r(1, 2, 18, 1, S.m);
          p.r(1, 4, 18, 3, S.o); p.r(2, 4, 16, 2, S.l); p.r(14, 4, 4, 2, S.m);
          p.r(2, 7, 16, 2, S.o); p.r(3, 7, 14, 1, "#8e879a"); p.r(13, 7, 4, 1, S.d);
          for (const x of [4, 8, 12]) { p.p(x, 5, S.d); p.p(x + 1, 4, S.h); }
          // twenty years: a crack from the capital, a spall, moss at the foot
          p.p(7, 9, S.o); p.p(7, 10, S.o); p.p(8, 11, S.o); p.p(8, 12, S.o); p.p(9, 13, S.o); p.p(8, 14, S.o); p.p(9, 15, S.o);
          p.r(12, 27, 3, 4, "#2e2a36"); p.r(12, 31, 3, 1, "#8e879a"); p.p(15, 28, "#2e2a36"); p.p(18, 3, S.o); p.p(17, 1, S.o);
          p.r(4, 32, 2, 3, "#3c5026"); p.p(6, 34, "#4e6630"); p.p(4, 31, "#566e34"); p.p(5, 30, "#3c5026"); p.r(7, 35, 3, 1, "#465c2c");
        })
  );
}

export function doorSprite(): Sprite {
  return cached("door", () =>
    makeSprite(16, 22, 8, 20, 9, (p) => {
      // shadow on threshold flagstones (Treasury heavy iron-bound vault door)
      p.r(1, 1, 3, 20, "rgba(0,0,0,0.34)");
      p.r(12, 2, 3, 18, "rgba(0,0,0,0.28)");
      // recessed dressed iron-vault jamb frame
      p.r(3, 0, 10, 21, "#121016");
      p.r(4, 0, 8, 2, S.h); p.p(4, 0, "#b6afc0"); p.r(4, 19, 8, 2, S.d);
      // thick vertical dark oak door leaf planks seen edge-on in doorway
      p.r(4, 2, 8, 17, WD.d);
      p.r(5, 2, 2, 17, WD.l); p.p(5, 2, "#aa8458");
      p.r(7, 2, 1, 17, WD.o); // center plank seam
      p.r(8, 2, 2, 17, WD.m); p.r(10, 2, 1, 17, WD.d);
      // three heavy riveted forged-iron strap bands with rust patina
      for (const y of [4, 10, 15]) {
        p.r(3, y, 10, 3, "#101216");
        p.r(4, y, 8, 1, IR.h); p.r(4, y + 1, 8, 1, IR.m); p.r(10, y + 1, 2, 1, IR.d);
        p.p(5, y, "#c4ced8"); p.p(9, y + 1, y === 15 ? "#7a4424" : IR.l);
      }
      // ornate bevelled bronze-gold vault lock box & keyhole facing west corridor
      p.r(2, 7, 5, 6, "#281b07");
      p.r(3, 8, 3, 4, GD.m); p.r(3, 8, 3, 1, GD.l); p.p(3, 8, "#f5e292"); p.p(5, 11, GD.d);
      p.p(4, 9, "#0c0704"); p.p(4, 10, "#0c0704");
      // tiny iron pull-ring below lock
      p.p(2, 13, IR.h); p.p(2, 14, IR.m);
    })
  );
}

export function barsSprite(): Sprite {
  return cached("bars", () =>
    makeSprite(16, 26, 8, 22, 10, (p) => {
      // soft shadow cast east into the wet cell doorway
      p.r(10, 2, 2, 21, "rgba(0,0,0,0.34)");
      // iron threshold & lintel anchor sockets
      p.r(5, 0, 6, 3, "#101216"); p.r(6, 1, 4, 1, IR.m); p.p(6, 1, IR.h);
      p.r(5, 21, 6, 3, "#101216"); p.r(6, 22, 4, 1, IR.d); p.p(6, 22, IR.l);
      // slender vertical tie-bars seen edge-on with open dark gaps looking straight into the cell
      p.r(7, 2, 2, 20, "#101216");
      p.r(7, 2, 1, 20, IR.m); p.r(8, 2, 1, 20, IR.d);
      for (let j = 0; j < 5; j++) {
        const by = 4 + j * 4;
        p.r(5, by, 6, 2, "#101216");
        p.r(6, by, 4, 1, j === 2 || j === 4 ? "#6e3e24" : IR.m);
        p.p(6, by, j === 2 ? "#9e603a" : IR.h);
        p.p(9, by, IR.d);
        p.p(7, by + 2, "rgba(0,0,0,0.45)");
      }
      // weathered iron latch & rusted cell padlock on guardroom side
      p.r(4, 11, 3, 4, "#101216"); p.r(5, 12, 2, 2, "#5e321d"); p.p(5, 12, "#9a5c36");
    })
  );
}
