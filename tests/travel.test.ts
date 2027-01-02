// The people on the roads: the timetable they keep to (src/game/sim/journeys.ts), what a party does when the golem is near
// it (src/game/sim/travel.ts) and where it stops (src/game/sim/camps.ts). The roads themselves are tests/roads.test.ts, and
// getting up on things tests/riding.test.ts. Docs: docs/sim/travel.md.
import { test } from "node:test";
import { slow } from "./support/slow";
import assert from "node:assert/strict";
import { DAY_SECONDS } from "../src/game/content/daycycle";
import { PLOTS } from "../src/game/content/kingdom";
import { OVERWORLD_ID, ZONE } from "../src/game/content/places";
import { MARKET, STAYS, TRIPS, type PartyDef } from "../src/game/content/travel";
import { VILLAGES } from "../src/game/content/villages";
import { boxFree } from "../src/game/sim/collision";
import { slainFlag } from "../src/game/sim/combat";
import { folkPresent } from "../src/game/sim/folk";
import { BAY, berth, boundFor, clockAt, crewOf, journeyOf, journeysAt, lengthOf, pitchFor, segAt, spanOf, tripLines, whereAt, type Journey } from "../src/game/sim/journeys";
import { enableLod } from "../src/game/sim/lod";
import { playStream, type TickInput } from "../src/game/sim/replay";
import { enableTravel, nearestParty, partyOf, strikeProperty, travelDoing, type PartyState } from "../src/game/sim/travel";
import { ABROAD, WESTWAKE_ENDS, along, nearestAlong, roadNet } from "../src/game/world/roads";
import { spotsIn } from "../src/game/world/zones";
import { deserialize, serialize } from "../src/game/world/save";
import { actorById, createWorld, enterArea, getArea, player, type Actor, type World } from "../src/game/world/world";
import { layoutDialogue } from "../src/game/ui/dialogueLayout";
import { events, frames } from "./helpers";

const SEED = 12345, HOUR = DAY_SECONDS / 24;
const hourAt = (t: number) => (t / HOUR) % 24;
const ride = (p: PartyDef) => p.members.some((m) => m.is === "beast" || m.is === "rig");
const all = (seed = SEED, from = 1, n = 3): Journey[] => TRIPS.flatMap((t) => Array.from({ length: n }, (_, k) => journeyOf(seed, `${t.id}.${from + k}`)!));

// ------------------------------------------------------------------ the timetable
test("every journey holds together: it sets out from its first place, stops at each in turn, and nobody is ever in two places", () => {
  for (const seed of [SEED, 7]) for (const j of all(seed)) {
    const name = `${seed}:${j.key}`, { segs, trip } = j;
    assert.ok(j.t0 === segs[0].t0 && j.t1 === segs[segs.length - 1].t1, name);
    const called = segs.flatMap((s) => (s.kind === "stay" ? [s.place] : [])), hidden = (at: string) => roadNet().ends.has(at);
    // (nobody is seen getting ready behind a wayhouse's doors, nor once they have gone in at the last of them)
    const stops = trip.path.map((s) => s.at).filter((at, i, l) => !hidden(at) || (i > 0 && i < l.length - 1));
    let k = 0;
    for (const place of called) if (place === stops[k]) k++;
    assert.equal(k, stops.length, `${name} calls at ${called} and was to go by ${stops}`);
    let at: { x: number; y: number } | null = null;
    segs.forEach((s, i) => {
      assert.ok(s.t1 > s.t0, `${name} ${i}`);
      if (i) assert.ok(Math.abs(s.t0 - segs[i - 1].t1) < 1e-6, `${name}: nothing between ${i - 1} and ${i}`);
      const [u0, u1] = spanOf(seed, j, i);
      if (s.kind === "road") assert.ok(u1 > u0, `${name} ${i}: they go forwards`);
      // where one part of it ends the next begins, near enough to walk while the horses are put to
      const a = whereAt(seed, j, s.t0 + 1e-6), b = whereAt(seed, j, s.t1 - 1e-6);
      assert.equal(a.i, i); assert.equal(b.i, i);
      if (at) assert.ok(Math.hypot(a.x - at.x, a.y - at.y) < 2 * lengthOf(j.party) + 700, `${name}: ${Math.round(Math.hypot(a.x - at.x, a.y - at.y))} px between ${i - 1} and ${i}`);
      at = b;
    });
  }
});

test("they travel by day: on the road after it is light, off it by dark, and whoever has further to go than that sleeps somewhere", () => {
  let nights = 0, beds = 0, camps = 0, noons = 0;
  for (const j of all()) {
    if (j.party.through) { assert.ok(j.segs.every((s) => s.kind !== "halt"), `${j.key}: the post does not stop`); continue; }
    for (const s of j.segs) {
      const name = `${j.key} ${s.kind} ${hourAt(s.t0).toFixed(1)}-${hourAt(s.t1).toFixed(1)}`;
      if (s.kind === "road") {
        assert.ok(s.t1 - s.t0 < 17.5 * HOUR, `${name}: a day's going and no more`);
        assert.ok(hourAt(s.t0) >= 4.4 && hourAt(s.t0) < 20 && (hourAt(s.t1) > hourAt(s.t0) && hourAt(s.t1) < 22.8), name);
      } else if (s.kind === "halt" && !s.night) { noons++; assert.ok(hourAt(s.t0) > 10 && hourAt(s.t1) < 15.5 && s.t1 - s.t0 > 0.5 * HOUR, name); }
      else if (s.kind === "halt") { camps++; nights++; assert.ok(hourAt(s.t0) > 13.5 && hourAt(s.t1) > 5 && hourAt(s.t1) < 9.5 && s.t1 - s.t0 > 3 * HOUR, name); }
      else if (!s.first && !s.last && s.t1 - s.t0 > 7 * HOUR) { nights++; beds++; }
    }
  }
  assert.ok(camps > 100 && noons > 150 && beds > 60, `${camps} camps, ${beds} nights under a roof, ${noons} noons`);
});

