// The skeletons: bare bone, nothing worn and nothing carried. A skull with a loose jaw and a cold glint down in each
// socket, a spine, a ribcage you can see through, a pelvis and long thin limbs ending in bony fingers. From the side
// (facing right, mirrored for left) or from the front or behind. An eight-frame walk with the arms swinging against
// the legs, a slow sway when standing, and a swing that raises a hand over the skull and rakes it down (the legs
// keep walking while it plays: the sim never stops a skeleton to strike). Painted with art/sculpt.ts. Presentation
// only: the pose is read from the sim's state (sim/skeletons.ts).
import type { Pen } from "./util";
import { Sculpt, drawRuns, ramp, type Runs } from "./art/sculpt";
import { SKELETON } from "./content/skeletons";
import { hash01 } from "./content/daycycle";
import type { Actor } from "./world/world";

export interface SkeletonPose {
  view: "front" | "back" | "side";
  /** Facing left (side view only). */
  flip: boolean;
  /** Which frame of the walk (0..7); -1 standing. */
  frame: number;
  /** Standing: which of the two frames of the slow sway. */
  sway: 0 | 1;
  /** A swing in progress, in twelfths (0..11); -1 none. */
  swing: number;
}

/** Twelve steps to a swing. */
export const SWING_STEPS = 12;

export function skeletonPose(a: Actor, t: number): SkeletonPose {
  const S = a.skeleton!, f = a.facing;
  return {
    view: f === "up" ? "back" : f === "down" ? "front" : "side",
    flip: f === "left",
    frame: a.moving ? Math.floor(a.phase) % 8 : -1,
    sway: Math.floor((t + hash01(a.id, 9) * 9) * 1.1) % 2 ? 1 : 0,
    swing: S.swing >= 0 ? Math.min(SWING_STEPS - 1, Math.floor((S.swing / SKELETON.swingS) * SWING_STEPS)) : -1,
  };
}

const BONE = ramp("#d8d1b6"), DEEP = ramp("#403a4c");
const SOCKET = "#14101a", GLINT = "#86f0d8", TOOTH = "#ece6cf", GAP = "#231d2b";

type Hand = [number, number];

/** Where a swinging hand is, `k` (0..1) through the swing: up over the skull, then raked down and through, then back. */
function swingHand(k: number, rest: Hand, up: Hand, down: Hand): { hand: Hand; elbow: Hand } {
  const lerp = (a: Hand, b: Hand, u: number): Hand => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const ease = (u: number) => u * u * (3 - 2 * u);
  const hand = k < 0.4 ? lerp(rest, up, ease(k / 0.4)) : k < 0.62 ? lerp(up, down, ease((k - 0.4) / 0.22)) : lerp(down, rest, ease((k - 0.62) / 0.38));
  return { hand, elbow: [(hand[0] + rest[0]) / 2 + (up[0] > 0 ? 1 : -1) * 1.2, (hand[1] + rest[1]) / 2 - 1] };
}

/** A bony hand at (x, y): a knuckle and three short fingers hanging, or hooked when `claw`. */
function hand(s: Sculpt, x: number, y: number, bias: number, claw: boolean, dir = 0) {
  const r = bias < 0 ? 0.6 : 0.9;
  s.ball(x, y, r, r, BONE, { bias });
  const c = BONE[2 + (bias < 0 ? -1 : 1)];
  for (const dx of [-1, 0, 1]) s.px(Math.round(x) + dx + dir, Math.round(y) + (claw ? 1 : 2), c, true);
  if (!claw) for (const dx of [-1, 1]) s.px(Math.round(x) + dx + dir, Math.round(y) + 1, c, true);
}

/** The limb of a leg or arm: two thin bones meeting in a bright knuckle of a joint. */
function bones(s: Sculpt, a: Hand, b: Hand, c: Hand, r: number, bias: number) {
  s.limb(a[0], a[1], b[0], b[1], r, r * 0.85, BONE, { bias });
  s.limb(b[0], b[1], c[0], c[1], r * 0.85, r * 0.7, BONE, { bias });
  s.px(Math.round(b[0]), Math.round(b[1]), BONE[bias < 0 ? 3 : 4], false);
}

