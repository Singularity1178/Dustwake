// Deer and wolves (data). Pure; no DOM, no World.
//
// Deer graze in herds in the meadows and at the edges of the woods, and run from most things. Wolves live in packs
// deeper in the woods, well away from Westwake, and hunt the deer. sim/wildlife.ts runs them and wildlifeArt.ts
// draws them.
import type { SiteId } from "./places";

export type Species = "deer" | "wolf" | "sheep";

/** A herd or a pack: where it lives (a tile in the site's own coordinates) and how many are in it. */
export interface GroupRow { id: string; species: Species; site: SiteId; tx: number; ty: number; n: number }

const herd = (k: number, site: SiteId, tx: number, ty: number, n: number): GroupRow => ({ id: `deer.${k}`, species: "deer", site, tx, ty, n });
const pack = (k: number, site: SiteId, tx: number, ty: number, n: number): GroupRow => ({ id: `wolf.${k}`, species: "wolf", site, tx, ty, n });

export const WILDLIFE: GroupRow[] = [
  // herds: north of the ruins, in the wood over the halls, the south-east, the east, and the meadows far west of the wolves
  herd(1, "northland", 262, 40, 4),
  herd(2, "ruins", 72, 56, 3),
  herd(3, "southland", 250, 14, 5),
  herd(4, "eastland", 20, 16, 4),
  herd(5, "northland", 120, 22, 4),
  herd(6, "southland", 100, 34, 3),
  // packs: each within a hungry pack's nose of a herd, none near the town
  pack(1, "northland", 292, 14, 4),
  pack(2, "southland", 304, 36, 4),
  pack(3, "eastland", 32, 54, 3),
  { id: "flock.west", species: "sheep", site: "dale", tx: 11, ty: 24, n: 6 },
  { id: "flock.east", species: "sheep", site: "dale", tx: 53, ty: 22, n: 4 },
];

/** Distances in px, times in seconds, speeds in px per second. */
export const DEER = {
  walk: 14, trot: 34,
  /** Fleeing: fresh, then winded after `stamina` seconds of it. A fresh deer outruns a wolf; a winded one does not. */
  flee: 82, tired: 60, stamina: 3.5,
  /** How near a threat must come before it bolts: a wolf in the open, a creeping one, someone walking, someone still. */
  seeWolf: 120, seeStalker: 56, seeWalker: 68, seeStill: 40,
  /** ...and somebody running: the golem at a sprint is a landslide coming. */
  seeRunner: 144,
  /** It lifts its head and watches anyone nearer than this. */
  watch: 112,
  /** A slime this close makes it step away: a nuisance, not a danger. */
  slime: 16,
  /** It stops running once every threat is this far off. */
  safe: 150,
  /** One bolting sets off the rest of the herd within this. */
  alarm: 112,
  /** Furthest it wanders from home when calm. */
  range: 72,
};

export const WOLF = {
  walk: 18, trot: 40, stalk: 26, chase: 74,
  /** Sees prey this far; smells a herd (when hungry) this far. */
  sight: 200, scent: 720,
  /** Creeps up until this near, or until the deer bolts; then runs. */
  pounce: 70,
  /** Gives up a chase this long, or this far behind. */
  chaseS: 14, lose: 260,
  /** Feet to feet for a bite, how long a bite takes, and the wait before the same wolf's next. */
  bite: 13, biteS: 0.45, again: 0.8,
  /** Wary of the golem and of people: never attacks them, keeps this far off. Nearer than `watch`, it stops and stares. */
  wary: 56, watch: 100,
  /** Seconds feeding, then how long a fed pack leaves the deer alone; the rest after a failed chase. */
  eatS: 9, fed: 300, spent: 18,
  /** Seconds running from a blow. */
  scared: 3,
  /** A packmate further than this from the leader goes to it. */
  heel: 36,
  range: 130,
  /** Gives up a chase that has taken it this far from home: past the herds it hunts, short of wandering off. */
  leash: 1000,
};

/** Sheep: seconds they run for when one of them is hit, or something crashes down beside them. */
export const SHEEP = { hit: 1.8, startled: 1.1 };

export const WILD = {
  /** A noise closer than this share of how far it carries sends deer and sheep running; further off they lift their heads. */
  startle: 0.45,
  /** Added to the slam's radius: the half width of the body. */
  radius: 7,
  /** Seconds a carcass lies. */
  carcassS: 14,
  /** Seconds before another takes a dead one's place (never where the player can see). */
  returnS: 360,
  /** Past this far from home a fleeing deer bends back towards it (px). */
  stray: 420,
};
