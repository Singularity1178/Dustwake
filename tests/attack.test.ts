// The attack (left click): a punch at the cursor, chained between the golem's
// arms, thrown while walking, separate from interacting (E). It breaks cracked
// debris with the iron arm and only lands a hit without it. It is also how the
// golem harvests: every tree, rock and log the fist reaches takes one blow of work.
// Headless, through stepPlayer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { player, currentArea, getArea, setFlag, type World } from "../src/game/world/world";
import { serialize, deserialize } from "../src/game/world/save";
import { hasItem, countItem } from "../src/game/sim/inventory";
import { applyEffect } from "../src/game/sim/tasks";
import { findTarget, interactables } from "../src/game/sim/interact";
import { visionTargets } from "../src/game/sim/analysis";
import { punchPoint } from "../src/game/sim/punch";
import { HARVEST } from "../src/game/content/harvest";
import { SLAM_TASK } from "../src/game/content/interactions";
import { PUNCH, ATTACK_SPEED, ATTACKS, SLAM_WORK, golemBlow } from "../src/game/content/combat";
import { SLAM_HIT, SLAM_RADIUS } from "../src/game/content/tasks";
import { punchGuard } from "../src/game/sim/punch";
import { FLAGS } from "../src/game/content/flags";
import { T, TS } from "../src/game/content/tiles";
import { DT, events, find, frame, frames, newWorld, standAt, useOn, punchAt, ironPunchAt, startIronPunch, onGround, slamDown, giveEnergy } from "./helpers";
import { DX, DY, PX, PY, dt } from "./support/dungeon";

const ATTACK = { ix: 0, iy: 0, use: false, attack: true };
/** Frames to wait for a punch's blow to land, and for its arm's beat to run out (both follow the attack speed). */
const HIT_FRAMES = Math.ceil(PUNCH.hit / DT) + 2, BEAT_FRAMES = Math.ceil(PUNCH.beat / DT) + 2;
const USE = { ix: 0, iy: 0, use: true };
/** What the world is (areas, flags, the golem's pack and gear), without clocks and gait. */
const worldState = (w: World) => {
  const s = serialize(w);
  return JSON.stringify({ areas: s.areas, flags: s.flags, inv: player(w).inventory, gear: player(w).gear });
};
const crack = (w: World) => find(w, (i) => i.kind === "cracked");
/** The golem's current task (a call, so the type checker doesn't narrow it between frames). */
const taskOf = (w: World) => player(w).task;

test("a punch with nothing in front plays out and changes nothing (arm or not)", () => {
  for (const arm of [false, true]) {
    const w = newWorld(), pl = player(w);
    if (arm) setFlag(w, FLAGS.golemArm);
    frames(w, 2);
    assert.equal(findTarget(currentArea(w), pl), null, "nothing to interact with here");
    const before = worldState(w);
    events(w);
    punchAt(w);
    const ev = events(w);
    const hits = ev.filter((e) => e.t === "punch");
    assert.equal(hits.length, 1, "one click, one punch");
    assert.ok(hits[0].t === "punch" && !hits[0].hit, "just air");
    assert.ok(!ev.some((e) => e.t === "wallBroken" || e.t === "withstood" || e.t === "message"));
    assert.equal(worldState(w), before, "the world is unchanged");
    assert.equal(pl.task, null);
    assert.equal(pl.punch, undefined);
  }
});

/** Click on every frame for `seconds` and return the frame and arm of each punch thrown. */
function mash(w: World, seconds: number) {
  const out: { f: number; arm: number }[] = [];
  events(w);
  for (let f = 0; f < seconds / DT; f++) {
    frame(w, ATTACK);
    for (const e of events(w)) if (e.t === "punchSwing") out.push({ f, arm: e.arm });
  }
  return out;
}

