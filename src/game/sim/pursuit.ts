// What a hostile guard knows of where the golem is, and what they do about it (sim). No DOM, no Math.random.
// Saved with the guard (Life.fight), so it is plain data. sim/folk.ts: tickFight does the walking and the thrusting.
//
// A guard never reads the golem's position unless they can see it. Otherwise they work from a LEAD: where they last
// saw it, where a comrade's shout puts it, what somebody in the street tells them, or the spot somebody reported. With
// it out of sight they
//   1. go     run to the lead. For a moment after it slips out of sight they take it to be still going the way it was,
//             so they run on round the corner and not merely to it;
//   2. there  pull up and look both ways;
//   3. ask    put the question to anyone near who might have seen it (sim/asking.ts), and run on what they say;
//   4. follow run on the way it was heading when last seen (only if anyone saw which way);
//   5. search check places round about, the ones out of view first and the nearest doors among them (a shop's they look
//             behind, a house's they knock at), sharing them out with whoever else has lost it there (sim/search.ts);
// and after that they have lost it.
//
// ROOMS (world/rooms.ts). A house's floor is part of the same map as the street, so a hunter who can see it simply follows:
// what is below about doors is for when they cannot, and know only which one it went in at.
//
// DOORS (sim/doors.ts). One who sees it go through a door goes through after it, in or out. Two go in; the next to
// arrive keeps the door ("hold"). A search looks behind the nearest doors and asks the keeper. Nobody gives up in
// somebody else's shop: they go back out first.
//
// PACE (huntPace). They run on the last word they had of it, ease to a jog as it goes stale, and settle to a brisk walk
// as a search drags on. Nobody drops from a sprint to a stroll.
import { PURSUIT } from "../content/combat";
import { REACT, SOUNDS } from "../content/reactions";
import type { Facing } from "../golem";
import { emit, getArea, player, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import type { Area } from "../world/area";
import { roomAt } from "../world/houses";
import { roomOf, sameRoom } from "../world/rooms";
import { askAt, askSomeone, tickQuestion, type Question } from "./asking";
import { nearestFree } from "./collision";
import { doorInto, doorstep, farSide, goThrough, isRoom, wayById, wayOpen, wayOut, type Way } from "./doors";
import { natureOf, sayFor } from "./reactions";
import type { Lead } from "./reactors";
import { enlist, inRoomOf, nextSpot, teamNear, type Spot, type Team } from "./search";
import { clearLine, hiddenAt, inSight } from "./senses";

type Point = { x: number; y: number };
export type Went = "arrived" | "moving" | "stuck";
export type Phase = "go" | "there" | "ask" | "follow" | "search" | "hold";

export interface Hunt {
  /** The lead, the way the golem was going (0, 0: nobody saw) and how fast. */
  at: Point; dx: number; dy: number; v: number;
  /** Seconds since they last had eyes on it (PURSUIT.cold: they never have). */
  unseen: number;
  /** Seconds since the last word of it from anyone, their own eyes included: what they run on. */
  news: number;
  phase: Phase;
  /** Where they are making for, the lead it was worked out from, and the seconds spent on it. */
  to: Point | null; aim: Point | null; t: number;
  /** The door (a way out of the room they are in: sim/doors.ts) they mean to go through. */
  door: string | null;
  /** Keeping a door while others are in there: which. */
  hold: string | null;
  /** Given up, and only on the way out of the room they are in. */
  quit: boolean;
  /** Doors of the street they have already been behind. */
  checked: string[];
  /** Who they are putting the question to, everyone they have asked since they lost it, and how many when they came into this room. */
  ask: Question | null; asked: string[]; mark: number;
  /** Searching: who with, the spot of theirs being checked, and seconds spent in all. */
  team: Team | null; spot: Spot | null; spent: number;
  /** Looking about: seconds left of how many, and which ways in turn. */
  looking: number; lookFor: number; looks: Facing[];
  /** Their place in a party sent together, so that they spread out. */
  slot: number; party: number;
  /** How fast they are going now (px/s). */
  pace: number;
  /** How bad a thing it did (sim/memory.ts: gravityOf): how long and how far they keep after it. */
  level: number;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const share = (x: number) => Math.min(1, Math.max(0, x));

/** `seen`: they saw it for themselves just now (else they were told). `pace`: what they set off at. */
export function newHunt(lead: Lead, seen: boolean, pace = 0): Hunt {
  return {
    at: { x: lead.x, y: lead.y }, dx: lead.dx ?? 0, dy: lead.dy ?? 0, v: lead.v ?? 0, unseen: seen ? 0 : PURSUIT.cold, news: 0,
    phase: "go", to: null, aim: null, t: 0, door: lead.door ?? null, hold: null, quit: false, checked: [], ask: null, asked: [], mark: 0,
    team: null, spot: null, spent: 0, looking: 0, lookFor: 0, looks: [], slot: lead.slot ?? 0, party: Math.max(1, lead.party ?? 1), pace,
    level: lead.level ?? 1,
  };
}

/** A fresh lead: drop whatever they were checking and make for it. */
function redirect(H: Hunt, at: Point, dx: number, dy: number, v = 0, door: string | null = null) {
  H.at = { x: at.x, y: at.y }; H.dx = dx; H.dy = dy; H.v = v; H.door = door;
  H.phase = "go"; H.to = null; H.aim = null; H.t = 0; H.hold = null; H.quit = false; H.checked = [];
  H.ask = null; H.team = null; H.spot = null; H.looking = 0; H.spent = 0;
}

/** Somebody has told them where it went. */
export function informed(H: Hunt, lead: Lead) {
  redirect(H, lead, lead.dx ?? 0, lead.dy ?? 0, lead.v ?? 0, lead.door ?? null);
  H.news = 0;
  H.level = Math.max(H.level, lead.level ?? 0);
}

/** How fast one of them goes, between their run and their walk: on what they last heard of it, and how long they have searched. */
export function huntPace(H: Hunt, run: number, walk: number): number {
  if (H.unseen === 0) return run;
  const jog = walk + (run - walk) * PURSUIT.jog, plod = Math.min(jog, walk * PURSUIT.plod);
  if (H.quit) return plod;
  if (H.phase === "search" && !H.door) return jog + (plod - jog) * share(H.spent / PURSUIT.tire);
  return run + (jog - run) * share((H.news - PURSUIT.run) / PURSUIT.ease);
}

/**
 * One look for the golem. While they have hold of it their eyes follow it anywhere in range and in the open; once it
 * is lost they must catch it in their view again. "again": found after losing it.
 */
export function watchFor(w: World, a: Actor, H: Hunt, dt: number): "no" | "yes" | "again" {
  const pl = player(w), area = getArea(w, a.area), sight = natureOf(a)!.sight;
  H.news += dt;
  const seen = pl.area === a.area && (H.unseen <= PURSUIT.grip
    ? dist(pl, a) <= sight.range && clearLine(area, a.x, a.y, pl.x, pl.y)
    : inSight(area, a, a.life!.head ?? a.facing, sight, pl.x, pl.y));
  if (!seen) {
    H.unseen += dt;
    if (H.unseen <= PURSUIT.carry && H.phase === "go" && !H.door) carryOn(area, H, dt);
    return "no";
  }
  // (one keeping a door can see in at it, and goes on keeping it)
  if (H.phase === "hold" && !sameRoom(w, a, pl)) { H.at = { x: pl.x, y: pl.y }; H.unseen = 0; H.news = 0; return "yes"; }
  const again = H.unseen > PURSUIT.grip;
  const v = Math.hypot(pl.vx, pl.vy), going = v > 6;
  redirect(H, pl, going ? pl.vx / v : H.dx, going ? pl.vy / v : H.dy, v);
  H.unseen = 0; H.news = 0;
  if (again) H.asked = [];
  return again ? "again" : "yes";
}

/** Only just out of sight, it is taken to be still going the way it was: the lead goes with it, as far as the ground is open. */
function carryOn(area: Area, H: Hunt, dt: number) {
  if (H.v <= 6) return;
  const x = H.at.x + H.dx * H.v * dt, y = H.at.y + H.dy * H.v * dt;
  if (hiddenAt(area, x + H.dx * 8, y + H.dy * 8)) { H.v = 0; return; }
  H.at = { x, y };
}

/** The golem has gone out by `door` of the room they are in, and they saw it go: after it. */
export function followOut(w: World, a: Actor, H: Hunt, door: Way) {
  redirect(H, doorstep(door), 0, 0, 0, door.id);
  H.news = 0;
  H.unseen = Math.max(H.unseen, 1e-3);
  sayFor(w, a, door.house && door.to === door.house.id ? "indoors" : "outdoors");
}

/**
 * Whoever has it in view calls out where it is: comrades in earshot who cannot see it make for there. One on the other
 * side of a door hears it through the door, and comes in (or out) to them; one keeping a door goes on keeping it.
 */
export function callOut(w: World, a: Actor, H: Hunt) {
  for (const g of w.actors) {
    const G = g === a ? null : g.life?.fight;
    if (!G || G.unseen <= PURSUIT.grip) continue;
    if (sameRoom(w, g, a)) {
      if (dist(g, a) > SOUNDS.shout) continue;
      if (G.phase !== "go" || G.door || dist(G.at, H.at) > PURSUIT.stale) redirect(G, H.at, H.dx, H.dy, H.v);
      G.news = 0; G.level = Math.max(G.level, H.level);
      continue;
    }
    const p = doorInto(w, getArea(w, g.area), roomOf(w, g), g.area === a.area ? roomOf(w, a) : a.area);
    if (!p || dist(g, doorstep(p)) > SOUNDS.shout * REACT.muffle) continue;
    if (G.phase !== "hold" && G.door !== p.id) redirect(G, doorstep(p), 0, 0, 0, p.id);
    G.news = 0; G.level = Math.max(G.level, H.level);
  }
}

/** Fresh word of it, passed on to whoever near has none so fresh. They come at it from a little apart. */
export function passOn(w: World, a: Actor, H: Hunt) {
  let slot = 0;
  for (const g of actorsIn(w, a.area)) {
    const G = g === a || !g.life?.fight || !sameRoom(w, g, a) ? null : g.life.fight;
    if (!G || G.unseen <= PURSUIT.grip || G.phase === "hold" || G.news < 2 || dist(g, a) > SOUNDS.shout) continue;
    redirect(G, H.at, H.dx, H.dy, H.v, H.door);
    G.news = 0; G.slot = ++slot; G.level = Math.max(G.level, H.level);
  }
  for (const g of actorsIn(w, a.area)) if (slot && g !== a && g.life?.fight && g.life.fight.slot <= slot) g.life.fight.party = Math.max(g.life.fight.party, slot + 1);
}

/** Open ground at (or right by) a point, in the same room as `by`, or null. */
function open(area: Area, by: Point, x: number, y: number, slack: number): Point | null {
  const f = nearestFree(area, x, y, [], [8, 4]);
  return f && Math.hypot(f.x - x, f.y - y) <= slack && roomAt(area, f.x, f.y) === roomAt(area, by.x, by.y) ? f : null;
}

/** Where it has probably got to: on along its heading, or turned off it where something is in the way. */
function guess(area: Area, H: Hunt): Point | null {
  if (!H.dx && !H.dy) return null;
  // (a party splits: the odd ones try one side first, the even ones the other)
  const base = Math.atan2(H.dy, H.dx), side = H.slot % 2 ? -1 : 1;
  for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.57, -1.57]) for (const far of [PURSUIT.ahead, PURSUIT.ahead * 0.6]) {
    const a = base + off * side, p = open(area, H.at, H.at.x + Math.cos(a) * far, H.at.y + Math.sin(a) * far, 16);
    if (p && clearLine(area, H.at.x, H.at.y, p.x, p.y)) return p;
  }
  return null;
}