test("short journeys may be walked; a long one is ridden, driven, or walked by somebody who has reason to", () => {
  const far: string[] = [];
  let walked = 0, ridden = 0;
  for (const j of all(SEED, 1, 1)) {
    const road = j.segs.filter((s) => s.kind === "road"), leg = Math.max(...j.trip.path.slice(1).map((_, i) => road.filter((s) => s.leg === i).reduce((n, s) => n + s.t1 - s.t0, 0))) / HOUR;
    if (ride(j.party)) ridden++; else walked++;
    // (two days on foot is a journey somebody makes once: looking for work, a pilgrimage, a tune to sell)
    if (!ride(j.party) && leg > 14) { far.push(`${j.trip.id} ${leg.toFixed(0)} h`); assert.ok(j.trip.purpose, `${j.trip.id} walks ${leg.toFixed(0)} hours and does not say what for`); }
    // and whoever is days on the way has something to sleep under, or says they sleep rough
    if (leg > 24 && !j.party.through) assert.ok(j.party.tents > 0 || j.segs.every((s) => s.kind !== "halt" || !s.night), `${j.trip.id}: ${leg.toFixed(0)} h and no tent`);
  }
  assert.ok(ridden > walked * 1.5, `${ridden} with a horse or a wagon, ${walked} without`);
  assert.ok(far.length < TRIPS.length * 0.2, `walking for days: ${far}`);
});

test("the whole of the Empire is on the move: every place has comings and goings, every highway traffic, and there are people about at any hour", () => {
  const places = new Set(TRIPS.flatMap((t) => t.path.map((s) => s.at)));
  for (const p of [...PLOTS, ...VILLAGES, ...Object.values(ABROAD).map((id) => ({ id })), ...Object.values(WESTWAKE_ENDS).map((id) => ({ id }))]) assert.ok(places.has(p.id), `nobody ever goes to ${p.id}`);
  for (const id of Object.keys(STAYS)) assert.ok(places.has(id), `${id} takes in nobody`);
  const used = new Set(all(SEED, 1, 1).flatMap((j) => j.segs.flatMap((s) => (s.kind === "road" ? s.route.edges.map((e) => e.edge.road) : []))));
  for (const e of roadNet().edges) assert.ok(used.has(e.road), `nobody is ever on ${e.road}`);
  for (let t = clockAt(9); t < clockAt(16); t += 2.5 * HOUR) {
    const out = journeysAt(SEED, t), moving = out.filter((j) => j.segs[segAt(j, t)].kind === "road").length, h = hourAt(t);
    assert.ok(out.length > 35 && out.length < 160, `${out.length} parties out at ${h.toFixed(1)}`);
    if (h > 8 && h < 17) assert.ok(moving > 30, `${moving} on the road at ${h.toFixed(1)}`);
    if (h > 23 || h < 4) assert.ok(moving < 12, `${moving} on the road at ${h.toFixed(1)}`);
  }
});

test("market day: more of them are on the way to Westwake than on any other morning", () => {
  const bound = (day: number) => journeysAt(SEED, clockAt(day) + 8 * HOUR).filter((j) => boundFor(j, clockAt(day) + 8 * HOUR).to.startsWith("westwake")).length;
  const market = bound(MARKET.day + MARKET.every), others = [1, 2, 3, 4, 5].map((d) => bound(MARKET.day + d));
  assert.ok(market > Math.max(...others), `${market} on market day, ${others} on the others`);
});

test("everyone has room where they stop: a pitch each at a halt, a length of street each for their wagons", () => {
  for (const seed of [SEED, 7]) for (let t = clockAt(8); t < clockAt(15); t += 1.5 * HOUR) {
    const pitched = new Set<string>(), street = new Map<string, string>();
    for (const j of journeysAt(seed, t)) {
      const i = segAt(j, t), s = j.segs[i];
      if (s.kind === "halt") { const { pitch, rank } = pitchFor(seed, j, i), id = `${pitch.id}/${rank}`; assert.ok(!pitched.has(id), `${j.key} has ${id}, and so has somebody else`); pitched.add(id); }
      if (s.kind !== "stay" || s.hidden || !j.party.members.some((m) => m.is === "rig")) continue;
      const first = berth(seed, j, i, "street"), n = Math.ceil((lengthOf(j.party) - 12) / BAY);
      for (let k = first; k < first + n; k++) { const id = `${s.place}/${k}`; assert.ok(!street.has(id) || crewOf(seed, journeyOf(seed, street.get(id)!)!) === crewOf(seed, j), `${j.key} and ${street.get(id)} both stand at ${id}`); street.set(id, j.key); }
    }
  }
});

test("the same seed has the same journeys, another has them a little otherwise, and what anybody says of theirs is so", () => {
  const key = TRIPS[0].id + ".4", a = journeyOf(SEED, key)!, b = journeyOf(SEED + 1, key)!;
  assert.equal(journeyOf(SEED, key), a);
  assert.notEqual(a.segs[1].t0, b.segs[1].t0);
  assert.equal(journeyOf(SEED, "nobody.3"), null);
  for (const j of all(SEED, 2, 1)) for (const s of j.segs) {
    const t = (s.t0 + s.t1) / 2, lines = tripLines(SEED, j.key, t), { to, load } = boundFor(j, t);
    assert.ok(lines.length >= 3, `${j.key} at ${hourAt(t).toFixed(1)}`);
    for (const l of lines) { assert.ok(!/[{}]/.test(l), l); assert.equal(l, l.toUpperCase()); }
    assert.ok(j.trip.path.some((p) => p.at === to) && (!load || j.trip.path.some((p) => p.load === load)));
  }
});