test("one arm: only the first punch, waiting out the second arm's beat", () => {
  const p = mash(newWorld(), 6);
  assert.ok(p.every((x) => x.arm === 0));
  for (let i = 1; i < p.length; i++) assert.ok(Math.abs((p[i].f - p[i - 1].f) * DT - 2 * PUNCH.beat) <= DT + 1e-9);
});

test("two arms: first arm, then second, repeating, a punch every beat", () => {
  const w = newWorld();
  setFlag(w, FLAGS.golemArm);
  const p = mash(w, 6);
  assert.deepEqual(p.map((x) => x.arm), p.map((_, i) => i % 2));
  for (let i = 1; i < p.length; i++) assert.ok(Math.abs((p[i].f - p[i - 1].f) * DT - PUNCH.beat) <= DT + 1e-9);
});

test("both arms attack twice as often as one", () => {
  const one = mash(newWorld(), 12).length, w = newWorld();
  setFlag(w, FLAGS.golemArm);
  const two = mash(w, 12).length;
  assert.ok(Math.abs(two - 2 * one) <= 1, `${one} vs ${two}`);
});

test("a click during the recovery is remembered; a chain left alone starts over with the first arm", () => {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm);
  frame(w, ATTACK);
  frames(w, 5);
  frame(w, ATTACK);
  assert.equal(pl.punch?.arm, 0);
  assert.ok(pl.punch?.next, "buffered");
  frames(w, BEAT_FRAMES);
  assert.equal(pl.punch?.arm, 1, "thrown without another click");
  frames(w, Math.ceil((PUNCH.beat + PUNCH.chain) / DT) + 5);
  assert.equal(pl.punch, undefined);
  frame(w, ATTACK);
  assert.equal((player(w).punch as { arm: number } | undefined)?.arm, 0);
});

test("the golem walks at full speed while punching", () => {
  const RIGHT = { ix: 1, iy: 0, use: false };
  const run = (attack: boolean) => {
    const w = newWorld(), pl = player(w), x0 = pl.x;
    for (let f = 0; f < 40; f++) frame(w, { ...RIGHT, attack: attack && f % 10 === 0 });
    return pl.x - x0;
  };
  assert.ok(run(false) > 5);
  assert.equal(run(true), run(false));
});

test("the punch goes where it is aimed, whichever way the golem is walking", () => {
  for (const [aim, facing] of [[{ x: -1, y: 0 }, "left"], [{ x: 1, y: 0 }, "right"], [{ x: 0, y: -1 }, "up"], [{ x: 0, y: 1 }, "down"]] as const) {
    const w = newWorld(), pl = player(w);
    events(w);
    frame(w, { ix: -aim.x, iy: -aim.y, use: false, attack: true, aim });
    frames(w, HIT_FRAMES, { ix: -aim.x, iy: -aim.y, use: false });
    assert.equal(pl.facing, facing, "faces the aim while walking away from it");
    const e = events(w).find((x) => x.t === "punch");
    assert.ok(e?.t === "punch");
    assert.ok((e.x - pl.x) * aim.x + (e.y - (pl.y - 3)) * aim.y > 8, `${facing}: the fist lands on the aimed side`);
  }
});

test("the hitbox is in front of the fist only: a tree behind or beside the aim is untouched", () => {
  for (const [name, dx, dy, hit] of [["ahead", 22, 0, true], ["behind", -22, 0, false], ["below", 0, 40, false], ["too far", 40, 0, false]] as const) {
    const w = newWorld(), pl = player(w), tree = currentArea(w).addProp("tree", pl.x + dx, pl.y + dy);
    frame(w, { ...ATTACK, aim: { x: 1, y: 0 } });
    frames(w, HIT_FRAMES);
    assert.equal(tree.dmg > 0, hit, name);
  }
});

test("no attack while another action is in progress", () => {
  const w = newWorld();
  standAt(w, find(w, (i) => i.kind === "door"));
  frame(w, USE);
  assert.equal(taskOf(w)?.kind, "reach");
  frame(w, ATTACK);
  assert.equal(taskOf(w)?.kind, "reach");
  assert.equal(player(w).punch, undefined, "busy: no punch");
});

