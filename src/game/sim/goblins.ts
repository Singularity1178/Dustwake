// Goblins with the golem in view (sim). No DOM, no Math.random. The rest of the time they are townsfolk of another sort:
// sim/folk.ts gives them their day out of content/goblins.ts, and this has nothing to do.
//
// One that is hostile (sim/tribes.ts: stanceOf) and sees, hears or is told of the golem has a `raid` (Life.raid, saved): its
// routine waits until that is over, and `calm` gives it back.
//
//   wake     roused by a yell or a noise: up and out of the bedding, which takes a moment
//   chase    after the golem. Those with clubs crowd in a few at a time, and the rest circle and wait their turn;
//            those with slings keep off and throw. Raising the arm is the warning: step out of the way of it
//   search   lost it, or only heard something: over to the place, and `look` about
//   home     given it up (too far from the camp, or nothing found)
//   scared   those who do not fight: away from the golem, then `lie` low until it has gone quiet
//   rout     they have had enough. They run, and they do not come back
//
// The first to see it yells, and everyone in earshot comes: a camp is met one at a time only by whoever is not noticed.
// A camp whose people are all dead or gone is cleared (sim/tribes.ts: campCleared), and nobody makes them again.
import { ATTACKS } from "../content/combat";
import { hash01 } from "../content/daycycle";
import { GOBLIN, GOBLIN_CRIES, GOBLIN_FIGHTS, type GoblinCry, type GoblinFight } from "../content/goblins";
import type { SightDef } from "../content/reactions";
import { WILD_SITES, siteCentre, siteCrew, wildSite } from "../content/wildSites";
import type { Facing } from "../golem";
import type { Area, PropInst } from "../world/area";
import { emit, getArea, player, type Actor, type World } from "../world/world";
import { actorsIn, actorsWho, presenceChanged } from "../world/presence";
import { zoneById, zoneGap } from "../world/zones";
import { damageGolem, golemDead } from "./combat";
import { breakOff, calm, faceTo } from "./folk";
import { lodDue, lodTier, stepIn } from "./lod";
import { navGrid, pursuitStep, sweptFree, type Detour } from "./navigation";
import { groundSpeed } from "./terrain";
import { registerListener } from "./reactors";
import { clearLine, clearReach, inSight } from "./senses";
import { breach, type Breaker } from "./breach";
import { FIST_PER_PICK } from "../content/houseWalls";
import { campCleared, fledFlag, isHostile, isTribal } from "./tribes";

