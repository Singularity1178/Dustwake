// The fall on the stair: the rock and earth that bury it, drawn in two places.
// On the surface it is what is dug through (the `buriedgate` at each dig stage);
// in the halls it is what chokes the same passage from underneath (the gate's
// rubble tiles, the `rockpile`s and the `stairfall`). Presentation only.
//
// It is built from two things, so that every picture of it agrees:
//   - rocks: the same cut-faceted chunks as the surface's harvestable rocks
//     (art/rocks.ts), under the same light and in the same stone ramp, with the
//     odd squared block of the fallen vault among them;
//   - soil: crumbly earth in clods, lit from the same side. It fills every gap
//     between the rocks, takes their shadows, laps over their feet and clings
//     to their upper faces, so they lie IN it and not on it.
//
// On the surface the stair has lain buried a long while, and the fill is as such
// a fill would be: a cap of packed, rooted soil on top; below it rainwater has
// carried only fines, so the earth thins out with depth until the stones lie
// open with dark gaps between them, a little silt washed down onto the steps.
// Digging takes the cap off, lowers the rock until it is down to the stair,
// then clears the steps from the top one (the south, nearest) to the deepest.
import { hash2, hex, mulberry, rgb, makeSprite } from "../util";
import type { Pen, Rng, Sprite } from "../util";
import { cached } from "./common";
import { chunk, paintRock, STONE, type Chunk, type RockLook } from "./rocks";
import { MOSS, tufts } from "./overgrowth";
import { DIG_SITES, digOpenStage } from "../content/digging";
import { stepShade, cornerShade, treadTone, stairRGB, TOP_LEVEL } from "./stairs";

/** The earth, dark to light: the black of a deep gap, crevice, shade, body, light, crumb. */
export const SOIL = ["#17100b", "#271b12", "#392719", "#4c3522", "#62462d", "#7d5d3c"] as const;
/** Grit in the earth: small stones, shaded and lit. */
const GRIT = ["#5c5260", "#8d8284"] as const;
/** The squared stone of the vault and of the stair head's kerb: outline, shade, mid, light, highlight, glint. */
export const DRESSED = ["#141016", "#4a4446", "#6c6466", "#8e8684", "#ada59e", "#c6bfb4"] as const;

// ---------------------------------------------------------------- earth
/**
 * The earth at (x, y): which tone of SOIL, or grit. It lies in small clods, each lit on its upper left and
 * shaded below, with a crevice where it meets the next. `base` is how well lit this earth is (1 deep in a gap,
 * 3 open to the sky). With `wrap`, the pattern repeats every `wrap` px (a multiple of 4), so tiles join.
 */
export function soilColor(x: number, y: number, base: number, seed: number, wrap = 0, soft = false): string {
  const S = 4, cells = wrap / S;
  const w = (v: number, m: number) => (m ? ((v % m) + m) % m : v);
  const cx = Math.floor(x / S), cy = Math.floor(y / S);
  let d1 = 99, d2 = 99, dx = 0, dy = 0, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = w(cx + i, cells), gy = w(cy + j, cells);
    const px = (cx + i + hash2(gx, gy, seed)) * S, py = (cy + j + hash2(gx, gy, seed + 1)) * S;
    const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
    if (d < d1) { d2 = d1; d1 = d; dx = x + 0.5 - px; dy = y + 0.5 - py; id = gx * 131 + gy; } else if (d < d2) d2 = d;
  }
  const wx = w(x, wrap), wy = w(y, wrap), speck = hash2(wx, wy, seed + 2);
  if (speck < 0.018) return GRIT[hash2(wx, wy, seed + 3) < 0.4 ? 1 : 0];
  const own = hash2(id, 7, seed + 4);
  let t = base + (own < (soft ? 0.08 : 0.2) ? -1 : own > (soft ? 0.93 : 0.84) ? 1 : 0);
  if (d2 - d1 < 0.75) t -= soft && speck < 0.5 ? 0 : 1;
  else if (dx + dy < (soft ? -1.7 : -1.1)) t += 1;
  else if (dx + dy > (soft ? 2.3 : 1.7)) t -= 1;
  if (speck > 0.975) t += 1;
  return SOIL[Math.max(0, Math.min(SOIL.length - 1, t))];
}

// ---------------------------------------------------------------- rocks in the earth
/** One rock of a heap: where it stands, its footprint radii and height, and the seed that is its shape. */
export interface FallRock { x: number; y: number; rx: number; ry: number; h: number; seed: number; block?: boolean }

/** A fallen rock's solid: a broken chunk like the harvestable rocks', or a squared block off the vault. */
function fallChunks(k: FallRock): Chunk[] {
  const r = mulberry(k.seed * 6151 + 17);
  if (k.block) {
    // four upright faces, squared to the eye, and a flat top a little out of true
    const lean = (r() - 0.5) * 0.35, tip = (r() - 0.5) * 0.2, n: Chunk["n"] = [], d: number[] = [];
    const face = (x: number, y: number, z: number, px: number, py: number, pz: number) => {
      const l = Math.hypot(x, y, z); n.push([x / l, y / l, z / l]); d.push((x * px + y * py + z * pz) / l);
    };
    const skew = (r() - 0.5) * 0.4;
    face(1, skew, 0.12, k.x + k.rx, k.y, 0); face(-1, -skew, 0.12, k.x - k.rx, k.y, 0);
    face(-skew, 1, 0.14, k.x, k.y + k.ry, 0); face(skew, -1, 0.14, k.x, k.y - k.ry, 0);
    face(lean, tip, 1, k.x, k.y, k.h);
    face(0.5, 0.4, 0.75, k.x + k.rx * 0.7, k.y + k.ry * 0.6, k.h * 0.82);                 // a corner knocked off
    return [{ n, d }];
  }
  const small = k.rx < 3.5;
  return [chunk(r, k.x, k.y, k.rx, k.ry, k.h, { sides: small ? 5 : 5 + ((r() * 3) | 0), steep: 0.2, shoulders: small ? 1 : 3, lean: (r() - 0.5) * 0.6 })];
}

