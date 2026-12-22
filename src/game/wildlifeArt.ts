// Deer, wolves and the flock at Dale, sculpted form by form (art/sculpt.ts). From the side (facing right, mirrored for left) whatever
// they are doing; from the front or behind while moving up or down the screen. Presentation only: the pose is read
// from the sim's state (sim/wildlife.ts).
//
// Legs are jointed and follow a real gait: each foot has a stance (planted, carried back) and a swing (lifted,
// brought forward), and the four feet take their turns in the order the animal's own do. A walk is eight frames,
// a run eight, and standing still is never quite still (breath, an ear, the tail).
import { Pen } from "./util";
import { Sculpt, drawRuns, ramp, type FormOpt, type Ramp, type Runs } from "./art/sculpt";
import { hash01 } from "./content/daycycle";
import type { Actor } from "./world/world";
import type { Species } from "./content/wildlife";

export type AnimalAct =
  | "stand" | "walk" | "run" | "graze" | "alert" | "lie" | "crouch" | "lunge" | "eat" | "sniff" | "howl" | "dead";

export interface AnimalPose {
  species: Species;
  act: AnimalAct;
  view: "side" | "front" | "back";
  /** Facing left (side view only). */
  flip: boolean;
  /** Which frame of the act: steps of a walk or run, a chew, a breath. */
  frame: number;
  /** Height off the ground (px): a deer bounding, a wolf leaping. */
  z: number;
  /** A deer with antlers; a wolf leading its pack is darker. */
  lead: boolean;
}

/** Frames in each cycle. */
export const FRAMES: Record<AnimalAct, number> = { stand: 16, walk: 8, run: 8, graze: 8, alert: 8, lie: 8, crouch: 8, lunge: 1, eat: 6, sniff: 6, howl: 5, dead: 1 };

export function animalPose(a: Actor, t: number): AnimalPose {
  const A = a.animal!, deer = A.species === "deer", off = hash01(a.id, 8) * 10;
  const tick = (rate: number, n: number) => Math.floor((t + off) * rate) % n;
  const step = Math.floor(a.phase * 2) % 8;
  let act: AnimalAct = "stand", frame = tick(4, 16), z = 0;
  switch (A.state) {
    case "walk": case "shy": case "sniff": case "stalk": case "eat":
      if (a.moving) { act = A.state === "stalk" ? "crouch" : "walk"; frame = step; }
      else if (A.state === "sniff") { act = "sniff"; frame = tick(8, 6); }
      else if (A.state === "stalk") { act = "crouch"; frame = 0; }
      else if (A.state === "eat") { act = "eat"; frame = tick(8, 6); }
      break;
    case "flee": case "chase":
      act = "run"; frame = Math.floor(a.phase) % 8;
      // a deer bounds; a wolf runs flat
      z = (deer ? [0, 0, 2, 4, 6, 5, 3, 1] : [0, 0, 1, 2, 2, 1, 0, 0])[frame];
      break;
    case "bite": act = "lunge"; frame = 0; z = Math.round(Math.sin(Math.min(1, A.t / A.dur) * Math.PI) * 5); break;
    case "graze": act = "graze"; frame = tick(5, 8); break;
    case "alert": act = "alert"; frame = tick(4, 8); break;
    case "rest": act = "lie"; frame = tick(2, 8); break;
    case "howl": act = "howl"; frame = A.t > 0.35 && A.t < A.dur - 0.3 ? 1 + tick(8, 4) : 0; break;
    case "dead": act = "dead"; frame = 0; break;
  }
  const upright = (a.facing === "up" || a.facing === "down") && (act === "walk" || act === "run" || act === "stand" || act === "alert");
  return {
    species: A.species, act, view: upright ? (a.facing === "up" ? "back" : "front") : "side",
    flip: A.side === "left", frame, z, lead: a.id.endsWith(".1"),
  };
}

// ---------------------------------------------------------------- gait
/** Where a foot is at `k` (0..1) of its own cycle: x from under its joint, and how high it is lifted. */
function foot(k: number, stride: number, lift: number, duty: number): [number, number] {
  k = ((k % 1) + 1) % 1;
  if (k < duty) return [stride / 2 - (stride * k) / duty, 0];
  const s = (k - duty) / (1 - duty);
  return [-stride / 2 + stride * (s * s * (3 - 2 * s)), Math.sin(s * Math.PI) * lift];
}
/** Legs in the order: far hind, far front, near hind, near front. */
interface Gait { off: [number, number, number, number]; stride: number; lift: number; duty: number }
const WALK: Gait = { off: [0.5, 0.75, 0, 0.25], stride: 7, lift: 2.6, duty: 0.62 };
const CREEP: Gait = { off: [0.5, 0.75, 0, 0.25], stride: 6, lift: 2, duty: 0.66 };
/** A bound: the hind pair drive together, then the fore pair reach and take the weight. */
const BOUND: Gait = { off: [0.1, 0.55, 0, 0.48], stride: 11, lift: 4.5, duty: 0.36 };

function feet(gait: Gait | null, frame: number): [number, number][] {
  if (!gait) return [[0, 0], [0, 0], [0, 0], [0, 0]];
  return gait.off.map((o) => foot(frame / 8 + o, gait.stride, gait.lift, gait.duty));
}

/**
 * One leg: joint at the body, the middle joint (a hind hock stands out behind, a fore knee folds forward as the
 * foot lifts), and the hoof or paw.
 */
