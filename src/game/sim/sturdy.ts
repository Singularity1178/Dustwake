// Things that take a great many blows (sim): a prop whose kind has a `strength` (content/props.ts) stands until that
// much damage has been done to it, by any actor; then it gives way and stands open. The damage is the prop's own `dmg`,
// so it is saved with it. Whoever keeps the thing may mend it (sim/justice.ts: the cell door).
import { propDef } from "../content/props";
import { emit, type Actor, type World } from "../world/world";
import type { Area, PropInst } from "../world/area";
import { propBlocks } from "./collision";

/** The nearest sturdy thing a fist at `p` reaches, standing and shut. */
export function sturdyReach(area: Area, p: { x: number; y: number }, radius: number): PropInst | undefined {
  let best: PropInst | undefined, near = radius;
  for (const q of area.props) {
    if (!propDef(q.kind).strength || !q.box || !propBlocks(q)) continue;
    const d = Math.hypot(Math.max(q.box[0] - p.x, 0, p.x - q.box[2]), Math.max(q.box[1] - p.y, 0, p.y - q.box[3]));
    if (d <= near) { near = d; best = q; }
  }
  return best;
}

/** One blow on it. True: that was the last it could take. */
export function strikeSturdy(w: World, by: Actor, area: Area, p: PropInst, damage: number): boolean {
  area.damageProp(p.id, damage);
  const broke = p.dmg >= propDef(p.kind).strength!;
  if (broke) { area.setPropState(p.id, { open: true }); emit(w, { t: "wallBroken", x: p.x, y: p.y }); }
  else emit(w, { t: "withstood", actor: by.id, x: p.x, y: p.y });
  return broke;
}
