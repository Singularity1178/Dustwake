// Golem vision (docs/sim/vision.md): the shape of what it sees, who may look through it, what things and people are marked
// with, what the golem knows of somebody, and what the card under the pointer says. The overlay's own timing is in
// tests/vision.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { FONT_GLYPHS } from "../src/game/font";
import { ALLIES } from "../src/game/content/npcs";
import { FLAGS } from "../src/game/content/flags";
import { HW } from "../src/game/content/halls";
import { PROP_NAMES } from "../src/game/content/propNames";
import { PROPS } from "../src/game/content/props";
import { T, TS, WALL_RISE } from "../src/game/content/tiles";
import { maxHpOf } from "../src/game/content/durability";
import { markOf, propTraits, visionTargets } from "../src/game/sim/analysis";
import { orderBlueprint } from "../src/game/sim/commands";
import { knownAbout, learnFact, spokenTo } from "../src/game/sim/knowledge";
import { regardOf } from "../src/game/sim/regard";
import { HP_PER_BLOW, structureAt } from "../src/game/sim/structure";
import { peaceFlag } from "../src/game/sim/tribes";
import { learnAllPlans } from "../src/game/sim/debug";
import { deserialize, serialize } from "../src/game/world/save";
import { actorById, createWorld, currentArea, getArea, player, setFlag, type Actor, type World } from "../src/game/world/world";
import { SightShape } from "../src/game/view/sightShape";
import { actorCard, propCard, wallCard, type Card } from "../src/game/view/visionCard";
import { ZOOM_DEFAULT, ZOOM_STEPS } from "../src/game/view/zoom";
import { GUARDIAN, events, frame, frames, guardianIt, newWorld, talkThrough } from "./helpers";
import { stage } from "./support/stage";

const NONE = { ix: 0, iy: 0, use: false };
const WORKER = "npc.worker.artificery";
const labels = (c: Card) => c.rows.map((r) => r.label);
const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
function host(w: World) {
  const g = new Game(canvas(), canvas());
  g.resume(w);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
  tick(5);
  return { g, tick, press: (k: string) => { g.keyDown(k); tick(); g.keyUp(k); } };
}

// ------------------------------------------------------------------ the shape of what it sees
/** A floor from a picture: `#` wall, `D` a shut door, `O` an open one, `W` a window, `.` floor. */
function plan(rows: string[]) {
  const w = rows[0].length, h = rows.length, of: Record<string, number> = { "#": T.WALL, D: T.DOOR, O: T.DOORWAY, W: T.WINDOW, ".": T.FLOOR };
  return { w, h, grid: Uint8Array.from(rows.join(""), (c) => of[c]), tvar: new Uint8Array(w * h), layoutRevision: 0 };
}
const mid = (t: number) => t * TS + 8;

test("the sight stops at what is in the way: it takes in the wall itself, and nothing behind it", () => {
  const g = plan(["...........", "...........", "...#####...", "...........", "...........", "...........", "...........", "..........."]), s = new SightShape();
  s.trace(g, mid(5), mid(5), 96);
  assert.ok(s.sees(mid(5), mid(3)), "the floor before the wall");
  assert.ok(s.sees(mid(5), mid(2)) && s.sees(mid(5), 2 * TS + 1), "the face of it, to its far edge");
  assert.ok(s.sees(mid(5), 2 * TS - WALL_RISE + 1), "and its top, which stands over the ground behind");
  assert.ok(!s.sees(mid(5), 2 * TS - WALL_RISE - 2) && !s.sees(mid(5), mid(0)), "not what is behind it");
  assert.ok(s.sees(mid(0) + 8, mid(4)) && s.sees(mid(5), mid(7)), "and the open ground all round");
  assert.ok(!s.sees(mid(5) + 97, mid(5)), "as far as the golem's light goes and no further");
});

test("in a room it is the room: square in its corners, out through an open door, and shut in by a closed one", () => {
  const rows = ["#########", "#########", "##.....##", "##.....##", "##.....##", "#########", "#########", "........."], s = new SightShape();
  s.trace(plan(rows), mid(4), mid(3), 200);
  for (let y = 0; y < 8 * TS; y += 3) for (let x = 0; x < 9 * TS; x += 3) {
    const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
    if (tx < 1 || tx > 7 || ty < 1 || ty > 5) assert.ok(!s.sees(x, y), `${tx},${ty} is in the mass of the stone, or beyond it`);
  }
  for (const [tx, ty] of [[2, 2], [6, 2], [2, 4], [6, 4], [4, 1], [4, 5], [1, 3], [7, 3]]) assert.ok(s.sees(mid(tx), mid(ty)), `${tx},${ty}`);
  const door = (c: string) => { const r = rows.slice(); r[5] = `####${c}####`; r[6] = "####.####"; s.trace(plan(r), mid(4), mid(3), 200); return s.sees(mid(4), mid(7)); };
  assert.ok(door("O"), "out through the doorway");
  assert.ok(!door("D"), "not through the door");
  assert.ok(door("W"), "a window is clear");
});

