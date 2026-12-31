// The management rail on the left of the play screen (view/menuRail.ts), through the real Game: where it sits at every
// UI scale, how it slides out and opens its windows with the mouse, how the windows are dragged about, and that it leaves
// the clock, the speed bar, the keyboard and the world alone (and in full light).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game, W, H } from "../src/game/game";
import { createWorld, setFlag } from "../src/game/world/world";
import { FLAGS } from "../src/game/content/flags";
import { HW } from "../src/game/content/halls";
import { inDungeon } from "../src/game/content/levels";
import { MENUS, ICON_SIZE, type MenuId } from "../src/game/ui/menus";
import { RAIL, HUD_LEFT } from "../src/game/view/menuRail";
import { MONO } from "../src/game/ui/monologue";
import { UI_SCALE_IDS } from "../src/game/ui/scale";
import { textWidth2, fitsFont2 } from "../src/game/ui/font2";
import type { Rect } from "../src/game/ui/gui";
import { textTap } from "../src/game/ui/text";
import { T, TS } from "../src/game/content/tiles";
import { learnAllPlans } from "../src/game/sim/debug";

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
    openMenu(g, "people");
    click(g, ...mid(rail.windowRect()), 2);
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
  openMenu(g, "people");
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

test("no fade: with a window up the world is as bright as without one, and runs on", () => {
  const g = host();
  type Rec = { fillStyle: string; fillRect(x: number, y: number, w: number, h: number): void };
  /** Anything drawn over the whole of the UI canvas or the hi layer in one frame. */
  const covers = () => {
    let n = 0;
    const L = g.hiLayout(), watch = [[g.ctx, L.uw, L.uh], [g.hctx, L.lw, L.lh], [g.fctx, W, H]] as unknown as [Rec, number, number][];
    for (const [ctx, cw, ch] of watch) { const real = ctx.fillRect; ctx.fillRect = function (this: Rec, x, y, w, h) { if (w >= cw && h >= ch) n++; return real.call(this, x, y, w, h); }; }
    try { step(g); } finally { for (const [ctx] of watch) delete (ctx as Partial<Rec>).fillRect; }
    return n;
  };
  away(g);
  const plain = covers();
  for (const m of MENUS) {
    openMenu(g, m.id);
    assert.equal(g.hud.rail.current, m.id);
    const t = g.world.time;
    assert.equal(covers(), plain, `${m.id}: nothing is laid over the world`);
    assert.ok(g.world.time > t);
    press(g, "escape");
    assert.equal(g.hud.rail.current, null);
  }
});

// ------------------------------------------------------------------ moving the windows
/** Take the open window by a point of it and carry it by (dx, dy) logical px, `at` a few steps. */
function drag(g: Game, from: [number, number], dx: number, dy: number, steps = 4) {
  moveTo(g, ...from);
  g.pointerDown(0, ...base(g, ...from)); step(g);
  for (let i = 1; i <= steps; i++) moveTo(g, from[0] + (dx * i) / steps, from[1] + (dy * i) / steps);
  g.pointerUp(0, ...base(g, from[0] + dx, from[1] + dy)); step(g, 2);
}
const onBar = (g: Game): [number, number] => { const t = g.hud.rail.titleRect(); return [t.x + t.w * 0.5, t.y + t.h / 2]; };

test("moving: every window is dragged by its title bar, at every scale, and keeps to the screen and off the rail", () => {
  for (const scale of UI_SCALE_IDS) {
    const g = host(scale), rail = g.hud.rail, L = g.hiLayout();
    for (const m of MENUS) {
      openMenu(g, m.id);
      const was = rail.windowRect();
      drag(g, onBar(g), 40, -30);
      const now = rail.windowRect();
      // (as far as there is room for it: the wide Work window hardly has any at Large)
      const x = Math.min(was.x + 40, L.lw - was.w - 2), y = was.y - 30;
      assert.ok(Math.abs(now.x - x) <= 1 && Math.abs(now.y - y) <= 1, `${scale} ${m.id}: went with the pointer (${now.x},${now.y} for ${x},${y})`);
      assert.deepEqual([now.w, now.h], [was.w, was.h]);
      for (const [dx, dy] of [[-900, -900], [900, 900]]) {
        drag(g, onBar(g), dx, dy);
        const r = rail.windowRect();
        assert.ok(r.x >= HUD_LEFT && r.y >= 0 && r.x + r.w <= L.lw && r.y + r.h <= L.lh, `${scale} ${m.id}: stays on the screen`);
      }
      assert.ok(!rail.moving && g.screens.is("play") && rail.current === m.id);
      press(g, "escape");
    }
  }
});

