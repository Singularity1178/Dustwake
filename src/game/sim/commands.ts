// Commands issued by UI screens (pack, build placement). Each one
// validates and then goes through the normal Task/Effect path, so it is data,
// saveable and testable headless.
import { ITEM_NAMES, type GearSlot, type ItemId } from "../content/items";
import { propDef, propReach } from "../content/props";
import { isBroken } from "../content/durability";
import { asDir, type Side } from "../content/facing";
import { BLUEPRINT_KIND, isBlueprint, placeRule, RECIPES } from "../content/build";
import { CORE_TASK } from "../content/interactions";
import { actorDef } from "../content/actors";
import { emit, areaOf, actorById, type Actor, type World } from "../world/world";
import type { Area, PropInst } from "../world/area";
import { CORE_TEXT, coreActionFor, coreCheck } from "./power";
import { countItem } from "./inventory";
import { findTargetIn } from "./interact";
import { applyEffect, beginTask } from "./tasks";
import { hungOnTile, oldWallAt, placement, recipeAnchor, removeCheck, deconMessage, DECON_TEXT, type BuildBlock } from "./build";
import { cancelBlueprint } from "./construct";
import { dropSpot } from "./inventory";
import { actorBoxes } from "./collision";
import { faceTo } from "./tasks";
import { wearCheck, takeOffCheck, gearRefusal, fitGear, stripGear, type FitCheck } from "./gear";
import { inventoryHandle, packRef, storageRef, transferSlot } from "./storage";
import { autoWorkOrder, followOrder, isAutoWorking, isFollowing, orderRefusal, pauseJob, resumeJob, setWorkerOrder, workerRefusal } from "./jobs";
import { powered, cleanActorName, actorLabel } from "./actorStats";
import { actorMessage } from "./messages";
import { cleanPropName, defaultPropName, propName } from "./orders";
import type { JobOrder } from "../world/jobs";
import { workListWithId } from "../world/workLists";
import { scheduleWithId } from "../world/schedules";

export type DropResult = "ok" | "empty" | "noRoom";

// The pack's CORE tab: put a magical stack where the golem absorbs it for energy, or take it back (sim/energy.ts).
export { feedFromSlot, takeFeed, type FeedResult } from "./energy";

/**
 * Drop one unit from a slot (pack open, world paused). Applied immediately via
 * applyEffect so the result is visible at once; NPCs can queue the same
 * `{op: "drop"}` effect as a task.
 */
export function dropFromSlot(w: World, a: Actor, slot: number, n = 1): DropResult {
  const s = a.inventory[slot];
  if (!s) return "empty";
  if (!dropSpot(areaOf(w, a), a, actorBoxes(w, a.area, a.id))) { emit(w, { t: "message", text: "NO ROOM TO DROP IT HERE" }); return "noRoom"; }
  applyEffect(w, a, { op: "drop", slot, n });
  return "ok";
}

export type GearResult = "ok" | "empty" | "notWearable" | "noFit" | "noSlot" | "noRoom";

/**
 * Put on the gear in a pack slot (pack open, world paused), applied at once
 * like dropping: the basket goes onto the golem's back and the pack grows, a
 * rune goes into a rune slot. With no usable slot for it, it is refused.
 * NPCs can queue the same `{op: "wear"}` effect as a task.
 */
export function wearFromSlot(w: World, a: Actor, slot: number, into?: GearSlot): GearResult {
  const chk = wearCheck(w, a, slot, into);
  if (!chk.ok) { if (chk.reason !== "empty") emit(w, { t: "message", text: gearRefusal(chk) }); return chk.reason; }
  applyEffect(w, a, { op: "wear", slot, into });
  return "ok";
}

/**
 * Take off what is worn in a gear slot, back into the pack. Refused, with a
 * message and no change at all, unless everything (the item itself included)
 * still fits once the pack shrinks. Nothing is ever dropped by it.
 */
export function takeOffGear(w: World, a: Actor, gear: GearSlot): GearResult {
  const chk = takeOffCheck(w, a, gear);
  if (!chk.ok) { if (chk.reason !== "empty") emit(w, { t: "message", text: gearRefusal(chk) }); return chk.reason; }
  applyEffect(w, a, { op: "takeOff", gear });
  return "ok";
}

