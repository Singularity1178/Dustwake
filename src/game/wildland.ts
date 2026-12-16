// The country round the strip: four bands of open land (north, south, west, east) set down on every side of the
// ground the game began with, and the opening of the strip's own closing thicket where it now meets them. Pure,
// deterministic builders (no DOM): fixed seeds, stable prop ids.
//
// Why. The surface was a strip 72 tiles high, closed north and south by thicket, with the ruins' wood closing its east
// end. Anything new (a farm, a village, a quarry) had no room. The strip stays exactly as it was (it is composed and
// worn on its own: overworld.ts: `buildStrip`) and is set into a larger land. Here is that land.
//
//   - ONE land rule (`countryAt`) for the whole of it, in overworld tiles, so the bands and the opened rim agree and
//     there is no seam where one band ends: meadow, woods, rock and hollows by noise, leaning east to the great wood,
//     west to open downs and south to wet ground (the Sel valley). Nothing here is lore: it is where the atlas puts
//     the East Wood, the Wold Downs and the Sel (docs/world/aligarch-region.md).
import { TS, T, FS } from "./content/tiles";
import { propDef } from "./content/props";
import { CROSS_LANE, WEST_ROAD } from "./content/geography";
import { VILLAGES, villageRoad } from "./content/villages";
import { COUNTRY_H, COUNTRY_ORIGIN, COUNTRY_PAD, COUNTRY_W, SITE_AT, STRIP_H, STRIP_ORIGIN, STRIP_W, type SiteId } from "./content/places";
import { hash2, mulberry } from "./core/rng";
import { dress, verge } from "./roadKit";
import { areaKit } from "./town";
import { fbm, vnoise } from "./surface";
import type { AreaData, DecalDef, PropDef } from "./map";

const SEED = 9533;

// Everything that decides what grows where, and every id, is worked in the COUNTRY's own frame: its (0, 0) is the
// north-west corner of the country (the corner of the overworld as it was before there was far ground round it, v36).
// So the country is the same, prop for prop, wherever the far ground puts it, and saved prop ids stay true.
const STRIP36 = { x: COUNTRY_PAD.w, y: COUNTRY_PAD.n };
const SITE36 = (z: SiteId) => ({ x: SITE_AT[z].x - COUNTRY_ORIGIN.x, y: SITE_AT[z].y - COUNTRY_ORIGIN.y });