export interface BedOpt {
  /** Earth standing this high off the pit's floor (px): rocks show only above it. */
  buried?: number;
  /** [x0, y0, x1, y1): rocks, shadows and earth stay inside it. */
  clip: readonly [number, number, number, number];
  /** How much earth still clings to the rock's upper faces (0..1). */
  dirt?: number;
  /** How far down the earth's tone goes where it laps the rock's foot (as soilColor's `base`). */
  soil?: number;
  /** How much of the earth is banked over the rock's foot (1 unless given; 0 for a rock lying on clean stone). */
  lap?: number;
  seed?: number;
  ramp?: RockLook["ramp"];
  /** The squared blocks' ramp (the stair head's warm dressed stone unless given). */
  blockRamp?: readonly string[];
  moss?: RockLook["moss"];
}

/** Paint one rock into the earth: its shadow on what lies behind and below, the rock, the soil on and round it. */
export function bedRock(p: Pick<Pen, "p">, w: number, h: number, k: FallRock, o: BedOpt) {
  const px = new Map<number, string>(), r = mulberry(k.seed * 977 + 5), seed = o.seed ?? 300;
  // (only the box the rock and its shadow can reach is looked at)
  const x0 = Math.max(o.clip[0], Math.floor(k.x - k.rx * 1.4 - 2)), x1 = Math.min(o.clip[2], Math.ceil(k.x + k.rx * 1.4 + 3));
  const y0 = Math.max(o.clip[1], Math.floor(k.y - k.ry * 1.4 - k.h - 3)), y1 = Math.min(o.clip[3], Math.ceil(k.y + k.ry * 1.4 + 3));
  if (x0 >= x1 || y0 >= y1) return;
  paintRock({ p: (x, y, c) => void px.set(y * w + x, c) }, r, w, h, fallChunks(k), {
    buried: o.buried, clip: [x0, y0, x1, y1], ramp: k.block ? o.blockRamp ?? DRESSED : o.ramp, cracks: k.rx > 4.5 ? 1 : 0, moss: o.moss,
  });
  if (!px.size) return;
  const has = (x: number, y: number) => x >= 0 && x < w && px.has(y * w + x);
  // the shadow it throws, down and to the right of it (the light is upper left), and the soft dark pressed
  // into the earth all round
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (has(x, y)) continue;
    if (has(x - 1, y - 1) || has(x, y - 1) || has(x - 2, y - 1)) p.p(x, y, "rgba(8,5,3,0.42)");
    else if (has(x - 1, y) || has(x, y - 2) || has(x + 1, y) || has(x, y + 1)) p.p(x, y, "rgba(8,5,3,0.22)");
  }
  const dirt = o.dirt ?? 0.3, base = o.soil ?? 3, lap = o.lap ?? 1, ox = (hash2(k.seed, 1, seed) * 64) | 0;
  px.forEach((c, i) => {
    const x = i % w, y = (i / w) | 0, ramp: readonly string[] = k.block ? o.blockRamp ?? DRESSED : o.ramp ?? STONE;
    let col = c;
    // earth lying on the faces turned to the sky, in clots
    if (c !== ramp[0] && hash2((x + ox) >> 1, y >> 1, seed + 9) < dirt * 0.3 && hash2(x, y, seed + 10) < 0.75) col = SOIL[c === ramp[1] ? 2 : c === ramp[2] ? 3 : 4];
    // and banked over its foot, ragged
    const foot = !has(x, y + 1), above = !has(x, y + 2);
    if ((foot && hash2(x >> 1, k.seed, seed + 11) < 0.62 * lap) || (above && !foot && hash2(x >> 1, k.seed, seed + 11) < 0.26 * lap)) col = soilColor(x, y, base, seed);
    p.p(x, y, col);
  });
}

/** Loose stones and crumbs of earth scattered over a box. */
function crumbs(p: Pen, r: Rng, x: number, y: number, w: number, h: number, n: number) {
  for (let i = 0; i < n; i++) {
    const cx = x + ((r() * (w - 2)) | 0), cy = y + ((r() * (h - 2)) | 0);
    if (r() < 0.35) { p.r(cx, cy + 1, 2, 1, SOIL[0]); p.p(cx, cy, STONE[4]); p.p(cx + 1, cy, STONE[2]); }
    else { p.r(cx, cy + 1, 2, 1, "rgba(8,5,3,0.4)"); p.r(cx, cy, 1 + ((r() * 2) | 0), 1, SOIL[3 + ((r() * 3) | 0)]); }
  }
}

// ---------------------------------------------------------------- the stair head (surface)
/** The pit inside the kerb, and the sprite that holds it. */
const X0 = 6, X1 = 66, Y0 = 14, Y1 = 58, HW = 72, HH = 58;
const R = (x: number, y: number, rx: number, ry: number, h: number, seed: number, block = false): FallRock => ({ x, y, rx, ry, h, seed, block });
/** The heap in the stairwell, placed by hand: big stones with room between them for the earth, small ones in the gaps. */
export const HEAD_ROCKS: readonly FallRock[] = [
  // hard up under the lintel
  R(10.5, 21.5, 4.4, 2.6, 4, 140), R(21.5, 19.5, 3.4, 2.2, 3, 141), R(33, 20.5, 4.8, 2.8, 4, 142), R(45, 19, 3.2, 2, 3, 143), R(55.5, 20.5, 4.8, 2.6, 4, 144),
  // the next course
  R(13, 28, 6.6, 3.6, 7.5, 3), R(26.5, 26.5, 5.2, 3, 5.5, 11), R(39.5, 28, 6.2, 3, 6, 5, true), R(52.5, 27, 6.8, 3.6, 7, 21), R(62.5, 29.5, 3.6, 2.4, 4.5, 8),
  R(20, 24, 2.2, 1.6, 2.5, 41), R(46, 22.8, 2.6, 1.7, 2.5, 43),
  // the second course
  R(8.5, 38.5, 4, 2.8, 5, 14), R(20, 38, 7.4, 4, 7.5, 1), R(33.5, 35.5, 5.6, 3.2, 6, 27), R(47.5, 38, 7.6, 4.2, 8, 16), R(60.5, 39.5, 5.8, 3.4, 6, 33),
  R(28.5, 39.5, 2.3, 1.7, 2.5, 45), R(55, 33.5, 2.4, 1.6, 2.5, 47),
  // the third
  R(12.5, 47.5, 6.4, 3.6, 6.5, 24), R(27, 47, 7.2, 4, 6.5, 6), R(40, 46.5, 5.2, 3, 5, 38), R(55, 48.5, 7.4, 4, 7, 9),
  R(4.5 + 2, 46, 2, 1.6, 2.5, 49), R(35, 42, 2.2, 1.5, 2, 51), R(63.5, 47, 2.6, 2, 3, 53),
  // at the south lip
  R(8.5, 54.5, 4, 2.6, 4, 12), R(20, 54.5, 5.8, 2.9, 5, 30), R(34, 54, 6.6, 3.3, 5.5, 19), R(47, 54.5, 5.6, 2.8, 4.5, 4, true), R(61, 54.5, 4.6, 2.8, 4.5, 35),
  R(27.5, 55.5, 2, 1.5, 2, 55), R(41, 55.8, 2.2, 1.5, 2, 57), R(54, 55.5, 2.2, 1.6, 2.5, 59),
].sort((a, b) => a.y - b.y);

