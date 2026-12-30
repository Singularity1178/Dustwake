// NPC health, damage types and death (content/combat.ts, sim/combat.ts, sim/strike.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isTribal } from "../src/game/sim/tribes";
import { player, enterArea, getArea, actorById, type Actor, type World } from "../src/game/world/world";
import { ATTACKS, BODIES, EFFECTIVENESS, GOLEM_MAX_HP } from "../src/game/content/combat";
import { damageGolem, damageNpc, damageTo, golemHp, hpOf, maxHp, slainFlag } from "../src/game/sim/combat";
import { corpseById } from "../src/game/sim/corpses";
import { isFolk, archetypeOf, folkPresent } from "../src/game/sim/folk";
import { keeperId } from "../src/game/sim/shops";
import { roomOf } from "../src/game/world/rooms";
import { HAULERS } from "../src/game/content/haulers";
import { SLIMES } from "../src/game/content/slimes";
import { serialize, deserialize } from "../src/game/world/save";
import { events, frames, newWorld } from "./helpers";

const slam = (w: World) => { frames(w, 1, { ix: 0, iy: 0, use: false, attack: true }); frames(w, 70); };

/** The overworld with the golem in it, so the town and the wood are made. */
function outside(seed?: number): World {
  const w = newWorld(seed);
  const a = getArea(w, "surface");
  enterArea(w, player(w), "surface", a.start.x, a.start.y);
  frames(w, 2);
  return w;
}
const folk = (w: World) => w.actors.filter(isFolk);
const isWatch = (a: Actor) => archetypeOf(a).id === "watch";
const punchesToKill = (w: World, a: Actor) => Math.ceil(maxHp(w, a) / ATTACKS.golemPunch.damage);

/** Put the golem right beside `a`, facing them. */
function beside(w: World, a: Actor) {
  const pl = player(w);
  pl.area = a.area; pl.x = a.x - 16; pl.y = a.y; pl.facing = "right";
}

test("effectiveness: the six grades and their multipliers", () => {
  assert.deepEqual(EFFECTIVENESS, { effective2x: 4, effective: 2, normal: 1, resistant: 0.5, resistant2x: 0.25, immune: 0 });
});

test("citizens fall to 4-5 stone punches and the watch to 12-15, each with their own health", () => {
  const seen = { citizen: new Set<number>(), watch: new Set<number>() };
  for (let seed = 1; seed <= 12; seed++) {
    const w = outside(seed);
    for (const a of folk(w).filter((x) => x.person!.archetype !== "guard_golem" && !isTribal(x))) {
      const n = punchesToKill(w, a), kind = isWatch(a) ? "watch" : "citizen";
      const [lo, hi] = kind === "watch" ? [12, 15] : [4, 5];
      assert.ok(n >= lo && n <= hi, `${a.id}: ${n} slams`);
      seen[kind].add(n);
    }
  }
  assert.deepEqual([...seen.citizen].sort(), [4, 5]);
  assert.deepEqual([...seen.watch].sort(), [12, 13, 14, 15]);
});

test("a goblin falls to two or three stone punches or to one slam; a boss to eight or nine, or three", () => {
  const slams = (w: World, a: Actor) => Math.ceil(maxHp(w, a) / ATTACKS.golemSlam.damage), seen = { boss: new Set<string>(), rest: new Set<string>() };
  for (let seed = 1; seed <= 12; seed++) {
    const w = outside(seed);
    for (const a of folk(w).filter(isTribal)) seen[a.person!.archetype === "goblin_boss" ? "boss" : "rest"].add(`${punchesToKill(w, a)}/${slams(w, a)}`);
  }
  assert.deepEqual([[...seen.rest].sort(), [...seen.boss].sort()], [["2/1", "3/1"], ["8/3", "9/3"]]);
});

test("a guard's spear does a quarter of its 20 to the golem", () => {
  const w = newWorld();
  assert.equal(damageTo(player(w), ATTACKS.guardSpear.damage, ATTACKS.guardSpear.type), 5);
  damageGolem(w, ATTACKS.guardSpear.damage, { x: 0, y: 0 }, ATTACKS.guardSpear.type);
  assert.equal(golemHp(player(w)), GOLEM_MAX_HP - 5);
});

