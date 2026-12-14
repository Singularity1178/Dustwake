// Deer and wolves, drawn pixel by pixel. From the side (facing right, mirrored for left) whatever they are doing;
// from the front or behind while moving up or down the screen. Presentation only: the pose is read from the sim's
// state (sim/wildlife.ts).
import { Pen } from "./util";
import { hash01 } from "./content/daycycle";
import type { Actor } from "./world/world";

export type AnimalAct =
  | "stand" | "walk" | "run" | "graze" | "alert" | "lie" | "crouch" | "lunge" | "eat" | "sniff" | "howl" | "dead";

export interface AnimalPose {
  species: "deer" | "wolf";
  act: AnimalAct;
  view: "side" | "front" | "back";
  /** Facing left (side view only). */
  flip: boolean;
  /** Which frame of the act: steps of a walk or run, a chew, a tail flick. */
  frame: number;
  /** Height off the ground (px): a deer bounding, a wolf leaping. */
  z: number;
  /** A deer with antlers; a wolf leading its pack is darker. */
  lead: boolean;
}

export function animalPose(a: Actor, t: number): AnimalPose {
  const A = a.animal!, deer = A.species === "deer", off = hash01(a.id, 8) * 10;
  const tick = (rate: number, n: number) => Math.floor((t + off) * rate) % n;
  const step = Math.floor(a.phase) % 4;
  let act: AnimalAct = "stand", frame = tick(0.8, 4), z = 0;
  switch (A.state) {
    case "walk": case "shy": case "sniff": case "stalk": case "eat":
      if (a.moving) { act = A.state === "stalk" ? "crouch" : "walk"; frame = step; }
      else if (A.state === "sniff") { act = "sniff"; frame = tick(5, 2); }
      else if (A.state === "stalk") act = "crouch";
      else if (A.state === "eat") { act = "eat"; frame = tick(4, 2); }
      break;
    case "flee": case "chase":
      act = "run"; frame = step;
      // a deer bounds; a wolf runs flat
      z = [0, 3, 4, 1][step] * (deer ? 1 : 0.4) | 0;
      break;
    case "bite": act = "lunge"; z = Math.round(Math.sin(Math.min(1, A.t / A.dur) * Math.PI) * 5); break;
    case "graze": act = "graze"; frame = tick(2.5, 2); break;
    case "alert": act = "alert"; break;
    case "rest": act = "lie"; frame = tick(0.7, 2); break;
    case "howl": act = "howl"; frame = A.t > 0.35 && A.t < A.dur - 0.3 ? 1 + tick(5, 2) : 0; break;
    case "dead": act = "dead"; frame = 0; break;
  }
  const upright = (a.facing === "up" || a.facing === "down") && (act === "walk" || act === "run" || act === "stand" || act === "alert");
  return {
    species: A.species, act, view: upright ? (a.facing === "up" ? "back" : "front") : "side",
    flip: A.side === "left", frame, z, lead: a.id.endsWith(".1"),
  };
}

const LINE = "#1c130f";

/** A block with a dark rim, drawn as two passes so that neighbouring blocks join into one silhouette. */
type Block = [x: number, y: number, w: number, h: number, c: string];
function blob(p: Pen, blocks: Block[]) {
  for (const [x, y, w, h] of blocks) { p.r(x - 1, y, w + 2, h, LINE); p.r(x, y - 1, w, h + 2, LINE); }
  for (const [x, y, w, h, c] of blocks) p.r(x, y, w, h, c);
}

/** Four legs from the belly down to the ground. `near` first legs are lighter. */
function legs(p: Pen, o: AnimalPose, top: number, len: number, near: string, far: string) {
  // back near, back far, front near, front far
  const xs = [-6, -4, 3, 5];
  let dx = [0, 0, 0, 0], lift = [0, 0, 0, 0];
  if (o.act === "walk" || o.act === "crouch") {
    dx = [[1, -1, -1, 1], [0, 0, 0, 0], [-1, 1, 1, -1], [0, 0, 0, 0]][o.frame];
    lift = [[0, 0, 0, 0], [1, 0, 0, 1], [0, 0, 0, 0], [0, 1, 1, 0]][o.frame];
  } else if (o.act === "run" || o.act === "lunge") {
    // gathered, reaching, stretched, landing
    const f = o.act === "lunge" ? 2 : o.frame;
    dx = [[2, 2, -2, -2], [0, 0, 1, 1], [-3, -2, 2, 3], [-1, 0, 0, 1]][f];
    lift = [[1, 1, 1, 1], [0, 0, 1, 1], [1, 1, 1, 1], [1, 1, 0, 0]][f];
  }
  for (const i of [1, 3, 0, 2]) {
    const c = i % 2 ? far : near, n = len - lift[i], half = Math.ceil(n / 2);
    // the foot reaches, the thigh half as far
    p.r(xs[i] + Math.trunc(dx[i] / 2), top, 2 - (i % 2), half, c);
    p.r(xs[i] + dx[i], top + half, 1, n - half, c);
    p.p(xs[i] + dx[i], top + n - 1, LINE);
  }
}

