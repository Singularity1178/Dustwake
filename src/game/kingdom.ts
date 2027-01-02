// The Aligarch Empire, laid on the overworld in rough: its coast and frontier, woods and hills, rivers, roads and the
// bridges that carry them, and for each place on it (content/kingdom.ts: PLOTS) an outline of the ground it will take
// with its name written inside. Pure and deterministic (no DOM).
//
// This is the ground UNDER the sites. `composeArea` starts from it (ComposeDef.ground) and sets the country round
// Westwake down on top, so nothing built already is touched; `markPlots` then adds what is not ground (the plots' zones
// and their lettering). To build a place for real: write its site, give it a row in overworld.ts at `plotRect(...)`, and
// take its row out of PLOTS.
//
// There are no props out here, on purpose. Anything that yields something (a tree, a bush) on ground no zone covers is
// work the golem may be sent to (sim/orders.ts), and a few hundred thousand of them would be kept, sorted and saved.
//
// It is made once and kept: ten million tiles, so everything here is a row fill, a stroke along a line, or noise read
// off a coarse lattice (`Field`), never a rule worked out tile by tile from scratch.
import { TS, T, FS } from "./content/tiles";
import { textWidth } from "./font";
import { hash2 } from "./core/rng";
import { COAST, FRONTIER, HIGHWAYS, RIVERS, type KmPoint, type RoadClass } from "./content/kingdomMap";
import { HOME_LAND, PLOTS, plotRect, toKm, toTile, type PlotDef } from "./content/kingdom";
import { OVERWORLD_H as H, OVERWORLD_W as W } from "./content/places";
import type { AreaData, DecalDef, Zone } from "./map";

interface Pt { x: number; y: number }
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => t * t * (3 - 2 * t);

// ---- lines
/** A line broken up until no piece is longer than `piece` tiles, each break pushed sideways by up to `amp` of its length. */
function ragged(line: readonly Pt[], amp: number, seed: number, piece = 3): Pt[] {
  const out: Pt[] = [line[0]];
  const split = (a: Pt, b: Pt, k: number) => {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len <= piece) { out.push(b); return; }
    const o = (hash2(k, seed, 7001) - 0.5) * 2 * amp, m = { x: (a.x + b.x) / 2 - dy * o, y: (a.y + b.y) / 2 + dx * o };
    split(a, m, k * 2 + 1); split(m, b, k * 2 + 2);
  };
  for (let i = 1; i < line.length; i++) split(line[i - 1], line[i], i * 8191);
  return out;
}
/** Corners cut twice (Chaikin); the ends stay where they are. */
function rounded(line: readonly Pt[]): Pt[] {
  let p = line.slice();
  for (let pass = 0; pass < 2; pass++) {
    const q: Pt[] = [p[0]];
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i];
      if (i > 1) q.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      if (i < p.length - 1) q.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}
/** Every tile within `reach(t)` of the line (`t`: 0 at its start, 1 at its end), with its distance from it. */
function stroke(line: readonly Pt[], reach: (t: number) => number, visit: (i: number, d: number, t: number, x: number, y: number) => void) {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
  let gone = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1e-6, t = gone / total, r = reach(t);
    gone += len;
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - r)), x1 = Math.min(W - 1, Math.floor(Math.max(a.x, b.x) + r));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - r)), y1 = Math.min(H - 1, Math.floor(Math.max(a.y, b.y) + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - a.x, py = y + 0.5 - a.y, u = clamp01((px * dx + py * dy) / (len * len)), d = Math.hypot(px - dx * u, py - dy * u);
      if (d < r) visit(y * W + x, d, t, x, y);
    }
  }
}
/** The point of `line` nearest `p`. */
function nearestOn(line: readonly Pt[], p: Pt): Pt {
  let best = line[0], d = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b.x - a.x, dy = b.y - a.y, u = clamp01(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1));
    const q = { x: a.x + dx * u, y: a.y + dy * u }, e = Math.hypot(q.x - p.x, q.y - p.y);
    if (e < d) { d = e; best = q; }
  }
  return best;
}
/** Rows of a closed shape: `visit(y, x0, x1)` for each run of tiles whose middles lie inside it (x1 not included). */
function fillShape(line: readonly Pt[], visit: (y: number, x0: number, x1: number) => void) {
  const cuts: number[][] = Array.from({ length: H }, () => []);
  for (let i = 0; i < line.length; i++) {
    let a = line[i], b = line[(i + 1) % line.length];
    if (a.y === b.y) continue;
    if (a.y > b.y) [a, b] = [b, a];
    for (let y = Math.max(0, Math.ceil(a.y - 0.5)); y < H && y + 0.5 < b.y; y++) cuts[y].push(a.x + (b.x - a.x) * (y + 0.5 - a.y) / (b.y - a.y));
  }
  for (let y = 0; y < H; y++) {
    const c = cuts[y].sort((p, q) => p - q);
    for (let k = 0; k + 1 < c.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(c[k] - 0.5)), x1 = Math.min(W, Math.ceil(c[k + 1] - 0.5));
      if (x1 > x0) visit(y, x0, x1);
    }
  }
}

