import test from "node:test";
import assert from "node:assert/strict";
import { SKELETON, SKELETONS } from "../src/game/content/skeletons";
import { ATTACKS, BODIES, GOLEM_MAX_HP } from "../src/game/content/combat";
import { FS, TS } from "../src/game/content/tiles";
import { OVERWORLD_ID } from "../src/game/content/places";
import { createWorld, enterArea, getArea, makeActor, player, type Actor, type World } from "../src/game/world/world";
import { serialize, deserialize, migrate } from "../src/game/world/save";
import { isLiving, slainFlag } from "../src/game/sim/skeletons";
import { stepPlayer, stepWorld } from "../src/game/sim/step";
import { boxFree } from "../src/game/sim/collision";
import { clearLine } from "../src/game/sim/senses";
import { golemHp, hpOf } from "../src/game/sim/combat";
import { sprintSpeed } from "../src/game/sim/actorStats";

void FS; void OVERWORLD_ID;
const skeletons = (w: World) => w.actors.filter((a) => a.skeleton);
const rocks = (w: World) => w.actors.filter((a) => a.definition === "rock_slime");
const idle = (a: Actor) => { a.skeleton!.state = "idle"; a.skeleton!.t = 0; a.skeleton!.dur = 1e9; };
const run = (w: World, s: number, attack = false) => {
  for (let t = 0; t < s * 60; t++) { stepPlayer(w, 1 / 60, { ix: 0, iy: 0, use: false, attack: attack && t === 0 }); stepWorld(w, 1 / 60); }
};
/** The golem on open ground `dx` px to the right of skeleton `a` (the skeleton stands about, facing right). */
function golemBeside(w: World, a: Actor, dx: number) {
  const pl = player(w), area = getArea(w, "dungeon");
  idle(a); a.facing = "right";
  enterArea(w, pl, "dungeon", a.x + dx, a.y);
  assert.ok(boxFree(area, pl.x, pl.y), "the golem has room to stand");
  assert.ok(clearLine(area, a.x, a.y, pl.x, pl.y), "nothing between them");
  return pl;
}
/** The great hall's skeleton, in the open. */
const hall = (w: World) => w.actors.find((a) => a.id === "skeleton.2")!;

test("skeletons rise on free dungeon floor, away from the start, and only there", () => {
  const w = createWorld(7), area = getArea(w, "dungeon");
  assert.equal(skeletons(w).length, SKELETONS.length);
  const start = area.start;
  for (const row of SKELETONS) {
    const a = skeletons(w).find((x) => x.id === row.id)!;
    assert.equal(a.area, "dungeon");
    assert.equal(a.definition, "skeleton");
    assert.ok(Math.hypot(a.x - (row.tx * TS + 8), a.y - (row.ty * TS + 11)) < TS, `${row.id} is at its authored spot`);
    assert.ok(boxFree(area, a.x, a.y), row.id);
    assert.ok(Math.hypot(a.x - start.x, a.y - start.y) > 12 * TS, `${row.id} is well away from where the golem wakes`);
  }
  getArea(w, OVERWORLD_ID);
  assert.ok(skeletons(w).every((a) => a.area === "dungeon"));
  // bare bone: nothing worn, nothing carried
  for (const a of skeletons(w)) { assert.equal(a.inventory.length, 0); assert.deepEqual(a.gear, {}); assert.equal(a.powerCore, null); }
});

test("with nothing alive in sight a skeleton shambles about near where it rose, and harms nobody", () => {
  const w = createWorld(7), area = getArea(w, "dungeon"), pl = player(w);
  const a = hall(w), home = { ...a.skeleton!.home }, from = { x: a.x, y: a.y };
  let walked = 0, was = { x: a.x, y: a.y };
  const states = new Set<string>();
  for (let t = 0; t < 90 * 60; t++) {
    stepWorld(w, 1 / 60);
    states.add(a.skeleton!.state);
    walked += Math.hypot(a.x - was.x, a.y - was.y); was = { x: a.x, y: a.y };
    assert.ok(boxFree(area, a.x, a.y), "free ground");
    assert.ok(Math.hypot(a.x - home.x, a.y - home.y) <= SKELETON.range + 20, "near where it rose");
  }
  assert.ok(walked > 40, `it walked ${walked.toFixed(0)} px`);
  assert.ok(Math.hypot(a.x - from.x, a.y - from.y) > 0 || walked > 40);
  assert.ok(states.has("wander") && states.has("idle") && !states.has("hunt"), [...states].join());
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
});

test("it goes for the golem once it sees it, striking as it comes, and walks on while it does", () => {
  const w = createWorld(7), a = hall(w), pl = golemBeside(w, a, 70);
  let swingWhileWalking = false, least = GOLEM_MAX_HP;
  for (let t = 0; t < 8 * 60; t++) {
    stepPlayer(w, 1 / 60, { ix: 0, iy: 0, use: false });
    stepWorld(w, 1 / 60);
    if (a.skeleton!.swing >= 0 && a.moving) swingWhileWalking = true;
    least = Math.min(least, golemHp(pl));
  }
  assert.equal(a.skeleton!.target, pl.id);
  assert.ok(least < GOLEM_MAX_HP, "the golem was hurt");
  assert.ok(swingWhileWalking, "a swing played out while it was still moving");
  assert.ok(least >= GOLEM_MAX_HP - 8 * ATTACKS.skeletonClaw.damage, "one claw at a time, with a wait between");
});

