// Skeletons (data): the undead of the dungeon. Pure; no DOM, no World. sim/skeletons.ts runs them and skeletonArt.ts
// draws them.
//
// They formed of themselves, out of the corpses left to rot in the halls, and they carry nothing: no weapon, no
// clothes, no pack. They are scattered about the dungeon and wander with no purpose until something that is not
// undead is seen moving, and then they go for it. They have lived beside the slimes so long that they take them for
// part of the place and never touch them. They cannot sprint, and a swing does not stop them walking.
import type { SightDef } from "./reactions";

/** Where each skeleton is first found: a tile of the dungeon (map.ts), on open floor, away from where the golem wakes. */
export interface SkeletonRow { id: string; tx: number; ty: number }

const row = (n: number, tx: number, ty: number): SkeletonRow => ({ id: `skeleton.${n}`, tx, ty });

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
  /** px/s. They wander slowly and give chase at a walk: never faster than the golem's walk (content/actors.ts), and there is no sprint. */
  wander: 13,
  chase: 40,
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
  /** The attack (content/combat.ts: ATTACKS.skeletonStrike). It starts within `start` px, lands `windup` s in if the quarry is within `reach` px, and takes `swing` s all told. */
  start: 21, reach: 18, windup: 0.4, swing: 0.8,
  /** Seconds before the next swing. */
  cooldown: 0.9,
  /** Seconds it flashes after a blow that did not break it. */
  hurtS: 0.3,
  /** Added to a blow's radius: the half width of the body. */
  radius: 5,
};
