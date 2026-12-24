// The mouse on the screens (ui/spots.ts), through the real host: the pointer is
// moved and clicked in base px, as App.tsx reports it, and the screens act on it.
import { CRAFT_RECIPES } from "../src/game/content/crafting";
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { HotSpots, DOUBLE_CLICK, type UiMouse } from "../src/game/ui/spots";
import { player, currentArea } from "../src/game/world/world";
import { addItems, countItem } from "../src/game/sim/inventory";
import { grantBuildKit } from "../src/game/sim/debug";
import { wornIn } from "../src/game/sim/gear";
import { beside, besideChest, chestCount, CHEST, fixture, finishTask, worker } from "./support/workerFixture";
import { frame, newWorld, propItem, useOn } from "./helpers";

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
type Rect = { x: number; y: number; w: number; h: number };
type Listed = { id: string; r: Rect; fixed?: boolean };

function host(w = newWorld()) {
  const g = new Game(canvas(), canvas());
  g.resume(w);
  g.render();
  return { g, w };
}
const step = (g: Game, dt = 1 / 60) => { g.update(dt); g.render(); };
/** Let enough time pass that the next click is not the second of a double-click. */
const wait = (g: Game) => { for (let t = 0; t <= DOUBLE_CLICK + 0.1; t += 0.05) step(g, 0.05); };

const spotsOf = (owner: unknown, key = "spots") => (owner as Record<string, { list: Listed[] }>)[key].list;
/** The middle of a listed spot, in base px. */
function middle(g: Game, owner: unknown, id: string, key?: string) {
  const s = [...spotsOf(owner, key)].reverse().find((x) => x.id === id);
  assert.ok(s, `no spot "${id}" (there are: ${spotsOf(owner, key).map((x) => x.id).join(", ")})`);
  const L = g.hiLayout(), kx = s.fixed ? 1 : 320 / L.uw, ky = s.fixed ? 1 : 180 / L.uh;
  return { x: (s.r.x + s.r.w / 2) * kx, y: (s.r.y + s.r.h / 2) * ky };
}
function clickAt(g: Game, x: number, y: number, button = 0) {
  g.pointerMove(x, y); step(g);
  g.pointerDown(button, x, y); step(g);
  g.pointerUp(button, x, y); step(g);
}
function click(g: Game, owner: unknown, id: string, o: { button?: number; key?: string; settle?: boolean } = {}) {
  if (o.settle !== false) wait(g);
  const p = middle(g, owner, id, o.key);
  clickAt(g, p.x, p.y, o.button ?? 0);
}
const double = (g: Game, owner: unknown, id: string) => { click(g, owner, id); click(g, owner, id, { settle: false }); };
const wheel = (g: Game, owner: unknown, id: string, d: number) => { const p = middle(g, owner, id); g.pointerMove(p.x, p.y); step(g); g.wheel(d); step(g); };

test("spots: a click is a press and release on one spot; the second soon after is a double-click; right fires on the press", () => {
  const s = new HotSpots(), log: string[] = [];
  const m: UiMouse = { x: 5, y: 5, bx: 5, by: 5, down: false, pressed: false, released: false, rpressed: false, wheel: 0 };
  const h = { uiMouse: m, t: 1 };
  const run = (o: Partial<UiMouse>) => { Object.assign(m, { pressed: false, released: false, rpressed: false, wheel: 0 }, o); return s.update(h); };
  s.add("a", { x: 0, y: 0, w: 10, h: 10 }, { click: () => log.push("a"), double: () => log.push("A"), right: () => log.push("r"), wheel: (d) => log.push(`w${d}`), fixed: true });
  s.add("b", { x: 20, y: 0, w: 10, h: 10 }, { click: () => log.push("b"), fixed: true });
  run({ released: true });
  assert.deepEqual(log, [], "a release with no press here does nothing");
  run({ pressed: true, down: true }); run({ released: true, down: false });
  h.t += 0.1; run({ pressed: true, released: true });
  h.t += 0.1; run({ pressed: true, released: true });
  assert.deepEqual(log, ["a", "A", "a"], "single, double, then single again");
  log.length = 0;
  run({ pressed: true, down: true }); m.x = m.bx = 25; run({ released: true, down: false });
  assert.deepEqual(log, [], "dragged off: no click");
  m.x = m.bx = 5;
  run({ rpressed: true }); run({ wheel: 100 }); run({ wheel: -3 });
  assert.deepEqual(log, ["r", "w1", "w-1"]);
  m.x = m.bx = NaN;
  assert.equal(run({ pressed: true, released: true }), null, "off the canvas");
});

