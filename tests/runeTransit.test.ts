// Going through a rune: the particle maths (view/runeTransit.ts), the sim's
// re-forming at the far end (sim/runes.ts), and the host's screens round them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { bodyOf, moteAt, schedule, solidity, runeCharge, runeBeam, type BodyPixel, type TransitPhase } from "../src/game/view/runeTransit";
import { MATERIALISE_DUR, RUNE_PASSAGE, reformFrom } from "../src/game/content/tasks";
import { RULES } from "../src/game/content/interactions";
import { RUNE_NODES } from "../src/game/content/runes";
import { FLAGS } from "../src/game/content/flags";
import { beginTask } from "../src/game/sim/tasks";
import { stepPlayer, stepWorld } from "../src/game/sim/step";
import { assignJob, cancelJob, walkOrder } from "../src/game/sim/jobs";
import { arrivalSpot } from "../src/game/sim/runes";
import { actorById, enterArea, getArea, player, setFlag, clearFlag, type Actor, type World } from "../src/game/world/world";
import { serialize, deserialize } from "../src/game/world/save";
import { Game } from "../src/game/game";
import { newWorld } from "./helpers";

/** The town's golem, with a core strong enough to work. */
function withWorker(w: World) {
  const wk = actorById(w, "npc.worker.artificery")!;
  wk.powerCore = "ruby_core";
  return wk;
}

// ------------------------------------------------------------------ the particles
const pixels: BodyPixel[] = [];
for (let y = -20; y < 0; y++) for (let x = -5; x < 5; x++) pixels.push({ x, y, col: [90, 80, 70], glow: null });
const body = bodyOf(pixels), rune = { x: 0, y: -4, reach: 40 };
const count = (phase: TransitPhase, k: number, state: "home" | "flight" | "sink") => body.pixels.filter((_, i) => moteAt(body, i, phase, k, rune)?.state === state).length;
const seen = (phase: TransitPhase, k: number) => body.pixels.filter((_, i) => moteAt(body, i, phase, k, rune)).length;

test("leaving, a body comes apart from the head down and every mote of it goes into the rune", () => {
  assert.equal(count("depart", 0, "home"), pixels.length);
  assert.equal(seen("depart", 1), 0, "nothing of it is left");
  assert.ok(count("depart", 0.5, "flight") > pixels.length / 4);
  const mean = (y: number) => { const at = pixels.flatMap((p, i) => (p.y === y ? [schedule(body, i, "depart").at] : [])); return at.reduce((a, b) => a + b, 0) / at.length; };
  assert.ok(mean(-20) < mean(-10) && mean(-10) < mean(-1), "head first");
  pixels.forEach((_, i) => { const s = schedule(body, i, "depart"); assert.ok(s.at >= RUNE_PASSAGE.charge && s.at + s.flight * 1.2 <= 1, "all done by the jump"); });
});

test("arriving, it is built from the feet up and ends exactly itself", () => {
  assert.equal(count("arrive", 0, "home"), 0);
  assert.equal(count("arrive", 1, "home"), pixels.length);
  pixels.forEach((p, i) => { const m = moteAt(body, i, "arrive", 1, rune)!; assert.ok(m.x === p.x && m.y === p.y && m.light < 0.02, "in place and cooled"); });
  const mean = (y: number) => { const at = pixels.flatMap((p, i) => (p.y === y ? [schedule(body, i, "arrive").at] : [])); return at.reduce((a, b) => a + b, 0) / at.length; };
  assert.ok(mean(-1) < mean(-10) && mean(-10) < mean(-20), "feet first");
  for (let k = 0; k <= 1; k += 0.02) pixels.forEach((_, i) => { const m = moteAt(body, i, "arrive", k, rune); if (m) assert.ok(Number.isFinite(m.x + m.y) && Math.abs(m.x) < 120 && Math.abs(m.y) < 120 && m.alpha <= 1.0001); });
});

test("what stands of a body, and what the rune holds of it, run smoothly between 0 and 1", () => {
  for (const phase of ["depart", "arrive"] as const) {
    let prev = solidity(phase, 0);
    for (let k = 0; k <= 1.0001; k += 0.01) {
      const s = solidity(phase, k);
      assert.ok(phase === "depart" ? s <= prev + 1e-9 : s >= prev - 1e-9);
      for (const v of [s, runeCharge(phase, k), runeBeam(phase, k)]) assert.ok(v >= 0 && v <= 1.0001);
      prev = s;
    }
  }
  assert.ok(runeCharge("depart", 1) > 0.99 && runeCharge("arrive", 1) < 0.01);
  // a departure broken off is picked up with as much of the body standing as there was
  for (const k of [0, 0.2, 0.35, 0.5, 0.8, 1]) assert.ok(Math.abs(solidity("arrive", reformFrom(k)) - solidity("depart", k)) < 1e-9, `at ${k}`);
});

// ------------------------------------------------------------------ the sim
const DT = 1 / 60;
const S = RUNE_NODES.surface, D = RUNE_NODES.dungeon;
const idle = { ix: 0, iy: 0, use: false };
/** Both runes lit and the first crossing behind it, standing on the surface rune. */
function crossed(): { w: World; pl: Actor } {
  const w = newWorld(), pl = player(w), at = arrivalSpot(w, S);
  for (const f of [S.flag, D.flag, FLAGS.tutorialDone]) setFlag(w, f);
  enterArea(w, pl, "surface", at.x, at.y);
  return { w, pl };
}
function jump(w: World, pl: Actor) {
  const p = getArea(w, pl.area).prop(pl.area === "surface" ? S.prop : D.prop)!;
  beginTask(pl, RULES.rune[0].task, { kind: "rune", x: p.x, y: p.y, propId: p.id });
}
const run = (w: World, seconds: number, input = idle) => { for (let t = 0; t < seconds; t += DT) { stepPlayer(w, DT, input); stepWorld(w, DT); } };