test("along the front of a house it has one straight edge, windows or no windows", () => {
  const s = new SightShape();
  const reach = (front: string) => { s.trace(plan([".".repeat(13), ".".repeat(13), front, ".".repeat(13), ".".repeat(13)]), mid(6), mid(3), 90); return Array.from({ length: 60 }, (_, i) => s.sees(mid(6) - 60 + i * 2, 2 * TS + 8)); };
  assert.ok(reach("#############").every(Boolean));
  assert.ok(reach("##W###W###W##").every(Boolean));
});

test("it is worked out again when the golem moves or the ground changes, and not otherwise", () => {
  const g = plan([".......", ".......", "...D...", ".......", "......."]), s = new SightShape();
  s.trace(g, mid(3), mid(4), 76);
  assert.ok(!s.sees(mid(3), mid(0)));
  g.grid[2 * 7 + 3] = T.DOORWAY;
  s.trace(g, mid(3), mid(4), 76);
  assert.ok(!s.sees(mid(3), mid(0)), "nothing said it had changed");
  g.layoutRevision++;
  s.trace(g, mid(3), mid(4), 76);
  assert.ok(s.sees(mid(3), mid(0)));
});

// ------------------------------------------------------------------ the eye, and the view
test("golem vision takes the eye the guardian mends: until then Z does nothing but say so", () => {
  const w = newWorld(), pl = player(w);
  frame(w, { ...NONE, toggleScan: true });
  assert.equal(pl.mode, "normal");
  assert.ok(events(w).some((e) => e.t === "scanRefused" && e.actor === pl.id));
  setFlag(w, FLAGS.golemEye);
  frame(w, { ...NONE, toggleScan: true });
  assert.equal(pl.mode, "scan");
  frame(w, { ...NONE, toggleScan: true });
  assert.equal(pl.mode, "normal");
  // a save from when nobody needed the eye
  const old = createWorld(3); player(old).mode = "scan";
  const back = deserialize(serialize(old));
  frame(back);
  assert.equal(player(back).mode, "normal");
});

test("the guardian's mending is what gives it: nothing else about the view changes", () => {
  const w = newWorld(), pl = player(w);
  const it = guardianIt(w);
  pl.x = it.x; pl.y = it.y + 14;
  talkThrough(w, it);
  assert.ok(w.flags.has(FLAGS.golemEye));
  frame(w, { ...NONE, toggleScan: true });
  assert.equal(pl.mode, "scan");
});

test("the view zooms from the very start, in and out", () => {
  const { g, tick } = host(newWorld());
  assert.equal(g.zoom, ZOOM_DEFAULT);
  for (let i = 0; i < 8; i++) { g.wheel(100); tick(40); }
  assert.equal(g.zoom, Math.max(...ZOOM_STEPS), "all the way out");
  for (let i = 0; i < 8; i++) { g.wheel(-100); tick(40); }
  assert.equal(g.zoom, Math.min(...ZOOM_STEPS), "and all the way in");
});

// ------------------------------------------------------------------ marks
test("a thing is marked with all it is: a screen, a plan, a remark, or several of them", () => {
  const w = newWorld(), a = currentArea(w), of = (kind: string, more = {}) => { const p = a.addProp(kind, 80, 80, more), t = propTraits(p); a.removeProp(p.id); return t; };
  assert.deepEqual(of("workbench"), ["menu", "plan"], "a bench to work at and to read");
  assert.deepEqual(of("workbench", { item: "wood" }), ["menu", "plan", "use"]);
  assert.deepEqual(of("toolboard"), ["lore"], "only something to be said about it");
  assert.deepEqual(of("goblin_stakes"), ["plan", "lore"], "a plan to read, and something to be said");
  assert.deepEqual(of("storage_chest"), ["menu", "plan"]);
  assert.deepEqual(of("barrel"), [], "nothing at all");
  for (const t of visionTargets(w, a)) assert.ok(t.regard || t.traits.length, `${t.id} is marked as something`);
  assert.ok(!visionTargets(w, a).some((t) => t.kind === "prop:stonewall" || t.kind === "prop:woodwall"), "walls are not marked");
});

