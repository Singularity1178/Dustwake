// Still and slow water: the marsh, and the brook. A pool is not its tiles: the shore is a smooth line that wanders
// through them, with an earth bank standing over the water on its north side, mud and drowned grass in the shallows,
// and the depth coming on slowly. art/tiles.ts calls in here for water tiles, and for the open ground beside them.
// Presentation only (what can be walked on is still the tile), and a pure function of the map and the pixel's place,
// so a chunked bake gives the same pixels as a whole one.
import { TS, T, FS, isGroundFS } from "../content/tiles";
import { clamp, hash2 } from "../util";

type C3 = [number, number, number];
interface WaterMap { w: number; h: number; grid: Uint8Array; style: Uint8Array }
type GroundTexture = (style: number, wx: number, wy: number, n: number, patch: number) => C3;

const mix = (a: C3, b: C3, k: number): C3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function noise(x: number, y: number, kx: number, ky: number, s: number): number {
  const fx = x / kx, fy = y / ky, x0 = Math.floor(fx), y0 = Math.floor(fy);
  let u = fx - x0, v = fy - y0;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** Water, or boards laid over it (the water goes on underneath). Past the edge of the map a brook runs on. */
function wet(m: WaterMap, tx: number, ty: number): number {
  tx = clamp(tx, 0, m.w - 1); ty = clamp(ty, 0, m.h - 1);
  const i = ty * m.w + tx, t = m.grid[i];
  return t === T.WATER || (t === T.FLOOR && m.style[i] === FS.WOOD) ? 1 : 0;
}
/** 0 on land to 1 in open water, a half on the line between them; smooth across tiles, and warped so no shore is straight. */
function level(m: WaterMap, x: number, y: number): number {
  const wx = x + (noise(x, y, 12, 12, 601) - 0.5) * 7 + (noise(x, y, 5, 5, 602) - 0.5) * 3, wy = y + (noise(x, y, 12, 12, 603) - 0.5) * 7 + (noise(x, y, 5, 5, 604) - 0.5) * 3;
  const gx = (wx - TS / 2) / TS, gy = (wy - TS / 2) / TS, x0 = Math.floor(gx), y0 = Math.floor(gy), u = gx - x0, v = gy - y0;
  return (wet(m, x0, y0) * (1 - u) + wet(m, x0 + 1, y0) * u) * (1 - v) + (wet(m, x0, y0 + 1) * (1 - u) + wet(m, x0 + 1, y0 + 1) * u) * v;
}
/** How far from any land, coarsely: 0 near the shore to 1 two tiles out. */
function depth(m: WaterMap, x: number, y: number): number {
  let n = 0;
  for (const [i, j] of [[0, 0], [22, 0], [-22, 0], [0, 20], [0, -20], [14, 14], [-14, 14], [14, -14], [-14, -14]]) n += level(m, x + i, y + j);
  return clamp((n / 9 - 0.62) / 0.38, 0, 1);
}

const SHALLOW: C3 = [62, 84, 72], MID: C3 = [36, 68, 72], DEEP: C3 = [20, 46, 56], MURK: C3 = [58, 60, 44];

/** Nothing but water within three tiles, which is as far as `depth` ever looks: so level and depth are both 1 all over the tile.
 * The answer is kept only along one row of pixels, so a bake after the ground has changed never reads the last one's. */
let openM: WaterMap | null = null, openX = -1, openWy = -1, openIs = false;
function isOpen(m: WaterMap, wx: number, wy: number): boolean {
  const tx = Math.floor(wx / TS), ty = Math.floor(wy / TS);
  if (m === openM && tx === openX && wy === openWy) return openIs;
  openM = m; openX = tx; openWy = wy; openIs = false;
  for (let y = ty - 3; y <= ty + 3; y++) for (let x = tx - 3; x <= tx + 3; x++) if (!wet(m, x, y)) return false;
  return (openIs = true);
}

function surface(m: WaterMap, wx: number, wy: number, s: number, d = depth(m, wx, wy)): C3 {
  const k = clamp((s - 0.5) * 2.4, 0, 1);
  let c = mix(mix(MURK, SHALLOW, k), mix(MID, DEEP, d), clamp(k * 0.6 + d * 0.7, 0, 1));
  // long flat bands of sky, and the short bright strokes where the air touches it
  const band = noise(wx + wy * 0.3, wy, 34, 7, 605) - 0.5, drift = Math.round(3 * Math.sin(wx / 17 + wy / 7));
  c = [c[0] + band * 12, c[1] + band * 16, c[2] + band * 16];
  const dash = hash2((wx + drift + Math.floor(hash2(wy, 1, 606) * 40)) >> 3, wy, 607);
  if (dash > 0.972) c = [c[0] + 34, c[1] + 40, c[2] + 40]; else if (dash > 0.93) c = [c[0] + 13, c[1] + 16, c[2] + 16]; else if (dash < 0.05) c = [c[0] * 0.86, c[1] * 0.86, c[2] * 0.88];
  // duckweed, gathered where nothing disturbs it
  const weed = noise(wx, wy, 15, 9, 608) + (1 - d) * 0.16;
  if (s > 0.56 && weed > 0.82) { const h = hash2(wx, wy, 609); if (h < (weed - 0.8) * 4.2) return h < 0.12 ? [122, 142, 72] : [78, 104, 50]; }
  return c;
}

/** One pixel of a water tile. `tex` is the natural ground texture (art/tiles.ts), for what of the tile is still bank. */
export function waterPix(m: WaterMap, tex: GroundTexture, wx: number, wy: number): C3 {
  // the open sea, and the middle of a wide river: working out how far the shore is, pixel by pixel, is most of the cost
  if (isOpen(m, wx, wy)) return surface(m, wx, wy, 1, 1);
  const s = level(m, wx, wy), n = (hash2(wx, wy, 7) - 0.5) * 12;
  if (s < 0.5) {
    // still the bank: wet mud, with grass holding on to the higher part of it
    const g = s < 0.42 && noise(wx, wy, 4, 3, 610) > 0.44 + (s - 0.3) * 2 ? tex(FS.GRASS, wx, wy, n, 0.3) : tex(FS.MUD, wx, wy, n, 0.4);
    return s > 0.45 ? [g[0] * 0.72, g[1] * 0.72, g[2] * 0.72] : g;
  }
  // under a north shore the bank stands up out of the water: turf's lip, a face of dark earth and roots, its reflection
  if (s < 0.98) for (let k = 1; k <= 8; k++) {
    if (level(m, wx, wy - k) >= 0.5) continue;
    if (k <= 4) { const f = [1.12, 0.86, 0.66, 0.5][k - 1] * (0.86 + hash2(wx, (wy + (wx & 1)) >> 1, 611) * 0.3), root = hash2(wx, 3, 612) < 0.1; return root ? [118 * f, 92 * f, 62 * f] : [84 * f, 66 * f, 47 * f]; }
    const c = surface(m, wx, wy, s), f = 0.5 + (k - 4) * 0.1; return [c[0] * f, c[1] * f, c[2] * f];
  }
  // the water's edge everywhere else: a broken pale line, then the drowned mud
  if (s < 0.545) return hash2(wx >> 1, wy >> 1, 613) < 0.62 ? [96, 114, 96] : [54, 62, 48];
  return surface(m, wx, wy, s);
}

/** Does this open tile stand beside water? (Then its pixels go through shorePix.) */
export function byWater(m: WaterMap, tx: number, ty: number): boolean {
  if (!isGroundFS(m.style[ty * m.w + tx])) return false;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const x = tx + i, y = ty + j;
    if (x >= 0 && y >= 0 && x < m.w && y < m.h && m.grid[y * m.w + x] === T.WATER) return true;
  }
  return false;
}
/** Ground beside water: trodden to mud toward the edge, and a film of water over it where the shore line runs through the tile. */
export function shorePix(m: WaterMap, tex: GroundTexture, c: C3, wx: number, wy: number): C3 {
  const s = level(m, wx, wy);
  if (s < 0.24) return c;
  const mud = tex(FS.MUD, wx, wy, (hash2(wx, wy, 7) - 0.5) * 12, 0.4), k = clamp((s - 0.24) / 0.22, 0, 1);
  if (s > 0.5) return mix(mud, [70, 88, 76], hash2(wx >> 2, wy, 614) < 0.2 ? 0.75 : 0.42);
  return noise(wx, wy, 4, 3, 615) < k * 1.1 ? (s > 0.43 ? [mud[0] * 0.78, mud[1] * 0.78, mud[2] * 0.78] : mud) : c;
}