// ------------------------------------------------------------------ in sight of the golem
/** A world with the golem out of the way beside where a party is at clock `t`, and that party out. */
function beside(key: string, t: number, off = 170, seed = SEED): { w: World; P: PartyState; j: Journey; cast: () => Actor[] } {
  const w = createWorld(seed), j = journeyOf(seed, key)!;
  enableLod(w); enableTravel(w);
  w.day = t / DAY_SECONDS;
  standBy(w, j, t, off);
  frames(w, 2);
  w.events = [];
  const P = w.travel!.out.find((q) => q.key === key)!;
  assert.ok(P, `${key} is out at ${hourAt(t).toFixed(1)}`);
  return { w, P, j, cast: () => P.ids.flatMap((id) => actorById(w, id) ?? []) };
}
/** Put the golem `off` px to the side of the head of a party. */
function standBy(w: World, j: Journey, t: number, off: number, ahead = 0) {
  const at = whereAt(w.seed, j, t), r = j.segs[at.i].route.rail, p = along(r, Math.min(r.len, at.u + ahead)), area = getArea(w, OVERWORLD_ID);
  for (let d = 0; d < 160; d += 8) for (const s of [1, -1]) {
    const x = p.x - p.dy * (off * s + d), y = p.y + p.dx * (off * s + d);
    if (!boxFree(area, x, y, [], [12, 6])) continue;
    enterArea(w, player(w), OVERWORLD_ID, x, y);
    return;
  }
  assert.fail("nowhere to stand");
}
/** Move the clock on, as a night in gaol does: they are where they would have got to. */
const jumpTo = (w: World, t: number) => { w.day = t / DAY_SECONDS; frames(w, 2); };
const roadSeg = (j: Journey, pick = (_: number) => true) => j.segs.findIndex((s, i) => s.kind === "road" && s.t1 - s.t0 > 2 * HOUR && pick(i));
const segOf = (j: Journey, is: (s: Journey["segs"][number]) => boolean) => j.segs.findIndex(is);
/** The first journey of these that has a stop like that, and which stop it is. */
function withStop(ids: string[], is: (s: Journey["segs"][number]) => boolean): { j: Journey; i: number } {
  for (const id of ids) for (let n = 1; n < 8; n++) { const j = journeyOf(SEED, `${id}.${n}`)!, i = segOf(j, is); if (i >= 0) return { j, i }; }
  throw new Error(`none of ${ids} ever stops like that`);
}
const said = (w: World) => events(w).filter((e): e is Extract<typeof e, { t: "folkSay" }> => e.t === "folkSay");

test("a party is made as the golem comes near and is gone when it is far off; the timetable has it in between, and the same people come by again", () => {
  const j0 = journeyOf(SEED, "elms_carrier.5")!, i = roadSeg(j0), s = j0.segs[i], t = s.t0 + 90;
  const { w, P, j, cast } = beside("elms_carrier.5", t);
  const M = j.party.members, now = cast();
  assert.equal(now.length, M.length);
  for (const [k, a] of now.entries()) {
    assert.equal(a.journey, j.key); assert.equal(a.area, OVERWORLD_ID);
    assert.equal(a.kind, { person: "folk", beast: "beast", rig: "rig", golem: "hauler" }[M[k].is]);
    assert.ok(Math.hypot(a.x - whereAt(SEED, j, P.t).x, a.y - whereAt(SEED, j, P.t).y) < lengthOf(j.party) + 40);
  }
  const wagon = now.find((a) => a.rig)!, driver = now.find((a) => a.riding)!, horses = now.filter((a) => a.beast);
  assert.equal(driver.riding, wagon.id); assert.equal(horses.length, 2);
  assert.match(travelDoing(w, driver), /^on the (road|way home) to [A-Z]/);
  assert.match(travelDoing(w, wagon), /^(loaded with |empty)/);
  // people first of all: they have a name, a purse, a face to talk to and somewhere they are going
  for (const a of now.filter((a) => a.life)) { assert.ok(a.person!.name && a.person!.home === "" && a.life!.act === "travel"); assert.ok(folkPresent(a)); }
  const names = now.filter((a) => a.life).map((a) => `${a.id} ${a.person!.name}`);
  // ---- the golem goes away
  now[horses.indexOf(horses[0])].moving = true;
  driver.life!.talks = 2;
  enterArea(w, player(w), OVERWORLD_ID, player(w).x + 2600, player(w).y);
  frames(w, 40);
  assert.ok(!w.actors.some((a) => a.journey === j.key) && !w.travel!.out.some((q) => q.key === j.key), "let go");
  // ---- and is by the road again when they have gone on, and on their next journey
  w.day = (t + 200) / DAY_SECONDS; standBy(w, j, t + 200, 170); frames(w, 2);
  const again = w.actors.filter((a) => a.journey === j.key && a.life).map((a) => `${a.id} ${a.person!.name}`);
  assert.deepEqual(again.sort(), [...names].sort());
  assert.equal(w.actors.find((a) => a.id === driver.id)!.life!.talks, 2, "and they remember who they talked to");
  const crew = crewOf(SEED, j), next = [6, 7, 8, 9].map((n) => journeyOf(SEED, `elms_carrier.${n}`)!).find((q) => crewOf(SEED, q) === crew)!, k = roadSeg(next);
  w.day = (next.segs[k].t0 + 60) / DAY_SECONDS; standBy(w, next, next.segs[k].t0 + 60, 170); frames(w, 2);
  assert.deepEqual(w.actors.filter((a) => a.journey === next.key && a.life).map((a) => `${a.id} ${a.person!.name}`).sort(), [...names].sort(), "the same people on the same errand");
});

