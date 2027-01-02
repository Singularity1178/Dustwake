import { Pen } from "./util";
import { WD } from "./art/palette";
import { slamArm, slamAt } from "./golemSlam";
import { SPRINT } from "./content/sprint";

// The player golem (the maintainer): bare carved stone around a core, one arm
// broken off until the iron arm is bolted on. Nothing here is clothing: what the
// golem wears comes from its gear (GolemPose.back, GolemPose.runes).

export type Facing = "down" | "up" | "left" | "right";
export interface GolemPose {
  facing: Facing;
  /**
   * The way the legs walk, when it is not the way the body faces (attacking one way while walking another). The legs
   * are drawn as a walk that way, under whatever the upper body is doing. Only used while moving; absent: `facing`.
   */
  stride?: Facing;
  /**
   * How far into the sprint, 0..1: 0 standing or walking (`moving`), 1 a full run with a leaning body, pumping arms
   * and a stride with a flight phase (content/sprint.ts). Between, the two are blended (view/sprintBlend.ts). Absent: 0.
   */
  run?: number;
  phase: number;
  moving: boolean;
  hasArm: boolean;
  dormant: number; // 0 standing .. 1 slumped
  eye: number; // 0..1
  core: number; // 0..1
  raise: number; // arm raise: 1 overhead, 0 rest, -1 thrust
  reach: number; // 0..1 near-arm reach
  t: number;
  /** The eye has been mended (golem.eye): it no longer gutters. */
  eyeFixed?: boolean;
  /** Gear worn on the back, by item id (Actor.gear.back): "basket" is drawn strapped on, from every facing. */
  back?: string;
  /**
   * Runes worn, one entry per rune slot in order (sim/gear.ts: runeMarks): a 3x3
   * sigil (`pat`, # = lit) glowing in its colour on the body, or null for an
   * empty slot. Absent: nothing drawn (the legacy poses).
   */
  runes?: ({ col: string; pat: readonly string[] } | null)[];
  /** A lit lantern in the right (stone) hand, the left (iron) one: held out from the body. Absent: neither. */
  lamps?: [right: boolean, left: boolean];
  /**
   * The two-arm ground slam, by how much of it has gone by (0..1): golemSlam.ts has the movement. Absent: the arms
   * follow raise / reach / punch.
   */
  pound?: number;
  /** Down at the floor, wiping it: how far round the wipe the hand is, radians. Absent: it is not. */
  scrub?: number;
  /** The body sunk (+) or risen (-) by this much, px: the sprint's launch and stop (view/sprintBlend.ts). */
  dip?: number;
  /**
   * A punch (the attack): `arm` 0 the sound stone arm, 1 the iron arm; `ext` how far out the fist is (negative drawn
   * back, 1 fully extended: punchExt); (dx, dy) the aim, a unit vector in screen space. The other arm guards, in
   * the very pose a fist rests in at ext 0, so the punch passes from arm to arm without either one moving. `ready` is how
   * far the arms are up in that guard (0 hanging at rest .. 1 raised; absent: raised), eased in and out by sim/punch.ts.
   */
  punch?: { arm: 0 | 1; ext: number; dx: number; dy: number; ready?: number };
}

// ---- gear on the back (GolemPose.back). The foraging basket, strapped on. Facing
// down it sits behind the body: its rim rises over the shoulders round the
// head and the straps cross the pauldrons. Facing up it covers the back below
// the head's crown. Sideways it hangs off the back behind the torso. Every
// part is offset by the body bob `by`, so it rides the limp and the slump.
const BK = { o: WD.o, rim: "#c8a466", hi: "#e0c286", body: "#a8844a", shade: "#86663a", weave: "#7a5a30", strap: "#3d2817", buckle: "#9aa4ae" };

/** Wicker texture: a diagonal over-under weave in the basket's own frame, so it moves with the basket. */
function weave(p: Layer, x: number, y: number, w: number, h: number) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (((i + j * 2) & 3) === 0) p.p(x + i, y + j, BK.weave);
}
/** Facing down: behind the whole body (drawn first); only the rim and upper weave show round the head. */
function basketFront(p: Layer, by: number) {
  p.o(-6, -22 + by, 12, 11, BK.body, BK.o);
  weave(p, -5, -21 + by, 10, 9);
  p.o(-7, -24 + by, 14, 3, BK.rim, BK.o);
  p.r(-6, -23 + by, 4, 1, BK.hi);
}
/** Facing down: the straps over the pauldrons and down the chest, with buckles. */
function strapsFront(p: Layer, by: number) {
  p.r(-6, -17 + by, 1, 8, BK.strap); p.r(5, -17 + by, 1, 8, BK.strap);
  p.p(-6, -12 + by, BK.buckle); p.p(5, -12 + by, BK.buckle);
}
/** Facing up: over the back and the inner pauldrons, below the head's crown (drawn after the head, before the near arm). */
function basketBack(p: Layer, by: number) {
  p.o(-6, -17 + by, 12, 11, BK.body, BK.o);
  weave(p, -5, -16 + by, 10, 9);
  p.r(3, -16 + by, 2, 9, BK.shade);
  p.o(-7, -19 + by, 14, 3, BK.rim, BK.o);
  p.r(-6, -18 + by, 4, 1, BK.hi);
  p.r(-5, -20 + by, 2, 1, BK.strap); p.r(3, -20 + by, 2, 1, BK.strap);
}
/** Sideways: hangs off the back (left of the unflipped, right-facing sprite), drawn before the torso so the torso overlaps it. */
function basketSide(p: Layer, by: number) {
  p.o(-10, -19 + by, 6, 12, BK.body, BK.o);
  weave(p, -9, -18 + by, 4, 10);
  p.r(-9, -18 + by, 1, 10, BK.shade);
  p.o(-11, -21 + by, 7, 3, BK.rim, BK.o);
  p.r(-10, -20 + by, 3, 1, BK.hi);
}
/** Sideways: the strap over the shoulder and down the front of the chest. */
function strapSide(p: Layer, by: number) {
  p.r(-4, -17 + by, 1, 2, BK.strap);
  p.r(3, -15 + by, 1, 7, BK.strap); p.p(3, -11 + by, BK.buckle);
}

