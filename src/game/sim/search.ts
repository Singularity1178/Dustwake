// The watch searching as one (sim). Those who have lost the golem near the same place share a Team: a set of spots
// round it, more of them (and further out) the more are looking, each guard taking the wedge of it nearest to them.
// No DOM, no Math.random, nothing saved: a team lives only as long as someone's hunt points at it (sim/pursuit.ts).
import { PURSUIT } from "../content/combat";
import { getArea, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import type { Area } from "../world/area";
import { nearestFree } from "./collision";
import { findPath } from "./navigation";
import { REACTORS } from "./reactors";
import type { Hunt } from "./pursuit";

type Point = { x: number; y: number };

export interface Spot extends Point { done: boolean; by: string }

export interface Team {
  /** The lead they are working from, the middle of the search, and the way the golem was going. */
  at: Point; centre: Point; dx: number; dy: number;
  spots: Spot[];
  /** Who the spots were last shared out among. */
  crew: string;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const TURN = Math.PI * 2;

function open(area: Area, x: number, y: number): Point | null {
  const f = nearestFree(area, x, y, [], [8, 4]);
  return f && Math.hypot(f.x - x, f.y - y) <= 24 ? f : null;
}

/** Who is on this team now. */
function crewOf(w: World, a: Actor, team: Team): Actor[] {
  return actorsIn(w, a.area).filter((g) => g.area === a.area && g.life?.fight?.team === team).sort((x, y) => (x.id < y.id ? -1 : 1));
}

/** A comrade's search that this lead belongs to, if there is one. */
export function teamNear(w: World, a: Actor, at: Point): Team | null {
  for (const g of actorsIn(w, a.area)) {
    const team = g === a || g.area !== a.area ? null : g.life?.fight?.team;
    if (team && dist(team.at, at) <= PURSUIT.share) return team;
  }
  return null;
}

/** Join the search near their lead, or start one. Comrades who came on a call and are standing about join in too. */
export function enlist(w: World, a: Actor, H: Hunt) {
  let team = teamNear(w, a, H.at);
  if (!team) {
    const area = getArea(w, a.area), ahead = open(area, H.at.x + H.dx * PURSUIT.lean, H.at.y + H.dy * PURSUIT.lean);
    team = { at: { x: H.at.x, y: H.at.y }, centre: ahead ?? { x: H.at.x, y: H.at.y }, dx: H.dx, dy: H.dy, spots: [], crew: "" };
    for (const g of actorsIn(w, a.area)) {
      const R = g === a || g.area !== a.area || g.life?.fight ? null : g.reaction;
      if (R?.urgent && R.at && dist(R.at, team.at) <= PURSUIT.share) REACTORS.get(g.kind)?.attack?.(w, g, { x: team.at.x, y: team.at.y, dx: team.dx, dy: team.dy });
    }
  }
  H.team = team; H.phase = "search"; H.to = null; H.spot = null; H.t = 0; H.spent = 0; H.looking = 0;
}

/** Lay out spots until there are `want`: ring on ring round the middle, ahead of the golem's way first. */
function lay(w: World, a: Actor, team: Team, want: number) {
  const area = getArea(w, a.area), base = Math.atan2(team.dy, team.dx);
  const known = new Set(team.spots.map((s) => `${s.x},${s.y}`));
  for (let ring = 1; ring <= PURSUIT.rings && team.spots.length < want; ring++) {
    const n = Math.round(TURN * ring), radius = ring * PURSUIT.spacing;
    for (let i = 0; i < n && team.spots.length < want; i++) {
      // 0, +1, -1, +2, -2 ...: a ring only partly used leans the way it was heading
      const turn = (i % 2 ? (i + 1) / 2 : -i / 2) * (TURN / n);
      const p = open(area, team.centre.x + Math.cos(base + turn) * radius, team.centre.y + Math.sin(base + turn) * radius);
      if (!p || known.has(`${p.x},${p.y}`) || team.spots.some((s) => dist(s, p) < PURSUIT.spacing / 2)) continue;
      // (not somewhere over a wall or a river that is a long way round)
      const path = findPath(w, a, { x: p.x, y: p.y, range: 2 }, false);
      if (!path) continue;
      let walk = 0, from: Point = a;
      for (const q of path) { walk += dist(from, q); from = q; }
      if (walk > dist(a, p) * 1.6 + PURSUIT.spacing) continue;
      known.add(`${p.x},${p.y}`);
      team.spots.push({ x: p.x, y: p.y, done: false, by: "" });
    }
  }
}

/**
 * Share the spots still to check among the crew: cut into equal wedges round the middle, and each wedge given to
 * whoever is best placed for it, so nobody crosses the search to reach a spot a comrade is standing beside.
 */
function share(team: Team, crew: Actor[]) {
  const c = team.centre, bearing = (p: Point) => (Math.atan2(p.y - c.y, p.x - c.x) + TURN) % TURN;
  const left = team.spots.filter((s) => !s.done).sort((a, b) => bearing(a) - bearing(b));
  if (!left.length || !crew.length) return;
  const folk = crew.slice().sort((a, b) => bearing(a) - bearing(b) || (a.id < b.id ? -1 : 1));
  const n = folk.length;
  let best: Spot[][] = [], cost = Infinity;
  // every place the cuts could start, and every turn of who takes which
  for (let start = 0; start < left.length; start++) {
    const wedges = folk.map((_, k) => left.slice(Math.floor((k * left.length) / n), Math.floor(((k + 1) * left.length) / n)));
    for (let turn = 0; turn < n; turn++) {
      const given = folk.map((_, k) => wedges[(k + turn) % n]);
      // (the worst-placed counts for most: no one long trek to spare the others a few steps)
      const d = folk.reduce((sum, g, k) => sum + (given[k].length ? Math.min(...given[k].map((s) => dist(g, s))) ** 2 : 0), 0);
      if (d < cost) { cost = d; best = given; }
    }
    left.push(left.shift()!);
  }
  best.forEach((wedge, k) => wedge.forEach((s) => { s.by = folk[k].id; }));
}

/**
 * The next spot for `a` to check: the nearest still unchecked in their share. "wait": none for them, but comrades are
 * still looking. Null: the search is over.
 */
export function nextSpot(w: World, a: Actor, team: Team): Spot | "wait" | null {
  const crew = crewOf(w, a, team), names = crew.map((g) => g.id).join();
  if (names !== team.crew) {
    team.crew = names;
    lay(w, a, team, Math.min(PURSUIT.spotsMax, Math.max(PURSUIT.spotsMin, crew.length * PURSUIT.spotsEach)));
    share(team, crew);
  }
  const left = team.spots.filter((s) => !s.done);
  if (!left.length) return null;
  let mine = left.filter((s) => s.by === a.id);
  if (!mine.length && left.length >= crew.length) { share(team, crew); mine = left.filter((s) => s.by === a.id); }
  if (!mine.length) return "wait";
  return mine.reduce((p, q) => (dist(a, q) < dist(a, p) ? q : p));
}
