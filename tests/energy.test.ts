// The golem's energy (sim/energy.ts, content/energy.ts): none at the start, a very weak trickle, absorbing magical
// items (slime gel) for a raised rate, mending the golem when it is hurt, and the energy a rune costs at the bench.
// Plus the pack's CORE tab, the HUD strip, the recipe's cost row and the save (v35).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { player, currentArea, setFlag, makeActor } from "../src/game/world/world";
import { serialize, deserialize, migrate, SAVE_VERSION } from "../src/game/world/save";
import { addItems, countItem } from "../src/game/sim/inventory";
import { learnAllPlans } from "../src/game/sim/debug";
import { orderCraft, craftEntries, craftReason } from "../src/game/sim/crafting";
import { damageGolem, golemHp, golemDead } from "../src/game/sim/combat";
import {
  tickEnergy, energyRate, hasEnergy, manaOf, manaShown, feedFromSlot, takeFeed, feedOf, burnOf, mendWithEnergy, spendEnergy,
} from "../src/game/sim/energy";
import { ENERGY, SLIME_GEL_MANA } from "../src/game/content/energy";
import { ITEMS, ITEM_IDS, effectLines } from "../src/game/content/items";
import { CRAFT_RECIPES } from "../src/game/content/crafting";
import { FLAGS } from "../src/game/content/flags";
import { GOLEM_MAX_HP } from "../src/game/content/combat";
import { PackUi } from "../src/game/screens/pack";
import { CraftingUi } from "../src/game/screens/crafting";
import { HealthBarState, drawHealthBar } from "../src/game/view/healthBar";
import { newWorld, frame, frames, events, useOn, propItem, giveEnergy } from "./helpers";
import { screenHost, assertTextFits, type UiScale } from "./support/screenHost";

const BENCH = "workbench@13.5,37";
const fresh = () => { const w = newWorld(); frame(w); return { w, pl: player(w) }; };
const slotOf = (pl: ReturnType<typeof player>, item: string) => pl.inventory.findIndex((s) => s?.item === item);
const near = (a: number, b: number, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);
const GEL = SLIME_GEL_MANA.rate * SLIME_GEL_MANA.secs;

/** The golem at the dungeon's bench, knowing how to craft and carrying the chisel (the bench hands it over). */
function atBench() {
  const { w, pl } = fresh();
  useOn(w, propItem(w, BENCH));
  setFlag(w, FLAGS.knowBuild); learnAllPlans(w);
  const bench = currentArea(w).prop(BENCH)!;
  pl.x = bench.x; pl.y = bench.y + 12; pl.facing = "up";
  return { w, pl, bench };
}
const swift = (w: ReturnType<typeof newWorld>, pl: ReturnType<typeof player>) => craftEntries(w, pl, "crafting").find((e) => e.recipe.id === "rune_swift")!;

test("the golem starts with no energy, gains only a very weak trickle, and only the maintainer has a store", () => {
  const w = newWorld(), pl = player(w);
  assert.equal(manaOf(pl), 0); assert.equal(pl.energy, undefined, "nothing is saved until there is some");
  assert.ok(hasEnergy(pl));
  assert.equal(energyRate(pl), ENERGY.passive);
  // the trickle: 1 energy every 50 s, so a rune is most of a quarter hour away
  tickEnergy(pl, 100);
  near(manaOf(pl), 2);
  assert.ok(ENERGY.passive <= 0.05, "very weak");
  assert.ok(SLIME_GEL_MANA.rate >= ENERGY.passive * 10, "feeding it raises the rate greatly");
  // a worker golem has no store: nothing to gain, mend or spend
  const worker = makeActor("w1", "worker_golem", "dungeon", 0, 0);
  assert.ok(!hasEnergy(worker)); tickEnergy(worker, 1000);
  assert.equal(worker.energy, undefined); assert.equal(energyRate(worker), 0);
  assert.equal(mendWithEnergy(worker, 50), 0);
  // the world's own clock feeds it too
  const { w: w2, pl: p2 } = fresh();
  const before = manaOf(p2);
  frames(w2, 60);
  assert.ok(manaOf(p2) > before && manaOf(p2) < 0.05, "a second of play");
});

