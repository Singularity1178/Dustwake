// Trees come back (sim/regrowth.ts, docs/world/regrowth.md): a felled tree is a sapling, then a young tree, then the
// tree again, on the spot the builder planted it, by the calendar, and never where something is in the way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { enterArea, getArea, makeActor, player, type World } from "../src/game/world/world";
import type { Area } from "../src/game/world/area";
import { MIGRATIONS, SAVE_VERSION, deserialize, migrate, serialize } from "../src/game/world/save";
import { REGROWTH, SPROUT_KIND, YOUNG_KIND, growthId, isGrowthKind } from "../src/game/content/regrowth";
import { growthDays, tickRegrowth } from "../src/game/sim/regrowth";
import { advanceDay, advanceDayTo } from "../src/game/sim/daytime";
import { stepWorld } from "../src/game/sim/step";
import { applyEffect } from "../src/game/sim/tasks";
import { harvestDefOf } from "../src/game/content/harvest";
import { harvestReach } from "../src/game/sim/harvesting";
import { paintZone, eraseZones } from "../src/game/sim/zoning";
import { interactables } from "../src/game/sim/interact";
import { findSource } from "../src/game/sim/autoWork";
import { workType } from "../src/game/content/work";
import { fixture } from "./support/workerFixture";
import { T, TS } from "../src/game/content/tiles";
import { registerFoundations } from "../src/game/sim/debugFoundations";
import { DT, frames, newWorld, onGround, punchAt, slamDown } from "./helpers";

registerFoundations(); // a small yard of grass with one tree, under the sky (and a workshop, indoors)
const YARD = "debug_yard", TREE = "tree.fixture";
/** The longest a tree can take from the axe to standing again, plus slack. */
const LONGEST = REGROWTH.days.reduce((s, [, hi]) => s + hi, 0) + 1;

const yard = (w: World) => getArea(w, YARD);
/** Let days go by, a quarter at a time, with only regrowth looking on. */
function pass(w: World, days: number) {
  const end = w.day + days;
  tickRegrowth(w);
  while (w.day < end) { w.day = Math.min(end, w.day + 0.25); tickRegrowth(w); }
}
/** Let days go by until the slot reaches `stage` (3: the tree stands). */
function until(w: World, area: Area, id: string, stage: number) {
  for (let i = 0; i < 4000 && stageOf(area, id) !== stage; i++) { tickRegrowth(w); w.day += 0.05; }
  assert.equal(stageOf(area, id), stage, `${id} reached stage ${stage}`);
}
function stageOf(area: Area, id: string): number {
  const g = area.growth.get(id);
  if (g) return g.stage;
  const p = area.prop(id);
  return p && !p.taken ? 3 : 0;
}
/** Every tree standing whole in an area. */
const standing = (a: Area) => a.props.filter((p) => (p.kind === "tree" || p.kind === "towntree") && !p.taken).length;
const stumpIt = (a: Area, id: string) => a.setPropState(id, { taken: true, dmg: 4 });
const roundTrip = (w: World) => deserialize(JSON.parse(JSON.stringify(serialize(w))));
const enterYard = (w: World) => { enterArea(w, player(w), YARD, 9 * TS + 8, 6 * TS + 10); player(w).facing = "up"; };

test("felled, a tree is a stump, then a sapling, then a young tree, then a tree that gives wood again", () => {
  const w = newWorld(); enterYard(w);
  const a = yard(w), p = a.prop(TREE)!;
  while (!a.prop(TREE)!.taken) slamDown(w);
  const wood = onGround(w, "wood");
  assert.equal(wood, 6);
  for (const l of [...a.loose]) a.takeLoose(l.id); // carried off
  player(w).x = 3 * TS; player(w).y = 3 * TS; // and the golem out of the way
  tickRegrowth(w);
  const felled = w.day;
  assert.equal(stageOf(a, TREE), 0);

  until(w, a, TREE, 1);
  const [lo, hi] = REGROWTH.days[0];
  assert.ok(w.day - felled >= lo - 0.06 && w.day - felled <= hi + 0.1, `sapling after ${w.day - felled} days`);
  const sprout = a.prop(growthId(TREE, 1))!;
  assert.equal(a.prop(TREE), undefined, "the stump has rotted away");
  assert.deepEqual([sprout.kind, sprout.x, sprout.y, sprout.box], [SPROUT_KIND, p.x, p.y, null], "on the spot, and nothing to trip on");
  assert.equal(harvestDefOf(sprout), undefined);
  assert.ok(interactables(a).some((i) => i.kind === "examine" && i.propId === sprout.id), "it can be looked at");

  until(w, a, TREE, 2);
  const young = a.prop(growthId(TREE, 2))!;
  assert.deepEqual([young.kind, young.x, young.y, !!young.box], [YOUNG_KIND, p.x, p.y, true]);
  assert.equal(a.prop(growthId(TREE, 1)), undefined);
  assert.equal(harvestDefOf(young), undefined, "not timber yet");

  until(w, a, TREE, 3);
  const tree = a.prop(TREE)!;
  assert.deepEqual([tree.kind, tree.taken, tree.dmg, tree.dyn, tree.x, tree.y], ["tree", false, 0, undefined, p.x, p.y]);
  assert.equal(a.growth.size, 0);
  assert.deepEqual(serialize(w).areas[YARD].props[TREE], undefined, "a grown tree saves as the builder's: no diff at all");
  assert.deepEqual(serialize(w).areas[YARD].propsAdded, []);

  player(w).x = 9 * TS + 8; player(w).y = 6 * TS + 10; player(w).facing = "up";
  while (!a.prop(TREE)!.taken) slamDown(w);
  assert.equal(onGround(w, "wood"), 6, "the same timber as the first time");
});

