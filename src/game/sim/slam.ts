// The golem's heavy attack: both arms raised overhead and brought down on the ground together. Unlike the punch
// (sim/punch.ts) it is a Task, so the body stands still for it: thrown on the move, the golem stops where it is first.
// The blow is sim/tasks.ts (op "slam"), its numbers content/combat.ts (golemSlam, SLAM_WORK) and content/tasks.ts
// (SLAM_HIT, SLAM_RADIUS), its look golemSlam.ts. Pure sim.
import { capable } from "../content/actors";
import { FLAGS } from "../content/flags";
import { SLAM_TASK } from "../content/interactions";
import { actorHasFlag, type Actor } from "../world/world";
import { beginTask } from "./tasks";

/** It takes two arms. */
export const canSlam = (a: Actor) => capable(a, "attack") && actorHasFlag(a, FLAGS.golemArm);

/** Begin a slam, if the golem can: whatever it was doing with its feet, or a punch in the air, stops for it. */
export function requestSlam(a: Actor): boolean {
  if (a.task || !canSlam(a)) return false;
  delete a.punch;
  a.moving = false; a.sprinting = false;
  beginTask(a, SLAM_TASK); // (which stops it dead)
  return true;
}
