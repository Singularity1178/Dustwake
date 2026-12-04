// What any managed NPC can be told and given: its equipment slots (sim/equipment.ts
// and the screen's MODIFY view), FOLLOW ME, orders naming the keeper's painted
// zones (sim/places.ts), crafting at "any" workstation (sim/stations.ts), and the
// two placeholder buttons.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ManageUi } from "../src/game/screens/manage";
import { FOLLOW_TEXT, toggleFollow } from "../src/game/sim/commands";
import {
  FOLLOW_FAR, assignJob, craftOrder, followOrder, gatherOrder, isFollowing, orderRefusal, setWorkerOrder, walkOrder, zoneWalkOrder,
} from "../src/game/sim/jobs";
import { gatherSources, gatherTargets, jobView, walkZones } from "../src/game/sim/orders";
import { chooseStation, craftChoices, craftZones, matchingStations, workstationChoices } from "../src/game/sim/stations";
import { capacity } from "../src/game/sim/inventory";
import { equipChoices, equipSlots } from "../src/game/sim/equipment";
import { zoneHolds, zoneMiddle } from "../src/game/sim/places";
import { deleteZone, paintZone, renameZone, tileBox } from "../src/game/sim/zoning";
import { removePowerCore } from "../src/game/sim/power";
import { addItems, countItem } from "../src/game/sim/inventory";
import { CRAFT_RECIPES } from "../src/game/content/crafting";
import { T, TS } from "../src/game/content/tiles";
import { AREAS } from "../src/game/world/areas";
import { buildFoundationArea } from "../src/game/world/foundationAreas";
import { clearFlag, enterArea, getArea, makeActor, setFlag, type World } from "../src/game/world/world";
import { serialize, deserialize } from "../src/game/world/save";
import { frame, frames } from "./helpers";
import { screenHost, assertTextFits, type ScreenHost } from "./support/screenHost";
import { choose, equipFrom, goto, pick, takeOff } from "./support/manageNav";
import { BENCH, CHEST, beside, chestCount, fixture, until, worker } from "./support/workerFixture";

const WS = "debug_workshop", YARD = "debug_yard";
const roundTrip = (w: World) => deserialize(JSON.parse(JSON.stringify(serialize(w))));
const last = (a: string[]) => a[a.length - 1];
const at = (tx: number, ty: number) => [tx * TS + 8, ty * TS + 14] as const;
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const shot = (sh: ScreenHost, name: string) => { const b = sh.draw(); assertTextFits(name, b); sh.save(`.test-out/shots/${name.replace(/ /g, "-")}.png`); return b.map((x) => x.text); };
const has = (texts: string[], t: string) => assert.ok(texts.includes(t), `"${t}" not drawn; got ${texts.join(" | ")}`);

function open() {
  const f = fixture(), sh = screenHost(f.w), ui = new ManageUi(sh.host);
  ui.open(f.worker.id);
  return { ...f, sh, ui };
}
/** A zone over the tiles x0..x1 by y0..y1 of `area`. */
function zone(w: World, area: string, x0: number, y0: number, x1: number, y1: number) {
  const made = paintZone(w, area, x0, y0, tileBox(x0, y0, x1, y1));
  assert.equal(made.length, 1, "one new zone");
  return made[0];
}
/** The workshop with a second bench in the far corner and an anvil in the other. */
function shop(w: World) {
  const a = getArea(w, WS);
  a.addProp("workbench", ...at(2, 7), {}, "bench.far");
  a.addProp("anvil", ...at(13, 2), {}, "anvil.fixture");
  return a;
}
const FAR = { area: WS, prop: "bench.far" };

// ------------------------------------------------------------------ equipment
test("a worker golem has one core slot and one rune slot, read from its definition", () => {
  const { w, worker: wk } = fixture();
  assert.deepEqual(equipSlots(w, wk).map((s) => [s.id, s.name, s.item]), [["power", "CORE", "ruby_core"], ["rune0", "RUNE", null]]);
});