// ---- noise off a lattice
/** Values every `cell` tiles, read back a whole row at a time and eased between. */
class Field {
  private cw: number;
  private v: Float32Array;
  private ease: Float32Array;
  private line: Float32Array;
  readonly row = new Float32Array(W);
  constructor(private cell: number, value: (cx: number, cy: number) => number) {
    const ch = Math.ceil(H / cell) + 2;
    this.cw = Math.ceil(W / cell) + 2;
    this.v = new Float32Array(this.cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < this.cw; x++) this.v[y * this.cw + x] = value(x, y);
    this.ease = Float32Array.from({ length: cell }, (_, k) => smooth(k / cell));
    this.line = new Float32Array(this.cw);
  }
  /** Row `y`, from x0 to x1 (x1 not included; the rest of `row` is whatever it last was). */
  read(y: number, x0 = 0, x1 = W) {
    const { cell, cw, v, ease, line, row } = this, cy = Math.floor(y / cell), k = ease[y % cell], o = cy * cw;
    for (let x = Math.floor(x0 / cell); x <= Math.floor(x1 / cell) + 1; x++) line[x] = v[o + x] + (v[o + cw + x] - v[o + x]) * k;
    for (let x = x0, cx = Math.floor(x0 / cell), i = x0 % cell; x < x1; x++) {
      row[x] = line[cx] + (line[cx + 1] - line[cx]) * ease[i];
      if (++i === cell) { i = 0; cx++; }
    }
    return row;
  }
}
const noiseField = (cell: number, seed: number) => new Field(cell, (x, y) => hash2(x, y, seed));

// ---- what lies where, in atlas km (the atlas's own woods and hills: world.py)
const WOODS: readonly (readonly [number, number, number, number, number])[] = [
  [590, 330, 16, 13, 1], [640, 305, 50, 26, 0.8], [560, 225, 60, 24, 0.5], [330, 300, 45, 40, 0.6], [330, 460, 34, 24, 0.7],
  [300, 690, 70, 26, 0.6], [690, 420, 60, 40, 0.6], [400, 230, 45, 28, 0.5],
];
const HILLS: readonly { r: number; line: readonly KmPoint[] }[] = [
  { r: 18, line: [[590, 318], [640, 300], [700, 285]] }, { r: 18, line: [[520, 250], [610, 262], [690, 300]] },
  { r: 24, line: [[600, 578], [700, 578], [790, 600]] }, { r: 22, line: [[330, 455], [375, 470]] }, { r: 24, line: [[265, 665], [330, 690], [420, 672]] },
];
/** Midaure, the Empire's granary: the low ground along the Aure, more plough than grass. */
const PLOUGH = { x: 575, y: 498, rx: 140, ry: 36 };
const toLine = (x: number, y: number, line: readonly KmPoint[]) => {
  let best = 1e9;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, u = clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
    best = Math.min(best, Math.hypot(x - ax - dx * u, y - ay - dy * u));
  }
  return best;
};

/** Half the paving's width in tiles. */
const HALF: Record<RoadClass, number> = { throne: 2, paved: 1.5, gravel: 1.5 };
/** The home land's own roads, carried on from where their paving stops inside its closing thicket. */
const HOME_ENDS: Record<string, Pt> = {
  north: { x: toTile([560, 0]).x, y: HOME_LAND.y0 + 90 }, south: { x: toTile([560, 0]).x, y: HOME_LAND.y1 - 60 }, west: { x: HOME_LAND.x0, y: toTile([0, 340]).y },
};

