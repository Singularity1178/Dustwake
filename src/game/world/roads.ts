// The roads of the Empire as one network. Pure; no DOM, no World.
//
// The highways are lines already (kingdom.ts: `roads`), and so are the villages' lanes (content/villages.ts). Here they are
// joined up where they meet, with the streets of Westwake a wagon can get down, so that a way can be found from any place
// to any other and followed as a single line. sim/journeys.ts sends people along them; wayside.ts sets out the halts
// beside them.
//
//   node   a place somebody can be going, or a fork.
//   edge   the piece of one road between two nodes.
//   end    where a journey to a place stops: a stand in the open where the place is built, a wayhouse where it is not yet.
//   rail   a line with its lengths worked out, so "so many px along it" is a point and a heading.
//   route  the shortest way between two places, end to end, as one rail with its corners rounded for wheels.
//
// Everything is in overworld px. Nothing here is stored or drawn from chance: it is made once and kept.
// Docs: docs/sim/travel.md.
import { HOME_LAND, PLOTS, plotRect } from "../content/kingdom";
import { COUNTRY_ORIGIN, OVERWORLD_W, SITE_AT } from "../content/places";
import { FS, T, TS } from "../content/tiles";
import { VILLAGES, villageRoad } from "../content/villages";
import { kingdomLand } from "../kingdom";

export interface Pt { x: number; y: number }

// ---------------------------------------------------------------- rails
export interface Rail {
  readonly pts: readonly Pt[];
  /** How far along each point lies (px). */
  readonly at: readonly number[];
  readonly len: number;
}
export interface OnRail { x: number; y: number; /** The way it runs there (a unit vector). */ dx: number; dy: number }

export function railOf(line: readonly Pt[]): Rail {
  const pts: Pt[] = [], at: number[] = [];
  let len = 0;
  for (const p of line) {
    const q = pts[pts.length - 1];
    if (q) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < 0.01) continue; len += d; }
    pts.push({ x: p.x, y: p.y }); at.push(len);
  }
  return { pts, at, len };
}

/** The piece of `r` that `u` px along it falls in: the index of the piece's end. */
function spanAt(r: Rail, u: number): number {
  let lo = 1, hi = r.pts.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (r.at[m] < u) lo = m + 1; else hi = m; }
  return lo;
}

/** The point `u` px along (past either end: carried straight on). */
export function along(r: Rail, u: number): OnRail {
  if (r.pts.length < 2) return { x: r.pts[0]?.x ?? 0, y: r.pts[0]?.y ?? 0, dx: 0, dy: 1 };
  const i = spanAt(r, u), a = r.pts[i - 1], b = r.pts[i], d = r.at[i] - r.at[i - 1], k = (u - r.at[i - 1]) / d;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dx: (b.x - a.x) / d, dy: (b.y - a.y) / d };
}

/** The line from `a` to `b` px along it; backwards if `b` comes first. */
export function piece(r: Rail, a: number, b: number): Pt[] {
  if (a > b) return piece(r, b, a).reverse();
  const out: Pt[] = [along(r, a)];
  for (let i = 0; i < r.pts.length; i++) if (r.at[i] > a + 0.01 && r.at[i] < b - 0.01) out.push(r.pts[i]);
  out.push(along(r, b));
  return out.map(({ x, y }) => ({ x, y }));
}

/** How far along `r` its nearest point to `p` is, and how far off that point. `from`..`to`: only that stretch of it. */
export function nearestAlong(r: Rail, p: Pt, from = 0, to = r.len): { u: number; d: number } {
  let best = { u: from, d: Infinity };
  for (let i = 1; i < r.pts.length; i++) {
    if (r.at[i] < from || r.at[i - 1] > to) continue;
    const a = r.pts[i - 1], b = r.pts[i], l = r.at[i] - r.at[i - 1];
    const k = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l * l)));
    const u = Math.max(from, Math.min(to, r.at[i - 1] + k * l)), q = along(r, u), d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.d) best = { u, d };
  }
  return best;
}

