// What a settlement knows of the golem (content/reputation.ts, sim/renown.ts; docs/sim/reputation.md), and the guard
// golems it can speak with (content/dialogue.ts: guard_golem).
import { test } from "node:test";
import assert from "node:assert/strict";
import { events, frames } from "./helpers";
import { stage } from "./support/stage";
import { DIALOGUE } from "../src/game/content/dialogue";
import { ARCHETYPES, CENSUS } from "../src/game/content/folk";
import { ACCOUNTS, AWARE } from "../src/game/content/reputation";
import { PUZZLED } from "../src/game/content/talk";
import { advanceDay } from "../src/game/sim/daytime";
import { barredBy, dialogueBeat, pageOptions, playSegment, segmentPages, talkTo } from "../src/game/sim/dialogue";
import { folkTalk } from "../src/game/sim/folk";
import { awareness, knows, settlementOf, shareFacts, tell } from "../src/game/sim/renown";
import { createWorld, getArea, type Actor } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import { OVER } from "./support/places";

const V = "voiceless" as const, TALK = DIALOGUE.guard_golem.segments[0];

test("a guard golem can be talked to: where, what, what lies beyond, and it can be told; the talk is there again next time", () => {
  const t = stage(), g = t.add("guard_golem", 20, 0, "left");
  events(t.w);
  folkTalk(t.w, t.pl, g.id);
  const said = events(t.w);
  assert.ok(said.some((e) => e.t === "dialogue" && e.npc === g.id && e.script === "guard_golem" && e.segment === "talk"));
  assert.ok(!said.some((e) => e.t === "folkSpoke"), "a conversation, not a remark");
  const pages = segmentPages(t.w, t.pl, TALK, g), hub = pages.findIndex((p) => p.id === "hub");
  const asks = () => pageOptions(t.w, t.pl, segmentPages(t.w, t.pl, TALK, g), hub, g).map((o) => o.text);
  assert.deepEqual(asks(), ["WHERE IS THIS?", "WHAT ARE YOU?", "WHAT'S BEYOND HERE?", "I CAN'T SPEAK WITH HUMANS.", "NOTHING. CARRY ON."]);
  for (const p of pages) assert.ok(!/[{}]/.test(p.text), `every word filled in: ${p.text}`);
  assert.equal(pages.find((p) => p.id === "where")!.text, ACCOUNTS.westwake.where);
  // picked through: told, and the question gives way to another
  const order = ["WHERE IS THIS?", "WHAT ARE YOU?", "WHAT'S BEYOND HERE?", "I CAN'T SPEAK WITH HUMANS.", "WHO KNOWS THAT I CAN'T SPEAK?", "NOTHING. CARRY ON."], heard: string[] = [];
  playSegment(t.w, t.pl, g.id, TALK, Infinity, (o) => { if (o.length === 1) return 0; const i = o.findIndex((x) => x.text === order[heard.length]); heard.push(order[heard.length]); return i; });
  assert.deepEqual(heard, order);
  assert.ok(knows(t.w, g, V));
  assert.ok(!asks().includes("I CAN'T SPEAK WITH HUMANS.") && asks().includes("WHO KNOWS THAT I CAN'T SPEAK?"));
  assert.equal(talkTo(t.w, t.pl, g.id), TALK, "it never runs out");
});

test("every settlement with a guard golem has an account of itself; people cannot be conversed with", () => {
  for (const r of CENSUS) if (ARCHETYPES[r.archetype].dialogue) assert.ok(ACCOUNTS[r.zone ?? ""], r.zone);
  const t = stage(), a = t.add("resident", 20, 0, "left");
  folkTalk(t.w, t.pl, a.id);
  assert.ok(events(t.w).some((e) => e.t === "folkSpoke"));
  assert.equal(dialogueBeat(t.w, t.pl, a.id, "talk", "tellVoiceless"), false);
});

test("nobody knows at first; it reaches the guard golems, then the watch, then the people, in one settlement and not the next", () => {
  const w = createWorld(7); getArea(w, OVER); frames(w, 2);
  const of = (z: string, arch: string) => w.actors.find((a) => settlementOf(a) === z && a.person?.archetype === arch)!;
  const g = of("westwake", "guard_golem"), share = (c: "construct" | "watch" | "folk", z = "westwake") => awareness(w, z, V, c);
  assert.equal(awareness(w, "westwake", V), 0);
  assert.ok(tell(w, g, V)); assert.ok(!tell(w, g, V), "not news twice");
  assert.ok(knows(w, g, V) && share("watch") === 0 && share("folk") === 0);
  advanceDay(w, 1); assert.equal(share("construct"), 1); assert.ok(share("watch") > 0 && share("watch") < 1); assert.equal(share("folk"), 0);
  advanceDay(w, 7); assert.equal(share("watch"), 1); assert.ok(share("folk") > 0 && share("folk") < 1);
  advanceDay(w, 30); assert.equal(share("folk"), 1);
  assert.equal(awareness(w, "bracken", V), 0, "nobody has told Bracken");
  const back = deserialize(serialize(w));
  assert.equal(awareness(back, "westwake", V), 1); assert.deepEqual(back.renown, w.renown);
});

test("in the street it is seen going round: the golem tells a guard, the guard answers, and passes it on", () => {
  const t = stage(), g = t.add("guard_golem", 60, 0, "down"), a = t.add("watch", 84, 0, "left"), b = t.add("resident", 108, 0, "left");
  tell(t.w, g, V); events(t.w);
  frames(t.w, 60);
  assert.ok(knows(t.w, a, V));
  const first = events(t.w).filter((e) => e.t === "folkSay");
  assert.ok(first.some((e) => e.t === "folkSay" && e.folk === g.id && e.to === a.id));
  frames(t.w, 60 * 4);
  assert.ok(knows(t.w, b, V), "from the guard");
  assert.ok(events(t.w).some((e) => e.t === "folkSay" && e.folk === a.id && e.to === g.id), "he had something to say to it");
});

test("whoever knows takes it for what it is, and still wonders what it wants", () => {
  const t = stage(), who = ["resident", "watch"].map((k, i) => t.add(k, 20, i * 30, "left"));
  const line = (a: Actor) => { a.life!.attend = 0; events(t.w); folkTalk(t.w, t.pl, a.id); const e = events(t.w).find((x) => x.t === "folkSpoke"); assert.ok(e?.t === "folkSpoke"); return e.line; };
  assert.ok((PUZZLED.first as readonly string[]).includes(line(who[0])));
  tell(t.w, who[1], V); shareFacts(t.w, who[1], who[0]);
  assert.ok((AWARE.folk as readonly string[]).includes(line(who[0]))); assert.ok((AWARE.watch as readonly string[]).includes(line(who[1])));
});

test("an answer barred by a term is on offer and cannot be given", () => {
  const t = stage(), g = t.add("watch", 20, 0, "left"), human = DIALOGUE.arrest.segments.find((s) => s.id === "arrest.human")!;
  const i = human.pages.findIndex((p) => p.options && p.options.length > 1), all = pageOptions(t.w, t.pl, human.pages, i, g);
  assert.equal(all.length, 4);
  assert.deepEqual(all.map((o) => !!barredBy(t.w, t.pl, g, o)), [true, true, true, false]);
  t.w.flags.add("golem.voice");
  assert.ok(all.every((o) => !barredBy(t.w, t.pl, g, o)), "until it has a voice");
});
