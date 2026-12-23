// Being arrested and locked up (content/justice.ts, sim/justice.ts; docs/sim/justice.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { events, frame, frames } from "./helpers";
import { said, stage, until, type Stage } from "./support/stage";
import { DIALOGUE } from "../src/game/content/dialogue";
import { JAIL, JUSTICE } from "../src/game/content/justice";
import { golemHp } from "../src/game/sim/combat";
import { dialogueBeat, playSegment } from "../src/game/sim/dialogue";
import { excused, hoursLeft, imprison, inCell, isResisting, stopOf } from "../src/game/sim/justice";
import { knows, tell } from "../src/game/sim/renown";
import { REACTORS } from "../src/game/sim/reactors";
import { deserialize, serialize } from "../src/game/world/save";
import { boxFree } from "../src/game/sim/collision";
import { createWorld, enterArea, getArea, player, type Actor } from "../src/game/world/world";

const NONE = { ix: 0, iy: 0, use: false };
const chase = (t: Stage, a: Actor, level = 2) => { REACTORS.get(a.kind)!.attack!(t.w, a, undefined, level); events(t.w); };
/** Run until the arrest is put to the golem; who by, and which way. */
function asked(t: Stage, seconds = 14) {
  let got: { npc: string; segment: string } | undefined;
  for (let i = 0; i < seconds * 60 && !got; i++) { frame(t.w); got = events(t.w).flatMap((e) => (e.t === "dialogue" ? [{ npc: e.npc, segment: e.segment }] : []))[0]; }
  assert.ok(got, "nobody asked"); return got;
}
const seg = (id: string) => DIALOGUE.arrest.segments.find((s) => s.id === id)!;
const answer = (t: Stage, npc: string, text: string) => playSegment(t.w, t.pl, npc, seg("arrest.golem"), Infinity, (o) => Math.max(0, o.findIndex((x) => x.text === text)));
const door = (t: Stage) => getArea(t.w, JAIL.area).props.find((p) => p.kind === JAIL.door)!;
/** A stage with the golem in the cell. */
function jailed(level = 1) {
  const t = stage(), guards = [0, 1, 2].map((i) => t.add("watch", 300 + i * 30, 0, "left"));
  imprison(t.w, "westwake", level); frames(t.w, 5);
  return { t, guards, jailer: guards.find((g) => g.id === t.w.custody!.jailer)! };
}

test("a guard after the golem does not strike: standing still, it is taken; only a killing is met with force", () => {
  const t = stage(), g = t.add("watch", 90, 0, "left"), hp = golemHp(t.pl);
  chase(t, g);
  assert.ok(g.life!.fight!.arrest);
  assert.ok(until(t, 6, () => !!stopOf(t.w)));
  assert.equal(golemHp(t.pl), hp);
  const k = stage(), h = k.add("watch", 90, 0, "left");
  chase(k, h, JUSTICE.grave);
  assert.ok(!h.life!.fight!.arrest); assert.ok(until(k, 8, () => golemHp(k.pl) < hp));
});

test("with no guard golem about, a guard asks and gets no answer: it is marched to the cell", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left");
  chase(t, g);
  const q = asked(t);
  assert.deepEqual(q, { npc: g.id, segment: "arrest.human" });
  for (const b of ["payFine", "goToJail", "resistArrest"]) assert.equal(dialogueBeat(t.w, t.pl, g.id, q.segment, b), false, b);
  assert.ok(dialogueBeat(t.w, t.pl, g.id, q.segment, "goQuietly"));
  assert.ok(until(t, 5, () => inCell(t.w)));
  assert.equal(t.pl.area, JAIL.area); assert.ok(!g.life!.fight); assert.equal(t.w.renown.westwake.record.arrests, 1);
});

test("a guard golem near by walks over to do the talking, and can be answered", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left"), u = t.add("guard_golem", 130, 0, "left");
  chase(t, g);
  const q = asked(t);
  assert.deepEqual(q, { npc: u.id, segment: "arrest.golem" });
  assert.ok(Math.hypot(u.x - t.pl.x, u.y - t.pl.y) < 40, "it came close");
  assert.equal(dialogueBeat(t.w, t.pl, u.id, q.segment, "payFine"), false, "there is no money");
  assert.ok(dialogueBeat(t.w, t.pl, u.id, q.segment, "tellVoiceless")); assert.ok(knows(t.w, u, "voiceless"));
  answer(t, u.id, "TAKE ME TO THE CELL.");
  assert.ok(until(t, 5, () => inCell(t.w)));
  assert.ok(Math.abs(hoursLeft(t.w) - JUSTICE.terms[2].hours) < 0.05);
});

test("if they know it cannot speak, a guard golem is sent for, in the dark", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left"), u = t.add("guard_golem", -900, 0, "left");
  tell(t.w, g, "voiceless"); chase(t, g);
  const day = t.w.day; let dark = 0, q: string | undefined;
  for (let i = 0; i < 60 * 20 && !q; i++) { frame(t.w); for (const e of events(t.w)) { if (e.t === "interlude") { dark++; assert.ok(e.lines[0].includes(u.person!.name)); } if (e.t === "dialogue") q = e.npc; } }
  assert.equal(dark, 1); assert.equal(q, u.id); assert.ok(t.w.day - day >= JUSTICE.fetch.hours / 24);
});

