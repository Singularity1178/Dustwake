// The timetable: where everybody on the roads is, at any hour of any day (pure; no World, no area, no DOM).
//
// A row of content/travel.ts is a journey made over and over. Its n-th party is worked out whole from the row, the number
// and the world's seed: when it sets out, where it stops at noon, which halt or which town it sleeps in, how long it is
// there, and when it is home. Nothing about it is stored and nothing ticks. There are fifty to eighty parties out in the
// Empire at any hour, and the ones nobody is near cost a look at a table. sim/travel.ts makes actors of a party when the
// golem comes near it, and lets them go again when it leaves.
//
// A journey is a list of SEGMENTS, each with the clock it runs from and to:
//
//   road   from one point of a route to another (px along it: world/roads.ts).
//   halt   by the road (wayside.ts): an hour at noon, or the night.
//   stay   in a place: at a wayhouse, or about the streets where there are streets.
//
// The clock is seconds of calendar time, `world.day` x DAY_SECONDS: one to the in-game minute.
// Docs: docs/sim/travel.md.
import { PLOTS } from "../content/kingdom";
import { DAY_SECONDS, hash01 } from "../content/daycycle";
import { BEYOND, CARGO, HITCH, PARTIES, ROAD_HOURS, TRIPS, type CargoId, type PartyDef, type TripDef } from "../content/travel";
import { ROAD_GOLEM_LINES } from "../content/roadfolk";
import { VILLAGES } from "../content/villages";
import { hash2 } from "../core/rng";
import { halts, type Halt, type Pitch } from "../wayside";
import { along, nearestAlong, roadNet, routeOf, type Route } from "../world/roads";

const HOUR = DAY_SECONDS / 24;
export const clockAt = (day: number) => day * DAY_SECONDS;

interface SegBase { t0: number; t1: number; /** The way being followed, and how far along it its first end and its last are. */ route: Route; u0: number; u1: number; /** Which stop of the journey was the last one left. */ leg: number }
export interface RoadSeg extends SegBase { kind: "road" }
export interface HaltSeg extends SegBase { kind: "halt"; halt: Halt; night: boolean }
export interface StaySeg extends SegBase {
  kind: "stay"; place: string;
  /** Nobody sees them while they are there (a wayhouse, past a gate). */
  hidden: boolean;
  /** They are about to set out (`first`), or this is where it ends (`last`). */
  first?: boolean; last?: boolean;
}
export type Seg = RoadSeg | HaltSeg | StaySeg;

export interface Journey {
  /** Row and number: "elms_carrier.12". */
  key: string;
  trip: TripDef; party: PartyDef; n: number;
  t0: number; t1: number;
  segs: readonly Seg[];
}

/** How long a party is from its head to its tail (px). */
export const lengthOf = (p: PartyDef) => p.members.reduce((m, q) => Math.max(m, q.back), 0) + 24;
/** What pulls the `rig`-th of a party: its beasts, or whoever goes in front of a handcart. */
export function pullersOf(p: PartyDef, rig: number): number[] {
  const beasts = p.members.flatMap((m, i) => (m.is === "beast" && m.pulls === rig ? [i] : []));
  if (beasts.length) return beasts;
  const ahead = p.members.map((m, i) => ({ m, i })).filter(({ m }) => m.is === "person" && m.on === undefined && m.back < p.members[rig].back);
  return ahead.length ? [ahead.reduce((q, r) => (r.m.back > q.m.back ? r : q)).i] : [];
}
/** How far behind a party's head the middle of a team is (px): halfway between what is pulled and what pulls it. */
export function teamBack(p: PartyDef, rig: number): number {
  const q = pullersOf(p, rig)[0];
  return q === undefined ? p.members[rig].back : (p.members[rig].back + p.members[q].back) / 2;
}
/** How far behind its head each of a party's wagons stands (px). */
const rigsOf = (p: PartyDef) => p.members.flatMap((m, i) => (m.is === "rig" ? [teamBack(p, i) + HITCH[m.kind].side / 2] : []));
/** ...and the middle of them all: that is what draws up by the fire. None: 0. */
export const wheelsOf = (p: PartyDef) => { const r = rigsOf(p); return r.reduce((n, b) => n + b, 0) / Math.max(1, r.length); };
/**
 * How far along its way a party's head is as it sets out from the end of a street (px). A wagon is where it was left,
 * which is as far from the end as it was behind the head when it came; what pulls it has gone round to the other side.
 */
