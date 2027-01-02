// Per-frame simulation entry points. Deterministic given (world, dt, input)
// except where noted; no DOM. The host decides which of these run in which
// screen (e.g. overlays pause the world by simply not calling them).
import { TS } from "../content/tiles";
import { RITUAL_SPOTS } from "../content/ritual";
import { FLAGS } from "../content/flags";
import { emit, hasFlag, player, areaOf, type Actor, type World } from "../world/world";
import type { Area } from "../world/area";
import type { Box } from "./reach";
import { tickTask, runScheduled, beginTask } from "./tasks";
import { reconcileCapacity } from "./inventory";
import { reconcileGear } from "./gear";
import { boxFree as boxFreeAt, actorBoxes } from "./collision";
import { RULES } from "../content/interactions";
import { findTarget, findScanTarget, interact, npcInteractables, type Interactable } from "./interact";
import { actorDef } from "../content/actors";
import { holdPunch, requestPunch, tickPunch, type Aim } from "./punch";
import { canSlam, requestSlam } from "./slam";
import { actorSpeed, sprintSpeed } from "./actorStats";
import { groundSpeed } from "./terrain";
import { SPRINT } from "../content/sprint";
import { manaOf } from "./energy";
import { cancelJob, tickJob } from "./jobs";
import { toggleScan, visionMended } from "./analysis";
import { reactToEvents } from "./monologue";
import { coreKey } from "./commands";
import { isConstructing, stopConstructing } from "./construct";
import { isRepairing, stopRepairing } from "./durability";
import { isCleaning, stopCleaning, tickMess } from "./mess";
import { tend } from "./tend";
import { portalAt, portalOpen, pushSpent, walkThrough } from "./portals";
import { doorstep, tickDoors, wayById, wayIn, wayOut } from "./doors";
import { doorAt, footTile, houseById } from "../world/houses";
import { roomOf } from "../world/rooms";
import { stepDay } from "./daytime";
import { tickFolk, folkCatchUp } from "./folk";
import { tickGoblins } from "./goblins";
import { tickHaulers, haulerCatchUp } from "./haulers";
import { tickTravel } from "./travel";
import { tickSlimes } from "./slimes";
import { skeletonsFollow, tickSkeletons } from "./skeletons";
import { tickWildlife } from "./wildlife";
import { sawItLeave, tickAwareness } from "./awareness";
import { boltedDoors, tickHomes, tryDoor } from "./homes";
import { stepMana } from "./mana";
import { checkRune } from "./ritual";
import { focusTick, lodDue, lodTier, stepIn, wakeZones, type CatchUp } from "./lod";
import { zoneAt, zoneById, zoneGap, inZone } from "../world/zones";
import { tickKeepers } from "./shops";
import { discover } from "../world/discovery";
import { inDungeon, isUnderground } from "../content/levels";
import { overhead } from "../world/overhead";
import { golemDead } from "./combat";
import { tickEnergy } from "./energy";
import { inWay, leanOn, pressOn, tickBodies, yieldingWorker } from "./bodies";
import { interluding, tickInterlude } from "./interlude";
import { tickJustice } from "./justice";
import { tickRenown } from "./renown";
import { tickWord } from "./word";
import { trackQuests } from "./quests";
import { tickRegrowth } from "./regrowth";
import { BODIES_RULES } from "../content/bodies";

export interface PlayerInput {
  ix: number; iy: number; use: boolean;
  /** Attack (left click on the play screen): a punch (sim/punch.ts). Independent of `use` (E). */
  attack?: boolean;
  /** Which way the attack goes, from the golem toward the cursor. Absent: the way the golem faces. */
  aim?: Aim;
  /** The attack button still held after its click: where it points now. Attacks again each time the golem is ready. */
  hold?: Aim;
  /** Bring both arms down on the ground (Space on the play screen; sim/slam.ts). */
  slam?: boolean;
  /** Slot or remove a power core in the golem body in front (C on the play screen; sim/commands.ts: coreKey). */
  core?: boolean;
  /** Repair what is damaged close by, or else clean the floor (F on the play screen; sim/tend.ts). */
  tend?: boolean;
  /** Toggle the sim's interaction mode (the host only forwards a key press). */
  toggleScan?: boolean;
  /** Movement speed multiplier (debug/testing). Defaults to 1. */
  speed?: number;
  /** Sprinting is asked for (Shift held, or toggled on). It happens only while moving with energy to spend. */
  sprint?: boolean;
  /** Walk through walls and props (debug/testing; the area's edge still holds). */
  noclip?: boolean;
}
export interface PlayerStepResult { target: Interactable | null }

