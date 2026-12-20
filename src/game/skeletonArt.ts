// The skeletons. Dry bone the colour of old ivory, bare: a skull with two empty black sockets, a ribcage with the
// dark of its hollow showing between the ribs, a spine, a pelvis, and limbs with the joints showing. Nothing is worn
// or carried, and nothing about them glows.
//
// They are built like the people they were (folkArt.ts): the same height, a skull the size of a townsperson's head,
// shoulders as wide, the hips and the hands on the same rows. Only the flesh is gone.
//
// Seen from the side (facing right, mirrored for left), from the front and from behind. Nothing here moves as the
// living do:
//
//   standing   slumped, the skull hung forward. Now and then the skull lolls over, it teeters, and the jaw falls slack.
//   shambling  one leg takes a lurching step and the body falls onto it; the other is hauled up after it, its toes
//              trailing. The arms hang dead and swing late. The feet are geared to the ground (SKELETON.stride), so
//              a planted foot stays where it was put.
//   reaching   with something in its sights the arms come up and grope out ahead of it.
//   attacking  it rears back, both arms flung wide and behind it and the jaw gaping, then throws its whole weight
//              forward: the arms close on the quarry and the skull is thrust out after them. It hangs there bent
//              over before it drags itself upright. This is drawn over the legs, since a skeleton never stops
//              coming to strike; the lunge is in the body, not in the ground it covers.
//
// A pose is first a body (`bodyOf`: how far the hips have sunk, the back is pitched, where each foot and hand is), in
// the body's own terms; each view then paints that body as it is seen from there. Painted with art/sculpt.ts.
// Presentation only: the pose is read from the sim's state (sim/skeletons.ts).
import type { Pen } from "./util";
import type { Facing } from "./golem";
import type { Skeleton } from "./sim/skeletons";
import { SKELETON } from "./content/skeletons";
import { Sculpt, drawRuns, ramp, type Ramp, type Runs } from "./art/sculpt";

export interface SkeletonPose {
  view: "side" | "front" | "back";
  /** Facing left (side view only). */
  flip: boolean;
  /** Shambling: `frame` is the step (0 .. WALK_FRAMES - 1). Standing: `frame` is the sway (0 .. STAND_FRAMES - 1). */
  moving: boolean;
  frame: number;
  /** How far its arms are out after a quarry: 0 hanging dead, REACH right out. */
  reach: number;
  /** Which frame of the attack (0 .. SWING_FRAMES - 1), or -1 when not attacking. The blow lands on WIND_FRAMES. */
  strike: number;
  /** Flashing from a blow. */
  hurt: boolean;
}

/**
 * Frames of the shamble (one a pixel of ground: SKELETON.stride), of the standing sway, of an attack up to the blow
 * and of the whole attack; and the steps the arms come up in.
 */
export const WALK_FRAMES = 14, STAND_FRAMES = 8, WIND_FRAMES = 5, SWING_FRAMES = 10, REACH = 2;
/** Standing frames a second. (The arms come up in SKELETON.raise seconds, and come down again in as long.) */
const STAND_RATE = 2.2, RAISE = SKELETON.raise;

/** Which frame of the shamble: `phase` counts strides (sim/skeletons.ts adds the ground covered over SKELETON.stride). */
export function walkFrame(phase: number): number {
  return Math.min(WALK_FRAMES - 1, Math.floor((phase - Math.floor(phase)) * WALK_FRAMES));
}

/** Which frame of the attack, `swing` seconds in (-1: none). The wind-up fills the time to the blow, the rest what is left. */
export function strikeFrame(swing: number): number {
  if (swing < 0) return -1;
  const { windup, swing: whole } = SKELETON;
  if (swing < windup) return Math.min(WIND_FRAMES - 1, Math.floor((swing / windup) * WIND_FRAMES));
  return Math.min(SWING_FRAMES - 1, WIND_FRAMES + Math.floor(((swing - windup) / (whole - windup)) * (SWING_FRAMES - WIND_FRAMES)));
}

export function skeletonPose(s: Skeleton, facing: Facing, phase: number, moving: boolean, t: number): SkeletonPose {
  const upright = facing === "up" || facing === "down";
  return {
    view: upright ? (facing === "up" ? "back" : "front") : "side",
    flip: facing === "left",
    moving,
    // (each stands to its own time, so a hall of them does not sway as one)
    frame: moving ? walkFrame(phase) : Math.floor((t + s.home.x * 0.07) * STAND_RATE) % STAND_FRAMES,
    // up: half way, then right out. Done reaching: the same steps backwards, right out, half way, then hanging dead.
    reach: s.state === "chase" ? (s.t < RAISE ? 1 : REACH) : s.lower > 0 ? 1 : 0,
    strike: strikeFrame(s.swing),
    hurt: s.hurt > 0,
  };
}