export type Land = "meadow" | "woods" | "rocky" | "hollow";
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** What grows at an overworld tile of the new country (and of the strip's opened rim). */
export function countryAt(gx: number, gy: number): { land: Land; style: number } {
  const east = clamp01((gx - SITE36("oldroad").x) / 120), west = clamp01((SITE36("westwake").x + 48 - gx) / 90);
  const south = clamp01((gy - (STRIP36.y + STRIP_H - 20)) / 76);
  const wood = fbm(gx, gy, 301) + 0.12 * east - 0.09 * west - 0.04 * south;
  const wet = fbm(gx, gy, 302) + 0.07 * south;
  const rock = fbm(gx, gy, 303) + 0.05 * west;
  const pn = vnoise(gx, gy, 4, 306);
  if (wet > 0.6) return { land: "hollow", style: wet > 0.67 ? FS.MUD : pn > 0.3 ? FS.MOSS : FS.GRASS };
  if (wood > 0.55) return { land: "woods", style: wet > 0.5 && pn > 0.58 ? FS.MOSS : pn < 0.12 ? FS.GRASS : FS.LEAF };
  if (rock > 0.58) return { land: "rocky", style: pn > 0.58 ? FS.EARTH : pn > 0.36 ? FS.DIRT : FS.GRASS };
  return { land: "meadow", style: vnoise(gx, gy, 5, 307) > 0.78 ? FS.DIRT : pn > 0.84 ? FS.MOSS : FS.GRASS };
}

// ---- the roads that run on
const ROAD_ROWS = { y0: STRIP36.y + WEST_ROAD.surface.y0, y1: STRIP36.y + WEST_ROAD.surface.y1 };
const THRONE_COLS = { x0: SITE36("throneroad").x + CROSS_LANE.x0, x1: SITE36("throneroad").x + CROSS_LANE.x1 };
/** Paving at a tile (country frame) in the new country: the Throne Road north and south of the strip, the West Road west of it. */
export const isCountryLane = (gx: number, gy: number) =>
  (gx >= THRONE_COLS.x0 && gx <= THRONE_COLS.x1 && (gy < STRIP36.y || gy >= STRIP36.y + STRIP_H)) ||
  (gy >= ROAD_ROWS.y0 && gy <= ROAD_ROWS.y1 && gx < STRIP36.x);
/** Within `m` tiles of either road's line, wherever it is (the strip's own road is its own business). */
const nearRoad = (gx: number, gy: number, m: number) =>
  (gx >= THRONE_COLS.x0 - m && gx <= THRONE_COLS.x1 + m) || (gy >= ROAD_ROWS.y0 - m && gy <= ROAD_ROWS.y1 + m && gx < STRIP36.x + m);

// ---- the thicket that closes the map
const edgeDist = (gx: number, gy: number) => Math.min(gx, gy, COUNTRY_W - 1 - gx, COUNTRY_H - 1 - gy);
/** How deep the closing thicket reaches in from the edge of the map at tile (gx, gy). */
export const rimDepth = (gx: number, gy: number) => 2 + Math.floor(fbm(gx, gy, 320) * 6 - 0.5);

// ---- planting
interface Ground {
  W: number; H: number;
  /** The overworld tile of this ground's (0, 0). */
  ox: number; oy: number;
  grid: Uint8Array;
  props: PropDef[]; decals: DecalDef[];
  /** Standing places people use: nothing blocking is planted within three tiles of one. */
  spots?: readonly { x: number; y: number }[];
}

const footprint = (kind: string, px: number, py: number) => {
  const b = propDef(kind).box;
  if (!b) return null;
  return { x0: Math.floor((px - b[0] / 2) / TS), x1: Math.floor((px + b[0] / 2 - 0.01) / TS), y0: Math.floor((py - b[1]) / TS), y1: Math.floor((py - 0.01) / TS) };
};

/**
 * Plants the tiles listed (indices into the ground), each by its land, and lays decals on them: the same rules the
 * wood gap grows by (woodGap.ts), so the new country reads as the old. Tiles are visited in a shuffled order so
 * nothing grows on a lattice. Blocking things keep a free ring of floor round them (no pocket can form) and stay two
 * tiles off the paving.
 */
function plant(g: Ground, tiles: number[], land: (i: number) => Land, rng: () => number, idPrefix: string, keep: (gx: number, gy: number) => boolean) {
  const { W, H, grid } = g, n = W * H, I = (x: number, y: number) => y * W + x;
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const open = new Uint8Array(n);
  for (const i of tiles) open[i] = 1;
  const occ = new Uint8Array(n), deco = new Uint8Array(n);
  for (const p of g.props) {
    const f = footprint(p.kind, p.x, p.y);
    if (f) for (let y = f.y0; y <= f.y1; y++) for (let x = f.x0; x <= f.x1; x++) if (inb(x, y)) occ[I(x, y)] = 1;
  }
  const spots = g.spots ?? [];
  const tryPlace = (kind: string, tx: number, ty: number, v: number, jitter = 4) => {
    const px = tx * TS + 8 + Math.round((hash2(tx + g.ox, ty + g.oy, SEED + 1) - 0.5) * 2 * jitter);
    const py = ty * TS + 16 - Math.round(hash2(tx + g.ox, ty + g.oy, SEED + 2) * jitter * 0.6);
    const cx = Math.floor(px / TS), cy = Math.floor((py - 1) / TS);
    if (!inb(cx, cy) || !open[I(cx, cy)] || !keep(cx + g.ox, cy + g.oy)) return;
    const f = footprint(kind, px, py);
    if (!f) { if (deco[I(cx, cy)] || occ[I(cx, cy)]) return; }
    else {
      for (let y = f.y0 - 1; y <= f.y1 + 1; y++) for (let x = f.x0 - 1; x <= f.x1 + 1; x++) {
        if (!inb(x, y) || grid[I(x, y)] !== T.FLOOR || occ[I(x, y)] || nearRoad(x + g.ox, y + g.oy, 2) || !keep(x + g.ox, y + g.oy)) return;
        if (x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 && (!open[I(x, y)] || deco[I(x, y)])) return;
      }
      if (spots.some((s) => Math.hypot(s.x - px, s.y - py) < 3 * TS)) return;
    }
    g.props.push({ id: `${idPrefix}${kind}@${tx + g.ox},${ty + g.oy}`, kind, x: px, y: py, v });
    if (f) { for (let y = f.y0; y <= f.y1; y++) for (let x = f.x0; x <= f.x1; x++) occ[I(x, y)] = 1; }
    else deco[I(cx, cy)] = 1;
  };
  const order = tiles.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = order[i]; order[i] = order[j]; order[j] = t; }
  for (const i of order) {
    const x = i % W, y = (i / W) | 0;
    const r = rng(), clump = vnoise(x + g.ox, y + g.oy, 4, SEED + 3);
    let c = 0;
    const pick = (p: number) => { c += p; return r < c; };
    switch (land(i)) {
      case "woods":
        if (pick(0.12 + 0.45 * clump)) tryPlace("tree", x, y, (rng() * 3) | 0);
        else if (pick(0.07)) tryPlace("bush", x, y, (rng() * 4) | 0);
        else if (pick(0.035)) tryPlace("sapling", x, y, (rng() * 2) | 0);
        else if (pick(0.02)) tryPlace("log", x, y, (rng() * 3) | 0, 3);
        else if (pick(0.012)) tryPlace("stump", x, y, (rng() * 2) | 0);
        else if (pick(0.24)) tryPlace("fern", x, y, (rng() * 3) | 0, 5);
        break;
      case "hollow":
        if (pick(0.22)) tryPlace("fern", x, y, (rng() * 3) | 0, 5);
        else if (pick(0.1)) tryPlace("tallgrass", x, y, (rng() * 2) | 0, 5);
        else if (pick(0.05 * (0.5 + clump))) tryPlace("tree", x, y, 2);
        else if (pick(0.05)) tryPlace("bush", x, y, 2 + ((rng() * 2) | 0));
        break;
      case "rocky":
        if (pick(0.03)) tryPlace("rock", x, y, (rng() * 2) | 0);
        else if (pick(0.012)) tryPlace("boulder", x, y, (rng() * 3) | 0);
        else if (pick(0.03)) tryPlace("tree", x, y, (rng() * 3) | 0);
        else if (pick(0.035)) tryPlace("bush", x, y, (rng() * 4) | 0);
        else if (pick(0.04)) tryPlace("tallgrass", x, y, (rng() * 3) | 0, 5);
        break;
      default: // meadow
        if (pick(0.035 * clump)) tryPlace("tree", x, y, (rng() * 3) | 0);
        else if (pick(0.035 * (0.4 + clump))) tryPlace("bush", x, y, (rng() * 4) | 0);
        else if (pick(0.012)) tryPlace("sapling", x, y, (rng() * 2) | 0);
        else if (pick(0.01)) tryPlace("rock", x, y, (rng() * 4) | 0);
        else if (pick(0.05 * (0.5 + clump))) tryPlace("tallgrass", x, y, (rng() * 3) | 0, 5);
    }
  }
}