test("a stump broken up grows back too, and so does it after being felled over and over: never more than was planted", () => {
  const w = newWorld(), a = yard(w);
  for (let round = 0; round < 4; round++) {
    stumpIt(a, TREE);
    if (round % 2) a.removeProp(TREE);
    pass(w, LONGEST);
    assert.equal(standing(a), 1, `round ${round}`);
    assert.equal(a.props.filter((p) => isGrowthKind(p.kind)).length, 0);
  }
  pass(w, 200);
  assert.equal(standing(a), 1);
});

test("a cleared stand of the woods comes back a few at a time, to what it was and no further", () => {
  const w = newWorld(), a = getArea(w, "surface");
  // the tree with the most neighbours of the first few hundred
  const near = (p: { x: number; y: number }) => a.propsIn(p.x - 120, p.y - 120, p.x + 120, p.y + 120).filter((q) => q.kind === "tree");
  const first = a.propsOfKind("tree").slice(0, 400).reduce((best, p) => (near(p).length > near(best).length ? p : best));
  const stand = near(first).filter((p) => p.kind === "tree").map((p) => p.id);
  assert.ok(stand.length >= 8, `a stand of ${stand.length}`);
  const trees = standing(a), scenery = a.propsOfKind("sapling").length, props = a.props.length;
  stand.forEach((id, i) => { stumpIt(a, id); if (i % 2) a.removeProp(id); });
  assert.equal(standing(a), trees - stand.length);
  tickRegrowth(w);
  const dues = stand.map((id) => a.growth.get(id)!.due);
  assert.ok(new Set(dues).size === stand.length, "each in its own time");
  assert.ok(dues.every((d) => d - w.day >= REGROWTH.days[0][0] && d - w.day <= REGROWTH.days[0][1]));
  const start = w.day, seen: number[] = [];
  for (let i = 0; i < LONGEST; i++) { pass(w, 1); seen.push(standing(a)); }
  assert.ok(seen.every((n, i) => n <= trees && (!i || n >= seen[i - 1])), "only ever back up, never past");
  assert.ok(seen.some((n) => n > trees - stand.length && n < trees), "not all at once");
  assert.equal(standing(a), trees, `all back by ${w.day - start} days`);
  assert.equal(a.growth.size, 0);
  assert.equal(a.props.length, props - stand.filter((_, i) => !(i % 2)).length + stand.filter((_, i) => !(i % 2)).length);
  assert.equal(a.propsOfKind("sapling").length, scenery, "the woods' own saplings are scenery and never grow");
});

test("the same world grows the same trees; another seed, at other times", () => {
  const dues = (seed: number) => { const w = newWorld(seed), a = yard(w); stumpIt(a, TREE); tickRegrowth(w); pass(w, 7); return JSON.stringify([...a.growth]); };
  assert.equal(dues(7), dues(7));
  assert.notEqual(dues(7), dues(8));
  const w = newWorld(), a = yard(w);
  for (const stage of [0, 1, 2] as const) {
    const [lo, hi] = REGROWTH.days[stage], d = growthDays(w, a, TREE, stage, 3);
    assert.ok(d >= lo && d <= hi);
  }
});

// ------------------------------------------------------------------ what is in the way
/** The yard with its tree a stump and dated: whatever `block` puts there holds it at a stump until `free`. */
function blocked(what: string, block: (w: World, a: Area) => void, free: (w: World, a: Area) => void) {
  const w = newWorld(), a = yard(w);
  stumpIt(a, TREE); tickRegrowth(w);
  block(w, a);
  pass(w, LONGEST * 2);
  assert.equal(stageOf(a, TREE), 0, `${what}: waits`);
  assert.ok(a.prop(TREE)?.taken, `${what}: the stump stays`);
  assert.equal(a.props.filter((p) => isGrowthKind(p.kind)).length, 0, what);
  free(w, a);
  pass(w, LONGEST + 1);
  assert.equal(standing(a), 1, `${what}: and grows when it is clear`);
}

