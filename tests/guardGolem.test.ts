// Guard golems (content/folk.ts: guard_golem): where they are, that they never go off duty, and how they compare with
// the watch in pace, health, blows and senses.
import { OVER } from "./support/places";
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();

import { ARCHETYPES, CENSUS } from "../src/game/content/folk";
import { ATTACKS, BODIES, GOLEM_MAX_HP, fightOf } from "../src/game/content/combat";
import { REACTION_PROFILES, SOUNDS } from "../src/game/content/reactions";
import { isFolk, planAt, spotById, turnHostile, folkPresent } from "../src/game/sim/folk";
import { stepWorld } from "../src/game/sim/step";
import { teleportTo } from "../src/game/sim/debug";
import { advanceDayTo } from "../src/game/sim/daytime";
import { bodyOf, damageTo, golemHp } from "../src/game/sim/combat";
import { actorById, createWorld, getArea, player, type Actor, type World } from "../src/game/world/world";
import { serialize, deserialize } from "../src/game/world/save";
import { drawGuardGolem, guardGolemPose } from "../src/game/golemGuardArt";
import { Pen } from "../src/game/util";

test("the advancing punch keeps its stride, draws back and extends one fist on impact", () => {
  const attack = fightOf("guard_golem").advance;
  const pose = (swing: number) => guardGolemPose({ facing: "right", moving: true, phase: 1, t: 0, swing, punching: true });
  const drawn = pose(attack.windup - 0.16), hit = pose(attack.windup);
  assert.ok(drawn.draw === 1 && drawn.punch === 0);
  assert.ok(hit.stride !== 0 && hit.punch === 1 && hit.slam === 0 && hit.lift === 0);
  assert.equal(pose(attack.swing).punch, 0);
});

test("guard golems stand tall, brace overhead and land on the combat hit frame", () => {
  const fight = fightOf("guard_golem");
  for (const facing of ["down", "up", "left", "right"] as const) {
    const pose = (swing: number) => guardGolemPose({ facing, moving: false, phase: 0, t: 0, swing });
    let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
    const ctx = { fillRect(x: number, y: number, width: number, height: number) {
      top = Math.min(top, y); bottom = Math.max(bottom, y + height);
      left = Math.min(left, x); right = Math.max(right, x + width);
    } };
    drawGuardGolem(new Pen(ctx as unknown as CanvasRenderingContext2D, false), 0, 0, pose(-1));
    assert.deepEqual([top, bottom], [-27, 0]);
    if (facing === "down" || facing === "up") assert.equal(right - left, 24);
    assert.equal(pose(fight.windup - 0.2).lift, 1);
    assert.ok(pose(fight.windup - 0.01).slam < 1);
    assert.equal(pose(fight.windup).slam, 1);
    assert.deepEqual(pose(fight.swing), pose(-1));
  }
});
import { DT } from "./helpers";

const golems = (w: World) => w.actors.filter((a) => isFolk(a) && a.person!.archetype === "guard_golem");
function at(spot: string, hour = 10): World {
  const w = createWorld(7), s = spotById(getArea(w, OVER), spot, "westwake")!;
  advanceDayTo(w, hour);
  assert.ok(teleportTo(w, player(w), OVER, s.x, s.y));
  return w;
}
function run(w: World, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += DT) { stepWorld(w, DT); each?.(); w.events = []; }
}

test("four in Westwake and two in each village, each with a post or a round that exists", () => {
  const rows = CENSUS.filter((r) => r.archetype === "guard_golem");
  const by = (z: string) => rows.filter((r) => r.zone === z).length;
  assert.deepEqual(["westwake", "bracken", "dale", "marshend"].map(by), [4, 2, 2, 2]);
  const w = createWorld(7), area = getArea(w, OVER);
  assert.equal(golems(w).length, 10);
  for (const a of golems(w)) {
    assert.ok(a.person!.post || a.person!.route, a.id);
    if (a.person!.post) assert.ok(spotById(area, a.person!.post, a.person!.zone), a.id);
    assert.deepEqual(a.person!.traits, []);
  }
});

