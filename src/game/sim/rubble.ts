// Breaking up the halls' fallen stone (T.RUBBLE) with the attack. One blow works one tile: the nearest in reach
// of the fists that can be broken. It takes a pick head on the arm; the falls in AreaData.deepFalls never give.
// Pure sim.
import { TS, T } from "../content/tiles";
import { RUBBLE_HP } from "../content/digging";
import { SLAM_WORK, slamming } from "../content/combat";
import type { Area } from "../world/area";
import { emit, type Actor, type World } from "../world/world";
import { toolBonuses } from "./tools";

export const isDeepFall = (area: Area, tx: number, ty: number) =>
  !!area.base.deepFalls?.some((f) => tx >= f.x && tx < f.x + f.w && ty >= f.y && ty < f.y + f.h);

export interface RubbleHit { tx: number; ty: number; deep: boolean }

/** The rubble tile a blow at (x, y) lands on: the nearest within `radius`, a breakable one before a deep one. */
export function rubbleReach(area: Area, x: number, y: number, radius: number): RubbleHit | null {
  let best: (RubbleHit & { d: number; c: number }) | null = null;
  for (let ty = Math.floor((y - radius) / TS); ty <= Math.floor((y + radius) / TS); ty++)
    for (let tx = Math.floor((x - radius) / TS); tx <= Math.floor((x + radius) / TS); tx++) {
      if (area.tile(tx, ty) !== T.RUBBLE) continue;
      const d = Math.hypot(Math.max(tx * TS - x, 0, x - (tx + 1) * TS), Math.max(ty * TS - y, 0, y - (ty + 1) * TS));
      if (d > radius) continue;
      const deep = isDeepFall(area, tx, ty), c = Math.hypot((tx + 0.5) * TS - x, (ty + 0.5) * TS - y);
      if (!best || (best.deep && !deep) || (best.deep === deep && (d < best.d || (d === best.d && c < best.c)))) best = { tx, ty, deep, d, c };
    }
  return best && { tx: best.tx, ty: best.ty, deep: best.deep };
}

/** A blow's share on fallen stone. Changes nothing without a pick head, or on a deep fall. Pick heads on both arms stack. */
export function strikeRubble(w: World, a: Actor, area: Area, hit: RubbleHit) {
  const { tx, ty } = hit, x = tx * TS + 8, y = ty * TS + 8, heads = toolBonuses(a, "pickaxe");
  if (!heads.length || hit.deep) {
    emit(w, { t: "withstood", actor: a.id, x, y, tx, ty });
    if (heads.length) emit(w, { t: "message", text: "THIS FALL RUNS TOO DEEP. THE PICK CANNOT CLEAR IT" });
    return;
  }
  // every pick head on the arms lands its own share of the blow
  area.damageTile(tx, ty, heads.reduce((s, b) => s + 1 + b, 0) * (slamming(a) ? SLAM_WORK : 1));
  const cleared = (area.tileDmg.get(ty * area.w + tx) ?? 0) >= RUBBLE_HP;
  if (cleared) {
    area.setTile(tx, ty, T.FLOOR);
    // a heap standing on this tile (the stair fall's outliers in the Vestibule) goes with it
    for (const p of [...area.props]) {
      const b = p.box;
      if (p.kind === "rockpile" && b && b[2] > tx * TS && b[0] < (tx + 1) * TS && b[3] > ty * TS && b[1] < (ty + 1) * TS && !isDeepFall(area, Math.floor(p.x / TS), Math.floor((p.y - 1) / TS))) area.removeProp(p.id);
    }
  }
  emit(w, { t: "rubbleHit", actor: a.id, x, y, tx, ty, cleared });
}