type Point = { x: number; y: number };
export type RaidPhase = "wake" | "chase" | "search" | "look" | "home" | "scared" | "lie" | "rout";
/** A stone on its way: from, to, and how far along (seconds). */
export interface Stone { x0: number; y0: number; x1: number; y1: number; t: number; dur: number }
export interface Raid {
  phase: RaidPhase;
  /** Seconds in this phase, and how long it lasts (0: until something ends it). */
  t: number; dur: number;
  /** Where it is making for (search, scared, rout). */
  to: Point | null;
  /** Where the golem was last seen, or said to be; and for how long it has been out of sight (s). */
  seen: Point; lost: number;
  /** Seconds until it looks round again. */
  look: number;
  /** Seconds into a blow (-1: none), whether it has landed, and the wait before the next. */
  swing: number; struck: boolean; cool: number;
  /** One of those crowding in; the others go round (`turn`: which way). */
  press: boolean; turn: 1 | -1;
  /** Seconds left of being knocked silly. */
  hurt: number;
  stone?: Stone | null;
  /** How many ways out it has tried and found shut (rout). */
  tries?: number;
  /** The way round something it is in the middle of (sim/navigation.ts: pursuitStep). */
  detour?: Detour;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const between = ([lo, hi]: readonly number[], r: number) => lo + (hi - lo) * r;
/** A roll of its own, different every time it is asked at another moment. */
const roll = (w: World, a: Actor, salt: number) => hash01(`${w.seed}:${a.id}:${Math.floor(w.time * 20)}`, salt);
const fightOf = (a: Actor): GoblinFight => GOBLIN_FIGHTS[a.person!.archetype] ?? GOBLIN_FIGHTS.goblin_gatherer;
const TURNS: Facing[] = ["right", "down", "left", "up"];

// ---------------------------------------------------------------- what they shout
const cried = new WeakMap<World, number>();
/** One voice at a time: a camp all shouting at once is only noise. */
function cry(w: World, a: Actor, what: GoblinCry, gap = 1.6) {
  if (w.time - (cried.get(w) ?? -99) < gap) return;
  cried.set(w, w.time);
  const lines = GOBLIN_CRIES[what];
  emit(w, { t: "folkSay", folk: a.id, line: lines[Math.floor(roll(w, a, 5) * lines.length)], urgent: true });
}

// ---------------------------------------------------------------- from one thing to the next
function begin(w: World, a: Actor, phase: RaidPhase, seen: Point, o: { dur?: number; to?: Point | null } = {}): Raid {
  const L = a.life!, was = L.raid, asleep = L.pose === "lie";
  if (!was) {
    breakOff(w, a);
    // (still in the bedding until it is properly awake)
    if (phase === "wake" && asleep) L.pose = "lie";
  }
  const R: Raid = {
    look: roll(w, a, 1) * GOBLIN.look, swing: -1, struck: false, cool: 0.3 + roll(w, a, 2) * 0.7, press: false, turn: roll(w, a, 3) < 0.5 ? 1 : -1, hurt: 0,
    ...was, phase, t: 0, dur: o.dur ?? 0, to: o.to ? { x: o.to.x, y: o.to.y } : null, seen: { x: seen.x, y: seen.y }, lost: 0, detour: undefined,
  };
  if (phase !== "wake") { L.pose = "stand"; R.swing = -1; }
  delete a.breach;
  L.raid = R;
  return R;
}
/** Over: back to its day (sim/folk.ts picks it up from where it stands). */
function stop(a: Actor) { a.life!.raid = null; calm(a); }

/** It has seen the golem, or been told of it, and is up: those who fight go for it, those who do not get out of the way. */
const take = (w: World, a: Actor, at: Point) => begin(w, a, fightOf(a).how === "none" ? "scared" : "chase", at);

/** Everyone of its camp in earshot of `a` is told where the golem is. */
function yell(w: World, a: Actor, at: Point) {
  cry(w, a, "spot");
  for (const b of actorsIn(w, a.area)) {
    if (b === a || b.area !== a.area || !isTribal(b) || b.person!.tribe !== a.person!.tribe || !isHostile(w, b) || dist(a, b) > GOBLIN.yell) continue;
    const R = b.life!.raid;
    if (!R) begin(w, b, "wake", at, { dur: b.life!.pose === "lie" ? between(GOBLIN.rise, roll(w, b, 4)) : 0.15 + roll(w, b, 4) * 0.5 });
    else if (R.phase === "search" || R.phase === "look" || R.phase === "home") take(w, b, at);
  }
}
/** `a` sees it for itself. */
function spot(w: World, a: Actor) {
  const pl = player(w), first = !actorsIn(w, a.area).some((b) => b !== a && b.life?.raid?.phase === "chase" && b.person!.tribe === a.person!.tribe);
  take(w, a, pl);
  if (first) yell(w, a, pl); else if (fightOf(a).how === "none") cry(w, a, "scared");
}

// ---------------------------------------------------------------- seeing and hearing
/** By day the sun is in their eyes, unless looking out is what they are there to do. */
function eyes(w: World, a: Actor): SightDef {
  const h = (w.day - Math.floor(w.day)) * 24, glare = h > 7 && h < 17 && a.life!.act !== "post" ? 0.72 : 1;
  return { ...GOBLIN.sight, range: GOBLIN.sight.range * glare };
}
/** How far the golem is from ground they call theirs (px; 0: on it). */
function trespass(w: World, a: Actor, p: Point): number {
  const z = zoneById(getArea(w, a.area), a.person!.zone);
  if (!z) return 0;
  const g = zoneGap(z, p.x, p.y);
  return Math.hypot(g.dx, g.dy);
}
function sees(w: World, a: Actor, area: Area, pl: Actor): boolean {
  return a.life!.pose !== "lie" && inSight(area, a, a.life!.head ?? a.facing, eyes(w, a), pl.x, pl.y);
}
/** Is it any business of theirs, where it is? */
const minds = (w: World, a: Actor, pl: Actor) => trespass(w, a, pl) <= GOBLIN.mind || dist(a, pl) <= 48;

/** Something was heard at `at`, `loud` px off: they come and look, and sleepers wake (less easily). */
function hear(w: World, area: Area, at: Point, loud: number) {
  for (const a of actorsIn(w, area.id)) {
    if (a.area !== area.id || !a.life || !isTribal(a) || !isHostile(w, a) || golemDead(player(w))) continue;
    const L = a.life, asleep = L.pose === "lie", reach = loud * GOBLIN.hearing * (asleep ? 0.6 : 1) * (clearLine(area, a.x, a.y, at.x, at.y) ? 1 : 0.6);
    if (dist(a, at) > reach || trespass(w, a, at) > GOBLIN.mind) continue;
    if (!L.raid) { cry(w, a, "noise", 3); begin(w, a, "wake", at, { dur: asleep ? between(GOBLIN.rise, roll(w, a, 4)) * 1.3 : 0.4 + roll(w, a, 4) * 0.6, to: at }); }
    else if (L.raid.phase === "search" || L.raid.phase === "look") begin(w, a, "search", at, { to: at });
  }
}
registerListener((w, area, at, loud) => hear(w, getArea(w, area), at, loud));

// ---------------------------------------------------------------- bones on a string
const strung = new WeakMap<Area, { rev: number; list: PropInst[] }>();
const shaken = new WeakMap<World, Map<string, number>>();
/** The alarms strung across the ways into a camp: walked through, they clatter. */
function tickRattles(w: World, area: Area, pl: Actor) {
  if (!pl.moving) return;
  let c = strung.get(area);
  if (!c || c.rev !== area.layoutRevision) strung.set(area, (c = { rev: area.layoutRevision, list: area.props.filter((p) => p.kind === "goblin_rattle") }));
  const { rx, ry, loud, rest } = GOBLIN.rattle;
  for (const p of c.list) {
    if (Math.abs(pl.x - p.x) > rx || Math.abs(pl.y - p.y) > ry || p.taken) continue;
    let m = shaken.get(w);
    if (!m) shaken.set(w, (m = new Map()));
    if (w.time - (m.get(p.id) ?? -99) < rest) { m.set(p.id, w.time); continue; }
    m.set(p.id, w.time);
    emit(w, { t: "rattle", prop: p.id, x: p.x, y: p.y });
    hear(w, area, p, loud);
  }
}

// ---------------------------------------------------------------- moving
/** One step of `len` px towards `to`, its eyes on `look` if there is something to watch. False: it could not. */
function step(w: World, a: Actor, to: Point, speed: number, dt: number, look?: Point): boolean {
  const next = pursuitStep(w, a, to, speed * groundSpeed(getArea(w, a.area), a.x, a.y) * dt);
  if (!next) return false;
  const dx = next.x - a.x, dy = next.y - a.y, d = Math.hypot(dx, dy);
  if (d < 1e-4) return false;
  a.vx = dx / dt; a.vy = dy / dt; a.x = next.x; a.y = next.y; a.moving = true;
  a.life!.phase += d * 0.26;
  face(a, look ?? { x: a.x + dx, y: a.y + dy });
  return true;
}
/** Turn to look at `p` (not back and forth, near a diagonal). */
function face(a: Actor, p: Point) {
  const dx = p.x - a.x, dy = p.y - a.y, f = faceTo(dx, dy);
  const across = a.facing === "left" || a.facing === "right", close = Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.25 * Math.max(Math.abs(dx), Math.abs(dy));
  const still = a.facing === "right" ? dx > 0 : a.facing === "left" ? dx < 0 : a.facing === "down" ? dy > 0 : dy < 0;
  if (still && close && across !== (f === "left" || f === "right")) return;
  a.facing = f;
}
/** Away from the golem, by whichever way is open. False: cornered. */
function runFrom(w: World, a: Actor, R: Raid, pl: Point, speed: number, dt: number): boolean {
  if (R.to && dist(a, R.to) > 6 && Math.floor(R.t) === Math.floor(R.t - dt) && step(w, a, R.to, speed, dt)) return true;
  const free = navGrid(getArea(w, a.area), a).free, away = Math.atan2(a.y - pl.y, a.x - pl.x);
  R.to = null;
  for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.1, -2.1]) for (const far of [96, 40]) {
    const an = away + off * R.turn, to = { x: a.x + Math.cos(an) * far, y: a.y + Math.sin(an) * far };
    if (!sweptFree(a, to, free)) continue;
    R.to = to;
    return step(w, a, to, speed, dt);
  }
  return false;
}

