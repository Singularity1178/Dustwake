// Places out in the wild that somebody has made and no village owns (data). Pure; no DOM, no World.
//
// The first are goblin camps. The kingdom is large and will hold other sorts of place too (docs/world/wild-sites.md says
// how to space them), so a row says WHAT stands there (`kind`) and WHERE, and everything about the kind is elsewhere: a
// builder (goblinCamp.ts), its people (content/goblins.ts). Adding another camp is a row here; adding another sort of
// place is a `kind`, a builder and a row.
//
// Rows are few on purpose. A camp is somewhere to come across, or to be sent to, not something round every corner:
// SITE_SPACING is the least room between them, and tests/goblinCamps.test.ts holds every row to it.
import { COUNTRY_ORIGIN } from "./places";
import { TS } from "./tiles";

export type WildSiteKind = "goblin_camp";

export interface WildSite {
  /** Its zone's id, and the prefix of everything in it. */
  id: string;
  kind: WildSiteKind;
  /** Shown on walking in, and what orders and the debug menu call it. */
  name: string;
  /** Where, for somebody being sent there: "NEAR BRACKEN". */
  whereabouts: string;
  /** Its middle, in the country's own tiles (content/places.ts: COUNTRY_ORIGIN), like the villages' roads. */
  at: readonly [number, number];
  /** How far the cleared ground reaches from the middle (tiles). */
  radius: number;
  /** Which way whoever comes for it comes from: the way in is left open and watched. Degrees, 0 east, 90 south. */
  approach: number;
  /** Whose camp it is (content/goblins.ts: TRIBES). */
  tribe: string;
  /** Who lives there: how many of each archetype. */
  crew: Readonly<Record<string, number>>;
}

/** The least distance between things (tiles, middle to middle, or to the nearest house or paving). */
export const SITE_SPACING = {
  /** Two tribes: neither would stand for the other's fires. */
  tribes: 200,
  /** Any two places in the wild, whatever they are. */
  sites: 90,
  /** From a village's or a town's edge: near enough to steal from, too far to be seen from the last house. */
  settlement: 20,
  /** From a road people use. */
  road: 40,
} as const;

export const WILD_SITES: readonly WildSite[] = [
  {
    // The small one, and the first the golem is likely to be sent to: in the woods past Bracken's last house.
    id: "camp_mudear", kind: "goblin_camp", name: "MUDEAR CAMP", whereabouts: "NEAR BRACKEN",
    at: [340, -76], radius: 9, approach: 135, tribe: "mudear",
    crew: { goblin_boss: 1, goblin_raider: 3, goblin_slinger: 2, goblin_gatherer: 2 },
  },
  {
    // The big one, as far from anybody as the home country goes: broken ground at the edge of the south-east woods.
    id: "camp_redthorn", kind: "goblin_camp", name: "REDTHORN CAMP", whereabouts: "FAR SOUTH-EAST",
    at: [346, 157], radius: 13, approach: 200, tribe: "redthorn",
    crew: { goblin_boss: 1, goblin_raider: 7, goblin_slinger: 4, goblin_gatherer: 4 },
  },
];

export const wildSite = (id: string | undefined | null): WildSite | undefined => WILD_SITES.find((s) => s.id === id);

/** Tiles of ground round the clearing that are the site's too: its bushes, its alarms, the hunting nearest home. */
export const SITE_MARGIN = 5;
/** The site's square on the overworld, in tiles. */
export function siteRect(s: WildSite) {
  const half = s.radius + SITE_MARGIN;
  return { x: COUNTRY_ORIGIN.x + s.at[0] - half, y: COUNTRY_ORIGIN.y + s.at[1] - half, w: half * 2 + 1, h: half * 2 + 1 };
}
/** Its middle in the overworld's px. */
export const siteCentre = (s: WildSite) => ({ x: (COUNTRY_ORIGIN.x + s.at[0]) * TS + 8, y: (COUNTRY_ORIGIN.y + s.at[1]) * TS + 12 });
/** The unit vector towards whoever comes for it. */
export const siteApproach = (s: WildSite) => ({ x: Math.cos((s.approach * Math.PI) / 180), y: Math.sin((s.approach * Math.PI) / 180) });
/** How many live there. */
export const siteCrew = (s: WildSite) => Object.values(s.crew).reduce((n, k) => n + k, 0);
