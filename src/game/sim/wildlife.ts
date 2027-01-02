// Deer and wolves (sim), made from content/wildlife.ts. No DOM, no Math.random.
//
// An animal is an Actor of kind "wildlife" carrying `animal` (saved, so a load resumes a chase where it was). Every
// few ticks it looks round and picks what to do (`think*`), and every tick it does it (`act`). Soft like the slimes:
// it blocks nobody. Only the player's area is stepped.
//
//   deer   graze, look about, drift with the herd, lie down at night. They bolt from wolves, the golem and people
//          (one bolting sets off the herd; somebody running is seen from much further), step away from a slime that
//          comes too near, and tire. A crash close by sends them off too; further away, their heads come up.
//   wolves move as a pack behind a leader, rest, sniff and howl. Hungry, they follow the scent of a herd, creep up,
//          run it down together and feed. They are wary of the golem and of people: they stop and stare, growl, and
//          give ground only when it comes on. They leave slimes alone.
//   sheep  keep to their own ground and shy from whoever comes close; hit one and the whole flock runs.
//
// A dead one lies as a carcass, then is "gone" (kept, never drawn) until another takes its place out of sight.
import { DEER, SHEEP, WILD, WILDLIFE, WOLF, type Species } from "../content/wildlife";
import { ATTACKS, golemBlow, type AttackDef } from "../content/combat";
import { hash01, hourOf } from "../content/daycycle";
import { OVERWORLD_ID, SITE_AT } from "../content/places";
import { TS } from "../content/tiles";
import { emit, getArea, makeActor, player, type Actor, type World } from "../world/world";
import { actorsIn, actorsWho } from "../world/presence";
import type { Area } from "../world/area";
import { pursuitStep, sweptFree, type Detour } from "./navigation";
import { boxFree, nearestFree } from "./collision";
import { damageTo, golemDead, hpOf } from "./combat";
import { folkPresent } from "./folk";
import { keeperPresent } from "./shops";
import { registerListener } from "./reactors";
import { clearLine } from "./senses";
import { lodDue, lodTier, stepIn } from "./lod";

export type AnimalState =
  | "idle" | "walk" | "graze" | "alert" | "rest" | "shy" | "flee"
  | "stalk" | "chase" | "bite" | "eat" | "sniff" | "howl"
  | "dead" | "gone";

export interface Point { x: number; y: number }

export interface Animal {
  species: Species;
  /** The herd or pack it belongs to (content/wildlife.ts). */
  group: string;
  detour?: Detour;
  home: Point;
  state: AnimalState;
  /** Seconds into the state, and how long it is meant to last. */
  t: number;
  dur: number;
  /** Where it is going (walk, shy, sniff), or what it is running from (flee). */
  to: Point | null;
  /** The deer a wolf is after, or feeding on. */
  prey: string | null;
  /** Choices made: seeds the next one. */
  n: number;
  /** Seconds until it looks round again. */
  look: number;
  /** A wolf's fed or winded time left: no hunting until it is 0. */
  sated: number;
  /** A wolf's wait before it can bite again. */
  again: number;
  /** Seconds of hurt left (slows a deer). */
  hurt: number;
  /** Which way round an obstacle it is going: kept, so it does not dither. */
  turn: 1 | -1;
  /** Which way its flank faces when seen from the side. */
  side: "left" | "right";
  /** World time it died (dead and gone only). */
  died?: number;
}

export const WILD_KIND = "wildlife";
/** Seconds between looks round. */
const LOOK = 0.2;
const BODY: [number, number] = [10, 5];
/** Ways tried round an obstacle, in order (radians, towards `turn` first). */
const SWERVE = [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.6];

export const animalGone = (a: Actor) => a.animal?.state === "gone";
export const animalAlive = (a: Actor) => !!a.animal && a.animal.state !== "dead" && a.animal.state !== "gone";

const roll = (w: World, a: Actor, k: number) => hash01(`${w.seed}:${a.id}:${a.animal!.n}`, k);
const between = (lo: number, hi: number, r: number) => lo + (hi - lo) * r;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const night = (w: World) => { const h = hourOf(w.day); return h < 5.5 || h > 20; };