test("nothing grows where the player has built, zoned, left something or stands, nor on changed or paved ground", () => {
  const spot = { x: 9 * TS + 8, y: 5 * TS + 14 };
  blocked("a chest", (_w, a) => a.addProp("storage_chest", spot.x, spot.y, { recipe: "storage_chest" }, "built"), (_w, a) => a.removeProp("built"));
  blocked("a blueprint", (_w, a) => a.addProp("blueprint", spot.x, spot.y, { recipe: "table" }, "plan"), (_w, a) => a.removeProp("plan"));
  blocked("a torch post on the tile", (_w, a) => a.addProp("torch_post", spot.x, spot.y, {}, "post"), (_w, a) => a.removeProp("post"));
  blocked("a zone", (w) => assert.ok(paintZone(w, YARD, 9, 5, { x0: 9, y0: 5, x1: 9, y1: 5 }).length), (w) => eraseZones(w, YARD, { x0: 9, y0: 5, x1: 9, y1: 5 }));
  blocked("a dropped stack", (_w, a) => a.addLoose("stone", 3, spot.x, spot.y - 2, "heap"), (_w, a) => a.takeLoose("heap"));
  blocked("a body", (w) => w.actors.push(makeActor("someone", "fixture", YARD, spot.x, spot.y)), (w) => { w.actors = w.actors.filter((b) => b.id !== "someone"); });
  blocked("water", (_w, a) => a.setTile(9, 5, T.WATER), (_w, a) => a.setTile(9, 5, T.FLOOR));
});

test("nothing grows indoors or underground", () => {
  const w = newWorld(), a = getArea(w, "debug_workshop");
  assert.ok(!a.base.outdoor);
  assert.equal(a.treeSlot("bench.fixture"), undefined, "and nothing but a tree is a place for one");
});

test("a tree waits as a sapling where its trunk would shut the only way through", () => {
  const w = newWorld(), a = yard(w);
  stumpIt(a, TREE); tickRegrowth(w);
  // a passage one tile wide, running north and south through the tree's tile
  const walls = [3, 4, 5, 6, 7].flatMap((ty) => [[8, ty], [10, ty]]);
  for (const [tx, ty] of walls) a.setTile(tx, ty, T.WALL);
  pass(w, LONGEST * 2);
  assert.equal(stageOf(a, TREE), 1, "the sapling is easy to pass, a trunk would not be");
  for (const [tx, ty] of walls) if (tx === 8) a.setTile(tx, ty, T.FLOOR);
  pass(w, LONGEST);
  assert.equal(standing(a), 1, "with a side open there is a way round it");
});

test("layout revisions move only where and when a tree does", () => {
  const w = newWorld(), a = getArea(w, "surface");
  const p = a.propsOfKind("tree")[0], id = p.id;
  stumpIt(a, id); tickRegrowth(w);
  const still = () => [a.layoutRevision, a.interactionRevision, ...a.sectorRev].join();
  const before = still();
  w.day = a.growth.get(id)!.due - 0.01; tickRegrowth(w);
  assert.equal(still(), before, "nothing changes until something is due");
  const sectors = [...a.sectorRev], layout = a.layoutRevision;
  w.day += 0.02; tickRegrowth(w);
  assert.equal(stageOf(a, id), 1);
  assert.ok(a.layoutRevision > layout);
  const moved = [...a.sectorRev].flatMap((r, i) => (r !== sectors[i] ? [i] : []));
  assert.ok(moved.length >= 1 && moved.length <= 4, `only the sectors round the tree (${moved.length})`);
});

// ------------------------------------------------------------------ far off, and saved
test("trees grow far from the golem and over a time skip", () => {
  const w = newWorld(), a = getArea(w, "surface");
  assert.equal(player(w).area, "dungeon");
  const p = a.propsOfKind("tree")[0];
  stumpIt(a, p.id);
  w.lod = null;
  stepWorld(w, DT);
  assert.equal(stageOf(a, p.id), 0);
  advanceDay(w, 24 * 30); // a month goes by at a stroke
  for (let i = 0; i < 4; i++) stepWorld(w, DT);
  assert.equal(stageOf(a, p.id), 3, "it went through every stage it was due for");
  assert.ok(!a.prop(p.id)!.taken);
  // and a skip to an hour of the clock (advanceDayTo) counts like any other time
  stumpIt(a, p.id); stepWorld(w, DT);
  const due = a.growth.get(p.id)!.due;
  while (w.day < due) advanceDayTo(w, (((w.day % 1) * 24) + 23) % 24);
  stepWorld(w, DT);
  assert.equal(stageOf(a, p.id), 1);
});