// ---------------------------------------------------------------- the body in a pose
/** A foot: px ahead of the hip, px off the ground, and whether it is being dragged (toes trailing). */
export interface Foot { ahead: number; lift: number; drag: boolean }
/** A hand, from its shoulder: px ahead, px below (above when negative), px out to its own side. */
interface Hand { ahead: number; down: number; out: number }
interface Body {
  /** The hips, sunk this far (px), and thrown this far ahead of the feet. */
  sink: number; surge: number;
  /** The shoulders, this far ahead of the hips: 1 is its usual stoop, less is reared back. */
  pitch: number;
  /** The hips, this far over towards the stepping leg's side. */
  sway: number;
  /** The skull: ahead of the shoulders, dropped, and lolled over towards the stepping leg's side. */
  crane: number; nod: number; tilt: number;
  /** The jaw hangs open. */
  jaw: boolean;
  /** The stepping leg and the dragged one (the near and the far, seen from the side). */
  feet: [Foot, Foot];
  /** The hands on those sides. */
  hands: [Hand, Hand];
}

// The shamble, a frame to a pixel of ground. The stepping foot is put down ahead and stays where it was put (a pixel
// back each frame) until it is well behind, then is brought through low: the knees hardly bend. The other is put down
// short, is left behind as the body falls onto the first, and is hauled up after it along the ground.
//                 0   1   2   3   4   5   6   7   8   9  10  11  12  13
const STEP_AHEAD = [3, 2, 1, 0, -1, -2, -3, -3, -2, 0, 2, 3, 4, 4];
const STEP_LIFT = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1];
const DRAG_AHEAD = [-4, -4, -4, -3, -2, 0, 1, 2, 1, 0, -1, -2, -3, -4];
const DRAGGED = [1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
/** The body falls onto the stepping foot and is thrown forward by it; the skull drops a beat after. */
const WALK_SINK = [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const WALK_PITCH = [2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
const WALK_NOD = [0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
/** The hips go over the foot that bears, and the skull lolls after them. */
const WALK_SWAY = [0, 1, 1, 1, 1, 1, 1, 0, -1, -1, -1, -1, -1, 0];
const WALK_TILT = [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, -1, -1, 0, 0];
/** The arms hang dead: they are left behind by the lurch, then swing through late. The far one is later still. */
const WALK_ARM = [-1, -1, 0, 1, 2, 2, 2, 1, 1, 0, 0, -1, -1, -1];

// Standing: slumped and all but still. The skull lolls over, it teeters forward and catches itself, the jaw falls slack.
const STAND_PITCH = [1, 1, 1, 1, 2, 2, 1, 1];
const STAND_NOD = [0, 0, 0, 0, 1, 1, 0, 0];
const STAND_TILT = [0, 0, 1, 1, 1, 0, 0, 0];
const STAND_JAW = [0, 0, 0, 0, 0, 1, 1, 0];

/** One frame of the attack: the hips, the back, the skull and the jaw, and where both hands are. */
interface Blow { sink: number; surge: number; pitch: number; crane: number; nod: number; jaw: boolean; hand: Hand }
const blow = (sink: number, surge: number, pitch: number, crane: number, nod: number, jaw: boolean, ahead: number, down: number, out: number): Blow =>
  ({ sink, surge, pitch, crane, nod, jaw, hand: { ahead, down, out } });
const ATTACK: Blow[] = [
  // it rears back: the arms are flung wide and behind it, the skull goes back and the jaw falls open
  blow(0, 0, 0, 1, 0, false, 3, 3, 0),
  blow(0, 0, -1, 0, 0, true, -2, 3, 2),
  blow(-1, -1, -1, 0, -1, true, -5, 0, 4),
  blow(-1, -1, -2, -1, -1, true, -7, -3, 5),
  blow(-1, -1, -2, -1, -1, true, -7, -4, 5),
  // the blow (WIND_FRAMES): its whole weight thrown forward, the arms closing on the quarry and the skull thrust out after them
  blow(1, 2, 3, 2, 0, true, 8, 0, -3),
  blow(1, 2, 3, 2, 0, false, 7, 3, -3),
  // it hangs there bent over, then drags itself upright
  blow(1, 1, 3, 1, 1, false, 6, 4, -2),
  blow(0, 1, 2, 1, 1, false, 5, 4, -2),
  blow(0, 0, 1, 1, 0, false, 5, 2, -2),
];

/** Where the feet are on a frame of the shamble: the stepping one and the dragged one. */
export function shambleFeet(f: number): [Foot, Foot] {
  return [{ ahead: STEP_AHEAD[f], lift: STEP_LIFT[f], drag: false }, { ahead: DRAG_AHEAD[f], lift: 0, drag: !!DRAGGED[f] }];
}

function bodyOf(o: SkeletonPose): Body {
  const f = o.frame, hang = (ahead: number): Hand => ({ ahead, down: 5, out: 0 });
  const B: Body = o.moving ? {
    sink: WALK_SINK[f], surge: 0, pitch: WALK_PITCH[f], sway: WALK_SWAY[f], crane: 1, nod: WALK_NOD[f], tilt: WALK_TILT[f], jaw: false,
    feet: shambleFeet(f),
    hands: [hang(WALK_ARM[f]), hang(Math.sign(WALK_ARM[(f + WALK_FRAMES - 2) % WALK_FRAMES]))],
  } : {
    sink: 0, surge: 0, pitch: STAND_PITCH[f], sway: 0, crane: 1, nod: STAND_NOD[f], tilt: STAND_TILT[f], jaw: !!STAND_JAW[f],
    feet: [{ ahead: 1, lift: 0, drag: false }, { ahead: -1, lift: 0, drag: false }],
    hands: [hang(STAND_NOD[f]), hang(0)],
  };
  if (o.strike >= 0) {
    const A = ATTACK[o.strike];
    B.sink += A.sink; B.surge = A.surge; B.pitch = A.pitch; B.crane = A.crane; B.nod = A.nod; B.jaw = A.jaw;
    // (the far hand a little behind the near, so both show)
    B.hands = [{ ...A.hand }, { ahead: A.hand.ahead - 1, down: A.hand.down - 1, out: A.hand.out }];
  } else if (o.reach > 0) {
    // groping out ahead: half way up, then right out, the hands dipping as the body falls
    const full = o.reach >= REACH, dip = B.nod;
    B.hands = full ? [{ ahead: 6, down: 1 + dip, out: -1 }, { ahead: 5, down: -1 + dip, out: -1 }] : [{ ahead: 4, down: 4, out: -1 }, { ahead: 3, down: 3, out: -1 }];
  }
  // a blow knocks it back
  if (o.hurt) { B.pitch -= 1; B.crane -= 1; }
  return B;
}

// ---------------------------------------------------------------- the paint
interface Mats { bone: Ramp; joint: Ramp }
const BONE: Mats = { bone: ramp("#d8cfb8"), joint: ramp("#a69d86") };
const BONE_HURT: Mats = { bone: ramp("#f3efe6"), joint: ramp("#d6cfc0") };
/** The dark inside the ribcage and the pelvis; the black of the sockets and the nose; the dark between the teeth. */
const HOLLOW = ramp("#3d3548"), SOCKET = "#120e16", GAP = "#2c2433";
/** Bone lengths (px): an arm from shoulder to wrist, a leg from hip to ankle. */
const ARM = 5, LEG = 4.5;
/** How much darker the limbs on the far side are (tones). */
const FAR = -2;

/**
 * A pattern of bone, its top left at (x0, y0): `#` bone, `o` a knuckle of darker bone, `:` the dark of a hollow.
 * Spaces only at the ends of a row. It is one rounded mass, lit as one; `lift` brightens the bone of it (tones).
 */
function stamp(s: Sculpt, x0: number, y0: number, rows: readonly string[], M: Mats, group: number, lift = 0) {
  s.loft(y0, rows.map((r) => [x0 + r.search(/\S/), x0 + r.trimEnd().length - 1] as const), HOLLOW, { group });
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) if (r[i] === "#") s.mark(x0 + i, y0 + j, M.bone, lift); else if (r[i] === "o") s.mark(x0 + i, y0 + j, M.joint, lift);
  });
}

/** Where a joint goes between two ends `len` apart at most: off the straight line to the side `bend` says, by as much as the limb is folded. */
function joint(x0: number, y0: number, x1: number, y1: number, len: number, bend: number): [number, number] {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, half = len / 2;
  const off = d < len ? Math.sqrt(half * half - (d * d) / 4) * bend : 0;
  return [(x0 + x1) / 2 - (dy / d) * off, (y0 + y1) / 2 + (dx / d) * off];
}

/**
 * The edge of something about to be painted in front of the rest: what is already painted within a pixel of its line
 * (`pts`, joined end to end) goes a tone darker. Bone over bone is the same colour, and would not read without it.
 */
function edge(s: Sculpt, pts: readonly (readonly [number, number])[], reach = 1.5) {
  const seen = new Set<number>();
  for (let k = 0; k < Math.max(1, pts.length - 1); k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[Math.min(k + 1, pts.length - 1)], dx = x1 - x0, dy = y1 - y0, len = dx * dx + dy * dy;
    for (let y = Math.floor(Math.min(y0, y1) - reach); y <= Math.ceil(Math.max(y0, y1) + reach); y++)
      for (let x = Math.floor(Math.min(x0, x1) - reach); x <= Math.ceil(Math.max(x0, x1) + reach); x++) {
        const t = len ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / len)) : 0;
        if (Math.hypot(x - (x0 + dx * t), y - (y0 + dy * t)) > reach) continue;
        const key = (y + 64) * 256 + x + 64;
        if (!seen.has(key)) { seen.add(key); s.tint(x, y, -1); }
      }
  }
}

