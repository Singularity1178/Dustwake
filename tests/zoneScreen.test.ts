// The zone interface (view/zoneUi.ts) through the real Game, by mouse and keyboard: the window's pages, drawing mode,
// picking a zone and the panel bottom left, the list, the types, and hiding the overlay.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game, W, H } from "../src/game/game";
import { createWorld } from "../src/game/world/world";
import { UI_SCALE_IDS } from "../src/game/ui/scale";
import { PAINT_TIP, ZONE_SORTS } from "../src/game/view/zoneUi";
import { zoneable } from "../src/game/sim/zoning";
import { textWidth2 } from "../src/game/ui/font2";
import { TS } from "../src/game/content/tiles";
import type { Rect } from "../src/game/ui/gui";

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
function host(scale = "large") {
  const g = new Game(canvas(), canvas());
  g.settings.set("uiScale", scale);
  g.resume(createWorld(61));
  step(g, 3);
  return g;
}
const step = (g: Game, n = 1) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.render(); } };
const press = (g: Game, k: string) => { g.keyDown(k); step(g); g.keyUp(k); step(g); };
const type = (g: Game, s: string) => { for (const c of s) press(g, c); };
const base = (g: Game, x: number, y: number): [number, number] => { const L = g.hiLayout(); return [(x * W) / L.lw, (y * H) / L.lh]; };
const mid = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];
const moveTo = (g: Game, x: number, y: number, frames = 1) => { g.pointerMove(...base(g, x, y)); step(g, frames); };
function click(g: Game, x: number, y: number, button = 0) {
  moveTo(g, x, y, 2);
  if (button === 0) g.keys.add("shift"); // on the world a plain left click is the punch; picking takes Shift
  g.pointerDown(button, ...base(g, x, y)); step(g);
  g.pointerUp(button, ...base(g, x, y)); step(g, 2);
  g.keys.delete("shift");
}
const tap = (g: Game, r: Rect) => click(g, ...mid(r));
const meet = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const body = (g: Game): Rect => { const r = g.hud.rail.windowRect(); return { x: r.x + 4, y: r.y + 18, w: r.w - 8, h: r.h - 22 }; };
function openZones(g: Game) { const r = g.hud.rail.buttons().find((b) => b.def.id === "zones")!.r; click(g, r.x + 8, r.y + r.h / 2); }
const main = (g: Game, id: "paint" | "list" | "types" | "hide") => tap(g, g.hud.zones.mainButtons(body(g)).find((b) => b.id === id)!.r);

/** The tile `dx`, `dy` from the golem's, and where its middle is on the base layer. */
function tile(g: Game, dx: number, dy: number) {
  const tx = Math.floor(g.pl.x / TS) + dx, ty = Math.floor(g.pl.y / TS) + dy, cam = g.renderer.lastView;
  return { tx, ty, at: [((tx * TS + 8 - cam.x) * W) / g.vw, ((ty * TS + 8 - cam.y) * H) / g.vh] as [number, number] };
}
function drag(g: Game, from: [number, number], to: [number, number], button = 0) {
  g.pointerMove(...from); step(g, 2);
  g.pointerDown(button, ...from); step(g);
  g.pointerMove(...to); step(g);
  g.pointerUp(button, ...to); step(g, 2);
}
/** Two tiles side by side, both open floor, right of the golem and clear of the interface. */
function openPair(g: Game) {
  for (let dy = 0; dy < 4; dy++) for (let dx = 2; dx < 8; dx++) {
    const a = tile(g, dx, dy), b = tile(g, dx + 1, dy);
    if (zoneable(g.world, g.area.id, a.tx, a.ty) && zoneable(g.world, g.area.id, b.tx, b.ty)) return [a, b];
  }
  throw new Error("no open floor by the golem");
}
/** A game with one zone of two tiles, made by dragging; back on the plain play screen. */
function withZone(scale = "large") {
  const g = host(scale);
  openZones(g); main(g, "paint");
  const [a, b] = openPair(g);
  drag(g, a.at, b.at);
  press(g, "Escape"); press(g, "Escape");
  assert.equal(g.hud.rail.current, null);
  return { g, a, b, z: g.world.zoning.zones[0] };
}