// ---------------------------------------------------------------- the build menu (view/buildUi.ts)
// What it does to the world is done at once and takes the golem no time: it goes on walking, or working. The building
// and the taking apart are work for whoever gets to them, the golem with E or a worker on Constructing.

export type PlaceOutcome = { ok: true; prop: PropInst } | { ok: false; reason: BuildBlock };
/** Set down a blueprint of `recipe` on a tile of the area `a` is in: anywhere it fits, however far off (sim/build.ts: placement). It costs nothing yet. */
export function orderBlueprint(w: World, a: Actor, recipe: string, tx: number, ty: number, dir: Side = "s"): PlaceOutcome {
  const area = areaOf(w, a), ok = placement(w, a, area, recipe, tx, ty, dir);
  if (!ok.ok) return ok;
  const at = recipeAnchor(recipe, tx, ty, area, dir), prop = area.addProp(BLUEPRINT_KIND[placeRule(RECIPES[recipe])], at.x, at.y, { ...asDir(dir), recipe });
  emit(w, { t: "blueprintPlaced", actor: a.id, prop: prop.id, recipe, x: prop.x, y: prop.y });
  return { ok: true, prop };
}

export type RemoveOutcome = { did: "cancelled" | "marked" | "unmarked" } | { did: "refused"; text: string };
/**
 * The Remove tool on a thing, however far off. A blueprint is called off there and then (what was put into it lands
 * beside it). Anything else that can be taken apart is marked for it, or, marked already, let be: the taking apart is
 * E on it, or a worker's to do. Refused, with the reason, for what cannot go.
 */
export function orderRemove(w: World, a: Actor, propId: string | undefined): RemoveOutcome {
  const area = areaOf(w, a), p = propId ? area.prop(propId) : undefined;
  if (!p) return { did: "refused", text: DECON_TEXT.none };
  if (isBlueprint(p)) { cancelBlueprint(w, a, area, p.id); return { did: "cancelled" }; }
  if (p.decon) {
    area.setDecon(p.id, false);
    // (one of the halls' own walls is only a wall again, unless it has taken blows that are to be kept)
    if (!p.dmg) area.releaseWall(p);
    return { did: "unmarked" };
  }
  const chk = removeCheck(area, p);
  if (!chk.ok) return { did: "refused", text: deconMessage(chk) };
  area.setDecon(p.id, true);
  return { did: "marked" };
}
/**
 * The Remove tool on a wall that stood in the halls before the golem woke (sim/build.ts: oldWallAt). It is given a prop, as a
 * wall the golem built has, and that is marked: from then on it is worked, saved and gone like any other, for what it would
 * cost to build. Null: there is no such wall there.
 */
export function orderRemoveWall(w: World, a: Actor, tx: number, ty: number): RemoveOutcome | null {
  const area = areaOf(w, a), recipe = oldWallAt(w, area, tx, ty);
  if (!recipe) return null;
  if (hungOnTile(area, tx, ty).length) return { did: "refused", text: DECON_TEXT.hung };
  const at = recipeAnchor(recipe, tx, ty), r = RECIPES[recipe];
  return orderRemove(w, a, area.addProp(r.prop, at.x, at.y, { recipe, v: r.v }).id);
}

/**
 * Order a power-core swap on the body `targetId`: slot `item` from the pack, or
 * take its core out (`item: null`). Validates now (same area, a body that takes
 * cores, the core carried and fitting, something to take out) and starts the
 * short CORE_TASK whose `slotCore` effect re-validates reach and sight when it
 * lands (sim/power.ts: applySlotCore). The one entry point for both ways: the C
 * key and the worker management screen (screens/manage.ts). The reach that
 * opened that screen may still be finishing beneath it (it already fired), so
 * it does not count as busy, as for a crafting bench.
 */
