// Skeletons (data): hostile undead in the dungeon. Pure; no DOM, no World.
//
// They formed on their own where the dead were left to rot, and what they are made of is bare bone: no weapons, no
// clothes, nothing carried, so a slain one leaves nothing behind. They shamble about aimlessly until they see
// something alive, then go for it. Slimes are not alive (an ooze that took up some leftover magic), so skeletons
// pay them no mind. They have one pace for the hunt and cannot sprint, but they strike as they come, without
// stopping. They do not come back. sim/skeletons.ts runs them and skeletonArt.ts draws them.
import type { SightDef } from "./reactions";

/** Where each skeleton rose: a tile of the dungeon (map.ts), on open floor, well away from the start. */
export interface SkeletonRow { id: string; tx: number; ty: number }

const bones = (n: number, tx: number, ty: number): SkeletonRow => ({ id: `skeleton.${n}`, tx, ty });

export const SKELETONS: SkeletonRow[] = [
  bones(1, 40, 7), // throne hall
  bones(2, 33, 26), // great hall
  bones(3, 14, 24), // library
  bones(4, 64, 19), // barracks
  bones(5, 58, 34), // gaol
  bones(6, 24, 50), // chapel
  bones(7, 58, 47), // kitchen
  bones(8, 66, 6), // armory
];

/** Distances in px, times in seconds, speeds in px per second. */
export const SKELETON = {
  /** Shambling about, and after something. There is no faster gear: a skeleton cannot sprint. */
  walk: 12, chase: 34,
  /** What it sees with: a wide cone, and anything alive this close it notices from any side. */
  sight: { range: 120, fov: 150, near: 20 } satisfies SightDef,
  /** Once it has its mark, it follows it while it is in the open within this. */
  hold: 150,
  /** Looking again for something to see, every this many seconds. */
  look: 0.25,
  /** Out of sight, it goes on to where the mark was last seen, and gives up after this long. */
  lose: 5,
  /** Furthest it wanders from where it rose (px), when it has nothing to go after. */
  range: 72,
  /** Seconds standing about between wanderings, least and most. */
  idle: [1.5, 4.5],
  /** Feet to feet for a swing to start, and how close it presses in. */
  reach: 15, close: 8,
  /** A swing: seconds in all, when in that the blow lands, and the wait before the next. It walks on throughout. */
  swingS: 0.5, hitAt: 0.22, again: 1.1,
  /** How far off a blow still lands (the target moved a little). */
  slack: 5,
  /** Seconds it flashes after a blow that did not kill it. */
  hurtS: 0.3,
  /** Added to the slam's radius: the half width of the body. */
  radius: 6,
};