/** Two bones end to end with a knuckle between: an arm, a leg. */
function bones(s: Sculpt, x0: number, y0: number, kx: number, ky: number, x1: number, y1: number, M: Mats, group: number, bias: number) {
  s.limb(x0, y0, kx, ky, 0.55, 0.5, M.bone, { group, bias });
  s.limb(kx, ky, x1, y1, 0.5, 0.45, M.bone, { group, bias });
  s.mark(Math.round(kx), Math.round(ky), M.joint);
}

/**
 * A hand on the end of a forearm that runs (dx, dy) to the wrist at (x, y): the wrist's knuckle, the palm on along
 * the forearm's line, and the fingers hooked over to the (hx, hy) side.
 */
function hand(s: Sculpt, x: number, y: number, dx: number, dy: number, hx: number, hy: number, M: Mats, group: number, bias: number) {
  const X = Math.round(x), Y = Math.round(y), d = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
  const ux = Math.round(dx / d), uy = Math.round(dy / d);
  s.mark(X, Y, M.joint);
  s.block(X + ux, Y + uy, 1, 1, M.bone, { group, bias });
  s.block(X + ux + hx, Y + uy + hy, 1, 1, M.bone, { group, bias });
}

// The skull is a townsperson's head with the flesh gone: nine wide and eight tall, the sockets where the eyes were.
const SKULL = [
  "  #####  ",
  " ####### ",
  "#########",
  "#########",
  "#########",
  " ####### ",
  " ####### ",
  "  #####  ",
];
/** From behind: the round of it, narrowing to the nape. */
const SKULL_BACK = [
  "  #####  ",
  " ####### ",
  "#########",
  "#########",
  "#########",
  " ####### ",
  "  #####  ",
  "   ###   ",
];
/** In profile, facing right: the brow and the cheek over a notch for the nose, the jaw under it. */
const SKULL_SIDE = [
  "  #####  ",
  " ####### ",
  "#########",
  "#########",
  "#########",
  " ####### ",
  "   ######",
];