test("drawing mode: the menu closes, the tip reads exactly as asked, drags create, grow and trim, Esc returns to the menu", () => {
  assert.deepEqual(PAINT_TIP.map(([k, what]) => `${k} ${what}`), ["LMB Drag: Create / expand zone", "RMB Drag: Erase / trim zone", "Esc: Return"]);
  for (const scale of UI_SCALE_IDS) {
    const g = host(scale), ui = g.hud.zones;
    openZones(g); main(g, "paint");
    assert.ok(ui.painting, scale);
    assert.equal(g.hud.rail.current, null, "the menu is closed");
    const L = g.hiLayout(), tip = ui.tipRect();
    assert.ok(Math.abs(tip.x + tip.w / 2 - L.lw / 2) <= 1 && Math.abs(tip.y + tip.h / 2 - L.lh / 2) <= 1, "the tip is mid screen");
    const [a, b] = openPair(g);
    drag(g, a.at, a.at);
    assert.deepEqual(g.world.zoning.zones.map((z) => [z.name, z.cells.size]), [["Zone 1", 1]], scale);
    drag(g, a.at, b.at);
    assert.deepEqual(g.world.zoning.zones.map((z) => z.cells.size), [2], "grown");
    drag(g, b.at, b.at, 2);
    assert.deepEqual(g.world.zoning.zones.map((z) => z.cells.size), [1], "trimmed");
    assert.equal(g.hud.menu, null, "no context menu");
    assert.deepEqual(g.hud.selection, []);
    press(g, "Escape");
    assert.ok(!ui.painting && g.hud.rail.current === "zones" && ui.page === "main" && g.screens.is("play"), "Esc returns to the zone menu");
  }
});

test("drawing mode: a press on the interface draws nothing, and opening a menu ends it", () => {
  const g = host(), ui = g.hud.zones;
  openZones(g); main(g, "paint");
  const L = g.hiLayout();
  drag(g, base(g, L.lw - 60, L.lh - 12), base(g, L.lw - 40, L.lh - 12));
  assert.equal(g.world.zoning.zones.length, 0, "over the speed bar");
  openZones(g);
  assert.ok(!ui.painting && g.hud.rail.current === "zones");
});

test("a left click on a visible zone picks it; the panel sits bottom left, clear of the menu; elsewhere unpicks", () => {
  for (const scale of UI_SCALE_IDS) {
    const { g, a, z } = withZone(scale), ui = g.hud.zones, L = g.hiLayout();
    assert.equal(ui.zone, null);
    click(g, (a.at[0] * L.lw) / W, (a.at[1] * L.lh) / H);
    assert.equal(ui.selected, z.id, scale);
    const r = ui.panelRect()!;
    assert.ok(r.x < L.lw / 4 && r.y + r.h <= L.lh && r.y > L.lh / 2, "bottom left");
    openZones(g);
    for (const page of ["main", "list", "types"] as const) {
      ui.go(page);
      assert.ok(!meet(g.hud.rail.windowRect(), r), `${scale}: the ${page} page and the panel do not overlap`);
    }
    press(g, "Escape"); press(g, "Escape"); press(g, "Escape");
    assert.equal(ui.zone, null, "Esc lets go of the pick");
    assert.ok(g.screens.is("play"));
  }
});

test("hidden zones are neither drawn nor clickable, and are still there when shown again", () => {
  const { g, a, z } = withZone(), ui = g.hud.zones, L = g.hiLayout(), at: [number, number] = [(a.at[0] * L.lw) / W, (a.at[1] * L.lh) / H];
  click(g, ...at);
  openZones(g); main(g, "hide");
  assert.ok(g.world.zoning.hidden && !ui.showing);
  assert.equal(ui.selected, null);
  press(g, "Escape");
  click(g, ...at);
  assert.equal(ui.selected, null);
  openZones(g); main(g, "paint");
  assert.ok(ui.showing, "drawing mode shows them");
  press(g, "Escape");
  assert.ok(!ui.showing);
  main(g, "hide");
  assert.deepEqual(g.world.zoning.zones, [z]);
  press(g, "Escape");
  click(g, ...at);
  assert.equal(ui.selected, z.id);
});

test("the panel renames and types the zone, and typing never reaches the golem or the game", () => {
  const { g, a, z } = withZone(), ui = g.hud.zones, L = g.hiLayout();
  click(g, (a.at[0] * L.lw) / W, (a.at[1] * L.lh) / H);
  const P = ui.panelLayout(ui.panelRect()!);
  tap(g, P.rename);
  assert.ok(ui.typing);
  for (let i = 0; i < 12; i++) press(g, "Backspace");
  const x = g.pl.x, y = g.pl.y, speed = g.speed;
  // w a s d walk, p pauses, e uses, k saves, 3 picks a speed, space slams: here they are letters
  g.keyDown("d"); step(g, 20); g.keyUp("d");
  type(g, " wasp 3ek");
  assert.deepEqual([g.pl.x, g.pl.y, g.speed], [x, y, speed]);
  assert.equal(g.pl.task, null);
  assert.ok(g.screens.is("play"));
  press(g, "Enter");
  assert.ok(!ui.typing);
  assert.equal(z.name, "d wasp 3ek");
  // Esc gives a rename up
  tap(g, P.name); type(g, "zz"); press(g, "Escape");
  assert.equal(z.name, "d wasp 3ek");
  assert.equal(ui.selected, z.id);
  // a click elsewhere keeps it
  tap(g, P.name); type(g, "!"); click(g, L.lw * 0.8, L.lh * 0.3);
  assert.equal(z.name, "d wasp 3ek!");
  click(g, (a.at[0] * L.lw) / W, (a.at[1] * L.lh) / H);
  // the type drop-down: None, then the labels
  tap(g, P.type);
  const d = ui.dropRect()!;
  assert.ok(d.y >= 0 && d.y + d.h <= L.lh);
  click(g, d.x + 10, d.y + 1 + 13 * 2.5);
  assert.equal(z.type, "Farm");
  assert.equal(ui.dropRect(), null);
  assert.equal(ui.selected, z.id);
});