// ---- runes worn (GolemPose.runes). Each rune is a 3x3 glowing sigil at a fixed
// place on the body, by rune slot: both pauldrons and the lower torso facing
// front or back; on the pauldron, the arm and the torso from the side. They are
// painted last (over straps, arms and cracks) and offset by the body bob.
const RUNE_AT_FB: [number, number][] = [[-8, -16], [5, -16], [-6, -9], [3, -9]];
const RUNE_AT_SIDE: [number, number][] = [[-3, -16], [-1, -11], [-4, -8], [1, -8]];
function drawRuneMarks(p: Layer, g: GolemPose, at: [number, number][]) {
  g.runes?.forEach((m, i) => {
    if (!m || !at[i]) return;
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) if (m.pat[j]?.[k] === "#") p.gp(at[i][0] + k, at[i][1] + j, m.col);
  });
}

// ---- the punch (GolemPose.punch).

/**
 * How far out the punching fist is at k = t / swing: a short draw back, a snap to full reach that lands exactly at
 * `hit` (where the blow is applied), a brief hold, then back to guard.
 */
export function punchExt(k: number, hit: number): number {
  const back = hit * 0.4, hold = hit + 0.2;
  if (k <= 0 || k >= 1) return 0;
  if (k < back) return -0.3 * (k / back);
  if (k < hit) { const s = (k - back) / (hit - back); return -0.3 + 1.3 * s * s; }
  if (k < hold) return 1;
  const r = (k - hold) / (1 - hold);
  return 1 - r * r * (3 - 2 * r);
}

// ---------------------------------------------------------------- palettes
/** Weathered carved stone: warm where the light lands (top left), cooling into shadow. */
const ST = { o: "#17141a", x: "#2a262a", d: "#403a3b", m: "#5d554f", l: "#827769", h: "#aa9d89" };
/** The inside of the stone, where it has broken: paler than the weathered skin. */
const FR = { F: "#b3a898", f: "#837a70" };
const MOSS = { M: "#47602e", N: "#6f8d3c" };
/** The iron arm: blued iron, cool against the stone, bound in brass. */
const FE = { O: "#101217", D: "#2b333f", M: "#485668", L: "#71869a", H: "#adc2d0" };
const BR = { b: "#6f4f20", B: "#b0833a", Y: "#ebc872" };
const SOCKET = "#140d0b";

/** Letters used by the pixel maps below ("." is transparent). */
const KEY: Record<string, string> = { ...ST, ...FR, ...MOSS, ...FE, ...BR, c: SOCKET };
/** The same letters one step into shadow, for the far side of the body. */
const FAR: Record<string, string> = { ...KEY, h: ST.l, l: ST.m, m: ST.d, d: ST.x, F: FR.f, H: FE.L, L: FE.M, M: FE.D, Y: BR.B, B: BR.b };

type Tone = { o: string; d: string; m: string; l: string; h: string };
const STONE_NEAR: Tone = ST;
const STONE_FAR: Tone = { o: ST.o, d: ST.x, m: ST.d, l: ST.m, h: ST.l };
const IRON_NEAR: Tone = { o: FE.O, d: FE.D, m: FE.M, l: FE.L, h: FE.H };
const IRON_FAR: Tone = { o: FE.O, d: FE.O, m: FE.D, l: FE.M, h: FE.L };

// ---------------------------------------------------------------- the canvas
// The golem is composed into a small pixel buffer and then written through the
// Pen in horizontal runs. Parts can therefore be offset together (bob, sway,
// lean) and limbs can be outlined and lit as whole shapes at any angle.
const BW = 64, BH = 56, BX = 32, BY = 44;

