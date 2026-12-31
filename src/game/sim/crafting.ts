// Crafting reads the actor's pack and nearby storage, then commits inputs
// atomically at the task fire point. Tools must stay in the actor's own pack.
//
// The CRAFT button (`orderCraft`) validates and starts a `craft` task. The
// `craft` effect (`applyCraft`) re-validates when it fires (the pack, the bench
// and the knowledge may all have changed in the meantime), then consumes the
// inputs and gives the output through `giveItem`, so a full pack drops the
// overflow on the ground like any pickup. Nothing is ever deleted: a failed
// check changes nothing. Tools (the rune chisel) must be carried, never used up.
// A recipe with `energy` (carving a rune) also takes it from the crafter's core
// (sim/energy.ts), if the crafter has one: the maintainer does, a worker does not.
// Any actor can run the same task, not just the player.
import { craftRecipesFor, CRAFT_RECIPES, CRAFT_DUR, STATION_REQUIRES, STATIONS, isStation, type CraftRecipe } from "../content/crafting";
import { ITEMS, ITEM_NAMES, type ItemId } from "../content/items";
import { propDef } from "../content/props";
import { isBroken } from "../content/durability";
import { emit, type Actor, type World } from "../world/world";
import type { Area, PropInst } from "../world/area";
import { meets } from "./requirements";
import { countItem, giveItem, hasItem, capacity } from "./inventory";
import { beginTask, faceTo } from "./tasks";
import { craftSources, consumeInputs } from "./storage";
import { capable } from "../content/actors";
import { powered } from "./actorStats";
import { heartOf, propReach } from "../content/props";
import { copySlots, removeItems, roomIn } from "./inventoryOps";
import { rememberItem } from "./discovery";
import { lineOfSight } from "./navigation";
import { actorMessage } from "./messages";
import { hasEnergy, manaOf, spendEnergy } from "./energy";

export type CraftStatus = "ok" | "cost" | "energy" | "tools" | "unknown";
export interface CraftEntry {
  recipe: CraftRecipe;
  status: CraftStatus;
  /** Inputs against what the crafter carries. */
  lines: { item: ItemId; need: number; have: number }[];
  /** Tools that must be carried (not used up), and whether they are. */
  tools: { item: ItemId; have: boolean }[];
  /** Energy the recipe takes from the crafter's core against what it has stored; null if it takes none (or the crafter has no such core). */
  energy: { need: number; have: number } | null;
}

export const CRAFT_TEXT: Record<Exclude<CraftStatus, "ok" | "tools">, string> = {
  unknown: "NOT YET LEARNED",
  cost: "NOT ENOUGH MATERIALS",
  energy: "NOT ENOUGH ENERGY",
};
/** Shown when the crafter doesn't know the craft at all (the station opens greyed out). */
export const CRAFT_LOCKED_TEXT = "YOU DON'T KNOW HOW TO CRAFT YET";
export const CRAFT_GONE_TEXT = "THE BENCH IS GONE OR TOO FAR AWAY";
/** What a station says while its craft is unknown, and when it has gone: the bench's own lines, or the station's (content/crafting.ts: STATIONS). */
export const craftLockedText = (station: string) => (isStation(station) && STATIONS[station].lockedText) || CRAFT_LOCKED_TEXT;
export const craftGoneText = (station: string) => (isStation(station) && station !== "crafting" ? `THE ${STATIONS[station].name} IS GONE OR TOO FAR AWAY` : CRAFT_GONE_TEXT);

const validRecipe = (r: CraftRecipe) => !!ITEMS[r.output.item] && Number.isSafeInteger(r.output.n) && r.output.n > 0
  && r.inputs.every((c) => !!ITEMS[c.item] && Number.isSafeInteger(c.n) && c.n > 0)
  && (r.also ?? []).every((c) => !!ITEMS[c.item] && Number.isSafeInteger(c.n) && c.n > 0)
  && (r.tools ?? []).every((item) => !!ITEMS[item] && !r.inputs.some((c) => c.item === item))
  && (r.energy === undefined || (Number.isFinite(r.energy) && r.energy >= 0));