/** Advance the player-controlled actor: work, locomotion, interaction, teleport. */
export function stepPlayer(w: World, dt: number, input: PlayerInput): PlayerStepResult {
  const pl = player(w);
  const area = areaOf(w, pl);
  // (asked every step, so that letting go is noticed whatever else the golem is at)
  const held = pushSpent(pl, input.ix, input.iy);
  // a fallen golem does nothing (the host shows its fall and asks for a save)
  if (golemDead(pl)) { pl.sprinting = false; return { target: null }; }
  // the picture is going dark on it (sim/interlude.ts): nothing it does now counts
  if (interluding(w)) { pl.sprinting = false; pl.moving = false; pl.vx = 0; pl.vy = 0; return { target: null }; }
  const slam = !!input.slam && canSlam(pl);
  if (input.toggleScan) toggleScan(w, pl);
  // (a save from before the eye had anything to do with it may have been left looking through it)
  if (pl.mode === "scan" && !visionMended(w)) pl.mode = "normal";
  if (pl.job && pl.job.status !== "done" && (input.ix || input.iy || input.use || input.attack || input.hold || slam || input.core || input.tend)) cancelJob(w, pl);
  // Building is left off by striking, or by walking away: that once the unit in hand is in (so a key still down from
  // walking up to it does not call it off). What is in stays in, and E goes on with it.
  if (isConstructing(pl) && (input.attack || slam || ((input.ix || input.iy) && (!pl.task || pl.task.held)))) stopConstructing(pl);
  // Repairing in the same way, and at once: a stroke cut short is one not made.
  if (isRepairing(pl) && (input.attack || slam || input.ix || input.iy)) stopRepairing(pl);
  if (isCleaning(pl) && (input.attack || slam || input.ix || input.iy)) stopCleaning(pl);
  tickTask(w, pl, dt);
  if (pl.job && pl.job.status !== "done" && (pl.job.status !== "paused" || pl.job.reason === "power")) {
    pl.sprinting = false;
    tickJob(w, pl, dt);
    reactToEvents(w);
    return { target: null };
  }
  // The slam comes before this tick's step: moving or not, the golem stops where it is to do it.
  if (slam) requestSlam(pl);
  // Sprinting: asked for, going somewhere, hands free, and enough energy (more to start than to keep going).
  const sprint = !!input.sprint && !!(input.ix || input.iy) && !pl.task && !pl.punch && !input.attack && !input.hold
    && manaOf(pl) >= (pl.sprinting ? 1e-9 : SPRINT.minStart);
  const x0 = pl.x, y0 = pl.y, room = roomOf(w, pl), ix = pl.task ? 0 : input.ix, iy = pl.task ? 0 : input.iy;
  // (somebody's front door may be bolted against it: sim/homes.ts)
  const bolts = input.noclip ? [] : boltedDoors(w, area, pl);
  move(w, area, pl, dt, ix, iy, (sprint ? sprintSpeed(w, pl) : actorSpeed(w, pl)) * (input.speed ?? 1), input.noclip, sprint, bolts);
  if (bolts.length && (ix || iy) && !boxFreeAt(area, pl.x + Math.sign(ix) * 2, pl.y + Math.sign(iy) * 2, bolts, actorDef(pl).body.box)
    && boxFreeAt(area, pl.x + Math.sign(ix) * 2, pl.y + Math.sign(iy) * 2, [], actorDef(pl).body.box)) tryDoor(w, pl);
  // only ground actually covered counts: running at a wall is free, and is not drawn as a run
  pl.sprinting = sprint && pl.moving && Math.hypot(pl.x - x0, pl.y - y0) > 0.05;
  if (pl.sprinting && pl.energy) { pl.energy.mana -= SPRINT.cost * dt; if (pl.energy.mana < 1e-9) pl.energy.mana = 0; }
  trackRoom(w, pl, area, room, x0, y0);
  // Ladders and stairs (sim/portals.ts): pushing on through one walks into the area beyond.
  if (!pl.task && !held && (input.ix || input.iy)) {
    const way = portalAt(area, pl.x, pl.y, input.ix, input.iy, (p) => portalOpen(w, p));
    const from = { x: pl.x, y: pl.y };
    if (way && walkThrough(w, pl, area, way)) {
      const by = wayById(area, way.id)!;
      sawItLeave(w, area, room, by, from); // whoever was looking knows which way it went
      skeletonsFollow(w, area, by, from);
      reactToEvents(w);
      return { target: null };
    }
  }
  const scan = pl.task || pl.mode !== "scan" ? null : findScanTarget(area, pl);
  const target = pl.task ? null : scan ?? findTarget(area, pl, npcInteractables(w, area, pl));
  if (!pl.task && target && input.use) interact(w, pl, area, target);
  // C: the core seam, its own key so talking (E) can never slot or remove one by accident.
  if (!pl.task && input.core) coreKey(w, pl, area);
  if (!pl.task && input.tend) tend(w, pl);
  // The attack is separate from interacting: available whenever the golem could act, target or not.
  if (!pl.task) {
    if (input.attack) requestPunch(w, pl, input.aim);
    else if (input.hold) holdPunch(w, pl, input.hold);
  }
  tickPunch(w, pl, dt);
  // Tutorial beat (one-shot): stepping up to the middle of the freshly charged
  // circle starts the first jump through the rune network (the core goes into its
  // socket, then the golem goes). Afterwards runes are used with E.
  const r = area.ritual;
  if (r && r.active && r.actT > RITUAL_SPOTS.teleport.delay && !pl.task && !hasFlag(w, FLAGS.tutorialDone)) {
    const c = area.ritualPos;
    const dx = c.x - pl.x, dy = c.y + RITUAL_SPOTS.teleport.dy - pl.y;
    if (dx * dx + dy * dy < RITUAL_SPOTS.teleport.r2) {
      pl.facing = "down";
      const first = RULES.rune[RULES.rune.length - 1].task;
      beginTask(pl, first, { kind: "rune", x: c.x, y: c.y, propId: "rune.dungeon" });
      emit(w, { t: "teleport", actor: pl.id, first: true, x: c.x, y: c.y });
    }
  }
  reactToEvents(w);
  return { target };
}

