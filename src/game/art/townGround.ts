// Westwake's outdoor ground: its earth, turf and pavings baked as one surface instead of tile by tile.
// art/tiles.ts calls in here for open tiles marked TV.TOWN_GROUND (town.ts); everything else (the wild, the halls,
// the rooms) keeps its own pixels. Presentation only, and a pure function of the map and the pixel's place in it,
// so a chunked bake gives the same pixels as a whole one.
//
// Two layers:
//
//   1. the ground itself. Turf and bare soil are blended from a smooth, noise-warped field of the tile styles: soils
//      fade into one another, and grass thins into earth in clumps and loose blades over most of a tile. Paved tiles
//      count as soil here, because that is what the stones are bedded in.
//   2. the paving laid on it. Stones are kept or dropped WHOLE, by how much paving surrounds each stone's own centre,
//      so a street frays into the verge stone by stone (never a stone sliced along a tile edge), the outermost stones
//      sit sunk in the earth, and the joints show the same soil (and moss) as the ground beside them. Where two
//      pavings meet, their stones tooth into each other the same way. The market square's brick is the exception: a
//      built edge, finished with a course of edging stones.
import { TS, T, FS, isGroundFS, isWallMassT } from "../content/tiles";
import { hash2, clamp } from "../util";

type C3 = [number, number, number];
export interface GroundMap { w: number; h: number; grid: Uint8Array; style: Uint8Array }
/** The natural ground texture of one style (art/tiles.ts: groundPix), at a given patch brightness. */
export type GroundTexture = (style: number, wx: number, wy: number, n: number, patch: number) => C3;

const isPaving = (s: number) => s === FS.SETT || s === FS.COBBLE || s === FS.ROAD || s === FS.WEAVE;
const isTurf = (s: number) => s === FS.GRASS || s === FS.MOSS || s === FS.LEAF;
/** Natural styles the ground layer can mix. */
const NATURAL = [FS.GRASS, FS.MOSS, FS.LEAF, FS.DIRT, FS.EARTH, FS.MUD] as const;
/** How much soil a paved tile counts as, beside real ground (under 1, so grass comes right up to the kerb). */
const BED = 0.8;
/** Whole-stone pavings, topmost first: where two meet, the earlier one's stones lie over the later one's. */
const LAID = [FS.SETT, FS.COBBLE, FS.ROAD] as const;

