// Blueprints, and the work that turns one into the thing it is a plan of (RimWorld's blueprints and frames).
//
// Setting one down is free and at once, any distance off (sim/build.ts: placement; sim/commands.ts: orderBlueprint). It
// stands in the world as a prop of kind `blueprint` (or `blueprint_wall`) that names its recipe and keeps what has been
// put into it. This file reads nothing but the RECIPES row, so every buildable there is, or will be, is built this way.
//
//   building   is putting the materials in, a unit at a time (the `construct` task), by any body that can `build`: the
//              golem with E (sim/interact.ts), a worker on Auto-Work's Constructing (sim/constructing.ts). A unit leaves
//              the builder's pack for good as it goes in. The share of them that are in is how far the thing is built
//              (`builtShare`: what view/buildSites.ts draws). Anyone may stop, and anyone may carry on.
//   the ground a plan nothing has been put into is lines on the floor, and is walked over. With the first unit in it
//              stands in the way as the thing itself will, so before that whoever is in its footprint steps out of it
//              (`waitForRoom`): the builder, and any idle golem. The player's golem is never moved for a worker.
//   finished   the last unit puts the real prop in its place, which remembers what went into it (its refund).
//   called off what was put in comes back out onto the ground beside it. Nothing is ever lost.
import { planOf, unitTime, costUnits, isBarePlan, isBlueprint, type Cost, type Recipe } from "../content/build";
import { heartOf, propDef, propReach } from "../content/props";
import { SIDES, STEP, asDir, mountFront } from "../content/facing";
import { ITEM_NAMES } from "../content/items";
import { TS, isSolidT } from "../content/tiles";
import { actorDef, capable } from "../content/actors";
import type { Target, Task, TaskSpec } from "../content/tasks";
import { areaOf, emit, type Actor, type World } from "../world/world";
import type { Area, PropInst } from "../world/area";
import { actorsIn, solidActors } from "../world/presence";
import { actorBox, actorBoxes, boxFree, nearestFree } from "./collision";
import { BLOCK_TEXT, overlaps, propTile } from "./build";
import { SHAFTS, isShaft, openShaft, shaftBlock, shaftId } from "./shafts";
import { countItem, removeItems, spawnLoose, tileFree, tossFrom } from "./inventory";
import { actorSpeed, harvestPower, powered } from "./actorStats";
import { lineOfSight } from "./navigation";
import { actorMessage } from "./messages";
import type { Box } from "./reach";

export const CONSTRUCT_TEXT = {
  gone: "THE BLUEPRINT IS GONE",
  inWay: "SOMETHING IS IN THE WAY",
  far: "TOO FAR AWAY",
} as const;

// ---------------------------------------------------------------- how far it is
/** What a blueprint still needs, by material, in its recipe's order. */
export function lacking(p: PropInst): Cost[] {
  return (planOf(p)?.cost ?? []).map((c) => ({ item: c.item, n: c.n - putIn(p, c) })).filter((c) => c.n > 0);
}
/** How much of one row of its cost a blueprint already holds. */
export const putIn = (p: PropInst, c: Cost) => Math.min(c.n, p.placed?.find((x) => x.item === c.item)?.n ?? 0);

/** How much of it stands, 0..1: the share of its materials that are in. */
export function builtShare(p: PropInst): number {
  const total = costUnits(planOf(p)?.cost ?? []);
  return total ? 1 - costUnits(lacking(p)) / total : 0;
}

/** How many units of what a blueprint needs `a` has on it. */
export const unitsCarried = (a: Actor, p: PropInst) => lacking(p).reduce((n, c) => n + Math.min(c.n, countItem(a, c.item)), 0);

/** "NEEDS 4 PLANKS, 2 STONE" */
export const needText = (p: PropInst) => `NEEDS ${lacking(p).map((c) => `${c.n} ${ITEM_NAMES[c.item]}`).join(", ")}`;

// ---------------------------------------------------------------- where it is worked at
/**
 * The point a body works a prop from near: its foot, or for something on a wall the floor in front of it (nobody reaches
 * into a wall). A built wall is worked from whichever side `from` is on: the point is the nearest just outside its tile.
 */
export function workSpot(p: PropInst, from?: { x: number; y: number }): { x: number; y: number } {
  const def = propDef(p.kind);
  if (def.wallMounted) return mountFront(p);
  if (!def.tile || !from) return heartOf(p);
  const { tx, ty } = propTile(p), clamp = (v: number, at: number) => Math.min(at + TS + 1, Math.max(at - 1, v));
  return { x: clamp(from.x, tx * TS), y: clamp(from.y, ty * TS) };
}
/** Where a body may go to work at a prop: its work spot, or for a built wall the middle of each open tile beside it. */
export function workSpots(area: Area, p: PropInst): { x: number; y: number }[] {
  if (!propDef(p.kind).tile) return [workSpot(p)];
  const { tx, ty } = propTile(p);
  return SIDES.filter((d) => !isSolidT(area.tile(tx + STEP[d][0], ty + STEP[d][1]))).map((d) => ({ x: (tx + STEP[d][0]) * TS + 8, y: (ty + STEP[d][1]) * TS + 11 }));
}
/** How near its work spot a builder comes (a blueprint is as wide as what it is a plan of). */
export const workReach = (p: PropInst) => propReach(planOf(p)?.prop ?? p.kind) + 2;
/** Slack on that when the work lands: the builder may have been nudged since it set to. */
const REACH_SLACK = 10;