/** The reason a recipe can't be made now, for the screen and the message line. */
export function craftReason(e: CraftEntry): string {
  if (e.status === "ok") return "";
  if (e.status === "tools") return `NEED THE ${e.tools.filter((t) => !t.have).map((t) => ITEM_NAMES[t.item]).join(" + ")}`;
  return CRAFT_TEXT[e.status];
}

/**
 * The crafting screen's search: every typed word must appear in the recipe's
 * name, what it makes, what goes into it or the tools it needs. An unknown
 * recipe has no readable name, so no search finds it.
 */
export function matchesRecipe(e: CraftEntry, search: string): boolean {
  const words = search.toUpperCase().split(" ").filter(Boolean);
  if (!words.length) return true;
  if (e.status === "unknown") return false;
  const r = e.recipe;
  const hay = [r.name, ...[r.output, ...(r.also ?? []), ...r.inputs].map((c) => ITEM_NAMES[c.item]), ...(r.tools ?? []).map((t) => ITEM_NAMES[t])].join(" ").toUpperCase();
  return words.every((w) => hay.includes(w));
}

/** True while `a` lacks the knowledge to read a station's plans (see STATION_REQUIRES). */
export const craftLocked = (w: World, a: Actor, station: string) => !meets(w, a, STATION_REQUIRES[station]);

/** Status of one recipe for a crafter (knowledge, then tools carried, then materials). */
export function craftEntry(w: World, a: Actor, r: CraftRecipe, station?: PropInst, sources = craftSources(w, a, station)): CraftEntry {
  const totals = new Map<ItemId, number>();
  for (const c of r.inputs) totals.set(c.item, (totals.get(c.item) ?? 0) + c.n);
  const lines = [...totals].map(([item, need]) => ({ item, need, have: sources.reduce((s, h) => s + countItem(h, item), 0) }));
  const tools = (r.tools ?? []).map((item) => ({ item, have: hasItem(a, item) }));
  const energy = r.energy && r.energy > 0 && hasEnergy(a) ? { need: r.energy, have: manaOf(a) } : null;
  const status: CraftStatus = !validRecipe(r) || !meets(w, a, r.requires) ? "unknown" : !tools.every((t) => t.have) ? "tools"
    : !lines.every((l) => l.have >= l.need) ? "cost" : energy && energy.have + 1e-9 < energy.need ? "energy" : "ok";
  return { recipe: r, status, lines, tools, energy };
}

/** The plans a station shows `a`. Empty while the craft is unknown: nothing is viewable. */
export function craftEntries(w: World, a: Actor, station: string, list: readonly CraftRecipe[] = CRAFT_RECIPES, propId?: string | null): CraftEntry[] {
  if (craftLocked(w, a, station)) return [];
  const p = propId ? w.areas.get(a.area)?.prop(propId) : undefined;
  return craftRecipesFor(station, list).map((r) => craftEntry(w, a, r, p));
}

/** Is the piece a row works on (CraftRecipe.work) at hand? Rows without one always are. */
const atHand = (e: CraftEntry) => !e.recipe.work || (e.lines.find((l) => l.item === e.recipe.work)?.have ?? 0) > 0;

/**
 * What a station's screen lists: its plans, one tab of them if `tab` is given,
 * without the rows whose piece to work on is not at hand (so the anvil's
 * repair, modify and rune tabs show what can be done to the tools brought to it).
 */
export function craftList(w: World, a: Actor, station: string, propId?: string | null, tab?: string, list: readonly CraftRecipe[] = CRAFT_RECIPES): CraftEntry[] {
  return craftEntries(w, a, station, list, propId).filter((e) => (!tab || e.recipe.tab === tab) && atHand(e));
}