const mix = (a: C3, b: C3, k: number): C3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Smooth value noise in [0, 1], one lattice point every (kx, ky) px. */
function noise(x: number, y: number, kx: number, ky: number, s: number): number {
  const fx = x / kx, fy = y / ky, x0 = Math.floor(fx), y0 = Math.floor(fy);
  let u = fx - x0, v = fy - y0;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

// ---------------------------------------------------------------- the style field
/** The floor style of an open tile; -1 for walls and out of bounds (they take no part in any blend). */
function styleOf(m: GroundMap, tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return -1;
  const i = ty * m.w + tx, t = m.grid[i];
  return isWallMassT(t) || t === T.THICKET ? -1 : m.style[i];
}

/**
 * Add to `out` (indexed by floor style) the weights of the four tiles round the px point (x, y), bilinear between
 * tile centres: 1 in the middle of a tile, a half on the line between two.
 */
function field(m: GroundMap, x: number, y: number, k: number, out: Float32Array) {
  const gx = (x - TS / 2) / TS, gy = (y - TS / 2) / TS, x0 = Math.floor(gx), y0 = Math.floor(gy), u = gx - x0, v = gy - y0;
  const a = styleOf(m, x0, y0), b = styleOf(m, x0 + 1, y0), c = styleOf(m, x0, y0 + 1), d = styleOf(m, x0 + 1, y0 + 1);
  if (a >= 0) out[a] += (1 - u) * (1 - v) * k;
  if (b >= 0) out[b] += u * (1 - v) * k;
  if (c >= 0) out[c] += (1 - u) * v * k;
  if (d >= 0) out[d] += u * v * k;
}

const wA = new Float32Array(FS.ROAD + 1), wB = new Float32Array(FS.ROAD + 1);
const SPREAD: readonly [number, number, number][] = [[0, 0, 2], [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1]];
/** The field averaged over a cross of radius `r` px: a wider, softer blend than one sample. */
function soft(m: GroundMap, x: number, y: number, r: number, out: Float32Array) {
  out.fill(0);
  for (const [dx, dy, k] of SPREAD) field(m, x + dx * r, y + dy * r, k, out);
}

// ---------------------------------------------------------------- layer 1: turf and soil
/** The weights last worked out for each 2x2 block of the tile in hand (they change too slowly to ask every pixel). */
const blocks = Array.from({ length: 64 }, () => new Float32Array(FS.ROAD + 1)), have = new Uint8Array(64);

/** Fill wA with the style weights at a pixel. */
function weigh(m: GroundMap, wx: number, wy: number) {
  const inTile = (wx >> 4) === memoTx && (wy >> 4) === memoTy;
  // nothing but one style within reach of the warp and the sample: they could only say so (and cost far more)
  if (inTile && close >= 0) { wA.fill(0); wA[close] = 1; return; }
  const k = ((wy & 15) >> 1) * 8 + ((wx & 15) >> 1);
  if (inTile && have[k]) { wA.set(blocks[k]); return; }
  // the warp: borders wander in long curves with a finer ragged edge on them
  const x = (wx | 1), y = (wy | 1);
  const dx = (noise(x, y, 13, 13, 301) - 0.5) * 9 + (noise(x, y, 5, 5, 302) - 0.5) * 4;
  const dy = (noise(x, y, 13, 13, 303) - 0.5) * 9 + (noise(x, y, 5, 5, 304) - 0.5) * 4;
  soft(m, x + dx, y + dy, 5, wA);
  if (inTile) { blocks[k].set(wA); have[k] = 1; }
}

interface Cover { /** 0 bare .. 1 turf, sharpened. */ t: number; turf: boolean }
const TURFED: Cover = { t: 1, turf: true }, BARE: Cover = { t: 0, turf: false };

/** How turfed the ground is at a pixel, and whether this pixel is a blade or earth. Fills wA with the style weights. */
function cover(m: GroundMap, wx: number, wy: number): Cover {
  weigh(m, wx, wy);
  let g = 0, b = 0;
  for (const s of NATURAL) if (isTurf(s)) g += wA[s]; else b += wA[s];
  b += (wA[FS.SETT] + wA[FS.COBBLE] + wA[FS.ROAD] + wA[FS.WEAVE]) * BED;
  const t = g + b > 0 ? clamp((g / (g + b) - 0.5) * 1.35 + 0.5, 0, 1) : 0;
  if (t >= 1) return TURFED;
  if (t <= 0) return BARE;
  // clumps a few px across, broken into upright slivers: the shape grass thins out in
  const c = noise(wx, wy, 4, 3, 305) * 0.6 + hash2(wx, (wy + Math.floor(hash2(wx, 0, 306) * 3)) >> 2, 307) * 0.4;
  return { t, turf: t + (c - 0.5) * 1.05 > 0.5 };
}

/** Wet mud with its water films in soft drifts (the plain texture darkens it in square-cornered patches). */
function mud(wx: number, wy: number, n: number, patch: number): C3 {
  const sheen = hash2(wx >> 1, wy, 109) < 0.025 ? 24 : 0;
  const wet = clamp((noise(wx, wy, 11, 7, 110) - 0.55) * 3, 0, 1) * -9;
  const k = sheen + wet + patch * 6;
  return [46 + n * 0.6 + k * 0.8, 38 + n * 0.5 + k * 0.85, 30 + n * 0.5 + k];
}
const ground = (tex: GroundTexture, s: number, wx: number, wy: number, n: number, patch: number): C3 =>
  s === FS.MUD ? mud(wx, wy, n, patch) : tex(s, wx, wy, n, patch);

/** One group's colour (turf or soil) from the weights in wA: each style by its share, squared, so blends stay short of grey. */
function groupColour(tex: GroundTexture, turf: boolean, wx: number, wy: number, n: number, patch: number): C3 {
  let r = 0, g = 0, b = 0, sum = 0;
  for (const s of NATURAL) {
    if (isTurf(s) !== turf) continue;
    let w = wA[s];
    if (s === FS.DIRT) w += (wA[FS.SETT] + wA[FS.COBBLE] + wA[FS.ROAD] + wA[FS.WEAVE]) * BED;
    if (w <= 0.001) continue;
    w = w * w * (0.55 + noise(wx, wy, 7, 6, 310 + s));
    const c = ground(tex, s, wx, wy, n, patch);
    r += c[0] * w; g += c[1] * w; b += c[2] * w; sum += w;
  }
  if (!sum) return ground(tex, turf ? FS.GRASS : FS.DIRT, wx, wy, n, patch);
  return [r / sum, g / sum, b / sum];
}

/** The unpaved ground at a pixel. */
function groundAt(m: GroundMap, tex: GroundTexture, wx: number, wy: number, n: number): C3 {
  const patch = noise(wx, wy, 30, 26, 308);
  const here = cover(m, wx, wy);
  if (here.t >= 1) return groupColour(tex, true, wx, wy, n, patch);
  if (here.t <= 0) return groupColour(tex, false, wx, wy, n, patch);
  const turf = groupColour(tex, true, wx, wy, n, patch), soil = groupColour(tex, false, wx, wy, n, patch);
  // the thinning edge: grass goes thin and brownish, earth takes a green cast and a scatter of loose blades
  if (here.turf) return mix(turf, soil, clamp((0.95 - here.t) * 0.6, 0, 0.42));
  let c = mix(soil, turf, clamp((here.t - 0.04) * 0.5, 0, 0.34));
  if (hash2(wx, (wy + (wx & 1)) >> 1, 309) < here.t * 0.11) c = [62 + n * 0.6, 88 + n, 42 + n * 0.4];
  else if (here.t > 0.2 && cover(m, wx, wy - 1).turf) c = [c[0] * 0.82, c[1] * 0.82, c[2] * 0.84]; // the turf's lip, in shadow
  return c;
}

// ---------------------------------------------------------------- layer 2: paving
interface Stone {
  /** Is this pixel on the stone's face (otherwise in the joint round it)? */
  face: boolean;
  /** On the face's outermost pixels (what wears away first when a stone is sinking). */
  rim: boolean;
  id: number;
  /** The stone's centre, px. */
  cx: number; cy: number;
  col: C3;
}

/** Stone tones shared by the town's pavings: greys warmed toward the soil they lie in. */
const TONES: C3[] = [[112, 102, 88], [104, 99, 91], [118, 103, 83], [96, 88, 76]];

/** Dressed setts: courses 6 px deep, stones of uneven length, hand laid. */
function sett(wx: number, wy: number, n: number): Stone {
  const row = Math.floor(wy / 6), v = wy - row * 6, off = Math.floor(hash2(row, 7, 61) * 9);
  const edge = (k: number) => k * 9 + off + Math.floor(hash2(k, row, 62) * 5) - 2;
  let k = Math.floor((wx - off) / 9);
  if (wx < edge(k)) k--; else if (wx >= edge(k + 1)) k++;
  const x0 = edge(k), len = edge(k + 1) - x0, u = wx - x0;
  const id = (Math.imul(k, 7919) ^ Math.imul(row, 104729)) | 0;
  const top = hash2(id, 1, 63) < 0.18 ? 1 : 0; // the odd stone sits a pixel low in its course
  const corner = (u === 0 || u === len - 2) && (v === top || v === 4) && hash2(wx, wy, 64) < 0.75;
  const face = u < len - 1 && v >= top && v < 5 && !corner;
  const base = TONES[Math.floor(hash2(id, 2, 65) * 3)];
  const mottle = hash2(wx >> 1, wy >> 1, 66);
  const k2 = (hash2(id, 3, 67) - 0.5) * 15 + (v === top ? 11 : v === 4 ? -11 : 0) + (u === 0 ? 4 : u === len - 2 ? -6 : 0) + (mottle < 0.12 ? -6 : mottle > 0.9 ? 5 : 0);
  return {
    face, rim: u === 0 || u >= len - 2 || v === top || v === 4, id, cx: x0 + (len - 1) / 2, cy: row * 6 + 2.5,
    col: [base[0] + k2 + n * 0.7, base[1] + k2 + n * 0.7, base[2] + k2 * 0.9 + n * 0.6],
  };
}

/** Voronoi stones on a jittered lattice of `cs` px (the old lanes' fieldstones, and the Throne's road metal). */
function voronoi(wx: number, wy: number, cs: number, lo: number, span: number, seed: number) {
  const cx = Math.floor(wx / cs), cy = Math.floor(wy / cs);
  let d1 = 99, d2 = 99, id = 0, px = 0, py = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const x = (cx + i) * cs + (lo + hash2(cx + i, cy + j, seed) * span) * cs, y = (cy + j) * cs + (lo + hash2(cx + i, cy + j, seed + 1) * span) * cs;
    const d = Math.hypot(wx - x, wy - y);
    if (d < d1) { d2 = d1; d1 = d; id = (cx + i) * 131 + (cy + j); px = x; py = y; } else if (d < d2) d2 = d;
  }
  return { d1, d2, id, px, py };
}

