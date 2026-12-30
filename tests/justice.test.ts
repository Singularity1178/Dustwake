// Being arrested and locked up (content/justice.ts, sim/justice.ts; docs/sim/justice.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { events, frame, frames } from "./helpers";
import { presenceChanged } from "../src/game/world/presence";
import { dist, said, stage, until, type Stage } from "./support/stage";
import { DIALOGUE } from "../src/game/content/dialogue";
import { JAIL, JUSTICE, JUSTICE_LINES } from "../src/game/content/justice";
import { golemHp } from "../src/game/sim/combat";
import { dialogueBeat, playSegment } from "../src/game/sim/dialogue";
import { excused, hoursLeft, imprison, inCell, isResisting, stopOf, struckOut } from "../src/game/sim/justice";
import { interluding } from "../src/game/sim/interlude";
import { knows, tell } from "../src/game/sim/renown";
import { REACTORS } from "../src/game/sim/reactors";
import { deserialize, serialize } from "../src/game/world/save";
import { advanceDay, advanceDayTo } from "../src/game/sim/daytime";
import { teleportTo } from "../src/game/sim/debug";
import { enableLod } from "../src/game/sim/lod";
import { OVER, townStart } from "./support/places";
import { boxFree } from "../src/game/sim/collision";
import { roomOf } from "../src/game/world/rooms";
import { spotIn } from "../src/game/world/zones";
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

test("once they know it cannot speak, a guard golem near by walks over to do the talking, and can be answered", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left"), u = t.add("guard_golem", 130, 0, "left");
  tell(t.w, g, "voiceless"); chase(t, g);
  const q = asked(t);
  assert.deepEqual(q, { npc: u.id, segment: "arrest.golem" });
  assert.ok(Math.hypot(u.x - t.pl.x, u.y - t.pl.y) < 40, "it came close");
  assert.equal(dialogueBeat(t.w, t.pl, u.id, q.segment, "payFine"), false, "there is no money");
  t.pl.coins = JUSTICE.terms[2].fine - 1;
  assert.equal(dialogueBeat(t.w, t.pl, u.id, q.segment, "payFine"), false, "a copper short");
  answer(t, u.id, "TAKE ME TO THE CELL.");
  assert.ok(until(t, 5, () => inCell(t.w)));
  assert.equal(t.pl.coins, JUSTICE.terms[2].fine - 1);
  assert.ok(Math.abs(hoursLeft(t.w) - JUSTICE.terms[2].hours) < 0.05);
});

test("with the money for it, the fine is paid: the coin is gone and so is the charge, and nobody goes to the cell", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left"), u = t.add("guard_golem", 130, 0, "left"), fine = JUSTICE.terms[2].fine;
  tell(t.w, g, "voiceless"); chase(t, g);
  asked(t);
  t.pl.coins = fine + 250;
  answer(t, u.id, "I'LL PAY THE FINE.");
  assert.equal(t.pl.coins, 250);
  assert.deepEqual(events(t.w).filter((e) => e.t === "coins").map((e) => (e.t === "coins" ? [e.actor, e.n] : [])), [[t.pl.id, -fine]]);
  assert.ok(!until(t, 5, () => inCell(t.w)));
  assert.ok(!stopOf(t.w)); assert.ok(!g.life!.fight);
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
    tell(t.w, g, "voiceless"); chase(t, g); asked(t);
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

test("until they know, a person asks even with a guard golem beside them; the silence gives them the idea, and it is called over", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left"), u = t.add("guard_golem", 100, 0, "left");
  chase(t, g);
  const q = asked(t);
  assert.deepEqual(q, { npc: g.id, segment: "arrest.human" });
  const seen: string[] = [];
  playSegment(t.w, t.pl, g.id, seg("arrest.human"), Infinity, (o) => { seen.push(...o.map((x) => x.to ?? "")); return o.findIndex((x) => x.beat === "goQuietly"); });
  assert.ok(seen.includes("kin") && !seen.includes("quiet"), seen.join());
  assert.equal(stopOf(t.w)!.speaker, u.id);
  assert.deepEqual(asked(t), { npc: u.id, segment: "arrest.golem" });
  assert.ok(dialogueBeat(t.w, t.pl, u.id, "arrest.golem", "tellVoiceless")); assert.ok(knows(t.w, u, "voiceless"));
  // and nothing said to that one either is the cell
  assert.ok(until(t, 25, () => inCell(t.w)));
});