for (const scale of ["large", "normal", "compact"] as const) {
  test(`pack (${scale}): click selects, double-click wears, right-click takes off, the hints drop, the x closes`, () => {
    const { g, w } = host();
    g.settings.set("uiScale", scale);
    const pl = player(w);
    addItems(w, pl, "basket", 1);
    addItems(w, pl, "wood", 3);
    g.packUi.open("view"); step(g);
    const basket = pl.inventory.findIndex((s) => s?.item === "basket"), wood = pl.inventory.findIndex((s) => s?.item === "wood");
    click(g, g.packUi, `pack:${wood}`);
    assert.equal(g.packUi.cursor, wood);
    click(g, g.packUi, "desc:0"); // the only hint wood has: Q DROP
    assert.equal(countItem(pl, "wood"), 2);
    double(g, g.packUi, `pack:${basket}`);
    assert.equal(wornIn(pl, "back"), "basket");
    click(g, g.packUi, "doll:back", { button: 2 });
    assert.equal(wornIn(pl, "back") ?? null, null);
    click(g, g.packUi, "close");
    assert.ok(g.screens.is("play"));
  });

  test(`storage (${scale}): double-click moves the stack, right-click one; the name renames; ESC CLOSE closes`, () => {
    const f = fixture(), { g } = host(f.w);
    g.settings.set("uiScale", scale);
    besideChest(f.w);
    addItems(f.w, f.pl, "planks", 8);
    g.storageUi.open(CHEST.prop); step(g);
    const at = f.pl.inventory.findIndex((s) => s?.item === "planks"), had = countItem(f.pl, "planks"), chest = chestCount(f.w, "planks");
    click(g, g.storageUi, `pack:${at}`, { button: 2 });
    assert.equal(chestCount(f.w, "planks"), chest + 1);
    double(g, g.storageUi, `pack:${at}`);
    assert.equal(chestCount(f.w, "planks"), chest + had);
    click(g, g.storageUi, "name");
    assert.ok(g.storageUi.nameField.active);
    click(g, g.storageUi, "key1:0"); // ESC CANCEL
    assert.ok(!g.storageUi.nameField.active);
    click(g, g.storageUi, "key4:0"); // ESC CLOSE
    assert.ok(g.screens.is("play"));
  });
}

test("worker orders: rows run on a click, choice rows step by arrow, value and wheel, and the hints work", () => {
  const f = fixture(), { g } = host(f.w);
  beside(f.w, worker(f.w));
  const m = g.manageUi;
  m.open(worker(f.w).id); step(g);
  click(g, m, "row:0"); // GATHER...
  assert.equal(m.view, "gather");
  const res = m.gather.res;
  click(g, m, "next@0");
  assert.notEqual(m.gather.res, res);
  click(g, m, "prev@0");
  assert.equal(m.gather.res, res);
  click(g, m, "row:0"); // the label only chooses the row
  assert.equal(m.gather.res, res);
  wheel(g, m, "row:3", 100);
  const amt = m.gather.amt;
  click(g, m, "row:3", { button: 2 });
  assert.notEqual(m.gather.amt, amt);
  click(g, m, "row:4"); // ISSUE ORDER
  assert.equal(m.view, "main");
  assert.ok(worker(f.w).job, "the order was given");
  click(g, m, "name");
  assert.ok(m.nameField.active);
  click(g, m, "keys:2"); // ESC CANCEL
  assert.ok(!m.nameField.active);
  click(g, m, "close");
  assert.ok(g.screens.is("play"));
});