function leg(s: Sculpt, hind: boolean, hipX: number, hipY: number, dx: number, up: number, o: { mat: Ramp; far: boolean; thigh: number; shin: number; hoof: string; paw: boolean; group: number }) {
  const fx = hipX + dx, fy = -1 - up;
  const my = hipY + (fy - hipY) * (hind ? 0.55 : 0.52);
  const mx = hind ? hipX + dx * 0.3 - 2 - up * 0.2 : hipX + dx * 0.55 + up * 0.7;
  const f: FormOpt = { bias: o.far ? -1 : 0 };
  s.limb(hipX, hipY, mx, my, o.thigh, o.shin + 0.25, o.mat, { ...f, group: o.group });
  s.limb(mx, my, fx, fy, o.shin + 0.1, o.shin, o.mat, { ...f, group: o.group });
  const X = Math.round(fx), Y = Math.round(fy);
  s.px(X, Y, o.hoof);
  if (o.paw) s.px(X + 1, Y, o.hoof);
}

// ---------------------------------------------------------------- deer
const D = {
  coat: ramp("#b0733c"), back: ramp("#8a5530"), cream: ramp("#e3c79a"), white: ramp("#f1e9d6"), leg: ramp("#96602f"),
  antler: ramp("#d2bc8e"), hoof: "#2c1e18", nose: "#241712", eye: "#1e120c", glint: "#f6efe0", inner: "#c9877a",
};

/** The head, muzzle and ears, seen from the side, with the skull at (x, y). `tilt` lowers the muzzle. */
function deerHead(s: Sculpt, x: number, y: number, tilt: number, ear: "up" | "out" | "back", lead: boolean, blink: boolean) {
  const g = 40;
  // the far ear and antler stand behind the skull
  if (ear === "back") s.limb(x - 1, y - 1, x - 5, y - 2, 0.9, 0.4, D.coat, { bias: -1 });
  else s.limb(x, y - 2, x + 1, y - (ear === "up" ? 6 : 5), 1, 0.4, D.coat, { bias: -1 });
  if (lead) antler(s, x + 4, y - 3, -1);
  s.ball(x, y, 2.6, 2.4, D.coat, { group: g });
  s.limb(x + 1, y + 0.5 + tilt * 0.3, x + 4.5, y + 1.4 + tilt, 1.7, 1.05, D.coat, { group: g });
  // pale muzzle band, black nose
  const nx = Math.round(x + 4.5), ny = Math.round(y + 1.4 + tilt);
  s.mark(nx - 1, ny, D.cream); s.mark(nx - 1, ny + 1, D.cream); s.mark(nx - 2, ny + 1, D.cream); s.mark(nx - 3, ny + 1, D.cream);
  s.px(nx + 1, ny, D.nose); s.px(nx + 1, ny - 1, D.nose);
  const ex = Math.round(x + 1), ey = Math.round(y - 0.4);
  s.mark(ex, ey - 1, D.cream); s.mark(ex + 1, ey, D.cream);
  if (blink) s.tint(ex, ey, -2); else { s.px(ex, ey, D.eye); s.px(ex - 1, ey, D.eye); s.px(ex - 1, ey - 1, D.glint); }
  // the near ear, its hollow showing
  if (ear === "back") { s.limb(x - 2, y, x - 5, y + 0.5, 1.1, 0.4, D.coat); s.px(Math.round(x - 3), Math.round(y), D.inner); }
  else if (ear === "up") { s.limb(x - 1.6, y - 1.5, x - 3, y - 6, 1.3, 0.4, D.coat); s.px(Math.round(x - 2.4), Math.round(y - 3.6), D.inner); s.px(Math.round(x - 2), Math.round(y - 2.8), D.inner); }
  else { s.limb(x - 2, y - 1, x - 5.5, y - 3.4, 1.3, 0.4, D.coat); s.px(Math.round(x - 3.6), Math.round(y - 2.2), D.inner); }
  if (lead) antler(s, x, y - 2, 0);
}

/** One antler from its root (the bottom of the pattern): a beam leaning back with two tines, open enough to read. */
const RACK = ["t..t...", "a..a..t", ".a.a..a", "..aa.a.", "...aa..", "....a.."];
function antler(s: Sculpt, x: number, y: number, far: number) {
  const X = Math.round(x), Y = Math.round(y);
  RACK.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch !== ".") s.px(X + i - 4, Y + j - RACK.length + 1, ch === "t" ? D.antler[far ? 2 : 4] : D.antler[far ? 1 : 3]);
  }));
}