function skull(s: Sculpt, o: SkeletonPose, dx: number, dy: number) {
  const g = { group: 700 };
  if (o.view === "side") {
    // a cranium, a face with its eye socket, nose and teeth, and a jaw hanging a little forward
    s.loft(dy - 21, [[-2, 2], [-3, 3], [-3, 4], [-3, 4], [-3, 3], [-2, 3]].map(([x0, x1]) => [x0 + dx, x1 + dx] as const), BONE, g);
    s.loft(dy - 15, [[dx, dx + 3], [dx + 1, dx + 2]], BONE, { group: 701, bias: -1 });
    s.rect(dx + 1, dy - 19, 2, 2, SOCKET); s.px(dx + 2, dy - 18, GLINT, false, true);
    s.px(dx + 3, dy - 17, SOCKET);
    s.px(dx + 2, dy - 16, TOOTH); s.px(dx + 3, dy - 16, GAP);
    s.px(dx - 2, dy - 18, BONE[1], false); s.px(dx - 1, dy - 17, BONE[1], false);
    return;
  }
  s.ball(dx, dy - 18, 3.5, 3.4, BONE, g);
  if (o.view === "back") {
    s.px(dx - 1, dy - 20, BONE[4], false); s.px(dx + 1, dy - 17, BONE[1], false); s.px(dx, dy - 16, BONE[1], false);
    s.block(dx - 1, dy - 15, 3, 1, BONE, { group: 701, bias: -1 });
    return;
  }
  s.block(dx - 2, dy - 15, 5, 2, BONE, { group: 701, bias: -1 });
  s.rect(dx - 2, dy - 19, 2, 2, SOCKET); s.rect(dx + 1, dy - 19, 2, 2, SOCKET);
  s.px(dx - 2, dy - 18, GLINT, false, true); s.px(dx + 2, dy - 18, GLINT, false, true);
  s.px(dx, dy - 17, SOCKET);
  for (let x = -2; x <= 2; x++) s.px(dx + x, dy - 14, x % 2 ? GAP : TOOTH, true);
}

