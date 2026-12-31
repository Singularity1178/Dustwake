// Damage to buildables and its repair (sim). How many hit points a thing has, and whether it ends up broken or gone, is
// content/durability.ts; how it looks, art/damage.ts; the whole of it, docs/sim/durability.md. No DOM.
//
//   hurt     `hurtBuildable`, whoever or whatever does it. The golem's fists get here through sim/tasks.ts: strike.
//            A thing that `breaks` stops at no hit points and stays where it is; one that is `destroyed` is taken out of
//            the world, and what was in it or resting on it is left on the ground. Nothing is ever lost with it but the thing.
//   broken   nothing asks for permission twice: whatever a thing is for is refused where it is done (`working`), and it
//            offers itself to E only to say that it is broken (sim/interact.ts).
//   repair   free, by hand, a stroke at a time (the `repair` task). Walking off or striking leaves it as far as it has
//            got (sim/step.ts).
import { REPAIR, durabilityOf, isBroken, isDamaged, maxHpOf } from "../content/durability";
import { roomIn } from "../content/mana";
import { BUILD_REACH, isBlueprint } from "../content/build";
import { TS, T } from "../content/tiles";
import { propDef } from "../content/props";
import { capable } from "../content/actors";
import type { Target, TaskSpec } from "../content/tasks";
import { areaOf, emit, type Actor, type World } from "../world/world";
import type { Area, PropInst } from "../world/area";
import { hungOn, propTile } from "./build";
import { groundNear, workSpot } from "./construct";
import { spawnLoose, tossFrom } from "./inventory";
import { harvestPower, powered } from "./actorStats";
import { lineOfSight } from "./navigation";
import { actorMessage } from "./messages";
import { beginTask, enqueueTask, faceTo } from "./tasks";
import type { Box } from "./reach";

export const REPAIR_TEXT = {
  gone: "THERE IS NOTHING THERE TO REPAIR",
  whole: "THERE IS NOTHING WRONG WITH IT",
  far: "STEP UP TO IT TO REPAIR IT",
  buried: "CLEAR THE FALL OFF IT FIRST",
  unable: "YOU CAN'T REPAIR THAT NOW",
  busy: "FINISH WHAT YOU ARE DOING FIRST",
} as const;

/** The prop, if it is there and not broken: what anything that puts it to use asks for. */
export const working = (p: PropInst | undefined): PropInst | undefined => (p && !isBroken(p) ? p : undefined);

// ---------------------------------------------------------------- damage
/** What of a thing a fist can meet: its footprint; the front of what hangs on a wall; its tile, for what lies flat. */
function bodyBox(p: PropInst): Box {
  if (propDef(p.kind).wallMounted) return p.dir === "n" ? [p.x - 6, p.y - 8, p.x + 6, p.y] : p.dir === "e" ? [p.x, p.y - 14, p.x + 8, p.y] : p.dir === "w" ? [p.x - 8, p.y - 14, p.x, p.y] : [p.x - 6, p.y - 14, p.x + 6, p.y];
  return p.box ?? [p.x - 5, p.y - 6, p.x + 5, p.y];
}
const buried = (area: Area, p: PropInst) => { const t = propTile(p); return area.tile(t.tx, t.ty) === T.RUBBLE; };

/**
 * The buildables a blow at `at` lands on, nearest first (ties by id, so the order is the same every time). Not through a
 * wall. What lies flat on the floor is only reached by a slam (`ground`): nobody punches a line they stand on.
 */
export function buildablesHit(area: Area, by: { x: number; y: number }, at: { x: number; y: number }, radius: number, ground: boolean): PropInst[] {
  const found: { p: PropInst; d: number }[] = [], m = radius + Math.max(TS, area.propMargin);
  for (const p of area.propsIn(at.x - m, at.y - m, at.x + m, at.y + m)) {
    if (!durabilityOf(p.kind) || (propDef(p.kind).flat && !ground) || buried(area, p)) continue;
    const b = bodyBox(p), d = Math.hypot(Math.max(b[0] - at.x, 0, at.x - b[2]), Math.max(b[1] - at.y, 0, at.y - b[3]));
    if (d <= radius && lineOfSight(area, by, workSpot(p, by))) found.push({ p, d });
  }
  return found.sort((a, b) => a.d - b.d || (a.p.id < b.p.id ? -1 : 1)).map((f) => f.p);
}

/** Put `dmg` on a thing: the one place its wear changes in play. The mana in it has to fit it as it is now: what does not is lost, and a repair gives none back. */
function wear(area: Area, p: PropInst, dmg: number) {
  area.setWear(p.id, dmg);
  if (p.mana) area.setMana(p.id, Math.min(p.mana, roomIn(p)));
}

/** What a blow came to: it held; it is broken now (and was not before); there is nothing left of it. */
export type HurtResult = "held" | "broke" | "destroyed";