// ---------------------------------------------------------------- looking about
const WAYS: [Facing, number, number][] = [["left", -1, 0], ["up", 0, -1], ["right", 1, 0], ["down", 0, 1]];

/** Which ways are worth a look from here, the longest view first. Nobody stares at a wall they are standing against. */
function openWays(area: Area, at: Point, slot: number): Facing[] {
  const far = WAYS.map(([facing, x, y]) => {
    let d = 0;
    while (d < 128 && !hiddenAt(area, at.x + x * (d + 8), at.y + y * (d + 8))) d += 8;
    return { facing, d };
  });
  const ways = far.filter((f) => f.d >= 24).sort((p, q) => q.d - p.d);
  // (two side by side do not both look the same way first)
  if (slot % 2 && ways.length > 1) ways.unshift(ways.splice(1, 1)[0]);
  return (ways.length ? ways : far).map((f) => f.facing);
}

function startLook(area: Area, a: Actor, H: Hunt, secs: number) {
  H.looking = H.lookFor = secs;
  H.looks = openWays(area, a, H.slot);
}

/** Standing and looking each way in turn. True while there is more of it to do. */
function lookAbout(a: Actor, H: Hunt, dt: number): boolean {
  H.looking -= dt;
  a.moving = false; a.vx = 0; a.vy = 0; a.life!.pose = "stand"; a.life!.head = null;
  const n = H.looks.length, k = Math.floor((1 - Math.max(0, H.looking) / H.lookFor) * n);
  if (n) a.facing = H.looks[Math.min(n - 1, k)];
  return H.looking > 0;
}

