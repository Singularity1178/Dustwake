// Pathfinding and walking for bodies under orders, built for an area far larger
// than a screen. Pure sim. Three layers, each cached per area and body size:
//
//   1. Cells. A tile is standable if the body fits with its feet at the tile's
//      centre; two neighbours connect if the body stays free along the step
//      between them (the rule of sim/reach.ts and of locomotion). Evaluated
//      lazily and kept per *sector* (SECTOR x SECTOR tiles): a layout change
//      (a tree felled, a wall built) bumps only the sectors it can affect
//      (world/area.ts: sectorRev), and only those are thrown away. Felling a
//      tree in Westwake costs nothing at the ruins. A sector nobody has walked
//      near takes no memory at all, and one that is all open ground or all
//      solid is known for what it is at a glance.
//
//   2. Regions. Within a sector, the connected groups of standable cells. Two
//      regions of neighbouring sectors are linked where a step crosses the
//      border. The region graph is the coarse map of the area: a search over
//      it (A*, a few hundred nodes for a trip across the overworld) says at
//      once whether somewhere can be reached at all, and through which
//      regions: the corridor.
//
//   3. Tiles. A* over cells, confined to the corridor and the regions with a
//      road in them beside it, so the fine search never floods the map. A step
//      costs what its ground costs (sim/terrain.ts), so the way found keeps to
//      paving and paths where that is not much farther. The corridor leans the
//      same way, and less: a region with a road through it counts for a little
//      less than one without. A long trip is planned in legs: the tile path is
//      made for the next LEG regions only and the walker plans again when it
//      gets there, so setting out for somewhere a thousand tiles away costs
//      the same as crossing a street, and a route adapts as the land changes.
//
// Dynamic bodies are never baked in: they are checked while planning (a path
// goes round a body standing in the way) and at every swept movement step.
//
// Far from the player (sim/lod.ts: isAbstract) a walker follows its planned path
// without testing other bodies at all. The path itself is still a real one over
// real ground, so wherever it is when the player comes near, it is standing
// somewhere it could have walked to.
import { actorDef } from "../content/actors";
import { TS, isSolidT } from "../content/tiles";
import { SECTOR, type Area } from "../world/area";
import { areaOf, type Actor, type World } from "../world/world";
import type { Destination, Point } from "../world/jobs";
import { actorBoxes, propBlocks } from "./collision";
import { cellFeet, type Box } from "./reach";
import { actorSpeed } from "./actorStats";
import { isAbstract } from "./lod";
import { groundCost, groundSpeed } from "./terrain";
import { GROUND, MIN_COST } from "../content/terrain";

const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
/** Region ids are `sector * RMAX + n`: a sector of 256 cells has at most 128 regions. */
const RMAX = 256;
/** Regions of corridor a single leg's tile path covers. */
export const LEG = 8;
/** What a hop of the corridor counts for into a region with a road through it, and into one without (GROUND.paved). */
const ROAD_HOP = 10, ROUGH_HOP = 12;
/** Cells of paving, lane or worn path that make a region one with a road in it (a path crossing a sector has sixteen). */
const ROAD_CELLS = 8;
const SECTOR_PX = SECTOR * TS;

export interface NavGrid {
  /** The area's layout revision (kept for callers that compare; the grid itself is always current). */
  readonly revision: number;
  readonly size: readonly [number, number];
  /** Is the body free with its feet at (x, y)? Static geometry only (tiles and props). Always live. */
  free: (x: number, y: number) => boolean;
  stand: (k: number) => boolean;
  edges: (k: number) => number;
}

/** A binary min-heap of (key, priority); ties go to the lower key, so searches are deterministic. */
class Heap {
  private ks: number[] = [];
  private ps: number[] = [];
  get size() { return this.ks.length; }
  clear() { this.ks.length = 0; this.ps.length = 0; }
  private less(i: number, j: number) { return this.ps[i] < this.ps[j] || (this.ps[i] === this.ps[j] && this.ks[i] < this.ks[j]); }
  private swap(i: number, j: number) { const k = this.ks[i], p = this.ps[i]; this.ks[i] = this.ks[j]; this.ps[i] = this.ps[j]; this.ks[j] = k; this.ps[j] = p; }
  push(k: number, p: number) {
    let i = this.ks.length;
    this.ks.push(k); this.ps.push(p);
    while (i > 0) { const up = (i - 1) >> 1; if (!this.less(i, up)) break; this.swap(i, up); i = up; }
  }
  pop(): number {
    const top = this.ks[0], last = this.ks.length - 1;
    this.swap(0, last); this.ks.pop(); this.ps.pop();
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < last && this.less(l, m)) m = l;
      if (r < last && this.less(r, m)) m = r;
      if (m === i) break;
      this.swap(i, m); i = m;
    }
    return top;
  }
}

/** Cells of a sector. */
const CELLS = SECTOR * SECTOR;
/**
 * What is known of one sector. A sector has a page only once something has looked at it, so a body's navigation data is
 * the size of the ground it has had to do with, not of the area (the overworld is ten million tiles: kingdom.ts).
 */
class Page {
  /** Can it be stood on (1, 0; -1 not worked out yet), and which of its four steps are open (a mask; -1 likewise). */
  readonly cells = new Int8Array(CELLS).fill(-1);
  readonly links = new Int8Array(CELLS).fill(-1);
  /** Per cell: its region id (valid while the sector's regions are current), -1 for none. */
  readonly region = new Int32Array(CELLS).fill(-1);
  /** Per cell: what a step onto it costs (sim/terrain.ts; 0 not asked yet). The ground never changes, so it is kept. */
  readonly cost = new Uint8Array(CELLS);
  // A* scratch, reused between searches (stamps instead of clearing)
  readonly g = new Int32Array(CELLS); readonly from = new Int32Array(CELLS);
  readonly mark = new Uint32Array(CELLS); readonly done = new Uint32Array(CELLS);
  /** Open ground from side to side, and the ground round it too: every cell can be stood on and every step taken (Grid.sweep). */
  open = false;
}
/** Where a cell lies in its sector's page. */
const inPage = (x: number, y: number) => (y % SECTOR) * SECTOR + x % SECTOR;
/** Sectors to cross beyond which a corridor search leans toward its goal: a way at most a fiftieth longer than the best, for a small part of the looking (open country is nothing but equals). */
const LONG_WAY = 60;
/** Regions a corridor search looks at before it starts asking, from the other end, whether the goal is shut in. */
const DOUBT = 256;

