// The goblins. As high as a townsperson's chest and most of that head: long ears that stand out sideways, a long nose, a
// wide mouth, amber eyes that catch the light at night. They stand bent at the knee, wear whatever was on somebody's
// washing line, and never look quite clean. What each does shows: a raider has a club with nails in it, a slinger a
// sling and a hood, a gatherer a basket on the back, and the boss is a head taller than any of them, with a cooking pot
// for a helmet.
//
// They are people and live by the townsfolk's own rules (sim/folk.ts), so this reads the same posture a townsperson has
// (FolkPose), and turns it into one of a goblin's (`goblinPose`); what they do when they mean harm is read from their
// `raid` (sim/goblins.ts). A pose is first a body (how far the knees are bent, where the head, feet and hands are), and
// each view paints that body as it is seen from there. Painted with art/sculpt.ts, and cached. Presentation only.
import type { Facing } from "./golem";
import { hash01 } from "./content/daycycle";
import { GOBLIN_FIGHTS } from "./content/goblins";
import { Sculpt, drawRuns, ramp, type Ramp } from "./art/sculpt";
import { archetypeOf, naturalHead, type FolkLook, type FolkPose } from "./sim/folk";
import type { Actor } from "./world/world";
import { makeSprite, type Sprite } from "./util";

/** What a goblin's body is doing. The fighting ones run through their frames once; the rest go round. */
export type GoblinAct = "stand" | "walk" | "run" | "sit" | "warm" | "lie" | "crouch" | "cower" | "reach" | "wave" | "club" | "sling" | "hurt";
/** Frames of each: a blow lands on CLUB_HIT, a stone leaves the sling on SLING_HIT. */
export const FRAMES: Record<GoblinAct, number> = { stand: 2, walk: 8, run: 8, sit: 2, warm: 2, lie: 2, crouch: 2, cower: 2, reach: 2, wave: 2, club: 8, sling: 10, hurt: 1 };
export const CLUB_HIT = 4, SLING_HIT = 7;

export interface GoblinPose {
  act: GoblinAct;
  frame: number;
  facing: Facing;
  /** Where the head looks, if not where the body faces. */
  head: Facing | null;
  /** What it fights with is in its hand (it is put down to eat, sleep or pick mushrooms). */
  armed: boolean;
  blink: boolean;
  /** What is still on it, for a body that has been gone through (corpseArt.ts). Absent: all of it. */
  worn?: { head: boolean; torso: boolean; armR: boolean };
}

const SKIN = ["#8c9c4a", "#7a8e46", "#9c9a48", "#6e8450", "#a88c4c", "#8a7c44"];
const RAGS = ["#7a5a3c", "#6a6448", "#5e5662", "#84603a", "#6e4a42", "#59664c"];
const EYE = "#ffc83c", MOUTH = "#33201c", FANG = "#ece2c0", WOOD = "#7c5633", NAIL = "#b4bec8", CORD = "#c8b48a", STONE = "#a7a2ae";
const POT = ramp("#5c6470"), HOOD = ramp("#5a4a3a"), WICKER = ramp("#a5824c"), HIDE = ramp("#7c6248"), LINEN = ramp("#8d8468");

// ---------------------------------------------------------------- the body in a pose
/** From the shoulder: px ahead, px below, px out to its own side. */
type Hand = readonly [ahead: number, down: number, out: number];
/** From the hip: px ahead, px off the ground. */
type Foot = readonly [ahead: number, lift: number];
interface Body {
  /** Knees bent this much more than usual (px), and the shoulders this far ahead of the hips. */
  sink: number; lean: number;
  /** The head from where it usually is: ahead, down. */
  head: readonly [number, number];
  /** The near one (the arm it fights with) and the far one. */
  hands: readonly [Hand, Hand];
  feet: readonly [Foot, Foot];
  /** The angle of the club from the hand (radians; 0 straight ahead, down is positive). */
  club: number;
  /** Where the loaded sling hangs from the hand, or null (loosed). */
  sling: readonly [number, number] | null;
}
const HANG: Hand = [0, 5, 1], FEET: Body["feet"] = [[1, 0], [-1, 0]];
const body = (o: Partial<Body> = {}): Body => ({ sink: 0, lean: 1, head: [0, 0], hands: [HANG, HANG], feet: FEET, club: 0.9, sling: [1, 4], ...o });