test("it has one pace and cannot sprint: a walking golem gets away, a sprinting one far more so", () => {
  const w = createWorld(7), a = hall(w), pl = golemBeside(w, a, 70);
  let fastest = 0, was = { x: a.x, y: a.y };
  for (let t = 0; t < 6 * 60; t++) {
    stepPlayer(w, 1 / 60, { ix: 0, iy: 0, use: false });
    stepWorld(w, 1 / 60);
    fastest = Math.max(fastest, Math.hypot(a.x - was.x, a.y - was.y) * 60); was = { x: a.x, y: a.y };
  }
  assert.ok(fastest > SKELETON.walk * 1.5, "it hurried after the golem");
  assert.ok(fastest <= SKELETON.chase + 0.5, `${fastest.toFixed(1)} px/s is no faster than its one pace`);
  assert.ok(sprintSpeed(w, pl) > SKELETON.chase, "the golem's sprint outruns it");
  assert.ok(SKELETON.chase < 48, "and so does its walk (48 px/s)");
});

test("it sees in a cone: something alive behind it, out past arm's reach, goes unnoticed until it turns", () => {
  const w = createWorld(7), a = hall(w), pl = golemBeside(w, a, 70);
  a.facing = "left"; // (the golem is to its right: behind it)
  run(w, 3);
  assert.equal(a.skeleton!.state, "idle");
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
  a.facing = "right";
  run(w, 1);
  assert.equal(a.skeleton!.state, "hunt");
});

test("slimes are not alive: skeletons leave them alone, rock slimes included", () => {
  const w = createWorld(7), a = hall(w), pl = player(w), slime = rocks(w)[0];
  idle(a); a.facing = "right";
  slime.x = a.x + 12; slime.y = a.y; slime.slime!.home = { x: slime.x, y: slime.y };
  const before = slime.hp;
  assert.ok(!isLiving(w, slime));
  run(w, 30);
  assert.equal(a.skeleton!.state, "idle");
  assert.equal(a.skeleton!.target, null);
  assert.equal(slime.hp, before);
  assert.ok(w.actors.includes(slime));
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
});

test("what is alive: the golem, folk and animals; not oozes, bones or constructs", () => {
  const w = createWorld(7), pl = player(w), a = hall(w);
  assert.ok(isLiving(w, pl));
  assert.ok(!isLiving(w, slimeLike(w)) && !isLiving(w, a));
  const deer = makeActor("deer.t", "deer", "dungeon", 0, 0);
  deer.animal = { state: "idle" } as Actor["animal"];
  assert.ok(isLiving(w, deer));
  deer.animal!.state = "dead";
  assert.ok(!isLiving(w, deer));
  assert.ok(!isLiving(w, makeActor("w.t", "worker_golem", "dungeon", 0, 0)));
  assert.ok(!isLiving(w, makeActor("h.t", "labour_golem", "dungeon", 0, 0)));
});
function slimeLike(w: World) { return rocks(w)[0]; }

test("two slams break a skeleton, which leaves nothing, and it stays broken across a save", () => {
  const w = createWorld(7), area = getArea(w, "dungeon"), a = hall(w), pl = golemBeside(w, a, 10);
  pl.x = a.x - 10; pl.facing = "right";
  const loose = () => area.loose.filter((l) => !l.taken).length, base = loose();
  const full = hpOf(w, a);
  assert.ok(full >= BODIES.skeleton.hp[0] && full <= BODIES.skeleton.hp[1]);
  run(w, 2, true);
  assert.equal(a.hp, full - ATTACKS.golemSlam.damage * 2, "a blunt blow breaks bone twice as well");
  run(w, 2, true);
  assert.ok(!w.actors.includes(a));
  assert.ok(w.flags.has(slainFlag(a.id)));
  assert.equal(loose(), base, "bare bone: nothing dropped");
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(skeletons(back).length, SKELETONS.length - 1);
  assert.ok(!skeletons(back).some((s) => s.id === a.id));
});

test("a skeleton mid-hunt is saved and resumes, and a save from before them gains them", () => {
  const w = createWorld(7), a = hall(w);
  golemBeside(w, a, 60);
  run(w, 1);
  assert.equal(a.skeleton!.state, "hunt");
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(back.actors.find((s) => s.id === a.id)!.skeleton!.state, "hunt");
  const old = JSON.parse(JSON.stringify(serialize(createWorld(7))));
  old.version = 40;
  old.actors = old.actors.filter((s: { kind: string }) => s.kind !== "skeleton");
  assert.equal((migrate(old) as { version: number }).version, 41);
  assert.equal(skeletons(deserialize(old)).length, SKELETONS.length);
});