class Layer {
  /** Offset applied to everything drawn, px (the part of the body being painted). */
  dx = 0;
  dy = 0;
  /** Bent at the hips: the shoulders are this far ahead of them, px, and what is between leans in proportion (`slant`). */
  tilt = 0;
  private col: (string | null)[] = new Array(BW * BH).fill(null);
  private lit: boolean[] = new Array(BW * BH).fill(false);
  /** Draw left-right swapped, for a part that faces the other way from the rest of the sprite. */
  mirror = false;
  clear() { this.col.fill(null); this.dx = this.dy = this.tilt = 0; this.mirror = false; }
  at(x: number, y: number) { this.dx = x; this.dy = y; }
  /** How far the tilt carries row `y` of the body: nothing at the hips, all of it from the shoulders up. */
  slant(y: number) { return this.tilt ? Math.round(this.tilt * Math.max(0, Math.min(1, (-6 - y) / 8))) : 0; }
  private put(x: number, y: number, c: string, glow: boolean) {
    if (this.tilt) x += this.slant(y);
    const i = (this.mirror ? -(x + this.dx) - 1 : x + this.dx) + BX, j = y + this.dy + BY;
    if (i < 0 || j < 0 || i >= BW || j >= BH) return;
    this.col[j * BW + i] = c; this.lit[j * BW + i] = glow;
  }
  r(x: number, y: number, w: number, h: number, c: string) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c, false); }
  g(x: number, y: number, w: number, h: number, c: string) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c, true); }
  p(x: number, y: number, c: string) { this.put(x, y, c, false); }
  gp(x: number, y: number, c: string) { this.put(x, y, c, true); }
  o(x: number, y: number, w: number, h: number, fill: string, line: string) { this.r(x, y, w, h, line); this.r(x + 1, y + 1, w - 2, h - 2, fill); }
  /** A pixel map with its top-left at (x, y). */
  map(rows: readonly string[], x: number, y: number, pal = KEY, mirror = false) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[mirror ? row.length - 1 - i : i];
        if (ch !== ".") this.put(x + i, y + j, pal[ch], false);
      }
    });
  }
  /** A square-brushed bar from `a` to `b`, `th` px thick: outlined, lit from the top left. */
  bar(a: Pt, b: Pt, th: number, c: Tone) {
    const x0 = Math.round(a.x), y0 = Math.round(a.y), x1 = Math.round(b.x), y1 = Math.round(b.y);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1), half = th >> 1;
    const set = new Set<number>();
    const id = (x: number, y: number) => (y + 100) * 256 + x + 100;
    for (let s = 0; s <= n; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / n) - half, y = Math.round(y0 + ((y1 - y0) * s) / n);
      for (let k = 0; k < th; k++) { set.add(id(x + k, y)); if (Math.abs(x1 - x0) > Math.abs(y1 - y0)) set.add(id(x + k, y - 1)); }
    }
    const cells = [...set].map((v) => ({ x: (v % 256) - 100, y: Math.floor(v / 256) - 100 }));
    const has = (x: number, y: number) => set.has(id(x, y));
    for (const { x, y } of cells) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!has(x + ox, y + oy)) this.put(x + ox, y + oy, c.o, false);
    for (const { x, y } of cells) this.put(x, y, !has(x - 1, y) ? c.l : !has(x + 1, y) || !has(x, y + 1) ? c.d : c.m, false);
  }
  /** Write the buffer out through the pen. */
  flush(p: Pen) {
    for (let j = 0; j < BH; j++) {
      for (let i = 0; i < BW;) {
        const c = this.col[j * BW + i];
        if (c === null) { i++; continue; }
        const glow = this.lit[j * BW + i];
        let w = 1;
        while (i + w < BW && this.col[j * BW + i + w] === c && this.lit[j * BW + i + w] === glow) w++;
        if (glow) p.g(i - BX, j - BY, w, 1, c); else p.r(i - BX, j - BY, w, 1, c);
        i += w;
      }
    }
  }
}
const L = new Layer();

// ---------------------------------------------------------------- pixel maps
// Front and back views are 14 px of torso centred between x -1 and 0; the side
// view faces right (the pen mirrors it for left). y 0 is the ground.
const TORSO_FRONT = [ // x -7, y -16
  "..oooooooooo..",
  ".ohhhhllllllo.",
  "ohhllllmmmmmdo",
  "ohoomxxxxmmmdo",
  "ollmxccccxmmdo",
  "ollmxccccxmddo",
  "olmmxccccxmddo",
  "olMmxccccxoddo",
  "oNmmmhllhmmodo",
  ".oxxxxxxxxxxo.",
  ".olmmmmmmmddo.",
  "..oooooooooo..",
];
const TORSO_BACK = [ // x -7, y -16
  "..oooooooooo..",
  ".ohhhhllllllo.",
  "ohlMNNmxlmmmdo",
  "ohlMMmxlmmmmdo",
  "olllmmxlmmMNdo",
  "ollmmmmxlmmMdo",
  "olmmmmxxlmmddo",
  "olmmmxlmmmmddo",
  "ommmmxmmmmdddo",
  ".oxxxxxxxxxxo.",
  ".olmmmmmmmddo.",
  "..oooooooooo..",
];
const TORSO_SIDE = [ // x -5, y -16
  "..ooooo...",
  ".ohhhhloo.",
  "ohhhllllmo",
  "ohhllmmmmo",
  "ohllmmmmxc",
  "ollMmmmdxc",
  "olMNmmddxc",
  "olmmmmddho",
  "ommmddddxo",
  ".oxxxxxxo.",
  ".olmmmmdo.",
  "..oooooo..",
];
const HEAD_FRONT = ["..oooo..", ".ohhhlo.", "ohhlllmo", "oxxxxxxo", "oxccccxo", "olmxxmdo", ".oooooo."]; // x -4, y -22
const HEAD_BACK = ["..oooo..", ".ohhhlo.", "ohlllmmo", "olmddmdo", "olmmmmdo", "oMNmmddo", ".oooooo."];
const HEAD_SIDE = ["..ooo..", ".ohhlo.", "ohhlllo", "olmxxxo", "olmxccc", "odmmldo", ".ooooo."]; // x -3, y -22

// Shoulders, 8 wide at x -10 (screen left) and x 2 (screen right), y -17.
const PAULDRON_L = ["..oooo..", ".ohhhho.", "ohhlllmo", "olmmmddo", ".oooooo."];
const PAULDRON_R = ["..oooo..", ".ohhllo.", "ohlllmmo", "ommmdddo", ".oooooo."];
/** The iron arm's shoulder cap: it bolts over the broken stone. Screen-right orientation. */
const PAULDRON_IRON = ["..OOOO..", ".OHHLLO.", "OHLYbMDO", "OBBBBbbO", ".OOOOOO."];
/** Without the arm: the shoulder sheared off, clean broken stone. Screen-right orientation. */
const PAULDRON_BROKEN = ["..oo....", ".ohlo...", "ohlmfo..", "olmxFfo.", ".omfxo..", "..oo...."];
const SIDE_STONE = ["..ooo..", ".ohhho.", "ohhllmo", "olmmmdo", ".ooooo."]; // x -4, y -17
const SIDE_IRON = ["..OOO..", ".OHHLO.", "OHLYbDO", "OBBBbbO", ".OOOOO."];
const SIDE_BROKEN = ["..oo...", ".ohlo..", "ohlmfo.", "olmxFfo", ".omfxo.", "..ooo.."];

