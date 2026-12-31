// What a body on Auto-Work's Constructing chooses: the site it sees to, and where it gets what that is short of. Pure
// sim and read-only; the order itself is run by sim/jobs.ts (`construct`), the work on a blueprint by sim/construct.ts.
//
//   sites      every blueprint, and everything marked to be taken apart, in the places the golem has been that the body
//              can get to: the nearest in its own area, else one in another. A blueprint is only gone to when something
//              can be done there now: the body carries some of what is missing, or some of it is to be had. It need not
//              be all of it: what there is goes in, and the rest is waited for.
//   materials  as much as can be had of everything missing is fetched before the body sets to, from storage chests and
//              from stacks lying loose, wherever it can get to: the nearest first.
//   others     what is already on its way to a site with somebody else is not brought twice, and nobody sets out for a
//              loose stack another is after. So several bodies share a big job, or go to different ones.
import { BLUEPRINT_KIND, isBlueprint, planOf, type Cost } from "../content/build";
import type { ItemId } from "../content/items";
import { PROPS, propDef, propReach } from "../content/props";
import { isBroken } from "../content/durability";
import type { Area, PropInst } from "../world/area";
import { knownAt } from "../world/discovery";
import type { PropRef, Supply } from "../world/jobs";
import type { Actor, World } from "../world/world";
import { condemned } from "./build";
import { lacking, workReach, workSpots } from "./construct";
import { countItem, roomFor } from "./inventory";
import { reachable } from "./navigation";
import { canReach } from "./orders";

/** How near a body comes to a loose stack before it reaches for it (px). */
export const LOOSE_REACH = 14;
const STORES = Object.keys(PROPS).filter((k) => PROPS[k].storage);

/** Is there still something to do about this prop: a blueprint to build, or a thing to take apart? */
export const isSite = (p: PropInst | undefined): p is PropInst => !!p && (planOf(p) !== null || condemned(p));

const same = (r: PropRef | undefined, q: PropRef) => r?.area === q.area && r.prop === q.prop;
/** Everyone else at work on a site just now. */
const othersAt = (w: World, a: Actor, ref: PropRef) => w.actors.filter((b) => b.id !== a.id && b.job?.status === "running" && same(b.job.site, ref));

/** The places a body can work or fetch in: its own area, then every other the golem has been in that it can get to. */
function places(w: World, a: Actor): Area[] {
  const ids = [a.area, ...[...w.discovered.keys()].sort().filter((id) => id !== a.area)];
  return ids.flatMap((id) => { const area = w.areas.get(id); return area && w.discovered.has(id) && (id === a.area || canReach(w, a, id)) ? [area] : []; });
}
const byDistance = (from: { x: number; y: number }) => (p: { x: number; y: number; id: string }, q: { x: number; y: number; id: string }) =>
  Math.hypot(p.x - from.x, p.y - from.y) - Math.hypot(q.x - from.x, q.y - from.y) || (p.id < q.id ? -1 : 1);

/** What a blueprint lacks beyond what others are already bringing it. */
function wanting(w: World, a: Actor, ref: PropRef, p: PropInst): Cost[] {
  const coming = new Map<ItemId, number>(), add = (item: ItemId, n: number) => coming.set(item, (coming.get(item) ?? 0) + n);
  for (const b of othersAt(w, a, ref)) {
    for (const s of b.inventory) if (s) add(s.item, s.n);
    if (b.job!.fetch) add(b.job!.fetch.item, b.job!.fetch.n);
  }
  return lacking(p).map((c) => ({ item: c.item, n: c.n - (coming.get(c.item) ?? 0) })).filter((c) => c.n > 0);
}

// ---------------------------------------------------------------- materials
/** Where a supply is to be reached, or null once there is none of it there any more. */
export function supplySpot(w: World, s: Supply): { x: number; y: number; range: number } | null {
  const area = w.areas.get(s.area);
  if (s.loose) { const l = area?.looseItem(s.loose); return l && !l.taken && l.item === s.item ? { x: l.x, y: l.y, range: LOOSE_REACH } : null; }
  const p = s.prop ? area?.prop(s.prop) : undefined;
  return p?.inventory && !isBroken(p) && countItem({ inventory: p.inventory }, s.item) > 0 ? { x: p.x, y: p.y, range: propReach(p.kind) + 2 } : null;
}

