// Hit points of everything that can be built (data), and the few rules that follow from them. Pure; no DOM, no World.
// How damage is done and mended is sim/durability.ts, how it looks art/damage.ts; the whole of it: docs/sim/durability.md.
//
// A buildable is in one of three states, all read off the hit points it has left:
//
//   whole or damaged   it works as it always does, however battered (a mana part gives less: content/mana.ts).
//   broken             it `breaks`, and has less than BROKEN_UNDER of its hit points left, down to none at all: it stands
//                      there and is of no use until it is repaired to that much again.
//   gone               it is `destroyed`: at no hit points it falls to pieces. What was in it or on it is left on the ground.
//
// What a prop keeps is the damage done to it (`PropInst.dmg`), never the hit points left, so a change to a number here
// reaches every one that stands, in old saves too.
//
// A new buildable needs a row here and nothing else (the content lint asks for it): the damage is drawn on its own sprite.

export type DamageEnd = "breaks" | "destroyed";
export interface Durability {
  /** Hit points when whole. (The golem's fist does 8, its iron arm 12, both arms brought down 24: content/combat.ts.) */
  hp: number;
  /**
   * What becomes of it: "breaks" for a thing that is of use, and is worth mending where it stands (a bench, a furnace);
   * "destroyed" for a thing so slight that there would be nothing left to mend (a chair, a banner).
   */
  end: DamageEnd;
  /**
   * The art kind of a sprite of its own for the BROKEN state, never for damage short of that. Most things need none: the
   * general look (art/damage.ts) says "broken" well enough. Give it one only where pieces missing would not read as
   * broken: a crystal that has to look snapped off and dead, a line that has to look parted.
   */
  brokenArt?: string;
}

/**
 * By prop kind. Every kind a recipe builds (content/build.ts) is here, and the mana charger and the quarry's pit, which none builds. The
 * golem's first arm takes about 4 blows to put out a wall torch, 11 to break a workbench, 31 an anvil (which is to say
 * that nobody does it by accident); a chair is matchwood in 4.
 */
export const DURABILITY: Record<string, Durability> = {
  // ---- light: broken, it gives none
  torch: { hp: 30, end: "breaks" },
  torch_post: { hp: 40, end: "breaks" },
  brazier: { hp: 100, end: "breaks" },
  // ---- craft
  workbench: { hp: 100, end: "breaks" },
  forge: { hp: 200, end: "breaks" },
  anvil: { hp: 300, end: "breaks" },
  // ---- defense
  barricade: { hp: 120, end: "destroyed" },
  // ---- walls (content/walls.ts): what is hung on one comes down with it
  stonewall: { hp: 260, end: "destroyed" },
  woodwall: { hp: 130, end: "destroyed" },
  // ---- furniture and decor
  table: { hp: 60, end: "destroyed" },
  chair: { hp: 30, end: "destroyed" },
  /** Hard to break, for what is kept in it. */
  storage_chest: { hp: 150, end: "breaks" },
  banner: { hp: 20, end: "destroyed" },
  // ---- the mana works (content/mana.ts): what one of them is worth goes by how much of it is left
  collector: { hp: 60, end: "breaks", brokenArt: "collector_broken" },
  manacrystal: { hp: 80, end: "breaks", brokenArt: "manacrystal_broken" },
  conduit: { hp: 40, end: "breaks", brokenArt: "conduit_broken" },
  manacharger: { hp: 150, end: "breaks" },
  // ---- the ways between levels: broken, nobody goes up or down by it (sim/portals.ts)
  quarrypit: { hp: 200, end: "breaks", brokenArt: "quarrypit_broken" },
  shaftdown: { hp: 80, end: "breaks" },
  shaftup: { hp: 80, end: "breaks" },
};

/** A thing that `breaks` is broken while it has less than this share of its hit points. */
export const BROKEN_UNDER = 0.2;
/** Repairing goes stroke by stroke: what one puts back, as a share of the whole, and how long it takes (s, at the golem's pace). */
export const REPAIR = { share: 0.1, dur: 0.35 } as const;

/** Anything with a kind and damage on it. */
export interface Worn { kind: string; dmg: number }
/** Shares come out of divisions: a hair either way is no difference. */
const HAIR = 1e-9;

export const durabilityOf = (kind: string): Durability | undefined => DURABILITY[kind];
/** Hit points when whole; 0 for a thing that has none (it cannot be damaged at all). */
export const maxHpOf = (kind: string) => DURABILITY[kind]?.hp ?? 0;
export const hpLeft = (p: Worn) => { const max = maxHpOf(p.kind); return Math.min(max, Math.max(0, max - p.dmg)); };
/** How much of it is left, 0..1. A thing without hit points is always whole. */
export const hpShare = (p: Worn) => { const max = maxHpOf(p.kind); return max ? hpLeft(p) / max : 1; };
export const isDamaged = (p: Worn) => hpShare(p) < 1 - HAIR;
export const isBroken = (p: Worn) => DURABILITY[p.kind]?.end === "breaks" && hpShare(p) < BROKEN_UNDER - HAIR;
/** Whole percent, as it is shown. Rounded down, so nothing damaged says 100% and nothing broken says 20%. */
export const hpPercent = (p: Worn) => Math.floor(hpShare(p) * 100 + HAIR);
/** The damage on a thing that has `share` of its hit points left: how a map says that something is battered (PropDef.startHp). */
export const damageAt = (kind: string, share: number) => maxHpOf(kind) * (1 - Math.min(1, Math.max(0, share)));
