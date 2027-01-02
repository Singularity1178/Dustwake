// Buying and selling over a counter (content/wares.ts, content/itemStats.ts, sim/trade.ts, screens/shop.ts, ui/papers.ts):
// the data (everything worth something has a price, and nothing can be carried round in a circle for a profit), the till
// (a float by the day, what is taken and paid on top of it, full again the next morning), each way a deal is refused, the
// keeper's window and the way from it to the counter, and the counter itself by keys and by mouse, drawn and linted.
// Pictures go to .test-out/shots/shop/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { screenHost, assertTextFits, UI_SCALES, type ScreenHost, type UiScale } from "./support/screenHost";
import { createWorld, emit, getArea, player, type Actor, type World } from "../src/game/world/world";
import { stepWorld } from "../src/game/sim/step";
import { advanceDayTo } from "../src/game/sim/daytime";
import { DIALOGUE } from "../src/game/content/dialogue";
import { ITEMS, ITEM_IDS, isCritical, maxStack, type ItemId } from "../src/game/content/items";
import { itemKind, itemStats } from "../src/game/content/itemStats";
import { CRAFT_RECIPES } from "../src/game/content/crafting";
import { GOLD, SILVER } from "../src/game/content/money";
import { SHOPS } from "../src/game/content/shops";
import { ESTABLISHMENTS, interiorId, type Establishment } from "../src/game/content/town";
import { BUYING, WARES, WORTH, askFor, inTheirLine, offerFor } from "../src/game/content/wares";
import { addItems, capacity } from "../src/game/sim/inventory";
import { countItem } from "../src/game/sim/inventoryOps";
import { coinsOf } from "../src/game/sim/money";
import { keeperOf, keeperTalk } from "../src/game/sim/shops";
import { browseWares, buy, buyRefusal, dealRefusal, floatOf, mostToBuy, mostToSell, sell, sellRefusal, tillOf, tradingDay } from "../src/game/sim/trade";
import { serialize, deserialize } from "../src/game/world/save";
import { ShopUi, MOST } from "../src/game/screens/shop";
import { PAPER_TTL } from "../src/game/ui/papers";
import { GainFeed, drawGains } from "../src/game/ui/gains";
import { SHOP_GAINS_W } from "../src/game/screens/shop";
import { OVER } from "./support/places";
import { goInto } from "./support/rooms";
import { fitsFont2 } from "../src/game/ui/font2";
import { sentence } from "../src/game/ui/text";

/** The golem at the counter of a shop, at 10 in the morning unless told otherwise, with so much money. */
function atCounter(shop: Establishment, o: { hour?: number; coins?: number } = {}): { w: World; pl: Actor; a: Actor } {
  const w = createWorld(7), pl = player(w);
  getArea(w, OVER); goInto(w, interiorId(shop));
  advanceDayTo(w, o.hour ?? 10.5);
  for (let i = 0; i < 4; i++) stepWorld(w, 0.05); // (who is in at that hour is there)
  const a = keeperOf(w, interiorId(shop))!;
  pl.x = a.x; pl.y = a.y + 28; pl.coins = o.coins ?? 0; // (across the counter from them)
  for (let i = 0; i < pl.inventory.length; i++) pl.inventory[i] = null;
  w.events = [];
  return { w, pl, a };
}

// ---------------------------------------------------------------- the data
test("prices: everything but the tutorial's items is worth something, a shop sells only what has a price, and dirt stands in where there is nothing else", () => {
  for (const id of ITEM_IDS) assert.equal(!!WORTH[id], !isCritical(id), `${id}: a price, unless progress hangs on it`);
  for (const e of ESTABLISHMENTS) {
    const W = WARES[e];
    assert.ok(W.sells.length >= 1 && new Set(W.sells).size === W.sells.length, `${e}: something on the shelves`);
    for (const id of W.sells) assert.ok(askFor(id) > 0, `${e} sells ${id}`);
    assert.ok(W.toCome.length > 0, `${e}: what is still to come`);
    assert.ok(W.till[0] > 0 && W.till[1] > W.till[0]);
    for (const d of W.deals) assert.ok(d in ITEMS || ITEM_IDS.some((i) => (ITEMS[i].tags as readonly string[]).includes(d)), `${e} deals in ${d}`);
    // what they sell, they take back, for the better price
    for (const id of W.sells) if (id !== "lantern" || e === "smithy") assert.ok(inTheirLine(e, id), `${e}: ${id} is their own trade`);
  }
  for (const e of ["armory", "tavern"] as const) assert.deepEqual(WARES[e].sells, ["dirt"], `${e} has only a placeholder yet`);
  // (there is one ruby in the world, and the worker needs it: nobody has another to sell)
  for (const e of ESTABLISHMENTS) assert.ok(!WARES[e].sells.includes("large_ruby"));
});