const headAt = (p: PartyDef) => { const r = rigsOf(p); return r.length ? 2 * r[0] : lengthOf(p); };
/** Do journeys to this place end out of sight? */
export const hides = (place: string) => roadNet().ends.has(place);
/** Is there something they cannot take through a door with them? */
export const hasBulk = (p: PartyDef) => p.members.some((m) => m.is !== "person");

const TOWNS = new Set(PLOTS.map((p) => p.id));
/** Where a road passes somewhere a bed can be had: a town on it, or the crossroads and the square of Westwake. */
function beds(r: Route): { place: string; u: number }[] {
  return r.nodes.slice(1, -1).flatMap((n) => (TOWNS.has(n.id) ? [{ place: n.id, u: n.u }] : n.id === "westwake" || n.id === crossroads() ? [{ place: "westwake.stable", u: n.u }] : []));
}
let cross: string | null = null;
/** The node outside Westwake's East Gate. */
const crossroads = () => (cross ??= roadNet().edges.filter((e) => e.road === "high").slice(-1)[0].b);

let byEdge: Map<string, Halt[]> | null = null;
const haltsBy = () => {
  if (!byEdge) { byEdge = new Map(); for (const h of halts()) byEdge.set(h.edge, [...(byEdge.get(h.edge) ?? []), h]); }
  return byEdge;
};

export interface HaltOn { halt: Halt; u: number }
const haltsOf = new Map<string, HaltOn[]>();
/** The halts along a route, in order. */
export function haltsOn(r: Route): readonly HaltOn[] {
  const had = haltsOf.get(r.id);
  if (had) return had;
  const out: HaltOn[] = [];
  // (looked for over the whole of each road's stretch: a way that goes by a town leaves out the piece of road into it)
  r.edges.forEach(({ edge, u }, i) => {
    const end = r.edges[i + 1]?.u ?? r.rail.len;
    for (const halt of haltsBy().get(edge.id) ?? []) {
      const n = nearestAlong(r.rail, along(edge.rail, halt.u), Math.max(0, u - 160), Math.min(r.rail.len, end + 160));
      if (n.d < 24) out.push({ halt, u: n.u });
    }
  });
  out.sort((a, b) => a.u - b.u);
  haltsOf.set(r.id, out);
  return out;
}
/** How far along `r` somebody on `pitch` is, and which side of them the stand is on (px to the right). */
export function pitchOn(r: Route, pitch: Pitch, near: number): { u: number; off: number } {
  const on = r.edges.find((e) => e.edge.id === pitch.edge)!, n = nearestAlong(r.rail, along(on.edge.rail, pitch.u), Math.max(0, near - 800), Math.min(r.rail.len, near + 800));
  return { u: n.u, off: on.flip ? -pitch.off : pitch.off };
}

// ---------------------------------------------------------------- one journey
/** How long before they set out they are seen getting ready, where anybody can see: time to load a wagon and put the horses to it (s). */
const READY = 1.75 * HOUR;
/** What chance goes by for a row: its name, so that a row put in or taken out leaves everybody else's journeys as they were. */
const marks = new Map(TRIPS.map((t) => [t.id, Math.floor(hash01(t.id, 17) * 1e6) * 97]));
/** When the n-th party of a row sets out. */
const startOf = (trip: TripDef, n: number, seed: number) => clockAt(trip.day + n * trip.every) + (trip.hour + 0.2 * (hash2(marks.get(trip.id)!, n, seed + 901) * 2 - 1)) * HOUR;
/** Comes home to somewhere that can be seen, with a cart or a beast: that stands there until it goes out again. */
export const keepsAtHome = (trip: TripDef) => !trip.strangers && !hides(trip.path[0].at) && trip.path[trip.path.length - 1].at === trip.path[0].at && hasBulk(PARTIES[trip.party]);