/** On the run with nothing in sight: a glance down each side in turn as they pass. Null: eyes front. */
export function sweep(w: World, H: Hunt): "left" | "right" | null {
  if (H.unseen < PURSUIT.eyes) return null;
  const k = Math.floor(w.time / PURSUIT.glance + H.slot * 1.5) % 4;
  return k === 1 ? "left" : k === 3 ? "right" : null;
}

// ---------------------------------------------------------------- out of sight
/**
 * One step of going after a golem that is out of sight. `run` moves them towards a point. False: they give it up.
 */
export function trail(w: World, a: Actor, H: Hunt, dt: number, run: (to: Point) => Went): boolean {
  const area = getArea(w, a.area);
  H.t += dt;
  if (H.door) return throughDoor(w, a, H, run);
  switch (H.phase) {
    case "hold": return keepDoor(w, a, H, run);
    case "ask": tickQuestion(w, a, H, dt, run); return true;
    case "search": return searchOn(w, a, H, dt, run);
    case "there":
      if (H.looking > 0 && lookAbout(a, H, dt)) return true;
      return decide(w, a, H);
  }
  // someone is already searching there: take a share of it rather than pile onto the same spot
  if (H.phase === "go" && H.unseen > PURSUIT.grip && teamNear(w, a, H.at)) { sayFor(w, a, "lost"); enlist(w, a, H); return true; }
  // (the first of a party goes to the very spot; the rest come at it from round about)
  if (H.phase === "go" && (!H.to || !H.aim || dist(H.aim, H.at) > 14)) {
    const angle = (H.slot / H.party) * Math.PI * 2;
    H.aim = H.at;
    H.to = (H.slot ? open(area, H.at, H.at.x + Math.cos(angle) * 28, H.at.y + Math.sin(angle) * 28, 16) : null)
      ?? nearestFree(area, H.at.x, H.at.y, [], [8, 4]) ?? { x: H.at.x, y: H.at.y };
  }
  if (run(H.to!) === "moving" && H.t < (H.phase === "go" ? PURSUIT.goMax : PURSUIT.followMax)) return true;
  // there, and no sign of it: pull up and look both ways
  if (H.phase === "go") sayFor(w, a, "lost");
  else if (H.to) { H.at = H.to; H.dx = 0; H.dy = 0; }
  H.phase = "there"; H.t = 0; H.to = null;
  startLook(area, a, H, PURSUIT.glimpse);
  return true;
}