/** Make the herds and packs when their area is first instantiated (or for a save from before them). Idempotent. */
export function populateWildlife(w: World, areaId: string) {
  if (areaId !== OVERWORLD_ID) return;
  const area = w.areas.get(areaId)!;
  const have = new Set(w.actors.map((a) => a.id));
  for (const g of WILDLIFE) {
    const o = SITE_AT[g.site];
    const cx = (o.x + g.tx) * TS + 8, cy = (o.y + g.ty) * TS + 11;
    for (let i = 0; i < g.n; i++) {
      const id = `${g.id}.${i + 1}`;
      if (have.has(id)) continue;
      const x = cx + Math.round((hash01(id, 1) - 0.5) * 48), y = cy + Math.round((hash01(id, 2) - 0.5) * 40);
      const at = nearestFree(area, x, y, [], BODY) ?? nearestFree(area, cx, cy, [], BODY) ?? { x: cx, y: cy };
      const a = makeActor(id, g.species, areaId, at.x, at.y);
      a.kind = WILD_KIND;
      a.animal = {
        species: g.species, group: g.id, home: { ...at }, state: "idle", t: 0, dur: 1 + hash01(id, 3) * 3, to: null, prey: null,
        n: 0, look: hash01(id, 4) * LOOK, sated: g.species === "wolf" ? 30 + hash01(g.id, 7) * 90 : 0, again: 0, hurt: 0, turn: hash01(id, 5) < 0.5 ? 1 : -1,
        side: hash01(id, 6) < 0.5 ? "left" : "right",
      };
      w.actors.push(a);
    }
  }
}

function set(a: Actor, state: AnimalState, dur = 0, to: Point | null = null) {
  const A = a.animal!;
  if (A.state !== state) A.detour = undefined;
  A.state = state; A.t = 0; A.dur = dur; A.to = to;
}

/** Turn to look at `p`. */
function face(a: Actor, p: Point) {
  const dx = p.x - a.x, dy = p.y - a.y;
  a.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
  if (Math.abs(dx) > 1) a.animal!.side = dx > 0 ? "right" : "left";
}

/** One step towards (dx, dy) at `speed`, swerving round what is in the way. False: hemmed in. */
function step(w: World, a: Actor, dx: number, dy: number, speed: number, dt: number): boolean {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6 || speed * dt <= 0) return false;
  const area = getArea(w, a.area), A = a.animal!, base = Math.atan2(dy, dx), len = speed * dt;
  const next = A.state === "flee" ? null : pursuitStep(w, a, { x: a.x + dx, y: a.y + dy }, len);
  if (next) {
    face(a, { x: a.x + (next.x - a.x) * 8 / len, y: a.y + (next.y - a.y) * 8 / len });
    a.phase += dist(a, next) * 0.22;
    a.x = next.x; a.y = next.y; a.moving = true;
    return true;
  }
  for (const off of SWERVE) {
    const angle = base + off * A.turn, ux = Math.cos(angle), uy = Math.sin(angle);
    const x = a.x + ux * len, y = a.y + uy * len;
    // (looks a little ahead too, so it starts round a tree before it is against it)
    if (!sweptFree(a, { x, y }, (px, py) => boxFree(area, px, py, [], BODY)) || !boxFree(area, a.x + ux * (len + 6), a.y + uy * (len + 6), [], BODY)) continue;
    a.x = x; a.y = y; a.moving = true; a.phase += len * 0.22;
    face(a, { x: x + ux * 8, y: y + uy * 8 });
    if (off < 0) A.turn = A.turn === 1 ? -1 : 1;
    return true;
  }
  // boxed in on that side: try the other way round next time
  A.turn = A.turn === 1 ? -1 : 1;
  return false;
}

/** Walk at `goal`; true once there (or as near as it can get). */
function go(w: World, a: Actor, goal: Point, speed: number, dt: number, short = 3): boolean {
  const d = dist(a, goal);
  if (d <= short) return true;
  return !step(w, a, goal.x - a.x, goal.y - a.y, Math.min(speed, d / dt), dt);
}

