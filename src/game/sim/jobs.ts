// Orders outlive their short, area-bound tasks. All continuation state is
// plain data on Actor.job, including a receipt written at a task's fire point.
import { JOB_KINDS } from "../content/jobs";
import { actorDef, capable } from "../content/actors";
import { harvestDefOf } from "../content/harvest";
import { ITEMS, type ItemId } from "../content/items";
import { CRAFT_RECIPES, isStation, type StationId } from "../content/crafting";
import { RUNE_NODES } from "../content/runes";
import { propDef, propReach } from "../content/props";
import { isBroken } from "../content/durability";
import { actorById, areaOf, emit, getArea, type Actor, type World } from "../world/world";
import type { Destination, Job, JobOrder, Json, PropRef } from "../world/jobs";
import { RUNE_PASSAGE, channelProgress, reformFrom, type TaskSpec, type Target } from "../content/tasks";
import { chooseStation, matchingStations } from "./stations";
import { zoneHolds, zoneMiddle, zoneSpot, zoneWithId } from "./places";
import { actorBoxes, boxFree } from "./collision";
import { reform } from "./runes";
import { AREAS } from "../world/areas";
import { beginTask, faceTo } from "./tasks";
import { countItem, roomFor } from "./inventory";
import { actorSpeed, harvestPower, powered } from "./actorStats";
import { lineOfSight, navGrid, reachable, walkStraight, walkTo } from "./navigation";
import { zoneAt, zoneById } from "../world/zones";
import { firstHops, meansOf, type Hop } from "./routes";
import { inPortal, portalById, portalStand, walkThrough } from "./portals";
import type { Area } from "../world/area";
import { craftEntry, craftLocked, orderCraft, outputFits } from "./crafting";
import { inventoryHandle, storageRef } from "./storage";
import { roomIn } from "./inventoryOps";
import { harvestStep } from "./harvesting";
import { workListOr } from "../world/workLists";
import { DECONSTRUCT_DUR, isBlueprint, planOf } from "../content/build";
import { salvageOf } from "./build";
import { constructSpec, unitsCarried, workReach, workSpot } from "./construct";
import { LOOSE_REACH, findSite, isSite, nextFetch, supplySpot } from "./constructing";
import { activeWork, carriesLoad, findSource, findStore, hasRoom, isWorkOf, noRoomFor, skipKey } from "./autoWork";

export interface JobHandler {
  validate: (args: Record<string, Json>) => boolean;
  step: (w: World, a: Actor, job: Job, dt: number) => void;
}
const text = (x: Json | undefined): x is string => typeof x === "string" && x.length > 0;
const positive = (x: Json | undefined) => typeof x === "number" && Number.isSafeInteger(x) && x > 0;
const refOf = (x: Json | undefined): PropRef | null => x && typeof x === "object" && !Array.isArray(x) && text(x.area) && text(x.prop) ? { area: x.area, prop: x.prop } : null;
const validRef = (x: Json | undefined) => { const ref = refOf(x); return !!ref && !!AREAS[ref.area]; };
/** A player zone's id as an order argument. */
const zoneArg = (x: Json | undefined): number | undefined => (positive(x) ? (x as number) : undefined);
const optionalZone = (x: Json | undefined) => x === undefined || positive(x);
/** A gather's `storage` when it is "any chest in a zone": the zone's id. */
export const storageZone = (x: Json | undefined): number | undefined => (x && typeof x === "object" && !Array.isArray(x) ? zoneArg(x.playerZone) : undefined);
/** Every player zone an order names. */
const zonesNamed = (p: Record<string, Json>): number[] => [p.playerZone, p.fromPlayerZone, storageZone(p.storage)].flatMap((x) => zoneArg(x) ?? []);
/** Does the order name a zone that is not there? */
const zoneGone = (w: World, order: JobOrder) => zonesNamed(order.args).some((id) => !zoneWithId(w.zoning, id));
const quantity = (j: Job) => j.args.repeat === true ? Infinity : j.args.amount as number;
const stop = (a: Actor) => { a.vx = 0; a.vy = 0; a.moving = false; };

/** At work no order owns, which a new order must wait out. (Being given back by a rune is not that: the order simply starts after it.) */
const busy = (a: Actor) => !!a.task && a.task.jobId === undefined && a.task.kind !== "materialise";

export function assignJob(w: World, a: Actor, order: JobOrder): boolean {
  const def = JOB_KINDS[order.kind], handler = JOB_HANDLERS[order.kind];
  if (!def || !handler || !handler.validate(order.args) || zoneGone(w, order) || !def.capabilities.every((c) => capable(a, c))) return false;
  if (busy(a)) return false;
  cancelJob(w, a);
  a.job = {
    ...JSON.parse(JSON.stringify(order)), id: ++a.jobSeq, phase: def.phase, status: powered(a) ? "running" : "paused",
    completed: 0, waiting: false, transit: false, result: null, target: null, nav: null, retryAt: 0, failures: 0,
    reason: powered(a) ? null : "power",
  };
  emit(w, { t: "jobChanged", actor: a.id, status: a.job!.status });
  return true;
}

