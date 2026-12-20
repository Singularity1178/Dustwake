import test from "node:test";
import assert from "node:assert/strict";
import { SKELETON } from "../src/game/content/skeletons";
import { ACTORS } from "../src/game/content/actors";
import { createWorld, type World } from "../src/game/world/world";
import { OUTLINE, ramp, type Runs } from "../src/game/art/sculpt";
import { FolkGrid, paintFolk } from "../src/game/folkArt";
import type { FolkLook } from "../src/game/sim/folk";
import type { Facing } from "../src/game/golem";
import {
  REACH, STAND_FRAMES, SWING_FRAMES, WALK_FRAMES, WIND_FRAMES, shambleFeet, skeletonPose, skeletonSprite, strikeFrame, walkFrame,
  type SkeletonPose,
} from "../src/game/skeletonArt";

const VIEWS = ["side", "front", "back"] as const;
const pose = (view: SkeletonPose["view"], o: Partial<SkeletonPose> = {}): SkeletonPose =>
  ({ view, flip: false, moving: false, frame: 0, reach: 0, strike: -1, hurt: false, ...o });
/** Every pose there is to draw. */
function* everyPose(): Generator<SkeletonPose> {
  for (const view of VIEWS) for (const flip of view === "side" ? [false, true] : [false]) for (const hurt of [false, true])
    for (let reach = 0; reach <= REACH; reach++) for (let strike = -1; strike < SWING_FRAMES; strike++) {
      for (let frame = 0; frame < STAND_FRAMES; frame++) yield pose(view, { flip, hurt, reach, strike, frame });
      for (let frame = 0; frame < WALK_FRAMES; frame++) yield pose(view, { flip, hurt, reach, strike, frame, moving: true });
    }
}
const box = (runs: Runs) => ({
  x0: Math.min(...runs.map((r) => r[0])), x1: Math.max(...runs.map((r) => r[0] + r[2] - 1)),
  y0: Math.min(...runs.map((r) => r[1])), y1: Math.max(...runs.map((r) => r[1])),
});
/** The colour at (x, y) of a sprite, or null. */
const at = (runs: Runs, x: number, y: number) => runs.find((r) => r[1] === y && x >= r[0] && x < r[0] + r[2])?.[3] ?? null;
/** The columns painted on row `y`, first and last. */
const span = (runs: Runs, y: number) => { const row = runs.filter((r) => r[1] === y); return [Math.min(...row.map((r) => r[0])), Math.max(...row.map((r) => r[0] + r[2] - 1))]; };
const brightness = (c: string) => parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16);

/** A grown townsperson of ordinary height, bare-headed, standing: what a skeleton is measured against. */
function townsperson(facing: Facing): Runs {
  const look: FolkLook = { skin: 0, hair: 0, style: 0, beard: 0, build: 0, tall: 0, cloth: 0, trim: 0, hat: 1, acc: 3, fem: 0 };
  const gd = new FolkGrid();
  paintFolk(gd, "resident", look, "adult", { facing, head: null, pose: "stand", frame: 0, carry: false, lantern: false, pole: false, blink: false });
  return gd.runs();
}

test("nothing about a skeleton glows: no pose puts a pixel in the emissive pass", () => {
  let n = 0;
  for (const o of everyPose()) {
    const runs = skeletonSprite(o);
    assert.ok(runs.length > 20, "it is drawn");
    assert.ok(runs.every((r) => r[4] === 0), `a glowing pixel in ${JSON.stringify(o)}`);
    n++;
  }
  assert.ok(n > 1000, `${n} poses`);
});