test("on the road the line goes along together: the horses in front of the wagon, its driver up, those on foot beside it, and nobody jumps", () => {
  for (const key of ["elms_carrier.5", "golems_sun.2", "north_cattle.2", "south_patrol.2", "post_north.9", "coast_cloth.2"]) {
    const j = journeyOf(SEED, key)!, i = roadSeg(j, (k) => k > 0) < 0 ? roadSeg(j) : roadSeg(j, (k) => k > 0), { w, P, cast } = beside(key, j.segs[i].t0 + 100, 200), area = getArea(w, OVERWORLD_ID);
    let was = new Map(cast().map((a) => [a.id, { x: a.x, y: a.y }]));
    const from = { ...whereAt(SEED, j, P.t) };
    for (let f = 0; f < 600; f++) {
      if (f % 30 === 0) standBy(w, j, P.t, 200);
      frames(w, 1);
      for (const a of cast()) {
        const p = was.get(a.id)!, step = Math.hypot(a.x - p.x, a.y - p.y);
        assert.ok(step < 4 + (a.riding ? 9 : 0), `${key}: ${a.id} went ${step.toFixed(1)} px in a tick`);
        if (a.life && !a.riding) assert.ok(boxFree(area, a.x, a.y, [], [6, 3]), `${key}: ${a.id} is in something`);
        if (a.riding) { const m = actorById(w, a.riding)!; assert.ok(Math.hypot(a.x - m.x, a.y - m.y) < 22, `${a.id} sits on ${m.id}`); }
      }
      was = new Map(cast().map((a) => [a.id, { x: a.x, y: a.y }]));
    }
    const to = whereAt(SEED, j, P.t), rail = j.segs[i].route.rail;
    assert.ok(to.u - from.u > j.party.pace * 8, `${key} went ${Math.round(to.u - from.u)} px in ten seconds`);
    assert.ok(clockAt(w.day) - P.t < 2.5, `${key} keeps its time (${(clockAt(w.day) - P.t).toFixed(1)} s late)`);
    for (const a of cast()) assert.ok(nearestAlong(rail, a, Math.max(0, to.u - 400), to.u + 60).d < 60, `${key}: ${a.id} keeps to the road`);
    for (const a of cast()) if (a.beast && a.beast.tack === "harness") { const rig = cast().filter((q) => q.rig).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0]; assert.ok(Math.hypot(rig.x - a.x, rig.y - a.y) < 62, `${key}: ${a.id} is hitched`); }
  }
});

// ------------------------------------------------------------------ where they stop
test("a night by the road: they pull off it, see to the horses, light a fire, put up what tents they have, eat, sleep, and are away in the morning", () => {
  const { j, i } = withStop(["silver_west", "north_iron", "selhaven_cloth"], (s) => s.kind === "halt" && s.night), s = j.segs[i], { pitch } = pitchFor(SEED, j, i);
  const { w, P, cast } = beside(j.key, s.t0 - 4, 190), area = getArea(w, OVERWORLD_ID), rail = s.route.rail, tents = () => w.actors.filter((a) => a.journey === j.key && a.rig?.what === "tent");
  const fire = () => area.prop(pitch.fire)!.lit, people = () => cast().filter((a) => a.life), beasts = () => cast().filter((a) => a.beast);
  assert.ok(!fire() && !tents().length, "on the road: nothing yet");
  assert.ok(people().some((a) => a.riding));
  // ---- settled, over supper
  const supper = Math.min(s.t0 + 2.4 * HOUR, clockAt(Math.floor(s.t0 / DAY_SECONDS)) + 21 * HOUR);
  jumpTo(w, supper);
  assert.ok(fire(), "there is a fire");
  assert.equal(tents().length, Math.min(j.party.tents, pitch.tents.length), "and their tents are up");
  assert.ok(tents().every((t) => t.rig!.full === 3 && nearestAlong(rail, t).d > 60));
  assert.ok(people().every((a) => !a.riding), "nobody is still up on a horse");
  assert.ok(people().filter((a) => Math.hypot(a.x - pitch.x, a.y - pitch.y) < 60).length >= people().length / 2, "most of them are round it");
  for (const b of beasts()) { assert.equal(b.beast!.tack, "halter", "out of harness"); assert.ok(nearestAlong(rail, b).d > 60, `${b.id} is off the road`); }
  const spots = cast().map((a) => [a.x, a.y] as const);
  spots.forEach(([x, y], k) => spots.slice(k + 1).forEach(([x2, y2]) => assert.ok(Math.hypot(x - x2, y - y2) > 7, "nobody is standing on anybody")));
  // ---- the dead of night
  jumpTo(w, clockAt(Math.floor(s.t0 / DAY_SECONDS) + 1) + 1.5 * HOUR);
  const asleep = people().filter((a) => a.offstage || a.life!.pose === "lie"), up = people().filter((a) => !asleep.includes(a));
  assert.ok(asleep.length >= 2 && up.length === 1, `${asleep.length} asleep, ${up.length} on watch`);
  assert.ok(Math.hypot(up[0].x - pitch.x, up[0].y - pitch.y) < 70 && fire(), "and the watch is by the fire");
  assert.match(travelDoing(w, up[0]), /camped|warming|standing|for the night/);
  // ---- and off again: packed up, everyone where they belong, and on time
  w.day = (s.t1 - 42) / DAY_SECONDS;
  frames(w, 60 * 41);
  assert.ok(!tents().length, "the tents are down");
  assert.ok(people().some((a) => a.riding), "the driver is up");
  frames(w, 60 * 22);
  assert.equal(P.going || w.travel!.out.find((q) => q.key === j.key)!.going, true);
  const Q = w.travel!.out.find((q) => q.key === j.key)!;
  assert.ok(!fire(), "the fire is out"); assert.ok(clockAt(w.day) - Q.t < 4, `${(clockAt(w.day) - Q.t).toFixed(1)} s late`);
  assert.ok(whereAt(SEED, j, Q.t).u > spanOf(SEED, j, i + 1)[0] + 60, "and they are on their way");
});

