// Word of the golem going from one person to the next, seen and unseen (sim/word.ts, sim/renown.ts; docs/sim/word.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { REACT } from "../src/game/content/reactions";
import { advanceDay, advanceDayTo } from "../src/game/sim/daytime";
import { teleportTo } from "../src/game/sim/debug";
import { imprison } from "../src/game/sim/justice";
import { enableLod } from "../src/game/sim/lod";
import { learnWarrant, newWarrant, warrantOf } from "../src/game/sim/memory";
import { REACTORS } from "../src/game/sim/reactors";
import { awareness, circleOf, knows, settlementOf, shareWarrants, tell } from "../src/game/sim/renown";
import { stepWorld } from "../src/game/sim/step";
import { alongBeat } from "../src/game/sim/word";
import { deserialize, serialize } from "../src/game/world/save";
import { createWorld, getArea, player, type Actor, type World } from "../src/game/world/world";
import { zoneById } from "../src/game/world/zones";
import { OVER, townStart } from "./support/places";
import { stage, until, said } from "./support/stage";

const run = (w: World, s: number, done = () => false) => { for (let i = 0; i < s * 30 && !done(); i++) { stepWorld(w, 1 / 30); w.events.length = 0; } return done(); };
/** Westwake with everybody in it, by day, as the game runs it. */
function town(hour = 9) {
  const w = createWorld(7), s = townStart(w), pl = player(w);
  assert.ok(teleportTo(w, pl, OVER, s.x, s.y)); enableLod(w); advanceDayTo(w, hour); run(w, 3);
  const sentries = (gate: "e" | "w") => w.actors.filter((a) => settlementOf(a) === "westwake" && circleOf(a) === "watch" && !!a.life?.post && a.life.post.startsWith("watch.w.") === (gate === "w"));
  return { w, pl, sentries };
}
const away = (w: World, zone: string) => { const z = zoneById(getArea(w, OVER), zone)!; assert.ok(teleportTo(w, player(w), OVER, (z.x + z.w / 2) * 16, (z.y + z.h / 2) * 16)); };
const attack = (w: World, g: Actor) => REACTORS.get(g.kind)!.attack!(w, g, undefined, 2);
const wanting = (w: World, zone: string) => w.actors.filter((a) => settlementOf(a) === zone && !!warrantOf(w, a));

test("trouble at one gate: the other knows nothing of it until somebody has come and told them", () => {
  const { w, pl, sentries } = town(), east = sentries("e"), west = sentries("w");
  assert.equal(east.length, 2); assert.equal(west.length, 2);
  Object.assign(pl, { x: east[0].x + 15, y: east[0].y + 10 });
  for (const g of east) attack(w, g);
  run(w, 0.2);
  // and at once it is standing at the other
  Object.assign(pl, { x: west[0].x - 30, y: west[0].y + 10, vx: 0, vy: 0 });
  run(w, 25);
  assert.ok(west.every((g) => !warrantOf(w, g) && !g.life!.fight), "they have not heard");
  assert.ok(run(w, 300, () => west.some((g) => !!warrantOf(w, g) || !!g.life!.fight)), "and then they have");
});

test("having lost it they go and tell a comrade, who says so, and goes back to what they were at", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left"), o = t.add("watch", -500, 0, "left");
  attack(t.w, g); t.put(t.pl.x, t.pl.y - 4000);
  assert.ok(until(t, 90, () => g.reaction?.steps[0] === "brief"), "sets off");
  assert.ok(!warrantOf(t.w, o)); said(t.w);
  assert.ok(until(t, 30, () => !!warrantOf(t.w, o)), "told");
  assert.ok(Math.hypot(g.x - o.x, g.y - o.y) <= REACT.briefAt + 1, "to their face");
  assert.ok(said(t.w).some((e) => e.folk === g.id && e.to === o.id));
  assert.ok(until(t, 10, () => !g.reaction));
});

