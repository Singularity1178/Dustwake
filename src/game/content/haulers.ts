// Westwake's labour golems (data). Pure; no DOM, no World.
//
// The plain, hired kind (content/town.ts): they haul and lift by day and are stood in the yard at night. Nobody
// talks to them or gives them a name, and they take no orders from the maintainer. sim/haulers.ts runs them and
// haulerArt.ts draws them with the worker golem's body, each in its own clay colour. The eye is never recoloured.
//
// One row is one golem and its round: loads carried one after another, over and over through the working day. Each
// load goes from somebody who has it to somebody who wants it, and where it can the next is picked up where the last
// was set down, so a golem does not cross the town for nothing. All places are spot ids of the town (content/town.ts:
// TOWN_FOLK_SPOTS), each beside the pile, cart or door it is for; the stands are the builder's, one on each golem pad.

export type HaulLoad = "stone" | "timber" | "crate" | "barrel" | "sack";

/** One load: what it is, where it is picked up and set down (spot ids), and whose it is then, in words. */
export interface HaulLeg { load: HaulLoad; from: string; to: string; dest: string }
export interface HaulerRow { id: string; round: HaulLeg[]; stand: string }

const L = (load: HaulLoad, from: string, to: string, dest: string): HaulLeg => ({ load, from: `haul.${from}`, to: `haul.${to}`, dest });

export const HAULERS: HaulerRow[] = [
  // the mason's: the quarry's cart is unloaded onto the stack, and the stack goes to the house going up
  { id: "hauler.1", stand: "stand.1", round: [
    L("stone", "quarry", "stack", "the stack"),
    L("stone", "stack", "site.stone", "the new house"),
    L("stone", "stack", "site.stone", "the new house"),
  ] },
  // the carpenter's: beams for the house, staves for the cooper and his casks on to the tavern, billets for the forge
  { id: "hauler.2", stand: "stand.2", round: [
    L("timber", "timber", "site.timber", "the new house"),
    L("timber", "timber", "cooper.in", "the cooper"),
    L("barrel", "cooper.out", "tavern", "the tavern"),
    L("timber", "timber", "smithy", "the smithy"),
  ] },
  // the market's: grain into the store, goods up to the square, the kitchen's share down to the tavern, its empty casks
  // back to the cooper, and what came into the yard home to the store
  { id: "hauler.3", stand: "stand.3", round: [
    L("sack", "grain", "store", "the store"),
    L("crate", "store", "square", "the market"),
    L("sack", "square.cart", "tavern", "the tavern"),
    L("barrel", "tavern", "cooper.out", "the cooper"),
    L("crate", "crates", "store", "the store"),
  ] },
];

/** Where the day's hauling is counted: each golem stops at the slate on its way to its stand. */
export const TALLY_SPOT = "haul.tally";

/** The working day (hours). A load already up at the end of it is delivered first. */
export const HAUL_HOURS = { from: 6, to: 19 } as const;
/** Walking speed (px/s) on a paved street: a worker golem's slow plod under a load, and a little quicker with its arms free. */
export const HAUL_SPEED = { laden: 16, empty: 21 } as const;
/** Seconds to heave a load up, or to set one down. */
export const HEAVE_S = 2;
/** Seconds it stands before the slate. */
export const TALLY_S = 3;