test("moving: only the title bar is a handle; the close button on it still closes; the golem and the world take none of it", () => {
  const g = host(), rail = g.hud.rail;
  openMenu(g, "people");
  const was = rail.windowRect(), hp = g.pl.punch, x = g.pl.x;
  drag(g, [was.x + was.w / 2, was.y + was.h - 20], 40, 20);
  assert.deepEqual(rail.windowRect(), was, "not by its body");
  g.keyDown("a");
  drag(g, onBar(g), 60, 10);
  g.keyUp("a");
  assert.notEqual(g.pl.x, x, "the golem walks on while the window is carried");
  assert.equal(g.pl.punch, hp, "and never punches at it");
  assert.equal(rail.windowRect().x, was.x + 60);
  const r = rail.windowRect();
  drag(g, [r.x + r.w - 10, r.y + 9], 30, 0);
  assert.equal(rail.windowRect().x, was.x + 60, "a press on the x is not a grip");
  click(g, r.x + r.w - 10, r.y + 9);
  assert.equal(rail.current, null);
});

test("moving: each window stays where it was put, through closing, another session and another UI scale", () => {
  const saved = g0.localStorage, kept = new Map<string, string>();
  g0.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
  try {
    const g = host();
    openMenu(g, "log"); drag(g, onBar(g), 120, 30);
    const log = g.hud.rail.windowRect();
    openMenu(g, "zones");
    assert.equal(g.hud.rail.windowRect().x, HUD_LEFT, "another window has its own place");
    openMenu(g, "log");
    assert.deepEqual(g.hud.rail.windowRect(), log);
    g.resume(createWorld(63)); step(g);
    openMenu(g, "log");
    assert.deepEqual(g.hud.rail.windowRect(), log, "a new game leaves the windows alone");
    const again = host();
    openMenu(again, "log");
    assert.deepEqual(again.hud.rail.windowRect(), log, "and so does another visit");
    // at another scale the screen has more room: it keeps its place on it
    again.settings.set("uiScale", "compact"); step(again);
    const L = again.hiLayout(), r = again.hud.rail.windowRect();
    assert.ok(Math.abs(r.x / L.lw - log.x / 480) < 0.01 && r.x + r.w <= L.lw && r.y + r.h <= L.lh);
    // what cannot be a place is ignored
    kept.set("dustwake.windows", JSON.stringify({ log: { x: "far", y: 3, lw: 480, lh: 270 }, nonsense: 1 }));
    const odd = host();
    openMenu(odd, "log");
    assert.equal(odd.hud.rail.windowRect().x, HUD_LEFT);
  } finally { g0.localStorage = saved; }
});

test("a window over the speed bar takes its clicks; a notice is never hidden under a window", () => {
  const g = host(), rail = g.hud.rail, L = g.hiLayout();
  openMenu(g, "people");
  drag(g, onBar(g), 900, 900);
  const r = rail.windowRect();
  // the 8x button, under the window now
  const eight: [number, number] = [L.lw - 3 - 12, L.lh - 12];
  assert.ok(eight[0] > r.x && eight[1] > r.y && eight[0] < r.x + r.w && eight[1] < r.y + r.h);
  click(g, ...eight);
  assert.equal(g.speed, 1);
  // a notice is written at the foot of the screen, mid way across: with a window there it moves over
  const at = () => {
    let x0 = Infinity, x1 = -Infinity;
    textTap.fn = (t) => { if (t.text.toUpperCase() === "THE BLUEPRINT IS GONE") { x0 = Math.min(x0, t.x0); x1 = Math.max(x1, t.x1); } };
    g.say("THE BLUEPRINT IS GONE"); step(g);
    textTap.fn = null;
    return [(x0 * L.lw) / L.uw, (x1 * L.lw) / L.uw];
  };
  const clear = ([x0, x1]: number[], w: Rect) => x1 <= w.x || x0 >= w.x + w.w;
  for (const [dx, dy] of [[0, 0], [-90, 0], [-160, 0]]) {
    drag(g, onBar(g), dx, dy);
    const w = rail.windowRect(), t = at();
    assert.ok(t[0] >= 0 && t[1] <= L.lw && clear(t, w), `window ${w.x}..${w.x + w.w}, notice ${t.map(Math.round)}`);
  }
  rail.close();
  const [x0, x1] = at();
  assert.ok(Math.abs((x0 + x1) / 2 - L.lw / 2) < 2, "and back mid screen without one");
});

