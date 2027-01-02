import test from "node:test";
import assert from "node:assert/strict";
import { ROCK_SLIMES, SLIME, SLIMES } from "../src/game/content/slimes";
import { isUnderground } from "../src/game/content/levels";
import { ATTACKS, BODIES } from "../src/game/content/combat";
import { OVERWORLD_ID } from "../src/game/content/places";
import { FS, TS } from "../src/game/content/tiles";
import { createWorld, enterArea, getArea, player, type World } from "../src/game/world/world";
import { asV53Layout, serialize, deserialize, migrate } from "../src/game/world/save";
import { slainFlag } from "../src/game/sim/slimes";
import { stepPlayer, stepWorld } from "../src/game/sim/step";
import { boxFree } from "../src/game/sim/collision";
import { golemHp } from "../src/game/sim/combat";
import { GOLEM_MAX_HP } from "../src/game/content/combat";

const slimes = (w: World) => w.actors.filter((a) => a.slime && a.definition === "slime");
/** The halls' own. (The old quarry's are set down when somebody first goes there.) */
const HALLS = ROCK_SLIMES.filter((r) => r.area === "dungeon");
const rocks = (w: World) => w.actors.filter((a) => a.definition === "rock_slime");
const run = (w: World, s: number, attack = false) => {
  for (let t = 0; t < s * 60; t++) { stepPlayer(w, 1 / 60, { ix: 0, iy: 0, use: false, attack: attack && t === 0 }); stepWorld(w, 1 / 60); }
};
const surface = () => {
  const w = createWorld(7), area = getArea(w, OVERWORLD_ID);
  enterArea(w, player(w), OVERWORLD_ID, area.start.x, area.start.y);
  return { w, area };
};
/** Stand the golem so its fists land on a slime that is sitting still. */
const faceSlime = (w: World) => {
  const a = slimes(w)[0], pl = player(w);
  a.slime!.state = "rest"; a.slime!.t = 0; a.slime!.dur = 1e9;
  enterArea(w, pl, OVERWORLD_ID, a.x - 10, a.y);
  pl.facing = "right";
  return a;
};

test("slimes start on free woodland ground", () => {
  const { w, area } = surface();
  assert.equal(slimes(w).length, SLIMES.length);
  for (const a of slimes(w)) {
    assert.ok(boxFree(area, a.x, a.y), a.id);
    const i = Math.floor((a.y - 1) / TS) * area.w + Math.floor(a.x / TS);
    assert.ok(area.base.style![i] === FS.LEAF || area.base.style![i] === FS.MOSS, `${a.id} is on woodland floor`);
  }
});

test("a slime hops about near home, on free ground, and never hurts the golem", () => {
  const { w, area } = surface(), a = slimes(w)[0], pl = player(w);
  enterArea(w, pl, OVERWORLD_ID, a.x - 14, a.y);
  const home = { ...a.slime!.home };
  let hops = 0, was = a.slime!.state;
  for (let t = 0; t < 60 * 60; t++) {
    stepWorld(w, 1 / 60);
    if (a.slime!.state === "hop" && was === "rest") hops++;
    was = a.slime!.state;
    assert.ok(boxFree(area, a.x, a.y), "free ground");
    assert.ok(Math.hypot(a.x - home.x, a.y - home.y) <= SLIME.range + 0.01, "near home");
  }
  assert.ok(hops > 10, `hopped ${hops} times`);
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
});