const FIST_STONE = [".ooo.", "ohhlo", "olxdo", ".ooo."];
const FIST_IRON = [".OOO.", "OHHLO", "OYMbO", ".OOO."];
const ELBOW_IRON = ["YB", "Bb"];
/** A lantern as it hangs from a fist, 5 wide; its flame is drawn as light. */
const LAMP = ["..k..", ".k.k.", "kkkkk", "k...k", "k...k", "kkkkk"];
const LAMP_IRON = "#20232b", LAMP_FLAME = "#ffc45a", LAMP_HOT = "#fff2c0";
/** The lantern under a fist at (x, y), never below the ground. */
function lampAt(x: number, y: number) {
  const top = Math.min(y, -5);
  L.g(x - 1, top + 3, 3, 2, LAMP_FLAME); L.gp(x, top + 3, LAMP_HOT); L.gp(x, top + 4, LAMP_HOT);
  L.map(LAMP, x - 2, top, { k: LAMP_IRON });
}
const FOOT = ["ohllo", "ommdo", "ooooo"];

type Pt = { x: number; y: number };
const lerpPt = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

// ---------------------------------------------------------------- limbs
type ArmKind = "stone" | "iron";
/**
 * One arm from the shoulder `s` to the fist `f`, bent at an elbow pushed `bend`
 * off the straight line. The shoulder end is always hidden under the pauldron
 * or inside the torso, so the arm cannot come away from the body. Returns the elbow.
 */
function arm(kind: ArmKind, s: Pt, f: Pt, bend: Pt, near: boolean, floor = -2, lamp = false): Pt {
  const hand = { x: Math.round(f.x), y: Math.min(floor, Math.round(f.y)) };
  const elbow = { x: Math.round((s.x + hand.x) / 2 + bend.x), y: Math.min(-3, Math.round((s.y + hand.y) / 2 + bend.y)) };
  limb(kind, s, elbow, hand, near, lamp);
  return elbow;
}
/** An arm drawn through its joints: shoulder, elbow, fist (whole px). `part`: only its upper arm, or only what is below the elbow. */
function limb(kind: ArmKind, s: Pt, elbow: Pt, hand: Pt, near: boolean, lamp: boolean, part?: "upper" | "fore") {
  const pal = near ? KEY : FAR;
  const iron = kind === "iron";
  const tone = iron ? (near ? IRON_NEAR : IRON_FAR) : near ? STONE_NEAR : STONE_FAR;
  if (part !== "fore") L.bar(s, elbow, 2, tone);
  if (part === "upper") return;
  L.bar(elbow, { x: hand.x, y: hand.y - 1 }, 3, tone);
  if (iron) L.map(ELBOW_IRON, elbow.x - 1, elbow.y - 1, pal);
  L.map(iron ? FIST_IRON : FIST_STONE, hand.x - 2, hand.y - 2, pal);
  if (lamp) lampAt(hand.x, hand.y + 1);
}
const whole = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });
/** 0 while the arms hang at rest, 1 once the slam has them: they are eased out of the resting pose and back into it. */
const slamHold = (k: number) => { const e = Math.max(0, Math.min(1, Math.min(k, 1 - k) / 0.08)); return e * e * (3 - 2 * e); };
/** A leg from the hip to a foot whose sole is `lift` px off the ground. */
function leg(hip: Pt, footX: number, lift: number, near: boolean) {
  L.bar(hip, { x: footX, y: -3 - lift }, 3, near ? STONE_NEAR : STONE_FAR);
  L.map(FOOT, footX - 2, -3 - lift, near ? KEY : FAR);
}

function eyeCol(v: number) {
  if (v <= 0.05) return null;
  const r = Math.round(30 + 97 * v), g = Math.round(60 + 172 * v), b = Math.round(70 + 185 * v);
  return `rgb(${r},${g},${b})`;
}
function coreCol(v: number, hot = false) {
  if (v <= 0.05) return null;
  return hot ? `rgb(${255 * v | 0},${224 * v | 0},${160 * v | 0})` : `rgb(${255 * v | 0},${150 * v | 0},${60 * v | 0})`;
}

// ---------------------------------------------------------------- posture
/** The body's rise and fall in the walk, px (+down): it sinks hard onto the damaged leg and lifts off the sound one. */
function gait(phase: number) {
  const s = Math.sin(phase);
  return s < -0.35 ? 1 : s > 0.6 ? -1 : 0;
}

/**
 * One foot of the sprint at `u` (0..1 of a cycle, 0 its footfall): `x` ahead of the hip, `lift` off the ground. Planted,
 * it sweeps back at `SPRINT.cadence` of the speed the ground passes, so it slips forward a little; then it kicks up
 * behind and reaches through to the next footfall.
 */
export function sprintFoot(u: number): { x: number; lift: number } {
  u -= Math.floor(u);
  const { amp, stance } = SPRINT;
  if (u < stance) return { x: amp - (2 * amp * u) / stance, lift: 0 };
  const s = (u - stance) / (1 - stance);
  return { x: -amp * Math.cos(Math.PI * s), lift: Math.sin(Math.PI * s) * (5 - 1.5 * s) };
}

