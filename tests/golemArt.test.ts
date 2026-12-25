// Golem sprite regression: draws the golem (albedo and emissive passes, as the
// host does) through the recording fake canvas for a matrix of poses and
// compares the draw-call trace hash with goldens.
//  - LEGACY: every pose that existed before gear and the slam (facings x arm x
//    gait phases x raise x reach x boot-up/eye states). It must not move unless
//    the golem is deliberately redrawn (last: the retexture and new animations).
//  - New states have their own goldens (gear on the back, the two-arm slam).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas, resetTrace, traceHash } from "./support/fakeCanvas";
installFakeCanvas();
import { drawGolem, type Facing, type GolemPose } from "../src/game/golem";
import { FORE, SLAM_FALL, UPPER, slamArm, slamAt } from "../src/game/golemSlam";
import { SLAM_HIT } from "../src/game/content/tasks";
import { Pen, makeCanvas } from "../src/game/util";

const FACINGS: Facing[] = ["down", "up", "left", "right"];

/** The legacy pose matrix, with optional extra pose fields applied to every entry. */
export function legacyPoses(extra: Partial<GolemPose> = {}): GolemPose[] {
  const out: GolemPose[] = [];
  for (const facing of FACINGS) for (const hasArm of [false, true]) {
    const base: GolemPose = { facing, phase: 0, moving: false, hasArm, dormant: 0, eye: 1, core: 1, raise: 0, reach: 0, t: 0.3, eyeFixed: false, ...extra };
    out.push(base);
    for (const phase of [0.4, 1.3, 2.2, 3.6, 5.0]) out.push({ ...base, phase, moving: true });
    for (const raise of [-1, -0.5, 0.5, 1]) out.push({ ...base, raise });
    for (const reach of [0.5, 1]) out.push({ ...base, reach });
    out.push({ ...base, dormant: 1, eye: 0, core: 0 }, { ...base, dormant: 0.5, eye: 0.4, core: 0.6 }, { ...base, eyeFixed: true, t: 1.7 }, { ...base, eye: 1.6 });
  }
  return out;
}

export function golemTrace(list: GolemPose[]) {
  resetTrace();
  const c = makeCanvas(48, 48);
  for (const p of list) {
    drawGolem(new Pen(c.ctx, false), 24, 40, p);
    drawGolem(new Pen(c.ctx, true), 24, 40, p);
  }
  return traceHash();
}

const GOLDEN = { legacy: "836b4e9d", basket: "c1cb033c", slam: "a976f708" };
const BASE: GolemPose = { facing: "down", phase: 0, moving: false, hasArm: false, dormant: 0, eye: 1, core: 1, raise: 0, reach: 0, t: 0.3, eyeFixed: false };

test("legacy golem poses are pixel-identical", () => {
  assert.equal(golemTrace(legacyPoses()), GOLDEN.legacy);
  assert.equal(golemTrace(legacyPoses({ back: undefined })), GOLDEN.legacy, "an empty back slot draws nothing extra");
});

test("the basket on the back: every facing, walking, slumped, with and without the arm", () => {
  const withBasket = legacyPoses({ back: "basket" });
  assert.equal(golemTrace(withBasket), GOLDEN.basket);
  // It changes every facing (it is visible from all four), and it rides the body bob.
  for (const facing of FACINGS) {
    const at = (p: Partial<GolemPose>) => golemTrace([{ ...withBasket[0], facing, ...p }]);
    assert.notEqual(at({}), at({ back: undefined }), `${facing}: basket visible`);
    assert.notEqual(at({ dormant: 1 }), at({ dormant: 0 }), `${facing}: moves with the body`);
  }
});

test("the two-arm slam: with and without gear, in every facing", () => {
  const list: GolemPose[] = [];
  for (const facing of FACINGS) for (const back of [undefined, "basket"]) for (let i = 0; i <= 20; i++) list.push({ ...BASE, facing, hasArm: true, back, pound: i / 20 });
  assert.equal(golemTrace(list), GOLDEN.slam);
  for (const facing of FACINGS) {
    const at = (p: Partial<GolemPose>) => golemTrace([{ ...BASE, facing, hasArm: true, ...p }]);
    assert.notEqual(at({ pound: SLAM_FALL }), at({ pound: SLAM_HIT }), `${facing}: overhead vs in the ground`);
    assert.notEqual(at({ pound: SLAM_FALL }), at({}), `${facing}: raised is not the rest pose`);
  }
});

