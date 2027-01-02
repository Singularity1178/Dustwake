// F (the `tend` key): see to what is round the golem. What is damaged comes first, then what lies on the floor. With
// neither in reach nothing happens, and nothing is said: it is there for whoever wants it, and asks for no attention.
import { durabilityOf, isDamaged } from "../content/durability";
import { BUILD_REACH } from "../content/build";
import { TS } from "../content/tiles";
import type { Area, PropInst } from "../world/area";
import { areaOf, type Actor, type World } from "../world/world";
import { workSpot } from "./construct";
import { orderRepair, repairCheck } from "./durability";
import { startCleaning } from "./mess";

/** The damaged buildable nearest to `a` that it could repair from where it stands (ties by id). */
export function repairable(area: Area, a: Actor): PropInst | undefined {
  const m = (BUILD_REACH + 1) * TS + area.propMargin;
  let best: PropInst | undefined, least = Infinity;
  for (const p of area.propsIn(a.x - m, a.y - m, a.x + m, a.y + m)) {
    if (!durabilityOf(p.kind) || !isDamaged(p) || repairCheck(a, area, p)) continue;
    const at = workSpot(p, a), d = Math.hypot(at.x - a.x, at.y - a.y);
    if (d < least - 1e-9 || (d < least + 1e-9 && best && p.id < best.id)) { best = p; least = d; }
  }
  return best;
}

/** What `a` set to, if anything. */
export function tend(w: World, a: Actor): "repair" | "clean" | null {
  if (a.task || a.queue.length) return null;
  const p = repairable(areaOf(w, a), a);
  if (p) return orderRepair(w, a, p.id) ? "repair" : null;
  return startCleaning(w, a) ? "clean" : null;
}
