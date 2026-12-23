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
import { nearestFree } from "../src/game/sim/collision";
import { advanceDayTo } from "../src/game/sim/daytime";
import { teleportTo } from "../src/game/sim/debug";
import { isFolk, turnHostile } from "../src/game/sim/folk";
import { serialize } from "../src/game/world/save";
import { actorById, createWorld, getArea, player, type Actor, type World } from "../src/game/world/world";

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

test("walking, the golem is stopped by a guard who is after it; at a run it goes through; a guard golem stops both", () => {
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

test("somebody calm steps aside for the golem; with nowhere to step they are squeezed past; whoever overlaps can always get out", () => {
  const { w, pl, them: [m], x } = street(MAN);
  let i = 0;
  for (; i < 60 * 5 && pl.x < x + 60; i++) frame(w, RIGHT);
  assert.ok(pl.x >= x + 60, "past them");
  // held in place, as if there were nowhere to go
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