function plan(trip: TripDef, n: number, seed: number): Journey {
  const party: PartyDef = PARTIES[trip.party], tail = lengthOf(party), segs: Seg[] = [], mark = marks.get(trip.id)!;
  // (the first of them is when they set out)
  let k = 1;
  /** A little early, a little late: -1..1, another every time it is asked. */
  const odd = () => hash2(mark + k++, n, seed + 901) * 2 - 1;
  const dayOf = (t: number) => Math.floor(t / DAY_SECONDS);
  const at = (day: number, hour: number) => day * DAY_SECONDS + hour * HOUR;
  const add = (s: Seg) => { if (s.t1 > s.t0) segs.push(s); };
  let t = startOf(trip, n, seed);
  const start = t;
  const { path } = trip;
  // (whoever sets out from a place that can be seen is seen getting ready to)
  if (!hides(path[0].at)) { const r = routeOf(path[0].at, path[1].at); add({ kind: "stay", place: path[0].at, hidden: false, first: true, t0: t - READY, t1: t, route: r, u0: headAt(party), u1: headAt(party), leg: 0 }); }

  const travel = (from: string, to: string, leg: number) => {
    let cur = from, route = routeOf(from, to), u = hides(from) ? 0 : headAt(party), rested = -1;
    for (;;) {
      const end = route.rail.len + (hides(to) ? tail : 0), today = dayOf(t), S = party.pace;
      if (party.through) { add({ kind: "road", route, u0: u, u1: end, t0: t, t1: t + (end - u) / S, leg }); t += (end - u) / S; return; }
      const stop = at(today, ROAD_HOURS.stop + 0.7 * odd()), last = u + S * (stop - t);
      const ahead = haltsOn(route).filter((h) => h.u > u + 220);
      // ---- noon, if they have been at it since morning and have a good way to go
      const noon = at(today, ROAD_HOURS.noon + 0.5 * odd()), there = u + S * (noon - t);
      if (rested !== today && t < noon - 2.4 * HOUR && end - there > S * 2 * HOUR) {
        rested = today;
        const h = ahead.filter((q) => Math.abs(q.u - there) < S * 1.5 * HOUR).sort((a, b) => Math.abs(a.u - there) - Math.abs(b.u - there))[0];
        if (h) {
          const a = t + (h.u - u) / S, b = a + (ROAD_HOURS.noonFor + 0.2 * odd()) * HOUR;
          add({ kind: "road", route, u0: u, u1: h.u, t0: t, t1: a, leg });
          add({ kind: "halt", halt: h.halt, night: false, route, u0: h.u, u1: h.u, t0: a, t1: b, leg });
          t = b; u = h.u;
          continue;
        }
      }
      // ---- there tonight?
      if (end <= last + S * 1.1 * HOUR) { add({ kind: "road", route, u0: u, u1: end, t0: t, t1: t + (end - u) / S, leg }); t += (end - u) / S; return; }
      // ---- a bed, if there is one to be had about now, or the last halt before dark
      const morning = at(today + 1, ROAD_HOURS.off + 0.5 * odd());
      const bed = trip.rough ? undefined : beds(route).filter((b) => b.u > u + S * 2 * HOUR && b.u <= last + S * 0.8 * HOUR && b.u > last - S * 3.5 * HOUR).pop();
      if (bed) {
        const r = routeOf(cur, bed.place), e = r.rail.len + (hides(bed.place) ? tail : 0), b = t + (e - Math.min(u, e - 1)) / S;
        add({ kind: "road", route: r, u0: u, u1: e, t0: t, t1: b, leg });
        add({ kind: "stay", place: bed.place, hidden: hides(bed.place), route: r, u0: e, u1: e, t0: b, t1: morning, leg });
        t = morning; cur = bed.place; route = routeOf(cur, to); u = hides(cur) ? 0 : headAt(party);
        continue;
      }
      const h = ahead.filter((q) => q.u <= last + S * 0.5 * HOUR).pop() ?? ahead[0];
      if (!h) { add({ kind: "road", route, u0: u, u1: end, t0: t, t1: t + (end - u) / S, leg }); t += (end - u) / S; return; }
      const a = t + (h.u - u) / S;
      add({ kind: "road", route, u0: u, u1: h.u, t0: t, t1: a, leg });
      add({ kind: "halt", halt: h.halt, night: true, route, u0: h.u, u1: h.u, t0: a, t1: Math.max(morning, a + 3 * HOUR), leg });
      t = Math.max(morning, a + 3 * HOUR); u = h.u;
    }
  };
  for (let i = 1; i < path.length; i++) {
    travel(path[i - 1].at, path[i].at, i - 1);
    const s = path[i], r = segs[segs.length - 1].route, u = segs[segs.length - 1].u1, last = i === path.length - 1;
    let out = t + (s.hours ?? 0.5) * HOUR * (1 + 0.08 * odd());
    if (last) {
      // (what is kept at home stands there until it goes out again; whoever only walked goes in at a door)
      if (!hides(s.at)) out = keepsAtHome(trip) ? Math.max(out, startOf(trip, n + 1, seed) - READY) : t + 0.6 * HOUR;
      else out = t;
    } else if (!party.through) {
      const h = (out / HOUR) % 24;
      if (h > 14.5 || h < ROAD_HOURS.off - 0.6) out = at(dayOf(out) + (h > 14.5 ? 1 : 0), ROAD_HOURS.off + 0.3 + 0.5 * odd());
    }
    add({ kind: "stay", place: s.at, hidden: hides(s.at), route: r, u0: u, u1: u, t0: t, t1: out, leg: last ? i - 1 : i, ...(last && { last: true }) });
    t = out;
  }
  return { key: `${trip.id}.${n}`, trip, party, n, t0: segs[0]?.t0 ?? start, t1: t, segs };
}