const STEP = [3, 2, 0, -2, -3, -1, 1, 3], LIFT = [0, 0, 0, 0, 1, 2, 2, 1];
const gait = (f: number, reach: number, high: number): Body["feet"] => [f, f + 4].map((k) => [Math.round(STEP[k % 8] * reach), Math.round(LIFT[k % 8] * high)] as const) as unknown as Body["feet"];

const CLUB: Body[] = [
  // up and back over the shoulder, the whole of it leaning away: this is the warning
  body({ lean: 0, hands: [[-1, 0, 2], [2, 3, 1]], club: -1.2 }),
  body({ lean: -1, head: [-1, 0], hands: [[-3, -4, 2], [3, 3, 1]], club: -1.9, feet: [[2, 0], [-2, 0]] }),
  body({ lean: -1, head: [-1, 0], hands: [[-3, -6, 1], [3, 2, 1]], club: -2.3, feet: [[2, 0], [-2, 0]] }),
  body({ lean: -1, sink: -1, head: [-1, 0], hands: [[-3, -6, 1], [3, 2, 1]], club: -2.5, feet: [[2, 1], [-2, 0]] }),
  // down
  body({ lean: 3, sink: 1, head: [1, 1], hands: [[5, 1, 0], [-2, 3, 2]], club: 0.5, feet: [[4, 0], [-3, 0]] }),
  body({ lean: 3, sink: 2, head: [1, 2], hands: [[5, 4, 0], [-2, 3, 2]], club: 0.9, feet: [[4, 0], [-3, 0]] }),
  body({ lean: 2, sink: 1, head: [1, 1], hands: [[4, 4, 0], [-1, 4, 2]], club: 0.9, feet: [[3, 0], [-2, 0]] }),
  body({ lean: 1, hands: [[2, 5, 1], [0, 5, 1]], club: 0.7 }),
];
/** Round and round over its head, then let go. */
const WHIRL: readonly (readonly [number, number])[] = [[4, -3], [0, -5], [-5, -3], [0, 0]];
const SLING: Body[] = [
  ...[0, 1, 2, 3, 4, 5, 6].map((k) => body({ lean: 0, head: [0, 0], hands: [[-1, -6, 1], [4, 2, 0]], feet: [[2, 0], [-2, 0]], sling: WHIRL[k % 4] })),
  body({ lean: 2, head: [1, 0], hands: [[6, -2, 0], [-2, 3, 1]], feet: [[3, 0], [-3, 0]], sling: null }),
  body({ lean: 2, sink: 1, head: [1, 1], hands: [[5, 3, 0], [-1, 4, 1]], feet: [[3, 0], [-2, 0]], sling: null }),
  body({ lean: 1, hands: [[2, 5, 1], [0, 5, 1]], sling: null }),
];

function bodyOf(p: GoblinPose): Body {
  const f = p.frame, k = f & 1;
  switch (p.act) {
    case "walk": return body({ sink: f % 4 === 1 ? 1 : 0, feet: gait(f, 0.7, 0.6), hands: [[-Math.round(STEP[f % 8] * 0.6), 5, 1], [Math.round(STEP[f % 8] * 0.6), 5, 1]] });
    // bent low, the arms going like anything
    case "run": return body({ lean: 3, sink: f % 4 === 1 ? 1 : f % 4 === 3 ? -1 : 0, head: [1, 1], feet: gait(f, 1.35, 1.3), hands: [[-STEP[f % 8] + 1, 3, 1], [STEP[f % 8] + 1, 3, 1]], club: -0.6 });
    case "sit": return body({ sink: 3, lean: 1, head: [0, k], hands: [[3, 3, 0], [3, 3, 0]], feet: [[4, 0], [3, 0]] });
    case "warm": return body({ sink: 3, lean: 2, head: [0, 0], hands: [[5, 1 + k, -1], [5, 2 - k, -1]], feet: [[4, 0], [3, 0]] });
    case "crouch": return body({ sink: 2, lean: 3, head: [1, 1], hands: [[4, 4 + k, 0], [3, 5 - k, 0]], feet: [[2, 0], [-2, 0]] });
    case "cower": return body({ sink: 3, lean: 2, head: [0, 2], hands: [[1, -3, -2], [2, -3, -2]], feet: [[2, 0], [-1, 0]] });
    case "reach": return body({ lean: 2, head: [1, 0], hands: [[5, 1 - k, 0], [1, 5, 1]] });
    case "wave": return body({ hands: [[2, -5 - k, 2 - k], [0, 5, 1]] });
    case "hurt": return body({ lean: -2, sink: 1, head: [-1, -1], hands: [[-2, 1, 3], [2, 1, 3]], feet: [[3, 0], [-1, 0]] });
    case "club": return CLUB[f] ?? CLUB[0];
    case "sling": return SLING[f] ?? SLING[0];
    default: return body({ sink: k });
  }
}

