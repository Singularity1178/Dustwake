// Where things lie on the overworld (data). Pure; no DOM, and no builder is
// imported here, so anything may read it (the builders themselves included).
//
// The surface is ONE area: a continuous overworld you walk across with no
// screen in between. It is put together from *sites* (overworld.ts): each site
// is authored on its own, in its own local coordinates (Westwake's builder
// still thinks its north-west corner is 0,0), and the compositor
// (world/compose.ts) sets it down at its place. So nothing authored for a site
// carries an absolute overworld position; this table is the only place that
// says where a site is. Moving Westwake, or adding a kingdom two thousand
// tiles south, is a row here and a builder; nothing else moves.
//
// Every site is also a *zone* (world/zones.ts): a named region of an area that
// orders, routines and the simulation's level of detail refer to ("go to
// WESTWAKE", "the people of WESTWAKE", "WESTWAKE is asleep: nobody is near").
import { TS } from "./tiles";

/** The overworld's area id. It keeps the id the surface always had, so saves, runes and stairs still name it. */
export const OVERWORLD_ID = "surface";
/**
 * The land the game began with: a strip 272 x 72 tiles (the West Road, Westwake, the Throne Road, the old road, the
 * ruins), authored and composed on its own (overworld.ts: `buildStrip`) in its own coordinates. The overworld is that
 * strip with country set round it on every side (`COUNTRY_PAD`), and far ground round that (`FAR_PAD`), so the strip's own (0, 0) now lies at `STRIP_ORIGIN`.
 */
export const STRIP_W = 272, STRIP_H = 72;
/** Tiles of country added on each side of the strip (north, south, west, east): the first widening of the land (v36). */
export const COUNTRY_PAD = { n: 56, s: 56, w: 48, e: 48 } as const;
/** The strip with its country round it: 368 x 184 tiles. */
export const COUNTRY_W = STRIP_W + COUNTRY_PAD.w + COUNTRY_PAD.e, COUNTRY_H = STRIP_H + COUNTRY_PAD.n + COUNTRY_PAD.s;
export const FAR_PAD = { n: 1070, s: 2122, w: 1810, e: 958 } as const;
/** Where the country's (0, 0) lies on the overworld, in tiles. */
export const COUNTRY_ORIGIN = { x: FAR_PAD.w, y: FAR_PAD.n } as const;
/** Where the strip's (0, 0) lies on the overworld, in tiles. */
export const STRIP_ORIGIN = { x: COUNTRY_ORIGIN.x + COUNTRY_PAD.w, y: COUNTRY_ORIGIN.y + COUNTRY_PAD.n } as const;
/** The overworld's size in tiles. Sites must fit inside; ground no site covers is far ground. */
export const OVERWORLD_W = COUNTRY_W + FAR_PAD.w + FAR_PAD.e, OVERWORLD_H = COUNTRY_H + FAR_PAD.n + FAR_PAD.s;

export const ZONE = {
  westroad: "westroad", westwake: "westwake", throneroad: "throneroad", oldroad: "oldroad", ruins: "ruins",
  northland: "northland", southland: "southland", westland: "westland", eastland: "eastland",
  bracken: "bracken", dale: "dale", marshend: "marshend",
} as const;
export type SiteId = keyof typeof ZONE;
/** The sites of the strip (those whose builders know nothing of the country round them). */
export type StripSiteId = "westroad" | "westwake" | "throneroad" | "oldroad" | "ruins";

/**
 * Where each of the strip's sites' own (0, 0) lies, in the strip's tiles. Westwake sits eight rows up so that its
 * High Street (its rows 41..43) meets the roads (rows 33..35 of every site that has one), and is wider than the strip
 * is deep: it and the road west of it are set down once the land is finished (`INSET`, overworld.ts). From the west: the Throne's
 * road out of the West Bar, the town, the Throne Road that crosses the way out of the East Gate north and south, then
 * the hunters' old track and the ruins. (content/geography.ts: WEST_PAD, CROSS_W.) Everything the strip does to
 * itself (the wood gap, the hunters' trail) is in these coordinates.
 */