test("configure zones: the list searches and sorts, and only the picked row has the delete button", () => {
  const { g, z } = withZone(), ui = g.hud.zones;
  // a second, larger zone of another name and type, put straight into the world
  g.world.zoning.zones.push({ id: 90, name: "Zone 10", type: "Room", area: "surface", color: 1, cells: new Set([1, 2, 3, 4, 5]) });
  g.world.zoning.zones.push({ id: 91, name: "Zone 9", type: "Farm", area: "surface", color: 2, cells: new Set([9, 10, 11]) });
  const order = () => ui.listed().map((q) => q.name);
  assert.deepEqual(order(), ["Zone 1", "Zone 9", "Zone 10"], "names in number order");
  openZones(g); main(g, "list");
  const L = ui.listLayout(body(g));
  for (const [i, want] of [[1, ["Zone 9", "Zone 10", "Zone 1"]], [2, ["Zone 10", "Zone 9", "Zone 1"]], [3, ["Zone 9", "Zone 10", "Zone 1"]]] as const) {
    tap(g, L.sort);
    const d = ui.dropRect()!;
    click(g, d.x + 10, d.y + 1 + 13 * (i + 0.5));
    assert.equal(ui.sort, ZONE_SORTS[i].value);
    assert.deepEqual(order(), want, ui.sort);
  }
  tap(g, L.search); type(g, "room");
  assert.deepEqual(order(), ["Zone 10"], "by type");
  for (let i = 0; i < 4; i++) press(g, "Backspace");
  type(g, "ne 9");
  assert.deepEqual(order(), ["Zone 9"], "by name");
  press(g, "Escape");
  assert.ok(!ui.typing && ui.page === "list");
  const row = { x: L.list.x + 1, y: L.list.y + 1, w: L.list.w - 2, h: 13 };
  // where the button will be does nothing but pick the row while the row is not picked
  const del = ui.rowLayout(row, "Zone 9").del;
  tap(g, del);
  assert.equal(ui.selected, 91);
  assert.equal(g.world.zoning.zones.length, 3);
  tap(g, del);
  assert.deepEqual(g.world.zoning.zones.map((q) => q.id), [z.id, 90]);
  assert.equal(ui.selected, null);
  // Esc: back to the zone menu, then closed
  press(g, "Escape");
  assert.equal(ui.page, "main");
  assert.equal(ui.search, "");
  press(g, "Escape");
  assert.equal(g.hud.rail.current, null);
});

test("configure types: add by Enter or the button, remove any label from its row", () => {
  const g = host(), ui = g.hud.zones;
  openZones(g); main(g, "types");
  const L = ui.typesLayout(body(g));
  tap(g, L.field); type(g, "Barracks"); press(g, "Enter");
  assert.deepEqual(g.world.zoning.types, ["Storage", "Farm", "Room", "Barracks"]);
  tap(g, L.field); type(g, "Pens"); tap(g, L.add);
  assert.deepEqual(g.world.zoning.types, ["Storage", "Farm", "Room", "Barracks", "Pens"]);
  // pick "Storage", the first row, and press the button that appears by its name
  click(g, L.list.x + L.list.w - 20, L.list.y + 7);
  assert.equal(ui.typeRow, "Storage");
  click(g, L.list.x + 6 + textWidth2("Storage") + 9, L.list.y + 7);
  assert.deepEqual(g.world.zoning.types, ["Farm", "Room", "Barracks", "Pens"]);
});

test("a new session starts with nothing in hand; zones travel with the save", () => {
  const { g, z } = withZone(), ui = g.hud.zones;
  ui.select(z.id); openZones(g); main(g, "paint");
  g.resume(createWorld(62));
  assert.ok(!ui.painting && ui.selected === null && ui.page === "main");
  assert.equal(g.world.zoning.zones.length, 0);
});
