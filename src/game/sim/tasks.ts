// Performing work. An actor holds one current Task and a queue. Each tick the
// task advances; at its fire point its Effect is applied to the world. This is
// the single path by which interactions change the world, for any actor.
import { slimeReach, strikeSlime } from "./slimes";
import { skeletonReach, strikeSkeleton } from "./skeletons";
import { wildReach, strikeAnimal } from "./wildlife";
import { strikeNpcs } from "./strike";
import { folkTalk } from "./folk";
import { keeperTalk } from "./shops";
import { browseWares } from "./trade";
import { TS, T, TILE_INTERACT } from "../content/tiles";
import { ITEMS } from "../content/items";
import { propDef, propReach } from "../content/props";
import { isBroken, isDamaged } from "../content/durability";
import { harvestDefOf } from "../content/harvest";
import { VISION_OFF_OPS } from "../content/vision";
import { TASK_KINDS, SLAM_RADIUS, type Effect, type TaskSpec, type Target } from "../content/tasks";
import { SLAM_RULES } from "../content/interactions";
import { PUNCH, golemBlow, slamming } from "../content/combat";
import { witness } from "./reactions";
import { answerArrest, rattled, serveTime, struckOut, wallStruck } from "./justice";
import { tell } from "./renown";
import { guildAct, readBoard } from "./guild";
import { strikeSturdy, sturdyReach } from "./sturdy";
import { applyClean } from "./mess";
import { applyRepair, buildablesHit, hurtBuildable, working } from "./durability";
import { meets } from "./requirements";
import { emit, setActorFlag, actorById, areaOf, getArea, type Actor, type World } from "../world/world";
import type { Area, PropInst } from "../world/area";
import { runePowered, stepCoreSlot } from "./ritual";
import { addItems, dropSpot, giveItem, removeItems, spawnLoose, tileFree, tossFrom } from "./inventory";
import { travel } from "./runes";
import { applyDeconstruct } from "./build";
import { applyConstruct, waitForRoom } from "./construct";
import { actorBoxes } from "./collision";
import { applyDialogueEffect } from "./dialogue";
import { corpseById } from "./corpses";
import { applyWear, applyTakeOff, gearRefusal } from "./gear";
import { applyCraft } from "./crafting";
import { powered } from "./actorStats";
import { harvestReach, harvestStep } from "./harvesting";
import { clearGrowth, growthReach } from "./regrowth";
import { rubbleReach, strikeRubble } from "./rubble";
import { mineWall, pickWork, wallAhead } from "./mining";
import { breakInto, fabricAhead, houseWork } from "./breaking";
import { portalBy, walkThrough } from "./portals";
import { capable } from "../content/actors";
import { applyAnalysis } from "./analysis";
import { packRef, storageRef, transferItems } from "./storage";
import { actorMessage } from "./messages";
import { lineOfSight } from "./navigation";
import { walledOff } from "./senses";
import { think } from "./monologue";
import { applySlotCore, canManage } from "./power";
import { applyDig } from "./digging";

/** Vision mode ends by itself when work starts that takes the golem's attention elsewhere (talking, rune travel, stations...). */
function endScanFor(a: Actor, spec: TaskSpec) {
  if (a.mode === "scan" && spec.effect && VISION_OFF_OPS.includes(spec.effect.op)) a.mode = "normal";
}

export function beginTask(a: Actor, spec: TaskSpec, target?: Target) {
  a.task = { ...spec, t: 0, fired: false, target, area: a.area };
  a.vx = 0; a.vy = 0;
  endScanFor(a, spec);
}

/** Add work to the actor's queue; it starts when the current task finishes. */
export function enqueueTask(a: Actor, spec: TaskSpec, target?: Target) {
  a.queue.push({ ...spec, t: 0, fired: false, target, area: a.area });
}