test("the sockets are empty and black: the darkest thing on it, and no other colour than bone, shadow and line", () => {
  const allowed = new Set<string>([OUTLINE, "#120e16", "#2c2433", ...ramp("#d8cfb8"), ...ramp("#a69d86"), ...ramp("#3d3548")]);
  const used = new Set<string>();
  for (const o of everyPose()) if (!o.hurt) for (const r of skeletonSprite(o)) used.add(r[3]);
  assert.deepEqual([...used].filter((c) => !allowed.has(c)), [], "only ivory bone, the dark of the hollows, the sockets and the outline");
  // from the front: two sockets two pixels square where a townsperson's eyes are, the same black, nothing lit inside them
  const front = skeletonSprite(pose("front"));
  const sockets = [-3, -2, 2, 3].flatMap((x) => [-18, -17].map((y) => at(front, x, y)));
  assert.deepEqual([...new Set(sockets)], ["#120e16"]);
  assert.ok([...used].every((c) => c === "#120e16" || brightness(c) > brightness("#120e16")), "nothing on it is darker than its sockets");
  // and one in profile, on whichever side it faces
  assert.equal(at(skeletonSprite(pose("side")), 4, -18), "#120e16");
  assert.equal(at(skeletonSprite(pose("side", { flip: true })), -4, -18), "#120e16");
  // from behind there is no face at all
  assert.ok(skeletonSprite(pose("back")).every((r) => r[3] !== "#120e16"));
});

test("a skeleton is built like a townsperson: as tall, the skull the size of a head, as broad", () => {
  for (const [view, facing] of [["front", "down"], ["back", "up"], ["side", "right"]] as const) {
    const bones = skeletonSprite(pose(view)), folk = townsperson(facing);
    const b = box(bones), f = box(folk);
    assert.equal(b.y0, f.y0, `${view}: the crown is on a townsperson's row`);
    assert.ok(Math.abs(b.y1 - f.y1) <= 1, `${view}: the feet are on the ground`);
    assert.ok(Math.abs((b.x1 - b.x0) - (f.x1 - f.x0)) <= 2, `${view}: ${b.x1 - b.x0 + 1} px across to a townsperson's ${f.x1 - f.x0 + 1}`);
  }
  const front = skeletonSprite(pose("front")), folk = townsperson("down");
  // the skull: a head's nine pixels across (and its outline), eight tall, sat on the shoulders with no neck showing
  assert.deepEqual(span(front, -18), [-5, 5]);
  assert.equal(at(front, 0, -14) !== OUTLINE && at(front, 0, -13) !== OUTLINE, true, "the chin is on the row over the collar");
  // the hands hang on the rows a townsperson's do, and the hips are where theirs are
  const hands = (runs: Runs) => [-7, -6].map((y) => span(runs, y));
  for (const [a, b] of hands(front).map((s, i) => [s, hands(folk)[i]])) assert.ok(Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1, `hands at ${a} to a townsperson's ${b}`);
  assert.equal(ACTORS.skeleton.body.height, ACTORS.townsfolk.body.height);
});

test("the shamble is geared to the ground: a frame a pixel, and a planted foot stays where it was put", () => {
  assert.equal(WALK_FRAMES, SKELETON.stride, "one frame to each pixel of a stride");
  assert.equal(SKELETON.speed / SKELETON.stride, 1, "a stride a second");
  for (let f = 0; f < WALK_FRAMES; f++) assert.equal(walkFrame(f / WALK_FRAMES + 3 + 1e-9), f);
  let dragged = 0;
  for (const leg of [0, 1] as const) {
    let planted = 0;
    for (let f = 0; f < WALK_FRAMES; f++) {
      const now = shambleFeet(f)[leg], next = shambleFeet((f + 1) % WALK_FRAMES)[leg];
      if (now.drag) dragged++;
      const down = (k: typeof now) => k.lift === 0 && !k.drag;
      // (the ground goes back a pixel a frame under a foot that is down)
      if (down(now) && down(next)) { planted++; assert.equal(next.ahead, now.ahead - 1, `leg ${leg}, frame ${f}`); }
    }
    assert.ok(planted >= WALK_FRAMES / 2 - 1, `leg ${leg} bears for ${planted} frames`);
  }
  assert.ok(dragged >= 4, "one leg is dragged");
  // never both feet off the ground: it is a walk
  for (let f = 0; f < WALK_FRAMES; f++) assert.ok(shambleFeet(f).some((k) => k.lift === 0), `frame ${f}`);
  // a lifted foot hardly clears the ground: the knees do not bend to it
  assert.ok(Math.max(...Array.from({ length: WALK_FRAMES }, (_, f) => Math.max(...shambleFeet(f).map((k) => k.lift)))) <= 1);
});