// ---------------------------------------------------------------- deer
const DEER = { coat: "#a9703d", shade: "#7d4f2c", belly: "#d9bd93", white: "#f2ead8", antler: "#d8c39a", nose: "#2a1b14" };

function deerSide(p: Pen, o: AnimalPose) {
  const c = DEER;
  if (o.act === "dead") {
    // on its side, legs out stiff
    for (const x of [-4, -1, 3, 6]) { p.r(x, -2, 1, 4, c.shade); p.p(x, 2, LINE); }
    blob(p, [[-8, -7, 14, 5, c.coat], [5, -5, 4, 3, c.coat], [8, -5, 5, 4, c.coat]]);
    p.r(-6, -3, 11, 1, c.belly); p.r(-8, -6, 2, 3, c.white);
    p.r(10, -4, 2, 1, LINE); p.p(12, -3, c.nose); p.r(9, -7, 1, 2, c.shade);
    return;
  }
  const lying = o.act === "lie", y = lying ? 5 : 0;
  if (!lying) legs(p, o, -6, 6, c.coat, c.shade);
  else { p.r(-6, -1, 5, 1, c.shade); p.r(2, -1, 6, 1, c.shade); }
  // where the head is: up and watchful, at ease, or down to the grass
  const head = o.act === "graze" || o.act === "sniff" ? { x: 8, y: -6 + (o.frame & 1), neck: [[5, -9], [7, -7]] }
    : o.act === "alert" ? { x: 6, y: -20, neck: [[4, -13], [5, -16]] }
    : o.act === "run" || o.act === "walk" ? { x: 8, y: -16, neck: [[4, -12], [6, -14]] }
    : { x: 7, y: -18, neck: [[4, -12], [5, -15]] };
  const hx = head.x, hy = head.y + y;
  blob(p, [
    [-7, -11 + y, 13, 5, c.coat],
    ...head.neck.map(([x, ny]): Block => [x, ny + y, 3, 3, c.coat]),
    [hx, hy, 4, 3, c.coat], [hx + 4, hy + 1, 2, 2, c.shade],
  ]);
  p.r(-5, -11 + y, 8, 1, c.shade); p.r(-4, -7 + y, 8, 1, c.belly);
  // the white rump, and the tail flagged when it runs
  p.r(-7, -10 + y, 2, 4, c.white);
  if (o.act === "run") p.r(-9, -14 + y, 2, 4, c.white);
  else p.r(-8, -10 + y + (o.act === "stand" && o.frame === 0 ? -1 : 0), 1, 2, c.shade);
  // face: ears, eye, nose
  p.r(hx, hy - 2, 1, 2, c.shade); p.r(hx + 2, hy - (o.act === "alert" ? 3 : 1), 1, o.act === "alert" ? 3 : 1, c.belly);
  p.p(hx + 2, hy + 1, LINE); p.p(hx + 5, hy + 1, c.nose);
  if (o.lead) {
    for (const [ax, ay, w, h] of [[1, -5, 1, 5], [2, -5, 2, 1], [0, -7, 1, 2], [3, -7, 1, 2], [-1, -4, 2, 1]] as const) p.r(hx + ax, hy + ay, w, h, c.antler);
  }
}

function deerEnd(p: Pen, o: AnimalPose) {
  const c = DEER, back = o.view === "back";
  const s = o.act === "walk" || o.act === "run" ? o.frame : -1;
  for (const [i, x] of [-3, 2].entries()) {
    const lift = s === (i ? 3 : 1) ? 2 : 0;
    p.r(x, -6, 2, 6 - lift, c.shade); p.r(x, -1 - lift, 2, 1, LINE);
  }
  const hy = o.act === "alert" ? -20 : -17;
  blob(p, [[-4, -12, 8, 7, c.coat], [-2, hy + 3, 4, -hy - 12, c.coat], [-3, hy, 6, 5, c.coat]]);
  p.r(-5, hy - 1, 2, 2, c.shade); p.r(3, hy - 1, 2, 2, c.shade);
  if (o.lead) for (const m of [-1, 1]) {
    const q = (x: number, w: number) => (m < 0 ? -x - w : x);
    p.r(q(2, 1), hy - 5, 1, 4, c.antler); p.r(q(3, 2), hy - 5, 2, 1, c.antler); p.r(q(4, 1), hy - 7, 1, 2, c.antler);
  }
  if (back) {
    p.r(-3, -11, 6, 4, c.white);
    p.r(-1, -12 - (o.act === "run" ? 2 : 0), 2, o.act === "run" ? 5 : 3, o.act === "run" ? c.white : c.shade);
  } else {
    p.r(-2, -9, 4, 3, c.belly);
    p.p(-2, hy + 2, LINE); p.p(1, hy + 2, LINE); p.r(-1, hy + 4, 2, 1, c.nose);
  }
}

// ---------------------------------------------------------------- wolves
const WOLF = { coat: "#77767c", dark: "#4a4850", belly: "#b4b0aa", leadCoat: "#605e66", eye: "#ffcf4a", tongue: "#c8505a" };