/** Where one that has had enough makes for: open ground well out of sight, as nearly away from the golem as there is. */
function boltHole(w: World, a: Actor, R: Raid, pl: Point): Point | null {
  const free = navGrid(getArea(w, a.area), a).free, away = Math.atan2(a.y - pl.y, a.x - pl.x), to: Point[] = [];
  for (let i = 0; i < 12; i++) for (const far of GOBLIN.bolt) {
    const an = away + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * R.turn * (Math.PI / 6), p = { x: a.x + Math.cos(an) * far, y: a.y + Math.sin(an) * far };
    if (free(p.x, p.y)) to.push(p);
  }
  return to.length ? to[(R.tries ?? 0) % to.length] : null;
}

// ---------------------------------------------------------------- the fight
function startSwing(w: World, a: Actor, R: Raid) {
  R.swing = 0; R.struck = false;
  if (fightOf(a).how === "club") emit(w, { t: "guardSwing", folk: a.id });
}
function tickSwing(w: World, a: Actor, R: Raid, pl: Actor, dt: number) {
  const f = fightOf(a), area = getArea(w, a.area);
  // (it can turn after whoever it is swinging at until the arm comes down)
  if (!R.struck) face(a, pl);
  R.swing += dt;
  if (!R.struck && R.swing >= f.windup) {
    R.struck = true;
    const d = dist(a, pl);
    if (f.how === "sling") {
      // where the golem is now: one that keeps moving is not there when it arrives
      const wide = Math.max(0, d - 60) * 0.12, x1 = pl.x + (roll(w, a, 6) - 0.5) * wide * 2, y1 = pl.y + (roll(w, a, 7) - 0.5) * wide;
      R.stone = { x0: a.x, y0: a.y, x1, y1, t: 0, dur: Math.max(0.12, Math.hypot(x1 - a.x, y1 - a.y) / GOBLIN.stone.speed) };
      emit(w, { t: "stoneThrown", folk: a.id, x: a.x, y: a.y });
    } else if (d <= f.reach && clearReach(area, a.x, a.y, pl.x, pl.y)) {
      const blow = a.person!.archetype === "goblin_boss" ? ATTACKS.goblinGreatClub : ATTACKS.goblinClub;
      damageGolem(w, blow.damage, a, blow.type);
    }
  }
  if (R.swing >= f.swing) { R.swing = -1; R.cool = f.cooldown * (0.85 + roll(w, a, 8) * 0.4); }
}
/** A stone in the air comes down whatever has become of whoever threw it. */
function tickStone(w: World, R: Raid, pl: Actor, dt: number) {
  const s = R.stone;
  if (!s) return;
  s.t += dt;
  if (s.t < s.dur) return;
  R.stone = null;
  const hit = !golemDead(pl) && Math.abs(pl.x - s.x1) <= 8 && Math.abs(pl.y - s.y1) <= 7;
  emit(w, { t: "stoneLanded", x: s.x1, y: s.y1, hit });
  if (hit) damageGolem(w, ATTACKS.goblinStone.damage, { x: s.x0, y: s.y0 }, ATTACKS.goblinStone.type);
}

