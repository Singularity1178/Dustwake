// Which golem sprite set is drawn (Settings > Display > Graphics > Golem sprites). Presentation only.
//
//   redrawn   golem.ts: the current sprites, walk cycle and slam animation
//   original  golemClassic.ts: the sprites as they were before the retexture (an earlier commit on main)
//
// Both draw the same GolemPose, so everything that draws the golem (the world, the pack's paper doll, the cutscene
// cards, the dormant golem, the vision outline) goes through here and follows the setting at once. Nothing is cached,
// so there is nothing to rebuild when it changes.
import type { Pen } from "./util";
import * as redrawn from "./golem";
import * as original from "./golemClassic";
import type { GolemPose } from "./golem";

export type { Facing, GolemPose } from "./golem";
export type GolemStyle = "redrawn" | "original";

let style: GolemStyle = "redrawn";

export const golemStyle = (): GolemStyle => style;
export function setGolemStyle(s: string) { style = s === "original" ? "original" : "redrawn"; }

export function drawGolem(p: Pen, x: number, y: number, g: GolemPose) {
  (style === "original" ? original : redrawn).drawGolem(p, x, y, g);
}
export function slamPose(k: number): { lift: number; dip: number } {
  return (style === "original" ? original : redrawn).slamPose(k);
}