test("MODIFY fits, swaps and takes off a rune between your pack and its slots, leaving its pack alone", () => {
  const { w, pl, worker: wk, sh, ui } = open();
  addItems(w, pl, "rune_swift", 1); addItems(w, pl, "rune_glow", 1);
  // its pack is full and holds a rune: neither is MODIFY's business
  wk.inventory = Array.from({ length: capacity(w, wk) }, () => ({ item: "wood" as const, n: 20 }));
  wk.inventory[0] = { item: "rune_glow", n: 1 };
  const carried = JSON.stringify(wk.inventory);
  assert.deepEqual(equipChoices(w, pl, wk, "rune0").map((c) => c.item), ["rune_swift", "rune_glow"]);
  choose(sh, ui, "MODIFY");
  assert.equal(ui.view, "modify");
  const shown = shot(sh, "modify");
  assert.ok(!shown.some((t) => t === "RUNE" || t === "CORE"), "the slots are icons, not names");
  assert.ok(shown.includes("PACK") && !shown.some((t) => t.includes("ITS PACK")), "only your pack is shown");
  equipFrom(sh, ui, "rune_swift");
  assert.equal(wk.gear.rune0, "rune_swift"); assert.equal(countItem(pl, "rune_swift"), 0);
  assert.equal(ui.view, "modify"); assert.equal(ui.equip.slot, "rune0", "the cursor follows it to its slot");
  shot(sh, "modify equipped");
  // swap: the old one comes back to you
  equipFrom(sh, ui, "rune_glow");
  assert.equal(wk.gear.rune0, "rune_glow"); assert.equal(countItem(pl, "rune_swift"), 1); assert.equal(countItem(pl, "rune_glow"), 0);
  takeOff(sh, ui, "rune0");
  assert.equal(wk.gear.rune0, undefined); assert.equal(countItem(pl, "rune_glow"), 1);
  assert.equal(ui.equip.slot, null); assert.equal(pl.inventory[ui.equip.cursor]?.item, "rune_glow", "and follows it back into your pack");
  assert.equal(JSON.stringify(wk.inventory), carried, "its pack never changed");
  // out of reach: refused, nothing moves
  pl.x += 200;
  const before = JSON.stringify(serialize(w));
  equipFrom(sh, ui, "rune_swift");
  assert.equal(JSON.stringify(serialize(w)), before);
  assert.equal(last(sh.notes), "STEP UP TO THE WORKER");
  // Esc: out of the view, then out of the screen
  sh.press("escape"); assert.equal(ui.view, "main");
  sh.press("escape"); assert.ok(sh.host.screens.is("play"));
});

test("another kind of NPC gets its own slots on the same screen, with no code of its own", () => {
  const { w, pl, sh } = open();
  const npc = makeActor("test.npc", "npc_worker", WS, pl.x, pl.y - 11);
  w.actors.push(npc);
  assert.deepEqual(equipSlots(w, npc).map((s) => s.name), ["HELM", "BACK", "R ARM", "L ARM"]);
  assert.deepEqual(equipChoices(w, pl, npc, "armL"), [], "nothing carried goes on an arm");
  // a body with a locked slot says why (the maintainer's broken left arm)
  const own = equipSlots(w, pl).find((s) => s.id === "armL")!;
  assert.ok(own.locked?.length);
  assert.deepEqual(equipChoices(w, pl, pl, "armL"), []);
  addItems(w, pl, "basket", 1);
  const other = new ManageUi(sh.host);
  sh.host.screens.popToBase();
  other.open(npc.id);
  shot(sh, "manage other npc");
  choose(sh, other, "MODIFY");
  assert.deepEqual(other.equip.slots.map((s) => [s.id, s.item]), [["head", null], ["back", null], ["armR", null], ["armL", null]]);
  shot(sh, "modify other npc");
  equipFrom(sh, other, "basket");
  assert.equal(npc.gear.back, "basket"); assert.equal(countItem(pl, "basket"), 0);
  const said = sh.notes.length;
  sh.press("c"); assert.ok(!other.pending && sh.notes.length === said, "no power slot, so no C key");
  assert.ok(!shot(sh, "modify other npc fitted").some((t) => t.includes("C CORE")));
});

