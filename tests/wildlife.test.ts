import test from "node:test";
import assert from "node:assert/strict";
import { DEER, WILD, WILDLIFE, WOLF } from "../src/game/content/wildlife";
import { BODIES, GOLEM_MAX_HP } from "../src/game/content/combat";
import { OVERWORLD_ID } from "../src/game/content/places";
import { FS, TS } from "../src/game/content/tiles";
import { createWorld, enterArea, getArea, player, type Actor, type World } from "../src/game/world/world";
import { serialize, deserialize, migrate } from "../src/game/world/save";
import { stepPlayer, stepWorld } from "../src/game/sim/step";
import { boxFree } from "../src/game/sim/collision";
import { golemHp } from "../src/game/sim/combat";
import { enableLod } from "../src/game/sim/lod";
import { animalAlive } from "../src/game/sim/wildlife";
import { witness } from "../src/game/sim/reactions";
import { SOUNDS } from "../src/game/content/reactions";

const DT = 1 / 60;
const animals = (w: World) => w.actors.filter((a) => a.animal);
const of = (w: World, group: string) => animals(w).filter((a) => a.animal!.group === group);
const run = (w: World, s: number, each?: () => void) => { for (let t = 0; t < s * 60; t++) { stepWorld(w, DT); each?.(); } };
const surface = (seed = 7) => {
  const w = createWorld(seed), area = getArea(w, OVERWORLD_ID);
  enterArea(w, player(w), OVERWORLD_ID, area.start.x, area.start.y);
  return { w, area };
};
/** Only these animals (and the golem, parked a long way off): a stage without bystanders. */
function stage(w: World, keep: Actor[]) {
  w.actors = w.actors.filter((a) => a.id === w.playerId || keep.includes(a));
  const pl = player(w);
  pl.x = keep[0].x - 900; pl.y = keep[0].y;
}
const put = (a: Actor, x: number, y: number) => { a.x = x; a.y = y; a.animal!.home = { x, y }; };
/** A deer standing still in the open with room round it, and where it stands. */
function lone(w: World) {
  const d = of(w, "deer.1")[0];
  stage(w, [d]);
  d.animal!.dur = 1e9; d.animal!.state = "idle";
  return d;
}
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

test("herds and packs start on free wild ground, far from Westwake", () => {
  const { w, area } = surface();
  assert.equal(animals(w).length, WILDLIFE.reduce((s, g) => s + g.n, 0));
  const wild: number[] = [FS.LEAF, FS.MOSS, FS.GRASS, FS.DIRT, FS.EARTH, FS.MUD];
  for (const a of animals(w)) {
    assert.ok(boxFree(area, a.x, a.y), a.id);
    const i = Math.floor((a.y - 1) / TS) * area.w + Math.floor(a.x / TS);
    assert.ok(wild.includes(area.base.style![i]), `${a.id} is on open country (${area.base.style![i]})`);
  }
  const town = area.base.zones!.find((z) => z.id === "westwake")!;
  for (const a of animals(w)) {
    const dx = Math.max(town.x * TS - a.x, 0, a.x - (town.x + town.w) * TS), dy = Math.max(town.y * TS - a.y, 0, a.y - (town.y + town.h) * TS);
    assert.ok(Math.hypot(dx, dy) > (a.animal!.species === "wolf" ? 60 : 20) * TS, `${a.id} is clear of the town`);
  }
});

test("calm animals move about on free ground, a herd and a pack each staying together", () => {
  const { w, area } = surface();
  stage(w, [...of(w, "deer.6"), ...of(w, "wolf.3")]);
  for (const a of of(w, "wolf.3")) a.animal!.sated = 1e9;
  const seen = new Set<string>();
  run(w, 90, () => {
    for (const a of animals(w)) { assert.ok(boxFree(area, a.x, a.y), `${a.id} on free ground`); seen.add(`${a.animal!.species}:${a.animal!.state}`); }
  });
  for (const s of ["deer:graze", "deer:walk", "wolf:walk"]) assert.ok(seen.has(s), `${s} in ${[...seen].join(" ")}`);
  for (const g of ["deer.6", "wolf.3"]) {
    const m = of(w, g);
    for (const a of m) assert.ok(dist(a, m[0]) < 130, `${g} kept together (${Math.round(dist(a, m[0]))})`);
  }
});

test("a deer runs from the golem and sets off its herd", () => {
  const { w } = surface(), herd = of(w, "deer.1"), pl = player(w);
  stage(w, herd);
  const d = herd[0];
  pl.x = d.x - 30; pl.y = d.y;
  const was = dist(d, pl);
  run(w, 1.5);
  assert.equal(d.animal!.state, "flee");
  assert.ok(dist(d, pl) > was + 50, `ran ${Math.round(dist(d, pl) - was)} px`);
  assert.ok(herd.filter((a) => a.animal!.state === "flee" || a.animal!.state === "alert").length >= 2);
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
});

test("a slime close by only makes a deer step away, and the slime takes no notice", () => {
  const { w } = surface(), slime = w.actors.find((a) => a.definition === "slime")!, d = of(w, "deer.1")[0];
  stage(w, [d, slime]);
  d.animal!.dur = 1e9;
  slime.slime!.state = "rest"; slime.slime!.dur = 1e9;
  put(d, slime.x + 12, slime.y);
  const states = new Set<string>();
  run(w, 2, () => states.add(d.animal!.state));
  assert.ok(states.has("shy"));
  assert.ok(!states.has("flee"));
  assert.ok(dist(d, slime) > DEER.slime);
  assert.equal(slime.slime!.state, "rest");
});

