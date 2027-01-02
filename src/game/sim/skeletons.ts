// Skeletons (sim), made from content/skeletons.ts. No DOM, no Math.random.
//
// A skeleton is an Actor of kind "skeleton" carrying `skeleton` (saved, so a load resumes a chase or a swing where it
// was). They are the dungeon's undead: bare bones that formed of themselves from the rotting dead, with no weapon,
// no clothes and no pack. Every few ticks one looks round and decides (`think`), and every tick it does it (`act`,
// `swing`).
//
//   rest / wander  scattered about the halls, standing a while and drifting off with no aim, never far from where it
//                  was found. A skeleton does not look for anything: it only sees what moves, and hears what breaks. A
//                  noise of the golem's draws it there, and one that has seen something draws the others near it.
//   chase          what is not undead and is seen moving (the golem, townsfolk, workers, animals: never a skeleton,
//                  never a slime) is gone for. Once something is in their sights they keep it there however still
//                  it stands.
//   search / look  out of sight for a second, it goes on to where the quarry was last seen and a little past it the way
//                  it was heading, looks about, then gives up.
//
// A door is no end to it. The golem gone up the stair with one of them at its heels will, in a while, have it come up
// the stair behind it (`door`). Having lost it out there it turns round and goes home (`den`).
//
// They have ONE PACE (SKELETON.speed), a shamble, in every state: wandering, searching and giving chase are the same
// speed, and nothing they do makes them faster or slower. So the golem, or anyone who keeps walking, gets away.
//
// An attack is one lunge with both bare hands (content/combat.ts: ATTACKS.skeletonStrike). It does not stop the
// shambling: a skeleton attacks as it comes, and the blow lands only if the quarry is still in reach when it comes
// down, so a sidestep dodges it. Soft like the slimes (sim/collision.ts: actorBox gives none), so it blocks nobody and nobody
// can be pinned inside one. A broken one is removed and a world flag keeps it from being made again; it leaves
// nothing behind, for it carried nothing. Only the player's area is stepped.
import { SKELETON, SKELETONS } from "../content/skeletons";
import { ATTACKS, golemBlow } from "../content/combat";
import { hash01 } from "../content/daycycle";
import { TS } from "../content/tiles";
import { emit, getArea, makeActor, player, type Actor, type World } from "../world/world";
import { actorsIn, actorsWho } from "../world/presence";
import type { Facing } from "../golem";
import type { Area } from "../world/area";
import { pursuitStep, sweptFree, type Detour } from "./navigation";
import { groundSpeed } from "./terrain";
import { roomOf } from "../world/rooms";
import { doorInto, doorstep, goThrough, inAt, wayById, wayOpen, type Way } from "./doors";
import { recoilFrom } from "./reactions";
import { registerListener } from "./reactors";
import { boxFree, nearestFree } from "./collision";
import { damageGolem, damageNpc, golemDead, slainFlag } from "./combat";
import { folkPresent } from "./folk";
import { keeperPresent } from "./shops";
import { animalAlive, hurtAnimal } from "./wildlife";
import { clearLine, clearReach, inSight } from "./senses";
import { breach, type Breaker } from "./breach";
import { lodDue, lodTier, stepIn } from "./lod";

export interface Point { x: number; y: number }

export type SkeletonState = "rest" | "wander" | "chase" | "search" | "look";

