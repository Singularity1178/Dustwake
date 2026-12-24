// Bodies that run on power and do work (procedural, golem.ts style): BODY_ART
// is keyed by an ActorDef art key, like NPC_ART, but its pose carries what the
// guardian-shaped NpcPose can't: power, posture, walking (phase, moving) and
// task motion. Each function runs twice per frame, once with an albedo Pen and
// once with an emissive Pen (non-glowing pixels write black there), and golem
// vision retraces it every frame through view/actors.ts: drawActor.
//
// THE WORKER GOLEM. The maintainer (the player) is carved grey stone that
// thinks for itself. A worker is the low-tier golem below it, built for grunt
// work and dumb labour: slow, but it works tirelessly. Slip-cast clay in one
// mould, fired, then fitted with blackened iron. Small and rectangular:
//   - a box torso, a box head, box feet shod in iron
//   - block mitten fists on square shoulders: no fingers, so no building
//   - one cyclops lens behind a visor slot with an iron brow; it has no face to read
//   - a lifting ring on its head (people carry these about, they don't talk to them)
//   - the iron belt is also the buckle of its core hatch: the core behind a
//     2x2 window, and a stencilled tally mark beside it (which job-lot it came from)
//   - an iron vent plate and grille on its back where the core's heat shows through
// COLOURS. The clay body and the eye take any colour (ActorDef.art.colors ->
// WorkerPose.colors); the whole shading ramp is worked out from that one colour.
// The iron fittings and the stencil do not change. With no colours given it is
// the original red clay and amber eye.
// THE CORE is a part of its own. Its window, the glow in the back vent, its
// sparks and its light on the floor all come from the look of whichever core is
// in the socket (content/power.ts: CoreLook -> WorkerPose.gem), never from the
// body. A new core needs a row there and nothing here.
// Its postures are continuous (see WorkerPose): `rise` crouched .. standing,
// `neck` head sunk .. raised, `arms` tucked .. free, so the animator (workerAnim.ts)
// can boot it up, stand it, settle it dormant and shut it down by keyframe. Walking
// and task motion layer on top. Going through a rune it draws nothing
// special: it stands while view/runeTransit.ts takes it apart or puts it back.
import { Pen } from "./util";
import type { Facing } from "./golem";
import type { BodyColors } from "./content/actors";
import { POWER_CORES, type CoreLook } from "./content/power";

export interface WorkerPose {
  facing: Facing;
  phase: number;
  moving: boolean;
  t: number;
  /** Posture 0 crouched (dormant) .. 1 standing tall. */
  rise: number;
  /** Head 0 sunk between the shoulders .. 1 raised. */
  neck: number;
  /** Head turned, -1 (its left) .. 1 (its right). Front and back views shift it; sideways it dips. */
  yaw: number;
  /** 0 arms tucked over the knees .. 1 hanging free. */
  arms: number;
  /** Jitter 0..1 (a misfiring boot, a shutdown jolt). */
  shake: number;
  /** Body sink in px (+down), for a landing or a heavy blow. */
  dip: number;
  /** Core glow 0..1. 0: no glow at all (unpowered). */
  core: number;
  /** A core sits in the hatch (an unlit one is drawn dark). */
  hasCore: boolean;
  /** The look of that core, or of the one just taken out while its glow dies. Absent: DEFAULT_CORE. */
  gem?: CoreLook;
  /** Lens 0..1. 0: lid down. Under about a half the lens shows as a slit. */
  eye: number;
  /** Both arms together: 1 overhead .. 0 free .. -1 fists driven in front (a hammering blow). */
  swing: number;
  /** Arms out in front 0..1 (handing something over, working at a bench). */
  reach: number;
  /** The fists are on their way down: they come over the top and forward, not back the way they rose. */
  chop?: boolean;
  /** Body and eye colours. Absent: the original red clay and amber eye. */
  colors?: BodyColors;
}

export type BodyArt = (p: Pen, x: number, y: number, pose: WorkerPose) => void;

/** The original colours: what a worker with none of its own is drawn in. */
export const WORKER_COLORS: Required<BodyColors> = { body: "#a6663f", eye: "#ffb03c" };