test("starting other work drops the punch before it lands", () => {
  const w = newWorld();
  standAt(w, find(w, (i) => i.kind === "door"));
  frame(w, ATTACK);
  events(w);
  frame(w, USE);
  frames(w, 30);
  assert.equal(player(w).punch, undefined);
  assert.ok(!events(w).some((e) => e.t === "punch"));
});

test("next to something interactable, E interacts and a punch leaves it alone", () => {
  const w = newWorld(), pl = player(w), area = currentArea(w);
  const coin = find(w, (i) => i.looseId === "coin");
  standAt(w, coin);
  punchAt(w);
  assert.ok(!hasItem(pl, "coin") && !area.looseItem("coin")!.taken);
  useOn(w, coin);
  assert.ok(hasItem(pl, "coin"), "E picks it up");
});

test("a punch thrown by the iron arm breaks cracked debris, the moment the fist arrives", () => {
  const w = newWorld(), pl = player(w), area = currentArea(w);
  setFlag(w, FLAGS.golemArm);
  standAt(w, crack(w));
  const decals0 = area.decals.length;
  events(w);
  startIronPunch(w);
  let at = -1;
  while (pl.punch && at < 0) {
    const t = pl.punch.t;
    frame(w);
    const ev = events(w);
    if (ev.some((e) => e.t === "wallBroken")) {
      at = t + DT;
      assert.ok(ev.some((e) => e.t === "punch" && e.hit), "the same frame as the blow");
    }
  }
  assert.ok(Math.abs(at - PUNCH.hit) <= DT + 1e-9, `breaks at the impact (${at.toFixed(3)}s)`);
  assert.equal(area.tile(...dt(46, 30)), T.FLOOR);
  assert.equal(area.tile(...dt(46, 31)), T.CRACKED);
  assert.equal(area.decals.length, decals0 + 5, "the usual debris");
  assert.equal(interactables(area).filter((i) => i.kind === "cracked").length, 5);
});

/** Put the golem at (x, y) facing `facing`, punch, and report what the blow did. */
const punchFrom = (w: World, x: number, y: number, facing: "left" | "right" | "up" | "down", iron = false) => {
  const pl = player(w);
  pl.x = x; pl.y = y; pl.vx = 0; pl.vy = 0; pl.facing = facing;
  events(w);
  if (iron) ironPunchAt(w); else punchAt(w);
  return events(w);
};

test("the iron arm clears one block per punch from either side, leaving the other row intact", () => {
  for (const east of [true, false]) for (const row of [30, 31]) {
    const w = newWorld(), area = currentArea(w);
    setFlag(w, FLAGS.golemArm);
    for (let n = 0; n < 3; n++) {
      const x = east ? 48 - n : 46 + n;
      const ev = punchFrom(w, (east ? x + 1 : x) * TS + PX + (east ? 6 : -6), PY + row * TS + 12, east ? "left" : "right", true);
      assert.equal(ev.filter((e) => e.t === "wallBroken").length, 1);
      assert.equal(area.tile(...dt(x, row)), T.FLOOR);
      assert.equal(area.tile(...dt(x, 61 - row)), T.CRACKED);
      assert.equal(interactables(area).filter((i) => i.kind === "cracked").length, 5 - n);
    }
  }
});

test("without the arm the debris takes the hit and holds: nothing changes, and it still breaks later", () => {
  const w = newWorld(), area = currentArea(w);
  frames(w, 2);
  const before = worldState(w);
  punchAt(w, crack(w));
  const ev = events(w);
  assert.ok(ev.some((e) => e.t === "punch" && e.hit), "the punch struck it");
  const held = ev.find((e) => e.t === "withstood");
  assert.ok(held?.t === "withstood" && held.tx === DX + 46 && held.ty === DY + 30, "it held (the shudder's tile)");
  assert.ok(ev.some((e) => e.t === "message" && e.text === "IT NEEDS SOMETHING STRONGER TO BREAK."));
  assert.ok(!ev.some((e) => e.t === "wallBroken"));
  assert.equal(area.tile(...dt(46, 30)), T.CRACKED);
  assert.equal(worldState(w), before, "no world change at all");
  punchAt(w, crack(w));
  assert.equal(area.tile(...dt(46, 30)), T.CRACKED, "again: still holds");
  setFlag(w, FLAGS.golemArm);
  ironPunchAt(w, crack(w));
  assert.equal(area.tile(...dt(46, 30)), T.FLOOR, "the iron arm's punch breaks it");
});