/** A free spot `len` from `from`, at the angle rolled; null if it is not free. */
function spotNear(area: Area, from: Point, angle: number, len: number): Point | null {
  const x = from.x + Math.cos(angle) * len, y = from.y + Math.sin(angle) * len;
  return boxFree(area, x, y, [], BODY) ? { x, y } : null;
}

/** The living of a herd or pack, in id order (the first leads). */
const groupOf = (all: readonly Actor[], group: string) =>
  all.filter((b) => animalAlive(b) && b.animal!.group === group).sort((x, y) => (x.id < y.id ? -1 : 1));

const centre = (list: Actor[]): Point => ({ x: list.reduce((s, b) => s + b.x, 0) / list.length, y: list.reduce((s, b) => s + b.y, 0) / list.length });

/** The golem and anyone else about on two legs (never another animal, somebody's horse or wagon, a slime or a skeleton) within `r` of `a`. */
function peopleNear(all: readonly Actor[], a: Actor, r: number): Actor[] {
  return all.filter((b) => !b.animal && !b.beast && !b.rig && !b.slime && !b.skeleton && b.area === a.area && dist(a, b) <= r && folkPresent(b) && keeperPresent(b) && !golemDead(b));
}

const nearest = (a: Point, list: Actor[]): Actor | undefined =>
  list.reduce<Actor | undefined>((best, b) => (!best || dist(a, b) < dist(a, best) ? b : best), undefined);

// ---------------------------------------------------------------- deer
/** Bolt from `from`, and set off the rest of the herd that is near. */
function bolt(w: World, a: Actor, from: Point, all: readonly Actor[]) {
  const A = a.animal!;
  if (A.state === "flee") { A.to = { ...from }; return; }
  set(a, "flee", 1.5, { ...from });
  emit(w, { t: "animalCall", actor: a.id, call: "snort", x: a.x, y: a.y });
  for (const b of groupOf(all, A.group)) if (b !== a && b.animal!.state !== "flee" && dist(a, b) <= DEER.alarm) set(b, "flee", 1.5, { ...from });
}

function thinkDeer(w: World, a: Actor, all: readonly Actor[]) {
  const A = a.animal!, area = getArea(w, a.area);
  const seen = (b: Actor) => clearLine(area, a.x, a.y, b.x, b.y);
  const wolves = all.filter((b) => b.animal?.species === "wolf" && animalAlive(b) && seen(b)
    && dist(a, b) <= (b.animal.state === "stalk" ? DEER.seeStalker : b.animal.state === "rest" || b.animal.state === "eat" ? DEER.seeStill : DEER.seeWolf));
  const people = peopleNear(all, a, DEER.seeRunner).filter(seen);
  const close = people.filter((b) => dist(a, b) <= (b.sprinting ? DEER.seeRunner : b.moving ? DEER.seeWalker : DEER.seeStill));
  const threats = [...wolves, ...close];
  if (threats.length) { bolt(w, a, centre(threats), all); return; }
  if (A.state === "flee") {
    // still too near something it can remember? keep going
    if (A.t >= A.dur && (!A.to || dist(a, A.to) >= DEER.safe)) set(a, "alert", 2, A.to);
    else if (A.t > DEER.stamina * 3) set(a, "alert", 2, A.to);
    return;
  }
  const watched = nearest(a, people.filter((b) => dist(a, b) <= DEER.watch));
  if (watched) { set(a, "alert", 1.2, { x: watched.x, y: watched.y }); face(a, watched); return; }
  const slime = all.find((b) => b.slime && b.area === a.area && dist(a, b) <= DEER.slime);
  if (slime && A.state !== "shy") {
    const away = Math.atan2(a.y - slime.y, a.x - slime.x);
    set(a, "shy", 1.2, { x: a.x + Math.cos(away) * 28, y: a.y + Math.sin(away) * 28 });
  }
}

function thinkSheep(w: World, sheep: Actor, all: readonly Actor[]) {
  const animal = sheep.animal!;
  if (animal.state === "flee") {
    if (animal.t >= animal.dur) set(sheep, "idle", 1);
    return;
  }
  if (dist(sheep, animal.home) > 44) { set(sheep, "walk", 4, animal.home); return; }
  if (animal.state === "shy" || animal.state === "rest") return;
  const near = nearest(sheep, all.filter((other) => other !== sheep && (other.id === w.playerId || other.animal?.group === animal.group && animalAlive(other))));
  if (near && dist(near, sheep) < (near.animal ? 14 : 23)) {
    const angle = Math.atan2(sheep.y - near.y, sheep.x - near.x);
    const target = spotNear(getArea(w, sheep.area), sheep, angle, 17);
    if (target) set(sheep, "shy", 1, target);
  }
}

