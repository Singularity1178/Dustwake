// Buying and selling over a counter (sim). What is sold, what it costs and what a keeper gives for things is
// content/wares.ts; the counter as the player sees it is screens/shop.ts. No DOM, no Math.random.
//
// A keeper buys with the money in the till, and there is only so much of it: what is put out of a morning is a hash of the
// world, the shop and the day, and what is taken and paid since then is kept beside the day it was for. So the till fills
// again by itself the next time the shop opens, nothing has to tick for it, and a day the golem never saw was still a day.
// What the golem spends goes in: buying something leaves them more to buy from it with.
//
// Each of the two is all or nothing: what is asked for changes hands, or nothing does.
import { SHOPS } from "../content/shops";
import { WARES, askFor, offerFor } from "../content/wares";
import { ITEM_NAMES, isCritical, type ItemId } from "../content/items";
import type { Establishment } from "../content/town";
import { hash01 } from "../content/daycycle";
import { actorById, emit, type Actor, type World } from "../world/world";
import { giveItem, roomFor } from "./inventory";
import { canAfford, coinsOf, gainCoins, spendCoins } from "./money";
import { KEEPER_REACH, isKeeper } from "./shops";
import { grudge } from "./memory";
import { TERMS } from "./talkTerms";

const shopOf = (a: Actor) => a.keeper!.shop as Establishment;

// ---------------------------------------------------------------- the till
/** The day's trading it is, or that was last. It begins an hour before the shop is to open: the till is counted out first thing. */
export const tradingDay = (w: World, shop: Establishment): number => Math.floor(w.day - (SHOPS[shop].hours.open - 1) / 24);
/** What is put in a till of a morning (copper, in whole silver). */
export function floatOf(w: World, shop: Establishment, day = tradingDay(w, shop)): number {
  const [lo, hi] = WARES[shop].till;
  return Math.round((lo + hash01(`${w.seed}:till:${shop}`, day) * (hi - lo)) / 100) * 100;
}
/** What a keeper has to buy with now. */
export function tillOf(w: World, a: Actor): number {
  const shop = shopOf(a), day = tradingDay(w, shop), T = a.keeper!.till;
  return floatOf(w, shop, day) + (T?.day === day ? T.by : 0);
}
function ring(w: World, a: Actor, copper: number) {
  const day = tradingDay(w, shopOf(a)), T = a.keeper!.till;
  a.keeper!.till = { day, by: (T?.day === day ? T.by : 0) + copper };
}

// ---------------------------------------------------------------- whether there is a deal
/** Why `by` cannot deal with this keeper now. Null: they can. */
export function dealRefusal(w: World, by: Actor, a: Actor | undefined): string | null {
  if (!a || !isKeeper(a) || a.area !== by.area) return "THERE IS NOBODY AT THE COUNTER";
  if (Math.hypot(a.x - by.x, a.y - by.y) > KEEPER_REACH + 14) return "TOO FAR FROM THE COUNTER";
  return grudge(w, a) >= 2 ? "THEY WILL NOT SERVE YOU" : null;
}
/** The most of an item that money and room allow `by` to buy. */
export const mostToBuy = (w: World, by: Actor, item: ItemId): number => Math.min(Math.floor(coinsOf(by) / Math.max(1, askFor(item))), roomFor(w, by, item));
/** The most out of pack slot `slot` the keeper would take and can pay for. */
export function mostToSell(w: World, by: Actor, a: Actor, slot: number): number {
  const s = by.inventory[slot], each = s ? offerFor(shopOf(a), s.item) : 0;
  return s && each ? Math.min(s.n, Math.floor(tillOf(w, a) / each)) : 0;
}

/** Why `n` of an item cannot be bought here. Null: they can. */
export function buyRefusal(w: World, by: Actor, a: Actor, item: ItemId, n: number): string | null {
  const why = dealRefusal(w, by, a);
  if (why) return why;
  if (!WARES[shopOf(a)].sells.includes(item) || !askFor(item) || !Number.isSafeInteger(n) || n < 1) return "THEY DO NOT SELL THAT";
  if (!canAfford(by, askFor(item) * n)) return "NOT ENOUGH COIN";
  return roomFor(w, by, item) < n ? "NO ROOM IN THE PACK" : null;
}
/** Why `n` out of pack slot `slot` cannot be sold here. Null: they can. */
export function sellRefusal(w: World, by: Actor, a: Actor, slot: number, n: number): string | null {
  const why = dealRefusal(w, by, a), s = by.inventory[slot];
  if (why) return why;
  if (!s || !Number.isSafeInteger(n) || n < 1 || n > s.n) return "NOTHING THERE TO SELL";
  if (isCritical(s.item)) return "YOU MAY NEED THAT";
  const each = offerFor(shopOf(a), s.item);
  if (!each) return "THEY WILL NOT HAVE IT";
  return tillOf(w, a) < each * n ? "THEY HAVE NOT THE MONEY" : null;
}

// ---------------------------------------------------------------- the deal
export interface Deal { ok: boolean; item?: ItemId; n: number; /** What changed hands, in copper. */ coins: number; text: string }
const no = (text: string): Deal => ({ ok: false, n: 0, coins: 0, text });

/** Buy `n` of an item from keeper `keeper`, into the pack. */
export function buy(w: World, by: Actor, keeper: string, item: ItemId, n = 1): Deal {
  const a = actorById(w, keeper), why = a ? buyRefusal(w, by, a, item, n) : dealRefusal(w, by, a);
  if (!a || why) return no(why!);
  const coins = askFor(item) * n;
  spendCoins(w, by, coins);
  ring(w, a, coins);
  giveItem(w, by, item, n);
  emit(w, { t: "traded", actor: by.id, keeper, item, n, coins: -coins });
  return { ok: true, item, n, coins, text: `BOUGHT ${n} ${ITEM_NAMES[item]}` };
}

/** Sell `n` of what is in pack slot `slot` to keeper `keeper`. */
export function sell(w: World, by: Actor, keeper: string, slot: number, n = 1): Deal {
  const a = actorById(w, keeper), why = a ? sellRefusal(w, by, a, slot, n) : dealRefusal(w, by, a);
  if (!a || why) return no(why!);
  const s = by.inventory[slot]!, item = s.item, coins = offerFor(shopOf(a), item) * n;
  if (s.n > n) s.n -= n; else by.inventory[slot] = null;
  ring(w, a, -coins);
  gainCoins(w, by, coins);
  emit(w, { t: "traded", actor: by.id, keeper, item, n, coins });
  return { ok: true, item, n, coins, text: `SOLD ${n} ${ITEM_NAMES[item]}` };
}

/** The keeper lays out what there is (the `browseWares` effect: content/dialogue.ts). Presentation opens the counter. */
export function browseWares(w: World, by: Actor, keeper: string | undefined) {
  const a = keeper ? actorById(w, keeper) : undefined, why = dealRefusal(w, by, a);
  if (why) emit(w, { t: "message", actor: by.id, text: why });
  else emit(w, { t: "openShop", actor: by.id, keeper: a!.id });
}

TERMS.set("trading", (w, by, a) => !dealRefusal(w, by, a));