// ---------------------------------------------------------------- the paint
interface Build { boss: boolean; hip: number; shoulder: number; crown: number; arm: number; girth: number; skin: Ramp; rag: Ramp; legs: Ramp; kind: string }
function buildOf(kind: string, l: FolkLook, p: GoblinPose): Build {
  const boss = kind === "goblin_boss", bare = p.worn && !p.worn.torso;
  return {
    boss, kind, hip: boss ? -6 : -5, shoulder: boss ? -12 : -9, crown: boss ? -17 : -13, arm: boss ? 1.35 : 0.95, girth: boss ? 1.4 : l.build === 2 ? 0.5 : 0,
    skin: ramp(SKIN[l.skin % SKIN.length]), rag: bare ? LINEN : ramp(RAGS[l.cloth % RAGS.length]), legs: ramp(RAGS[(l.trim + 2) % RAGS.length]),
  };
}

/** The club, from the hand at (x, y): a branch, thick at the far end, with somebody's nails in it. */
function club(s: Sculpt, x: number, y: number, angle: number, big: boolean) {
  const n = big ? 9 : 7, dx = Math.cos(angle), dy = Math.sin(angle), at = (k: number): [number, number] => [x + dx * k, y + dy * k];
  s.limb(...at(-1.5), ...at(n * 0.45), 0.55, 0.8, ramp(WOOD), { group: 90 });
  s.limb(...at(n * 0.45), ...at(n), big ? 1.3 : 1, big ? 2 : 1.6, ramp(WOOD), { group: 90 });
  for (const [k, o] of [[0.62, 1.6], [0.95, 1.8], [0.8, -1.8]] as const) { const [px, py] = at(n * k); s.px(Math.round(px - dy * o * (big ? 1.3 : 1)), Math.round(py + dx * o * (big ? 1.3 : 1)), NAIL); }
}
function sling(s: Sculpt, x: number, y: number, to: readonly [number, number] | null) {
  if (!to) { s.line(x, y, x + 1, y + 3, CORD); return; }
  s.line(x, y, x + to[0], y + to[1], CORD);
  s.ball(x + to[0], y + to[1], 0.9, 0.9, ramp(STONE), { group: 95 });
}

