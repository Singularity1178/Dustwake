// Which workstations a craft order may use, and which one a body goes to. Pure
// sim, shared by the order screen (what to offer) and the order itself (where
// to go), so the two never disagree.
//
// A choice is a zone (or anywhere) and then one of: a particular station, any
// station of one kind ("ANY ANVIL"), or any station at all. The zone narrows
// all three.
import { propDef, propReach } from "../content/props";
import { CRAFT_RECIPES, STATIONS, STATION_IDS, STATION_REQUIRES, craftRecipesFor, type CraftRecipe, type StationId } from "../content/crafting";
import type { Actor, World } from "../world/world";
import type { Point, PropRef } from "../world/jobs";
import { craftEntry, craftLocked, type CraftEntry } from "./crafting";
import { craftSources } from "./storage";
import { findPath } from "./navigation";
import { zoneHolds, zoneWithId } from "./places";
import { meansOf, routeHops } from "./routes";
import { stationOptions, zonesHolding, type PropOption } from "./orders";
import type { PlayerZone } from "../world/playerZones";

export interface StationQuery {
  /** Only this one. */
  station?: PropRef | null;
  /** Only this kind (content/crafting.ts: STATIONS). */
  kind?: StationId;
  /** Only those standing in this player zone (World.zoning). */
  zone?: number;
}

export const kindOf = (o: PropOption): StationId | undefined => propDef(o.kind).station;

/** Does the station stand in the zone (no zone asked: yes)? A zone that is gone holds nothing. */
function inChosenZone(w: World, o: PropOption, zone: number | undefined): boolean {
  if (zone === undefined) return true;
  const z = zoneWithId(w.zoning, zone), p = w.areas.get(o.area)?.prop(o.ref.prop);
  return !!z && !!p && zoneHolds(z, o.area, p.x, p.y);
}

/** The stations `a` can get to, in the places the golem has been, that answer the query. */
export function matchingStations(w: World, a: Actor, q: StationQuery = {}): PropOption[] {
  return stationOptions(w, a).filter((o) =>
    (!q.station || (o.ref.area === q.station.area && o.ref.prop === q.station.prop))
    && (!q.kind || kindOf(o) === q.kind)
    && inChosenZone(w, o, q.zone));
}

/**
 * What `a` has to craft with at a station anywhere: its own pack plus the storage beside that station (craftSources
 * looks for storage in the crafter's area, so it is asked as if the crafter stood in the station's).
 */
function sourcesAt(w: World, a: Actor, o: PropOption) {
  const there = { ...a, area: o.area }, prop = w.areas.get(o.area)?.prop(o.ref.prop);
  return { there, prop, from: craftSources(w, there, prop) };
}

/** Asks what a recipe's status is at a station, finding each station's storage once however many recipes are asked of it. */
function statusReader(w: World, a: Actor): (r: CraftRecipe, o: PropOption) => CraftEntry {
  const seen = new Map<PropOption, ReturnType<typeof sourcesAt>>();
  return (r, o) => {
    let s = seen.get(o);
    if (!s) seen.set(o, (s = sourcesAt(w, a, o)));
    return craftEntry(w, s.there, r, s.prop, s.from);
  };
}

/** The length of the walk from `a` to the station, in its own area. Null: no way. */
function walkLength(w: World, a: Actor, at: Point, range: number): number | null {
  const path = findPath(w, a, { ...at, range }, false);
  if (!path) return null;
  let from: Point = a, n = 0;
  for (const p of path) { n += Math.hypot(p.x - from.x, p.y - from.y); from = p; }
  return n;
}

/**
 * The nearest of `list`: those in the body's own area by how far it has to walk, then those elsewhere by how many
 * ways it has to take. One it cannot walk to is passed over. Ties go to the first listed.
 */