/** The area each grid's `free` answers for, so that `smooth`, which is handed only that, can see the ground. */
const areaBehind = new WeakMap<NavGrid["free"], Area>();

/** A box in px that a search makes for (a point: both corners the same). */
type Aim = readonly [number, number, number, number];

/** Per-area, per-body navigation data. See the file header. */
class Grid implements NavGrid {
  readonly w: number; readonly h: number;
  private pages: (Page | undefined)[];
  /** Per sector: the area's sectorRev + 1 that `cells` / `links` are valid for (0: never filled). */
  private seen: Uint32Array;
  private regSeen: Uint32Array;
  private regCount: Uint16Array;
  private adj = new Map<number, { v: number; list: number[] }>();
  /** Per sector: which of its regions have a road in them, for the sector revision `v`. */
  private roads = new Map<number, { v: number; with: Set<number> }>();
  /** Tiles beyond its own that a step out of a cell can touch, for a body this size. */
  private reach: number;
  private stamp = 0;
  private heap = new Heap();
  /** Instrumentation (tests, the soak report): cells expanded by the last tile search, regions by the last corridor search. */
  readonly stats = { tiles: 0, regions: 0 };

  constructor(readonly area: Area, readonly size: readonly [number, number]) {
    const s = area.sw * area.sh;
    this.w = area.w; this.h = area.h;
    this.pages = new Array(s);
    this.seen = new Uint32Array(s);
    this.regSeen = new Uint32Array(s); this.regCount = new Uint16Array(s);
    this.reach = 1 + Math.ceil(Math.max(size[0] / 2, size[1]) / TS);
    areaBehind.set(this.free, area);
  }

  get revision() { return this.area.layoutRevision; }
  feet(k: number): Point { const x = k % this.w; return cellFeet(x, (k - x) / this.w); }
  private sectorOf(k: number) { const x = k % this.w, y = (k - x) / this.w; return this.sectorAt(x, y); }
  private sectorAt(x: number, y: number) { return Math.floor(y / SECTOR) * this.area.sw + Math.floor(x / SECTOR); }
  private rev(s: number) { return this.area.sectorRev[s]; }
  /** Sectors with a page (instrumentation). */
  pagesKept(): number { let n = 0; for (const p of this.pages) if (p) n++; return n; }

  /** A sector's page, with its cells thrown away if its layout has changed since they were worked out. */
  private page(s: number): Page {
    const p = (this.pages[s] ??= new Page()), r = this.rev(s) + 1;
    if (this.seen[s] === r) return p;
    if (this.seen[s] !== 0) { p.cells.fill(-1); p.links.fill(-1); p.open = false; }
    this.seen[s] = r;
    this.sweep(s, p);
    return p;
  }

  /** A sector that is all open ground, with open ground round it, or all solid, needs no cell of it asked: most of a wide country is one or the other. */
  private sweep(s: number, p: Page) {
    const { area, reach } = this, sx = s % area.sw, sy = (s - sx) / area.sw, x0 = sx * SECTOR, y0 = sy * SECTOR, x1 = x0 + SECTOR, y1 = y0 + SECTOR;
    if (x1 > area.w || y1 > area.h) return;
    const solid = isSolidT(area.grid[y0 * area.w + x0]);
    if (solid) {
      for (let y = y0; y < y1; y++) for (let k = y * area.w + x0, e = k + SECTOR; k < e; k++) if (!isSolidT(area.grid[k])) return;
      p.cells.fill(0); p.links.fill(0);
      return;
    }
    if (x0 < reach || y0 < reach || x1 + reach > area.w || y1 + reach > area.h) return;
    for (let y = y0 - reach; y < y1 + reach; y++) for (let k = y * area.w + x0 - reach, e = k + SECTOR + 2 * reach; k < e; k++) if (isSolidT(area.grid[k])) return;
    if (area.blockedBy((x0 - reach) * TS, (y0 - reach) * TS, (x1 + reach) * TS, (y1 + reach) * TS, propBlocks)) return;
    p.cells.fill(1); p.links.fill(15); p.open = true;
  }

  free = (x: number, y: number): boolean => {
    const a = this.area, sz = this.size;
    const x0 = x - sz[0] / 2, x1 = x + sz[0] / 2, y0 = y - sz[1], y1 = y;
    for (let ty = Math.floor(y0 / TS); ty <= Math.floor((y1 - 0.01) / TS); ty++)
      for (let tx = Math.floor(x0 / TS); tx <= Math.floor((x1 - 0.01) / TS); tx++) {
        if (tx < 0 || ty < 0 || tx >= a.w || ty >= a.h) return false;
        if (isSolidT(a.grid[ty * a.w + tx])) return false;
      }
    return !a.blockedBy(x0, y0, x1, y1, propBlocks);
  };

  stand = (k: number): boolean => {
    if (k < 0 || k >= this.w * this.h) return false;
    const x = k % this.w;
    return this.standAt(x, (k - x) / this.w);
  };
  private standAt(x: number, y: number): boolean {
    const p = this.page(this.sectorAt(x, y)), i = inPage(x, y);
    if (p.cells[i] < 0) { const f = cellFeet(x, y); p.cells[i] = this.free(f.x, f.y) ? 1 : 0; }
    return p.cells[i] === 1;
  }