/** A calm deer's next thing to do. */
function idleDeer(w: World, a: Actor, all: readonly Actor[]) {
  const A = a.animal!, area = getArea(w, a.area);
  A.n++;
  const r = roll(w, a, 0);
  if (night(w) && r < 0.35) { set(a, "rest", between(8, 20, roll(w, a, 1))); return; }
  if (r < 0.55) { set(a, "graze", between(3, 8, roll(w, a, 1))); return; }
  if (r < 0.65) { set(a, "alert", between(0.8, 2, roll(w, a, 1))); return; }
  // drift: towards the herd when strayed from it, towards home when it has all strayed, else anywhere
  const mates = groupOf(all, A.group), mid = centre(mates);
  const lead = dist(a, mid) > 40 ? mid : dist(a, A.home) > DEER.range ? A.home : null;
  const angle = lead ? Math.atan2(lead.y - a.y, lead.x - a.x) + (roll(w, a, 2) - 0.5) : roll(w, a, 2) * Math.PI * 2;
  const to = spotNear(area, a, angle, between(14, 40, roll(w, a, 3)));
  if (to) set(a, "walk", 4, to); else set(a, "idle", 1);
}

// ---------------------------------------------------------------- wolves
/** The deer a wolf is after, if it is still there to be had. */
const preyOf = (all: readonly Actor[], a: Actor) => (a.animal!.prey ? all.find((b) => b.id === a.animal!.prey) : undefined);

function drop(a: Actor, sated: number) {
  const A = a.animal!;
  A.prey = null; A.sated = Math.max(A.sated, sated);
  set(a, "idle", 2);
}

function thinkWolf(w: World, a: Actor, all: readonly Actor[]) {
  const A = a.animal!, area = getArea(w, a.area);
  if (A.state === "flee") { if (A.t >= A.dur) set(a, "idle", 1); return; }
  const near = nearest(a, peopleNear(all, a, WOLF.wary));
  if (near) {
    A.prey = null;
    set(a, "shy", 1, { x: a.x * 2 - near.x, y: a.y * 2 - near.y });
    return;
  }
  // somebody about, but not close enough to move for: with nothing better to do it stops and keeps its eyes on them
  const about = A.prey ? undefined : nearest(a, peopleNear(all, a, WOLF.watch));
  if (about && clearLine(area, a.x, a.y, about.x, about.y)) {
    if (A.state !== "alert" && A.state !== "shy" && roll(w, a, 9) < 0.3) emit(w, { t: "animalCall", actor: a.id, call: "bark", x: a.x, y: a.y });
    set(a, "alert", 1.2, { x: about.x, y: about.y });
    face(a, about);
    return;
  }
  const prey = preyOf(all, a);
  if (A.prey && (!prey || animalGone(prey))) { drop(a, WOLF.spent); return; }
  if (prey) {
    const d = dist(a, prey);
    if (prey.animal!.state === "dead") {
      if (A.state !== "eat") set(a, "eat", WOLF.eatS);
      return;
    }
    if (d > WOLF.lose || dist(a, A.home) > WOLF.leash || (A.state === "chase" && A.t > WOLF.chaseS)) { drop(a, WOLF.spent); return; }
    if (A.state === "bite") return;
    if (d <= WOLF.bite && A.again <= 0) { set(a, "bite", WOLF.biteS); face(a, prey); return; }
    const run = d <= WOLF.pounce || prey.animal!.state === "flee" || A.state === "chase";
    if (run && A.state !== "chase") set(a, "chase");
    else if (!run && A.state !== "stalk") set(a, "stalk");
    return;
  }
  if (A.sated > 0) return;
  // hungry: whoever sees a deer first brings the pack that is near enough
  const deer = all.filter((b) => b.animal?.species === "deer" && animalAlive(b) && b.area === a.area && dist(a, b) <= WOLF.sight && clearLine(area, a.x, a.y, b.x, b.y));
  const mark = nearest(a, deer);
  if (!mark) return;
  emit(w, { t: "animalCall", actor: a.id, call: "bark", x: a.x, y: a.y });
  for (const b of groupOf(all, A.group)) {
    const B = b.animal!;
    if (B.prey || B.sated > 0 || B.state === "flee" || dist(a, b) > WOLF.sight) continue;
    B.prey = mark.id;
    set(b, "stalk");
  }
}