/** Round the golem at a respectful distance, waiting for an opening. */
function circle(w: World, a: Actor, R: Raid, pl: Actor, pace: number, dt: number) {
  const r = between(GOBLIN.ring, hash01(a.id, 31)), an = Math.atan2(a.y - pl.y, a.x - pl.x), d = dist(a, pl);
  const near = Math.abs(d - r) < 10, on = an + (near ? R.turn * GOBLIN.circle : R.turn * 0.15);
  const to = { x: pl.x + Math.cos(on) * r, y: pl.y + Math.sin(on) * r };
  if (!step(w, a, to, near ? pace * 0.5 : pace * 0.9, dt, pl)) { R.turn = R.turn === 1 ? -1 : 1; face(a, pl); }
}

function chase(w: World, a: Actor, R: Raid, pl: Actor, dt: number) {
  const f = fightOf(a), area = getArea(w, a.area), d = dist(a, pl);
  if (f.how === "club" && (R.swing < 0 || a.breach?.at)) {
    const hands: Breaker = {
      pace: f.pace, work: a.person!.archetype === "goblin_boss" ? FIST_PER_PICK : 1, windup: f.windup, swing: f.swing, cooldown: f.cooldown,
      walk: (to) => (dist(a, to) < 3 ? "arrived" : step(w, a, to, f.pace, dt) ? "moving" : "stuck"),
      face: (at) => face(a, at), show: (t) => { R.swing = t; if (t === 0) emit(w, { t: "guardSwing", folk: a.id }); },
    };
    if (breach(w, a, R.lost > 0 ? R.seen : pl, hands, dt)) return;
  }
  if (R.swing >= 0) { tickSwing(w, a, R, pl, dt); return; }
  R.cool = Math.max(0, R.cool - dt);
  if (trespass(w, a, a) > GOBLIN.leash) { cry(w, a, "off"); begin(w, a, "home", R.seen); return; }
  if (R.lost > 0) {
    // round the corner after it, to where it was last seen
    if (R.lost > GOBLIN.grip || dist(a, R.seen) < 8 || !step(w, a, R.seen, f.pace, dt)) {
      if (R.lost > GOBLIN.grip * 0.4) { cry(w, a, "lost", 4); begin(w, a, "search", R.seen, { to: R.seen, dur: 6 }); }
    }
    return;
  }
  const line = clearReach(area, a.x, a.y, pl.x, pl.y);
  if (f.how === "sling") {
    const [least, most] = GOBLIN.range;
    if (d < least && step(w, a, { x: a.x + ((a.x - pl.x) / (d || 1)) * 30, y: a.y + ((a.y - pl.y) / (d || 1)) * 30 }, f.pace * 0.9, dt, d < least * 0.6 ? undefined : pl)) return;
    if (d > most || !line) { if (!step(w, a, pl, f.pace, dt)) face(a, pl); return; }
    face(a, pl);
    if (R.cool <= 0) startSwing(w, a, R); else if (d >= least && (R.t + hash01(a.id, 32) * 4) % 5 < 1.4) circleOff(w, a, R, pl, f.pace * 0.5, dt);
    return;
  }
  // in and out: a blow, back out of reach of those fists, and in again
  if (!R.press || R.cool > f.cooldown * 0.45) { circle(w, a, R, pl, f.pace, dt); return; }
  if (d <= f.start && line) { face(a, pl); if (R.cool <= 0) startSwing(w, a, R); return; }
  if (!step(w, a, pl, f.pace, dt)) face(a, pl);
}
/** A few steps to one side, so that a slinger is not a post. */
function circleOff(w: World, a: Actor, R: Raid, pl: Actor, pace: number, dt: number) {
  const an = Math.atan2(a.y - pl.y, a.x - pl.x) + R.turn * 0.4, d = dist(a, pl);
  if (!step(w, a, { x: pl.x + Math.cos(an) * d, y: pl.y + Math.sin(an) * d }, pace, dt, pl)) R.turn = R.turn === 1 ? -1 : 1;
}