/** Advance the actor's work by dt. */
export function tickTask(w: World, a: Actor, dt: number) {
  if (!a.task && a.queue.length) { a.task = a.queue.shift()!; a.vx = 0; a.vy = 0; endScanFor(a, a.task); }
  const task = a.task;
  if (!task) return;
  if (task.jobId !== undefined && (!powered(a) || a.job?.status === "paused")) return;
  // Work is bound to the area it was started in; never let it fire elsewhere.
  if (task.area && task.area !== a.area) { a.task = null; return; }
  // (whoever stands where a blueprint is to be built steps out of it first)
  if (task.kind === "construct" && !task.fired && waitForRoom(w, a, task, dt)) return;
  task.t += dt;
  emit(w, { t: "taskTick", actor: a.id, task, dt });
  if (task.lead && task.t - dt < task.lead) stepCoreSlot(w, a, areaOf(w, a), task, dt);
  if (!task.fired && task.t >= TASK_KINDS[task.kind].fire(task.dur)) {
    task.fired = true;
    const ok = task.effect ? applyEffect(w, a, task.effect, task.target) : true;
    if (task.jobId !== undefined && a.job?.id === task.jobId) a.job.result = ok !== false;
  }
  // An effect may have replaced the task (e.g. picking up the arm begins attaching it).
  if (task.t >= task.dur && a.task === task) a.task = null;
}

/** Where a slam's fists meet the ground: in front of the actor, where golemSlam.ts plants them. */
export function strikePoint(a: Actor) {
  const fx = a.facing === "left" ? -1 : a.facing === "right" ? 1 : 0;
  const fy = a.facing === "up" ? -1 : a.facing === "down" ? 1 : 0;
  return { x: a.x + fx * 13, y: a.y + (fy > 0 ? 5 : fy < 0 ? -8 : 0) };
}

/**
 * The slammable tiles a blow at (x, y) reaches: any tile with SLAM_RULES that
 * has some part of it within `radius` of the blow (so a wall the fists land in,
 * or just beside, is hit, but the golem's own position is irrelevant). Runs of
 * tiles that act as one thing (anchorTopOfRun) count
 * once, as the same anchored target an interaction would carry. Nearest first.
 */
export function slamReach(area: Area, x: number, y: number, radius: number): Target[] {
  const found = new Map<string, { target: Target; d2: number }>();
  const tx0 = Math.floor((x - radius) / TS), tx1 = Math.floor((x + radius) / TS);
  const ty0 = Math.floor((y - radius) / TS), ty1 = Math.floor((y + radius) / TS);
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++) {
      const tile = area.tile(tx, ty), def = TILE_INTERACT[tile];
      if (!def || !SLAM_RULES[def.kind]) continue;
      // Distance from the blow to the nearest point of this tile's square.
      const dx = Math.max(tx * TS - x, 0, x - (tx + 1) * TS), dy = Math.max(ty * TS - y, 0, y - (ty + 1) * TS);
      const d2 = dx * dx + dy * dy;
      if (d2 > radius * radius) continue;
      let ay = ty;
      if (def.anchorTopOfRun) while (area.tile(tx, ay - 1) === tile) ay--;
      const key = `${tx},${ay}`, prev = found.get(key);
      if (!prev) found.set(key, { target: { kind: def.kind, x: tx * TS + def.dx, y: ay * TS + def.dy, tx, ty: ay }, d2 });
      else if (d2 < prev.d2) prev.d2 = d2;
    }
  return [...found.values()].sort((p, q) => p.d2 - q.d2).map((f) => f.target);
}

