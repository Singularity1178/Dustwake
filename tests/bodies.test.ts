// Bodies in each other's way (sim/bodies.ts, content/bodies.ts; docs/sim/bodies.md): the golem is stopped by people and
// creatures, runs through whoever is lighter than it and not through a guard golem, can never be walled in by them; and
// nobody ends up standing in anybody else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { events, frame, giveEnergy } from "./helpers";
import { OVER, WESTWAKE, townStart } from "./support/places";
import { BUILDS, BUILD_BY_ARCHETYPE, BUILD_BY_DEFINITION, HEFT } from "../src/game/content/bodies";
import { ACTORS } from "../src/game/content/actors";
import { ARCHETYPES } from "../src/game/content/folk";
import { bodied, buildOf, outweighs, touching } from "../src/game/sim/bodies";
import { boxFree, nearestFree } from "../src/game/sim/collision";
import { advanceDayTo } from "../src/game/sim/daytime";
import { teleportTo } from "../src/game/sim/debug";
import { isFolk, turnHostile } from "../src/game/sim/folk";
import { serialize } from "../src/game/world/save";
import { spotIn } from "../src/game/world/zones";
import { actorById, createWorld, getArea, makeActor, player, type Actor, type World } from "../src/game/world/world";
import { T, TS } from "../src/game/content/tiles";
import { assignJob } from "../src/game/sim/jobs";

/** Open street in Westwake at noon with the golem in it and nobody else about but those named, who are put to its right. */
function street(...ids: string[]): { w: World; pl: Actor; them: Actor[]; x: number; y: number } {
  const w = createWorld(7), a = getArea(w, OVER), s = townStart(w), pl = player(w);
  teleportTo(w, pl, OVER, s.x, s.y); advanceDayTo(w, 12); frame(w); events(w);
  // a clear run of ground, 90 px of it
  let at = { x: s.x, y: s.y };
  search: for (let r = 0; r < 240; r += 8) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r]]) {
    let ok = true;
    for (let i = -16; i <= 96 && ok; i += 4) for (const j of [-14, 0, 14]) { const f = nearestFree(a, s.x + dx + i, s.y + dy + j, [], [10, 5]); if (!f || Math.hypot(f.x - s.x - dx - i, f.y - s.y - dy - j) > 0.5) { ok = false; break; } }
    if (ok) { at = { x: s.x + dx, y: s.y + dy }; break search; }
  }
  const them = ids.map((id) => actorById(w, id)!);
  w.actors = w.actors.filter((x) => x === pl || them.includes(x));
  them.forEach((x, i) => { x.area = OVER; x.x = at.x + 34; x.y = at.y + i * 0.5; hold(x); });
  pl.x = at.x; pl.y = at.y; pl.vx = pl.vy = 0;
  giveEnergy(pl);
  return { w, pl, them, x: at.x, y: at.y };
}
/** Stand where they are, for as long as the test needs. */
function hold(a: Actor) {
  if (!a.life) return; // (a beast or a hauler: kept still by the test that needs it)
  const L = a.life!;
  L.state = "do"; L.path = []; L.goal = { x: a.x, y: a.y, facing: "left" }; L.chat = null; L.pose = "stand"; delete L.on;
}
const RIGHT = { ix: 1, iy: 0, use: false }, RUN = { ...RIGHT, sprint: true };
const first = (w: World, archetype: string) => w.actors.find((a) => isFolk(a) && a.person!.archetype === archetype && a.person!.zone === WESTWAKE)!.id;
const world = (() => { const w = createWorld(7); getArea(w, OVER); return w; })();
const MAN = first(world, "resident"), GUARD = first(world, "watch"), GOLEM = world.actors.find((a) => a.person?.archetype === "guard_golem")!.id;

