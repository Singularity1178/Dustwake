// The skeletons. Dry bone the colour of old ivory, bare: a skull with two dark sockets that hold a faint cold glow,
// a ribcage of separate bones, a spine, a pelvis, and limbs with the joints showing. Nothing is worn or carried.
// Seen from the side (facing right, mirrored for left), from the front and from behind. A walk is eight frames; a
// swing is eight more (an arm cocked high over the skull, then brought down), and it is drawn over the walk, since a
// skeleton swings as it goes. Painted with art/sculpt.ts. Presentation only: the pose is read from the sim's state
// (sim/skeletons.ts).
import type { Pen } from "./util";
import type { Facing } from "./golem";
import type { Skeleton } from "./sim/skeletons";
import { SKELETON } from "./content/skeletons";
import { Sculpt, drawRuns, ramp, type Ramp, type Runs } from "./art/sculpt";

export interface SkeletonPose {
  view: "side" | "front" | "back";
  /** Facing left (side view only). */
  flip: boolean;
  /** Walking: `frame` is the step (0-7). Standing: `frame` is the breath (0-3). */
  moving: boolean;
  frame: number;
  /** How far through a swing, in eighths (0-7), or -1 when not swinging. */
  strike: number;
  /** Flashing from a blow. */
  hurt: boolean;
}

/** Frames of the walk and of the swing. */
export const WALK_FRAMES = 8, SWING_FRAMES = 8;

export function skeletonPose(s: Skeleton, facing: Facing, phase: number, moving: boolean, t: number): SkeletonPose {
  const upright = facing === "up" || facing === "down";
  const strike = s.swing >= 0 ? Math.min(SWING_FRAMES - 1, Math.floor((s.swing / SKELETON.swing) * SWING_FRAMES)) : -1;
  return {
    view: upright ? (facing === "up" ? "back" : "front") : "side",
    flip: facing === "left",
    moving,
    frame: moving ? Math.floor(phase * 2) % WALK_FRAMES : Math.floor((t + s.home.x * 0.07) * 1.6) % 4,
    strike,
    hurt: s.hurt > 0,
  };
}

const BONE = ramp("#d8cfb8"), BONE_HURT = ramp("#f3efe6"), JOINT = ramp("#a69d86"), CAVITY = ramp("#3d3548");
const DARK = "#14101a", EYE = "#8ff0d0";

/** Where the striking hand is through a swing: [progress 0-1, x, y]. The blow comes down half way through (SKELETON.windup / swing). */
const SIDE_HAND: [number, number, number][] = [[0, -1, -9], [0.2, -2, -18], [0.4, -3, -26], [0.5, 6.5, -13], [0.6, 7, -9], [0.8, 3, -8], [1, -1, -9]];
const FRONT_HAND: [number, number, number][] = [[0, 4.2, -9], [0.2, 4.4, -19], [0.4, 3.6, -27], [0.5, 2.6, -11], [0.6, 2.6, -7], [0.8, 3.8, -8], [1, 4.2, -9]];

function along(keys: [number, number, number][], p: number): [number, number] {
  for (let i = 1; i < keys.length; i++) {
    const [p0, x0, y0] = keys[i - 1], [p1, x1, y1] = keys[i];
    if (p <= p1) { const k = (p - p0) / (p1 - p0 || 1); return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]; }
  }
  const last = keys[keys.length - 1];
  return [last[1], last[2]];
}

/** A two-bone arm from the shoulder to the hand, bent at the elbow `bend` px off the straight line. */
function arm(s: Sculpt, sx: number, sy: number, hx: number, hy: number, bend: number, mat: Ramp, bias: number) {
  const dx = hx - sx, dy = hy - sy, len = Math.hypot(dx, dy) || 1;
  const ex = (sx + hx) / 2 - (dy / len) * bend, ey = (sy + hy) / 2 + (dx / len) * bend;
  s.limb(sx, sy, ex, ey, 0.75, 0.6, mat, { bias });
  s.limb(ex, ey, hx, hy, 0.6, 0.5, mat, { bias });
  s.ball(ex, ey, 0.9, 0.9, JOINT, { bias });
  s.ball(hx, hy + 0.4, 1, 1.1, mat, { bias });
}