export interface KingdomLand {
  grid: Uint8Array; style: Uint8Array;
  /** 1 where the Empire is (its open ground, woods and rivers; not the sea, nor other realms, nor the land already built). */
  empire: Uint8Array;
  /** Each road's own line, in overworld tiles, for whatever has to follow it (wagons, one day; tests, now). */
  roads: { id: string; name: string; cls: RoadClass; line: Pt[] }[];
  labels: DecalDef[];
  zones: Zone[];
}

let made: KingdomLand | null = null;
let making: Generator<number, KingdomLand> | null = null;
/** The whole kingdom's ground, made on first asking and kept. Callers copy from it and never write to it. */
export function kingdomLand(): KingdomLand {
  for (const _ of kingdomSteps()) { /* all of it, now */ }
  return made!;
}
/**
 * The same work a slice at a time, for the loading screen (it takes about a second whole): yields how far along it is,
 * 0..1, and ends once the land is made. Whoever asks for the land part way through finishes it.
 */
export function* kingdomSteps(): Generator<number, void> {
  while (!made) {
    const r = (making ??= layLand()).next();
    if (r.done) { made = r.value; making = null; } else yield r.value;
  }
}
/** Rows of open ground laid between two yields. */
const SLICE = 96;

function* layLand(): Generator<number, KingdomLand> {
  const n = W * H, grid = new Uint8Array(n).fill(T.WATER), style = new Uint8Array(n).fill(FS.MUD), empire = new Uint8Array(n);

  // ---- the land, all of it closed: other realms' ground is thicket until they are built
  const coast = ragged(COAST.map(toTile), 0.13, 11), sx = W + 400, sy = H + 400;
  fillShape([...coast, { x: sx, y: coast[coast.length - 1].y }, { x: sx, y: -400 }, { x: coast[0].x, y: -400 }], (y, x0, x1) => {
    grid.fill(T.THICKET, y * W + x0, y * W + x1); style.fill(FS.LEAF, y * W + x0, y * W + x1);
  });
  // ---- the Empire: what of it lies this side of the frontier
  const border = ragged(FRONTIER.map(toTile), 0.12, 12), from = new Int32Array(H).fill(W), to = new Int32Array(H);
  fillShape([...border, { x: -400, y: sy }, { x: -400, y: border[0].y }], (y, x0, x1) => {
    for (let i = y * W + x0; i < y * W + x1; i++) if (grid[i] === T.THICKET) empire[i] = 1;
    if (x0 < from[y]) from[y] = x0;
    if (x1 > to[y]) to[y] = x1;
  });

  yield 0.06;
  // ---- its ground
  const at = (cell: number) => (x: number, y: number) => toKm(x * cell, y * cell);
  const km = at(8);
  const woods = new Field(8, (cx, cy) => { const [x, y] = km(cx, cy); let b = 0; for (const [fx, fy, rx, ry, s] of WOODS) b = Math.max(b, s * (1.25 - Math.hypot((x - fx) / rx, (y - fy) / ry))); return b; });
  const hills = new Field(8, (cx, cy) => { const [x, y] = km(cx, cy); let b = 0; for (const h of HILLS) b = Math.max(b, 1 - toLine(x, y, h.line) / h.r); return b; });
  const plough = new Field(8, (cx, cy) => { const [x, y] = km(cx, cy); return clamp01(1.4 * (1 - Math.hypot((x - PLOUGH.x) / PLOUGH.rx, (y - PLOUGH.y) / PLOUGH.ry))); });
  const wide = noiseField(71, 21), broad = noiseField(29, 22), mid = noiseField(11, 23), fine = noiseField(4, 24), patch = noiseField(17, 25), field = noiseField(23, 26);
  for (let y = 0; y < H; y++) {
    if (y % SLICE === 0) yield 0.08 + 0.7 * (y / H);
    const x0 = from[y], x1 = to[y];
    if (x0 >= x1) continue;
    const [w0, h0, p0, a, b, c, d, e, f] = [woods, hills, plough, wide, broad, mid, fine, patch, field].map((n) => n.read(y, x0, x1));
    for (let x = x0, i = y * W + x0; x < x1; x++, i++) {
      if (!empire[i]) continue;
      const wood = w0[x] + (0.4 * a[x] + 0.3 * b[x] + 0.2 * c[x] + 0.1 * d[x] - 0.5) * 2.4 - 0.2 * p0[x];
      if (wood > 0.55) continue; // the wood itself: thicket, as it lies
      grid[i] = T.FLOOR;
      const rough = h0[x] + (e[x] - 0.5) * 0.9 + (d[x] - 0.5) * 0.4, soil = 0.7 * f[x] + 0.3 * d[x];
      style[i] = wood > 0.42 ? FS.LEAF
        : rough > 0.72 ? FS.EARTH : rough > 0.5 ? FS.DIRT
        : soil > 0.74 - 0.26 * p0[x] ? FS.DIRT : soil < 0.2 ? FS.MOSS : FS.GRASS;
    }
  }
  // the shore: a strip of bare ground no wood comes down to
  stroke(coast, () => 6, (i, dist, _t, x, y) => {
    if (!empire[i] || dist > 2.5 + 3.5 * hash2(x >> 2, y >> 2, 31)) return;
    grid[i] = T.FLOOR; style[i] = dist < 2.4 ? FS.EARTH : FS.DIRT;
  });

  // ---- the land already built keeps its closing thicket, and a ragged belt more of it round that
  const belt = 26, { x0: hx0, x1: hx1, y0: hy0, y1: hy1 } = HOME_LAND;
  for (let y = hy0 - belt; y < hy1 + belt; y++) {
    const b = broad.read(y, hx0 - belt, hx1 + belt), c = mid.read(y, hx0 - belt, hx1 + belt);
    for (let x = hx0 - belt; x < hx1 + belt; x++) {
      const out = Math.max(hx0 - x, x - hx1 + 1, hy0 - y, y - hy1 + 1);
      if (out > 9 + 10 * b[x] + 6 * c[x]) continue;
      const i = y * W + x;
      if (out <= 0) empire[i] = 0;
      grid[i] = T.THICKET; style[i] = FS.LEAF;
    }
  }

  yield 0.8;
  // ---- rivers: every bank first, then the water, so where two meet neither bank dams the other
  const rivers = RIVERS.map((r, k) => ({ ...r, path: ragged(rounded(r.line.map(toTile)), 0.14, 40 + k) }));
  const half = (w: readonly [number, number]) => (t: number) => (w[0] + (w[1] - w[0]) * t) / 2;
  for (const r of rivers) {
    const hw = half(r.w);
    stroke(r.path, (t) => hw(t) + 4, (i, dist, t, x, y) => {
      if (!empire[i]) return;
      const over = dist - hw(t), h = hash2(x >> 1, y >> 1, 32);
      if (over > 1.6 + 2.4 * h) return;
      if (grid[i] !== T.FLOOR) grid[i] = T.FLOOR;
      style[i] = over < 1.2 ? FS.MUD : h > 0.45 ? FS.MOSS : FS.GRASS;
    });
  }
  for (const r of rivers) { const hw = half(r.w); stroke(r.path, hw, (i) => { grid[i] = T.WATER; style[i] = FS.MUD; }); }

  yield 0.86;
  // ---- roads: shoulders, then the way itself; over water it is boards (a bridge), whatever the road is made of
  const roads = HIGHWAYS.map((r) => {
    const from = HOME_ENDS[r.id], line = r.line.map(toTile);
    return { id: r.id, name: r.name, cls: r.cls, line: rounded(from ? [from, ...line] : line) };
  });
  // (a corner is rounded off as it is laid, so a road that ends at another's corner stopped short of it, at Ambrel in the
  // middle of the river: it is carried on to where the other one really goes)
  for (const r of roads) for (const last of [false, true]) {
    const own = HIGHWAYS.find((h) => h.id === r.id)!.line, [kx, ky] = own[last ? own.length - 1 : 0], tip = r.line[last ? r.line.length - 1 : 0];
    for (const o of roads) {
      if (o === r || !HIGHWAYS.find((h) => h.id === o.id)!.line.some(([x, y]) => x === kx && y === ky)) continue;
      const on = nearestOn(o.line, tip), gap = Math.hypot(on.x - tip.x, on.y - tip.y);
      if (gap > 1) { if (last) r.line.push(on); else r.line.unshift(on); break; }
    }
  }
  /** 1 on a road, 2 on a bridge. */
  const way = new Uint8Array(n);
  for (const r of roads) stroke(r.line, () => HALF[r.cls] + 4, (i, dist, _t, x, y) => {
    if (grid[i] === T.WATER) return;
    const over = dist - HALF[r.cls], h = hash2(x, y, 33);
    if (over > 1.5 + 2.5 * hash2(x >> 2, y >> 2, 34)) return;
    if (grid[i] === T.THICKET) { grid[i] = T.FLOOR; style[i] = FS.GRASS; }
    if (over < 1 ? h < 0.82 : over < 2 && h < 0.3) style[i] = h < 0.3 ? FS.DIRT : FS.EARTH;
  });
  for (const r of roads) stroke(r.line, () => HALF[r.cls], (i) => {
    if (way[i] && r.cls === "gravel") return; // a cart road ends at the paving it meets
    const wet = grid[i] === T.WATER || way[i] === 2;
    grid[i] = T.FLOOR; way[i] = wet ? 2 : 1;
    style[i] = wet ? FS.WOOD : r.cls === "gravel" ? FS.EARTH : FS.ROAD;
  });

  // ---- the plots
  const labels: DecalDef[] = [], zones: Zone[] = [];
  for (const [k, p] of PLOTS.entries()) {
    yield 0.9 + 0.1 * (k / PLOTS.length);
    const rect = plotRect(p);
    outline(rect, grid, style, way);
    zones.push(plotZone(p, rect, grid, letter(p, rect, grid, way, labels)));
  }
  return { grid, style, empire, roads, labels, zones };
}

