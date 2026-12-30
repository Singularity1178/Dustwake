// People's homes (content/homes.ts, homeInteriors.ts, sim/homes.ts; docs/world/homes.md): every house somebody lives in
// is a room behind its door, laid out for who lives there; they live in it by the clock; and a golem that walks in is a
// trespasser. The second half holds the household and the watch to acting as one about that (docs/sim/reactions.md:
// Called out): the watch called to a trespass come to turn it out, not to fight it, unless it gives them cause.
import { test } from "node:test";
import assert from "node:assert/strict";
import { slow } from "./support/slow";
import { events, frame, frames } from "./helpers";
import { installFakeCanvas } from "./support/fakeCanvas";
import { OVER, WESTWAKE, townStart } from "./support/places";
import { AUDIT_AREAS, auditArea } from "./support/townAudit";
import { ARCHETYPES, CENSUS } from "../src/game/content/folk";
import { HOMES, HOME_DEEDS, TRADE_POSES, homeAt, isHome, roomAtDoor } from "../src/game/content/homes";
import { propDef } from "../src/game/content/props";
import { PROP_ART } from "../src/game/art/props";
import { COMMON_LINES, HOME_EARS, REACT, REACTION_PROFILES, type ReactionStep } from "../src/game/content/reactions";
import { MUTTERS } from "../src/game/content/talk";
import { nearestFree } from "../src/game/sim/collision";
import { golemHp } from "../src/game/sim/combat";
import { advanceDayTo } from "../src/game/sim/daytime";
import { teleportTo } from "../src/game/sim/debug";
import { doorstep, wayIn } from "../src/game/sim/doors";
import { doorIn, doorOut, houseById, roomAt } from "../src/game/world/houses";
import { roomOf } from "../src/game/world/rooms";
import { spotIn, spotsIn } from "../src/game/world/zones";
import { blocksOf, folkTalk, isFolk, planAt, turnHostile } from "../src/game/sim/folk";
import { barred, boltDoor, fireOf, homeLabel, homeRoom, homeStepAt, lampsOf, stretchesOf } from "../src/game/sim/homes";
import { enableLod } from "../src/game/sim/lod";
import { findPath } from "../src/game/sim/navigation";
import { knownAreas } from "../src/game/sim/orders";
import { knownAt } from "../src/game/world/discovery";
import { populateResidents, roundTripDiff } from "../src/game/sim/soak";
import { deserialize, serialize } from "../src/game/world/save";
import { actorById, createWorld, enterArea, getArea, player, setFlag, type Actor, type World } from "../src/game/world/world";
import { FLAGS } from "../src/game/content/flags";

installFakeCanvas();

const room = (b: string, zone: string = WESTWAKE) => `home_${zone}_${b}`;
const COTTAGE = room("cot_well_w"), WATCH = room("watch");
const NONE = { ix: 0, iy: 0, use: false };
const isWatch = (a: Actor) => !!REACTION_PROFILES[ARCHETYPES[a.person!.archetype].reactions].authority;
const folkIn = (w: World, room: string) => w.actors.filter((a) => isFolk(a) && roomOf(w, a) === room);
const fighting = (w: World) => w.actors.filter((a) => a.life?.fight);
const house = (w: World, id: string) => houseById(getArea(w, OVER), id)!;
/** The street door of a house. */
const doorTo = (w: World, id: string) => wayIn(house(w, id));
const outside = (w: World, a: Actor) => roomOf(w, a) === OVER;
const step = (a: Actor) => a.reaction?.steps[0];

