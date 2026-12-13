// The management rail on the left of the play screen (view/menuRail.ts), through the real Game: where it sits at every
// UI scale, how it slides out and opens its windows with the mouse, and that it leaves the clock, the speed bar, the
// keyboard and the world alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game, W, H } from "../src/game/game";
import { createWorld } from "../src/game/world/world";
import { MENUS, ICON_SIZE, type MenuId } from "../src/game/ui/menus";
import { RAIL, HUD_LEFT } from "../src/game/view/menuRail";
import { MONO } from "../src/game/ui/monologue";
import { UI_SCALE_IDS } from "../src/game/ui/scale";
import { textWidth2, fitsFont2 } from "../src/game/ui/font2";
import type { Rect } from "../src/game/ui/gui";

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
function host(scale = "large") {
  const g = new Game(canvas(), canvas());
  g.settings.set("uiScale", scale);
  g.resume(createWorld(61));
  step(g);
  return g;
}
const step = (g: Game, n = 1) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.render(); } };
const press = (g: Game, k: string) => { g.keyDown(k); step(g); g.keyUp(k); };
/** A point in the hi layer's logical px, as the base px the host takes. */
const base = (g: Game, x: number, y: number): [number, number] => { const L = g.hiLayout(); return [(x * W) / L.lw, (y * H) / L.lh]; };
const mid = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];
const moveTo = (g: Game, x: number, y: number, frames = 1) => { g.pointerMove(...base(g, x, y)); step(g, frames); };
function click(g: Game, x: number, y: number, button = 0) {
  moveTo(g, x, y);
  g.pointerDown(button, ...base(g, x, y)); step(g);
  g.pointerUp(button, ...base(g, x, y)); step(g);
}
const buttonOf = (g: Game, id: MenuId) => g.hud.rail.buttons().find((b) => b.def.id === id)!.r;
const openMenu = (g: Game, id: MenuId) => { const r = buttonOf(g, id); click(g, r.x + 8, r.y + r.h / 2); };
const away = (g: Game, frames = 40) => { const L = g.hiLayout(); moveTo(g, L.lw * 0.7, L.lh * 0.5, frames); };
const meet = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("menu data: every icon is square pixel art, every label is drawable and fits its tab", () => {
  assert.equal(new Set(MENUS.map((m) => m.id)).size, MENUS.length);
  const g = host();
  for (const scale of UI_SCALE_IDS) {
    g.settings.set("uiScale", scale);
    const w = g.hud.rail.windowRect().w;
    for (const m of MENUS) {
      assert.equal(m.icon.length, ICON_SIZE, m.id);
      for (const row of m.icon) assert.match(row, new RegExp(`^[#+.]{${ICON_SIZE}}$`), m.id);
      assert.ok(fitsFont2(m.label) && textWidth2(m.label) <= RAIL.open - 21 - RAIL.pad * 2, `${m.label} fits the slid-out rail`);
      for (const t of m.tabs) assert.ok(textWidth2(t.label) <= Math.round((w - 8) / m.tabs.length) - 4, `${scale}: ${m.id} tab ${t.label}`);
    }
  }
});

test("layout: at every scale the rail and its window keep to the left, clear of the clock, the speed bar and the thoughts", () => {
  for (const scale of UI_SCALE_IDS) {
    const g = host(scale), L = g.hiLayout(), rail = g.hud.rail;
    // the speed bar (view/hudHi.ts) and the clock above it (game.ts renderClock, in UI px)
    const speed = { x: L.lw - 3 - 110, y: L.lh - 21, w: 110, h: 18 };
    const k = L.lw / L.uw, clock = { x: (L.uw - 38) * k, y: (L.uh - 27) * k, w: 36 * k, h: 11 * k };
    const thoughts = ((MONO.y + MONO.maxLines * MONO.pitch) * L.lh) / H;
    for (const slid of [0, 1]) {
      rail.k = slid;
      const r = rail.rect(), win = rail.windowRect();
      for (const [name, q] of [["rail", r], ["window", win]] as const) {
        assert.ok(q.x >= 0 && q.y >= 0 && q.y + q.h <= L.lh && q.x + q.w < L.lw / 2, `${scale}: the ${name} is on screen, on the left`);
        assert.ok(!meet(q, speed) && !meet(q, clock), `${scale}: the ${name} covers neither the speed bar nor the clock`);
        assert.ok(q.y >= thoughts, `${scale}: the ${name} starts below the golem's thoughts`);
      }
      for (const b of rail.buttons()) assert.ok(b.r.y >= r.y && b.r.y + b.r.h <= r.y + r.h, `${scale}: ${b.def.id} is inside the rail`);
    }
    rail.k = 0;
    assert.equal(rail.rect().w, RAIL.w);
    assert.ok(rail.windowRect().x >= rail.rect().x + rail.rect().w, "the window stands beside the resting rail");
    assert.ok(rail.windowRect().x + rail.windowRect().w <= L.lw / 2 - 12, `${scale}: mid screen, where the golem walks, stays in sight`);
  }
});

