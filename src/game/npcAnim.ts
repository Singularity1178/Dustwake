// Special NPCs animate on presentation time, including while dialogue stops
// the world. On load the awake flag gives the resting pose; no gesture replays.
import type { DialogueGesture } from "./content/dialogue";
import type { NpcPose } from "./npcArt";
import { clamp } from "./util";

export type NpcFrame = Omit<NpcPose, "facing" | "t"> & { flare: number };
export interface NpcAnim extends Required<NpcFrame> {
  /** Seconds since each cue. The event layer starts these clocks. */
  wakeT: number;
  sleepT: number;
  mendT: number;
}

export interface NpcSpeech {
  gesture?: DialogueGesture;
  /** Listener's position relative to the speaker, in world pixels. */
  dx: number;
  top?: number;
  voice: number;
}

export function initNpcAnim(on: boolean): NpcAnim {
  return {
    awake: +on, eye: +on, flare: 0, voice: 0, reach: 0, targetTop: 0, gaze: 0, bow: 0, offer: 0, holding: false, salute: 0,
    wakeT: 99, sleepT: 99, mendT: 99,
  };
}

const unit = (v: number) => clamp(v, 0, 1);
const ease = (v: number) => v * v * (3 - 2 * v);
const approach = (v: number, target: number, step: number) => v + clamp(target - v, -step, step);

/** Two false starts against wakeSputter's crackles, then a steady light. */
function ignition(t: number) {
  if (t < 0.18) return 0.45 * Math.sin(t * Math.PI / 0.18);
  if (t < 0.43) return 0.72 * Math.sin((t - 0.18) * Math.PI / 0.25);
  return unit((t - 0.43) / 0.15);
}

export function stepNpcAnim(a: NpcAnim, dt: number, on: boolean, speech?: NpcSpeech) {
  const gesture = speech?.gesture;
  a.wakeT += dt; a.sleepT += dt; a.mendT += dt;
  // The eye catches before the body rises. On shutdown the chin drops first,
  // then the shoulders land on the thud and dust at 1.1s (audio.ts, reactions.ts).
  a.awake = on ? unit((a.wakeT - 0.36) / 1.02) : 1 - unit((a.sleepT - 0.34) / 0.82);
  a.eye = on ? ignition(a.wakeT) : 1 - ease(unit(a.sleepT / 0.94));
  a.flare = Math.max(0, a.flare - dt * 1.6, on ? 0.6 - Math.abs(a.wakeT - 0.63) * 6 : 0);
  a.voice = speech?.voice ?? 0;

  // Prepare on "hold still". The repair event finishes the stroke even if
  // the player skips that line; keep contact through the chime at 0.55s.
  if (gesture === "offer") a.mendT = 99; // Esc and a quick return can start the next segment early.
  const contact = a.mendT < 0.86;
  const reach = contact ? 1 : gesture === "mend" ? 0.6 : 0;
  // One hand: on a fast change of page the new stroke takes over at the
  // same speed the previous stroke gives way.
  const stroke = dt / 0.64;
  a.reach = approach(a.reach, on ? reach : 0, contact ? dt / 0.42 : stroke);
  if (speech || !a.reach) a.targetTop = speech?.top ?? 0;
  a.holding = on && gesture === "offer";
  a.offer = approach(a.offer, +a.holding, stroke);
  if (on || a.sleepT > 0.24) a.salute = approach(a.salute, +(on && gesture === "salute"), stroke);

  // Hold the final bow while the hand falls away. The helm shouldn't
  // straighten on the frame the conversation closes.
  if (on || a.sleepT > 0.68) {
    const nod = gesture === "bow" ? 1 : gesture === "listen" ? 0.54 : a.salute > 0.8 ? 0.56 : 0;
    a.bow = approach(a.bow, on ? nod : 0, dt / 0.66);
    a.gaze = approach(a.gaze, speech ? clamp(speech.dx / 12, -1, 1) : 0, dt * 3);
  }
}

/** One conversion for the world, vision and the shadow caster. */
export function npcPose(facing: NpcPose["facing"], t: number, a: NpcFrame): NpcPose {
  return {
    facing, t, awake: ease(unit(a.awake)), eye: a.eye + a.flare, voice: a.voice, gaze: a.gaze, bow: ease(a.bow ?? 0),
    reach: ease(unit(a.reach)), targetTop: a.targetTop, offer: ease(a.offer ?? 0), holding: a.holding, salute: ease(a.salute ?? 0),
  };
}