test("prices keep to the yardstick: a day's labour is five silver, and what it buys is in proportion", () => {
  assert.ok(askFor("shovel") >= 6 * SILVER && askFor("pickaxe") <= 15 * SILVER, "a working tool is 6 to 15 silver");
  assert.equal(askFor("homespun_tunic"), 4 * SILVER); assert.equal(askFor("watch_spear"), 40 * SILVER);
  assert.equal(askFor("watch_helm") + askFor("watch_tabard") + askFor("watch_breeches") + askFor("watch_spear"), 6 * GOLD, "a guard's whole kit");
  assert.ok(askFor("dirt") < 5, "dirt is as near to nothing as money goes");
});

test("no money in going round in circles: nothing bought over one counter brings as much over any other, made into something or not", () => {
  const best = (id: ItemId) => Math.max(...ESTABLISHMENTS.map((e) => offerFor(e, id)));
  const sold = new Map<ItemId, number>(ESTABLISHMENTS.flatMap((e) => WARES[e].sells.map((i) => [i, askFor(i)] as [ItemId, number])));
  for (const [id, ask] of sold) assert.ok(best(id) < ask || best(id) === 1, `${id}: bought for ${ask}, sold for ${best(id)}`);
  // what can be made out of bought things alone, at its cheapest, as far as it goes
  const cost = new Map(sold);
  for (let k = 0; k < 6; k++) for (const r of CRAFT_RECIPES) {
    const parts = r.inputs.map((c) => [c.item, c.n] as [ItemId, number]);
    if (!parts.length || !parts.every(([i]) => cost.has(i))) continue;
    const each = parts.reduce((n, [i, q]) => n + cost.get(i)! * q, 0) / r.output.n;
    if (each < (cost.get(r.output.item) ?? Infinity)) cost.set(r.output.item, each);
  }
  for (const [id, c] of cost) assert.ok(best(id) <= c, `${id}: made of bought things for ${c.toFixed(1)}, sold for ${best(id)}`);
  assert.ok(cost.size > sold.size, "some things can be made of what is sold");
});

test("the figures: every item says what kind it is and something about itself, short enough for the panel, in the interface's font", () => {
  for (const id of ITEM_IDS) {
    assert.ok(itemKind(id), id);
    const s = itemStats(id);
    assert.ok(s.length <= 5, `${id}: ${s.length} rows`);
    for (const r of s) { assert.ok(fitsFont2(sentence(r.name)) && fitsFont2(sentence(r.value)), `${id}: ${r.name} ${r.value}`); assert.ok(r.name.length + r.value.length <= 27, `${id}: ${r.name} ${r.value}`); }
  }
  assert.deepEqual(itemStats("mana_crystal").find((r) => r.tone === "mana"), { name: "ENERGY", value: "+60", tone: "mana" });
  assert.equal(itemStats("axe").find((r) => r.name === "WORK A BLOW")?.value, "x2");
});