test("every kind of body has a build; a run goes through the lighter and nobody else", () => {
  for (const id of Object.keys(BUILD_BY_DEFINITION)) assert.ok(ACTORS[id], `${id} is an actor`);
  for (const id of Object.keys(BUILD_BY_ARCHETYPE)) assert.ok(ARCHETYPES[id], `${id} is a trade`);
  assert.ok(BUILDS.guardGolem.heft > BUILDS.maintainer.heft && BUILDS.maintainer.heft > HEFT.person);
  const pl = player(world);
  assert.ok(outweighs(pl, actorById(world, GUARD)!) && outweighs(pl, actorById(world, MAN)!));
  assert.ok(!outweighs(pl, actorById(world, GOLEM)!) && !outweighs(actorById(world, GUARD)!, pl));
});

test("walking, a guard who is after it holds the golem back; at a run it goes through; a guard golem holds it either way", () => {
  for (const [who, sprint, through] of [[GUARD, false, false], [GUARD, true, true], [GOLEM, false, false], [GOLEM, true, false]] as const) {
    const { w, pl, them: [g], x } = street(who);
    turnHostile(w, g, pl);
    let deepest = Infinity;
    for (let i = 0; i < 60; i++) {
      // pinned there, squared up to it
      g.x = x + 34; g.life!.fight!.swing = -1; g.life!.fight!.cool = 9;
      frame(w, sprint ? RUN : RIGHT);
      deepest = Math.min(deepest, Math.hypot(pl.x - g.x, pl.y - g.y));
      if (!through) assert.ok(pl.x < x + 34, `${who} ${sprint}: held at ${i}`);
    }
    if (through) assert.ok(pl.x > x + 44, `${who}: through (${(pl.x - x).toFixed(1)})`);
    else assert.ok(deepest > 5, `${who} ${sprint}: ${deepest}`);
  }
});