/**
 * Why a walk-up command on `targetId` is refused before the order itself is
 * looked at (a message for the management screen), or null if the commander can
 * reach it: a worker, in the commander's area, within reach, in clear sight.
 */
export function workerRefusal(w: World, commander: Actor, targetId: string): string | null {
  const target = actorById(w, targetId);
  if (!target || !capable(target, "worker")) return "THAT IS NOT A WORKER";
  if (target.area !== commander.area || Math.hypot(target.x - commander.x, target.y - commander.y) > actorDef(target).body.reach + 8) return "STEP UP TO THE WORKER";
  if (!lineOfSight(areaOf(w, commander), commander, target)) return "NO CLEAR LINE TO THE WORKER";
  return null;
}

/** What is wrong with the arguments of an order, in words (the handler's `validate` only says yes or no). */
function argumentRefusal(order: JobOrder): string {
  const p = order.args;
  if (order.kind === "gatherDeposit") {
    if (!text(p.resource) || !ITEMS[p.resource as ItemId]) return "NO SUCH RESOURCE";
    if (!text(p.fromArea) || !AREAS[p.fromArea]) return "NO SUCH SOURCE AREA";
    if (p.storage !== null && !validRef(p.storage) && storageZone(p.storage) === undefined) return "NO SUCH STORAGE";
  } else if (order.kind === "craftAt") {
    if (p.station !== null && !validRef(p.station)) return "NO SUCH STATION";
    if (!CRAFT_RECIPES.some((r) => r.id === p.recipe)) return "NO SUCH RECIPE";
  } else if (order.kind === "walk") return "THERE IS NOWHERE TO GO";
  else if (order.kind === "autoWork") return "NO SUCH WORK LIST";
  else if (order.kind === "follow") return "THERE IS NO ONE TO FOLLOW";
  return p.repeat === true || positive(p.amount) ? "THAT ORDER IS NOT VALID" : "THE AMOUNT IS NOT VALID";
}

/**
 * Why `setWorkerOrder` would refuse `order` for this commander and worker, in
 * the screen's words, or null if it would be accepted. Mirrors setWorkerOrder
 * and assignJob check for check, so the two never disagree (tested).
 */
export function orderRefusal(w: World, commander: Actor, targetId: string, order: JobOrder): string | null {
  const why = workerRefusal(w, commander, targetId);
  if (why) return why;
  const target = actorById(w, targetId)!, def = JOB_KINDS[order.kind], handler = JOB_HANDLERS[order.kind];
  if (!def || !handler) return "THAT KIND OF ORDER IS UNKNOWN";
  if (!handler.validate(order.args)) return argumentRefusal(order);
  if (zoneGone(w, order)) return "THAT ZONE IS GONE";
  if (!def.capabilities.every((c) => capable(target, c))) return "IT CANNOT DO THAT WORK";
  if (busy(target)) return "IT IS BUSY. TRY AGAIN IN A MOMENT";
  return null;
}

/** Walk-up management command (the management screen's only way to order a worker; see commands.ts: giveWorkerOrder). */
export function setWorkerOrder(w: World, commander: Actor, targetId: string, order: JobOrder | null): boolean {
  if (workerRefusal(w, commander, targetId)) return false;
  const target = actorById(w, targetId)!;
  if (order) return assignJob(w, target, order);
  cancelJob(w, target);
  return true;
}

export function cancelJob(w: World, a: Actor) {
  if (!a.job) return;
  const task = a.task;
  if (task?.jobId === a.job.id) {
    a.task = null;
    // called off part way into a rune: what had already left is given back
    if (task.kind === "channel" && task.target && channelProgress(task) > RUNE_PASSAGE.charge) reform(a, task.target, reformFrom(channelProgress(task)));
  }
  a.queue = a.queue.filter((t) => t.jobId !== a.job!.id);
  a.job = null; stop(a);
  emit(w, { t: "jobChanged", actor: a.id, status: "idle" });
}
export function pauseJob(w: World, a: Actor) {
  if (!a.job || a.job.status === "done") return;
  a.job.status = "paused"; a.job.reason = "manual"; stop(a);
  emit(w, { t: "jobChanged", actor: a.id, status: "paused" });
}
export function resumeJob(w: World, a: Actor) {
  if (!a.job || a.job.status === "done") return;
  a.job.status = powered(a) ? "running" : "paused";
  a.job.reason = powered(a) ? null : "power";
  a.job.failures = 0; a.job.retryAt = 0;
  emit(w, { t: "jobChanged", actor: a.id, status: a.job.status });
}

function block(w: World, a: Actor, reason: string) {
  const job = a.job!;
  job.status = "blocked"; job.reason = reason; job.failures++;
  job.retryAt = w.time + Math.min(8, 1 + job.failures); job.nav = null;
  stop(a);
  emit(w, { t: "jobChanged", actor: a.id, status: "blocked", reason });
}
function finish(w: World, a: Actor) {
  a.job!.status = "done"; a.job!.reason = null; a.job!.nav = null; stop(a);
  emit(w, { t: "jobChanged", actor: a.id, status: "done" });
}
function work(a: Actor, spec: TaskSpec, target: Target) {
  faceTo(a, target.x, target.y);
  beginTask(a, spec, target);
  a.task!.jobId = a.job!.id;
  a.job!.waiting = true; a.job!.result = null;
  stop(a);
}

