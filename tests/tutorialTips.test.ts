// The tutorial's tips (ui/tutorial.ts), the question a new game opens with (screens/tutorialPrompt.ts), and that
// neither ever holds the player up. (tests/tutorial.test.ts plays the dungeon's critical path itself.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { FLAGS } from "../src/game/content/flags";
import { ITEMS, ITEM_IDS } from "../src/game/content/items";
import { ACTIONS, DEFAULT_KEYS, keyLabel } from "../src/game/ui/settings";
import { TIPS, TIP_MIN, Tutorial, tipFlag, tipParts, type TipPlace } from "../src/game/ui/tutorial";
import { layoutTip } from "../src/game/ui/tipBox";
import { fitsLabel } from "../src/game/ui/text";
import { addItems, removeItems } from "../src/game/sim/inventory";
import { findTarget } from "../src/game/sim/interact";
import { currentArea, hasFlag, player, setFlag, type SimEvent, type World } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import { answerTutorial, pickNewGame, find, giveEnergy, newWorld, standAt } from "./helpers";

const DT = 1 / 60;
const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
const tick = (g: Game, n = 1) => { for (let i = 0; i < n; i++) g.update(DT); };
const press = (g: Game, key: string) => { g.keyDown(key); tick(g); g.keyUp(key); };

/** A tutorial over a fresh world with no creatures in it (unless `foes`), its golem out of reach of everything. */
function session(foes = false) {
  const w = newWorld();
  setFlag(w, FLAGS.tutorialOn);
  if (!foes) w.actors = w.actors.filter((a) => !a.slime && !a.skeleton && !a.animal);
  return over(w);
}
function over(w: World) {
  const t = new Tutorial(), pl = player(w);
  let ended = false;
  return {
    w, t, pl,
    get ended() { return ended; },
    /** The tip up after `s` seconds of looking at `place`. */
    see(s: number, place: TipPlace | null = "play") {
      for (let i = 0; i < Math.round(s / DT); i++) ended = t.update(DT, { world: w, place, target: findTarget(currentArea(w), pl), sprintToggles: false }) || ended;
      return t.tip?.id ?? null;
    },
    /** These are over and done with. */
    skip(...ids: string[]) { for (const id of ids) setFlag(w, tipFlag(id)); },
    note(e: Partial<SimEvent>) { t.note(w, { actor: w.playerId, ...e } as SimEvent); },
    at(x: number, y: number) { pl.x = x; pl.y = y; },
  };
}
const tipOf = (g: Game): string | null => g.tutorial.tip?.id ?? null;
type Session = ReturnType<typeof session>;
const past = (s: Session, id: string) => hasFlag(s.w, tipFlag(id));

test("a new game asks first: yes, no, and Esc back to the main menu", () => {
  const yes = new Game(canvas(), canvas());
  pickNewGame(yes);
  assert.ok(yes.screens.is("tutorialPrompt"), "before the opening");
  press(yes, "e");
  assert.ok(yes.screens.is("tutorialPrompt"), "a key mashed on the menu is not an answer");
  yes.render();
  answerTutorial(yes);
  assert.ok(Tutorial.on(yes.world));

  const no = new Game(canvas(), canvas());
  pickNewGame(no);
  answerTutorial(no, false);
  assert.ok(!hasFlag(no.world, FLAGS.tutorialOn));
  tick(no, 60); press(no, "Escape");
  assert.ok(no.screens.is("play"));
  tick(no, 180);
  assert.equal(no.tutorial.tip, null, "no tips");

  const back = new Game(canvas(), canvas());
  pickNewGame(back); tick(back, 20); press(back, "Escape");
  assert.ok(back.screens.is("title"));
  pickNewGame(back); assert.ok(back.screens.is("tutorialPrompt"));
});