test("hover: narrow at rest, slides out under the pointer, and back after it leaves", () => {
  const g = host(), rail = g.hud.rail;
  away(g);
  assert.equal(rail.rect().w, RAIL.w);
  moveTo(g, ...mid(buttonOf(g, "zones")), 2);
  assert.equal(rail.rect().w, RAIL.w, "a pointer passing by does not open it");
  step(g, 30);
  assert.equal(rail.rect().w, RAIL.open);
  assert.equal(rail.current, null, "hovering opens no window");
  away(g);
  assert.equal(rail.rect().w, RAIL.w);
});

test("mouse: a click opens a window, another menu swaps it, the same one / the x / a right-click close it", () => {
  for (const scale of UI_SCALE_IDS) {
    const g = host(scale), rail = g.hud.rail;
    for (const m of MENUS) { openMenu(g, m.id); assert.equal(rail.current, m.id, `${scale}: ${m.id}`); }
    openMenu(g, "log");
    assert.equal(rail.current, null, "the same button closes it");
    openMenu(g, "work");
    away(g);
    assert.equal(rail.current, "work", "it stays while the pointer is elsewhere");
    const win = rail.windowRect();
    click(g, win.x + win.w - 10, win.y + 9);
    assert.equal(rail.current, null, "the x");
    openMenu(g, "build");
    click(g, ...mid(win), 2);
    assert.equal(rail.current, null, "right-click");
    assert.equal(g.hud.menu, null, "and no context menu comes up under it");
    // slid out, the whole of a row is the button, name and all
    away(g);
    const r = buttonOf(g, "factions");
    moveTo(g, r.x + 8, r.y + 8, 30);
    click(g, RAIL.open - 8, r.y + 8);
    assert.equal(rail.current, "factions");
  }
});

test("tabs: each window's categories switch, and each menu remembers its own", () => {
  const g = host(), rail = g.hud.rail;
  openMenu(g, "people");
  const win = rail.windowRect(), tab = (i: number) => click(g, win.x + 4 + ((win.w - 8) / 3) * (i + 0.5), win.y + 24);
  tab(2);
  assert.equal(rail.tab("people"), 2);
  openMenu(g, "work");
  assert.equal(rail.tab("work"), 0);
  // (the Work window is wider than the others: its tabs are read from its own place)
  const wide = rail.windowRect();
  click(g, wide.x + 4 + ((wide.w - 8) / 2) * 1.5, wide.y + 24);
  openMenu(g, "people");
  assert.equal(rail.tab("people"), 2);
  assert.equal(rail.tab("work"), 1);
});

test("Esc closes the window first, then opens the system menu; a new session starts with nothing open", () => {
  const g = host(), rail = g.hud.rail;
  openMenu(g, "research");
  press(g, "Escape");
  assert.equal(rail.current, null);
  assert.ok(g.screens.is("play"));
  press(g, "Escape");
  assert.ok(g.screens.is("system"));
  press(g, "Escape");
  openMenu(g, "research");
  g.resume(createWorld(62));
  assert.equal(rail.current, null);
});