test("with the iron arm fitted the stone arm's punch holds the debris without a word", () => {
  const w = newWorld(), area = currentArea(w);
  setFlag(w, FLAGS.golemArm);
  standAt(w, crack(w));
  events(w);
  punchAt(w);
  const ev = events(w);
  assert.ok(ev.some((e) => e.t === "punch" && e.hit), "the punch struck it");
  assert.ok(ev.some((e) => e.t === "withstood"), "it held");
  assert.ok(!ev.some((e) => e.t === "message"), "and says nothing");
  assert.ok(!ev.some((e) => e.t === "wallBroken"));
  assert.equal(area.tile(...dt(46, 30)), T.CRACKED);
});

test("an iron arm punch does 12 damage, the stone arm's 8", () => {
  assert.equal(ATTACKS.golemIronPunch.damage, 12);
  assert.equal(ATTACKS.golemPunch.damage, 8);
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm);
  assert.equal(golemBlow(pl), ATTACKS.golemPunch, "no punch: the stone arm's blow");
  pl.punch = { t: 0, arm: 0, ax: 1, ay: 0, fired: false };
  assert.equal(golemBlow(pl), ATTACKS.golemPunch);
  pl.punch = { t: 0, arm: 1, ax: 1, ay: 0, fired: false };
  assert.equal(golemBlow(pl), ATTACKS.golemIronPunch);
});

test("E on the cracked wall never breaks it: it shudders and hints at left click, with or without the arm", () => {
  for (const arm of [false, true]) {
    const w = newWorld();
    if (arm) setFlag(w, FLAGS.golemArm);
    useOn(w, crack(w));
    const ev = events(w);
    assert.ok(ev.some((e) => e.t === "cue" && e.cue === "push"));
    assert.ok(ev.some((e) => e.t === "message" && /\(LEFT CLICK\)/.test(e.text)));
    assert.ok(!ev.some((e) => e.t === "punch" || e.t === "wallBroken" || e.t === "withstood"));
    assert.equal(currentArea(w).tile(...dt(46, 30)), T.CRACKED);
  }
});

test("the blow re-checks its target: debris gone by the impact means the punch hits nothing", () => {
  const w = newWorld(), area = currentArea(w);
  setFlag(w, FLAGS.golemArm);
  standAt(w, crack(w));
  frame(w, ATTACK);
  for (const x of [46, 47, 48]) for (const y of [30, 31]) area.setTile(...dt(x, y), T.FLOOR);
  const decals = area.decals.length;
  events(w);
  frames(w, HIT_FRAMES);
  const ev = events(w);
  assert.ok(ev.some((e) => e.t === "punch" && !e.hit));
  assert.ok(!ev.some((e) => e.t === "wallBroken"));
  assert.equal(area.decals.length, decals, "no second break");
});

test("a punch in progress is plain actor data: saved mid-swing, it lands after loading", () => {
  const w = newWorld();
  setFlag(w, FLAGS.golemArm);
  standAt(w, crack(w));
  startIronPunch(w);
  frames(w, 2);
  const w2 = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(player(w2).punch?.fired, false);
  frames(w2, 15);
  assert.equal(currentArea(w2).tile(...dt(46, 30)), T.FLOOR);
});

// ---------------------------------------------------------------- the slam
const SLAM = { ix: 0, iy: 0, use: false, slam: true };
const slamEvents = (w: World) => events(w).filter((e) => e.t === "slam");

