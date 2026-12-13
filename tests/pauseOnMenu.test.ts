// Pause on menu (Settings > Game), and the HUD behind the pack, a station and the Esc menu: the world runs behind them
// unless the setting is on; behind a station or the Esc menu the persistent HUD (health and energy, the hour, the speed
// bar, the rail) stays in view but out of reach (at the Large UI size the golem menu puts it away: tests/golemMenu.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { createWorld } from "../src/game/world/world";
import { Gui, noInput, noKeys } from "../src/game/ui/gui";
import { Settings } from "../src/game/ui/settings";
import { makeCanvas } from "../src/game/util";
import { GAME_SPEEDS } from "../src/game/core/clock";

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
function host() {
  const g = new Game(canvas(), canvas());
  g.resume(createWorld(61));
  g.render();
  return g;
}
const step = (g: Game, n = 1) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.render(); } };
const press = (g: Game, k: string) => { g.keyDown(k); step(g); g.keyUp(k); };

test("Pause on menu is a Game setting, off by default", () => {
  assert.equal(new Settings(null).bool("pauseOnMenu"), false);
  const g = host();
  assert.equal(g.settings.bool("pauseOnMenu"), false);
});

test("the pack: the world runs behind it, and waits with Pause on menu on", () => {
  const g = host(), w = g.world;
  press(g, "i");
  assert.ok(g.screens.is("inv"));
  let t = w.time;
  step(g, 10);
  assert.ok(w.time > t, "off: the clock goes on under the pack");
  g.settings.set("pauseOnMenu", true);
  t = w.time;
  step(g, 10);
  assert.equal(w.time, t, "on: the world waits");
  press(g, "i");
  assert.ok(g.screens.is("play"));
});

test("a paused game stays paused under a menu", () => {
  const g = host(), w = g.world;
  g.setSpeed(0);
  press(g, "i");
  const t = w.time;
  step(g, 10);
  assert.equal(w.time, t);
});

test("the pack and the Esc menu count as menus over play", () => {
  const g = host();
  assert.equal(g.menuOverPlay(), false);
  press(g, "i"); assert.equal(g.menuOverPlay(), true); press(g, "i");
  press(g, "Escape"); assert.equal(g.menuOverPlay(), true); press(g, "Escape");
  assert.equal(g.menuOverPlay(), false);
});

/** The middle of the speed bar's button for `speed`, in base px (App.tsx reports the pointer in these). */
function speedButton(g: Game, speed: (typeof GAME_SPEEDS)[number]) {
  const L = g.hiLayout(), i = GAME_SPEEDS.indexOf(speed), pw = 5 * 21 + 5, x0 = L.lw - 3 - pw, y0 = L.lh - 21;
  return { x: ((x0 + 3 + i * 21 + 9.5) * 320) / L.lw, y: ((y0 + 3 + 6) * 180) / L.lh };
}
function click(g: Game, p: { x: number; y: number }) {
  g.pointerMove(p.x, p.y); step(g);
  g.pointerDown(0, p.x, p.y); step(g);
  g.pointerUp(0, p.x, p.y); step(g);
}

test("the speed bar answers the mouse on the play screen, and not behind the Esc menu", () => {
  const g = host();
  const fast = GAME_SPEEDS[GAME_SPEEDS.length - 1], p = speedButton(g, fast);
  press(g, "Escape");
  assert.ok(g.screens.is("system"));
  click(g, p);
  assert.equal(g.speed, 1, "a click on the speed bar does nothing under the Esc menu");
  press(g, "Escape");
  assert.ok(g.screens.is("play"));
  click(g, p);
  assert.equal(g.speed, fast, "(the same click on the play screen sets the speed)");
});

test("Gui.inert: no pointer, no keys, nothing joins the focus order", () => {
  const gui = new Gui(), ctx = makeCanvas(640, 360).ctx;
  const run = (inert: boolean) => {
    gui.begin(ctx, 640, 360, { ...noInput(), mx: 20, my: 20, down: true, pressed: true, released: true, keys: { ...noKeys(), activate: true }, dt: 1 / 60 });
    let clicked = false;
    gui.inert(inert, () => { clicked = gui.button("x", { x: 10, y: 10, w: 40, h: 20 }, "x"); });
    const over = gui.over;
    gui.end();
    return { clicked, over };
  };
  assert.equal(run(false).clicked, true, "live: the click lands");
  assert.deepEqual(run(true), { clicked: false, over: false }, "inert: it does not, and the pointer is not the UI's");
  assert.equal(gui.focus, null);
});