/** The lanes' cobbles: rounded fieldstones, lit from the north-west, packed close in earth. */
function cobble(wx: number, wy: number, n: number): Stone {
  const { d1, d2, id, px, py } = voronoi(wx, wy, 6, 0.14, 0.72, 21);
  const face = d2 - d1 > 1.15 && d1 < 4.4;
  const dx = wx - px, dy = wy - py;
  const base = TONES[Math.floor(hash2(id, 2, 24) * 4)];
  const dome = clamp((-dy * 0.8 - dx * 0.45) * 4.6, -15, 15);
  const k = (hash2(id, 1, 23) - 0.5) * 16 + dome - (d2 - d1 < 2.3 && dy > 0 ? 8 : 0);
  return { face, rim: d2 - d1 < 2.4, id, cx: px, cy: py, col: [base[0] - 5 + k + n * 0.8, base[1] - 5 + k + n * 0.8, base[2] - 4 + k * 0.9 + n * 0.7] };
}

/** The metalled road: the same stones, in the same colours, as the road beyond the town (tiles.ts: FS.ROAD). */
function road(wx: number, wy: number, n: number, patch: number): Stone {
  const { d1, d2, id, px, py } = voronoi(wx, wy, 5, 0, 1, 121);
  const lost = hash2(id, 3, 124) < 0.1;
  const t = (hash2(id, 1, 123) - 0.5) * 22, dust = hash2(wx >> 1, wy >> 1, 126) < 0.12 ? 7 : 0;
  return {
    face: !lost && d2 - d1 >= 1.1, rim: d2 - d1 < 2.2, id, cx: px, cy: py,
    col: [104 + t - d1 * 3 + n + dust + patch * 6, 94 + t - d1 * 3 + n + dust + patch * 5, 80 + t * 0.9 - d1 * 3 + n * 0.8 + dust + patch * 3],
  };
}