// ---------------------------------------------------------------- all of them
/** Journeys worked out so far, by world seed and key. Thrown away whole when there are this many. */
const KEEP = 4000;
const planned = new Map<string, Journey>();
/** The longest a journey of each row takes (days), from the first of them. */
const longest = new Map<string, number>();

export function journey(seed: number, row: number, n: number): Journey {
  const trip = TRIPS[row], id = `${seed}:${trip.id}.${n}`;
  let j = planned.get(id);
  if (!j) { if (planned.size > KEEP) { planned.clear(); berths.clear(); } j = plan(trip, n, seed); planned.set(id, j); }
  return j;
}
const rowOf = new Map(TRIPS.map((t, i) => [t.id, i]));
/** The journey with this key. Null: no such row (a save from before it was taken out). */
export function journeyOf(seed: number, key: string): Journey | null {
  const dot = key.lastIndexOf("."), row = rowOf.get(key.slice(0, dot));
  return row === undefined ? null : journey(seed, row, Number(key.slice(dot + 1)));
}

/** Every party on the roads at clock `t`. */
export function journeysAt(seed: number, t: number): Journey[] {
  const out: Journey[] = [];
  TRIPS.forEach((trip, row) => {
    const newest = Math.floor((t / DAY_SECONDS - trip.day - trip.hour / 24) / trip.every) + 1;
    let days = longest.get(trip.id);
    if (days === undefined) { const j = journey(seed, row, newest); longest.set(trip.id, days = (j.t1 - j.t0) / DAY_SECONDS + 1.5); }
    for (let n = newest; n >= newest - 1 - Math.ceil(days / trip.every); n--) { const j = journey(seed, row, n); if (t >= j.t0 && t < j.t1) out.push(j); }
  });
  return out;
}

/** The part of its journey a party is on at clock `t` (the first, or the last, outside it). */
export function segAt(j: Journey, t: number): number {
  let i = 0;
  while (i < j.segs.length - 1 && t >= j.segs[i].t1) i++;
  return i;
}

/** How many parties take turns at a row, each of them always the same people. One whose people are strangers has no end of them. */
const crews = new Map<string, number>();
export function crewsOf(seed: number, row: number): number {
  const trip = TRIPS[row], id = `${seed}:${row}`;
  let k = crews.get(id);
  if (k === undefined) {
    // (out for so long that the next ones are due to leave before they are back: another crew makes that journey)
    const j = journey(seed, row, 0), last = j.segs[j.segs.length - 1], back = last.kind === "stay" && last.last ? last.t0 : j.t1;
    crews.set(id, k = Math.floor((back - j.t0) / DAY_SECONDS / trip.every + 0.35) + 1);
  }
  return k;
}

/** Whose journey it is: the same people's whenever their turn comes round, or, if they are strangers, this party's and nobody else's. */
export const crewOf = (seed: number, j: Journey) => (j.trip.strangers ? j.key : `${j.trip.id}.${j.n % crewsOf(seed, rowOf.get(j.trip.id)!)}`);

// ---------------------------------------------------------------- in words
const NAMES: Record<string, string> = { ...BEYOND, ...Object.fromEntries([...PLOTS, ...VILLAGES].map((p) => [p.id, p.name])) };
/** What a place is called: "ELMSFORD". */
export const placeName = (id: string): string => NAMES[id] ?? (id.startsWith("westwake") ? "WESTWAKE" : id.toUpperCase());
/** Where they are going, and with what: the stop they are on the way to, or about to set out for. */
export function boundFor(j: Journey, t: number): { to: string; load: CargoId | null; home: boolean } {
  const s = j.segs[segAt(j, t)], path = j.trip.path, leg = Math.min(s.leg, path.length - 2);
  return { to: path[leg + 1].at, load: path[leg].load ?? null, home: leg === path.length - 2 && path[leg + 1].at === path[0].at };
}
/** What somebody on a journey has to say about it to a golem that comes up to them (sim/folk.ts: folkTalk). */
export function tripLines(seed: number, key: string, t: number): string[] {
  const j = journeyOf(seed, key);
  if (!j) return [];
  const s = j.segs[segAt(j, t)], { to, load, home } = boundFor(j, t), L = ROAD_GOLEM_LINES;
  const at = s.kind === "halt" ? (s.night ? L.night : L.noon) : [];
  return [...at, ...L.to, ...(home ? L.home : []), ...(load ? L.load : [])].map((l) => l.replace("{to}", placeName(to)).replace("{load}", load ? CARGO[load].name.toUpperCase() : ""));
}

