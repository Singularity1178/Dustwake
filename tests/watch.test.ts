// The town watch (content/folk.ts: WATCH, sim/watch.ts, and the changing of the guard in sim/folk.ts): two sentries
// at each gate and three guards on the beats, relieved in turn, and a gate never left until the relief is there.
import { OVER } from "./support/places";
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();

import { WATCH } from "../src/game/content/folk";
import { companyOf, lampDuty, rosterAt } from "../src/game/sim/watch";
import { isFolk, planAt, spotById } from "../src/game/sim/folk";
import { stepWorld } from "../src/game/sim/step";
import { createWorld, getArea, player, enterArea, type Actor, type World } from "../src/game/world/world";
import { serialize, deserialize } from "../src/game/world/save";
import { advanceDayTo } from "../src/game/sim/daytime";
import { DAY_SECONDS } from "../src/game/content/daycycle";
import { DT } from "./helpers";
import { slow } from "./support/slow";

const POSTS = WATCH.gates.flat();
const guards = (w: World) => w.actors.filter((a) => isFolk(a) && a.person!.archetype === "watch");
const manning = (w: World, post: string) => guards(w).filter((a) => a.life!.post === post);

function town(hour: number, seed = 7): World {
  const w = createWorld(seed), a = getArea(w, OVER), s = spotById(a, "wander.sq.1")!;
  advanceDayTo(w, hour);
  enterArea(w, player(w), OVER, s.x, s.y);
  return w;
}
function run(w: World, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += DT) { stepWorld(w, DT); each?.(); w.events = []; }
}

test("the roster: two companies of seven; every turn two at each gate and three on the beats; all take their turn at both", () => {
  for (const routine of Object.keys(WATCH.start)) {
    const members = companyOf(routine);
    assert.equal(members.length, 7, routine);
    for (let watch = 0; watch < 14; watch++) {
      const posted = new Set<string>(), walked = new Set<string>();
      let before = rosterAt(members, watch, 0);
      for (let turn = 0; turn < WATCH.length / WATCH.turnHours; turn++) {
        const r = rosterAt(members, watch, turn);
        assert.deepEqual([r.gates.map((g) => g.length), r.beats.length], [[2, 2], 3]);
        assert.deepEqual([...r.gates.flat(), ...r.beats].sort(), [...members].sort(), "everyone has one place");
        if (turn) assert.equal(r.gates.filter((g, i) => g.join() !== before.gates[i].join()).length, 1, "one gate is relieved at a time");
        r.gates.flat().forEach((x) => posted.add(x)); r.beats.forEach((x) => walked.add(x)); before = r;
      }
      assert.equal(posted.size, 7, `watch ${watch}: all stand a gate`);
      assert.equal(walked.size, 7, `watch ${watch}: all walk a beat`);
    }
    assert.equal(members.filter((id) => lampDuty(id, routine, 3, 12)).length, 2, "two lamplighters");
  }
});

test("arriving at any hour finds both gates manned by two and three guards on the beats", () => {
  for (const hour of [0.5, 3.5, 6.5, 9.5, 12.5, 15.5, 18.5, 21.5]) {
    const w = town(hour); run(w, DT);
    for (const post of POSTS) assert.equal(manning(w, post).length, 1, `${hour}: ${post}`);
    assert.equal(guards(w).filter((a) => planAt(w, a).act === "patrol").length, 3, `${hour}: on the beats`);
  }
});