test("a hop ends with the far rune giving the golem back: it holds still until it is whole", () => {
  const { w, pl } = crossed();
  jump(w, pl);
  run(w, RULES.rune[0].task.dur + DT);
  const far = getArea(w, "dungeon").prop(D.prop)!;
  assert.equal(pl.area, "dungeon");
  assert.equal(pl.task?.kind, "materialise");
  assert.deepEqual([pl.task!.target!.x, pl.task!.target!.y, pl.task!.area], [far.x, far.y, "dungeon"]);
  const { x, y } = pl;
  run(w, MATERIALISE_DUR / 2, { ix: 1, iy: 0, use: true });
  assert.ok(pl.x === x && pl.y === y && pl.task?.kind === "materialise", "no walking, nothing else started");
  // a save taken now comes back part way through
  const back = player(deserialize(JSON.parse(JSON.stringify(serialize(w)))));
  assert.deepEqual(back.task, JSON.parse(JSON.stringify(pl.task)));
  run(w, MATERIALISE_DUR / 2 + 2 * DT);
  assert.equal(pl.task, null);
  run(w, 0.3, { ix: 1, iy: 0, use: false });
  assert.ok(pl.x > x, "then control");
});

test("the golem's first crossing leaves the arrival to its cutscene", () => {
  const w = newWorld(), pl = player(w), c = getArea(w, "dungeon").ritualPos;
  setFlag(w, D.flag); pl.x = c.x; pl.y = c.y + 4;
  const first = RULES.rune[RULES.rune.length - 1].task;
  beginTask(pl, first, { kind: "rune", x: c.x, y: c.y, propId: D.prop });
  run(w, first.dur + DT);
  assert.equal(pl.area, "surface");
  assert.equal(pl.task, null);
  assert.ok(w.flags.has(S.flag));
});

test("refused at the last moment, the rune gives the body straight back where it was", () => {
  const { w, pl } = crossed();
  jump(w, pl);
  run(w, 1);
  clearFlag(w, D.flag); // the circle below is broken while the golem is part way into the rune above
  run(w, RULES.rune[0].task.dur - 1 + DT);
  const here = getArea(w, "surface").prop(S.prop)!;
  assert.equal(pl.area, "surface");
  assert.equal(pl.task?.kind, "materialise");
  assert.deepEqual([pl.task!.target!.x, pl.task!.target!.y], [here.x, here.y]);
  run(w, MATERIALISE_DUR + DT);
  assert.equal(pl.task, null);
});

test("a worker is given back the same way, may be ordered again meanwhile, and one called off part way is re-formed", () => {
  const w = newWorld(), wk = withWorker(w);
  for (const f of [S.flag, D.flag, FLAGS.tutorialDone]) setFlag(w, f);
  const goal = () => { const s = arrivalSpot(w, S); return walkOrder("surface", s.x + 40, s.y + 20); };
  assert.ok(assignJob(w, wk, goal()));
  for (let i = 0; i < 60 * 60 && wk.task?.kind !== "channel"; i++) stepWorld(w, DT);
  assert.equal(wk.task?.kind, "channel");
  // called off half way into the rune
  for (let i = 0; i < 60; i++) stepWorld(w, DT);
  const k = wk.task!.t / wk.task!.dur;
  cancelJob(w, wk);
  assert.equal(wk.task?.kind, "materialise");
  assert.ok(Math.abs(wk.task!.t / wk.task!.dur - reformFrom(k)) < 1e-9);
  assert.equal(wk.area, "dungeon");
  assert.ok(assignJob(w, wk, goal()), "an order given now simply waits for it");
  const there = () => wk.area === "surface" && wk.task?.kind === "materialise";
  for (let i = 0; i < 60 * 60 && !there(); i++) stepWorld(w, DT);
  assert.equal(wk.task?.kind, "materialise", "through, and being given back");
  assert.equal(wk.job?.status, "running");
  const done = () => String(wk.job?.status) === "done";
  for (let i = 0; i < 60 * 30 && !done(); i++) stepWorld(w, DT);
  assert.ok(done(), "and the order carries on to its end");
});

// ------------------------------------------------------------------ the host
const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");

test("the host: a hop stays on the rune's screen until the golem is whole, with a flash as the view changes places", () => {
  const { w, pl } = crossed(), g = new Game(canvas(), canvas());
  g.resume(w);
  const p = getArea(w, "surface").prop(S.prop)!;
  pl.x = p.x; pl.y = p.y + 9; pl.facing = "up";
  g.update(DT);
  g.keyDown("e"); g.update(DT); g.keyUp("e");
  assert.ok(g.screens.is("tele"));
  assert.equal(g.bodies.passage(pl)?.phase, "depart");
  const phases = new Set<string>();
  let flashed = 0, frames = 0;
  while (g.screens.is("tele") && frames++ < 600) {
    g.update(DT);
    const t = g.bodies.of(pl);
    if (t) phases.add(t.phase);
    flashed = Math.max(flashed, g.arriveFade);
    if (frames % 20 === 0) g.render();
  }
  assert.ok(g.screens.is("play"));
  assert.deepEqual([...phases], ["depart", "arrive"]);
  assert.ok(flashed > 0.5);
  assert.equal(pl.area, "dungeon");
  assert.equal(g.bodies.passage(pl), null);
  assert.deepEqual(g.bodies.rune(getArea(w, "dungeon").ritualPos.x, getArea(w, "dungeon").ritualPos.y), { charge: 0, beam: 0 });
});