// ------------------------------------------------------------------ following
test("FOLLOW ME toggles; it keeps up, stands when close, and stops when told", () => {
  const { w, pl, worker: wk, sh, ui } = open();
  choose(sh, ui, "FOLLOW ME");
  assert.equal(last(sh.notes), FOLLOW_TEXT.on);
  assert.ok(isFollowing(wk, pl.id));
  assert.equal(ui.menu[4].label, "STOP FOLLOWING ME");
  has(shot(sh, "manage following"), "FOLLOWING");
  assert.equal(jobView(w, wk)!.title, "FOLLOW YOU");
  // close by: it stands
  const still = [wk.x, wk.y]; frames(w, 60);
  assert.deepEqual([wk.x, wk.y], still);
  // the player walks off: it comes after
  // (a row up from the south wall: there must be room to step up below the worker afterwards)
  enterArea(w, pl, WS, ...at(2, 7));
  until(w, () => gap(wk, pl) <= FOLLOW_FAR && !wk.moving, 600);
  assert.equal(wk.job!.status, "running");
  beside(w, wk);
  choose(sh, ui, "STOP FOLLOWING ME");
  assert.equal(last(sh.notes), FOLLOW_TEXT.off);
  assert.equal(wk.job, null);
  const left = [wk.x, wk.y];
  enterArea(w, pl, WS, ...at(13, 8)); frames(w, 120);
  assert.deepEqual([wk.x, wk.y], left, "it stays");
});

test("following replaces the order it had, and goes with the player to another area", () => {
  const { w, pl, worker: wk } = fixture();
  assert.ok(assignJob(w, wk, gatherOrder("wood", YARD, { ...CHEST }, 6)));
  assert.ok(toggleFollow(w, pl, wk.id).ok);
  assert.equal(wk.job!.kind, "follow");
  enterArea(w, pl, YARD, ...at(8, 3));
  until(w, () => wk.area === YARD && gap(wk, pl) <= FOLLOW_FAR, 6000);
  assert.equal(wk.job!.status, "running");
  // and back
  enterArea(w, pl, WS, ...at(8, 3));
  until(w, () => wk.area === WS && gap(wk, pl) <= FOLLOW_FAR, 6000);
});

test("a follower that cannot get there waits, without blocking or alerting, and comes once it can", () => {
  const { w, pl, worker: wk } = fixture();
  assert.ok(toggleFollow(w, pl, wk.id).ok);
  clearFlag(w, `rune.${YARD}.active`);
  enterArea(w, pl, YARD, ...at(8, 3));
  w.events = [];
  frames(w, 60 * 30);
  assert.equal(wk.area, WS);
  assert.deepEqual([wk.job!.status, wk.job!.failures, wk.job!.phase], ["running", 0, "wait"]);
  assert.equal(w.events.filter((e) => e.t === "jobChanged").length, 0, "no alert");
  assert.equal(jobView(w, wk)!.status, "CAN'T REACH YOU");
  setFlag(w, `rune.${YARD}.active`);
  until(w, () => wk.area === YARD && gap(wk, pl) <= FOLLOW_FAR, 6000);
});

test("a follower gives way when pushed into, and a follow survives a save", () => {
  const { w, pl, worker: wk } = fixture();
  assert.ok(toggleFollow(w, pl, wk.id).ok);
  pl.x = wk.x; pl.y = wk.y + 11;
  const y = wk.y;
  for (let i = 0; i < 90; i++) frame(w, { ix: 0, iy: -1, use: false });
  assert.ok(wk.y < y - 8, "it was walked back, not stood against");
  enterArea(w, pl, YARD, ...at(8, 3));
  frames(w, 90);
  const loaded = roundTrip(w);
  assert.deepEqual(serialize(loaded), serialize(w));
  for (let i = 0; i < 900; i++) { frames(w, 1); frames(loaded, 1); }
  assert.deepEqual(serialize(loaded), serialize(w));
  assert.equal(worker(loaded).area, YARD);
});