test("slime gel is magical, and the only magical item so far", () => {
  assert.deepEqual(ITEM_IDS.filter((id) => ITEMS[id].mana), ["slime_gel"]);
  assert.ok(ITEMS.slime_gel.tags.includes("magic"));
  assert.ok(effectLines("slime_gel").some((l) => l.includes(`+${GEL} ENERGY`)));
  // a small boost: a whole gel is less than a rune of Swift
  assert.ok(GEL < 100 && GEL > 0);
});

test("feeding: a magical stack goes into the CORE slot, one kind at a time, and can be taken back", () => {
  const { w, pl } = fresh();
  addItems(w, pl, "slime_gel", 25); addItems(w, pl, "coin", 1);
  events(w);
  assert.equal(feedFromSlot(w, pl, slotOf(pl, "coin")), "notMagic");
  assert.deepEqual(events(w), [{ t: "message", text: "THERE IS NO MAGIC IN IT TO ABSORB" }]);
  assert.equal(feedFromSlot(w, pl, 7), "empty");
  assert.equal(countItem(pl, "coin"), 1, "a refusal changes nothing");
  // 25 gel are a stack of 20 and one of 5: the slot takes a stack
  assert.equal(feedFromSlot(w, pl, slotOf(pl, "slime_gel")), "ok");
  assert.deepEqual(feedOf(pl), { item: "slime_gel", n: 20 }); assert.equal(countItem(pl, "slime_gel"), 5);
  assert.equal(feedFromSlot(w, pl, slotOf(pl, "slime_gel")), "full");
  assert.deepEqual(events(w), [{ t: "message", text: "THE SLOT IS FULL" }]);
  // the slot holds one kind at a time
  ITEMS.dirt.mana = { rate: 1, secs: 1 };
  try {
    addItems(w, pl, "dirt", 2); events(w);
    assert.equal(feedFromSlot(w, pl, slotOf(pl, "dirt")), "occupied");
    assert.deepEqual(events(w), [{ t: "message", text: "THE SLOT HOLDS SOMETHING ELSE" }]);
  } finally { delete ITEMS.dirt.mana; }
  assert.equal(takeFeed(w, pl), "ok");
  assert.equal(feedOf(pl), null); assert.equal(countItem(pl, "slime_gel"), 25, "all of it came back");
  assert.equal(takeFeed(w, pl), "empty");
  // the slot takes at most a stack: the first 20, then the 5 left over do not fit until it has room
  assert.equal(feedFromSlot(w, pl, slotOf(pl, "slime_gel")), "ok");
  assert.equal(feedFromSlot(w, pl, slotOf(pl, "slime_gel")), "full");
  tickEnergy(pl, 1); // one unit goes in to be absorbed: room for one more
  assert.equal(feedFromSlot(w, pl, slotOf(pl, "slime_gel")), "ok");
  assert.deepEqual(feedOf(pl), { item: "slime_gel", n: 20 }); assert.equal(countItem(pl, "slime_gel"), 4);
});

