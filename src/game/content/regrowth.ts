// Trees come back (data). A felled tree never ends a wood: where the builder planted one, one grows again, in three
// steps of game days (world.day, so sleep and other time skips count): the stump or bare ground waits, a sapling
// comes up, it becomes a young tree, and the young tree becomes the tree that stood there. The rules, and what stops
// growth, are sim/regrowth.ts; docs/world/regrowth.md.

/** The kinds that grow back. Only the builder's own trees of these kinds: a tree never stands where none was planted. */
export const REGROWING: ReadonlySet<string> = new Set(["tree", "towntree"]);

/**
 * The stand-ins that stand where a tree is on its way back. Kinds of their own, apart from the scenery `sapling`
 * (which never grows and is counted in no wood). Neither is in HARVEST, so no order and no worker ever picks one;
 * a blow of the golem's flattens it (sim/regrowth.ts: clearGrowth).
 */
export const SPROUT_KIND = "sprout", YOUNG_KIND = "youngtree";
export const isGrowthKind = (kind: string) => kind === SPROUT_KIND || kind === YOUNG_KIND;

/** 0: a stump, or bare ground. 1: a sapling. 2: a young tree. After 2 comes the tree itself. */
export type GrowthStage = 0 | 1 | 2;
/** A tree on its way back: what stage it is at, and the day (world.day) it next tries to go on. Saved with its area (v52). */
export interface Growth { stage: GrowthStage; due: number }

/** The id of the stand-in at `stage` (1 or 2) for the tree `id`. */
export const growthId = (id: string, stage: number) => `${id}~${stage}`;

export const REGROWTH = {
  /** Game days at each stage, [least, most]; every tree draws its own, so a cleared wood comes back a few at a time. */
  days: [
    [3, 6], // felled (stump standing or broken up) until the sapling comes up
    [3, 5], // sapling until young tree
    [4, 7], // young tree until the full tree: 10 to 18 days from the axe to the next
  ] as readonly (readonly [number, number])[],
  /** Days before trying again when something is in the way. */
  retry: 0.25,
  /** Most trees moved on in one tick: a long time skip is caught up over a few ticks, not in one long one. */
  perTick: 16,
};