/** A calm wolf's next thing to do: the leader decides where the pack goes, the rest keep by it. */
function idleWolf(w: World, a: Actor, all: readonly Actor[]) {
  const A = a.animal!, area = getArea(w, a.area);
  A.n++;
  const r = roll(w, a, 0), pack = groupOf(all, A.group), lead = pack[0];
  if (lead && lead !== a && dist(a, lead) > WOLF.heel) {
    const rank = pack.indexOf(a), angle = rank * 2.1;
    set(a, "walk", 3, { x: lead.x + Math.cos(angle) * 18, y: lead.y + Math.sin(angle) * 14 });
    return;
  }
  // a nose at a slime, and no more: there is nothing on one to eat
  const slime = all.find((b) => b.slime && b.area === a.area && dist(a, b) <= 48);
  if (slime && r < 0.3) { set(a, "sniff", 2.5, { x: slime.x, y: slime.y }); return; }
  // the leader howls of a night, and those by it take it up
  if (lead === a && night(w) && r > 0.93) {
    emit(w, { t: "animalCall", actor: a.id, call: "howl", x: a.x, y: a.y });
    for (const b of pack) if (dist(a, b) <= WOLF.heel * 2 && !b.animal!.prey && b.animal!.state !== "flee") set(b, "howl", 2.6);
    return;
  }
  if (r < 0.2) { set(a, "rest", between(4, 12, roll(w, a, 1))); return; }
  if (r < 0.35) { set(a, "sniff", between(1, 2.5, roll(w, a, 1))); return; }
  if (r < 0.5 || lead !== a) { set(a, "idle", between(1, 3, roll(w, a, 1))); return; }
  // the leader moves on: up the scent of the nearest deer when hungry, else about its own range
  const scent = A.sated <= 0
    ? nearest(a, all.filter((b) => b.animal?.species === "deer" && animalAlive(b) && b.area === a.area && dist(a, b) <= WOLF.scent))
    : undefined;
  const towards = scent ?? (dist(a, A.home) > WOLF.range ? A.home : null);
  const angle = towards ? Math.atan2(towards.y - a.y, towards.x - a.x) + (roll(w, a, 2) - 0.5) * 0.8 : roll(w, a, 2) * Math.PI * 2;
  const to = spotNear(area, a, angle, scent ? 96 : between(24, 64, roll(w, a, 3)));
  if (to) set(a, "walk", 6, to); else set(a, "idle", 1);
}

/** The bite lands: the deer is hurt, bolts, and may die of it. */
function bite(w: World, a: Actor, prey: Actor, all: readonly Actor[]) {
  if (!animalAlive(prey) || dist(a, prey) > WOLF.bite + 6) return;
  const dead = hurtAnimal(w, prey, ATTACKS.wolfBite);
  emit(w, { t: "animalHit", actor: a.id, animal: prey.id, x: prey.x, y: prey.y, dead });
  if (!dead) { bolt(w, prey, a, all); return; }
  // the kill is the whole pack's: those near come to feed, and none of it hunts again for a while
  for (const b of groupOf(all, a.animal!.group)) {
    if (dist(a, b) > WOLF.sight || b.animal!.state === "flee") continue;
    b.animal!.prey = prey.id;
    b.animal!.sated = WOLF.fed;
    if (b !== a) set(b, "chase");
  }
}