test("absorbing: while a unit is absorbed the rate is raised, each unit is worth rate x time, and the slot empties a unit at a time", () => {
  const { w, pl } = fresh();
  giveEnergy(pl, 0);
  addItems(w, pl, "slime_gel", 2);
  feedFromSlot(w, pl, slotOf(pl, "slime_gel"));
  assert.equal(energyRate(pl), ENERGY.passive, "nothing is being absorbed until time passes");
  tickEnergy(pl, 0.01);
  assert.deepEqual(burnOf(pl)!.item, "slime_gel"); assert.equal(feedOf(pl)!.n, 1, "one unit is out of the slot and being absorbed");
  near(energyRate(pl), ENERGY.passive + SLIME_GEL_MANA.rate, 1e-9);
  tickEnergy(pl, SLIME_GEL_MANA.secs - 0.01);
  near(manaOf(pl), (ENERGY.passive + SLIME_GEL_MANA.rate) * SLIME_GEL_MANA.secs);
  tickEnergy(pl, 0.001);
  assert.equal(feedOf(pl), null, "the second unit is being absorbed now"); assert.ok(burnOf(pl));
  tickEnergy(pl, SLIME_GEL_MANA.secs);
  near(manaOf(pl), (ENERGY.passive + SLIME_GEL_MANA.rate) * SLIME_GEL_MANA.secs * 2, 0.1);
  assert.equal(burnOf(pl), null); assert.equal(energyRate(pl), ENERGY.passive, "back to the trickle");
  // the size of the step makes no difference: one long step, or sixty a second
  const a = fresh().pl, b = fresh().pl;
  for (const x of [a, b]) { giveEnergy(x, 0); x.energy!.feed = { item: "slime_gel", n: 2 }; }
  tickEnergy(a, 200);
  for (let i = 0; i < 200 * 60; i++) tickEnergy(b, 1 / 60);
  near(manaOf(a), (ENERGY.passive + SLIME_GEL_MANA.rate) * SLIME_GEL_MANA.secs * 2 + ENERGY.passive * 80, 0.01);
  near(manaOf(b), manaOf(a), 0.05);
});

test("the store holds ENERGY.max; a full store absorbs nothing, so the item waits in the slot rather than being wasted", () => {
  const { pl } = fresh();
  giveEnergy(pl, ENERGY.max - 1);
  pl.energy!.feed = { item: "slime_gel", n: 3 };
  tickEnergy(pl, 10);
  assert.equal(manaOf(pl), ENERGY.max);
  const left = burnOf(pl)!.left;
  assert.ok(left < SLIME_GEL_MANA.secs && left > 0, "the unit being absorbed was part used");
  assert.equal(feedOf(pl)!.n, 2);
  tickEnergy(pl, 500);
  assert.equal(manaOf(pl), ENERGY.max); assert.equal(burnOf(pl)!.left, left, "paused at the top");
  assert.equal(feedOf(pl)!.n, 2, "none of the rest is touched either");
  assert.ok(spendEnergy(pl, 10));
  tickEnergy(pl, 5);
  assert.ok(burnOf(pl)!.left < left, "and carries on once there is room");
  // a fallen golem gains nothing
  pl.hp = 0; const m = manaOf(pl); tickEnergy(pl, 100); assert.equal(manaOf(pl), m);
});

test("a blow drains energy to mend the golem as far as it will go, and a blow the energy covers does not drop it", () => {
  const { w, pl } = fresh();
  const hurt = (n: number) => damageGolem(w, n, { x: 0, y: 0 });
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
  // no energy: as before, nothing mends it
  hurt(8); assert.equal(golemHp(pl), GOLEM_MAX_HP - 8);
  tickEnergy(pl, 1000);
  assert.equal(golemHp(pl), GOLEM_MAX_HP - 8, "it does not regenerate by itself: energy is spent when it is hurt");
  // enough energy: the blow is mended at once, 1 energy to the point, and the hit effect still gets its event
  giveEnergy(pl, 50); events(w);
  hurt(8);
  assert.equal(golemHp(pl), GOLEM_MAX_HP, "the earlier wound is mended too: it heals as much as it can");
  near(manaOf(pl), 50 - 16 * ENERGY.healCost, 1e-9);
  assert.ok(events(w).some((e) => e.t === "golemHurt" && e.amount === 8));
  // not enough: as many whole points as the energy pays for
  giveEnergy(pl, 3.5);
  hurt(8); assert.equal(golemHp(pl), GOLEM_MAX_HP - 5); near(manaOf(pl), 0.5, 1e-9);
  // energy that would have saved it from a killing blow does
  giveEnergy(pl, 100); pl.hp = 4;
  hurt(8);
  assert.ok(!golemDead(pl)); assert.equal(golemHp(pl), GOLEM_MAX_HP); assert.equal(manaOf(pl), 0);
  assert.ok(!events(w).some((e) => e.t === "golemDied"));
  // and with none, it falls as ever
  pl.hp = 4; hurt(8);
  assert.ok(golemDead(pl)); assert.ok(events(w).some((e) => e.t === "golemDied"));
});