test("worker transfer: reached by the mouse; give, take, and back", () => {
  const f = fixture(), { g } = host(f.w);
  beside(f.w, worker(f.w));
  addItems(f.w, f.pl, "planks", 5);
  g.manageUi.open(worker(f.w).id); step(g);
  click(g, g.manageUi, "row:9"); // TRANSFER...
  assert.ok(g.screens.is("transfer"));
  step(g);
  const t = g.transferUi, at = f.pl.inventory.findIndex((s) => s?.item === "planks"), had = countItem(f.pl, "planks");
  const carried = () => countItem(worker(f.w), "planks"), before = carried();
  double(g, t, `pack:${at}`);
  assert.equal(carried(), before + had);
  const there = worker(f.w).inventory.findIndex((s) => s?.item === "planks");
  click(g, t, `carry:${there}`, { button: 2 });
  assert.equal(countItem(f.pl, "planks"), 1);
  click(g, t, "key3:0"); // ESC BACK
  assert.ok(g.screens.is("manage"));
});

test("crafting: tabs, rows, wheel, the action button and close", () => {
  const w = newWorld(); frame(w);
  useOn(w, propItem(w, "workbench@13.5,37")); // the chisel off it: a bench from then on
  const { g } = host(w);
  const pl = player(w), bench = currentArea(w).prop("workbench@13.5,37")!;
  grantBuildKit(w, pl);
  pl.x = bench.x; pl.y = bench.y + 12; pl.facing = "up";
  g.craftUi.open("crafting", bench.id); step(g);
  const c = g.craftUi;
  click(g, c, "cell:1");
  assert.equal(c.cursor, 1);
  click(g, c, "search");
  assert.ok(c.search.active);
  click(g, c, "cell:0");
  assert.ok(!c.search.active, "picking an icon stops the typing");
  click(g, c, "filter");
  assert.ok(c.canMakeOnly && c.entries.every((e) => e.status === "ok"));
  click(g, c, "filter");
  // more recipes than the grid shows: the wheel scrolls it a row
  const real = CRAFT_RECIPES.length;
  for (let i = 0; i < 40; i++) CRAFT_RECIPES.push({ ...CRAFT_RECIPES[0], id: `filler_${i}` });
  try {
    step(g);
    wheel(g, c, "grid", 100);
    assert.equal(c.scroll, 1);
    assert.equal(c.cursor, 6, "the cursor stays in view");
    wheel(g, c, "grid", -100);
    assert.equal(c.scroll, 0);
  } finally { CRAFT_RECIPES.length = real; }
  step(g);
  click(g, c, "cell:0");
  click(g, c, "make");
  assert.ok(g.screens.is("play") && c.pending, "the craft was ordered");
  finishTask(w);
  c.pending = false;
  g.craftUi.open("smithing", bench.id); step(g);
  assert.ok(!c.locked, "the anvil is open to a golem that knows it");
  click(g, c, "tab:2");
  assert.equal(c.tab, 2);
  click(g, c, "close");
  assert.ok(g.screens.is("play"));
});

test("debug menu: tabs, quantity, double-click gives, close", () => {
  const { g, w } = host();
  g.debugKey(0); step(g);
  const d = g.debugUi;
  click(g, d, "more");
  assert.equal(d.qty, 2);
  click(g, d, "less");
  assert.equal(d.qty, 1);
  click(g, d, "row:2");
  const item = d.rows[2].item!, n = countItem(player(w), item);
  click(g, d, "give:0");
  assert.equal(countItem(player(w), item), n + 1);
  click(g, d, "tab:1");
  assert.equal(d.tab, 1);
  double(g, d, "row:3");
  assert.ok(g.debugNoclip);
  click(g, d, "close");
  assert.ok(g.screens.is("play"));
});