/** Wiping the floor: how far the body sinks to it, and how far the hand goes to either side, px. */
const SCRUB = { dip: 2, swing: 3.4 } as const;

/** Everything both views share about how the body is carried this frame. */
function posture(g: GolemPose) {
  const s = Math.sin(g.phase), c = Math.cos(g.phase);
  const walk = g.moving;
  const pound = g.pound === undefined ? null : slamAt(g.pound);
  const raise = g.hasArm ? g.raise : 0;
  const run = Math.max(0, Math.min(1, g.run ?? 0));
  const u = g.phase / (2 * Math.PI);
  // leg A takes the second half of the sprint's cycle, which puts it forward when the walk has it forward, so the two blend
  const sprinting = run > 0 ? [sprintFoot(u + 0.5), sprintFoot(u)] as const : null;
  const mix = (from: number, to: number) => from + (to - from) * run;
  const feet = sprinting && ([
    { x: mix(walk ? -c * 2.6 : 0, sprinting[0].x), lift: mix(walk ? Math.max(0, s) * 2 : 0, sprinting[0].lift) },
    { x: mix(walk ? c * 2.6 : 0, sprinting[1].x), lift: mix(walk ? Math.max(0, -s) * 2 : 0, sprinting[1].lift) },
  ] as const);
  // running, the body sinks into each footfall and rises through the flight between them
  const half = (((u * 2) % 1) + 1) % 1, air = 2 * SPRINT.stance;
  const runBy = half < air ? (half > air * 0.15 && half < air * 0.75 ? 1 : 0) : -2;
  let by = Math.round(mix(walk ? gait(g.phase) : 0, runBy));
  by += Math.round(g.dormant * 4) + (g.dip ?? 0) + (g.scrub === undefined ? 0 : SCRUB.dip) + Math.round(pound?.dip ?? 0);
  if (!pound) by += raise > 0.6 ? -1 : raise < -0.6 ? 1 : 0;
  // the head follows the body a beat late; it only ever settles into the shoulders, so no gap opens under it
  const lag = walk && run < 0.5 ? Math.max(0, Math.min(1, gait(g.phase - 0.6) - gait(g.phase))) : 0;
  // standing idle, the shoulders and head settle with a slow breath of the core
  const still = !walk && !run && !pound && !g.punch && g.dormant < 0.05 && !g.raise && !g.reach && g.scrub === undefined;
  const breath = still && Math.sin(g.t * 2.1) < -0.45 ? 1 : 0;
  return {
    s, c, walk, pound, raise, by, lag, breath, feet, run,
    // how far each side's arm and leg are through their swing, -1..1
    swing: sprinting ? (sprinting[0].x - sprinting[1].x) / (2 * SPRINT.amp) : 0,
    liftA: feet ? Math.round(feet[0].lift) : walk ? Math.round(Math.max(0, s) * 2) : 0,
    liftB: feet ? Math.round(feet[1].lift) : walk ? Math.round(Math.max(0, -s) * 2) : 0,
    head: Math.round(g.dormant * 3),
  };
}
type Posture = ReturnType<typeof posture>;

/**
 * Both legs, drawn as the view of the way the golem is walking, which need not be the way its body faces. `shift` is
 * how far the body above has swayed or leaned, in the body's own (unflipped) frame.
 */
function drawLegs(g: GolemPose, m: Posture, shift: number) {
  const way = legsWay(g);
  const { by, c, pound } = m;
  // the whole sprite is flipped for a body facing left: undo or add that for legs that differ
  L.mirror = (way === "left") !== (g.facing === "left");
  const x = L.mirror ? -shift : shift;
  L.at(0, 0);
  if (way === "up" || way === "down") {
    const back = way === "up";
    const spread = pound ? Math.round(pound.stance * 1.6) : 0;
    const slump = g.dormant > 0.6 ? 1 : 0;
    leg({ x: -4 + x, y: -6 + Math.min(by, 2) }, -4 - spread - slump, m.liftA, !back);
    leg({ x: 3 + x, y: -6 + Math.min(by, 2) }, 3 + spread + slump, m.liftB, back);
  } else {
    const soundNear = way === "right";
    // leg A is the sound side's: it swings forward while lifted, as the other pushes back
    const footA = m.feet ? Math.round(m.feet[0].x) : m.walk ? Math.round(-c * 2.6) : 0, footB = m.feet ? Math.round(m.feet[1].x) : m.walk ? Math.round(c * 2.6) : 0;
    // (bracing for the slam: the near foot steps ahead, the far one is left behind)
    const brace = pound ? Math.round(pound.stance * 3) : 0, stepping = pound ? Math.round(pound.lift) : 0;
    const hip = { x, y: -7 + Math.min(by, 2) };
    const slump = Math.round(g.dormant * 2);
    leg(hip, (soundNear ? footB : footA) - 1 - brace + slump, soundNear ? m.liftB : m.liftA, false);
    leg(hip, (soundNear ? footA : footB) + brace + slump, (soundNear ? m.liftA : m.liftB) + stepping, true);
  }
  L.mirror = false;
}
const legsWay = (g: GolemPose): Facing => (g.moving && g.stride) || g.facing;