/** Active-play time stat (shown on the chapter card that closes the first crossing). */
export function addPlayTime(w: World, dt: number) { w.playTime += dt; }

/** Advance everything that runs on world time: clock, scheduled effects, non-player actors, area features. */
//
// Off-screen policy (sim/lod.ts, docs/sim/lod.md). With `w.lod` null every loaded area is simulated every step, as it
// always was. With LOD on, actors are stepped by tier (active / near / far), areas other than the player's do not tick
// their own features, and coming back into one runs CATCH_UP for the time it went unticked. Non-player actors tick
// wherever they are; scheduled effects carry the area they were scheduled in.
/** What an area catches up on when the player comes back into it under LOD: its mana works and its rune, its people's hour. */
export const CATCH_UP: CatchUp[] = [
  (w, area, elapsed) => runWorks(w, area, elapsed),
  (w, area) => folkCatchUp(w, area),
  (w, area) => haulerCatchUp(w, area),
];

/** The mana goes round (sim/mana.ts), the circle that lives on it lights or goes out, and one that is lit charges. */
function runWorks(w: World, area: Area, dt: number) {
  stepMana(area, dt);
  checkRune(w, area);
  area.advanceRitual(dt);
}

export function stepWorld(w: World, dt: number) {
  w.time += dt;
  stepDay(w, dt);
  runScheduled(w);
  const lod = w.lod, pl = w.actors.find((a) => a.id === w.playerId);
  const here = pl && w.areas.get(pl.area);
  if (lod) { if (pl && here) wakeZones(w, pl, here); focusTick(w, dt, here, CATCH_UP); }
  if (pl && here) { trackZone(w, pl, here); trackOverhead(w, pl, here); }
  const { list: order, bare, fresh } = orderedActors(w);
  for (let i = 0; i < order.length; i++) {
    const a = order[i];
    // (townsfolk and beasts have no pack and wear nothing, and cannot come by either: looked over once)
    if (fresh || !bare[i]) { reconcileGear(w, a); reconcileCapacity(w, a); }
    if (a.id === w.playerId) continue;
    if (!lod) { tickTask(w, a, dt); tickJob(w, a, dt); continue; }
    // work to do: a task under way, one queued, or an order not finished (an idle body has nothing to step)
    if (!a.task && !a.queue.length && !(a.job && a.job.status !== "done")) continue;
    const due = lodDue(w, a, lodTier(w, a, pl), dt, true);
    if (due > 0) stepIn(w, due, (s) => { tickTask(w, a, s); tickJob(w, a, s); });
  }
  for (const area of w.areas.values()) {
    if (lod && pl && area.id !== pl.area) continue; // far areas wait; coming back catches them up (CATCH_UP)
    runWorks(w, area, dt);
    area.lastTicked = w.time;
  }
  // townsfolk live by their routines (sim/folk.ts): stepped in the player's area (by LOD tier), set down by the hour elsewhere
  tickFolk(w, dt);
  // the goblins that know the golem is there: after it, or getting away from it (sim/goblins.ts)
  tickGoblins(w, dt);
  // whoever is on the road near the golem goes on along it, or sits at their fire (sim/travel.ts)
  tickTravel(w, dt);
  // shopkeepers keep their counters and their hours (sim/shops.ts): those near the golem
  tickKeepers(w, dt);
  // in somebody's house: who hears it, and who it wakes (sim/homes.ts)
  tickHomes(w, dt);
  // what they notice: where the golem is, a chase in the street, a guard's shout, someone running (sim/awareness.ts)
  tickAwareness(w);
  // the labour golems haul by day and stand by night (sim/haulers.ts)
  tickHaulers(w, dt);
  // the forest's slimes hop about (sim/slimes.ts)
  tickSlimes(w, dt);
  // the dungeon's skeletons wander, and go for what they see moving (sim/skeletons.ts)
  tickSkeletons(w, dt);
  // deer graze and run, wolf packs hunt them (sim/wildlife.ts)
  tickWildlife(w, dt);
  // and nobody ends up standing in anybody else (sim/bodies.ts)
  tickBodies(w, dt);
  // doors swing open for whoever has come up to them, and shut behind them (sim/doors.ts)
  tickDoors(w);
  // word of the golem goes round (sim/renown.ts; out of sight, sim/word.ts), and the watch deal with it (sim/justice.ts)
  tickRenown(w);
  tickWord(w);
  tickJustice(w, dt);
  tickInterlude(w, dt);
  // the golem's core gains energy, and absorbs what it was fed (sim/energy.ts)
  if (pl) tickEnergy(pl, dt);
  // what has happened counts towards the golem's quests (sim/quests.ts)
  trackQuests(w);
  // felled trees come back, by the calendar, wherever they are (sim/regrowth.ts)
  tickRegrowth(w);
  // and floors nobody cleans get dirty (sim/mess.ts)
  tickMess(w);
  // Inner-monologue event triggers see everything this step emitted (sim/monologue.ts).
  reactToEvents(w);
}