test("through the host: nothing in the opening, then how to move, and it goes once the player has walked", () => {
  const g = new Game(canvas(), canvas());
  pickNewGame(g); answerTutorial(g);
  tick(g, 60);
  assert.equal(tipOf(g), null, "silent in the cutscene");
  press(g, "Escape");
  tick(g, 120);
  assert.equal(tipOf(g), "move");
  g.render();
  const x0 = g.pl.x;
  g.keyDown("d"); tick(g, 60);
  assert.ok(g.pl.x > x0 + 10, "the golem walks under the tip");
  g.keyUp("d");
  tick(g, 60 * 6);
  assert.notEqual(tipOf(g), "move");
});

test("the first item: interact at its arrow, then the pack, then what the inventory is", () => {
  const s = session();
  assert.equal(s.see(1), "move");
  standAt(s.w, find(s.w, (i) => i.propId === "workbench@13.5,37"));
  assert.equal(s.see(1), "interact", "more urgent: it takes the place at once");
  assert.equal(s.see(60), "interact", "it stays while the arrow does");
  s.pl.task = { target: findTarget(currentArea(s.w), s.pl) } as never;
  s.see(DT); s.pl.task = null;
  addItems(s.w, s.pl, "chisel", 1);
  assert.equal(s.see(1), "pack");
  assert.equal(s.see(1, "gear"), "inventory");
  assert.ok(past(s, "pack"), "opening it is all that was asked");
  s.see(1, "gear");
  assert.notEqual(s.see(1), "pack");
  assert.notEqual(s.see(1, "gear"), "inventory", "said once");
});

test("F to clean is said once, when there is nothing else to say, and never to somebody who has done it", () => {
  const s = session();
  s.at(s.pl.x, s.pl.y); s.skip("interact");
  const walk = (px: number) => { for (let i = 0; i < px / 2; i++) { s.pl.x += i % 20 < 10 ? 2 : -2; s.see(DT); } };
  walk(60); s.see(8);
  assert.ok(past(s, "move"));
  assert.notEqual(s.see(1), "tend", "not at once");
  walk(340);
  s.skip("crack", "door", "circle");
  assert.equal(s.see(1), "tend");
  const text = TIPS.find((t) => t.id === "tend")!.text as string;
  assert.deepEqual(tipParts(text, keyOfDefault).filter((p) => p.key).map((p) => p.text), ["F"]);
  s.see(9);
  assert.ok(past(s, "tend")); assert.notEqual(s.see(5), "tend");
  const done = session();
  done.skip("interact", "move");
  done.note({ t: "messCleaned", kind: "grit", cls: "ruin", x: 0, y: 0 } as never);
  done.see(DT);
  assert.ok(past(done, "tend"));
});
const keyOfDefault = (a: string) => keyLabel(DEFAULT_KEYS[a as keyof typeof DEFAULT_KEYS][0]);

test("a foe near by: LMB, until a blow lands", () => {
  const s = session(true), foe = s.w.actors.find((a) => a.skeleton && a.area === "dungeon")!;
  s.at(foe.x + 20, foe.y);
  assert.equal(s.see(1), "attack");
  s.note({ t: "skeletonHit", dead: false } as never);
  s.see(4);
  assert.ok(past(s, "attack"));
  assert.notEqual(s.t.tip?.id, "attack");
  // someone else's blow teaches the player nothing
  const o = session(true);
  o.note({ t: "skeletonHit", dead: false, actor: "npc.guardian" } as never);
  o.see(DT);
  assert.ok(!past(o, "attack"));
});

test("energy: a magical item to absorb, the Core tab, the bar, then sprinting", () => {
  const s = session();
  s.skip("move", "interact", "pack", "inventory");
  addItems(s.w, s.pl, "slime_gel", 1);
  assert.equal(s.see(1), "absorb");
  assert.match(s.t.tip!.text, /slime gel/);
  assert.equal(s.see(1, "gear"), "coreTab");
  assert.equal(s.see(1, "core"), "feed");
  giveEnergy(s.pl, 0);
  s.pl.energy!.burn = { item: "slime_gel", t: 1 } as never;
  removeItems(s.pl, "slime_gel", 1);
  assert.equal(s.see(3, "core"), "absorbing");
  assert.equal(s.see(1), "energy");
  s.pl.energy!.mana = 20;
  assert.equal(s.see(12), "sprint");
  s.pl.sprinting = true;
  s.see(4);
  assert.ok(past(s, "sprint"));
});