// ---------------------------------------------------------------- the till
test("the till: so much put out of a morning, by the day; what is paid and taken comes off it and on to it; the next morning it is full again", () => {
  const { w, pl, a } = atCounter("smithy", { coins: 5 * GOLD });
  const day = tradingDay(w, "smithy"), [lo, hi] = WARES.smithy.till, float = floatOf(w, "smithy");
  for (let d = 0; d < 40; d++) { const f = floatOf(w, "smithy", d); assert.ok(f >= lo && f <= hi && f % SILVER === 0); }
  assert.ok(new Set([...Array(40).keys()].map((d) => floatOf(w, "smithy", d))).size > 5, "not the same every day");
  assert.equal(tillOf(w, a), float);
  assert.ok(buy(w, pl, a.id, "axe", 1).ok);
  assert.equal(tillOf(w, a), float + askFor("axe"), "what the golem paid is in it");
  addItems(w, pl, "iron_ingot", 10);
  assert.ok(sell(w, pl, a.id, pl.inventory.findIndex((s) => s?.item === "iron_ingot"), 10).ok);
  assert.equal(tillOf(w, a), float + askFor("axe") - 10 * offerFor("smithy", "iron_ingot"));
  assert.equal(tillOf(deserialize(serialize(w)), keeperOf(deserialize(serialize(w)), interiorId("smithy"))!), tillOf(w, a), "and it is saved");
  // the night is still the same day's trading, until an hour before the shop opens
  const shut = { ...w, day: day + 1 + (SHOPS.smithy.hours.open - 1.1) / 24 } as World, next = { ...w, day: day + 1 + (SHOPS.smithy.hours.open - 0.9) / 24 } as World;
  assert.equal(tillOf(shut, a), tillOf(w, a)); assert.equal(tillOf(next, a), floatOf(w, "smithy", day + 1));
});

// ---------------------------------------------------------------- deals
test("buying: the money goes, the thing is in the pack, and it is told of; short of money, room or sense, nothing changes hands", () => {
  const { w, pl, a } = atCounter("smithy", { coins: 25 * SILVER });
  const before = coinsOf(pl), d = buy(w, pl, a.id, "iron_ingot", 3);
  assert.ok(d.ok && d.coins === 3 * askFor("iron_ingot"));
  assert.equal(coinsOf(pl), before - d.coins); assert.equal(countItem(pl, "iron_ingot"), 3);
  const kinds = w.events.map((e) => e.t);
  assert.ok(kinds.includes("itemGained") && kinds.includes("traded") && kinds.includes("coins"));
  const same = (why: string, f: () => { ok: boolean; text: string }) => {
    const c = coinsOf(pl), inv = JSON.stringify(pl.inventory), till = tillOf(w, a), r = f();
    assert.ok(!r.ok && r.text === why, `${r.text}, not ${why}`);
    assert.equal(coinsOf(pl), c); assert.equal(JSON.stringify(pl.inventory), inv); assert.equal(tillOf(w, a), till);
  };
  same("NOT ENOUGH COIN", () => buy(w, pl, a.id, "iron_ingot", 50));
  same("THEY DO NOT SELL THAT", () => buy(w, pl, a.id, "diamond", 1));
  same("THEY DO NOT SELL THAT", () => buy(w, pl, a.id, "iron_ingot", 0));
  same("THEY DO NOT SELL THAT", () => buy(w, pl, a.id, "iron_ingot", 1.5));
  pl.coins = 9 * GOLD;
  for (let i = 0; i < capacity(w, pl); i++) pl.inventory[i] ??= { item: "axe", n: 1 };
  assert.equal(mostToBuy(w, pl, "lantern"), 0);
  same("NO ROOM IN THE PACK", () => buy(w, pl, a.id, "lantern", 1));
  assert.equal(mostToBuy(w, pl, "iron_ingot"), maxStack("iron_ingot") - 3, "(a stack that is begun can be filled)");
});