/** Shade and roots under the trees planted from `first` on, and cover on the ground of the tiles listed (by their style). */
function dressLand(g: Ground, first: number, tiles: number[], style: Uint8Array, rng: () => number) {
  const { W } = g;
  const D = (kind: string, x: number, y: number, v = 0, w?: number, h?: number) => { g.decals.push({ kind, x: Math.round(x), y: Math.round(y), v, w, h }); };
  const jit = (s: number) => (rng() - 0.5) * s;
  for (const p of g.props.slice(first)) if (p.kind === "tree") {
    if (hash2(p.x, p.y, SEED + 4) < 0.65) D("shade", p.x + 6 + jit(6), p.y - 12 + jit(4), 0, 44 + rng() * 14);
    if (rng() < 0.6) D("roots", p.x - 4 + jit(4), p.y - 4, 0);
  }
  for (const i of tiles) {
    const x = i % W, y = (i / W) | 0, bx = x * TS, by = y * TS, r = rng(), s = style[i];
    if (s === FS.LEAF) { if (r < 0.39) D("leaves", bx + 8 + jit(6), by + 8 + jit(6), 0); else if (r < 0.44) D("mosspatch", bx + 8, by + 8, 0, 10 + rng() * 10); }
    else if (s === FS.MOSS) { if (r < 0.12) D("mosspatch", bx + 8 + jit(8), by + 8 + jit(8), (rng() * 2) | 0, 10 + rng() * 14); else if (r < 0.22) D("tuft", bx + 3 + rng() * 10, by + 6 + rng() * 9, 0); }
    else if (s === FS.MUD) { if (r < 0.06) D("puddle", bx + jit(6), by + 4 + jit(4), (rng() * 2) | 0, 14 + rng() * 14, 6 + rng() * 4); else if (r < 0.14) D("weeds", bx + 8 + jit(8), by + 12, 0); }
    else if (s === FS.EARTH || s === FS.DIRT) { if (r < 0.07) D("pebbles", bx + 8 + jit(6), by + 8 + jit(6), 0); else if (r < 0.14) D("tuft", bx + 3 + rng() * 10, by + 6 + rng() * 9, 0); }
    else if (vnoise(x + g.ox, y + g.oy, 5, SEED + 5) > 0.62 && r < 0.16) D("wildflowers", bx + 8 + jit(8), by + 8 + jit(8), (vnoise(x + g.ox, y + g.oy, 9, SEED + 6) * 4) | 0);
    else if (r < 0.3) D("tuft", bx + 3 + rng() * 10, by + 6 + rng() * 9, 0);
    else if (r < 0.34) D("flowers", bx + 8, by + 8, (rng() * 4) | 0);
  }
}