/** Damage an animal (content/combat.ts). At no health it falls where it stands; true if that killed it. */
export function hurtAnimal(w: World, a: Actor, attack: AttackDef): boolean {
  const A = a.animal!;
  a.hp = Math.max(0, hpOf(w, a) - damageTo(a, attack.damage, attack.type));
  A.hurt = 1.2;
  if (a.hp > 0) return false;
  A.prey = null; A.died = w.time;
  a.moving = false;
  set(a, "dead", WILD.carcassS);
  return true;
}

// ---------------------------------------------------------------- doing
function act(w: World, a: Actor, dt: number, all: readonly Actor[]) {
  const A = a.animal!, deer = A.species !== "wolf";
  switch (A.state) {
    case "flee": {
      const from = A.to ?? a, speed = deer ? (A.t > DEER.stamina || A.hurt > 0 ? DEER.tired : DEER.flee) : WOLF.chase;
      let dx = a.x - from.x || 1, dy = a.y - from.y;
      const d = Math.hypot(dx, dy) || 1, home = dist(a, A.home);
      dx /= d; dy /= d;
      // far from home, it bends back that way, so long as that is not straight at what it runs from
      const hx = (A.home.x - a.x) / (home || 1), hy = (A.home.y - a.y) / (home || 1);
      if (deer && home > WILD.stray && dx * hx + dy * hy > -0.5) { dx += hx * 0.8; dy += hy * 0.8; }
      step(w, a, dx, dy, speed, dt);
      return;
    }
    case "walk": case "shy": {
      const speed = A.state === "shy" ? (deer ? DEER.trot : WOLF.trot) : deer ? DEER.walk : dist(a, A.to ?? a) > 40 ? WOLF.trot : WOLF.walk;
      if (!A.to || go(w, a, A.to, speed, dt) || A.t >= A.dur) set(a, "idle", 0.6);
      return;
    }
    case "sniff":
      if (A.to && dist(a, A.to) > 11 && A.t < A.dur) { go(w, a, A.to, WOLF.walk, dt, 11); return; }
      break;
    case "stalk": case "chase": case "bite": case "eat": {
      const prey = preyOf(all, a);
      if (!prey) return; // (thinkWolf lets it go on its next look)
      const d = dist(a, prey);
      if (A.state === "eat") {
        // round the carcass, a wolf to each side
        const side = groupOf(all, A.group).indexOf(a) * 1.9;
        const at = { x: prey.x + Math.cos(side) * 11, y: prey.y + Math.sin(side) * 8 };
        if (dist(a, at) > 4 && d > 9 && go(w, a, at, WOLF.trot, dt) === false) { A.t = 0; return; }
        face(a, prey);
        if (A.t >= A.dur) drop(a, WOLF.fed);
        return;
      }
      if (A.state === "bite") {
        // a short lunge; the teeth close half way through
        if (A.t - dt < A.dur / 2 && A.t >= A.dur / 2) bite(w, a, prey, all);
        if (d > 8) step(w, a, prey.x - a.x, prey.y - a.y, WOLF.chase, dt);
        if (A.t >= A.dur) { A.again = WOLF.again; set(a, "chase"); }
        return;
      }
      // the first comes straight on; the others swing wide to head it off
      const rank = groupOf(all, A.group).indexOf(a), side = rank <= 0 ? 0 : rank % 2 ? 1 : -1;
      const off = side * Math.min(40, Math.max(0, d - 24) * 0.45), nx = -(prey.y - a.y) / (d || 1), ny = (prey.x - a.x) / (d || 1);
      const speed = A.state === "stalk" ? WOLF.stalk : A.again > 0 ? WOLF.chase * 0.85 : WOLF.chase;
      if (d > 8) step(w, a, prey.x + nx * off - a.x, prey.y + ny * off - a.y, speed, dt);
      else face(a, prey);
      return;
    }
  }
  if (A.t >= A.dur) {
    if (deer) idleDeer(w, a, all);
    else idleWolf(w, a, all);
  }
}

function tickAnimal(w: World, a: Actor, dt: number) {
  const A = a.animal!;
  A.t += dt;
  a.moving = false;
  if (A.state === "gone") return;
  if (A.state === "dead") { if (A.t >= A.dur) set(a, "gone"); return; }
  A.hurt = Math.max(0, A.hurt - dt);
  A.again = Math.max(0, A.again - dt);
  A.sated = Math.max(0, A.sated - dt);
  const all = actorsIn(w, a.area);
  A.look -= dt;
  if (A.look <= 0) {
    A.look = LOOK;
    if (A.species === "sheep") thinkSheep(w, a, all);
    else if (A.species === "deer") thinkDeer(w, a, all);
    else thinkWolf(w, a, all);
  }
  act(w, a, dt, all);
}