/** Who crowds in: the nearest few with clubs of each tribe, and whoever is in the middle of it already. */
function takeTurns(goblins: readonly Actor[], pl: Actor) {
  const of = new Map<string, Actor[]>();
  for (const a of goblins) {
    const R = a.life!.raid;
    if (!R || R.phase !== "chase" || fightOf(a).how !== "club") continue;
    const list = of.get(a.person!.zone!);
    if (list) list.push(a); else of.set(a.person!.zone!, [a]);
  }
  for (const [site, list] of of) {
    const s = wildSite(site), n = s && siteCrew(s) >= GOBLIN.many ? GOBLIN.pressMany : GOBLIN.press;
    const at = (a: Actor) => dist(a, pl) - (a.life!.raid!.swing >= 0 ? 1000 : a.life!.raid!.press ? 10 : 0) + (a.life!.raid!.cool > 0.6 ? 26 : 0);
    [...list].sort((a, b) => at(a) - at(b) || (a.id < b.id ? -1 : 1)).forEach((a, i) => { a.life!.raid!.press = i < n; });
  }
}

/** Struck by the golem (sim/strike.ts), and not dead of it. */
export function struckGoblin(w: World, a: Actor, by: Actor) {
  if (!isHostile(w, a)) return;
  const L = a.life!, was = L.raid;
  if (!was || was.phase === "wake" || was.phase === "search" || was.phase === "look" || was.phase === "home") { take(w, a, by); yell(w, a, by); }
  const R = L.raid!, d = dist(a, by) || 1, boss = a.person!.archetype === "goblin_boss";
  // (the boss does not drop a blow it has begun for a mere punch)
  if (boss && R.swing >= 0) return;
  R.hurt = GOBLIN.stagger; R.swing = -1; R.cool = Math.max(R.cool, 0.35);
  const to = { x: a.x + ((a.x - by.x) / d) * GOBLIN.knock, y: a.y + ((a.y - by.y) / d) * GOBLIN.knock };
  if (sweptFree(a, to, navGrid(getArea(w, a.area), a).free)) { a.x = to.x; a.y = to.y; }
}