/** Looked both ways, and it is not here: ask, run on the way it was going, or start looking round about. */
function decide(w: World, a: Actor, H: Hunt): boolean {
  const area = getArea(w, a.area), indoors = isRoom(area, roomOf(w, a));
  H.t = 0; H.to = null;
  if (H.asked.length < H.mark + (indoors ? 1 : 3) && askSomeone(w, a, H, "there")) return true;
  // (one of them running on after it is enough: the others start looking round about)
  const taken = actorsIn(w, a.area).some((g) => g !== a && g.life?.fight?.phase === "follow" && dist(g.life.fight.at, H.at) <= PURSUIT.share);
  const on = indoors || taken ? null : guess(area, H);
  if (on) { H.phase = "follow"; H.to = on; }
  else enlist(w, a, H);
  return true;
}

/** Round about, one spot after another. */
function searchOn(w: World, a: Actor, H: Hunt, dt: number, run: (to: Point) => Went): boolean {
  const area = getArea(w, a.area), team = H.team!, there = inRoomOf(w, a, team);
  H.spent += dt;
  if (H.looking > 0) {
    if (!lookAbout(a, H, dt) && there) {
      const who = H.spot?.knock, house = H.spot?.house;
      if (H.spot) H.spot.done = true;
      H.spot = null; H.to = null; H.t = 0;
      // the door opens, if they are going to open it; if nobody comes and there is a way in, he lifts the latch and looks
      if (who !== undefined && !(who && askAt(w, a, H, who)) && house) { sayFor(w, a, "room"); H.door = house; }
    }
    return true;
  }
  // in a room on the way round: a word with whoever keeps it, and out again
  if (!there) {
    if (H.asked.length <= H.mark && askSomeone(w, a, H, "search")) return true;
    const out = doorInto(w, area, roomOf(w, a), a.area === team.area ? team.room : team.area);
    if (!out) return false;
    sayFor(w, a, "clear");
    H.door = out.id; H.t = 0;
    return true;
  }
  if (H.spent >= PURSUIT.patience[H.level]) return leave(w, a, H, true);
  if (H.asked.length < H.mark + 4 && askSomeone(w, a, H, "search")) return true;
  // (their share may have changed hands since they set off)
  if (!H.spot || H.spot.done || H.spot.by !== a.id) {
    const next = nextSpot(w, a, team);
    if (!next) return leave(w, a, H, false);
    if (next === "wait") { H.spot = null; H.to = null; startLook(area, a, H, PURSUIT.look); return true; }
    H.spot = next; H.to = next; H.t = 0;
  }
  if (H.spot.door) { sayFor(w, a, "room"); H.door = H.spot.door; H.t = 0; return true; }
  H.to ??= H.spot;
  if (run(H.to) === "moving" && H.t < PURSUIT.placeMax) return true;
  startLook(area, a, H, PURSUIT.look);
  if (H.spot.knock !== undefined) {
    H.looking = H.lookFor = PURSUIT.knock; H.looks = ["up"];
    sayFor(w, a, "knock");
    emit(w, { t: "knock", folk: a.id, x: a.x, y: a.y });
  }
  return true;
}