test("typed damage: what the body makes of it is what energy mends (a spear does the golem 5)", () => {
  const { w, pl } = fresh();
  giveEnergy(pl, 20);
  damageGolem(w, 20, { x: 0, y: 0 }, "piercing");
  assert.equal(golemHp(pl), GOLEM_MAX_HP); near(manaOf(pl), 15, 1e-9);
});

test("a rune is carved with energy from the core: the plan says how much, the golem needs it all, and only then is it spent", () => {
  const { w, pl, bench } = atBench();
  const swiftR = CRAFT_RECIPES.find((r) => r.id === "rune_swift")!, glowR = CRAFT_RECIPES.find((r) => r.id === "rune_glow")!;
  assert.equal(swiftR.energy, 25); assert.equal(glowR.energy, 40);
  for (const r of CRAFT_RECIPES) assert.ok(r.energy === undefined || (Number.isFinite(r.energy) && r.energy > 0), r.id);
  assert.deepEqual(CRAFT_RECIPES.filter((r) => r.energy).map((r) => r.id), ["rune_swift", "rune_glow"], "carving runes, and nothing else, takes energy");
  addItems(w, pl, "cut_stone", 2);
  assert.equal(swift(w, pl).status, "energy");
  assert.deepEqual(swift(w, pl).energy, { need: 25, have: manaOf(pl) });
  assert.equal(craftReason(swift(w, pl)), "NOT ENOUGH ENERGY");
  events(w);
  assert.equal(orderCraft(w, pl, "crafting", "rune_swift", bench.id), false);
  assert.deepEqual(events(w), [{ t: "message", text: "NOT ENOUGH ENERGY" }]);
  assert.equal(countItem(pl, "cut_stone"), 2); assert.equal(pl.task, null);
  giveEnergy(pl, 24.9);
  assert.equal(swift(w, pl).status, "energy", "24.9 is not 25");
  giveEnergy(pl, 25);
  assert.equal(swift(w, pl).status, "ok");
  assert.equal(orderCraft(w, pl, "crafting", "rune_swift", bench.id), true);
  assert.ok(manaOf(pl) >= 25, "it is taken when the work is done, not when it is ordered");
  for (let g = 0; pl.task && g < 600; g++) frame(w);
  assert.equal(countItem(pl, "rune_swift"), 1);
  assert.ok(manaOf(pl) < 0.1, `the rune cost its 25 (${manaOf(pl)} left of 25 + a trickle)`);
  // other recipes cost none, and a recipe that takes none shows none
  addItems(w, pl, "wood", 2);
  const planks = craftEntries(w, pl, "crafting").find((e) => e.recipe.id === "planks")!;
  assert.equal(planks.energy, null); assert.equal(planks.status, "ok");
  // the energy is checked again when the work fires: spent in the meantime, nothing is made
  addItems(w, pl, "cut_stone", 3); giveEnergy(pl, 40);
  assert.equal(orderCraft(w, pl, "crafting", "rune_glow", bench.id), true);
  giveEnergy(pl, 10);
  for (let g = 0; pl.task && g < 600; g++) frame(w);
  assert.equal(countItem(pl, "rune_glow"), 0); assert.equal(countItem(pl, "cut_stone"), 3);
  assert.ok(manaOf(pl) >= 10, "and nothing was taken");
});