export const STRIP_AT: Record<StripSiteId, { x: number; y: number }> = {
  westroad: { x: -24, y: 0 },
  westwake: { x: 0, y: -8 },
  throneroad: { x: 120, y: 0 },
  oldroad: { x: 128, y: 0 },
  ruins: { x: 176, y: 0 },
};

/**
 * Where each site's own (0, 0) lies on the overworld, in tiles: the strip's sites shifted to where the strip lies,
 * and the four bands of country (northland and southland run the full width; westland and eastland the strip's height).
 */
export const SITE_AT: Record<SiteId, { x: number; y: number }> = {
  westroad: { x: STRIP_AT.westroad.x + STRIP_ORIGIN.x, y: STRIP_AT.westroad.y + STRIP_ORIGIN.y },
  westwake: { x: STRIP_AT.westwake.x + STRIP_ORIGIN.x, y: STRIP_AT.westwake.y + STRIP_ORIGIN.y },
  throneroad: { x: STRIP_AT.throneroad.x + STRIP_ORIGIN.x, y: STRIP_AT.throneroad.y + STRIP_ORIGIN.y },
  oldroad: { x: STRIP_AT.oldroad.x + STRIP_ORIGIN.x, y: STRIP_AT.oldroad.y + STRIP_ORIGIN.y },
  ruins: { x: STRIP_AT.ruins.x + STRIP_ORIGIN.x, y: STRIP_AT.ruins.y + STRIP_ORIGIN.y },
  northland: { x: COUNTRY_ORIGIN.x, y: COUNTRY_ORIGIN.y },
  southland: { x: COUNTRY_ORIGIN.x, y: STRIP_ORIGIN.y + STRIP_H },
  westland: { x: COUNTRY_ORIGIN.x, y: STRIP_ORIGIN.y },
  eastland: { x: STRIP_ORIGIN.x + STRIP_W, y: STRIP_ORIGIN.y },
  bracken: { x: COUNTRY_ORIGIN.x + 262, y: COUNTRY_ORIGIN.y - 55 },
  dale: { x: COUNTRY_ORIGIN.x + 15, y: COUNTRY_ORIGIN.y - 99 },
  marshend: { x: COUNTRY_ORIGIN.x + 68, y: COUNTRY_ORIGIN.y + 240 },
};

/**
 * The clearings the wolds were planted round (tiles of the country), one for each village: where the villages stood
 * when that land was first laid. The country grows from one seed, tile after tile, and saves are kept against it, so
 * these never change, whatever a village grows into (it is laid over them: world/compose.ts, insetSites).
 */
export const CLEARINGS: readonly { x: number; y: number; w: number; h: number }[] = [
  { x: 270, y: -55, w: 48, h: 40 }, { x: 20, y: -95, w: 56, h: 44 }, { x: 72, y: 244, w: 52, h: 42 },
];
/** The column of the country (tiles) the west country's character is reckoned from: the middle of Westwake as it first stood. */
export const WEST_REACH = 120;

/** A site's origin in px: add it to a site-local position to get the overworld's. */
export const sitePx = (site: SiteId) => ({ x: SITE_AT[site].x * TS, y: SITE_AT[site].y * TS });
/** A strip site's origin in px, in the strip's own coordinates (what the strip's builders and steps work in). */
export const stripPx = (site: StripSiteId) => ({ x: STRIP_AT[site].x * TS, y: STRIP_AT[site].y * TS });

/**
 * The overworld id of something a site's builder named (a prop, a portal, a
 * loose item): the site's prefix and the builder's own id. The ruins keep
 * their ids bare (their prefix is empty: saves from before the overworld name
 * them so); every other site's ids carry its zone.
 */
export const zoneRef = (zone: string, id: string) => `${zone}/${id}`;