export interface Skeleton {
  detour?: Detour;
  /** Where it was found: its wandering keeps near it. */
  home: Point;
  state: SkeletonState;
  /** Seconds into the state, and how long it is meant to last. */
  t: number;
  dur: number;
  /** Where it is going (wander, search). */
  to: Point | null;
  /** The actor it is after (chase). */
  target: string | null;
  /** Where that one was last seen. */
  seen: Point | null;
  /** Seconds the quarry has been out of sight. */
  lost: number;
  /** Choices made: seeds the next one. */
  n: number;
  /** Seconds until it looks round again. */
  look: number;
  /** Seconds of hurt flash left. */
  hurt: number;
  /** Which way round an obstacle it is going: kept, so it does not dither. */
  turn: 1 | -1;
  /** Seconds into an attack, or -1 when not attacking; `struck`: the blow has come down. */
  swing: number;
  struck: boolean;
  /** Seconds before it may swing again. */
  cool: number;
  /** Seconds left of its arms coming back down once a chase is over (the reach played backwards: skeletonArt.ts). */
  lower: number;
  /** The way the quarry was going when last seen (a unit vector). */
  way?: Point | null;
  /** The door (a portal of the area it is in) it is making for: after the golem, or on the way home. */
  door?: string | null;
  /** Out of its own area: which that is. Absent: at home. */
  den?: string;
}

export const SKELETON_KIND = "skeleton";
export const SKELETON_DEF = "skeleton";
export { slainFlag };

const BODY: [number, number] = [10, 5];
/** Ways tried round an obstacle, in order (radians, towards `turn` first). */
const SWERVE = [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.6];
/** What it follows a quarry with once it has it: all round, and a little further than it first saw. */
const TRACK = { range: SKELETON.sight.range * 1.25, fov: SKELETON.track, near: SKELETON.sight.range };
/** Seconds looking each way while it searches. */
const GLANCE = 0.75;
const TURNS: Facing[] = ["right", "down", "left", "up"];

const roll = (w: World, a: Actor, k: number) => hash01(`${w.seed}:${a.id}:${a.skeleton!.n}`, k);
const between = ([lo, hi]: number[], r: number) => lo + (hi - lo) * r;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Make an area's skeletons when it is first instantiated (or for a save from before them). Idempotent. */
export function populateSkeletons(w: World, areaId: string) {
  for (const row of SKELETONS) if (row.area === areaId) make(w, areaId, row.id, row.tx, row.ty);
}

function make(w: World, areaId: string, id: string, tx: number, ty: number) {
  if (w.flags.has(slainFlag(id)) || w.actors.some((a) => a.id === id)) return;
  const x = tx * TS + 8, y = ty * TS + 11;
  // (an older save may have something built on the spot)
  const at = nearestFree(w.areas.get(areaId)!, x, y, [], BODY) ?? { x, y };
  const a = makeActor(id, SKELETON_DEF, areaId, at.x, at.y);
  a.kind = SKELETON_KIND;
  a.facing = TURNS[Math.floor(hash01(`${w.seed}:${id}`, 9) * 4)];
  a.skeleton = {
    home: { ...at }, state: "rest", t: 0, dur: 0, to: null, target: null, seen: null, lost: 0, n: 0,
    look: hash01(`${w.seed}:${id}`, 8) * SKELETON.look, hurt: 0, turn: hash01(`${w.seed}:${id}`, 7) < 0.5 ? 1 : -1,
    swing: -1, struck: false, cool: 0, lower: 0,
  };
  a.skeleton.dur = between(SKELETON.rest, roll(w, a, 0));
  w.actors.push(a);
}

function set(a: Actor, state: SkeletonState, dur = 0, to: Point | null = null) {
  const S = a.skeleton!;
  // done reaching: the arms come back down by the way they went up (a new chase cuts that short)
  if (S.state === "chase" && state !== "chase") S.lower = SKELETON.raise;
  else if (state === "chase") S.lower = 0;
  if (S.state !== state) { S.detour = undefined; delete a.breach; }
  S.state = state; S.t = 0; S.dur = dur; S.to = to;
}