function deerSide(s: Sculpt, o: AnimalPose) {
  const f = o.frame;
  if (o.act === "dead") {
    // on its side, legs out stiff
    const stiff = (far: boolean) => {
      for (const x of far ? [-3, 6] : [-6, 3]) {
        const ex = x + (x < 0 ? -5 : 5), ey = far ? -12 : 0;
        s.limb(x, far ? -7 : -4, ex, ey, 1.3, 0.55, D.leg, { bias: far ? -1 : 0 });
        s.px(ex, ey, D.hoof);
      }
    };
    stiff(true);
    s.ball(-6, -5, 4.6, 3.8, D.coat, { group: 1 }); s.ball(0, -5, 6.5, 3.6, D.coat, { group: 1 }); s.ball(5, -5, 4, 3.6, D.coat, { group: 1 });
    for (let x = -5; x <= 5; x++) { s.mark(x, -2, D.cream); s.mark(x, -3, D.cream, -1); }
    s.ball(-10, -5, 2, 2.6, D.white);
    stiff(false);
    s.limb(6, -6, 12, -4, 2.3, 1.5, D.coat);
    s.ball(14, -3, 2.6, 2.2, D.coat, { group: 40 }); s.limb(15, -3, 18, -1.6, 1.6, 0.9, D.coat, { group: 40 });
    s.px(19, -2, D.nose); s.px(14, -4, D.eye); s.px(15, -3, D.eye);
    s.limb(12, -5, 11, -9, 1.1, 0.4, D.coat);
    if (o.lead) { s.line(14, -5, 16, -9, D.antler[3], true); s.line(16, -9, 19, -10, D.antler[3], true); s.line(15, -7, 18, -7, D.antler[2], true); }
    return;
  }
  const lying = o.act === "lie", run = o.act === "run", walk = o.act === "walk" || o.act === "crouch";
  const breath = (o.act === "stand" || lying) && f % (lying ? 8 : 16) >= (lying ? 4 : 10) ? 1 : 0;
  const ft = feet(run ? BOUND : walk ? WALK : null, f);
  // the body rides the gait, and at the bound its forehand and quarters pitch against each other
  const bob = walk ? (f % 4 === 1 ? -1 : 0) : 0;
  const pitch = run ? [1, 2, 1, -1, -2, -2, -1, 0][f] : 0;
  const by = (lying ? 6 : 0) + bob;
  const hip = { x: -6, y: -11 + by - (pitch < 0 ? 0 : pitch) }, sho = { x: 4, y: -11 + by + (pitch < 0 ? -pitch : 0) + Math.max(0, pitch) };
  const L = (i: number, far: boolean) => {
    const hind = i % 2 === 0, j = hind ? hip : sho;
    leg(s, hind, j.x + (far ? 2 : 0), j.y + 1, ft[i][0], ft[i][1], { mat: D.leg, far, thigh: hind ? 1.9 : 1.6, shin: 0.55, hoof: D.hoof, paw: false, group: far ? 2 : 6 });
  };
  if (!lying) { L(0, true); L(1, true); }
  // neck and head: where they are depends on what it is about
  const bite = [0, 0, 1, 1, 0, 0, 1, 0][f % 8];
  const head = o.act === "graze" || o.act === "sniff" || o.act === "eat" ? { x: 12, y: -5 + bite, tilt: 2.2, ear: (f % 8 === 5 ? "back" : "out") as "out" | "back" }
    : o.act === "alert" ? { x: 8, y: -22, tilt: 0.2, ear: "up" as const }
    : run ? { x: 10, y: -20 + Math.round(pitch / 2), tilt: 0.5, ear: "back" as const }
    : walk ? { x: 11, y: -18 + (f % 4 === 2 ? 1 : 0), tilt: 0.8, ear: "out" as const }
    : { x: 9, y: -20 + by, tilt: 0.6, ear: (f % 16 === 3 ? "back" : f % 16 > 11 ? "up" : "out") as "out" | "up" | "back" };
  const hx = head.x, hy = head.y;
  // tail: flagged white when it runs, a flick while it stands
  const flick = o.act === "stand" && (f === 6 || f === 8);
  if (run) { s.limb(-10, hip.y - 2, -12, hip.y - 7, 1.6, 0.9, D.white); }
  // quarters, barrel, chest: one mass
  s.ball(hip.x, hip.y - 0.5, 4.6, 4.4, D.coat, { group: 3 });
  s.ball(-1, (hip.y + sho.y) / 2 - 0.5, 6.5, 3.6 + breath * 0.45, D.coat, { group: 3 });
  s.ball(sho.x, sho.y - 1, 4.2, 4.4 + breath * 0.3, D.coat, { group: 3 });
  s.limb(sho.x + 1, sho.y - 3, hx - 1, hy + 1, 2.5, 1.8, D.coat, { group: hy > sho.y ? 4 : 3 });
  // dark saddle, cream belly and throat, the white rump
  for (let x = -8; x <= 6; x++) { const top = Math.round((hip.y + sho.y) / 2 - 4); s.mark(x, top, D.back); s.mark(x, top - 1, D.back); }
  for (let x = -4; x <= 4; x++) { const bot = Math.round((hip.y + sho.y) / 2 + 3); s.mark(x, bot, D.cream); s.mark(x, bot + 1, D.cream); }
  for (let k = 0; k < 5; k++) { const u = k / 5; s.mark(Math.round(sho.x + 4 + (hx - sho.x - 4) * u), Math.round(sho.y + (hy + 3 - sho.y) * u), D.cream, 0); }
  for (let y = -4; y <= 1; y++) for (let x = -11; x <= -9; x++) s.mark(x, Math.round(hip.y) + y, D.white);
  // a few spots along the flank
  for (const [dx, dy] of [[-6, -2], [-4, -3], [-2, -2]]) s.tint(dx, Math.round(sho.y) + dy, 1);
  if (!run) s.limb(-10, hip.y - 2.5, flick ? -13 : -11, flick ? hip.y - 4 : hip.y + 0.5, 1.3, 0.6, D.back);
  if (!lying) { L(2, false); L(3, false); }
  else {
    // folded under it: a fore knee forward, a hind leg along the belly
    s.limb(sho.x, -3, sho.x + 7, -1.5, 1.3, 0.6, D.leg, { group: 7 }); s.px(sho.x + 8, -1, D.hoof);
    s.limb(hip.x, -5, hip.x + 4, -1.5, 2.6, 0.7, D.coat, { group: 8 }); s.px(hip.x + 5, -1, D.hoof);
  }
  deerHead(s, hx, hy, head.tilt, head.ear, o.lead, lying && f === 6);
}