/** A way out of the area a body stands in: where it walks to (and how near) to take a hop, and the rune it then channels. */
interface Way { hop: Hop; x: number; y: number; range: number; rune?: string }
function wayIn(area: Area, a: Actor, hop: Hop): Way | null {
  if (hop.via === "rune") {
    const p = area.prop(RUNE_NODES[hop.from].prop);
    return p ? { hop, x: p.x, y: p.y, range: 15, rune: p.id } : null;
  }
  // A portal is walked into: a place inside its box where this body can stand (sim/portals.ts).
  const p = portalById(area, hop.portal), at = p && portalStand(p, navGrid(area, a).free);
  return at ? { hop, x: at.x, y: at.y, range: 1 } : null;
}

/**
 * Walk to a local target, or set out for another area: by rune (walk up, channel, travel) or on foot through a
 * portal (a road, a door, the dug-out stair), whichever ways the route offers (sim/routes.ts). A body keeps to the
 * way it has set out on (its saved walk goal); choosing afresh, it takes the nearest one it can walk to.
 */
function approach(w: World, a: Actor, goal: Destination, dt: number, fail: (reason: string) => void = (reason) => block(w, a, reason)): boolean {
  if (a.area !== goal.area) {
    const area = areaOf(w, a), hops = firstHops(w, meansOf(a), a.area, goal.area);
    if (!hops.length) { fail(capable(a, "travel") ? "noRoute" : "noTravel"); return false; }
    const ways = hops.flatMap((h) => wayIn(area, a, h) ?? []);
    if (!ways.length) { fail(hops[0].via === "rune" ? "missingRune" : "pathBlocked"); return false; }
    const heading = a.job!.nav?.goal;
    let way = ways.find((x) => `${a.area}:${x.x},${x.y}:${x.range}` === heading);
    if (!way) {
      const near = [...ways].sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y));
      way = near.find((x) => reachable(w, a, x)) ?? near[0];
    }
    const result = walkTo(w, a, { area: a.area, x: way.x, y: way.y, range: way.range }, dt);
    if (result === "stuck") fail("pathBlocked");
    if (result === "arrived") {
      if (way.hop.via === "rune" && way.rune) {
        beginTask(a, { kind: "channel", dur: 2.2, effect: { op: "travel", destination: way.hop.to } }, { kind: "rune", x: way.x, y: way.y, propId: way.rune });
        a.task!.jobId = a.job!.id;
        a.job!.transit = true; a.job!.result = null;
        stop(a);
      } else if (way.hop.via === "portal") {
        // Nothing is channelled: with its feet in the box it steps through, as the maintainer does by pushing on.
        const p = portalById(area, way.hop.portal);
        if (!p || !inPortal(p, a.x, a.y) || !walkThrough(w, a, area, p)) fail("arrivalBlocked");
        else stop(a);
      }
    }
    return false;
  }
  const result = walkTo(w, a, goal, dt);
  if (result === "stuck") fail("pathBlocked");
  return result === "arrived";
}

/**
 * Pick up what the order's blows knocked loose: walk to it and reach for it, as the golem does with E. True while it is
 * at that. False when there is nothing left that its pack has room for. A stack it can't get to is left lying.
 */
function collectLoot(w: World, a: Actor, j: Job, dt: number): boolean {
  const lying = (ref: { area: string; id: string }) => { const l = w.areas.get(ref.area)?.looseItem(ref.id); return l && !l.taken ? l : undefined; };
  j.loot = (j.loot ?? []).filter(lying);
  const ref = j.loot.find((r) => roomFor(w, a, lying(r)!.item) > 0);
  if (!ref) return false;
  const l = lying(ref)!;
  const leave = () => { j.loot = j.loot!.filter((r) => r !== ref); j.nav = null; stop(a); };
  if (approach(w, a, { area: ref.area, x: l.x, y: l.y, range: LOOSE_REACH }, dt, leave)) {
    work(a, { kind: "reach", dur: 0.45, effect: { op: "takeLoose" } }, { kind: "item", looseId: l.id, x: l.x, y: l.y });
  }
  return true;
}

