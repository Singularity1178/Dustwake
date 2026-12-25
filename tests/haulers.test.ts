// Westwake's labour golems (sim/haulers.ts, haulerArt.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { newWorld } from "./helpers";
import { HAULERS, TALLY_SPOT } from "../src/game/content/haulers";
import { building, doorPx } from "../src/game/content/town";
import { ACTORS } from "../src/game/content/actors";
import { haulerColor, haulerLeg, haulerRow, isHauler } from "../src/game/sim/haulers";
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

test("labour golems: each works through its round, load by load, setting every one down where it was meant to go", () => {
  const w = inTown(5.95), was = new Map<string, { carry: boolean; leg: number }>(), done = new Map<string, number[]>();
  const all = () => HAULERS.every((r) => (done.get(r.id)?.length ?? 0) >= r.round.length);
  for (let i = 0; i < 400 * 20 && !all(); i++) {
    stepWorld(w, 0.05);
    for (const a of golems(w)) {
      const H = a.hauler!, before = was.get(a.id);
      if (before && !before.carry && H.carry) assert.ok(near(a, spot(w, haulerLeg(a).from)), `${a.id} heaved it up where it lay`);
      if (before?.carry && !H.carry) {
        assert.ok(near(a, spot(w, haulerRow(a).round[before.leg].to)), `${a.id} set load ${before.leg} down where it was meant to go`);
        done.set(a.id, [...(done.get(a.id) ?? []), before.leg]);
      }
      was.set(a.id, { carry: H.carry, leg: H.leg! });
    }
  }
  for (const r of HAULERS) assert.deepEqual(done.get(r.id)!.slice(0, r.round.length), r.round.map((_, i) => i), `${r.id}'s whole round, in order`);
});

test("labour golems: each stand is a slab, the golem square on it, and the slab square to its bay of the shed", () => {
  const w = inTown(12), area = getArea(w, "surface"), shed = building("stands");
  HAULERS.forEach((r, i) => {
    const s = spot(w, r.stand), pad = area.props.filter((p) => p.kind === "golempad").sort((a, b) => a.x - b.x)[i];
    assert.equal(s.x, pad.x, "in the middle of it");
    assert.ok(s.y < pad.y - 2 && s.y > pad.y - 10, "feet in the hollows, not off its front edge");
    const west = spot(w, "door.cooper").x - doorPx(building("cooper")).x; // (the town's own x in the overworld)
    assert.equal(pad.x - west, shed.x * 16 + 20 + i * 40, "before its own bay");
  });
});

test("labour golems: one pushed off its stand in the night walks back onto it and sinks down", () => {
  const w = inTown(23), a = golems(w)[1], at = spot(w, haulerRow(a).stand);
  run(w, 3);
  assert.ok(near(a, at) && a.hauler!.up === 0);
  a.y += 20;
  run(w, 8);
  assert.ok(near(a, at) && a.hauler!.state === "parked" && a.hauler!.up === 0);
});

test("labour golems: two bound for one pile take turns at it", () => {
  const w = inTown(12), [a, , b] = golems(w), at = spot(w, "haul.store");
  run(w, 1);
  for (const [g, dx] of [[a, 0], [b, 40]] as const) Object.assign(g, { x: at.x + dx, y: at.y });
  Object.assign(a.hauler!, { state: "set", t: 0, carry: true, path: [] });
  Object.assign(b.hauler!, { state: "walk", leg: 0, carry: true, path: [] });
  run(w, 1.5);
  assert.ok(b.x - at.x > 14, "waiting its turn");
  run(w, 6);
  assert.ok(!b.hauler!.carry, "and then it has it");
});

test("labour golems: a save from before the rounds has them pick up at the first load", () => {
  const w = inTown(12);
  run(w, 2);
  const raw = JSON.parse(JSON.stringify(serialize(w)));
  const old = deserialize(raw);
  for (const a of golems(old)) { delete a.hauler!.leg; delete a.hauler!.counted; assert.equal(haulerLeg(a), haulerRow(a).round[0]); }
  run(old, 5);
});

test("labour golems: at the end of the day they finish up, are counted, walk to their stands and sink down; in the morning they set out", () => {
  const w = inTown(18.95), counted = new Set<string>();
  run(w, 220, () => { for (const a of golems(w)) if (a.hauler!.state === "tally") { counted.add(a.id); assert.ok(near(a, spot(w, TALLY_SPOT))); } });
  assert.equal(counted.size, HAULERS.length, "each stopped at the slate");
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
    const pose = haulerPose(a.hauler!, haulerLeg(a).load, { facing: "down", phase: 0, moving: false, t: 0 });
    assert.deepEqual(pose.body.colors, { body: a.hauler!.color }, "only the body is coloured: the eye is the worker's own");
  }
});