/** The clay's shading ramp: outline, shadow, mid, light, highlight, crack. Light from the top left. */
export interface Ramp { o: string; d: string; m: string; l: string; h: string; c: string }
/** The original red clay, painted by hand (every other body colour is worked out from its one colour). */
export const CLAY: Ramp = { o: "#2b150e", d: "#70402b", m: "#a6663f", l: "#c98350", h: "#e5a872", c: "#4e2a1c" };
/** Blackened iron, warm. Not tinted. */
export const FE = { d: "#27211f", m: "#463d39", l: "#6b5e55", h: "#92857a" };
/** The stencil: faded ochre paint. */
const OCH = "#d4a23a", OCH_D = "#9c7424";
const HOLE = "#0c0706";
/** What a core with no look given is drawn as (town haulers, preview sheets). */
export const DEFAULT_CORE: CoreLook = POWER_CORES.ruby_core!.look;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

type RGB = [number, number, number];
/** "#rrggbb" or "#rgb". Anything else is a content mistake: say so rather than paint it black. */
function rgbOf(hex: string): RGB {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`worker or core colour must be #rgb or #rrggbb, got "${hex}"`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
}
const hexOf = (c: RGB) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");

const ramps = new Map<string, Ramp>([[WORKER_COLORS.body, CLAY]]);
/** The ramp for a body colour. The lit tones also lean towards white, so a very dark body still reads. */
export function bodyRamp(body: string = WORKER_COLORS.body): Ramp {
  const key = body.toLowerCase();
  let r = ramps.get(key);
  if (!r) {
    const c = rgbOf(key);
    const shade = (k: number) => hexOf(c.map((v) => v * k) as RGB);
    const lit = (gain: number, white: number) => hexOf(c.map((v) => Math.max(v * gain, v + (255 - v) * white)) as RGB);
    r = { o: shade(0.25), c: shade(0.47), d: shade(0.67), m: hexOf(c), l: lit(1.22, 0.14), h: lit(1.4, 0.32) };
    ramps.set(key, r);
  }
  return r;
}

/** Every colour a core is drawn with. `c` and `hot` are at full glow. */
export interface CoreRamp { c: RGB; hot: RGB; unlit: string; dark: string; sparks: [string, string, string]; light: [number, number, number] }
const coreRamps = new Map<CoreLook, CoreRamp>();
/** The colours for a core's look: what it names, and the rest worked out from its one colour. */
export function coreRamp(look: CoreLook = DEFAULT_CORE): CoreRamp {
  let r = coreRamps.get(look);
  if (!r) {
    const c = rgbOf(look.color);
    const shade = (k: number) => hexOf(c.map((v) => v * k) as RGB);
    const lit = (k: number) => c.map((v) => Math.round(v + (255 - v) * k)) as RGB;
    r = {
      c, hot: look.hot ? rgbOf(look.hot) : lit(0.6),
      unlit: look.unlit ?? shade(0.4), dark: look.dark ?? shade(0.23),
      sparks: look.sparks ?? [hexOf(lit(0.2)), hexOf(lit(0.7)), shade(0.55)],
      light: look.light ?? (c.map((v) => 0.3 + 0.7 * (v / 255)) as RGB),
    };
    coreRamps.set(look, r);
  }
  return r;
}
/** The core glowing at strength `v`. */
function coreCols(look: CoreLook | undefined, v: number) {
  if (v <= 0.05) return null;
  const r = coreRamp(look), at = (k: RGB) => `rgb(${k.map((x) => (x * v) | 0).join(",")})`;
  return { c: at(r.c), hot: at(r.hot) };
}
/** The eye at strength `v`: the lens, and the hot spot in it. */
function lampCols(eye: string, v: number) {
  if (v <= 0.05) return null;
  const k = Math.min(1, v), c = rgbOf(eye);
  const lens = `rgb(${c.map((x) => (x * k) | 0).join(",")})`;
  // (the original amber keeps its own yellow-white spot)
  const hot = eye.toLowerCase() === WORKER_COLORS.eye
    ? `rgb(255,${(214 + 40 * k) | 0},${(140 * k) | 0})`
    : `rgb(${c.map((x) => ((x + (255 - x) * 0.6) * (0.5 + 0.5 * k)) | 0).join(",")})`;
  return { lens, hot };
}

