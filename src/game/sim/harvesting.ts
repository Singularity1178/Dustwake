import { harvestDefOf } from "../content/harvest";
import type { ItemId } from "../content/items";
import { SLAM_WORK, slamming } from "../content/combat";
import type { Area, PropInst } from "../world/area";
import type { Actor } from "../world/world";
import { harvestPower } from "./actorStats";
import { toolBonus } from "./tools";

/**
 * The harvestable props a blow at (x, y) reaches: every standing tree, rock,
 * log or stump with some part of its footprint (its collision box, or just its anchor if
 * it has none) within `radius` of the blow. The golem's own position is
 * irrelevant, as for every slam target. Nearest first, ties by id, so the order
 * is deterministic. Props with nothing left to harvest are left out.
 */
export function harvestReach(area: Area, x: number, y: number, radius: number): PropInst[] {
  const found: { p: PropInst; d2: number }[] = [];
  const reach = Math.abs(radius) + area.propMargin;
  for (const p of area.propsIn(x - reach, y - reach, x + reach, y + reach)) {
    if (!harvestDefOf(p)) continue;
    const b = p.box ?? [p.x, p.y, p.x, p.y];
    const dx = Math.max(b[0] - x, 0, x - b[2]), dy = Math.max(b[1] - y, 0, y - b[3]);
    const d2 = dx * dx + dy * dy;
    if (d2 <= radius * radius) found.push({ p, d2 });
  }
  return found.sort((a, b) => a.d2 - b.d2 || (a.p.id < b.p.id ? -1 : 1)).map((f) => f.p);
}

/** One blow's entitlement, shared by the effect and the job's capacity check. */
export function harvestStep(a: Actor, p: PropInst) {
  // The right tool, fitted or wielded, multiplies the blow (content/tools.ts); bare fists do the base work, and a slam that of several punches.
  const def = harvestDefOf(p), power = harvestPower(a) * (1 + toolBonus(a, def?.tool)) * (slamming(a) ? SLAM_WORK : 1);
  if (!def || !Number.isFinite(power) || power <= 0) return null;
  if (def.oneBlow) return { damage: def.hp, depleted: true, rewards: [{ ...def.perHit }] };
  const before = Math.min(def.hp, p.dmg);
  const after = Math.min(def.hp, Math.round((before + power) * 1e9) / 1e9);
  if (after <= before) return null;
  const depleted = after >= def.hp, rewards = new Map<ItemId, number>();
  const units = Math.floor(after * def.perHit.n + 1e-9) - Math.floor(before * def.perHit.n + 1e-9);
  if (units) rewards.set(def.perHit.item, units);
  if (depleted && def.final) rewards.set(def.final.item, (rewards.get(def.final.item) ?? 0) + def.final.n);
  return { damage: after - before, depleted, rewards: [...rewards].map(([item, n]) => ({ item, n })) };
}