// ---- the four bands
const BAND_SIZE: Record<"northland" | "southland" | "westland" | "eastland", { w: number; h: number }> = {
  northland: { w: COUNTRY_W, h: COUNTRY_PAD.n },
  southland: { w: COUNTRY_W, h: COUNTRY_PAD.s },
  westland: { w: COUNTRY_PAD.w, h: STRIP_H },
  eastland: { w: COUNTRY_PAD.e, h: STRIP_H },
};
export const bandSize = (zone: keyof typeof BAND_SIZE) => BAND_SIZE[zone];

/** One band of country (a site of the overworld, authored in its own tiles like any other). */
export function buildBand(zone: Extract<SiteId, keyof typeof BAND_SIZE>): AreaData {
  const { w: W, h: H } = BAND_SIZE[zone], o = SITE36(zone), k = areaKit(W, H), rng = mulberry(SEED + 17 * (1 + Object.keys(BAND_SIZE).indexOf(zone)));
  const { grid, style } = k;
  const I = (x: number, y: number) => y * W + x;
  const lane = (x: number, y: number) => isCountryLane(x + o.x, y + o.y);

  grid.fill(T.FLOOR);
  const land: Land[] = [], tiles: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = x + o.x, gy = y + o.y, i = I(x, y);
    if (lane(x, y)) { style[i] = FS.ROAD; continue; }
    const c = countryAt(gx, gy);
    style[i] = c.style; land[i] = c.land;
    // closed by thicket all the way round the map, but not across a road leaving it
    if (edgeDist(gx, gy) < rimDepth(gx, gy) && !nearRoad(gx, gy, 1)) { grid[i] = T.THICKET; continue; }
    tiles.push(i);
  }
  verge(style, grid, W, H, lane, SEED + 20);

  plant({ W, H, ox: o.x, oy: o.y, grid, props: k.props, decals: k.decals }, tiles, (i) => land[i], rng, "", () => true);
  dressLand({ W, H, ox: o.x, oy: o.y, grid, props: k.props, decals: k.decals }, 0, tiles, style, rng);
  dress(k, W, H, lane, SEED + 50);
  for (let row = 0; row < H; row++) for (let col = 0; col < W; col++) {
    const index = I(col, row), east = col + o.x, south = row + o.y;
    if (grid[index] === T.THICKET && ((south < 8 && east >= 9 && east < 344) || (south >= COUNTRY_H - 8 && east >= 32 && east < 216))) grid[index] = T.FLOOR;
    if (east < 6 && nearRoad(east, south, 1)) grid[index] = T.THICKET;
  }

  return {
    id: zone, w: W, h: H, grid, plan: grid.slice(), style, tvar: k.tvar, rooms: [], props: k.props, decals: k.decals, lights: [], loose: [],
    start: { x: (W >> 1) * TS + 8, y: (H >> 1) * TS + 12 }, exits: [], drips: [], outdoor: true, ambient: [0.32, 0.31, 0.42], portals: [], spots: [],
  };
}

// ---- the strip's own thicket, opened
/** How far in from the strip's north, south and east edges its closing thicket can reach (the deepest rim is 8). */
const RIM_REACH = 10;

/**
 * The thicket that closed the strip on its north, south and east edges (the old road's and the ruins' rims) is open
 * country now that there is land beyond it: the thicket joined to those edges, within `RIM_REACH` tiles of them,
 * becomes ground by the same rule as the bands and is planted the same way. Interior thicket (the wood's ragged
 * edges, the ruins' own walls of it) is not touched. Runs on the composed overworld, in place; returns it.
 */