test("a hungry pack stalks, chases and brings down a deer, then feeds and leaves the rest alone", () => {
  const { w } = surface(), d = lone(w);
  const { w: other } = surface();
  const pack = of(other, "wolf.1").slice(0, 3);
  w.actors.push(...pack);
  pack.forEach((a, i) => { put(a, d.x - 150 - i * 6, d.y + (i - 1) * 20); a.animal!.sated = 0; });
  const seen = new Set<string>();
  run(w, 40, () => pack.forEach((a) => seen.add(a.animal!.state)));
  assert.ok(!animalAlive(d), `the deer is down (hp ${d.hp}; wolves ${[...seen].join(" ")})`);
  for (const s of ["stalk", "chase", "bite", "eat"]) assert.ok(seen.has(s), `${s} in ${[...seen].join(" ")}`);
  assert.ok(pack.every((a) => a.animal!.sated > 0 && a.animal!.prey === null));
});

test("a crash close by sends the herd running; further off every head comes up", () => {
  const noise = (d: number) => {
    const { w, area } = surface(), herd = of(w, "deer.1");
    stage(w, herd);
    for (const a of herd) { a.animal!.state = "graze"; a.animal!.t = 0; a.animal!.dur = 1e9; }
    witness(w, area, { strike: { x: herd[0].x + d, y: herd[0].y } });
    return herd.map((a) => a.animal!.state);
  };
  assert.ok(noise(SOUNDS.thud * WILD.startle * 0.5).every((s) => s === "flee"));
  const far = noise(SOUNDS.thud * 0.8);
  assert.ok(far.includes("alert") && !far.includes("flee"), far.join());
});

test("a deer sees the golem coming from much further off when it is running", () => {
  const { w } = surface(), d = lone(w), pl = player(w);
  pl.x = d.x - (DEER.seeWalker + DEER.seeRunner) / 2; pl.y = d.y;
  const hold = (sprinting: boolean) => run(w, 1, () => { pl.moving = true; pl.sprinting = sprinting; });
  hold(false);
  assert.notEqual(d.animal!.state, "flee");
  hold(true);
  assert.equal(d.animal!.state, "flee");
});

test("a wolf with somebody about stops and stares before it gives ground", () => {
  const { w } = surface(), a = of(w, "wolf.1")[0], pl = player(w);
  stage(w, [a]);
  a.animal!.sated = 1e9;
  pl.x = a.x - (WOLF.wary + WOLF.watch) / 2; pl.y = a.y;
  run(w, 1);
  assert.equal(a.animal!.state, "alert");
  const at = { x: a.x, y: a.y };
  pl.x = a.x - 30;
  run(w, 1.5);
  assert.ok(dist(a, at) > 12, "comes too close: it backs off");
});

test("wolves keep off the golem and never hurt it", () => {
  const { w } = surface(), pack = of(w, "wolf.1"), pl = player(w);
  stage(w, pack);
  pl.x = pack[0].x - 20; pl.y = pack[0].y;
  run(w, 20);
  for (const a of pack) assert.ok(dist(a, pl) > WOLF.wary - 12, `${a.id} at ${Math.round(dist(a, pl))}`);
  assert.equal(golemHp(pl), GOLEM_MAX_HP);
});

test("the golem's slam hurts an animal; a dead one stays gone across a save and is replaced out of sight", () => {
  const { w } = surface(), d = lone(w), pl = player(w);
  const slam = () => {
    d.animal!.state = "idle"; d.animal!.dur = 1e9; d.animal!.look = 1e9;
    pl.x = d.x - 14; pl.y = d.y; pl.facing = "right";
    for (let t = 0; t < 90; t++) {
      // (held still: this is about the blow, not the chase)
      if ((d.animal!.state as string) === "flee") d.animal!.state = "idle";
      d.animal!.look = 1e9;
      stepPlayer(w, DT, { ix: 0, iy: 0, use: false, attack: t === 0 }); stepWorld(w, DT);
    }
  };
  slam();
  assert.ok(d.hp! < BODIES.deer.hp[0]);
  d.hp = 1;
  slam();
  assert.ok(!animalAlive(d));
  pl.x = d.animal!.home.x + 40; pl.y = d.animal!.home.y;
  run(w, WILD.carcassS + 1);
  assert.equal(d.animal!.state, "gone");
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(back.actors.find((a) => a.id === d.id)!.animal!.state, "gone");
  // not while the golem stands there
  w.time += WILD.returnS;
  run(w, 1);
  assert.equal(d.animal!.state, "gone");
  pl.x = d.animal!.home.x + 900;
  run(w, 1);
  assert.ok(animalAlive(d));
  assert.equal(d.hp, undefined);
});

test("a save from before wildlife gains it, and a chase survives a save", () => {
  const { w } = surface();
  const old = JSON.parse(JSON.stringify(serialize(w)));
  old.version = 37;
  old.actors = old.actors.filter((a: { kind: string }) => a.kind !== "wildlife");
  assert.equal((migrate(old) as { version: number }).version, 48);
  assert.equal(animals(deserialize(old)).length, animals(w).length);
  const a = of(w, "wolf.1")[0];
  a.animal!.state = "chase"; a.animal!.prey = "deer.1.1";
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.deepEqual(back.actors.find((b) => b.id === a.id)!.animal, a.animal);
});

test("the same world plays out the same way, and far animals are left alone under LOD", () => {
  const play = () => {
    const { w } = surface();
    const pl = player(w), mark = of(w, "deer.1")[0];
    pl.x = mark.x - 200; pl.y = mark.y;
    run(w, 30);
    return animals(w).map((a) => [a.id, a.x, a.y, a.animal!.state]);
  };
  assert.deepEqual(play(), play());
  const { w } = surface();
  enableLod(w);
  const far = of(w, "deer.5")[0], at = [far.x, far.y];
  run(w, 5);
  assert.deepEqual([far.x, far.y], at);
});
