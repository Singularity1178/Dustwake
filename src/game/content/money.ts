// Money (data). Pure; no DOM, no World. sim/money.ts moves it about; ui/coins.ts draws it.
//
// Money is counted, not carried: an actor (Actor.coins) or a body (Corpse.coins) has so many coppers, and that takes up
// no room in a pack. Coins of four metals, each worth a hundred of the one below it, are only how an amount is shown and
// spoken of.
//
// WHAT IT BUYS. Everything is hung on a labourer's day: 5 silver, so a gold is about three weeks of work (a day in
// seven is rest). One of the watch gets 7. A mug of ale is 12 copper and a loaf 10, supper at the Sunken Crown 45, a bed
// there 80. A plain tunic is 4 silver, good boots 9, a working tool 6 to 15. A spear is 40, a guard's whole kit 6 gold, a
// proper breastplate 9. A cottage is 40 gold and a mansion several hundred, which people still count out in gold:
// platinum (a gold hundred times over) is for banks and the Crown, and most people never see one.

/** One coin of each metal in copper, the most precious first. */
export const COINS = [
  { id: "platinum", name: "PLATINUM", worth: 1_000_000 },
  { id: "gold", name: "GOLD", worth: 10_000 },
  { id: "silver", name: "SILVER", worth: 100 },
  { id: "copper", name: "COPPER", worth: 1 },
] as const;
export type CoinId = (typeof COINS)[number]["id"];

export const COPPER = 1, SILVER = 100, GOLD = 10_000, PLATINUM = 1_000_000;

/** What a day's work pays (copper). */
export const WAGES = { labourer: 5 * SILVER, watch: 7 * SILVER } as const;

/** An amount as the fewest coins, the most precious first, metals there are none of left out. Nothing at all: no rows. */
export function inCoins(copper: number): { id: CoinId; name: string; n: number }[] {
  let left = Math.max(0, Math.floor(copper));
  return COINS.flatMap((c) => {
    const n = Math.floor(left / c.worth);
    left -= n * c.worth;
    return n ? [{ id: c.id, name: c.name, n }] : [];
  });
}

/** A sum as people say it: "15 SILVER", "1 GOLD 20 SILVER". Nobody quotes a price in platinum, so gold runs on past a hundred. */
export function moneyText(copper: number): string {
  const rows = inCoins(copper), plat = rows.find((r) => r.id === "platinum")?.n ?? 0;
  const gold = (rows.find((r) => r.id === "gold")?.n ?? 0) + plat * (PLATINUM / GOLD);
  const parts = [...(gold ? [`${gold} GOLD`] : []), ...rows.filter((r) => r.id === "silver" || r.id === "copper").map((r) => `${r.n} ${r.name}`)];
  return parts.join(" ") || "NOTHING";
}

/**
 * What somebody has on them, least and most, in copper (each their own, from the world seed: sim/corpses.ts). By trade
 * (content/folk.ts: ARCHETYPES) for a townsperson; made things have no use for it. `default`: any trade not named.
 */
export const PURSES: Record<string, readonly [number, number]> = {
  watch: [4 * SILVER, 18 * SILVER],
  guard_golem: [0, 0],
  labourer: [1 * SILVER, 9 * SILVER],
  apprentice: [20, 250],
  adventurer: [3 * SILVER, 40 * SILVER],
  resident: [150, 12 * SILVER],
  elder: [2 * SILVER, 15 * SILVER],
  // (their own money: what is in the till is the shop's, content/wares.ts)
  smith: [3 * SILVER, 16 * SILVER],
  armourer: [5 * SILVER, 24 * SILVER],
  jeweller: [12 * SILVER, 60 * SILVER],
  tailor: [3 * SILVER, 15 * SILVER],
  innkeeper: [3 * SILVER, 18 * SILVER],
  clerk: [2 * SILVER, 12 * SILVER],
  hunter: [60, 6 * SILVER],
  forager: [30, 4 * SILVER],
  carter: [2 * SILVER, 14 * SILVER],
  wayfarer: [60, 9 * SILVER],
  merchant: [30 * SILVER, 140 * SILVER],
  soldier: [1 * SILVER, 9 * SILVER],
  courier: [2 * SILVER, 8 * SILVER],
  drover: [1 * SILVER, 12 * SILVER],
  handler: [3 * SILVER, 15 * SILVER],
  tinker: [90, 7 * SILVER],
  minstrel: [15, 4 * SILVER],
  scholar: [80, 6 * SILVER],
  bargeman: [1 * SILVER, 11 * SILVER],
  northerner: [8 * SILVER, 60 * SILVER],
  leaguer: [20 * SILVER, 120 * SILVER],
  hillfolk: [12 * SILVER, 80 * SILVER],
  goblin_raider: [4, 90],
  goblin_slinger: [4, 90],
  goblin_gatherer: [0, 30],
  goblin_boss: [2 * SILVER, 9 * SILVER],
  default: [1 * SILVER, 10 * SILVER],
};