test("punches take health off a townsperson until they die; the dead stay dead through a save", () => {
  const w = outside();
  const a = folk(w).find((x) => !isWatch(x) && x.person!.archetype !== "guard_golem" && folkPresent(x) && roomOf(w, x) === "surface")!;
  w.actors = w.actors.filter((x) => !isFolk(x) || !isWatch(x)); // (nobody to take the golem in for it half way)
  const full = maxHp(w, a), n = punchesToKill(w, a), at = { x: a.x, y: a.y };
  for (let i = 1; i <= n; i++) {
    beside(w, a);
    events(w);
    // held where they are: a blow wakes and frightens whoever it hits (the next test), and one who runs is out of reach
    // by the fourth. What is measured here is the wound
    frames(w, 1, { ix: 0, iy: 0, use: false, attack: true });
    for (let k = 0; k < 100; k++) { frames(w, 1); if (actorById(w, a.id)) Object.assign(a, at); } // (longer than a punch takes to be ready again)
    const hit = events(w).find((e) => e.t === "npcHit" && e.npc === a.id);
    assert.ok(hit, `slam ${i} reached them`);
    if (i < n) assert.equal(hpOf(w, a), full - i * ATTACKS.golemPunch.damage);
  }
  assert.ok(!actorById(w, a.id), "gone");
  assert.ok(w.flags.has(slainFlag(a.id)));
  frames(w, 60 * 5);
  assert.ok(!actorById(deserialize(serialize(w)), a.id));
});

test("nobody sleeps through a blow: whoever is hit in bed is up, and does something about it", () => {
  const w = outside();
  const a = folk(w).find((x) => !isWatch(x) && roomOf(w, x) === "surface" && x.life!.pose === "lie")!;
  assert.ok(a, "somebody asleep out of doors (a camp bed)");
  beside(w, a);
  slam(w);
  assert.ok(hpOf(w, a) < maxHp(w, a));
  assert.notEqual(a.life!.pose, "lie");
  assert.equal(a.reaction?.stimulus, "struck");
});

test("a wounded townsperson keeps the wound through a save", () => {
  const w = outside();
  const a = folk(w)[0];
  damageNpc(w, a, ATTACKS.golemPunch);
  const back = deserialize(serialize(w));
  assert.equal(hpOf(back, actorById(back, a.id)!), maxHp(w, a) - ATTACKS.golemPunch.damage);
});

test("a killing in front of the watch turns them on the golem", () => {
  const w = outside();
  const guard = folk(w).find((x) => isWatch(x) && x.life!.post)!;
  const victim = folk(w).find((x) => !isWatch(x))!;
  victim.area = guard.area; victim.x = guard.x - 40; victim.y = guard.y; victim.life!.state = "do";
  victim.hp = 1;
  guard.facing = "left"; guard.life!.head = null;
  beside(w, victim);
  const pl = player(w);
  pl.x = victim.x - 16;
  slam(w);
  assert.ok(!actorById(w, victim.id));
  assert.ok(actorById(w, guard.id)!.life!.fight);
});

test("a killed shopkeeper and labour golem are not made again on load", () => {
  const w = outside();
  const ids = [keeperId("smithy"), HAULERS[0].id];
  for (const id of ids) {
    const a = actorById(w, id)!;
    a.hp = 1;
    assert.ok(damageNpc(w, a, ATTACKS.golemPunch).dead, id);
  }
  const back = deserialize(serialize(w));
  for (const id of ids) assert.ok(!actorById(back, id), id);
});

test("the Treasury Guardian is immune to the slam", () => {
  const w = newWorld();
  const g = actorById(w, "npc.guardian")!;
  assert.deepEqual(damageNpc(w, g, ATTACKS.golemPunch), { taken: 0, dead: false });
  assert.equal(hpOf(w, g), BODIES.guardian.hp[0]);
});

test("a killed worker golem's body has its core and its pack on it", () => {
  const w = newWorld();
  const a = w.actors.find((x) => x.definition === "worker_golem")!;
  a.powerCore = "core"; a.inventory[0] = { item: "slime_gel", n: 3 }; a.hp = 1;
  damageNpc(w, a, ATTACKS.golemPunch);
  assert.ok(!getArea(w, a.area).loose.some((l) => !l.taken && l.x === Math.round(a.x) && l.y === Math.round(a.y)), "nothing is dropped");
  const c = corpseById(w, a.id)!;
  assert.equal(c.powerCore, "core"); assert.deepEqual(c.inventory.filter(Boolean), [{ item: "slime_gel", n: 3 }]);
});

test("v33 -> v34: a wounded slime has one punch left in it, an unhurt one two", () => {
  const w = outside();
  const old = serialize(w) as unknown as { version: number; actors: Actor[] };
  old.version = 33;
  const [hurt, fine] = SLIMES.map((r) => old.actors.find((a) => a.id === r.id)!);
  (hurt.slime as unknown as { hp: number }).hp = 1;
  (fine.slime as unknown as { hp: number }).hp = 2;
  const back = deserialize(old);
  assert.equal(hpOf(back, actorById(back, hurt.id)!), ATTACKS.golemPunch.damage);
  assert.equal(hpOf(back, actorById(back, fine.id)!), 2 * ATTACKS.golemPunch.damage);
});