/** Head on, and from behind. */
function deerEnd(s: Sculpt, o: AnimalPose) {
  const back = o.view === "back", moving = o.act === "walk" || o.act === "run", f = o.frame;
  const lift = (k: number) => (moving ? Math.round(foot(f / 8 + k, 2, o.act === "run" ? 4 : 2.6, 0.55)[1]) : 0);
  const bob = moving && f % 4 === 1 ? -1 : 0, breath = !moving && f % 16 >= 10 ? 0.4 : 0;
  const hy = (o.act === "alert" ? -22 : -19) + bob;
  // the pair further off (seen between the near ones)
  for (const [x, k] of [[-2, 0.25], [2, 0.75]] as const) {
    s.limb(x, -9, x, -3 - lift(k), 0.9, 0.55, D.leg, { bias: -2 }); s.px(x, -3 - lift(k), D.hoof);
  }
  const near = () => {
    for (const [x, k] of [[-4, 0], [4, 0.5]] as const) {
      const u = lift(k);
      s.limb(x, -10 + bob, x, -5 - u * 0.6, 1.7, 0.8, D.coat, { group: 3 });
      s.limb(x, -5 - u * 0.6, x, -1 - u, 0.8, 0.55, D.leg, { group: 3 });
      s.px(x, -1 - u, D.hoof);
    }
  };
  const ears = () => {
    for (const m of [-1, 1]) {
      const up = o.act === "alert" || (f % 16 === 3 && m > 0);
      s.limb(m * 2.5, hy - 1, m * (up ? 5 : 7), hy - (up ? 5 : 3), 1.4, 0.4, D.coat);
      if (!back) s.px(m * (up ? 4 : 5), hy - (up ? 3 : 2), D.inner);
    }
  };
  const antlers = () => {
    if (!o.lead) return;
    for (const m of [-1, 1]) {
      const c = D.antler[m < 0 ? 3 : 2];
      s.line(m * 2, hy - 3, m * 4, hy - 6, c, true); s.line(m * 4, hy - 6, m * 7, hy - 7, c, true);
      s.line(m * 7, hy - 7, m * 7, hy - 9, c, true); s.line(m * 4, hy - 6, m * 4, hy - 9, c, true);
      s.px(m * 7, hy - 10, D.antler[4]); s.px(m * 4, hy - 10, D.antler[4]);
    }
  };
  if (back) {
    // head and neck first: the body stands in front of them
    antlers(); ears();
    s.ball(0, hy, 3, 2.8, D.coat, { group: 40 });
    s.limb(0, -13 + bob, 0, hy + 1, 2.6, 1.9, D.back, { group: 40 });
    near();
    s.ball(0, -11 + bob, 5.6, 4.8 + breath, D.coat, { group: 3 });
    for (let y = -14; y <= -7; y++) for (let x = -3; x <= 3; x++) if (Math.abs(x) <= 3 - Math.max(0, -12 - y)) s.mark(x, y + bob, D.white);
    for (let y = -17; y <= -15; y++) s.mark(0, y + bob, D.back);
    if (o.act === "run") s.limb(0, -13 + bob, 0, -19 + bob, 1.4, 0.9, D.white);
    else s.limb(0, -15 + bob, f === 6 ? 1 : 0, -10 + bob, 1.2, 0.7, D.back);
  } else {
    near();
    s.ball(0, -11 + bob, 5.4, 4.4 + breath, D.coat, { group: 3 });
    for (let y = -11; y <= -7; y++) for (let x = -2; x <= 2; x++) if (Math.abs(x) + Math.max(0, y + 9) <= 2) s.mark(x, y + bob, D.cream);
    antlers();
    s.limb(0, -12 + bob, 0, hy + 2, 2.7, 2.1, D.coat, { group: 41 });
    for (let y = hy + 5; y <= -12; y++) { s.mark(0, y + bob, D.cream); s.mark(-1, y + bob, D.cream, -1); }
    ears();
    s.ball(0, hy, 3.3, 3, D.coat, { group: 40 });
    s.limb(0, hy + 1, 0, hy + 4.5, 2, 1.3, D.coat, { group: 40 });
    for (let x = -1; x <= 1; x++) { s.mark(x, hy + 4, D.cream); s.mark(x, hy + 5, D.cream); }
    s.px(-1, hy + 4, D.nose); s.px(0, hy + 4, D.nose); s.px(1, hy + 4, D.nose); s.px(0, hy + 5, D.nose);
    for (const m of [-1, 1]) { s.px(m * 2, hy, D.eye); s.px(m * 2, hy + 1, D.eye); s.mark(m * 2, hy - 1, D.cream); }
    s.px(-2, hy, D.glint);
  }
}

// ---------------------------------------------------------------- wolves
const wolfTones = (coat: string, saddle: string, pale: string, legs: string) => ({ coat: ramp(coat), saddle: ramp(saddle), pale: ramp(pale), leg: ramp(legs) });
const W = wolfTones("#7d7b84", "#4c4a58", "#c4bfb6", "#726e76");
/** The pack's leader is darker. */
const WL = wolfTones("#625f6c", "#373543", "#a9a4a2", "#57535f");
const WF = { paw: "#35303a", nose: "#140f14", eye: "#ffc93c", pupil: "#3a2208", tongue: "#d0525c", tooth: "#f4efe4", inner: "#8a6468" };
type Coat = typeof W;

interface WolfHead { x: number; y: number; tilt: number; ears: "up" | "back"; mouth: number; shut: boolean }