function gatherDeposit(w: World, a: Actor, j: Job, dt: number) {
  // `storage` null: it keeps what it gathers in its own pack. There is no deposit phase then, and the harvest
  // effect counts what each blow paid (sim/tasks.ts), so `completed` is what it gathered, not what it stored.
  // `storage` {playerZone}: any chest standing in that zone (the nearest with room).
  const item = j.args.resource as ItemId, storage = refOf(j.args.storage), dropIn = storageZone(j.args.storage), stores = !!storage || dropIn !== undefined;
  if (j.waiting) {
    const failed = j.result === false;
    j.waiting = false; j.result = null;
    if (failed && j.phase === "deposit") { block(w, a, "storageFull"); return; }
    if (failed) j.target = null;
  }
  if (j.completed >= quantity(j)) { finish(w, a); return; }
  if (j.phase !== "deposit" && collectLoot(w, a, j, dt)) return;
  const stock = countItem(a, item), remaining = quantity(j) - j.completed;
  const resource = j.target && w.areas.get(j.target.area)?.prop(j.target.prop);
  if (stores && j.phase !== "deposit" && stock > 0 && (stock >= remaining || roomFor(w, a, item) === 0 || (j.target && (!resource || !harvestDefOf(resource))))) { j.phase = "deposit"; j.target = null; }
  if (stores && j.phase === "deposit") {
    if (!stock) { j.phase = "gather"; j.target = null; return; }
    const ref = storage ?? chestInZone(w, a, j, dropIn!, item);
    if (!ref) return;
    const area = getArea(w, ref.area), p = area.prop(ref.prop);
    if (!p?.inventory || isBroken(p)) { block(w, a, "missingStorage"); return; }
    if (!approach(w, a, { area: area.id, x: p.x, y: p.y, range: propReach(p.kind) + 2 }, dt)) return;
    const h = inventoryHandle(w, storageRef(area.id, p.id));
    if (!h || !roomIn(h.inventory, h.capacity, item)) { block(w, a, "storageFull"); return; }
    work(a, { kind: "reach", dur: 0.45, effect: { op: "deposit", item, n: Math.min(stock, remaining) } }, { kind: "storage", propId: p.id, x: p.x, y: p.y });
    return;
  }
  // Where to gather: a player zone (`fromPlayerZone`), a place of the source area (`fromZone`, world/zones.ts:
  // "from the old road", not "from the surface"), or anywhere in `fromArea`.
  const wanted = zoneArg(j.args.fromPlayerZone), pz = zoneWithId(w.zoning, wanted);
  if (wanted !== undefined && !pz) { block(w, a, "missingZone"); return; }
  const source = getArea(w, pz ? pz.area : (j.args.fromArea as string)), zone = zoneById(source, text(j.args.fromZone) ? j.args.fromZone : undefined);
  if (a.area !== source.id) { approach(w, a, { area: source.id, ...(pz ? zoneMiddle(pz) : zone?.anchor ?? source.start), range: 1 }, dt); return; }
  if (!roomFor(w, a, item)) { block(w, a, "packFull"); return; }
  const within = (p: { x: number; y: number }) => (!zone || zoneAt(source, p.x, p.y) === zone) && (!pz || zoneHolds(pz, source.id, p.x, p.y));
  let p = j.target ? source.prop(j.target.prop) : undefined;
  // (a zone repainted under the order leaves its chosen source behind)
  if (!p || !harvestDefOf(p) || (pz && !within(p))) {
    const candidates = source.props.filter((p) => { const d = harvestDefOf(p); return (d?.perHit.item === item || d?.final?.item === item) && within(p); })
      .sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y) || (p.id < q.id ? -1 : 1));
    // (nearest first; whether it can be walked to is asked of the region graph, not by searching a path to each)
    p = candidates.find((p) => reachable(w, a, { x: p.x, y: p.y, range: propReach(p.kind) + 2 }));
    if (!p) {
      if (stock && stores) { j.phase = "deposit"; j.target = null; return; }
      block(w, a, "noResource"); return;
    }
    j.target = { area: source.id, prop: p.id };
  }
  if (!approach(w, a, { area: source.id, x: p.x, y: p.y, range: propReach(p.kind) + 2 }, dt)) return;
  const hit = harvestStep(a, p);
  if (!hit) { block(w, a, "cannotHarvest"); return; }
  if (hit.rewards.some((r) => roomFor(w, a, r.item) < r.n)) {
    if (stock && stores) { j.phase = "deposit"; j.target = null; }
    else block(w, a, "packFull");
    return;
  }
  work(a, { kind: "punch", dur: 0.75, effect: { op: "harvest" } }, { kind: "harvest", propId: p.id, x: p.x, y: p.y });
}

/**
 * The chest of a "any chest in this zone" gather: the one it is making for while that still stands in the zone with
 * room, else the nearest that does. Null: it has blocked, saying why (the zone gone, no chest in it, all full).
 */
function chestInZone(w: World, a: Actor, j: Job, id: number, item: ItemId): PropRef | null {
  const z = zoneWithId(w.zoning, id);
  if (!z) { block(w, a, "missingZone"); return null; }
  const area = getArea(w, z.area);
  const chests = area.props.filter((p) => p.inventory && propDef(p.kind).storage && !isBroken(p) && zoneHolds(z, area.id, p.x, p.y));
  if (!chests.length) { block(w, a, "missingStorage"); return null; }
  const room = chests.filter((p) => { const h = inventoryHandle(w, storageRef(area.id, p.id)); return !!h && roomIn(h.inventory, h.capacity, item) > 0; });
  const held = j.target && room.find((p) => j.target!.area === area.id && p.id === j.target!.prop);
  const near = [...room].sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y) || (p.id < q.id ? -1 : 1));
  const pick = held || (a.area === area.id ? near.find((p) => reachable(w, a, { x: p.x, y: p.y, range: propReach(p.kind) + 2 })) : near[0]);
  if (!pick) { block(w, a, room.length ? "pathBlocked" : "storageFull"); return null; }
  j.target = { area: area.id, prop: pick.id };
  return j.target;
}