  edges = (k: number): number => { const x = k % this.w; return this.edgesAt(x, (k - x) / this.w); };
  private edgesAt(x: number, y: number): number {
    const p = this.page(this.sectorAt(x, y)), at = inPage(x, y);
    if (p.links[at] >= 0) return p.links[at];
    let mask = 0;
    if (this.standAt(x, y)) {
      const f = cellFeet(x, y);
      for (let i = 0; i < 4; i++) {
        const nx = x + DX[i], ny = y + DY[i];
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        if (this.standAt(nx, ny) && sweptFree(f, cellFeet(nx, ny), this.free)) mask |= 1 << i;
      }
    }
    p.links[at] = mask;
    return mask;
  }

  // ---------------------------------------------------------------- regions
  /** Work out a sector's regions (flood fills over its standable cells) if they are not current. */
  private ensureRegions(s: number) {
    const r = this.rev(s) + 1;
    if (this.regSeen[s] === r) return;
    this.regSeen[s] = r;
    const sw = this.area.sw, sx = s % sw, sy = (s - sx) / sw;
    const x0 = sx * SECTOR, y0 = sy * SECTOR, x1 = Math.min(this.w, x0 + SECTOR), y1 = Math.min(this.h, y0 + SECTOR);
    const { region, open } = this.page(s);
    if (open) { region.fill(s * RMAX); this.regCount[s] = 1; return; }
    region.fill(-1);
    let count = 0;
    const stack: number[] = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (region[inPage(x, y)] !== -1 || !this.standAt(x, y)) continue;
      const id = s * RMAX + count++, k = y * this.w + x;
      region[inPage(x, y)] = id; stack.push(k);
      while (stack.length) {
        const c = stack.pop()!, cx = c % this.w, cy = (c - cx) / this.w, m = this.edgesAt(cx, cy);
        for (let i = 0; i < 4; i++) {
          if (!(m & (1 << i))) continue;
          const nx = cx + DX[i], ny = cy + DY[i];
          if (nx < x0 || ny < y0 || nx >= x1 || ny >= y1) continue;
          if (region[inPage(nx, ny)] === -1) { region[inPage(nx, ny)] = id; stack.push(ny * this.w + nx); }
        }
      }
    }
    this.regCount[s] = count;
  }

  /** The region a standable cell belongs to (-1: the cell cannot be stood on). */
  regionOf(k: number): number {
    if (!this.stand(k)) return -1;
    const s = this.sectorOf(k), x = k % this.w;
    this.ensureRegions(s);
    return this.page(s).region[inPage(x, (k - x) / this.w)];
  }
  /** How many regions the area's sectors hold, for those worked out so far (instrumentation). */
  regionsKnown(): number { let n = 0; for (let s = 0; s < this.regCount.length; s++) if (this.regSeen[s]) n += this.regCount[s]; return n; }

  /** The regions a region touches across its sector's borders, in id order. Cached until any of the five sectors involved changes. */
  private neighbours(region: number): number[] {
    const s = Math.floor(region / RMAX), sw = this.area.sw, sh = this.area.sh, sx = s % sw, sy = (s - sx) / sw;
    this.ensureRegions(s);
    // sector revisions only ever grow, so their sum is a version of the neighbourhood
    let v = this.rev(s);
    if (sx > 0) v += this.rev(s - 1);
    if (sx < sw - 1) v += this.rev(s + 1);
    if (sy > 0) v += this.rev(s - sw);
    if (sy < sh - 1) v += this.rev(s + sw);
    const c = this.adj.get(region);
    if (c && c.v === v) return c.list;
    const x0 = sx * SECTOR, y0 = sy * SECTOR, x1 = Math.min(this.w, x0 + SECTOR), y1 = Math.min(this.h, y0 + SECTOR);
    const list: number[] = [], own = this.page(s).region, open = this.page(s).open;
    /** Two sectors of open ground side by side are one region each, joined. */
    const plain = (n: number) => {
      if (!open || !this.page(n).open) return false;
      this.ensureRegions(n); list.push(n * RMAX);
      return true;
    };
    const look = (x: number, y: number) => {
      if (own[inPage(x, y)] !== region) return;
      const m = this.edgesAt(x, y);
      for (let i = 0; i < 4; i++) {
        if (!(m & (1 << i))) continue;
        const nx = x + DX[i], ny = y + DY[i];
        if (nx >= x0 && ny >= y0 && nx < x1 && ny < y1) continue;
        const nr = this.regionOf(ny * this.w + nx);
        if (nr >= 0 && !list.includes(nr)) list.push(nr);
      }
    };
    if (sy > 0 && !plain(s - sw)) for (let x = x0; x < x1; x++) look(x, y0);
    if (sy < sh - 1 && !plain(s + sw)) for (let x = x0; x < x1; x++) look(x, y1 - 1);
    if (sx > 0 && !plain(s - 1)) for (let y = y0; y < y1; y++) look(x0, y);
    if (sx < sw - 1 && !plain(s + 1)) for (let y = y0; y < y1; y++) look(x1 - 1, y);
    list.sort((a, b) => a - b);
    this.adj.set(region, { v, list });
    return list;
  }

  /** Is there paving, a lane or a worn path to speak of in a region? */
  private hasRoad(region: number): boolean {
    const s = Math.floor(region / RMAX), v = this.rev(s);
    let known = this.roads.get(s);
    if (!known || known.v !== v) {
      this.ensureRegions(s);
      const p = this.page(s), sw = this.area.sw, x0 = (s % sw) * SECTOR, y0 = Math.floor(s / sw) * SECTOR, cells = new Map<number, number>();
      known = { v, with: new Set() };
      for (let i = 0; i < CELLS; i++) {
        const r = p.region[i];
        if (r < 0 || (p.cost[i] || (p.cost[i] = groundCost(this.area, (y0 + Math.floor(i / SECTOR)) * this.w + x0 + i % SECTOR))) > GROUND.path.cost) continue;
        const n = (cells.get(r) ?? 0) + 1;
        cells.set(r, n);
        if (n === ROAD_CELLS) known.with.add(r);
      }
      this.roads.set(s, known);
    }
    return known.with.has(region);
  }

  /**
   * The corridor: the regions to pass through from `start` to the nearest of `goals`, fewest first, leaning to those
   * with a road in them (A* over the region graph; each hop crosses one sector border and counts for no less than a
   * road hop, so that times the sectors still to cross is a lower bound). Null: there is no way, known without
   * touching a tile beyond the regions looked at.
   *
   * A goal that cannot be got to is usually shut in (a pocket of a wood, a walled yard) while the start has a whole
   * empire to look through. So once a search has looked at `DOUBT` regions without arriving, it also spreads out from
   * the goals, a region for a region: if that side runs out of ground first without meeting this one, there is no way.
   */
  corridor(start: number, goals: ReadonlySet<number>, gx: number, gy: number): number[] | null {
    this.stats.regions = 0;
    if (start < 0) return null;
    if (goals.has(start)) return [start];
    const sw = this.area.sw, gsx = Math.floor(gx / SECTOR_PX), gsy = Math.floor(gy / SECTOR_PX);
    const sectors = (r: number) => { const s = Math.floor(r / RMAX), x = s % sw, y = (s - x) / sw; return Math.max(0, Math.abs(x - gsx) + Math.abs(y - gsy) - 1); };
    const h = (r: number) => sectors(r) * ROAD_HOP;
    const best = new Map<number, number>([[start, 0]]), prev = new Map<number, number>(), closed = new Set<number>();
    const heap = new Heap(), lean = sectors(start) > LONG_WAY ? 1.02 : 1;
    let far: number[] | null = [...goals]; // the goals' side, spreading; null once the two sides have met
    const farSeen = new Set(far);
    let next = 0;
    heap.push(start, h(start) * lean);
    while (heap.size) {
      const r = heap.pop();
      if (closed.has(r)) continue;
      closed.add(r); this.stats.regions++;
      if (far && closed.size > DOUBT) {
        if (next === far.length) return null;
        for (const nb of this.neighbours(far[next++])) {
          if (best.has(nb)) { far = null; break; }
          if (!farSeen.has(nb)) { farSeen.add(nb); far.push(nb); }
        }
      }
      if (goals.has(r)) {
        const out: number[] = [];
        for (let x: number | undefined = r; x !== undefined; x = prev.get(x)) out.push(x);
        return out.reverse();
      }
      const spent = best.get(r)!;
      for (const nb of this.neighbours(r)) {
        if (closed.has(nb)) continue;
        const g = spent + (this.hasRoad(nb) ? ROAD_HOP : ROUGH_HOP);
        if ((best.get(nb) ?? Infinity) <= g) continue;
        best.set(nb, g); prev.set(nb, r);
        heap.push(nb, g + h(nb) * lean);
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- tiles
  /** The corridor and the regions beside it with a road in them: the road to take is often one sector to the side. */
  widen(corridor: readonly number[]): Set<number> {
    const out = new Set(corridor);
    for (const r of corridor) for (const n of this.neighbours(r)) if (this.hasRoad(n)) out.add(n);
    return out;
  }
  /** The px box of the sector a region is in. */
  boxOf(region: number): Aim {
    const s = Math.floor(region / RMAX), sx = s % this.area.sw, sy = (s - sx) / this.area.sw;
    return [sx * SECTOR_PX, sy * SECTOR_PX, (sx + 1) * SECTOR_PX, (sy + 1) * SECTOR_PX];
  }

  /**
   * A* over cells from `start` until `isGoal`, never leaving the `allowed` regions. `aim, slack`: where the goal lies
   * (px) and how near counts, for the heuristic, which prices what is left as if it were all paved. `edgeOk`: a
   * further test of a step (dynamic bodies). Returns the goal cell reached (-1: none); `trace` then reads the way back.
   */
  search(start: number, isGoal: (k: number) => boolean, aim: Aim, slack: number, allowed: ReadonlySet<number>, edgeOk: ((from: number, to: number) => boolean) | null): number {
    const st = ++this.stamp, { heap, w, area } = this, [ax0, ay0, ax1, ay1] = aim;
    const h = (x: number, y: number) => {
      const px = x * TS + 8, py = y * TS + 11, d = Math.max(ax0 - px, 0, px - ax1) + Math.max(ay0 - py, 0, py - ay1) - slack;
      return d > 0 ? d / TS * MIN_COST : 0;
    };
    heap.clear();
    this.stats.tiles = 0;
    const sx = start % w, sy = (start - sx) / w, sp = this.page(this.sectorAt(sx, sy)), si = inPage(sx, sy);
    sp.g[si] = 0; sp.from[si] = -1; sp.mark[si] = st;
    heap.push(start, h(sx, sy));
    while (heap.size) {
      const k = heap.pop(), x = k % w, y = (k - x) / w, p = this.page(this.sectorAt(x, y)), at = inPage(x, y);
      if (p.done[at] === st) continue;
      p.done[at] = st; this.stats.tiles++;
      if (isGoal(k)) return k;
      const m = this.edgesAt(x, y);
      if (!m) continue;
      const gk = p.g[at];
      for (let i = 0; i < 4; i++) {
        if (!(m & (1 << i))) continue;
        const nx = x + DX[i], ny = y + DY[i], n = ny * w + nx, np = this.page(this.sectorAt(nx, ny)), j = inPage(nx, ny);
        if (np.done[j] === st) continue;
        const g = gk + (np.cost[j] || (np.cost[j] = groundCost(area, n)));
        if (np.mark[j] === st && np.g[j] <= g) continue;
        if (!allowed.has(np.region[j])) continue;
        if (edgeOk && !edgeOk(k, n)) continue;
        np.mark[j] = st; np.g[j] = g; np.from[j] = k;
        // (a hair of the heuristic on top: among equals, the one nearer the goal first)
        heap.push(n, g + h(nx, ny) * 1.0001);
      }
    }
    return -1;
  }
  /** The cells from the last search's start to `end`, as feet positions. */
  trace(end: number): Point[] {
    const path: Point[] = [];
    for (let n = end; n >= 0;) {
      path.push(this.feet(n));
      const x = n % this.w, y = (n - x) / this.w;
      n = this.page(this.sectorAt(x, y)).from[inPage(x, y)];
    }
    return path.reverse();
  }
}

const cache = new WeakMap<Area, Map<string, Grid>>();
function gridOf(area: Area, size: readonly [number, number]): Grid {
  const key = size.join(",");
  let grids = cache.get(area);
  if (!grids) cache.set(area, (grids = new Map()));
  let grid = grids.get(key);
  if (!grid) grids.set(key, (grid = new Grid(area, size)));
  return grid;
}

/** The navigation grid of an area for a body (cached; kept current sector by sector as the layout changes). */
export function navGrid(area: Area, a: Actor): NavGrid { return gridOf(area, actorDef(a).body.box); }
/** Search instrumentation for an area and body: cells and regions the last plan looked at, regions known so far. */
export function navStats(area: Area, a: Actor) { const g = gridOf(area, actorDef(a).body.box); return { ...g.stats, regionsKnown: g.regionsKnown(), pages: g.pagesKept() }; }

export function sweptFree(from: Point, to: Point, free: (x: number, y: number) => boolean): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2));
  for (let i = 0; i <= steps; i++) if (!free(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps)) return false;
  return true;
}