/** A two-bone leg from the hip to the foot, the knee pushed `bend` px forward. */
function leg(s: Sculpt, hx: number, hy: number, fx: number, fy: number, bend: number, mat: Ramp, bias: number, toe: number) {
  const kx = (hx + fx) / 2 + bend, ky = (hy + fy) / 2;
  s.limb(hx, hy, kx, ky, 0.9, 0.75, mat, { bias });
  s.limb(kx, ky, fx, fy - 0.5, 0.7, 0.6, mat, { bias });
  s.ball(kx, ky, 1, 1, JOINT, { bias });
  if (toe) s.limb(fx, fy - 0.4, fx + toe, fy - 0.4, 0.65, 0.45, mat, { bias });
  else s.limb(fx - 1.2, fy - 0.4, fx + 1.2, fy - 0.4, 0.55, 0.55, mat, { bias });
}

function paintSide(s: Sculpt, o: SkeletonPose, mat: Ramp) {
  const ph = (o.frame / WALK_FRAMES) * Math.PI * 2;
  const by = o.moving && o.frame % 4 !== 0 ? -1 : 0;
  // legs: each foot swings fore and aft, and lifts on its way forward
  for (const far of [true, false]) {
    const a = ph + (far ? Math.PI : 0);
    const v = o.moving ? Math.sin(a) : far ? -0.25 : 0.25, lift = o.moving ? Math.max(0, Math.cos(a)) * 2.2 : 0;
    leg(s, 0, -9, Math.round(v * 3.8), -Math.round(lift), 1.4, mat, far ? -1 : 0, 2.4);
  }
  // the pelvis, and the spine up from it
  s.ball(0, -9.5, 2.5, 1.5, mat, { group: 1 });
  s.limb(-2, -17 + by, -1.6, -10.5, 0.8, 0.8, mat, { group: 2 });
  // the ribcage: a dark hollow, and ribs across it one bone each with the dark showing between
  s.ball(0.2, -13.4 + by, 2.7, 3.5, CAVITY, { group: 19 });
  for (let k = 0; k < 4; k++) s.limb(-2, -15.8 + by + k * 2, 2.6 - (k > 1 ? (k - 1) * 0.6 : 0), -15.2 + by + k * 2, 0.55, 0.5, mat, { group: 20 + k });
  s.limb(2.7, -16 + by, 2.4, -11.6 + by, 0.5, 0.5, mat, { group: 30 });
  // the far arm hangs and swings
  const sw = o.moving ? Math.sin(ph) : 0;
  arm(s, 0, -16.2 + by, -Math.round(sw * 3) - 0.5, -9 + by, 0.9, mat, -1);
  // the skull and jaw
  s.ball(1.4, -21 + by, 3.5, 3.3, mat, { group: 40 });
  s.ball(2.5, -18 + by, 2.2, 1.1, mat, { group: 41, bias: -1 });
  s.px(3, -22 + by, DARK); s.px(4, -22 + by, DARK); s.px(3, -21 + by, DARK); s.px(4, -21 + by, EYE, false, true);
  s.px(5, -20 + by, DARK, false);
  for (const x of [3, 5]) s.px(x, -17 + by, "#f0eada", false);
  // the near arm: down and swinging, or the blow
  if (o.strike >= 0) {
    const [hx, hy] = along(SIDE_HAND, (o.strike + 0.5) / SWING_FRAMES);
    arm(s, 0.5, -16.2 + by, hx, hy + by, 1.2, mat, 0);
  } else arm(s, 0.5, -16.2 + by, Math.round(sw * -3) + 0.5, -9 + by, -0.9, mat, 0);
  s.ball(0.3, -16.4 + by, 1.2, 1.1, JOINT, { group: 50 });
}