/**
 * The open stairwell, looked down into from its south lip: the flight's top steps (art/stairs.ts, the same step
 * as below), each lower one shorter, narrower and darker as it goes down under the lintel, between the well's two
 * walls: the east one catching the light, the west one in its own shade.
 */
function well(p: Pen) {
  const r = mulberry(0x57e9);   // the same chips and joints at every stage: what is uncovered stays put
  p.r(X0, Y0, X1 - X0, Y1 - Y0, "#050408");
  let y1 = Y1;
  [8, 7, 6, 5, 5, 4, 3, 3].forEach((pitch, i) => {
    const y0 = y1 - pitch, inset = 3 + Math.round(i * 1.5), x0 = X0 + inset, w = X1 - X0 - inset * 2, f = Math.pow(0.79, i);
    const tread = (treadTone(TOP_LEVEL - i) - 2) * f, tone = (k: number) => { const c = stairRGB(Math.max(4, tread + k * f)); return rgb(c[0], c[1], c[2]); };
    for (let s = 0; s < pitch; s++) {
      const k = stepShade(s, pitch);
      p.r(x0, y0 + s, w, 1, tone(k));
      // worn down the middle, as below: paler, the lip rounded off
      if (i < 6) p.r(x0 + Math.round(w * 0.33), y0 + s, Math.round(w * 0.34), 1, tone(k + (s === 0 ? -9 : s === 1 && pitch >= 6 ? 11 : s < pitch - 3 ? 5 : 0)));
    }
    for (let n = 0; n < 6 - i; n++) { const cx = x0 + 1 + ((r() * (w - 2)) | 0); if (r() < 0.4) p.p(cx, y0, tone(8)); else p.p(cx, y0 + 1 + ((r() * Math.max(1, pitch - 3)) | 0), tone(-12)); }
    if (i < 5) p.r(x0 + 4 + ((r() * (w - 8)) | 0), y0 + 1, 1, Math.max(1, pitch - 3), tone(-13));
    // the walls: a course of blocks to each step, the west face shaded and throwing its shadow on the tread ends
    const wl = 30 * f, wr = 74 * f, wall = (v: number) => { const c = stairRGB(Math.max(4, v)); return rgb(c[0], c[1], c[2]); };
    p.r(X0, y0, inset, pitch, wall(wl)); p.r(x0 + w, y0, inset, pitch, wall(wr));
    p.r(X0, y1 - 1, inset, 1, wall(wl - 14 * f)); p.r(x0 + w, y1 - 1, inset, 1, wall(wr - 30 * f));
    p.r(x0 + w, y0, 1, pitch, wall(wr + 26 * f)); p.r(x0, y0, 2, pitch, tone(-40));
    // the wedge of shadow in each corner, as on the flight below
    for (let s = 0; s < pitch; s++) { const c = cornerShade(s, pitch); if (c) { p.r(x0, y0 + s, c + 2, 1, tone(-64)); p.r(x0 + w - c, y0 + s, c, 1, tone(-64)); } }
    if (i & 1) { p.p(X0 + (inset >> 1), y0 + 1, wall(wl - 14 * f)); p.p(X1 - 1 - (inset >> 1), y0 + 1, wall(wr - 30 * f)); }
    y1 = y0;
  });
}

/** The packed earth filling the pit to the lintel, shaded along the west side, lit along the east. */
function pitFloor(p: Pen, base: number, soft = false) {
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) p.p(x, y, soilColor(x, y, base - (x - X0 < 2 ? 1 : 0), 300, 0, soft));
  for (let y = Y0; y < Y1; y++) { p.p(X0, y, SOIL[0]); p.p(X1 - 1, y, hash2(1, y >> 1, 323) < 0.5 ? SOIL[4] : SOIL[3]); }
}

/** The shade the lintel throws on whatever lies up against it: ragged, as deep as the fill has sunk below it. */
function lintelShade(p: Pen, deep: number) {
  for (let x = X0; x < X1; x++) {
    const n = Math.max(1, deep + (hash2(x >> 2, deep, 320) < 0.35 ? 1 : hash2(x >> 1, deep, 321) < 0.25 ? -1 : 0));
    for (let j = 0; j < n; j++) p.p(x, Y0 + j, `rgba(8,5,3,${(0.66 - (j / n) * 0.5).toFixed(2)})`);
  }
}

/** Where a spade has bitten: a curved shadow with the lit edge of the cut below it. */
function scoop(p: Pen, x: number, y: number, w: number) {
  p.r(x + 1, y, w - 2, 1, SOIL[1]); p.p(x, y + 1, SOIL[1]); p.p(x + w - 1, y + 1, SOIL[1]);
  p.r(x + 1, y + 1, w - 2, 1, SOIL[2]); p.r(x + 1, y + 2, w - 2, 1, SOIL[4]); p.r(x + 2, y + 2, Math.max(1, w - 5), 1, SOIL[5]);
}

/** Turf torn at the cut's edge: grass lapping over the pit from its sides and front. */
function turfLip(p: Pen, r: Rng, reach: number) {
  for (let x = X0; x < X1; x++) {
    const n = hash2(x >> 1, 3, 324) < 0.62 ? 1 + ((hash2(x, 4, 324) * reach) | 0) : 0;
    for (let j = 0; j < n; j++) p.p(x, Y1 - 1 - j, MOSS[j === n - 1 ? 3 : j === 0 ? 1 : 2]);
  }
  for (let y = Y0 + 4; y < Y1; y++) for (const [x, step, salt] of [[X0, 1, 5], [X1 - 1, -1, 6]] as const) {
    const n = hash2(y >> 1, salt, 324) < 0.34 ? 1 + ((hash2(y, salt, 325) * reach) | 0) : 0;
    for (let j = 0; j < n; j++) p.p(x + step * j, y, MOSS[j === n - 1 ? 3 : 1 + (r() < 0.5 ? 1 : 0)]);
  }
}