const paved = (w: Float32Array) => w[FS.SETT] + w[FS.COBBLE] + w[FS.ROAD] + w[FS.WEAVE];
/** The share of paving (of all open ground) in a soft sample. */
function paving(w: Float32Array): number {
  let all = 0;
  for (let s = 0; s <= FS.ROAD; s++) all += w[s];
  return all > 0 ? paved(w) / all : 1;
}

/** Packed earth in a joint: the soil of the ground, darkened, with moss where it is damp or the grass is near. */
function joint(wx: number, wy: number, n: number, edge: number): C3 {
  const c: C3 = [64 + n * 0.6, 53 + n * 0.5, 39 + n * 0.4];
  const damp = noise(wx, wy, 19, 15, 320) + edge * 0.45;
  if (damp > 0.8 && hash2(wx, wy, 321) < (damp - 0.72) * 1.7) return [52 + n * 0.5, 71 + n * 0.8, 34 + n * 0.4];
  if (hash2(wx, wy, 322) < 0.05) return [c[0] + 17, c[1] + 15, c[2] + 12]; // grit
  return c;
}

// ---------------------------------------------------------------- the market square
/** Side of one basket-weave block, px: two bricks 9 x 4 with a 1 px joint after each. */
const WEAVE_BLOCK = 10;
/** Fired clay, as it comes out of the kiln: most of it red-brown, some pale, a few burnt dark. */
const CLAYS: C3[] = [[126, 78, 58], [116, 69, 55], [136, 90, 63], [124, 74, 55], [121, 82, 66], [93, 59, 54]];
/** Mortar and the trodden earth in it. */
const mortar = (wx: number, wy: number, n: number): C3 => {
  const grit = hash2(wx, wy, 351), k = grit < 0.07 ? 15 : grit > 0.9 ? -9 : 0;
  return [62 + n * 0.5 + k, 48 + n * 0.4 + k, 37 + n * 0.3 + k * 0.8];
};