test("building with the mouse: a run of wall is dragged out in a line, Shift makes it a room, and R turns what is in hand", () => {
  const g = host(), a = g.area, pl = g.pl;
  learnAllPlans(g.world);
  // open ground right of the golem, clear of the window
  const X = Math.floor(pl.x / TS) + 2, Y = Math.floor(pl.y / TS) - 2;
  for (let y = Y - 2; y <= Y + 7; y++) for (let x = X - 4; x <= X + 8; x++) a.setTile(x, y, T.FLOOR);
  for (const p of [...a.props]) if (Math.abs(p.x - X * TS) < 200 && Math.abs(p.y - Y * TS) < 160) a.removeProp(p.id);
  g.hud.rail.open("build"); step(g, 30);
  const at = (tx: number, ty: number): [number, number] => { const c = g.renderer.lastView; return [((tx * TS + 8 - c.x) * W) / g.vw, ((ty * TS + 8 - c.y) * H) / g.vh]; };
  const drag = (from: [number, number], to: [number, number]) => { g.pointerMove(...at(...from)); step(g, 2); g.pointerDown(0, ...at(...from)); step(g); g.pointerMove(...at(...to)); step(g); };
  const plans = () => a.props.filter((p) => p.kind === "blueprint" || p.kind === "blueprint_wall");
  const tiles = () => plans().map((p) => `${Math.floor(p.x / TS) - X},${Math.floor((p.y - 1) / TS) - Y}`).sort();
  g.hud.build.pick("wall_rough"); step(g);
  // off the line a little: it keeps to the way it has gone further
  drag([X, Y], [X + 4, Y + 1]);
  assert.equal(plans().length, 0, "nothing is set down while it is held"); assert.equal(g.hud.build.stretch().length, 5);
  g.pointerUp(0, ...at(X + 4, Y + 1)); step(g, 2);
  assert.deepEqual(tiles(), ["0,0", "1,0", "2,0", "3,0", "4,0"]);
  // a room: its four walls, joined to what is planned already
  g.keyDown("shift");
  drag([X, Y], [X + 4, Y + 3]);
  g.pointerUp(0, ...at(X + 4, Y + 3)); step(g, 2); g.keyUp("shift");
  assert.equal(plans().length, 14); assert.ok(!tiles().includes("2,1"), "with nothing in the middle");
  // Esc takes back a run half dragged out, and keeps the plan in hand
  drag([X + 6, Y], [X + 6, Y + 4]);
  press(g, "escape");
  g.pointerUp(0, ...at(X + 6, Y + 4)); step(g, 2);
  assert.equal(plans().length, 14); assert.equal(g.hud.build.tool?.kind, "place");
  // R turns a chair, a quarter at a time, and it goes down that way
  g.hud.build.pick("chair"); g.pointerMove(...at(X + 6, Y)); step(g, 2);
  press(g, "r"); press(g, "r");
  g.pointerDown(0, ...at(X + 6, Y)); step(g); g.pointerUp(0, ...at(X + 6, Y)); step(g);
  assert.equal(plans().find((p) => p.recipe === "chair")!.dir, "n");
  // on a wall it goes round the sides that will take it
  a.setTile(X + 7, Y + 4, T.WALL); a.setTile(X + 8, Y + 4, T.WALL); step(g);
  g.hud.build.pick("wall_torch"); g.pointerMove(...at(X + 7, Y + 4)); step(g, 2);
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) { seen.push(g.hud.build.wayAt({ tx: X + 7, ty: Y + 4 })); press(g, "r"); }
  assert.deepEqual([...new Set(seen)].sort(), ["n", "s", "w"], "never the side the next wall is on");
});

test("Remove, held down along the halls' own walls, marks each of them; a click on one lets it be", () => {
  const g = host(), a = g.area, pl = g.pl;
  setFlag(g.world, FLAGS.tutorialDone);
  g.hud.rail.open("build"); step(g, 30);
  // open ground right of the golem, clear of the window, and a stretch of the great hall's wall in it
  const X = Math.floor(pl.x / TS) + 2, Y = Math.floor(pl.y / TS) - 2;
  assert.ok(inDungeon(a.id, X, Y) && inDungeon(a.id, X + 8, Y + 7));
  for (let y = Y - 2; y <= Y + 7; y++) for (let x = X - 4; x <= X + 8; x++) a.setTile(x, y, T.FLOOR);
  for (const p of [...a.props]) if (Math.abs(p.x - X * TS) < 200 && Math.abs(p.y - Y * TS) < 160) a.removeProp(p.id);
  for (let x = X; x <= X + 4; x++) { a.style[(Y + 1) * a.w + x] = HW.COLONNADE; a.setTile(x, Y + 1, T.WALL); }
  const at = (tx: number, ty: number, dy = 8): [number, number] => { const c = g.renderer.lastView; return [((tx * TS + 8 - c.x) * W) / g.vw, ((ty * TS + dy - c.y) * H) / g.vh]; };
  const marks = () => a.marked().map((p) => Math.floor(p.x / TS) - X).sort();
  g.hud.build.toggleRemove(); step(g);
  g.pointerMove(...at(X, Y + 1)); step(g, 2);
  assert.deepEqual(g.hud.build.oldWall(), { tx: X, ty: Y + 1 });
  g.pointerDown(0, ...at(X, Y + 1)); step(g); g.pointerMove(...at(X + 3, Y + 1)); step(g); g.pointerUp(0, ...at(X + 3, Y + 1)); step(g);
  assert.deepEqual(marks(), [0, 1, 2, 3]);
  // the top of one, over the floor behind it, is the wall too
  g.pointerMove(...at(X + 4, Y, 12)); step(g, 2);
  assert.deepEqual(g.hud.build.oldWall(), { tx: X + 4, ty: Y + 1 });
  g.pointerMove(...at(X + 1, Y + 1)); step(g, 2);
  g.pointerDown(0, ...at(X + 1, Y + 1)); step(g); g.pointerUp(0, ...at(X + 1, Y + 1)); step(g);
  assert.deepEqual(marks(), [0, 2, 3]); assert.equal(a.wallAt(X + 1, Y + 1), undefined);
});