test("...and one that is not near is sent for", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left"), u = t.add("guard_golem", -900, 0, "left");
  chase(t, g);
  assert.equal(asked(t).npc, g.id);
  assert.ok(dialogueBeat(t.w, t.pl, g.id, "arrest.human", "goQuietly"));
  assert.deepEqual(asked(t), { npc: u.id, segment: "arrest.golem" });
});

test("a guard golem that takes it leaves the asking to a person near by, and does it itself if there is none", () => {
  const t = stage(), u = t.add("guard_golem", 60, 0, "left"), g = t.add("watch", 120, 0, "right");
  chase(t, u);
  assert.deepEqual(asked(t), { npc: g.id, segment: "arrest.human" });
  const k = stage(), v = k.add("guard_golem", 60, 0, "left");
  chase(k, v);
  assert.deepEqual(asked(k), { npc: v.id, segment: "arrest.golem" });
});

/** The same stage after a save and a load. */
function reloaded(t: Stage): Stage {
  const s = JSON.parse(JSON.stringify(serialize(t.w))), w = deserialize(s);
  assert.equal(JSON.stringify(serialize(w)), JSON.stringify(s), "nothing is lost or changed by it");
  return { ...t, w, pl: player(w) };
}
const who = (t: Stage, a: Actor) => t.w.actors.find((b) => b.id === a.id)!;

test("a load does not call them off: a chase, an order to halt, the questioning, the sending for one, the marching off, a fight", () => {
  const start = () => { const t = stage(), g = t.add("watch", 90, 0, "left"); t.add("guard_golem", -900, 0, "left"); chase(t, g); return { t, g }; };
  { const { t, g } = start(), b = reloaded(t); assert.ok(who(b, g).life!.fight!.arrest); assert.ok(until(b, 8, () => !!stopOf(b.w)), "chase"); }
  { const { t } = start(); for (let i = 0; i < 480 && !t.w.arrest.halt; i++) frame(t.w, { ...NONE, ix: i % 60 < 30 ? 1 : -1 }); assert.ok(t.w.arrest.halt); const b = reloaded(t); assert.ok(until(b, 8, () => !!stopOf(b.w)), "halt"); }
  { const { t, g } = start(); asked(t); const b = reloaded(t); assert.equal(asked(b).npc, g.id); }
  { const { t, g } = start(); asked(t); dialogueBeat(t.w, t.pl, g.id, "arrest.human", "goQuietly"); assert.equal(stopOf(t.w)!.phase, "fetch");
    assert.ok(until(t, 3, () => interluding(t.w)), "going dark"); const b = reloaded(t); assert.equal(asked(b).segment, "arrest.golem"); }
  { const { t } = start(); assert.ok(until(t, 60, () => stopOf(t.w)?.phase === "lead")); assert.ok(until(t, 4, () => interluding(t.w))); const b = reloaded(t); assert.ok(until(b, 5, () => inCell(b.w)), "marched off"); }
  { const t = stage(), g = t.add("watch", 90, 0, "left"); chase(t, g, 3); frames(t.w, 5); const b = reloaded(t), hp = golemHp(b.pl); assert.ok(until(b, 8, () => golemHp(b.pl) < hp), "fight"); }
});