test("noon by the road: the wagon stands off it, its horses at grass in their harness, and everybody has something to eat", () => {
  const { j, i } = withStop(["elms_carrier", "selhaven_cloth", "silver_west"], (s) => s.kind === "halt" && !s.night), s = j.segs[i];
  const { cast } = beside(j.key, (s.t0 + s.t1) / 2, 190), rail = s.route.rail;
  assert.ok(cast().some((a) => a.life && ["eat", "sup", "sit"].includes(a.life.pose)));
  for (const a of cast()) {
    if (a.beast?.tack === "harness") assert.ok(["graze", "stand", "rest"].includes(a.beast.state));
    if (a.rig) assert.ok(nearestAlong(rail, a).d > 30, "clear of whoever else is going by");
    if (a.life) assert.ok(!a.riding);
  }
});

test("in a town they unload, see to their beasts and have the day to themselves; the stalls and the inn have them, and they leave with what they came for", () => {
  const { w, j, cast } = beside("elms_carrier.5", journeyOf(SEED, "elms_carrier.5")!.segs.find((s) => s.kind === "stay" && s.place === "westwake.yard")!.t0 + 4, 120);
  const s = j.segs.find((q) => q.kind === "stay" && q.place === "westwake.yard")!, wagon = () => cast().find((a) => a.rig)!, area = getArea(w, OVERWORLD_ID);
  const load = wagon().rig!.load;
  assert.equal(wagon().rig!.full, 3, "it comes in loaded");
  jumpTo(w, s.t0 + 150);
  assert.equal(wagon().rig!.full, 0, "and is empty once the store has it"); assert.ok(wagon().rig!.parked);
  const beasts = cast().filter((a) => a.beast);
  assert.ok(beasts.every((b) => b.beast!.tack === "halter" && Math.hypot(b.x - wagon().x, b.y - wagon().y) > 14));
  // about the town: each at a place of its own, and no two at one
  const places = new Set<string>();
  for (let t = s.t0 + 160; t < s.t1 - 130; t += 23) {
    jumpTo(w, t);
    for (const a of cast().filter((q) => q.life && !q.offstage)) {
      if (a.life!.spot) { places.add(a.life!.spot); assert.equal(w.actors.filter((q) => q.life?.spot === a.life!.spot && q.life!.room === a.life!.room && !q.offstage && q.journey).length, 1, a.life!.spot!); }
      assert.ok(a.life!.pose === "sit" || a.life!.spot || boxFree(area, a.x, a.y, [], [5, 3]), `${a.id} at ${hourAt(t).toFixed(1)}`);
    }
  }
  assert.ok(places.size >= 2, `${[...places]}`);
  jumpTo(w, s.t1 - 6);
  assert.equal(wagon().rig!.full, 3); assert.notEqual(wagon().rig!.load, load, "something else goes back");
  assert.ok(!wagon().rig!.parked && cast().filter((a) => a.beast).every((b) => b.beast!.tack === "harness"));
});

test("nobody comes out of nothing in a street the golem is in: whoever stops in a town is there as soon as the golem is near the town", () => {
  // (a caravan whose wagons stand in the low yard, its people all over the town: the golem walks across the square from the west)
  const { j, i } = withStop(["north_iron"], (s) => s.kind === "stay" && s.place === "westwake.yard" && s.t1 - s.t0 > 3 * HOUR), s = j.segs[i], t = (s.t0 + s.t1) / 2;
  for (const old of [false, true]) {
    const w = createWorld(SEED), pl = player(w), yard = whereAt(SEED, j, t), stall = spotsIn(getArea(w, OVERWORLD_ID), ZONE.westwake).find((p) => p.id.startsWith("stall."))!;
    enableLod(w); enableTravel(w);
    w.day = t / DAY_SECONDS;
    enterArea(w, pl, OVERWORLD_ID, stall.x - 260, stall.y - 60);
    assert.ok(Math.hypot(yard.x - pl.x, yard.y - pl.y) > 640, "the yard is a long way from the square");
    // (a save from before this rule: the next look round is not due yet, and is made all the same)
    if (old) { const T = w.travel!; delete T.towns; T.next = w.time + 60; T.x = pl.x; T.y = pl.y; T.clock = clockAt(w.day); }
    const shown = () => new Set(w.actors.filter((a) => a.journey && !a.offstage && Math.abs(a.x - pl.x) < 320 && Math.abs(a.y - pl.y) < 180).map((a) => a.id));
    const about = () => new Set(w.actors.map((a) => a.id));
    frames(w, 1);
    assert.ok(w.travel!.out.some((P) => P.key === j.key), `${j.key} is in town${old ? ", in an old save" : ""}`);
    let had = about();
    for (let n = 0; n < 480; n++) {
      frames(w, 1, { ix: 1, iy: 0, use: false });
      for (const id of shown()) assert.ok(had.has(id), `${id} came out of nothing after ${(n / 60).toFixed(1)} s`);
      had = about();
    }
  }
});