/**
 * Nothing left to look at here. In the street that is the end of it; in a room they go back out by the door, and unless
 * they have had enough (`done`) look round the street outside before they call it a day.
 */
function leave(w: World, a: Actor, H: Hunt, done: boolean): boolean {
  const out = wayOut(getArea(w, a.area), roomOf(w, a));
  if (!out) return false;
  sayFor(w, a, "clear");
  const street = farSide(w, out);
  if (street) H.checked.push(street.id);
  H.quit = done; H.team = null; H.spot = null; H.phase = "go"; H.to = null; H.t = 0; H.door = out.id;
  return true;
}

// ---------------------------------------------------------------- doors
/** To the door they mean to go through, and through it: after the golem, to look behind it on a search, or on the way out. */
function throughDoor(w: World, a: Actor, H: Hunt, run: (to: Point) => Went): boolean {
  const p = wayById(getArea(w, a.area), H.door), checking = !!H.team && H.phase === "search";
  if (p && !checking && !H.quit && dist(a, doorstep(p)) < 44 && enoughInside(w, a, p)) {
    holdDoor(w, a, H, p);
    return true;
  }
  const went = p && wayOpen(w, p) && H.t <= PURSUIT.goMax ? goThrough(w, a, p, run) : "stuck";
  if (went === "moving") return true;
  H.door = null; H.t = 0; H.to = null; H.aim = null;
  if (H.quit) return false;
  const area = getArea(w, a.area);
  if (checking) {
    if (inRoomOf(w, a, H.team!)) { if (H.spot) H.spot.done = true; H.spot = null; } // back in the street, or never got in
    else { H.mark = H.asked.length; startLook(area, a, H, PURSUIT.look * 0.8); }
    return true;
  }
  // in after it (or out): it may be right there; if not, a look both ways first
  H.at = { x: a.x, y: a.y }; H.dx = 0; H.dy = 0; H.v = 0; H.mark = H.asked.length;
  H.phase = "there";
  startLook(area, a, H, PURSUIT.glimpse);
  return true;
}