// ---------------------------------------------------------------- the work
/** One unit's work for `a`: a stronger body is quicker at it (the golem's pace is 1, a worker golem's half that). */
export const constructSpec = (a: Actor, r: Recipe): TaskSpec => ({ kind: "construct", dur: unitTime(r) / Math.max(0.1, harvestPower(a)), effect: { op: "construct" } });

export const isConstructing = (a: Actor) => a.task?.kind === "construct" || a.queue.some((t) => t.kind === "construct");
/** Down tools. What has gone in stays in; the unit in hand stays in the pack. */
export function stopConstructing(a: Actor) {
  if (a.task?.kind === "construct") a.task = null;
  a.queue = a.queue.filter((t) => t.kind !== "construct");
}

/** The `construct` effect: one unit of something the blueprint needs goes from the builder's pack into it. False: nothing went in (and the player is told why). */
export function applyConstruct(w: World, a: Actor, area: Area, target?: Target): boolean {
  const p = target?.propId ? area.prop(target.propId) : undefined, r = p ? planOf(p) : null;
  const no = (text: string) => { stopConstructing(a); actorMessage(w, a, text); return false; };
  if (!p || !r) return no(CONSTRUCT_TEXT.gone);
  const spot = workSpot(p);
  if (!capable(a, "build") || !powered(a) || Math.hypot(a.x - spot.x, a.y - spot.y) > workReach(p) + REACH_SLACK || !lineOfSight(area, a, spot)) return no(CONSTRUCT_TEXT.far);
  const c = lacking(p).find((x) => countItem(a, x.item) > 0);
  if (!c) return no(needText(p));
  if (inFootprint(w, area, p).length) return no(CONSTRUCT_TEXT.inWay);
  // (a shaft is dug through before anything goes into it: what is at the other end may have changed since it was planned)
  if (isShaft(r.prop)) { const t = propTile(p), shut = shaftBlock(w, area, SHAFTS[r.prop], t.tx, t.ty); if (shut) return no(BLOCK_TEXT[shut]); }

  removeItems(a, c.item, 1);
  const placed = (p.placed ?? []).map((x) => ({ ...x })), row = placed.find((x) => x.item === c.item);
  if (row) row.n++; else placed.push({ item: c.item, n: 1 });
  area.setPlaced(p.id, placed);
  emit(w, { t: "materialPlaced", actor: a.id, prop: p.id, recipe: p.recipe!, item: c.item, x: p.x, y: p.y, share: builtShare(p) });
  if (!lacking(p).length) finish(w, a, area, p, r);
  return true;
}

/** The last of its materials is in: the thing itself takes the blueprint's place. */
function finish(w: World, a: Actor, area: Area, p: PropInst, r: Recipe) {
  stopConstructing(a);
  area.removeProp(p.id);
  const t = propTile(p), id = isShaft(r.prop) ? shaftId(SHAFTS[r.prop], t.tx, t.ty) : undefined;
  const made = area.addProp(r.prop, p.x, p.y, { ...asDir(p.dir ?? "s"), recipe: p.recipe, refund: p.placed!.map((c) => ({ ...c })), ...(r.v ? { v: r.v } : {}), ...(r.lit ? { lit: true } : {}) }, id);
  if (id) openShaft(w, area, made);
  if (r.wall !== undefined) clearTile(w, area, t.tx, t.ty);
  emit(w, { t: "built", actor: a.id, prop: made.id, from: p.id, recipe: p.recipe!, x: made.x, y: made.y });
}

/** A wall has gone up on this tile: whatever lay there, and whoever has strayed onto it since it was begun, is beside it now. */
function clearTile(w: World, area: Area, tx: number, ty: number) {
  const on = (q: { x: number; y: number }) => Math.floor(q.x / TS) === tx && Math.floor((q.y - 1) / TS) === ty, near = () => groundNear(w, area, { x: tx * TS + 8, y: ty * TS + 11 });
  for (const l of area.loose) if (!l.taken && on(l)) Object.assign(l, near());
  for (const c of w.corpses) if (c.area === area.id && on(c)) Object.assign(c, near());
  for (const a of actorsIn(w, area.id)) if (on(a)) Object.assign(a, nearestFree(area, a.x, a.y) ?? near());
  area.touch("interaction");
}

/** Call a blueprint off. What had been put into it is thrown out onto the ground beside it. */
export function cancelBlueprint(w: World, a: Actor, area: Area, propId: string): boolean {
  const p = area.prop(propId);
  if (!p || !isBlueprint(p)) return false;
  area.removeProp(p.id);
  for (const c of p.placed ?? []) {
    const spot = groundNear(w, area, workSpot(p));
    spawnLoose(area, c.item, c.n, spot.x, spot.y, tossFrom(w, p, 4));
  }
  emit(w, { t: "blueprintGone", actor: a.id, prop: p.id, x: p.x, y: p.y });
  return true;
}