/** The golem in Westwake's street, everybody settled, at an hour. */
function street(hour: number, seed = 7): World {
  const w = createWorld(seed), s = (getArea(w, OVER), townStart(w));
  teleportTo(w, player(w), OVER, s.x, s.y); advanceDayTo(w, hour); frames(w, 2);
  events(w);
  return w;
}
/** The golem in a house at an hour, a little way in from the door, with everyone in it where the hour says. */
function inside(area: string, hour: number, seed = 7): World {
  const w = street(hour, seed), o = getArea(w, OVER), d = doorIn(house(w, area)), pl = player(w);
  const at = nearestFree(o, d.x + 24, d.y - 20, [], [10, 5]) ?? d;
  assert.equal(roomAt(o, at.x, at.y), area);
  enterArea(w, pl, OVER, at.x, at.y); pl.facing = "up";
  events(w);
  frame(w);
  return w;
}
/** Which way everyone who is not of the watch takes the golem in a house, and how forgiving they are, while `f` runs. */
function taking<T>(steps: ReactionStep[], forgive: number, f: () => T): T {
  const rows = Object.values(REACTION_PROFILES).filter((p) => !p.authority && p.on.trespass).map((p) => [p, p.on.trespass, p.forgive] as const);
  for (const [p] of rows) { p.on.trespass = [{ weight: 1, steps }]; p.forgive = forgive; }
  try { return f(); } finally { for (const [p, r, g] of rows) { p.on.trespass = r; p.forgive = g; } }
}
const until = (w: World, secs: number, done: () => boolean) => { for (let i = 0; i < secs * 60 && !done(); i++) frame(w); return done(); };
/** Out at the door, on its own feet. */
function walkOut(w: World) {
  const pl = player(w), d = doorIn(house(w, roomOf(w, pl))), way = findPath(w, pl, { x: d.x, y: d.y, range: 3 }, false) ?? [];
  for (const p of way) for (let i = 0; i < 240 && Math.hypot(p.x - pl.x, p.y - pl.y) > 3; i++) {
    const dx = p.x - pl.x, dy = p.y - pl.y;
    frame(w, { ix: Math.abs(dx) > 1.5 ? Math.sign(dx) : 0, iy: Math.abs(dy) > 1.5 ? Math.sign(dy) : 0, use: false });
  }
  for (let i = 0; i < 180 && pl.y < d.y + 34; i++) frame(w, { ix: 0, iy: 1, use: false });
  assert.ok(outside(w, pl), "out in the street");
}
const spoken = (w: World) => w.events.flatMap((e) => (e.t === "folkSay" ? [e] : []));
const linesOf = (key: string) => [COMMON_LINES, ...Object.values(REACTION_PROFILES).map((p) => p.lines ?? {})].flatMap((t) => (t as Record<string, string[]>)[key] ?? []);
const heardLine = (w: World, ...keys: string[]) => spoken(w).some((e) => keys.some((k) => linesOf(k).includes(e.line)));

// ------------------------------------------------------------------ the houses
test("every house somebody lives in stands on the surface with its room inside its own walls", () => {
  const w = createWorld(1), o = getArea(w, OVER);
  assert.ok(Object.keys(HOMES).length >= 30, `${Object.keys(HOMES).length} homes`);
  for (const r of CENSUS) {
    if (!r.zone || !r.home.startsWith("door.") || ARCHETYPES[r.archetype].construct) continue;
    const id = roomAtDoor(r.zone, r.home), home = homeAt(r.zone, r.home), h = id ? houseById(o, id) : null, step = spotIn(o, r.home, r.zone);
    assert.ok(h && step, `${r.id}: ${r.home}`);
    assert.ok(Math.hypot(doorOut(h).x - step.x, doorOut(h).y - step.y) < 12, `${r.id}: the place in the street is the step of that house`);
    if (!home) { assert.ok(!isHome(h.id), `${r.id}: over a shop`); continue; }
    assert.ok(home.people.includes(r.id), r.id);
    assert.equal(h.id, home.id, r.id);
  }
  for (const h of Object.values(HOMES)) assert.equal(houseById(o, h.id)?.zone, h.zone, h.id);
  assert.ok(!(o.base.portals ?? []).some((p) => p.id.includes("door.")), "no door is a way to another map");
});

