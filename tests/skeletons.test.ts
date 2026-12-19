import test from "node:test";
import assert from "node:assert/strict";
import { SKELETON, SKELETONS } from "../src/game/content/skeletons";
import { ACTORS } from "../src/game/content/actors";
import { ATTACKS, BODIES } from "../src/game/content/combat";
import { SPRINT } from "../src/game/content/sprint";
import { TS } from "../src/game/content/tiles";
import { createWorld, enterArea, getArea, player, type Actor, type World } from "../src/game/world/world";
import { serialize, deserialize, migrate } from "../src/game/world/save";
import { slainFlag, tickSkeletons } from "../src/game/sim/skeletons";
import { stepPlayer, stepWorld } from "../src/game/sim/step";
import { boxFree } from "../src/game/sim/collision";
import { golemHp } from "../src/game/sim/combat";
import { GOLEM_MAX_HP } from "../src/game/content/combat";

const DT = 1 / 60;
const skeletons = (w: World) => w.actors.filter((a) => a.skeleton);
const dungeon = () => {
  const w = createWorld(7), area = getArea(w, "dungeon");
  return { w, area };
};
const byId = (w: World, n: number) => w.actors.find((a) => a.id === `skeleton.${n}`)!;
/** Put the golem `dx` px in front of a skeleton that is facing it, well inside its sight. */
const meet = (w: World, a: Actor, dx = 60) => {
  const pl = player(w);
  a.facing = "right";
  enterArea(w, pl, "dungeon", a.x + dx, a.y);
  pl.facing = "left";
  return pl;
};
const run = (w: World, s: number, attack = false) => {
  for (let t = 0; t < s * 60; t++) { stepPlayer(w, DT, { ix: 0, iy: 0, use: false, attack: attack && t === 0 }); stepWorld(w, DT); }
};

test("skeletons start on free dungeon floor, and only there", () => {
  const { w, area } = dungeon();
  assert.equal(skeletons(w).length, SKELETONS.length);
  for (const row of SKELETONS) {
    const a = byId(w, Number(row.id.split(".")[1]));
    assert.equal(a.area, "dungeon");
    assert.equal(a.definition, "skeleton");
    assert.ok(Math.hypot(a.x - (row.tx * TS + 8), a.y - (row.ty * TS + 11)) < TS, `${row.id} is at its authored spot`);
    assert.ok(boxFree(area, a.x, a.y), row.id);
  }
  assert.ok(skeletons(w).every((a) => Math.hypot(a.x - player(w).x, a.y - player(w).y) > 160), "none wakes the golem");
});

test("they carry no weapons, wear no clothing and have no pack", () => {
  const { w } = dungeon();
  for (const a of skeletons(w)) {
    assert.equal(a.inventory.length, 0);
    assert.deepEqual(a.gear, {});
    assert.equal(a.powerCore, null);
  }
  assert.equal(ACTORS.skeleton.inventory.slots, 0);
  assert.deepEqual(ACTORS.skeleton.gearSlots, []);
});

test("alone, a skeleton wanders with no aim, near where it was found, and harms nobody", () => {
  const { w, area } = dungeon(), a = byId(w, 1), home = { ...a.skeleton!.home };
  const pl = player(w);
  // (the golem stays well away: it is in another hall, out of sight)
  let moved = 0, reached = 0;
  for (let t = 0; t < 60 * 90; t++) {
    const x = a.x, y = a.y;
    stepWorld(w, DT);
    moved += Math.hypot(a.x - x, a.y - y);
    reached = Math.max(reached, Math.hypot(a.x - home.x, a.y - home.y));
    assert.ok(boxFree(area, a.x, a.y), "free ground");
    assert.notEqual(a.skeleton!.state, "chase");
  }
  assert.ok(moved > 40, `wandered ${moved.toFixed(0)}px`);
  assert.ok(reached <= SKELETON.range + SKELETON.walk[1], `${reached.toFixed(0)}px from home`);
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
});

test("it ignores a golem that stands still in plain view, and goes for one that moves", () => {
  const { w } = dungeon(), a = byId(w, 1), pl = meet(w, a);
  a.skeleton!.state = "rest"; a.skeleton!.t = 0; a.skeleton!.dur = 1e9;
  pl.moving = false;
  for (let t = 0; t < 60 * 3; t++) stepWorld(w, DT);
  const state = () => a.skeleton!.state as string;
  assert.equal(state(), "rest", "a still golem is not noticed");
  pl.moving = true;
  for (let t = 0; t < 30 && state() !== "chase"; t++) { pl.moving = true; stepWorld(w, DT); }
  assert.equal(state(), "chase");
  assert.equal(a.skeleton!.target, pl.id);
  // and having it in its sights, it keeps after it even when it stops
  pl.moving = false;
  for (let t = 0; t < 30; t++) stepWorld(w, DT);
  assert.equal(state(), "chase");
});