// ---------------------------------------------------------------- one of them, one step
function tickRaid(w: World, a: Actor, dt: number) {
  const L = a.life!, R = L.raid!, pl = player(w), area = getArea(w, a.area), f = fightOf(a), d = dist(a, pl);
  a.moving = false; a.vx = 0; a.vy = 0; L.head = null;
  R.t += dt;
  tickStone(w, R, pl, dt);
  if (R.hurt > 0) { R.hurt = Math.max(0, R.hurt - dt); return; }
  // there is nothing left to be after
  if (golemDead(pl) && R.phase !== "home" && R.phase !== "rout") { begin(w, a, "home", R.seen); return; }
  R.look -= dt;
  if (R.look <= 0) {
    R.look += GOBLIN.look;
    if (R.look < 0) R.look = GOBLIN.look;
    if (R.phase === "chase") {
      // (once it has it, it does not need to be looking that way)
      if (d <= GOBLIN.sight.range * 1.35 && clearLine(area, a.x, a.y, pl.x, pl.y)) { R.seen = { x: pl.x, y: pl.y }; R.lost = 0; } else R.lost += GOBLIN.look;
    } else if (R.phase === "search" || R.phase === "look" || (R.phase === "home" && !golemDead(pl) && trespass(w, a, a) < GOBLIN.leash * 0.6)) {
      if (minds(w, a, pl) && !golemDead(pl) && sees(w, a, area, pl)) { spot(w, a); return; }
    }
  }
  switch (R.phase) {
    case "wake":
      if (R.t < R.dur) { if (R.t > R.dur * 0.6) { L.pose = "stand"; face(a, R.seen); } return; }
      if (R.to) { begin(w, a, f.how === "none" ? "look" : "search", R.seen, { to: R.to, dur: f.how === "none" ? GOBLIN.searchS : 0 }); return; }
      take(w, a, R.seen);
      return;
    case "chase": chase(w, a, R, pl, dt); return;
    case "search":
      if (!R.to || dist(a, R.to) < 10 || (R.dur && R.t > R.dur) || R.t > 25 || trespass(w, a, a) > GOBLIN.leash || !step(w, a, R.to, f.pace * 0.7, dt)) begin(w, a, "look", R.seen, { dur: GOBLIN.searchS * (0.8 + roll(w, a, 9) * 0.5) });
      return;
    case "look":
      if (Math.floor(R.t / 0.8) !== Math.floor((R.t - dt) / 0.8)) a.facing = TURNS[(TURNS.indexOf(a.facing) + (R.turn > 0 ? 1 : 3)) % 4];
      if (R.t >= R.dur) begin(w, a, "home", R.seen);
      return;
    case "home": {
      const s = wildSite(a.person!.zone);
      if (!s || trespass(w, a, a) <= 0 || R.t > 90 || !step(w, a, siteCentre(s), Math.min(f.pace, 40), dt)) stop(a);
      return;
    }
    case "scared":
      if (d > GOBLIN.clear || (R.t > 2.5 && d > 90 && !clearLine(area, a.x, a.y, pl.x, pl.y))) { begin(w, a, "lie", R.seen, { dur: GOBLIN.lie * (0.7 + roll(w, a, 10) * 0.6) }); return; }
      if (!runFrom(w, a, R, pl, f.pace, dt)) { cry(w, a, "scared"); begin(w, a, "lie", R.seen, { dur: 1.6 }); }
      return;
    case "lie":
      face(a, pl);
      if (R.t < R.dur) { if (R.t > 1.2 && d < 64 && clearLine(area, a.x, a.y, pl.x, pl.y)) begin(w, a, "scared", pl); return; }
      if (d < GOBLIN.clear * 0.8 && clearLine(area, a.x, a.y, pl.x, pl.y)) begin(w, a, "scared", pl); else begin(w, a, "home", R.seen);
      return;
    case "rout":
      if (!R.to || dist(a, R.to) < 12) R.to = boltHole(w, a, R, pl);
      if (!R.to || !step(w, a, R.to, f.pace * 1.12, dt)) { R.tries = (R.tries ?? 0) + 1; R.to = null; }
      return;
  }
}