/** One pixel of the square's brickwork: basket weave, each brick bevelled and lit from the north-west. */
function brick(wx: number, wy: number, n: number): C3 {
  const bx = Math.floor(wx / WEAVE_BLOCK), by = Math.floor(wy / WEAVE_BLOCK), flat = ((bx + by) & 1) === 0;
  const u = wx - bx * WEAVE_BLOCK, v = wy - by * WEAVE_BLOCK;
  /** px along the brick, px across it, and which of the block's two bricks this is. */
  const along = flat ? u : v, across = (flat ? v : u) % 5, half = (flat ? v : u) >= 5 ? 1 : 0;
  if (along === 9 || across === 4) return mortar(wx, wy, n);
  const ix = bx * 2 + half, iy = by * 2 + (flat ? 0 : 1);
  // the brick's own px box, as seen: x and y from its north-west corner
  const x = flat ? along : across, y = flat ? across : along, w = flat ? 9 : 4, h = flat ? 4 : 9;
  const corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
  if (corner && hash2(wx, wy, 352) < 0.55) return mortar(wx, wy, n);
  // a corner knocked off, now and then
  const chip = hash2(ix, iy, 353);
  if (chip < 0.09 && (chip < 0.045 ? x + y < 2 : w - 1 - x + (h - 1 - y) < 2)) return mortar(wx, wy, n);
  const clay = CLAYS[Math.floor(hash2(ix, iy, 354) * hash2(ix, iy, 355) * 0.5 * CLAYS.length + hash2(ix, iy, 356) * 0.5 * CLAYS.length)];
  const sunk = hash2(ix, iy, 357) < 0.07;
  // bevel: a lit north and west edge, a shaded south and east one; a sunken brick takes its shade the other way
  let k = (y === 0 ? 14 : 0) + (x === 0 ? 8 : 0) - (y === h - 1 ? 13 : 0) - (x === w - 1 ? 9 : 0);
  if (sunk) k = -k * 0.6 - 13;
  k += (hash2(ix, iy, 358) - 0.5) * 11 + (noise(wx, wy, 41, 33, 359) - 0.5) * 13;
  const grain = hash2(wx, wy, 360);
  if (grain < 0.09) k -= 11; else if (grain > 0.94) k += 10;
  // a few are cracked across
  if (hash2(ix, iy, 361) < 0.07) {
    const at = 3 + Math.floor(hash2(ix, iy, 362) * 3);
    if (along === at + (across >> 1)) k -= 26; else if (along === at + (across >> 1) + 1) k += 8;
  }
  return [clay[0] + k + n * 0.6, clay[1] + k * 0.85 + n * 0.55, clay[2] + k * 0.7 + n * 0.5];
}

/** Which sides of a square tile meet something that is not the square (so take the edging course). */
function squareEdges(m: GroundMap, tx: number, ty: number) {
  const out = (dx: number, dy: number) => styleOf(m, tx + dx, ty + dy) !== FS.WEAVE && styleOf(m, tx + dx, ty + dy) >= 0;
  return { n: out(0, -1), s: out(0, 1), w: out(-1, 0), e: out(1, 0) };
}

/**
 * Market-square brick, basket woven, with the course of long dressed stones that finishes it against the setts and
 * a square block at each corner. Lit like the rest: a stone's north or west lip catches the light.
 */
