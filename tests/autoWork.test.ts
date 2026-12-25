// Auto-Work and the work priority lists: what is chosen and in what order, the AUTO-WORK button (one list, several),
// orders turning it off, the lists' editing and saving, and the Work menu's Priorities grid worked with the mouse
// through the real Game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
import { ManageUi } from "../src/game/screens/manage";
import { WORK_TYPES } from "../src/game/content/work";
import { activeWork } from "../src/game/sim/autoWork";
import { AUTO_TEXT, controlWorker, giveWorkerOrder, setAutoWork, toggleFollow } from "../src/game/sim/commands";
import { AUTO_RETRY, assignJob, autoWorkOrder, gatherOrder, isAutoWorking, isFollowing, pauseJob, resumeJob, walkOrder } from "../src/game/sim/jobs";
import { jobView } from "../src/game/sim/orders";
import { addWorkList, deleteWorkList, renameWorkList, setPriority, stepPriority } from "../src/game/sim/workLists";
import { countItem } from "../src/game/sim/inventoryOps";
import { getArea, type Slot, type World } from "../src/game/world/world";
import { WORK_NAME_MAX, newWorkLists, priorityOf, workListOr } from "../src/game/world/workLists";
import { MIGRATIONS, SAVE_VERSION, deserialize, migrate, serialize } from "../src/game/world/save";
import { screenHost, assertTextFits, type ScreenHost } from "./support/screenHost";
import { choose, goto, pick } from "./support/manageNav";
import { CHEST, DT, chestCount, fixture, until } from "./support/workerFixture";
import { stepWorld } from "../src/game/sim/step";
import { newWorld } from "./helpers";
import { slow } from "./support/slow";

const roundTrip = (w: World) => deserialize(JSON.parse(JSON.stringify(serialize(w))));
const run = (w: World, seconds: number) => { for (let t = 0; t < seconds; t += DT) stepWorld(w, DT); };
const last = (a: string[]) => a[a.length - 1];
const standard = (w: World) => w.work.lists[0];
const prop = (w: World, kind: string) => getArea(w, "debug_yard").props.find((p) => p.kind === kind)!;
/** The fixture with the worker on Auto-Work by the first list, its numbers set to `priorities`. */
function auto(priorities?: Record<string, number>) {
  const f = fixture();
  if (priorities) standard(f.w).priorities = priorities;
  assert.ok(assignJob(f.w, f.worker, autoWorkOrder(standard(f.w).id)));
  return f;
}