function craftAt(w: World, a: Actor, j: Job, dt: number) {
  if (j.waiting) {
    const ok = j.result;
    j.waiting = false; j.result = null;
    if (ok) j.completed++;
    else { block(w, a, "craftChanged"); return; }
  }
  if (j.completed >= quantity(j)) { finish(w, a); return; }
  const recipe = CRAFT_RECIPES.find((r) => r.id === j.args.recipe);
  if (!recipe) { block(w, a, "missingStation"); return; }
  // `station` names one bench. Null: any station that will do, within `playerZone` and of `stationKind` if given.
  const fixed = refOf(j.args.station), zone = zoneArg(j.args.playerZone);
  if (zone !== undefined && !zoneWithId(w.zoning, zone)) { block(w, a, "missingZone"); return; }
  let station = fixed;
  if (fixed) {
    if (zone !== undefined && !matchingStations(w, a, { station: fixed, zone }).length) { block(w, a, "missingStation"); return; }
  } else {
    const query = { kind: isStation(String(j.args.stationKind)) ? (j.args.stationKind as StationId) : undefined, zone };
    // The choice holds while it is on its way there; setting out afresh (a new craft, after a block) chooses again,
    // so it goes to whichever is nearest now and has what it needs.
    const held = j.target && j.nav ? matchingStations(w, a, { ...query, station: j.target })[0] : undefined;
    station = held ? held.ref : chooseStation(w, a, recipe, query)?.ref ?? null;
    if (!station) { block(w, a, "missingStation"); return; }
    j.target = { ...station };
  }
  const area = getArea(w, station!.area), p = area.prop(station!.prop);
  if (!p || isBroken(p) || propDef(p.kind).station !== recipe.station) { block(w, a, "missingStation"); return; }
  if (!approach(w, a, { area: area.id, x: p.x, y: p.y, range: propReach(p.kind) + 2 }, dt)) return;
  const entry = craftEntry(w, a, recipe, p);
  if (craftLocked(w, a, recipe.station) || entry.status !== "ok") { block(w, a, entry.status === "ok" ? "unknown" : entry.status); return; }
  if (!outputFits(w, a, recipe)) { block(w, a, "packFull"); return; }
  if (!orderCraft(w, a, recipe.station, recipe.id, p.id)) { block(w, a, "craftChanged"); return; }
  a.task!.jobId = j.id; j.waiting = true; j.result = null; stop(a);
}

function walk(w: World, a: Actor, j: Job, dt: number) {
  const wanted = zoneArg(j.args.playerZone);
  if (wanted === undefined) {
    if (approach(w, a, { area: j.args.area as string, x: j.args.x as number, y: j.args.y as number, range: 1 }, dt)) finish(w, a);
    return;
  }
  // Into a player zone: from elsewhere, head for its middle; once in its area, pick a spot in it and stand there.
  const z = zoneWithId(w.zoning, wanted);
  if (!z) { block(w, a, "missingZone"); return; }
  if (a.area !== z.area) { approach(w, a, { area: z.area, ...zoneMiddle(z), range: 1 }, dt); return; }
  if (!j.aim || !zoneHolds(z, j.aim.area, j.aim.x, j.aim.y)) {
    const spot = zoneSpot(w, a, areaOf(w, a), z);
    if (!spot) { block(w, a, "pathBlocked"); return; }
    j.aim = { area: a.area, ...spot };
  }
  if (approach(w, a, { ...j.aim, range: 1 }, dt, (reason) => { j.aim = undefined; block(w, a, reason); })) finish(w, a);
}

// ---------------------------------------------------------------- following
/** How close a follower comes before it stands, how far the other gets before it sets off again (px). */
export const FOLLOW_NEAR = 28, FOLLOW_FAR = 40;
/** How far the followed body moves before a follower re-aims, and how long it waits when it can't get there (s). */
const FOLLOW_REAIM = 24, FOLLOW_WAIT = 2;
/** Nearer than this, a follower pushed into gives way, so it can never hold anyone in a corner. */
const FOLLOW_ROOM = 18;

/** Step back from a body walking into it: straight away from them, else to one side. */
function giveWay(w: World, a: Actor, other: Actor, dt: number) {
  const dx = a.x - other.x, dy = a.y - other.y, d = Math.hypot(dx, dy) || 1;
  if (d >= FOLLOW_ROOM || other.vx * dx + other.vy * dy <= d) return;
  const area = areaOf(w, a), bodies = actorBoxes(w, area.id, a.id), box = actorDef(a).body.box, step = actorSpeed(w, a) * dt;
  for (const [ux, uy] of [[dx / d, dy / d], [-dy / d, dx / d], [dy / d, -dx / d]]) {
    const x = a.x + ux * step, y = a.y + uy * step;
    if (!boxFree(area, x, y, bodies, box)) continue;
    a.x = x; a.y = y; a.moving = true; a.phase += step * 0.2;
    return;
  }
}