function paintFront(s: Sculpt, o: SkeletonPose, mat: Ramp, back: boolean) {
  const ph = (o.frame / WALK_FRAMES) * Math.PI * 2;
  const by = o.moving && o.frame % 4 !== 0 ? -1 : 0;
  // legs: seen end on, so the lifted foot is the whole of the gait
  for (const side of [-1, 1]) {
    const a = ph + (side < 0 ? Math.PI : 0), lift = o.moving ? Math.max(0, Math.sin(a)) * 2.4 : 0, reach = o.moving ? Math.cos(a) * 1.2 : 0;
    const x = side * 1.9, fy = -Math.round(lift);
    s.limb(x, -9, x + side * 0.2, -4.6 + fy * 0.5 - reach * 0.2, 0.9, 0.75, mat, { bias: side < 0 ? 0 : -1 });
    s.limb(x + side * 0.2, -4.6 + fy * 0.5, x, fy - 0.5, 0.75, 0.6, mat, { bias: side < 0 ? 0 : -1 });
    s.ball(x + side * 0.2, -4.6 + fy * 0.5, 1, 1, JOINT, { bias: side < 0 ? 0 : -1 });
    s.limb(x - 1.4, fy - 0.4, x + 1.4, fy - 0.4, 0.6, 0.6, mat, { bias: 0 });
  }
  s.ball(0, -9.5, 3.1, 1.5, mat, { group: 1 });
  // the ribcage: a dark hollow, the collarbones over it, and the ribs either side of the breastbone (or of the spine, seen from behind)
  s.ball(0, -13.4 + by, 3.5, 3.5, CAVITY, { group: 19 });
  s.limb(-3.8, -16.4 + by, 3.8, -16.4 + by, 0.55, 0.55, mat, { group: 3 });
  for (let k = 0; k < 4; k++) for (const side of [-1, 1]) s.limb(side * 0.6, -15 + by + k * 1.9, side * (3.3 - (k === 3 ? 1 : 0)), -14.4 + by + k * 1.9, 0.55, 0.5, mat, { group: 20 + k * 2 + (side > 0 ? 1 : 0) });
  s.limb(0, -17 + by, 0, -10.5, 0.7, 0.7, mat, { group: 40 });
  if (back) for (let k = 0; k < 4; k++) s.px(0, -15 + by + k * 1.8, JOINT[1], false);
  // the arms: the far one hangs, the near one hangs or strikes
  const sw = o.moving ? Math.sin(ph) : 0;
  arm(s, -3.8, -16 + by, -4.3, -9.2 + by + sw * 1.4, -0.7, mat, -1);
  // the skull and jaw
  s.ball(0, -21 + by, 3.7, 3.4, mat, { group: 60 });
  s.ball(0, -18 + by, 2.4, 1.1, mat, { group: 61, bias: -1 });
  if (back) {
    s.px(0, -23 + by, JOINT[1], false); s.px(0, -22 + by, JOINT[1], false);
  } else {
    for (const x of [-2, 1]) { s.px(x, -22 + by, DARK); s.px(x + 1, -22 + by, DARK); s.px(x, -21 + by, DARK); s.px(x + 1, -21 + by, EYE, false, true); }
    s.px(0, -20 + by, DARK, false);
    for (const x of [-1, 1]) s.px(x, -17 + by, "#f0eada", false);
  }
  if (o.strike >= 0) {
    const [hx, hy] = along(FRONT_HAND, (o.strike + 0.5) / SWING_FRAMES);
    arm(s, 3.8, -16 + by, hx, hy + by, 1.3, mat, 0);
  } else arm(s, 3.8, -16 + by, 4.3, -9.2 + by - sw * 1.4, 0.7, mat, 0);
}

const cache = new Map<string, Runs>();
/** The painted frame of a pose. */
export function skeletonSprite(o: SkeletonPose): Runs {
  const key = `${o.view}|${+o.flip}|${+o.moving}|${o.frame}|${o.strike}|${+o.hurt}`;
  let r = cache.get(key);
  if (!r) {
    const s = new Sculpt(40, 40, 20, 33);
    s.flip = o.flip && o.view === "side";
    const mat = o.hurt ? BONE_HURT : BONE;
    if (o.view === "side") paintSide(s, o, mat); else paintFront(s, o, mat, o.view === "back");
    cache.set(key, (r = s.finish().runs()));
  }
  return r;
}

/** Feet at (x, y). */
export function drawSkeleton(p: Pen, x: number, y: number, o: SkeletonPose) {
  p.ox = x; p.oy = y;
  p.flip = false;
  drawRuns(p, skeletonSprite(o));
}
