// The watch searching as one (sim). Those who have lost the golem near the same place share a Team: a set of spots
// round it, more of them (and further out) the more are looking, each guard taking the wedge of it nearest to them.
// No DOM, no Math.random. A team lives only as long as someone's hunt points at it (sim/pursuit.ts), and is saved with that.
//
// Where they look is where it could be: at the same distance, a place they could not see from where they lost it (round
// the corner of a house, behind a wall) comes before one they could, and the nearest doors are looked behind as well. In
// a room they look round the shelves and behind the counter.
import { PURSUIT } from "../content/combat";
import { getArea, type Actor, type World } from "../world/world";
import type { Area } from "../world/area";
import { doorOut, housesOf, roomAt } from "../world/houses";
import { actorsInRoom, roomOf } from "../world/rooms";
import { spotsIn } from "../world/zones";
import { nearestFree } from "./collision";
import { doorstep, isRoom, wayById, wayIn } from "./doors";
import { findPath, navGrid } from "./navigation";
import { portalOpen, portalStand, portalsOf } from "./portals";
import { REACTORS } from "./reactors";
import { isHome } from "../content/homes";
import { answersAt } from "./homes";
import { clearLine } from "./senses";
import type { Hunt } from "./pursuit";

type Point = { x: number; y: number };

/**
 * `door`: a door to look behind (a way out of the team's room: sim/doors.ts), standing at it. `knock`: a house to knock at, and who is in
 * and up ("": nobody, or they are abed). `house`: its door, to look behind if nobody comes to it.
 */
export interface Spot extends Point { done: boolean; by: string; door?: string; knock?: string; house?: string }

