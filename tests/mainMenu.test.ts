// The main menu (screens/mainMenu.ts), the loading screen before it (screens/loading.ts), and the way back to it from a
// game (Game.quitToMenu, the pause menu's Game tab).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { kingdomSteps } from "../src/game/kingdom";
import { answerTutorial, newWorld, pickNewGame } from "./helpers";

const DT = 1 / 60;
const canvas = () => (g0 as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
const step = (g: Game, n = 1) => { for (let i = 0; i < n; i++) { g.update(DT); g.render(); } };
const press = (g: Game, key: string) => { g.keyDown(key); step(g); g.keyUp(key); };
const until = (g: Game, id: string, max = 2000) => { for (let i = 0; i < max && !g.screens.is(id); i++) step(g); assert.ok(g.screens.is(id), `reached ${id}`); };
/** A game being played, with one save of it. */
function played() {
  const g = new Game(canvas(), canvas());
  g.resume(newWorld()); step(g);
  assert.ok(g.saveGame("quick"));
  return g;
}

test("starting up: the loading screen makes the land, waits for the saves, and ends at the main menu", async () => {
  const g = new Game(canvas(), canvas());
  let open = () => {};
  g.boot(new Promise<void>((r) => { open = r; }));
  assert.ok(g.screens.is("loading"));
  g.update(DT);
  assert.equal(g.loadingUi.progress, 0, "nothing starts before the screen has been drawn");
  let p = 0;
  for (let i = 0; i < 60; i++) { step(g); assert.ok(g.loadingUi.progress >= p, "never goes back"); p = g.loadingUi.progress; }
  assert.ok(p > 0);
  for (let i = 0; i < 20000 && g.loadingUi.progress < 0.9; i++) step(g);
  assert.ok(g.screens.is("loading"), "the saves are still being opened");
  open(); await Promise.resolve(); await Promise.resolve();
  until(g, "title");
  assert.ok(kingdomSteps().next().done, "the land is made, and kept");
});

test("a store that never opens does not keep the player from the menu", () => {
  const g = new Game(canvas(), canvas());
  g.boot(new Promise(() => {}));
  until(g, "title", 20000);
});

test("with no saves: New game is picked, and Continue and Load game cannot be", () => {
  const g = new Game(canvas(), canvas());
  step(g, 20);
  assert.equal(g.mainMenu.sel, "new");
  press(g, "s"); assert.equal(g.mainMenu.sel, "settings", "past Load game");
  press(g, "s"); assert.equal(g.mainMenu.sel, "new", "round, past Continue");
  press(g, "l"); assert.ok(g.screens.is("title"));
  g.mainMenu.choose("continue"); g.mainMenu.choose("load");
  assert.ok(g.screens.is("title"));
});

test("Continue opens the newest save, behind the loading screen", () => {
  const g = played(), x = g.pl.x;
  assert.ok(g.quitToMenu(false));
  step(g, 20);
  assert.equal(g.mainMenu.sel, "continue");
  assert.equal(g.mainMenu.story?.meta.slot, "quick");
  press(g, "e");
  assert.ok(g.screens.is("loading"));
  until(g, "play", 20000);
  assert.equal(g.pl.x, x);
});

test("a save that will not open comes back to the menu and says so", () => {
  const g = played();
  g.quitToMenu(false);
  g.openSave("slot2"); // empty
  until(g, "title", 20000);
  assert.match((g.mainMenu as unknown as { notice: string }).notice, /could not be opened/);
});

test("Load game and Settings open over the menu, without a world running behind, and close back to it", () => {
  const g = played();
  g.quitToMenu(false); step(g, 20);
  for (const [id, tab] of [["load", 1], ["settings", 2]] as const) {
    g.mainMenu.choose(id); step(g, 5);
    assert.ok(g.screens.is("system"));
    assert.equal(g.systemMenu.tab, tab);
    assert.ok(!g.menuOverPlay());
    const t = g.world.time;
    step(g, 30);
    assert.equal(g.world.time, t, "nothing is being played");
    press(g, "Escape");
    assert.ok(g.screens.is("title"));
    step(g, 20);
  }
});

test("leaving a game: saved first if asked, and a new game after it is a new one", () => {
  const g = played(), old = g.world;
  old.day = 5;
  g.setSpeed(4);
  assert.ok(g.quitToMenu(true));
  assert.ok(g.screens.is("title") && !g.screens.has("play"));
  assert.equal(g.mainMenu.story?.meta.slot, "auto", "Continue goes on with the game just left");
  assert.notEqual(g.world, old);
  assert.equal(g.speed, 1);
  step(g, 20);
  pickNewGame(g); answerTutorial(g);
  assert.ok(g.world.day < 5);
  step(g, 90);
  press(g, "Escape");
  assert.ok(g.screens.is("play"));
});

test("a game that will not save is not left", () => {
  const g = played(), w = g.world;
  g.store.autosave = () => { throw new Error("full"); };
  assert.equal(g.quitToMenu(true), false);
  assert.equal(g.world, w);
  assert.ok(g.screens.has("play"));
});
