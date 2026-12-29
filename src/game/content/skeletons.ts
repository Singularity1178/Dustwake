// Skeletons (data): the undead of the dungeon. Pure; no DOM, no World. sim/skeletons.ts runs them and skeletonArt.ts
// draws them.
//
// They formed of themselves, out of the corpses left to rot in the halls, and they carry nothing: no weapon, no
// clothes, no pack. They are scattered about the dungeon and wander with no purpose until something that is not
// undead is seen moving, and then they go for it. They have lived beside the slimes so long that they take them for
// part of the place and never touch them. They have one pace, a shamble, whatever they are doing: they never hurry,
// and an attack does not stop them coming.
import { fromHalls } from "./geography";
import { UNDER2_ID, underHalls } from "./levels";
import type { SightDef } from "./reactions";

/**
 * Where each skeleton is first found: a tile of the area it is in, on open floor. Those of the halls stand away from where
 * the golem wakes (given below in the halls' own tiles: map.ts); those of the old quarry are the people who worked it (given
 * in the dungeon's tiles, as all of the quarry is: deep.ts).
 */
export interface SkeletonRow { id: string; area: string; tx: number; ty: number }

const row = (n: number, hx: number, hy: number): SkeletonRow => { const { x: tx, y: ty } = fromHalls(hx, hy); return { id: `skeleton.${n}`, area: "dungeon", tx, ty }; };
const below = (n: number, x: number, y: number): SkeletonRow => { const at = underHalls(x, y); return { id: `skeleton.${n}`, area: UNDER2_ID, tx: at.x, ty: at.y }; };

export const SKELETONS: SkeletonRow[] = [
  row(1, 30, 7), // throne hall, west of the dais
  row(2, 42, 12), // throne hall, by the east wall
  row(3, 14, 11), // transloc. room
  row(4, 8, 24), // library, by the stacks
  row(5, 38, 28), // great hall, behind the broken pillars
  row(6, 34, 37), // great hall, south end
  row(7, 36, 47), // vestibule
  row(8, 23, 49), // chapel
  row(9, 60, 18), // barracks
  row(10, 62, 33), // gaol
  row(11, 58, 47), // kitchen
  row(12, 66, 6), // armory
  below(13, 34, -11), // the quarry: the great cut, between the pillars
  below(14, 48, -7), // the great cut, by the way to the iron
  below(15, 9, -12), below(16, 6, -9), // the two shut in the cave
  below(17, 62, -8), // the iron gallery, at its end
];

export const SKELETON = {
  /**
   * What they see with: the empty sockets do not seem to matter. It is the same cone as anyone's (sim/senses.ts),
   * and it follows the way the skull is turned. Once one has something in its sights it does not need the cone to
   * keep it (`track`).
   */
  sight: { range: 112, fov: 150, near: 26 } satisfies SightDef,
  /** Having seen something, how far round (degrees) it can follow it. */
  track: 360,
  /** Seconds between looks round. */
  look: 0.2,
  /** How well they hear, against ordinary ears (content/reactions.ts: SOUNDS): enough to be drawn to blows in the next hall. */
  hearing: 0.6,
  /** Another within this far (px) of one that has just seen something, and with nothing in the way, comes too. */
  herd: 96,
  /** Having lost a quarry they go on past where they last saw it, this far (px) the way it was heading. */
  onward: 40,
  /**
   * px/s: the one pace they have, a shamble. It is the same drifting about the halls, going to look where something
   * was last seen and coming after a quarry: a skeleton never hurries, and never slows. Slower than any grown
   * townsperson walks (content/folk.ts: 17 and up) and less than a third of the golem's walk (content/actors.ts), so
   * what keeps moving gets away and what stands to work is walked down.
   */
  speed: 14,
  /**
   * px of ground one whole stride of the shamble covers (a step and the dragging of the other leg after it). The
   * drawn feet are geared to it (skeletonArt.ts: one frame a pixel), so a planted foot stays where it was put. At
   * `speed` that is one stride a second.
   */
  stride: 14,
  /** How far they drift from where they were found (px), beyond which a wander turns for home. */
  range: 176,
  /** Seconds standing between wanders, least and most; and the length of one (px), least and most. */
  rest: [1.2, 4.5],
  walk: [24, 80],
  /** Seconds out of sight before a chase becomes a search of the last place the quarry was seen, and how long that search looks about. */
  grip: 1,
  searchS: 3,
  /** A chase stops closing this far (px) from its quarry. */
  gap: 12,
  /**
   * The attack (content/combat.ts: ATTACKS.skeletonStrike): it rears back, then throws itself at the quarry with both
   * hands. It starts within `start` px, lands `windup` s in if the quarry is within `reach` px, and takes `swing` s
   * all told (the rest is it dragging itself upright).
   */
  start: 21, reach: 18, windup: 0.4, swing: 0.8,
  /** Seconds before the next attack. */
  cooldown: 0.9,
  /** Seconds the arms take to come up when something is first seen, and (played backwards) to come down once the chase is over. */
  raise: 0.14,
  /** Seconds it flashes after a blow that did not break it. */
  hurtS: 0.3,
  /** Added to a blow's radius: the half width of the body. */
  radius: 5,
};