/** The head, its middle at (x, y), looking `view`. */
function head(s: Sculpt, b: Build, l: FolkLook, x: number, y: number, view: "side" | "front" | "back", p: GoblinPose) {
  const S = b.skin, G = { group: 60 }, big = b.boss ? 0.7 : 0, ear = 1 + (l.acc % 3) * 0.12, shut = p.blink || p.act === "lie";
  const hood = b.kind === "goblin_slinger" && (!p.worn || p.worn.head), pot = b.boss && (!p.worn || p.worn.head);
  const eye = (ex: number, ey: number) => { if (shut) s.px(ex, ey, S[0]); else s.px(ex, ey, EYE, true, true); };
  if (view === "side") {
    s.ball(x, y, 4.1 + big, 3.7 + big, S, G);
    s.limb(x + 1, y + 1.6, x + 3.2 + big, y + 2, 1.9, 1.3, S, G); // the jaw, pushed out
    s.limb(x + 3 + big, y - 0.2, x + 6.2 + big, y + 1.2, 1.1, 0.55, S, { group: 61, bias: 1 }); // the nose
    s.rect(x + 2, y - 2, 3, 1, S[0]); eye(x + 3, y - 1); s.px(x + 2, y - 1, "#2a1c14");
    s.rect(x + 1, y + 3, 4, 1, MOUTH); s.px(x + 4, y + 2, FANG);
    if (hood) { s.loft(y - 5, [[x - 3, x + 1], [x - 4, x + 3], [x - 5, x + 3], [x - 5, x], [x - 5, x - 2], [x - 5, x - 3], [x - 5, x - 3], [x - 4, x - 2]], HOOD, { group: 64 }); }
    if (pot) { s.loft(y - 7, [[x - 3, x + 3], [x - 4, x + 4], [x - 5, x + 4], [x - 5, x + 4], [x - 6, x + 5]], POT, { group: 66 }); s.px(x - 7, y - 5, POT[1]); s.px(x - 7, y - 4, POT[0]); }
    // the ear, back and up, and its dark inside
    const ex = x - 1.5, ey = y - 0.4;
    s.limb(ex, ey, ex - 6.4 * ear, ey - 2.6 * ear, 1.55, 0.45, S, { group: 68 });
    s.line(ex - 1, ey, ex - 4, ey - 1.6, S[0]);
    if (l.acc === 1) s.px(ex - 4, ey - 0, "#d8b04a");
  } else {
    const back = view === "back";
    for (const m of [-1, 1]) {
      s.limb(m * 3.4 + x, y - 0.6, x + m * (9 + big) * ear, y - 3.2 * ear, 1.6, 0.45, S, { group: 58, bias: back ? -1 : 0 });
      if (!back) s.line(x + m * 5, y - 1, x + m * 7, y - 2, S[0]);
    }
    if (l.acc === 1 && !back) s.px(x - 7, y, "#d8b04a");
    s.ball(x, y, 4.5 + big, 3.6 + big, S, G);
    s.ball(x, y + 1.6, 3.6 + big, 2.4, S, G);
    if (!back) {
      for (const m of [-1, 1]) { s.px(x + m * 1, y - 2, S[0]); s.px(x + m * 2, y - 2, S[0]); s.px(x + m * 3, y - 2, S[1]); eye(x + m * 2, y - 1); s.px(x + m * 3, y - 1, "#2a1c14"); }
      s.limb(x, y - 0.4, x, y + 1.4, 0.7, 1.1, S, { group: 61, bias: 1 });
      s.rect(x - 2, y + 3, 5, 1, MOUTH); s.px(x - 2, y + 2, FANG); s.px(x + 2, y + 2, FANG);
    } else if (!hood && !pot) for (const dx of [-1, 0, 1]) s.px(x + dx, y - 4 - (dx ? 0 : 1), "#33291f");
    if (hood) {
      s.loft(y - 5, back ? [[x - 2, x + 2], [x - 4, x + 4], [x - 5, x + 5], [x - 5, x + 5], [x - 5, x + 5], [x - 5, x + 5], [x - 4, x + 4], [x - 4, x + 4], [x - 3, x + 3]] : [[x - 2, x + 2], [x - 4, x + 4], [x - 5, x + 5]], HOOD, { group: 64 });
      if (!back) for (const m of [-1, 1]) s.limb(x + m * 4.6, y - 2, x + m * 4.4, y + 3, 0.7, 0.6, HOOD, { group: 64 });
    }
    if (pot) { s.loft(y - 7, [[x - 3, x + 3], [x - 4, x + 4], [x - 5, x + 5], [x - 5, x + 5], [x - 6, x + 6]], POT, { group: 66 }); s.px(x + 7, y - 4, POT[1]); s.px(x + 8, y - 4, POT[0]); }
  }
}