/**
 * Can the body cut straight from `from` to `to`? Stricter than sweptFree, for lines that are not axis-aligned: half a
 * pixel of clearance, sampled every pixel, so no corner can slip between two samples and then stop the walk.
 */
function clearCut(from: Point, to: Point, free: (x: number, y: number) => boolean) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y)));
  for (let i = 1; i <= steps; i++) {
    const x = from.x + (to.x - from.x) * i / steps, y = from.y + (to.y - from.y) * i / steps;
    if (!free(x - 0.5, y - 0.5) || !free(x + 0.5, y - 0.5) || !free(x - 0.5, y + 0.5) || !free(x + 0.5, y + 0.5)) return false;
  }
  return true;
}

/** How often a straight line's ground is looked at (px). */
const SAMPLE = 4;
/** The cost of walking straight from `from` to `to`: each px of it counted at what its ground costs. */
function lineCost(area: Area, from: Point, to: Point): number {
  const len = Math.hypot(to.x - from.x, to.y - from.y), n = Math.max(1, Math.ceil(len / SAMPLE));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x = from.x + (to.x - from.x) * (i + 0.5) / n, y = from.y + (to.y - from.y) * (i + 0.5) / n;
    const tx = Math.floor(x / TS), ty = Math.floor((y - 3) / TS);
    sum += tx < 0 || ty < 0 || tx >= area.w || ty >= area.h ? MIN_COST : groundCost(area, ty * area.w + tx);
  }
  return sum / n * len;
}
/**
 * Is the straight line from `from` to `to` over rougher going than the way it would cut off, which costs `cost` over
 * `length` px? By the average, px for px: a way that keeps to a road is not straightened across the grass at its
 * bends, and one that is on the grass already may be straightened freely.
 */
