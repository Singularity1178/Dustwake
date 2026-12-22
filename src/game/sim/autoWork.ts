// What Auto-Work chooses: which work types, in what order, which thing to work next, and where to put what it has
// gathered. Pure sim and read-only; the order itself is run by sim/jobs.ts (the `autoWork` handler).
//
//   order      by the number in the worker's work list, highest first; equal numbers left to right (content/work.ts).
//              Blank, or a work type with no `auto` rule yet, is passed over.
//   source     the first work type that has anything to do wins, even if it is further off than a lower one's work.
//              Within it: the nearest in the worker's own area, else one in another place the golem has been that the
//              worker can get to. As with orders, nothing outside discovered ground is touched. (Constructing has
//              sites and materials in place of sources: sim/constructing.ts.)
//   storage    the nearest storage chest with room (its own area first). With none, it keeps it all in its pack.
import { HARVEST, harvestDefOf } from "../content/harvest";
import { maxStack, type ItemId } from "../content/items";
import { propReach } from "../content/props";
import { capable } from "../content/actors";
import { WORK_TYPES, type WorkTypeDef } from "../content/work";
import { priorityOf, type WorkList } from "../world/workLists";
import { knownAt } from "../world/discovery";
import type { Actor, World } from "../world/world";
import type { PropRef } from "../world/jobs";
import type { PropInst } from "../world/area";
import { canReach, storageOptions } from "./orders";
import { reachable } from "./navigation";
import { harvestStep } from "./harvesting";
import { roomFor } from "./inventory";
import { roomIn } from "./inventoryOps";
import { inventoryHandle, storageRef } from "./storage";

/** Can this body do a work type at all (and is it built)? */
export const canAuto = (a: Actor, t: WorkTypeDef) => !!t.auto && capable(a, t.auto.kind === "construct" ? "build" : "harvest");

/** The work types `a` does by `list`, first to last. */
export function activeWork(a: Actor, list: WorkList): WorkTypeDef[] {
  return WORK_TYPES.map((t, i) => ({ t, i, n: priorityOf(list, t.id) }))
    .filter((x) => x.n > 0 && canAuto(a, x.t))
    .sort((p, q) => q.n - p.n || p.i - q.i)
    .map((x) => x.t);
}

/** Is a prop of this kind that work type's to do? */
export const isWorkOf = (t: WorkTypeDef, kind: string) => t.auto?.kind === "harvest" && HARVEST[kind]?.tool === t.auto.tool;

/** Every item Auto-Work can bring in: what it puts away in storage. (Anything else in the pack stays with the worker.) */
export function autoItems(): Set<ItemId> {
  const out = new Set<ItemId>();
  for (const [kind, d] of Object.entries(HARVEST)) {
    if (!WORK_TYPES.some((t) => isWorkOf(t, kind))) continue;
    out.add(d.perHit.item);
    if (d.final) out.add(d.final.item);
  }
  return out;
}

/** Is it carrying a full stack of something it gathers: time to take it to storage. */
export function carriesLoad(a: Actor): boolean {
  const items = autoItems();
  return a.inventory.some((s) => !!s && items.has(s.item) && s.n >= maxStack(s.item));
}

export const skipKey = (r: PropRef) => `${r.area}/${r.prop}`;

const near = (from: { x: number; y: number }) => (p: { x: number; y: number; id: string }, q: { x: number; y: number; id: string }) =>
  Math.hypot(p.x - from.x, p.y - from.y) - Math.hypot(q.x - from.x, q.y - from.y) || (p.id < q.id ? -1 : 1);

/**
 * The next thing of work type `t` for `a` to work; "full": there is some, but its pack has no room for what it would
 * give; null: nothing it can get to. `skip`: those it has just failed at.
 */
export function findSource(w: World, a: Actor, t: WorkTypeDef, skip: ReadonlySet<string>): PropRef | "full" | null {
  const areas = [a.area, ...[...w.discovered.keys()].sort().filter((id) => id !== a.area)];
  let full = false;
  for (const id of areas) {
    const area = w.areas.get(id);
    if (!area || !w.discovered.has(id) || (id !== a.area && !canReach(w, a, id))) continue;
    const here = id === a.area;
    const candidates = area.props.filter((p) => !!harvestDefOf(p) && isWorkOf(t, p.kind) && !skip.has(`${id}/${p.id}`) && knownAt(w, area, p.x, p.y)).sort(near(here ? a : area.start));
    for (const p of candidates) {
      const hit = harvestStep(a, p);
      if (!hit) continue;
      if (noRoomFor(w, a, p, hit)) { full = true; continue; }
      if (here && !reachable(w, a, { x: p.x, y: p.y, range: propReach(p.kind) + 2 })) continue;
      return { area: id, prop: p.id };
    }
  }
  return full ? "full" : null;
}

/**
 * Is `a`'s pack too full to work this blow? Also so when this one gives nothing yet but there is no room at all for
 * what the thing yields: it must not stand chipping at something it will only have to leave.
 */
export function noRoomFor(w: World, a: Actor, p: PropInst, hit: NonNullable<ReturnType<typeof harvestStep>>): boolean {
  return !roomFor(w, a, harvestDefOf(p)!.perHit.item) || hit.rewards.some((r) => roomFor(w, a, r.item) < r.n);
}

/** Does the storage prop `ref` still stand, with room for `item`? */
export function hasRoom(w: World, ref: PropRef, item: ItemId): boolean {
  if (!w.areas.get(ref.area)?.prop(ref.prop)?.inventory) return false;
  const h = inventoryHandle(w, storageRef(ref.area, ref.prop));
  return !!h && roomIn(h.inventory, h.capacity, item) > 0;
}

/** Something gathered (or picked up for building, and left over) that `a` carries, and the chest to take it to: the nearest with room. Null: nowhere (or nothing). */
export function findStore(w: World, a: Actor, skip: ReadonlySet<string>): { item: ItemId; ref: PropRef } | null {
  const items = new Set([...autoItems(), ...(a.job?.carry ?? [])]);
  const carried = [...new Set(a.inventory.flatMap((s) => (s && items.has(s.item) ? [s.item] : [])))];
  if (!carried.length) return null;
  const chests = storageOptions(w, a).map((o) => o.ref).filter((r) => !skip.has(skipKey(r)));
  const spot = (r: PropRef) => w.areas.get(r.area)!.prop(r.prop)!;
  const dist = (r: PropRef) => (r.area === a.area ? Math.hypot(spot(r).x - a.x, spot(r).y - a.y) : Infinity);
  chests.sort((p, q) => (dist(p) === dist(q) ? 0 : dist(p) - dist(q)));
  for (const item of carried) {
    const ref = chests.find((r) => hasRoom(w, r, item) && (r.area !== a.area || reachable(w, a, { x: spot(r).x, y: spot(r).y, range: propReach(spot(r).kind) + 2 })));
    if (ref) return { item, ref };
  }
  return null;
}