/** A walled yard of its own with a wall across part of it, the follower and the player beside each other left of it. */
function field() {
  const { w, pl, worker: wk } = fixture(), wide = 30, high = 20, grid = new Uint8Array(wide * high).fill(T.FLOOR);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) if (!x || !y || x === wide - 1 || y === high - 1 || (x === 14 && y >= 5 && y <= 14)) grid[y * wide + x] = T.WALL;
  AREAS.follow_field = () => ({ ...buildFoundationArea("debug_yard"), id: "follow_field", w: wide, h: high, grid, plan: grid.slice(), style: new Uint8Array(wide * high), tvar: new Uint8Array(wide * high), props: [] });
  enterArea(w, wk, "follow_field", ...at(8, 8)); enterArea(w, pl, "follow_field", ...at(8, 9));
  assert.ok(toggleFollow(w, pl, wk.id).ok);
  return { w, pl, wk };
}

test("a follower never turns back or flickers while the one it follows walks off", () => {
  for (const [ix, iy] of [[1, 0], [0, 1], [1, 1], [-1, 0]]) {
    const { w, pl, wk } = field();
    let walked = 0, turns = 0, facing = wk.facing;
    for (let i = 0; i < 150; i++) {
      const x = wk.x, y = wk.y;
      frame(w, { ix, iy, use: false });
      // every step brings it toward the player, never back the way it came
      assert.ok((wk.x - x) * ix + (wk.y - y) * iy >= -1e-6, `stepped back at frame ${i} walking ${ix},${iy}`);
      walked += Math.hypot(wk.x - x, wk.y - y);
      if (wk.facing !== facing) { turns++; facing = wk.facing; }
    }
    assert.ok(gap(wk, pl) > FOLLOW_FAR && walked > 10, `not walking after them (${ix},${iy}): gap ${gap(wk, pl)}, walked ${walked}`);
    assert.ok(turns <= 1, `turned ${turns} times walking ${ix},${iy}`);
  }
});

test("a follower plans round a wall without turning back, then walks straight up to the leader", () => {
  const { w, pl, wk } = field();
  pl.x = at(22, 9)[0]; pl.y = at(22, 9)[1];
  let furthest = wk.x;
  for (let i = 0; i < 3000 && !(gap(wk, pl) <= FOLLOW_FAR && !wk.moving); i++) {
    // the leader shifts about on the far side, so the follower plans again and again on the way
    frame(w, { ix: 0, iy: Math.floor(i / 40) % 2 ? 1 : -1, use: false });
    assert.ok(wk.x >= furthest - 0.5, `turned back at frame ${i}`);
    furthest = Math.max(furthest, wk.x);
  }
  assert.ok(gap(wk, pl) <= FOLLOW_FAR, "it got there");
});

test("a leader standing flush against a wall to the south can still be reached", () => {
  const { w, pl, wk } = field();
  pl.x = at(8, 18)[0]; pl.y = 19 * TS; // feet on the south wall's edge, as far down as a body goes
  for (let i = 0; i < 1500; i++) frame(w);
  assert.deepEqual([wk.job!.status, wk.job!.phase], ["running", "stay"]);
  assert.ok(gap(wk, pl) <= FOLLOW_FAR);
});

test("follow refusals: nobody to follow, a leader that is gone, an unpowered follower waits", () => {
  const { w, pl, worker: wk } = fixture();
  assert.equal(orderRefusal(w, pl, wk.id, { kind: "follow", args: {} }), "THERE IS NO ONE TO FOLLOW");
  assert.ok(assignJob(w, wk, followOrder("nobody")));
  frame(w);
  assert.deepEqual([wk.job!.status, wk.job!.reason], ["blocked", "noLeader"]);
  removePowerCore(w, pl, wk);
  assert.equal(toggleFollow(w, pl, wk.id).ok, true);
  assert.deepEqual([wk.job!.status, wk.job!.reason], ["paused", "power"]);
});

