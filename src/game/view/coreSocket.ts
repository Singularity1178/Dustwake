// The aether core and the socket in the middle of the halls' circle (the black hole in its dais, circle.ts). Set down
// over it, the core floats; as the first jump opens it rises, drives down into the socket and stays there, powering
// the rune from its own middle, which is then clear to be stood on. Presentation only: whether it is home, and the
// clock it goes in on, are the sim's (sim/ritual.ts, content/tasks.ts: CORE_SLOT).
import type { Sprite } from "../util";
import { clamp, lerp } from "../util";
import { CORE_SLOT } from "../content/tasks";

/** How far above its floating rest the core rises before it drives down, px. */
const LIFT = 7;
/** The ground line it sinks behind, below the circle's middle (px): the near lip of the socket. */
const LIP = 2;
/** How long the surge of power through the carvings lasts once it is home, seconds, and how far it reaches, px. */
export const SURGE_DUR = 1.1;
const SURGE_REACH = 62;

const smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export interface CorePose {
  /** Where the sprite's foot is, relative to the circle's middle. */
  y: number;
  /** Its width as a share of the whole: it narrows to pass into the hole. */
  wide: number;
  /** Extra light on it, 0..1, as it gathers itself. */
  flare: number;
}

/**
 * The core before it is home. `t` is the seconds into the first jump's channel (null: no jump under way), `now` the
 * presentation clock, `active` whether the circle is lit (it rides a little higher then).
 */
export function corePose(t: number | null, now: number, active: boolean): CorePose {
  const S = CORE_SLOT, rest = -4 + (active ? -3 : 0), bob = Math.sin(now * 2) * 1.5;
  if (t === null || t < S.lift) return { y: rest + Math.round(bob), wide: 1, flare: 0 };
  const up = smooth((t - S.lift) / (S.drop - S.lift));
  if (t < S.drop) return { y: Math.round(rest + bob * (1 - up) - LIFT * up), wide: 1, flare: up };
  // down, gathering speed, until its crown is under the lip
  const k = clamp((t - S.drop) / (S.seat - S.drop), 0, 1) ** 2;
  return { y: Math.round(lerp(rest - LIFT, LIP + 15, k)), wide: lerp(1, 0.45, clamp(k * 1.6, 0, 1)), flare: 1 };
}

/** The core above (or on its way into) the socket at screen (x, y): whatever has passed the lip is not drawn. */
export function drawLooseCore(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, s: Sprite, x: number, y: number, pose: CorePose, now: number) {
  const dy = y + pose.y - s.ay, rows = Math.min(s.h, y + LIP - dy), w = Math.max(1, Math.round(s.w * pose.wide));
  if (rows > 0) {
    const dx = x - Math.round(s.ax * pose.wide);
    sc.drawImage(s.a, 0, 0, s.w, rows, dx, dy, w, rows);
    ec.drawImage(s.e, 0, 0, s.w, rows, dx, dy, w, rows);
    if (pose.flare > 0) {
      ec.globalCompositeOperation = "lighter"; ec.globalAlpha = 0.6 * pose.flare;
      ec.drawImage(s.e, 0, 0, s.w, rows, dx, dy, w, rows);
      ec.globalAlpha = 1; ec.globalCompositeOperation = "source-over";
    }
  }
  // sparks drawn in around it as it gathers itself
  if (pose.flare > 0) for (let i = 0; i < 10; i++) {
    const a = i * 0.628 + now * (i & 1 ? 5 : -4), r = 5 + ((i * 7 + now * 22) % 9);
    const px = Math.round(x + Math.cos(a) * r), py = Math.round(y + Math.min(LIP, pose.y - 7) + Math.sin(a) * r * 0.7);
    ec.globalAlpha = pose.flare * (1 - (r - 5) / 11); ec.fillStyle = i % 3 ? "#8aeeff" : "#ffffff"; ec.fillRect(px, py, 1, 1);
  }
  ec.globalAlpha = 1;
}

/** The seated core's face, row by row from three pixels above the socket's middle: half widths. */
const FACE = [0, 1, 2, 3, 2, 1, 0] as const;

/**
 * The core home in its socket, flush with the dais, at screen (x, y): the crystal's facets filling the hole, its
 * light running into the ring round it, and, for a moment after it lands (`surge` 1 -> 0), a wave of power going out
 * through every carving (`carved`, relative to the middle).
 */
export function drawSeatedCore(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, x: number, y: number, now: number, surge: number, carved: readonly { x: number; y: number }[]) {
  const pulse = 0.5 + 0.5 * Math.sin(now * 3);
  FACE.forEach((half, row) => {
    const dy = row - 3;
    for (let dx = -half; dx <= half; dx++) {
      const col = dx === -1 && dy === -1 ? "#ffffff" : Math.abs(dx) === half ? (dy < 0 ? "#b8f6ff" : "#3a94dc") : dy <= 0 ? (dx <= 0 ? "#8aeeff" : "#3cb4f0") : dx <= 0 ? "#2a8ee0" : "#1a62b4";
      sc.fillStyle = col; sc.fillRect(x + dx, y + dy, 1, 1);
      ec.globalAlpha = 0.75 + 0.25 * pulse; ec.fillStyle = col; ec.fillRect(x + dx, y + dy, 1, 1);
    }
  });
  // the four corners of the socket the facets leave: its walls, lit from within
  for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) { sc.fillStyle = "#143a66"; sc.fillRect(x + dx, y + dy, 1, 1); ec.globalAlpha = 0.5; ec.fillStyle = "#143a66"; ec.fillRect(x + dx, y + dy, 1, 1); }
  ec.globalCompositeOperation = "lighter";
  const front = 3 + SURGE_REACH * smooth(1 - surge);
  for (const p of carved) {
    const r = Math.hypot(p.x, p.y);
    const fed = r < 12.5 ? 0.3 + 0.25 * pulse : 0;
    const wave = surge > 0 ? clamp(1 - Math.abs(r - front) / 7, 0, 1) * Math.min(1, surge * 2.5) : 0;
    const a = Math.max(fed, wave);
    if (a <= 0) continue;
    ec.globalAlpha = a; ec.fillStyle = wave > fed ? "#d8fcff" : "#40c8f0"; ec.fillRect(x + p.x, y + p.y, 1, 1);
  }
  ec.globalAlpha = 1; ec.globalCompositeOperation = "source-over";
}