export function openEdges(d: AreaData): AreaData {
  const W = d.w, H = d.h, n = W * H, I = (x: number, y: number) => y * W + x;
  const sx0 = STRIP_ORIGIN.x, sy0 = STRIP_ORIGIN.y, sx1 = sx0 + STRIP_W, sy1 = sy0 + STRIP_H;
  const inStrip = (x: number, y: number) => x >= sx0 && x < sx1 && y >= sy0 && y < sy1;
  const reach = (x: number, y: number) => Math.min(y - sy0, sy1 - 1 - y, sx1 - 1 - x) <= RIM_REACH;
  const open = new Uint8Array(n), q: number[] = [];
  const seed = (x: number, y: number) => { const i = I(x, y); if (d.grid[i] === T.THICKET && !open[i]) { open[i] = 1; q.push(i); } };
  for (let x = sx0; x < sx1; x++) { seed(x, sy0); seed(x, sy1 - 1); }
  for (let y = sy0; y < sy1; y++) seed(sx1 - 1, y);
  while (q.length) {
    const c = q.pop()!, x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (inStrip(nx, ny) && reach(nx, ny)) seed(nx, ny);
    }
  }
  const tiles: number[] = [], land = new Map<number, Land>();
  for (let y = sy0; y < sy1; y++) for (let x = sx0; x < sx1; x++) {
    const i = I(x, y);
    if (!open[i]) continue;
    const c = countryAt(x - COUNTRY_ORIGIN.x, y - COUNTRY_ORIGIN.y);
    d.grid[i] = T.FLOOR; d.plan[i] = T.FLOOR; d.style[i] = c.style; land.set(i, c.land);
    tiles.push(i);
  }
  const g: Ground = { W, H, ox: -COUNTRY_ORIGIN.x, oy: -COUNTRY_ORIGIN.y, grid: d.grid, props: d.props, decals: d.decals, spots: d.spots };
  const rng = mulberry(SEED + 3), first = d.props.length;
  plant(g, tiles, (i) => land.get(i)!, rng, "rim.", () => true);
  dressLand(g, first, tiles, d.style, rng);
  return d;
}

function hinterland(north: boolean) {
  const width = COUNTRY_W, height = 134, top = north ? -height : COUNTRY_H;
  const kit = areaKit(width, height), rng = mulberry(north ? 3381 : 3382);
  const land: Land[] = [], tiles: number[] = [];
  const lane = (col: number, row: number) => isCountryLane(col, row + top);
  kit.grid.fill(T.THICKET);
  for (let col = 0; col < width; col++) {
    const reach = north ? Math.max(40, 132 - Math.max(0, col - 78) * 0.88, 94 - Math.max(0, 267 - col) * 0.54)
      : Math.min(133, 133 - Math.max(0, col - 135) * 1.32);
    for (let row = 0; row < height; row++) {
      const south = row + top, index = row * width + col, depth = north ? -south : row + 1;
      const edge = north ? Math.min(col, 351 - col) : Math.min(col - 24, 224 - col);
      if (Math.min(reach - depth, edge) < rimDepth(col, south)) continue;
      if (VILLAGES.some((village) => {
        const origin = SITE36(village.id);
        return col >= origin.x && col < origin.x + village.width && south >= origin.y && south < origin.y + village.height;
      })) continue;
      const ground = countryAt(col, south);
      kit.set(col, row, T.FLOOR, lane(col, row) ? FS.ROAD : ground.style);
      if (!north && col < 169 && col > 60) {
        const brook = 197 + Math.round(2 * Math.sin((col - 124) / 7) + (vnoise(col, 1, 7, 247) - 0.5) * 3);
        const distance = Math.abs(south - brook) + Math.max(0, Math.abs(col - 115) - 48);
        if (distance < 3) { kit.set(col, row, T.WATER, FS.MUD); continue; }
        if (distance < 6) {
          kit.style[index] = FS.MUD;
          if (rng() < 0.42) kit.Pt("bulrush", col, row, { v: col % 3 });
          continue;
        }
      }
      if (lane(col, row)) continue;
      tiles.push(index); land[index] = ground.land;
    }
  }
  verge(kit.style, kit.grid, width, height, lane, SEED + 21);
  const ground = { ...kit, W: width, H: height, ox: 0, oy: top };
  plant(ground, tiles, (index) => land[index], rng, "", () => true);
  dressLand(ground, 0, tiles, kit.style, rng);
  dress(kit, width, height, lane, SEED + 51);
  if (!north) {
    kit.rect(123, 191 - top, 3, 13, T.FLOOR, FS.WOOD);
    kit.D("planks", 123 * TS, (191 - top) * TS, 0, 3 * TS, 13 * TS);
  }
  return { kit, width, height, top };
}