export function nearestStation(w: World, a: Actor, list: readonly PropOption[]): PropOption | null {
  const here = list.filter((o) => o.area === a.area).map((o) => {
    const p = w.areas.get(o.area)!.prop(o.ref.prop)!;
    return { o, p, line: Math.hypot(p.x - a.x, p.y - a.y), range: propReach(p.kind) + 2 };
  }).sort((x, y) => x.line - y.line);
  let best: PropOption | null = null, bestLength = Infinity;
  for (const c of here) {
    // a walk is never shorter than the straight line (less the reach), so nothing further off can beat the best
    if (c.line - c.range >= bestLength) break;
    const n = walkLength(w, a, c.p, c.range);
    if (n !== null && n < bestLength) { best = c.o; bestLength = n; }
  }
  if (best) return best;
  let hops = Infinity;
  for (const o of list) {
    if (o.area === a.area) continue;
    const n = routeHops(w, meansOf(a), a.area, o.area);
    if (n !== null && n < hops) { best = o; hops = n; }
  }
  return best;
}

/**
 * Where to make `r`: of the stations answering the query that can make it, the nearest one where it can be made right
 * now; if there is none, the nearest of them (the order then waits there, saying what is missing). Null: no such station.
 */
export function chooseStation(w: World, a: Actor, r: CraftRecipe, q: StationQuery): PropOption | null {
  const list = matchingStations(w, a, q).filter((o) => kindOf(o) === r.station);
  const entryAt = statusReader(w, a), ready = list.filter((o) => entryAt(r, o).status === "ok");
  return nearestStation(w, a, ready) ?? nearestStation(w, a, list);
}

/** Does `a` know enough to use this kind of station at all? */
export const knowsStation = (w: World, a: Actor, kind: string) => !STATION_REQUIRES[kind] || !craftLocked(w, a, kind);

// ---------------------------------------------------------------- what the order screen offers
/** The keeper's zones with a station `a` can get to in them. */
export const craftZones = (w: World, a: Actor): PlayerZone[] => zonesHolding(w, a, stationOptions(w, a));

export interface WorkstationChoice {
  /** Stable while the screen is open: "any", "any:smithing", or "at:<area>:<prop>". */
  key: string;
  label: string;
  query: StationQuery;
  /** The stations the choice covers: what its recipes are drawn from. */
  stations: PropOption[];
}

/**
 * What can be picked as the workstation, in `zone` (or anywhere): any station; any of each kind there is one of; or one
 * station by name. Empty where there is no station at all.
 */
export function workstationChoices(w: World, a: Actor, zone?: number): WorkstationChoice[] {
  const all = matchingStations(w, a, { zone });
  if (!all.length) return [];
  const kinds = STATION_IDS.filter((k) => all.some((o) => kindOf(o) === k));
  return [
    { key: "any", label: "ANY WORKSTATION", query: { zone }, stations: all },
    ...kinds.map((kind) => ({ key: `any:${kind}`, label: `ANY ${STATIONS[kind].name}`, query: { zone, kind }, stations: all.filter((o) => kindOf(o) === kind) })),
    ...all.map((o) => ({ key: `at:${o.ref.area}:${o.ref.prop}`, label: o.label, query: { zone, station: o.ref }, stations: [o] })),
  ];
}

export interface CraftChoice extends CraftEntry { /** The kind of station it is made at. */ station: StationId }

/**
 * The recipes those stations offer `a`: every one it knows how to make (unknown ones stay hidden, as at the bench), by
 * kind of station. Each with its best status among the stations of its kind: "ok" if it can be made at one right now.
 */
export function craftChoices(w: World, a: Actor, stations: readonly PropOption[]): CraftChoice[] {
  const entryAt = statusReader(w, a);
  return STATION_IDS.flatMap((kind) => {
    const at = stations.filter((o) => kindOf(o) === kind);
    if (!at.length || !knowsStation(w, a, kind)) return [];
    return craftRecipesFor(kind, CRAFT_RECIPES).flatMap((r): CraftChoice[] => {
      let best: CraftEntry | null = null;
      for (const o of at) {
        const e = entryAt(r, o);
        if (!best || e.status === "ok") best = e;
        if (e.status === "ok") break;
      }
      return best && best.status !== "unknown" ? [{ ...best, station: kind }] : [];
    });
  });
}