test("the golem gone to another town, the word goes round without it, follows it by road, and a load changes nothing", () => {
  const { w, pl, sentries } = town(), east = sentries("e"), west = sentries("w");
  Object.assign(pl, { x: east[0].x + 15, y: east[0].y + 10 });
  for (const g of east) attack(w, g);
  run(w, 0.2); away(w, "dale"); run(w, 25);
  assert.equal(west.filter((g) => warrantOf(w, g)).length, 0);
  assert.ok(run(w, 240, () => west.every((g) => !!warrantOf(w, g))), "the far gate");
  assert.equal(wanting(w, "dale").length, 0, "not Dale: nobody has been there since");
  const back = deserialize(serialize(w));
  assert.deepEqual(back.word, w.word); assert.deepEqual(wanting(back, "westwake").map((a) => a.id), wanting(w, "westwake").map((a) => a.id));
  for (let h = 0; h < 40 && !wanting(w, "dale").length; h++) { advanceDay(w, 1); run(w, 0.1); }
  assert.ok(wanting(w, "dale").length > 0, "a carter has told them");
  // served for where it was done, it is done with everywhere
  imprison(w, "westwake", 2);
  assert.deepEqual([wanting(w, "westwake").length, wanting(w, "dale").length, w.word.road.filter((c) => c.warrant).length], [0, 0, 0]);
});

test("a gate golem that has been told tells the sentries beside it, not the town", () => {
  const { w, pl, sentries } = town(), g = w.actors.find((a) => a.person?.post === "watch.golem.e")!;
  Object.assign(pl, { x: g.x + 20, y: g.y + 10 });
  tell(w, g, "voiceless"); run(w, 25);
  assert.ok(sentries("e").every((s) => knows(w, s, "voiceless")), "they are in call of each other");
  assert.ok(sentries("w").every((s) => !knows(w, s, "voiceless")), "nobody has been to the other gate");
  assert.ok(awareness(w, "westwake", "voiceless") < 0.4);
});

test("nobody who knows, nobody who hears: with no one to pass it on it goes nowhere, however long", () => {
  const t = stage(), a = t.add("watch", 60, 0, "left"), b = t.add("watch", -900, 0, "left");
  learnWarrant(t.w, a, newWarrant(t.w, "westwake", 2)); tell(t.w, a, "voiceless");
  advanceDay(t.w, 48); run(t.w, 1);
  assert.ok(!warrantOf(t.w, b) && !knows(t.w, b, "voiceless"));
  shareWarrants(t.w, b, a); assert.equal(warrantOf(t.w, b)?.level, 2);
});

test("a beat walked out of sight goes there and back", () => {
  const stops = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 200 }], seen = Array.from({ length: 400 }, (_, i) => alongBeat(stops, i));
  for (const s of stops) assert.ok(seen.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < 12), `${s.x},${s.y}`);
  for (let i = 1; i < seen.length; i++) assert.ok(Math.hypot(seen[i].x - seen[i - 1].x, seen[i].y - seen[i - 1].y) < 30, `no leaps: ${i}`);
});

test("a v47 save: whoever had heard by the clock has heard, and its watch remember that it resisted", () => {
  const { w } = town(), g = w.actors.find((a) => a.person?.post === "watch.golem.e")!, s = JSON.parse(JSON.stringify(serialize(w)));
  s.version = 47; delete s.word;
  s.renown = { westwake: { facts: { voiceless: { day: s.day - 4 / 24, by: g.id, heard: [] } }, record: { arrests: 0, served: 0, fined: 0, escapes: 0 }, resisting: s.day + 0.1 } };
  const back = deserialize(s);
  assert.equal(awareness(back, "westwake", "voiceless", "watch"), 1); assert.ok(awareness(back, "westwake", "voiceless", "folk") < 0.5);
  assert.ok(back.actors.filter((a) => a.person?.zone === "westwake" && circleOf(a) !== "folk").every((a) => a.recall!.resistUntil! > back.day));
  assert.ok(!("resisting" in back.renown.westwake)); assert.deepEqual(back.word, { step: Math.floor(s.day * 480), road: [] });
});