/** What is taken up where a party stops: one of a halt's pitches, lengths of a street for its wagons, places to tie its beasts. */
export type Room = "pitch" | "street" | "ties";
/** One length of street (px). */
export const BAY = 120;
const NEEDS: Record<Room, (p: PartyDef) => number> = {
  pitch: () => 1,
  street: (p) => (rigsOf(p).length ? Math.ceil((lengthOf(p) - 12) / BAY) : 0),
  ties: (p) => p.members.filter((m) => m.is === "beast").length,
};
const placeOf = (s: Seg) => (s.kind === "halt" ? s.halt.id : s.kind === "stay" && !s.hidden ? s.place : null);
/** What is kept at a place has a place of its own there, the first ones, in the order of the table. `row`: up to that one; absent: all of it. */
function kept(place: string, room: Room, row = TRIPS.length): number {
  let n = 0;
  for (let i = 0; i < row; i++) if (TRIPS[i].path[0].at === place && keepsAtHome(TRIPS[i])) n += NEEDS[room](PARTIES[TRIPS[i].party]);
  return n;
}
const berths = new Map<string, number>();
/**
 * Where a party is put where several may stop at once. At home: its own place. Elsewhere: the first room big enough that
 * is free when it arrives, in order of arrival. The same whoever asks, and whenever.
 */
export function berth(seed: number, j: Journey, i: number, room: Room): number {
  const s = j.segs[i], id = `${seed}:${j.key}/${i}/${room}`, had = berths.get(id), where = placeOf(s), size = NEEDS[room](j.party);
  if (had !== undefined) return had;
  if (where === null || !size) return 0;
  const home = (q: Seg, o: Journey) => q.kind === "stay" && q.place === o.trip.path[0].at && keepsAtHome(o.trip);
  let b = home(s, j) ? kept(where, room, rowOf.get(j.trip.id)) : kept(where, room);
  if (!home(s, j)) {
    const taken = new Set<number>();
    for (const o of journeysAt(seed, s.t0)) {
      const k = segAt(o, s.t0), q = o.segs[k], n = NEEDS[room](o.party);
      if (o === j || !n || placeOf(q) !== where || home(q, o) || q.t0 > s.t0 || (q.t0 === s.t0 && o.key > j.key)) continue;
      for (let c = berth(seed, o, k, room), m = 0; m < n; m++) taken.add(c + m);
    }
    while (Array.from({ length: size }, (_, m) => taken.has(b + m)).some(Boolean)) b++;
  }
  berths.set(id, b);
  return b;
}
/** The pitch a party has at a halt, and how many have it already (they share its fire). */
export function pitchFor(seed: number, j: Journey, i: number): { pitch: Pitch; rank: number } {
  const s = j.segs[i] as HaltSeg, b = berth(seed, j, i, "pitch"), n = s.halt.pitches.length;
  return { pitch: s.halt.pitches[b % n], rank: Math.floor(b / n) };
}

/**
 * Where the head of a party begins and ends a segment, now that it is known which pitch they have and what room there is
 * in the street. Its wagons are what draws up by a fire, not its head.
 */
export function spanOf(seed: number, j: Journey, i: number): [number, number] {
  const s = j.segs[i];
  const stop = (k: number, u: number, out: boolean) => {
    const q = j.segs[k];
    if (q?.kind === "halt") return pitchOn(s.route, pitchFor(seed, j, k).pitch, q.u0).u + wheelsOf(j.party);
    if (q?.kind !== "stay" || q.hidden) return u;
    const back = berth(seed, j, k, "street") * BAY;
    return out ? headAt(j.party) + back : Math.max(s.route.rail.len - back, 40);
  };
  if (s.kind === "road") { const a = stop(i - 1, s.u0, true); return [a, Math.max(a + 24, stop(i + 1, s.u1, false))]; }
  const u = stop(i, s.u0, s.kind === "stay" && !!s.first);
  return [u, u];
}

/** Where the head of a party is at clock `t`. */
export function whereAt(seed: number, j: Journey, t: number): { i: number; u: number; x: number; y: number } {
  const i = segAt(j, t), s = j.segs[i], [a, b] = spanOf(seed, j, i), k = Math.max(0, Math.min(1, (t - s.t0) / (s.t1 - s.t0))), u = a + (b - a) * k;
  const p = along(s.route.rail, Math.max(0, Math.min(s.route.rail.len, u)));
  return { i, u, x: p.x, y: p.y };
}