/**
 * Keep with `leader`, wherever it goes, until told otherwise. It never blocks for want of a way (that would end the
 * order after a few tries, and raise an alert each time): it waits a moment and tries again.
 */
function follow(w: World, a: Actor, j: Job, dt: number) {
  const leader = actorById(w, j.args.leader as string);
  if (!leader || leader.id === a.id) { block(w, a, "noLeader"); return; }
  const gap = leader.area === a.area ? Math.hypot(leader.x - a.x, leader.y - a.y) : Infinity;
  if (gap <= (j.phase === "stay" ? FOLLOW_FAR : FOLLOW_NEAR) && lineOfSight(areaOf(w, a), a, leader)) {
    j.phase = "stay"; j.nav = null; j.aim = undefined; stop(a);
    faceTo(a, leader.x, leader.y);
    giveWay(w, a, leader, dt);
    return;
  }
  if (w.time < j.retryAt) { stop(a); return; }
  j.phase = "follow";
  // With a clear line to the leader it simply walks at them; a path is planned only to get round something.
  // (stopping a hair inside FOLLOW_NEAR, so that arriving counts as near)
  if (leader.area === a.area && walkStraight(w, a, leader, FOLLOW_NEAR - 0.5, dt)) { j.nav = null; j.aim = undefined; return; }
  stop(a);
  if (!j.aim || j.aim.area !== leader.area || Math.hypot(j.aim.x - leader.x, j.aim.y - leader.y) > FOLLOW_REAIM) j.aim = { area: leader.area, x: leader.x, y: leader.y };
  const wait = () => { j.phase = "wait"; j.retryAt = w.time + FOLLOW_WAIT; j.nav = null; j.aim = undefined; stop(a); };
  if (approach(w, a, { ...j.aim, range: FOLLOW_NEAR }, dt, wait)) j.aim = undefined;
}

// ---------------------------------------------------------------- Auto-Work
/** How long an auto-worker with nothing to do waits before it looks again (s). */
export const AUTO_RETRY = 3;
/** How long it leaves alone what it could not get to or work, while it has other things to do (s). */
const SKIP_FOR = 20;

/**
 * Auto-Work's Constructing, at the site it has chosen (`j.site`; what it chooses is sim/constructing.ts). A blueprint:
 * fetch all there is to be had of what it lacks, then go and put that in, a unit after another. A marked thing: take it
 * apart. False, with the site given up: there is nothing (more) for it to do there.
 */
function construct(w: World, a: Actor, j: Job, dt: number, skip: ReadonlySet<string>, leave: (ref: PropRef) => void): boolean {
  const ref = j.site!, area = w.areas.get(ref.area), p = area?.prop(ref.prop);
  const quit = () => { j.site = j.siteAt = j.fetch = undefined; j.phase = "gather"; j.target = null; j.nav = null; return false; };
  if (!area || !isSite(p) || skip.has(skipKey(ref))) return quit();
  const take = (items: ItemId[]) => { j.carry = [...new Set([...(j.carry ?? []), ...items])]; };
  const goal = { area: area.id, ...(j.siteAt ?? workSpot(p)), range: workReach(p) }, giveUp = () => { leave(ref); quit(); };

  if (!isBlueprint(p)) {
    j.phase = "dismantle"; j.target = ref;
    if (!approach(w, a, goal, dt, giveUp)) return true;
    take(salvageOf(p)!.map((c) => c.item));
    work(a, { kind: "dismantle", dur: DECONSTRUCT_DUR / Math.max(0.1, harvestPower(a)), effect: { op: "deconstruct" } }, { kind: "dismantle", propId: p.id, x: p.x, y: p.y });
    return true;
  }

  // what it brought is in: is there more to be had?
  if (j.phase === "build" && !unitsCarried(a, p)) j.phase = "fetch";
  if (j.phase !== "build") {
    j.phase = "fetch";
    // (it keeps to what it set out for while there is any there)
    if (!j.fetch || !supplySpot(w, j.fetch)) { j.fetch = nextFetch(w, a, ref, p, skip) ?? undefined; j.nav = null; }
    if (j.fetch) {
      const f = j.fetch, from = { area: f.area, prop: (f.prop ?? f.loose)! }, at = supplySpot(w, f)!;
      j.target = from;
      if (!approach(w, a, { area: f.area, ...at }, dt, () => { leave(from); j.fetch = undefined; })) return true;
      take([f.item]);
      j.fetch = undefined;
      if (f.loose) work(a, { kind: "reach", dur: 0.45, effect: { op: "takeLoose", n: f.n } }, { kind: "item", looseId: f.loose, x: at.x, y: at.y });
      else work(a, { kind: "reach", dur: 0.45, effect: { op: "withdraw", item: f.item, n: f.n } }, { kind: "storage", propId: f.prop, x: at.x, y: at.y });
      return true;
    }
    if (!unitsCarried(a, p)) return quit();
    j.phase = "build"; j.nav = null;
  }
  j.target = ref;
  if (!approach(w, a, goal, dt, giveUp)) return true;
  work(a, constructSpec(a, planOf(p)!), { kind: "blueprint", propId: p.id, x: p.x, y: p.y });
  return true;
}