test("the slam takes both arms: without the iron one the key does nothing", () => {
  const w = newWorld(), pl = player(w);
  frame(w, SLAM);
  assert.equal(pl.task, null);
  setFlag(w, FLAGS.golemArm);
  frame(w, SLAM);
  assert.equal(taskOf(w)?.kind, "slam");
  events(w);
  frames(w, Math.ceil((SLAM_TASK.dur * SLAM_HIT) / DT) - 3);
  assert.equal(slamEvents(w).length, 0, "not down yet");
  frames(w, 5);
  assert.equal(slamEvents(w).length, 1);
  frames(w, Math.ceil(SLAM_TASK.dur / DT));
  assert.equal(taskOf(w), null);
  assert.equal(slamEvents(w).length, 0, "one press, one slam");
});

test("slammed on the move, the golem stops dead for it, and walks on after", () => {
  for (const sprint of [false, true]) {
    const w = newWorld(), pl = player(w);
    setFlag(w, FLAGS.golemArm);
    giveEnergy(pl);
    const walk = { ix: 1, iy: 0, use: false, sprint };
    frames(w, 20, walk);
    assert.ok(pl.moving);
    const x = pl.x;
    frame(w, { ...walk, slam: true });
    assert.equal(taskOf(w)?.kind, "slam");
    assert.ok(!pl.moving && !pl.sprinting);
    frames(w, Math.floor(SLAM_TASK.dur / DT) - 4, walk);
    assert.equal(pl.x, x, "the key still held, it stays put");
    frames(w, 20, walk);
    assert.ok(pl.x > x + 2, "and goes on once it is up again");
  }
});

test("a slam takes over from a punch, and no punch comes of clicking during one", () => {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm);
  frame(w, ATTACK);
  assert.ok(pl.punch);
  events(w);
  frame(w, SLAM);
  assert.equal(pl.punch, undefined);
  frames(w, 30, ATTACK);
  assert.ok(!events(w).some((e) => e.t === "punch" || e.t === "punchSwing"));
});

test("the slam hits harder than either fist, everything around it at once, and works what it hits like several punches", () => {
  assert.ok(ATTACKS.golemSlam.damage > ATTACKS.golemIronPunch.damage);
  assert.ok(SLAM_RADIUS > PUNCH.radius);
  const w = newWorld(), pl = player(w), area = currentArea(w);
  pl.facing = "right";
  // ahead, and to either side of where the fists land
  const trees = [[26, 0], [14, 22], [14, -22]].map(([dx, dy]) => area.addProp("tree", pl.x + dx, pl.y + dy));
  const far = area.addProp("tree", pl.x + 70, pl.y);
  slamDown(w);
  for (const t of trees) assert.equal(area.prop(t.id)!.dmg, SLAM_WORK, "each of them, in one blow");
  assert.equal(area.prop(far.id)!.dmg, 0);
  assert.equal(onGround(w, "wood"), 3 * SLAM_WORK);
});

test("the slam breaks a cracked wall, and saved mid-swing it lands after loading", () => {
  const w = newWorld();
  setFlag(w, FLAGS.golemArm);
  standAt(w, crack(w));
  frame(w, SLAM);
  frames(w, 10);
  const w2 = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(currentArea(w2).tile(...dt(46, 30)), T.CRACKED);
  frames(w2, 70);
  assert.equal(currentArea(w2).tile(...dt(46, 30)), T.FLOOR);
});

// ---------------------------------------------------------------- harvesting
// Trees, rocks and logs are not interactables (E does nothing, the golem's
// vision skips them). The golem harvests by attacking near them instead.
const HARVESTABLES = Object.keys(HARVEST);
// (what a harvest pays lands on the ground: in the pack or still lying there, it counts)
const wood = (w: World) => countItem(player(w), "wood") + onGround(w, "wood");
const stone = (w: World) => countItem(player(w), "stone") + onGround(w, "stone");
const harvestHits = (ev: ReturnType<typeof events>) => ev.filter((e) => e.t === "harvestHit");

