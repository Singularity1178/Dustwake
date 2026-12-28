// Mana in the base (data): what makes it, what carries it, what keeps it and what uses it up. The lore is
// docs/world/mana.md, how the parts work together docs/sim/mana.md. Pure; no DOM, no World. sim/mana.ts works out the
// networks from what stands in an area, and runs them.
//
// ONE ROW IN `MANA` IS ALL A THING NEEDS to be part of the mana works: lines join it, the network feeds it or is fed by
// it, damage makes it worth less, a save keeps what is in it, and inspecting it says what it does.
//
// Every part is an ordinary prop, so the build menu, blueprints, taking things apart, saves and lights all work on it as
// on anything else. So do damage and repair (content/durability.ts), and here they count for more: a part is worth as
// much as is left of it. One at 40% makes, draws or keeps 40% of what it says below; a broken one (under 20%) nothing.
import { hpShare, isBroken, type Worn } from "./durability";

/** The colour of mana, everywhere: the light of the rune circle. */
export const MANA_COL: [number, number, number] = [0.6, 0.38, 1];

/**
 * What a kind of prop is to the mana works. The numbers are for a whole one. Any of them can go together:
 *
 *   makes            a maker: puts so much into its line.
 *   draws            a user: wants so much out of its line, all the time. It gets less when there is not enough to go
 *                    round (sim/mana.ts: share), and it is for the thing itself to say what it does with less.
 *   holds            a store: keeps what nobody on its line wants, and gives it back when they want more than is made.
 *   draws + holds    a tank: it draws only until it is full, and what is in it is its own. No line ever gets it back.
 *   (none of them)   only something a line runs up to.
 */
export interface ManaRole {
  /** A piece of line, a tile of floor each. It passes everything until it is broken. Lines run in the open, over floor: never through stone. */
  carries?: true;
  /** Mana a second. */
  makes?: number;
  /** Mana a second. */
  draws?: number;
  /** Mana. */
  holds?: number;
  /** For a thing larger than its tile: a line comes up to it anywhere this near its middle (px). Else: on its tile, or on one of the four beside it. */
  reach?: number;
}

export const MANA: Record<string, ManaRole> = {
  conduit: { carries: true },
  /**
   * A small crystal on a stand, set up wherever there is more mana about than usual (things made with magic, things that
   * grow by it). It draws mana out of the air by itself.
   */
  collector: { makes: 0.5 },
  /** The crystals the reserve is made of, each a store of its own. */
  manacrystal: { holds: 250 },
  /**
   * A golem stands at one to fill its core out of it, or to put energy by in it (sim/charger.ts). One whole collector is
   * more than enough for it: the artificery's has nothing else.
   */
  manacharger: { draws: 0.4, holds: 400 },
  /**
   * The translocation circle in the halls. It works while it gets ALL it draws, and glows with what it gets short of
   * that (sim/ritual.ts). Two whole collectors light it; three do with a charger filling off the same line. There are
   * four on its side of the falls, so it never takes all of them.
   */
  runesite: { draws: 1, reach: 66 },
  managauge: {},
};

export const manaRole = (kind: string): ManaRole | undefined => MANA[kind];
export const isManaPart = (kind: string) => kind in MANA;
export const isManaLine = (kind: string) => !!MANA[kind]?.carries;
/** It keeps mana for its whole line (a crystal of the reserve), not only for itself (a charger). */
export const isStore = (kind: string) => !!MANA[kind]?.holds && !MANA[kind].draws;
export const kindsThat = (is: (r: ManaRole) => unknown) => Object.keys(MANA).filter((k) => is(MANA[k]));

/** What a mana part is good for as it stands, 0..1: what is left of it, and nothing once it is broken. */
export const worth = (p: Worn) => (isBroken(p) ? 0 : hpShare(p));
/** How much a thing can keep as it stands. */
export const roomIn = (p: Worn) => (MANA[p.kind]?.holds ?? 0) * worth(p);
/** How brightly anything that gives light does, 0..1 of what its kind says. Nothing broken gives any; a mana part dims as it is damaged; a flame is a flame. */
export const glow = (p: Worn) => (isBroken(p) ? 0 : isManaPart(p.kind) ? 0.4 + 0.6 * hpShare(p) : 1);
