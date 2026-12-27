// Who is beside whom (world/presence.ts: actorsNear): the grid answers what walking the whole list would, whoever has
// moved, come or gone meanwhile; and what a person is doing (sim/folk.ts: planAt) is the same kept as worked out afresh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { actorById, createWorld, enterArea, getArea, makeActor, player, type Actor, type World } from "../src/game/world/world";
import { actorsIn, actorsNear, actorsWho, closeNear, movedFrom, nearLost, openNear, presenceChanged } from "../src/game/world/presence";
import { OVERWORLD_ID } from "../src/game/content/places";
import { hash01 } from "../src/game/content/daycycle";
import { isFolk, planAt } from "../src/game/sim/folk";
import { populateResidents } from "../src/game/sim/soak";
import { zoneAt, zoneById, zonesOf } from "../src/game/world/zones";
import { TS } from "../src/game/content/tiles";
import { enableLod, lodTier, wakeZones } from "../src/game/sim/lod";
import { findTargetIn, npcInteractables } from "../src/game/sim/interact";
import { Interpolator } from "../src/game/view/interp";

function town(residents: number): World {
  const w = createWorld(77), s = zoneById(getArea(w, OVERWORLD_ID), "westwake")!.anchor;
  enterArea(w, player(w), OVERWORLD_ID, s.x, s.y);
  populateResidents(w, residents);
  return w;
}
const brute = (w: World, x: number, y: number, r: number) =>
  w.actors.filter((a) => a.area === OVERWORLD_ID && Math.hypot(a.x - x, a.y - y) <= r).map((a) => a.id);
const ids = (list: readonly Actor[]) => list.map((a) => a.id);

test("near: the grid gives what the whole list gives, in the same order, as people move and come and go", () => {
  const w = town(200), list = [...actorsIn(w, OVERWORLD_ID)];
  let n = 0;
  const rnd = () => hash01("near", n++);
  // (a crowd, straddling the area's corner: cells below nought are cells too)
  for (const a of list) { a.x = rnd() * 700 - 150; a.y = rnd() * 500 - 150; }
  const check = (when: string) => {
    for (let i = 0; i < 30; i++) {
      const x = rnd() * 700 - 150, y = rnd() * 500 - 150, r = [6, 16, 36, 72, 200][i % 5];
      assert.deepEqual(ids(actorsNear(w, OVERWORLD_ID, x, y, r)), brute(w, x, y, r), `${when}: within ${r} of ${x}, ${y}`);
    }
  };
  check("no grid");
  openNear(w, OVERWORLD_ID);
  try {
    check("at first");
    for (let round = 0; round < 20; round++) {
      for (let k = 0; k < 25; k++) {
        const a = list[Math.floor(rnd() * list.length)], { x, y } = a;
        a.x += (rnd() - 0.5) * 160; a.y += (rnd() - 0.5) * 160;
        movedFrom(w, a, x, y);
      }
      check(`round ${round}`);
    }
    const gone = list[3], back = gone.area;
    gone.area = "elsewhere"; presenceChanged();
    check("one gone");
    gone.area = back; gone.x = 100; gone.y = 100; presenceChanged();
    check("and back");
    list[5].x = 200; list[5].y = 40; nearLost();
    check("one set down");
    assert.deepEqual(ids(actorsNear(w, "elsewhere", 0, 0, 1e6)), [], "another area");
  } finally { closeNear(); }
});

test("near: what a person is doing is the same kept as worked out afresh", () => {
  const w = town(60);
  for (const a of w.actors.filter(isFolk)) {
    // forward through two days, as the clock goes, and now and then a look back (settle asks what they were at before)
    for (let d = 3; d < 5; d += 0.0137) for (const at of [d, d - 0.3]) {
      const afresh = { ...a, person: { ...a.person! } } as Actor;
      assert.deepEqual(planAt(w, a, at), planAt(w, afresh, at), `${a.id} at ${at}`);
    }
  }
});