test("what is kept at home stands there until it goes out again, and the next journey has it as it is", () => {
  const j = journeyOf(SEED, "dale_wool.3")!, last = j.segs[j.segs.length - 1], next = journeyOf(SEED, "dale_wool.4")!;
  assert.ok(last.kind === "stay" && last.last && Math.abs(next.t0 - j.t1) < 1, "one takes over from the other");
  const { w, cast } = beside(j.key, j.t1 - 3, 110);
  const cart = cast().find((a) => a.rig)!, at = { x: cart.x, y: cart.y, id: cart.id };
  frames(w, 60 * 6);
  const now = w.actors.find((a) => a.id === at.id)!;
  assert.equal(now.journey, next.key);
  assert.ok(Math.hypot(now.x - at.x, now.y - at.y) < 2, "and it has not stirred");
  assert.equal(w.travel!.out.filter((q) => q.key.startsWith("dale_wool.")).length, 1);
});

// ------------------------------------------------------------------ and when something happens to them
test("a golem in front of the horses holds a wagon up: the driver has something to say, and then goes round it, and makes up the time", () => {
  const j = journeyOf(SEED, "selhaven_cloth.4")!, i = roadSeg(j), { w, P } = beside(j.key, j.segs[i].t0 + 200, 60), rail = j.segs[i].route.rail, pl = player(w);
  const at = whereAt(SEED, j, P.t), p = along(rail, at.u + 60);
  pl.x = p.x + p.dy * 14; pl.y = p.y - p.dx * 14; // (in their lane)
  const t0 = P.t; let held = 0, called = "", clear = true;
  for (let f = 0; f < 60 * 16; f++) {
    frames(w, 1);
    const wagon = P.ids.map((id) => actorById(w, id)).find((a) => a?.rig)!, horses = P.ids.map((id) => actorById(w, id)).filter((a) => a?.beast);
    if (Math.hypot(wagon.vx, wagon.vy) < 0.5) held++;
    for (const h of horses) if (Math.hypot(h!.x - pl.x, h!.y - pl.y) < 7) clear = false;
    for (const e of said(w)) if (P.ids.includes(e.folk) && e.urgent) called ||= e.line;
  }
  assert.ok(held > 60 * 2 && held < 60 * 9, `held up for ${(held / 60).toFixed(1)} s`);
  assert.ok(called, "the driver calls out");
  assert.ok(clear, "and nobody is driven over");
  assert.ok(whereAt(SEED, j, P.t).u > at.u + 130, "they get by");
  const late = clockAt(w.day) - P.t;
  standBy(w, j, P.t, 170); frames(w, 60 * 12);
  assert.ok(P.t > t0 && clockAt(w.day) - P.t < late, "and are making up the time");
});

test("struck, a horse shies and a wagon is none the worse; it is somebody's, and the party stops for it", () => {
  const j = journeyOf(SEED, "elms_carrier.5")!, i = roadSeg(j), { w, P, cast } = beside(j.key, j.segs[i].t0 + 300, 120);
  const horse = cast().find((a) => a.beast)!, wagon = cast().find((a) => a.rig)!;
  strikeProperty(w, horse);
  assert.equal(horse.beast!.state, "shy"); assert.equal(horse.hp, undefined);
  assert.ok(said(w).some((e) => P.ids.includes(e.folk) && e.urgent), "its driver has something to say");
  const t = P.t; frames(w, 30);
  assert.ok(P.t - t < 0.1, "nobody goes on while a horse is rearing");
  frames(w, 60 * 4);
  assert.notEqual(horse.beast!.state, "shy"); assert.ok(P.t > t, "and then they do");
  strikeProperty(w, wagon);
  assert.equal(wagon.hp, undefined); assert.ok(actorById(w, wagon.id));
});

test("whoever dies on the road is not on it again: the rest go on without them, and somebody else has their work the next time", () => {
  const j = journeyOf(SEED, "elms_carrier.5")!, i = roadSeg(j), { w, P, cast } = beside(j.key, j.segs[i].t0 + 300, 170);
  const mate = cast().find((a) => a.life && !a.riding)!, driver = cast().find((a) => a.riding)!, name = driver.person!.name;
  const kill = (a: Actor) => { w.flags.add(slainFlag(a.id)); w.actors = w.actors.filter((q) => q !== a); frames(w, 1); };
  kill(driver);
  assert.equal(P.ids.filter((id) => !id).length, 1);
  frames(w, 60 * 14);
  assert.equal(mate.riding, cast().find((a) => a.rig)!.id, "the mate has the reins");
  const at = P.t; frames(w, 60 * 3); assert.ok(P.t - at > 2, "and they go on");
  // out of sight and back: still without
  enterArea(w, player(w), OVERWORLD_ID, player(w).x + 2600, player(w).y); frames(w, 40);
  w.day += 60 / DAY_SECONDS; standBy(w, j, clockAt(w.day), 170); frames(w, 2);
  const back = w.travel!.out.find((q) => q.key === j.key)!;
  assert.ok(!back.ids.includes(driver.id) && !actorById(w, driver.id));
  // the next journey that crew makes has a new driver
  const crew = crewOf(SEED, j), next = [6, 7, 8, 9].map((n) => journeyOf(SEED, `elms_carrier.${n}`)!).find((q) => crewOf(SEED, q) === crew)!, k = roadSeg(next);
  w.day = (next.segs[k].t0 + 60) / DAY_SECONDS; standBy(w, next, next.segs[k].t0 + 60, 170); frames(w, 2);
  const now = w.travel!.out.find((q) => q.key === next.key)!;
  assert.ok(now.ids.every((id) => id) && !now.ids.includes(driver.id));
  assert.ok(now.ids.some((id) => id === `${driver.id}.g1` && actorById(w, id)!.person!.name !== undefined), `${name}'s work is somebody else's`);
  // ---- and when nobody is left, nobody comes
  for (const id of now.ids) { const a = actorById(w, id); if (a?.life) kill(a); }
  enterArea(w, player(w), OVERWORLD_ID, player(w).x + 2600, player(w).y); frames(w, 40);
  standBy(w, next, clockAt(w.day), 170); frames(w, 40);
  assert.ok(!w.travel!.out.some((q) => q.key === next.key), "an empty wagon does not drive itself to Westwake");
});