/** `line` with its sharp corners taken wide, as anything on wheels takes them: no corner is cut further than `reach` px from it. */
export function eased(line: readonly Pt[], reach = 30): Pt[] {
  const pts = railOf(line).pts;
  if (pts.length < 3) return [...pts];
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1], p = Math.hypot(b.x - a.x, b.y - a.y), q = Math.hypot(c.x - b.x, c.y - b.y);
    const turn = Math.acos(Math.max(-1, Math.min(1, ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / (p * q))));
    if (turn < 0.3) { out.push(b); continue; }
    const k = Math.min(reach, p * 0.48, q * 0.48), s = { x: b.x + (a.x - b.x) * k / p, y: b.y + (a.y - b.y) * k / p }, e = { x: b.x + (c.x - b.x) * k / q, y: b.y + (c.y - b.y) * k / q };
    for (let n = 0; n <= 4; n++) { const t = n / 4, m = 1 - t; out.push({ x: m * m * s.x + 2 * m * t * b.x + t * t * e.x, y: m * m * s.y + 2 * m * t * b.y + t * t * e.y }); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// ---------------------------------------------------------------- the network
/** What a road is made of: the highways' classes, a village's lane, a street. */
export type WayClass = "throne" | "paved" | "gravel" | "lane" | "street";
/** What a length of each counts for when the way is chosen: wheels would rather go round on paving. */
const TOLL: Record<WayClass, number> = { throne: 1, paved: 1, gravel: 1.2, lane: 1.1, street: 1.05 };

export interface RoadEdge { id: string; a: string; b: string; road: string; cls: WayClass; rail: Rail }
export interface RoadNode { id: string; x: number; y: number }
export interface RoadNet { nodes: ReadonlyMap<string, RoadNode>; edges: readonly RoadEdge[]; from: ReadonlyMap<string, readonly RoadEdge[]>; ends: ReadonlyMap<string, RoadEnd> }

/** Past the three gates of the Empire: where its roads stop. Whoever comes from abroad comes from here. */
export const ABROAD = { north: "abroad.north", east: "abroad.east", south: "abroad.south" } as const;
/** Where in Westwake a way can end: the yard behind the market store, before the stable, and the square. */
export const WESTWAKE_ENDS = { yard: "westwake.yard", stable: "westwake.stable", square: "westwake" } as const;

/**
 * Where a journey to a place that is not built yet stops. `house`: a wayhouse on its plot, its mouth to the south. `gate`:
 * a gatehouse across a frontier road, where the country beyond begins. Whoever is going in goes in at the mouth and is
 * seen no more. A place that is built has no row here: its end is its own street (homeLines), in the open.
 */
export interface RoadEnd {
  place: string;
  kind: "house" | "gate";
  /** The foot of its front wall (px). */
  x: number; y: number;
  /** The side the way in is on. `north`: it is gone in at from behind, out of sight. */
  mouth: "south" | "north";
}

const px = (x: number, y: number): Pt => ({ x: x * TS, y: y * TS });
/** What the Empire's roads are laid in (kingdom.ts): paved, gravel, and the boards of a bridge. */
export const isRoadFS = (style: number) => style === FS.ROAD || style === FS.EARTH || style === FS.WOOD || style === FS.SETT;
/** Westwake's own tiles. */
const ww = (x: number, y: number): Pt => px(SITE_AT.westwake.x + x, SITE_AT.westwake.y + y);
/** The middle of the High Street and of the roads that carry on from either end of it (town tiles). */
const HIGH = 42.3;
/** The Throne Road through the home land, and the line of the High Street out to the edge of it. */
const THRONE_X = 1982, WEST_Y = SITE_AT.westwake.y + HIGH;

interface Line { id: string; cls: WayClass; pts: Pt[] }
interface Joint { id: string; x: number; y: number; /** The ground it is the middle of: whatever road crosses it joins it. */ on?: (p: Pt) => boolean }
/** A line that passes this near a joint goes through it (px); one that crosses a town's ground, from this far off. */
const JOIN = 3 * TS, TOWN_JOIN = 30 * TS;

function homeLines(): Line[] {
  const line = (id: string, cls: WayClass, ...pts: Pt[]): Line => ({ id, cls, pts });
  return [
    line("throne_home", "throne", px(THRONE_X, HOME_LAND.y0 + 90), px(THRONE_X, HOME_LAND.y1 - 60)),
    line("high", "street", px(HOME_LAND.x0, WEST_Y), px(THRONE_X, WEST_Y)),
    // down the cart track inside the East Gate and along the back lane, to the store's front
    line("yard", "street", ww(109.5, HIGH), ww(109.5, 79.9), ww(90, 80.1)),
    // down the lane by the paddock to Low Street, and along to the stable
    line("stable", "street", ww(22.6, HIGH), ww(22.6, 64), ww(14.4, 64.6)),
    ...VILLAGES.map((v) => line(v.id, "lane", ...villageRoad(v).map(([x, y]) => px(x + COUNTRY_ORIGIN.x, y + COUNTRY_ORIGIN.y)))),
  ];
}

function layNet(): RoadNet {
  const land = kingdomLand();
  const lines: Line[] = [...land.roads.map((r): Line => ({ id: r.id, cls: r.cls, pts: r.line.map((p) => px(p.x, p.y)) })), ...homeLines()];
  const rails = lines.map((l) => railOf(l.pts));
  // ---- where they meet: every place by name, then wherever an end comes up against another road
  const joints: Joint[] = [];
  const joint = (id: string, p: Pt) => { joints.push({ id, x: p.x, y: p.y }); };
  const near = (p: Pt, r = JOIN) => joints.find((j) => Math.hypot(j.x - p.x, j.y - p.y) < r);
  const last = (id: string) => lines.find((l) => l.id === id)!.pts.slice(-1)[0];
  joint(WESTWAKE_ENDS.square, ww(52, HIGH));
  joint(WESTWAKE_ENDS.yard, last("yard")); joint(WESTWAKE_ENDS.stable, last("stable"));
  for (const v of VILLAGES) joint(v.id, last(v.id));
  joint(ABROAD.north, last("north")); joint(ABROAD.east, last("hills")); joint(ABROAD.south, last("south"));
  for (const p of PLOTS) {
    const r = plotRect(p), inside = (q: Pt) => q.x >= r.x * TS && q.y >= r.y * TS && q.x <= (r.x + r.w) * TS && q.y <= (r.y + r.h) * TS;
    const mid = px(r.x + r.w / 2, r.y + r.h / 2), off = (q: Pt) => Math.hypot(q.x - mid.x, q.y - mid.y);
    // where a road ends in it, if one does: that is where the roads meet. Else the point of the road through it nearest its middle.
    const ends = lines.flatMap((l) => [l.pts[0], l.pts[l.pts.length - 1]]).filter(inside).sort((a, b) => off(a) - off(b));
    const on = rails.map((l) => ({ l, ...nearestAlong(l, mid) })).sort((a, b) => a.d - b.d)[0], q = ends[0] ?? along(on.l, on.u);
    joints.push({ id: p.id, x: q.x, y: q.y, on: inside });
  }
  let forks = 0;
  for (const l of lines) for (const e of [l.pts[0], l.pts[l.pts.length - 1]]) if (!near(e, TS * 2)) joint(`fork.${++forks}`, e);
  // ---- cut every road where a joint lies on it
  const edges: RoadEdge[] = [];
  lines.forEach((l, i) => {
    const r = rails[i];
    const cuts = joints.map((j) => ({ j, ...nearestAlong(r, j) })).filter((c) => c.d < JOIN || (c.d < TOWN_JOIN && !!c.j.on?.(along(r, c.u)))).sort((a, b) => a.u - b.u);
    // (the joint itself is left out of the line: whoever stays on a road passes the turning by, and does not call at it)
    for (let k = 1; k < cuts.length; k++) {
      const a = cuts[k - 1], b = cuts[k];
      if (b.u - a.u >= 1) edges.push({ id: `${l.id}.${k}`, a: a.j.id, b: b.j.id, road: l.id, cls: l.cls, rail: railOf(piece(r, a.u, b.u)) });
    }
  });
  // ---- and where a journey to each of them stops: a turning off the road, and the way in from it
  const ends = new Map<string, RoadEnd>(), turns = new Map<RoadEdge, { id: string; u: number }[]>(), ways: RoadEdge[] = [];
  for (const { end, way, off } of layEnds(land, joints, edges)) {
    const { place } = end, turn = off ? `${place}.turn` : place;
    ends.set(place, end);
    joint(endOf(place), way[way.length - 1]);
    if (off) { joint(turn, way[0]); turns.set(off.edge, [...(turns.get(off.edge) ?? []), { id: turn, u: off.u }]); }
    ways.push({ id: `${place}.in`, a: turn, b: endOf(place), road: place, cls: "street", rail: railOf(way) });
  }
  const cut = edges.flatMap((e) => {
    const at = (turns.get(e) ?? []).sort((a, b) => a.u - b.u);
    const stops = [{ id: e.a, u: 0 }, ...at, { id: e.b, u: e.rail.len }];
    return stops.slice(1).map((s, k): RoadEdge => ({ ...e, id: at.length ? `${e.id}.${k + 1}` : e.id, a: stops[k].id, b: s.id, rail: railOf(piece(e.rail, stops[k].u, s.u)) }));
  });
  edges.splice(0, edges.length, ...cut, ...ways);
  const nodes = new Map(joints.map((j) => [j.id, { id: j.id, x: j.x, y: j.y }])), from = new Map<string, RoadEdge[]>();
  for (const e of edges) for (const n of [e.a, e.b]) { const l = from.get(n); if (l) l.push(e); else from.set(n, [e]); }
  return { nodes, edges, from, ends };
}

/** The node a journey to `place` stops at. (A place with its own stands has no other.) */
export const endOf = (place: string) => `${place}.end`;
const goal = (net: RoadNet, place: string) => (net.nodes.has(endOf(place)) ? endOf(place) : place);

/** How far in at a wayhouse's mouth, past the foot of its front, whoever goes in is out of sight (px). */
const INSIDE = 30;
/** The ground a wayhouse takes, and its yard: tiles either side of its middle, behind its front, and before it. */
const HOUSE = { side: 4, back: 4, yard: 4 };

interface Ending { end: RoadEnd; /** From the road (or the end of it) to where whoever goes in is out of sight. */ way: Pt[]; /** The road it is turned off, and how far along that. Absent: it is at the place itself. */ off?: { edge: RoadEdge; u: number } }

/** Find each unbuilt place its wayhouse: on open ground by the road, clear of the lettering, its mouth to the road if it can be. */
function layEnds(land: ReturnType<typeof kingdomLand>, joints: readonly Joint[], edges: readonly RoadEdge[]): Ending[] {
  const out: Ending[] = [], written = new Set<number>();
  for (const d of land.labels) for (let y = Math.floor(d.y / TS) - 1; y <= Math.floor((d.y + 5 * d.w!) / TS) + 1; y++) for (let x = Math.floor(d.x / TS) - 1; x <= Math.floor((d.x + 3 * d.w!) / TS) + 1; x++) written.add(y * OVERWORLD_W + x);
  const at = (x: number, y: number) => y * OVERWORLD_W + x;
  const open = (x: number, y: number) => land.grid[at(x, y)] === T.FLOOR;
  const clear = (x: number, y: number) => open(x, y) && !isRoadFS(land.style[at(x, y)]) && !written.has(at(x, y));
  for (const p of PLOTS) {
    const j = joints.find((q) => q.id === p.id)!, r = plotRect(p), mine = edges.filter((e) => e.a === p.id || e.b === p.id);
    let best: (Ending & { cost: number }) | null = null;
    const jx = Math.round(j.x / TS), jy = Math.round(j.y / TS);
    for (let dy = -22; dy <= 22; dy++) for (let dx = -22; dx <= 22; dx++) {
      const tx = jx + dx, ty = jy + dy; // (the front stands on the line between rows ty-1 and ty, its middle between columns tx-1 and tx)
      if (tx - HOUSE.side < r.x + 2 || tx + HOUSE.side > r.x + r.w - 2 || ty - HOUSE.back < r.y + 2 || ty + HOUSE.yard > r.y + r.h - 2) continue;
      if (!all(-HOUSE.side, HOUSE.side, (x) => all(-HOUSE.back, HOUSE.yard, (y) => clear(tx + x, ty + y)))) continue;
      const F = px(tx, ty), yard = { x: F.x, y: F.y + 42 };
      const on = mine.map((edge) => { const n = nearestAlong(edge.rail, yard); return { edge, ...n, p: along(edge.rail, n.u) }; }).sort((a, b) => a.d - b.d)[0];
      if (!on || on.d < TS * 3 || on.d > TS * 20) continue;
      // (the way from the road to the yard: open ground all along, and it does not cut across the house)
      const n = Math.ceil(on.d / 6);
      if (!all(0, n, (k) => { const x = on.p.x + (yard.x - on.p.x) * k / n, y = on.p.y + (yard.y - on.p.y) * k / n; return [-10, 0, 10].every((o) => open(Math.floor((x + o) / TS), Math.floor(y / TS)) && open(Math.floor(x / TS), Math.floor((y + o) / TS))) && (y > F.y + 8 || Math.abs(x - F.x) > (HOUSE.side + 1) * TS); })) continue;
      const cost = Math.hypot(yard.x - j.x, yard.y - j.y) * 0.5 + on.d + (on.p.y < F.y + 20 ? 160 : 0);
      if (!best || cost < best.cost) best = { cost, end: { place: p.id, kind: "house", x: F.x, y: F.y, mouth: "south" }, way: [{ x: on.p.x, y: on.p.y }, yard, { x: F.x, y: F.y - INSIDE }], off: { edge: on.edge, u: on.u } };
    }
    if (!best) throw new Error(`no room for a wayhouse at ${p.id}`);
    out.push(best);
  }
  // the gates: each across the end of its road. The south one is come at from behind.
  for (const [side, place] of Object.entries(ABROAD)) {
    const j = joints.find((q) => q.id === place)!, south = side === "south", y = Math.round(j.y + (south ? 34 : -6)), x = Math.round(j.x);
    out.push({ end: { place, kind: "gate", x, y, mouth: south ? "north" : "south" }, way: south ? [{ x: j.x, y: j.y }, { x, y: y - 12 }] : [{ x: j.x, y: j.y }, { x, y: y - INSIDE }] });
  }
  return out;
}
const all = (a: number, b: number, f: (n: number) => boolean) => { for (let n = a; n <= b; n++) if (!f(n)) return false; return true; };

let made: RoadNet | null = null;
export const roadNet = (): RoadNet => (made ??= layNet());

// ---------------------------------------------------------------- the way from one place to another
export interface Route {
  id: string;
  rail: Rail;
  /** Each node passed, the two ends included, and how far along it lies. */
  nodes: { id: string; u: number }[];
  /** Each piece of road gone over, where it begins, and whether it is gone over backwards. */
  edges: { edge: RoadEdge; u: number; flip: boolean }[];
}
const routes = new Map<string, Route>();

/** The shortest way from `a` to `b`, from where one stops in the one to where one stops in the other. Throws if no road joins them (the data is at fault: tests/travel.test.ts). */
export function routeOf(a: string, b: string): Route {
  const id = `${a}>${b}`, had = routes.get(id);
  if (had) return had;
  a = goal(roadNet(), a); b = goal(roadNet(), b);
  const legs = [a, b], steps: { edge: RoadEdge; flip: boolean }[] = [];
  for (let i = 1; i < legs.length; i++) steps.push(...shortest(legs[i - 1], legs[i]));
  const end = (n: string): Pt => { const j = roadNet().nodes.get(n)!; return { x: j.x, y: j.y }; };
  const pts: Pt[] = [end(a)], nodes: Route["nodes"] = [{ id: a, u: 0 }], edges: Route["edges"] = [];
  let u = 0;
  for (const s of steps) {
    pts.push(...(s.flip ? [...s.edge.rail.pts].reverse() : s.edge.rail.pts));
    edges.push({ ...s, u });
    u += s.edge.rail.len;
    nodes.push({ id: s.flip ? s.edge.a : s.edge.b, u });
  }
  pts.push(end(b));
  // (rounding its corners shortens it by a little, and the spurs by more: everything on it is looked up afresh)
  const rail = railOf(eased(through(pts)));
  let gone = 0;
  const at = (p: Pt) => (gone = nearestAlong(rail, p, gone, Math.min(rail.len, gone + u)).u);
  for (const e of edges) { const p = e.edge.rail.pts; e.u = at(p[e.flip ? p.length - 1 : 0]); }
  for (const [i, n] of nodes.entries()) n.u = i === 0 ? 0 : i === nodes.length - 1 ? rail.len : edges[i].u;
  const made: Route = { id, rail, nodes, edges };
  routes.set(id, made);
  return made;
}

/** Two stretches of road this near each other are as good as one (px). */
const SIDE_BY_SIDE = 3.5 * TS;
/**
 * `line` without the places where it doubles back on itself. The atlas takes some roads into a town and out again the way
 * they came; whoever is only going by turns off at the town's edge.
 */
function through(line: readonly Pt[]): Pt[] {
  // (points all but on top of each other, where one road is left for the next, would read as a corner)
  const pts: Pt[] = [];
  line.forEach((p, i) => { const q = pts[pts.length - 1]; if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= 12) pts.push(p); else if (i === line.length - 1 && pts.length > 1) pts[pts.length - 1] = p; });
  let r = railOf(pts);
  for (let i = 1; i < r.pts.length - 1; i++) {
    const a = r.pts[i - 1], b = r.pts[i], c = r.pts[i + 1];
    if ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) >= -0.5 * Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y)) continue;
    // back from the turn along both legs of it, for as long as they keep together
    const u = r.at[i];
    let in_ = u - 1, out = u + 1;
    for (let s = TS; s < Math.min(u, r.len - u); s += TS) {
      const n = nearestAlong(r, along(r, u - s), u, Math.min(r.len, u + s * 1.5 + 64));
      if (n.d > SIDE_BY_SIDE) break;
      in_ = u - s; out = Math.max(u + 1, n.u);
    }
    r = railOf([...piece(r, 0, in_), ...piece(r, out, r.len)]);
    i = Math.max(0, spanAt(r, in_) - 2);
  }
  return [...r.pts];
}

function shortest(a: string, b: string): { edge: RoadEdge; flip: boolean }[] {
  const net = roadNet(), far = new Map<string, number>([[a, 0]]), by = new Map<string, RoadEdge>(), done = new Set<string>();
  for (const n of [a, b]) if (!net.nodes.has(n)) throw new Error(`no place on the roads called "${n}"`);
  for (;;) {
    let n: string | null = null;
    for (const [id, d] of far) if (!done.has(id) && (n === null || d < far.get(n)!)) n = id;
    if (n === null) throw new Error(`no road from "${a}" to "${b}"`);
    if (n === b) break;
    done.add(n);
    for (const e of net.from.get(n) ?? []) {
      const m = e.a === n ? e.b : e.a, d = far.get(n)! + e.rail.len * TOLL[e.cls];
      if (d < (far.get(m) ?? Infinity)) { far.set(m, d); by.set(m, e); }
    }
  }
  const out: { edge: RoadEdge; flip: boolean }[] = [];
  for (let n = b; n !== a;) { const e = by.get(n)!, flip = e.a === n; out.unshift({ edge: e, flip }); n = flip ? e.b : e.a; }
  return out;
}