/** One squared stone of the kerb, seen from above: a lit top, and (if `front` rows are given) its south face. */
function kerbStone(p: Pen, r: Rng, x: number, y: number, w: number, h: number, front: number, moss: boolean) {
  const D = DRESSED;
  p.o(x, y, w, h, D[3], D[0]);
  p.r(x + 1, y + 1, w - 2, 1, D[4]); p.r(x + 1, y + 1, 1, h - 2 - front, D[4]); p.p(x + 1, y + 1, D[5]);
  p.r(x + w - 2, y + 2, 1, h - 3 - front, D[2]);
  p.r(x + 1, y + h - 1 - front, w - 2, front, D[1]); if (w > 5) p.p(x + 2, y + h - 1 - front, D[2]);
  for (let i = 0; i < (w * h) / 12; i++) p.p(x + 1 + ((r() * (w - 2)) | 0), y + 2 + ((r() * Math.max(1, h - 3 - front)) | 0), r() < 0.6 ? D[2] : D[4]);
  // wear: a corner broken off, now and then a crack across
  if (r() < 0.55) { const cx = r() < 0.5 ? x + 1 : x + w - 2; p.p(cx, y + 1, D[0]); }
  if (r() < 0.3 && h > 5) { let cx = x + 2 + ((r() * Math.max(1, w - 4)) | 0); for (let j = 1; j < h - 2; j++) { p.p(cx, y + j, D[1]); if (r() < 0.4) cx = Math.min(x + w - 2, Math.max(x + 1, cx + (r() < 0.5 ? -1 : 1))); } }
  if (moss && r() < 0.7) {
    const mw = 2 + ((r() * Math.max(1, w - 3)) | 0), mx = x + 1 + ((r() * Math.max(1, w - 1 - mw)) | 0);
    for (let i = 0; i < Math.min(mw, w - 2); i++) { p.p(mx + i, y, MOSS[1 + ((r() * 2) | 0)]); if (r() < 0.5) p.p(mx + i, y + 1, MOSS[2 + ((r() * 2) | 0)]); }
  }
}

/**
 * The kerb round three sides of the stairwell: `show` is the share of its stones that has broken the turf. Each
 * stone has its own place in that order and its own wear, so one that shows stays, and looks the same.
 */
function kerb(p: Pen, show: number, moss: boolean, r?: Rng) {
  const stone = (x: number, y: number, w: number, h: number, top: boolean) => {
    // part buried (`r`): which stones show is the turf's own luck, and one at the back may sit a px proud
    if (r && r() >= show) return;
    kerbStone(p, r ?? mulberry(x * 131 + y), x, y + (r && top && r() < 0.5 ? 1 : 0), w, h, 2, moss);
  };
  for (const x of [4, 12, 20, 44, 52, 60]) stone(x, 8, 8, 6, true);
  for (let y = Y0; y < Y1; y += 11) for (const x of [1, X1]) stone(x, y, 5, Math.min(11, Y1 - y), false);
  // the lintel: one long stone with the ward's panel cut into it. It always shows.
  const D = DRESSED;
  p.o(28, 7, 16, 7, D[3], D[0]); p.r(29, 8, 14, 1, D[4]); p.p(29, 8, D[5]); p.r(29, 12, 14, 1, D[1]);
  p.r(31, 9, 10, 4, D[2]); p.r(31, 9, 10, 1, D[1]); p.r(31, 13, 10, 1, D[0]); p.p(41, 12, D[4]);
}

// ---------------------------------------------------------------- the fill on the stair
/**
 * The flight as it stands in the well (`well` draws it to these): the row each step's south edge is on, from the
 * top step (depth 0, row 58) to the foot of the last one under the lintel (depth 8, row 17). A depth between two
 * steps is part way along the tread.
 */
const EDGES = [58, 50, 43, 37, 32, 27, 23, 20, 17];
export function stairRow(t: number): number {
  const i = Math.max(0, Math.min(EDGES.length - 2, Math.floor(t)));
  return EDGES[i] + (EDGES[i + 1] - EDGES[i]) * (t - i);
}
const stairStep = (y: number) => { let i = 0; while (i < 7 && y < EDGES[i + 1]) i++; return i; };
/** How far the well's walls come in beside row `y`. */
const wallInset = (y: number) => 3 + Math.round(stairStep(y) * 1.5);

/** What a colour keeps of itself at light `f`: darker, and a shade colder, as the stair's own stone goes. */
function dim(c: string, f: number) {
  if (c[0] !== "#") return c;
  const [r, g, b] = hex(c);
  return rgb(r * f, g * f * 0.98, Math.min(255, b * f * (1 + (1 - f) * 0.14)));
}

/** A rock lying in the well: `t` is the depth of the step it rests on, `light` how much day reaches it. */
export interface StairRock extends FallRock { t: number; light: number }

/**
 * Rocks dumped down the flight, in courses from the foot of it to the top: each rests with its foot on the row of
 * its own depth, smaller and darker the deeper that is (the same perspective the steps are drawn in), between
 * the walls. `level` squeezes the depths toward the ground (a fill that has not sunk to the stair yet), `size` is
 * the largest course's stone.
 */
function dumped(seed: number, level: number, size: number): readonly StairRock[] {
  const r = mulberry(seed), out: StairRock[] = [];
  for (let t = 7.7, n = 0; t > -0.05; n++) {
    const y = stairRow(t), d = t * level, s = 1 - d * 0.055;
    const inset = level < 1 ? 1 + d * 1.5 : wallInset(Math.min(57, y - 1)), left = X0 + inset, right = X1 - inset;
    for (let x = left - 1 - r() * 3; x < right - 1;) {
      const rx = size * (0.62 + r() * 0.55) * s, ry = rx * 0.6, h = rx * (0.78 + r() * 0.45);
      const cx = Math.max(left + rx * 0.75, Math.min(right - rx * 0.75, x + rx * 0.9)), foot = y + (r() - 0.5) * 1.8;
      out.push({ x: cx, y: Math.min(Y1 - 0.5, foot) - ry * 0.8, rx, ry, h, seed: seed + out.length * 7, block: r() < 0.07, t: t + (r() - 0.5) * 0.3, light: Math.max(0.56, Math.pow(0.91, d)) });
      x += rx * (1.55 + r() * 0.3);
    }
    t -= (size * 0.82 * s * (n & 1 ? 0.9 : 1.1)) / Math.max(3, EDGES[Math.min(7, Math.max(0, Math.floor(t)))] - EDGES[Math.min(7, Math.max(0, Math.floor(t))) + 1]);
  }
  return out;
}
/** The second course down: still above the stair, so it barely recedes. */
const SUNK_ROCKS = dumped(4100, 0.4, 6.4);
/** The rock lying on the stair itself. It stays where it is while the steps above it are cleared. */
export const STAIR_ROCKS: readonly StairRock[] = dumped(7300, 1, 6.1);
/** The depth the fill is cleared to, for each of the stair-level looks (the stone's looks after the first two). */
export const CLEARED = [0.45, 1.35, 2.4, 3.5, 4.6, 5.75] as const;

