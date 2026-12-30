// What the walls of houses are made of (data). Pure; no DOM.
//
// A house's walls are tiles (docs/world/buildings.md), and a blow opens one the way a pick opens rock (sim/mining.ts). A
// bare fist is enough for any of them, given time: nobody builds a cottage to keep a stone golem out. A pick head on the
// arm is a good deal quicker. The town wall and the gate towers are RAMPART and painted blocks, and are not in this table.
import type { ItemId } from "./items";
import { T, WS } from "./tiles";
import type { WallKind } from "./town";

export interface HouseWall {
  /** Blows of a bare fist to bring one tile down (content/combat.ts: SLAM_WORK for a slam; a pick head counts as FIST_PER_PICK of them). */
  work: number;
  /** What it leaves on the floor. */
  gives: { item: ItemId; n: number };
  /** Placeholder colours for whoever paints it next: the face, and its darker edge (art/houses/shell.ts). */
  face: string; edge: string;
}

/** In the order their street sides are numbered (`WS.HOUSE` + place): add at the end. */
export const HOUSE_WALLS = {
  timber: { work: 6, gives: { item: "planks", n: 1 }, face: "#c2ac84", edge: "#6d4a2c" },
  stone: { work: 12, gives: { item: "stone", n: 2 }, face: "#8f8a80", edge: "#57534c" },
  brick: { work: 10, gives: { item: "stone", n: 1 }, face: "#94553f", edge: "#54302a" },
  plank: { work: 5, gives: { item: "planks", n: 1 }, face: "#8a6844", edge: "#523a26" },
  daub: { work: 4, gives: { item: "planks", n: 1 }, face: "#cbbd98", edge: "#8a7450" },
  rubble: { work: 10, gives: { item: "stone", n: 2 }, face: "#b4ac98", edge: "#6e685a" },
  log: { work: 8, gives: { item: "wood", n: 1 }, face: "#7a5836", edge: "#46311f" },
  lapped: { work: 5, gives: { item: "planks", n: 1 }, face: "#4f4438", edge: "#2c2621" },
} as const satisfies Partial<Record<WallKind, HouseWall>>;
export type HouseWallKind = keyof typeof HOUSE_WALLS;
export const HOUSE_WALL_KINDS = Object.keys(HOUSE_WALLS) as HouseWallKind[];

/** A door is wood whatever it hangs in, and glass is glass: one blow, and everybody hears it. */
export const DOOR_WORK = 5, GLASS_WORK = 1;
/** How many blows of a fist one pick head on the arm is worth. */
export const FIST_PER_PICK = 3;

/** The style of a house wall's street side, and back. */
export const houseWS = (kind: WallKind) => WS.HOUSE + Math.max(0, HOUSE_WALL_KINDS.indexOf(kind as HouseWallKind));
export const isHouseWS = (style: number) => style >= WS.HOUSE && style < WS.HOUSE + HOUSE_WALL_KINDS.length;
export const houseWallOf = (style: number): HouseWall => HOUSE_WALLS[HOUSE_WALL_KINDS[style - WS.HOUSE] ?? "timber"];

/** Tiles a house's walls may be made of. */
export const isHouseTile = (t: number) => t === T.WALL || (t >= T.DOOR && t <= T.GLASS);

/** How far above the foot of a house's north wall what is hung on it hangs (px): over the wainscot, at eye level. */
export const HOUSE_HANG = 6;