/**
 * The golem has walked in at a house's door, or out of one, or through a hole in its wall: say so (`roomEntered`), and put
 * a shop or a hall on record (world/discovery.ts). Whoever was looking at the door as it went through knows which way it
 * went: by a hole is the same to them as by the door, and whoever goes after it takes the shorter way (sim/doors.ts).
 */
function trackRoom(w: World, pl: Actor, area: Area, was: string, x0: number, y0: number) {
  if (!area.base.houses?.length) return;
  const now = roomOf(w, pl), a = footTile(x0, y0), b = footTile(pl.x, pl.y);
  if (now === was) return;
  emit(w, { t: "roomEntered", actor: pl.id, area: area.id, room: now, from: was });
  if (now !== area.id) discover(w, area.id, now);
  const h = houseById(area, was === area.id ? now : was);
  const d = h && (doorAt(h, a.tx, a.ty) ?? doorAt(h, b.tx, b.ty)), by = h && (was === area.id ? wayIn(h, d ?? undefined) : wayOut(area, was, () => d ?? undefined));
  if (!h || !by) return;
  // (it went from the doorstep: the doorway itself is out of sight of anyone to the side of it. By a hole, from where it was)
  const at = d ? doorstep(by) : { x: x0, y: y0 };
  sawItLeave(w, area, was, by, at);
  skeletonsFollow(w, area, by, at);
}