/** The head from the side: a broad skull, a long muzzle, pricked ears and the cheek ruff. */
function wolfHead(s: Sculpt, c: Coat, h: WolfHead) {
  const { x, y, tilt, mouth } = h, g = 50;
  const ear = (dx: number, far: number) => {
    if (h.ears === "back") s.limb(x - 1 + dx, y - 1.5, x - 5 + dx, y - 2.5, 1.2, 0.35, c.saddle, { bias: far });
    else { s.limb(x - 1 + dx, y - 2, x - 1.5 + dx, y - 6, 1.6, 0.35, c.saddle, { bias: far }); if (!far) s.px(Math.round(x - 1.5 + dx), Math.round(y - 4), WF.inner); }
  };
  ear(3, -1);
  if (mouth) { s.limb(x + 1, y + 2.5, x + 5.5, y + 2 + tilt + mouth, 1.2, 0.7, c.pale, { bias: -1 }); for (let k = 2; k <= 5; k++) s.px(Math.round(x + k), Math.round(y + 2 + tilt * (k / 6)), WF.tongue); }
  s.ball(x, y, 3.3, 3, c.coat, { group: g });
  s.limb(x + 1, y + 0.6, x + 6.5, y + 1 + tilt, 1.9, 1.1, c.coat, { group: g });
  // pale cheek and lower muzzle
  for (let k = -2; k <= 6; k++) { const yy = Math.round(y + 1.6 + tilt * Math.max(0, k / 6.5)); s.mark(Math.round(x + k), yy, c.pale); if (k < 2) s.mark(Math.round(x + k), yy + 1, c.pale); }
  // cheek ruff, jagged
  s.limb(x - 1, y + 1, x - 3, y + 4, 1.4, 0.35, c.coat, { group: g }); s.limb(x + 0.5, y + 1.5, x, y + 4.5, 1.1, 0.35, c.pale, { group: g });
  const nx = Math.round(x + 7), ny = Math.round(y + 0.7 + tilt);
  s.px(nx, ny, WF.nose); s.px(nx, ny + 1, WF.nose); s.px(nx - 1, ny, WF.nose);
  if (mouth) s.px(nx - 1, ny + 2, WF.tooth);
  const ex = Math.round(x + 1), ey = Math.round(y - 0.6);
  s.mark(ex - 1, ey - 1, c.saddle); s.mark(ex, ey - 1, c.saddle); s.mark(ex + 1, ey - 1, c.saddle); s.mark(ex + 2, ey, c.saddle, -1);
  if (h.shut) { s.tint(ex, ey, -2); s.tint(ex + 1, ey, -2); }
  else { s.px(ex, ey, WF.eye, true, true); s.px(ex + 1, ey, WF.pupil); s.tint(ex - 1, ey, -2); }
  ear(0, 0);
}

/** The brush: a thick tail with a dark tip, along a few points. */
function brush(s: Sculpt, c: Coat, pts: [number, number][]) {
  const [a, b, d] = pts;
  s.limb(a[0], a[1], b[0], b[1], 1.5, 2.1, c.coat, { group: 9 });
  s.limb(b[0], b[1], d[0], d[1], 2.1, 0.6, c.coat, { group: 9 });
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) if (Math.abs(dx) + Math.abs(dy) < 4) s.mark(Math.round(d[0]) + dx, Math.round(d[1]) + dy, c.saddle, -1);
}