test("each room has a bed for everyone, somewhere to eat and a fire; everything in it can be got to", () => {
  const w = createWorld(1), o = getArea(w, OVER);
  for (const id of AUDIT_AREAS) assert.deepEqual(auditArea(id).map((f) => `${f.check}: ${f.msg}`), [], id);
  for (const h of Object.values(HOMES)) {
    const spots = spotsIn(o, h.id), at = house(w, h.id), d = doorIn(at);
    h.people.forEach((_, i) => assert.ok(spots.find((s) => s.id === `bed.${i}`)?.on, `${h.id}: bed ${i}`));
    assert.ok(spots.some((s) => s.id.startsWith("seat.table")), `${h.id}: a table`);
    assert.ok(spots.some((s) => s.id === "cook"), `${h.id}: a fire to cook on`);
    assert.equal(new Set(spots.map((s) => s.id)).size, spots.length, `${h.id}: a name each`);
    for (const p of o.propsIn(at.x * 16, at.y * 16, (at.x + at.w) * 16, (at.y + at.h) * 16)) assert.ok(PROP_ART[propDef(p.kind).art ?? p.kind], `${h.id}: ${p.kind}`);
    // (asked as `walk` asks it, for one of those who live here)
    const who = actorById(w, h.people[0])!;
    for (const s of spots) {
      enterArea(w, who, OVER, d.x, d.y);
      assert.ok(findPath(w, who, { x: s.x, y: s.y, range: 2 }, false), `${h.id}: a way to ${s.id}`);
    }
  }
  for (const [id, deed] of Object.entries(HOME_DEEDS)) {
    assert.ok(deed.poses.length && deed.beat[0] <= deed.beat[1], id);
    if (deed.mutter) assert.ok(MUTTERS[deed.mutter]?.length, `${id}: ${deed.mutter}`);
  }
  for (const h of Object.values(HOMES)) assert.ok(TRADE_POSES[h.trade].length, h.trade);
});

// ------------------------------------------------------------------ in them, whoever is looking
test("a night in the street: everybody whose hour it is is in their own house, in a place in it, and it all goes through a save", () => {
  const w = street(2);
  const home = w.actors.filter((a) => isFolk(a) && a.person!.zone === WESTWAKE && homeRoom(a) && ["sleep", "indoors"].includes(planAt(w, a).act));
  assert.ok(home.length > 10);
  frames(w, 60 * 5);
  for (const a of home) { assert.equal(roomOf(w, a), homeRoom(a), a.id); assert.ok(a.life!.spot && spotIn(getArea(w, OVER), a.life!.spot, homeRoom(a)!), `${a.id}: ${a.life!.spot}`); }
  assert.ok(home.filter((a) => a.life!.pose === "lie").length > home.length / 2, "most of them abed");
  assert.equal(roundTripDiff(deserialize(JSON.parse(JSON.stringify(serialize(w))))), "");
});

test("a house walked into at any hour has its people in it, at what the hour says, each in a place of their own", () => {
  const seen = new Set<string>();
  for (const [area, hours] of [[COTTAGE, [2, 11.6, 20.4]], [WATCH, [1, 8, 12, 21]], [room("osier", "marshend"), [3, 23]]] as [string, number[]][]) for (const hour of hours) {
    const w = inside(area, hour), here = folkIn(w, area), h = HOMES[area];
    const spots = here.map((a) => a.life!.spot).filter(Boolean);
    assert.equal(new Set(spots).size, spots.length, `${area} at ${hour}: ${spots}`);
    for (const a of here) {
      const st = homeStepAt(w, a);
      assert.ok(h.people.includes(a.id) && st, `${a.id} at ${hour}`);
      seen.add(st!.deed);
      if (a.life!.pose === "lie") assert.equal(a.life!.spot, `bed.${h.people.indexOf(a.id)}`, "their own bed");
      if (!a.reaction && st!.deed === "sleep") assert.equal(a.life!.pose, "lie", `${a.id} at ${hour}`);
    }
  }
  assert.ok(seen.has("sleep") && seen.size >= 3, [...seen].join());
});

test("an evening, a night and a morning at home follow on without a gap: fed, abed long enough, and up before they are due out", () => {
  const w = street(12);
  for (const a of w.actors.filter((x) => isFolk(x) && homeRoom(x))) {
    let slept = 0, ate = false;
    const day = Math.floor(w.day) + 1, list = new Set<string>();
    for (let t = 0; t < 24; t += 0.05) {
      const st = homeStepAt(w, a, day + t / 24);
      const at = planAt(w, a, day + t / 24).act;
      assert.equal(!!st, at === "sleep" || at === "indoors", `${a.id} at ${t.toFixed(2)}: ${at}`);
      if (!st) continue;
      assert.ok(st.to > st.from, a.id);
      list.add(st.deed);
      if (st.deed === "sleep") slept += 0.05;
      if (st.deed === "eat") ate = true;
    }
    assert.ok(slept >= 4.5, `${a.id}: ${slept.toFixed(1)} hours in bed`);
    assert.ok(ate, `${a.id} eats at home (${[...list]})`);
    assert.ok(stretchesOf(blocksOf(a)).length >= 1);
  }
});