/** The skull seen from the front, its crown's middle at (x, top). */
function skullFront(s: Sculpt, x: number, top: number, jaw: boolean, M: Mats, group: number) {
  stamp(s, x - 4, top, jaw ? [...SKULL.slice(0, 7), "  :::::  ", "  #####  "] : SKULL, M, group);
  for (const e of [-3, 2]) for (let j = 3; j < 5; j++) { s.px(x + e, top + j, SOCKET); s.px(x + e + 1, top + j, SOCKET); }
  s.px(x, top + 5, SOCKET);
  // the teeth: a row of them, dark between
  for (const e of [-2, 0, 2]) s.px(x + e, top + 6, GAP);
  if (jaw) for (let e = -2; e <= 2; e++) s.px(x + e, top + 7, SOCKET);
  // the brow catches the light; the jaw hangs in the skull's own shadow
  s.tint(x - 2, top + 1, 1); s.tint(x - 1, top + 1, 1);
  for (let e = -2; e <= 2; e++) s.tint(x + e, top + (jaw ? 8 : 7), -1);
}

/** The skull from behind. */
function skullBack(s: Sculpt, x: number, top: number, M: Mats, group: number) {
  stamp(s, x - 4, top, SKULL_BACK, M, group);
  s.tint(x - 2, top + 1, 1); s.tint(x - 1, top + 1, 1);
  // the seam down the back of it, and the nape in shadow
  s.tint(x, top + 2, -1); s.tint(x, top + 3, -1); s.tint(x + 1, top + 4, -1);
  for (let e = -1; e <= 1; e++) s.tint(x + e, top + 7, -1);
}