const rougher = (area: Area, from: Point, to: Point, cost: number, length: number) =>
  lineCost(area, from, to) * length > (cost + 0.01 * length) * Math.hypot(to.x - from.x, to.y - from.y);

/** Would going straight to `to`, leaving out the bend at `bend`, take `from` over rougher going? */
const cutsRough = (area: Area, from: Point, bend: Point, to: Point) => rougher(area, from, to,
  lineCost(area, from, bend) + lineCost(area, bend, to), Math.hypot(bend.x - from.x, bend.y - from.y) + Math.hypot(to.x - bend.x, to.y - bend.y));

/** String pulling: from each point, jump to the farthest later point in a straight free line (looks ahead 8) over ground no worse. */
export function smooth(from: Point, pts: Point[], free: (x: number, y: number) => boolean) {
  const out: Point[] = [], area = areaBehind.get(free);
  const cost: number[] = [], length: number[] = [];
  let cur = from, i = 0;
  while (i < pts.length) {
    let j = Math.min(pts.length - 1, i + 8);
    // what the path itself costs, and how long it is, to each point in reach
    if (area) for (let k = i, prev = cur, c = 0, l = 0; k <= j; prev = pts[k++]) {
      cost[k - i] = c += lineCost(area, prev, pts[k]);
      length[k - i] = l += Math.hypot(pts[k].x - prev.x, pts[k].y - prev.y);
    }
    while (j > i && (!clearCut(cur, pts[j], free) || (area && rougher(area, cur, pts[j], cost[j - i], length[j - i])))) j--;
    out.push(pts[j]); cur = pts[j]; i = j + 1;
  }
  return out;
}

/** Short, off-grid approaches: a walkable aisle need not contain a tile centre.
 * Search from the actual feet in four-pixel steps. Bound both work and distance;
 * the sector planner still handles long trips. */
