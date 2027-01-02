// The dead (content/corpses.ts, sim/corpses.ts, corpseArt.ts, screens/loot.ts; docs/sim/corpses.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas, resetTrace, traceHash } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { BODY_PLANS, PLAN_BY_DEFINITION, WARDROBE } from "../src/game/content/corpses";
import { ACTORS } from "../src/game/content/actors";
import { ARCHETYPES } from "../src/game/content/folk";
import { ATTACKS } from "../src/game/content/combat";
import { HUMAN_SLOTS } from "../src/game/content/gear";
import { ITEMS, ITEM_IDS, type ItemId } from "../src/game/content/items";
import { slotIcon } from "../src/game/art/slots";
import { itemIcon } from "../src/game/art/items";
import { corpseSprite } from "../src/game/corpseArt";
import { damageNpc } from "../src/game/sim/combat";
import { corpseById, onBody, pickedClean, purseOf, takeAll, takeCoins, takeFromBody } from "../src/game/sim/corpses";
import { golemGlow, lampsHeld, slotsFor } from "../src/game/sim/gear";
import { wearFromSlot } from "../src/game/sim/commands";
import { addItems, capacity, countItem } from "../src/game/sim/inventory";
import { FLAGS } from "../src/game/content/flags";
import { deserialize, serialize } from "../src/game/world/save";
import { enterArea, getArea, player, setFlag, type Actor, type World } from "../src/game/world/world";
import { newWorld, frames } from "./helpers";
import { stage } from "./support/stage";

const kill = (w: World, a: Actor) => { a.hp = 1; damageNpc(w, a, ATTACKS.golemPunch); return corpseById(w, a.id); };
const over = (pl: Actor, c: { x: number; y: number }) => { pl.x = c.x; pl.y = c.y + 4; };

// (before anything here draws: an icon is painted once and kept, and one already painted would be missing from the trace)
// (added since: tests/goblinCamps.test.ts looks at theirs)
const GOBLIN_GEAR = ["goblin_rags", "goblin_club", "goblin_sling", "dented_pot"];
// (and what the Throne's foot wear: below)
const SOLDIER_GEAR = ["soldier_helm", "soldier_surcoat", "soldier_breeches", "soldier_spear"];
test("icons: a person's slots and clothes, pixel-stable", () => {
  resetTrace();
  slotIcon("torso"); slotIcon("legs");
  for (const id of ITEM_IDS.filter((i) => (ITEMS[i].wear?.cut || i === "lantern") && !GOBLIN_GEAR.includes(i) && !SOLDIER_GEAR.includes(i))) itemIcon(id);
  assert.equal(traceHash(), "53e7f321");
  // the soldiers' are cut as the watch's are, in the Throne's crimson: no two pieces look alike
  const seen = new Set(["watch_helm", "watch_tabard", "watch_spear", ...SOLDIER_GEAR].filter((i) => i in ITEMS).map((i) => { resetTrace(); itemIcon(i as (typeof ITEM_IDS)[number]); return traceHash(); }));
  assert.ok(seen.size >= SOLDIER_GEAR.length, `${seen.size} different icons`);
});

test("content: every plan, outfit and slot names things that exist, and people's clothes fit no golem", () => {
  for (const [def, plan] of Object.entries(PLAN_BY_DEFINITION)) { assert.ok(ACTORS[def], def); assert.ok(BODY_PLANS[plan], plan); }
  assert.deepEqual([...BODY_PLANS.human.slots].sort(), [...HUMAN_SLOTS].sort());
  for (const [trade, wear] of Object.entries(WARDROBE)) {
    assert.ok(trade === "default" || ARCHETYPES[trade], trade);
    for (const [slot, id] of Object.entries(wear)) { assert.ok(HUMAN_SLOTS.includes(slot as never), slot); assert.ok(ITEMS[id], id); }
  }
  const w = newWorld();
  for (const id of ITEM_IDS) if (ITEMS[id].wear?.cut) assert.deepEqual(slotsFor(w, player(w), id), [], id);
  for (const p of Object.values(BODY_PLANS)) for (const lines of Object.values(p.empty)) assert.ok(lines!.length <= 3 && lines!.every((l) => l.length <= 34));
});

test("one of the watch leaves a body: the uniform, the spear, the lantern and some money, and is gone from the living", () => {
  const t = stage(), g = t.add("watch", 40, 0, "left"), purse = purseOf(t.w, g), c = kill(t.w, g)!;
  assert.ok(!t.w.actors.includes(g));
  assert.deepEqual(c.gear, { head: "watch_helm", torso: "watch_tabard", legs: "watch_breeches", armR: "watch_spear", armL: "lantern" });
  assert.equal(c.plan, "human"); assert.equal(c.name, g.person!.name); assert.ok(c.coins > 0 && c.coins === purse);
});