test("the attack's blow is drawn when the blow lands", () => {
  assert.equal(strikeFrame(-1), -1);
  assert.equal(strikeFrame(0), 0);
  assert.ok(strikeFrame(SKELETON.windup - 1e-6) < WIND_FRAMES, "still rearing back the moment before");
  assert.equal(strikeFrame(SKELETON.windup), WIND_FRAMES, "thrown forward as the blow lands");
  assert.equal(strikeFrame(SKELETON.swing - 1e-6), SWING_FRAMES - 1);
  let last = 0;
  for (let t = 0; t < SKELETON.swing; t += 1 / 240) { const f = strikeFrame(t); assert.ok(f === last || f === last + 1, "no frame is skipped"); last = f; }
  // reared back it stands taller and its hands are behind it; thrown forward it is lower and they are out ahead
  const stand = box(skeletonSprite(pose("side", { reach: REACH })));
  const back = box(skeletonSprite(pose("side", { reach: REACH, strike: WIND_FRAMES - 1 }))), blow = box(skeletonSprite(pose("side", { reach: REACH, strike: WIND_FRAMES })));
  assert.ok(back.y0 < stand.y0 && back.x0 < stand.x0, "reared back");
  assert.ok(blow.y0 > stand.y0 && blow.x1 > stand.x1 + 3, "thrown forward");
});

test("the pose follows the sim: arms out only after a quarry, each standing to its own time", () => {
  const w: World = createWorld(7), a = w.actors.find((x) => x.skeleton)!, S = a.skeleton!;
  assert.equal(skeletonPose(S, "down", 0, false, 0).reach, 0);
  for (const state of ["rest", "wander", "search", "look"] as const) { S.state = state; assert.equal(skeletonPose(S, "down", 0, true, 0).reach, 0, state); }
  S.state = "chase"; S.t = 0;
  assert.ok(skeletonPose(S, "down", 0, true, 0).reach > 0 && skeletonPose(S, "down", 0, true, 0).reach < REACH, "the arms are coming up");
  S.t = 1;
  assert.equal(skeletonPose(S, "down", 0, true, 0).reach, REACH);
  // done reaching: the arms come down the way they went up (right out, half way, hanging), and a new chase cuts it short
  S.state = "search"; S.t = 0; S.lower = SKELETON.raise;
  assert.equal(skeletonPose(S, "down", 0, true, 0).reach, 1, "the arms are coming down");
  S.lower = 0;
  assert.equal(skeletonPose(S, "down", 0, true, 0).reach, 0, "and hang again");
  S.state = "chase"; S.t = 1;
  assert.deepEqual([skeletonPose(S, "left", 0, false, 0).view, skeletonPose(S, "left", 0, false, 0).flip], ["side", true]);
  assert.equal(skeletonPose(S, "up", 0, false, 0).view, "back");
  for (let t = 0; t < 20; t += 0.05) { const f = skeletonPose(S, "down", 0, false, t).frame; assert.ok(f >= 0 && f < STAND_FRAMES); }
  S.swing = SKELETON.windup; S.hurt = 0.1;
  const o = skeletonPose(S, "right", 2.5, true, 0);
  assert.deepEqual([o.strike, o.hurt, o.frame], [WIND_FRAMES, true, WALK_FRAMES / 2]);
});

test("every pose fits its canvas", () => {
  for (const o of everyPose()) {
    const b = box(skeletonSprite(o));
    assert.ok(b.x0 > -22 && b.x1 < 21 && b.y0 > -34 && b.y1 < 5, `${JSON.stringify(o)}: ${JSON.stringify(b)}`);
  }
});