test("those searching together still are after a load", () => {
  const t = stage(), g = t.add("watch", 60, 0, "left"), h = t.add("watch", 90, 0, "left");
  chase(t, g, 2); chase(t, h, 2);
  t.put(t.pl.x - 1500, t.pl.y);
  assert.ok(until(t, 40, () => !!g.life!.fight?.team && g.life!.fight.team === h.life!.fight?.team));
  const b = reloaded(t), G = who(b, g).life!.fight!, H = who(b, h).life!.fight!;
  assert.equal(G.team, H.team); assert.ok(!G.spot || G.team!.spots.includes(G.spot));
  frames(b.w, 120);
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

/** Everywhere a body can walk to in the watch house from where the prisoner is put. */
function reach(t: Stage) {
  const area = getArea(t.w, JAIL.area), at = area.base.spots!.find((s) => s.id === JAIL.spots.in)!, seen = new Set<string>(), todo: [number, number][] = [[at.x, at.y]];
  while (todo.length) {
    const [x, y] = todo.pop()!, k = `${x},${y}`;
    if (seen.has(k) || !boxFree(area, x, y, [])) continue;
    seen.add(k); todo.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return [...seen].map((k) => k.split(",").map(Number));
}
test("there is no way out of the cell round the bars", () => {
  const { t } = jailed(), rail = getArea(t.w, JAIL.area).props.find((p) => p.kind === JAIL.rail)!, all = reach(t);
  assert.ok(all.length > 500); assert.ok(all.every(([x, y]) => x < rail.x && y < door(t).y));
});

/** Hit the door until `done`. */
function batter(t: Stage, seconds: number, done: () => boolean, each = () => {}) {
  t.put(door(t).x, door(t).y - 8, "down");
  for (let i = 0; i < seconds * 60 && !done(); i++) { frame(t.w, { ...NONE, hold: { x: 0, y: 1 } }); each(); }
  return done();
}

test("the door is mended so many times, with a last warning; then they open it and come in", () => {
  const { t, jailer } = jailed(), lines: string[] = [];
  assert.ok(batter(t, 120, () => !t.w.custody, () => lines.push(...said(t.w).filter((e) => e.folk === jailer.id).map((e) => e.line))), "they come in");
  assert.ok(JUSTICE_LINES.last.watch.some((l) => lines.includes(l)) && JUSTICE_LINES.storm.watch.some((l) => lines.includes(l)), lines.join("|"));
  assert.ok(door(t).open && jailer.life!.fight && !jailer.life!.fight.arrest && isResisting(t.w, "westwake"));
  assert.equal(t.w.renown.westwake.record.escapes, 0);
  const back = spotIn(getArea(t.w, JAIL.area), JAIL.spots.in, JAIL.room)!;
  t.put(back.x, back.y, "down"); // (at the back of the cell: they have to come in to it)
  const hp = golemHp(t.pl);
  assert.ok(until(t, 12, () => golemHp(t.pl) < hp)); assert.ok(jailer.y < door(t).y, "inside");
});

test("out of the cell by whatever way is an escape: those in the room turn on it, and hitting them is answered", () => {
  const { t, jailer } = jailed(), hp = golemHp(t.pl);
  t.put(jailer.x + 40, jailer.y + 4, "left"); frames(t.w, 2);
  assert.ok(!t.w.custody && jailer.life!.fight && !jailer.life!.fight.arrest); assert.equal(t.w.renown.westwake.record.escapes, 1);
  assert.ok(until(t, 10, () => golemHp(t.pl) < hp));
});

test("hitting the jailer through the bars brings them in", () => {
  const { t, jailer } = jailed();
  Object.assign(jailer, { x: door(t).x, y: door(t).y + 6 });
  t.put(door(t).x, door(t).y - 8, "down");
  frame(t.w, { ...NONE, attack: true, aim: { x: 0, y: 1 } });
  assert.ok(until(t, 2, () => !!t.w.custody?.storming || !t.w.custody), "struck");
  assert.ok(until(t, 8, () => !t.w.custody)); assert.ok(door(t).open && jailer.life!.fight);
});

test("a jailer who is killed is not replaced on the spot: somebody comes in by the door in a while, and finds them", () => {
  const { t, jailer } = jailed(), at = spotIn(getArea(t.w, JAIL.area), JAIL.spots.guard, JAIL.room)!;
  t.w.actors = t.w.actors.filter((a) => a !== jailer); presenceChanged(); struckOut(t.w, true);
  frames(t.w, 60 * 10);
  assert.equal(t.w.custody!.jailer, null); assert.equal(t.w.custody!.next, null);
  assert.ok(!t.w.actors.some((a) => a.person?.archetype === "watch" && roomOf(t.w, a) === JAIL.room), "nobody there");
  assert.ok(until(t, 60, () => !!t.w.custody!.next));
  const next = t.w.actors.find((a) => a.id === t.w.custody!.next)!;
  assert.ok(dist(next, at) > 60, "from the door");
  assert.ok(until(t, 40, () => !t.w.custody), "and sees what it has done"); assert.equal(next.life!.fight!.level, 3);
});

test("the watch over it changes: the next walks in, they swap, and the one before goes back to their day", () => {
  const { t, jailer } = jailed(2), seen = new Set<string>(), lines: string[] = [];
  let far = 0, was = t.w.custody!.jailer;
  for (let i = 0; i < 60 * 200; i++) {
    frame(t.w); lines.push(...said(t.w).map((e) => e.line));
    const C = t.w.custody!;
    if (C.next && !seen.has(C.next)) { seen.add(C.next); assert.ok(C.jailer, "never left alone"); far = Math.max(far, dist(t.w.actors.find((a) => a.id === C.next)!, jailer)); }
    if (C.jailer !== was) { const old = t.w.actors.find((a) => a.id === was)!; assert.notEqual(old.life!.duty?.label, "jailer"); was = C.jailer; }
  }
  assert.ok(seen.size >= 2 && far > 60, `${seen.size} ${far}`); assert.ok(JUSTICE_LINES.on.watch.some((l) => lines.includes(l)));
  assert.ok(inCell(t.w)); reloaded(t);
});

test("in the town as it is, day and night: everyone in the watch house is really in it, and a relief gets to the cell", () => {
  for (const hour of [12, 23]) {
    const w = createWorld(7), s = townStart(w), pl = player(w);
    assert.ok(teleportTo(w, pl, OVER, s.x, s.y)); enableLod(w); advanceDayTo(w, hour); frames(w, 60);
    imprison(w, "westwake", 2); frames(w, 2);
    const area = getArea(w, JAIL.area), first = w.custody!.jailer, there = w.actors.filter((a) => a.id !== pl.id && roomOf(w, a) === JAIL.room);
    assert.ok(there.length > 0 && there.every((a) => a.life!.pose === "lie" || boxFree(area, a.x, a.y, [], [8, 4])), `${hour}: ${there.map((a) => `${a.id} ${a.x},${a.y}`)}`);
    let i = 0;
    for (; i < 60 * 90 && w.custody!.jailer === first; i++) frame(w);
    assert.ok(i > 60 * 55 && i < 60 * 80, `${hour}: after ${i / 60} s`);
  }
});

test("with nobody to stop it the door does give in the end, and that is an escape", () => {
  const { t, guards } = jailed();
  t.w.actors = t.w.actors.filter((a) => !guards.includes(a)); frames(t.w, 2);
  t.put(door(t).x, door(t).y - 8, "down");
  let s = 0;
  for (; s < 90 * 60 && t.w.custody; s++) frame(t.w, { ...NONE, hold: { x: 0, y: 1 } });
  assert.ok(!t.w.custody && door(t).open, "out"); assert.ok(s > 60 * 10, `${s / 60} s`);
  assert.equal(t.w.renown.westwake.record.escapes, 1);
  // nobody saw it go: nobody knows, until somebody looks in
  assert.ok(!isResisting(t.w, "westwake"));
  t.w.actors.push(...guards); advanceDay(t.w, JUSTICE.missing + 0.2); frames(t.w, 2);
  assert.ok(isResisting(t.w, "westwake"));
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