test("kept lists: who is of a sort, and who has a name, follow the actors as they are made and removed", () => {
  const w = town(40), check = (when: string) => {
    assert.deepEqual(ids(actorsWho(w, isFolk)), ids(w.actors.filter(isFolk)), when);
    for (const a of w.actors) assert.equal(actorById(w, a.id), w.actors.find((b) => b.id === a.id), `${when}: ${a.id}`);
    assert.equal(actorById(w, "nobody"), undefined, when);
  };
  check("at first");
  assert.equal(actorsWho(w, isFolk), actorsWho(w, isFolk), "kept, not made again");
  populateResidents(w, 45); check("some more made");
  w.actors.push(makeActor("late", "golem", OVERWORLD_ID, 10, 10)); check("one at the end");
  const gone = w.actors.find(isFolk)!;
  w.actors = w.actors.filter((a) => a !== gone); check("one dead");
  assert.equal(actorById(w, gone.id), undefined);
  w.actors.splice(w.actors.indexOf(actorById(w, "late")!), 1); check("one taken out");
  assert.equal(actorById(w, "late"), undefined);
});

test("sleeping settlements: the tier of anybody anywhere is what the zone they stand in says", () => {
  const w = town(10), pl = player(w), area = getArea(w, OVERWORLD_ID), a = w.actors.find(isFolk)!;
  const lod = enableLod(w), P = lod.policy;
  a.area = OVERWORLD_ID;
  for (const z of zonesOf(area).filter((q) => q.wake === "whole")) {
    // the golem by each settlement in turn, somebody standing all about its edges
    pl.x = (z.x + z.w / 2) * TS; pl.y = (z.y + z.h) * TS + 300;
    wakeZones(w, pl, area);
    for (let i = -2; i <= 12; i++) for (let j = -2; j <= 12; j++) for (const e of [0, -0.5]) {
      a.x = (z.x + z.w * i / 10) * TS + e; a.y = (z.y + z.h * j / 10) * TS + e;
      const dx = Math.abs(a.x - pl.x), dy = Math.abs(a.y - pl.y), at = zoneAt(area, a.x, a.y);
      const want = dx <= P.halfW && dy <= P.halfH ? "active" : (dx <= P.nearW && dy <= P.nearH) || (at && lod.awake.has(at.id)) ? "near" : "far";
      assert.equal(lodTier(w, a, pl), want, `${z.id} ${i},${j}`);
    }
  }
});

test("who can be spoken to: looking only at arm's length finds whoever looking at everybody does", () => {
  const w = town(120), pl = player(w), area = getArea(w, OVERWORLD_ID);
  let n = 0, found = 0;
  const rnd = () => hash01("reach", n++);
  for (const a of w.actors.filter(isFolk)) { a.area = OVERWORLD_ID; a.life!.state = "do"; a.x = pl.x + (rnd() - 0.5) * 500; a.y = pl.y + (rnd() - 0.5) * 500; }
  for (let i = 0; i < 300; i++) {
    const me = { ...pl, x: pl.x + (rnd() - 0.5) * 400, y: pl.y + (rnd() - 0.5) * 400, facing: (["up", "down", "left", "right"] as const)[i % 4] };
    const all = findTargetIn(npcInteractables(w, area), me)?.actorId;
    assert.equal(findTargetIn(npcInteractables(w, area, me), me)?.actorId, all);
    if (all) found++;
  }
  assert.ok(found > 50, `${found} found`);
});

test("drawn between ticks: only those in view are remembered, and one who comes back into view is not drawn from where they were", () => {
  const w = town(2), pl = player(w), ip = new Interpolator(), view = { x0: pl.x - 100, y0: pl.y - 100, x1: pl.x + 100, y1: pl.y + 100 };
  const a = w.actors.find(isFolk)!;
  a.area = OVERWORLD_ID; a.x = pl.x + 50; a.y = pl.y;
  ip.capture(w, OVERWORLD_ID, view); a.x += 2; ip.alpha = 0.5;
  assert.equal(ip.drawn(a).x, pl.x + 51);
  const far = { ...view, x0: pl.x + 60 };
  ip.capture(w, OVERWORLD_ID, far); a.x += 2;
  assert.equal(ip.drawn(a).x, pl.x + 54, "out of view: where it is");
  ip.apply(w, OVERWORLD_ID)();
  assert.equal(a.x, pl.x + 54);
});