test("the slam's arms are arms: fixed lengths, elbows that only fold the way elbows do, up in front and overhead, then down on the ground ahead", () => {
  let last = slamAt(0);
  for (let i = 0; i <= 400; i++) {
    const s = slamAt(i / 400), { elbow, fist } = slamArm(s);
    assert.ok(s.elbow >= 0 && s.elbow <= 100, `elbow ${s.elbow} at ${i}`);
    assert.ok(Math.abs(Math.hypot(elbow.f, elbow.z) - UPPER) < 1e-9 && Math.abs(Math.hypot(fist.f - elbow.f, fist.z - elbow.z) - FORE) < 1e-9, "not stretched");
    // never round the back: the shoulder goes no further than straight up, and only a little behind the hip
    assert.ok(s.arm <= 180 && s.arm >= -45, `shoulder ${s.arm} at ${i}`);
    // (no jumps: at 60 frames a second the fall takes about eight)
    assert.ok(Math.abs(s.arm - last.arm) < 15 && Math.abs(s.elbow - last.elbow) < 10, `jump at ${i}`);
    last = s;
  }
  const top = slamArm(slamAt(SLAM_FALL)), hit = slamArm(slamAt(SLAM_HIT)), down = slamAt(SLAM_HIT);
  assert.ok(top.fist.z > 9 && top.fist.f < 0, "both fists over and behind the head");
  assert.ok(hit.fist.f > 7, "out ahead");
  assert.ok(Math.abs(14 - down.dip + hit.fist.z - 2) < 1.5, "and on the ground");
  assert.ok(slamArm(slamAt(SLAM_HIT - 0.01)).fist.z > hit.fist.z + 1, "still coming down just before");
  for (const k of [0, 1]) assert.deepEqual([slamAt(k).lean, slamAt(k).dip, slamAt(k).stance], [0, 0, 0], "from and back to standing");
});

test("the slam starts and ends in the standing pose, and from the front both arms move as one", () => {
  const same = (a: Set<string>, b: Set<string>) => [...a].filter((v) => !b.has(v)).length + [...b].filter((v) => !a.has(v)).length;
  for (const facing of FACINGS) for (const k of [0, 1]) assert.ok(same(pixels({ facing, hasArm: true, pound: k }), pixels({ facing, hasArm: true })) <= 6, `${facing} ${k}`);
  for (const facing of ["down", "up"] as const) for (let i = 0; i <= 50; i++) {
    // the silhouette is its own mirror image, but for a pixel or so of the shoulders' and fists' own shapes
    const at = pixels({ facing, hasArm: true, pound: i / 50 }), flipped = new Set([...at].map((v) => { const [x, y] = v.split(",").map(Number); return `${-x - 1},${y}`; }));
    assert.ok(same(at, flipped) <= 40, `${facing} ${i}: ${same(at, flipped)}`);
  }
});

/** The golem's painted pixels for one pose, as "x,y" about its feet. */
function pixels(pose: Partial<GolemPose>) {
  const at = new Set<string>();
  const ctx = { fillStyle: "", fillRect(x: number, y: number, w: number, h: number) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) at.add(`${x + i},${y + j}`); } };
  drawGolem(new Pen(ctx as unknown as CanvasRenderingContext2D, false), 0, 0, { ...BASE, ...pose });
  return at;
}
/** How many separate (edge or corner connected) shapes those pixels make. */
function shapes(at: Set<string>) {
  const left = new Set(at);
  let n = 0;
  for (const start of at) {
    if (!left.delete(start)) continue;
    n++;
    const todo = [start];
    while (todo.length) {
      const [x, y] = todo.pop()!.split(",").map(Number);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (left.delete(`${x + dx},${y + dy}`)) todo.push(`${x + dx},${y + dy}`);
    }
  }
  return n;
}