/** The hatch's 2x2 window (or 1x2 edge-on): the core glowing, a seated core unlit, or an empty socket. */
function coreWindow(p: Pen, x: number, y: number, w: number, h: number, g: WorkerPose) {
  const c = coreCols(g.gem, g.core);
  if (c) { p.g(x, y, w, h, c.c); p.gp(x, y, c.hot); }
  else if (g.hasCore) { const r = coreRamp(g.gem); p.r(x, y, w, h, r.unlit); p.p(x + w - 1, y + h - 1, r.dark); }
  else p.r(x, y, w, h, HOLE);
}

type Tone = { o: string; fill: string; hi: string; lo: string };
const clayNear = (c: Ramp): Tone => ({ o: c.o, fill: c.m, hi: c.l, lo: c.d });
const clayFar = (c: Ramp): Tone => ({ o: c.o, fill: c.d, hi: c.m, lo: c.c });
const ironTone = (c: Ramp, near: boolean): Tone => (near ? { o: c.o, fill: FE.m, hi: FE.l, lo: FE.d } : { o: c.o, fill: FE.d, hi: FE.m, lo: FE.d });

/** One block of the body: outlined, corners knocked off, lit along the top and left, shaded right and under. */
function block(p: Pen, x: number, y: number, w: number, h: number, t: Tone) {
  p.r(x + 1, y, w - 2, h, t.o); p.r(x, y + 1, w, h - 2, t.o);
  p.r(x + 1, y + 1, w - 2, h - 2, t.fill);
  if (h > 3) { p.r(x + w - 2, y + 2, 1, h - 3, t.lo); p.r(x + 2, y + h - 2, w - 3, 1, t.lo); p.r(x + 1, y + 2, 1, h - 4, t.hi); }
  p.r(x + 1, y + 1, w - 2, 1, t.hi);
}

/**
 * The arm between shoulder (x0,y0) and fist (x1,y1): a 2 px strut stamped along the line, so it bends anywhere, a shade
 * darker than the blocks at either end so shoulder, arm and fist read apart. `ox` -1 or 0 puts the strut's second
 * column toward the body on either side.
 */
function limb(p: Pen, x0: number, y0: number, x1: number, y1: number, ox: number, t: Tone) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  const at = (i: number) => [Math.round(lerp(x0, x1, i / n)) + ox, Math.round(lerp(y0, y1, i / n))];
  for (let i = 0; i <= n; i++) { const [x, y] = at(i); p.r(x - 1, y, 4, 2, t.o); p.r(x, y - 1, 2, 4, t.o); }
  for (let i = 0; i <= n; i++) { const [x, y] = at(i); p.r(x, y, 2, 2, t.lo); }
  for (let i = 0; i <= n; i++) { const [x, y] = at(i); p.p(x, y, t.fill); }
}

/** One whole arm: the strut, the square shoulder it hangs from, and the block fist with its iron cuff. */
function arm(p: Pen, sx: number, sy: number, fx: number, fy: number, c: Ramp, near: boolean, ox = 0) {
  const t = near ? clayNear(c) : clayFar(c);
  limb(p, sx, sy, fx, fy - 1, ox, t);
  block(p, sx - 2, sy - 3, 5, 4, t);
  if (near) p.p(sx - 1, sy - 2, c.h);
  block(p, fx - 2, fy - 2, 5, 5, t);
  p.r(fx - 1, fy - 1, 3, 1, near ? FE.l : FE.m); // the cuff
  p.p(fx, fy + 1, t.lo);                         // the thumb crease
}

/** The lifting ring on top of the head. */
function ring(p: Pen, x: number, hy: number, neck: number) {
  const k = neck < 0.4 ? 1 : 0; // laid flat when the head is sunk
  p.r(x - 1, hy - 3 + k, 2, 1, FE.h);
  p.p(x - 2, hy - 2 + k, FE.l); p.p(x + 1, hy - 2 + k, FE.m);
  p.p(x - 2, hy - 1 + k, FE.m); p.p(x + 1, hy - 1 + k, FE.d);
}