/** Facing down or up. The sound arm is screen-left facing down, screen-right facing up. */
function drawFrontBack(g: GolemPose, m: Posture) {
  const back = g.facing === "up";
  const { by, walk, s, c, pound, breath } = m;
  // leaning into the slam, the shoulders and head come toward the camera (down the screen) or go away from it (up), and sink a little
  const bow = pound ? Math.round(pound.lean * (back ? 0.1 : 0.4)) : 0, nod = pound && back ? Math.round(Math.max(0, pound.lean) * 0.4) : bow;
  // forearms nearer the camera than the head: painted last
  const nearest: (() => void)[] = [];
  const sway = walk && m.run < 0.5 ? (s > 0.55 ? 1 : s < -0.55 ? -1 : 0) : 0;
  const basket = g.back === "basket";
  const upper = (extra = 0) => L.at(sway, by + extra);
  if (basket && !back) { upper(); basketFront(L, 0); }

  const legs = () => drawLegs(g, m, sway);
  if (by < 3 || pound) legs();

  // facing up, anything driven forward is on the far side of the body
  const armsBehind = back && !g.punch && m.raise < 0;
  const arms = (behindLayer: boolean) => {
    L.at(0, 0);
    for (const sound of [true, false]) {
      const side = (sound ? -1 : 1) * (back ? -1 : 1); // -1 screen-left, 1 screen-right
      const mx = (x: number) => (side < 0 ? -x - 1 : x);
      if (!sound && !g.hasArm) continue; // a broken shoulder has no arm to move
      const kind: ArmKind = sound ? "stone" : "iron";
      const shoulder = { x: mx(7) + sway, y: -14 + by + breath };
      const lamp = !!g.lamps?.[sound ? 0 : 1];
      // (with a lantern in it the hand is held up and out, so that it hangs clear of the leg)
      const rest = lamp ? { x: mx(11) + sway, y: -8 + by + breath } : { x: mx(8) + sway, y: -3 + by + breath };
      let hand: Pt = rest;
      let bend: Pt = { x: side * (lamp ? 1.4 : 0.4), y: 0 }; // hanging all but straight
      let floor = -2;
      let runFwd = 0;
      // walking: each arm swings against the leg on its own side
      if (walk) {
        const fwd = side < 0 ? c : -c;
        hand = { x: rest.x + (fwd < -0.5 ? side : 0), y: rest.y + Math.round(fwd * 1.7) * (back ? -1 : 1) };
        bend = { x: side * (fwd < -0.5 ? 1.4 : 0.4), y: 0 };
      }
      if (m.run) {
        // running: elbows out, the fists pumping between hip and chest
        const fwd = (sound ? -1 : 1) * m.swing;
        runFwd = fwd;
        hand = lerpPt(hand, { x: rest.x - side * Math.round(Math.max(0, fwd) * 3), y: -7 + by + Math.round(fwd * 4) * (back ? -1 : 1) }, m.run);
        bend = lerpPt(bend, { x: side * 2.6, y: 0 }, m.run);
      }
      if (g.dormant > 0) bend = { x: side * (0.4 + g.dormant), y: 0 };
      if (pound) {
        // seen end on, an arm reaching ahead is foreshortened: a pixel ahead is half a pixel down the screen (up it, facing away)
        const j = slamArm(pound), hold = slamHold(g.pound!), way = back ? -0.5 : 0.5;
        const top = { x: shoulder.x, y: shoulder.y + bow };
        // the elbows flare as they fold; the fists come in together, but facing away land wide enough to be seen past the body
        const past = back ? Math.max(0, Math.min(1, -j.fist.z / 8)) * Math.max(0, j.fist.f) : 0;
        const flare = 7.5 + 1.6 * Math.sin((pound.elbow * Math.PI) / 180) + past * 0.25;
        const apart = 8 - 2.8 * pound.grip + past * 0.6;
        const elbow = whole(lerpPt({ x: (shoulder.x + rest.x) / 2 + bend.x, y: (shoulder.y + rest.y) / 2 }, { x: mx(flare), y: top.y - j.elbow.z + j.elbow.f * way }, hold));
        const fist = whole(lerpPt(rest, { x: mx(apart), y: top.y - j.fist.z + j.fist.f * way }, hold));
        // facing away, whatever is out ahead is on the far side of the body
        if ((back && j.fist.f > 1) !== behindLayer) continue;
        // facing the camera, fists out ahead come in front of the head and shoulders; facing away, those dropped back behind the head do
        if (back ? !behindLayer && pound.arm > 90 : j.fist.f > 3) {
          limb(kind, top, elbow, fist, true, lamp, "upper");
          nearest.push(() => limb(kind, top, elbow, fist, true, lamp, "fore"));
        } else limb(kind, top, elbow, fist, true, lamp);
        continue;
      }
      const pu = g.punch;
      if (pu) {
        // the guard, which is also where a fist starts from and comes back to: one pose for both arms
        const rd = pu.ready ?? 1;
        const base = lerpPt(hand, { x: mx(8) + sway, y: -8 + by }, rd);
        const baseBend = lerpPt(bend, { x: side * 2.9, y: 0 }, rd);
        if (sound === (pu.arm === 0)) {
          const e = pu.ext, out = Math.max(0, e);
          // straight out along the aim; toward the camera the fist drops past the knees, away from it it clears the head
          const to = { x: shoulder.x + pu.dx * 15, y: -12 + by + pu.dy * (pu.dy > 0 ? 15 : 14) };
          hand = e < 0 ? { x: base.x + (side * 2 - pu.dx * 3) * -e * 3, y: base.y + e * 8 } : lerpPt(base, to, out);
          bend = { x: baseBend.x - side * 2.5 * out, y: baseBend.y };
          floor = 3;
        } else {
          hand = base;
          bend = baseBend;
        }
      } else if (sound && g.scrub !== undefined) {
        // down in front of the feet; facing away, out past the side of the body, where it can be seen
        const to = Math.sin(g.scrub) * SCRUB.swing, near = Math.round(Math.cos(g.scrub));
        hand = back ? { x: mx(9) + to * 0.6, y: -4 + near } : { x: mx(3) + to, y: 1 + near };
        bend = { x: side * 2, y: 0 };
        floor = 3;
      } else if (sound && g.reach > 0) {
        hand = lerpPt(hand, back ? { x: mx(7), y: -9 + by } : { x: mx(4), y: -2 }, g.reach);
        bend = { x: side * (1 + g.reach * 2), y: 0 };
      } else if (!sound && m.raise) {
        const to = m.raise > 0 ? { x: mx(7), y: -25 + by } : back ? { x: mx(6), y: -10 + by } : { x: mx(4), y: -2 };
        hand = lerpPt(hand, to, Math.abs(m.raise));
        if (m.raise > 0) hand = { x: hand.x + side * Math.sin(Math.PI * m.raise) * 4, y: hand.y };
        bend = { x: side * (0.4 + Math.abs(m.raise) * 1.6), y: m.raise > 0 ? Math.sin(Math.PI * m.raise) * 3 : 0 };
      }
      // facing up, a fist pumping forward crosses the far side of the body and vanishes behind the back;
      // the one swinging back stays on the near side and is drawn over it
      const behind = armsBehind
        || (back && m.run > 0 && !g.punch && !pound && !(sound && g.reach > 0) && !(!sound && m.raise) && runFwd > 0);
      if (behind === behindLayer) arm(kind, shoulder, hand, bend, true, floor, lamp);
    }
  };
  arms(true);

  upper();
  L.map(back ? TORSO_BACK : TORSO_FRONT, -7, -16);
  const core = coreCol(g.core), hot = coreCol(g.core, true);
  if (!back && core) {
    L.g(-1, -12, 2, 4, core); L.g(-2, -11, 4, 2, core); L.g(-1, -11, 2, 2, hot!);
    // its light on the lip of the socket
    if (g.core > 0.4) { L.p(-1, -8, "#b07c52"); L.p(0, -8, "#b07c52"); }
  }
  if (by >= 3 && !pound) legs();
  arms(false);

  L.at(sway, by + breath + bow);
  for (const sound of [true, false]) {
    const right = sound === back; // which side of the screen
    const x = right ? 2 : -10;
    if (sound) L.map(right ? PAULDRON_R : PAULDRON_L, x, -17);
    else L.map(g.hasArm ? PAULDRON_IRON : PAULDRON_BROKEN, x, -17, KEY, !right);
  }
  if (basket && !back) { upper(); strapsFront(L, 0); }

  L.at(sway, by + m.head + nod + (m.lag || breath));
  L.map(back ? HEAD_BACK : HEAD_FRONT, -4, -22);
  if (back) { L.p(-3, -17, MOSS.M); L.p(-2, -17, MOSS.N); }
  else {
    const eye = eyeCol(g.eye);
    if (eye) {
      L.g(-2, -18, 2, 1, eye);
      const flick = g.eyeFixed || Math.sin(g.t * 23) + Math.sin(g.t * 7.3) > -0.6;
      if (flick) L.g(0, -18, 2, 1, eye);
    }
  }
  if (basket && back) { upper(); basketBack(L, 0); }
  L.at(0, 0);
  for (const paint of nearest) paint();
  upper(breath);
  drawRuneMarks(L, g, bow ? RUNE_AT_FB.map(([x, y], i) => [x, i < 2 ? y + bow : y] as [number, number]) : RUNE_AT_FB); // (the first two are on the shoulders)
}