test("a body with no energy store carves runes for nothing: the worker's orders are unchanged", () => {
  const { w } = atBench();
  const helper = makeActor("helper", "worker_golem", "dungeon", 100, 100);
  w.actors.push(helper);
  helper.inventory = new Array(8).fill(null);
  addItems(w, helper, "cut_stone", 2); addItems(w, helper, "chisel", 1);
  const bench = currentArea(w).prop(BENCH)!;
  helper.x = bench.x; helper.y = bench.y + 12;
  const e = craftEntries(w, helper, "crafting").find((x) => x.recipe.id === "rune_swift")!;
  assert.equal(e.energy, null); assert.equal(e.status, "ok");
});

test("saves: the store, what waits in the slot and the unit being absorbed all survive; a v34 save loads with none", () => {
  assert.equal(SAVE_VERSION, 35);
  const { w, pl } = fresh();
  giveEnergy(pl, 12.5);
  addItems(w, pl, "slime_gel", 4);
  feedFromSlot(w, pl, slotOf(pl, "slime_gel"));
  tickEnergy(pl, 20);
  const raw = JSON.parse(JSON.stringify(serialize(w)));
  const w2 = deserialize(raw), p2 = player(w2);
  assert.deepEqual(p2.energy, pl.energy);
  assert.deepEqual(serialize(w2), serialize(w));
  tickEnergy(pl, 90); tickEnergy(p2, 90);
  assert.deepEqual(p2.energy, pl.energy, "and carries on the same");
  // an older save has no energy: an empty store
  const old = JSON.parse(JSON.stringify(serialize(newWorld())));
  old.version = 34; for (const a of old.actors) delete a.energy;
  assert.equal((migrate(old) as { version: number }).version, 35);
  const w3 = deserialize(old);
  assert.equal(manaOf(player(w3)), 0); assert.equal(player(w3).energy, undefined);
});

// ---------------------------------------------------------------- the screens
const SHOTS = ".test-out/shots/energy";
const SCALES: UiScale[] = ["compact", "normal", "large"];

test("the pack's CORE tab: R switches menus, E on gel puts it in the slot, E on the slot takes it back, anything else is refused", () => {
  const { w, pl } = fresh();
  addItems(w, pl, "coin", 1); addItems(w, pl, "slime_gel", 6);
  const sh = screenHost(w), ui = new PackUi(sh.host);
  ui.open("view");
  assert.equal(ui.tab, "gear");
  sh.press("r"); assert.equal(ui.tab, "core");
  // E on a pack item that holds no magic
  ui.cursor = slotOf(pl, "coin"); sh.press("e");
  assert.deepEqual(sh.notes.splice(0), ["THERE IS NO MAGIC IN IT TO ABSORB"]); assert.equal(feedOf(pl), null);
  // E on gel
  ui.cursor = slotOf(pl, "slime_gel"); sh.press("e");
  assert.deepEqual(feedOf(pl), { item: "slime_gel", n: 6 }); assert.equal(countItem(pl, "slime_gel"), 0);
  // left off the first column reaches the slot, right leaves it, E takes back
  ui.cursor = 0; sh.press("a"); assert.ok(ui.feed, "left from the pack's first column lands on the slot");
  sh.press("d"); assert.ok(!ui.feed); assert.equal(ui.cursor % 4, 0);
  ui.cursor = 0; sh.press("a"); sh.press("e");
  assert.equal(feedOf(pl), null); assert.equal(countItem(pl, "slime_gel"), 6);
  sh.press("e"); assert.equal(feedOf(pl), null, "an empty slot does nothing");
  // back to the doll: the gear tab behaves as it always did, and the cursor is a pack cell again
  sh.press("r"); assert.equal(ui.tab, "gear"); assert.ok(!ui.feed && ui.slot === null);
  ui.cursor = slotOf(pl, "slime_gel"); sh.press("e");
  assert.equal(feedOf(pl), null, "E on the gear tab does not feed");
  // the ritual's picker never shows the CORE tab
  const sh2 = screenHost(w), sel = new PackUi(sh2.host);
  sel.open("select", 0); sh2.press("r"); assert.equal(sel.tab, "gear");
});