test("beds are their owners': lodgers sharing a front door never get into somebody else's, however many there are", () => {
  const w = street(1);
  populateResidents(w, 120, WESTWAKE);
  const d = doorIn(house(w, COTTAGE)), pl = player(w);
  enterArea(w, pl, OVER, d.x, d.y);
  Object.assign(pl, { hp: 0 }); // (nothing there to wake for)
  frames(w, 60);
  const here = folkIn(w, COTTAGE), owner = HOMES[COTTAGE].people;
  assert.ok(here.length > owner.length, `${here.length} under one roof`);
  const beds = here.filter((a) => a.life!.spot?.startsWith("bed."));
  assert.deepEqual(beds.map((a) => a.id), owner.filter((id) => here.some((a) => a.id === id)));
  const held = here.map((a) => a.life!.spot).filter(Boolean);
  assert.equal(new Set(held).size, held.length, `${held}`);
});

slow("a whole evening and night watched in one house: they walk from one thing to the next, turn in once, and go out by the door in the morning", () => {
  const { latch, walk } = HOME_EARS;
  HOME_EARS.latch = HOME_EARS.walk = 0;
  try {
    const w = inside(COTTAGE, 20.3), poses = new Set<string>(), nights: string[] = [], h = house(w, COTTAGE), away = { x: h.x * 16 - 20, y: (h.y + 3) * 16, hp: 0 };
    Object.assign(player(w), away); // (out of the way, behind the house, and nothing to anybody)
    const id = HOMES[COTTAGE].people[0];
    let far = 0, out = false, was = "";
    for (let t = 0; t < 60 * 60 * 11 && !out; t++) {
      const a = actorById(w, id)!, at = { x: a.x, y: a.y, room: roomOf(w, a), on: a.life!.on };
      Object.assign(player(w), away);
      frame(w); w.events.length = 0;
      if (at.room === COTTAGE && outside(w, a)) { out = true; break; }
      if (roomOf(w, a) !== COTTAGE) continue;
      poses.add(a.life!.pose);
      const deed = homeStepAt(w, a)?.deed ?? "";
      if (deed !== was) { if (deed === "sleep") nights.push(deed); was = deed; }
      if (at.on === a.life!.on) far = Math.max(far, Math.hypot(a.x - at.x, a.y - at.y));
    }
    assert.ok(out, "out in the morning");
    assert.equal(nights.length, 1, "to bed once");
    assert.ok(far < 3, `never jumped (${far.toFixed(1)} px)`);
    for (const p of ["lie", "eat", "walk"]) assert.ok(poses.has(p), [...poses].join());
  } finally { Object.assign(HOME_EARS, { latch, walk }); }
});

test("candles and the fire go by who is in and up", () => {
  const at = (hour: number) => { const w = inside(COTTAGE, hour), o = getArea(w, OVER); return [lampsOf(w, o, COTTAGE), fireOf(w, o, COTTAGE)]; };
  assert.deepEqual(at(20.4), [true, true], "supper");
  assert.deepEqual(at(2), [false, false], "abed");
  assert.deepEqual(at(11.6)[1], true, "at dinner, the fire up"); assert.equal(at(11.6)[0], false, "and no candle by day");
});

test("a house is no place to send a worker, is called by whose it is, and a save made in one goes on exactly as it was", () => {
  const w = inside(COTTAGE, 20.4), a = folkIn(w, COTTAGE)[0];
  assert.ok(!knownAreas(w).some(isHome)); assert.ok(!knownAt(w, getArea(w, OVER), a.x, a.y));
  assert.match(homeLabel(w, COTTAGE), new RegExp(a.person!.name.split(" ")[0]));
  const h = house(w, COTTAGE);
  Object.assign(player(w), { x: h.x * 16 - 20, y: (h.y + 3) * 16, hp: 0 });
  frames(w, 60 * 8);
  const back = deserialize(serialize(w));
  assert.equal(roundTripDiff(back), "");
  const strip = (x: World) => JSON.stringify(folkIn(x, COTTAGE).map((b) => [b.id, b.x, b.y, b.facing, b.life!.pose, b.life!.spot, b.life!.home]));
  assert.equal(strip(back), strip(w));
  for (const x of [w, back]) { x.events = []; frames(x, 60 * 8); }
  assert.equal(strip(back), strip(w));
});