test("the golem gets past somebody calm, even one who is put back where they stood; whoever overlaps can always get out", () => {
  const { w, pl, them: [m], x } = street(MAN);
  let i = 0;
  for (; i < 60 * 5 && pl.x < x + 60; i++) frame(w, RIGHT);
  assert.ok(pl.x >= x + 60, "past them");
  // put back every step, as if they could not be moved
  const b = street(MAN);
  for (i = 0; i < 60 * 6 && b.pl.x < b.x + 60; i++) { frame(b.w, RIGHT); b.them[0].x = b.x + 34; b.them[0].y = b.y; hold(b.them[0]); }
  assert.ok(b.pl.x >= b.x + 60, "squeezed past");
  // on top of a guard golem: out by any side
  for (const [ix, iy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const c = street(GOLEM), g = c.them[0];
    turnHostile(c.w, g, c.pl);
    for (let k = 0; k < 90; k++) { g.x = c.x; g.y = c.y; g.life!.fight!.swing = -1; g.life!.fight!.cool = 9; if (!k) { c.pl.x = c.x + ix; c.pl.y = c.y + iy; } frame(c.w, { ix, iy, use: false }); }
    assert.ok(Math.hypot(c.pl.x - c.x, c.pl.y - c.y) > 6, `out by ${ix},${iy}`);
  }
  assert.ok(m);
});

test("people stacked in one spot come apart, the golem is not pushed about, and none of it is saved", () => {
  const ids = world.actors.filter((a) => isFolk(a) && a.person!.zone === WESTWAKE && a.person!.archetype === "resident").slice(0, 5).map((a) => a.id);
  const { w, pl, them, x, y } = street(...ids);
  const keys = Object.keys(serialize(w)).join();
  them.forEach((a) => { a.x = x + 34; a.y = y; hold(a); });
  for (let i = 0; i < 120; i++) { them.forEach((a) => { if (a.life!.state !== "do") hold(a); }); frame(w); }
  for (const a of them) for (const b of them) if (a !== b) assert.ok(!touching(a, b) || Math.hypot(a.x - b.x, a.y - b.y) > 5, `${a.id} in ${b.id}`);
  assert.deepEqual([pl.x, pl.y], [x, y]);
  assert.equal(Object.keys(serialize(w)).join(), keys);
});

test("a noon in the street: nobody on their feet stands in anybody else for long", () => {
  const w = createWorld(3), s = (getArea(w, OVER), townStart(w)), pl = player(w);
  teleportTo(w, pl, OVER, s.x, s.y); advanceDayTo(w, 12.5);
  const long = new Map<string, number>(); let worst = 0, pair = "";
  for (let i = 0; i < 60 * 40; i++) {
    frame(w); w.events.length = 0;
    if (i % 6) continue;
    const near = w.actors.filter((a) => a.area === OVER && a !== pl && bodied(a) && !buildOf(a).planted && isFolk(a) && a.life!.state === "do" && !a.life!.on && !a.life!.post && Math.hypot(a.x - pl.x, a.y - pl.y) < 260);
    for (const a of near) for (const b of near) if (a.id < b.id) {
      const k = `${a.id}|${b.id}`, n = Math.hypot(a.x - b.x, a.y - b.y) < 4 ? (long.get(k) ?? 0) + 0.1 : 0;
      long.set(k, n); if (n > worst) { worst = n; pair = k; }
    }
  }
  assert.ok(worst < 4, `${pair}: ${worst.toFixed(1)} s`);
});

test("the golem standing on somebody's way does not shut them in: they edge past it, and get where they were going", () => {
  const { w, pl, them: [a], x, y } = street("folk.res.1"), L = a.life!;
  // straight through where it stands, and on to the other side
  Object.assign(L, { state: "walk", goal: { x: x - 14, y, facing: "left" }, path: [{ x, y }, { x: x - 14, y }] });
  L.plan = "duty"; Object.assign(L, { duty: { act: "post", area: OVER, x: x - 14, y, facing: "left", until: w.day + 1 }, act: "post" });
  for (let t = 0; t < 12 && Math.hypot(a.x - x + 14, a.y - y) > 3; t += 1 / 60) frame(w);
  assert.ok(Math.hypot(a.x - x + 14, a.y - y) <= 3, `${a.x - x}, ${a.y - y}`);
  assert.deepEqual([pl.x, pl.y], [x, y], "and it was not moved");
});

// ---------------------------------------------------------------- pushing

/** Touching `b`, on its left, so that walking right is leaning on it at once. */
function against(pl: Actor, b: Actor) { pl.x = b.x - buildOf(pl).rx - buildOf(b).rx - 0.2; pl.y = b.y; pl.vx = pl.vy = 0; }
/** Keep a townsperson standing where they are: nothing else to be at, and a wait that never runs out. */
function still(a: Actor) {
  hold(a);
  const L = a.life!;
  L.duty = { act: "post", area: OVER, x: a.x, y: a.y, facing: "left", until: 1e9 };
  L.plan = "duty"; L.act = "post"; L.wait = 99;
}
/** Keep anything from moving itself, so that what it moves is what it was pushed. */
function rooted(w: World, a: Actor) {
  if (a.hauler) Object.assign(a.hauler, { state: "walk", daze: 99, up: 1, seen: w.time, path: [] });
  else if (a.animal) Object.assign(a.animal, { state: "idle", t: 0, dur: 99 });
  else if (a.life!.fight) Object.assign(a.life!.fight, { pace: 0, swing: -1, cool: 99 });
  else still(a);
}
/** How far (px) a walking golem pushes `id` in two seconds. */
function pushed(id: string, anger = false): number {
  const { w, pl, them: [b] } = street(id);
  still0(b);
  if (anger) turnHostile(w, b, pl);
  rooted(w, b); against(pl, b);
  const x = b.x;
  for (let i = 0; i < 120; i++) { rooted(w, b); frame(w, RIGHT); assert.ok(pl.x < b.x, `${id}: behind it at ${i}: ${(pl.x - x).toFixed(1)}, ${(pl.y - b.y).toFixed(1)} to ${(b.x - x).toFixed(1)} ${b.life?.state} ${b.life?.pose}`); }
  return b.x - x;
}
function still0(a: Actor) { if (a.life) still(a); }
const SHEEP = world.actors.find((a) => a.definition === "sheep")!.id;
const HAULER = world.actors.find((a) => a.definition === "labour_golem")!.id;

test("walked into, everybody calm is pushed along at one rate, whatever they weigh", () => {
  const far = [MAN, SHEEP, HAULER, GOLEM].map((id) => pushed(id));
  // (a px or so of slack: a sheep shies a step of its own besides)
  for (const d of far) assert.ok(d > 30 && d < 45 && Math.abs(d - far[0]) < 1.5, far.map((n) => n.toFixed(2)).join(" "));
});

test("somebody after the golem is pushed by their weight: a guard further than a guard golem", () => {
  const man = pushed(GUARD, true), golem = pushed(GOLEM, true), calm = pushed(MAN);
  assert.ok(golem < 4 && man > 15 && man < calm, `guard ${man.toFixed(1)}, guard golem ${golem.toFixed(1)}, calm ${calm.toFixed(1)}`);
});

test("a push is smooth: the golem goes at the pace of whoever it leans on, and it is no offence", () => {
  const { w, pl, them: [m] } = street(MAN);
  still(m); against(pl, m);
  const before = JSON.stringify([w.renown, [...w.flags], m.recall ?? null]);
  events(w);
  let last = pl.x, gap = m.x - pl.x;
  for (let i = 0; i < 90; i++) {
    still(m); frame(w, RIGHT);
    const step = pl.x - last; last = pl.x;
    if (i > 10) { assert.ok(step > 0.25 && step < 0.4, `step ${step}`); assert.ok(Math.abs(m.x - pl.x - gap) < 0.2); }
    gap = m.x - pl.x;
  }
  assert.ok(!m.reaction && !m.life!.fight);
  assert.equal(JSON.stringify([w.renown, [...w.flags], m.recall ?? null]), before);
  assert.deepEqual(events(w).filter((e) => e.t === "folkSay" && e.folk === m.id), []);
});

/** Walls on the given tiles of the street, and a check that nobody has ever been put into one. */
function walled(w: World, tiles: [number, number][]) {
  const a = getArea(w, OVER);
  for (const [tx, ty] of tiles) a.setTile(tx, ty, T.WALL);
  return (who: Actor[]) => { for (const b of who) assert.ok(boxFree(a, b.x, b.y, [], ACTORS[b.definition].body.box), `${b.id} in a wall at ${b.x}, ${b.y}`); };
}

test("against a wall somebody slides aside, and the golem gets by; nobody is pushed into it", () => {
  const { w, pl, them: [m], x, y } = street(MAN);
  const tx = Math.floor((x + 34) / TS) + 1, ty = Math.floor((y - 2) / TS);
  m.x = tx * TS - 5; // their back to it
  const sound = walled(w, [[tx, ty]]);
  still(m);
  for (let i = 0; i < 60 * 6 && pl.x < m.x - 1; i++) { still(m); frame(w, RIGHT); sound([m, pl]); }
  assert.ok(pl.x > x + 34 || Math.abs(m.y - y) > 3, `golem ${pl.x - x}, them ${m.x - x}, ${m.y - y}`);
});

test("in a passage one tile wide the golem pushes two to its end, then gets past them; nobody goes into a wall", () => {
  const ids = world.actors.filter((a) => isFolk(a) && a.person!.zone === WESTWAKE && a.person!.archetype === "resident").slice(0, 2).map((a) => a.id);
  const { w, pl, them: [p, q], x, y } = street(...ids);
  const ty = Math.floor((y - 2) / TS), t0 = Math.floor(x / TS) - 1, end = t0 + 6;
  const tiles: [number, number][] = [[end, ty]];
  for (let tx = t0; tx <= end; tx++) tiles.push([tx, ty - 1], [tx, ty + 1]);
  const sound = walled(w, tiles), mid = ty * TS + 10;
  pl.y = p.y = q.y = mid; p.x = x + 24; q.x = x + 40;
  still(p); still(q); against(pl, p);
  let both = false;
  for (let i = 0; i < 60 * 12 && pl.x < end * TS - 6; i++) {
    still(p); still(q);
    frame(w, RIGHT); sound([p, q, pl]);
    both ||= q.x > x + 44 && p.x > x + 30;
  }
  assert.ok(both, "one pushed into the next pushes it too");
  assert.ok(pl.x >= end * TS - 6, `past them to the end (${(end * TS - pl.x).toFixed(1)} short)`);
});

test("pushed off a post, a sentry walks back to it: a watchman and a guard golem alike", () => {
  for (const archetype of ["watch", "guard_golem"]) {
    const w = createWorld(7), a = getArea(w, OVER), pl = player(w), s = townStart(w);
    teleportTo(w, pl, OVER, s.x, s.y); advanceDayTo(w, 12); frame(w);
    const g = w.actors.find((b) => b.area === OVER && b.person?.archetype === archetype && b.life!.post && b.life!.state === "do")!;
    assert.ok(g, `a ${archetype} on a gate`);
    const post = { x: g.x, y: g.y };
    w.actors = w.actors.filter((b) => b === pl || b === g);
    // from whichever side there is room to
    const from = ([[-1, 0], [1, 0], [0, 1], [0, -1]] as const).find(([ix, iy]) =>
      [8, 16, 24].every((d) => boxFree(a, post.x - ix * d, post.y - iy * d) && boxFree(a, post.x + ix * d, post.y + iy * d)))!;
    assert.ok(from, `${archetype}: room at the post`);
    const [ix, iy] = from;
    teleportTo(w, pl, OVER, post.x - ix * 14, post.y - iy * 14);
    for (let i = 0; i < 90; i++) frame(w, { ix, iy, use: false });
    const off = Math.hypot(g.x - post.x, g.y - post.y);
    assert.ok(off > 10, `${archetype}: pushed (${off.toFixed(1)})`);
    teleportTo(w, pl, OVER, s.x, s.y);
    for (let i = 0; i < 60 * 30; i++) frame(w);
    assert.ok(Math.hypot(g.x - post.x, g.y - post.y) <= 3, `${archetype}: back (${Math.hypot(g.x - post.x, g.y - post.y).toFixed(1)})`);
  }
});

test("a hauler sunk on its stand keeps it", () => {
  const { w, pl, them: [h] } = street(HAULER);
  // (on its own stand: found anywhere else at night it would walk back there)
  const stand = spotIn(getArea(w, OVER), "stand.1", "westwake")!;
  h.x = stand.x; h.y = stand.y;
  Object.assign(h.hauler!, { state: "parked", up: 0, seen: w.time });
  advanceDayTo(w, 23);
  h.hauler!.seen = w.time;
  against(pl, h);
  const x = h.x;
  for (let i = 0; i < 150; i++) frame(w, RIGHT);
  assert.equal(h.x, x);
  assert.ok(pl.x > x, "and is squeezed past");
});

test("a powered worker is pushed like anybody, and goes on with its order; a dormant one is as solid as a chest", () => {
  for (const core of ["ruby_core", null] as const) {
    const { w, pl, x, y } = street();
    const a = makeActor("test.worker", "worker_golem", OVER, x + 34, y);
    a.kind = "npc"; a.powerCore = core;
    w.actors.push(a);
    against(pl, a);
    for (let i = 0; i < 60; i++) frame(w, RIGHT);
    if (!core) { assert.equal(a.x, x + 34); continue; }
    assert.ok(a.x > x + 45, `pushed (${a.x - x})`);
    assert.ok(assignJob(w, a, { kind: "walk", args: { area: OVER, x: x + 34, y } }));
    for (let i = 0; i < 60; i++) frame(w, RIGHT);
    pl.x = x - 8; pl.y = y;
    for (let i = 0; i < 60 * 10 && a.job?.status !== "done"; i++) frame(w);
    assert.equal(a.job?.status, "done");
    assert.ok(Math.hypot(a.x - x - 34, a.y - y) < 4);
  }
});
