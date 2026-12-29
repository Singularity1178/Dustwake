// Slimes (data): plant slimes in the woods, rock slimes in the dungeon. Pure; no DOM, no World.
//
// Small, neutral creatures: they hop about near where they were found and never attack. The golem's
// slam hurts them, and a slain one leaves slime gel on the ground. They do not come back. sim/slimes.ts runs them
// and slimeArt.ts draws them.
import { fromHalls } from "./geography";
import { UNDER2_ID, underHalls } from "./levels";
import type { ItemId } from "./items";
import type { SiteId } from "./places";

/** Where each plant slime lives: a site and a tile in that site's own coordinates (open ground among trees). */
export interface SlimeRow { id: string; site: SiteId; tx: number; ty: number }

const row = (n: number, site: SiteId, tx: number, ty: number): SlimeRow => ({ id: `slime.${n}`, site, tx, ty });

export const SLIMES: SlimeRow[] = [
  // the wood over the buried halls
  row(1, "ruins", 37, 17), row(2, "ruins", 67, 23), row(3, "ruins", 65, 28), row(4, "ruins", 77, 32),
  row(5, "ruins", 27, 44), row(6, "ruins", 23, 49), row(7, "ruins", 66, 55), row(8, "ruins", 84, 40),
  row(9, "ruins", 15, 59),
  // the stands of trees along the old road
  row(10, "oldroad", 31, 33), row(11, "oldroad", 35, 38), row(12, "oldroad", 13, 63),
];

/**
 * Where each rock slime lives: a tile of the area it is in, on open floor near fallen stone (the halls' are given below in
 * the halls' own tiles: map.ts; the old quarry's in the dungeon's: deep.ts).
 */
export interface RockSlimeRow { id: string; area: string; tx: number; ty: number }

const rock = (n: number, hx: number, hy: number): RockSlimeRow => { const { x: tx, y: ty } = fromHalls(hx, hy); return { id: `rockslime.${n}`, area: "dungeon", tx, ty }; };
const below = (n: number, x: number, y: number): RockSlimeRow => { const at = underHalls(x, y); return { id: `rockslime.${n}`, area: UNDER2_ID, tx: at.x, ty: at.y }; };

export const ROCK_SLIMES: RockSlimeRow[] = [
  rock(1, 35, 11), // throne hall, under the hole in the roof
  rock(2, 37, 32), // great hall, by the broken pillars
  rock(3, 9, 27), // library
  rock(4, 57, 20), // barracks
  rock(5, 56, 37), // gaol
  rock(6, 62, 47), // kitchen
  below(7, 43, 1), // the quarry: under the pillar that went
  below(8, 57, 8), below(9, 67, 13), // the wet drift, by the water
  below(10, 58, -22), // the long drift, behind its fall
];

export const SLIME = {
  drop: { item: "slime_gel" as ItemId, n: 1 },
  /** Furthest it wanders from home (px). */
  range: 56,
  /** Seconds sat between hops, least and most. */
  rest: [0.5, 2.2],
  /** Seconds in the air, and the length of a hop (px), least and most. */
  hopS: 0.45,
  hop: [10, 20],
  /** Seconds it flashes after a blow that did not kill it. */
  hurtS: 0.3,
  /** Added to the slam's radius: the half width of the body. */
  radius: 5,
};