export function faceTo(a: Actor, x: number, y: number) {
  const dx = x - a.x, dy = y - (a.y - 4);
  a.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

/**
 * Run an effect after `delay` seconds of simulation time. It applies in the
 * area it was scheduled from (default: the actor's area now), even if the
 * actor has since travelled.
 */
export function schedule(w: World, delay: number, actor: Actor, effect: Effect, area = actor.area) {
  w.scheduled.push({ at: w.time + delay, actor: actor.id, area, effect });
}

/** Fire scheduled effects that are due. */
export function runScheduled(w: World) {
  if (!w.scheduled.length) return;
  const due = w.scheduled.filter((s) => s.at <= w.time);
  if (!due.length) return;
  w.scheduled = w.scheduled.filter((s) => s.at > w.time);
  for (const s of due) {
    const a = actorById(w, s.actor);
    if (a) applyEffect(w, a, s.effect, undefined, s.area);
  }
}

/** Apply one effect. `areaId` overrides the area it acts on (scheduled effects). */
export function applyEffect(w: World, a: Actor, e: Effect, target?: Target, areaId?: string): boolean | void {
  const area = areaId ? getArea(w, areaId) : areaOf(w, a);
  switch (e.op) {
    case "cue":
      emit(w, { t: "cue", cue: e.cue, x: target?.x ?? a.x, y: target?.y ?? a.y, actor: a.id });
      break;
    case "message":
      actorMessage(w, a, e.text);
      if (e.cue) emit(w, { t: "cue", cue: e.cue, x: target?.x ?? a.x, y: target?.y ?? a.y, actor: a.id });
      break;
    case "examine": {
      const p = target?.propId ? area.prop(target.propId) : undefined;
      const text = p && examineText(p);
      if (text) emit(w, { t: "message", text });
      break;
    }
    case "takeLoose": {
      const l = target?.looseId ? area.looseItem(target.looseId) : undefined;
      if (!l || l.taken) break;
      const def = ITEMS[l.item];
      if (def.equip) {
        area.takeLoose(l.id);
        emit(w, { t: "itemGained", actor: a.id, item: l.item, stored: false });
        beginTask(a, { kind: def.equip.task.kind, dur: def.equip.task.dur, effect: { op: "equip", item: l.item } });
        break;
      }
      const lying = l.n ?? 1, n = Math.min(lying, e.n ?? lying);
      const left = addItems(w, a, l.item, n);
      if (left === n) { emit(w, { t: "packFull", actor: a.id, item: l.item }); break; }
      area.setLooseCount(l.id, lying - n + left);
      // An order that keeps what it gathers (no storage: sim/jobs.ts) counts it here, where it reaches the pack, as a
      // deposit is counted where it lands. Never past the amount asked for.
      const job = a.job && a.task?.jobId === a.job.id && a.job.kind === "gatherDeposit" && a.job.args.storage === null ? a.job : null;
      if (job && job.args.resource === l.item) job.completed = Math.min(job.args.repeat === true ? Infinity : Number(job.args.amount), job.completed + n - left);
      emit(w, { t: "itemGained", actor: a.id, item: l.item, stored: true, n: n - left });
      if (left > 0) emit(w, { t: "packFull", actor: a.id, item: l.item });
      break;
    }
    case "takePropItem": {
      const p = target?.propId ? area.prop(target.propId) : undefined;
      if (!p || p.taken || !p.item) break;
      const def = ITEMS[p.item];
      if (def.equip) {
        area.setPropState(p.id, { taken: true });
        emit(w, { t: "itemGained", actor: a.id, item: p.item, stored: false });
        beginTask(a, { kind: def.equip.task.kind, dur: def.equip.task.dur, effect: { op: "equip", item: p.item } });
        break;
      }
      // Full pack: leave it where it is rather than dropping it on the floor.
      if (addItems(w, a, p.item, 1) > 0) { emit(w, { t: "packFull", actor: a.id, item: p.item }); break; }
      area.setPropState(p.id, { taken: true });
      emit(w, { t: "itemGained", actor: a.id, item: p.item, stored: true, n: 1 });
      break;
    }
    case "pick": {
      const p = target?.propId ? area.prop(target.propId) : undefined, got = p && propDef(p.kind).pick;
      if (!p || !got) break;
      const left = addItems(w, a, got.item, got.n);
      if (left >= got.n) { emit(w, { t: "packFull", actor: a.id, item: got.item }); break; }
      area.removeProp(p.id);
      emit(w, { t: "itemGained", actor: a.id, item: got.item, stored: true, n: got.n - left });
      if (left > 0) { spawnLoose(area, got.item, left, p.x, p.y, tossFrom(w, p)); emit(w, { t: "packFull", actor: a.id, item: got.item }); }
      break;
    }
    case "openContainer": {
      const p = target?.propId ? area.prop(target.propId) : undefined;
      if (!p || p.open) break;
      const item = p.item;
      area.setPropState(p.id, { open: true, item: null });
      emit(w, { t: "containerOpened", x: p.x, y: p.y });
      if (item) schedule(w, 0.25, a, { op: "grantItem", item }, area.id);
      break;
    }
    case "grantItem":
      giveItem(w, a, e.item, 1);
      break;
    case "equip": {
      const def = ITEMS[e.item];
      if (def.equip) setActorFlag(a, def.equip.flag);
      emit(w, { t: "equipped", actor: a.id, item: e.item });
      break;
    }
    case "unlockTile": {
      if (target?.tx === undefined || target.ty === undefined) break;
      const def = TILE_INTERACT[area.tile(target.tx, target.ty)];
      if (e.consume) removeItems(a, e.consume, 1);
      area.setTile(target.tx, target.ty, T.FLOOR);
      if (def?.openDecal) area.addDecal({ kind: def.openDecal.kind, x: target.tx * TS + def.openDecal.dx, y: target.ty * TS + def.openDecal.dy, v: 0 });
      emit(w, { t: "doorUnlocked", x: target.x, y: target.y });
      break;
    }
    case "breakTile":
      if (target?.tx !== undefined && target.ty !== undefined) breakTile(w, area, target);
      break;
    case "placeCore": {
      const r = area.ritual;
      if (!r) break;
      removeItems(a, e.consume, 1);
      area.updateRitual({ core: true });
      emit(w, { t: "corePlaced" });
      // (it takes the core, and may still want mana: the golem sees that at once)
      emit(w, { t: "runeTried", actor: a.id });
      break;
    }
    case "carveGap": {
      const r = area.ritual;
      if (!r) break;
      area.updateRitual({ carved: true });
      emit(w, { t: "carved" });
      break;
    }
    case "tryRune": {
      // What it is short of is for the golem to think (content/monologue.ts: rune.*). With core and mana both there, it says no more than any dark rune.
      const r = area.ritual;
      emit(w, { t: "cue", cue: e.cue, x: target?.x ?? a.x, y: target?.y ?? a.y, actor: a.id });
      if (r && (!r.core || !runePowered(area))) emit(w, { t: "runeTried", actor: a.id });
      else actorMessage(w, a, "THE RUNE IS DARK AND SILENT");
      break;
    }
    case "drop": {
      const s = a.inventory[e.slot];
      if (!s) break;
      const spot = dropSpot(area, a, actorBoxes(w, area.id, a.id));
      if (!spot) { emit(w, { t: "message", text: "NO ROOM TO DROP IT HERE" }); break; }
      const n = Math.min(e.n, s.n), item = s.item;
      s.n -= n;
      if (s.n === 0) a.inventory[e.slot] = null;
      spawnLoose(area, item, n, spot.x, spot.y, tossFrom(w, a));
      emit(w, { t: "itemDropped", actor: a.id, item, n, x: spot.x, y: spot.y, reason: "drop" });
      break;
    }
    case "wear": {
      const r = applyWear(w, a, e.slot, e.into);
      if (!r.ok && r.reason !== "empty") emit(w, { t: "message", text: gearRefusal(r) });
      break;
    }
    case "takeOff": {
      const r = applyTakeOff(w, a, e.gear);
      if (!r.ok && r.reason !== "empty") emit(w, { t: "message", text: gearRefusal(r) });
      break;
    }
    case "slam": {
      // Both fists come down (sim/slam.ts starts it).
      const p = strikePoint(a);
      strike(w, a, area, p, SLAM_RADIUS, (hit) => emit(w, { t: "slam", actor: a.id, x: p.x, y: p.y, hit }));
      break;
    }
    case "withstand":
      // The target takes the blow and holds: nothing in the world changes.
      emit(w, { t: "withstood", actor: a.id, x: target?.x ?? a.x, y: target?.y ?? a.y, tx: target?.tx, ty: target?.ty });
      if (e.text) emit(w, { t: "message", text: e.text });
      break;
    case "travel":
      return !!target?.propId && travel(w, a, area, target.propId, e.destination);
    case "analyze": return applyAnalysis(w, a, area, target);
    case "deposit": {
      const p = target?.propId ? working(area.prop(target.propId)) : undefined;
      if (!p?.inventory || a.area !== area.id || Math.hypot(a.x - p.x, a.y - p.y) > propReach(p.kind) + 8) return false;
      const n = transferItems(w, packRef(a), storageRef(area.id, p.id), e.item, e.n);
      if (a.job && a.task?.jobId === a.job.id) a.job.completed += n;
      return n > 0;
    }
    case "withdraw": {
      const p = target?.propId ? working(area.prop(target.propId)) : undefined;
      if (!p?.inventory || a.area !== area.id || Math.hypot(a.x - p.x, a.y - p.y) > propReach(p.kind) + 8) return false;
      return transferItems(w, storageRef(area.id, p.id), packRef(a), e.item, e.n) > 0;
    }
    case "lootBody":
      if (target?.corpseId && corpseById(w, target.corpseId)) emit(w, { t: "openCorpse", actor: a.id, corpse: target.corpseId });
      break;
    case "useStorage":
      if (target?.propId && working(area.prop(target.propId))?.inventory) emit(w, { t: "openStorage", actor: a.id, prop: target.propId });
      break;
    case "manageActor":
      if (target?.actorId) {
        const body = actorById(w, target.actorId);
        // A dormant body (never had a core) has no screen to open: the golem only notes it (content/monologue.ts).
        if (body) emit(w, { t: canManage(w, body) ? "manageActor" : "dormantTouched", actor: a.id, target: body.id });
      }
      break;
    case "slotCore":
      return applySlotCore(w, a, target?.actorId ? actorById(w, target.actorId) : undefined, e.item);
    case "harvest": {
      // A worker's blow at a chosen prop (jobs). The golem's own harvesting is the slam, which finds props itself.
      const p = target?.propId ? area.prop(target.propId) : undefined;
      if (!p || Math.hypot(p.x - a.x, p.y - a.y) > propReach(p.kind) + 8 || !lineOfSight(area, a, p)) return false;
      const drops = harvestProp(w, a, area, p);
      if (drops && a.id === w.playerId) witness(w, area, { harvested: [p] });
      // the order remembers what its blows knocked loose, to go and pick it up (sim/jobs.ts: collectLoot)
      if (drops?.length && a.job && a.task?.jobId === a.job.id) {
        const loot = (a.job.loot ??= []);
        for (const id of drops) if (!loot.some((l) => l.area === area.id && l.id === id)) loot.push({ area: area.id, id });
      }
      return !!drops;
    }
    case "dig":
      return applyDig(w, a, area, target);
    case "regrow":
      area.setPropState(e.prop, { taken: false, dmg: 0 });
      break;
    case "construct":
      return applyConstruct(w, a, area, target);
    case "repair":
      return applyRepair(w, a, area, target);
    case "clean":
      return applyClean(w, a, area, target);
    case "deconstruct":
      return applyDeconstruct(w, a, area, target?.propId);
    case "craft":
      return applyCraft(w, a, area, e.recipe, target?.propId);
    case "useStation": {
      const p = target?.propId ? working(area.prop(target.propId)) : undefined;
      const station = p && propDef(p.kind).station;
      if (p && station) emit(w, { t: "openStation", actor: a.id, prop: p.id, station });
      break;
    }
    case "openCharger":
      if (target?.propId && working(area.prop(target.propId))) emit(w, { t: "openCharger", actor: a.id, prop: target.propId });
      break;
    case "climb": {
      const way = target?.propId ? portalBy(area, target.propId) : undefined;
      return !!way && walkThrough(w, a, area, way);
    }
    case "think":
      return think(w, a, e.line, { target });
    case "folkTalk":
      folkTalk(w, a, target?.actorId);
      break;
    case "browseWares":
      browseWares(w, a, target?.actorId);
      break;
    case "keeperTalk":
      keeperTalk(w, a, target?.actorId);
      break;
    case "tell": {
      const to = target?.actorId ? actorById(w, target.actorId) : undefined;
      if (to) tell(w, to, e.fact);
      break;
    }
    case "arrest": answerArrest(w, a, e.answer); break;
    case "serveTime": serveTime(w, a); break;
    case "readBoard": readBoard(w, a); break;
    case "guild": guildAct(w, a, e.act, e.id); break;
    case "talk": case "npcAwake": case "repairEye": case "npcGive": case "segmentDone":
      applyDialogueEffect(w, a, e, target);
      break;
  }
}

/**
 * A blow of the attack landing at `p`: everything within `radius` of the fist (not of the actor) takes it. Targets
 * are looked up now, in the world as it is at impact: slammable tiles, fallen stone, slimes, skeletons, animals, people, and
 * every harvestable (tree, rock, log, stump) in reach, one blow of work each. Underground, a blow that meets none of these
 * goes into the wall before it (sim/mining.ts). A buildable takes damage (sim/durability.ts):
 * a slam does it to all it reaches, a punch to the one nearest, and to none if it met a body first. Harvest reach is looked up before any
 * tree is felled, so the blow that fells one leaves its stump standing. `announce` emits the blow's own event.
 *
 * What people make of it: a slam shakes the ground, so everyone about takes it in whether it hits anything or not. A
 * punch is only something to see or hear when it lands on something; one thrown at the air troubles nobody.
 */
export function strike(w: World, a: Actor, area: Area, p: { x: number; y: number }, radius: number, announce: (hit: boolean) => void) {
  const hits = slamReach(area, p.x, p.y, radius)
    // A fist can overlap several blocks at a seam. Only the closest cracked stone takes the blow.
    .filter((t, i, all) => t.kind !== "cracked" || i === all.findIndex((other) => other.kind === "cracked"))
    .map((t) => ({ t, rule: SLAM_RULES[t.kind].find((r) => meets(w, a, r.when)) }))
    .filter((h) => h.rule);
  // (nothing is struck through a house's wall, or its window: the wall itself takes it, below)
  const open = <P extends { x: number; y: number }>(list: P[]) => (area.base.houses?.length ? list.filter((t) => !walledOff(area, a, t)) : list);
  const harvestables = open(harvestReach(area, p.x, p.y, radius));
  // trees on their way back are no resource: a blow flattens them (sim/regrowth.ts)
  const saplings = open(growthReach(area, p.x, p.y, radius));
  const rubble = rubbleReach(area, p.x, p.y, radius);
  const slimes = open(slimeReach(w, area.id, p.x, p.y, radius));
  const skeletons = open(skeletonReach(w, area.id, p.x, p.y, radius));
  const animals = open(wildReach(w, area.id, p.x, p.y, radius));
  const struck = radius + PUNCH.body;
  const near = sturdyReach(area, p, radius), sturdy = near && !walledOff(area, a, near) ? near : undefined;
  // people in reach are hurt (sim/strike.ts), before anyone takes in what happened
  const { hit: people, killed, raiders, property, livestock: led, owned } = strikeNpcs(w, a, area, p, struck);
  const flock = animals.find((b) => b.animal!.species === "sheep"), livestock = flock ? { x: flock.x, y: flock.y } : led;
  // (a fist that meets somebody goes no further: a fight in a room is not the end of the furniture)
  const met = slimes.length > 0 || skeletons.length > 0 || animals.length > 0 || people + raiders > 0;
  const things = met && !slamming(a) ? [] : open(buildablesHit(area, a, p, radius, slamming(a))).slice(0, slamming(a) ? Infinity : 1);
  const landed = things.length > 0 || hits.length > 0 || harvestables.length > 0 || saplings.length > 0 || !!rubble || slimes.length > 0 || skeletons.length > 0 || animals.length > 0 || people + raiders > 0 || !!sturdy;
  // underground, a blow that met nothing else goes into the rock in front of it (sim/mining.ts)
  const rock = landed ? null : wallAhead(area, a, p, radius);
  // ...and up here into the wall of the house in front of it (sim/breaking.ts)
  const house = landed || rock ? null : fabricAhead(area, a, p, radius);
  announce(landed || !!house || (!!rock && pickWork(a) > 0));
  if (rock) mineWall(w, a, area, rock);
  const broken = house && breakInto(w, a, area, house, houseWork(a)), wall = broken && house ? { x: house.tx * TS + 8, y: house.ty * TS + 8 } : undefined;
  if (broken && a.id === w.playerId) wallStruck(w, area, broken.fabric.house, broken.opened);
  if (sturdy) { const broke = strikeSturdy(w, a, area, sturdy, golemBlow(a).damage); if (a.id === w.playerId) rattled(w, area, sturdy, broke); }
  if (people && a.id === w.playerId) struckOut(w, killed > 0);
  for (const s of slimes) strikeSlime(w, a, s);
  for (const s of skeletons) strikeSkeleton(w, a, s);
  for (const b of animals) strikeAnimal(w, a, b);
  for (const g of saplings) clearGrowth(w, a, area, g);
  if (rubble) strikeRubble(w, a, area, rubble);
  for (const h of hits) applyEffect(w, a, h.rule!.then, h.t);
  const theirs = things.find((t) => !t.dyn); // (what the golem put up itself is its own to break)
  let wrecked = false;
  for (const t of things) { const r = hurtBuildable(w, area, t, golemBlow(a).damage, a); if (r && r !== "held") wrecked = true; }
  const harvested = harvestables.filter((hp) => !!harvestProp(w, a, area, hp));
  // whoever can see it takes it in (sim/reactions.ts)
  if (a.id === w.playerId && (landed || slamming(a) || wall)) witness(w, area, { strike: p, struck, harvested, wall, property: property ?? (theirs && { x: theirs.x, y: theirs.y }), livestock, owned, killed, broke: wrecked || !!rubble || hits.length > 0 || !!broken?.opened });
}

/**
 * One blow of work against a harvestable prop, by any actor: stores the damage
 * on the prop, drops what the cumulative work crossed pays on the ground beside
 * it, and depletes it. Nothing goes straight into a pack. Reach is the caller's
 * business (a worker's job, or the slam's radius). Returns the ids of the loose
 * stacks dropped, or null when nothing came of it (not harvestable, already
 * depleted, or the actor can't).
 */
function harvestProp(w: World, a: Actor, area: Area, p: PropInst): string[] | null {
  const def = harvestDefOf(p);
  if (!def || !capable(a, "harvest")) return null;
  const hit = harvestStep(a, p);
  if (!hit) return null;
  const drop = (z: number) => {
    if (!hit.rewards.length) return [];
    const spot = harvestSpot(w, a, area, p);
    return hit.rewards.flatMap((r) => spawnLoose(area, r.item, r.n, spot.x, spot.y, tossFrom(w, p, z)));
  };
  if (def.oneBlow) {
    // A stump: removed outright (the save records it, so it stays gone and no longer blocks).
    area.removeProp(p.id);
    const drops = drop(5);
    emit(w, { t: "harvestHit", actor: a.id, prop: p.id, kind: p.kind, x: p.x, y: p.y, depleted: true, stump: true });
    return drops;
  }
  area.damageProp(p.id, hit.damage);
  if (hit.depleted) {
    // (a tree left as a stump, or broken up since, grows again: sim/regrowth.ts sees to it)
    area.setPropState(p.id, { taken: true });
    if (def.regrow) schedule(w, def.regrow, a, { op: "regrow", prop: p.id }, area.id);
  }
  // Pay for cumulative work crossed, not the number of blows. Fractional,
  // mixed-actor and overkill hits conserve the original total yield.
  const drops = drop(def.leavesStump ? 18 : 8);
  emit(w, { t: "harvestHit", actor: a.id, prop: p.id, kind: p.kind, x: p.x, y: p.y, depleted: hit.depleted });
  return drops;
}

/**
 * Where a harvest lands: a free tile beside the prop that the harvester can see, on its side of it and in front rather
 * than behind (a tree's crown would hide it). Deterministic, so the blows of one harvester pile up in one stack.
 */
function harvestSpot(w: World, a: Actor, area: Area, p: PropInst): { x: number; y: number } {
  const d = Math.hypot(a.x - p.x, a.y - p.y) || 1;
  const aim = { x: p.x + ((a.x - p.x) / d) * 16, y: p.y + ((a.y - p.y) / d) * 16 };
  const bodies = actorBoxes(w, area.id, a.id);
  const tx0 = Math.floor(p.x / TS), ty0 = Math.floor((p.y - 3) / TS);
  let best: { x: number; y: number } | null = null, bd = Infinity;
  for (let ty = ty0 - 2; ty <= ty0 + 2; ty++)
    for (let tx = tx0 - 2; tx <= tx0 + 2; tx++) {
      if (!tileFree(area, tx, ty, bodies)) continue;
      const spot = { x: tx * TS + 8, y: ty * TS + 11 };
      const cost = Math.hypot(spot.x - aim.x, spot.y - aim.y) + (spot.y < p.y ? 12 : 0);
      if (cost < bd && lineOfSight(area, a, spot)) { best = spot; bd = cost; }
    }
  return best ?? dropSpot(area, a, bodies) ?? { x: a.x, y: a.y };
}

/** What there is to say about a thing: how it is made, or, damaged or broken, what is left of it. */
export function examineText(p: PropInst): string | undefined {
  const def = propDef(p.kind);
  return (isBroken(p) ? def.examineBroken : isDamaged(p) ? def.examineDamaged : undefined) ?? def.examine;
}

/** Clear only the struck tile and scatter debris inside the breach. */
function breakTile(w: World, area: Area, target: Target) {
  const tx = target.tx!, ty = target.ty!;
  const t0 = area.tile(tx, ty);
  const def = TILE_INTERACT[t0];
  area.setTile(tx, ty, T.FLOOR);
  const d = def?.breakDebris;
  if (d) {
    for (let i = 0; i < d.count; i++)
      area.addDecal({ kind: "debris", x: (tx + d.dxTiles) * TS + w.rng.next() * d.w, y: (ty + d.dyTiles) * TS + w.rng.next() * d.h, v: (w.rng.next() * 4) | 0 });
  }
  emit(w, { t: "wallBroken", x: target.x, y: target.y });
}