export function orderCoreSwap(w: World, a: Actor, targetId: string, item: ItemId | null): boolean {
  const target = actorById(w, targetId);
  const opening = !!a.task?.fired && a.task.effect?.op === "manageActor";
  if ((a.task && !opening) || !target || target.id === a.id || target.area !== a.area || !actorDef(target).power) return false;
  if (item && !(coreCheck(target, item).accepts && countItem(a, item) > 0)) { emit(w, { t: "message", text: CORE_TEXT.noCore }); return false; }
  if (!item && !target.powerCore) { emit(w, { t: "message", text: CORE_TEXT.empty }); return false; }
  faceTo(a, target.x, target.y - 6);
  beginTask(a, { ...CORE_TASK, effect: { op: "slotCore", item } }, { kind: "core", x: target.x, y: target.y, actorId: target.id });
  return true;
}

/** The body in front of `a` that takes a power core (any actor whose definition needs power), within its reach. */
export function coreTargetFor(w: World, a: Actor, area: Area): Actor | undefined {
  const bodies = w.actors.filter((x) => x.id !== a.id && x.area === area.id && !!actorDef(x).power)
    .map((x) => ({ kind: "core", x: x.x, y: x.y + 2, r: actorDef(x).body.reach, actorId: x.id }));
  const it = findTargetIn(bodies, a);
  return it?.actorId ? actorById(w, it.actorId) : undefined;
}

/**
 * The C key on the play screen: a deliberate input of its own, never E (E on
 * the guardian always talks). Facing a body that takes cores, it takes the core
 * out if there is one, else slots the first fitting core carried. Nothing in
 * front: nothing happens. Returns whether work started.
 */
export function coreKey(w: World, a: Actor, area: Area): boolean {
  if (a.task) return false;
  const target = coreTargetFor(w, a, area);
  if (!target) return false;
  const act = coreActionFor(a, target);
  if (act.op === "none") { emit(w, { t: "message", text: CORE_TEXT.noCore }); return false; }
  return orderCoreSwap(w, a, target.id, act.op === "insert" ? act.item : null);
}

// ---------------------------------------------------------------- storage screen
export type StoreResult = "ok" | "partial" | "empty" | "full" | "gone" | "far";
export interface StoreOutcome { result: StoreResult; moved: number; text: string }
export const STORE_TEXT = {
  empty: "NOTHING THERE TO MOVE",
  gone: "THE STORAGE IS GONE",
  broken: "IT IS BROKEN. REPAIR IT FIRST",
  far: "STEP UP TO THE STORAGE",
  chestFull: "THE STORAGE IS FULL",
  packFull: "YOUR PACK IS FULL",
} as const;

/** What was taken across is shown as anything the golem comes by is (ui/gains.ts); only what kept the rest back is put in words. */
function tookByHand(w: World, a: Actor, item: ItemId, n: number, but: string) {
  emit(w, { t: "itemGained", actor: a.id, item, n, stored: true, byHand: true });
  if (but) actorMessage(w, a, but);
}

/**
 * The storage screen's one move: up to `n` of what pack slot `slot` holds into
 * the storage prop (`store`), or out of its slot into the pack (`take`). Applied
 * at once, like dropping, through sim/storage.ts: as much as fits moves, the
 * rest stays where it was, and a refusal changes nothing. Says what happened as a player message (what was taken is an `itemGained`) and returns it.
 */
export function moveStorageSlot(w: World, a: Actor, propId: string, dir: "store" | "take", slot: number, n: number): StoreOutcome {
  const out = (result: StoreResult, moved: number, text: string): StoreOutcome => { actorMessage(w, a, text); return { result, moved, text }; };
  const area = areaOf(w, a), p = area.prop(propId);
  if (!p?.inventory || !propDef(p.kind).storage) return out("gone", 0, STORE_TEXT.gone);
  if (isBroken(p)) return out("gone", 0, STORE_TEXT.broken);
  if (Math.hypot(a.x - p.x, a.y - p.y) > propReach(p.kind) + 8) return out("far", 0, STORE_TEXT.far);
  const chest = storageRef(area.id, p.id), pack = packRef(a);
  const from = dir === "store" ? pack : chest, to = dir === "store" ? chest : pack;
  const s = inventoryHandle(w, from)?.inventory[slot];
  if (!s) return out("empty", 0, STORE_TEXT.empty);
  const item = s.item, want = Math.max(1, Math.min(Math.floor(n), s.n));
  const moved = transferSlot(w, from, to, slot, want), verb = dir === "store" ? "STORED" : "TOOK";
  const full = dir === "store" ? STORE_TEXT.chestFull : STORE_TEXT.packFull;
  if (!moved) return out("full", 0, full);
  const text = `${verb} ${moved}${moved < want ? ` OF ${want}` : ""} ${ITEM_NAMES[item]}${moved < want ? `. ${full}` : ""}`, result = moved < want ? "partial" : "ok";
  if (dir === "store") return out(result, moved, text);
  tookByHand(w, a, item, moved, moved < want ? full : "");
  return { result, moved, text };
}