/** A whole goblin, its feet at the origin. */
export function paintGoblin(s: Sculpt, kind: string, l: FolkLook, p: GoblinPose) {
  if (p.act === "lie" && !p.worn) return curled(s, buildOf(kind, l, p), l, p);
  const b = buildOf(kind, l, p), B = bodyOf(p), S = b.skin, side = p.facing === "left" || p.facing === "right", back = p.facing === "up";
  const look = p.head ?? p.facing, hipY = b.hip + B.sink, shY = b.shoulder + B.sink, headY = b.crown + B.sink + B.head[1];
  const how = GOBLIN_FIGHTS[kind]?.how ?? "none", armed = p.armed && (!p.worn || p.worn.armR);
  const weapon = (x: number, y: number, m: number) => {
    if (!armed) return;
    if (how === "club") club(s, x, y, m > 0 ? B.club : Math.PI - B.club, b.boss); else if (how === "sling") sling(s, x, y, B.sling ? [B.sling[0] * m, B.sling[1]] : null);
  };
  const basket = kind === "goblin_gatherer", cloak = b.boss && (!p.worn || p.worn.torso);
  if (side) {
    s.flip = p.facing === "left";
    const hx = 0, sx = B.lean;
    const leg = ([ahead, lift]: Foot, far: boolean) => {
      const bias = far ? -1 : 0, fx = hx + ahead, fy = -1 - lift, kx = (hx + fx) / 2 + 1.2, ky = (hipY + fy) / 2;
      s.limb(hx, hipY, kx, ky, 1.3 + b.arm * 0.2, 1, b.legs, { group: far ? 10 : 30, bias });
      s.limb(kx, ky, fx, fy, 0.9, 0.8, S, { group: far ? 11 : 31, bias });
      s.limb(fx, fy + 0.3, fx + 2, fy + 0.3, 0.8, 0.5, S, { group: far ? 11 : 31, bias });
    };
    const arm = ([ahead, down]: Hand, far: boolean) => {
      const x0 = sx + (far ? 0.6 : -0.4), y0 = shY + 1, x1 = sx + ahead, y1 = shY + down, bias = far ? -1 : 0;
      s.limb(x0, y0, (x0 + x1) / 2 - 0.8, (y0 + y1) / 2 + 0.6, b.arm, b.arm * 0.8, S, { group: far ? 12 : 80, bias });
      s.limb((x0 + x1) / 2 - 0.8, (y0 + y1) / 2 + 0.6, x1, y1, b.arm * 0.8, b.arm, S, { group: far ? 12 : 80, bias });
      return [Math.round(x1), Math.round(y1)] as const;
    };
    arm(B.hands[1], true);
    leg(B.feet[1], true); leg(B.feet[0], false);
    s.limb(hx, hipY - 0.5, sx, shY + 1.4, 2.5 + b.girth, 2.3 + b.girth, b.rag, { group: 40 });
    for (const dx of [-2, 0, 2]) s.px(hx + dx, hipY + 2, b.rag[1]); // the hem, in tatters
    s.line(hx - 2, hipY - 1, hx + 2, hipY - 1, "#3a281a");
    if (basket) { s.ball(sx - 4.4, shY + 2.6, 2.3, 3, WICKER, { group: 45 }); for (const dy of [1, 3]) s.line(sx - 6, shY + dy + 1, sx - 3, shY + dy + 1, WICKER[1]); s.px(sx - 4, shY - 1, "#c24a34"); s.px(sx - 5, shY - 1, "#c8a46a"); }
    if (cloak) s.limb(sx - 1.6, shY + 0.5, hx - 3.4, hipY + 2.4, 2, 2.3, HIDE, { group: 46 });
    if (kind === "goblin_slinger") { s.line(sx - 2, shY + 1, hx + 2, hipY - 1, "#4a3322"); s.ball(hx + 1, hipY + 0.4, 1.4, 1.3, ramp("#8a6a44"), { group: 47 }); }
    head(s, b, l, Math.round(sx + 1 + B.head[0]), headY, look === "up" ? "back" : look === "down" ? "front" : "side", p);
    const [ax, ay] = arm(B.hands[0], false);
    weapon(ax, ay, 1);
    s.px(ax, ay, S[3]); // the fist over the grip
  } else {
    const m = back ? 1 : -1; // its right hand is on our left when it faces us
    const depth = back ? -1 : 1;
    // seen end on, what is ahead of it is nearer: lower in the picture (or higher, from behind)
    const leg = ([ahead, lift]: Foot, o: number) => {
      const fx = o * 2.4, fy = -1 - lift + Math.round(ahead * 0.35 * depth);
      s.limb(o * 1.6, hipY, o * 2.8, (hipY + fy) / 2, 1.3 + b.arm * 0.2, 1, b.legs, { group: 20 + o });
      s.limb(o * 2.8, (hipY + fy) / 2, fx, fy, 0.9, 0.8, S, { group: 23 + o });
      s.limb(fx, fy + 0.2, fx + o * 1, fy + 0.2, 0.8, 0.7, S, { group: 23 + o });
    };
    const arm = ([ahead, down, out]: Hand, o: number, group: number) => {
      const x0 = o * (3 + b.girth), y0 = shY + 1, x1 = o * (3.4 + b.girth + out), y1 = shY + down + Math.round(ahead * 0.45 * depth);
      s.limb(x0, y0, (x0 + x1) / 2 + o * 0.9, (y0 + y1) / 2, b.arm, b.arm * 0.8, S, { group });
      s.limb((x0 + x1) / 2 + o * 0.9, (y0 + y1) / 2, x1, y1, b.arm * 0.8, b.arm, S, { group });
      return [Math.round(x1), Math.round(y1)] as const;
    };
    const inFront = !back, hold = () => { const [ax, ay] = arm(B.hands[0], m, 80); weapon(ax, ay, m); s.px(ax, ay, S[3]); };
    if (!inFront) { arm(B.hands[1], -m, 12); hold(); }
    leg(B.feet[1], -m); leg(B.feet[0], m);
    if (cloak && !back) s.loft(shY, [[-5, 5], [-6, 6], [-6, 6], [-6, 6], [-6, 6], [-6, 6], [-5, 5]], HIDE, { group: 38, bias: -1 });
    const w = 3 + Math.round(b.girth);
    s.loft(shY, [[-w + 1, w - 1], [-w, w], [-w, w], ...Array.from({ length: hipY - shY - 1 }, () => [-w, w] as const), [-w - 0, w + 0], [-w, w]], b.rag, { group: 40 });
    for (const dx of [-w, -1, 2]) s.px(dx, hipY + 2, b.rag[1]);
    s.line(-w, hipY - 1, w, hipY - 1, "#3a281a");
    if (kind === "goblin_slinger") { s.line(-w, shY + 1, w, hipY - 1, "#4a3322"); s.ball(w - 0.4, hipY + 0.4, 1.4, 1.3, ramp("#8a6a44"), { group: 47 }); }
    if (b.boss && !back) for (const dx of [-3, -1, 1, 3]) s.px(dx, shY + 2 - (Math.abs(dx) > 1 ? 1 : 0), FANG); // teeth on a string
    if (cloak && back) s.loft(shY, [[-4, 4], [-5, 5], [-6, 6], [-6, 6], [-6, 6], [-6, 6], [-6, 6], [-5, 4]], HIDE, { group: 46 });
    if (basket) {
      if (back) { s.ball(0, shY + 3.4, 3.4, 3.2, WICKER, { group: 45 }); for (const dy of [2, 4]) s.line(-3, shY + dy, 3, shY + dy, WICKER[1]); s.px(-1, shY, "#c24a34"); s.px(1, shY, "#c8a46a"); }
      else for (const o of [-1, 1]) s.line(o * 2, shY, o * 2, hipY - 2, "#4a3322");
    }
    head(s, b, l, 0, headY + Math.round(B.lean * 0.4 * depth) + (back ? 0 : 0), look === "up" ? "back" : look === "down" ? "front" : "side", { ...p });
    if (inFront) { arm(B.hands[1], -m, 82); hold(); }
  }
}