export function localPath(from: Point, goal: Point, free: NavGrid["free"]): Point[] | null {
  if (!free(from.x, from.y) || !free(goal.x, goal.y) || Math.hypot(goal.x - from.x, goal.y - from.y) > 160) return null;
  const stride = 4, radius = 50, width = radius * 2 + 1, origin = radius * (width + 1);
  const point = (k: number) => ({ x: from.x + (k % width - radius) * stride, y: from.y + (Math.floor(k / width) - radius) * stride });
  const open = new Heap(), parent = new Map<number, number>(), cost = new Map([[origin, 0]]), closed = new Set<number>();
  open.push(origin, 0);
  while (open.size && closed.size < 768) {
    const k = open.pop();
    if (closed.has(k)) continue;
    closed.add(k);
    const p = point(k);
    if (Math.hypot(goal.x - p.x, goal.y - p.y) <= 12 && clearCut(p, goal, free)) {
      const path = [{ x: goal.x, y: goal.y }];
      for (let t = k; t !== origin; t = parent.get(t)!) path.push(point(t));
      return path.reverse();
    }
    const base = cost.get(k)! + stride;
    for (const n of [k - 1, k + 1, k - width, k + width]) {
      if (closed.has(n) || (cost.get(n) ?? Infinity) <= base) continue;
      const q = point(n);
      if (Math.abs(q.x - from.x) >= radius * stride || Math.abs(q.y - from.y) >= radius * stride || !sweptFree(p, q, free)) continue;
      // Prefer a little clearance without ruling out a tight passage.
      const g = base + (free(q.x - 1, q.y) && free(q.x + 1, q.y) && free(q.x, q.y - 1) && free(q.x, q.y + 1) ? 0 : 1);
      if ((cost.get(n) ?? Infinity) <= g) continue;
      cost.set(n, g); parent.set(n, k);
      open.push(n, g + Math.abs(goal.x - q.x) + Math.abs(goal.y - q.y));
    }
  }
  return null;
}

/** Kept on the creature so a saved chase resumes on the same side of a prop. */
export interface Detour extends Point { path: Point[]; retry: number; revision: number }

/** Soft-bodied creatures can pass each other, but must route around scenery.
 * Return a safe step, or null to let the caller try its usual local steering. */
export function pursuitStep(w: World, a: Actor, goal: Point, len: number): Point | null {
  const state = a.skeleton ?? a.animal ?? a.life!.raid!;
  const grid = navGrid(areaOf(w, a), a), free = grid.free;
  let route = state.detour;
  if (route && (route.revision !== grid.revision || Math.hypot(route.x - goal.x, route.y - goal.y) > 10)) route = state.detour = undefined;
  if (route && !route.path.length && w.time < route.retry) return null;
  if (!route?.path.length) {
    if (sweptFree(a, goal, free)) return toward(goal);
    const raw = localPath(a, goal, free) ?? planPath(w, a, { ...goal, range: 2 }, false)?.path ?? [];
    const path = smooth(a, raw, free);
    route = state.detour = { x: goal.x, y: goal.y, path, revision: grid.revision, retry: w.time + 0.25 };
    if (!path.length) return null;
  }
  const path = route.path;
  // Round a bend only when the next segment is clear for the entire body.
  while (path.length > 1 && clearCut(a, path[1], free)) path.shift();
  const next = toward(path[0]);
  if (next && Math.hypot(path[0].x - next.x, path[0].y - next.y) < 0.001) path.shift();
  if (!next || !path.length) state.detour = undefined;
  return next;

  function toward(p: Point) {
    const dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy);
    if (d < 0.001) return null;
    const scale = Math.min(1, len / d);
    const next = { x: a.x + dx * scale, y: a.y + dy * scale };
    return sweptFree(a, next, free) ? next : null;
  }
}

/**
 * A fresh path starts at the centre of the cell nearest the body, which can be behind it. Walking back there first
 * and then on again is what made a follower turn back and forth every time it planned again, so that waypoint is
 * dropped whenever the next one can be walked to from where the body actually stands.
 */
function dropBacktrack(a: Point, path: Point[], free: (x: number, y: number) => boolean) {
  while (path.length > 1 && (path[0].x - a.x) * (path[1].x - path[0].x) + (path[0].y - a.y) * (path[1].y - path[0].y) < 0
    && clearCut(a, path[1], free)) path.shift();
  return path;
}

/** How much the other axis must win by before a body that is walking at a slant turns to face along it. */
const TURN_BIAS = 1.25;
/** Face along a step of (dx, dy). Near a diagonal the body keeps the facing it has, rather than flickering between two. */
function heading(a: Actor, dx: number, dy: number) {
  const across = a.facing === "left" || a.facing === "right";
  const still = a.facing === "right" ? dx > 0 : a.facing === "left" ? dx < 0 : a.facing === "down" ? dy > 0 : dy < 0;
  if (still && (across ? Math.abs(dy) <= Math.abs(dx) * TURN_BIAS : Math.abs(dx) <= Math.abs(dy) * TURN_BIAS)) return;
  a.facing = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? "right" : "left" : dy > 0 ? "down" : "up";
}

/** The farthest a body is steered straight at another without planning a path (px). */
const STRAIGHT_MAX = TS * 12;

/**
 * Walk straight at `to` (a body to keep up with), stopping `short` px from it, with no path: there is nothing to plan
 * across open ground, and a path planned afresh each time the target moves is what dithers. False, with nothing done,
 * when the line is not clear, the target is far off, or the walker is abstract: plan a path then (walkTo).
 */
export function walkStraight(w: World, a: Actor, to: Point, short: number, dt: number): boolean {
  if (isAbstract(w, a)) return false;
  const dx = to.x - a.x, dy = to.y - a.y, dist = Math.hypot(dx, dy);
  if (dist <= short || dist > STRAIGHT_MAX) return false;
  const area = areaOf(w, a), grid = navGrid(area, a), bodies = actorBoxes(w, a.area, a.id);
  const free = (x: number, y: number) => grid.free(x, y) && !hits(bodies, x, y, actorDef(a).body.box);
  // (the line is tested as far as `short` allows for: the target's own body stands at its end)
  const line = Math.max(0, dist - short) / dist;
  if (!lineOfSight(area, a, to) || !clearCut(a, { x: a.x + dx * line, y: a.y + dy * line }, free)) return false;
  const step = Math.min(actorSpeed(w, a) * groundSpeed(area, a.x, a.y) * dt, dist - short), mx = dx / dist * step, my = dy / dist * step;
  a.x += mx; a.y += my;
  heading(a, dx, dy);
  a.moving = true; a.vx = mx / Math.max(dt, 1e-6); a.vy = my / Math.max(dt, 1e-6);
  a.phase += step * 0.2;
  return true;
}