/** Turn to look at `p`. */
function face(a: Actor, p: Point) {
  const dx = p.x - a.x, dy = p.y - a.y;
  a.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

/** The ground it covers in `dt` seconds: its one pace, whatever it is doing. */
const pace = (dt: number) => SKELETON.speed * dt;

/** One shambling step of `len` px towards (dx, dy), swerving round what is in the way. False: hemmed in. */
function step(w: World, a: Actor, dx: number, dy: number, len: number): boolean {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6 || len <= 0) return false;
  const area = getArea(w, a.area), S = a.skeleton!, base = Math.atan2(dy, dx);
  len *= groundSpeed(area, a.x, a.y); // the same drag on bones as on anything else
  const next = pursuitStep(w, a, { x: a.x + dx, y: a.y + dy }, len);
  if (next) {
    face(a, { x: a.x + (next.x - a.x) * 8 / len, y: a.y + (next.y - a.y) * 8 / len });
    a.phase += dist(a, next) / SKELETON.stride;
    a.x = next.x; a.y = next.y; a.moving = true;
    return true;
  }
  for (const off of SWERVE) {
    const angle = base + off * S.turn, ux = Math.cos(angle), uy = Math.sin(angle);
    const x = a.x + ux * len, y = a.y + uy * len;
    // (looks a little ahead too, so it starts round a pillar before it is against it)
    if (!sweptFree(a, { x, y }, (px, py) => boxFree(area, px, py, [], BODY)) || !boxFree(area, a.x + ux * (len + 5), a.y + uy * (len + 5), [], BODY)) continue;
    // (`phase` counts strides, so the drawn feet keep to the ground: skeletonArt.ts)
    a.x = x; a.y = y; a.moving = true; a.phase += len / SKELETON.stride;
    face(a, { x: x + ux * 8, y: y + uy * 8 });
    if (off < 0) S.turn = S.turn === 1 ? -1 : 1;
    return true;
  }
  // boxed in on that side: try the other way round next time
  S.turn = S.turn === 1 ? -1 : 1;
  return false;
}

/** Shamble at `goal`; true once there (or as near as it can get). */
function go(w: World, a: Actor, goal: Point, dt: number, short = 3): boolean {
  const d = dist(a, goal);
  if (d <= short) return true;
  return !step(w, a, goal.x - a.x, goal.y - a.y, Math.min(pace(dt), d));
}

/** Seconds that are plenty to shamble from where it is to `to`: after them it gives the walk up. */
const timeTo = (a: Actor, to: Point) => dist(a, to) / SKELETON.speed + 3;

/** Is `b` something a skeleton goes for? Anything alive and about that is not undead, not a slime, and not somebody's horse or wagon. */
function foeOf(w: World, a: Actor, b: Actor): boolean {
  if (b === a || b.skeleton || b.slime || b.beast || b.rig || b.area !== a.area) return false;
  if (b.id === w.playerId) return !golemDead(b);
  if (b.animal) return animalAlive(b);
  return folkPresent(b) && keeperPresent(b);
}

const nearest = (a: Point, list: Actor[]): Actor | undefined =>
  list.reduce<Actor | undefined>((best, b) => (!best || dist(a, b) < dist(a, best) ? b : best), undefined);

/** Go for `foe`. */
function chase(a: Actor, foe: Actor) {
  const S = a.skeleton!;
  S.target = foe.id; S.seen = { x: foe.x, y: foe.y }; S.lost = 0; S.way = null; S.door = null;
  set(a, "chase");
}

/** Something to go and look at (not for one that has a quarry, or is on its way through a door). */
function draw(a: Actor, to: Point) {
  const S = a.skeleton!;
  if (S.state !== "chase" && !S.door) set(a, "search", timeTo(a, to), { x: to.x, y: to.y });
}

/** Where to look for a quarry gone out of sight: on past where it was last seen, if there is open ground that way. */
function onward(area: Area, S: Skeleton): Point {
  const s = S.seen!;
  if (!S.way) return { ...s };
  const to = { x: s.x + S.way.x * SKELETON.onward, y: s.y + S.way.y * SKELETON.onward };
  return boxFree(area, to.x, to.y, [], BODY) && clearLine(area, s.x, s.y, to.x, to.y) ? to : { ...s };
}