test("standing trees, rocks and logs are not interactables: E finds nothing and the golem's vision skips them", () => {
  const w = newWorld(), pl = player(w), area = currentArea(w);
  area.removeProp("w.manacharger_cracked@10,65"); // (it stands where the row of them ends, and E does use that)
  const props = HARVESTABLES.map((k, i) => area.addProp(k, pl.x + 14, pl.y + i * 24));
  const ids = new Set(props.map((p) => p.id));
  assert.ok(!interactables(area).some((i) => (i.propId && ids.has(i.propId)) || i.kind === "harvest"));
  assert.ok(!visionTargets(w, area).some((v) => ids.has(v.id)), "not in the dungeon's vision");
  for (const p of props) {
    pl.x = p.x - 12; pl.y = p.y; pl.vx = 0; pl.vy = 0; pl.facing = "right";
    assert.equal(findTarget(area, pl), null, `${p.kind}: nothing to interact with`);
    frame(w, USE);
    assert.equal(pl.task, null, `${p.kind}: E starts no work`);
    assert.equal(p.dmg, 0);
  }
  // The same on the wild surface, which is full of them.
  const surface = getArea(w, "surface"), wild = surface.props.filter((p) => HARVEST[p.kind]);
  assert.ok(wild.length > 60, "the surface has plenty of harvestables");
  const wildIds = new Set(wild.map((p) => p.id));
  assert.ok(!interactables(surface).some((i) => (i.propId && wildIds.has(i.propId)) || i.kind === "harvest"));
  assert.ok(!visionTargets(w, surface).some((v) => wildIds.has(v.id)), "not in the surface's vision");
});

test("a punch harvests the tree it lands in: one blow of work each, wood per blow, then the final bonus on depletion", () => {
  const w = newWorld(), pl = player(w), area = currentArea(w);
  const tree = area.addProp("tree", pl.x + 14, pl.y), d = HARVEST.tree;
  const at = { x: pl.x, y: pl.y };
  for (let i = 1; i < d.hp; i++) {
    const ev = punchFrom(w, at.x, at.y, "right");
    assert.ok(ev.some((e) => e.t === "punch" && e.hit), `blow ${i} struck it`);
    assert.equal(harvestHits(ev).length, 1);
    assert.equal(tree.dmg, i);
    assert.equal(wood(w), i * d.perHit.n);
    assert.equal(tree.taken, false);
  }
  const last = punchFrom(w, at.x, at.y, "right");
  const hit = harvestHits(last)[0];
  assert.ok(hit?.t === "harvestHit" && hit.depleted && hit.prop === tree.id && hit.actor === pl.id);
  assert.equal(tree.taken, true);
  assert.equal(wood(w), d.hp * d.perHit.n + d.final!.n);
  // One more blow breaks up the stump: it pays once and is gone.
  const felled = d.hp * d.perHit.n + d.final!.n;
  const stumpBlow = punchFrom(w, at.x, at.y, "right");
  const broke = harvestHits(stumpBlow)[0];
  assert.ok(broke?.t === "harvestHit" && broke.stump && broke.depleted && broke.prop === tree.id);
  assert.equal(area.prop(tree.id), undefined, "the stump is removed");
  assert.equal(wood(w), felled + HARVEST.stump.perHit.n);
  const after = punchFrom(w, at.x, at.y, "right");
  assert.ok(after.some((e) => e.t === "punch" && !e.hit) && !harvestHits(after).length);
  assert.equal(wood(w), felled + HARVEST.stump.perHit.n, "no more wood");
  // Rocks pay stone the same way.
  const rock = area.addProp("rock", pl.x + 14, pl.y + 40), rd = HARVEST.rock;
  for (let i = 0; i < rd.hp; i++) punchFrom(w, at.x, at.y + 40, "right");
  assert.equal(rock.taken, true);
  assert.equal(stone(w), rd.hp * rd.perHit.n + rd.final!.n);
});