/**
 * Rename the storage prop `propId` in the player's area: `name` cleaned (cleanPropName), or empty to go back to
 * its default label ("DUNGEON CHEST 2"). The name is the prop's own (saved with it), so the storage screen and
 * every order that points at the chest show it. Needs the golem beside it, as the screen does. Says what happened.
 */
export function renameStorage(w: World, a: Actor, propId: string, name: string): OrderOutcome {
  const say = (ok: boolean, text: string): OrderOutcome => { actorMessage(w, a, text); return { ok, text }; };
  const area = areaOf(w, a), p = area.prop(propId);
  if (!p?.inventory || !propDef(p.kind).storage) return say(false, STORE_TEXT.gone);
  if (Math.hypot(a.x - p.x, a.y - p.y) > propReach(p.kind) + 8) return say(false, STORE_TEXT.far);
  const clean = cleanPropName(name);
  if (!clean || clean === defaultPropName(area, p)) { area.setPropName(p.id, undefined); return say(true, `NAMED ${propName(area, p)}`); }
  area.setPropName(p.id, clean);
  return say(true, `NAMED ${clean}`);
}

// ---------------------------------------------------------------- management screen
export interface OrderOutcome { ok: boolean; text: string }
export const ORDER_TEXT = { given: "ORDER GIVEN", waits: "ORDER GIVEN. IT WAITS FOR A CORE" } as const;

/**
 * Give a worker an order from the management screen: setWorkerOrder, with its
 * refusal (out of reach, no sight, not a worker, unknown or invalid order, can't
 * do that work, busy) said in words. The order replaces the one it had.
 */
export function giveWorkerOrder(w: World, a: Actor, targetId: string, order: JobOrder): OrderOutcome {
  const why = orderRefusal(w, a, targetId, order);
  if (why) { actorMessage(w, a, why); return { ok: false, text: why }; }
  const target = actorById(w, targetId)!;
  if (!setWorkerOrder(w, a, targetId, order)) { const text = "IT WILL NOT TAKE THE ORDER"; actorMessage(w, a, text); return { ok: false, text }; }
  const text = powered(target) ? ORDER_TEXT.given : ORDER_TEXT.waits;
  actorMessage(w, a, text);
  return { ok: true, text };
}

export const FOLLOW_TEXT = { on: "IT WILL FOLLOW YOU", off: "IT STOPS FOLLOWING YOU" } as const;
/**
 * FOLLOW ME / STOP FOLLOWING ME: if the body is following `a`, it stops where it is; otherwise it is given a follow
 * order (replacing the one it had), behind the same rules as any order.
 */
export function toggleFollow(w: World, a: Actor, targetId: string): OrderOutcome {
  const say = (ok: boolean, text: string): OrderOutcome => { actorMessage(w, a, text); return { ok, text }; };
  const why = workerRefusal(w, a, targetId);
  if (why) return say(false, why);
  const target = actorById(w, targetId)!;
  if (isFollowing(target, a.id)) { setWorkerOrder(w, a, targetId, null); return say(true, FOLLOW_TEXT.off); }
  const refused = orderRefusal(w, a, targetId, followOrder(a.id));
  if (refused) return say(false, refused);
  setWorkerOrder(w, a, targetId, followOrder(a.id));
  return say(true, powered(target) ? FOLLOW_TEXT.on : ORDER_TEXT.waits);
}

export const AUTO_TEXT = { off: "AUTO-WORK OFF", gone: "THAT WORK LIST IS GONE", waits: "AUTO-WORK ON. IT WAITS FOR A CORE" } as const;
/**
 * The Auto-Work button: put the worker on Auto-Work by work priority list `list` (replacing its order, or the list it
 * was on), or with `list` null turn Auto-Work off, which leaves it with no order. The same reach and sight rules as
 * any order. Any other order given to it turns Auto-Work off by replacing it.
 */