test("anybody else has plain clothes on, and a hat only if they wore one; a guard golem has nothing at all", () => {
  const t = stage();
  const hats = ["labourer", "resident", "forager", "apprentice"].map((k, i) => kill(t.w, t.add(k, 40 + i * 30, 0, "left"))!);
  for (const c of hats) { assert.equal(c.gear.torso, "homespun_tunic"); assert.equal(c.gear.legs, "homespun_trousers"); assert.ok(!c.gear.head || c.gear.head === "felt_hat"); }
  const u = kill(t.w, t.add("guard_golem", 60, 30, "left"))!;
  assert.equal(u.plan, "golem"); assert.ok(pickedClean(u));
});

test("slimes, skeletons and beasts leave no body", () => {
  const w = newWorld(), pl = player(w), s = getArea(w, "surface");
  enterArea(w, pl, "surface", s.start.x, s.start.y); frames(w, 2);
  for (const a of [w.actors.find((x) => x.slime), w.actors.find((x) => x.skeleton), w.actors.find((x) => x.animal)]) { assert.ok(a); assert.equal(kill(w, a!), undefined); }
  assert.equal(w.corpses.length, 0);
});

test("taking: a slot, the money, then everything; what does not fit stays; too far away takes nothing", () => {
  const t = stage(), c = kill(t.w, t.add("watch", 40, 0, "left"))!, { w, pl } = t, coins = c.coins;
  assert.equal(takeFromBody(w, pl, c.id, "head").ok, false, "from across the street");
  over(pl, c);
  assert.ok(takeFromBody(w, pl, c.id, "head").ok); assert.equal(onBody(c, "head"), null); assert.equal(countItem(pl, "watch_helm"), 1);
  assert.equal(takeFromBody(w, pl, c.id, "head").ok, false, "only once");
  assert.ok(takeCoins(w, pl, c.id).ok); assert.equal(c.coins, 0); assert.equal(pl.coins, coins); assert.equal(takeCoins(w, pl, c.id).ok, false);
  for (let i = 0; i < capacity(w, pl); i++) pl.inventory[i] = { item: "key", n: 1 };
  pl.inventory[0] = null;
  assert.ok(takeAll(w, pl, c.id).ok);
  assert.equal(pl.inventory.filter((s) => s && /^(watch|lantern)/.test(s.item)).length, 1);
  assert.ok(!pickedClean(c), "the rest is still on it");
  for (let i = 0; i < pl.inventory.length; i++) pl.inventory[i] = null;
  assert.ok(takeAll(w, pl, c.id).ok); assert.ok(pickedClean(c));
});

test("the body looks different with each thing taken off it, and is the same body after a load", () => {
  const t = stage(), c = kill(t.w, t.add("watch", 40, 0, "left"))!;
  over(t.pl, c);
  // (the sprite is cached: the same state is the same sprite)
  const seen = new Set([corpseSprite(c)]);
  for (const s of ["armR", "armL", "head", "torso", "legs"] as const) { takeFromBody(t.w, t.pl, c.id, s); seen.add(corpseSprite(c)); }
  assert.equal(seen.size, 6); assert.equal(corpseSprite(c), corpseSprite(c));
  assert.deepEqual(deserialize(serialize(t.w)).corpses, t.w.corpses);
});

test("a save from before bodies has none", () => {
  const w = newWorld(), old = serialize(w) as unknown as Record<string, unknown>;
  old.version = 48; delete old.corpses;
  assert.deepEqual(deserialize(old).corpses, []);
});

test("host: E on a body opens it, E takes what is under the cursor, G the money, R the rest", () => {
  const t = stage(), c = kill(t.w, t.add("watch", 40, 0, "left"))!, { w, pl } = t, coins = c.coins;
  over(pl, c);
  const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
  const g = new Game(canvas(), canvas());
  g.resume(w);
  const press = (k: string) => { g.keyDown(k); g.update(1 / 60); g.keyUp(k); g.update(1 / 60); g.render(); };
  g.update(1 / 60);
  assert.equal(g.target?.corpseId, c.id);
  press("e"); for (let i = 0; i < 60 && !g.screens.is("loot"); i++) g.update(1 / 60);
  assert.ok(g.screens.is("loot")); assert.equal(g.lootUi.at, "head");
  press("e"); assert.equal(onBody(c, "head"), null);
  press("s"); assert.notEqual(g.lootUi.at, "head");
  press("g"); assert.equal(pl.coins, coins);
  press("r"); assert.ok(pickedClean(c));
  press("escape"); assert.ok(g.screens.is("play"));
});

test("a lantern goes on a golem's arm: it is held, and it lights the way", () => {
  const w = newWorld(), pl = player(w), dark = golemGlow(w, pl).rad;
  setFlag(w, FLAGS.golemArm);
  for (let i = 0; i < pl.inventory.length; i++) pl.inventory[i] = null;
  assert.equal(lampsHeld(pl), undefined);
  addItems(w, pl, "lantern" as ItemId, 1);
  assert.equal(wearFromSlot(w, pl, 0), "ok");
  assert.deepEqual(lampsHeld(pl), [true, false]); assert.ok(golemGlow(w, pl).rad > dark);
  addItems(w, pl, "watch_helm", 1);
  assert.equal(wearFromSlot(w, pl, pl.inventory.findIndex((s) => s?.item === "watch_helm")), "noFit");
});