// ------------------------------------------------------------------ zones
test("gather from a zone takes only what stands in it, and can deliver to any chest in a zone", () => {
  const { w, pl, worker: wk } = fixture();
  const yard = getArea(w, YARD), shopArea = getArea(w, WS);
  yard.addProp("tree", ...at(5, 7), {}, "tree.zoned");
  shopArea.addProp("storage_chest", ...at(2, 2), {}, "chest.zoned");
  const wood = zone(w, YARD, 4, 6, 6, 8), store = zone(w, WS, 1, 1, 3, 3);
  assert.ok(zoneHolds(wood, YARD, ...at(5, 7)) && !zoneHolds(wood, YARD, ...at(9, 5)) && !zoneHolds(wood, WS, ...at(5, 7)));
  assert.deepEqual(gatherSources(w, wk, "wood").filter((s) => s.playerZone !== undefined).map((s) => [s.label, s.count]), [[wood.name.toUpperCase(), 1]]);
  assert.ok(gatherTargets(w, wk).some((t) => t.label === `ANY CHEST IN ${store.name.toUpperCase()}`));
  assert.ok(setWorkerOrder(w, pl, wk.id, gatherOrder("wood", YARD, { playerZone: store.id }, 3, false, wood.id)));
  until(w, () => wk.job?.status === "done", 20000);
  assert.equal((shopArea.prop("chest.zoned")!.inventory ?? []).reduce((n, s) => n + (s?.item === "wood" ? s.n : 0), 0), 3);
  assert.equal(chestCount(w, "wood"), 0, "not the chest outside the zone");
  assert.equal(yard.prop("tree.fixture")!.dmg, 0, "the tree outside the zone was left alone");
});

test("a gather's zone is checked: a zone with no chest blocks, a deleted zone blocks and is refused", () => {
  const { w, pl, worker: wk } = fixture();
  const empty = zone(w, WS, 1, 1, 2, 2), wood = zone(w, YARD, 8, 4, 10, 6);
  assert.ok(assignJob(w, wk, gatherOrder("wood", YARD, { playerZone: empty.id }, 1, false, wood.id)));
  until(w, () => wk.job!.status === "blocked", 20000);
  assert.equal(wk.job!.reason, "missingStorage");
  assert.ok(assignJob(w, wk, gatherOrder("wood", YARD, null, 99, false, wood.id)));
  deleteZone(w, wood.id);
  frame(w);
  assert.deepEqual([wk.job!.status, wk.job!.reason], ["blocked", "missingZone"]);
  assert.equal(jobView(w, wk)!.status, "BLOCKED: ZONE GONE");
  beside(w, wk);
  assert.equal(orderRefusal(w, pl, wk.id, gatherOrder("wood", YARD, null, 1, false, wood.id)), "THAT ZONE IS GONE");
  assert.ok(!setWorkerOrder(w, pl, wk.id, gatherOrder("wood", YARD, null, 1, false, wood.id)));
});

test("go to a zone: from the screen, across areas, ending inside it", () => {
  const { w, worker: wk, sh, ui } = open();
  const z = zone(w, YARD, 12, 2, 14, 4);
  assert.deepEqual(walkZones(w, wk).map((x) => x.playerZone), [z.id]);
  choose(sh, ui, "GO TO");
  assert.equal(ui.menu[0].value, z.name.toUpperCase(), "zones are listed first");
  shot(sh, "walk zone");
  choose(sh, ui, "ISSUE ORDER");
  assert.deepEqual(wk.job!.args, zoneWalkOrder(z.id, YARD, zoneMiddle(z)).args);
  assert.equal(jobView(w, wk)!.title, `GO TO ${z.name.toUpperCase()}`);
  until(w, () => wk.job!.status === "done", 6000);
  assert.ok(zoneHolds(z, wk.area, wk.x, wk.y));
});

// ------------------------------------------------------------------ crafting
test("workstation choices and recipes follow the zone", () => {
  const { w, worker: wk } = fixture();
  shop(w);
  const labels = (id?: number) => workstationChoices(w, wk, id).map((c) => c.label);
  assert.deepEqual(labels().slice(0, 3), ["ANY WORKSTATION", "ANY CRAFTING BENCH", "ANY ANVIL"]);
  assert.equal(labels().length, 6, "plus each of the three stations by name");
  const smithy = zone(w, WS, 12, 1, 14, 3), corner = zone(w, WS, 1, 6, 3, 8), nothing = zone(w, WS, 6, 1, 7, 2);
  assert.deepEqual(craftZones(w, wk).map((z) => z.id).sort(), [smithy.id, corner.id].sort(), "only zones with a station");
  assert.deepEqual(labels(smithy.id).slice(0, 2), ["ANY WORKSTATION", "ANY ANVIL"]);
  assert.equal(labels(smithy.id).length, 3);
  assert.deepEqual(labels(nothing.id), []);
  const kinds = (id?: number) => new Set(craftChoices(w, wk, matchingStations(w, wk, { zone: id })).map((c) => c.station));
  assert.deepEqual([...kinds()].sort(), ["crafting", "smithing"]);
  assert.deepEqual([...kinds(smithy.id)], ["smithing"]);
  assert.deepEqual([...kinds(corner.id)], ["crafting"]);
});