test("how somebody stands towards the golem: the guardian a friend even asleep, the worker once it is woken, goblins foes until there is peace", () => {
  const w = newWorld();
  const guardian = actorById(w, GUARDIAN)!, worker = actorById(w, WORKER)!;
  assert.deepEqual(Object.keys(ALLIES).filter((k) => ALLIES[k] === "always"), ["guardian"]);
  assert.equal(regardOf(w, guardian), "friendly");
  assert.equal(regardOf(w, worker), "neutral");
  worker.powerCore = "ruby_core";
  assert.equal(regardOf(w, worker), "friendly");
  getArea(w, "surface");
  const goblin = w.actors.find((a) => a.person?.archetype.startsWith("goblin"))!, wolf = w.actors.find((a) => a.definition === "wolf")!;
  assert.equal(regardOf(w, goblin), "hostile");
  w.flags.add(peaceFlag("mudear"));
  for (const a of w.actors.filter((b) => b.person?.zone === "camp_mudear")) assert.equal(regardOf(w, a), "neutral", a.id);
  const bones = w.actors.find((a) => a.skeleton)!;
  assert.equal(regardOf(w, bones), "hostile");
  assert.equal(markOf({ traits: [], regard: regardOf(w, wolf), creature: true }), "creature");
  assert.equal(markOf({ traits: [], regard: regardOf(w, bones), creature: true }), "hostile");
  const t = stage(), a = t.add("resident", 20, 0, "left");
  assert.equal(regardOf(t.w, a), "neutral");
});

// ------------------------------------------------------------------ what it knows of somebody
test("a stranger is ??? and no more; a word with them gives their name; what else is found out is added, in order", () => {
  const t = stage(), a = t.add("resident", 20, 0, "left"), b = t.add("resident", 40, 0, "left");
  assert.deepEqual(knownAbout(t.w, a), []);
  assert.deepEqual([actorCard(t.w, a).title, labels(actorCard(t.w, a))], ["???", []]);
  // somebody else talking to them tells the golem nothing
  spokenTo(t.w, b, a);
  assert.equal(actorCard(t.w, a).title, "???");
  spokenTo(t.w, t.pl, a);
  const c = actorCard(t.w, a);
  assert.equal(c.title.toUpperCase(), a.person!.name.toUpperCase()); assert.deepEqual(labels(c), []);
  assert.equal(actorCard(t.w, b).title, "???", "and their neighbour is still a stranger");
  learnFact(t.w, a.id, "health"); learnFact(t.w, a.id, "race");
  assert.deepEqual(labels(actorCard(t.w, a)), ["Race", "Health"]);
  assert.equal(actorCard(t.w, a).rows[0].value, "Human");
  // nobody has any mana yet, nor an opinion that can be told: knowing of them shows nothing, for now
  learnFact(t.w, a.id, "mana"); learnFact(t.w, a.id, "opinion");
  assert.deepEqual(labels(actorCard(t.w, a)), ["Race", "Health"]);
  // known without a name, it is still ??? over what is known
  learnFact(t.w, b.id, "health");
  assert.deepEqual([actorCard(t.w, b).title, labels(actorCard(t.w, b))], ["???", ["Health"]]);
  // it is kept
  assert.deepEqual(actorCard(deserialize(serialize(t.w)), a).title, c.title);
});

test("creatures have their names from the start; a worker golem's are known once it is woken; the guardian's once it has spoken", () => {
  const w = newWorld(), name = (a: Actor) => actorCard(w, a).title;
  getArea(w, "surface");
  assert.equal(name(w.actors.find((a) => a.definition === "wolf")!), "Wolf");
  assert.equal(name(w.actors.find((a) => a.skeleton)!), "Skeleton");
  const worker = actorById(w, WORKER)!;
  assert.equal(name(worker), "???");
  worker.powerCore = "ruby_core";
  assert.notEqual(name(worker), "???"); assert.deepEqual(labels(actorCard(w, worker)).slice(0, 2), ["Race", "Health"]);
  const guardian = actorById(w, GUARDIAN)!;
  assert.equal(name(guardian), "???");
  spokenTo(w, player(w), guardian);
  assert.equal(name(guardian), "Treasury Guardian");
  assert.deepEqual(labels(actorCard(w, player(w))), ["Race", "Health", "Mana"], "itself it knows");
});

