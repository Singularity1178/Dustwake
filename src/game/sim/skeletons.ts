// Skeletons (sim), made from content/skeletons.ts. No DOM, no Math.random.
//
// A skeleton is an Actor of kind "skeleton" carrying `skeleton` (saved, so a load resumes a hunt where it was).
// Undead, bare bone, nothing carried. Until it sees something alive it shambles about near where it rose; once it
// does, it goes after it at its one pace (it cannot sprint) and strikes whenever the mark is in reach, WITHOUT
// stopping: the swing runs on its own clock while the legs keep going. Soft like the slimes (sim/collision.ts:
// actorBox gives none), so it blocks nobody. Only the player's area is stepped.
//
// What counts as alive: the golem, townsfolk and shopkeepers, and animals. Slimes do not (they are an ooze with
// leftover magic in it, not life), nor do other skeletons, the guard golems, workers or haulers.
//
// A slain one is removed and a world flag keeps it from being made again.
import { SKELETON, SKELETONS } from "../content/skeletons";
import { ATTACKS } from "../content/combat";
import { hash01 } from "../content/daycycle";
import { TS } from "../content/tiles";
import { emit, getArea, makeActor, player, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import { boxFree, nearestFree } from "./collision";
import { damageGolem, damageNpc, golemDead, slainFlag } from "./combat";
import { archetypeOf, folkPresent } from "./folk";
import { keeperPresent } from "./shops";
import { clearLine, inSight } from "./senses";
import { lodDue, lodTier, stepIn } from "./lod";
import { animalAlive, hurtAnimal } from "./wildlife";

export interface Point { x: number; y: number }

export interface Skeleton {
  home: Point;
  state: "idle" | "wander" | "hunt";
  /** Seconds into the state, and how long it lasts (idle, wander). */
  t: number;
  dur: number;
  /** Where it is going (wander). */
  to: Point | null;
  /** The actor it is after, where it last saw it, and the seconds it has not seen it since. */
  target: string | null;
  last: Point | null;
  lost: number;
  /** Choices made: seeds the next one. */
  n: number;
  /** Seconds until it looks round again. */
  look: number;
  /** Seconds into a swing (-1: not swinging), and the wait before the next. A swing does not stop it walking. */
  swing: number;
  again: number;
  /** Seconds of hurt flash left. */
  hurt: number;
  /** Which way round an obstacle it is going: kept, so it does not dither. */
  turn: 1 | -1;
}

export const SKELETON_KIND = "skeleton";
export const SKELETON_DEF = "skeleton";
export { slainFlag };

const BODY: [number, number] = [10, 5];
/** Ways tried round an obstacle, in order (radians, towards `turn` first). */
const SWERVE = [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.6];

const roll = (w: World, a: Actor, k: number) => hash01(`${w.seed}:${a.id}:${a.skeleton!.n}`, k);
const between = ([lo, hi]: number[], r: number) => lo + (hi - lo) * r;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Make the skeletons when the dungeon is first instantiated (or for a save from before them). Idempotent. */
export function populateSkeletons(w: World, areaId: string) {
  if (areaId !== "dungeon") return;
  for (const row of SKELETONS) {
    if (w.flags.has(slainFlag(row.id)) || w.actors.some((a) => a.id === row.id)) continue;
    const x = row.tx * TS + 8, y = row.ty * TS + 11;
    // (an older save may have something built on the spot)
    const at = nearestFree(w.areas.get(areaId)!, x, y, [], BODY) ?? { x, y };
    const a = makeActor(row.id, SKELETON_DEF, areaId, at.x, at.y);
    a.kind = SKELETON_KIND;
    a.skeleton = {
      home: { ...at }, state: "idle", t: 0, dur: 0, to: null, target: null, last: null, lost: 0, n: 0,
      look: hash01(row.id, 4) * SKELETON.look, swing: -1, again: 0, hurt: 0, turn: hash01(row.id, 5) < 0.5 ? 1 : -1,
    };
    a.skeleton.dur = between(SKELETON.idle, roll(w, a, 0));
    a.facing = (["down", "left", "up", "right"] as const)[Math.floor(hash01(row.id, 6) * 4)];
    w.actors.push(a);
  }
}

/** Is `b` alive, as a skeleton sees it? The golem and the folk, and animals, yes; an ooze, another skeleton, a construct, no. */
export function isLiving(w: World, b: Actor): boolean {
  if (b.skeleton || b.slime) return false;
  if (b.id === w.playerId) return !golemDead(b);
  if (b.animal) return animalAlive(b);
  if (b.person) return folkPresent(b) && !archetypeOf(b).construct;
  if (b.keeper) return keeperPresent(b);
  return false;
}

function face(a: Actor, p: Point) {
  const dx = p.x - a.x, dy = p.y - a.y;
  a.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

/** One step towards (dx, dy) at `speed`, swerving round what is in the way. False: hemmed in. */
function step(w: World, a: Actor, dx: number, dy: number, speed: number, dt: number): boolean {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return false;
  const area = getArea(w, a.area), S = a.skeleton!, base = Math.atan2(dy, dx), len = Math.min(speed * dt, d);
  for (const off of SWERVE) {
    const angle = base + off * S.turn, ux = Math.cos(angle), uy = Math.sin(angle);
    const x = a.x + ux * len, y = a.y + uy * len;
    // (looks a little ahead too, so it starts round a pillar before it is against it)
    if (!boxFree(area, x, y, [], BODY) || !boxFree(area, a.x + ux * (len + 5), a.y + uy * (len + 5), [], BODY)) continue;
    a.x = x; a.y = y; a.moving = true; a.phase += len * 0.55;
    face(a, { x: x + ux * 8, y: y + uy * 8 });
    if (off < 0) S.turn = S.turn === 1 ? -1 : 1;
    return true;
  }
  S.turn = S.turn === 1 ? -1 : 1;
  return false;
}

/** The living thing nearest `a` among `list`. */
const nearest = (a: Point, list: Actor[]): Actor | undefined =>
  list.reduce<Actor | undefined>((best, b) => (!best || dist(a, b) < dist(a, best) ? b : best), undefined);

function setState(a: Actor, state: Skeleton["state"], dur = 0, to: Point | null = null) {
  const S = a.skeleton!;
  S.state = state; S.t = 0; S.dur = dur; S.to = to;
}

/** Look round for something alive. It keeps the one it has while that is in the open, else takes the nearest it can see. */
function think(w: World, a: Actor, all: readonly Actor[]) {
  const S = a.skeleton!, area = getArea(w, a.area);
  const held = S.target ? all.find((b) => b.id === S.target) : undefined;
  if (held && isLiving(w, held) && dist(a, held) <= SKELETON.hold && clearLine(area, a.x, a.y, held.x, held.y)) {
    S.last = { x: held.x, y: held.y }; S.lost = 0;
    return;
  }
  const seen = all.filter((b) => b.area === a.area && isLiving(w, b) && inSight(area, a, a.facing, SKELETON.sight, b.x, b.y));
  const mark = nearest(a, seen);
  if (mark) {
    S.target = mark.id; S.last = { x: mark.x, y: mark.y }; S.lost = 0;
    if (S.state !== "hunt") setState(a, "hunt");
    return;
  }
  if (S.state !== "hunt") return;
  // out of sight: on to where it was last seen, for a while
  S.lost += SKELETON.look;
  if (S.lost >= SKELETON.lose || !S.last) { S.target = null; S.last = null; setState(a, "idle", between(SKELETON.idle, roll(w, a, 0))); }
}

/** A calm skeleton's next thing to do: stand a while, or shamble somewhere near where it rose. */
function idle(w: World, a: Actor) {
  const S = a.skeleton!, area = getArea(w, a.area);
  S.n++;
  if (roll(w, a, 0) < 0.4) { setState(a, "idle", between(SKELETON.idle, roll(w, a, 1))); return; }
  const away = dist(a, S.home);
  const angle = away > SKELETON.range ? Math.atan2(S.home.y - a.y, S.home.x - a.x) + (roll(w, a, 2) - 0.5) * 0.6 : roll(w, a, 2) * Math.PI * 2;
  const len = 14 + roll(w, a, 3) * 34;
  const x = a.x + Math.cos(angle) * len, y = a.y + Math.sin(angle) * len;
  if (boxFree(area, x, y, [], BODY)) setState(a, "wander", 8, { x, y });
  else setState(a, "idle", SKELETON.idle[0]);
}

/** The swing lands: whatever it was after, if still in reach, is hurt. */
function strike(w: World, a: Actor, mark: Actor) {
  if (!isLiving(w, mark) || dist(a, mark) > SKELETON.reach + SKELETON.slack) return;
  const claw = ATTACKS.skeletonClaw;
  if (mark.id === w.playerId) { damageGolem(w, claw.damage, a, claw.type); return; }
  if (mark.animal) {
    const dead = hurtAnimal(w, mark, claw);
    emit(w, { t: "animalHit", actor: a.id, animal: mark.id, x: mark.x, y: mark.y, dead });
    return;
  }
  const { taken, dead } = damageNpc(w, mark, claw);
  emit(w, { t: "npcHit", actor: a.id, npc: mark.id, x: mark.x, y: mark.y, immune: taken === 0, dead });
}

function act(w: World, a: Actor, dt: number, all: readonly Actor[]) {
  const S = a.skeleton!;
  if (S.state === "hunt") {
    const mark = S.target ? all.find((b) => b.id === S.target && isLiving(w, b)) : undefined;
    if (S.target && !mark && !S.last) { S.target = null; setState(a, "idle", 1); return; }
    // after it while it is seen; on to where it was last seen when not
    const goal = mark && S.lost === 0 ? mark : S.last;
    if (goal) {
      const d = dist(a, goal);
      if (d > SKELETON.close) step(w, a, goal.x - a.x, goal.y - a.y, SKELETON.chase, dt);
      else face(a, goal);
    }
    // a swing starts the moment the mark is in reach, and the legs carry on while it plays out
    if (mark && S.swing < 0 && S.again <= 0 && dist(a, mark) <= SKELETON.reach) { S.swing = 0; S.again = SKELETON.again; face(a, mark); }
    if (S.swing >= 0) {
      const before = S.swing;
      S.swing += dt;
      if (mark && before < SKELETON.hitAt && S.swing >= SKELETON.hitAt) strike(w, a, mark);
      if (S.swing >= SKELETON.swingS) S.swing = -1;
    }
    return;
  }
  S.swing = -1;
  if (S.state === "wander") {
    const arrived = !S.to || dist(a, S.to) <= 3 || S.t >= S.dur;
    if (arrived) setState(a, "idle", between(SKELETON.idle, roll(w, a, 1)));
    else if (!step(w, a, S.to!.x - a.x, S.to!.y - a.y, SKELETON.walk, dt)) setState(a, "idle", SKELETON.idle[0]);
    return;
  }
  if (S.t >= S.dur) idle(w, a);
}

function tickSkeleton(w: World, a: Actor, dt: number) {
  const S = a.skeleton!;
  S.t += dt;
  S.hurt = Math.max(0, S.hurt - dt);
  S.again = Math.max(0, S.again - dt);
  a.moving = false;
  const all = actorsIn(w, a.area);
  S.look -= dt;
  if (S.look <= 0) { S.look = SKELETON.look; think(w, a, all); }
  act(w, a, dt, all);
}

/** Advance the skeletons (stepWorld calls this): only those in the player's area and near enough to matter. */
export function tickSkeletons(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  for (const a of actorsIn(w, pl.area)) {
    if (!a.skeleton || a.area !== pl.area) continue;
    if (!w.lod) { tickSkeleton(w, a, dt); continue; }
    const tier = lodTier(w, a, pl);
    if (tier === "far") { w.lod.counts.far++; continue; }
    const due = lodDue(w, a, tier, dt, true);
    if (due > 0) stepIn(w, due, (s) => tickSkeleton(w, a, s));
  }
}

/** The skeletons a blow of `radius` landing at (x, y) reaches. */
export const skeletonReach = (w: World, area: string, x: number, y: number, radius: number): Actor[] =>
  actorsIn(w, area).filter((a) => a.skeleton && a.area === area && Math.hypot(a.x - x, a.y - 8 - y) <= radius + SKELETON.radius);

/** A slam from `by` (health and damage: content/combat.ts). It turns on whoever struck it, seen or not. A slain one leaves nothing: bare bone. */
export function strikeSkeleton(w: World, by: Actor, a: Actor) {
  const S = a.skeleton!;
  const { dead } = damageNpc(w, a, ATTACKS.golemSlam);
  emit(w, { t: "skeletonHit", actor: by.id, skeleton: a.id, x: a.x, y: a.y, dead });
  if (dead) return;
  S.hurt = SKELETON.hurtS;
  if (isLiving(w, by)) {
    S.target = by.id; S.last = { x: by.x, y: by.y }; S.lost = 0;
    face(a, by);
    if (S.state !== "hunt") setState(a, "hunt");
  }
}
