// The dead (sim): what is left where somebody fell, and going through it. No DOM, no Math.random.
//
// Whoever dies leaves a body (sim/combat.ts: kill), unless their kind leaves none (content/combat.ts: `noBody`). It is
// not an actor and does nothing: a record on the world (World.corpses, saved) of who it was, how they looked, and what is
// still on them, slot by slot. It stays for good: the dead are not made again, so there are never more of them than there
// were people.
//
// WHAT THEY HAD ON is worked out here, as they die, and not kept on the living: nobody changes clothes, so an outfit
// follows from the trade (content/corpses.ts: WARDROBE), and a purse from the world seed (content/money.ts: PURSES), as
// health does. What a body really carried (a worker's pack, its core, its rune) goes with it as it was.
//
// Things only come off a body. Every way of taking something ends here (`takeFromBody`, `takeCoins`, `takeAll`), with the
// same checks, and a refusal changes nothing.
import { BODY_PLANS, BODY_POCKETS, LOOT_REACH, PLAN_BY_DEFINITION, WARDROBE, type BodySlot, type PlanId } from "../content/corpses";
import { ARCHETYPES } from "../content/folk";
import { ITEM_NAMES, type ItemId } from "../content/items";
import { PURSES } from "../content/money";
import { isKeeper } from "./shops";
import { tillOf } from "./trade";
import { hatKind } from "../content/outfits";
import { TS, isSolidT } from "../content/tiles";
import { hash01 } from "../content/daycycle";
import type { Area } from "../world/area";
import { emit, getArea, type Actor, type Gear, type Slot, type World } from "../world/world";
import { actorLabel } from "./actorStats";
import type { FolkLook } from "./folk";
import { addItems, tossFrom, spawnLoose } from "./inventory";
import { gainCoins } from "./money";

/** A dead body, and what is still on it. Plain data: saved as it is (World.corpses). */
export interface Corpse {
  /** The actor's own id. */
  id: string;
  area: string;
  x: number; y: number;
  /** Which way the head lies. */
  head: -1 | 1;
  /** World.time of death. */
  at: number;
  definition: string;
  plan: PlanId;
  name: string; title: string;
  /** Who it was, as far as it shows: a townsperson, a shopkeeper, or a labour golem's clay. */
  person?: { archetype: string; look: FolkLook };
  keeper?: { shop: string; name: string };
  clay?: string;
  gear: Gear;
  powerCore: ItemId | null;
  inventory: Slot[];
  /** Copper. */
  coins: number;
}

// ---------------------------------------------------------------- dying
const planOf = (a: Actor): PlanId => (ARCHETYPES[a.person?.archetype ?? ""]?.construct ? "golem" : PLAN_BY_DEFINITION[a.definition] ?? "human");

/** What `a` had on. Slots it really wears something in (a worker's rune) come first. */
function outfitOf(a: Actor, plan: PlanId): Gear {
  if ((plan !== "human" && plan !== "goblin") || !a.person) return { ...a.gear };
  const wear: Gear = { ...(WARDROBE[a.person?.archetype ?? ""] ?? WARDROBE.default) };
  if (plan === "goblin") return { ...wear, ...a.gear };
  const hat = hatKind(ARCHETYPES[a.person.archetype].garb, a.person.look);
  if (hat === "none") delete wear.head;
  return { ...wear, ...a.gear };
}

/** What `a` had in its purse, in copper: its own, from the world seed. */
export function purseOf(w: World, a: Actor): number {
  const range = a.person ? PURSES[a.person.archetype] ?? PURSES.default : null;
  // (small purses are commoner than fat ones)
  const own = range ? Math.round(range[0] + (range[1] - range[0]) * hash01(`${w.seed}:${a.id}:purse`, 0) ** 1.6) : 0;
  // (behind the counter, what is in the till goes with them)
  return own + (a.coins ?? 0) + (isKeeper(a) ? tillOf(w, a) : 0);
}

/** A body is as long as somebody is tall: it is laid clear of a wall beside it, if there is room to. */
function restingX(area: Area, x: number, y: number): number {
  const solid = (px: number) => isSolidT(area.tile(Math.floor(px / TS), Math.floor((y - 2) / TS)));
  for (const end of [-1, 1]) for (let k = 0; k < 12 && solid(x + end * 14) && !solid(x - end * 14); k++) x -= end;
  return x;
}