test("any station of a kind: the nearest, inside the zone if one is given", () => {
  const { w, worker: wk } = fixture();
  shop(w);
  const planks = CRAFT_RECIPES.find((r) => r.id === "planks")!;
  addItems(w, wk, "wood", 8);
  assert.deepEqual(chooseStation(w, wk, planks, { kind: "crafting" })!.ref, BENCH);
  assert.deepEqual(chooseStation(w, wk, planks, {})!.ref, BENCH);
  wk.x = 3 * TS; wk.y = 7 * TS;
  assert.deepEqual(chooseStation(w, wk, planks, {})!.ref, FAR);
  const near = zone(w, WS, 9, 3, 11, 5);
  assert.deepEqual(chooseStation(w, wk, planks, { zone: near.id })!.ref, BENCH);
});

test("a craft order for ANY station runs at the nearest; with a zone, only inside it", () => {
  for (const inZone of [false, true]) {
    const { w, pl, worker: wk } = fixture();
    shop(w);
    const corner = zone(w, WS, 1, 6, 3, 8);
    addItems(w, wk, "wood", 2);
    const order = craftOrder(null, "planks", 1, false, { kind: "crafting", zone: inZone ? corner.id : undefined });
    assert.ok(setWorkerOrder(w, pl, wk.id, order));
    until(w, () => wk.job!.status === "done", 6000);
    const used = getArea(w, WS).prop(inZone ? FAR.prop : BENCH.prop)!, other = getArea(w, WS).prop(inZone ? BENCH.prop : FAR.prop)!;
    assert.ok(gap(wk, used) < gap(wk, other), inZone ? "the bench in the zone" : "the nearest bench");
    assert.equal(countItem(wk, "planks"), 3);
  }
});

test("a craft order waits and says why when its zone has no such station, or is deleted", () => {
  const { w, pl, worker: wk } = fixture();
  shop(w);
  const smithy = zone(w, WS, 12, 1, 14, 3);
  addItems(w, wk, "wood", 2);
  assert.ok(setWorkerOrder(w, pl, wk.id, craftOrder(null, "planks", 1, false, { zone: smithy.id })));
  frame(w);
  assert.deepEqual([wk.job!.status, wk.job!.reason], ["blocked", "missingStation"]);
  assert.ok(setWorkerOrder(w, pl, wk.id, craftOrder({ ...BENCH }, "planks", 1, false, { zone: smithy.id })));
  frame(w);
  assert.equal(wk.job!.reason, "missingStation", "a named station outside the zone is not used");
  assert.ok(setWorkerOrder(w, pl, wk.id, craftOrder(null, "planks", 1, false, { zone: smithy.id })));
  deleteZone(w, smithy.id);
  frame(w);
  assert.equal(wk.job!.reason, "missingZone");
});