// ------------------------------------------------------------------ the data
test("a new world has the one list, Standard, set for what Auto-Work can do; the work types are well formed", () => {
  const w = newWorld();
  assert.deepEqual(w.work.lists.map((l) => [l.name, l.priorities]), [["Standard", { constructing: 5, mining: 5, lumbering: 5 }]]);
  assert.deepEqual(WORK_TYPES.map((t) => t.id), ["custom", "guarding", "cooking", "constructing", "digging", "mining", "lumbering", "smelting", "smithing", "crafting", "hauling"]);
  assert.deepEqual(WORK_TYPES.filter((t) => t.auto).map((t) => t.id), ["constructing", "mining", "lumbering"]);
  for (const t of WORK_TYPES) {
    assert.equal(t.icon.length, 11, t.id);
    for (const row of t.icon) assert.match(row, /^[#+.]{11}$/, t.id);
    assert.ok(t.name && t.desc, t.id);
  }
});

test("order of work: higher numbers first, equal numbers left to right, blank and unbuilt work passed over", () => {
  const { w, worker: wk } = fixture(), l = standard(w);
  const order = (p: Record<string, number>) => { l.priorities = p; return activeWork(wk, l).map((t) => t.id); };
  assert.deepEqual(order({ constructing: 5, mining: 5, lumbering: 5 }), ["constructing", "mining", "lumbering"]);
  assert.deepEqual(order({ mining: 2, lumbering: 9 }), ["lumbering", "mining"]);
  assert.deepEqual(order({ lumbering: 1 }), ["lumbering"]);
  assert.deepEqual(order({ crafting: 9, custom: 9, mining: 1 }), ["mining"]);
  assert.deepEqual(order({}), []);
});

test("numbers: clicks come round through blank, the wheel stops at the ends", () => {
  const w = newWorld(), id = standard(w).id, n = () => priorityOf(standard(w), "cooking");
  assert.equal(n(), 0);
  stepPriority(w, id, "cooking", 1, true); assert.equal(n(), 1);
  stepPriority(w, id, "cooking", -1, true); assert.equal(n(), 0);
  assert.ok(!("cooking" in standard(w).priorities), "blank is no entry");
  stepPriority(w, id, "cooking", -1, true); assert.equal(n(), 9);
  stepPriority(w, id, "cooking", 1, true); assert.equal(n(), 0);
  assert.ok(!stepPriority(w, id, "cooking", -1, false)); assert.equal(n(), 0);
  setPriority(w, id, "cooking", 42); assert.equal(n(), 9);
  assert.ok(!stepPriority(w, id, "cooking", 1, false)); assert.equal(n(), 9);
});

test("lists: add, rename, delete; the last stays; workers on a deleted one move to the first", () => {
  const { w, worker: wk } = fixture();
  assert.ok(!deleteWorkList(w, standard(w).id), "never the last");
  const b = addWorkList(w), c = addWorkList(w);
  assert.deepEqual([b.name, c.name, b.priorities], ["Priority 2", "Priority 3", {}]);
  assert.ok(renameWorkList(w, b.id, "  Wood   crew ")); assert.equal(b.name, "Wood crew");
  assert.ok(!renameWorkList(w, b.id, "   ")); assert.equal(b.name, "Wood crew");
  renameWorkList(w, c.id, "x".repeat(40)); assert.equal(c.name.length, WORK_NAME_MAX);
  assert.ok(assignJob(w, wk, autoWorkOrder(b.id)));
  assert.ok(deleteWorkList(w, b.id));
  assert.equal(wk.job!.args.list, standard(w).id);
  assert.ok(deleteWorkList(w, standard(w).id), "Standard itself can go while another is left");
  assert.deepEqual(w.work.lists.map((l) => l.id), [c.id]);
  assert.notEqual(addWorkList(w).id, b.id, "ids are not reused");
});

// ------------------------------------------------------------------ at work
test("it mines before it fells when the numbers tie, and stores what it gathered", () => {
  const { w, worker: wk } = auto();
  until(w, () => countItem(wk, "stone") > 0 || countItem(wk, "wood") > 0, 20000);
  assert.ok(countItem(wk, "stone") > 0 && countItem(wk, "wood") === 0, "the rock first");
  assert.deepEqual(jobView(w, wk)!.lines, ["LIST: STANDARD", "WORK: MINING"]);
  // it works the rock out, then the tree, then takes the lot to the chest and waits
  until(w, () => prop(w, "rock").taken, 40000);
  until(w, () => prop(w, "tree").taken, 40000);
  until(w, () => wk.job!.phase === "wait", 40000);
  assert.equal(countItem(wk, "stone") + countItem(wk, "wood"), 0);
  assert.ok(chestCount(w, "stone") > 0 && chestCount(w, "wood") > 0);
  assert.equal(jobView(w, wk)!.status, "NOTHING TO DO");
  run(w, AUTO_RETRY * 5);
  assert.equal(wk.job!.status, "running", "it never blocks itself for want of work");
});

test("a higher number goes first, and changing the numbers changes what it is doing", () => {
  const { w, worker: wk } = auto({ mining: 2, lumbering: 8 });
  until(w, () => countItem(wk, "wood") > 0, 20000);
  assert.equal(countItem(wk, "stone"), 0);
  assert.equal(wk.job!.work, "lumbering");
  standard(w).priorities = { mining: 9, lumbering: 1 };
  until(w, () => countItem(wk, "stone") > 0, 40000);
  assert.ok(!prop(w, "tree").taken, "it left the tree for the rock");
  standard(w).priorities = { lumbering: 1 };
  const stone = countItem(wk, "stone") + chestCount(w, "stone");
  until(w, () => prop(w, "tree").taken, 40000);
  assert.ok(!prop(w, "rock").taken && countItem(wk, "stone") + chestCount(w, "stone") <= stone + 1, "blank work is not done");
});

test("with nothing set it waits, and starts as soon as a number is given", () => {
  const { w, worker: wk } = auto({});
  run(w, 2);
  assert.deepEqual([wk.job!.status, wk.job!.phase, jobView(w, wk)!.status], ["running", "wait", "NO WORK SET"]);
  assert.deepEqual(jobView(w, wk)!.lines, ["LIST: STANDARD"]);
  standard(w).priorities.lumbering = 3;
  run(w, DT * 2);
  assert.equal(wk.job!.work, "lumbering");
});

test("a full pack: it empties it into storage and carries on; with no room anywhere it says so", () => {
  const a = auto();
  a.worker.inventory = Array.from({ length: 8 }, () => ({ item: "wood", n: 20 }) as Slot);
  until(a.w, () => chestCount(a.w, "wood") === 160, 40000);
  until(a.w, () => countItem(a.worker, "stone") > 0, 40000);

  const b = auto();
  getArea(b.w, CHEST.area).setInventory(CHEST.prop, Array.from({ length: 32 }, () => ({ item: "planks", n: 20 }) as Slot));
  b.worker.inventory = Array.from({ length: 8 }, () => ({ item: "planks", n: 20 }) as Slot);
  run(b.w, 2);
  assert.deepEqual([b.worker.job!.status, jobView(b.w, b.worker)!.status], ["running", "PACK FULL"]);
  assert.equal(countItem(b.worker, "planks"), 160, "what Auto-Work didn't gather stays with it");
});

test("pause holds it, resume carries on, cancel turns it off", () => {
  const { w, pl, worker: wk } = auto();
  until(w, () => wk.moving);
  pauseJob(w, wk);
  const at = [wk.x, wk.y]; run(w, 2);
  assert.deepEqual([wk.x, wk.y], at);
  resumeJob(w, wk); run(w, 1);
  assert.notDeepEqual([wk.x, wk.y], at);
  pl.area = wk.area; pl.x = wk.x; pl.y = wk.y + 11;
  assert.equal(controlWorker(w, pl, wk.id, "cancel").text, AUTO_TEXT.off);
  assert.equal(wk.job, null);
});

test("any order turns Auto-Work off and is done instead", () => {
  const { w, pl, worker: wk } = fixture(), id = standard(w).id;
  for (const give of [
    () => giveWorkerOrder(w, pl, wk.id, gatherOrder("wood", "debug_yard", { ...CHEST }, 6)),
    () => giveWorkerOrder(w, pl, wk.id, walkOrder(wk.area, wk.x, wk.y)),
    () => toggleFollow(w, pl, wk.id),
  ]) {
    assert.ok(setAutoWork(w, pl, wk.id, id).ok);
    assert.ok(isAutoWorking(wk));
    assert.ok(give().ok);
    assert.ok(!isAutoWorking(wk) && wk.job);
  }
  assert.ok(isFollowing(wk, pl.id));
  assert.ok(setAutoWork(w, pl, wk.id, id).ok);
  assert.ok(isAutoWorking(wk), "and Auto-Work replaces an order");
  assert.equal(setAutoWork(w, pl, wk.id, 999).text, AUTO_TEXT.gone);
  pl.x += 200;
  assert.ok(!setAutoWork(w, pl, wk.id, null).ok, "the same reach as any order");
  assert.ok(isAutoWorking(wk));
});

// ------------------------------------------------------------------ saving
test("lists and Auto-Work are saved; a v25 save gains Standard", () => {
  const { w, worker: wk } = fixture();
  const l = addWorkList(w);
  renameWorkList(w, l.id, "Miners"); setPriority(w, l.id, "mining", 9); setPriority(w, l.id, "hauling", 2);
  assignJob(w, wk, autoWorkOrder(l.id));
  until(w, () => countItem(wk, "stone") > 0, 20000);
  const back = roundTrip(w);
  assert.deepEqual(back.work, w.work);
  const again = back.actors.find((a) => a.id === wk.id)!;
  assert.ok(isAutoWorking(again));
  assert.equal(workListOr(back.work, again.job!.args.list).name, "Miners");
  const stone = countItem(again, "stone");
  until(back, () => countItem(again, "stone") > stone || prop(back, "rock").taken, 40000);

  const old: any = serialize(newWorld());
  delete old.work; old.version = 25;
  assert.equal(SAVE_VERSION, 50);
  assert.equal((migrate(old, MIGRATIONS) as { version: number }).version, 50);
  assert.deepEqual(deserialize(old).work, newWorkLists());
});

// ------------------------------------------------------------------ the NPC menu
function open() {
  const f = fixture(), sh = screenHost(f.w), ui = new ManageUi(sh.host);
  ui.open(f.worker.id);
  return { ...f, sh, ui };
}
const shot = (sh: ScreenHost, name: string) => { const b = sh.draw(); assertTextFits(name, b); sh.save(`.test-out/shots/${name}.png`); return b.map((x) => x.text); };

test("NPC menu: AUTO-WORK sits where GO TO was, which is now beside FOLLOW ME", () => {
  const { ui } = open();
  assert.deepEqual(ui.menu.slice(0, 6).map((r) => r.label), ["GATHER...", "CRAFT...", "AUTO-WORK", "CUSTOM ORDERS...", "GO TO...", "FOLLOW ME"]);
});

test("NPC menu, one list: AUTO-WORK is a plain switch", () => {
  const { w, worker: wk, sh, ui } = open();
  choose(sh, ui, "AUTO-WORK");
  assert.ok(!ui.picker && isAutoWorking(wk));
  assert.equal(last(sh.notes), "AUTO-WORK ON: STANDARD");
  assert.equal(ui.menu[2].on, true);
  assert.ok(shot(sh, "manage-auto-on").includes("AUTO-WORK"));
  choose(sh, ui, "AUTO-WORK");
  assert.equal(wk.job, null);
  assert.equal(ui.menu[2].on, false);
  assert.equal(last(sh.notes), AUTO_TEXT.off);
  // an order given from the screen turns it off too
  choose(sh, ui, "AUTO-WORK");
  choose(sh, ui, "FOLLOW ME");
  assert.ok(!isAutoWorking(wk) && isFollowing(wk, w.playerId));
  assert.ok(shot(sh, "manage-following").includes("STOP FOLLOWING ME"));
});

test("NPC menu, several lists: AUTO-WORK asks which, and can turn it off from there", () => {
  const { w, worker: wk, sh, ui } = open();
  const l = addWorkList(w);
  renameWorkList(w, l.id, "Wood crew"); setPriority(w, l.id, "lumbering", 7);
  choose(sh, ui, "AUTO-WORK...");
  assert.ok(ui.picker && !wk.job, "nothing starts until a list is picked");
  assert.deepEqual(ui.picker!.items.map((x) => x.label), ["Standard", "Wood crew"]);
  shot(sh, "manage-auto-pick");
  pick(sh, ui, "Wood crew");
  assert.equal(wk.job!.args.list, l.id);
  goto(sh, ui, "AUTO-WORK");
  sh.press("e");
  assert.deepEqual(ui.picker!.items.map((x) => [x.label, x.current]), [["TURN OFF", false], ["Standard", false], ["Wood crew", true]]);
  pick(sh, ui, "Standard");
  assert.equal(wk.job!.args.list, standard(w).id);
  choose(sh, ui, "AUTO-WORK"); pick(sh, ui, "TURN OFF");
  assert.equal(wk.job, null);
});

// ------------------------------------------------------------------ the Work menu, through the real Game
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

slow("Work menu: click, right-click and wheel set numbers; lists are added, renamed and deleted", async () => {
  const { Game, W, H } = await import("../src/game/game");
  const { UI_SCALE_IDS } = await import("../src/game/ui/scale");
  const canvas = () => { installFakeCanvas(); return (globalThis as any).document.createElement("canvas"); };
  for (const scale of UI_SCALE_IDS) {
    const g = new Game(canvas(), canvas());
    g.settings.set("uiScale", scale);
    g.resume(newWorld(61));
    const w = g.world;
    const step = (n = 1) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.render(); } };
    const base = (x: number, y: number): [number, number] => { const L = g.hiLayout(); return [(x * W) / L.lw, (y * H) / L.lh]; };
    const mid = (r: { x: number; y: number; w: number; h: number }): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];
    const click = (r: { x: number; y: number; w: number; h: number }, button = 0) => {
      g.pointerMove(...base(...mid(r))); step();
      g.pointerDown(button, ...base(...mid(r))); step();
      g.pointerUp(button, ...base(...mid(r))); step();
    };
    const wheel = (r: { x: number; y: number; w: number; h: number }, d: number) => { g.pointerMove(...base(...mid(r))); step(); g.wheel(d); step(); };
    const press = (k: string) => { g.keyDown(k); step(); g.keyUp(k); };
    step();
    const rail = g.hud.rail, ui = g.hud.work;
    click(rail.buttons().find((b) => b.def.id === "work")!.r);
    assert.equal(rail.current, "work");
    const win = rail.windowRect(), L = g.hiLayout();
    assert.ok(win.x + win.w <= L.lw && win.y + win.h <= L.lh, `${scale}: on screen`);
    const layout = () => ui.layout(rail.bodyRect());
    assert.equal(layout().cols.length, WORK_TYPES.length, `${scale}: every work type has a column`);
    assert.equal(layout().rows.length, 1);
    const col = (id: string) => layout().cols.findIndex((c) => c.type.id === id);
    const cell = (row: number, id: string) => layout().rows[row].cells[col(id)];
    const num = (row: number, id: string) => priorityOf(w.work.lists[row], id);

    click(cell(0, "mining")); assert.equal(num(0, "mining"), 6, `${scale}: left click, up one`);
    click(cell(0, "mining"), 2); click(cell(0, "mining"), 2);
    assert.equal(num(0, "mining"), 4, "right click, down one");
    assert.equal(rail.current, "work", "and the window stays");
    wheel(cell(0, "mining"), -100); assert.equal(num(0, "mining"), 5, "wheel up");
    wheel(cell(0, "mining"), 100); wheel(cell(0, "mining"), 100); assert.equal(num(0, "mining"), 3, "wheel down");
    click(cell(0, "cooking"), 2); assert.equal(num(0, "cooking"), 9, "round from blank to 9");

    // a new list
    click(layout().newButton);
    assert.equal(w.work.lists.length, 2);
    // rename it: the keys are the field's while it is typed in
    const at = [g.pl.x, g.pl.y], speed = g.speed;
    click(layout().rows[1].name);
    assert.ok(ui.typing);
    for (let i = 0; i < WORK_NAME_MAX; i++) press("Backspace");
    for (const ch of "Miners 2") press(ch);
    press("Enter");
    assert.ok(!ui.typing);
    assert.equal(w.work.lists[1].name, "Miners 2");
    assert.deepEqual([[g.pl.x, g.pl.y], g.speed], [at, speed], "typing moved nothing and set no speed");
    // more lists than fit: the wheel over the names scrolls them
    for (let i = 0; i < 12; i++) click(layout().newButton);
    assert.ok(layout().bar && layout().rows.length < w.work.lists.length);
    const bottom = ui.scroll;
    wheel(layout().rows[0].name, -100);
    assert.equal(ui.scroll, bottom - 1);
    for (let i = 0; i < 20; i++) wheel(layout().rows[0].name, -100);
    assert.equal(ui.scroll, 0);
    // delete down to one
    while (w.work.lists.length > 1) click(layout().rows[0].del);
    assert.equal(w.work.lists.length, 1);
    assert.equal(rail.current, "work");
    // a right-click off the grid still closes it
    click({ x: win.x + 20, y: win.y + 4, w: 4, h: 4 }, 2);
    assert.equal(rail.current, null);
  }
});