function weave(m: GroundMap, tx: number, ty: number, lx: number, ly: number, n: number): C3 {
  const wx = tx * TS + lx, wy = ty * TS + ly;
  const E = squareEdges(m, tx, ty);
  const top = ly < 5 && E.n, bot = ly > 10 && E.s, left = lx < 5 && E.w, right = lx > 10 && E.e;
  if (top || bot || left || right) {
    const flat = top || bot, corner = flat && (left || right);
    // px from the stone's lit lip, down or right: 0 is the lip, 3 the shaded side; the joint lies on the brick side
    const dy = top ? ly : ly - 12, dx = left ? lx : lx - 12;
    const across = flat ? dy : dx;
    if ((bot && ly === 11) || (right && !flat && lx === 11) || (corner && right && lx === 11)) return mortar(wx, wy, n);
    if ((top && ly === 4) || (left && !flat && lx === 4) || (corner && left && lx === 4)) return mortar(wx, wy, n);
    let along = flat ? wx : wy, u: number, id: number;
    if (corner) { u = dx; id = tx * 31 + ty; }
    else {
      const at = (k: number) => k * 13 + Math.floor(hash2(k, flat ? ty : tx, 330) * 5) - 2;
      let k = Math.floor(along / 13);
      if (along < at(k)) k--; else if (along >= at(k + 1)) k++;
      u = along - at(k); id = k * 7 + (flat ? ty : tx) * 977;
      if (along === at(k + 1) - 1) return mortar(wx, wy, n);
      along = at(k + 1) - at(k) - 2;
    }
    const last = corner ? 3 : along;
    let k = (hash2(id, 1, 331) - 0.5) * 17 + (across === 0 ? 17 : across === 3 ? -16 : 0) + (u === 0 ? 8 : u === last ? -9 : 0);
    // a cut mark on the corner blocks, pits and chips along the rest
    if (corner && (dx === 1 || dx === 2) && (dy === 1 || dy === 2)) k += dx + dy === 2 ? -24 : dx + dy === 4 ? 12 : -8;
    const pit = hash2(wx, wy, 332);
    if (pit < 0.1) k -= 13; else if (pit > 0.93) k += 9;
    if (noise(wx, wy, 17, 13, 333) > 0.7 && (across === 3 || u === 0) && hash2(wx, wy, 334) < 0.6) return [58 + n * 0.5, 76 + n * 0.7, 38 + n * 0.4];
    return [130 + k + n * 0.6, 117 + k + n * 0.6, 98 + k * 0.9 + n * 0.5];
  }
  let c = brick(wx, wy, n);
  // trodden-in dust lying in broad drifts across the pattern, and the clay polished where the most feet pass
  const dust = clamp((noise(wx, wy, 27, 19, 335) - 0.55) * 1.2 + (noise(wx, wy, 6, 5, 336) - 0.5) * 0.35, 0, 0.38);
  c = mix(c, [116, 96, 72], dust);
  const worn = clamp((noise(wx, wy, 53, 37, 337) - 0.55) * 1.6, 0, 0.26);
  if (worn > 0) c = mix(c, [150, 112, 90], worn);
  // moss in the joints round the quieter edges of the square
  const nearEdge = (E.n && ly < 14) || (E.s && ly > 1) || (E.w && lx < 14) || (E.e && lx > 1);
  if (nearEdge && noise(wx, wy, 13, 11, 338) > 0.6 && hash2(wx, wy, 339) < 0.2) c = mix(c, [58, 80, 36], 0.75);
  // the edging stands a little proud: it lays a line of shade on the bricks south and east of it
  if ((E.n && ly === 5) || (E.w && lx === 5)) c = [c[0] * 0.74, c[1] * 0.74, c[2] * 0.76];
  return c;
}

// ---------------------------------------------------------------- what a tile needs
/**
 * Per tile: the one style within three tiles of it (`uniform`: no blending to do) and within two (`close`), -1 where
 * there is more than one; and which laid pavings are near it.
 */
let memoM: GroundMap | null = null, memoTx = -1, memoTy = -1, uniform = -1, close = -1, near: number[] = [];
/** Stones already judged in this bake: how much paving is round each, and whether it was laid (-1: not). */
const judged = new Map<number, number>();
function survey(m: GroundMap, tx: number, ty: number) {
  memoM = m; memoTx = tx; memoTy = ty; have.fill(0);
  uniform = close = m.style[ty * m.w + tx];
  const seen = new Set<number>();
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
    const s = styleOf(m, tx + i, ty + j);
    if (s < 0) continue;
    if (s !== m.style[ty * m.w + tx]) { uniform = -1; if (Math.abs(i) <= 2 && Math.abs(j) <= 2) close = -1; }
    if (Math.abs(i) <= 1 && Math.abs(j) <= 1) seen.add(s);
  }
  near = LAID.filter((s) => seen.has(s));
}
/** Forget the last tile looked at (the map may have changed since): called as each bake begins. */
export function resetTownGround() { memoM = null; judged.clear(); }

/**
 * Is this stone laid, and if so how much paving is there round it as a whole (0..1)? -1 if not. The same answer for
 * every pixel of the stone, so it is worked out once.
 */
