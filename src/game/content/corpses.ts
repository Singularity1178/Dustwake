// What the dead leave (data). Pure; no DOM, no World. sim/corpses.ts makes bodies from these rows and takes things off
// them; screens/loot.ts lays a body plan out; corpseArt.ts draws what is still on one. Adding to it is adding rows:
//
//   - a race: a BODY_PLANS row (which slots its body has, and what an empty one says), named in PLAN_BY_DEFINITION. A
//     plan is about the body alone: a person has a torso and legs to dress, a golem a socket and runes.
//   - an outfit: a WARDROBE row (what comes off a body of that trade), its items in content/items.ts.
//   - a being that leaves nothing: `noBody` on its row in content/combat.ts.
import { HUMAN_SLOTS, type GearSlot } from "./gear";
import type { ItemId } from "./items";

/** A slot of a body: a gear slot, or the socket its power core sits in. */
export type BodySlot = "power" | GearSlot;
export type PlanId = "human" | "goblin" | "golem" | "worker";

export interface BodyPlan {
  slots: readonly BodySlot[];
  /** What the cursor on an empty slot says (up to 3 lines, 34 characters each). */
  empty: Partial<Record<BodySlot, string[]>>;
}

const BARE = ["NOTHING THERE."], SPENT = ["THE SOCKET IS EMPTY. ONLY DUST", "WHERE THE LIGHT WAS."];
export const BODY_PLANS: Record<PlanId, BodyPlan> = {
  human: {
    slots: HUMAN_SLOTS,
    empty: { head: ["A BARE HEAD."], torso: ["ONLY A LINEN SHIRT."], legs: ["ONLY LINEN DRAWERS."], back: ["NOTHING ON THE BACK."], armR: ["AN EMPTY HAND."], armL: ["AN EMPTY HAND."] },
  },
  goblin: {
    slots: ["head", "torso", "armR", "back"],
    empty: { head: ["ALL EARS, AND NOTHING ON THEM."], torso: ["ONLY WHAT IT WAS BORN IN, AND", "SOME STRING."], back: ["NOTHING ON THE BACK."], armR: ["AN EMPTY HAND."] },
  },
  /** The watch's guard golems and the labour golems: made for one job, and given nothing for it. */
  golem: { slots: ["power", "armR", "armL", "rune0"], empty: { power: SPENT, armR: ["A FIST, AND NOTHING FITTED TO IT."], armL: ["A FIST, AND NOTHING FITTED TO IT."], rune0: ["NO RUNE WAS EVER SET HERE."] } },
  /** The worker golem's own two (content/actors.ts). */
  worker: { slots: ["power", "rune0"], empty: { power: SPENT, rune0: ["NO RUNE IS SET HERE."] } },
};
export const emptyText = (plan: PlanId, slot: BodySlot): string[] => BODY_PLANS[plan].empty[slot] ?? BARE;

/** The plan of each actor definition (content/actors.ts). Anything not named is a person. */
export const PLAN_BY_DEFINITION: Record<string, PlanId> = { golem: "golem", guardian: "golem", labour_golem: "golem", worker_golem: "worker", goblin: "goblin" };

/** What somebody of each trade (content/folk.ts: ARCHETYPES) has on. `default`: everybody else, the keepers too. A hat only comes off somebody drawn in one. */
export const WARDROBE: Record<string, Partial<Record<GearSlot, ItemId>>> = {
  watch: { head: "watch_helm", torso: "watch_tabard", legs: "watch_breeches", armR: "watch_spear", armL: "lantern" },
  soldier: { head: "soldier_helm", torso: "soldier_surcoat", legs: "soldier_breeches", armR: "soldier_spear" },
  goblin_raider: { torso: "goblin_rags", armR: "goblin_club" },
  goblin_slinger: { torso: "goblin_rags", armR: "goblin_sling" },
  goblin_gatherer: { torso: "goblin_rags" },
  goblin_boss: { head: "dented_pot", torso: "goblin_rags", armR: "goblin_club" },
  default: { head: "felt_hat", torso: "homespun_tunic", legs: "homespun_trousers" },
};

/** Is that a spear? It is drawn beside the body, and reaches past its head. */
export const isSpear = (item: ItemId | null | undefined): boolean => item === "watch_spear" || item === "soldier_spear";

/** Slots a body's belongings are laid out in, at least. */
export const BODY_POCKETS = 8;
/** How near the golem must be to go through a body (px). */
export const LOOT_REACH = 20;