/**
 * The CRAFT button. Validates, then starts the craft task (the effect does the
 * work when it fires). `propId` is the bench in use: the crafter turns to face
 * it, and the effect checks it is still there. Returns whether work started;
 * a refusal says why and changes nothing.
 */
export function orderCraft(w: World, a: Actor, station: string, id: string, propId?: string | null, list: readonly CraftRecipe[] = CRAFT_RECIPES): boolean {
  // A station-opening reach may be paused beneath its screen after firing.
  const opening = a.task?.fired && a.task.effect?.op === "useStation";
  if ((a.task && !opening) || !capable(a, "craft") || !powered(a)) return false;
  if (craftLocked(w, a, station)) { actorMessage(w, a, craftLockedText(station)); return false; }
  const r = craftRecipesFor(station, list).find((x) => x.id === id);
  if (!r) return false;
  const p = propId ? w.areas.get(a.area)?.prop(propId) : undefined;
  const e = craftEntry(w, a, r, p);
  if (e.status !== "ok") { actorMessage(w, a, craftReason(e)); return false; }
  if (propId && (!p || isBroken(p) || propDef(p.kind).station !== station || !atStation(a, p) || !lineOfSight(w.areas.get(a.area)!, a, p))) { actorMessage(w, a, craftGoneText(station)); return false; }
  if (p) faceTo(a, p.x, p.y - 4);
  beginTask(a, { kind: "craft", dur: r.dur ?? CRAFT_DUR, effect: { op: "craft", recipe: r.id } }, { kind: "craft", x: p?.x ?? a.x, y: p?.y ?? a.y, propId: p?.id });
  return true;
}

/**
 * The `craft` effect. Re-validates everything (the bench may have been taken
 * apart, the inputs spent, the tool dropped) and applies nothing if any check
 * fails. Otherwise: inputs out, output in (overflow to the ground).
 */
export function applyCraft(w: World, a: Actor, area: Area, recipe: string, propId?: string, list: readonly CraftRecipe[] = CRAFT_RECIPES): boolean {
  if (area.id !== a.area || !capable(a, "craft") || !powered(a)) return false;
  const r = list.find((x) => x.id === recipe);
  if (!r) return false;
  if (propId) {
    const p = area.prop(propId);
    if (!p || isBroken(p) || propDef(p.kind).station !== r.station || !atStation(a, p) || !lineOfSight(area, a, p)) { actorMessage(w, a, craftGoneText(r.station)); return false; }
  }
  if (craftLocked(w, a, r.station)) { actorMessage(w, a, craftLockedText(r.station)); return false; }
  const p = propId ? area.prop(propId) : undefined;
  const e = craftEntry(w, a, r, p);
  if (e.status !== "ok") { actorMessage(w, a, craftReason(e)); return false; }
  if (a.task?.jobId !== undefined && !outputFits(w, a, r)) return false;
  if (!consumeInputs(craftSources(w, a, p), r.inputs)) return false;
  if (e.energy) spendEnergy(a, e.energy.need); // (craftEntry just found it stored)
  for (const c of r.inputs) rememberItem(w, a, c.item);
  giveItem(w, a, r.output.item, r.output.n);
  for (const x of r.also ?? []) giveItem(w, a, x.item, x.n);
  emit(w, { t: "crafted", actor: a.id, recipe: r.id, item: r.output.item, n: r.output.n });
  return true;
}

export const atStation = (a: Actor, p: PropInst) => Math.hypot(a.x - p.x, a.y - heartOf(p).y) <= propReach(p.kind) + 8;

/** Jobs wait rather than scattering products when their pack is full. Pack
 * ingredients are consumed first, so account for the slots they will free. */
export function outputFits(w: World, a: Actor, r: CraftRecipe): boolean {
  const pack = { inventory: copySlots(a.inventory) };
  for (const c of r.inputs) removeItems(pack, c.item, Math.min(c.n, countItem(pack, c.item)));
  return roomIn(pack.inventory, capacity(w, a), r.output.item) >= r.output.n;
}