function wolfSide(s: Sculpt, o: AnimalPose) {
  const c = o.lead ? WL : W, f = o.frame;
  if (o.act === "dead") {
    const stiff = (far: boolean) => {
      for (const x of far ? [-3, 5] : [-5, 2]) {
        const ex = x + (x < 0 ? -4 : 4), ey = far ? -10 : 0;
        s.limb(x, far ? -6 : -3, ex, ey, 1.3, 0.7, c.leg, { bias: far ? -1 : 0 }); s.px(ex, ey, WF.paw); s.px(ex + 1, ey, WF.paw);
      }
    };
    stiff(true);
    brush(s, c, [[-8, -4], [-12, -2], [-16, -1]]);
    s.ball(-5, -4.5, 4, 3.2, c.coat, { group: 1 }); s.ball(0, -4.5, 5.5, 3, c.coat, { group: 1 }); s.ball(4, -4.5, 3.8, 3.4, c.coat, { group: 1 });
    for (let x = -5; x <= 4; x++) s.mark(x, -2, c.pale);
    for (let x = -7; x <= 5; x++) s.mark(x, -7, c.saddle);
    stiff(false);
    s.ball(8, -3.5, 3.2, 2.8, c.coat, { group: 50 }); s.limb(9, -3, 14, -1.5, 1.8, 1, c.coat, { group: 50 });
    s.px(15, -2, WF.nose); s.px(9, -4, WF.nose); s.px(10, -3, WF.nose); s.px(12, 0, WF.tongue);
    s.limb(7, -5, 5, -8, 1.3, 0.35, c.saddle);
    return;
  }
  if (o.act === "howl") {
    // sat on its haunches, nose to the sky
    const up = f > 0;
    brush(s, c, [[-6, -3], [-10, -1.5], [-13, -2 - (f % 4 === 2 ? 1 : 0)]]);
    s.limb(3, -10, 3, -1, 1.4, 0.8, c.leg, { bias: -1 }); s.px(4, -1, WF.paw);
    s.ball(-4, -5, 4.6, 4.2, c.coat, { group: 1 });
    s.limb(-3, -6, 2, -12, 4, 3.4, c.coat, { group: 1 });
    s.limb(-4, -3, 0, -1.5, 1.6, 0.9, c.coat, { group: 2 }); s.px(1, -1, WF.paw); s.px(0, -1, WF.paw);
    s.limb(1.5, -10, 1, -1, 1.7, 0.8, c.leg, { group: 3 }); s.px(1, -1, WF.paw); s.px(2, -1, WF.paw);
    for (let k = 0; k <= 6; k++) s.mark(Math.round(4 + k * 0.1), -15 + k, c.pale);
    for (let k = 0; k <= 6; k++) s.mark(3, -13 + k, c.pale);
    const hx = up ? 4 : 5, hy = up ? -19 : -17;
    s.limb(1, -12, hx, hy + 2, 3.2, 2.6, c.coat, { group: 1 });
    // the muzzle points up
    s.limb(hx - 1, hy - 1, hx - 3, hy - 4, 1.3, 0.35, c.saddle);
    s.ball(hx, hy, 3, 3, c.coat, { group: 50 });
    s.limb(hx + 0.5, hy - 1, hx + (up ? 3 : 4.5), hy - (up ? 6 : 4.5), 1.8, 0.9, c.coat, { group: 50 });
    if (up) { s.limb(hx + 2, hy, hx + 5, hy - 3.5, 1.1, 0.5, c.pale, { bias: -1 }); s.px(hx + 3, hy - 2, WF.tongue); s.px(hx + 4, hy - 3, WF.tongue); }
    s.px(hx + (up ? 3 : 5), hy - (up ? 7 : 5), WF.nose); s.px(hx + (up ? 4 : 5), hy - (up ? 6 : 4), WF.nose);
    s.tint(hx + 1, hy - 1, -2); s.tint(hx, hy - 1, -2);
    return;
  }
  const lying = o.act === "lie", run = o.act === "run" || o.act === "lunge", creep = o.act === "crouch";
  const walk = o.act === "walk" || creep;
  const breath = (o.act === "stand" || lying) && f % (lying ? 8 : 16) >= (lying ? 4 : 10) ? 1 : 0;
  if (lying) {
    // curled: haunch up, chin on its paws, the brush wrapped round in front
    s.ball(-5, -5, 5, 4.4 + breath * 0.4, c.coat, { group: 1 });
    s.ball(1, -4.5, 5.5, 3.8 + breath * 0.5, c.coat, { group: 1 });
    for (let x = -8; x <= 4; x++) { s.mark(x, -9, c.saddle); s.mark(x, -8, c.saddle); }
    s.limb(3, -2, 11, -1.5, 1.3, 0.8, c.leg); s.px(11, -1, WF.paw); s.px(12, -1, WF.paw);
    wolfHead(s, c, { x: 6, y: -5 - (f === 2 || f === 3 ? 1 : 0), tilt: 1, ears: f === 5 ? "back" : "up", mouth: 0, shut: f < 5 });
    brush(s, c, [[-9, -4], [-5, -1], [3, -1]]);
    return;
  }
  const ft = o.act === "lunge" ? ([[-4, 0], [5, 3], [-5, 1], [6, 4]] as [number, number][]) : feet(run ? BOUND : creep ? CREEP : walk ? WALK : null, f);
  const bob = walk ? (f % 4 === 1 ? -1 : 0) : 0;
  const pitch = o.act === "run" ? [1, 1, 0, -1, -1, -1, 0, 0][f] : 0;
  const low = creep ? 2 : 0;
  const hip = { x: -5, y: -9 + bob + low - pitch }, sho = { x: 3, y: -9 + bob + low + pitch };
  const L = (i: number, far: boolean) => {
    const hind = i % 2 === 0, j = hind ? hip : sho;
    leg(s, hind, j.x + (far ? 2 : 0), j.y + 1, ft[i][0] * 0.9, ft[i][1] * 0.8, { mat: c.leg, far, thigh: hind ? 2 : 1.7, shin: 0.7, hoof: WF.paw, paw: true, group: far ? 2 : 6 });
  };
  L(0, true); L(1, true);
  const wag = o.act === "stand" ? [0, 0, 1, 1, 0, 0, -1, -1, 0, 0, 1, 1, 0, 0, 0, 0][f] : 0;
  const sway = walk ? [0, 0, 1, 1, 0, 0, -1, -1][f] : 0;
  brush(s, c, run ? [[-8, hip.y - 1], [-13, hip.y - 2 + (f % 4 < 2 ? -1 : 0)], [-18, hip.y - 1 + (f % 4 < 2 ? 0 : 1)]]
    : creep ? [[-8, hip.y], [-12, -4], [-16, -3 + sway * 0.5]]
    : [[-8, hip.y - 1], [-11.5, hip.y + 2 + wag * 0.5], [-13 - sway, -2 + wag * 0.5]]);
  // head carried forward and low, up at rest
  const chew = [0, 1, 1, 0, 1, 0][f % 6];
  const h: WolfHead = o.act === "eat" ? { x: 9, y: -6 + chew, tilt: 1.8, ears: "back", mouth: chew, shut: false }
    : o.act === "sniff" ? { x: 9 + (f > 2 ? 1 : 0), y: -5 + (f & 1), tilt: 1.6, ears: "up", mouth: 0, shut: false }
    : o.act === "lunge" ? { x: 9, y: -12, tilt: 0, ears: "back", mouth: 2, shut: false }
    : run ? { x: 9, y: -12 + pitch, tilt: 0.3, ears: "back", mouth: f > 2 && f < 6 ? 1 : 0, shut: false }
    : creep ? { x: 10, y: -8 + bob, tilt: 0.8, ears: "back", mouth: 0, shut: false }
    : walk ? { x: 8, y: -13 + (f % 4 === 2 ? 1 : 0), tilt: 0.8, ears: "up", mouth: 0, shut: false }
    : { x: 7, y: -15, tilt: 0.5, ears: f % 16 === 4 ? "back" : "up", mouth: f % 16 >= 12 ? 1 : 0, shut: f === 8 };
  // deep chest, tucked waist, strong haunch
  s.ball(hip.x, hip.y - 0.5, 4, 3.8, c.coat, { group: 3 });
  s.limb(hip.x + 1, hip.y - 1, sho.x - 1, sho.y - 1, 3, 3.6 + breath * 0.4, c.coat, { group: 3 });
  s.ball(sho.x, sho.y - 0.5, 4.4, 4.5 + breath * 0.3, c.coat, { group: 3 });
  s.limb(sho.x + 1, sho.y - 2, h.x - 2, h.y + 1, 3.4, 2.5, c.coat, { group: 3 });
  // the dark saddle from nape to tail, the pale chest and belly, hackles
  for (let x = -8; x <= 5; x++) {
    const t = Math.round((x < -1 ? hip.y : sho.y) - 3.6);
    for (let k = -2; k <= 0; k++) s.mark(x, t + k + (x > 1 ? -1 : 0), c.saddle);
  }
  for (let x = -2; x <= 5; x++) s.mark(x, Math.round(sho.y + 3 - (x < 1 ? 1 : 0)), c.pale);
  for (let y = 0; y <= 3; y++) { s.mark(sho.x + 4, sho.y - 1 + y, c.pale); s.mark(sho.x + 3, sho.y + y, c.pale); }
  for (const x of creep || run ? [-1, 1, 3] : [2, 4]) s.px(x, Math.round(sho.y - 5.5), c.saddle[1]);
  L(2, false); L(3, false);
  wolfHead(s, c, h);
}