/** `a` has just died: what is left of them, where they stood. */
export function leaveBody(w: World, a: Actor): Corpse {
  const area = getArea(w, a.area), plan = planOf(a), y = Math.round(a.y);
  const inventory: Slot[] = a.inventory.map((s) => (s ? { ...s } : null));
  while (inventory.length < BODY_POCKETS) inventory.push(null);
  const c: Corpse = {
    id: a.id, area: a.area, x: restingX(area, Math.round(a.x), y), y, head: hash01(`${a.id}:fell`, 0) < 0.5 ? -1 : 1, at: w.time,
    definition: a.definition, plan, name: a.person?.name ?? actorLabel(a),
    title: a.person ? ARCHETYPES[a.person.archetype].title : "",
    gear: outfitOf(a, plan), powerCore: a.powerCore, inventory, coins: purseOf(w, a),
  };
  if (a.person) c.person = { archetype: a.person.archetype, look: { ...a.person.look } };
  if (a.keeper) c.keeper = { shop: a.keeper.shop, name: a.keeper.name };
  if (a.hauler) c.clay = a.hauler.color;
  // (gear in a slot its body plan does not show would be out of reach: it goes into the pockets, or beside the body)
  for (const [slot, item] of Object.entries(c.gear) as [BodySlot & keyof Gear, ItemId][]) {
    if (BODY_PLANS[plan].slots.includes(slot)) continue;
    delete c.gear[slot];
    const i = inventory.indexOf(null);
    if (i >= 0) inventory[i] = { item, n: 1 }; else spawnLoose(area, item, 1, c.x, c.y, tossFrom(w, a));
  }
  w.corpses.push(c);
  return c;
}

// ---------------------------------------------------------------- asking
export const corpseById = (w: World, id: string): Corpse | undefined => w.corpses.find((c) => c.id === id);
/** What is in a slot of a body. */
export const onBody = (c: Corpse, slot: BodySlot): ItemId | null => (slot === "power" ? c.powerCore : c.gear[slot] ?? null);
/** Is there anything left on it at all? */
export const pickedClean = (c: Corpse): boolean => !c.coins && !c.inventory.some(Boolean) && BODY_PLANS[c.plan].slots.every((s) => !onBody(c, s));

/** Why `a` cannot go through this body now, or null. */
export function lootRefusal(a: Actor, c: Corpse | undefined): string | null {
  if (!c || c.area !== a.area) return "THERE IS NO BODY HERE";
  return Math.hypot(c.x - a.x, c.y - a.y) > LOOT_REACH + 14 ? "TOO FAR FROM THE BODY" : null;
}

// ---------------------------------------------------------------- taking
export type LootOutcome = { ok: boolean; text: string };
const say = (w: World, a: Actor, ok: boolean, text: string): LootOutcome => { if (text) emit(w, { t: "message", actor: a.id, text }); return { ok, text }; };
const FULL = "NO ROOM IN THE PACK";

/** One stack off a body into `a`'s pack: from a slot of its body, or from its pockets by number. As much as fits is taken. */
function lift(w: World, a: Actor, c: Corpse, from: BodySlot | number): { item: ItemId; n: number; left: number } | null {
  const s = typeof from === "number" ? c.inventory[from] : onBody(c, from) ? { item: onBody(c, from)!, n: 1 } : null;
  if (!s) return null;
  const left = addItems(w, a, s.item, s.n), n = s.n - left;
  if (n > 0) {
    if (typeof from === "number") c.inventory[from] = left ? { item: s.item, n: left } : null;
    else if (from === "power") c.powerCore = null;
    else delete c.gear[from];
    emit(w, { t: "itemGained", actor: a.id, item: s.item, n, stored: true, byHand: true });
  }
  return { item: s.item, n, left };
}

/** Take what is in one slot of a body, or one stack from its pockets. */
export function takeFromBody(w: World, a: Actor, id: string, from: BodySlot | number): LootOutcome {
  const c = corpseById(w, id), why = lootRefusal(a, c);
  if (why) return say(w, a, false, why);
  const r = lift(w, a, c!, from);
  if (!r) return { ok: false, text: "" };
  return r.n ? { ok: true, text: `TOOK ${ITEM_NAMES[r.item]}${r.n > 1 ? ` X${r.n}` : ""}` } : say(w, a, false, FULL);
}

/** Take the money off a body. */
export function takeCoins(w: World, a: Actor, id: string): LootOutcome {
  const c = corpseById(w, id), why = lootRefusal(a, c);
  if (why) return say(w, a, false, why);
  if (!c!.coins) return { ok: false, text: "" };
  gainCoins(w, a, c!.coins);
  c!.coins = 0;
  return { ok: true, text: "" };
}

/** Take everything that fits: the money, the pockets, then what is worn. */
export function takeAll(w: World, a: Actor, id: string): LootOutcome {
  const c = corpseById(w, id), why = lootRefusal(a, c);
  if (why) return say(w, a, false, why);
  const coins = takeCoins(w, a, id).ok;
  let took = 0, left = 0;
  for (const from of [...c!.inventory.keys(), ...BODY_PLANS[c!.plan].slots]) {
    const r = lift(w, a, c!, from);
    if (r?.n) took++;
    if (r?.left) left++;
  }
  if (left) return say(w, a, coins || took > 0, took ? "NO ROOM IN THE PACK FOR THE REST" : FULL);
  return { ok: coins || took > 0, text: "" };
}