// ------------------------------------------------------------------ found in there
test("everyone who lives in a house has something to say to a golem in it, and the watch's first word is a warning", () => {
  for (const h of Object.values(HOMES)) for (const t of h.archetypes) {
    const p = REACTION_PROFILES[ARCHETYPES[t].reactions];
    assert.ok(p.on.trespass?.length, t);
    if (p.authority) assert.deepEqual(p.on.trespass!.map((o) => o.steps), [["warn", "seeout"]]);
    else for (const o of p.on.trespass!) assert.ok(!o.steps.includes("attack"), t);
  }
});

test("spoken to in their own house they do not stop to wonder at it: they react to an intruder, and no talk opens", () => {
  for (const hour of [2, 20.4]) {
    const w = inside(COTTAGE, hour), a = folkIn(w, COTTAGE)[0];
    a.reaction = null;
    folkTalk(w, player(w), a.id);
    assert.ok(!w.events.some((e) => e.t === "folkSpoke"), `${hour}:00`);
    assert.ok(until(w, 4, () => !!a.reaction), `${hour}:00: found it there`);
  }
});

test("asleep, they are woken by a blow and by feet beside the bed, not by a golem standing still", () => {
  const at = () => { const w = inside(COTTAGE, 2), a = folkIn(w, COTTAGE)[0]; assert.equal(a.life!.pose, "lie"); return { w, a, pl: player(w) }; };
  { const { w, a } = at(); frames(w, 60 * 12); assert.equal(a.life!.pose, "lie", "slept through it"); }
  { const { w, a } = at(); setFlag(w, FLAGS.golemArm); frame(w, { ...NONE, slam: true }); assert.ok(until(w, 3, () => a.life!.pose !== "lie"), "nobody sleeps through that"); }
  {
    const { w, a, pl } = at(), by = spotIn(getArea(w, OVER), a.life!.spot!, COTTAGE)!;
    let i = 0;
    for (; i < 60 * 12 && a.life!.pose === "lie"; i++) { if (i % 40 === 0) Object.assign(pl, { x: by.x, y: by.y }); frame(w, { ix: i % 40 < 20 ? 1 : -1, iy: 0, use: false }); }
    assert.notEqual(a.life!.pose, "lie", "woken");
  }
});

test("told to go by whoever lives there, and gone: that can be the end of it, and the door is bolted behind it", () => {
  taking(["eject", "report"], 1, () => {
    const w = inside(COTTAGE, 11.6), a = folkIn(w, COTTAGE)[0], pl = player(w);
    assert.ok(until(w, 4, () => step(a) === "eject"));
    walkOut(w);
    const door = doorTo(w, COTTAGE), o = getArea(w, OVER);
    assert.ok(barred(w, o, house(w, COTTAGE)), "bolted");
    assert.ok(until(w, 12, () => !a.reaction));
    frames(w, 60 * 8);
    assert.ok(!w.actors.some((g) => g.life?.fight || g.reaction?.called), "nobody was sent for");
    const at = doorstep(door);
    Object.assign(pl, { x: at.x, y: at.y + 4 }); events(w);
    boltDoor(w, COTTAGE, 10);
    frames(w, 40, { ix: 0, iy: -1, use: false });
    assert.ok(outside(w, pl) && pl.y > (house(w, COTTAGE).door.y + 1) * 16 - 2, "and it does not open");
    assert.ok(w.events.some((e) => e.t === "message" && /BOLTED/.test(e.text)));
  });
});