/** A skeleton's next look round: what it has seen, and whether to go for it, keep after it or give it up. */
function think(w: World, a: Actor) {
  const S = a.skeleton!, area = getArea(w, a.area), all = actorsIn(w, a.area);
  if (S.state === "chase") {
    const foe = all.find((b) => b.id === S.target);
    if (foe && foeOf(w, a, foe)) {
      if (inSight(area, a, a.facing, TRACK, foe.x, foe.y)) {
        const v = Math.hypot(foe.vx, foe.vy);
        S.seen = { x: foe.x, y: foe.y }; S.lost = 0; S.way = v > 6 ? { x: foe.vx / v, y: foe.vy / v } : null;
        return;
      }
      S.lost += SKELETON.look;
      if (S.lost < SKELETON.grip || a.breach?.at) return; // (at a wall after it: that is not given up for want of a sight of it)
    }
    // lost, or gone: to where it was last seen, if it was
    S.target = null;
    if (S.seen) { const to = onward(area, S); set(a, "search", timeTo(a, to), to); } else set(a, "rest", SKELETON.rest[0]);
    return;
  }
  // nothing in its sights: it sees only what moves
  const moving = all.filter((b) => foeOf(w, a, b) && b.moving && inSight(area, a, a.facing, SKELETON.sight, b.x, b.y));
  const mark = nearest(a, moving);
  if (!mark) return;
  chase(a, mark);
  // where one of them goes, the others near it follow
  for (const b of all) if (b !== a && b.skeleton && b.area === a.area && dist(a, b) <= SKELETON.herd && clearLine(area, a.x, a.y, b.x, b.y)) draw(b, mark);
}

/** A free spot `len` from `from` at `angle`, with free ground on the way; null if there is not one. */
function spotNear(w: World, a: Actor, angle: number, len: number): Point | null {
  const area = getArea(w, a.area), x = a.x + Math.cos(angle) * len, y = a.y + Math.sin(angle) * len;
  for (const k of [0.25, 0.5, 0.75, 1]) if (!boxFree(area, a.x + (x - a.x) * k, a.y + (y - a.y) * k, [], BODY)) return null;
  return { x, y };
}

/** A calm skeleton's next thing to do: stand a while, or drift off with no aim (home when it has strayed). */
function idle(w: World, a: Actor) {
  const S = a.skeleton!;
  S.n++;
  if (S.den && S.den !== a.area) {
    // out of its own halls, with nothing left to go after: back the way it came
    const way = doorInto(w, getArea(w, a.area), roomOf(w, a), S.den);
    if (way) { S.door = way.id; set(a, "search", timeTo(a, doorstep(way)) * 1.5 + 6, doorstep(way)); } else set(a, "rest", SKELETON.rest[1]);
    return;
  }
  const away = dist(a, S.home), r = roll(w, a, 0);
  if (away <= SKELETON.range && r < 0.4) { set(a, "rest", between(SKELETON.rest, roll(w, a, 1))); return; }
  const angle = away > SKELETON.range ? Math.atan2(S.home.y - a.y, S.home.x - a.x) + (roll(w, a, 2) - 0.5) : roll(w, a, 2) * Math.PI * 2;
  const to = spotNear(w, a, angle, between(SKELETON.walk, roll(w, a, 3)));
  if (to) set(a, "wander", timeTo(a, to), to); else set(a, "rest", SKELETON.rest[0]);
}

/** How it goes at a wall (sim/breach.ts): with its bare hands, and no hurry. */
const hands = (w: World, a: Actor, dt: number): Breaker => ({
  pace: SKELETON.speed, work: 1, windup: SKELETON.windup, swing: SKELETON.swing, cooldown: SKELETON.cooldown,
  walk: (to) => (dist(a, to) < 3 ? "arrived" : step(w, a, to.x - a.x, to.y - a.y, Math.min(pace(dt), dist(a, to))) ? "moving" : "stuck"),
  face: (at) => face(a, at), show: (t) => { a.skeleton!.swing = t; },
});

