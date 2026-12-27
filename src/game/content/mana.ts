// Mana in the base (data): what gathers it, what carries it and what holds it. The lore is docs/world/mana.md, how the
// parts work together docs/sim/mana.md. Pure; no DOM, no World. sim/mana.ts works out a network from what stands in an area.
//
// Every part is an ordinary prop, so the build menu, blueprints, taking things apart, saves and lights all work on it as
// on anything else. So do damage and repair (content/durability.ts), and here they count for more: a part is worth as
// much as is left of it. One at 40% gathers, holds or draws 40% of what it says below; a broken one (under 20%) nothing.
import { hpShare, isBroken, type Worn } from "./durability";

/** The colour of mana, everywhere: the light of the rune circle. */
export const MANA_COL: [number, number, number] = [0.6, 0.38, 1];

/**
 * Collectors: a small crystal on a stand, set up wherever there is more mana about than usual (things made with magic,
 * things that grow by it). It draws mana out of the air by itself and sends it down its line. `rate`: mana a second, whole.
 */
export const COLLECTORS: Record<string, { rate: number }> = {
  collector: { rate: 0.05 },
};

/** The crystals the reserve is made of, each one a store of its own. `holds`: how much mana it can keep, whole. */
export const RESERVE_CRYSTALS: Record<string, { holds: number }> = {
  manacrystal: { holds: 100 },
};

/** Mana lines, a tile of floor to a piece. Mana passes unless the piece is broken. They run in the open, over floor: never through stone. */
export const MANA_LINES: Record<string, true> = { conduit: true };

/**
 * Mana chargers: a golem stands at one to fill its core out of it, or to put energy by in it (sim/charger.ts). `holds`:
 * the energy it can keep. `rate`: what it draws in a second from the line it stands on, by itself. Both whole: the only
 * one there is was damaged with the rest of the place, and does half of it (works.ts).
 */
export const CHARGERS: Record<string, { holds: number; rate: number }> = {
  manacharger: { holds: 400, rate: 0.4 },
};

export const isCharger = (kind: string) => kind in CHARGERS;
export const isCollector = (kind: string) => kind in COLLECTORS;
export const isReserveCrystal = (kind: string) => kind in RESERVE_CRYSTALS;
export const isManaLine = (kind: string) => kind in MANA_LINES;
export const isManaPart = (kind: string) => isCharger(kind) || isCollector(kind) || isReserveCrystal(kind) || isManaLine(kind);

/** What a mana part is good for as it stands, 0..1: what is left of it, and nothing once it is broken. */
export const worth = (p: Worn) => (isBroken(p) ? 0 : hpShare(p));
/** How brightly anything that gives light does, 0..1 of what its kind says. Nothing broken gives any; a mana part dims as it is damaged; a flame is a flame. */
export const glow = (p: Worn) => (isBroken(p) ? 0 : isManaPart(p.kind) ? 0.4 + 0.6 * hpShare(p) : 1);