/** Facing right (the pen mirrors it for left, which puts the damaged arm nearest). */
function drawSide(g: GolemPose, m: Posture) {
  const right = g.facing === "right";
  const { by, walk, c, pound, breath } = m;
  // the upper body leans into a blow and back from a wind-up
  const lean = m.run ? Math.round(3 * m.run) : g.punch ? Math.round(g.punch.ext * 2) : pound ? Math.round(pound.lean) : g.scrub !== undefined ? 2 : m.raise < -0.4 || g.reach > 0.6 ? 1 : 0;
  // in the slam it bends at the hips, which stay over the feet, and the shoulders drop as they go forward
  const bent = pound ? lean : 0, sink = bent > 3 ? 1 : 0, hips = lean - bent;
  const soundNear = right;
  let nearElbow: Pt = { x: -1, y: -9 };

  const drawArm = (sound: boolean, near: boolean) => {
    L.at(0, 0);
    if (!sound && !g.hasArm) return;
    const kind: ArmKind = sound ? "stone" : "iron";
    const sx = (near ? -1 : 1) + lean;
    const shoulder = { x: sx, y: -14 + by + breath };
    const lamp = !!g.lamps?.[sound ? 0 : 1];
    // (a lantern is held out ahead: the far hand's far enough to be seen past the body)
    const rest = lamp ? { x: sx + (near ? 6 : 8), y: -9 + by + breath } : { x: sx + 1, y: -3 + by + breath };
    let hand: Pt = rest;
    let bend: Pt = { x: -1, y: 0 };
    let floor = -2;
    if (walk) {
      const fwd = sound ? c : -c;
      // the far arm swings shorter and higher, so its fist stays clear of the feet
      if (lamp) hand = { x: rest.x + Math.round(fwd), y: rest.y };
      else hand = { x: rest.x + Math.round(fwd * (near ? 4 : 3)), y: rest.y - Math.round(Math.abs(fwd) * (near ? 1.4 : 2.6)) };
      bend = { x: fwd > 0.3 ? -1.5 : -0.5, y: 0 };
    }
    if (m.run) {
      // running: the elbow trails and the fist drives up past the chest, against the leg on its side
      const fwd = (sound ? -1 : 1) * m.swing, reachOut = near ? 7 : 6;
      hand = lerpPt(hand, { x: sx + Math.round(fwd * reachOut), y: -7 + by - Math.round(Math.max(0, fwd) * 4 + Math.max(0, -fwd) * 2) }, m.run);
      bend = lerpPt(bend, { x: -2.5, y: 2 }, m.run);
    }
    if (g.dormant > 0) hand = { x: hand.x + Math.round(g.dormant * 3), y: hand.y };
    // reaching is the near arm's work; with only a stump on this side, the far arm comes through
    const reaches = near ? sound || g.hasArm : sound && !g.hasArm;
    if (pound) {
      // side on, the arm is seen at its full length; the far fist is a little ahead of the near one, and so shows past it
      const j = slamArm(pound), hold = slamHold(g.pound!), past = near ? 0 : 2, top = { x: sx, y: shoulder.y + sink };
      const elbow = whole(lerpPt({ x: (sx + rest.x) / 2 + bend.x, y: (shoulder.y + rest.y) / 2 }, { x: sx + j.elbow.f, y: top.y - j.elbow.z }, hold));
      const fist = whole(lerpPt(rest, { x: sx + past + j.fist.f, y: top.y - j.fist.z - (near ? 0 : 1) }, hold));
      limb(kind, top, elbow, fist, near, lamp);
      if (near) nearElbow = elbow;
      return;
    }
    const pu = g.punch;
    if (pu) {
      // the guard, which is also where a fist starts from and comes back to: one pose for both arms
      const rd = pu.ready ?? 1;
      const base = lerpPt(hand, { x: sx + 1, y: -8 + by }, rd);
      const baseBend = lerpPt(bend, { x: -2, y: 2.5 }, rd);
      if (sound === (pu.arm === 0)) {
        const e = pu.ext, out = Math.max(0, e), fx = Math.abs(pu.dx);
        const to = { x: sx + fx * 17, y: -12 + by + pu.dy * 15 };
        hand = e < 0 ? { x: base.x + e * 16, y: base.y } : lerpPt(base, to, out);
        bend = { x: baseBend.x * (1 - out), y: baseBend.y * (1 - out) };
        floor = 3;
      } else {
        hand = base;
        bend = baseBend;
      }
    } else if (reaches && g.scrub !== undefined) {
      hand = { x: sx + 7 + Math.sin(g.scrub) * SCRUB.swing, y: Math.round(Math.cos(g.scrub)) };
      bend = { x: -1, y: 1 };
      floor = 3;
    } else if (reaches && g.reach > 0) {
      hand = lerpPt(hand, { x: sx + (near ? 7 : 8), y: -8 + by }, g.reach);
      bend = { x: -1, y: g.reach * 3 };
    } else if (!sound && m.raise) {
      const to = m.raise > 0 ? { x: sx - 4, y: -25 + by } : { x: sx + 9, y: -9 + by };
      hand = lerpPt(hand, to, Math.abs(m.raise));
      if (m.raise > 0) hand = { x: hand.x + Math.sin(Math.PI * m.raise) * 6, y: hand.y };
      bend = m.raise > 0 ? { x: m.raise * 3 - 1, y: Math.sin(Math.PI * m.raise) * 2 } : { x: -1, y: 2 };
    }
    const elbow = arm(kind, shoulder, hand, bend, near, floor, lamp);
    if (near) nearElbow = elbow;
  };

  drawArm(!soundNear, false);
  drawLegs(g, m, hips);

  // (the basket is stiff: it rides the lean, but does not bend with it)
  L.at(hips + Math.round(bent * 0.7), by);
  if (g.back === "basket") basketSide(L, 0);
  L.at(hips, by);
  L.tilt = bent;
  L.map(TORSO_SIDE, -5, -16);
  const core = coreCol(g.core);
  if (core) { L.g(4, -12, 1, 3, core); L.gp(4, -11, coreCol(g.core, true)!); }
  if (g.back === "basket") strapSide(L, 0);
  L.tilt = 0;

  const forward = m.run > 0.33 ? 1 : walk && Math.abs(m.s) > 0.75 ? 1 : 0;
  // (arching back under the raised arms, the head stays over the hips, looking where the blow will fall)
  L.at(lean + forward + Math.round(g.dormant) + (bent < 0 ? 1 - bent : 0), by + sink + m.head + (m.lag || breath));
  L.map(HEAD_SIDE, -3, -22);
  const eye = eyeCol(g.eye);
  if (eye) L.g(2, -18, 2, 1, eye);

  drawArm(soundNear, true);
  L.at(lean, by + sink + breath);
  L.map(soundNear ? SIDE_STONE : g.hasArm ? SIDE_IRON : SIDE_BROKEN, -4, -17);
  // the second mark rides the near arm, so it swings with it
  const [shoulderMark, , ...body] = RUNE_AT_SIDE;
  L.at(hips, by + breath);
  L.tilt = bent;
  const markY = nearElbow.y - 3 - by - breath;
  drawRuneMarks(L, g, [shoulderMark, [nearElbow.x - 1 - hips - L.slant(markY), markY], ...body]);
  L.tilt = 0;
}

export function drawGolem(p: Pen, x: number, y: number, g: GolemPose) {
  p.ox = Math.round(x);
  p.oy = Math.round(y);
  L.clear();
  const side = g.facing === "left" || g.facing === "right";
  if (side) drawSide(g, posture(g)); else drawFrontBack(g, posture(g));
  p.flip = g.facing === "left";
  L.flush(p);
}