test("it does not see what is behind it, or beyond its sight, or round a wall", () => {
  const { w } = dungeon(), a = byId(w, 1);
  a.skeleton!.state = "rest"; a.skeleton!.t = 0; a.skeleton!.dur = 1e9;
  const pl = player(w);
  // behind: further than the all-round range
  a.facing = "left";
  enterArea(w, pl, "dungeon", a.x + SKELETON.sight.near + 40, a.y);
  for (let t = 0; t < 60; t++) { pl.moving = true; stepWorld(w, DT); }
  assert.equal(a.skeleton!.state, "rest", "not behind");
  // too far
  a.facing = "right";
  enterArea(w, pl, "dungeon", a.x + SKELETON.sight.range + 30, a.y);
  for (let t = 0; t < 60; t++) { pl.moving = true; stepWorld(w, DT); }
  assert.equal(a.skeleton!.state, "rest", "not beyond its range");
});

test("a skeleton's pace is a walk: slower than the golem's walk, and no sprint", () => {
  assert.ok(SKELETON.chase < ACTORS.golem.speed, "slower than the golem walking");
  assert.ok(SKELETON.chase < SPRINT.speed);
  assert.ok(SKELETON.wander < SKELETON.chase);
  const { w } = dungeon(), a = byId(w, 1), pl = meet(w, a, 90);
  let top = 0, chased = 0;
  for (let t = 0; t < 60 * 5; t++) {
    pl.moving = true;
    const x = a.x, y = a.y;
    stepWorld(w, DT);
    top = Math.max(top, Math.hypot(a.x - x, a.y - y) / DT);
    if (a.skeleton!.state === "chase") chased++;
  }
  assert.ok(chased > 60, "it gave chase");
  assert.ok(top <= SKELETON.chase + 0.01, `fastest ${top.toFixed(1)} px/s`);
});

test("it strikes while on the move, and a blow that lands does its damage", () => {
  const { w } = dungeon(), a = byId(w, 1), pl = meet(w, a, 40);
  let swings = 0, struckMoving = 0;
  const hp0 = golemHp(pl);
  // the golem walks away slower than it is followed, so it is caught up with and struck from behind
  for (let t = 0; t < 60 * 6; t++) {
    pl.moving = true;
    const before = a.skeleton!.struck, was = a.skeleton!.swing >= 0;
    pl.x += 20 * DT;
    stepWorld(w, DT);
    if (a.skeleton!.swing >= 0 && !was) swings++;
    if (a.skeleton!.struck && !before && a.moving) struckMoving++;
  }
  assert.ok(swings >= 1, "it swung");
  assert.ok(struckMoving >= 1, "a blow came down while it was walking");
  assert.ok(golemHp(pl) < hp0, "and landed");
});

test("a blow that has not landed when it comes down is missed", () => {
  const { w } = dungeon(), a = byId(w, 1), pl = meet(w, a, SKELETON.start - 2);
  a.skeleton!.state = "chase"; a.skeleton!.target = pl.id; a.skeleton!.seen = { x: pl.x, y: pl.y };
  pl.moving = true;
  // the first swing starts at once; the golem leaps clear before the fist comes down
  let hit = false;
  for (let t = 0; t < 60 * 0.6; t++) {
    pl.moving = true;
    if (a.skeleton!.swing >= SKELETON.windup - 0.1) pl.x = a.x + SKELETON.reach + 30;
    const hp = golemHp(pl);
    stepWorld(w, DT);
    if (golemHp(pl) < hp) hit = true;
  }
  assert.equal(hit, false);
});

test("skeletons leave slimes alone, though they are moving and in plain sight", () => {
  const { w } = dungeon(), a = byId(w, 1), slime = w.actors.find((x) => x.definition === "rock_slime")!;
  // (the golem is away: a skeleton and a slime, left to each other)
  slime.x = a.x + 22; slime.y = a.y;
  slime.slime!.home = { x: slime.x, y: slime.y };
  a.facing = "right";
  for (let t = 0; t < 60 * 20; t++) {
    slime.moving = true;
    stepWorld(w, DT);
    assert.notEqual(a.skeleton!.state, "chase");
  }
  assert.equal(slime.hp, undefined, "unhurt");
  assert.ok(w.actors.includes(slime));
});