/** The eye in a visor `w` px wide at (x, y), the lens `lx` px along it. 2 rows tall; half-lit it is a slit. */
function visor(p: Pen, x: number, y: number, w: number, lx: number, g: WorkerPose) {
  p.r(x, y, w, 2, HOLE);
  const lamp = lampCols(g.colors?.eye ?? WORKER_COLORS.eye, g.eye);
  if (!lamp) { p.r(x, y, w, 1, FE.d); return; } // the lid, down
  if (g.eye > 0.5) { p.g(x + lx, y, 2, 2, lamp.lens); p.gp(x + lx, y, lamp.hot); }
  else p.g(x + lx, y + 1, 2, 1, lamp.lens);
}

/** Where a fist is along the blow: `rest` at 0, `up` at 1, `hit` at -1; on the way down it goes straight from up to hit. */
function swingAt(g: WorkerPose, rest: number, up: number, hit: number) {
  if (g.chop) return lerp(hit, up, (g.swing + 1) / 2);
  return g.swing >= 0 ? lerp(rest, up, g.swing) : lerp(rest, hit, -g.swing);
}

export function drawWorker(p: Pen, x: number, y: number, g: WorkerPose) {
  const jx = g.shake > 0.02 ? Math.round(Math.sin(g.t * 71) * g.shake * 1.4) : 0;
  p.ox = Math.round(x) + jx;
  p.oy = Math.round(y);
  p.flip = false;
  const c = bodyRamp(g.colors?.body);
  const R = g.rise, crouch = R < 0.5;
  const walk = g.moving && R > 0.9;
  const s = walk ? Math.sin(g.phase) : 0;
  const liftA = Math.round(Math.max(0, s) * 2);
  const liftB = Math.round(Math.max(0, -s) * 2);
  // a heavy plod: the whole weight drops while both feet are down
  const bob = walk && Math.abs(s) < 0.4 ? 1 : 0;
  // the head arrives a beat after the body
  const nod = walk && !bob && Math.abs(Math.sin(g.phase - 0.7)) < 0.4 ? 1 : 0;
  const by = bob + Math.round(g.dip);
  const L = Math.round(2 + 2 * R);          // leg length
  const Th = 8;                             // torso height
  const T0 = -L - Th + by;                  // torso top
  const sink = Math.round((1 - g.neck) * 2);
  const hy = T0 - 5 + sink + nod;
  const swing = g.swing, reach = g.reach;

  if (g.facing === "down" || g.facing === "up") {
    const back = g.facing === "up";
    const sway = walk ? Math.round(s * 0.8) : 0;
    const hx = Math.round(g.yaw * 1.4) + sway;

    const arms = () => {
      for (const left of [true, false]) {
        const sg = left ? -1 : 1;
        /** x of a point `d` px out from the middle, on this arm's side. */
        const at = (d: number) => (left ? -d - 1 : d);
        const restY = -3 + Math.round((left ? s : -s) * 1.5);
        let d = 6, fy = restY;
        if (swing !== 0 || g.chop) {
          // facing us the blow lands in the middle, low; facing away it goes off past the body
          d = swingAt(g, 6, 7.6, back ? 6 : 2.4);
          fy = swingAt(g, restY, T0 - 4, back ? T0 + 3 : -2);
          const k = g.chop ? (swing + 1) / 2 : Math.max(0, swing);
          d += Math.sin(Math.PI * k) * 1.6; // round the head, never across the eye
        }
        if (reach > 0) { d = lerp(d, back ? 5.6 : 3, reach); fy = lerp(fy, back ? T0 + 3 : -3, reach); }
        // tucked, the fists rest on the knees
        d = lerp(6, d, g.arms); fy = lerp(-3, fy, g.arms);
        arm(p, at(6) + sway, T0 + 3, at(Math.round(d)) + (Math.abs(swing) < 0.5 ? sway : 0), Math.min(-2, Math.round(fy)), c, sg < 0 !== back, left ? 0 : -1);
      }
    };
    // facing away, anything driven forward is on the far side of the body
    const behind = back && (swing < 0 || reach > 0);

    // knees, when it is crouched
    if (crouch) { block(p, -7, -5, 4, 4, back ? clayFar(c) : clayNear(c)); block(p, 3, -5, 4, 4, back ? clayNear(c) : clayFar(c)); }
    const spread = crouch ? 1 : 0;
    // legs: short square posts on iron-shod block feet
    const leg = (lx: number, lift: number, lit: boolean) => {
      block(p, lx, -L - 1 - lift, 4, L, lit ? clayNear(c) : clayFar(c));
      block(p, lx - (lx < -2 ? 1 + spread : -spread), -3 - lift, 5, 3, ironTone(c, true));
    };
    leg(-4, liftA, !back); leg(0, liftB, back);
    if (behind) arms();
    // torso: one square block
    const tx = -5 + sway;
    block(p, tx, T0, 10, Th, clayNear(c));
    p.p(tx + 2, T0 + 2, c.h);
    // the belt: a riveted iron band
    p.r(tx + 1, T0 + 5, 8, 2, FE.m); p.r(tx + 1, T0 + 5, 8, 1, FE.l);
    p.p(tx + 2, T0 + 6, FE.h); p.p(tx + 7, T0 + 6, FE.h);
    if (!back) {
      // the hatch is the belt's buckle: an iron frame round the core window; the stencil beside it
      p.o(tx + 3, T0 + 2, 4, 4, FE.m, c.o); p.p(tx + 3, T0 + 2, FE.h); p.p(tx + 6, T0 + 5, FE.d);
      coreWindow(p, tx + 4, T0 + 3, 2, 2, g);
      p.r(tx + 1, T0 + 2, 1, 2, OCH); p.p(tx + 1, T0 + 4, OCH_D);
      p.p(tx + 8, T0 + 3, c.c); p.p(tx + 7, T0 + 2, c.c); // a hairline chip
    } else {
      // the vent plate: slats the core's heat shows through
      p.o(tx + 2, T0 + 2, 6, 5, FE.d, c.o);
      const v = coreCols(g.gem, g.core * 0.6);
      for (const gx of [3, 5]) { if (v) p.g(tx + gx, T0 + 3, 1, 3, v.c); else p.r(tx + gx, T0 + 3, 1, 3, HOLE); }
      p.p(tx + 7, T0 + 3, FE.l); p.p(tx + 7, T0 + 5, FE.m); p.p(tx + 2, T0 + 2, FE.l);
      p.p(tx + 8, T0 + 2, c.c);
    }
    // the head: a low square block with iron clamps for ears
    ring(p, hx, hy, g.neck);
    block(p, -5 + hx, hy, 10, 6, clayNear(c));
    p.r(-5 + hx, hy + 2, 1, 3, FE.l); p.r(4 + hx, hy + 2, 1, 3, FE.d); p.p(-5 + hx, hy + 2, FE.h);
    if (!back) {
      p.r(-3 + hx, hy + 1, 6, 1, FE.m); // the iron brow
      visor(p, -3 + hx, hy + 2, 6, Math.round(2 + g.yaw * 1.6), g);
    } else {
      p.r(-3 + hx, hy + 3, 6, 1, c.d); p.p(-3 + hx, hy + 2, FE.m); p.p(2 + hx, hy + 2, FE.m); // the cast seam, two bolts
    }
    if (!behind) arms();
    return;
  }

  // ---- side view (drawn facing right; flipped for left)
  p.flip = g.facing === "left";
  // it leans back into the wind-up and its weight follows the blow through
  const lean = crouch ? 1 : swing > 0.5 ? -1 : swing < -0.5 ? 1 : 0;
  const stride = walk ? Math.round(-Math.cos(g.phase) * 2.5) : 0;
  const armAt = (far: boolean) => {
    const sx = (far ? 0 : -1) + lean, sy = T0 + 3;
    // the angle from hanging (0), forward positive; up and over is past a half turn
    let a = (far ? -1 : 1) * (walk ? Math.cos(g.phase) * 0.55 : 0) + 0.14, len = 6;
    if (swing !== 0 || g.chop) {
      // it rises behind the back (so the eye stays clear), then comes over the top and down in front
      a = g.chop ? lerp(1.0, Math.PI * 1.17, (swing + 1) / 2) : swing >= 0 ? lerp(a, -Math.PI * 0.83, swing) : lerp(a, 1.0, -swing);
      len = swingAt(g, 6, 8, 7.6);
    }
    if (reach > 0) { a = lerp(a, 1.45, reach); len = lerp(len, 7, reach); }
    let fx = sx + Math.sin(a) * len, fy = sy + Math.cos(a) * len;
    fx = lerp(lean + (far ? 5 : 4), fx, g.arms); fy = lerp(-3, fy, g.arms);
    arm(p, sx, sy, Math.round(fx), Math.min(-2, Math.round(fy)), c, !far);
  };
  armAt(true);
  // legs
  if (crouch) {
    // sat back on its haunches: a square thigh block forward, the flat foot out front
    block(p, -3, -6, 8, 4, clayFar(c));
    block(p, -5, -3, 5, 3, ironTone(c, false));
    block(p, 0, -3, 7, 3, ironTone(c, true));
  } else {
    block(p, -2 - stride, -L - 1 - liftB, 4, L, clayFar(c));
    block(p, -3 - stride, -3 - liftB, 6, 3, ironTone(c, false));
    block(p, -2 + stride, -L - 1 - liftA, 4, L, clayNear(c));
    block(p, -2 + stride, -3 - liftA, 6, 3, ironTone(c, true));
  }
  // the vent plate on its back, the torso, the hatch edge on its front
  p.o(-6 + lean, T0 + 2, 3, 5, FE.d, c.o);
  { const v = coreCols(g.gem, g.core * 0.55); if (v) p.g(-5 + lean, T0 + 3, 1, 3, v.c); else p.r(-5 + lean, T0 + 3, 1, 3, HOLE); }
  block(p, -4 + lean, T0, 8, Th, clayNear(c));
  p.p(1 + lean, T0 + 2, c.h);
  p.r(-3 + lean, T0 + 5, 6, 2, FE.m); p.r(-3 + lean, T0 + 5, 6, 1, FE.l); p.p(1 + lean, T0 + 6, FE.h);
  p.o(3 + lean, T0 + 2, 3, 4, FE.m, c.o);
  coreWindow(p, 4 + lean, T0 + 3, 1, 2, g);
  p.p(2 + lean, T0 + 3, OCH);
  // head (a turned head can only dip, seen from the side)
  const hyS = hy + Math.round(g.yaw);
  ring(p, lean, hyS, g.neck);
  block(p, -4 + lean, hyS, 8, 6, clayNear(c));
  p.r(-2 + lean, hyS + 2, 2, 3, FE.m); p.p(-1 + lean, hyS + 3, FE.h);
  p.r(1 + lean, hyS + 1, 3, 1, FE.m);
  visor(p, 1 + lean, hyS + 2, 3, 1, g);
  armAt(false);
}

