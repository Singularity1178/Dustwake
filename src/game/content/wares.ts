// What Westwake's shops sell, what things are worth, and what a keeper has in the till (data). Pure; no DOM, no World.
// sim/trade.ts does the buying and selling; screens/shop.ts is the counter.
//
// Everything is priced off a labourer's day, 5 silver: the yardstick at the top of content/money.ts. WORTH is what a shop
// asks for one. What a keeper gives for the same thing is a share of that (BUYING): half if it is their own trade, a
// quarter if it is not, rounded down. What comes to less than a copper they will not have at all.
//
// To keep money from being made by carrying things round in a circle, a made thing's worth is never more than twice what
// its materials cost over a counter (tests/trade.test.ts goes through the recipes).
//
//   - something more to sell: a WARES row's `sells`, and its WORTH.
//   - what a shop pays its better price for: `deals`.
//   - how much money it has to buy with: `till`.
import { SILVER, GOLD } from "./money";
import { ITEMS, isCritical, type ItemId, type ItemTag } from "./items";
import type { Establishment } from "./town";

/**
 * What one is worth, in copper. Something with no row here is worth nothing to anybody, and no shop will have it. (The
 * tutorial's items have none on purpose: progress hangs on them.)
 */
export const WORTH: Partial<Record<ItemId, number>> = {
  // out of the ground, and off the trees
  dirt: 2, wood: 6, stone: 4, planks: 8, cut_stone: 10,
  iron_ore: 80, iron_ingot: 2 * SILVER,
  slime_gel: 12, mushroom: 15, mana_crystal: 5 * SILVER,
  // the stones of the deep, rough; a ruby already cut; and the cores made of them
  quartz: 8 * SILVER, agate: 10 * SILVER, garnet: 12 * SILVER, amethyst: 15 * SILVER,
  sapphire: 3 * GOLD, emerald: 4 * GOLD, large_ruby: 5 * GOLD, diamond: 9 * GOLD,
  quartz_core: 15 * SILVER, agate_core: 18 * SILVER, garnet_core: 22 * SILVER, amethyst_core: 28 * SILVER,
  sapphire_core: 5 * GOLD + 50 * SILVER, emerald_core: 7 * GOLD + 50 * SILVER, ruby_core: 9 * GOLD, diamond_core: 17 * GOLD,
  // what is left of the old realm
  coin: 15 * SILVER, goblet: 60 * SILVER, crown: 6 * GOLD,
  // ironwork: a working tool is 6 to 15 silver, and a tempered one more
  head_shovel: 6 * SILVER, head_axe: 9 * SILVER, head_pickaxe: 10 * SILVER,
  head_shovel_rusted: 1 * SILVER, head_axe_rusted: 1 * SILVER, head_pickaxe_rusted: 1 * SILVER,
  head_shovel_fine: 14 * SILVER, head_axe_fine: 18 * SILVER, head_pickaxe_fine: 20 * SILVER,
  shovel: 7 * SILVER, axe: 10 * SILVER, pickaxe: 11 * SILVER,
  shovel_fine: 15 * SILVER, axe_fine: 19 * SILVER, pickaxe_fine: 21 * SILVER,
  lantern: 12 * SILVER, dented_pot: 1 * SILVER,
  // a carved rune: a day's wages and a little over, which is what it takes somebody who knows how; in iron it is worth what both are
  rune_swift: 8 * SILVER, rune_glow: 6 * SILVER,
  head_shovel_swift: 22 * SILVER, head_axe_swift: 26 * SILVER, head_pickaxe_swift: 28 * SILVER,
  head_shovel_glow: 20 * SILVER, head_axe_glow: 24 * SILVER, head_pickaxe_glow: 26 * SILVER,
  basket: 90,
  // clothes and arms: a plain tunic is 4 silver, a spear 40, a guard's whole kit 6 gold
  felt_hat: 2 * SILVER, homespun_tunic: 4 * SILVER, homespun_trousers: 6 * SILVER,
  watch_helm: 80 * SILVER, watch_tabard: 4 * GOLD, watch_breeches: 80 * SILVER, watch_spear: 40 * SILVER,
  soldier_helm: 80 * SILVER, soldier_surcoat: 4 * GOLD, soldier_breeches: 80 * SILVER, soldier_spear: 40 * SILVER,
  goblin_rags: 3, goblin_club: 8, goblin_sling: 20,
};