/**
 * Work cannot reach through a solid tile. Props at the destination are not walls.
 * Points are feet, and a body's box ends just above them (collision.ts: boxFree): one standing flush against a wall to
 * its south has its feet on that tile's edge without being in it, so the line is read a hair higher.
 */
export const lineOfSight = (area: Area, from: Point, to: Point) => sweptFree(from, to, (x, y) => !isSolidT(area.tileAtPx(x, y - 0.01)));
export const atDestination = (area: Area, a: Point, goal: Pick<Destination, "x" | "y" | "range">) =>
  Math.hypot(a.x - goal.x, a.y - goal.y) <= goal.range + 0.01 && lineOfSight(area, a, goal);

const hits = (bodies: readonly Box[], x: number, y: number, size: readonly [number, number]) => {
  const x0 = x - size[0] / 2, x1 = x + size[0] / 2, y0 = y - size[1], y1 = y;
  for (const b of bodies) if (x1 > b[0] && x0 < b[2] && y1 > b[1] && y0 < b[3]) return true;
  return false;
};

type Goal = Pick<Destination, "x" | "y" | "range">;
/** What a plan needs before any search: the grid, the body-aware freedom test, where it starts, and what counts as there. */
function setup(w: World, a: Actor, goal: Goal, avoidActors: boolean) {
  const area = areaOf(w, a), grid = gridOf(area, actorDef(a).body.box), bodies = avoidActors ? actorBoxes(w, area.id, a.id) : [];
  const free = bodies.length ? (x: number, y: number) => grid.free(x, y) && !hits(bodies, x, y, grid.size) : grid.free;
  // the start: the nearest standable cell the body can step straight to from where it actually stands
  const sx = Math.floor(a.x / TS), sy = Math.floor((a.y - 3) / TS);
  let start = -1, near = Infinity;
  for (let y = sy - 2; y <= sy + 2; y++) for (let x = sx - 2; x <= sx + 2; x++) {
    if (x < 0 || y < 0 || x >= area.w || y >= area.h) continue;
    const k = y * area.w + x;
    if (!grid.stand(k)) continue;
    const p = grid.feet(k), d = Math.hypot(p.x - a.x, p.y - a.y);
    if (d < near && sweptFree(a, p, free)) { near = d; start = k; }
  }
  const R = Math.max(goal.range, TS);
  const exact = (p: Point) => goal.range < 4 && Math.hypot(p.x - goal.x, p.y - goal.y) <= TS && sweptFree(p, goal, free);
  const isGoal = (k: number) => {
    const p = grid.feet(k);
    if (Math.abs(p.x - goal.x) > R + 0.01 || Math.abs(p.y - goal.y) > R + 0.01) return false;
    return atDestination(area, p, goal) || exact(p);
  };
  // the regions that hold a cell which counts as there
  const goals = new Set<number>();
  if (start >= 0) {
    const tx0 = Math.max(0, Math.floor((goal.x - R) / TS) - 1), tx1 = Math.min(area.w - 1, Math.floor((goal.x + R) / TS) + 1);
    const ty0 = Math.max(0, Math.floor((goal.y - R) / TS) - 1), ty1 = Math.min(area.h - 1, Math.floor((goal.y + R) / TS) + 1);
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const k = y * area.w + x;
      if (grid.stand(k) && isGoal(k)) goals.add(grid.regionOf(k));
    }
  }
  return { area, grid, bodies, free, start, R, exact, isGoal, goals };
}

export interface PathPlan {
  path: Point[];
  /** The path is a leg: it ends at a waypoint on the way there, and the walker plans again from it. */
  partial: boolean;
}

function plan(w: World, a: Actor, goal: Goal, avoidActors: boolean, legs: boolean): PathPlan | null {
  const s = setup(w, a, goal, avoidActors), { area, grid } = s;
  if (s.start < 0 || !s.goals.size) return null;
  const corridor = grid.corridor(grid.regionOf(s.start), s.goals, goal.x, goal.y);
  if (!corridor) return null;
  const edgeOk = s.bodies.length ? (from: number, to: number) => sweptFree(grid.feet(from), grid.feet(to), s.free) : null;
  if (legs && corridor.length > LEG + 2) {
    // a long way: the tile path for the next LEG regions only, to whichever cell of the last of them is cheapest to
    // get to (on the road, where one crosses it, and not to some corner of the sector)
    const last = corridor[LEG];
    const end = grid.search(s.start, (k) => grid.regionOf(k) === last, grid.boxOf(last), 0, grid.widen(corridor.slice(0, LEG + 1)), edgeOk);
    return end < 0 ? null : { path: grid.trace(end), partial: true };
  }
  const end = grid.search(s.start, s.isGoal, [goal.x, goal.y, goal.x, goal.y], s.R * Math.SQRT2, grid.widen(corridor), edgeOk);
  if (end < 0) return null;
  const path = grid.trace(end), p = grid.feet(end);
  if (!atDestination(area, p, goal) && s.exact(p)) path.push({ x: goal.x, y: goal.y });
  return { path, partial: false };
}

/** The whole way from where `a` stands to `goal` (cell centres), or null if there is none. */
export function findPath(w: World, a: Actor, goal: Goal, avoidActors = true): Point[] | null {
  return plan(w, a, goal, avoidActors, false)?.path ?? null;
}

/** The way to `goal`, as far as the next leg (see the file header): what a walker follows. Null: no way. */
export function planPath(w: World, a: Actor, goal: Goal, avoidActors = true): PathPlan | null {
  return plan(w, a, goal, avoidActors, true);
}

/**
 * Can `a` get to `goal` at all (ignoring other bodies)? Answered on the region graph, without a tile search: what
 * to ask when choosing between many candidates (which tree, which way out).
 */