// ------------------------------------------------------------------ the clock, and saves
test("a jump of the clock puts everybody where they would have got to; off the overworld the roads are empty", () => {
  const j = journeyOf(SEED, "coast_cloth.2")!, i = roadSeg(j), { w, P } = beside(j.key, j.segs[i].t0 + 60, 170);
  const was = whereAt(SEED, j, P.t);
  jumpTo(w, j.segs[i].t0 + 86);
  const Q = w.travel!.out.find((q) => q.key === j.key)!, now = whereAt(SEED, j, Q.t);
  assert.ok(Math.abs(now.u - was.u - 26 * j.party.pace) < 40, `${Math.round(now.u - was.u)} px on`);
  assert.ok(Q.ids.every((id) => { const a = actorById(w, id)!; return Math.hypot(a.x - now.x, a.y - now.y) < lengthOf(j.party) + 60; }));
  const woke = player(createWorld(SEED)); // (underground, where the game begins)
  assert.notEqual(woke.area, OVERWORLD_ID);
  enterArea(w, player(w), woke.area, woke.x, woke.y);
  frames(w, 3);
  assert.ok(!w.travel!.out.length && !w.actors.some((a) => a.journey));
});

test("saved with parties on the road, they are on it when it is loaded, and go on exactly as they would have", () => {
  for (const [key, at] of [["elms_carrier.5", 300], ["coast_cloth.2", 200]] as const) {
    const j = journeyOf(SEED, key)!, i = roadSeg(j), { w } = beside(key, j.segs[i].t0 + at, 170);
    frames(w, 200);
    const a = deserialize(JSON.parse(JSON.stringify(serialize(w)))), b = deserialize(JSON.parse(JSON.stringify(serialize(a))));
    assert.deepEqual(JSON.parse(JSON.stringify(a.travel)), JSON.parse(JSON.stringify(w.travel)), "the parties are as they were");
    assert.deepEqual(a.actors.filter((q) => q.journey).map((q) => [q.id, q.x, q.y, q.riding]), w.actors.filter((q) => q.journey).map((q) => [q.id, q.x, q.y, q.riding]));
    for (const q of [a, b]) { enableLod(q); enableTravel(q); frames(q, 400); }
    assert.equal(JSON.stringify(serialize(a)), JSON.stringify(serialize(b)), "the same from the same save");
  }
});

test("a save from before there were travellers has nobody out; one from when the roads were laid otherwise drops who is on a journey that is not any more", () => {
  const { w } = beside("elms_carrier.5", journeyOf(SEED, "elms_carrier.5")!.segs[1].t0 - 200, 170), now = JSON.parse(JSON.stringify(serialize(w)));
  // (v62 had no such people, and no such field)
  const old = { ...now, version: 62, actors: now.actors.filter((a: Actor) => !a.journey) }; delete old.travel;
  const back = deserialize(old);
  assert.equal(back.travel, null); assert.ok(!back.actors.some((a) => a.journey));
  const odd = JSON.parse(JSON.stringify(now).split("elms_carrier.5").join("no_such_trip.5")), swept = deserialize(odd);
  assert.ok(!swept.travel!.out.some((P) => P.key.startsWith("no_such")) && !swept.actors.some((a) => a.journey?.startsWith("no_such")));
});

test("the same save and the same hands on the keys give the same road at 1x and at 8x, whatever the frame rate", () => {
  const j = journeyOf(SEED, "coast_cloth.2")!, i = roadSeg(j, (k) => k > 0), { w } = beside(j.key, j.segs[i].t0 + 120, 60), save = JSON.stringify(serialize(w));
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]], stream = (t: number): TickInput => { const d = DIRS[Math.floor(t / 90) % 4]; return { ix: d[0], iy: d[1], use: t % 300 === 299 }; };
  const run = (speed: number, rate: number[]) => { const q = deserialize(JSON.parse(save)); enableLod(q); enableTravel(q); assert.equal(playStream(q, stream, 900, speed, rate), 900); return JSON.stringify(serialize(q)); };
  const at1 = run(1, [1 / 60]);
  assert.equal(run(8, [0.013, 0.021, 1 / 60, 0.04, 0.009]), at1);
  assert.ok(JSON.parse(at1).travel.out.some((P: PartyState) => P.key === j.key), "and there was somebody on it");
});

// ------------------------------------------------------------------ what it is to be one of them
test("a traveller is nobody's neighbour: no home, no hours, not counted with the town, and a golem can talk to them", () => {
  const j = journeyOf(SEED, "sellswords.2")!, i = roadSeg(j), { w, P, cast } = beside(j.key, j.segs[i].t0 + 120, 170);
  for (const a of cast()) {
    assert.equal(partyOf(w, a), P); assert.equal(a.person!.home, ""); assert.equal(a.life!.act, "travel");
    assert.ok(!a.life!.plan?.length, "no day of their own but the road's");
  }
  assert.ok(nearestParty(w, player(w), false)); assert.ok(nearestParty(w, player(w), true));
});