/** In sight, in at a door, with enough of them in there after it already: is this one to keep the door? */
export function atTheDoor(w: World, a: Actor, H: Hunt): boolean {
  if (H.phase === "hold") return true;
  const area = getArea(w, a.area), pl = player(w), room = roomOf(w, pl);
  if (!isRoom(area, room) || sameRoom(w, a, pl)) return false;
  const p = doorInto(w, area, roomOf(w, a), room);
  if (!p || dist(a, doorstep(p)) >= 44 || !enoughInside(w, a, p)) return false;
  holdDoor(w, a, H, p);
  return true;
}
function holdDoor(w: World, a: Actor, H: Hunt, p: Way) {
  sayFor(w, a, "hold");
  H.phase = "hold"; H.hold = p.id; H.door = null; H.to = null; H.t = 0;
}

/** Are there enough of them in the room behind `p`, and nobody keeping its door? */
function enoughInside(w: World, a: Actor, p: Way): boolean {
  if (!isRoom(getArea(w, a.area), p.to)) return false;
  let inside = 0;
  for (const g of w.actors) {
    const G = g === a ? null : g.life?.fight;
    if (!G) continue;
    if (g.area === a.area && G.hold === p.id) return false;
    if (g.area === a.area && roomOf(w, g) === p.to) inside++;
  }
  return inside >= PURSUIT.inside;
}

const OUT: Record<Way["dir"], [number, number]> = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] };

/** Keeping the way out while the others are in there: a pace back from the door, facing it. */
function keepDoor(w: World, a: Actor, H: Hunt, run: (to: Point) => Went): boolean {
  const area = getArea(w, a.area), p = wayById(area, H.hold);
  const others = w.actors.filter((g) => g !== a && !!g.life?.fight);
  if (!p || H.t > PURSUIT.holdMax || (H.t > 2 && !others.some((g) => roomOf(w, g) === p.to))) {
    // they have come out empty-handed: on with the search. Nobody has: he had better see what became of them
    const back = others.some((g) => sameRoom(w, g, a) && dist(g, a) < PURSUIT.share);
    H.hold = null; H.t = 0; H.to = null; H.phase = "there";
    if (p && !back) { H.phase = "go"; H.door = p.id; }
    return true;
  }
  const at = doorstep(p), [ox, oy] = OUT[p.dir];
  H.to ??= open(area, at, at.x + ox * 24, at.y + oy * 24, 14) ?? at;
  if (run(H.to) === "moving") return true;
  a.moving = false; a.vx = 0; a.vy = 0; a.life!.pose = "stand"; a.life!.head = null;
  a.facing = p.dir;
  return true;
}