for (const scale of SCALES) {
  test(`the CORE tab and the energy rows fit their panels at the ${scale} UI scale, empty, filled and absorbing`, () => {
    const { w, pl } = fresh();
    setFlag(w, FLAGS.knowBuild); learnAllPlans(w);
    addItems(w, pl, "coin", 1); addItems(w, pl, "slime_gel", 6); addItems(w, pl, "cut_stone", 3); addItems(w, pl, "chisel", 1);
    const sh = screenHost(w, scale), ui = new PackUi(sh.host);
    ui.open("view"); sh.press("r");
    const look = (name: string) => {
      const boxes = sh.draw();
      assertTextFits(`${scale} ${name}`, boxes);
      assert.deepEqual(boxes.filter((b) => !b.v2).map((b) => b.text), [], `${name}: nothing in the capital font`);
      sh.save(`${SHOTS}/${scale}-${name.replace(/ /g, "-")}.png`);
      return boxes;
    };
    let b = look("core empty");
    assert.ok(b.some((x) => x.shown === "Energy") && b.some((x) => x.shown === "0 / 100") && b.some((x) => x.shown === "Absorb"));
    ui.cursor = slotOf(pl, "slime_gel"); look("core gel selected");
    sh.press("e"); look("core filled");
    ui.cursor = 0; sh.press("a"); b = look("core slot selected");
    assert.ok(b.some((x) => x.shown.toLowerCase().startsWith("slime gel x6")));
    sh.press("d");
    tickEnergy(pl, 5);
    b = look("core absorbing");
    assert.ok(b.some((x) => x.shown.startsWith("Absorbing slime gel")), "the unit being absorbed is named");
    assert.ok(b.some((x) => x.shown.startsWith("Gaining 0.52")), "and the rate says so");
    sh.press("r"); look("gear tab");
  });

  test(`a rune's plan lists its energy against what the golem has, at the ${scale} UI scale`, () => {
    const { w, pl, bench } = atBench();
    addItems(w, pl, "cut_stone", 3);
    giveEnergy(pl, 30);
    const sh = screenHost(w, scale), ui = new CraftingUi(sh.host);
    ui.open("crafting", bench.id);
    for (let i = 0; i < 30 && ui.entries[ui.cursor]?.recipe.id !== "rune_swift"; i++) sh.press("d");
    assert.equal(ui.entries[ui.cursor]?.recipe.id, "rune_swift", "the rune's plan came up");
    const b = sh.draw();
    assertTextFits(`${scale} rune plan`, b);
    assert.ok(b.some((x) => x.shown === "25 Energy"), "the cost");
    assert.ok(b.some((x) => x.shown === "have 30"), "against what the core holds");
    sh.save(`${SHOTS}/${scale}-rune-plan.png`);
  });
}

test("the HUD: the health plate has an energy strip with the number under it, and the plate's height is one constant for the thoughts' clearance", () => {
  const { w, pl } = fresh();
  const sh = screenHost(w), state = new HealthBarState();
  const draw = () => { state.update(0.016, pl); return sh.draw(); };
  let at = 0;
  sh.host.screens.push({ id: "hud", opaque: false, t: 0, update() {}, render() { drawHealthBar(sh.host.ctx, state, pl, at, 0, 0); } });
  let b = draw();
  assert.ok(b.some((x) => x.shown === "100") && b.some((x) => x.shown === "0"), "health and energy");
  giveEnergy(pl, 42.8); b = draw();
  assert.ok(b.some((x) => x.shown === String(manaShown(pl))) && manaShown(pl) === 42);
  // spending it leaves the pale chunk, as a blow does to the health
  state.update(0.016, pl); giveEnergy(pl, 10); state.update(0.016, pl);
  assert.ok(state.eGhost > manaOf(pl), "a pale chunk where the energy was");
  for (let i = 0; i < 200; i++) state.update(0.016, pl);
  assert.equal(state.eGhost, manaOf(pl), "which drains away");
  sh.save(`${SHOTS}/hud.png`);
});