test("a punch in reach of several harvestables harvests all of them at once", () => {
  const w = newWorld(), pl = player(w), area = currentArea(w);
  // Fists land at (x + 10, y). All three footprints are within the radius of that point; the fourth tree is not.
  const tree = area.addProp("tree", pl.x + 14, pl.y);
  const rock = area.addProp("rock", pl.x + 14, pl.y + 6);
  const log = area.addProp("log", pl.x + 14, pl.y - 8);
  const far = area.addProp("tree", pl.x + 10 + 3 * TS * 4, pl.y);
  const ev = punchFrom(w, pl.x, pl.y, "right");
  const hits = harvestHits(ev);
  assert.deepEqual(hits.map((e) => e.t === "harvestHit" && e.prop).sort(), [tree.id, rock.id, log.id].sort());
  assert.ok(ev.some((e) => e.t === "punch" && e.hit));
  assert.equal(wood(w), 2, "one wood from the tree and one from the log");
  assert.equal(stone(w), 1, "one stone from the rock");
  for (const p of [tree, rock, log]) assert.equal(p.dmg, 1, p.kind);
  assert.equal(far.dmg, 0, "out of reach");
  // Once one is used up, the rest carry on in the same blows.
  for (let i = 0; i < HARVEST.rock.hp; i++) punchFrom(w, pl.x, pl.y, "right");
  assert.equal(rock.taken, true);
  assert.equal(tree.taken || log.taken, true, "the quicker ones were depleted along the way too");
  assert.equal(far.dmg, 0);
});

test("a punch harvests only what is within the radius of the fist, wherever the golem stands", () => {
  const edge = PUNCH.reachX + PUNCH.radius + 5; // a tree's box is 10 px wide, centred on its x
  const cases: { name: string; at: number; facing: "left" | "right"; hit: boolean }[] = [
    { name: "box edge just inside the radius of the fist", at: edge, facing: "right", hit: true },
    { name: "box edge just outside it", at: edge + 1, facing: "right", hit: false },
    { name: "the golem is close, but punches away from the tree", at: 26, facing: "left", hit: false },
    { name: "the same tree, punched toward", at: 26, facing: "right", hit: true },
  ];
  for (const c of cases) {
    const w = newWorld(), pl = player(w), area = currentArea(w);
    pl.facing = c.facing;
    // measured from the fist, which sits a little above the golem's feet
    const tree = area.addProp("tree", pl.x + c.at, punchPoint(pl, 1, 0).y + 2);
    const ev = punchFrom(w, pl.x, pl.y, c.facing);
    assert.equal(tree.dmg > 0, c.hit, c.name);
    assert.equal(harvestHits(ev).length, c.hit ? 1 : 0, c.name);
    assert.equal(ev.some((e) => e.t === "punch" && e.hit), c.hit, c.name);
    assert.equal(wood(w), c.hit ? 1 : 0, c.name);
  }
});

test("harvesting needs the attack to land: a punch saved mid-swing harvests after loading, and a busy golem harvests nothing", () => {
  const w = newWorld(), pl = player(w), area = currentArea(w);
  const tree = area.addProp("tree", pl.x + 14, pl.y);
  pl.facing = "right";
  frame(w, ATTACK);
  frames(w, 2);
  const w2 = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.ok(player(w2).punch);
  assert.equal(currentArea(w2).prop(tree.id)!.dmg, 0, "nothing yet: the blow hasn't landed");
  frames(w2, 15);
  assert.equal(currentArea(w2).prop(tree.id)!.dmg, 1);
  assert.equal(onGround(w2, "wood"), 1);
  // Mid-task, a click is ignored, so nothing is harvested.
  const w3 = newWorld(), busy = player(w3), t3 = currentArea(w3).addProp("tree", busy.x + 14, busy.y);
  busy.facing = "right";
  const door = find(w3, (i) => i.kind === "door");
  standAt(w3, door);
  frame(w3, USE);
  frame(w3, ATTACK);
  assert.equal(taskOf(w3)?.kind, "reach");
  assert.equal(t3.dmg, 0);
});

