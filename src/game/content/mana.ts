// Mana in the base (data): what gathers it, what carries it and what holds it. The lore is docs/world/mana.md, how the
// parts work together docs/sim/mana.md. Pure; no DOM, no World. sim/mana.ts works out a network from what stands in an area.
//
// Every part is an ordinary prop, so the build menu, blueprints, taking things apart, saves and lights all work on it as
// on anything else. How sound a part is, is its kind: a cracked collector and a whole one are two kinds, and mending is
// building the whole one over what is left of the other (Recipe.mends, content/build.ts).

/** The colour of mana, everywhere: the light of the rune circle. */
export const MANA_COL: [number, number, number] = [0.6, 0.38, 1];

/**
 * Collectors: a small crystal on a stand, set up wherever there is more mana about than usual (things made with magic,
 * things that grow by it). It draws mana out of the air by itself and sends it down its line. `rate`: mana a second.
 */
export const COLLECTORS: Record<string, { rate: number }> = {
  collector: { rate: 0.05 },
  /** Split, and still trying. */
  collector_cracked: { rate: 0.02 },
  collector_broken: { rate: 0 },
};

/** The crystals the reserve is made of, each one a store of its own. `holds`: how much mana it can keep. */
export const RESERVE_CRYSTALS: Record<string, { holds: number }> = {
  manacrystal: { holds: 100 },
  /** It still keeps some. The rest has bled away down the crack. */
  manacrystal_cracked: { holds: 35 },
  manacrystal_broken: { holds: 0 },
};

/** Mana lines, a tile of floor to a piece. `whole`: mana passes. They run in the open, over floor: never through stone. */
export const MANA_LINES: Record<string, { whole: boolean }> = {
  conduit: { whole: true },
  conduit_broken: { whole: false },
};

export const isCollector = (kind: string) => kind in COLLECTORS;
export const isReserveCrystal = (kind: string) => kind in RESERVE_CRYSTALS;
export const isManaLine = (kind: string) => kind in MANA_LINES;