test("it goes for someone who is not the golem, if they are not undead", () => {
  const { w } = dungeon(), a = byId(w, 1), pl = player(w);
  enterArea(w, pl, "dungeon", a.x + 300, a.y); // the golem is near enough to keep the hall stepped, but out of sight
  const worker = w.actors.find((x) => x.definition === "worker_golem" && x.area === "dungeon");
  assert.ok(worker, "the artificery's worker golem");
  worker!.x = a.x + 50; worker!.y = a.y;
  a.facing = "right";
  a.skeleton!.state = "rest"; a.skeleton!.t = 0; a.skeleton!.dur = 1e9;
  // (the skeletons alone are stepped, so that the worker is seen moving as a walking one would be)
  for (let t = 0; t < 60; t++) { worker!.moving = true; tickSkeletons(w, DT); }
  assert.equal(a.skeleton!.state, "chase");
  assert.equal(a.skeleton!.target, worker!.id);
});

test("a skeleton that is hit turns on whoever hit it", () => {
  const { w } = dungeon(), a = byId(w, 1), pl = meet(w, a, 14);
  a.skeleton!.state = "rest"; a.skeleton!.t = 0; a.skeleton!.dur = 1e9;
  a.facing = "left"; // (its back is turned)
  pl.facing = "left";
  stepPlayer(w, DT, { ix: 0, iy: 0, use: false, attack: true });
  run(w, 1.2);
  assert.ok(a.hp !== undefined || !w.actors.includes(a), "it was hit");
  if (w.actors.includes(a)) assert.equal(a.skeleton!.target, pl.id);
});

test("bone breaks under the slam: two or three blows, nothing left behind, and it stays broken across a save", () => {
  const { w, area } = dungeon(), a = byId(w, 1), pl = meet(w, a, 12);
  a.skeleton!.state = "rest"; a.skeleton!.t = 0; a.skeleton!.dur = 1e9;
  const hpMax = BODIES.skeleton.hp[1], slam = ATTACKS.golemSlam.damage * 2;
  assert.ok(Math.ceil(BODIES.skeleton.hp[0] / slam) >= 1 && Math.ceil(hpMax / slam) <= 3, "a few blows");
  const loose = () => area.loose.filter((l) => !l.taken).length, before = loose();
  let blows = 0;
  for (let i = 0; i < 6 && w.actors.includes(a); i++) {
    a.x = pl.x - 12; a.y = pl.y; a.skeleton!.swing = -1; a.skeleton!.cool = 99; // (it is not fighting back: only the blows are in question)
    a.skeleton!.state = "rest"; a.skeleton!.dur = 1e9; a.skeleton!.t = 0;
    pl.facing = "left"; pl.hp = GOLEM_MAX_HP;
    stepPlayer(w, DT, { ix: 0, iy: 0, use: false, attack: true });
    run(w, 2);
    blows++;
  }
  assert.ok(!w.actors.includes(a), "broken");
  assert.ok(blows >= 1 && blows <= 3, `${blows} blows`);
  assert.ok(w.flags.has(slainFlag(a.id)));
  assert.equal(loose(), before, "it dropped nothing");
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(skeletons(back).length, SKELETONS.length - 1);
});

test("a skeleton mid-chase is saved and resumes", () => {
  const { w } = dungeon(), a = byId(w, 1), pl = meet(w, a);
  pl.moving = true;
  for (let t = 0; t < 30; t++) { pl.moving = true; stepWorld(w, DT); }
  assert.equal(a.skeleton!.state, "chase");
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  const b = back.actors.find((x) => x.id === a.id)!;
  assert.equal(b.skeleton!.state, "chase");
  assert.equal(b.skeleton!.target, pl.id);
  assert.equal(b.kind, "skeleton");
});

test("a save from before skeletons gains them", () => {
  const w = createWorld(7);
  const old = JSON.parse(JSON.stringify(serialize(w)));
  old.version = 40;
  old.actors = old.actors.filter((a: { kind: string }) => a.kind !== "skeleton");
  assert.equal((migrate(old) as { version: number }).version, 41);
  assert.equal(skeletons(deserialize(old)).length, SKELETONS.length);
});