/** The skull in profile (facing right). */
function skullSide(s: Sculpt, x: number, top: number, jaw: boolean, M: Mats, group: number) {
  stamp(s, x - 4, top, jaw ? [...SKULL_SIDE, "    #    ", "    #### "] : [...SKULL_SIDE, "    #### "], M, group);
  for (let j = 3; j < 5; j++) { s.px(x + 2, top + j, SOCKET); s.px(x + 3, top + j, SOCKET); }
  s.px(x + 3, top + 6, GAP);
  s.tint(x - 2, top + 1, 1); s.tint(x - 1, top + 1, 1);
  for (let e = 0; e <= 3; e++) s.tint(x + e, top + (jaw ? 8 : 7), -1);
}

function paintSide(s: Sculpt, B: Body, M: Mats) {
  const hipX = B.surge, hipY = -7 + B.sink;
  // thrown right forward, the shoulders come down
  const cx = hipX + B.pitch, c = hipY - 6 + (B.pitch >= 3 ? 1 : 0);
  const kx = cx + B.crane, top = c - 8 + B.nod;
  const leg = (F: Foot, far: boolean) => {
    const g = far ? 2 : 30, bias = far ? FAR : 0;
    const ax = F.ahead, ay = -2 - F.lift - (F.drag ? 1 : 0);
    const [nx, ny] = joint(hipX, hipY + 1, ax, ay, LEG, -1);
    if (!far) edge(s, [[hipX, hipY + 1], [nx, ny], [ax, ay]], 1.2);
    bones(s, hipX, hipY + 1, nx, ny, ax, ay, M, g, bias);
    // the foot: flat to the ground, or hanging from the ankle with its toes trailing
    if (F.drag) s.limb(ax, ay + 0.5, ax - 1.4, ay + 2, 0.5, 0.45, M.bone, { group: g, bias });
    else s.limb(ax - 0.4, ay + 1, ax + 2, ay + 1, 0.5, 0.45, M.bone, { group: g, bias });
  };
  const arm = (H: Hand, far: boolean) => {
    const g = far ? 1 : 60, bias = far ? FAR : 0, sx = cx + (far ? 1 : 0), sy = c + 1;
    const hx = sx + H.ahead, hy = sy + H.down;
    const [ex, ey] = joint(sx, sy, hx, hy, ARM, 1);
    if (!far) edge(s, [[sx, sy], [ex, ey], [hx, hy], [hx + Math.sign(hx - ex), hy + Math.sign(hy - ey)]]);
    bones(s, sx, sy, ex, ey, hx, hy, M, g, bias);
    // the fingers hook forward off an arm that hangs or is raised, and down off one held out
    const level = Math.abs(hy - ey) < Math.abs(hx - ex) * 0.6;
    hand(s, hx, hy, hx - ex, hy - ey, level ? 0 : 1, level ? 1 : 0, M, g, bias);
  };
  arm(B.hands[1], true);
  leg(B.feet[1], true);
  // the pelvis, the spine up from it, and the ribcage: the dark of its hollow, the ribs across it
  s.ball(hipX - 0.5, hipY + 0.5, 2.4, 1.1, M.bone, { group: 10 });
  s.limb(hipX - 1, hipY, cx - 3, c + 5, 0.5, 0.5, M.joint, { group: 11 });
  s.limb(cx - 3, c, kx - 1, top + 6, 0.5, 0.5, M.joint, { group: 11 });
  stamp(s, cx - 3, c, [
    "o#####",
    "#:::::#",
    "#######",
    "#:::::#",
    "o####",
  ], M, 12, 1);
  leg(B.feet[0], false);
  skullSide(s, kx, top, B.jaw, M, 50);
  arm(B.hands[0], false);
}