test("whatever can be absorbed is named from its own row, so a new drop needs no new tip", () => {
  for (const id of ITEM_IDS.filter((i) => ITEMS[i].mana)) {
    const s = session();
    s.skip("move", "interact", "pack");
    addItems(s.w, s.pl, id, 1);
    s.see(1);
    assert.ok(s.t.tip!.text.includes(ITEMS[id].name.toLowerCase()), id);
  }
});

test("the crack, the iron arm, the locked door and the key", () => {
  const s = session(), done = ["move", "interact", "pack"];
  s.skip(...done);
  standAt(s.w, find(s.w, (i) => i.kind === "cracked"));
  assert.equal(s.see(1), "crack");
  setFlag(s.w, FLAGS.golemArm);
  assert.equal(s.see(4), "smash", "the same wall, with the arm");
  s.note({ t: "wallBroken" } as never);
  s.see(DT);
  assert.ok(past(s, "smash") && past(s, "arm") && past(s, "crack"));

  const d = session();
  d.skip(...done);
  standAt(d.w, find(d.w, (i) => i.kind === "door"));
  assert.equal(d.see(1), "door");
  addItems(d.w, d.pl, "key", 1);
  assert.equal(d.see(4), "key");
  d.note({ t: "doorUnlocked" } as never);
  d.see(4);
  assert.ok(past(d, "key") && d.t.tip?.id !== "key");
});

test("the circle, one part at a time, to the way out: what it is short of is for the golem to find out, and no tip says it", () => {
  const s = session(), area = currentArea(s.w), c = area.ritualPos;
  s.skip("move", "interact", "pack");
  s.at(c.x, c.y + 60);
  assert.equal(s.see(1), "circle");
  addItems(s.w, s.pl, "chisel", 1); addItems(s.w, s.pl, "schematic", 1); addItems(s.w, s.pl, "core", 1);
  setFlag(s.w, FLAGS.knowSchematic);
  assert.equal(s.see(4), "carve");
  area.updateRitual({ carved: true });
  assert.equal(s.see(4), "power");
  area.updateRitual({ core: true }); removeItems(s.pl, "core", 1);
  assert.notEqual(s.see(4), "power");
  area.updateRitual({ active: true });
  assert.equal(s.see(4), "leave");
  assert.equal(s.see(120), "leave", "for as long as it takes");
  for (const t of TIPS) if (typeof t.text === "string") assert.doesNotMatch(t.text, /mana\b|collector/i, t.id);
});

test("a mechanic the player already uses is never explained; one that is ignored is let go", () => {
  const s = session();
  s.at(s.pl.x, s.pl.y);
  for (let i = 0; i < 60; i++) { s.pl.x += 1; s.see(DT, "play"); }
  s.see(TIP_MIN + 4);
  assert.ok(past(s, "move"));

  const p = session();
  p.skip("move", "interact");
  p.see(1, "gear"); // the pack was opened before anything was in it
  addItems(p.w, p.pl, "chisel", 1);
  assert.notEqual(p.see(1), "pack");

  const i = session();
  i.skip("move", "interact");
  addItems(i.w, i.pl, "chisel", 1);
  assert.equal(i.see(1), "pack");
  assert.equal(i.see(20), null, "ignored: it goes, and nothing waits on it");
});

test("a tip stays long enough to read, unless something more urgent comes up", () => {
  const s = session();
  s.skip("move", "pack");
  const it = find(s.w, (i) => i.propId === "workbench@13.5,37"), home = { x: s.pl.x, y: s.pl.y };
  standAt(s.w, it);
  assert.equal(s.see(0.5), "interact");
  s.at(home.x, home.y);
  assert.equal(s.see(0.5), "interact", "held though the arrow has gone");
  assert.equal(s.see(TIP_MIN), null);
});

test("the tutorial only watches: the world it runs over is the world without it", () => {
  const a = session(true), b = newWorld();
  a.see(5); a.see(2, "gear"); a.see(2, "core"); a.see(1, null);
  for (const f of [...a.w.flags]) if (f === FLAGS.tutorialOn || f.startsWith(FLAGS.tutorialTip)) a.w.flags.delete(f);
  assert.deepEqual(serialize(a.w), serialize(b));
});