/** Asleep: rolled up in the bedding, knees to chin, one ear over the face. It twitches. */
function curled(s: Sculpt, b: Build, l: FolkLook, p: GoblinPose) {
  const S = b.skin, up = p.frame & 1, big = b.boss ? 1.3 : 0;
  s.flip = l.skin % 2 === 1;
  s.ball(1.5, -4 - big * 0.4, 5.4 + big, 3.2 + big * 0.6 + up * 0.3, b.rag, { group: 10 });
  s.limb(5, -2.6, 0.5, -1.6, 1.4, 1, b.legs, { group: 12 });
  s.limb(0.5, -1.4, -1.5, -1.2, 0.9, 0.8, S, { group: 13 });
  s.ball(-4.4 - big, -4, 3.6 + big * 0.4, 3 + big * 0.4, S, { group: 20 });
  s.limb(-6.6 - big, -3, -8.8 - big, -2, 0.9, 0.5, S, { group: 21, bias: 1 });
  s.px(-6 - Math.round(big), -4, S[0]); s.px(-5 - Math.round(big), -4, S[0]);
  s.limb(-3 - big, -5.4, 2.6, -7 - big - up, 1.4, 0.45, S, { group: 24 });
  s.limb(-0.6, -3.4, -3, -1.6, 0.9, 0.9, S, { group: 26 });
}

