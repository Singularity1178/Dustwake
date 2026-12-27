// Who is beside whom (world/presence.ts: actorsNear): the grid answers what walking the whole list would, whoever has
// moved, come or gone meanwhile; and what a person is doing (sim/folk.ts: planAt) is the same kept as worked out afresh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, enterArea, getArea, player, type Actor, type World } from "../src/game/world/world";
import { actorsIn, actorsNear, closeNear, movedFrom, nearLost, openNear, presenceChanged } from "../src/game/world/presence";
import { OVERWORLD_ID } from "../src/game/content/places";
import { hash01 } from "../src/game/content/daycycle";
import { isFolk, planAt } from "../src/game/sim/folk";
import { populateResidents } from "../src/game/sim/soak";
import { zoneById } from "../src/game/world/zones";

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
