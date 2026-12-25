// The golem menu (screens/pack.ts): its tabs, the pack's one cell size, the golem's core socket, the quest log
// and the HUD being put away behind it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { newWorld, frame } from "./helpers";
import { screenHost, assertTextFits } from "./support/screenHost";
import { player, createWorld } from "../src/game/world/world";
import { serialize } from "../src/game/world/save";
import { addItems } from "../src/game/sim/inventory";
import { PackUi, packLayout } from "../src/game/screens/pack";
import { QUESTS, askText, payText } from "../src/game/content/quests";
import { finishQuest, takeQuest } from "../src/game/sim/quests";
import { ITEMS } from "../src/game/content/items";
import { FONT_GLYPHS } from "../src/game/font";
import { Game } from "../src/game/game";

const open = () => {
  const w = newWorld(); frame(w);
  const sh = screenHost(w), ui = new PackUi(sh.host);
  ui.open("view");
  return { w, pl: player(w), sh, ui };
};

test("the pack's cells are one size at every capacity: eight to a row", () => {
  const [a, b, c] = [8, 16, 48].map(packLayout);
  for (const L of [a, b, c]) assert.deepEqual([L.cols, L.cell, L.pitch, L.gx, L.gy], [c.cols, c.cell, c.pitch, c.gx, c.gy]);
  assert.deepEqual([a.rows, b.rows, c.rows], [1, 2, 6]);
});

test("R steps through the tabs that open, and passes over SKILLS", () => {
  const { sh, ui } = open();
  const seen = [ui.tab];
  for (let i = 0; i < 3; i++) { sh.press("r"); seen.push(ui.tab); }
  assert.deepEqual(seen, ["gear", "core", "quests", "gear"]);
});

test("CORE: the golem's own core is reached from the absorb slot, and nothing takes it out", () => {
  const { w, sh, ui } = open();
  sh.press("r"); sh.press("a"); assert.ok(ui.feed);
  sh.press("a"); assert.ok(ui.heart && !ui.feed);
  const before = JSON.stringify(serialize(w));
  for (const k of ["e", "q", "enter"]) sh.press(k);
  assert.equal(JSON.stringify(serialize(w)), before);
  assert.ok(sh.draw().some((x) => x.text === "YELLOW CORE"));
  assertTextFits("golem core", sh.draw());
  sh.press("d"); assert.ok(ui.feed && !ui.heart);
});

test("QUESTS: only what the golem has taken on; filter, sort, and an ABANDON that does nothing yet, without touching the world", () => {
  const { w, pl, sh, ui } = open();
  sh.press("r"); sh.press("r");
  const q = ui.quests, ids = () => q.list().map((r) => r.def.id);
  assert.deepEqual(ids(), [], "a new golem has none: nothing is made up"); assert.equal(q.current(), undefined);
  assert.ok(sh.draw().map((x) => x.text).join(" ").includes("GUILD HALL"), "and it is told where to look");
  assertTextFits("no quests", sh.draw());
  for (const id of ["town_wall", "firewood", "hearth"]) takeQuest(w, pl, `q.${id}`, id);
  assert.deepEqual(ids(), ["town_wall", "firewood", "hearth"]);
  addItems(w, pl, "wood", 20);
  assert.equal(q.status(w.quests[1]), "ready"); assert.equal(ids()[0], "firewood", "what can be handed in comes first");
  assert.ok(finishQuest(w, pl, "q.firewood")); assert.equal(q.status(w.quests[1]), "done"); assert.equal(ids()[2], "firewood", "and what is done last");
  sh.press("d"); assert.equal(q.filter, "active"); assert.deepEqual(ids(), ["town_wall", "hearth"]);
  const before = JSON.stringify(serialize(w));
  q.abandon(); for (const k of ["e", "enter"]) sh.press(k);
  assert.ok(sh.draw().some((x) => x.text === "ABANDON"), "the button is there");
  assert.deepEqual(ids(), ["town_wall", "hearth"], "and gives nothing up");
  sh.press("d"); assert.equal(q.filter, "done"); assert.deepEqual(ids(), ["firewood"]);
  assert.ok(!sh.draw().some((x) => x.text === "ABANDON"), "nothing to abandon in one that is done");
  sh.press("d"); assert.equal(q.filter, "all");
  sh.press("f"); assert.equal(q.sort, "name");
  const names = q.list().map((r) => r.def.name); assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  assert.equal(JSON.stringify(serialize(w)), before);
  // progress sort follows what is carried
  addItems(w, pl, "stone", 5); sh.press("f"); assert.equal(q.sort, "progress");
  assert.deepEqual(ids(), ["firewood", "hearth", "town_wall"]);
  ui.reset(); assert.deepEqual([q.filter, q.sort, q.selected], ["all", "status", ""]);
});

test("every quest fits its pages, and its text is in the font", () => {
  const { w, pl, sh, ui } = open();
  sh.press("r"); sh.press("r");
  for (const q of QUESTS) {
    for (const s of [q.name, q.client, q.desc, askText(q), payText(q.reward)]) for (const ch of s) assert.ok(FONT_GLYPHS.has(ch), `${q.id}: ${ch}`);
    for (const x of q.reward.items ?? []) assert.ok(ITEMS[x.item], `${q.id}: ${x.item}`);
    takeQuest(w, pl, `q.${q.id}`, q.id); ui.quests.selected = `q.${q.id}`;
    const b = sh.draw();
    assertTextFits(q.id, b);
    assert.ok(!b.some((x) => x.shown.endsWith("...")), `${q.id}: nothing is cut off`);
  }
});

test("the golem menu puts the HUD away at the Large UI size only; the other menus keep it", () => {
  const canvas = () => (globalThis as any).document.createElement("canvas");
  const g = new Game(canvas(), canvas());
  g.resume(createWorld(61)); g.render();
  const press = (k: string) => { g.keyDown(k); g.update(1 / 60); g.render(); g.keyUp(k); };
  press("i"); assert.ok(g.hudPutAway()); assert.ok(g.menuOverPlay(), "the world still runs behind it");
  press("i"); assert.ok(!g.hudPutAway());
  for (const size of ["normal", "compact"]) {
    g.settings.set("uiScale", size);
    press("i"); assert.ok(g.screens.is("inv") && !g.hudPutAway(), size); press("i");
  }
  g.settings.set("uiScale", "large");
  press("Escape"); assert.ok(g.menuOverPlay() && !g.hudPutAway());
});