/** The line round a stone in a heap: softer than a standing rock's, or the small deep ones turn black. */
const PILE_LINE = "#231e29";
/** Rocks painted at their own light into a list, and the lowest row of stone in each column. */
function castRocks(rocks: readonly StairRock[], o: { dirt: number; lap: number; soil: number }) {
  const ops: [number, number, string][] = [], low = new Array<number>(HW).fill(0);
  for (const k of rocks) {
    bedRock({ p: (x, y, c) => {
      const inset = Math.max(0, wallInset(y) - (k.light > 0.8 ? 2 : 0));
      if (x < X0 + inset || x >= X1 - inset) return;
      if (c[0] === "#") low[x] = Math.max(low[x], y);
      ops.push([x, y, dim(c === STONE[0] ? PILE_LINE : c, k.light)]);
    } }, HW, HH, k, { ...o, clip: [X0, Y0 + 1, X1, Y1], seed: 370 });
  }
  return { ops, low };
}
/** `low` with its narrow notches filled: nothing behind the pile shows through a gap between two front stones. */
function closed(low: readonly number[], reach = 4) {
  return low.map((_, x) => Math.min(Math.max(...low.slice(Math.max(0, x - reach), x + 1)), Math.max(...low.slice(x, x + reach + 1))));
}

/** The fill sunk a course below the ground: the walls' tops showing round it, earth thinning between the stones. */
function sunkFill(p: Pen) {
  for (let y = Y0; y < Y1; y++) {
    const t = ((Y1 - y) / (Y1 - Y0)) * 7, inset = Math.round(1 + t * 0.6), f = Math.max(0.42, 1 - t * 0.085);
    for (let x = X0; x < X1; x++) {
      const k = Math.min(x - X0, X1 - 1 - x), east = x > HW / 2;
      if (k < inset) { const c = stairRGB((east ? 66 : 34) * f - ((y - Y0) % 7 === 0 ? 16 : 0)); p.p(x, y, rgb(c[0], c[1], c[2])); }
      else p.p(x, y, dim(soilColor(x, y, k === inset ? 0 : t < 3 ? 3 : 2, 301), f));
    }
  }
  for (const [x, y, c] of castRocks(SUNK_ROCKS, { dirt: 0.42, lap: 0.9, soil: 3 }).ops) p.p(x, y, c);
}

/**
 * What is left lying on a step once its stone is out: silt the rain washed down, lying in the corners and thicker
 * the deeper the step, and the odd chip. Drawn under the pile, so the same bits come to light as it goes.
 */
function leftovers(p: Pen) {
  for (let i = 0; i < 6; i++) {
    const y0 = EDGES[i + 1], y1 = EDGES[i], inset = 3 + Math.round(i * 1.5), f = Math.pow(0.84, i);
    for (const [x, side] of [[X0 + inset, 1], [X1 - inset - 1, -1]] as const)
      for (let y = y0 + 1; y < y1; y++) {
        const run = Math.round((1.5 + i * 0.9) * ((y - y0) / (y1 - y0)) + (hash2(x, y, 331) - 0.6) * 3);
        for (let n = 0; n < run; n++) if (hash2(x + side * n, y, 332) < 0.92 - n * 0.07) p.p(x + side * n, y, dim(SOIL[hash2(x + side * n, y >> 1, 333) < 0.3 ? 4 : 3], f));
      }
    // a thin run of it along the tread, from one side or the other
    const len = 3 + i * 2, from = i & 1 ? X1 - inset - 6 - len : X0 + inset + 5;
    if (i > 1) for (let x = from; x < from + len; x++) if (hash2(x, i, 334) < 0.6) p.p(x, y1 - 2, dim(SOIL[2], f + 0.1));
  }
  // chips of stone left lying on the treads: [x, depth, length]
  for (const [x, t, w] of [[17, 0.35, 3], [20, 0.55, 2], [50, 0.45, 2], [43, 1.4, 3], [23, 2.35, 2], [46, 3.45, 2], [28, 4.5, 2]] as const) {
    const y = Math.round(stairRow(t)) - 3, f = Math.pow(0.84, t);
    p.r(x, y + 1, w + 1, 1, "rgba(0,0,0,0.42)");
    p.r(x, y, w, 1, dim(STONE[3], f)); p.p(x, y, dim(STONE[4], f)); p.p(x + w - 1, y, dim(STONE[2], f));
    if (w > 2) p.p(x + 1, y - 1, dim(STONE[4], f));
  }
}

/**
 * The pile on the stair with the flight cleared down to depth `cleared`: every rock resting deeper than that
 * (a little longer against the walls, where it is banked), solid behind its front, its shadow on the clean step
 * below. At depth 0 it covers the whole flight.
 */