const outskirts = new Map<boolean, ReturnType<typeof hinterland>>();

export function finishLand(area: AreaData): AreaData {
  openEdges(area);
  const { x: west, y: north } = COUNTRY_ORIGIN;
  for (const upper of [true, false]) {
    if (!outskirts.has(upper)) outskirts.set(upper, hinterland(upper));
    const { kit, width, height, top } = outskirts.get(upper)!;
    const name = upper ? "THE HIGH WOLDS" : "WESTWAKE BROOK";
    area.zones!.push({
      id: upper ? "highwolds" : "brook", kind: "wild", name, label: name, wake: "bubble",
      x: west, y: north + top, w: width, h: height, ox: west * TS, oy: (north + top) * TS,
      anchor: { x: (west + THRONE_COLS.x0 + 1) * TS + 8, y: (north + (upper ? -12 : COUNTRY_H + 12)) * TS + 11 },
    });
    for (let row = 0; row < height; row++) {
      const start = (row + north + top) * area.w + west;
      for (let col = 0; col < width; col++) {
        const index = row * width + col;
        if (kit.grid[index] === T.THICKET) continue;
        area.grid[start + col] = area.plan[start + col] = kit.grid[index];
        area.style[start + col] = kit.style[index];
      }
    }
    for (const prop of kit.props) area.props.push({ ...prop, id: `wolds/${prop.id}`, x: prop.x + west * TS, y: prop.y + (north + top) * TS });
    for (const decal of kit.decals) area.decals.push({ ...decal, x: decal.x + west * TS, y: decal.y + (north + top) * TS });
  }
  const clear = new Set<number>();
  const reserve = (east: number, south: number, radius: number) => {
    for (let row = -radius; row <= radius; row++) for (let col = -radius; col <= radius; col++) {
      clear.add((Math.round(south) + row) * area.w + Math.round(east) + col);
    }
  };
  const landmarks: PropDef[] = [];
  const wayside = (kind: string, east: number, south: number, variant = 0) => {
    reserve(east, south, 1);
    landmarks.push({ id: `way/${kind}@${east},${south}`, kind, x: (west + east) * TS + 8, y: (north + south) * TS + 15, v: variant });
  };
  for (const village of VILLAGES) {
    const points = villageRoad(village);
    area.trails!.push({ pts: points.map(([east, south], index) => ({ x: (west + east) * TS + 8, y: (north + south) * TS + 9, r: 16 + index % 4 })) });
    for (let index = 1; index < points.length; index++) {
      const [east, south] = points[index - 1], [endX, endY] = points[index];
      const count = Math.ceil(Math.hypot(endX - east, endY - south));
      for (let step = 0; step <= count; step++) reserve(east + (endX - east) * step / count, south + (endY - south) * step / count, 2);
    }
    for (const [east, south] of village.signs) wayside(`way_${village.id}`, east, south, VILLAGES.indexOf(village));
  }
  wayside("wool_rest", 41, -16); wayside("seatlog", 42, -13); wayside("haybale", 39, -15); wayside("trough", 43, -16);
  wayside("honey_cart", 227, 6); wayside("scuttle", 225, 7); wayside("timberstack", 225, 4); wayside("stump", 229, 3);
  wayside("fen_stack", 149, 168); wayside("reedshock", 150, 167); wayside("reedshock", 151, 168); wayside("eelpot", 148, 169);
  const onRoad = (east: number, south: number) => clear.has((Math.floor((south - 1) / TS) - north) * area.w + Math.floor(east / TS) - west);
  area.props = area.props.filter((prop) => !onRoad(prop.x, prop.y) || !/^(northland|southland|westland|wolds)\//.test(prop.id));
  area.decals = area.decals.filter((decal) => !onRoad(decal.x, decal.y) || !["shade", "roots", "wildflowers", "puddle", "tuft", "flowers"].includes(decal.kind));
  area.props.push(...landmarks);
  for (const col of [122, 126]) for (const south of [191, 195, 199, 203]) {
    area.props.push({ id: `brook/pile@${col},${south}`, kind: "mooring", x: (west + col) * TS + (col === 122 ? 14 : 2), y: (north + south) * TS + 12, v: 0 });
  }
  return area;
}