// ------------------------------------------------------------------ the household and the watch, together
test("the watch, fetched to a trespass, come in and order it out; the household leaves it to them; it goes, and nobody has drawn a spear", () => {
  for (const how of [["report"], ["flee", "report"], ["eject", "report"], ["plead", "report"]] as ReactionStep[][]) taking(how, 0, () => {
    const w = inside(COTTAGE, 11.6), a = folkIn(w, COTTAGE)[0], seen: string[] = [];
    const watching = () => { if (fighting(w).length) seen.push("fight"); };
    assert.ok(until(w, 70, () => { watching(); return folkIn(w, COTTAGE).some((g) => isWatch(g) && step(g) === "warn"); }), `${how}: a guard has come and spoken`);
    assert.ok(heardLine(w, "call.trespass", "call") || how[0] !== "report", `${how}: sent for to have a word`);
    assert.ok(heardLine(w, "warn.trespass"), `${how}: told to get out`);
    frames(w, 30);
    assert.ok(["waitout", "defer"].includes(step(a) ?? ""), `${how}: ${a.id} leaves it to them (${step(a)})`);
    walkOut(w);
    for (let i = 0; i < 60 * 15; i++) { frame(w); watching(); }
    assert.deepEqual(seen, [], `${how}: nobody turned on it`);
    assert.equal(golemHp(player(w)), 100);
    assert.ok(!folkIn(w, COTTAGE).some((g) => isWatch(g)), `${how}: and the watch have left the house`);
    assert.notEqual(step(a), "report", `${how}: nothing left to report`);
  });
});

test("it stays put: every one of them gives it the same time to go, from the first order, and then they fight", () => {
  taking(["report"], 0, () => {
    const w = inside(COTTAGE, 11.6);
    let told = -1;
    assert.ok(until(w, 70, () => { if (told < 0 && folkIn(w, COTTAGE).some((g) => isWatch(g) && step(g) === "warn")) told = w.time; return fighting(w).length > 0; }));
    assert.ok(told > 0, "ordered out first");
    assert.ok(w.time - told >= REACT.leave - 0.1 && w.time - told <= REACT.leave + 1, `${(w.time - told).toFixed(1)} s`);
    assert.ok(heardLine(w, "attack.trespass", "attack"));
    assert.equal(fighting(w)[0].life!.fight!.level, 1, "for a trespass, not for blood");
  });
});

test("somebody hurt in the house is another matter: the watch come in to fight, and one who came to talk stops talking", () => {
  const w = inside(COTTAGE, 11.6), a = folkIn(w, COTTAGE)[0], pl = player(w);
  taking(["report"], 0, () => {
    assert.ok(until(w, 70, () => folkIn(w, COTTAGE).some((g) => isWatch(g) && step(g) === "warn")));
    const g = folkIn(w, COTTAGE).find((x) => isWatch(x))!;
    Object.assign(a, { x: pl.x, y: pl.y - 14, reaction: null });
    pl.facing = "up";
    frame(w, { ...NONE, attack: true, aim: { x: 0, y: -1 } });
    assert.ok(until(w, 2, () => !!g.life!.fight), "at once, order or no order");
    assert.ok(g.life!.fight!.level >= 2);
  });
  // and fetched to it from outside, they do not come to talk either
  const v = inside(COTTAGE, 11.6), b = folkIn(v, COTTAGE)[0], p = player(v);
  Object.assign(p, { x: b.x - 16, y: b.y, facing: "right" });
  frame(v, { ...NONE, attack: true });
  assert.ok(until(v, 60, () => fighting(v).length > 0));
  assert.ok(!v.actors.some((g) => g.reaction?.called), "nobody is sent to have a word with it");
});

test("got out of their own house, they wait in the street until it is seen to, and do not walk back in to it", () => {
  taking(["report"], 0, () => {
    const w = inside(COTTAGE, 11.6), a = folkIn(w, COTTAGE)[0];
    assert.ok(until(w, 40, () => step(a) === "waitout"));
    let back = false;
    until(w, 30, () => { back ||= roomOf(w, a) === COTTAGE; return folkIn(w, COTTAGE).some((g) => step(g) === "warn"); });
    assert.ok(!back && outside(w, a));
    walkOut(w);
    assert.ok(until(w, 20, () => !a.reaction || step(a) !== "waitout"), "and then it is over");
    assert.ok(heardLine(w, "relief"));
  });
});