test("selling: half its worth to who deals in it, a quarter to anybody else, as far as their money goes; nobody takes what the golem cannot do without", () => {
  const { w, pl, a } = atCounter("tailor", { coins: 0 });
  assert.equal(offerFor("tailor", "homespun_tunic"), askFor("homespun_tunic") * BUYING.own);
  assert.equal(offerFor("tailor", "iron_ingot"), askFor("iron_ingot") * BUYING.other);
  addItems(w, pl, "sapphire", 4); addItems(w, pl, "chisel", 1); addItems(w, pl, "goblin_rags", 1); addItems(w, pl, "homespun_tunic", 1);
  const slot = (i: ItemId) => pl.inventory.findIndex((s) => s?.item === i);
  const each = offerFor("tailor", "sapphire"), till = tillOf(w, a);
  assert.ok(each > till, "one stone is more than a tailor has");
  assert.equal(sellRefusal(w, pl, a, slot("sapphire"), 1), "THEY HAVE NOT THE MONEY"); assert.equal(mostToSell(w, pl, a, slot("sapphire")), 0);
  assert.equal(sellRefusal(w, pl, a, slot("chisel"), 1), "YOU MAY NEED THAT");
  assert.equal(sellRefusal(w, pl, a, slot("homespun_tunic"), 2), "NOTHING THERE TO SELL");
  assert.equal(sellRefusal(w, pl, a, 63, 1), "NOTHING THERE TO SELL");
  const d = sell(w, pl, a.id, slot("homespun_tunic"), 1);
  assert.ok(d.ok); assert.equal(coinsOf(pl), 2 * SILVER); assert.equal(slot("homespun_tunic"), -1); assert.equal(tillOf(w, a), till - 2 * SILVER);
  // too little to pay for at all
  const t = atCounter("smithy"); addItems(t.w, t.pl, "goblin_rags", 1);
  assert.equal(sellRefusal(t.w, t.pl, t.a, 0, 1), "THEY WILL NOT HAVE IT");
});

test("no deal with nobody there, from across the room, out of hours, or with somebody the golem has wronged", () => {
  const { w, pl, a } = atCounter("smithy", { coins: GOLD });
  assert.equal(dealRefusal(w, pl, a), null);
  assert.equal(dealRefusal(w, pl, undefined), "THERE IS NOBODY AT THE COUNTER");
  const y = pl.y; pl.y += 90;
  assert.equal(dealRefusal(w, pl, a), "TOO FAR FROM THE COUNTER"); assert.ok(!buy(w, pl, a.id, "axe").ok); pl.y = y;
  a.recall = { ...a.recall, grudge: { level: 3, until: w.time + 60 } };
  assert.equal(buyRefusal(w, pl, a, "axe", 1), "THEY WILL NOT SERVE YOU");
  const shut = atCounter("smithy", { hour: 20, coins: GOLD });
  assert.ok(dealRefusal(shut.w, shut.pl, keeperOf(shut.w, interiorId("smithy"))));
});

// ---------------------------------------------------------------- the keeper's window
test("the keeper's window: what they make of it, *BROWSE WARES*, and ... to leave; browsing opens the counter", () => {
  for (const e of ESTABLISHMENTS) assert.ok(DIALOGUE[SHOPS[e].keeper.dialogue], `${e}: a script`);
  const opts = DIALOGUE.shopkeeper.segments[0].pages[0].options!;
  assert.deepEqual(opts.map((o) => o.text), ["*BROWSE WARES*", "..."]);
  assert.ok(DIALOGUE.guild_clerk.segments.some((s) => s.pages.some((p) => p.options?.some((o) => o.text === "*BROWSE WARES*"))), "the guild's clerk sells too");
  const { w, pl, a } = atCounter("smithy");
  keeperTalk(w, pl, a.id);
  const ev = w.events.find((x) => x.t === "dialogue");
  assert.ok(ev && ev.t === "dialogue" && ev.script === "shopkeeper" && ev.npc === a.id);
  browseWares(w, pl, a.id);
  assert.ok(w.events.some((x) => x.t === "openShop" && x.keeper === a.id));
});

// ---------------------------------------------------------------- the counter
const PANEL = { x: 2, y: 0, w: 318, h: 180 };
function counter(shop: Establishment, scale: UiScale = "large", coins = 3 * GOLD) {
  const t = atCounter(shop, { coins }), sh = screenHost(t.w, scale), ui = new ShopUi(sh.host);
  ui.open(t.a.id);
  assert.ok(sh.host.screens.is("shop"));
  return { ...t, sh, ui };
}
const fits = (name: string, sh: ScreenHost) => { const b = sh.draw(); assertTextFits(name, b, PANEL); return b.map((x) => x.shown); };
const age = (sh: ScreenHost, s: number) => { for (let t = 0; t < s; t += 1 / 60) sh.host.screens.update(1 / 60); };

