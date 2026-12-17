// The golem's sprint (content/sprint.ts, sim/step.ts): its speed against the watch's, what it costs, when it is
// allowed, the gearing of the legs to the ground, and the Hold / Toggle setting through the real host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { Game } from "../src/game/game";
import { player, enterArea, getArea, setFlag, type Actor, type World } from "../src/game/world/world";
import { FLAGS } from "../src/game/content/flags";
import { GUARD_FIGHT } from "../src/game/content/combat";
import { SPRINT } from "../src/game/content/sprint";
import { sprintFoot } from "../src/game/golem";
import { manaOf } from "../src/game/sim/energy";
import { isFolk, archetypeOf, folkPresent } from "../src/game/sim/folk";
import { stepPlayer, type PlayerInput } from "../src/game/sim/step";
import { events, frames, newWorld, giveEnergy, DT } from "./helpers";

const RUN: PlayerInput = { ix: 1, iy: 0, use: false, sprint: true, noclip: true };
const WALK: PlayerInput = { ...RUN, sprint: false };
/** The player alone (no world step, so no trickle), `n` ticks. */
const go = (w: World, n: number, input = RUN) => { for (let i = 0; i < n; i++) stepPlayer(w, DT, input); };
function fresh(arm = false) {
  const w = newWorld();
  if (arm) setFlag(w, FLAGS.golemArm);
  frames(w, 2);
  const pl = player(w);
  pl.x = 40; giveEnergy(pl);
  return { w, pl };
}
/** Steady ground speed, px/s: a second to get going, then measured over three. */
function pace(w: World, pl: Actor, input: PlayerInput) {
  pl.x = 40; go(w, 60, input);
  const x0 = pl.x; go(w, 180, input);
  return (pl.x - x0) / 3;
}

for (const arm of [false, true]) test(`sprinting is noticeably faster than walking and a chasing guard (${arm ? "iron arm" : "one arm"})`, () => {
  const { w, pl } = fresh(arm);
  const run = pace(w, pl, RUN), walk = pace(w, pl, WALK);
  assert.ok(run > GUARD_FIGHT.chase * 1.4, `${run}`);
  assert.ok(run > walk * 1.5, `run ${run}, walk ${walk}`);
});

test("a real guard in pursuit covers less ground a second than the sprinting golem", () => {
  const w = newWorld(), pl = player(w), a0 = getArea(w, "surface");
  enterArea(w, pl, "surface", a0.start.x, a0.start.y);
  frames(w, 2);
  const guard = w.actors.find((a) => isFolk(a) && archetypeOf(a).garb === "watch" && folkPresent(a) && a.area === "surface" && a.life!.post)!;
  pl.x = guard.x - 20; pl.y = guard.y; pl.facing = "right";
  frames(w, 2);
  frames(w, 1, { ix: 0, iy: 0, use: false, attack: true });
  frames(w, 70);
  assert.ok(guard.life!.fight);
  let top = 0;
  for (let i = 0; i < 240 && guard.life!.fight; i++) {
    pl.x = guard.x - 90; pl.y = guard.y; pl.hp = 100;
    const x = guard.x, y = guard.y;
    frames(w, 1);
    top = Math.max(top, Math.hypot(guard.x - x, guard.y - y) / DT);
  }
  events(w);
  assert.ok(top > GUARD_FIGHT.chase - 2, `the guard did run: ${top}`);
  assert.ok(top < SPRINT.speed, `guard ${top}, golem ${SPRINT.speed}`);
});

test("it costs 1 energy a second, and only while ground is being covered", () => {
  const { w, pl } = fresh();
  go(w, 600);
  assert.ok(Math.abs(100 - manaOf(pl) - 10) < 0.05, `${manaOf(pl)}`);
  const left = manaOf(pl);
  go(w, 120, WALK);
  go(w, 120, { ...RUN, ix: 0 });
  assert.equal(manaOf(pl), left);
  assert.ok(!pl.sprinting);
});

test("it takes a little energy to start, then runs the store to empty and stops", () => {
  const { w, pl } = fresh();
  giveEnergy(pl, SPRINT.minStart - 0.01);
  go(w, 30);
  assert.ok(!pl.sprinting);
  giveEnergy(pl, SPRINT.minStart);
  go(w, 15);
  assert.ok(pl.sprinting, "under way, and still going below the starting amount");
  assert.ok(manaOf(pl) < SPRINT.minStart);
  go(w, 60);
  assert.equal(manaOf(pl), 0);
  assert.ok(!pl.sprinting);
});

test("the sprint runs 45% slower than its ground-geared stride, so a planted foot slips forward a little", () => {
  const geared = (2 * SPRINT.amp) / SPRINT.stance;
  assert.equal(SPRINT.cadence, 0.55);
  assert.ok(Math.abs(SPRINT.cycle - geared / 0.55) < 1e-9, `cycle ${SPRINT.cycle}`);
  const { w, pl } = fresh();
  go(w, 90);
  // where the foot is in the world: the body, plus how far ahead of it the foot is drawn
  let n = 0, prev: { u: number; at: number } | null = null;
  for (let i = 0; i < 240; i++) {
    const x0 = pl.x;
    go(w, 1);
    const turns = pl.phase / (2 * Math.PI), u = turns - Math.floor(turns), f = sprintFoot(u);
    if (u < SPRINT.stance) {
      assert.equal(f.lift, 0);
      const at = pl.x + f.x;
      if (prev && prev.u < u) {
        const slip = at - prev.at, dx = pl.x - x0;
        assert.ok(dx > 1.5, `moved ${dx}`);
        assert.ok(Math.abs(slip - dx * (1 - SPRINT.cadence)) < 1e-6, `slipped ${slip} over ${dx} of ground`);
        n++;
      }
      prev = { u, at };
    } else prev = null;
  }
  assert.ok(n > 40);
});

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
function host(mode: "hold" | "toggle") {
  const g = new Game(canvas(), canvas());
  g.resume(newWorld());
  g.settings.set("sprintMode", mode);
  g.debugNoclip = true;
  giveEnergy(g.pl);
  const tick = (n = 8) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
  tick();
  g.keyDown("d");
  return { g, tick };
}

test("host: Hold is the default, and sprints exactly while Shift is down", () => {
  assert.equal(new Game(canvas(), canvas()).settings.str("sprintMode"), "hold");
  const { g, tick } = host("hold");
  tick(); assert.ok(!g.pl.sprinting);
  g.keyDown("Shift"); tick(); assert.ok(g.pl.sprinting);
  g.keyUp("Shift"); tick(); assert.ok(!g.pl.sprinting);
});

test("host: Toggle sprints from one press of Shift to the next, and switches off when the energy is gone", () => {
  const { g, tick } = host("toggle");
  g.keyDown("Shift"); tick(); g.keyUp("Shift"); tick();
  assert.ok(g.pl.sprinting);
  g.keyDown("Shift"); tick(); g.keyUp("Shift"); tick();
  assert.ok(!g.pl.sprinting);
  g.keyDown("Shift"); tick(); g.keyUp("Shift"); tick();
  giveEnergy(g.pl, 0); tick();
  assert.ok(!g.pl.sprinting && !g.sprintOn);
  giveEnergy(g.pl); tick();
  assert.ok(!g.pl.sprinting, "it does not start again by itself");
});

test("host: in Toggle, a Shift-click does not switch sprinting on", () => {
  const { g, tick } = host("toggle");
  g.keyDown("Shift"); tick(2);
  g.pointerDown(0, 10, 10); tick(2); g.pointerUp(0, 10, 10);
  g.keyUp("Shift"); tick();
  assert.ok(!g.sprintOn);
});
