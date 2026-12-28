// How the halls' circle glows, by how much of the mana it draws it is getting (sim/ritual.ts: runePower), 0..1.
//
//   short of mana   a STEADY glow, brighter the more it gets, and nothing else: no beat, nothing rising off it. So a
//                   collector or a line that is repaired shows on the floor here, and it never looks as if it worked.
//   enough          it beats, and motes rise from the lines. That difference is the whole message, so keep it.
//   lit (`active`)  the same at full strength: the core is in, the gap is cut, and it will carry.
//
// Presentation only, and pure: the numbers for one moment. view/worldRenderer.ts draws the lines, game.ts runs the light and the motes.
import { clamp, lerp } from "../util";

/** Of the circle's state, what shows (world/area.ts: RitualState). */
interface Lit { active: boolean; actT: number }

/** How fast it takes on what it has just been given: shares of all it draws, a second. */
export const CIRCLE_SWELL = 0.25;
const enough = (power: number) => power > 1 - 1e-6;

/** Its carved lines: how strongly they show, and how much more light lies over them. */
export function circleLines(power: number, r: Lit, t: number): { level: number; over: number } {
  if (r.active) return { level: 0.55 + 0.35 * Math.sin(t * 3) + Math.min(0.3, r.actT * 0.1), over: 0.35 + 0.25 * Math.sin(t * 5) };
  const k = clamp(power, 0, 1);
  if (enough(power)) return { level: 0.62 + 0.2 * Math.sin(t * 3), over: 0.2 + 0.12 * Math.sin(t * 5) };
  return { level: lerp(0.06, 0.6, k), over: 0.2 * k * k };
}

/** The light it gives: how far, how much (both are eased to), and the beat on that. */
export function circleLight(power: number, r: Lit, t: number): { rad: number; int: number; beat: number } {
  if (r.active) return { rad: 270, int: 0.75 + Math.min(1, r.actT / 3) * 0.7, beat: 0.85 + 0.15 * Math.sin(t * 3) };
  const k = clamp(power, 0, 1);
  return { rad: 165, int: lerp(0.24, 0.75, k), beat: enough(power) ? 0.9 + 0.1 * Math.sin(t * 3) : 1 };
}

/** Motes rising off the lines, a second. */
export const circleMotes = (power: number, r: Lit) => (r.active ? 30 : enough(power) ? 10 : 0);