function judge(m: GroundMap, s: number, st: Stone): number {
  const key = ((Math.round(st.cy * 4) * 131072 + Math.round(st.cx * 4)) * 32) + s;
  let cov = judged.get(key);
  if (cov !== undefined) return cov;
  const jx = (noise(st.cx, st.cy, 21, 21, 323) - 0.5) * 7, jy = (noise(st.cx, st.cy, 21, 21, 324) - 0.5) * 7;
  soft(m, st.cx + jx, st.cy + jy, 6, wB);
  cov = paving(wB);
  // kept whole, dropped whole; a few strays lie out in the verge
  if (cov + (hash2(st.id, 4, 325) - 0.5) * 0.55 <= 0.5 && !(cov > 0.2 && hash2(st.id, 5, 326) < 0.13)) cov = -1;
  // two pavings meeting: the upper one thins out stone by stone, over a tile or so, into the one below
  else if (s !== FS.ROAD) {
    soft(m, st.cx, st.cy, 13, wB);
    const all = paved(wB);
    let under = 0;
    for (let k = LAID.indexOf(s as (typeof LAID)[number]) + 1; k < LAID.length; k++) under += wB[LAID[k]];
    if (under > 0 && wB[s] / all + (hash2(st.id, 6, 327) - 0.5) * 0.75 <= 0.5) cov = -1;
  }
  judged.set(key, cov);
  return cov;
}

/** One pixel of the town's outdoor ground. */
export function townGroundPix(m: GroundMap, tex: GroundTexture, tx: number, ty: number, lx: number, ly: number): C3 {
  if (m !== memoM || tx !== memoTx || ty !== memoTy) survey(m, tx, ty);
  const wx = tx * TS + lx, wy = ty * TS + ly;
  const n = (hash2(wx, wy, 7) - 0.5) * 12;
  const own = m.style[ty * m.w + tx];
  if (own === FS.WEAVE) return weave(m, tx, ty, lx, ly, n);
  // open country with nothing but itself around: the texture alone
  if (uniform >= 0 && isGroundFS(uniform) && !isPaving(uniform)) return ground(tex, uniform, wx, wy, n, noise(wx, wy, 30, 26, 308));
  if (!near.length) return groundAt(m, tex, wx, wy, n);

  const patch = noise(wx, wy, 30, 26, 308);
  for (const s of near) {
    const st = s === FS.SETT ? sett(wx, wy, n) : s === FS.COBBLE ? cobble(wx, wy, n) : road(wx, wy, n, patch);
    const cov = uniform === s ? 1 : judge(m, s, st);
    if (cov < 0) continue;
    // from here the pixel belongs to this stone or the joint round it
    const edge = clamp((0.95 - cov) * 1.8, 0, 1);
    if (!st.face) {
      // out at the frayed edge there is no bed left between stones: plain ground shows through
      if (edge > 0.45) return groundAt(m, tex, wx, wy, n);
      const bed: C3 = s === FS.ROAD ? [66 + n * 0.6 + patch * 6, 55 + n * 0.5 + patch * 4, 42 + n * 0.4] : joint(wx, wy, n, edge);
      return edge > 0 ? mix(bed, groundAt(m, tex, wx, wy, n), edge * 1.6) : bed;
    }
    // sinking at the edge: rim pixels already buried, the rest dulled toward the earth
    if (st.rim && edge > 0 && hash2(wx, wy, 328) < edge * 0.75) return groundAt(m, tex, wx, wy, n);
    let c = st.col;
    // dust and trodden earth drifting over the stones, in broad patches, heavier toward the verges
    const drift = (noise(wx, wy, 31, 17, 329) - 0.54) * 1.25 + (noise(wx, wy, 7, 5, 333) - 0.5) * 0.4;
    const dust = s === FS.ROAD ? 0 : clamp(drift, 0, s === FS.COBBLE ? 0.5 : 0.4) + (hash2(wx, wy, 334) < 0.05 ? 0.2 : 0);
    if (dust > 0) c = mix(c, [96 + n, 79 + n * 0.8, 57 + n * 0.6], dust);
    if (edge > 0) c = mix(c, groundAt(m, tex, wx, wy, n), edge * 0.45);
    // moss creeping over the stones where the lanes are damp
    if (s === FS.COBBLE && noise(wx, wy, 23, 19, 335) + edge * 0.3 > 0.82 && hash2(wx, wy, 336) < 0.22) c = [62 + n * 0.6, 82 + n * 0.8, 40 + n * 0.4];
    return c;
  }
  // no stone owns this pixel: the ground, trodden down between whatever stones are about
  const g = groundAt(m, tex, wx, wy, n);
  soft(m, wx, wy, 6, wB);
  const cov = paving(wB);
  return cov > 0.55 ? mix(g, joint(wx, wy, n, 1 - cov), clamp((cov - 0.55) * 2.6, 0, 1)) : g;
}