/** Another takes a dead one's place, at home, once enough time has passed and nobody is there to see it. */
function comeBack(w: World, a: Actor, pl: Actor) {
  const A = a.animal!;
  if (w.time - (A.died ?? 0) < WILD.returnS || (Math.abs(pl.x - A.home.x) <= 480 && Math.abs(pl.y - A.home.y) <= 320)) return;
  const at = nearestFree(getArea(w, a.area), A.home.x, A.home.y, [], BODY) ?? A.home;
  a.x = at.x; a.y = at.y;
  delete a.hp; delete A.died;
  A.hurt = 0; A.again = 0; A.prey = null;
  set(a, "idle", 2);
}

/** Advance the animals (stepWorld calls this): only those in the player's area and near enough to matter. */
const isAnimal = (a: Actor) => !!a.animal;
export function tickWildlife(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  for (const a of actorsWho(w, isAnimal)) {
    if (a.area !== pl.area) continue;
    if (animalGone(a)) { comeBack(w, a, pl); continue; }
    if (!w.lod) { tickAnimal(w, a, dt); continue; }
    const tier = lodTier(w, a, pl);
    if (tier === "far") { w.lod.counts.far++; continue; }
    const due = lodDue(w, a, tier, dt, true);
    if (due > 0) stepIn(w, due, (s) => tickAnimal(w, a, s));
  }
}

// ---------------------------------------------------------------- what they hear
const CALM: ReadonlySet<AnimalState> = new Set<AnimalState>(["idle", "walk", "graze", "rest", "alert", "sniff", "howl"]);

// A noise of the golem's. Close by, deer and sheep run from it, and theirs with them; further off everything with
// nothing better to do stops and looks that way.
registerListener((w, area, at, loud) => {
  const all = actorsIn(w, area);
  for (const a of all) {
    if (!a.animal || a.area !== area || !CALM.has(a.animal.state)) continue;
    const A = a.animal, d = dist(a, at) / loud;
    if (d > 1) continue;
    if (d <= WILD.startle && A.species === "deer") bolt(w, a, at, all);
    else if (d <= WILD.startle && A.species === "sheep") set(a, "flee", SHEEP.startled, { ...at });
    else { set(a, "alert", between(1.4, 3, roll(w, a, 8)), { ...at }); face(a, at); }
  }
});

/** The living animals a blow of `radius` landing at (x, y) reaches. */
export const wildReach = (w: World, area: string, x: number, y: number, radius: number): Actor[] =>
  actorsIn(w, area).filter((a) => animalAlive(a) && a.area === area && Math.hypot(a.x - x, a.y - 5 - y) <= radius + WILD.radius);

/** A slam from `by`. A struck deer bolts with its herd; a struck wolf runs, and its pack breaks off with it. */
export function strikeAnimal(w: World, by: Actor, a: Actor) {
  const A = a.animal!;
  const dead = hurtAnimal(w, a, golemBlow(by));
  emit(w, { t: "animalHit", actor: by.id, animal: a.id, x: a.x, y: a.y, dead });
  const all = actorsIn(w, a.area), from = { x: by.x, y: by.y };
  if (A.species === "sheep") {
    for (const mate of groupOf(all, A.group)) set(mate, "flee", SHEEP.hit, from);
    return;
  }
  if (A.species === "deer") {
    if (!dead) bolt(w, a, from, all);
    else { const mate = nearest(a, groupOf(all, A.group)); if (mate && dist(a, mate) <= DEER.alarm) bolt(w, mate, from, all); }
    return;
  }
  for (const b of groupOf(all, A.group)) {
    if (dist(a, b) > WOLF.sight) continue;
    b.animal!.prey = null;
    b.animal!.sated = Math.max(b.animal!.sated, WOLF.spent);
    set(b, "flee", WOLF.scared, { ...from });
  }
}
