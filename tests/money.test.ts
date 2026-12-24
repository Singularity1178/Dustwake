// Money (content/money.ts, sim/money.ts; docs/sim/money.md): what the coins are worth, and coin changing hands.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COINS, GOLD, PLATINUM, PURSES, SILVER, WAGES, inCoins, moneyText } from "../src/game/content/money";
import { ARCHETYPES } from "../src/game/content/folk";
import { JUSTICE } from "../src/game/content/justice";
import { FONT_GLYPHS } from "../src/game/font";
import { canAfford, coinsOf, gainCoins, spendCoins } from "../src/game/sim/money";
import { deserialize, serialize } from "../src/game/world/save";
import { player } from "../src/game/world/world";
import { events, newWorld } from "./helpers";

test("each coin is a hundred of the one below it, and a gold is about three weeks' wages", () => {
  for (let i = 1; i < COINS.length; i++) assert.equal(COINS[i - 1].worth, COINS[i].worth * 100, COINS[i].id);
  // six working days in the week
  assert.ok(Math.abs(GOLD / (WAGES.labourer * 6) - 3) < 0.5);
});

test("an amount is shown in the fewest coins, and said without platinum", () => {
  assert.deepEqual(inCoins(1_020_304).map((r) => [r.id, r.n]), [["platinum", 1], ["gold", 2], ["silver", 3], ["copper", 4]]);
  assert.deepEqual(inCoins(0), []); assert.deepEqual(inCoins(-5), []);
  assert.equal(moneyText(0), "NOTHING"); assert.equal(moneyText(15 * SILVER), "15 SILVER");
  assert.equal(moneyText(GOLD + 20 * SILVER), "1 GOLD 20 SILVER"); assert.equal(moneyText(3 * PLATINUM), "300 GOLD");
  assert.ok([...moneyText(1_020_304)].every((c) => FONT_GLYPHS.has(c)));
});

test("purses name real trades, never more than a month's wages; the fines are days and weeks of work", () => {
  for (const [id, [lo, hi]] of Object.entries(PURSES)) { assert.ok(id === "default" || ARCHETYPES[id], id); assert.ok(lo <= hi && hi < 1.5 * GOLD, id); }
  const fines = [1, 2].map((l) => JUSTICE.terms[l as 1 | 2].fine / WAGES.labourer);
  assert.ok(fines[0] >= 2 && fines[0] <= 6); assert.ok(fines[1] >= 7 && fines[1] <= 18);
});

test("money takes no room in the pack, cannot be overspent, and is saved", () => {
  const w = newWorld(), pl = player(w), pack = JSON.stringify(pl.inventory);
  assert.equal(coinsOf(pl), 0); assert.ok(!canAfford(pl, 1)); assert.ok(!spendCoins(w, pl, 1));
  gainCoins(w, pl, 250); gainCoins(w, pl, 0);
  assert.equal(spendCoins(w, pl, 251), false); assert.equal(spendCoins(w, pl, -5), false); assert.equal(coinsOf(pl), 250);
  assert.ok(spendCoins(w, pl, 200));
  assert.deepEqual(events(w).filter((e) => e.t === "coins").map((e) => (e.t === "coins" ? e.n : 0)), [250, -200]);
  assert.equal(JSON.stringify(pl.inventory), pack);
  assert.equal(coinsOf(player(deserialize(serialize(w)))), 50);
});