/** What a keeper gives, as a share of what the thing is worth: in their own line of trade, and for anything else. */
export const BUYING = { own: 0.5, other: 0.25 } as const;

export interface WaresDef {
  /** What is on the shelves, in the order it is shown. */
  sells: ItemId[];
  /** Their own line of trade: kinds of thing (an item's tags), or the very thing. They pay the better price for these. */
  deals: (ItemTag | ItemId)[];
  /** What is in the till of a morning, least and most, in copper (by hash of the day: sim/trade.ts). */
  till: readonly [number, number];
  /**
   * What ought to be on the shelves and is not in the game yet. Where there is next to nothing else, `dirt` stands there in
   * its place: take it out of `sells` as these come in. Worked out in docs/sim/trade.md, with prices.
   */
  toCome: string[];
}

export const WARES: Record<Establishment, WaresDef> = {
  smithy: {
    sells: ["head_shovel", "head_axe", "head_pickaxe", "shovel", "axe", "pickaxe", "head_shovel_fine", "head_axe_fine", "head_pickaxe_fine", "iron_ingot", "lantern"],
    deals: ["tool", "iron_ore", "iron_ingot", "dented_pot"], till: [25 * SILVER, 45 * SILVER],
    toCome: ["NAILS", "HINGES", "HORSESHOES", "KETTLES", "KITCHEN KNIVES", "CHAIN"],
  },
  armory: {
    sells: ["dirt"],
    deals: ["weapon", "watch_helm", "watch_tabard", "watch_breeches", "soldier_helm", "soldier_surcoat", "soldier_breeches", "dirt"], till: [50 * SILVER, 90 * SILVER],
    toCome: ["ASH SPEARS", "SHORT SWORDS", "ROUND SHIELDS", "PADDED COATS", "MAIL SHIRTS", "STEEL CAPS", "GOLEM PLATING"],
  },
  jeweler: {
    sells: ["quartz", "agate", "garnet", "amethyst", "sapphire", "emerald", "diamond", "mana_crystal"],
    deals: ["relic", "power", "rune", "quartz", "agate", "garnet", "amethyst", "sapphire", "emerald", "large_ruby", "diamond", "mana_crystal"], till: [2 * GOLD, 5 * GOLD],
    toCome: ["SILVER RINGS", "BROOCHES", "LOCKETS", "LIGHT RUNES FOR THE HOUSE"],
  },
  tailor: {
    sells: ["felt_hat", "homespun_tunic", "homespun_trousers", "dirt"],
    deals: ["clothing", "dirt"], till: [20 * SILVER, 40 * SILVER],
    toCome: ["BOLTS OF CLOTH", "CLOAKS", "GLOVES", "GOOD BOOTS", "SATCHELS", "A CLOAK CUT FOR A GOLEM"],
  },
  tavern: {
    sells: ["dirt"],
    deals: ["mushroom", "dirt"], till: [25 * SILVER, 50 * SILVER],
    toCome: ["ALE", "CIDER", "BREAD", "STEW", "SMOKED EEL", "DALE CHEESE", "A BED FOR THE NIGHT"],
  },
  guild: {
    sells: ["lantern", "dirt"],
    deals: ["slime_gel", "goblin_club", "goblin_sling", "relic", "dirt"], till: [60 * SILVER, 120 * SILVER],
    toCome: ["ROPE", "TORCHES", "TRAIL RATIONS", "BANDAGES", "LOCAL MAPS", "BEDROLLS"],
  },
};

/** What a shop asks for one of something. */
export const askFor = (item: ItemId): number => WORTH[item] ?? 0;
/** Is this their own line of trade? */
export const inTheirLine = (shop: Establishment, item: ItemId): boolean => WARES[shop].deals.some((d) => d === item || (ITEMS[item].tags as readonly string[]).includes(d));
/** What the keeper of `shop` gives for one. 0: they will not have it. */
export const offerFor = (shop: Establishment, item: ItemId): number => (isCritical(item) ? 0 : Math.floor(askFor(item) * (inTheirLine(shop, item) ? BUYING.own : BUYING.other)));