export function setAutoWork(w: World, a: Actor, targetId: string, list: number | null): OrderOutcome {
  const say = (ok: boolean, text: string): OrderOutcome => { actorMessage(w, a, text); return { ok, text }; };
  const why = workerRefusal(w, a, targetId);
  if (why) return say(false, why);
  const target = actorById(w, targetId)!;
  if (list === null) {
    if (isAutoWorking(target)) setWorkerOrder(w, a, targetId, null);
    return say(true, AUTO_TEXT.off);
  }
  const chosen = workListWithId(w.work, list);
  if (!chosen) return say(false, AUTO_TEXT.gone);
  const text = powered(target) ? `AUTO-WORK ON: ${chosen.name.toUpperCase()}` : AUTO_TEXT.waits;
  if (isAutoWorking(target) && target.job!.args.list === list) return say(true, text);
  const refused = orderRefusal(w, a, targetId, autoWorkOrder(list));
  if (refused) return say(false, refused);
  setWorkerOrder(w, a, targetId, autoWorkOrder(list));
  return say(true, text);
}

export const SCHEDULE_TEXT = { gone: "THAT SCHEDULE IS GONE" } as const;
/**
 * The management screen's SCHEDULE: put the worker on schedule `id`, behind the same reach and sight rules as any
 * order. Its order is left alone, and it needs no power.
 */
export function setWorkerSchedule(w: World, a: Actor, targetId: string, id: number): OrderOutcome {
  const say = (ok: boolean, text: string): OrderOutcome => { actorMessage(w, a, text); return { ok, text }; };
  const why = workerRefusal(w, a, targetId);
  if (why) return say(false, why);
  const chosen = scheduleWithId(w.schedules, id);
  if (!chosen) return say(false, SCHEDULE_TEXT.gone);
  actorById(w, targetId)!.schedule = id;
  return say(true, `SCHEDULE: ${chosen.name.toUpperCase()}`);
}

export type WorkerControl = "pause" | "resume" | "cancel";
/** Pause, resume (or retry a blocked order) or cancel a worker's order: pauseJob / resumeJob / setWorkerOrder(null), behind the same reach and sight rules. */
export function controlWorker(w: World, a: Actor, targetId: string, what: WorkerControl): OrderOutcome {
  const say = (ok: boolean, text: string): OrderOutcome => { actorMessage(w, a, text); return { ok, text }; };
  const why = workerRefusal(w, a, targetId);
  if (why) return say(false, why);
  const target = actorById(w, targetId)!, job = target.job;
  if (!job) return say(false, "IT HAS NO ORDER");
  if (what === "cancel") {
    const auto = isAutoWorking(target);
    setWorkerOrder(w, a, targetId, null);
    return say(true, auto ? AUTO_TEXT.off : "ORDER CANCELLED");
  }
  if (job.status === "done") return say(false, "THAT ORDER IS DONE");
  if (what === "pause") {
    if (job.status === "paused" && job.reason === "manual") return say(false, "IT IS ALREADY PAUSED");
    pauseJob(w, target);
    return say(true, "ORDER PAUSED");
  }
  if (job.status === "running") return say(false, "IT IS ALREADY WORKING");
  resumeJob(w, target);
  return say(true, powered(target) ? "ORDER RESUMED" : "NO POWER. IT WAITS FOR A CORE");
}


// ---------------------------------------------------------------- naming and transfer
/**
 * Give an orderable body (a worker) a name of its own, or clear it (empty). The name goes in front of its kind
 * everywhere it is shown ("BOB - WORKER GOLEM"). Needs the commander within reach and in sight, as the orders do.
 */
export function renameActor(w: World, a: Actor, targetId: string, name: string): OrderOutcome {
  const say = (ok: boolean, text: string): OrderOutcome => { actorMessage(w, a, text); return { ok, text }; };
  const why = workerRefusal(w, a, targetId);
  if (why) return say(false, why);
  const target = actorById(w, targetId)!, clean = cleanActorName(name);
  if (clean) target.name = clean; else delete target.name;
  return say(true, clean ? `NAMED ${actorLabel(target)}` : `NAME CLEARED`);
}