test("a save resumes it where it was; a save from before it has no tips", () => {
  const s = session();
  s.skip("move", "interact", "pack");
  addItems(s.w, s.pl, "chisel", 1);
  const r = over(deserialize(serialize(s.w)));
  assert.equal(r.see(1), null, "what was finished with stays so");
  addItems(r.w, r.pl, "key", 1);
  assert.equal(r.see(1), "key", "and the rest still comes");
  const old = over(newWorld());
  assert.equal(old.see(5), null);
  assert.equal(old.ended, false);
});

test("leaving through the rune ends it, says so once, and leaves nothing of it in the save", () => {
  const g = new Game(canvas(), canvas()), w = newWorld();
  setFlag(w, FLAGS.tutorialOn);
  g.resume(w);
  tick(g, 120);
  assert.ok(g.tutorial.tip);
  let notes = 0;
  const push = g.notes.push.bind(g.notes);
  g.notes.push = ((...a: Parameters<typeof push>) => { if (a[0] === "Tutorial complete") notes++; return push(...a); }) as typeof g.notes.push;
  setFlag(w, FLAGS.tutorialDone);
  tick(g, 120);
  assert.equal(notes, 1);
  assert.equal(g.tutorial.tip, null);
  assert.deepEqual([...w.flags].filter((f) => f === FLAGS.tutorialOn || f.startsWith(FLAGS.tutorialTip)), []);
});

test("every tip: its own id, words the interface can write, real keys, and a panel that fits", () => {
  assert.equal(new Set(TIPS.map((t) => t.id)).size, TIPS.length);
  const actions = new Set<string>([...ACTIONS.map((a) => a.id), "move"]);
  const variants = (t: (typeof TIPS)[number]) => {
    if (typeof t.text === "string") return [t.text];
    const s = session(), f = t.text;
    const say = (sprintToggles: boolean) => f({ world: s.w, pl: s.pl, sprintToggles } as never);
    const bare = [say(true), say(false)];
    addItems(s.w, s.pl, "schematic", 1);
    return [...bare, say(false)];
  };
  const longest = ITEM_IDS.filter((i) => ITEMS[i].mana).map((i) => ITEMS[i].name).sort((a, b) => b.length - a.length)[0];
  const tall: string[] = [];
  for (const t of TIPS) for (const raw of variants(t)) {
    const parts = tipParts(raw.replace("{magic}", longest.toLowerCase()), (a) => {
      assert.ok(actions.has(a), `${t.id}: {${a}}`);
      return a === "move" ? "W/A/S/D" : keyLabel(DEFAULT_KEYS[a][0]);
    });
    assert.ok(!parts.some((p) => /[{}[\]]/.test(p.text)), `${t.id}: a brace left over`);
    for (const p of parts) assert.ok(fitsLabel(p.text), `${t.id}: "${p.text}"`);
    const maxW = t.where === "play" ? 156 : 152, L = layoutTip(parts, maxW);
    assert.ok(L.w <= maxW, `${t.id} is ${L.w} wide`);
    // (in play a third line would reach down over whatever is just above the golem)
    if (L.lines.length > (t.where === "play" ? 2 : 3)) tall.push(`${t.id}: ${raw}`);
  }
  assert.deepEqual(tall, [], "too many lines");
});

test("a tip names the keys the player has set", () => {
  const g = new Game(canvas(), canvas());
  const keys = (text: string) => (g as unknown as { tipLayout(t: string, w: number): { lines: { part: { key: boolean; text: string } }[][] } })
    .tipLayout(text, 156).lines.flat().filter((x) => x.part.key).map((x) => x.part.text);
  assert.deepEqual(keys("{move} {interact} {pack}"), ["W/A/S/D", "E", "Tab"]);
  g.settings.bind("interact", "f"); g.settings.bind("up", "t");
  assert.deepEqual(keys("{move} {interact}"), ["T/A/S/D", "F"]);
});