export interface Team {
  /** The room they are searching (a house, or out of doors), and the area it is in. (One looking behind a door is out of it for a while.) */
  area: string; room: string;
  /** The lead they are working from, the middle of the search, and the way the golem was going. */
  at: Point; centre: Point; dx: number; dy: number;
  spots: Spot[];
  /** Doors somebody has been behind already. */
  checked: string[];
  /** Who the spots were last shared out among. */
  crew: string;
  /** How many times the search has been widened. */
  waves: number;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const TURN = Math.PI * 2;

/** Open ground in `room` at (or right by) a point, or null. */
function open(area: Area, room: string, x: number, y: number): Point | null {
  const f = nearestFree(area, x, y, [], [8, 4]);
  return f && Math.hypot(f.x - x, f.y - y) <= 24 && roomAt(area, f.x, f.y) === room ? f : null;
}

/** Is `g` on the ground this team is searching? */
export const inRoomOf = (w: World, g: Actor, team: Team) => g.area === team.area && roomOf(w, g) === team.room;

/** Who is on this team now, wherever they have got to. */
function crewOf(w: World, team: Team): Actor[] {
  return w.actors.filter((g) => g.life?.fight?.team === team).sort((x, y) => (x.id < y.id ? -1 : 1));
}

/** Where someone on the team is, on its ground: one behind a door counts as standing at it. */
const placeOf = (w: World, g: Actor, team: Team): Point => (inRoomOf(w, g, team) ? g : g.life?.fight?.spot ?? team.centre);

/** A comrade's search that this lead belongs to, if there is one. */
export function teamNear(w: World, a: Actor, at: Point): Team | null {
  for (const g of w.actors) {
    const team = g === a ? null : g.life?.fight?.team;
    if (team && inRoomOf(w, a, team) && dist(team.at, at) <= PURSUIT.share) return team;
  }
  return null;
}

/** After a load: those who were on one team have a copy of it each. They share one again, and the spots on it (world/save.ts). */
export function regroup(actors: readonly Actor[]) {
  const teams = new Map<string, Team>();
  for (const a of actors) {
    const H = a.life?.fight;
    if (!H?.team) continue;
    const key = JSON.stringify(H.team), team = teams.get(key) ?? H.team, spot = H.spot;
    teams.set(key, team);
    H.team = team;
    if (spot) H.spot = team.spots.find((s) => s.x === spot.x && s.y === spot.y) ?? null;
  }
}

/** Join the search near their lead, or start one. Comrades who came on a call and are standing about join in too. */
export function enlist(w: World, a: Actor, H: Hunt) {
  let team = teamNear(w, a, H.at);
  if (!team) {
    const area = getArea(w, a.area), room = roomOf(w, a), ahead = isRoom(area, room) ? null : open(area, room, H.at.x + H.dx * PURSUIT.lean, H.at.y + H.dy * PURSUIT.lean);
    team = { area: a.area, room, at: { x: H.at.x, y: H.at.y }, centre: ahead ?? { x: H.at.x, y: H.at.y }, dx: H.dx, dy: H.dy, spots: [], checked: [...H.checked], crew: "", waves: 0 };
    for (const g of actorsInRoom(w, area, room)) {
      const R = g === a || g.life?.fight ? null : g.reaction;
      if (R?.urgent && R.at && dist(R.at, team.at) <= PURSUIT.share) REACTORS.get(g.kind)?.attack?.(w, g, { x: team.at.x, y: team.at.y, dx: team.dx, dy: team.dy, level: H.level });
    }
  }
  H.team = team; H.phase = "search"; H.to = null; H.spot = null; H.t = 0; H.spent = 0; H.looking = 0;
  H.mark = H.asked.length;
}

/** The nearest doors worth looking behind (a shop's, a barn's; people's houses are knocked at): the first spots of a search in the street. */
function layDoors(w: World, a: Actor, area: Area, team: Team) {
  const free = navGrid(area, a).free;
  const doors = [
    ...housesOf(area).filter((h) => !isHome(h.id)).map((h) => ({ id: wayIn(h).id, at: doorOut(h) })),
    ...portalsOf(area).filter((p) => p.door && portalOpen(w, p)).map((p) => ({ id: p.id, at: portalStand(p, free) ?? doorstep(wayById(area, p.id)!) })),
  ].filter((d) => !team.checked.includes(d.id) && dist(d.at, team.at) <= PURSUIT.doorsWithin)
    .sort((p, q) => dist(p.at, team.at) - dist(q.at, team.at) || (p.id < q.id ? -1 : 1));
  for (const { id, at } of doors.slice(0, PURSUIT.doors)) {
    team.checked.push(id);
    team.spots.push({ x: at.x, y: at.y, done: false, by: "", door: id });
  }
}

/** Houses near by: whoever is in may have seen it from the window, or be in there because of it; or it is, and nobody is. */
function layKnocks(w: World, area: Area, team: Team) {
  const doors = housesOf(area).filter((h) => isHome(h.id)).map((h) => ({ id: wayIn(h).id, room: h.id, at: doorOut(h) }))
    .filter((d) => !team.checked.includes(d.id) && dist(d.at, team.at) <= PURSUIT.knockWithin)
    .sort((p, q) => dist(p.at, team.at) - dist(q.at, team.at) || (p.id < q.id ? -1 : 1));
  for (const { id, room, at } of doors.slice(0, PURSUIT.knocks)) {
    team.checked.push(id);
    const p = open(area, area.id, at.x, at.y + 6);
    if (p) team.spots.push({ x: p.x, y: p.y, done: false, by: "", knock: answersAt(w, area, room)?.id ?? "", house: id });
  }
}

/** A room: a few of its places as far apart as can be, starting with the furthest from the way in. */
function layRoom(area: Area, team: Team) {
  const places = spotsIn(area, team.room).filter((s) => s.kind !== "door").map((s) => nearestFree(area, s.x, s.y, [], [8, 4])).filter((p): p is Point => !!p);
  while (team.spots.length < 3 && places.length) {
    const from = [team.at, ...team.spots], gap = (p: Point) => Math.min(...from.map((q) => dist(p, q)));
    const best = places.reduce((p, q) => (gap(q) > gap(p) ? q : p));
    if (gap(best) < 28) break;
    team.spots.push({ x: best.x, y: best.y, done: false, by: "" });
  }
}

/** Lay out spots until there are `want` (not counting doors): ring on ring round the middle, ahead of the golem's way first. */
function lay(w: World, a: Actor, team: Team, want: number) {
  const area = getArea(w, a.area), base = Math.atan2(team.dy, team.dx);
  if (isRoom(area, team.room)) { if (!team.spots.length) layRoom(area, team); return; }
  if (!team.spots.length) { layDoors(w, a, area, team); layKnocks(w, area, team); }
  const known = new Set(team.spots.map((s) => `${s.x},${s.y}`));
  let laid = team.spots.filter((s) => !s.door && s.knock === undefined).length;
  for (let ring = 1; ring <= PURSUIT.rings && laid < want; ring++) {
    const n = Math.round(TURN * ring), radius = ring * PURSUIT.spacing;
    const found: { p: Point; hidden: boolean }[] = [];
    for (let i = 0; i < n; i++) {
      // 0, +1, -1, +2, -2 ...: a ring only partly used leans the way it was heading
      const turn = (i % 2 ? (i + 1) / 2 : -i / 2) * (TURN / n);
      const p = open(area, team.room, team.centre.x + Math.cos(base + turn) * radius, team.centre.y + Math.sin(base + turn) * radius);
      if (p) found.push({ p, hidden: !clearLine(area, team.at.x, team.at.y, p.x, p.y) });
    }
    // (what they could not have seen from where they lost it, before what they could)
    for (const { p } of [...found.filter((f) => f.hidden), ...found.filter((f) => !f.hidden)]) {
      if (laid >= want) break;
      if (known.has(`${p.x},${p.y}`) || team.spots.some((s) => dist(s, p) < PURSUIT.spacing / 2)) continue;
      // (not somewhere over a wall or a river that is a long way round)
      const path = findPath(w, a, { x: p.x, y: p.y, range: 2 }, false);
      if (!path) continue;
      let walk = 0, from: Point = a;
      for (const q of path) { walk += dist(from, q); from = q; }
      if (walk > dist(a, p) * 1.6 + PURSUIT.spacing) continue;
      known.add(`${p.x},${p.y}`);
      team.spots.push({ x: p.x, y: p.y, done: false, by: "" });
      laid++;
    }
  }
}

/**
 * Share the spots still to check among the crew: cut into equal wedges round the middle, and each wedge given to
 * whoever is best placed for it, so nobody crosses the search to reach a spot a comrade is standing beside.
 */
function share(w: World, team: Team, crew: Actor[]) {
  const c = team.centre, bearing = (p: Point) => (Math.atan2(p.y - c.y, p.x - c.x) + TURN) % TURN;
  const left = team.spots.filter((s) => !s.done).sort((a, b) => bearing(a) - bearing(b));
  if (!left.length || !crew.length) return;
  const folk = crew.map((g) => ({ id: g.id, at: placeOf(w, g, team) })).sort((a, b) => bearing(a.at) - bearing(b.at) || (a.id < b.id ? -1 : 1));
  const n = folk.length;
  let best: Spot[][] = [], cost = Infinity;
  // every place the cuts could start, and every turn of who takes which
  for (let start = 0; start < left.length; start++) {
    const wedges = folk.map((_, k) => left.slice(Math.floor((k * left.length) / n), Math.floor(((k + 1) * left.length) / n)));
    for (let turn = 0; turn < n; turn++) {
      const given = folk.map((_, k) => wedges[(k + turn) % n]);
      // (the worst-placed counts for most: no one long trek to spare the others a few steps)
      const d = folk.reduce((sum, g, k) => sum + (given[k].length ? Math.min(...given[k].map((s) => dist(g.at, s))) ** 2 : 0), 0);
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
  const crew = crewOf(w, team), names = crew.map((g) => g.id).join();
  if (names !== team.crew) {
    team.crew = names;
    lay(w, a, team, Math.min(PURSUIT.spotsMax, Math.max(PURSUIT.spotsMin, crew.length * PURSUIT.spotsEach)));
    share(w, team, crew);
  }
  let left = team.spots.filter((s) => !s.done);
  // all looked at, and the thing was bad enough to keep at it: further out
  const H = a.life!.fight!;
  while (!left.length && team.waves < PURSUIT.waves[H.level] && H.spent < PURSUIT.patience[H.level]) {
    team.waves++;
    lay(w, a, team, team.spots.filter((s) => !s.door && s.knock === undefined).length + PURSUIT.spotsMin);
    share(w, team, crew);
    left = team.spots.filter((s) => !s.done);
  }
  if (!left.length) return null;
  let mine = left.filter((s) => s.by === a.id);
  if (!mine.length && left.length >= crew.length) { share(w, team, crew); mine = left.filter((s) => s.by === a.id); }
  if (!mine.length) return "wait";
  return mine.reduce((p, q) => (dist(a, q) < dist(a, p) ? q : p));
}
