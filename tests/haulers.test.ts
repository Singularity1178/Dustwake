// Westwake's labour golems (sim/haulers.ts, haulerArt.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { newWorld } from "./helpers";
import { HAULERS } from "../src/game/content/haulers";
import { ACTORS } from "../src/game/content/actors";
import { haulerColor, haulerRow, isHauler } from "../src/game/sim/haulers";
import { haulerPose } from "../src/game/haulerArt";
import { stepWorld } from "../src/game/sim/step";
import { actorBox } from "../src/game/sim/collision";
import { advanceDayTo } from "../src/game/sim/daytime";
import { getArea, player, enterArea, type World } from "../src/game/world/world";
import { spotIn } from "../src/game/world/zones";
import { deserialize, serialize } from "../src/game/world/save";

const golems = (w: World) => w.actors.filter(isHauler);
const spot = (w: World, id: string) => spotIn(getArea(w, "surface"), id, "westwake")!;
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 2;
/** A world with the maintainer standing in Westwake (out of every golem's way) at `hour`. */
function inTown(hour: number, seed = 5): World {
  const w = newWorld(seed);
  getArea(w, "surface");
  const at = spot(w, "idle.well");
  enterArea(w, player(w), "surface", at.x, at.y);
  advanceDayTo(w, hour);
  return w;
}
const run = (w: World, seconds: number, each?: () => void) => { for (let i = 0; i < seconds * 20; i++) { stepWorld(w, 0.05); each?.(); } };

test("labour golems: one per run, made once, soft, and kept through a save", () => {
  const w = inTown(12);
  assert.deepEqual(golems(w).map((a) => a.id), HAULERS.map((r) => r.id));
  for (const a of golems(w)) assert.equal(actorBox(a), null);
  run(w, 9);
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.deepEqual(golems(back), golems(w), "colour and place in the run survive");
});

test("labour golems: each carries loads from its pile to its destination in working hours", () => {
  const w = inTown(8);
  const delivered = new Map<string, number>(), was = new Map<string, boolean>();
  run(w, 200, () => {
    for (const a of golems(w)) {
      if (was.get(a.id) && !a.hauler!.carry) {
        assert.ok(near(a, spot(w, haulerRow(a).to)), `${a.id} set its load down at its destination`);
        delivered.set(a.id, (delivered.get(a.id) ?? 0) + 1);
      }
      was.set(a.id, a.hauler!.carry);
    }
  });
  for (const r of HAULERS) assert.ok((delivered.get(r.id) ?? 0) >= 1, `${r.id} delivered`);
});

test("labour golems: at the end of the day they finish up, walk to their stands and sink down; in the morning they set out", () => {
  const w = inTown(18.9);
  run(w, 150);
  for (const a of golems(w)) {
    assert.equal(a.hauler!.state, "parked", a.id);
    assert.equal(a.hauler!.up, 0);
    assert.equal(a.hauler!.carry, false);
    assert.ok(near(a, spot(w, haulerRow(a).stand)), `${a.id} is on its stand`);
  }
  advanceDayTo(w, 6.05);
  run(w, 5);
  for (const a of golems(w)) assert.ok(a.hauler!.state !== "parked" && !near(a, spot(w, haulerRow(a).stand)), `${a.id} set out`);
});

test("labour golems: a golem waits rather than walk into the maintainer", () => {
  const w = inTown(8);
  run(w, 8);
  const a = golems(w).find((g) => g.moving)!, pl = player(w);
  pl.x = a.x + Math.sign(a.vx) * 8; pl.y = a.y + Math.sign(a.vy) * 8;
  const at = { x: a.x, y: a.y };
  run(w, 1);
  assert.ok(near(a, at));
});

test("labour golems: random body colours, always the same amber eye", () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    const cols = HAULERS.map((_, i) => haulerColor(seed, i));
    assert.equal(new Set(cols).size, cols.length, "no two alike in one town");
    for (const c of cols) { assert.match(c, /^#[0-9a-f]{6}$/); seen.add(c); }
  }
  assert.ok(seen.size > 100, "another world, other colours");
  assert.equal(ACTORS.labour_golem.art.colors, undefined);
  for (const a of golems(inTown(12))) {
    const pose = haulerPose(a.hauler!, haulerRow(a).load, { facing: "down", phase: 0, moving: false, t: 0 });
    assert.deepEqual(pose.body.colors, { body: a.hauler!.color }, "only the body is coloured: the eye is the worker's own");
  }
});
