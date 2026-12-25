// The golem's two-arm ground slam, as movement: where the body and both arms are at each moment of it. Pure numbers;
// golem.ts paints them (GolemPose.pound), from every side.
//
// The arms are jointed, not stretched: an upper arm and a forearm of fixed length, posed by two angles. `arm` turns the
// upper arm about the shoulder, from hanging (0) forward (90) to overhead (180). `elbow` is how far the forearm is
// folded past that, always the way an elbow folds: with the arm hanging it brings the fist up in front, and with the
// arm overhead it drops the fist back behind the head. It is never negative, so an elbow cannot bend backwards.
//
// The blow: the golem sinks and steps into a wide stance, heaves both arms up in front of it and overhead, arches back,
// then throws its weight forward from the hips and brings both fists down on the ground ahead, the forearms whipping
// straight as they land. It leans on them for a moment, then pushes itself upright.
import { SLAM_HIT } from "./content/tasks";

export interface SlamPose {
  /** Degrees: the upper arm from hanging, forward and up; the forearm folded on from there. */
  arm: number; elbow: number;
  /** How far the shoulders are ahead of the hips, and the whole body is sunk, px. */
  lean: number; dip: number;
  /** 0 the arms' own width apart .. 1 brought in together in front of the body. */
  grip: number;
  /** 0 feet as they stand .. 1 braced apart; and the foot that steps is this far off the ground, px. */
  stance: number; lift: number;
}

/** Lengths of the upper arm and the forearm to the middle of the fist, px. */
export const UPPER = 6, FORE = 6.5;

type Ease = (k: number) => number;
const smooth: Ease = (k) => k * k * (3 - 2 * k);
const gather: Ease = (k) => k * k;

/** The moments the movement passes through; `ease` is how it is reached from the one before. */
const H = SLAM_HIT;
const BEATS: { k: number; arm: number; elbow: number; lean: number; dip: number; grip: number; ease: Ease }[] = [
  { k: 0, arm: 0, elbow: 12, lean: 0, dip: 0, grip: 0, ease: smooth },
  // sinks, the arms drawn a little back
  { k: H * 0.2, arm: -34, elbow: 68, lean: 1, dip: 2, grip: 0, ease: smooth },
  // heaves them up in front, elbows folded under the weight
  { k: H * 0.46, arm: 88, elbow: 62, lean: 0, dip: 1, grip: 0.7, ease: smooth },
  // overhead, arched back, up on its full height
  { k: H * 0.7, arm: 172, elbow: 40, lean: -2, dip: -1, grip: 0.9, ease: smooth },
  { k: H * 0.84, arm: 180, elbow: 46, lean: -3, dip: -1, grip: 1, ease: smooth },
  // down
  { k: H, arm: 46, elbow: 4, lean: 5, dip: 3, grip: 1, ease: gather },
  { k: H + 0.16, arm: 46, elbow: 4, lean: 5, dip: 3, grip: 1, ease: smooth },
  // up off its fists
  { k: H + 0.32, arm: 22, elbow: 34, lean: 2, dip: 1, grip: 0.4, ease: smooth },
  { k: 1, arm: 0, elbow: 12, lean: 0, dip: 0, grip: 0, ease: smooth },
];
/** When the arms start down, as a fraction of the slam. */
export const SLAM_FALL = H * 0.84;

const span = (k: number, a: number, b: number) => Math.max(0, Math.min(1, (k - a) / (b - a)));

/** The slam at `k`, the fraction of it gone by (0..1). */
export function slamAt(k: number): SlamPose {
  k = Math.max(0, Math.min(1, k));
  let i = 1;
  while (i < BEATS.length - 1 && k > BEATS[i].k) i++;
  const a = BEATS[i - 1], b = BEATS[i], e = b.ease(span(k, a.k, b.k));
  const mix = (p: number, q: number) => p + (q - p) * e;
  // a step out into the stance as it sinks, and back in as it straightens up
  const out = span(k, 0.03, 0.12), back = span(k, 0.84, 0.95);
  return {
    arm: mix(a.arm, b.arm), elbow: mix(a.elbow, b.elbow), lean: mix(a.lean, b.lean), dip: mix(a.dip, b.dip), grip: mix(a.grip, b.grip),
    stance: smooth(out) - smooth(back), lift: 1.6 * (Math.sin(Math.PI * out) + Math.sin(Math.PI * back)),
  };
}

/** Where the elbow and the fist are from the shoulder: `f` px ahead of it, `z` px above it. */
export function slamArm(s: SlamPose): { elbow: { f: number; z: number }; fist: { f: number; z: number } } {
  const u = (s.arm * Math.PI) / 180, v = u + (s.elbow * Math.PI) / 180;
  const elbow = { f: UPPER * Math.sin(u), z: -UPPER * Math.cos(u) };
  return { elbow, fist: { f: elbow.f + FORE * Math.sin(v), z: elbow.z - FORE * Math.cos(v) } };
}