test("the craft form: ZONE first, ANYWHERE by default, and its order is the one built from what it shows", () => {
  const { w, worker: wk, sh, ui } = open();
  shop(w);
  const smithy = zone(w, WS, 12, 1, 14, 3), corner = zone(w, WS, 1, 6, 3, 8);
  renameZone(w, smithy.id, "SMITHY CORNER OF THE SHOP");
  choose(sh, ui, "CRAFT");
  assert.deepEqual(ui.menu.map((r) => r.label), ["ZONE", "WORKSTATION", "RECIPE", "AMOUNT", "ISSUE ORDER"]);
  assert.deepEqual(ui.menu.slice(0, 2).map((r) => r.value), ["ANYWHERE", "ANY WORKSTATION"]);
  const all = ui.menu[2].list!().map((x) => x.label);
  shot(sh, "craft anywhere");
  choose(sh, ui, "RECIPE"); shot(sh, "craft recipe list"); sh.press("escape");
  choose(sh, ui, "ZONE"); shot(sh, "craft zone list");
  pick(sh, ui, w.zoning.zones.find((z) => z.id === smithy.id)!.name.toUpperCase());
  assert.equal(ui.menu[1].value, "ANY WORKSTATION");
  const smith = ui.menu[2].list!().map((x) => x.label);
  assert.ok(smith.length > 0 && smith.length < all.length && smith.every((n) => all.includes(n)));
  assert.ok(!smith.includes("PLANKS"));
  choose(sh, ui, "WORKSTATION");
  assert.deepEqual(ui.picker!.items.map((x) => x.label).slice(0, 2), ["ANY WORKSTATION", "ANY ANVIL"]);
  shot(sh, "craft station list"); sh.press("escape");
  choose(sh, ui, "ZONE"); pick(sh, ui, corner.name.toUpperCase());
  choose(sh, ui, "WORKSTATION"); pick(sh, ui, "ANY CRAFTING BENCH");
  choose(sh, ui, "RECIPE"); pick(sh, ui, "PLANKS");
  shot(sh, "craft in zone");
  choose(sh, ui, "ISSUE ORDER");
  assert.deepEqual(wk.job!.args, craftOrder(null, "planks", 1, false, { kind: "crafting", zone: corner.id }).args);
  has(shot(sh, "manage crafting in zone"), `IN ${corner.name.toUpperCase()}`);
});

// ------------------------------------------------------------------ placeholders, lint
test("SCHEDULE and CUSTOM ORDERS are there and do nothing yet", () => {
  const { w, sh, ui } = open();
  const before = JSON.stringify(serialize(w));
  for (const [label, note] of [["CUSTOM ORDERS", "CUSTOM ORDERS ARE NOT BUILT YET"], ["SCHEDULE", "SCHEDULES ARE NOT BUILT YET"]]) {
    goto(sh, ui, label);
    assert.ok(!ui.menu[ui.row].ok);
    sh.press("e");
    assert.equal(last(sh.notes), note);
    assert.equal(ui.view, "main"); assert.ok(sh.host.screens.is("manage"));
  }
  assert.equal(JSON.stringify(serialize(w)), before);
});

test("long zone names fit the forms, the lists and the order card", () => {
  const { w, worker: wk, sh, ui } = open();
  shop(w);
  getArea(w, WS).addProp("storage_chest", ...at(2, 2), {}, "chest.zoned");
  const a = zone(w, YARD, 8, 4, 10, 6), b = zone(w, WS, 1, 1, 3, 3), c = zone(w, WS, 9, 3, 12, 5);
  for (const z of [a, b, c]) assert.ok(renameZone(w, z.id, "WWWWWWWWWWWWWWWWWWWWWWWW"));
  for (const view of ["gather", "craft", "walk"] as const) {
    ui.view = view;
    for (let r = 0; r < ui.menu.length; r++) {
      ui.rows[view] = r;
      assertTextFits(`${view} ${r}`, sh.draw());
      if (!ui.menu[r].list || !ui.menu[r].ok) continue;
      sh.press("e");
      for (let i = 0; i < ui.picker!.items.length; i++) { ui.picker!.at = i; assertTextFits(`${view} list ${r} ${i}`, sh.draw()); ui.picker!.items[i].pick(); assertTextFits(`${view} field ${r} ${i}`, sh.draw()); }
      sh.press("escape");
    }
  }
  ui.view = "main";
  for (const order of [gatherOrder("wood", YARD, { playerZone: b.id }, 99, true, a.id), craftOrder(null, "planks", 99, true, { kind: "crafting", zone: c.id }), zoneWalkOrder(a.id, YARD, zoneMiddle(a)), walkOrder(YARD, 20, 20), followOrder(w.playerId)]) {
    assert.ok(assignJob(w, wk, order));
    assertTextFits(`card ${order.kind}`, sh.draw());
  }
});