test("told of a trespass the golem has already left off, one of the watch cautions it where they find it; at it again, there is no second telling", () => {
  const w = street(11.6), pl = player(w), door = doorTo(w, COTTAGE), at = doorstep(door);
  const g = w.actors.find((a) => isFolk(a) && a.person!.archetype === "watch" && outside(w, a) && !a.life!.post && a.life!.pose !== "lie")!;
  const a = actorById(w, HOMES[COTTAGE].people[0])!;
  Object.assign(a, { area: OVER, x: at.x + 30, y: at.y + 20 }); Object.assign(a.life!, { state: "do", pose: "stand", home: undefined, seen: w.time, wait: 99 });
  Object.assign(g, { x: at.x + 44, y: at.y + 20, facing: "right" }); Object.assign(g.life!, { state: "do", pose: "stand", seen: w.time, wait: 99, chat: null, goal: null, head: null });
  Object.assign(pl, { x: at.x + 90, y: at.y + 22 });
  a.reaction = { stimulus: "trespass", steps: ["report"], t: 0, since: w.time - 5, moved: true, left: true, from: at };
  assert.ok(until(w, 10, () => step(g) === "caution"), `${step(g)}`);
  assert.ok(heardLine(w, "caution.trespass"));
  frames(w, 60 * 4);
  assert.equal(fighting(w).length, 0);
  // in it goes again, in front of them
  Object.assign(g, { x: at.x + 40, y: at.y + 14, facing: "left" }); g.life!.head = null; g.reaction = null;
  Object.assign(pl, { x: at.x, y: at.y + 6, vx: 0, vy: 0 });
  boltDoor(w, COTTAGE, -1);
  for (let i = 0; i < 90 && outside(w, pl); i++) frame(w, { ix: 0, iy: -1, use: false });
  assert.equal(roomOf(w, pl), COTTAGE);
  assert.ok(g.life!.fight, "warned, and at it again");
  assert.equal(g.life!.fight!.door, door.id, "and he goes for the door it went in by");
});

test("seen going in at somebody's door, one of the watch goes in after it, orders it out, and walks back out himself", () => {
  const w = street(9.5), pl = player(w), door = doorTo(w, COTTAGE), at = doorstep(door);
  const g = w.actors.find((a) => isFolk(a) && a.person!.archetype === "watch" && outside(w, a) && !a.life!.post && a.life!.pose !== "lie")!;
  Object.assign(g, { x: at.x + 40, y: at.y + 14, facing: "left" }); Object.assign(g.life!, { state: "do", pose: "stand", seen: w.time, wait: 99, chat: null, goal: null, head: null });
  Object.assign(pl, { x: at.x, y: at.y + 6, vx: 0, vy: 0 });
  for (let i = 0; i < 90 && outside(w, pl); i++) frame(w, { ix: 0, iy: -1, use: false });
  assert.equal(roomOf(w, pl), COTTAGE, "the door is not locked");
  assert.equal(step(g), "goin");
  frames(w, 25, { ix: 0, iy: -1, use: false }); // (on into the room)
  assert.ok(until(w, 15, () => roomOf(w, g) === COTTAGE && (step(g) === "warn" || step(g) === "seeout")), `${step(g)}`);
  walkOut(w);
  assert.ok(until(w, 12, () => outside(w, g)), "back in the street, by the door");
  assert.ok(Math.hypot(g.x - at.x, g.y - at.y) < 60);
  assert.equal(fighting(w).length, 0);
});

test("a golem standing right behind the door is told from the doorway, and the doorway is left clear for it to go out by", () => {
  const w = street(9.5), pl = player(w), h = house(w, COTTAGE), door = doorTo(w, COTTAGE), at = doorstep(door);
  const g = w.actors.find((a) => isFolk(a) && a.person!.archetype === "watch" && outside(w, a) && !a.life!.post && a.life!.pose !== "lie")!;
  Object.assign(g, { x: at.x + 40, y: at.y + 14, facing: "left" }); Object.assign(g.life!, { state: "do", pose: "stand", seen: w.time, wait: 99, chat: null, goal: null, head: null });
  Object.assign(pl, { x: at.x, y: at.y + 6, vx: 0, vy: 0 });
  for (let i = 0; i < 90 && outside(w, pl); i++) frame(w, { ix: 0, iy: -1, use: false });
  assert.ok(until(w, 15, () => step(g) === "seeout"), `${step(g)}`);
  assert.ok(heardLine(w, "warn.breakin", "warn.trespass", "warn"));
  frames(w, 60 * 2);
  assert.ok(step(g) === "seeout" && Math.abs(g.x - doorOut(h).x) > 12, `out of the way (${(g.x - doorOut(h).x).toFixed(0)} px to the side)`);
  walkOut(w);
  frames(w, 60 * 10);
  assert.equal(fighting(w).length, 0, "it went as it was told");
  assert.equal(golemHp(pl), 100);
});