test("a save holds every stage exactly, and the loaded world goes on as the saved one does", () => {
  const w = newWorld(), a = getArea(w, "surface");
  const [one, two] = a.propsOfKind("tree").slice(0, 2).map((p) => p.id);
  stumpIt(a, one); stumpIt(a, two); a.removeProp(two);
  tickRegrowth(w);
  const check = (when: string) => {
    const save = serialize(w), back = roundTrip(w);
    assert.deepEqual(serialize(back), save, when);
    const b = back.areas.get("surface")!;
    assert.deepEqual([...b.growth].sort(), [...a.growth].sort(), when);
    assert.equal(b.growthDue, a.growthDue, when);
    pass(back, LONGEST);
    assert.equal(standing(b), standing(a) + a.growth.size, `${when}: the loaded world's trees come back`);
  };
  check("a stump, and bare ground");
  until(w, a, one, 1); check("a sapling");
  pass(w, 1.3); check("half way through a stage");
  until(w, a, one, 2); check("a young tree");
  until(w, a, one, 3); until(w, a, two, 3); check("grown");
  assert.equal(serialize(w).areas.surface.growth, undefined);
});

test("a save from before trees came back (v51) has its felled trees back in time", () => {
  assert.equal(SAVE_VERSION, 54);
  const w = newWorld(), a = getArea(w, "surface");
  const [one, two] = a.propsOfKind("tree").slice(0, 2).map((p) => p.id), trees = standing(a);
  stumpIt(a, one); a.removeProp(two); // as a v51 save would hold them: a stump, and a stump broken up
  const old = JSON.parse(JSON.stringify(serialize(w)));
  old.version = 51;
  assert.equal(old.areas.surface.growth, undefined);
  assert.equal((migrate(old, MIGRATIONS) as { version: number }).version, 54);
  const back = deserialize(old), b = back.areas.get("surface")!;
  assert.ok(b.prop(one)!.taken && !b.prop(two), "loaded as it was");
  tickRegrowth(back);
  assert.deepEqual([...b.growth.keys()].sort(), [one, two].sort());
  assert.ok([...b.growth.values()].every((g) => g.stage === 0 && g.due >= back.day + REGROWTH.days[0][0]), "dated from the load");
  pass(back, LONGEST);
  assert.equal(standing(b), trees);
});

// ------------------------------------------------------------------ cleared, and worked
test("a blow flattens a sapling or a young tree, which starts over", () => {
  for (const stage of [1, 2]) {
    const w = newWorld(); enterYard(w);
    const a = yard(w);
    stumpIt(a, TREE);
    player(w).x = 3 * TS; player(w).y = 3 * TS;
    until(w, a, TREE, stage);
    player(w).x = 9 * TS + 8; player(w).y = 6 * TS + 6;
    punchAt(w);
    frames(w, 2);
    assert.equal(a.prop(growthId(TREE, stage)), undefined, `stage ${stage} gone`);
    assert.equal(stageOf(a, TREE), 0);
    assert.equal(onGround(w, "wood"), 0, "for nothing");
    assert.deepEqual(harvestReach(a, 9 * TS + 8, 5 * TS + 14, 20), []);
    player(w).x = 3 * TS; player(w).y = 3 * TS;
    pass(w, LONGEST);
    assert.equal(standing(a), 1);
  }
});

test("a worker after wood leaves the saplings and young trees alone", () => {
  const { w, worker: wk } = fixture(), a = yard(w);
  Object.assign(wk, { area: YARD, x: 3 * TS, y: 3 * TS });
  const lumber = () => findSource(w, wk, workType("lumbering")!, new Set());
  assert.deepEqual(lumber(), { area: YARD, prop: TREE });
  stumpIt(a, TREE);
  assert.deepEqual(lumber(), { area: YARD, prop: TREE }, "the stump is wood");
  for (const stage of [1, 2]) {
    until(w, a, TREE, stage);
    assert.notDeepEqual(lumber(), { area: YARD, prop: growthId(TREE, stage) });
    assert.equal(lumber(), null, "nothing there to wait on");
    assert.equal(applyEffect(w, wk, { op: "harvest" }, { kind: "harvest", propId: growthId(TREE, stage), x: 0, y: 0 }), false);
  }
  until(w, a, TREE, 3);
  assert.deepEqual(lumber(), { area: YARD, prop: TREE });
});