slow("two days of the watch: the gates change hands, never left before the relief is beside them, and the posts are not left empty", () => {
  let w = town(4);
  const last = new Map<string, Actor>(), changes = new Map<string, number>(), stood = new Map<string, Set<string>>();
  const empty = new Map<string, number>(), said = { off: 0, on: 0 };
  let longestEmpty = 0, ticks = 0, short = 0;
  const check = () => {
    ticks++;
    for (const e of w.events) if (e.t === "folkSay") {
      if (/NOTHING TO REPORT|LEGS ARE DONE|QUIET ROAD/.test(e.line)) said.off++;
      if (/RELIEVE YOU|STRETCH YOUR|HAVE THE GATE/.test(e.line)) said.on++;
    }
    for (const post of POSTS) {
      const on = manning(w, post);
      assert.ok(on.length <= 1, `${post}: ${on.map((a) => a.id)}`);
      if (!on.length) {
        const n = (empty.get(post) ?? 0) + DT; empty.set(post, n); longestEmpty = Math.max(longestEmpty, n); short++;
        continue;
      }
      empty.set(post, 0);
      const prev = last.get(post);
      if (prev && prev.id !== on[0].id) changes.set(post, (changes.get(post) ?? 0) + 1);
      last.set(post, on[0]);
      (stood.get(on[0].id) ?? stood.set(on[0].id, new Set()).get(on[0].id)!).add(post);
    }
  };
  run(w, 24 * 30, check);
  const mid = serialize(w);
  w = deserialize(mid);
  assert.deepEqual(serialize(w).actors, mid.actors, "a save keeps who is on which gate");
  last.clear();
  run(w, 24 * 30, check);
  for (const post of POSTS) assert.ok((changes.get(post) ?? 0) >= 4, `${post} changed hands ${changes.get(post)} times`);
  assert.ok(longestEmpty < 6, `a post stood empty ${longestEmpty.toFixed(1)} s at the longest`);
  assert.ok(short / (ticks * POSTS.length) < 0.02, `posts empty ${((100 * short) / (ticks * POSTS.length)).toFixed(2)}% of the time`);
  assert.equal(stood.size, 14, "every guard of both companies stood a gate");
  assert.ok(said.off > 10 && said.on > 10, `handovers are spoken (${said.off}, ${said.on})`);
});

slow("whoever holds a gate is standing at it (not off shopping), and every relief comes, in any town", () => {
  for (const seed of [1, 99, 2024]) {
    const w = town(4, seed);
    run(w, 24 * 30, () => { // one day: both companies, every turn of each
      for (const a of guards(w)) {
        if (!a.life!.post) continue;
        const s = spotById(getArea(w, OVER), a.life!.post)!;
        assert.equal(a.area, OVER, `${seed}: ${a.id} left the town while holding ${s.id}`);
        assert.ok(Math.hypot(a.x - s.x, a.y - s.y) < 48, `${seed}: ${a.id} is away from ${s.id}`);
        if (a.life!.heldFrom != null) assert.ok((w.day - a.life!.heldFrom) * 24 < WATCH.holdHours - 0.5, `${seed}: ${a.id} waited too long on ${s.id}`);
      }
    });
  }
});

test("a sentry whose relief never comes goes off the gate in the end", () => {
  const w = town(8); run(w, DT);
  const post = POSTS[0], sentry = manning(w, post)[0];
  // everyone else is taken off the roll: nobody will come
  w.actors = w.actors.filter((a) => a === sentry || !(isFolk(a) && a.person!.archetype === "watch"));
  advanceDayTo(w, 19); sentry.life!.seen = w.time;
  sentry.life!.post = post;
  run(w, (WATCH.holdHours - 0.5) * (DAY_SECONDS / 24));
  assert.equal(sentry.life!.post, post, "still standing on");
  run(w, DAY_SECONDS / 24);
  assert.equal(sentry.life!.post, null);
});

test("a save from before the larger watch gains the new guards and keeps its old ones", () => {
  const w = town(10); run(w, 1);
  const s = serialize(w) as unknown as { version: number; actors: Actor[] };
  const old = ["folk.watch.1", "folk.watch.2", "folk.watch.3"];
  const v30 = { ...s, version: 30, actors: s.actors.filter((a) => a.person?.archetype !== "watch" || old.includes(a.id)) };
  const back = deserialize(v30);
  assert.equal(guards(back).length, 14);
  for (const id of old) assert.deepEqual(back.actors.find((a) => a.id === id)!.person, w.actors.find((a) => a.id === id)!.person);
  assert.equal(new Set(back.actors.filter(isFolk).map((a) => a.person!.name)).size, back.actors.filter(isFolk).length, "no two share a name");
  assert.equal(guards(deserialize(serialize(back))).length, 14, "once only");
});