test("the counter, drawn: every shop, every thing on its shelves and everything there is in the pack, at every UI scale; nothing runs over", () => {
  for (const scale of Object.keys(UI_SCALES) as UiScale[]) for (const e of ESTABLISHMENTS) {
    const { sh, ui, w, pl } = counter(e, scale);
    fits(`${e} ${scale}`, sh);
    for (let i = 0; i < WARES[e].sells.length; i++) { sh.press("s"); fits(`${e} ${scale} ${WARES[e].sells[i]}`, sh); sh.press("f"); fits(`${e} ${scale} many`, sh); }
    sh.save(`.test-out/shots/shop/${e}_${scale}.png`);
    if (e !== "jeweler" && e !== "smithy") continue;
    sh.press("r"); assert.equal(ui.tab, "sell");
    const all = ITEM_IDS.slice();
    fits(`${e} ${scale} empty pack`, sh);
    for (let k = 0; k < all.length; k += capacity(w, pl)) {
      pl.inventory.forEach((_, i) => { const id = all[k + i]; pl.inventory[i] = id ? { item: id, n: maxStack(id) } : null; });
      ui.reset(); ui.open(keeperOf(w, interiorId(e))!.id); sh.press("r");
      for (const r of ui.rows()) { ui.sel = r.id; ui.n = r.n; fits(`${e} ${scale} selling ${r.item}`, sh); }
    }
    sh.press("s"); sh.draw(); sh.save(`.test-out/shots/shop/${e}_${scale}_sell.png`);
  }
});

test("the counter, by keys: choose, how many, the price keeps up, buy, and again; the other tab; selling the last of a thing picks nothing else", () => {
  const { sh, ui, w, pl, a } = counter("smithy");
  assert.equal(ui.sel, null, "nothing picked to begin with"); assert.ok(fits("nothing picked", sh).some((t) => /Pick something/.test(t)));
  const at = WARES.smithy.sells.indexOf("iron_ingot");
  for (let i = 0; i <= at; i++) sh.press("s");
  assert.equal(ui.shown()?.item, "iron_ingot");
  sh.press("a"); assert.equal(ui.n, 1, "never less than one");
  sh.press("d"); sh.press("arrowright"); assert.equal(ui.n, 3);
  const t = fits("three ingots", sh);
  assert.ok(t.includes("2") && t.includes("6"), `the price of one and of all: ${t.join(" | ")}`);
  const had = coinsOf(pl);
  sh.press("e"); sh.press("e");
  assert.equal(countItem(pl, "iron_ingot"), 6); assert.equal(coinsOf(pl), had - 6 * askFor("iron_ingot")); assert.equal(ui.n, 3, "the amount stays, for another of the same");
  assert.equal(ui.papers.slips.length, 2, "a slip for each, one over the other");
  // the most, and a move lets go of the amount
  sh.press("f"); assert.equal(ui.n, Math.min(MOST, mostToBuy(w, pl, "iron_ingot")));
  sh.press("w"); assert.equal(ui.n, 1);
  // ---- selling
  sh.press("r"); assert.equal(ui.tab, "sell"); assert.equal(ui.sel, null);
  addItems(w, pl, "dirt", 2); addItems(w, pl, "chisel", 1);
  sh.press("e"); assert.equal(ui.shown()?.item, "iron_ingot", "with nothing picked E only picks"); assert.equal(countItem(pl, "iron_ingot"), 6);
  sh.press("f"); assert.equal(ui.n, 6); const c = coinsOf(pl), till = tillOf(w, a);
  sh.press("e"); assert.equal(countItem(pl, "iron_ingot"), 0); assert.equal(coinsOf(pl) - c, 6 * offerFor("smithy", "iron_ingot")); assert.equal(tillOf(w, a), till - (coinsOf(pl) - c));
  assert.equal(ui.sel, null, "nothing picked now");
  // (unless there is another the same, in a slot of its own)
  addItems(w, pl, "axe", 2); const axes = pl.inventory.flatMap((s, i) => (s?.item === "axe" ? [i] : [])); assert.equal(axes.length, 2);
  ui.sel = axes[0]; sh.press("e"); assert.equal(ui.sel, axes[1]); sh.press("e"); assert.equal(countItem(pl, "axe"), 0); assert.equal(ui.sel, null);
  ui.sel = pl.inventory.findIndex((s) => s?.item === "chisel"); assert.ok(fits("the chisel", sh).includes("You may need that"));
  sh.press("e"); assert.equal(countItem(pl, "chisel"), 1);
  sh.press("escape"); assert.ok(sh.host.screens.is("play"));
});