function wolfEnd(s: Sculpt, o: AnimalPose) {
  const c = o.lead ? WL : W, back = o.view === "back", moving = o.act === "walk" || o.act === "run", f = o.frame;
  const lift = (k: number) => (moving ? Math.round(foot(f / 8 + k, 2, o.act === "run" ? 3 : 2.4, 0.55)[1]) : 0);
  const bob = moving && f % 4 === 1 ? -1 : 0, breath = !moving && f % 16 >= 10 ? 0.4 : 0;
  for (const [x, k] of [[-2, 0.25], [2, 0.75]] as const) { s.limb(x, -8, x, -3 - lift(k), 1, 0.7, c.leg, { bias: -2 }); s.px(x, -3 - lift(k), WF.paw); }
  const near = () => {
    for (const [x, k] of [[-4, 0], [4, 0.5]] as const) {
      const u = lift(k);
      s.limb(x, -8 + bob, x, -1 - u, 1.7, 0.9, c.leg, { group: 6 });
      s.px(x - 1, -1 - u, WF.paw); s.px(x, -1 - u, WF.paw); s.px(x + 1, -1 - u, WF.paw);
    }
  };
  const hy = -13 + bob;
  const ears = () => {
    for (const m of [-1, 1]) {
      const flat = o.act === "run" || (f % 16 === 4 && m < 0);
      s.limb(m * 2.5, hy - 2, m * (flat ? 4.5 : 4), hy - (flat ? 4 : 7), 1.5, 0.2, c.saddle);
      if (!back && !flat) s.px(m * 3, hy - 4, WF.inner);
    }
  };
  if (back) {
    // from behind: tall pointed ears and a jagged ruff over narrow hips, the brush swung out so it reads as a tail
    for (const m of [-1, 1]) {
      const flat = o.act === "run";
      s.limb(m * 2, hy - 2, m * (flat ? 5 : 3.5), hy - (flat ? 5 : 7), 1.5, 0.2, c.saddle);
    }
    s.ball(0, hy - 0.5, 3, 2.6, c.coat, { group: 50 });
    for (const m of [-1, 1]) s.limb(m * 2, hy, m * 5, hy + 3, 1.2, 0.25, c.coat, { group: 50 });
    s.limb(0, hy - 1, 0, -10 + bob, 1.6, 2.6, c.saddle, { group: 50 });
    near();
    s.ball(0, -8 + bob, 4.4, 3.4 + breath, c.coat, { group: 3 });
    for (let y = -11; y <= -9; y++) s.mark(0, y + bob, c.saddle);
    const swing = moving ? (f < 4 ? 1 : -1) : f % 16 < 8 ? 0 : 1;
    brush(s, c, [[0, -9 + bob], [4 + swing, -7 + bob], [8 + swing, -2 - (moving ? 1 : 0)]]);
  } else {
    brush(s, c, [[3, -8], [6, -5], [7 + (!moving && f % 8 < 4 ? 1 : 0), -2]]);
    near();
    s.ball(0, -8 + bob, 5.4, 4.2 + breath, c.coat, { group: 3 });
    for (let y = -9; y <= -4; y++) for (let x = -3; x <= 3; x++) if (Math.abs(x) + Math.max(0, y + 6) <= 3) s.mark(x, y + bob, c.pale);
    ears();
    s.ball(0, hy, 4.2, 3.6, c.coat, { group: 50 });
    // the ruff stands out in points at the jaw
    for (const m of [-1, 1]) { s.limb(m * 3, hy + 1, m * 6, hy + 3, 1.3, 0.35, c.coat, { group: 50 }); s.limb(m * 2, hy + 2, m * 3.5, hy + 5, 1.2, 0.35, c.pale, { group: 50 }); }
    for (let y = hy - 3; y <= hy; y++) s.mark(0, y, c.saddle);
    s.limb(0, hy + 1, 0, hy + 4, 2, 1.4, c.pale, { group: 51 });
    s.mark(0, hy + 1, c.coat); s.mark(0, hy + 2, c.coat);
    s.px(-1, hy + 3, WF.nose); s.px(0, hy + 3, WF.nose); s.px(1, hy + 3, WF.nose); s.px(0, hy + 4, WF.nose);
    if (f % 16 >= 12 && !moving) s.px(0, hy + 5, WF.tongue);
    for (const m of [-1, 1]) {
      s.mark(m, hy - 1, c.saddle); s.mark(m * 2, hy - 2, c.saddle); s.mark(m * 3, hy - 2, c.saddle);
      s.px(m * 2, hy, WF.eye, true, f !== 8); s.px(m * 3, hy - 1, WF.pupil);
    }
  }
}

