// The golem menu (screens/pack.ts): its tabs, the pack's one cell size, the golem's core socket, the quest log
// (placeholder content) and the HUD being put away behind it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { newWorld, frame } from "./helpers";
import { screenHost, assertTextFits } from "./support/screenHost";
import { player, setFlag, createWorld } from "../src/game/world/world";
import { serialize } from "../src/game/world/save";
import { addItems } from "../src/game/sim/inventory";
import { PackUi, packLayout } from "../src/game/screens/pack";
import { QUESTS } from "../src/game/content/quests";
import { ITEMS } from "../src/game/content/items";
import { FLAGS } from "../src/game/content/flags";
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

test("QUESTS: filter, sort, accept and abandon, without touching the world", () => {
  const { w, pl, sh, ui } = open();
  sh.press("r"); sh.press("r");
  const q = ui.quests, before = JSON.stringify(serialize(w));
  assert.equal(q.list().length, QUESTS.length);
  // to the open ones, accept the chosen one: it leaves this filter and joins the active
  sh.press("d"); sh.press("d"); assert.equal(q.filter, "open");
  const first = q.current()!;
  sh.press("e");
  assert.equal(q.status(first), "active");
  assert.ok(!q.list().includes(first));
  sh.press("a"); assert.ok(q.list().includes(first));
  sh.press("f"); assert.equal(q.sort, "name");
  const names = q.list().map((x) => x.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  assert.equal(JSON.stringify(serialize(w)), before, "a placeholder: nothing is saved");
  // a flag finishes a quest, and a finished one can't be taken up again
  setFlag(w, FLAGS.golemArm);
  sh.press("d"); sh.press("d"); assert.equal(q.filter, "done");
  assert.equal(q.current()!.id, "second_arm");
  sh.press("e"); assert.equal(q.status(q.current()!), "done");
  // progress sort follows what is carried
  sh.press("d"); assert.equal(q.filter, "all");
  addItems(w, pl, "slime_gel", 5);
  sh.press("f"); assert.equal(q.sort, "progress");
  assert.ok(q.list().findIndex((x) => x.id === "gel") < q.list().findIndex((x) => x.id === "rats"));
  ui.reset(); assert.equal(q.filter, "all"); assert.equal(q.status(first), first.accepted ? "active" : "open");
});

test("every quest fits its pages, and its text is in the font", () => {
  const { sh, ui } = open();
  sh.press("r"); sh.press("r");
  for (const q of QUESTS) {
    for (const s of [q.name, q.giver, ...q.desc, ...q.needs.map((n) => n.text), ...q.rewards.map((r) => r.text)])
      for (const ch of s) assert.ok(FONT_GLYPHS.has(ch), `${q.id}: ${ch}`);
    for (const id of [...q.needs, ...q.rewards].flatMap((x) => (x.item ? [x.item] : []))) assert.ok(ITEMS[id], `${q.id}: ${id}`);
    ui.quests.selected = q.id;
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