function stairPile(p: Pen, cleared: number) {
  const rocks = STAIR_ROCKS.filter((k) => {
    const wall = Math.min(k.x - X0, X1 - k.x) - wallInset(Math.min(57, Math.round(k.y)));
    return k.t + (wall < 7 ? 0.45 : 0) + (hash2(k.seed, 2, 371) - 0.5) * 0.7 >= cleared;
  });
  // the toe of the pile: small stones tumbled to its front, so that it ends ragged on the step and not in a line
  const toe: StairRock[] = [], r = mulberry(6200 + Math.round(cleared * 10)), row = stairRow(cleared), inset = wallInset(Math.min(57, row - 1));
  for (let x = X0 + inset + 3 + r() * 3; x < X1 - inset - 3; x += 7.5 + r() * 6) {
    const rx = (2.8 + r() * 1.6) * (1 - cleared * 0.05), ry = rx * 0.65, foot = Math.min(Y1 - 0.5, row - r() * 3.6 + (r() < 0.3 ? 1.5 : 0));
    toe.push({ x, y: foot - ry * 0.8, rx, ry, h: rx * (0.85 + r() * 0.4), seed: 6300 + toe.length * 11 + Math.round(cleared * 100), t: cleared, light: Math.max(0.56, Math.pow(0.91, cleared)) });
  }
  // the little silt that got this far down lies thickest on the upper stones' flanks
  // the daylight falls on the front of the pile: the stones nearest the cleared steps are the brightest
  const lit = [...rocks, ...toe].map((k) => ({ ...k, light: Math.min(1, k.light + 0.16 * Math.max(0, 1 - Math.max(0, k.t - cleared) / 1.8)) }));
  const { ops, low } = castRocks(lit, { dirt: cleared < 1 ? 0.18 : cleared < 3 ? 0.1 : 0.05, lap: cleared < 1 ? 0.3 : 0.16, soil: 2 }), front = closed(low);
  for (let x = X0; x < X1; x++) {
    if (!front[x]) continue;
    // the dark between the stones: nothing of the stair is seen through the pile
    for (let y = Y0 + 1; y <= front[x] - 4; y++) {
      const inset = wallInset(y);
      if (x < X0 + inset || x >= X1 - inset) continue;
      const h = hash2(x >> 1, y >> 1, 372), f = Math.max(0.42, Math.pow(0.88, stairStep(y)));
      p.p(x, y, dim(h < 0.2 ? SOIL[2] : h < 0.34 ? STONE[1] : h < 0.6 ? SOIL[1] : "#120d0f", f));
    }
    // and the shadow its foot throws on the step in front
    for (let j = 1; j <= 2; j++) {
      const y = (low[x] >= front[x] - 3 ? low[x] : front[x] - 3) + j, inset = wallInset(y);
      if (y < Y1 && x >= X0 + inset && x < X1 - inset) p.p(x, y, `rgba(0,0,0,${j === 1 ? 0.42 : 0.18})`);
    }
  }
  for (const [x, y, c] of ops) p.p(x, y, c);
}

/** Roots that worked down into the top of the fill from the turf round it. */
function roots(p: Pen) {
  const r = mulberry(0x4007);
  for (const [sx, sy, dx, dy, n] of [[X0, 24, 1, 0.5, 13], [X1 - 1, 31, -1, 0.7, 11], [19, Y0, 0.3, 1, 12], [50, Y0, -0.5, 1, 9], [X0, 47, 1, -0.2, 8]] as const) {
    let x: number = sx, y: number = sy;
    for (let i = 0; i < n; i++) {
      p.p(Math.round(x), Math.round(y) + 1, "rgba(8,5,3,0.4)"); p.p(Math.round(x), Math.round(y), i < 4 ? "#8a6a42" : "#6a4e30");
      x += dx + (r() - 0.5) * 0.9; y += dy + (r() - 0.5) * 0.9;
      if (x < X0 || x >= X1 - 1 || y < Y0 || y >= Y1 - 1) break;
    }
  }
}

/**
 * The head of the old stair at dig look `v` (content/digging.ts):
 * 0 buried: a square-cut sunken patch, stones breaking the turf, kerb through the grass, the ward glyph dark;
 * 1 the turf cut away: the packed soil cap, the crowns of the topmost rocks showing;
 * 2 half the soil out: the same rocks standing well clear of it;
 * 3 the first course of rock laid bare, earth packed in every gap;
 * 4 that course out: the next lies sunk below the kerb, with less earth in it;
 * 5 down to the stair: rock lying on every step, hardly any earth;
 * 6..10 the steps cleared from the top one down, the pile drawing back under the lintel;
 * 11 open: stone steps going down to the north into the dark, silt left in their corners, the glyph alight.
 */