test("the golem keeps its keys and the world its clicks: walking goes on, nothing takes the focus, speed is untouched", () => {
  const g = host(), rail = g.hud.rail;
  openMenu(g, "relations");
  const x = g.pl.x, t = g.world.time;
  g.keyDown("a"); step(g, 20); g.keyUp("a");
  assert.notEqual(g.pl.x, x, "walks with a window open");
  assert.ok(g.world.time > t, "the world runs on");
  for (const k of ["w", "s", "e", "enter", " ", "q", "r", "arrowup", "arrowdown"]) { press(g, k); step(g); }
  assert.equal(g.gui.focus, null);
  assert.equal(rail.current, "relations");
  assert.equal(g.speed, 1);
  // over the interface a click is not the world's, and the wheel does not zoom
  moveTo(g, ...mid(rail.windowRect()));
  assert.ok(g.gui.pointerOver && g.gui.wantsWheel);
  g.pointerDown(0, ...base(g, ...mid(rail.windowRect())));
  assert.ok(!g.pressed.has("click"));
  g.pointerUp(0, ...base(g, ...mid(rail.windowRect()))); step(g);
  // the speed keys still work
  press(g, "3");
  assert.equal(g.speed, 2);
});

test("sharing the left side: the inspector and a window put each other away; a selection waits behind the window", () => {
  const g = host(), rail = g.hud.rail, L = g.hiLayout();
  const other = g.world.actors.find((a) => a.id !== g.world.playerId && a.area === g.area.id)!;
  assert.ok(other, "someone else is in the first area");
  g.hud.selection = [other.id];
  // a point on the one-row selection panel, below where a window ends
  const onPanel: [number, number] = [HUD_LEFT + 40, L.lh - 40];
  assert.ok(onPanel[1] > rail.windowRect().y + rail.windowRect().h);
  moveTo(g, ...onPanel, 2);
  assert.ok(g.gui.pointerOver, "the selection panel stands right of the rail");
  openMenu(g, "build");
  moveTo(g, ...onPanel, 2);
  assert.ok(!g.gui.pointerOver, "hidden while the window is up");
  assert.deepEqual(g.hud.selection, [other.id], "and kept");
  const hud = g.hud as unknown as { showInspect(w: { kind: "actor"; id: string }): void };
  hud.showInspect({ kind: "actor", id: other.id });
  assert.equal(rail.current, null, "inspecting closes the window");
  openMenu(g, "build");
  assert.equal(g.hud.inspect, null, "and a window closes the inspector");
});

test("selection panel: movement keys leave its list alone, with no row picked yet", () => {
  const g = host();
  const other = g.world.actors.find((a) => a.id !== g.world.playerId && a.area === g.area.id)!;
  g.hud.selection = [other.id];
  away(g, 2);
  for (const k of ["w", "s", "arrowup", "arrowdown"]) {
    press(g, k);
    step(g, 3); // the crash came a couple of frames after the press
    assert.equal(g.gui.focus, null, `${k} did not focus the list`);
  }
  assert.deepEqual(g.hud.selection, [other.id]);
});

test("fade: a window dims the world behind it like the pack and the stations do, and only while it is up", () => {
  const g = host();
  type Rec = { fillStyle: string; fillRect(x: number, y: number, w: number, h: number): void };
  const ctx = g.ctx as unknown as Rec;
  /** The whole-canvas fades (shade() in ui/text.ts) drawn on the UI canvas in one frame. */
  const fades = () => {
    const real = ctx.fillRect;
    let n = 0;
    ctx.fillRect = function (this: Rec, x, y, w, h) { if (this.fillStyle === "rgba(0,0,0,0.55)" && w >= W && h >= H) n++; return real.call(this, x, y, w, h); };
    try { step(g); } finally { delete (ctx as Partial<Rec>).fillRect; }
    return n;
  };
  away(g);
  assert.equal(fades(), 0, "the play screen alone is not faded");
  for (const m of MENUS) {
    openMenu(g, m.id);
    assert.equal(g.hud.rail.current, m.id);
    assert.equal(fades(), 1, `${m.id}: faded behind its window`);
    press(g, "escape");
    assert.equal(g.hud.rail.current, null);
    assert.equal(fades(), 0, `${m.id}: clear again once closed`);
  }
});