export function reachable(w: World, a: Actor, goal: Goal): boolean {
  const s = setup(w, a, goal, false);
  return s.start >= 0 && s.goals.size > 0 && s.grid.corridor(s.grid.regionOf(s.start), s.goals, goal.x, goal.y) !== null;
}

/** Lower id keeps its route; the other actor backs into a reachable passing
 * place outside that route. No teleporting, pushing or disabling collision. */
function yieldPath(w: World, a: Actor): Point[] | null {
  const area = areaOf(w, a), grid = gridOf(area, actorDef(a).body.box);
  const peers = w.actors.filter((b) => b.id < a.id && b.area === a.area && b.job?.status === "running" && Math.hypot(b.x - a.x, b.y - a.y) < TS * 3)
    .sort((a, b) => a.id < b.id ? -1 : 1);
  const peer = peers[0];
  if (!peer) return null;
  const route = [peer, ...(peer.job?.nav?.path ?? [])];
  const cells: number[] = [], k0 = Math.floor((a.y - 3) / TS) * area.w + Math.floor(a.x / TS), sx = k0 % area.w, sy = Math.floor(k0 / area.w);
  for (let y = sy - 5; y <= sy + 5; y++) for (let x = sx - 5; x <= sx + 5; x++) {
    if (x < 0 || y < 0 || x >= area.w || y >= area.h) continue;
    const k = y * area.w + x, p = grid.feet(k);
    if (k !== k0 && grid.stand(k) && route.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= TS - 1)) cells.push(k);
  }
  cells.sort((i, j) => {
    const p = grid.feet(i), q = grid.feet(j);
    return Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y) || i - j;
  });
  for (const k of cells) {
    const path = findPath(w, a, { ...grid.feet(k), range: 1 });
    if (path) return path;
  }
  return null;
}

export type WalkResult = "arrived" | "moving" | "stuck";
export function walkTo(w: World, a: Actor, goal: Destination, dt: number): WalkResult {
  const job = a.job, area = areaOf(w, a);
  if (!job || goal.area !== area.id) return "stuck";
  const key = `${goal.area}:${goal.x},${goal.y}:${goal.range}`;
  if (job.nav?.goal !== key) job.nav = { goal: key, path: [], blockedFor: 0, recoveries: 0, yielding: false, replanIn: 0 };
  const nav = job.nav;
  a.moving = false; a.vx = 0; a.vy = 0;
  if (!nav.yielding && atDestination(area, a, goal)) { job.nav = null; return "arrived"; }
  nav.replanIn = Math.max(0, nav.replanIn - dt);
  if (!nav.path.length && nav.replanIn > 0) return "moving";
  // Far from the player the walk is abstract (sim/lod.ts): the same path, no other bodies.
  const abstract = isAbstract(w, a);
  const fresh = !nav.path.length;
  if (fresh) nav.path = ((abstract ? null : planPath(w, a, goal)) ?? planPath(w, a, goal, false))?.path ?? [];
  const start = { x: a.x, y: a.y }, grid = navGrid(area, a);
  let bodies = abstract ? [] : actorBoxes(w, a.area, a.id);
  // A body that finds itself inside another (two abstract walkers set down in one place) may always step out of it.
  if (bodies.length && hits(bodies, a.x, a.y, grid.size)) bodies = [];
  const free = bodies.length ? (x: number, y: number) => grid.free(x, y) && !hits(bodies, x, y, grid.size) : grid.free;
  // (what it could cover on paving: rougher ground spends more of it to the px, far off as much as near, so that
  // an abstract walker arrives when one walking in view would)
  let budget = actorSpeed(w, a) * dt;
  if (fresh) dropBacktrack(a, nav.path, free);
  // A follower cuts the corners of its path (cells are four-way, so a slant would be walked as a staircase).
  if (job.kind === "follow" && !nav.yielding) while (nav.path.length > 1 && clearCut(a, nav.path[1], free) && !cutsRough(area, a, nav.path[0], nav.path[1])) nav.path.shift();
  while (nav.path.length && budget > 1e-9) {
    const p = nav.path[0], dx = p.x - a.x, dy = p.y - a.y, dist = Math.hypot(dx, dy);
    if (dist < 0.01) { nav.path.shift(); continue; }
    const pace = groundSpeed(area, a.x, a.y), reach = budget * pace;
    const step = abstract ? Math.min(dist, reach) : Math.min(dist, reach, 2), next = { x: a.x + dx / dist * step, y: a.y + dy / dist * step };
    if (!sweptFree(a, next, free)) {
      // Replan changed scenery immediately; keep the yield timer for traffic.
      if (!nav.yielding && !grid.free(next.x, next.y)) nav.path = [];
      break;
    }
    a.x = next.x; a.y = next.y; budget -= step / pace;
    heading(a, dx, dy);
    if (step >= dist - 0.01) nav.path.shift();
  }
  const moved = Math.hypot(a.x - start.x, a.y - start.y);
  if (moved > 0.001) {
    a.moving = true; a.vx = (a.x - start.x) / Math.max(dt, 1e-6); a.vy = (a.y - start.y) / Math.max(dt, 1e-6);
    a.phase += moved * 0.2; nav.blockedFor = 0;
  } else nav.blockedFor += dt;
  if (nav.yielding && !nav.path.length) { nav.yielding = false; nav.replanIn = 0.8; nav.blockedFor = 0; }
  if (nav.blockedFor >= 0.35) {
    nav.blockedFor = 0; nav.recoveries++;
    if (nav.recoveries >= 6) return "stuck";
    const yielding = abstract ? null : yieldPath(w, a);
    nav.yielding = !!yielding;
    nav.path = yielding ?? dropBacktrack(a, planPath(w, a, goal, !abstract)?.path ?? [], grid.free);
    nav.replanIn = nav.path.length ? 0 : 0.2;
  }
  return "moving";
}
