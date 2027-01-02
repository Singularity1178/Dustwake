import { folkPresent } from "./folk";
import { animalGone } from "./wildlife";
import { keeperPresent } from "./shops";
import { RECIPES, isBlueprint, type Recipe } from "../content/build";
import { RELIC_TAGS, SCAN_DURATION, TRAITS, analysisFlag, opensMenu, type Regard, type VisionMark, type VisionTrait } from "../content/vision";
import { HARVEST } from "../content/harvest";
import { ITEMS, type ItemId } from "../content/items";
import { propDef, propReach } from "../content/props";
import { actorDef, capable } from "../content/actors";
import { TS } from "../content/tiles";
import type { Target } from "../content/tasks";
import type { Area, PropInst } from "../world/area";
import { emit, hasFlag, setFlag, type Actor, type World } from "../world/world";
import { DIG_SITES } from "../content/digging";
import { FLAGS } from "../content/flags";
import { meets } from "./requirements";
import { lineOfSight } from "./navigation";
import { canManage } from "./power";
import { isCreature, regardOf } from "./regard";
import { liftOf } from "./riding";

/** The plans a prop of this kind teaches: the recipes that build it, and those that learn from it (`Recipe.learnFrom`). */
const plansByKind = new Map<string, readonly [string, Recipe][]>();
export function buildRows(kind: string): readonly [string, Recipe][] {
  let rows = plansByKind.get(kind);
  if (!rows) {
    // Only the catalog is static. Knowledge and analysis flags must still be read live.
    // (a row with no analysis key has no plan to read: the mana works)
    rows = Object.entries(RECIPES).filter(([, r]) => r.analysis && (r.prop === kind || r.learnFrom?.some((l) => l.kind === kind)));
    plansByKind.set(kind, rows);
  }
  return rows;
}

/**
 * Why a recipe is unknown to an actor: `knowledge` (its `requires`, e.g. the
 * brazier's know.masonry), `analysis` (its plan hasn't been read from an example
 * yet), or null when it is known. The catalog, the build effect and the menu's
 * reason all read this one gate.
 */
export type PlanLock = "knowledge" | "analysis";
export function planLock(w: World, a: Actor, r: Recipe): PlanLock | null {
  if (!meets(w, a, r.requires)) return "knowledge";
  if (r.analysis && !w.flags.has(analysisFlag(r.analysis))) return "analysis";
  return null;
}
export const recipeKnown = (w: World, a: Actor, r: Recipe) => planLock(w, a, r) === null;

/**
 * Read every plan a prop teaches (a scan, or taking it apart): grants each
 * unread analysis flag and emits one `analyzed` per plan. Returns the plans
 * read just now. Callers own the validation (reach, sight, capability).
 */
export function learnPlans(w: World, a: Actor, p: Pick<PropInst, "id" | "kind">): [string, Recipe][] {
  const fresh: [string, Recipe][] = [];
  for (const [id, r] of buildRows(p.kind)) {
    const flag = analysisFlag(r.analysis ?? id);
    if (!w.flags.has(flag)) {
      w.flags.add(flag);
      fresh.push([id, r]);
      emit(w, { t: "analyzed", actor: a.id, prop: p.id, flag });
    }
    // Studying the thing also shows how it is used (the smelter teaches smelting).
    if (r.teaches && !hasFlag(w, r.teaches)) { setFlag(w, r.teaches); emit(w, { t: "learned", flag: r.teaches }); }
  }
  return fresh;
}

/** Can this body look through golem vision? It takes the eye the Treasury Guardian mends. */
export const visionMended = (w: World) => hasFlag(w, FLAGS.golemEye);

/** Golem vision on or off. With the eye still broken it does not come on, and says so (`scanRefused`). */
export function toggleScan(w: World, a: Actor) {
  if (!capable(a, "scan")) return;
  if (a.mode === "scan") a.mode = "normal";
  else if (visionMended(w)) a.mode = "scan";
  else emit(w, { t: "scanRefused", actor: a.id });
}

export function scanSpec(a: Actor, p: PropInst | undefined) {
  return a.mode === "scan" && capable(a, "scan") && p && buildRows(p.kind).length
    ? { kind: "scan" as const, dur: SCAN_DURATION, effect: { op: "analyze" as const } } : null;
}

export function applyAnalysis(w: World, a: Actor, area: Area, target?: Target): boolean {
  const p = target?.propId ? area.prop(target.propId) : undefined;
  if (!p || a.area !== area.id || !capable(a, "scan") || Math.hypot(p.x - a.x, p.y - a.y) > propReach(p.kind) + 8 || !lineOfSight(area, a, p)) return false;
  const rows = buildRows(p.kind);
  if (!rows.length) return false;
  learnPlans(w, a, p);
  if (a.id === w.playerId) emit(w, { t: "message", text: `ANALYZED: ${rows[0][1].name}` });
  return true;
}

/**
 * What analysis still holds for a prop: `pending` while any of its plans is
 * unread, `done` once every one is, undefined for anything analysis can't read.
 * The same flags `applyAnalysis` grants, so it flips the moment a scan fires.
 */
export type AnalysisState = "pending" | "done";
export function analysisState(w: World, p: PropInst): AnalysisState | undefined {
  const rows = buildRows(p.kind);
  if (!rows.length) return undefined;
  return rows.every(([id, r]) => w.flags.has(analysisFlag(r.analysis ?? id))) ? "done" : "pending";
}