test("the golem stays in one piece through the walk and the slam, and keeps its size", () => {
  for (const facing of FACINGS) for (const hasArm of [false, true]) {
    for (let i = 0; i < 64; i++) assert.equal(shapes(pixels({ facing, hasArm, moving: true, phase: (i / 64) * Math.PI * 2 })), 1, `${facing} arm=${hasArm} walk ${i}`);
    for (let i = 0; i <= 50; i++) { assert.equal(shapes(pixels({ facing, hasArm, pound: i / 50 })), 1, `${facing} arm=${hasArm} slam ${i}`); }
    const xy = [...pixels({ facing, hasArm, t: 0 })].map((s) => s.split(",").map(Number));
    const xs = xy.map((v) => v[0]), ys = xy.map((v) => v[1]);
    assert.deepEqual([Math.min(...ys), Math.max(...ys)], [-22, -1], `${facing}: height`);
    assert.ok(Math.min(...xs) >= -11 && Math.max(...xs) <= 10, `${facing}: width`);
  }
});

test("without the iron arm, a slam grows nothing at the broken shoulder", () => {
  // Facing down the broken shoulder is screen-right, facing up screen-left: past the pauldron's edge there is nothing,
  // and the sound arm never crosses to that side.
  for (let i = 0; i <= 50; i++) {
    const dip = Math.round(slamAt(i / 50).dip);
    for (const facing of ["down", "up"] as const) {
      const side = facing === "down" ? 1 : -1;
      const beyond = [...pixels({ facing, pound: i / 50, t: 0 })].map((s) => s.split(",").map(Number))
        // below the pauldron (which ends 12 px up, and sinks with the body), above the feet, and outside the torso
        .filter(([x, y]) => (side > 0 ? x >= 7 : x <= -8) && y > -11 + dip && y < -4);
      assert.deepEqual(beyond, [], `${facing} slam ${i}`);
    }
  }
});

test("sprinting away, a forward-swinging arm passes behind the back, not over it", () => {
  // The back view of the torso, below the pauldrons: the iron arm swings there out of sight (behind the body),
  // so its presence must not change any pixel of the back; when it swings back it still shows beside the body.
  const colors = (pose: Partial<GolemPose>) => {
    const at = new Map<string, string>();
    const ctx = { fillStyle: "", fillRect(x: number, y: number, w: number, h: number) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) at.set(`${x + i},${y + j}`, ctx.fillStyle); } };
    drawGolem(new Pen(ctx as unknown as CanvasRenderingContext2D, false), 0, 0, { ...BASE, ...pose });
    return at;
  };
  let seenBeside = false;
  for (let i = 0; i < 32; i++) {
    const pose = { facing: "up" as const, phase: (i / 32) * Math.PI * 2, moving: true, run: 1 };
    const withArm = colors({ ...pose, hasArm: true }), stub = colors({ ...pose, hasArm: false });
    for (const key of new Set([...withArm.keys(), ...stub.keys()])) {
      const [x, y] = key.split(",").map(Number);
      if (x >= -6 && x <= 5 && y >= -10 && y <= -6)
        assert.equal(withArm.get(key), stub.get(key), `phase ${i}: arm drawn over the back at ${key}`);
      if (x <= -8 && y >= -10 && withArm.get(key) !== stub.get(key)) seenBeside = true;
    }
  }
  assert.ok(seenBeside, "the arm is still drawn beside the body as it swings back");
  // Facing the camera, the forward-swinging arm is on the near side and crosses the chest.
  const front = { facing: "down" as const, phase: (4 / 12) * Math.PI * 2, moving: true, run: 1 };
  const frontArm = colors({ ...front, hasArm: true }), frontStub = colors({ ...front, hasArm: false });
  assert.ok([...frontArm].some(([key, c]) => { const [x, y] = key.split(",").map(Number); return x >= -6 && x <= 5 && y >= -11 && y <= -6 && c !== frontStub.get(key); }));
});

test("the legs can walk a different way from the body", () => {
  for (const facing of FACINGS) for (const stride of FACINGS) for (const phase of [0.4, 1.3, 3.6, 5.0]) {
    const walk: GolemPose = { ...BASE, facing, phase, moving: true };
    const same = golemTrace([walk]), split = golemTrace([{ ...walk, stride }]);
    if (stride === facing) assert.equal(split, same, "walking the way it looks is the ordinary walk");
    assert.equal(golemTrace([{ ...walk, stride, moving: false }]), golemTrace([{ ...walk, moving: false }]), "standing feet follow the body");
  }
  for (const [facing, stride] of [["right", "left"], ["right", "up"], ["down", "left"]] as const)
    assert.notEqual(golemTrace([{ ...BASE, facing, stride, phase: 1.3, moving: true }]), golemTrace([{ ...BASE, facing, phase: 1.3, moving: true }]), `${facing} / ${stride}`);
});