function paint(s: Sculpt, o: SkeletonPose) {
  const walking = o.frame >= 0, k = walking ? o.frame / 8 : 0;
  const swing = o.swing >= 0 ? o.swing / (SWING_STEPS - 1) : -1;
  const sw = Math.sin(k * Math.PI * 2), cw = Math.cos(k * Math.PI * 2);
  // a gait with a little bob: the body lowers as the legs pass
  const bob = walking ? (Math.abs(cw) > 0.7 ? 1 : 0) : 0, sway = walking ? 0 : o.sway;
  const top = bob - 2;

  if (o.view === "side") {
    // legs: far one first and darker, then the near one: thin bones, so there is air between them
    const leg = (ph: number, bias: number) => {
      const fx = Math.sin(ph) * 3.4, lift = walking ? Math.max(0, Math.cos(ph)) * 1.8 : 0, hip: Hand = [0, -6 + top];
      const knee: Hand = [fx * 0.45 + 0.9, -3.6 + top * 0.5 - lift * 0.6], ankle: Hand = [fx, -1.6 - lift];
      bones(s, hip, knee, ankle, 0.55, bias);
      s.rect(Math.round(ankle[0]), Math.round(ankle[1]), 3, 1, BONE[bias < 0 ? 1 : 2]);
    };
    s.flip = o.flip;
    // arms hang a little behind the ribs and swing against the legs, so the cage stays in view
    const farX = walking ? -sw * 2.4 - 1.2 : -1.6, nearX = walking ? sw * 2.4 - 1.2 : -1.6;
    bones(s, [-1, -13 + top], [farX * 0.5 - 0.6, -9.5 + top], [farX, -6.5 + top], 0.5, -1); hand(s, farX, -6 + top, -1, false);
    leg(k * Math.PI * 2 + Math.PI, -1);
    // pelvis, then the cage: dark between the bars, so it reads as ribs; the spine behind, the breastbone in front
    s.loft(-7 + top, [[-2, 2], [-2, 1]], BONE, { bias: -1 });
    s.loft(-14 + top, [[-2, 2], [-3, 3], [-3, 3], [-3, 3], [-3, 3], [-2, 2], [-2, 2]], DEEP, { group: 800 });
    for (const [y, x0, x1] of [[-14, -2, 2], [-12, -3, 3], [-10, -3, 3], [-8, -2, 2]] as const) s.rect(x0, y + top, x1 - x0 + 1, 1, y === -8 ? BONE[2] : BONE[3], false);
    for (let y = -14; y <= -8; y++) s.px(-3, y + top, BONE[2], false);
    for (let y = -14; y <= -10; y++) s.px(3, y + top, BONE[4], false);
    s.px(-2, -12 + top, BONE[4], false); s.px(-2, -10 + top, BONE[4], false);
    leg(k * Math.PI * 2, 0);
    // neck, then the skull
    s.rect(-1, -15 + top, 2, 1, BONE[2]);
    skull(s, o, sway, top);
    // near arm last: swinging, or wound back behind the head and raked down and forward
    const rest: Hand = [nearX, -6.5 + top + (walking ? cw * 0.5 : 0)];
    if (swing >= 0) {
      const { hand: h, elbow } = swingHand(swing, [-1.4, -6.5 + top], [-5, -21], [6.5, -9]);
      bones(s, [-1, -13 + top], [elbow[0], elbow[1] + top], [h[0], h[1] + top], 0.55, 0);
      hand(s, h[0], h[1] + top, 0, true, swing > 0.4 ? 1 : 0);
    } else {
      bones(s, [-1, -13 + top], [rest[0] * 0.5 - 0.6, -9.5 + top], [rest[0], rest[1] - 0.5], 0.55, 0);
      hand(s, rest[0], rest[1] + 0.5, 0, false);
    }
    s.flip = false;
    return;
  }

  // front and behind: legs lift in turn, the arms swing against them
  const back = o.view === "back";
  const hipL: Hand = [-2, -7 + top], hipR: Hand = [2, -7 + top];
  const leg = (hip: Hand, ph: number, bias: number) => {
    const lift = walking ? Math.max(0, Math.cos(ph)) * 1.8 : 0, fy = walking ? Math.sin(ph) * 0.9 : 0;
    const knee: Hand = [hip[0] * 1.15, -3.8 + top * 0.5 - lift * 0.5], ankle: Hand = [hip[0] * 1.1, -1.6 - lift + fy * 0];
    bones(s, hip, knee, ankle, 0.6, bias);
    s.block(Math.round(ankle[0]) - 1, Math.round(ankle[1]), 3, 1, BONE, { bias: bias - 1 });
  };
  leg(hipL, k * Math.PI * 2, 0);
  leg(hipR, k * Math.PI * 2 + Math.PI, 0);
  // pelvis
  s.loft(-8 + top, [[-3, 3], [-3, 3], [-2, 2]], BONE, { bias: -1 });
  if (!back) { s.px(0, -7 + top, SOCKET, false); }
  // spine and ribs
  if (back) {
    s.ball(0, -11.5 + top, 3.6, 3.6, BONE, { bias: -1 });
    s.limb(0, -14.5 + top, 0, -8 + top, 0.6, 0.6, BONE, { bias: 1 });
    for (const y of [-14, -12, -10]) { s.rect(-3, y + top, 7, 1, BONE[3], false); s.px(-2, y + 1 + top, BONE[1], false); s.px(2, y + 1 + top, BONE[1], false); }
    s.px(-2, -14 + top, BONE[4], false); s.px(2, -14 + top, BONE[4], false);
  } else {
    s.ball(0, -11.5 + top, 3.6, 3.6, DEEP, { group: 800 });
    s.limb(0, -14.5 + top, 0, -8 + top, 0.5, 0.5, BONE, { bias: -2 });
    for (const y of [-13.5, -11.5, -9.5]) {
      s.limb(-3.2, y + 0.8 + top, 3.2, y + 0.8 + top, 0.45, 0.45, BONE, { bias: y === -13.5 ? 1 : 0 });
    }
    s.limb(0, -14 + top, 0, -9 + top, 0.4, 0.4, BONE, { bias: 1 });
  }
  // collar bones and shoulders
  s.limb(-4.4, -14.2 + top, 4.4, -14.2 + top, 0.5, 0.5, BONE, { bias: 1 });
  skull(s, o, sway, top);

  const arm = (side: -1 | 1, rest: Hand, striking: boolean) => {
    const sh: Hand = [side * 4.4, -13.8 + top];
    if (striking) {
      const { hand: h, elbow } = swingHand(swing, rest, [side * 4.5, -23], [side * 1.5, -9]);
      bones(s, sh, [elbow[0], elbow[1] + top], [h[0], h[1] + top], 0.6, 0);
      hand(s, h[0], h[1] + top, 0, true);
    } else {
      bones(s, sh, [side * 5.4, -10 + top], [rest[0], rest[1] - 0.5], 0.6, 0);
      hand(s, rest[0], rest[1] + 0.5, 0, false);
    }
  };
  const swingL = walking ? -sw * 1.6 : 0, swingR = walking ? sw * 1.6 : 0;
  arm(-1, [-5.6, -6.5 + top + swingL], false);
  arm(1, [5.6, -6.5 + top + swingR], swing >= 0);
}

const cache = new Map<string, Runs>();
/** The painted frame of a pose. */
export function skeletonSprite(o: SkeletonPose): Runs {
  const key = `${o.view}|${+o.flip}|${o.frame}|${o.sway}|${o.swing}`;
  let r = cache.get(key);
  if (!r) {
    const s = new Sculpt(36, 36, 18, 31);
    paint(s, o);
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