/** The nearest place `a` can get some of `item` (`n`: how much there is). Null: there is none to be had. */
export function findSupply(w: World, a: Actor, item: ItemId, skip: ReadonlySet<string>): Supply | null {
  const spoken = new Set(w.actors.flatMap((b) => (b.id !== a.id && b.job?.fetch?.loose ? [`${b.job.fetch.area}/${b.job.fetch.loose}`] : [])));
  for (const area of places(w, a)) {
    const found: { x: number; y: number; id: string; s: Supply }[] = [];
    for (const kind of STORES) for (const p of area.propsOfKind(kind)) {
      if (isBroken(p)) continue;
      const n = countItem({ inventory: p.inventory ?? [] }, item);
      if (n > 0) found.push({ x: p.x, y: p.y, id: p.id, s: { area: area.id, prop: p.id, item, n } });
    }
    for (const l of area.loose) if (!l.taken && l.item === item && !spoken.has(`${area.id}/${l.id}`)) found.push({ x: l.x, y: l.y, id: l.id, s: { area: area.id, loose: l.id, item, n: l.n ?? 1 } });
    const here = area.id === a.area;
    const pick = found.filter((f) => !skip.has(`${area.id}/${f.id}`) && knownAt(w, area, f.x, f.y)).sort(byDistance(here ? a : area.start))
      .find((f) => !here || reachable(w, a, supplySpot(w, f.s)!));
    if (pick) return pick.s;
  }
  return null;
}

/** What to fetch next for the blueprint `p`: the nearest to be had of anything it wants that `a` does not carry enough of yet. Null: that is all there is, or all it has room for. */
export function nextFetch(w: World, a: Actor, ref: PropRef, p: PropInst, skip: ReadonlySet<string>): Supply | null {
  let best: Supply | null = null, bd = Infinity;
  for (const c of wanting(w, a, ref, p)) {
    const n = Math.min(c.n - countItem(a, c.item), roomFor(w, a, c.item)), s = n > 0 ? findSupply(w, a, c.item, skip) : null;
    if (!s) continue;
    const at = supplySpot(w, s)!, d = s.area === a.area ? Math.hypot(at.x - a.x, at.y - a.y) : Infinity;
    if (!best || d < bd) { best = { ...s, n: Math.min(n, s.n) }; bd = d; }
  }
  return best;
}

// ---------------------------------------------------------------- sites
export interface SiteChoice {
  ref: PropRef | null;
  /** Where to stand at it, if there is a choice. */
  at?: { x: number; y: number };
  /** With none to go to: some blueprint waits only for materials there are none of; for some there are, but the pack has no room for them. */
  short: boolean; full: boolean;
}
/** The next site for `a` to see to. `skip`: those it has just failed at. */
export function findSite(w: World, a: Actor, skip: ReadonlySet<string>): SiteChoice {
  const had = new Map<ItemId, boolean>();
  const toBeHad = (item: ItemId) => { if (!had.has(item)) had.set(item, !!findSupply(w, a, item, skip)); return had.get(item)!; };
  let short = false, full = false;
  for (const area of places(w, a)) {
    const here = area.id === a.area;
    const sites = [...area.propsOfKind(BLUEPRINT_KIND.floor), ...area.propsOfKind(BLUEPRINT_KIND.wall), ...area.marked()]
      .filter((p) => isSite(p) && !skip.has(`${area.id}/${p.id}`)).sort(byDistance(here ? a : area.start));
    for (const p of sites) {
      const ref = { area: area.id, prop: p.id };
      if (isBlueprint(p)) {
        const need = wanting(w, a, ref, p);
        if (!need.length) continue; // others have it in hand
        if (!need.some((c) => countItem(a, c.item) > 0)) {
          const got = need.filter((c) => toBeHad(c.item));
          if (!got.length) { short = true; continue; }
          if (!got.some((c) => roomFor(w, a, c.item) > 0)) { full = true; continue; }
        }
      } else if (othersAt(w, a, ref).length) continue;
      // (a wall is taken down from a side the body can get to: which one goes with the order)
      const spot = here ? workSpots(area, p).find((s) => reachable(w, a, { ...s, range: workReach(p) })) : workSpots(area, p)[0];
      if (!spot) continue;
      return { ref, ...(propDef(p.kind).tile ? { at: spot } : {}), short, full };
    }
  }
  return { ref: null, short, full };
}