// ------------------------------------------------------------------ the card
test("the card of a thing says what there is to say, and nothing that does not apply", () => {
  const w = newWorld(), a = currentArea(w);
  frames(w, 3);
  const first = (kind: string) => a.props.find((p) => p.kind === kind)!, card = (kind: string) => propCard(w, a, first(kind));
  // mana: what it makes, uses or stores, whichever it does
  assert.deepEqual(labels(card("collector")).filter((l) => /mana/.test(l)), ["Creates mana"]);
  assert.deepEqual(labels(card("manacrystal")).filter((l) => /mana/.test(l)), ["Stores mana"]);
  assert.deepEqual(labels(card("manacharger")).filter((l) => /mana/.test(l)), ["Uses mana", "Stores mana"]);
  assert.deepEqual(labels(card("runesite")), ["Uses mana"]);
  // broken only when it is, and read or not only where there is something to read
  const bench = first("workbench");
  a.setWear(bench.id, 0);
  assert.deepEqual(labels(propCard(w, a, bench)), ["Not analyzed", "Health"]);
  a.setWear(bench.id, maxHpOf("workbench") * 0.9);
  assert.deepEqual(labels(propCard(w, a, bench)), ["Not analyzed", "Health", "Broken"]);
  learnAllPlans(w);
  assert.equal(labels(propCard(w, a, bench))[0], "Analyzed");
  assert.ok(!labels(card("toolboard")).some((l) => /nalyzed|mana|Broken/.test(l)));
});

test("a wall has no mark, and a card with its name and its health: one that was built, the halls' own, and rock", () => {
  const w = newWorld(), a = currentArea(w);
  learnAllPlans(w);
  let tried = 0;
  for (let ty = 1; ty < a.h - 1; ty++) for (let tx = 1; tx < a.w - 1; tx++) {
    const s = structureAt(a, tx, ty);
    if (a.tile(tx, ty) === T.FLOOR) { assert.equal(s, null); continue; }
    assert.ok(s && s.name && (s.hp || s.state), `${tx},${ty}`);
    if (s.hp) { assert.ok(s.hp[0] <= s.hp[1] && s.hp[1] > 0); tried++; }
  }
  assert.ok(tried > 50);
  // one built in play: its own hit points, as they go down
  const pl = player(w), at = [Math.floor(pl.x / TS) + 2, Math.floor(pl.y / TS)];
  const r = orderBlueprint(w, pl, "wall_rough", at[0], at[1]);
  assert.ok(r.ok, "a plan for a wall");
  if (r.ok) assert.match(propCard(w, a, r.prop).title, /\(blueprint\)$/);
  const p = a.addProp("stonewall", 40 * TS + 8, 40 * TS + 14, { recipe: "wall_rough" }), c = () => wallCard(a, p.x, p.y - 4);
  if (a.wallAt(40, 40)) {
    assert.deepEqual(c()!.rows[0].of, [maxHpOf("stonewall"), maxHpOf("stonewall")]);
    a.setWear(p.id, 60);
    assert.deepEqual(c()!.rows[0].of, [maxHpOf("stonewall") - 60, maxHpOf("stonewall")]);
  }
  assert.equal(HP_PER_BLOW, 8); assert.ok(HW.ROUGH);
});

test("every name there is for a prop is a real prop's, and can be written", () => {
  for (const [kind, name] of Object.entries(PROP_NAMES)) {
    assert.ok(PROPS[kind], `${kind} is a prop`);
    assert.ok([...name].every((c) => FONT_GLYPHS.has(c)), name);
  }
});

test("pointing at things says nothing at all outside golem vision; in it, only what is in sight has a card", () => {
  const w = newWorld(), pl = player(w), a = currentArea(w), bench = a.prop("workbench@13.5,37")!;
  setFlag(w, FLAGS.golemEye);
  pl.x = bench.x; pl.y = bench.y + 24;
  const { g, tick, press } = host(w);
  g.render(); // (what has been drawn has been seen: discovery fog)
  assert.equal(g.hud.cardAt(bench.x, bench.y - 6), null, "the old hover names are gone");
  press("z"); tick(40);
  assert.equal(g.hud.cardAt(bench.x, bench.y - 6)?.id, bench.id);
  const far = a.prop("chest@54,4")!;
  assert.equal(g.hud.cardAt(far.x, far.y - 4), null, "through any number of walls");
  press("z"); tick(40);
  assert.equal(g.hud.cardAt(bench.x, bench.y - 6), null);
});