/** Something golem vision marks: what it is marked with, and where it is. */
export interface VisionTarget {
  id: string; x: number; y: number; height: number;
  /** What can be done with it, in the order of TRAITS. Somebody can have one too: a worker golem has a screen of its own. */
  traits: readonly VisionTrait[];
  /** What kind of thing it is (all wall torches share one), so the readout counts types, not copies. */
  kind: string;
  /** Absent: nothing to analyze. */
  analysis?: AnalysisState;
  /** Somebody, and how they stand towards the golem; for a creature only whether it attacks on sight. */
  regard?: Regard;
  creature?: boolean;
  /** Where it came from, so presentation can find its art without re-deriving it. */
  source: "prop" | "loose" | "actor" | "corpse" | "tile";
}

/** The one mark it goes by where there is only room for one. */
export const markOf = (t: Pick<VisionTarget, "traits" | "regard" | "creature">): VisionMark =>
  t.creature ? (t.regard === "hostile" ? "hostile" : "creature") : t.regard ?? t.traits[0] ?? "use";

const isRelic = (item: ItemId | undefined) => !!item && ITEMS[item].tags.some((tag) => RELIC_TAGS.includes(tag));

/**
 * What can be done with a prop as it stands now, in the order of TRAITS: what E does with it (sim/interact.ts:
 * interactables), what rests on it, and the plans it can teach. Nothing: golem vision leaves it unmarked.
 */
export function propTraits(p: PropInst): VisionTrait[] {
  const d = propDef(p.kind), on = !p.taken && (!p.container || !p.open) ? p.item : undefined;
  if (isBlueprint(p)) return ["use"]; // (a plan to put materials in, whatever it will be one day)
  const has: Record<VisionTrait, boolean> = {
    relic: !!d.rune || isRelic(on),
    menu: !!(d.station || d.storage || (d.use && opensMenu(d.use))),
    plan: buildRows(p.kind).length > 0,
    // (only where E gets that far: a station is a station, whatever there might be to say of it)
    lore: !!d.examine && !(d.station || d.storage || d.use || DIG_SITES[p.kind] || (HARVEST[p.kind] && !p.taken)),
    use: !!(on || (d.use && !opensMenu(d.use)) || (p.container && !p.open) || (DIG_SITES[p.kind] && !p.open)),
  };
  return TRAITS.filter((t) => has[t] && !(t === "use" && has.relic));
}

/** Interactive tiles only move when the layout does: scanning the whole grid every frame would cost O(w*h). */
const tileTargetCache = new WeakMap<readonly number[], VisionTarget[]>();
function tileTargets(area: Area): VisionTarget[] {
  const cells = area.interactiveTiles();
  const c = tileTargetCache.get(cells);
  if (c) return c;
  const list: VisionTarget[] = [];
  for (const i of cells) {
    const x = i % area.w, y = Math.floor(i / area.w);
    list.push({ id: `tile:${x},${y}`, kind: `tile:${area.tile(x, y)}`, x: x * TS + 8, y: y * TS + 16, height: 16, traits: ["use"], source: "tile" });
  }
  tileTargetCache.set(cells, list);
  return list;
}

/** Presentation consumes this read-only projection, never decides interaction semantics. */
export function visionTargets(w: World, area: Area, sight?: {
  x: number; y: number; radius: number; tracked: ReadonlyMap<string, unknown>;
}): VisionTarget[] {
  // Broad phase only: the overlay still tests exact range, occlusion and the sweep front.
  const x = sight?.x ?? 0, y = sight?.y ?? 0, r = sight?.radius ?? 0;
  const props = sight ? area.propsIn(x - r, y - r, x + r, y + r, sight.tracked.keys()) : area.props;
  const relevant = (t: { x: number; y: number; id: string }) => !sight ||
    (Math.abs(t.x - x) <= r && Math.abs(t.y - y) <= r) || sight.tracked.has(t.id);
  const out: VisionTarget[] = [];
  for (const p of props) {
    const traits = propTraits(p);
    if (traits.length) out.push({ id: p.id, kind: `prop:${p.kind}`, x: p.x, y: p.y, height: p.itemZ ?? 14, traits, analysis: traits.includes("plan") ? analysisState(w, p) : undefined, source: "prop" });
  }
  for (const l of area.loose) if (!l.taken && relevant(l)) out.push({ id: l.id, kind: `item:${l.item}`, x: l.x, y: l.y, height: 8, traits: [isRelic(l.item) ? "relic" : "use"], source: "loose" });
  // (a wagon or a tent is a thing, and nothing can be done with one: it is not marked, and answers to the pointer all the same)
  for (const a of w.actors) if (a.area === area.id && a.id !== w.playerId && !a.rig && relevant(a) && folkPresent(a) && keeperPresent(a) && !animalGone(a))
    out.push({ id: a.id, kind: `actor:${a.npc ?? a.definition}`, x: a.x, y: a.y, height: actorDef(a).body.height + liftOf(w, a), traits: capable(a, "worker") && canManage(w, a) ? ["menu"] : [], regard: regardOf(w, a), creature: isCreature(a) || undefined, source: "actor" });
  for (const c of w.corpses) if (c.area === area.id && relevant(c)) out.push({ id: c.id, kind: `corpse:${c.plan}`, x: c.x, y: c.y, height: 8, traits: ["menu"], source: "corpse" });
  for (const t of tileTargets(area)) if (relevant(t)) out.push(t);
  return out;
}