test("a broken stump of a built-in tree stays gone through a save, and no longer blocks", () => {
  const w = newWorld(), surface = getArea(w, "surface");
  for (const kind of ["tree", "towntree"]) {
    const tree = surface.props.find((p) => p.kind === kind && !p.dyn)!;
    const [x0, y0, x1, y1] = tree.box!;
    surface.setPropState(tree.id, { taken: true, dmg: HARVEST[kind].hp });
    assert.ok(surface.blockedBy(x0, y0, x1, y1, (p) => p === tree), `${kind}: the stump blocks`);
    const pl = player(w);
    pl.area = surface.id;
    pl.x = tree.x - 14; pl.y = tree.y; pl.facing = "right";
    applyEffect(w, pl, { op: "slam" });
    assert.equal(surface.prop(tree.id), undefined, `${kind}: removed`);
    assert.ok(!surface.blockedBy(x0, y0, x1, y1, (p) => p === tree));
    const loaded = getArea(deserialize(JSON.parse(JSON.stringify(serialize(w)))), "surface");
    assert.equal(loaded.prop(tree.id), undefined, `${kind}: still gone after loading`);
  }
});

test("holding the button keeps punching at the cursor, and letting go stops at once", () => {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm);
  events(w);
  const swings = (input: Parameters<typeof frame>[1], seconds: number) => {
    let n = 0;
    for (let f = 0; f < Math.round(seconds / DT); f++) { frame(w, input); n += events(w).filter((e) => e.t === "punchSwing").length; }
    return n;
  };
  const held = { ix: 0, iy: 0, use: false, hold: { x: 1, y: 0 } };
  assert.equal(swings(held, PUNCH.beat * 4), 4, "one punch a beat");
  assert.equal(swings({ ...held, hold: { x: 0, y: -1 } }, PUNCH.beat), 1);
  assert.equal(pl.facing, "up", "the aim follows the cursor");
  assert.equal(swings({ ix: 0, iy: 0, use: false }, 2), 0, "nothing queued after letting go");
  assert.equal(pl.punch, undefined);
});

test("a punch turns the body but not the way it walks", () => {
  const w = newWorld(), pl = player(w);
  frame(w, { ix: -1, iy: 0, use: false, attack: true, aim: { x: 1, y: 0 } });
  assert.equal(pl.facing, "right");
  assert.equal(pl.stride, "left");
});

test("the attack plays at 0.40x speed", () => {
  assert.equal(ATTACK_SPEED, 0.4);
  assert.ok(Math.abs(PUNCH.beat - 0.3 / 0.4) < 1e-9 && Math.abs(PUNCH.hit - 0.09 / 0.4) < 1e-9);
});

test("both arms share one guard: passing the punch between them never drops or lifts either", () => {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm);
  assert.equal(punchGuard(pl), 0, "arms hang before the first punch");
  frame(w, ATTACK);
  frames(w, 3);
  const rising = punchGuard(pl);
  assert.ok(rising > 0 && rising < 1, "they come up with the first punch");
  frames(w, Math.ceil(PUNCH.raise / DT) + 1);
  assert.equal(punchGuard(pl), 1);
  frame(w, ATTACK);
  frames(w, BEAT_FRAMES); // the second arm is thrown on the buffered click
  assert.equal(pl.punch?.arm, 1);
  assert.equal(punchGuard(pl), 1, "the second arm starts from the raised guard, not from rest");
  frames(w, Math.ceil((PUNCH.beat + PUNCH.chain + PUNCH.lower) / DT) + 5);
  assert.equal(pl.punch, undefined);
  assert.equal(punchGuard(pl), 0, "and they come down once the chain has run out");
});