/** To the door it means to go through, and through it. */
function pass(w: World, a: Actor, dt: number) {
  const S = a.skeleton!, p = wayById(getArea(w, a.area), S.door), from = a.area;
  const stop = () => { S.door = null; set(a, "look", SKELETON.searchS); };
  // (there is no getting in at it: then in by the wall)
  if (p?.house && p.to === p.house.id && breach(w, a, inAt(p.house, (x, y) => boxFree(getArea(w, a.area), x, y, [], BODY)), hands(w, a, dt), dt)) { S.dur += dt; return; }
  if (!p || !wayOpen(w, p) || S.t >= S.dur) { stop(); return; }
  const went = goThrough(w, a, p, (to) => (go(w, a, to, dt, 2) ? "arrived" : "moving"));
  if (went === "moving") return;
  if (went === "through") {
    if (a.area !== from) { if (S.den === a.area) delete S.den; else S.den ??= from; }
    S.detour = undefined; S.look = 0;
  }
  stop();
}

/** The golem has gone by `door` of `area` (into another, or in at a house or out of one), from `at` (sim/step.ts): one that was after it, and saw it go, goes after it. */
export function skeletonsFollow(w: World, area: Area, door: Way, at: Point) {
  for (const a of actorsIn(w, area.id)) {
    const S = a.skeleton;
    if (!S || a.area !== area.id || S.state !== "chase" || S.target !== w.playerId || S.lost > SKELETON.grip) continue;
    if (dist(a, at) > TRACK.range || !clearLine(area, a.x, a.y, at.x, at.y)) continue;
    S.target = null; S.door = door.id;
    set(a, "search", timeTo(a, doorstep(door)) * 1.5 + 4, doorstep(door));
  }
}

// what breaks in their halls is heard: they come to see, at the only pace they have
registerListener((w, area, at, loud) => {
  const ground = getArea(w, area);
  for (const a of actorsIn(w, area)) {
    if (!a.skeleton || a.area !== area) continue;
    const reach = loud * SKELETON.hearing * (clearLine(ground, a.x, a.y, at.x, at.y) ? 1 : 0.55);
    if (dist(a, at) <= reach) draw(a, nearestFree(ground, at.x, at.y, [], BODY) ?? at);
  }
});

/** Where it is, and what it does about it: on the move or standing. */
function act(w: World, a: Actor, dt: number) {
  const S = a.skeleton!;
  switch (S.state) {
    case "rest":
      if (S.t >= S.dur) idle(w, a);
      return;
    case "wander":
      if (!S.to || go(w, a, S.to, dt) || S.t >= S.dur) set(a, "rest", between(SKELETON.rest, roll(w, a, 1)));
      return;
    case "chase": {
      const foe = actorsIn(w, a.area).find((b) => b.id === S.target);
      if (!foe) return; // (think lets it go on its next look)
      if (S.swing < 0 || a.breach?.at) {
        if (breach(w, a, S.lost > 0 && S.seen ? S.seen : foe, hands(w, a, dt), dt)) return;
      }
      // no faster for having something in its sights: the same shamble. It closes to the gap and no nearer, whatever else it is doing.
      if (dist(a, foe) > SKELETON.gap) step(w, a, foe.x - a.x, foe.y - a.y, pace(dt)); else face(a, foe);
      return;
    }
    case "search":
      if (S.door) { pass(w, a, dt); return; }
      if (!S.to || go(w, a, S.to, dt, 6) || S.t >= S.dur) set(a, "look", SKELETON.searchS);
      return;
    case "look":
      a.facing = TURNS[(TURNS.indexOf(a.facing) + (Math.floor(S.t / GLANCE) > Math.floor((S.t - dt) / GLANCE) ? 1 : 0)) % 4];
      if (S.t >= S.dur) set(a, "rest", between(SKELETON.rest, roll(w, a, 1)));
      return;
  }
}