/**
 * Work by the numbers of a work priority list (`args.list`) until turned off; what it chooses is sim/autoWork.ts. It
 * never blocks for want of work (that would end it after a few tries): it waits and looks again. A source, a site or a
 * chest it can't get to or work is left alone until the next such wait, or for SKIP_FOR if it has other work meanwhile.
 */
function autoWork(w: World, a: Actor, j: Job, dt: number) {
  const list = workListOr(w.work, j.args.list);
  j.args.list = list.id;
  const skip = new Set(j.skip ?? []);
  const leave = (ref: PropRef) => {
    if (!skip.size) j.skipUntil = w.time + SKIP_FOR;
    skip.add(skipKey(ref)); j.skip = [...skip]; j.target = null; j.nav = null; stop(a);
  };
  if (j.waiting) {
    const failed = j.result === false;
    j.waiting = false; j.result = null;
    if (!failed) j.failures = 0;
    else if (j.target) leave(j.target);
  }
  if (j.carry) { j.carry = j.carry.filter((i) => countItem(a, i) > 0); if (!j.carry.length) delete j.carry; }
  const types = activeWork(a, list);
  // the numbers (or the list) changed what comes first: drop what it chose, and look at once
  const sig = `${list.id}:${types.map((t) => t.id).join()}`;
  if (sig !== j.sig) {
    j.sig = sig;
    if (j.phase !== "deposit") { j.phase = "gather"; j.target = null; j.nav = null; }
    j.site = j.siteAt = j.fetch = undefined;
    j.retryAt = 0;
  }
  if (j.phase === "wait") {
    if (w.time < j.retryAt) { stop(a); return; }
    j.phase = "gather"; j.skip = []; skip.clear();
  }
  const toStore = () => { j.phase = "deposit"; j.target = null; j.nav = null; };
  const wait = (why: NonNullable<Job["idle"]>) => {
    j.phase = "wait"; j.idle = why; j.retryAt = w.time + AUTO_RETRY; j.target = null; j.work = undefined; j.nav = null; stop(a);
  };

  if (j.phase === "deposit") {
    const next = findStore(w, a, skip);
    if (!next) { j.phase = "gather"; j.target = null; }
    else {
      // (it keeps to the chest it set out for while that still has room)
      const ref = j.target && !skip.has(skipKey(j.target)) && hasRoom(w, j.target, next.item) ? j.target : next.ref;
      j.target = ref;
      const area = getArea(w, ref.area), p = area.prop(ref.prop)!;
      if (!approach(w, a, { area: area.id, x: p.x, y: p.y, range: propReach(p.kind) + 2 }, dt, () => leave(ref))) return;
      work(a, { kind: "reach", dur: 0.45, effect: { op: "deposit", item: next.item, n: countItem(a, next.item) } }, { kind: "storage", propId: p.id, x: p.x, y: p.y });
      return;
    }
  }

  // at a blueprint, or fetching for it: it sees that through first
  if (j.site && construct(w, a, j, dt, skip, leave)) return;

  // what its last blows knocked loose comes before the next one
  if (collectLoot(w, a, j, dt)) return;

  let source = j.target ? w.areas.get(j.target.area)?.prop(j.target.prop) : undefined;
  if (!source || !harvestDefOf(source) || !types.some((t) => isWorkOf(t, source!.kind))) {
    source = undefined; j.target = null;
    if (skip.size && w.time >= (j.skipUntil ?? 0)) { skip.clear(); j.skip = []; }
    let full = false, short = false;
    for (const t of types) {
      if (t.auto!.kind === "construct") {
        const at = findSite(w, a, skip);
        full ||= at.full; short ||= at.short;
        if (!at.ref) continue;
        j.site = at.ref; j.siteAt = at.at; j.work = t.id; j.idle = undefined; j.phase = "fetch"; j.fetch = undefined;
        if (construct(w, a, j, dt, skip, leave)) return;
        continue;
      }
      // a full stack is put away before it gathers more
      if (carriesLoad(a) && findStore(w, a, skip)) { toStore(); return; }
      const found = findSource(w, a, t, skip);
      if (found === "full") {
        full = true;
        // room can be made for the more urgent work by emptying the pack
        if (findStore(w, a, skip)) { toStore(); return; }
        continue;
      }
      if (!found) continue;
      j.target = found; j.work = t.id; j.idle = undefined;
      source = getArea(w, found.area).prop(found.prop);
      break;
    }
    if (!source) {
      // nothing to work: put away what it has, then wait
      if (findStore(w, a, skip)) toStore();
      else wait(!types.length ? "noWork" : full ? "packFull" : short ? "noMaterials" : "noSource");
      return;
    }
  }
  const ref = j.target!;
  if (!approach(w, a, { area: ref.area, x: source.x, y: source.y, range: propReach(source.kind) + 2 }, dt, () => leave(ref))) return;
  const hit = harvestStep(a, source);
  if (!hit) { leave(ref); return; }
  // no room for this blow: choose again (which empties the pack first, if there is anywhere to)
  if (noRoomFor(w, a, source, hit)) { j.target = null; return; }
  work(a, { kind: "punch", dur: 0.75, effect: { op: "harvest" } }, { kind: "harvest", propId: source.id, x: source.x, y: source.y });
}