export function paintStairHead(p: Pen, r: Rng, v: number) {
  const open = digOpenStage(DIG_SITES.buriedgate), pit: BedOpt["clip"] = [X0, Y0 + 1, X1, Y1];
  /** The top course, each rock showing what stands above `sunk` of its height. */
  const heap = (sunk: (k: FallRock) => number, o: Omit<BedOpt, "clip" | "buried">, keep: (k: FallRock) => boolean = () => true) => {
    for (const k of HEAD_ROCKS) if (keep(k)) bedRock(p, HW, HH, k, { ...o, clip: pit, buried: sunk(k) });
  };
  if (v === 0) {
    // square, not round: straight sunken edges and a faint settling of the turf between them
    for (let x = X0; x < X1; x++) for (const y of [Y0, Y1 - 1]) if ((x + y) & 1 && r() < 0.6) p.p(x, y, "rgba(8,10,6,0.22)");
    for (let y = Y0; y < Y1; y++) for (const x of [X0, X1 - 1]) if ((x + y) & 1 && r() < 0.6) p.p(x, y, "rgba(8,10,6,0.22)");
    for (let i = 0; i < 90; i++) p.p(X0 + 1 + ((r() * 58) | 0), Y0 + 1 + ((r() * 42) | 0), "rgba(8,10,6,0.12)");
    for (let x = X0 + 1; x < X1 - 1; x += 2) if (r() < 0.5) p.p(x, Y0 + 1, "rgba(255,236,190,0.07)");
    // the turf worn through to earth in places, and the crowns of a few stones standing out of it
    for (const [bx, by, rx, ry] of [[21, 34, 9, 5], [47, 33, 8, 4.5], [28, 45, 7, 4], [54, 47, 6, 3.5]]) {
      for (let y = Math.floor(by - ry); y <= by + ry; y++) for (let x = Math.floor(bx - rx); x <= bx + rx; x++) {
        const d = ((x - bx) / rx) ** 2 + ((y - by) / ry) ** 2;
        if (d < 1 && hash2(x, y, 330) > d * 1.1 - 0.1) p.p(x, y, soilColor(x, y, 3, 300));
      }
    }
    for (const k of HEAD_ROCKS) if ([1, 16, 6, 21].includes(k.seed)) bedRock(p, HW, HH, k, { clip: pit, buried: k.h * 0.5, dirt: 0.2, moss: { cols: MOSS, dens: 0.45 } });
    kerb(p, 0.42, true, r);
    tufts(p, r, 8, 16, 20, 6); tufts(p, r, 40, 28, 22, 5); tufts(p, r, 10, 42, 12, 4); tufts(p, r, 40, 43, 20, 4); tufts(p, r, 14, 52, 40, 9);
  } else if (v <= 2) {
    const base = v === 1 ? 4 : 3;
    pitFloor(p, base, v === 1);
    for (const [x, y, w] of v === 1 ? [[10, 22, 9], [37, 31, 10], [51, 44, 9], [15, 45, 11], [30, 53, 8]] : [[28, 31, 7], [8, 43, 6], [45, 52, 7]]) scoop(p, x, y, w);
    // the crowns first, then the same rocks standing half clear
    heap((k) => (v === 1 ? Math.max(k.h * 0.74, 2.6) : k.h * 0.42), { dirt: v === 1 ? 0.8 : 0.6, soil: base }, v === 1 ? (k) => k.rx > 3.5 && k.seed % 4 !== 1 : undefined);
    crumbs(p, mulberry(v * 71), X0 + 2, Y0 + 5, X1 - X0 - 4, Y1 - Y0 - 6, v === 1 ? 16 : 10);
    lintelShade(p, v);
    turfLip(p, r, v === 1 ? 3 : 2);
    kerb(p, v === 1 ? 0.66 : 0.9, true, r);
  } else if (v === 3) {
    pitFloor(p, 2);
    heap(() => 0, { dirt: 0.3, soil: 3 });
    crumbs(p, mulberry(213), X0 + 2, Y0 + 4, X1 - X0 - 4, Y1 - Y0 - 6, 7);
    roots(p);
    lintelShade(p, 2);
    kerb(p, 1, false);
  } else if (v === 4) {
    sunkFill(p);
    lintelShade(p, 4);
    kerb(p, 1, false);
  } else {
    // the stair itself, what lies on its cleared steps, and as much of the pile as is still down there
    well(p);
    leftovers(p);
    if (v < open) stairPile(p, CLEARED[Math.min(CLEARED.length - 1, v - 5)]);
    kerb(p, 1, false);
    p.r(X0, Y0, X1 - X0, 1, DRESSED[0]);
  }
  // earth thrown out onto the grass as the pit goes down
  if (v >= 1) for (let i = 0, t = mulberry(900 + Math.min(v, 3)); i < 8 + Math.min(v, 5) * 2; i++) {
    const x = (t() * (HW - 2)) | 0, y = t() < 0.5 ? 3 + ((t() * 4) | 0) : 16 + ((t() * 40) | 0), edge = y < 8 ? x : t() < 0.5 ? 0 : HW - 1;
    p.p(edge, y, SOIL[3]); if (y < 8) p.p(edge + 1, y, SOIL[2]); p.p(edge, y + 1, "rgba(8,5,3,0.4)");
  }
  // the ward glyph cut in the lintel: what is left of the upper hall's magic. Dark while the stair lies buried
  // (nothing up here glows but the rune); it wakes when the stair is open.
  for (const [x, y] of [[34, 10], [37, 10], [35, 11], [36, 11], [34, 12], [37, 12]] as const) { if (v >= open) p.gp(x, y, "#d8c4ff"); else p.p(x, y, "#2a2436"); }
  if (v >= open) { p.gp(32, 11, "#8a6ae0"); p.gp(39, 11, "#8a6ae0"); }
}

// ---------------------------------------------------------------- the same fall, from below (the halls)
/** The vault's squared stone as it lies in the halls: dressed, in the halls' own faint violet. */
const HALL_BLOCK = ["#141016", "#37333d", "#514c58", "#6e6876", "#8b8593", "#a39dab"] as const;
/** The heaps of the gate's rubble tiles: rocks in a 22 x 26 sprite whose tile is x 3..18, y 8..23. */
const TILE_ROCKS: readonly (readonly FallRock[])[] = [
  [R(8, 12.5, 4.4, 2.6, 5.5, 71), R(16, 15, 2.8, 2, 3.5, 72), R(11.5, 21, 5.4, 3, 6, 73), R(18, 23, 2, 1.5, 2, 75)],
  [R(14.5, 13.5, 4.8, 2.8, 6, 76), R(6, 18, 3.4, 2.4, 4, 77), R(14, 22.5, 3.8, 2.4, 4, 78)],
  [R(6.5, 13, 3, 2, 3.5, 80), R(14, 15.5, 5.2, 3, 6.5, 81), R(7, 21.5, 4.2, 2.5, 4.5, 82), R(17, 22.5, 2.4, 1.8, 2.5, 83)],
  [R(10.5, 12.5, 3.8, 2.4, 4.5, 85), R(5.5, 19, 2.4, 1.8, 3, 86), R(14.5, 20, 4.6, 2.8, 5, 87, true), R(7, 23, 2.8, 1.8, 2.5, 88)],
];
export const GATE_RUBBLE_VARIANTS = TILE_ROCKS.length;

/** One tile of the fall in the halls: its rocks. The earth they lie in is drawn flat under them (gateEarthSprite). */
export function gateRubbleSprite(v: number): Sprite {
  return cached(`gaterub${v}`, () => makeSprite(22, 26, 11, 24, 340 + v, (p) => {
    for (const k of TILE_ROCKS[v % TILE_ROCKS.length]) bedRock(p, 22, 26, k, { clip: [0, 0, 22, 26], dirt: 0.35, soil: 3, seed: 340, blockRamp: HALL_BLOCK });
  }));
}

/** A fallen vault block that stands over the rest where a fall is deep. */
const CROWNS: readonly FallRock[] = [R(10.5, 17, 5.6, 3.2, 9.5, 120, true), R(11.5, 18, 6, 3.6, 8.5, 121), R(10, 16.5, 5, 3, 10, 122, true), R(12, 17.5, 5.4, 3.4, 9, 123)];
/** Loose falls out in a room: one big piece, or two, and what split off them. */
const STRAYS: readonly (readonly FallRock[])[] = [
  [R(9.5, 17, 6, 3.6, 8, 130, true), R(16.5, 21, 3, 2, 3.5, 131), R(6, 22.5, 2.4, 1.6, 2, 132)],
  [R(7, 15, 3.4, 2.2, 3.5, 133), R(12.5, 19, 6.2, 3.8, 8.5, 134), R(17, 23, 2.2, 1.5, 2, 135)],
  [R(14, 15.5, 4.6, 2.8, 5.5, 136, true), R(7.5, 19.5, 5, 3, 6, 137), R(14.5, 22.5, 3, 2, 3, 138)],
  [R(11, 16, 5.4, 3.2, 7, 139), R(6, 21.5, 3.6, 2.2, 3.5, 140, true), R(16, 21, 3.8, 2.4, 4.5, 141)],
];

