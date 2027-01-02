// What can be ridden or driven, and where on it whoever does sits (data). Pure; no DOM, no World.
//
// A RIDER IS NEVER PART OF THE ANIMAL. The beast is one actor with its own sprite and whoever is on it is another with
// theirs: the rider's painter only has to have the pose, and the seat says where that goes. So anybody can be put on
// anything here, and a new kind of NPC needs no new horse. Docs: docs/sim/riding.md.
import type { FolkPose } from "../sim/folk";
import type { Facing } from "../golem";

export interface SeatDef {
  /** How somebody sits there: astride, or on a bench with the reins in hand. */
  pose: Extract<FolkPose, "ride" | "rein">;
  /** How high over the ground they sit (px). What its stride adds to that is the painter's (beastArt.ts: strideOf). */
  up: number;
  /** How far in front of its middle, seen from the side (px). */
  ahead: number;
  /** The way it faces when it is nearer to the viewer than whoever is on it: a horse's neck as it comes down the screen, a wagon's cover as it goes up it. */
  hides: Facing;
  /** How much higher they show as it goes up the screen: a bench is at the far end of a wagon then (px). Default 0. */
  far?: number;
}

/** By content/actors.ts row. What is not here cannot be ridden. */
export const SEATS: Readonly<Record<string, SeatDef>> = {
  horse: { pose: "ride", up: 17, ahead: -1, hides: "down" },
  mule: { pose: "ride", up: 16, ahead: -1, hides: "down" },
  wagon: { pose: "rein", up: 15, ahead: 14, hides: "up", far: 2 },
  cart: { pose: "rein", up: 12, ahead: 9, hides: "up", far: 2 },
  carriage: { pose: "rein", up: 19, ahead: 15, hides: "up", far: 2 },
};