function wolfSide(p: Pen, o: AnimalPose) {
  const c = WOLF, coat = o.lead ? c.leadCoat : c.coat;
  if (o.act === "dead") {
    for (const x of [-4, -2, 3, 5]) p.r(x, -2, 1, 3, c.dark);
    blob(p, [[-7, -6, 12, 4, coat], [4, -5, 5, 4, coat], [9, -3, 3, 2, c.dark], [-11, -3, 4, 2, c.dark]]);
    p.r(6, -3, 2, 1, LINE);
    return;
  }
  if (o.act === "howl") {
    // sat on its haunches, nose to the sky
    p.r(1, -5, 2, 5, coat); p.r(4, -5, 1, 5, c.dark); p.r(-5, -2, 6, 2, c.dark);
    blob(p, [[-6, -6, 7, 4, coat], [-2, -9, 6, 5, coat], [1, -13, 4, 5, coat], [2, -16, 4, 4, coat], [4, -19, 2, 3, c.dark], [-10, -2, 5, 2, c.dark]]);
    p.r(1, -15, 2, 2, c.dark); p.r(2, -9, 2, 4, c.belly);
    p.p(4, -14, LINE);
    if (o.frame) p.p(5, -17, c.tongue);
    return;
  }
  const lying = o.act === "lie", low = o.act === "crouch" ? 2 : 0, y = lying ? 3 : low;
  if (!lying) legs(p, o, -5 + low, 5 - low, coat, c.dark);
  else { p.r(2, -1, 7, 1, c.dark); p.r(-5, -1, 4, 1, c.dark); }
  const down = o.act === "eat" || o.act === "sniff";
  const hx = o.act === "lunge" || o.act === "run" ? 6 : 5;
  const hy = down ? -6 + (o.frame & 1) : o.act === "crouch" ? -10 : o.act === "run" || o.act === "lunge" ? -11 : lying ? -10 + y : -13;
  blob(p, [[-7, -10 + y, 12, 5, coat], [3, down ? -8 : Math.min(-9 + y, hy + 3), 3, 4, coat], [hx, hy, 5, 4, coat], [hx + 5, hy + 2, 3, 2, c.dark]]);
  p.r(-6, -10 + y, 9, 2, c.dark); p.r(-4, -6 + y, 8, 1, c.belly);
  // the brush of a tail: out behind at a run, low while creeping or at ease, flicking
  const wag = o.act === "stand" && o.frame === 0 ? -1 : 0;
  const tail: Block[] = o.act === "run" || o.act === "lunge" ? [[-13, -10, 6, 3, c.dark]]
    : o.act === "crouch" ? [[-12, -6, 5, 2, c.dark]]
    : lying ? [[-10, -3, 7, 2, c.dark]]
    : [[-9, -9 + wag, 2, 3, c.dark], [-11, -7 + wag, 3, 4, c.dark]];
  blob(p, tail);
  // ears pricked, or laid back to run and stalk
  if (o.act === "run" || o.act === "crouch" || o.act === "lunge") p.r(hx - 2, hy, 3, 1, c.dark);
  else { p.r(hx, hy - 2, 1, 2, c.dark); p.r(hx + 2, hy - 2, 1, 2, coat); }
  // the eye catches what light there is
  if (lying && o.frame === 0) p.p(hx + 3, hy + 1, LINE); else p.g(hx + 3, hy + 1, 1, 1, c.eye);
  p.p(hx + 7, hy + 2, LINE);
  if (o.act === "lunge") { p.r(hx + 5, hy + 4, 3, 1, c.dark); p.r(hx + 5, hy + 3, 2, 1, c.tongue); }
  if (o.act === "eat") p.p(hx + 7, hy + 4, c.tongue);
}

function wolfEnd(p: Pen, o: AnimalPose) {
  const c = WOLF, coat = o.lead ? c.leadCoat : c.coat, back = o.view === "back";
  const s = o.act === "walk" || o.act === "run" ? o.frame : -1;
  for (const [i, x] of [-3, 2].entries()) {
    const lift = s === (i ? 3 : 1) ? 2 : 0;
    p.r(x, -4, 2, 4 - lift, c.dark); p.r(x, -1 - lift, 2, 1, LINE);
  }
  blob(p, [[-4, -10, 8, 7, coat], [-3, -14, 6, 6, coat]]);
  p.r(-3, -16, 2, 2, c.dark); p.r(1, -16, 2, 2, c.dark);
  if (back) { p.r(-2, -10, 4, 4, c.dark); p.r(-1, -6, 2, 5, c.dark); }
  else {
    p.r(-2, -10, 4, 6, c.belly);
    p.g(-2, -12, 1, 1, c.eye); p.g(1, -12, 1, 1, c.eye);
    p.r(-1, -10, 2, 2, c.dark); p.r(-1, -9, 2, 1, LINE);
  }
}

/** Feet at (x, y). */
export function drawAnimal(p: Pen, x: number, y: number, o: AnimalPose) {
  p.ox = x; p.oy = y - o.z;
  p.flip = o.view === "side" && o.flip;
  if (o.species === "deer") (o.view === "side" ? deerSide : deerEnd)(p, o);
  else (o.view === "side" ? wolfSide : wolfEnd)(p, o);
  p.flip = false;
}