/** Hurt `foe` with a skeleton's bare hands. */
function wound(w: World, a: Actor, foe: Actor) {
  const atk = ATTACKS.skeletonStrike;
  if (foe.id === w.playerId) { damageGolem(w, atk.damage, a, atk.type); return; }
  if (foe.animal) {
    const dead = hurtAnimal(w, foe, atk);
    emit(w, { t: "animalHit", actor: a.id, animal: foe.id, x: foe.x, y: foe.y, dead });
    return;
  }
  const { taken, dead } = damageNpc(w, foe, atk);
  emit(w, { t: "npcHit", actor: a.id, npc: foe.id, x: foe.x, y: foe.y, immune: taken === 0, dead });
  if (!dead) recoilFrom(w, foe, a);
}

/** An attack: begun when the quarry is near enough, landing part way through, and never slowing the shamble. */
function swing(w: World, a: Actor, dt: number) {
  const S = a.skeleton!;
  S.cool = Math.max(0, S.cool - dt);
  if (a.breach?.at && a.breach.swing >= 0) return; // (at a wall: act, above)
  const foe = S.state === "chase" ? actorsIn(w, a.area).find((b) => b.id === S.target) : undefined;
  if (S.swing < 0) {
    if (!foe || S.cool > 0 || dist(a, foe) > SKELETON.start || !clearReach(getArea(w, a.area), a.x, a.y, foe.x, foe.y)) return;
    S.swing = 0; S.struck = false;
    face(a, foe);
    return;
  }
  S.swing += dt;
  if (!S.struck && S.swing >= SKELETON.windup) {
    S.struck = true;
    // it comes down where the quarry now stands: out of reach by then, it is missed
    if (foe && foeOf(w, a, foe) && dist(a, foe) <= SKELETON.reach && clearReach(getArea(w, a.area), a.x, a.y, foe.x, foe.y)) wound(w, a, foe);
  }
  if (S.swing >= SKELETON.swing) { S.swing = -1; S.cool = SKELETON.cooldown; }
}

function tickSkeleton(w: World, a: Actor, dt: number) {
  const S = a.skeleton!;
  S.t += dt;
  S.hurt = Math.max(0, S.hurt - dt);
  S.lower = S.lower > 0 ? Math.max(0, S.lower - dt) : 0; // (an older save has none)
  a.moving = false;
  S.look -= dt;
  if (S.look <= 0) { S.look = SKELETON.look; think(w, a); }
  act(w, a, dt);
  swing(w, a, dt);
}

/**
 * Advance the skeletons (stepWorld calls this): those in the player's area and near enough to matter, and any on its way
 * through a door or out of its own halls, wherever it is.
 */
const isSkeleton = (a: Actor) => !!a.skeleton;
export function tickSkeletons(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  for (const a of actorsWho(w, isSkeleton)) {
    const S = a.skeleton, abroad = !!S && (!!S.door || !!S.den);
    if (!S || (a.area !== pl.area && !abroad)) continue;
    if (!w.lod || a.area !== pl.area) { tickSkeleton(w, a, dt); continue; }
    const tier = abroad ? "active" : lodTier(w, a, pl);
    if (tier === "far") { w.lod.counts.far++; continue; }
    const due = lodDue(w, a, tier, dt, true);
    if (due > 0) stepIn(w, due, (s) => tickSkeleton(w, a, s));
  }
}

/** The skeletons a blow of `radius` landing at (x, y) reaches. */
export const skeletonReach = (w: World, area: string, x: number, y: number, radius: number): Actor[] =>
  actorsIn(w, area).filter((a) => a.skeleton && a.area === area && Math.hypot(a.x - x, a.y - 4 - y) <= radius + SKELETON.radius);

/** A slam from `by` (health and damage: content/combat.ts). A broken one is gone where it stood, leaving nothing. A struck one that lives turns on whoever struck it. */
export function strikeSkeleton(w: World, by: Actor, a: Actor) {
  const { dead } = damageNpc(w, a, golemBlow(by));
  emit(w, { t: "skeletonHit", actor: by.id, skeleton: a.id, x: a.x, y: a.y, dead });
  if (dead) return;
  a.skeleton!.hurt = SKELETON.hurtS;
  if (a.skeleton!.state !== "chase" && foeOf(w, a, by)) chase(a, by);
}
