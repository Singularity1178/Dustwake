// Worn paths (map.ts: Trail), mixed into the floor as it is baked. art/tiles.ts
// calls in here for natural ground near a trail. Presentation only, and a pure
// function of the trail and the pixel's place, so a chunked bake gives the same
// pixels as a whole one.
//
// A path has no edge. Round a core of trodden earth the ground is scuffed, and
// beyond that the grass (or moss, or leaf litter) thins out in clumps: each
// pixel is bare, scuffed or untouched by how worn it is there, broken up by
// noise.
import type { Trail } from "../map";
import { TS, FS } from "../content/tiles";
import { hash2, clamp } from "../util";

type C3 = [number, number, number];
type GroundTexture = (style: number, wx: number, wy: number, n: number, patch: number) => C3;
/** One piece of a trail: from (x, y) by (dx, dy), its bare half width going from r by dr. */
export interface TrailSegment { x: number; y: number; dx: number; dy: number; r: number; dr: number }

/** How far past the bare half width wear still shows, and how far inside it the ground is wholly bare (px). */
const FRINGE = 11, CORE = 4;
/** The most the ragged edge is pushed sideways (px). */
const WARP = 4;

const mix = (a: C3, b: C3, k: number): C3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Smooth value noise in [0, 1], one lattice point every (kx, ky) px. */
function noise(x: number, y: number, kx: number, ky: number, s: number): number {
  const fx = x / kx, fy = y / ky, x0 = Math.floor(fx), y0 = Math.floor(fy);
  let u = fx - x0, v = fy - y0;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

const cache = new WeakMap<readonly Trail[], Map<number, TrailSegment[] | null>>();

/** The segments that can wear tile (tx, ty), or null. Worked out once per tile. */
export function trailsNear(trails: readonly Trail[], tx: number, ty: number): TrailSegment[] | null {
  let tiles = cache.get(trails);
  if (!tiles) cache.set(trails, (tiles = new Map()));
  const key = ty * 65536 + tx;
  let found = tiles.get(key);
  if (found !== undefined) return found;
  const out: TrailSegment[] = [];
  for (const t of trails) for (let i = 1; i < t.pts.length; i++) {
    const a = t.pts[i - 1], b = t.pts[i], reach = Math.max(a.r, b.r) + FRINGE + WARP;
    if (Math.max(a.x, b.x) + reach < tx * TS || Math.min(a.x, b.x) - reach > (tx + 1) * TS) continue;
    if (Math.max(a.y, b.y) + reach < ty * TS || Math.min(a.y, b.y) - reach > (ty + 1) * TS) continue;
    out.push({ x: a.x, y: a.y, dx: b.x - a.x, dy: b.y - a.y, r: a.r, dr: b.r - a.r });
  }
  tiles.set(key, (found = out.length ? out : null));
  return found;
}

/** The pixel at (wx, wy), whose untrodden colour is `under`, as the paths leave it. */
export function trailPix(segs: readonly TrailSegment[], tex: GroundTexture, under: C3, wx: number, wy: number): C3 {
  // the line wanders a little finer than its waypoints do
  const x = wx + (noise(wx, wy, 9, 9, 401) - 0.5) * 2 * WARP, y = wy + (noise(wx, wy, 9, 9, 402) - 0.5) * 2 * WARP;
  /** Distance outside the bare half width (negative inside), to the nearest segment. */
  let out = Infinity;
  for (const s of segs) {
    const len = s.dx * s.dx + s.dy * s.dy;
    const k = len > 0 ? clamp(((x - s.x) * s.dx + (y - s.y) * s.dy) / len, 0, 1) : 0;
    out = Math.min(out, Math.hypot(x - s.x - s.dx * k, y - s.y - s.dy * k) - (s.r + s.dr * k));
  }
  const wear = clamp((FRINGE - out) / (FRINGE + CORE), 0, 1);
  if (wear <= 0) return under;
  // clumps a few px across, broken into upright slivers: the shape grass thins out in
  const clump = noise(wx, wy, 4, 3, 403) * 0.6 + hash2(wx, (wy + Math.floor(hash2(wx, 0, 404) * 3)) >> 2, 405) * 0.4;
  const w = wear + (clump - 0.5) * 0.9;
  if (w < 0.28) return mix(under, [58, 56, 34], wear * 0.3); // bruised: still growing, duller
  const n = (hash2(wx, wy, 7) - 0.5) * 12, patch = noise(wx, wy, 23, 23, 406);
  const soil = tex(FS.DIRT, wx, wy, n, patch);
  if (w < 0.62) return mix(under, soil, 0.65); // scuffed: soil showing through
  // trodden: packed earth, palest down the middle where every foot falls
  const packed = mix(soil, tex(FS.EARTH, wx, wy, n, patch), clamp((wear - 0.55) * 2.2, 0, 1));
  const pale = clamp((-out - 1) / 5, 0, 1) * 7 * noise(wx, wy, 15, 15, 407);
  return [packed[0] + pale, packed[1] + pale * 0.9, packed[2] + pale * 0.6];
}