/** How far inside a zone's edge/** How far inside a zone's edge (px) the player must be before it counts as entered: walking along a border names nothing twice. */
const ZONE_EDGE = 20;

/**
 * Follow the player from zone to zone (world/zones.ts) and say so: `zoneEntered`. The first tick of a world only notes
 * where they are. Wherever the player is found to be is also put on record (world/discovery.ts): this is the one
 * place a zone is discovered by walking, and it uses the same edge rule as the name on the screen, so a place is
 * known from the moment it is announced, never from brushing its border.
 */
function trackZone(w: World, pl: Actor, area: Area) {
  const z = zoneAt(area, pl.x, pl.y), prev = w.focus;
  if (!prev) { w.focus = { area: area.id, zone: z?.id ?? null }; discover(w, area.id, z?.id); return; }
  const same = prev.area === area.id;
  if (same && prev.zone === (z?.id ?? null)) return;
  if (same) {
    // across an edge on foot: only once well inside the new zone, or well clear of the old one
    const b = ZONE_EDGE;
    if (z && !(inZone(z, pl.x - b, pl.y - b) && inZone(z, pl.x + b, pl.y + b))) return;
    const old = zoneById(area, prev.zone);
    if (!z && old) { const g = zoneGap(old, pl.x, pl.y); if (g.dx < b && g.dy < b) return; }
  }
  w.focus = { area: area.id, zone: z?.id ?? null, ...(same ? { over: prev.over } : {}) };
  discover(w, area.id, z?.id);
  if (z) emit(w, { t: "zoneEntered", actor: pl.id, area: area.id, zone: z.id, from: same ? prev.zone : null, walked: same });
}

/**
 * Out in the rock, and not in the dungeon's own rooms, follow what stands over the player, and say when that is somewhere else that has a name: `cameUnder`. What it
 * was on coming down is only noted. The same edge rule as a zone's: well under it, not brushing its border.
 */
function trackOverhead(w: World, pl: Actor, area: Area) {
  const f = w.focus!;
  if (!isUnderground(area.id) || inDungeon(area.id, Math.floor(pl.x / TS), Math.floor(pl.y / TS))) return;
  const name = overhead(w, area, pl.x, pl.y);
  if (f.over === undefined) { f.over = name; return; }
  if (name === f.over || [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([x, y]) => overhead(w, area, pl.x + x * ZONE_EDGE, pl.y + y * ZONE_EDGE) !== name)) return;
  f.over = name;
  if (name) emit(w, { t: "cameUnder", actor: pl.id, name });
}

/**
 * The actors in id order (the order they are stepped in, so a world steps the same whatever order they were made
 * in). Sorted once and kept while the same actors are there: sorting hundreds of ids sixty times a second is real money.
 */
interface Ordered { n: number; first: Actor | undefined; last: Actor | undefined; list: Actor[]; /** Whose body has neither pack nor slots to wear anything in. */ bare: boolean[]; /** Only just made. */ fresh: boolean }
const ordered = new WeakMap<Actor[], Ordered>();
const isBare = (a: Actor) => { const d = actorDef(a); return !d.gearSlots.length && !d.inventory.slots && !d.inventory.tiers; };
function orderedActors(w: World): Ordered {
  const src = w.actors, c = ordered.get(src);
  if (c && c.n === src.length && c.first === src[0] && c.last === src[src.length - 1]) { c.fresh = false; return c; }
  const list = [...src].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const made = { n: src.length, first: src[0], last: src[src.length - 1], list, bare: list.map(isBare), fresh: true };
  ordered.set(src, made);
  return made;
}