/** Do `amount` of damage to a buildable. `by`: who did it, if anybody. Null: it has no hit points to lose. */
export function hurtBuildable(w: World, area: Area, p: PropInst, amount: number, by?: Actor): HurtResult | null {
  const def = durabilityOf(p.kind);
  if (!def || !(amount > 0) || area.prop(p.id) !== p) return null;
  const was = isBroken(p), dmg = Math.min(def.hp, p.dmg + amount);
  wear(area, p, dmg);
  const result: HurtResult = def.end === "destroyed" && dmg >= def.hp ? "destroyed" : !was && isBroken(p) ? "broke" : "held";
  if (result === "destroyed") wreck(w, area, p);
  emit(w, { t: "buildableHurt", ...(by ? { actor: by.id } : {}), prop: p.id, kind: p.kind, x: p.x, y: p.y, result });
  return result;
}

/** It falls to pieces, and gives nothing back; but what it held is on the ground beside it, to the last item. */
export function wreck(w: World, area: Area, p: PropInst) {
  const held = p.item && !p.taken ? [{ item: p.item, n: 1 }] : [];
  // (a wall takes what hangs on it with it, and a plan for more gives back what was in it)
  if (propDef(p.kind).tile) for (const q of hungOn(area, p)) {
    if (!isBlueprint(q)) { wreck(w, area, q); continue; }
    area.removeProp(q.id);
    for (const c of q.placed ?? []) { const at = workSpot(q); spawnLoose(area, c.item, c.n, at.x, at.y, tossFrom(w, q, 6)); }
  }
  const inside = p.inventory?.flatMap((s) => (s ? [{ item: s.item, n: s.n }] : [])) ?? [];
  area.removeProp(p.id);
  for (const s of [...held, ...inside]) {
    const spot = groundNear(w, area, workSpot(p));
    spawnLoose(area, s.item, s.n, spot.x, spot.y, tossFrom(w, p, 6));
  }
}

// ---------------------------------------------------------------- repair
/** Can `a` repair it from where it stands? The reason, if not. */
export function repairCheck(a: Actor, area: Area, p: PropInst | undefined): keyof typeof REPAIR_TEXT | null {
  if (!p || !durabilityOf(p.kind)) return "gone";
  if (!isDamaged(p)) return "whole";
  if (!capable(a, "build") || !powered(a)) return "unable";
  if (buried(area, p)) return "buried";
  const t = propTile(p), tx = Math.floor(a.x / TS), ty = Math.floor((a.y - 3) / TS);
  return Math.max(Math.abs(tx - t.tx), Math.abs(ty - t.ty)) > BUILD_REACH || !lineOfSight(area, a, workSpot(p, a)) ? "far" : null;
}

const stroke = (a: Actor): TaskSpec => ({ kind: "repair", dur: REPAIR.dur / Math.max(0.1, harvestPower(a)), effect: { op: "repair" } });
/** Strokes until it is whole. */
export const strokesLeft = (p: PropInst) => { const max = maxHpOf(p.kind); return max ? Math.ceil(p.dmg / (max * REPAIR.share) - 1e-9) : 0; };

export const isRepairing = (a: Actor) => a.task?.kind === "repair" || a.queue.some((t) => t.kind === "repair");
/** Down tools: what has been put right stays so. */
export function stopRepairing(a: Actor) {
  if (a.task?.kind === "repair") a.task = null;
  a.queue = a.queue.filter((t) => t.kind !== "repair");
}

/** "Repair" on a buildable (its right-click menu: view/hudHi.ts): `a` sets to, and keeps at it until it is whole. False: it cannot, and says why. */
export function orderRepair(w: World, a: Actor, propId: string): boolean {
  const area = areaOf(w, a), p = area.prop(propId);
  if (a.task || a.queue.length) { if (!isRepairing(a)) actorMessage(w, a, REPAIR_TEXT.busy); return false; }
  const no = repairCheck(a, area, p);
  if (no) { actorMessage(w, a, REPAIR_TEXT[no]); return false; }
  const target: Target = { kind: "repair", x: p!.x, y: p!.y, propId };
  faceTo(a, p!.x, p!.y - 4);
  beginTask(a, stroke(a), target);
  for (let i = 1, n = strokesLeft(p!); i < n; i++) enqueueTask(a, stroke(a), target);
  return true;
}

/** The `repair` effect: one stroke of it. From BROKEN_UNDER up the thing can be used again. */
export function applyRepair(w: World, a: Actor, area: Area, target?: Target): boolean {
  const p = target?.propId ? area.prop(target.propId) : undefined, no = repairCheck(a, area, p);
  if (no) { stopRepairing(a); if (no !== "whole") actorMessage(w, a, REPAIR_TEXT[no]); return false; }
  const max = maxHpOf(p!.kind), was = isBroken(p!), left = p!.dmg - max * REPAIR.share;
  wear(area, p!, left < max * 1e-6 ? 0 : left);
  const done = !isDamaged(p!);
  if (done) stopRepairing(a);
  emit(w, { t: "buildableRepaired", actor: a.id, prop: p!.id, kind: p!.kind, x: p!.x, y: p!.y, works: was && !isBroken(p!), done });
  return true;
}