test("they are on duty at every hour of the day, never asleep or indoors", () => {
  const w = createWorld(7); getArea(w, OVER);
  for (const a of golems(w)) for (let h = 0; h < 48; h++) {
    assert.equal(planAt(w, a, 3 + h / 24).act, a.person!.post ? "post" : "patrol", `${a.id} at ${h}`);
  }
  for (const hour of [2, 13]) {
    const t = at("wander.sq.1", hour); run(t, DT);
    for (const a of golems(t).filter((x) => x.person!.zone === "westwake")) assert.ok(folkPresent(a) && a.life!.pose !== "lie", `${a.id} at ${hour}`);
  }
});

test("the gate golems hold their posts and the others walk their rounds", () => {
  const w = at("wander.sq.1", 1), from = new Map<string, { x: number; y: number }>(), far = new Map<string, number>();
  run(w, DT);
  const town = golems(w).filter((a) => a.person!.zone === "westwake");
  for (const a of town) from.set(a.id, { x: a.x, y: a.y });
  run(w, 90, () => { for (const a of town) { const o = from.get(a.id)!; far.set(a.id, Math.max(far.get(a.id) ?? 0, Math.hypot(a.x - o.x, a.y - o.y))); } });
  for (const a of town) {
    if (a.person!.post) assert.ok(far.get(a.id)! < 48, `${a.id} moved ${far.get(a.id)}`);
    else assert.ok(far.get(a.id)! > 80, `${a.id} only moved ${far.get(a.id)}`);
  }
});

test("against the watch: slower, tougher, hits much harder, sees and hears further", () => {
  const g = ARCHETYPES.guard_golem, v = ARCHETYPES.watch, w = createWorld(7);
  assert.ok(g.speed < v.speed);
  assert.ok(BODIES.guardGolem.hp[0] > BODIES.watch.hp[1]);
  getArea(w, OVER);
  assert.equal(bodyOf(golems(w)[0]), BODIES.guardGolem);
  const hit = (k: keyof typeof ATTACKS) => damageTo(player(w), ATTACKS[k].damage, ATTACKS[k].type);
  assert.ok(hit("golemGuardFists") >= 4 * hit("guardSpear"));
  const a = REACTION_PROFILES.guard_golem, b = REACTION_PROFILES.watch;
  assert.ok(a.sight.range > b.sight.range && a.sight.fov > b.sight.fov && a.sight.near > b.sight.near);
  assert.ok(a.hearing > b.hearing && SOUNDS.thud * a.hearing > SOUNDS.thud * b.hearing);
  assert.deepEqual(a.on, b.on, "the same rules of engagement");
  assert.equal(fightOf("guard_golem").attack, ATTACKS.golemGuardFists);
  assert.equal(fightOf("watch").attack, ATTACKS.guardSpear);
});

test("a hostile guard golem closes in and lands its fists for their full weight", () => {
  const w = at("watch.golem.e"); run(w, DT);
  const a = actorById(w, "folk.golem.ww-01")!, pl = player(w);
  w.actors = w.actors.filter((x) => !isFolk(x) || x === a);
  pl.x = a.x + 18; pl.y = a.y;
  turnHostile(w, a);
  assert.ok(a.life!.fight);
  for (let t = 0; t < 8 && golemHp(pl) === GOLEM_MAX_HP; t += DT) { stepWorld(w, DT); w.events = []; }
  assert.ok(Math.abs(golemHp(pl) - (GOLEM_MAX_HP - ATTACKS.golemGuardFists.damage)) < 0.5, `${golemHp(pl)}`);
});

test("a save from before them gains them, once; one destroyed since stays destroyed", () => {
  const w = at("wander.sq.1"); run(w, 1);
  const s = serialize(w) as unknown as { version: number; actors: Actor[] };
  const back = deserialize({ ...s, version: 38, actors: s.actors.filter((a) => a.person?.archetype !== "guard_golem") });
  assert.equal(golems(back).length, 10);
  assert.equal(golems(deserialize(serialize(back))).length, 10);
  back.actors = back.actors.filter((a) => a.id !== "folk.golem.ww-03");
  assert.equal(golems(deserialize(serialize(back))).length, 9);
});
