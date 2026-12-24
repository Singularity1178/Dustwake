// The Aligarch Empire as the game lays it out (data): the scale, and the places marked on the ground. Pure; no DOM, and
// no builder is imported here. The lines it is drawn from (coast, frontier, rivers, roads) are content/kingdomMap.ts;
// kingdom.ts turns both into ground. The reasoning, and what each place is for: docs/world/kingdom.md.
//
// SCALE. The atlas is in kilometres and the Empire is some 550 of them across. Here a kilometre is `KM` tiles, the same
// east to west as north to south, so every bearing and every proportion on the atlas holds. That makes the country a
// long walk and no more: Westwake to Elmsford is about two and a half minutes on foot, to the capital about ten, and
// there are wagons, runes and fast golems to come. The country already built round Westwake is NOT to this scale (a
// place you live in needs more ground than a place you pass): the kingdom is fitted round it and nothing in it moves.
//
// PLACES. Of the atlas's twenty-five or so, those that give the game something: the capital, the cities, the towns with
// a trade nobody else has, the gates to the other realms, and a stop wherever a road would otherwise be too long
// without one. Each is a PLOT: an outline of the ground it will take, and its name. Nothing is built on one yet.
import { COUNTRY_ORIGIN, COUNTRY_H, COUNTRY_W, SITE_AT, STRIP_ORIGIN } from "./places";
import { CROSS_LANE, WEST_ROAD } from "./geography";
import type { KmPoint } from "./kingdomMap";

/** Tiles to an atlas kilometre. */
export const KM = 5.5;
/** Westwake's crossroads, where the atlas and the ground are pinned together: atlas km, and overworld tiles. */
const PIN = {
  km: [560, 340] as KmPoint,
  x: SITE_AT.throneroad.x + (CROSS_LANE.x0 + CROSS_LANE.x1 + 1) / 2,
  y: STRIP_ORIGIN.y + (WEST_ROAD.surface.y0 + WEST_ROAD.surface.y1 + 1) / 2,
};
/** Atlas kilometres to overworld tiles (a point, not a tile: 1982.0 is the line between two tiles). */
export const toTile = ([x, y]: KmPoint) => ({ x: PIN.x + (x - PIN.km[0]) * KM, y: PIN.y + (y - PIN.km[1]) * KM });
/** Overworld tiles to atlas kilometres. */
export const toKm = (x: number, y: number): KmPoint => [PIN.km[0] + (x - PIN.x) / KM, PIN.km[1] + (y - PIN.y) / KM];

/**
 * The land already built (the strip, its country, the High Wolds and the brook's side), in overworld tiles. It keeps its
 * closing thicket, so the way out into the Empire is by its three roads; the kingdom's ground begins past it.
 */
export const HOME_LAND = { x0: COUNTRY_ORIGIN.x, x1: COUNTRY_ORIGIN.x + COUNTRY_W, y0: COUNTRY_ORIGIN.y - 134, y1: COUNTRY_ORIGIN.y + COUNTRY_H + 134 } as const;

/** `city`, `town`: somewhere to live and trade. `stop`: a few houses on a long road. `post`: a gate of the Empire. */
export type PlotKind = "city" | "town" | "stop" | "post";
export interface PlotDef {
  /** Its zone id. */
  id: string;
  name: string;
  kind: PlotKind;
  /** What it is, in a few words of the bitmap font: written under its name. */
  trade: string;
  /** Where the atlas has it. */
  km: KmPoint;
  /** Its rough footprint in tiles (Westwake's is 96 x 66, a village's about 50 x 42). */
  w: number; h: number;
  /** Moved off the atlas's point by this many tiles (off a shore, or clear of a neighbour). */
  dx?: number; dy?: number;
}

export const PLOTS: readonly PlotDef[] = [
  // the cities
  { id: "solmere", name: "SOLMERE", kind: "city", trade: "THE CAPITAL", km: [362, 578], w: 240, h: 180, dx: -26, dy: 6 },
  { id: "selhaven", name: "SELHAVEN", kind: "city", trade: "WESTERN PORT", km: [332, 364], w: 160, h: 120, dx: 34, dy: 8 },
  { id: "ambrel", name: "AMBREL", kind: "city", trade: "GRAIN EXCHANGE", km: [455, 515], w: 150, h: 110 },
  // the towns
  { id: "kilnholm", name: "KILNHOLM", kind: "town", trade: "CLAY AND GOLEM WORKS", km: [402, 549], w: 120, h: 90, dx: 24, dy: -16 },
  { id: "elmsford", name: "ELMSFORD", kind: "town", trade: "THE LEGATE'S SEAT", km: [464, 354], w: 120, h: 88 },
  { id: "maddern", name: "MADDERN", kind: "town", trade: "THRONE ROAD BRIDGE", km: [575, 482], w: 104, h: 72 },
  { id: "corbelcross", name: "CORBEL CROSS", kind: "town", trade: "CATTLE AND HORSE FAIR", km: [512, 438], w: 100, h: 68 },
  { id: "candlestone", name: "CANDLESTONE", kind: "town", trade: "GEM PITS", km: [705, 549], w: 72, h: 60 },
  // the stops on the long roads
  { id: "fullersreach", name: "FULLER'S REACH", kind: "stop", trade: "FULLING MILLS", km: [394, 372], w: 64, h: 48 },
  { id: "millrace", name: "MILLRACE", kind: "stop", trade: "FLOUR MILLS", km: [440, 455], w: 60, h: 46 },
  { id: "longacre", name: "LONGACRE", kind: "stop", trade: "GRAIN FARMS", km: [650, 505], w: 56, h: 44 },
  { id: "brackwater", name: "BRACKWATER", kind: "stop", trade: "SALT PANS", km: [387, 637], w: 64, h: 48, dx: 16 },
  // the edges of the Empire
  { id: "sunwatch", name: "CAPE SUNWATCH", kind: "post", trade: "LIGHTHOUSE AND SEA FORT", km: [240, 669], w: 56, h: 48, dx: 44, dy: -2 },
  { id: "northbar", name: "NORTHBAR", kind: "post", trade: "NORTH GATE", km: [561.3, 260], w: 44, h: 36, dy: 6 },
  { id: "eastbar", name: "EASTBAR", kind: "post", trade: "EAST GATE", km: [740, 482.9], w: 44, h: 36, dx: -28 },
  { id: "southbar", name: "SOUTHBAR", kind: "post", trade: "SOUTH GATE", km: [559, 582], w: 44, h: 36, dy: -12 },
];

/** A plot's ground on the overworld, in tiles. */
export function plotRect(p: PlotDef) {
  const c = toTile(p.km);
  return { x: Math.round(c.x + (p.dx ?? 0) - p.w / 2), y: Math.round(c.y + (p.dy ?? 0) - p.h / 2), w: p.w, h: p.h };
}