export interface TransferOutcome { ok: boolean; moved: number; text: string }
export const TRANSFER_TEXT = {
  empty: "NOTHING THERE TO MOVE",
  theirFull: "ITS PACK IS FULL",
  packFull: "YOUR PACK IS FULL",
  noWear: "IT CAN'T WEAR THAT",
} as const;

/**
 * The transfer screen's move: up to `n` of what slot `slot` holds goes from the commander's pack to the worker's
 * (`give`) or from the worker's to the commander's (`take`). As much as fits moves, the rest stays; a refusal
 * changes nothing.
 */
export function transferWithActor(w: World, a: Actor, targetId: string, dir: "give" | "take", slot: number, n: number): TransferOutcome {
  const out = (ok: boolean, moved: number, text: string): TransferOutcome => { actorMessage(w, a, text); return { ok, moved, text }; };
  const why = workerRefusal(w, a, targetId);
  if (why) return out(false, 0, why);
  const target = actorById(w, targetId)!;
  const from = dir === "give" ? packRef(a) : packRef(target), to = dir === "give" ? packRef(target) : packRef(a);
  const s = inventoryHandle(w, from)?.inventory[slot];
  if (!s) return out(false, 0, TRANSFER_TEXT.empty);
  const item = s.item, want = Math.max(1, Math.min(Math.floor(n), s.n));
  const moved = transferSlot(w, from, to, slot, want), full = dir === "give" ? TRANSFER_TEXT.theirFull : TRANSFER_TEXT.packFull;
  if (!moved) return out(false, 0, full);
  const text = `${dir === "give" ? "GAVE" : "TOOK"} ${moved}${moved < want ? ` OF ${want}` : ""} ${ITEM_NAMES[item]}${moved < want ? `. ${full}` : ""}`;
  if (dir === "give") return out(true, moved, text);
  tookByHand(w, a, item, moved, moved < want ? full : "");
  return { ok: true, moved, text };
}

/** What to say when one body can't fit or strip another. */
function fitRefusal(chk: FitCheck): string {
  if (chk.ok) return "";
  if (chk.reason === "empty") return TRANSFER_TEXT.empty;
  if (chk.reason === "fitterFull") return TRANSFER_TEXT.packFull;
  if (chk.reason === "bodyFull") return gearRefusal({ ok: false, reason: "noRoom", item: chk.item, over: chk.over, shrinks: true });
  return TRANSFER_TEXT.noWear;
}

/**
 * Put gear from the commander's pack slot `slot` on the worker (a rune into its rune slot). `into` names the gear slot
 * to fill; without it the first free slot of the item's kind is used. What it swaps out comes back to the commander's
 * pack. The worker's own pack is not involved. A refusal changes nothing.
 */
export function equipActor(w: World, a: Actor, targetId: string, slot: number, into?: GearSlot): TransferOutcome {
  const out = (ok: boolean, text: string): TransferOutcome => { actorMessage(w, a, text); return { ok, moved: ok ? 1 : 0, text }; };
  const why = workerRefusal(w, a, targetId);
  if (why) return out(false, why);
  const target = actorById(w, targetId)!, s = a.inventory[slot];
  if (!s) return out(false, TRANSFER_TEXT.empty);
  const r = fitGear(w, a, target, slot, into);
  return r.ok ? out(true, `${actorLabel(target)} WEARS ${ITEM_NAMES[r.item]}`) : out(false, fitRefusal(r));
}

/** Take what the worker wears in `gear` off, into the commander's pack (refused, changing nothing, if it doesn't fit). */
export function unequipActor(w: World, a: Actor, targetId: string, gear: GearSlot): TransferOutcome {
  const out = (ok: boolean, text: string): TransferOutcome => { actorMessage(w, a, text); return { ok, moved: ok ? 1 : 0, text }; };
  const why = workerRefusal(w, a, targetId);
  if (why) return out(false, why);
  const r = stripGear(w, a, actorById(w, targetId)!, gear);
  if (r.ok) return out(true, `TOOK OFF ${ITEM_NAMES[r.item]}`);
  return out(false, r.reason === "empty" ? "NOTHING WORN THERE" : fitRefusal(r))
}