test("the counter, by mouse: what it is over is shown while nothing is picked; a click picks and another lets go; the arrows, the wheel and the button", () => {
  const { sh, ui, pl } = counter("jeweler", "large", 60 * GOLD);
  const m = (sh.host.uiMouse = { x: NaN, y: NaN, bx: NaN, by: NaN, down: false, pressed: false, released: false, rpressed: false, wheel: 0 });
  const over = (x: number, y: number) => { m.x = x; m.y = y; sh.draw(); return sh.draw(); };
  const click = (x: number, y: number) => { sh.host.t += 1; over(x, y); m.pressed = m.down = true; sh.press(); m.pressed = m.down = false; m.released = true; sh.press(); m.released = false; sh.draw(); };
  const row = (i: number): [number, number] => [40, 34 + 17 * i + 8];
  over(...row(2)); assert.equal(ui.sel, null); assert.equal(ui.shown()?.item, "garnet");
  over(...row(1)); assert.equal(ui.shown()?.item, "agate");
  click(...row(1)); assert.equal(ui.shown()?.item, "agate"); over(...row(3)); assert.equal(ui.shown()?.item, "agate", "what is picked stays put");
  const spot = (id: string) => { const s = (ui as unknown as { spots: { list: { id: string; r: { x: number; y: number; w: number; h: number } }[] } }).spots.list.find((q) => q.id === id)!; return [s.r.x + s.r.w / 2, s.r.y + s.r.h / 2] as [number, number]; };
  click(...spot("more")); click(...spot("more")); assert.equal(ui.n, 3); click(...spot("fewer")); assert.equal(ui.n, 2);
  over(...spot("amount")); m.wheel = -1; sh.press(); m.wheel = 0; assert.equal(ui.n, 3);
  click(...spot("deal")); assert.equal(countItem(pl, "agate"), 3); assert.equal(ui.papers.slips.length, 1);
  click(...row(1)); assert.equal(ui.sel, null, "let go of");
  over(...row(4)); m.wheel = 1; sh.press(); m.wheel = 0; over(...row(0)); assert.equal(ui.shown()?.item, "agate", "the wheel runs the list");
  click(...spot("tab:sell")); assert.equal(ui.tab, "sell"); click(...row(0)); click(...spot("deal")); assert.equal(countItem(pl, "agate"), 2);
  click(...spot("close")); assert.ok(sh.host.screens.is("play"));
});

test("the slips: under a second each, one over another when buying fast, beside the panel and not on it, and gone by themselves", () => {
  assert.ok(PAPER_TTL < 0.9);
  const { sh, ui, w } = counter("jeweler", "large", 60 * GOLD), feed = new GainFeed();
  sh.press("s");
  for (let i = 0; i < 4; i++) { sh.press("e"); age(sh, 0.12); if (i === 1) sh.press("s"); }
  assert.ok(ui.papers.slips.length >= 3, "several at once");
  for (const e of sh.seen) if (e.t === "itemGained") feed.item(e.item, e.n ?? 1);
  feed.update(0.2);
  fits("slips", sh); drawGains(sh.host.ctx, feed, 3, SHOP_GAINS_W);
  sh.save(".test-out/shots/shop/slips.png");
  age(sh, PAPER_TTL); assert.equal(ui.papers.slips.length, 0);
  emit(w, { t: "message", actor: w.playerId, text: "" });
});