export const JOB_HANDLERS: Record<string, JobHandler> = {
  gatherDeposit: {
    validate: (p) => text(p.resource) && !!ITEMS[p.resource as ItemId] && text(p.fromArea) && !!AREAS[p.fromArea] && (p.fromZone === undefined || text(p.fromZone)) && optionalZone(p.fromPlayerZone)
      && (p.storage === null || validRef(p.storage) || storageZone(p.storage) !== undefined) && (p.repeat === true || positive(p.amount)),
    step: gatherDeposit,
  },
  craftAt: {
    validate: (p) => (p.station === null || validRef(p.station)) && (p.stationKind === undefined || (text(p.stationKind) && isStation(p.stationKind))) && optionalZone(p.playerZone)
      && text(p.recipe) && CRAFT_RECIPES.some((r) => r.id === p.recipe) && (p.repeat === true || positive(p.amount)),
    step: craftAt,
  },
  walk: {
    validate: (p) => text(p.area) && !!AREAS[p.area] && typeof p.x === "number" && Number.isFinite(p.x) && typeof p.y === "number" && Number.isFinite(p.y) && optionalZone(p.playerZone),
    step: walk,
  },
  follow: {
    validate: (p) => text(p.leader),
    step: follow,
  },
  autoWork: {
    validate: (p) => positive(p.list),
    step: autoWork,
  },
};

export function tickJob(w: World, a: Actor, dt: number) {
  const job = a.job;
  if (!job || job.status === "done") { if (!a.task) stop(a); return; }
  if (!powered(a)) { if (job.reason !== "manual") { job.status = "paused"; job.reason = "power"; } stop(a); return; }
  if (job.status === "paused" && job.reason === "power") { job.status = "running"; job.reason = null; }
  if (job.status === "paused") return;
  if (job.status === "blocked") {
    // Bounded retries. Impossible corridors and missing resources settle into
    // an explicit, savable blocked order, not an infinite active-work loop.
    if (job.failures >= 3 || w.time < job.retryAt) return;
    job.status = "running"; job.reason = null; job.nav = null;
  }
  if (a.task || a.queue.length) return;
  if (job.transit) {
    job.transit = false;
    const ok = job.result; job.result = null;
    if (!ok) { block(w, a, "arrivalBlocked"); return; }
  }
  const handler = JOB_HANDLERS[job.kind];
  if (!handler) { block(w, a, "unknownJob"); return; }
  handler.step(w, a, job, dt);
}

/** Where a gather puts what it gets: one chest, any chest in a player zone, or null for the body's own pack. */
export type GatherStore = PropRef | { playerZone: number } | null;
/**
 * `storage` null: the worker keeps what it gathers in its own pack (the order screen's INVENTORY), and the amount
 * counts what it gathered. `from` gathers in one authored place of the area (`fromZone`, a world/zones.ts id) or in
 * one of the keeper's zones (a number, World.zoning).
 */
export const gatherOrder = (resource: ItemId, fromArea: string, storage: GatherStore, amount: number, repeat = false, from?: string | number): JobOrder => ({
  kind: "gatherDeposit",
  args: { resource, fromArea, ...(typeof from === "number" ? { fromPlayerZone: from } : from ? { fromZone: from } : {}), storage: storage ? { ...storage } : null, amount, repeat },
});
/** Craft at `station`, or (null) at any station that will do: of `kind` if given, and within player zone `zone` if given. */
export const craftOrder = (station: PropRef | null, recipe: string, amount: number, repeat = false, where: { kind?: StationId; zone?: number } = {}): JobOrder => ({
  kind: "craftAt",
  args: { station: station ? { ...station } : null, ...(!station && where.kind ? { stationKind: where.kind } : {}), ...(where.zone !== undefined ? { playerZone: where.zone } : {}), recipe, amount, repeat },
});
/** Stand at a spot: the order screen's "go to". The spot should be free (sim/orders.ts: walkOptions picks one). */
export const walkOrder = (area: string, x: number, y: number): JobOrder => ({ kind: "walk", args: { area, x, y } });
/** Go into a player zone and stand there. The spot is chosen on arrival; `middle` only records where the zone was. */
export const zoneWalkOrder = (zone: number, area: string, middle: { x: number; y: number }): JobOrder => ({ kind: "walk", args: { area, x: middle.x, y: middle.y, playerZone: zone } });
/** Keep with the body `leader` until cancelled. */
export const followOrder = (leader: string): JobOrder => ({ kind: "follow", args: { leader } });
/** Is `a` under orders to follow `leader`? */
export const isFollowing = (a: Actor, leader: string) => a.job?.kind === "follow" && a.job.status !== "done" && a.job.args.leader === leader;
/** Find its own work by work priority list `list` (World.work) until turned off. Any other order replaces it. */
export const autoWorkOrder = (list: number): JobOrder => ({ kind: "autoWork", args: { list } });
/** Is `a` on Auto-Work? */
export const isAutoWorking = (a: Actor) => a.job?.kind === "autoWork" && a.job.status !== "done";