test("refusing, making off and hitting out are all resisting: then they fight, and offer nothing for some hours", () => {
  for (const how of ["say", "run", "hit"]) {
    const t = stage(), g = t.add("watch", 60, 0, "left"), u = t.add("guard_golem", 100, 0, "left"), hp = golemHp(t.pl);
    chase(t, g); asked(t);
    if (how === "say") answer(t, u.id, "NO. (RESIST ARREST)");
    else if (how === "run") for (let i = 0; i < 80; i++) frame(t.w, { ...NONE, ix: -1 });
    else { t.put(g.x - 14, g.y, "right"); frame(t.w, { ...NONE, attack: true, aim: { x: 1, y: 0 } }); frames(t.w, 60); }
    assert.ok(isResisting(t.w, "westwake"), how); assert.ok(!g.life!.fight?.arrest, how);
    assert.ok(until(t, 10, () => golemHp(t.pl) < hp), `${how}: they strike`);
    const h = t.add("watch", 80, 0, "left"); chase(t, h); assert.ok(!h.life!.fight!.arrest, `${how}: and so does the next`);
  }
});

test("walking on with a guard at its shoulder is resisting; saying nothing for long enough is not", () => {
  const t = stage(), g = t.add("watch", 40, 0, "left");
  chase(t, g);
  for (let i = 0; i < 60 * 8 && !isResisting(t.w, "westwake"); i++) frame(t.w, { ...NONE, ix: Math.floor(i / 60) % 2 ? 1 : -1 });
  assert.ok(isResisting(t.w, "westwake"));
  const q = stage(), h = q.add("watch", 40, 0, "left");
  chase(q, h);
  assert.ok(until(q, 20, () => inCell(q.w)), "taken at its silence");
});

test("the cell: shut in, minded, nobody troubled by its being there; the time runs out by itself and the door is opened", () => {
  const { t, jailer } = jailed();
  assert.ok(jailer); assert.equal(jailer.area, JAIL.area); assert.ok(!door(t).open);
  for (let i = 0; i < 240; i++) frame(t.w, { ...NONE, iy: 1 });
  assert.ok(inCell(t.w) && t.pl.y < door(t).y, "the bars hold");
  assert.ok(!jailer.reaction && !jailer.life!.fight && excused(t.w));
  const back = deserialize(serialize(t.w));
  assert.deepEqual(back.custody, t.w.custody);
  t.w.day = t.w.custody!.until - 1e-5;
  assert.ok(until(t, 3, () => !inCell(t.w)));
  assert.ok(door(t).open && t.w.custody!.free); assert.equal(t.w.renown.westwake.record.served, 1);
  frames(t.w, 120); assert.ok(!jailer.reaction && !jailer.life!.fight, "it may walk out");
});

test("the cot passes the time to the end of the sentence", () => {
  const { t } = jailed(2), until0 = t.w.custody!.until, cot = getArea(t.w, JAIL.area).props.find((p) => p.kind === JAIL.cot)!;
  t.put(cot.x + 14, cot.y + 8, "left"); events(t.w);
  frame(t.w, { ...NONE, use: true });
  assert.ok(until(t, 4, () => !!t.w.custody?.free)); assert.ok(t.w.day >= until0 && t.w.day < until0 + 0.01);
  assert.ok(events(t.w).some((e) => e.t === "interlude"));
});

test("hitting the door: told off at the first blow, stopped after a few with hours added, and nowhere near breaking it", () => {
  const { t, jailer } = jailed(), before = t.w.custody!.until, lines: string[] = [];
  t.put(door(t).x, door(t).y - 8, "down");
  let most = 0;
  for (let i = 0; i < 60 * 25 && t.w.custody!.added === 0; i++) { frame(t.w, { ...NONE, hold: { x: 0, y: 1 } }); most = Math.max(most, door(t).dmg); lines.push(...said(t.w).filter((e) => e.folk === jailer.id).map((e) => e.line)); }
  assert.ok(most > 0 && most < 260 / 2, `${most}`); assert.ok(lines.length >= 2, lines.join("|"));
  assert.ok(Math.abs((t.w.custody!.until - before) * 24 - JUSTICE.extra) < 1e-6); assert.equal(door(t).dmg, 0, "mended"); assert.ok(inCell(t.w));
});

test("with nobody to stop it the door does give in the end, and that is an escape", () => {
  const { t, guards } = jailed();
  t.w.actors = t.w.actors.filter((a) => !guards.includes(a)); frames(t.w, 2);
  t.put(door(t).x, door(t).y - 8, "down");
  let s = 0;
  for (; s < 90 * 60 && t.w.custody; s++) frame(t.w, { ...NONE, hold: { x: 0, y: 1 } });
  assert.ok(!t.w.custody && door(t).open, "out"); assert.ok(s > 60 * 10, `${s / 60} s`);
  assert.ok(isResisting(t.w, "westwake")); assert.equal(t.w.renown.westwake.record.escapes, 1);
});

test("a save from before the cell: nobody knows the golem, and one left standing in the watch house where the bars are now can walk out", () => {
  const w = createWorld(7), pl = player(w), room = getArea(w, JAIL.area);
  enterArea(w, pl, room.id, room.start.x, room.start.y);
  const old = JSON.parse(JSON.stringify(serialize(w))) as Record<string, unknown> & { actors: { id: string; x: number; y: number }[] };
  old.version = 44; delete old.renown; delete old.custody;
  for (const kind of ["cellbars", "cellrail", JAIL.cot]) {
    const p = room.props.find((q) => q.kind === kind)!, me = old.actors.find((a) => a.id === w.playerId)!;
    me.x = p.x; me.y = p.y;
    const back = deserialize(JSON.parse(JSON.stringify(old))), who = player(back), area = getArea(back, JAIL.area);
    assert.deepEqual([back.renown, back.custody ?? null], [{}, null]);
    assert.ok(boxFree(area, who.x, who.y, []), `${kind}: on free ground`);
    assert.ok(area.props.find((q) => q.kind === JAIL.door)!.open, "and the cell stands open");
  }
});