/**
 * The free tile nearest a point (its own first): where what comes out of a blueprint lands, or was in a thing that is gone. A nook that nobody could
 * fetch it from (a gap among the crystals of the mana reserve) only if there is nothing else.
 */
export function groundNear(w: World, area: Area, at: { x: number; y: number }): { x: number; y: number } {
  const tx = Math.floor(at.x / TS), ty = Math.floor((at.y - 3) / TS), bodies = actorBoxes(w, area.id);
  let shut: { x: number; y: number } | null = null;
  for (let r = 0; r <= 4; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r || !tileFree(area, tx + i, ty + j, bodies)) continue;
    const spot = { x: (tx + i) * TS + 8, y: (ty + j) * TS + 11 };
    if (!isNook(area, spot)) return spot;
    shut ??= spot;
  }
  return shut ?? at;
}

/** Ground a body can walk to from a nook: fewer tiles than this. */
const NOOK = 6;
/** Is this spot shut in on every side, so that what lies there is out of everyone's reach? */
function isNook(area: Area, at: { x: number; y: number }): boolean {
  const seen = new Set<string>([`${at.x},${at.y}`]), todo = [at];
  for (let p = todo.pop(); p; p = todo.pop()) for (const [dx, dy] of [[TS, 0], [-TS, 0], [0, TS], [0, -TS]]) {
    const q = { x: p.x + dx, y: p.y + dy }, key = `${q.x},${q.y}`;
    if (seen.has(key) || !boxFree(area, p.x + dx / 2, p.y + dy / 2) || !boxFree(area, q.x, q.y)) continue;
    if (seen.add(key).size >= NOOK) return false;
    todo.push(q);
  }
  return true;
}

// ---------------------------------------------------------------- clearing the ground
/** The bodies standing where a plan is about to become solid. None once it has been begun (nobody can be in it), or on a wall. */
function inFootprint(w: World, area: Area, p: PropInst): Actor[] {
  const box = p.box;
  if (!box || !isBarePlan(p)) return [];
  return solidActors(w).filter((b) => { const at = b.area === area.id ? actorBox(b) : null; return !!at && overlaps(at, box); });
}

/** How long a builder waits for whoever is in the way before it gives up (s). */
const ROOM_WAIT = 3;
/**
 * Before the first unit goes in, the ground has to be clear: the builder steps out of the footprint, and has any golem
 * with nothing to do step out of it too; someone at work, or the player's golem, is waited for. True while that is
 * still going on: the `construct` task's clock stands (sim/tasks.ts). After ROOM_WAIT it runs on, and the effect says
 * that something is in the way.
 */
export function waitForRoom(w: World, a: Actor, task: Task, dt: number): boolean {
  const area = areaOf(w, a), p = task.target?.propId ? area.prop(task.target.propId) : undefined;
  const inside = p ? inFootprint(w, area, p) : [];
  if (!p || !inside.length) {
    if (task.held && p) { a.moving = false; face(a, p); }
    delete task.held;
    return false;
  }
  if ((task.held ?? 0) >= ROOM_WAIT) return false;
  task.held = (task.held ?? 0) + dt;
  for (const b of inside) if (b === a || idle(w, b)) stepOut(w, b, area, p.box!, dt);
  return true;
}

/** A golem that can be asked to move: it has nothing to do. Never the player's. */
const idle = (w: World, b: Actor) => b.id !== w.playerId && !b.task && (!b.job || b.job.status !== "running" || b.job.phase === "wait") && capable(b, "move") && powered(b);

function face(a: Actor, to: { x: number; y: number }) {
  const dx = to.x - a.x, dy = to.y - a.y;
  a.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

/** Walk a body out of `box` by the shortest way that is open (to the front or the sides rather than behind, where it could not be seen). */
function stepOut(w: World, b: Actor, area: Area, box: Box, dt: number) {
  const size = actorDef(b).body.box, [bw, bh] = size, bodies = actorBoxes(w, area.id, b.id);
  const way = [
    { x: box[0] - bw / 2 - 0.5, y: b.y, more: 0 }, { x: box[2] + bw / 2 + 0.5, y: b.y, more: 0 },
    { x: b.x, y: box[3] + bh + 0.5, more: 0 }, { x: b.x, y: box[1] - 0.5, more: 10 },
  ].map((to) => ({ ...to, d: Math.hypot(to.x - b.x, to.y - b.y) })).sort((p, q) => p.d + p.more - q.d - q.more)
    .find((to) => boxFree(area, to.x, to.y, bodies, size));
  if (!way) return;
  const step = Math.min(way.d, actorSpeed(w, b) * dt), k = way.d ? step / way.d : 0;
  const nx = b.x + (way.x - b.x) * k, ny = b.y + (way.y - b.y) * k;
  if (!boxFree(area, nx, ny, bodies, size)) return;
  face(b, way);
  b.x = nx; b.y = ny; b.moving = true; b.phase += step * 0.2;
}