test("two punches kill a slime, which drops gel and stays dead across a save", () => {
  const { w, area } = surface(), a = faceSlime(w);
  const gel = () => area.loose.filter((l) => !l.taken && l.item === "slime_gel").length;
  const at = { x: a.x, y: a.y }, near = Math.hypot(a.x - player(w).x, a.y - player(w).y);
  run(w, 2, true);
  assert.equal(a.hp, BODIES.slime.hp[0] - ATTACKS.golemPunch.damage);
  assert.equal(gel(), 0);
  // it does not sit there and wait for the next one
  assert.ok(Math.hypot(a.x - at.x, a.y - at.y) > SLIME.hop[1] && Math.hypot(a.x - player(w).x, a.y - player(w).y) > near + 8, "hopped away from the golem");
  a.slime!.scare = null;
  faceSlime(w);
  run(w, 2, true);
  assert.ok(!w.actors.includes(a));
  assert.ok(w.flags.has(slainFlag(a.id)));
  assert.equal(gel(), 1);
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(slimes(back).length, SLIMES.length - 1);
  assert.equal(back.areas.get(OVERWORLD_ID)!.loose.filter((l) => l.item === "slime_gel").length, 1);
});

test("the gel can be picked up", () => {
  const { w } = surface(), a = faceSlime(w), pl = player(w);
  a.hp = 1;
  run(w, 2, true);
  enterArea(w, pl, OVERWORLD_ID, a.x - 8, a.y);
  pl.facing = "right";
  stepPlayer(w, 1 / 60, { ix: 0, iy: 0, use: true });
  run(w, 2);
  assert.ok(pl.inventory.some((s) => s?.item === "slime_gel"));
});

test("a save from before slimes gains them", () => {
  const { w } = surface();
  const old = asV53Layout(JSON.parse(JSON.stringify(serialize(w))));
  old.version = 32;
  old.actors = old.actors.filter((a: { kind: string }) => a.kind !== "slime");
  assert.equal((migrate(old) as { version: number }).version, 65);
  assert.equal(slimes(deserialize(old)).length, SLIMES.length);
});

test("rock slimes start on free floor under the ground, in the halls and the old quarry, and only there", () => {
  const w = createWorld(7);
  assert.equal(rocks(w).length, HALLS.length);
  for (const row of ROCK_SLIMES) {
    const area = getArea(w, row.area), a = rocks(w).find((x) => x.id === row.id)!;
    assert.equal(a.area, row.area);
    assert.ok(Math.hypot(a.x - (row.tx * TS + 8), a.y - (row.ty * TS + 11)) < TS, `${row.id} is at its authored spot`);
    assert.ok(boxFree(area, a.x, a.y), row.id);
  }
  getArea(w, OVERWORLD_ID);
  assert.equal(rocks(w).length, ROCK_SLIMES.length); assert.ok(rocks(w).every((a) => isUnderground(a.area)));
});

test("a rock slime hops about near home and never hurts the golem", () => {
  const w = createWorld(7), area = getArea(w, "dungeon"), a = rocks(w)[0], pl = player(w);
  enterArea(w, pl, "dungeon", a.x - 14, a.y);
  const home = { ...a.slime!.home };
  let hops = 0, was = a.slime!.state;
  for (let t = 0; t < 60 * 60; t++) {
    stepWorld(w, 1 / 60);
    if (a.slime!.state === "hop" && was === "rest") hops++;
    was = a.slime!.state;
    assert.ok(boxFree(area, a.x, a.y), "free ground");
    assert.ok(Math.hypot(a.x - home.x, a.y - home.y) <= SLIME.range + 0.01, "near home");
  }
  assert.ok(hops > 10, `hopped ${hops} times`);
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
});

test("a slain rock slime stays dead, and a save from before them gains them", () => {
  const w = createWorld(7);
  const old = asV53Layout(JSON.parse(JSON.stringify(serialize(w))));
  old.version = 39;
  old.actors = old.actors.filter((a: { definition: string }) => a.definition !== "rock_slime");
  assert.equal(rocks(deserialize(old)).length, HALLS.length);
  w.flags.add(slainFlag(ROCK_SLIMES[0].id));
  w.actors = w.actors.filter((a) => a.id !== ROCK_SLIMES[0].id);
  assert.equal(rocks(deserialize(JSON.parse(JSON.stringify(serialize(w))))).length, HALLS.length - 1);
});