// ------------------------------------------------------------------ stumps
const wood = (w: World, a: Parameters<typeof countItem>[0]) => countItem(a, "wood") + chestCount(w, "wood");

test("Lumbering fells a tree, then breaks up its stump and the woods' own", () => {
  const { w, worker } = auto({ lumbering: 5 }), yard = getArea(w, "debug_yard"), tree = prop(w, "tree");
  yard.addProp("stump", tree.x + 32, tree.y, {}, "stump.test");
  until(w, () => !yard.prop(tree.id) && !yard.prop("stump.test"));
  run(w, 2);
  // the tree's 6, and 1 from each of the two stumps
  assert.equal(wood(w, worker), 8);
});

test("a repeating wood order breaks up stumps, a worker with half a golem's power in one blow", () => {
  const { w, worker } = fixture(), yard = getArea(w, "debug_yard"), tree = prop(w, "tree");
  yard.setPropState(tree.id, { taken: true, dmg: 4 });
  assert.ok(assignJob(w, worker, gatherOrder("wood", "debug_yard", CHEST, 1, true)));
  until(w, () => !yard.prop(tree.id));
  assert.equal(w.events.filter((e) => e.t === "harvestHit" && e.actor === worker.id).length, 1);
  until(w, () => chestCount(w, "wood") === 1);
});