function paintFront(s: Sculpt, B: Body, M: Mats, back: boolean) {
  // which side of the picture the stepping leg's side is on, and which way up it "ahead" goes
  const R = back ? 1 : -1, fore = back ? -1 : 1;
  // (thrown at the eye, the hips come down the picture)
  const hipX = B.sway * R, hipY = -7 + B.sink + (back ? 0 : Math.max(0, B.surge) >> 1);
  const lean = Math.max(-1, Math.min(1, B.pitch - 1));
  const cx = hipX, c = hipY - 6;
  const kx = cx + B.tilt * R;
  // coming at the eye the skull drops as it is thrust out; going away it sinks behind the shoulders
  const top = c - 8 + B.nod + (back ? Math.max(0, lean) : lean);
  const leg = (i: number) => {
    const F = B.feet[i], side = i === 0 ? R : -R, g = 2 + i;
    const off = F.ahead >= 2 ? 1 : F.ahead <= -2 ? -1 : 0;
    const jx = hipX + side * 2, jy = hipY + 1;
    const ax = (F.lift > 0 || F.drag ? hipX : 0) + side * 2, ay = -2 - F.lift + fore * off;
    const nx = (jx + ax) / 2 + side * (F.lift > 0 ? 0.6 : 0), ny = (jy + ay) / 2;
    bones(s, jx, jy, nx, ny, ax, ay, M, g, 0);
    s.block(ax + (side < 0 ? -1 : 0), ay + 1, 2, 1, M.bone, { group: g });
  };
  const arm = (i: number) => {
    const H = B.hands[i], side = i === 0 ? R : -R, g = 60 + i;
    const sx = cx + side * 5, sy = c + 1;
    // (a hand out ahead is lower in the picture coming at the eye and higher going away; one flung back is higher either way)
    const hx = sx + side * H.out, hy = sy + H.down + Math.round(Math.abs(H.ahead) * 0.35) * (H.ahead < 0 ? -1 : fore);
    const short = Math.hypot(hx - sx, hy - sy) < ARM - 1;
    const ex = (sx + hx) / 2 + (short ? side * 0.5 : 0), ey = (sy + hy) / 2;
    const out = !back && H.ahead >= 3;
    if (out || H.out < 0) edge(s, [[sx, sy], [ex, ey], [hx, hy], [hx, hy + 1]]);
    bones(s, sx, sy, ex, ey, hx, hy, M, g, 0);
    // held out at the eye a hand is seen end on, the whole fist of it; else the fingers hook in towards the body
    if (out) s.block(Math.round(hx) + (side < 0 ? 0 : -1), Math.round(hy), 2, 2, M.bone, { group: g });
    else hand(s, hx, hy, hx - ex, hy - ey, -side, 0, M, g, 0);
  };
  // hands out ahead are behind the body when it is seen from behind
  const hidden = (i: number) => back && B.hands[i].ahead >= 3;
  for (const i of [0, 1]) if (hidden(i)) arm(i);
  leg(1); leg(0);
  stamp(s, hipX - 3, hipY, ["#######", " o:#:o "], M, 10);
  s.limb(cx, c + 5, hipX, hipY, 0.5, 0.5, M.joint, { group: 11 });
  const sunk = back && lean > 0;
  const skull = () => { if (back) skullBack(s, kx, top, M, 50); else skullFront(s, kx, top, B.jaw, M, 50); };
  if (sunk) skull();
  if (back) stamp(s, cx - 4, c, [
    "o#######o",
    " :##o##: ",
    " ###o### ",
    " :::o::: ",
    "  ##o##  ",
  ], M, sunk ? 51 : 12);
  else stamp(s, cx - 4, c, [
    "o#######o",
    " :::#::: ",
    " ####### ",
    " :::#::: ",
    "  ##:##  ",
  ], M, 12);
  for (const i of [0, 1]) if (!hidden(i)) arm(i);
  if (!sunk) {
    // (what the skull hangs in front of is in its shadow)
    const low = top + (B.jaw && !back ? 8 : 7);
    if (low >= c) for (let y = c; y <= low + 1; y++) for (let x = kx - 4; x <= kx + 4; x++) s.tint(x, y, -1);
    skull();
  }
}

const cache = new Map<string, Runs>();
/** The painted frame of a pose. */
export function skeletonSprite(o: SkeletonPose): Runs {
  const flip = o.flip && o.view === "side";
  const key = `${o.view}|${+flip}|${+o.moving}|${o.frame}|${o.reach}|${o.strike}|${+o.hurt}`;
  let r = cache.get(key);
  if (!r) {
    const s = new Sculpt(44, 40, 22, 34);
    s.flip = flip;
    const B = bodyOf(o), M = o.hurt ? BONE_HURT : BONE;
    if (o.view === "side") paintSide(s, B, M); else paintFront(s, B, M, o.view === "back");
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