/** What a rock is after `stage` blows of a pick: split in two, lower each time. */
function broken(k: FallRock, stage: number): FallRock[] {
  if (!stage) return [k];
  const f = stage === 1 ? 0.72 : 0.5, off = k.rx * (stage === 1 ? 0.5 : 0.8);
  return [
    { ...k, x: k.x - off, rx: k.rx * f, ry: k.ry * f, h: k.h * f * 0.85, block: false },
    { ...k, x: k.x + off, y: k.y + 1, rx: k.rx * f * 0.8, ry: k.ry * f * 0.8, h: k.h * f * 0.65, block: false, seed: k.seed + 40 },
  ];
}

/**
 * One tile of a fall elsewhere in the halls, in the stair fall's own rock but clean: bare stone on the floor, with
 * no earth on it. (`earthy` is for the two tiles at the stair's mouth, which stay soiled as they take blows.) `mass`: how deep in a heap the tile
 * lies (0 a stray piece, 1 part of a heap, 2 its heart). `stage`: blows taken (0..2), splitting the stone down.
 */
export function hallFallSprite(mass: 0 | 1 | 2, v: number, stage: 0 | 1 | 2, earthy = false): Sprite {
  const n = v % GATE_RUBBLE_VARIANTS;
  return cached(`hallfall${mass}|${n}|${stage}|${earthy ? 1 : 0}`, () => makeSprite(22, 26, 11, 24, 380 + n, (p) => {
    const rocks = mass === 0 ? STRAYS[n] : mass === 1 ? TILE_ROCKS[n] : [...TILE_ROCKS[n], CROWNS[n]];
    for (const k of rocks.flatMap((r) => broken(r, stage)).sort((a, b) => a.y - b.y))
      bedRock(p, 22, 26, k, { clip: [0, 0, 22, 26], dirt: earthy ? 0.35 : 0, lap: earthy ? 1 : 0, soil: 3, seed: 340, blockRamp: HALL_BLOCK });
  }));
}

/** Sides of a tile, as bits of `open`: where the fall's earth runs out onto bare floor. */
export const EARTH_N = 1, EARTH_E = 2, EARTH_S = 4, EARTH_W = 8;
/**
 * The bed of earth under one tile of the fall, so that every gap between the rocks is earth. It covers the tile
 * and, on its `open` sides, spills a few ragged px onto the floor beyond. The pattern repeats by the tile, so
 * neighbours join. Anchored as the rubble sprite: the tile is x 4..19, y 4..19 of a 24 x 24 sprite.
 */
export function gateEarthSprite(open: number, v: number): Sprite {
  return cached(`gateearth${open}|${v}`, () => makeSprite(24, 24, 12, 20, 350, (p) => {
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const tx = x - 4, ty = y - 4;
      const out = [ty < 0 ? [-ty, EARTH_N] : null, tx > 15 ? [tx - 15, EARTH_E] : null, ty > 15 ? [ty - 15, EARTH_S] : null, tx < 0 ? [-tx, EARTH_W] : null].filter(Boolean) as number[][];
      if (out.length) {
        if (out.some(([, side]) => !(open & side))) continue;
        const far = Math.hypot(...out.map(([d]) => d));
        if (hash2(x + v * 31, y, 351) < far / 4.2 - 0.08) continue;
      }
      p.p(x, y, soilColor(tx, ty, 3, 300, 16));
    }
    // grit and the odd small stone, each tile's own
    const t = mulberry(352 + v * 13);
    for (let i = 0; i < 3; i++) { const x = 5 + ((t() * 12) | 0), y = 5 + ((t() * 12) | 0); p.r(x, y + 1, 3, 1, SOIL[0]); p.r(x, y, 2, 1, STONE[3]); p.p(x, y, STONE[4]); p.p(x + 2, y, STONE[1]); }
  }));
}

/** A mound of the fall's earth: a rough dome standing on row `base`, `rx` wide each side and `rise` high. */
function mound(p: Pen, cx: number, base: number, rx: number, rise: number, seed: number) {
  for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const u = (x + 0.5 - cx) / rx;
    if (Math.abs(u) >= 1) continue;
    const top = Math.round(base - rise * Math.sqrt(1 - u * u) + (hash2(x >> 1, seed, 360) - 0.5) * 2.4);
    for (let y = top; y <= base; y++) {
      if (y === base && hash2(x, seed, 361) < 0.45) continue;
      p.p(x, y, y === top ? SOIL[u < 0.2 ? 4 : 3] : soilColor(x, y, u > 0.55 || y > base - 2 ? 2 : 3, 300));
    }
  }
}

/** A heap standing in the fall (26 x 26): rocks banked on a mound of the earth that came down with them. */
export function paintRockPile(p: Pen, v: number) {
  const i = v % 3;
  p.r(2, 23, 22, 3, "rgba(0,0,0,0.4)");
  mound(p, 13, 24, 12.5, 13, i);
  const heaps: FallRock[][] = [
    [R(12, 14, 5.6, 3.2, 8, 91, true), R(6.5, 20.5, 5.6, 3.2, 6.5, 92), R(19, 21, 5.8, 3.4, 7, 93), R(12.5, 23, 3, 2, 3, 94)],
    [R(13, 15, 7.2, 4, 10, 95), R(5.5, 21, 4.6, 2.8, 5.5, 96), R(19.5, 20.5, 5.4, 3.2, 6.5, 97), R(11.5, 23, 3.4, 2, 3, 98)],
    [R(9, 13.5, 5, 3, 7, 99), R(17.5, 16, 5.4, 3.2, 8, 100), R(8, 21.5, 6.2, 3, 6, 101), R(19.5, 22, 4, 2.4, 4, 102)],
  ];
  for (const k of heaps[i]) bedRock(p, 26, 26, k, { clip: [0, 0, 26, 26], dirt: 0.3, soil: 3, seed: 363, blockRamp: HALL_BLOCK });
}

/** The toe of the fall (40 x 11): the last of its earth and stone, spilled out of the hall's mouth. */
export function paintStairFall(p: Pen) {
  mound(p, 20, 10, 20, 6.5, 7);
  for (const k of [R(9, 7, 4.2, 2.6, 4, 111), R(21, 5.5, 3.4, 2.2, 3.5, 112), R(31, 6.5, 4.8, 2.8, 4.5, 113), R(16, 9, 2.2, 1.5, 2, 114), R(25.5, 9, 2.4, 1.6, 2, 115)])
    bedRock(p, 40, 11, k, { clip: [0, 0, 40, 11], dirt: 0.4, soil: 3, seed: 364 });
}