slow("a whole day at the crossroads: parties come and go, nobody is lost, and nobody is left behind", () => {
  const w = createWorld(SEED), x = 1984 * 16, y = 1166 * 16;
  enableLod(w); enableTravel(w);
  enterArea(w, player(w), OVERWORLD_ID, x, y);
  w.day = 9 + 6 / 24;
  const seen = new Set<string>();
  let most = 0;
  for (let f = 0; f < 60 * 60 * 14; f += 4) {
    frames(w, 1); w.day += 3 / 60 / DAY_SECONDS; // (four times as fast: they catch up, as they would after being held up)
    w.events = [];
    if (f % 600) continue;
    for (const P of w.travel!.out) seen.add(P.key);
    most = Math.max(most, w.actors.filter((a) => a.journey).length);
    for (const a of w.actors) if (a.journey) assert.ok(w.travel!.out.some((P) => P.ids.includes(a.id) || a.id.startsWith(`trv.${P.key}.tent`)), `${a.id} belongs to nobody`);
  }
  assert.ok(seen.size > 12, `${seen.size} parties came by`);
  assert.ok(most < 90, `${most} travellers at once`);
});

test("people on foot keep out from between somebody else's horses, and go on beside them", () => {
  // three on their way to the harvest and a grain wagon, at one pace on one road
  const j = journeyOf(SEED, "harvest_hands.2")!, i = 2, s = j.segs[i], { w, P } = beside(j.key, s.t1 - 45, 200);
  let near = 0;
  for (let f = 0; f < 60 * 28; f++) {
    frames(w, 1);
    if (f < 240 || !P.going) continue;
    for (const Q of w.travel!.out) if (Q !== P) for (const a of Q.ids) {
      const x = actorById(w, a);
      if (x && (x.beast || x.rig) && !x.offstage) for (const id of P.ids) { const m = actorById(w, id)!; if (!m.offstage && Math.hypot(m.x - x.x, m.y - x.y) < 60) { near++; assert.ok(Math.hypot(m.x - x.x, (m.y - x.y) * 1.4) > 9, `${id} is in among ${a}`); } }
    }
  }
  assert.ok(near > 200, "they had company");
});

test("a caravan goes round the golem wagon after wagon, all on one side, and over nobody's feet", () => {
  const j = journeyOf(SEED, "coast_cloth.2")!, i = roadSeg(j), { w, P } = beside(j.key, j.segs[i].t0 + 240, 60), rail = j.segs[i].route.rail, pl = player(w);
  const at = whereAt(SEED, j, P.t), p = along(rail, at.u + 60), past = new Map<string, number>();
  pl.x = p.x + p.dy * 14; pl.y = p.y - p.dx * 14;
  const spot = { x: pl.x, y: pl.y };
  for (let f = 0; f < 60 * 45; f++) {
    frames(w, 1);
    for (const id of P.ids) {
      const a = actorById(w, id);
      if (!a?.beast && !a?.rig) continue;
      const n = nearestAlong(rail, a, at.u - 400, at.u + 900), q = along(rail, n.u), g = nearestAlong(rail, spot, at.u - 400, at.u + 900);
      assert.ok(Math.hypot(a.x - pl.x, a.y - pl.y) > 9, `${id} goes over the golem`);
      if (Math.abs(n.u - g.u) < 4) past.set(id, Math.sign((a.x - spot.x) * -q.dy + (a.y - spot.y) * q.dx));
    }
  }
  const wagons = P.ids.filter((id) => actorById(w, id)?.rig);
  assert.ok(wagons.length >= 2 && wagons.every((id) => past.has(id)), `${[...past.keys()].filter((id) => wagons.includes(id)).length} of ${wagons.length} wagons are by`);
  assert.equal(new Set(past.values()).size, 1, "all on the one side");
});

test("on a narrow bridge there is no way round: they call out, and call out again, and in the end come on at a crawl", () => {
  const j = journeyOf(SEED, "fair_dealer.5")!, area = getArea(createWorld(SEED), OVERWORLD_ID);
  // the first place on their way where there is no room to either side of whoever stands in the middle
  let found: { i: number; u: number } | null = null;
  j.segs.forEach((s, i) => {
    if (found || s.kind !== "road") return;
    const [a, b] = spanOf(SEED, j, i);
    for (let u = a + 300; u < b - 300 && !found; u += 16) { const p = along(s.route.rail, u); if ([20, 28, 36, 44, 52, 60, 68].every((o) => [o, -o].every((k) => !boxFree(area, p.x - p.dy * k, p.y + p.dx * k, [], [14, 6])))) found = { i, u }; }
  });
  assert.ok(found, "there is such a place on the way");
  const { i, u } = found as { i: number; u: number }, s = j.segs[i], [a, b] = spanOf(SEED, j, i), t = s.t0 + ((u - 90 - a) / (b - a)) * (s.t1 - s.t0);
  const { w, P } = beside(j.key, t, 0), pl = player(w), p = along(s.route.rail, u);
  pl.x = p.x; pl.y = p.y;
  let calls = 0, stood = 0, first = Infinity;
  for (let f = 0; f < 60 * 40; f++) {
    frames(w, 1);
    const wagon = P.ids.map((id) => actorById(w, id)).find((q) => q?.rig)!;
    if (Math.hypot(wagon.vx, wagon.vy) < 0.5) stood++; else if (stood > 60 && first === Infinity) first = f / 60;
    calls += said(w).filter((e) => P.ids.includes(e.folk) && e.urgent).length;
  }
  assert.ok(calls >= 3, `called out to ${calls} times`);
  assert.ok(stood > 60 * 18, `stood for ${(stood / 60).toFixed(0)} s`);
  assert.ok(first < 32, "and then came on all the same");
});

test("what they say of where they are going fits the window, whatever the place and whatever they carry", () => {
  for (const t of TRIPS) for (let n = 1; n < 3; n++) { const j = journeyOf(SEED, `${t.id}.${n}`)!; for (const s of j.segs) for (const line of tripLines(SEED, j.key, (s.t0 + s.t1) / 2)) assert.equal(layoutDialogue([{ text: line }]).length, 1, `${j.key}: ${line}`); }
});