// ---- a plot: an outline of kerb stones round cleared ground
interface Rect { x: number; y: number; w: number; h: number }
/** Thicket is cleared inside a plot (and a tile outside it); land it reaches out over the sea for stays sea. */
function outline(r: Rect, grid: Uint8Array, style: Uint8Array, way: Uint8Array) {
  for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
    const i = y * W + x;
    if (grid[i] === T.THICKET) { grid[i] = T.FLOOR; style[i] = FS.GRASS; }
    if (grid[i] === T.WATER || way[i]) continue;
    if (x < r.x || y < r.y || x >= r.x + r.w || y >= r.y + r.h) continue;
    const edge = Math.min(x - r.x, y - r.y, r.x + r.w - 1 - x, r.y + r.h - 1 - y);
    if (edge === 0) style[i] = FS.SETT;
    else if (style[i] === FS.LEAF) style[i] = FS.GRASS;
  }
}

/** Px of a letter's side at each line of a plot's label: its name, and the two lines under it. */
const NAME_PX: Record<PlotDef["kind"], number> = { city: 12, town: 9, stop: 6, post: 6 };
const LINE_PX = 4, ENTRY_PX = 4;

/** Lay a line of lettering, centred on (cx, y) px: one decal to a letter, so a chunk bakes only the letters it shows. */
function write(out: DecalDef[], text: string, cx: number, y: number, px: number) {
  let x = Math.round(cx - textWidth(text, px) / 2);
  for (const ch of text) { if (ch !== " ") out.push({ kind: "plotletter", x, y: Math.round(y), v: ch.charCodeAt(0), w: px }); x += 4 * px; }
}