test("a house full of the watch gives one order, not five", () => {
  const w = inside(WATCH, 22.6), n = folkIn(w, WATCH).filter((a) => a.life!.pose !== "lie").length;
  assert.ok(n >= 2, `${n} of them up`);
  assert.ok(until(w, 6, () => folkIn(w, WATCH).some((a) => step(a) === "warn")));
  frames(w, 60 * 3);
  assert.equal(spoken(w).filter((e) => linesOf("warn.trespass").includes(e.line)).length, 1);
  assert.equal(fighting(w).length, 0);
});

test("a chase that ends up in a house is still a chase: nobody after it stops to ask it to leave", () => {
  const w = inside(COTTAGE, 11.6), g = w.actors.find((a) => isFolk(a) && a.person!.archetype === "watch" && outside(w, a) && !a.life!.post && a.life!.pose !== "lie")!;
  const door = doorTo(w, COTTAGE), at = doorstep(door);
  Object.assign(g, { x: at.x + 20, y: at.y + 14 }); g.reaction = null;
  turnHostile(w, g, { x: at.x, y: at.y, door: door.id, level: 2 });
  assert.ok(until(w, 12, () => roomOf(w, g) === COTTAGE));
  frames(w, 60 * 2);
  assert.ok(g.life!.fight);
  assert.ok(!heardLine(w, "warn.trespass"));
});

/**
 * The rule all of the above comes to, tried on anyone, anywhere: `seed` picks the house, the hour and what the golem does.
 * Whoever is about, nobody of the watch turns on a golem that has hurt nobody and does as the watch tell it; and one that
 * does not is told first, and given the time.
 */
function tryHouse(seed: number): string {
  const ids = Object.keys(HOMES).filter((id) => HOMES[id].zone === WESTWAKE), id = ids[(seed * 7) % ids.length], hour = (seed * 5.3) % 24, obeys = seed % 3 !== 0;
  const w = inside(id, hour, seed), pl = player(w), label = `seed ${seed}: ${id} at ${hour.toFixed(1)}`;
  let told = -1;
  for (let i = 0; i < 60 * 50; i++) {
    frame(w);
    if (told < 0 && w.actors.some((g) => isFolk(g) && isWatch(g) && roomOf(w, g) === id && (step(g) === "warn" || step(g) === "seeout"))) told = w.time;
    if (told >= 0 && obeys) break;
    if (fighting(w).length) {
      assert.ok(told >= 0 && w.time - told >= REACT.leave - 0.1, `${label}: attacked ${told < 0 ? "untold" : `${(w.time - told).toFixed(1)} s after being told`}`);
      return "fought";
    }
  }
  if (told < 0) return "unseen";
  if (!obeys) return "told";
  walkOut(w);
  for (let i = 0; i < 60 * 12; i++) { frame(w); assert.equal(fighting(w).length, 0, `${label}: attacked for doing as it was told`); }
  assert.equal(golemHp(pl), 100, label);
  return "left";
}
for (let part = 0; part < 4; part++) {
  slow(`anywhere in town, at any hour: do as the watch say and there is no fight; do not, and there is an order first (${part + 1} of 4)`, () => {
    const got = new Set<string>();
    for (let seed = part * 9 + 1; seed <= part * 9 + 9; seed++) got.add(tryHouse(seed));
    assert.ok(got.has("left") || got.has("fought") || got.has("told"), `the watch came at least once (${[...got]})`);
  });
}

test("walking in on them with LOD on, as the game runs, finds them in their beds", () => {
  const w = createWorld(7), s = (getArea(w, OVER), townStart(w));
  enableLod(w); teleportTo(w, player(w), OVER, s.x, s.y); advanceDayTo(w, 2); frames(w, 3);
  const at = doorIn(house(w, WATCH));
  enterArea(w, player(w), OVER, at.x, at.y); frames(w, 2);
  const asleep = folkIn(w, WATCH).filter((a) => homeStepAt(w, a)?.deed === "sleep");
  assert.ok(asleep.length > 0);
  for (const a of asleep) assert.ok(a.life!.pose === "lie" && a.life!.spot?.startsWith("bed."), `${a.id}: ${a.life!.pose} at ${a.life!.spot}`);
});
