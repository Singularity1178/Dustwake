// Westwake's labour golems (data). Pure; no DOM, no World.
//
// The plain, hired kind (content/town.ts): they haul and lift by day and are stood in the yard at night. Nobody
// talks to them or gives them a name, and they take no orders from the maintainer. sim/haulers.ts runs them and
// haulerArt.ts draws them with the worker golem's body, each in its own clay colour. The eye is never recoloured.
//
// One row is one golem and its run: load up at `from`, carry it to `to`, go back. All places are spot ids of the
// town (content/town.ts: TOWN_FOLK_SPOTS; the stands are the builder's, one in front of each golem pad).

export type HaulLoad = "stone" | "timber" | "crate";

export interface HaulerRow { id: string; load: HaulLoad; from: string; to: string; stand: string }

export const HAULERS: HaulerRow[] = [
  // dressed stone and timber from the yard to the house going up at the end of the back lane
  { id: "hauler.1", load: "stone", from: "haul.stone.from", to: "haul.stone.to", stand: "stand.1" },
  { id: "hauler.2", load: "timber", from: "haul.timber.from", to: "haul.timber.to", stand: "stand.2" },
  // goods from the yard to the market store's wide doors
  { id: "hauler.3", load: "crate", from: "haul.crate.from", to: "haul.crate.to", stand: "stand.3" },
];

/** The working day (hours). A load already up at the end of it is delivered first. */
export const HAUL_HOURS = { from: 6, to: 19 } as const;
/** Walking speed (px/s): a worker golem's slow plod. */
export const HAUL_SPEED = 16;
/** Seconds to heave a load up, or to set one down. */
export const HEAVE_S = 2;