export const BODY_ART: Record<string, BodyArt> = {
  worker: drawWorker,
};

/** The three things a worker body can be doing (see workerAnim.ts for how it moves between them). */
export type WorkerState = "off" | "idle" | "work";
export const workerState = (isPowered: boolean, active: boolean): WorkerState => (!isPowered ? "off" : active ? "work" : "idle");

/** Core glow per state. Idle is deliberately faint: powered, but dormant, not active. */
export const WORKER_CORE: Record<WorkerState, number> = { off: 0, idle: 0.38, work: 1 };

/** The steady pose of a state (no animation in flight). Off and idle are the same crouch, the core aside. */
export function workerPose(state: WorkerState, m: { facing: Facing; phase: number; moving: boolean; t: number; hasCore: boolean; gem?: CoreLook; swing?: number; reach?: number; boot?: number; colors?: BodyColors }): WorkerPose {
  const work = state === "work";
  const core = state === "off" ? 0 : Math.min(1, WORKER_CORE[state] + (m.boot ?? 0) * (1 - WORKER_CORE[state]));
  return {
    facing: m.facing, phase: m.phase, moving: work && m.moving, t: m.t,
    rise: work ? 1 : 0, neck: work ? 1 : 0, yaw: 0, arms: work ? 1 : 0, shake: 0, dip: 0,
    core, hasCore: m.hasCore, gem: m.gem, eye: work ? 1 : 0, swing: work ? m.swing ?? 0 : 0, reach: work ? m.reach ?? 0 : 0, colors: m.colors,
  };
}
