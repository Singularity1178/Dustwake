// How the plan of a wall is drawn on its tile: joined to the walls beside it, those that stand and those that are only
// planned, so a row of blueprints reads as the wall it will be. Presentation only.
import { RECIPES } from "../content/build";
import { STEP, type Side } from "../content/facing";
import { TS, isWallMassT } from "../content/tiles";
import { WALL_JOINS } from "../art/wallSprite";
import { propTile } from "../sim/build";
import type { Area } from "../world/area";

/** The `v` (art/wallSprite.ts) of recipe `recipe`'s wall on this tile, or undefined for what is no wall. `also`: tiles that are being laid out, and count as planned. */
export function wallPlan(area: Area, recipe: string, tx: number, ty: number, also?: ReadonlySet<string>): number | undefined {
  const style = RECIPES[recipe]?.wall;
  if (style === undefined) return undefined;
  let v = style;
  for (const d of Object.keys(STEP) as Side[]) {
    const x = tx + STEP[d][0], y = ty + STEP[d][1];
    if (isWallMassT(area.tile(x, y)) || also?.has(`${x},${y}`) || planned(area, x, y)) v |= WALL_JOINS[d];
  }
  return v;
}
function planned(area: Area, tx: number, ty: number): boolean {
  return area.propsIn(tx * TS, ty * TS, (tx + 1) * TS, (ty + 1) * TS).some((p) => {
    const t = propTile(p);
    return t.tx === tx && t.ty === ty && !!p.recipe && RECIPES[p.recipe]?.wall !== undefined;
  });
}