test("books turn by clicking the pages and close with the x", () => {
  const { g } = host();
  g.bookUi.open("book_build");
  for (let i = 0; i < 30; i++) step(g);
  click(g, g.bookUi, "right");
  assert.equal(g.bookUi.book!.page, 1);
  click(g, g.bookUi, "left");
  assert.equal(g.bookUi.book!.page, 0);
  click(g, g.bookUi, "close");
  assert.ok(g.screens.is("play"));
});

test("dialogue: a click goes on as E does; Esc Leave leaves", () => {
  const { g } = host();
  g.dialogueUi.open("npc.guardian", "guardian", "intro");
  for (let i = 0; i < 200 && g.dialogueUi.dlg; i++) step(g);
  assert.ok(g.dialogueUi.dlg, "talking");
  const d = g.dialogueUi.dlg!, page = d.page, seg = d.seg.id;
  for (let i = 0; i < 6 && g.dialogueUi.dlg && d.page === page && d.seg.id === seg; i++) clickAt(g, 160, 60);
  assert.ok(!g.dialogueUi.dlg || d.page !== page || d.seg.id !== seg, "moved on");
  if (g.dialogueUi.dlg) { click(g, g.dialogueUi, "leave"); assert.ok(g.screens.is("play")); }
});

test("dialogue: the wheel over an answer moves the cursor and does not give it", () => {
  const { g } = host();
  g.dialogueUi.say("npc.guardian", [{ text: "WELL?", options: [{ text: "ONE" }, { text: "TWO" }] }]);
  for (let i = 0; i < 120; i++) step(g);
  const d = g.dialogueUi.dlg!;
  assert.equal(d.sel, 0);
  wheel(g, g.dialogueUi, "option:0", 100);
  assert.ok(g.screens.is("dialogue"), "still talking");
  assert.equal(d.sel, 1, "down a step");
  wheel(g, g.dialogueUi, "option:0", -100);
  assert.ok(g.screens.is("dialogue"), "still talking");
  assert.equal(d.sel, 0, "and back up");
  click(g, g.dialogueUi, "option:1");
  assert.ok(g.screens.is("play"), "a click still answers");
});

test("the opening's Esc Skip is clickable, and so are the main menu's rows", () => {
  const { g } = host();
  g.introUi.start();
  for (let i = 0; i < 90; i++) step(g);
  click(g, g, "skip", { key: "skipSpots" });
  assert.ok(g.screens.is("play"));
  assert.ok(g.saveGame("quick"));
  g.toTitle();
  for (let i = 0; i < 20; i++) step(g);
  click(g, g.mainMenu, "continue");
  for (let i = 0; i < 600 && !g.screens.is("play"); i++) step(g);
  assert.ok(g.screens.is("play"), "continued the save, not a new game");
});

test("play: the right-click menu opens the pack and the build window; the system menu has a close button", () => {
  const { g, w } = host();
  grantBuildKit(w, player(w));
  const open = (label: string) => {
    clickAt(g, 300, 100, 2);
    const item = g.hud.menu?.items.find((i) => i.label === label);
    assert.ok(item, `${label} is in the menu`);
    item!.run(); g.hud.menu = null; step(g);
  };
  open("Pack");
  assert.ok(g.screens.is("inv"));
  click(g, g.packUi, "close");
  open("Build...");
  assert.equal(g.hud.rail.current, "build", "the window on the rail (tests/buildUi.test.ts)");
  assert.ok(g.screens.is("play"));
  g.hud.rail.close();
  open("Menu...");
  assert.ok(g.screens.is("system"));
  // "Close (Esc)", top right of the panel, on the kit's layout
  const L = g.hiLayout(), pw = Math.min(L.lw - 16, 440), ph = Math.min(L.lh - 16, 300);
  clickAt(g, ((((L.lw - pw) / 2) + pw - 36) * 320) / L.lw, ((((L.lh - ph) / 2) + 9) * 180) / L.lh);
  assert.ok(g.screens.is("play"));
});