// ---------------------------------------------------------------- the cache and the draw call
const cache = new Map<string, Runs>();

function drawSheep(body: Sculpt, pose: AnimalPose) {
  const wool = ramp(pose.lead ? "#c6b79a" : "#e4dcc4"), dark = ramp("#51413a");
  const side = pose.view === "side", down = pose.act === "lie" || pose.act === "dead";
  const gait = pose.act === "walk" ? WALK : pose.act === "run" ? BOUND : null;
  const bob = gait ? pose.frame % 4 === 1 ? 1 : 0 : pose.frame < 4 ? 0 : 0.5;
  const centre = down ? -4 : -8 + bob, width = side ? 7 : 5;
  if (!down) feet(gait, pose.frame).forEach(([stride, lift], index) => {
    const hip = side ? (index % 2 ? 4 : -4) + (index < 2 ? 1 : -1) : index % 2 ? -2 : 2;
    const toe = Math.round(hip + (side ? stride * 0.52 : 0)), base = -1 - Math.round(lift * 0.6) - (!side && index < 2 ? 2 : 0);
    body.limb(hip, -6, toe, base, 1, 0.6, dark); body.px(toe, base, "#241d1b");
  });
  body.ball(0, centre, width, 5, wool, { group: 20 });
  for (let col = -width + 2; col <= width - 2; col += 3) {
    body.ball(col, centre - 3 + Math.abs(col) * 0.25, 2.5, 2.6, wool, { group: 20 });
    body.ball(col, centre + 2, 2.4, 2.3, wool, { group: 20 });
  }
  if (side || pose.view === "back") body.ball(side ? -7 : 0, centre + 1, 1.5, 2, wool);
  // curls: a light crest with its own hollow under it, in rows that do not line up
  for (let row = 0; row < 4; row++) for (let col = -width + 1 + (row & 1) * 2; col < width - 1; col += 4) {
    const y = Math.round(centre - 3 + row * 2);
    body.tint(col, y, 1); body.tint(col + 1, y, 1); body.tint(col + 1, y + 1, -1); body.tint(col + 2, y, -1);
  }
  // the daub of blue on the rump that says it is a Dale sheep
  const daub = ramp("#4c6e9e");
  if (side) for (const [col, row] of [[-5, -2], [-4, -2], [-3, -2], [-5, -1], [-4, -1], [-3, -1], [-4, 0]]) body.mark(col, Math.round(centre) + row, daub);
  else if (pose.view === "back") for (const [col, row] of [[-1, -3], [0, -3], [1, -3], [-1, -2], [0, -2], [1, -2], [0, -1]]) body.mark(col, Math.round(centre) + row, daub);
  if (pose.view === "back") return;
  const graze = pose.act === "graze", headX = side ? 7 : 0;
  const headY = graze ? -4 + (pose.frame % 4 === 1 ? 1 : 0) : down ? -5 : centre - (pose.act === "alert" ? 4 : 2);
  body.ball(headX, headY, 3, 3.3, dark);
  for (const sign of [-1, 1]) body.limb(headX + sign, headY - 1, headX + 4 * sign, headY - 2, 1, 0.65, dark);
  body.ball(headX - (side ? 1 : 0), headY - 3, 2.8, 1.5, wool);
  body.ball(headX + (side ? 2 : 0), headY + 2, 1.9, 1.2, ramp("#352826"));
  if (pose.act !== "dead") for (const offset of side ? [1] : [-2, 2]) body.px(headX + offset, Math.round(headY) - 1, "#140f0e");
}

/** The painted frame of a pose (height off the ground aside). Exported for the preview sheet. */
export function animalSprite(o: AnimalPose): Runs {
  const flip = o.view === "side" && o.flip;
  const key = `${o.species}|${o.act}|${o.view}|${+flip}|${o.frame}|${+o.lead}`;
  let r = cache.get(key);
  if (!r) {
    const s = new Sculpt(56, 46, 28, 40);
    s.flip = flip;
    if (o.species === "sheep") drawSheep(s, o);
    else if (o.species === "deer") (o.view === "side" ? deerSide : deerEnd)(s, o);
    else (o.view === "side" ? wolfSide : wolfEnd)(s, o);
    cache.set(key, (r = s.finish().runs()));
  }
  return r;
}

/** Feet at (x, y). */
export function drawAnimal(p: Pen, x: number, y: number, o: AnimalPose) {
  p.ox = x; p.oy = y - o.z;
  p.flip = false;
  drawRuns(p, animalSprite(o));
}