/**
 * The name, what the place is and its size, on the dry open ground nearest the plot's middle; and the name again at each
 * road in. Returns the tile just under the name.
 */
function letter(p: PlotDef, r: Rect, grid: Uint8Array, way: Uint8Array, out: DecalDef[]): Pt {
  const size = `${r.w} X ${r.h} TILES`, px = NAME_PX[p.kind], gap = 2 * LINE_PX;
  const wide = Math.max(textWidth(p.name, px), textWidth(p.trade, LINE_PX), textWidth(size, LINE_PX)), tall = 5 * px + 2 * (5 * LINE_PX + gap) + LINE_PX;
  const bw = Math.ceil(wide / TS) + 2, bh = Math.ceil(tall / TS) + 1;
  let best: { x: number; y: number; bad: number } | null = null;
  for (let y = r.y + 1; y + bh < r.y + r.h; y++) for (let x = r.x + 1; x + bw < r.x + r.w; x++) {
    let bad = Math.hypot(x + bw / 2 - r.x - r.w / 2, y + bh / 2 - r.y - r.h / 2) / 1000;
    for (let j = y; j < y + bh && (!best || bad < best.bad); j++) for (let i = x; i < x + bw; i++) if (grid[j * W + i] !== T.FLOOR || way[j * W + i]) bad++;
    if (!best || bad < best.bad) best = { x, y, bad };
  }
  if (!best) throw new Error(`no room for the name of "${p.id}"`);
  const cx = (best.x + bw / 2) * TS, top = (best.y + bh / 2) * TS - tall / 2;
  write(out, p.name, cx, top, px);
  write(out, p.trade, cx, top + 5 * px + gap + LINE_PX, LINE_PX);
  write(out, size, cx, top + 5 * px + 2 * gap + 6 * LINE_PX, LINE_PX);
  // beside each road where it crosses the outline: the name, small, on whichever side has room for it
  const tw = textWidth(p.name, ENTRY_PX), tt = Math.ceil(tw / TS) + 1;
  const isWay = (x: number, y: number) => way[y * W + x] > 0;
  const clear = (x: number, y: number) => {
    if (x <= r.x || y <= r.y || x + tt >= r.x + r.w || y + 2 >= r.y + r.h) return false;
    for (let j = y; j < y + 2; j++) for (let i = x; i < x + tt; i++) if (grid[j * W + i] !== T.FLOOR || isWay(i, j)) return false;
    return true;
  };
  const entry = (x: number, y: number, at: readonly (readonly [number, number])[]) => {
    for (const [dx, dy] of at) if (clear(x + dx, y + dy)) { write(out, p.name, (x + dx + tt / 2) * TS, (y + dy + 1) * TS - 2.5 * ENTRY_PX, ENTRY_PX); return; }
  };
  const runs = (len: number, on: (k: number) => boolean, found: (a: number, b: number) => void) => {
    for (let k = 0; k < len; k++) if (on(k)) { const a = k; while (k + 1 < len && on(k + 1)) k++; found(a, k); }
  };
  for (const y of [r.y, r.y + r.h - 1]) runs(r.w, (k) => isWay(r.x + k, y), (a, b) => {
    const dy = y === r.y ? 2 : -3;
    entry(r.x, y, [[b + 3, dy], [a - 2 - tt, dy], [b + 6, dy], [a - 5 - tt, dy]]);
  });
  for (const x of [r.x, r.x + r.w - 1]) runs(r.h, (k) => isWay(x, r.y + k), (a, b) => {
    const dx = x === r.x ? 2 : -1 - tt;
    entry(x, r.y, [[dx, a - 4], [dx, b + 3], [dx, a - 7], [dx, b + 6]]);
  });
  return { x: best.x + (bw >> 1), y: best.y + bh };
}

