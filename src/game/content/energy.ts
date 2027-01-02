// The golem's energy (data). Pure; no DOM, no World. sim/energy.ts does the arithmetic.
//
// In the lore a golem's core holds enough mana to keep the body going for ever, and a core can also store more than
// that for later. That stored mana is "energy" here: while the golem is hurt it is spent, by default `healRate` a
// second, to mend it (sim/energy.ts: tickEnergy), and it is spent carving runes (CraftRecipe.energy,
// content/crafting.ts). It is not needed to stay alive or to move.
//
// The golem starts with none. It gains a trickle on its own (`passive`, deliberately weak); the way to refill it is
// to feed it something magical (ItemDef.mana, content/items.ts): the item is absorbed, and while it is, the rate
// is raised by what the item gives. Tuning is editing a number here or on the item's row.

export const ENERGY = {
  /** The most energy a core stores. Anything gained past it is not wasted: absorbing waits (see sim/energy.ts: tickEnergy). */
  max: 100,
  /** Energy gained per second with nothing being absorbed: very weak on purpose (one unit every 50 s). */
  passive: 0.02,
  /** Energy spent per point of health mended. */
  healCost: 1,
  /**
   * Energy the core spends per second, by default, mending the golem while it is hurt (and has energy): so with
   * `healCost` 1, 1 health a second. Only what is there is spent, and nothing once the golem is whole.
   */
  healRate: 1,
} as const;

/**
 * What absorbing one unit of a magical item does (ItemDef.mana): raises the gain rate by `rate` per second for `secs`
 * seconds, so a unit is worth `rate * secs` energy. A stronger item is a higher rate, a longer time, or both.
 */
export interface ManaDef {
  rate: number;
  secs: number;
}

/** What each unit of slime gel is worth: a common item, so a small boost (25x the passive trickle, 30 energy in all). */
export const SLIME_GEL_MANA: ManaDef = { rate: 0.5, secs: 60 };
/** And each mana crystal, broken out of the rock where mana has soaked in (content/geology.ts): twice a gel, in the same time. */
export const MANA_CRYSTAL_MANA: ManaDef = { rate: 1, secs: 60 };
/** And each glowing mushroom, picked where mana is thick: a third of a gel, slowly. */
export const MUSHROOM_MANA: ManaDef = { rate: 0.25, secs: 40 };