// ---------------------------------------------------------------- locomotion
/** Limping golem locomotion with wall sliding and corner nudging. */
export function move(w: World, area: Area, pl: Actor, dt: number, ix: number, iy: number, base: number, noclip = false, sprint = false, bolts: readonly Box[] = []) {
  const x0 = pl.x, y0 = pl.y;
  const mag = Math.hypot(ix, iy);
  if (mag > 0) { ix /= mag; iy /= mag; pl.facing = pl.stride = Math.abs(ix) > Math.abs(iy) ? (ix > 0 ? "right" : "left") : iy > 0 ? "down" : "up"; }
  // people and creatures are in its way too: walked into they are pushed along, and at a run it shoulders through the lighter (sim/bodies.ts)
  const others = noclip ? null : inWay(w, pl, sprint);
  if (others?.barging) base *= BODIES_RULES.barge;
  if (!noclip) base *= groundSpeed(area, pl.x, pl.y); // grass, earth and mud drag a little (sim/terrain.ts)
  const limp = sprint ? 1 : 0.55 + 0.6 * Math.abs(Math.sin(pl.phase));
  const tx = ix * base * limp, ty = iy * base * limp;
  const acc = mag > 0 ? 7 : 10;
  pl.vx += (tx - pl.vx) * Math.min(1, acc * dt);
  pl.vy += (ty - pl.vy) * Math.min(1, acc * dt);
  // The Guardian's and a dormant golem's bodies block like props do.
  const bodies = bolts.length ? [...actorBoxes(w, area.id, pl.id, yieldingWorker), ...bolts] : actorBoxes(w, area.id, pl.id, yieldingWorker);
  // (a push sets the golem's pace, so this comes before anything that reads it)
  if (others && mag > 0) leanOn(w, others, pl, ix, iy, dt, (x, y) => boxFreeAt(area, x, y, bodies, actorDef(pl).body.box));
  const sp = Math.hypot(pl.vx, pl.vy);
  pl.moving = sp > 4;
  const boxFree = noclip
    ? (a: Area, x: number, y: number) => x > 2 && y > 6 && x < a.w * TS - 2 && y < a.h * TS - 1
    : (a: Area, x: number, y: number) => boxFreeAt(a, x, y, bodies, actorDef(pl).body.box) && others!.free(x, y);
  const nx = pl.x + pl.vx * dt;
  if (boxFree(area, nx, pl.y)) pl.x = nx;
  else {
    if (Math.abs(iy) < 0.3 && ix !== 0) for (const d of [2, 4, 6, 8]) {
      if (boxFree(area, nx, pl.y - d)) { pl.y -= Math.min(d, 20 * dt); break; }
      if (boxFree(area, nx, pl.y + d)) { pl.y += Math.min(d, 20 * dt); break; }
    }
    pl.vx *= 0.3;
  }
  const ny = pl.y + pl.vy * dt;
  if (boxFree(area, pl.x, ny)) pl.y = ny;
  else {
    if (Math.abs(ix) < 0.3 && iy !== 0) for (const d of [2, 4, 6, 8]) {
      if (boxFree(area, pl.x - d, ny)) { pl.x -= Math.min(d, 20 * dt); break; }
      if (boxFree(area, pl.x + d, ny)) { pl.x += Math.min(d, 20 * dt); break; }
    }
    pl.vy *= 0.3;
  }
  const met = mag > 0 ? others?.hit() : null;
  if (met) pressOn(w, met, ix, iy, dt);
  if (pl.moving) {
    const before = Math.sin(pl.phase);
    // a sprint's legs are geared to the ground actually covered, slowed by SPRINT.cadence (content/sprint.ts)
    pl.phase += sprint ? Math.hypot(pl.x - x0, pl.y - y0) * ((2 * Math.PI) / SPRINT.cycle) : dt * (3.2 + sp * 0.09);
    const after = Math.sin(pl.phase);
    if ((before < 0) !== (after < 0)) {
      pl.steps++;
      emit(w, { t: "step", actor: pl.id, heavy: pl.steps % 2 === 0 });
    }
  } else pl.phase = pl.phase % Math.PI < 0.2 ? pl.phase : pl.phase + dt * 2;
}