// ---------------------------------------------------------------- when they have had enough
/** Do those left of a camp still have the stomach for it? */
export function broken(w: World, site: string): boolean {
  const s = wildSite(site);
  if (!s) return false;
  let of = 0, left = 0, boss = false;
  const here = actorsIn(w, player(w).area).filter((a) => a.person?.zone === site && isTribal(a));
  for (const [arch, n] of Object.entries(s.crew)) if (GOBLIN_FIGHTS[arch].how !== "none") of += n;
  for (const a of here) if (fightOf(a).how !== "none") { left++; if (a.person!.archetype === "goblin_boss") boss = true; }
  return left / of <= (boss ? GOBLIN.broken : GOBLIN.leaderless);
}
/** Gone for good, and not to be seen going: out of the world. */
function depart(w: World, a: Actor) {
  w.flags.add(fledFlag(a.id));
  w.actors = w.actors.filter((o) => o !== a);
  presenceChanged();
}
/** Far enough off, and nobody looking. */
function away(a: Actor, pl: Actor): boolean {
  const dx = Math.abs(a.x - pl.x), dy = Math.abs(a.y - pl.y), out = dx > 336 || dy > 200;
  return out && (Math.hypot(dx, dy) > GOBLIN.gone || a.life!.raid!.t > GOBLIN.goneS);
}

export const clearedFlag = (site: string) => `${site}.cleared`;

/** Advance the goblins (stepWorld calls this after tickFolk, which has everything else about them). */
const isGoblin = (a: Actor) => isTribal(a) && !!a.life;
export function tickGoblins(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  const all = actorsWho(w, isGoblin);
  // the last of a camp is dead or gone: it is said once
  for (const s of WILD_SITES) {
    if (w.flags.has(clearedFlag(s.id)) || all.some((a) => a.person!.zone === s.id) || !campCleared(w, s.id)) continue;
    w.flags.add(clearedFlag(s.id));
    emit(w, { t: "campCleared", actor: pl.id, site: s.id, ...siteCentre(s) });
  }
  if (!all.length) return;
  const area = w.areas.get(pl.area), here: Actor[] = [];
  for (const a of all) {
    const R = a.life!.raid;
    if (a.area === pl.area && (!w.lod || lodTier(w, a, pl) !== "far")) { if (isHostile(w, a)) { here.push(a); continue; } if (R) stop(a); continue; }
    // nobody is near: whatever it was about is over
    if (!R) continue;
    if (R.phase === "rout") depart(w, a); else stop(a);
  }
  if (!here.length || !area) return;
  tickRattles(w, area, pl);
  // somebody has just seen too many of the others go down
  for (const site of new Set(here.map((a) => a.person!.zone!))) {
    const ours = here.filter((a) => a.person!.zone === site);
    if (!ours.some((a) => a.life!.raid) || ours.every((a) => a.life!.raid?.phase === "rout") || !broken(w, site)) continue;
    for (const a of ours) if (a.life!.raid?.phase !== "rout") { begin(w, a, "rout", pl); cry(w, a, "broken", 0.7); }
  }
  takeTurns(here, pl);
  for (const a of here) {
    const L = a.life!, t = w.time + hash01(a.id, 33) * GOBLIN.look;
    if (!L.raid) {
      // about its own business, and looking up now and then
      if (golemDead(pl) || L.state === "indoors" || a.task || Math.floor(t / GOBLIN.look) === Math.floor((t - dt) / GOBLIN.look)) continue;
      if (minds(w, a, pl) && sees(w, a, area, pl)) spot(w, a);
      continue;
    }
    if (L.raid.phase === "rout" && away(a, pl)) { depart(w, a); continue; }
    const due = w.lod ? lodDue(w, a, lodTier(w, a, pl), dt, true) : dt;
    if (due > 0) stepIn(w, due, (s) => { if (L.raid) tickRaid(w, a, s); });
  }
}