/** A plot's zone: open ground with a name. "Go to it" arrives under the name, on the nearest dry ground to `by`. */
function plotZone(p: PlotDef, r: Rect, grid: Uint8Array, by: Pt): Zone {
  let best = { x: 0, y: 0, d: 1e9 };
  for (let y = r.y + 2; y < r.y + r.h - 2; y++) for (let x = r.x + 2; x < r.x + r.w - 2; x++) {
    if (grid[y * W + x] !== T.FLOOR) continue;
    const d = Math.hypot(x - by.x, y - by.y);
    if (d < best.d) best = { x, y, d };
  }
  return {
    id: p.id, name: p.name, kind: "wild", wake: "bubble", label: p.id === "solmere" ? `${p.name}, ${p.trade}` : p.name,
    ...r, ox: r.x * TS, oy: r.y * TS, anchor: { x: best.x * TS + 8, y: best.y * TS + 12 },
  };
}

/** What the plots add to the overworld once its sites are down: their zones (after every other, so no zone's place in the list moves) and their lettering. */
export function markPlots(d: AreaData): AreaData {
  const land = kingdomLand();
  d.zones!.push(...land.zones.map((z) => ({ ...z, anchor: { ...z.anchor } })));
  d.decals.push(...land.labels.map((l) => ({ ...l })));
  return d;
}
/** How far a line runs, in tiles. */
export const lineLength = (line: readonly Pt[]) => line.reduce((s, p, i) => (i ? s + Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y) : 0), 0);
