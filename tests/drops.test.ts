// Drops: what a harvest pays lands on the ground and is picked up (by the golem with E, by a worker on its own), and
// every fresh drop is seen to fly there (view/toss.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { actorById, currentArea, enterArea, getArea, player } from "../src/game/world/world";
import { serialize, deserialize } from "../src/game/world/save";
import { foundationDemo } from "../src/game/sim/debugFoundations";
import { assignJob, cancelJob, gatherOrder } from "../src/game/sim/jobs";
import { applyEffect } from "../src/game/sim/tasks";
import { stepWorld } from "../src/game/sim/step";
import { countItem } from "../src/game/sim/inventory";
import { landSpot, restSpot, SCATTER, tossAt, TOSS } from "../src/game/view/toss";
import { onGround, useOn, find } from "./helpers";

const yardWorld = () => {
  const w = foundationDemo(), worker = actorById(w, "debug.worker")!, yard = getArea(w, "debug_yard"), tree = yard.prop("tree.fixture")!;
  cancelJob(w, worker);
  return { w, worker, yard, tree };
};

test("a harvest drops its yield beside the resource, thrown from it, and E picks it up", () => {
  const { w, yard, tree } = yardWorld(), pl = player(w);
  enterArea(w, pl, yard.id, tree.x, tree.y + 14);
  applyEffect(w, pl, { op: "harvest" }, { kind: "harvest", propId: tree.id, x: tree.x, y: tree.y });
  assert.equal(countItem(pl, "wood"), 0, "nothing goes straight into the pack");
  const drop = yard.loose.find((l) => !l.taken && l.item === "wood")!;
  assert.deepEqual([drop.toss!.x, drop.toss!.y, drop.toss!.at], [tree.x, tree.y, w.time]);
  assert.ok(drop.x !== tree.x || drop.y !== tree.y);
  useOn(w, find(w, (i) => i.looseId === drop.id));
  assert.equal(countItem(pl, "wood"), 1);
  assert.equal(onGround(w, "wood"), 0);
  assert.equal(currentArea(w).id, yard.id);
});

test("the flight is not saved: a loaded drop is at rest where it landed", () => {
  const { w, yard, tree } = yardWorld(), pl = player(w);
  enterArea(w, pl, yard.id, tree.x, tree.y + 14);
  applyEffect(w, pl, { op: "harvest" }, { kind: "harvest", propId: tree.id, x: tree.x, y: tree.y });
  const loaded = getArea(deserialize(JSON.parse(JSON.stringify(serialize(w)))), yard.id).loose.find((l) => !l.taken)!;
  assert.equal(loaded.item, "wood");
  assert.equal(loaded.toss, undefined);
});

test("a tossed drop arcs from its source to its spot, bounces once and rests", () => {
  const toss = { x: 0, y: 0, z: 10, at: 5 }, to = { x: 20, y: 10 };
  assert.deepEqual(tossAt(toss, to, 5), { x: 0, y: 0, z: 10 });
  const mid = tossAt(toss, to, 5 + TOSS.dur / 2)!;
  assert.ok(Math.abs(mid.x - 10) < 1e-6 && Math.abs(mid.y - 5) < 1e-6);
  assert.ok(mid.z > 10);
  assert.ok(tossAt(toss, to, 5 + TOSS.dur + TOSS.bounce / 2)!.z > 0);
  assert.equal(tossAt(toss, to, 5 + TOSS.dur + TOSS.bounce), null);
});

test("a worker keeping what it gathers picks its drops up, and counts them only then", () => {
  const { w, worker, yard, tree } = yardWorld();
  enterArea(w, worker, yard.id, tree.x, tree.y + 14);
  assignJob(w, worker, gatherOrder("wood", yard.id, null, 3));
  let sawDrop = false;
  for (let i = 0; i < 4000 && worker.job?.status !== "done"; i++) {
    stepWorld(w, 0.05);
    assert.ok(worker.job!.completed <= countItem(worker, "wood"));
    sawDrop ||= onGround(w, "wood", yard.id) > 0;
  }
  assert.equal(worker.job?.status, "done", JSON.stringify(worker.job));
  assert.ok(sawDrop);
  assert.equal(countItem(worker, "wood"), 3);
  assert.equal(onGround(w, "wood", yard.id), 0);
});

test("a save between the blow and the pickup keeps the drop on the order", () => {
  const { w, worker, yard, tree } = yardWorld();
  enterArea(w, worker, yard.id, tree.x, tree.y + 14);
  assignJob(w, worker, gatherOrder("wood", yard.id, null, 2));
  for (let i = 0; i < 4000 && !onGround(w, "wood", yard.id); i++) stepWorld(w, 0.05);
  assert.equal(worker.job!.loot!.length, 1);
  const w2 = deserialize(JSON.parse(JSON.stringify(serialize(w)))), again = actorById(w2, worker.id)!;
  for (let i = 0; i < 4000 && again.job?.status !== "done"; i++) stepWorld(w2, 0.05);
  assert.equal(again.job?.status, "done", JSON.stringify(again.job));
  assert.equal(countItem(again, "wood"), 2);
});

test("drops are drawn a little scattered, steadily, and each piece joining a stack lands somewhere new", () => {
  const stack = (id: string, at?: number) => ({ id, item: "wood" as const, x: 100, y: 100, taken: false, dyn: true, toss: at === undefined ? undefined : { x: 0, y: 0, z: 10, at, merged: true } });
  const spots = Array.from({ length: 20 }, (_, i) => restSpot(stack(`drop${i}`)));
  assert.ok(new Set(spots.map((s) => `${s.x},${s.y}`)).size > 10);
  assert.ok(spots.every((s) => Math.abs(s.x - 100) <= SCATTER.x && Math.abs(s.y - 100) <= SCATTER.y));
  assert.deepEqual(restSpot(stack("drop3")), restSpot(stack("drop3")));
  assert.ok(new Set([1, 2, 3, 4, 5].map((at) => JSON.stringify(landSpot(stack("drop3", at))))).size > 2);
  assert.deepEqual(restSpot({ ...stack("coin"), dyn: false }), { x: 100, y: 100 });
});