/** The grid one is sculpted into, coordinates relative to the feet. */
export const GOBLIN_BOX: [w: number, h: number, ox: number, oy: number] = [48, 40, 24, 34];
const cache = new Map<string, Sprite>();
export function goblinSprite(kind: string, l: FolkLook, p: GoblinPose): Sprite {
  const key = `${kind}|${l.skin}${l.cloth}${l.trim}${l.build}${l.acc}|${p.act}${p.frame}|${p.facing}${p.head ?? ""}|${+p.armed}${+p.blink}`;
  let s = cache.get(key);
  if (!s) {
    if (cache.size > 900) cache.clear();
    const g = new Sculpt(...GOBLIN_BOX);
    paintGoblin(g, kind, l, p);
    const runs = g.finish().runs(), [w, h, ox, oy] = GOBLIN_BOX;
    cache.set(key, (s = makeSprite(w, h, ox, oy, 0, (pen) => { pen.ox = ox; pen.oy = oy; drawRuns(pen, runs); })));
  }
  return s;
}

// ---------------------------------------------------------------- reading the sim
/** A townsperson's posture as a goblin has it. Whatever is not here, it stands about. */
const ACT: Partial<Record<FolkPose, GoblinAct>> = {
  walk: "walk", sit: "sit", eat: "sit", sup: "sit", mend: "sit", book: "sit", warm: "warm", lie: "lie", crouch: "crouch", aim: "crouch", browse: "crouch", dig: "crouch",
  wave: "wave", stretch: "wave", raise: "wave", point: "reach", pay: "reach", feed: "reach", chat: "reach", stir: "reach",
};
/** Frames a second of the ones that go round. */
const RATE: Partial<Record<GoblinAct, number>> = { stand: 1.1, sit: 0.9, warm: 1.4, lie: 0.7, crouch: 2.2, cower: 7, reach: 2.6, wave: 3.4 };

/** Which frame of a blow: the wind-up fills the time to it, the rest what is left. */
export function blowFrame(act: "club" | "sling", swing: number, windup: number, whole: number): number {
  const hit = act === "club" ? CLUB_HIT : SLING_HIT, n = FRAMES[act];
  return swing < windup ? Math.min(hit - 1, Math.floor((swing / windup) * hit)) : Math.min(n - 1, hit + Math.floor(((swing - windup) / (whole - windup)) * (n - hit)));
}

/** The pose a goblin is drawn in this frame. */
export function goblinPose(a: Actor, t: number): GoblinPose {
  const L = a.life!, R = L.raid, kind = a.person!.archetype, fight = GOBLIN_FIGHTS[kind], off = hash01(a.id, 3) * 10;
  const fast = a.moving && Math.hypot(a.vx, a.vy) > archetypeOf(a).speed * 1.6;
  let act: GoblinAct = a.moving ? (fast ? "run" : "walk") : ACT[L.pose] ?? "stand", frame = 0;
  if (R && R.hurt > 0) act = "hurt";
  else if (R && R.swing >= 0 && fight && fight.how !== "none") { act = fight.how; frame = blowFrame(act, R.swing, fight.windup, fight.swing); }
  else if (R?.phase === "lie" && !a.moving) act = "cower";
  // (roused from sleep, they lie there until they are up)
  else if (R && !a.moving) act = R.phase === "wake" && L.pose === "lie" ? "lie" : "stand";
  if (act === "walk" || act === "run") frame = Math.floor(L.phase * (act === "run" ? 1.3 : 2)) % 8;
  else if (RATE[act]) frame = Math.floor(t * RATE[act]! + off) % FRAMES[act];
  return {
    act, frame, facing: a.facing, head: act === "lie" || act === "hurt" ? null : naturalHead(a.facing, L.head),
    armed: !!R || L.act === "hunt" || L.act === "post", blink: (t + off) % 3.4 < 0.12,
  };
}
