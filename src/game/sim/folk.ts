// Townsfolk (sim): generic NPCs made from content/folk.ts and living by their routines. No DOM, no Math.random:
// every choice is a hash of the world seed, the person and a counter, so the same world and the same inputs give
// the same town, through a save and a load.
//
// A person is an ordinary Actor of kind "folk" (definition `townsfolk`) carrying `person` (who they are: generated
// once, saved) and `life` (what they are doing right now: saved, so a load resumes mid-stride).
//
// What they do is derived from the clock: `planAt` reads the routine at the person's own hour (their traits and a
// little daily jitter shift it), so nobody needs catching up. Only the area the player is in is simulated step by
// step; anyone else waits where they were, and is set down where the hour says ("settled") when the player comes
// back after a while. So arriving at any hour finds people where they would plausibly be.
//
// Priority: an assigned task or order (Actor.task / Actor.job, the ordinary work system) outranks everything; then
// a `duty` (Life.duty: an activity at a place until a time, the seam later contracts and recruitment will use);
// then the routine.
//
// Folk are soft: they have no collision box (sim/collision.ts: actorBox), so they can never block the golem or a
// worker in a street or a doorway. They do the yielding themselves: they steer round the golem, step aside when it
// walks at them, and never stop in a doorway.
//
// Places: a stool, an anvil, a bedroll, a blind holds one person at a time (content/folk.ts: EXCLUSIVE_KINDS). Nobody
// is sent to one that someone else stands at or is heading for (`Life.spot` is the claim); with none free they wait
// where they are and look again. Meeting places and the watch's rounds are shared, each person a few px off the spot.
//
// Heads (`Life.head`) turn at most a quarter turn from the body, as a neck does: something behind is looked at over a
// shoulder (`gazeAt`), a seated body keeps its seat and turns its head, and a head left over from before the body
// turned is taken back (`naturalHead`, every tick, and again by folkArt.ts, which never paints a head the other way).
//
// Rooms: a house is part of the ground it stands on (world/houses.ts), so going into one is a walk like any other, in at
// the door. What the hour asks for is a ROOM (`desiredRoom`: a house's id, or out of doors), and which one they are in is
// where they stand (world/rooms.ts). Places are kept per room and per zone, so `Life.room` goes with `Life.spot`.
//
// Home: a night, or an hour indoors, is spent in their own house (content/homes.ts; sim/homes.ts lays the evening out). A
// bed or a chair is a place with a place `on` it, taken once they are beside it (takePlace). Whoever lives over a shop or
// a hall goes up the stairs there, and is out of sight until they come down (`state: "indoors"`).
//
// Trouble: one of the watch after the golem (`Life.fight`: tickFight here, sim/pursuit.ts for what they do when they
// lose it) and anyone reacting to it (`Actor.reaction`: sim/reactions.ts) are stepped wherever they are, through doors
// and out of the golem's sight, until it is over. What it leaves behind (sim/memory.ts) shows in their ordinary day:
// they keep off it, will not talk to it, and tell their neighbours.
import { JAILER_TALK, JUSTICE, chargeOf } from "../content/justice";
import { applyDialogueEffect } from "./dialogue";
import { arrestStep, arrestable, excused, hearResisted } from "./justice";
import { awareLines, shareFacts, wordBetween } from "./renown";
import {
  ARCHETYPES, CENSUS, EXCLUSIVE_IDS, EXCLUSIVE_KINDS, FOLK_INTERIORS, INTERIOR_OF, PEOPLES, ROUTES, ROUTINES, TRAITS, WATCH, namesFor, peopleOf,
  type Activity, type ArchetypeDef, type CensusRow, type ChatIcon, type PlaceQuery, type RoutineBlock, type TraitDef,
} from "../content/folk";
import { hash01, hourOf, wrapHour, DAY_SECONDS } from "../content/daycycle";
import { TS } from "../content/tiles";
import { propDef } from "../content/props";
import type { House, Spot } from "../map";
import type { Area, PropInst } from "../world/area";
import { actorById, emit, getArea, makeActor, player, type Actor, type World } from "../world/world";
import type { Facing } from "../golem";
import { lampDuty, watchOrder } from "./watch";
import { PURSUIT, fightOf } from "../content/combat";
import { damageGolem, golemDead } from "./combat";
import { natureOf, sayFor, spreadAlarm, start, tickReaction, type ReactionState } from "./reactions";
import { atTheDoor, callOut, huntPace, informed, newHunt, sweep, trail, watchFor, type Hunt } from "./pursuit";
import { bear, grudge, learnWarrant, newWarrant } from "./memory";
import { registerReactor, type Lead, type Reactor } from "./reactors";
import { campCleared, isHostile, isTribal } from "./tribes";
import type { Raid } from "./goblins";
import { COMMON_LINES, REACT, STIMULI } from "../content/reactions";
import { findPath, localPath, navGrid, planPath, smooth, sweptFree } from "./navigation";
import { groundSpeed } from "./terrain";
import { nearestFree } from "./collision";
import { bodied, pressedBy, touching } from "./bodies";
import { portalArrival, portalById, portalOpen, portalsOf } from "./portals";
import { clearLine, clearReach } from "./senses";
import { breach, endBreach, type Breaker } from "./breach";
import { tripLines } from "./journeys";
import { dismount, mountOf } from "./riding";
import { inAt, wayById } from "./doors";
import { FIST_PER_PICK } from "../content/houseWalls";
import { BOARD } from "../content/shops";
import { EXCHANGES, EXCHANGE_BY_ID, GRIPES, MUTTERS, NEWS, REACTIONS, golemLines, hail, inTurn, peerLines, type ExchangeDef, type TalkContext, type Who } from "../content/talk";
import { isKeeper, keeperCatchUp, keeperOf, keeperReady, keeperServe, roomOfKeeper, shopStepAt, takeCounter, tripsOf, type Trip } from "./shops";
import { lodDue, lodTier, stepIn, zoneAwake } from "./lod";
import { inZone, spotIn, spotsIn, zoneById, zoneGap, type Zone } from "../world/zones";
import { isHome, roomAtDoor } from "../content/homes";
import { doorIn, doorOut, fittedIn, houseById, houseUnder, housesOf, nearDoor, roomAt } from "../world/houses";
import { roomOf } from "../world/rooms";
import { spokenTo } from "./knowledge";
import { atHome, finds, homeMutter, homePlace, homeRoams, homeRoom, homeStepAt, homeStop, wake } from "./homes";
import { actorsIn, actorsNear, actorsWho, closeNear, movedFrom, nearLost, openNear, presenceChanged } from "../world/presence";

// ---------------------------------------------------------------- types (saved on the actor)
export interface FolkLook { skin: number; hair: number; style: number; beard: number; build: number; tall: number; cloth: number; trim: number; hat: number; acc: number; fem: number }
export interface Person {
  name: string; archetype: string; traits: string[]; routine: string;
  /** Door spot (town) or bed spot (camp) of home. */
  home: string;
  /** The area the census row put them in (their habitat's main area). */
  origin: string;
  /** Their zone of that area (world/zones.ts), where it is made of zones: home, places, claims and rounds are this zone's. */
  zone?: string;
  /** The house their places are in, if that is not out in their zone: somebody who works and lives in a village's hall. */
  room?: string;
  /** Watch route (content/folk.ts: ROUTES). */
  route?: string;
  /** The place they stand and watch from (a spot id): a construct's, if it has one instead of a route, or a camp's lookout's. */
  post?: string;
  /** One of another people: whose they are (content/goblins.ts: TRIBES). The empire's own have none. */
  tribe?: string;
  look: FolkLook;
}
export type FolkPose =
  | "stand" | "walk" | "sit" | "lie" | "crouch" | "hammer" | "chop" | "hoe" | "hang" | "feed" | "sweep" | "dig"
  | "aim" | "raise" | "lean" | "drink" | "chat" | "wave" | "browse" | "draw" | "warm" | "stretch"
  // in the shops and at the guild board: coin held out, a finger at something, reading, taking a note, a nod, a shake of the head
  | "pay" | "point" | "read" | "note" | "nod" | "shake"
  // at home (content/homes.ts): at table with a spoon or a cup, needlework, a book, the pot, the dough
  | "eat" | "sup" | "mend" | "book" | "stir" | "knead"
  // on the road (sim/travel.ts): a lute on the knee; the reins in both hands, on a wagon's bench and astride a horse
  | "play" | "rein" | "ride"
  // the watch's spear thrust (and its guard stance between thrusts)
  | "strike";
/**
 * A conversation in progress, on both people in it. With `ex` it is an exchange (content/talk.ts) said line by line in
 * turn: the `lead` (side "a") keeps the place `i` and the clock; `pose` is struck by the speaker for the line.
 * Without, it is the old talk in pictograms. Over a counter the other side is the keeper (sim/shops.ts), who has no `chat`.
 */
export interface Chat { with: string; t: number; turn: number; speaker: boolean; ex?: string; i?: number; lead?: boolean; pose?: FolkPose | null }
/** An assigned activity that outranks the routine (contracts, recruitment, later). `until`: world.day it lapses. */
export interface Duty { act: Activity; area: string; x: number; y: number; facing?: Facing; until: number; label?: string }
export interface Life {
  /** The block being lived: `${day}:${index}`, or "duty". A change starts a new block. */
  plan: string;
  act: Activity;
  state: "idle" | "walk" | "do" | "indoors" | "chat" | "attend" | "aside" | "busy";
  goal: { x: number; y: number; facing: Facing } | null;
  /** The place they hold (a spot id, or `lamp:<prop id>` on the lamplighter's round): claimed while they are at it or on the way. */
  spot: string | null;
  /** The room that place is one of: a house's id, or the area's (their own zone's places). It means nothing without a `spot`. */
  room?: string | null;
  path: { x: number; y: number }[];
  /** Seconds left in the current pause / motion. */
  wait: number;
  /** Counter for choices within a block (next stop, next motion). */
  visit: number;
  pose: FolkPose;
  /** Where the head turns, if not where the body faces (a glance at the golem, a look about): a quarter turn at most (naturalHead). */
  head: Facing | null;
  glance: number; cool: number; chatCool: number;
  chat: Chat | null;
  /** Seconds left looking at the golem after it came up to them (the world waits while they are being talked to). */
  attend: number;
  /** Carrying a load (hauling). */
  carry: boolean;
  /** Walking cadence (px walked * k): the art's step frames. */
  phase: number;
  /** World time this person was last simulated in place. Staler than STALE: settled to the hour on the next tick. */
  seen: number;
  talks: number;
  /** A pause mid-walk, already taken for this leg. */
  dawdled: boolean;
  duty?: Duty | null;
  /** In the bed or on the chair of this place (map.ts: Spot.on), not beside it. Null or absent: on their feet. */
  on?: string | null;
  /** At home: the step of the evening they are at (sim/homes.ts: HomeStep.key). And, asleep with the golem about, how near they are to waking. */
  home?: string; stir?: number;
  /** On a shop trip: the step of the visit they are at, the beat within it (which pose is next), and the trip whose deal at the counter is done. */
  step?: number; beat?: number; dealt?: string;
  /** The last exchange they were in and the last line of their own they said: never the same twice running. */
  lastEx?: string; lastSay?: string;
  /** Seconds spent walking without getting anywhere (walk gives the leg up after a moment). */
  stall?: number;
  /** The watch: the gate post being manned, the one they are waiting to take over, and which stop of the beat is next. */
  post?: string | null; relieving?: string | null; leg?: number;
  /** A sentry whose time is up: since when (world.day), and the seconds left of the handover once the relief is there. */
  heldFrom?: number | null; handover?: number;
  /**
   * The watch, aggroed on the golem: seconds into the thrust (-1: not thrusting), the wait before the next, whether
   * this one has struck, who they have tried to tell, and what they know of where it is (sim/pursuit.ts).
   * Saved (v47).
   */
  fight?: Fight | null;
  /** A goblin that knows the golem is there, and what it is doing about it (sim/goblins.ts). Its routine waits meanwhile. Saved (v51). */
  raid?: Raid | null;
}

interface Fight extends Hunt {
  swing: number; cool: number; struck: boolean; told: string[]; shout: number;
  advance: { x: number; y: number } | null;
  /** They mean to take it, not to fight it (sim/justice.ts), and what for. */
  arrest?: boolean; charge?: string;
}

export const FOLK_KIND = "folk";
/** Seconds without being simulated after which a person is set down where the hour says. */
export const STALE = 20;
/** `Life.seen` for someone never simulated yet: finite, so a save keeps it (JSON turns -Infinity into null). */
const NEVER = -1e9;

export const isFolk = (a: Actor) => a.kind === FOLK_KIND && !!a.person && !!a.life;
/** Out in the world: not gone up the stairs of the shop or hall they live over, nor inside anything else. Hidden people are not drawn, scanned or talked to. */
export const folkPresent = (a: Actor) => !a.offstage && (!isFolk(a) || a.life!.state !== "indoors");
export const archetypeOf = (a: Actor): ArchetypeDef => ARCHETYPES[a.person!.archetype];
/** (Kept by the list of them, which is never changed in place.) */
const traitRows = new WeakMap<string[], TraitDef[]>();
function traitsOf(p: Person): readonly TraitDef[] {
  let t = traitRows.get(p.traits);
  if (!t) traitRows.set(p.traits, (t = p.traits.map((id) => TRAITS[id]).filter(Boolean)));
  return t;
}
export const dial = (p: Person, k: "speed" | "linger" | "dawdle" | "chatty") => traitsOf(p).reduce((m, t) => m * (t[k] ?? 1), 1);
const H = (w: World, s: string, salt = 0) => hash01(`${w.seed}:${s}`, salt);
/** The next deterministic roll for a person (advances their counter). */
const roll = (w: World, a: Actor) => H(w, a.id, 1000 + (a.life!.visit++ % 100000));

// ---------------------------------------------------------------- making people
/** A person from a census row, drawn from the world seed by hash (never from w.rng, so the story's draws are untouched). */
export function makePerson(w: World, row: CensusRow, taken: Set<string> = new Set()): Person {
  const arch = ARCHETYPES[row.archetype];
  const h = (salt: number) => H(w, row.id, salt);
  // two traits from different groups
  const people = peopleOf(row.archetype), ids = Object.keys(TRAITS).filter((t) => (TRAITS[t].people ?? "human") === people).sort();
  const traits: string[] = [];
  for (let k = 0; !arch.construct && traits.length < 2 && k < 40; k++) {
    const t = TRAITS[ids[Math.floor(h(10 + k) * ids.length)]];
    if (!traits.some((x) => TRAITS[x].group === t.group)) traits.push(t.id);
  }
  // a name nobody else in the census has
  let name = row.name ?? "";
  const { given, family } = namesFor(arch);
  for (let k = 0; !row.name && k < 60; k++) {
    const g = given[Math.floor(h(30 + k) * given.length)], f = family[Math.floor(h(31 + k * 3) * family.length)];
    name = people === "human" ? `${g} ${f}` : g; // (a goblin has the one)
    if (!taken.has(g) || k > 40) { taken.add(g); break; }
  }
  const fem = given.indexOf(name.split(" ")[0]) >= (arch.names ? given.length / 2 : 20) ? 1 : 0;
  const old = arch.age === "old", young = arch.age === "young";
  const look: FolkLook = {
    skin: Math.floor(h(50) * 6),
    hair: old ? 6 + Math.floor(h(51) * 2) : Math.floor(h(51) * (young ? 5 : 6)),
    style: Math.floor(h(52) * 4),
    beard: !fem && !young && h(53) < (old ? 0.6 : 0.4) ? 1 + Math.floor(h(54) * 2) : 0,
    build: Math.floor(h(55) * 3), tall: h(56) < 0.4 ? 1 : 0,
    cloth: Math.floor(h(57) * 4), trim: Math.floor(h(58) * 4), hat: Math.floor(h(59) * 3), acc: Math.floor(h(60) * 4), fem,
  };
  const routine = row.routine ?? arch.routines[Math.floor(h(70) * arch.routines.length)];
  return { name, archetype: arch.id, traits, routine, home: row.home, origin: row.area, ...(row.zone ? { zone: row.zone } : {}), ...(row.room ? { room: row.room } : {}), route: row.route, ...(row.post ? { post: row.post } : {}), ...(row.tribe ? { tribe: row.tribe } : {}), look };
}

export function makeFolk(w: World, row: CensusRow, taken?: Set<string>): Actor {
  const area = getArea(w, row.area), home = spotById(area, row.home, row.zone);
  const a = makeActor(row.id, PEOPLES[peopleOf(row.archetype)].definition, row.area, home?.x ?? area.start.x, home?.y ?? area.start.y);
  a.kind = FOLK_KIND;
  a.person = makePerson(w, row, taken);
  a.life = freshLife(w, row.id);
  return a;
}
export const freshLife = (w: World, id: string): Life => ({
  plan: "", act: "indoors", state: "idle", goal: null, spot: null, path: [], wait: 0, visit: 0, pose: "stand", head: null,
  glance: 0, cool: H(w, id, 7) * 6, chatCool: 4 + H(w, id, 8) * 8, chat: null, attend: 0, carry: false, phase: 0,
  seen: NEVER, talks: 0, dawdled: false, duty: null,
});

/** Somebody whose town was laid out afresh around them (world/resettle.ts): who they are and what they know stays; where they were and what they were in the middle of does not. */
export function startOver(w: World, a: Actor, row: CensusRow) {
  const area = getArea(w, row.area), home = spotById(area, row.home, row.zone), p = a.person!, L = a.life!;
  Object.assign(p, { origin: row.area, home: row.home, ...(row.zone ? { zone: row.zone } : {}), ...(row.room ? { room: row.room } : {}) });
  Object.assign(a, { area: row.area, x: home?.x ?? area.start.x, y: home?.y ?? area.start.y, vx: 0, vy: 0, moving: false });
  delete a.reaction; delete a.breach;
  a.life = freshLife(w, row.id);
  Object.assign(a.life, { visit: L.visit, talks: L.talks, cool: L.cool, chatCool: L.chatCool });
}

/** What a census row's people are counted under: their zone, where the area is made of zones, else the area. */
export const censusKey = (r: { area: string; zone?: string }) => r.zone ?? r.area;
/** The census flag: a place's people have been made (once; whatever becomes of them after is theirs). `place`: a censusKey. */
export const censusFlag = (place: string) => `census.${place}`;

/**
 * Make the people who live in `area`, once per place (world.getArea calls this on an area's first instantiation, and
 * a save from before townsfolk calls it for areas it had already visited). They are not placed yet: the first tick
 * with the player near settles them where the hour says.
 */
export function populateFolk(w: World, area: string) {
  // (the shopkeepers are made with their shops: sim/shops.ts)
  const rows = CENSUS.filter((r) => r.area === area && !r.keeps);
  if (!rows.length) return;
  let taken: Set<string> | null = null;
  for (const key of new Set(rows.map(censusKey))) {
    if (w.flags.has(censusFlag(key))) continue;
    w.flags.add(censusFlag(key));
    taken ??= new Set(w.actors.filter(isFolk).map((a) => a.person!.name.split(" ")[0]));
    for (const r of rows) if (censusKey(r) === key && !actorById(w, r.id)) w.actors.push(makeFolk(w, r, taken));
  }
}

/** Enlist the watch (or another guarding trade) a place has gained since a save made its people (world/save.ts): the rows it does not have yet. */
export function recruitWatch(w: World, archetype = "watch") {
  enlist(w, CENSUS.filter((r) => r.archetype === archetype).map((r) => r.id));
}
/** The same, by name: census rows added to a place whose people a save has already made. */
export function enlist(w: World, ids: readonly string[]) {
  const taken = new Set(w.actors.filter(isFolk).map((a) => a.person!.name.split(" ")[0]));
  for (const r of CENSUS) if (ids.includes(r.id) && w.flags.has(censusFlag(censusKey(r))) && !actorById(w, r.id)) w.actors.push(makeFolk(w, r, taken));
}

// ---------------------------------------------------------------- the plan: what the hour says
/** The watch keeps its hours to the minute: no habit or trait moves or stretches them. */
const onTheWatch = (p: Person) => p.routine in WATCH.start;
/** ...and so does whoever has a shop to open. */
const punctual = (p: Person) => onTheWatch(p) || !!ROUTINES[p.routine].exact;
/** The hours this person's day runs early or late today: traits, their own habit, and a little daily jitter. */
export function shiftOf(w: World, a: Actor, day: number): number {
  if (punctual(a.person!)) return 0;
  return traitsOf(a.person!).reduce((s, t) => s + (t.shift ?? 0), 0) + (H(w, a.id, 11) - 0.5) * 0.9 + (H(w, a.id, 2000 + day) - 0.5) * 0.5;
}

/** The routine's blocks with this person's extensions applied (a thirsty labourer stays longer at the tavern). */
export function blocksOf(a: Actor): RoutineBlock[] {
  const base = ROUTINES[a.person!.routine].blocks, tr = punctual(a.person!) ? [] : traitsOf(a.person!);
  const b = base.map((x) => x.from).concat([24]);
  base.forEach((blk, i) => {
    const e = tr.reduce((s, t) => s + (t.extend?.[blk.act] ?? 0), 0);
    if (!e || i === base.length - 1) return;
    b[i + 1] = Math.min(24, b[i + 1] + e);
    for (let j = i + 2; j < b.length; j++) b[j] = Math.max(b[j], b[i + 1]);
  });
  return base.map((blk, i) => ({ ...blk, from: b[i], to: b[i + 1] })).filter((x) => x.to > x.from + 1e-6);
}

export interface Plan { key: string; act: Activity; at?: PlaceQuery; index: number; day: number; startDay: number; endDay: number; /** act "shop": the trip. */ trip?: Trip; /** The watch: the post to stand, or the round to walk (a beat, or a side of town for the lamps). */ post?: string; route?: string }

/**
 * The stretch of the routine each person is in, kept until the clock leaves it: everybody is asked what they are doing
 * every time they are stepped, and the answer changes a few times a day. It depends on nothing but who they are and the
 * hour, so it is never out of date, only for another time (docs/sim/lod.md). `lo` to `hi`: the hours of `day` it covers.
 */
interface Stretch { seed: number; id: string; archetype: string; routine: string; traits: string[]; home: string; day0: number; shift: number; day: number; lo: number; hi: number; plan: Plan }
const stretches = new WeakMap<Person, Stretch>();

/** What this person is doing at calendar time `dayValue` (world.day). Pure; the plan is shared, and not to be written to. */
export function planAt(w: World, a: Actor, dayValue = w.day): Plan {
  const L = a.life!;
  if (L.duty && L.duty.until > dayValue) return { key: "duty", act: L.duty.act, index: -1, day: Math.floor(dayValue), startDay: dayValue, endDay: L.duty.until };
  if (archetypeOf(a).construct) {
    // round the clock: one plan that never ends
    const d = Math.floor(dayValue), p = a.person!;
    return { key: "golem", act: p.post ? "post" : "patrol", index: 0, day: d, startDay: d, endDay: d + 1, post: p.post, route: p.route };
  }
  const p = a.person!, day0 = Math.floor(dayValue), kept = stretches.get(p);
  const same = !!kept && kept.day0 === day0 && kept.seed === w.seed && kept.id === a.id && kept.archetype === p.archetype && kept.routine === p.routine && kept.traits === p.traits && kept.home === p.home;
  const shift = same ? kept.shift : shiftOf(w, a, day0);
  const local = dayValue - shift / 24, day = Math.floor(local), hour = (local - day) * 24;
  if (same && kept.day === day && hour >= kept.lo && hour < kept.hi) return onTheWatch(p) ? watchPlan(a, kept.plan, hour) : kept.plan;
  const keep = (lo: number, hi: number, plan: Plan) => { stretches.set(p, { seed: w.seed, id: a.id, archetype: p.archetype, routine: p.routine, traits: p.traits, home: p.home, day0, shift, day, lo, hi, plan }); return plan; };
  const blocks = blocksOf(a);
  let i = blocks.findIndex((b) => hour >= b.from && hour < b.to);
  if (i < 0) i = blocks.length - 1;
  const b = blocks[i], abs = (h: number) => day + h / 24 + shift / 24;
  // a shop trip inside the block (sim/shops.ts: off the clock, like the block itself) is a plan of its own, and so are
  // the stretches of the block after it: each starts when the trip ends, so they come out of the shop's door then
  let from = b.from, to = b.to, part = "";
  for (const t of tripsOf(w, a, day, blocks)) {
    if (t.block !== i) continue;
    if (hour >= t.from && hour < t.to) return keep(t.from, t.to, { key: `${day}:${i}:s${t.n}`, act: "shop", index: i, day, startDay: abs(t.from), endDay: abs(t.to), trip: t });
    if (t.to <= hour) { if (t.to >= from) { from = t.to; part = `+${t.n}`; } } else to = Math.min(to, t.from);
  }
  const plain = keep(from, to, { key: `${day}:${i}${part}`, act: b.act, at: b.at, index: i, day, startDay: abs(from), endDay: abs(to) });
  return onTheWatch(p) ? watchPlan(a, plain, hour) : plain;
}

/** A guard's block as the roster has it: a gate or a beat while on watch; the lamps for two of them after. */
function watchPlan(a: Actor, plan: Plan, hour: number): Plan {
  const routine = a.person!.routine;
  if (plan.act === "watch") {
    const o = watchOrder(a.id, routine, plan.day, hour);
    if (!o) return { ...plan, act: "patrol", route: a.person!.route };
    const turnStart = plan.day + (WATCH.start[routine] + o.turn * WATCH.turnHours - (hour < WATCH.start[routine] ? 24 : 0)) / 24;
    return { ...plan, key: `${plan.key}:${o.post ?? o.route}`, act: o.post ? "post" : "patrol", post: o.post, route: o.route, startDay: Math.max(plan.startDay, turnStart) };
  }
  if (plan.act === "lamps") {
    const side = lampDuty(a.id, routine, plan.day, hour);
    if (side) return { ...plan, route: side };
    if (watchOrder(a.id, routine, plan.day, hour)) return routine === "watch_day" ? { ...plan, act: "wander", at: { kinds: ["wander", "idle", "bench"] } } : { ...plan, act: "socialize", at: { kinds: ["idle", "bench"], prefix: ["idle.cross", "idle.well", "idle.board", "idle.lamp", "bench"] } };
  }
  return plan;
}

// ---------------------------------------------------------------- the changing of the guard
/** How far short of a post (towards the town) a relief waits for the sentry to step off it. */
const RELIEF_GAP = 15;

/** Another guard who is manning `post` right now, and is really there to be relieved. */
function sentryAt(w: World, a: Actor, post: string): Actor | undefined {
  return actorsIn(w, a.area).find((b) => b !== a && b.area === a.area && isFolk(b) && b.person!.zone === a.person!.zone && b.life!.post === post && w.time - b.life!.seen <= STALE);
}

/**
 * A sentry does not leave a gate because the clock says so. While theirs is manned and their orders are something
 * else, they stand on until the relief is waiting beside them (or has not come in WATCH.holdHours), hand over, and go.
 */
function holdPost(w: World, a: Actor, plan: Plan, dt: number): Plan {
  const L = a.life!, post = L.post;
  if (!post || plan.post === post || plan.key === "duty") {
    L.heldFrom = null; L.handover = 0;
    if (plan.key === "duty") L.post = null;
    return plan;
  }
  L.heldFrom ??= w.day;
  const relief = actorsIn(w, a.area).find((b) => b !== a && b.area === a.area && isFolk(b) && b.person!.zone === a.person!.zone && b.life!.relieving === post);
  if (relief && !L.handover) {
    if (L.chat) endChat(w, a);
    L.handover = 3;
    emit(w, { t: "folkSay", folk: a.id, to: relief.id, line: fromPool(w, a, wordsOf(a, "relief_off")) });
  }
  if (L.handover) {
    L.handover = Math.max(0, L.handover - dt);
    if (relief) faceToward(a, relief.x, relief.y);
  }
  if ((L.handover === 0 && relief) || (w.day - L.heldFrom) * 24 > WATCH.holdHours) { L.post = null; L.heldFrom = null; L.handover = 0; return plan; }
  // (nothing of the new orders is carried over: a shop trip they are now due for would walk them off the gate)
  return { key: `hold:${post}`, act: "post", post, index: plan.index, day: plan.day, startDay: plan.startDay, endDay: plan.endDay };
}

/** The stop of a beat nearest to where a guard stands, as a leg of the walk there and back. */
function nearestLeg(a: Actor, area: Area, route: string): number {
  const stops = ROUTES[zoneFor(a, area) ?? area.id]?.[route] ?? [];
  let best = 0, d = Infinity;
  stops.forEach((id, i) => { const s = spotById(area, id, zoneFor(a, area)), e = s ? Math.hypot(s.x - a.x, s.y - a.y) : Infinity; if (e < d) { d = e; best = i; } });
  return best;
}

/** A sentry's moments at the gate: to attention, easy on the spear, a look up the road, a stretch late in the night. */
function sentryStop(w: World, a: Actor, r: number): { pose: FolkPose; wait: number } {
  const L = a.life!, area = getArea(w, a.area), s = spotById(area, L.post!, zoneFor(a, area)), hour = hourOf(w.day), night = hour < 6 || hour >= 19;
  if (s) a.facing = s.facing;
  if (archetypeOf(a).construct) return { pose: "stand", wait: 3 + r * 5 };
  const pick = H(w, a.id, 8000 + L.visit);
  if (pick < 0.3) { L.head = naturalHead(a.facing, L.post!.startsWith("watch.w.") ? "left" : "right"); L.glance = 2.5; }
  mutter(w, a, night ? "sentry_night" : "sentry_day", 0.08);
  return { pose: pick > (night ? 0.88 : 0.96) ? "stretch" : pick > 0.6 ? "lean" : "stand", wait: 3 + r * 5 };
}

/** The room this person's places are in when nothing takes them elsewhere: the hall they work in, or out of doors where they live. */
const baseRoom = (a: Actor) => a.person!.room ?? a.person!.origin;
/** The house they sleep in: their own (content/homes.ts), or the shop or hall they have a room over. Undefined: under the sky. */
const lodging = (a: Actor) => (archetypeOf(a).construct ? undefined : homeRoom(a) ?? roomAtDoor(a.person!.zone, a.person!.home));

/** The room this person should be in now (a house's id, or the area they live in for out of doors): the tavern's while they drink in it, their own house while they are at home. */
export function desiredRoom(w: World, a: Actor, plan = planAt(w, a)): string {
  if (plan.key === "duty") { const d = a.life!.duty!; return roomAt(getArea(w, d.area), d.x, d.y); }
  if (plan.trip) return FOLK_INTERIORS[plan.trip.shop].room;
  if (plan.act === "keep" && a.keeper) return roomOfKeeper(a);
  const inside = INTERIOR_OF[plan.act];
  if (inside) return FOLK_INTERIORS[inside].room;
  if (plan.act === "sleep" || plan.act === "indoors") return lodging(a) ?? baseRoom(a);
  return baseRoom(a);
}
/** The area that room is in. */
const desiredArea = (a: Actor, plan: Plan) => (plan.key === "duty" ? a.life!.duty!.area : a.person!.origin);

// ---------------------------------------------------------------- places
/** A standing place by id: within `zone` where the area is made of zones (two towns may each have a `door.tavern`), or of the house of that id. */
export const spotById = (area: Area, id: string, zone?: string) => spotIn(area, id, zone);
/** The zone whose places are this person's out of doors in `area`: their own where they live, none anywhere else. */
const zoneFor = (a: Actor, area: { id: string }) => (area.id === a.person!.origin ? a.person!.zone : undefined);
/** What the places of a room are kept under for this person (world/zones.ts: spotsIn): the house's id; out of doors, their zone. */
const placesKey = (a: Actor, room: string) => (room === a.person!.origin ? a.person!.zone : room);
/** A place of theirs in a room, by its id. */
const placeIn = (area: Area, a: Actor, id: string, room: string) => spotById(area, id, placesKey(a, room));
/** Where they go for the night if they have no house of their own: the foot of the stairs in the one they live over, or their bedroll. */
function homeSpot(w: World, a: Actor): Spot | undefined {
  const area = getArea(w, a.person!.origin), over = lodging(a);
  if (over) return spotById(area, "idle.stairs", over) ?? spotById(area, "door", over);
  return spotById(area, a.person!.home, a.person!.zone);
}
/** Home is a house (asleep indoors, out of sight) unless it is a bedroll under the sky: the camp sleeps where anyone can see it. */
const indoorsAtHome = (a: Actor) => !!lodging(a);

function candidates(a: Actor, area: Area, room: string, q: PlaceQuery): Spot[] {
  let list = spotsIn(area, placesKey(a, room)).filter((s) => q.kinds.includes(s.kind) && (!q.prefix || q.prefix.some((p) => s.id.startsWith(p))));
  const home = room === a.person!.origin ? spotById(area, a.person!.home, a.person!.zone) : undefined;
  const roam = traitsOf(a.person!).find((t) => t.roam)?.roam;
  const near = q.nearHome || (roam === "near" && q.kinds.includes("wander") ? 6 : 0);
  if (home && near && roam !== "wide") list = [...list].sort((s, t) => Math.hypot(s.x - home.x, s.y - home.y) - Math.hypot(t.x - home.x, t.y - home.y) || (s.id < t.id ? -1 : 1)).slice(0, near);
  return list;
}

/** Spots of a room others are standing at or heading for, so two people do not pick the same stool. */
export function claimed(w: World, a: Actor, room: string): Set<string> {
  const out = new Set<string>();
  // (spot ids are a house's or a zone's own: only people after the same ones can hold the same place)
  const key = placesKey(a, room);
  for (const b of actorsIn(w, a.area)) if (b !== a && b.area === a.area && isFolk(b) && b.life!.spot && placesKey(b, b.life!.room ?? b.person!.origin) === key) out.add(b.life!.spot);
  return out;
}

/** A place one person holds at a time: a stool, an anvil, a bedroll, a blind (content/folk.ts: EXCLUSIVE_KINDS, EXCLUSIVE_IDS). */
export const isExclusive = (s: Spot) => EXCLUSIVE_KINDS.includes(s.kind) || EXCLUSIVE_IDS.some((p) => s.id.startsWith(p));

const isExclusiveAt = (area: Area, a: Actor, id: string) => { const s = placeIn(area, a, id, a.life!.room ?? area.id); return !s || isExclusive(s); };

/**
 * Choose a place for a query: by hash per person, day and visit, not the one they hold (they move on) and not one
 * someone else holds (`share` lets a knot form at a meeting place, never on an exclusive one). With nowhere else free
 * they keep the place they hold, if the query offers it; else nowhere is free (null: they wait and look again). There
 * is no falling back on a place someone else holds: that sent two apprentices to one anvil, into each other's path.
 */
function pick(w: World, a: Actor, area: Area, room: string, q: PlaceQuery, salt: number, share = false): Spot | null {
  const list = candidates(a, area, room, q);
  if (!list.length) return null;
  const held = claimed(w, a, room), own = a.life!.spot, start = Math.floor(H(w, a.id, salt) * list.length);
  const open = (s: Spot) => !held.has(s.id) || (share && !isExclusive(s));
  for (let k = 0; k < list.length; k++) { const s = list[(start + k) % list.length]; if (s.id !== own && open(s)) return s; }
  return list.find((s) => s.id === own && open(s)) ?? null;
}

/** A person's own small offset from a shared place, so a knot of people is a knot and not a stack. */
function jitter(w: World, a: Actor, s: Spot, r: number, salt: number) { return { x: s.x + Math.round((H(w, a.id, salt) - 0.5) * 2 * r), y: s.y + Math.round((H(w, a.id, salt + 1) - 0.5) * r) }; }

/** Fire lights where people keep them (the lamplighter's round), with when each is lit (dusk) or doused (dawn). */
function lampRound(a: Actor, area: Area, hour: number, side = a.person!.route): { id: string; x: number; y: number; at: number }[] {
  const zone = zoneById(area, zoneFor(a, area));
  if (!(zone ? zone.tended : area.base.tended)) return [];
  const dusk = hour > 12, route = side, ox = zone?.ox ?? 0;
  const out: { id: string; x: number; y: number; at: number }[] = [];
  for (const p of fireLights(area, zone)) {
    // (the two rounds split the town down the middle, in the town's own coordinates)
    if (route === "high" && p.x - ox < 720) continue;
    if (route === "west" && p.x - ox >= 720) continue;
    const at = dusk ? 19.5 + hash01(p.id, 1) * 1.2 : 6.3 + hash01(p.id, 2) * 0.9; // as content/daycycle.ts: litLevel("fire")
    const f = nearestFree(area, p.x, p.y + (propDef(p.kind).wallMounted ? 16 : 10), [], [8, 4]);
    if (f) out.push({ id: p.id, x: f.x, y: f.y, at });
  }
  return out.sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1));
}

/** The fire lights out of doors in a zone (or in an area with none), kept until the area's layout changes: the round asks often. */
const fires = new WeakMap<Area, Map<string, { rev: number; list: PropInst[] }>>();
function fireLights(area: Area, zone: Zone | undefined): PropInst[] {
  let m = fires.get(area);
  if (!m) fires.set(area, (m = new Map()));
  const key = zone?.id ?? "", c = m.get(key);
  if (c && c.rev === area.layoutRevision) return c.list;
  const list = area.props.filter((p) => propDef(p.kind).habit === "fire" && !p.dyn && (!zone || inZone(zone, p.x, p.y)) && !fittedIn(area, p.x, p.y));
  m.set(key, { rev: area.layoutRevision, list });
  return list;
}

const MOTION: Record<string, FolkPose> = {
  chop: "chop", hang: "hang", feed: "feed", draw: "draw", sweep: "sweep", hoe: "hoe", hammer: "hammer", dig: "dig", haul: "crouch",
  coaler: "dig", apiarist: "browse", shepherd: "feed", wool: "hang", mutton: "browse", eeler: "crouch", reed: "hang",
};
const motionOf = (spot: string | null): FolkPose => (spot ? MOTION[spot.split(".")[1]] : undefined) ?? "stand";

// ---------------------------------------------------------------- choosing the next stop
interface Goal { x: number; y: number; facing: Facing; spot: string | null; /** The room `spot` is one of. */ room?: string }

/** Where the current activity sends this person next (the n-th stop of the block). Null: stay put. */
function nextGoal(w: World, a: Actor, area: Area, plan: Plan): Goal | null {
  const room = desiredRoom(w, a, plan), g = placeFor(w, a, area, plan, room);
  if (g) return g.spot ? { ...g, room } : g;
  // nowhere free in there: in at the door all the same, to look again from inside
  const h = roomOf(w, a) === room ? undefined : houseById(area, room), at = h && doorIn(h);
  return at ? { ...(nearestFree(area, at.x, at.y, [], [8, 4]) ?? at), facing: "up", spot: null } : null;
}

function placeFor(w: World, a: Actor, area: Area, plan: Plan, room: string): Goal | null {
  const L = a.life!, salt = 3000 + (plan.day % 1000) * 17 + plan.index * 5 + L.visit;
  const asGoal = (s: Spot | null | undefined, r = 0): Goal | null => {
    if (!s) return null;
    const j = r ? jitter(w, a, s, r, salt + 7) : s;
    const f = nearestFree(area, j.x, j.y, [], [8, 4]) ?? s;
    return { x: f.x, y: f.y, facing: s.facing, spot: s.id };
  };
  if (plan.key === "duty") { const d = L.duty!; return { x: d.x, y: d.y, facing: d.facing ?? "down", spot: null }; }
  switch (plan.act) {
    case "shop": return shopGoal(w, a, area, plan);
    case "keep": { const s = spotById(area, "keeper", room); return s ? { x: s.x, y: s.y, facing: s.facing, spot: s.id } : null; }
    case "sleep": case "indoors": {
      if (room === homeRoom(a)) return asGoal(homePlace(w, a, area));
      const home = homeSpot(w, a);
      return home ? { x: home.x, y: home.y, facing: "up", spot: home.id } : null;
    }
    case "patrol": {
      const routes = ROUTES[zoneFor(a, area) ?? area.id], route = routes?.[plan.route ?? a.person!.route ?? ""] ?? Object.values(routes ?? {})[0];
      if (!route) return asGoal(pick(w, a, area, room, { kinds: ["wander"] }, salt, true));
      const n = route.length, k = (L.leg ?? 0) % (2 * n - 2 || 1), i = k < n ? k : 2 * n - 2 - k;
      return asGoal(spotById(area, route[i], zoneFor(a, area)), 3);
    }
    case "lamps": {
      const hour = wrapHour((w.day - Math.floor(w.day)) * 24), round = lampRound(a, area, hour, plan.route);
      const held = claimed(w, a, room); // two lamplighters never make for the same lamp
      const next = round.find((l) => l.at > hour - 0.04 && !L.spot?.endsWith(l.id) && !held.has(`lamp:${l.id}`)) ?? null;
      if (!next) return asGoal(pick(w, a, area, room, { kinds: ["patrol"] }, salt, true));
      return { x: next.x, y: next.y, facing: "up", spot: `lamp:${next.id}` };
    }
    case "post": {
      const s = plan.post ? spotById(area, plan.post, zoneFor(a, area)) : undefined;
      if (!s) return plan.at ? asGoal(pick(w, a, area, room, plan.at, salt, true), 9) : null;
      if (L.post !== s.id && sentryAt(w, a, s.id)) {
        // the sentry is still on it: wait a pace short, on the town's side
        const x = s.x + (s.id.startsWith("watch.w.") ? RELIEF_GAP : -RELIEF_GAP);
        return { x, y: s.y, facing: s.id.startsWith("watch.w.") ? "left" : "right", spot: `relief:${s.id}` };
      }
      return { x: s.x, y: s.y, facing: s.facing, spot: s.id };
    }
    case "work": {
      if (L.spot?.startsWith("work.haul")) return asGoal(pick(w, a, area, room, { kinds: ["work"], prefix: ["work.haul"] }, salt));
      return asGoal(pick(w, a, area, room, plan.at!, salt));
    }
    case "gather": case "socialize": case "sit": case "camp": case "tavern":
      return asGoal(pick(w, a, area, room, plan.at!, salt, plan.act === "socialize"), plan.act === "socialize" ? 9 : plan.act === "gather" ? 3 : 0);
    default:
      return plan.at ? asGoal(pick(w, a, area, room, plan.at, salt, plan.act === "wander"), plan.act === "wander" ? 6 : 0) : null;
  }
}

/** How long the person stays at a stop, and in what pose. */
function stopFor(w: World, a: Actor, plan: Plan): { pose: FolkPose; wait: number } {
  const L = a.life!, r = roll(w, a), linger = dial(a.person!, "linger");
  if (livingIn(w, a, plan)) return homeStop(w, a, r);
  // gone to ground: small, in the corner, until it has gone
  if (plan.key === "duty" && L.duty?.label === HIDING) return { pose: "crouch", wait: 5 + r * 5 };
  // wanted a place and none was free (every stool taken, both anvils busy): stand a moment, then look again
  if (plan.at && !L.spot && plan.act !== "sleep" && plan.act !== "indoors") return { pose: "stand", wait: 2.5 + r * 3 };
  if (plan.act === "shop") return shopStop(w, a, plan, r);
  // at a board (the guild's, or the notices in the square): read it, point, take a note, nod or shake the head
  if (plan.act === "board" || (L.spot?.startsWith(BOARD.spots) && (plan.act === "socialize" || plan.act === "wander"))) {
    const pose = moodPose(a, BOARD.gestures[L.visit % BOARD.gestures.length]);
    return { pose, wait: pose === "read" ? 2.6 + r * 2.6 : 1.6 };
  }
  switch (plan.act) {
    case "sleep": return { pose: "lie", wait: 9999 };
    case "work": case "chore": {
      const m = motionOf(L.spot);
      if (L.spot?.startsWith("work.haul")) return { pose: "crouch", wait: 1.6 };
      return { pose: m, wait: (9 + r * 9) * linger };
    }
    case "errand": return { pose: "browse", wait: (2.5 + r * 3) * linger };
    case "wander": return { pose: L.spot?.startsWith("bench") ? "sit" : "stand", wait: (4 + r * 7) * linger };
    case "patrol": return { pose: r < 0.4 ? "lean" : "stand", wait: 2 + r * 3 };
    case "post":
      if (L.relieving) return { pose: "stand", wait: 0.5 };
      return L.post ? sentryStop(w, a, r) : { pose: "lean", wait: 14 + r * 10 };
    case "lamps": return { pose: "raise", wait: 1.2 };
    case "hunt": return { pose: r < 0.6 ? "aim" : "crouch", wait: 2.5 + r * 2.5 };
    case "forage": return { pose: "crouch", wait: (4 + r * 4) * linger };
    case "sit": case "tavern": return { pose: "sit", wait: 25 + r * 20 };
    case "camp": return { pose: r < 0.7 ? "sit" : "warm", wait: 20 + r * 20 };
    default: return { pose: "stand", wait: (12 + r * 14) * linger };
  }
}

/** Is this person in their own house, and meant to be? */
const livingIn = (w: World, a: Actor, plan: Plan) => (plan.act === "sleep" || plan.act === "indoors") && plan.key !== "duty" && atHome(w, a);
/** The duty of somebody who has run indoors from the golem: they keep the door bolted (sim/homes.ts: barred). */
const HIDING = "hiding";

// ---------------------------------------------------------------- in the bed, on the chair
/** They have got to a place that is beside a thing they get into or sit on: in, or on. */
function takePlace(w: World, a: Actor) {
  const L = a.life!, s = L.spot ? placeIn(getArea(w, a.area), a, L.spot, roomOf(w, a)) : undefined;
  if (!s?.on) return;
  a.x = s.on.x; a.y = s.on.y; a.facing = s.facing;
  L.on = s.id; L.goal = { x: a.x, y: a.y, facing: s.facing };
}
/** Up, and beside it again. */
function leavePlace(w: World, a: Actor) {
  const L = a.life!;
  if (!L.on) return;
  const s = placeIn(getArea(w, a.area), a, L.on, roomOf(w, a));
  L.on = null; L.goal = null;
  if (s) { a.x = s.x; a.y = s.y; }
  if (rooted(L)) L.pose = "stand";
}

/** Activities that move on after each stop (the rest stay where they are for the block, fidgeting). */
const ROVING: Partial<Record<Activity, boolean>> = { wander: true, patrol: true, lamps: true, errand: true, hunt: true, forage: true, chore: true, work: true };
/** Activities where people strike up talk with whoever is near. */
const SOCIAL: Partial<Record<Activity, boolean>> = { socialize: true, gather: true, tavern: true, camp: true, wander: true, sit: true, post: true, errand: true, shop: true, board: true };

// ---------------------------------------------------------------- the fight (placeholder: content/combat.ts)
/** Out, awake and free to notice things: not indoors, not asleep, not under orders, not already after the golem. */
const awake = (a: Actor) => isFolk(a) && folkPresent(a) && a.life!.pose !== "lie" && !a.life!.fight && !a.task && !(a.job && a.job.status !== "done");

/**
 * Stop whatever they were at and be on their feet: something else has them now (a fight; or, for a goblin, the golem in
 * its camp: sim/goblins.ts). `calm` gives them back to their day.
 */
export function breakOff(w: World, a: Actor) {
  const L = a.life!;
  if (L.chat) endChat(w, a);
  leavePlace(w, a);
  resetLeg(L);
  // (a sentry keeps `post`: it is still theirs, and they walk back to it afterwards without a fresh handover)
  L.spot = null; L.attend = 0; L.head = null; L.state = "do"; L.pose = "stand";
}

/** One of the watch turns on the golem. With a `lead` they were only told of it, and go there to find it. */
export function turnHostile(w: World, a: Actor, lead?: Lead, level = lead?.level ?? 1) {
  if (golemDead(player(w)) || !awake(a)) return;
  const L = a.life!;
  breakOff(w, a);
  const pl = player(w);
  // (their own word as they turn comes first; the hue and cry follows)
  // (one who still wants it for something worse has not forgotten that)
  const M = a.recall, held = M?.wantedUntil !== undefined && w.time < M.wantedUntil ? M.wantedLevel ?? 1 : 1;
  const hunt = newHunt({ ...(lead ?? { x: pl.x, y: pl.y }), level: Math.max(level, held) }, !lead, fightOf(a.person!.archetype).chase);
  L.fight = { ...hunt, swing: -1, advance: null, cool: fightOf(a.person!.archetype).react, struck: false, told: [], shout: REACT.shout / 2 };
  stoppedAs.delete(a);
  a.reaction = null;
  // (hostile once, they give no second warning: the next thing they see turns them again at once)
  a.recall = { grudge: M?.grudge, wantedLevel: M?.wantedLevel, wantedUntil: M?.wantedUntil, waryUntil: M?.waryUntil, wantedZone: M?.wantedZone, resistUntil: M?.resistUntil, warnedAt: w.time - REACT.warnGrace, warnedUntil: w.time + REACT.warnMemory };
  emit(w, { t: "folkChat", folk: a.id, icon: "bang" });
}

/**
 * They have lost it, or let it go. The last of a search to leave it speaks for all of them. They get their breath back
 * and go on with their day, but they will know it again (sim/awareness.ts: mind).
 */
function standDown(w: World, a: Actor, F: Fight, line: "gaveup" | "beyond") {
  if (line === "beyond" || !w.actors.some((g) => g !== a && !!F.team && g.life?.fight?.team === F.team)) sayFor(w, a, line);
  calm(a);
  // (they have just searched: the same racket does not fetch them straight back)
  a.recall = { ...a.recall, deafUntil: w.time + REACT.shrug };
  learnWarrant(w, a, newWarrant(w, a.person!.zone ?? "", F.level));
  // once they have their breath back, over to whoever has not heard (one who has a gate to go back to tells one on the way)
  const post = planAt(w, a).act === "post";
  a.recall.toTell = post ? 1 : REACT.brief[F.level];
  start(w, a, "noise", ["recover"], F.at);
}

/**
 * Is `at` well out past the bounds of their own town, for a golem that did something as bad as `level`: somebody
 * else's golem now. Indoors, or with no town, nowhere is.
 */
function outOfBounds(w: World, a: Actor, level: number, at: { x: number; y: number } = a): boolean {
  if (a.area !== a.person!.origin || roomOf(w, { area: a.area, x: at.x, y: at.y }) !== a.area) return false;
  const area = getArea(w, a.area), zone = zoneById(area, a.person!.zone);
  if (!zone) return false;
  const gap = zoneGap(zone, at.x, at.y);
  return Math.max(gap.dx, gap.dy) > PURSUIT.leash[level];
}

/** Back to the routine: the next tick starts the current block afresh. */
export function calm(a: Actor) {
  const L = a.life!;
  L.fight = null;
  delete a.breach;
  resetLeg(L);
  L.plan = ""; L.spot = null; L.state = "idle"; L.pose = "stand";
  a.moving = false; a.vx = 0; a.vy = 0;
}

const CONTACT_GAP = 14;

function clearAdvance(w: World, a: Actor, aim: { x: number; y: number }, distance: number) {
  const end = { x: a.x + aim.x * distance, y: a.y + aim.y * distance };
  if (!sweptFree(a, end, navGrid(getArea(w, a.area), a).free)) return false;
  return !actorsIn(w, a.area).some((other) => {
    if (other === a || !other.life?.fight) return false;
    const dx = other.x - a.x, dy = other.y - a.y, along = dx * aim.x + dy * aim.y;
    return along > 0 && along < distance + 6 && Math.abs(dx * aim.y - dy * aim.x) < 7;
  });
}

function startSwing(w: World, a: Actor, advance: Fight["advance"]) {
  const life = a.life!, fight = life.fight!;
  life.goal = null; life.path = []; life.state = "do"; life.pose = "strike";
  fight.swing = 0; fight.struck = false; fight.advance = advance;
  emit(w, { t: "guardSwing", folk: a.id });
}

function tickSwing(w: World, a: Actor, dt: number) {
  const life = a.life!, fight = life.fight!, aim = fight.advance, target = player(w);
  const style = fightOf(a.person!.archetype), blow = aim ? style.advance : style;
  life.pose = "strike";
  if (aim && fight.swing < blow.windup + 0.08) {
    const ahead = (target.x - a.x) * aim.x + (target.y - a.y) * aim.y;
    const distance = Math.min((ahead - CONTACT_GAP) * dt / Math.max(dt, blow.windup - fight.swing), style.advance.speed * groundSpeed(getArea(w, a.area), a.x, a.y) * dt);
    const next = { x: a.x + distance * aim.x, y: a.y + distance * aim.y };
    if (distance > 0 && sweptFree(a, next, navGrid(getArea(w, a.area), a).free)) {
      a.vx = (next.x - a.x) / dt; a.vy = (next.y - a.y) / dt;
      a.x = next.x; a.y = next.y; a.moving = true; life.phase += distance * 0.26;
    }
  }
  fight.swing += dt;
  if (!fight.struck && fight.swing + 1e-9 >= blow.windup) {
    fight.struck = true;
    const dx = target.x - a.x, dy = target.y - a.y;
    const aligned = !aim || (dx * aim.x + dy * aim.y > 0 && Math.abs(dx * aim.y - dy * aim.x) <= style.advance.width);
    if (!fight.unseen && aligned && Math.hypot(dx, dy) <= blow.reach + (aim ? 0 : 4)) {
      damageGolem(w, blow.attack.damage, a, blow.attack.type);
    }
  }
  if (fight.swing >= blow.swing) { fight.swing = -1; fight.advance = null; fight.cool = blow.cooldown; }
}

function tickFight(w: World, a: Actor, dt: number) {
  const L = a.life!, F = L.fight!, pl = player(w), area = getArea(w, a.area), how = fightOf(a.person!.archetype);
  const going = a.moving;
  a.moving = false; a.vx = 0; a.vy = 0;
  const caught = watchFor(w, a, F, dt); // (with the head still turned where they were glancing)
  L.head = null;
  if (caught === "again") {
    sayFor(w, a, "spotted"); hush(w, a);
    emit(w, { t: "folkChat", folk: a.id, icon: "bang" });
    F.cool = Math.max(F.cool, how.react);
  }
  const seen = F.unseen === 0, dx = pl.x - a.x, dy = pl.y - a.y, d = Math.hypot(dx, dy);
  if (seen) callOut(w, a, F);
  F.shout -= dt;
  if (F.shout <= 0 && F.unseen <= PURSUIT.hot) { sayFor(w, a, "shout"); hush(w, a); }
  // on the way there, whoever of the watch they pass may be told and come too (not once they are only searching, or
  // one who had just given up would be fetched straight back, over and over)
  if ((F.phase === "go" || F.phase === "there" || F.phase === "follow") && F.swing < 0 && !(seen && d <= how.reach + 8)) spreadAlarm(w, a, F.told);
  if (outOfBounds(w, a, F.level)) { standDown(w, a, F, "beyond"); return; }
  if (F.advance && !seen) {
    F.swing = -1; F.advance = null; F.cool = how.advance.cooldown; L.pose = "stand";
  }
  // shut in a house, with no way to it but through the wall (sim/breach.ts)
  const inThere = seen ? null : F.door && !F.team && !F.quit ? wayById(area, F.door) : null;
  const shutIn = seen ? pl : inThere?.house && inThere.to === inThere.house.id ? inAt(inThere.house, navGrid(area, a).free) : null;
  if (a.breach?.at || F.swing < 0) {
    const hands = breakerOf(w, a, F, how, dt);
    if (!shutIn) endBreach(a, hands); else if (breach(w, a, shutIn, hands, dt)) return;
  }
  if (F.swing >= 0) return tickSwing(w, a, dt);
  F.cool = Math.max(0, F.cool - dt);
  // nobody drops from a sprint to a stroll: they ease off as what they know of it goes stale (or set off afresh from a stop)
  const pace = huntPace(F, how.chase, archetypeOf(a).speed);
  F.pace = pace >= F.pace || !going ? pace : Math.max(pace, F.pace - PURSUIT.brake * dt);
  if (!seen || (F.swing < 0 && atTheDoor(w, a, F))) {
    const on = trail(w, a, F, dt, (to) => {
      const went = folkReactor.run(w, a, to, dt), side = sweep(w, F);
      if (side && a.moving) L.head = turn(a.facing, side === "right" ? 1 : -1);
      return went;
    });
    if (!on) standDown(w, a, F, "gaveup");
    return;
  }
  // to be taken, not run through: nobody strikes (sim/justice.ts)
  if (F.arrest) { arrestStep(w, a, (to) => { L.dawdled = true; folkReactor.run(w, a, to, dt); }); return; }
  if (F.cool <= 0 && d > how.reach) {
    const aim = { x: dx / d, y: dy / d }, rush = how.advance;
    const retreat = Math.max(0, pl.vx * aim.x + pl.vy * aim.y);
    const launch = rush.reach - 2 + (rush.speed * groundSpeed(area, a.x, a.y) - retreat) * rush.windup;
    if (d <= launch && clearAdvance(w, a, aim, d - CONTACT_GAP)) {
      a.facing = faceTo(dx, dy);
      startSwing(w, a, aim);
      return tickSwing(w, a, dt);
    }
  }
  // a thrust reads best from the side, so that is where they make for; above or below only where there is no room
  const spot = sideSpot(w, a, area, pl), within = d <= how.reach && clearReach(area, a.x, a.y, pl.x, pl.y); // (not through a window)
  if (!(within && (!spot || Math.abs(dy) <= 5))) {
    const to = spot ?? pl;
    if (!L.goal || Math.hypot(L.goal.x - to.x, L.goal.y - to.y) > 6) { L.goal = { x: to.x, y: to.y, facing: faceTo(dx, dy) }; L.path = []; }
    L.state = "walk"; L.dawdled = true;
    if (walk(w, a, area, dt) === "moving") return;
    if (Math.hypot(pl.x - a.x, pl.y - a.y) > how.reach) { L.goal = null; L.pose = "stand"; a.facing = faceTo(dx, dy); return; }
  }
  L.goal = null; L.path = []; L.state = "do"; L.pose = "strike"; a.moving = false;
  a.facing = faceTo(pl.x - a.x, pl.y - a.y);
  if (F.cool <= 0) startSwing(w, a, null);
}

/** How one of the watch goes at a wall: with what they have in their hands, as they would at the golem. */
const breakerOf = (w: World, a: Actor, F: Fight, how: ReturnType<typeof fightOf>, dt: number): Breaker => ({
  pace: how.chase, work: a.person!.archetype === "guard_golem" ? FIST_PER_PICK : 1, windup: how.windup, swing: how.swing, cooldown: how.cooldown,
  walk: (to) => folkReactor.run(w, a, to, dt),
  face: (at) => { a.facing = faceTo(at.x - a.x, at.y - a.y); a.life!.pose = "strike"; a.life!.goal = null; a.life!.path = []; },
  show: (t) => { F.swing = t; F.advance = null; if (t === 0) emit(w, { t: "guardSwing", folk: a.id }); },
});

/** One voice for the lot of them: having shouted, this one and those chasing beside them hold theirs for a while. */
function hush(w: World, a: Actor) {
  for (const g of actorsIn(w, a.area)) {
    if (g.life?.fight && Math.hypot(g.x - a.x, g.y - a.y) <= REACT.chorus) g.life.fight.shout = REACT.shout;
  }
}

/** Where beside the golem to thrust from: the nearer side that is open ground and not another guard's. Null: neither. */
function sideSpot(w: World, a: Actor, area: Area, pl: Actor): { x: number; y: number } | null {
  const grid = navGrid(area, a), near = a.x <= pl.x ? -1 : 1, room = roomOf(w, pl);
  for (const side of [near, -near]) {
    const x = pl.x + side * (fightOf(a.person!.archetype).reach - 2), y = pl.y;
    const taken = w.actors.some((o) => o !== a && o.area === a.area && o.life?.fight && Math.hypot(o.x - x, o.y - y) < 6);
    if (!taken && grid.free(x, y) && roomAt(area, x, y) === room) return { x, y };
  }
  return null;
}

// ---------------------------------------------------------------- reacting to the golem (sim/reactions.ts)
/** What a person was doing when they stopped to look, to go back to if they never left the spot. */
const stoppedAs = new WeakMap<Actor, { pose: FolkPose; facing: Facing; on?: string | null }>();

const folkReactor: Reactor = {
  profile: (a) => (a.person ? archetypeOf(a).reactions : ""),
  // (another people is no part of the town: its law and its talk leave them out: sim/tribes.ts)
  present: (_w, a) => isFolk(a) && folkPresent(a) && !isTribal(a),
  alert: (_w, a) => awake(a),
  gaze: (a) => a.life!.head ?? a.facing,
  begin(w, a) {
    const L = a.life!;
    if (L.chat) endChat(w, a);
    if (L.duty?.label === HIDING) L.duty = null; // (found, or thinking better of it)
    stoppedAs.set(a, { pose: L.pose, facing: a.facing, on: L.on });
    L.attend = 0; L.glance = 0; L.head = null;
    a.moving = false; a.vx = 0; a.vy = 0;
  },
  face(a, x, y) {
    const L = a.life!;
    a.moving = false; a.vx = 0; a.vy = 0;
    if (!rooted(L)) L.pose = "stand";
    faceToward(a, x, y);
  },
  run(w, a, to, dt) {
    const L = a.life!;
    // (nobody runs with a wagon under them; whoever is on a horse has the horse: sim/travel.ts)
    if (a.riding && !mountOf(w, a)?.beast) dismount(w, a, to);
    if (!L.goal || L.goal.x !== to.x || L.goal.y !== to.y) { L.goal = { x: to.x, y: to.y, facing: faceTo(to.x - a.x, to.y - a.y) }; L.path = []; L.spot = null; }
    L.state = "walk"; L.dawdled = true; L.head = null; L.carry = false;
    a.moving = false;
    return walk(w, a, getArea(w, a.area), dt);
  },
  end(_w, a, moved) {
    const was = stoppedAs.get(a);
    stoppedAs.delete(a);
    a.life!.head = null;
    if (moved || !was || (was.on ?? null) !== (a.life!.on ?? null)) calm(a);
    else { a.life!.pose = was.pose; a.facing = was.facing; }
  },
  gesture(a, pose) { if (!rooted(a.life!)) a.life!.pose = pose; },
  rise: leavePlace,
  rouseFrom(w, a, at) {
    // (afterwards the evening's step is looked up afresh: back to bed, when it is over)
    const L = a.life!;
    leavePlace(w, a);
    L.pose = "stand"; L.state = "do"; L.wait = 2.5; L.spot = null; L.goal = null; L.path = []; L.home = undefined; L.stir = 0; L.head = null;
    if (at) a.facing = faceTo(at.x - a.x, at.y - a.y);
  },
  attack(w, a, lead, level) {
    const why = a.reaction?.stimulus;
    turnHostile(w, a, lead, level);
    // (they go to take it, if it is a thing it can be taken for)
    const F = a.life!.fight;
    if (F) hearResisted(w, a);
    if (F && arrestable(w, a, F.level)) { F.arrest = true; F.charge = why && why !== "chase" && why !== "noise" ? chargeOf(why, F.level) : undefined; }
  },
  escalate(a, level) { const F = a.life!.fight; if (F) { F.level = Math.max(F.level, level); if (F.level >= JUSTICE.grave) F.arrest = false; } },
  covers: (w, a, at, level) => !outOfBounds(w, a, level, at),
  posted: (a) => !!a.life!.post,
  hunting: (a) => !!a.life!.fight && a.life!.fight.unseen <= PURSUIT.hot,
  lead: (a) => { const F = a.life!.fight; return F ? { x: F.at.x, y: F.at.y, dx: F.dx, dy: F.dy, v: F.v, door: F.door ?? undefined, level: F.level } : null; },
  blind,
  inform(_w, a, lead) { if (blind(a)) informed(a.life!.fight!, lead); },
  asking: (a) => a.life!.fight?.ask?.who ?? null,
  live: (w, a) => w.time - a.life!.seen <= STALE,
  rouse(w, a) {
    if (a.life!.fight || a.reaction || a.task || (a.job && a.job.status !== "done")) return;
    if (adrift(w, a)) { settle(w, a); nearLost(); }
    a.life!.seen = w.time;
  },
  // a guard of their own town (any will do for a traveller), who is really about (not one left waiting where the golem last saw them)
  answers: (w, guard, from) => (awake(guard) || blind(guard)) && (!from.person?.zone || guard.person!.zone === from.person.zone) && w.time - guard.life!.seen <= STALE,
  openDoor(w, a) {
    const duty = a.life!.duty;
    if (a.reaction || a.life!.fight || !awake(a) || rooted(a.life!)) return false;
    start(w, a, "asked", ["open", "answer"]);
    a.life!.duty = duty; // (somebody hiding in there goes back to it)
    return true;
  },
  refuge: refugeOf,
  shelter(w, a, at, seconds) {
    // (a duty that lapses when they think it is safe)
    a.life!.duty = { act: "indoors", area: a.area, x: at.x, y: at.y, until: w.day + seconds / DAY_SECONDS, label: HIDING };
  },
};
registerReactor(FOLK_KIND, folkReactor);

/** After the golem, and has lost it. */
function blind(a: Actor): boolean { const F = a.life!.fight; return !!F && F.unseen > PURSUIT.grip; }

/**
 * A house to run into, away from what is at `from`: their own if they can make it, else the nearest that is somebody's.
 * Never one the golem would be at before them, and never a shop: anybody can walk into a shop. (Whoever hides in a house
 * bolts its door: sim/homes.ts: barred.) The answer is where in it they go to ground: well away from the door.
 */
function refugeOf(w: World, a: Actor, from: { x: number; y: number }): { x: number; y: number } | null {
  if (roomOf(w, a) !== a.person!.origin || a.life!.duty || archetypeOf(a).construct || !indoorsAtHome(a)) return null;
  const area = getArea(w, a.area), own = lodging(a);
  let best: House | null = null, cost = Infinity;
  for (const h of housesOf(area)) {
    if (h.zone !== a.person!.zone || !isHome(h.id)) continue;
    const s = doorOut(h), d = Math.hypot(s.x - a.x, s.y - a.y), g = Math.hypot(s.x - from.x, s.y - from.y), c = d - (h.id === own ? 140 : 0);
    if (c >= cost || d > REACT.hideWithin || g < 56 || g < d * 0.8) continue;
    best = h; cost = c;
  }
  if (!best) return null;
  const door = doorIn(best), far = [...spotsIn(area, best.id)].sort((p, q) => Math.hypot(q.x - door.x, q.y - door.y) - Math.hypot(p.x - door.x, p.y - door.y)).slice(0, 3);
  const at = far[Math.floor(H(w, a.id, 23) * far.length)] ?? door;
  return nearestFree(area, at.x, at.y, [], [8, 4]) ?? door;
}

// ---------------------------------------------------------------- ticking
/** Advance the townsfolk (stepWorld calls this). Everyone in the player's area is simulated, in the street and behind every door; anyone else waits. */
export function tickFolk(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  const here = pl.area, people = actorsWho(w, isFolk);
  // (who is beside whom is looked up in a grid while they take their turns: world/presence.ts)
  openNear(w, here);
  try {
    for (const a of people) {
      const { x, y } = a;
      tickOne(w, a, pl, here, dt);
      if (a.x !== x || a.y !== y) movedFrom(w, a, x, y);
    }
  } finally { closeNear(); }
  // a body that turned under a glance held from before takes the glance back: heads never turn round to the back
  for (const a of people) if (a.life!.head) a.life!.head = naturalHead(a.facing, a.life!.head);
}

/** One person's turn: whatever has the first claim on them, and their routine if nothing has. */
function tickOne(w: World, a: Actor, pl: Actor, here: string, dt: number) {
  const L = a.life!;
  // An assigned task or order is the ordinary work system's (stepWorld ticks it): it outranks the routine.
  if (a.task || (a.job && a.job.status !== "done")) { a.reaction = null; L.post = null; L.relieving = null; L.state = "busy"; L.pose = a.moving ? "walk" : "stand"; L.seen = w.time; return; }
  if (L.fight) {
    // aggroed: until they give it up (sim/pursuit.ts) or the golem falls. A door between them is no end to it
    if (!golemDead(pl)) { tickFight(w, a, dt); L.seen = w.time; }
    else calm(a);
    return;
  }
  // a goblin with the golem on its mind: sim/goblins.ts has it
  if (L.raid) { L.seen = w.time; return; }
  // reacting to the golem (sim/reactions.ts): the routine waits, wherever it has taken them
  if (a.reaction) { tickReaction(w, a, dt); L.seen = w.time; return; }
  // on a journey: sim/travel.ts has the rest of their day
  if (a.journey) { L.seen = w.time; return; }
  if (a.area === here) {
    // LOD (sim/lod.ts): far from the player (a settlement nobody is near) a person is abstract. They are not stepped
    // and hold nothing that needs advancing: the hour says where they are, and the STALE rule below sets them down
    // there the first time they are stepped again.
    const tier = w.lod ? lodTier(w, a, pl) : "active";
    if (tier === "far") { w.lod!.counts.far++; return; }
    if (adrift(w, a)) settle(w, a);
    L.seen = w.time;
    if (a.area === here && isFolk(a)) {
      if (!w.lod) tickPerson(w, a, dt);
      else {
        // in view every tick; near on the near beat, in pieces no coarser than maxStep
        const due = lodDue(w, a, tier, dt, true);
        if (due > 0) stepIn(w, due, (s) => { if (a.area === here && isFolk(a)) tickPerson(w, a, s); });
      }
    }
  // gone down some stair after the golem, and left there: back in their own place once it has come away
  } else if (here === a.person!.origin && w.time - L.seen > STALE && zoneAwake(w, a.person!.zone)) { settle(w, a); L.seen = w.time; }
}

/**
 * LOD catch-up (sim/step.ts: CATCH_UP): the people of an area the player has just come back into are set down where
 * the hour says, as the first tick there would (the same STALE rule), before anything is drawn.
 */
export function folkCatchUp(w: World, area: { id: string }) {
  const pl = player(w);
  for (const a of actorsIn(w, area.id)) {
    if (!(isFolk(a) || isKeeper(a)) || a.area !== area.id || a.task || (a.job && a.job.status !== "done")) continue;
    if (w.lod && pl && lodTier(w, a, pl) === "far") continue; // asleep: nobody is near their part of it
    if (!adrift(w, a)) continue;
    if (isKeeper(a)) keeperCatchUp(w, a); else { settle(w, a); a.life!.seen = w.time; }
  }
}

/** Put somebody down somewhere else, wherever they were and whatever they were at (sim/justice.ts). */
export function setDown(w: World, a: Actor, area: string, x: number, y: number) {
  leavePlace(w, a);
  if (a.reaction) a.reaction = null;
  moveTo(w, a, area, x, y); calm(a); a.life!.seen = w.time;
}
function moveTo(w: World, a: Actor, area: string, x: number, y: number) {
  getArea(w, area);
  if (a.area !== area) presenceChanged(); else nearLost();
  a.area = area; a.x = x; a.y = y; a.vx = 0; a.vy = 0; a.moving = false;
  if (a.life) a.life.on = null;
}
/** Nobody has stepped them lately: the hour says where they are. */
const adrift = (w: World, a: Actor) => w.time - a.life!.seen > STALE;
function resetLeg(L: Life) { L.path = []; L.goal = null; L.chat = null; L.attend = 0; L.wait = 0; L.dawdled = false; L.carry = false; L.relieving = null; }

/** The street side of a room's door. Undefined for out of doors. */
const streetSide = (area: Area, room: string) => { const h = houseById(area, room); return h && doorOut(h); };
/** Open ground at (or by) a point, in the street: a way drawn straight across a town goes over its roofs. */
function inStreet(area: Area, x: number, y: number): { x: number; y: number } {
  const h = houseUnder(area, x, y), p = h ? doorOut(h) : { x, y };
  return nearestFree(area, p.x, p.y, [], [8, 4]) ?? p;
}

/**
 * Set someone down where the hour says: at the place of what they are doing now, doing it; or, if this block began
 * so recently they could not have got there yet, in the street on the way there from where they were before.
 */
export function settle(w: World, a: Actor) {
  const L = a.life!, plan = planAt(w, a), area = getArea(w, desiredArea(a, plan)), want = desiredRoom(w, a, plan);
  leavePlace(w, a);
  resetLeg(L);
  const astray = a.area !== area.id;
  if (astray) moveTo(w, a, area.id, area.start.x, area.start.y); // (until something better is known of them, below)
  nearLost();
  L.plan = plan.key; L.act = plan.act;
  L.home = undefined; L.stir = 0;
  L.post = null; L.heldFrom = null; L.handover = 0;
  // a stop partway through a roving block, so a patrol is not always at its first post
  L.visit = Math.floor((w.day - plan.startDay) * DAY_SECONDS / 14) + Math.floor(H(w, a.id, 9) * 7);
  if (plan.trip) { L.step = shopStepAt(plan, w.day).index; L.beat = Math.floor(H(w, a.id, 20) * 5); }
  // arriving finds the gates manned, whoever was on them last
  const gate = plan.post ? spotById(area, plan.post, zoneFor(a, area)) : undefined;
  if (gate) {
    a.x = gate.x; a.y = gate.y; a.facing = gate.facing;
    L.post = gate.id; L.spot = gate.id; L.room = area.id; L.goal = { x: gate.x, y: gate.y, facing: gate.facing }; L.state = "do"; L.pose = "stand"; L.wait = 1 + H(w, a.id, 13) * 4;
    return;
  }
  if (plan.route && plan.act === "patrol") L.leg = Math.floor((w.day - plan.startDay) * DAY_SECONDS / 14) + Math.floor(H(w, a.id, 9) * 7);
  const g = nextGoal(w, a, area, plan);
  L.spot = g?.spot ?? null; L.room = g?.room ?? null;
  if (!g) {
    // nowhere free: where they are, unless that is behind somebody else's door
    if (roomOf(w, a) !== want) { const at = inStreet(area, a.x, a.y); a.x = at.x; a.y = at.y; }
    L.state = "idle"; L.pose = "stand";
    return;
  }
  // only just started, and a walk away: still on the way, out of the one door and not yet in at the other
  const since = (w.day - plan.startDay) * DAY_SECONDS, prev = plan.key === "duty" ? null : planAt(w, a, plan.startDay - 0.0005), was = prev && desiredRoom(w, a, prev);
  if (prev && prev.key !== "duty" && was && (was !== want || !houseById(area, want))) {
    const from = streetSide(area, was) ?? nextGoal(w, a, area, prev), to = streetSide(area, want) ?? g;
    const travel = from ? Math.hypot(to.x - from.x, to.y - from.y) / speedOf(a) : 0;
    if (from && since < travel) {
      const f = Math.max(0, since / Math.max(travel, 0.001)), at = inStreet(area, from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f);
      a.x = at.x; a.y = at.y; L.state = "idle"; L.spot = null; L.pose = "stand"; L.step = -1; L.beat = 0;
      return;
    }
  }
  a.x = g.x; a.y = g.y; a.facing = g.facing;
  if (plan.act === "keep") { takeCounter(w, a); return; }
  if (upstairs(a, plan)) { L.state = "indoors"; L.pose = "stand"; return; }
  L.goal = { x: g.x, y: g.y, facing: g.facing }; L.state = "do";
  const s = stopFor(w, a, plan);
  L.pose = s.pose; L.wait = s.wait * (0.3 + H(w, a.id, 13) * 0.7);
  if (livingIn(w, a, plan)) { L.home = homeStepAt(w, a)?.key; takePlace(w, a); }
  aimSideOn(w, a);
}
/** Is this the end of their day at the foot of the stairs: they live over a shop or a hall, and are out of sight up there? */
const upstairs = (a: Actor, plan: Plan) => (plan.act === "sleep" || plan.act === "indoors") && plan.key !== "duty" && !homeRoom(a) && indoorsAtHome(a);

function speedOf(a: Actor): number {
  const arch = archetypeOf(a), night = a.life!.act === "patrol" ? 0.85 : 1;
  const F = a.life!.fight;
  if (F) return F.pace;
  if (a.reaction) return arch.speed * dial(a.person!, "speed") * haste(a.reaction) * (a.riding ? RIDDEN : 1);
  const march = a.life!.act === "post" && !a.life!.post ? 1.5 : 1; // going to relieve a gate: no strolling
  if (a.journey) return Math.max(ROAD_PACE, arch.speed * dial(a.person!, "speed")); // (whoever goes on a journey can walk)
  return arch.speed * dial(a.person!, "speed") * night * march * (a.life!.act === "errand" || a.life!.act === "keep" ? 1.15 : 1);
}

/** Nobody on a journey is slower on their feet than this (px/s), whoever they are: the others would have to wait for them. */
const ROAD_PACE = 17;
/** A horse is this much quicker than whoever is on it. */
const RIDDEN = 1.9;
/** How much faster than their walk a reaction takes them. */
const haste = (R: ReactionState) => (R.steps[0] === "attend" || R.steps[0] === "seeout" || R.steps[0] === "comeout" || R.steps[0] === "brief" ? REACT.stride : R.steps[0] === "shadow" ? 1.25 : R.stimulus === "noise" && !R.urgent ? REACT.inquire : REACT.run);

/** Going at a run: after the golem, or away from it (view/actors.ts draws it). */
export const isRunning = (a: Actor) => a.moving && (!!a.life?.fight || !!a.reaction) && Math.hypot(a.vx, a.vy) > archetypeOf(a).speed * 1.6;

/** One person, one step: follow the plan, walk, stop, talk, notice the golem, make way. */
function tickPerson(w: World, a: Actor, dt: number) {
  const L = a.life!, area = getArea(w, a.area), plan = holdPost(w, a, planAt(w, a), dt), want = desiredRoom(w, a, plan), room = roomOf(w, a);
  L.glance = Math.max(0, L.glance - dt); L.cool = Math.max(0, L.cool - dt); L.chatCool = Math.max(0, L.chatCool - dt);
  if (L.duty && L.duty.until <= w.day) L.duty = null;
  if (L.glance <= 0) L.head = null;
  a.moving = false;

  // a new block: leave what they were doing (a chat ends politely, a load is set down)
  if (L.plan !== plan.key) {
    const wasIndoors = L.state === "indoors";
    if (L.chat) endChat(w, a);
    L.plan = plan.key; L.act = plan.act; resetLeg(L); L.step = -1; L.beat = 0;
    if (plan.route && plan.act === "patrol") L.leg = nearestLeg(a, area, plan.route);
    if (wasIndoors && upstairs(a, plan)) { L.state = "indoors"; return; }
    L.state = "idle"; L.spot = null;
  }
  if (L.state === "indoors") return;

  // the golem came up to them: they have had their say, and look after it for a moment
  if (L.attend > 0) {
    L.attend -= dt;
    const pl = player(w);
    faceToward(a, pl.x, pl.y);
    if (!rooted(L)) L.pose = L.attend > ATTEND.look ? "chat" : "stand";
    if (L.attend <= 0) L.state = L.goal ? "do" : "idle";
    return;
  }
  if (L.chat) { tickChat(w, a, dt); noticeGolem(w, a, area); makeWay(w, a, area, dt); return; }
  // in the shop: the visit moves on to its next step by the clock (the shelves, the counter, the fire...)
  if (plan.trip && room === want) {
    const st = shopStepAt(plan, w.day);
    if (st.index !== L.step) { L.step = st.index; L.beat = 0; if (L.state !== "aside") { L.state = "idle"; L.spot = null; L.path = []; } }
  }

  // at home the evening moves on by the clock too (sim/homes.ts). Once abed they stay there until it is time to be up:
  // the few minutes a day's own jitter moves the clock by are no reason to rise
  if (livingIn(w, a, plan)) {
    const st = homeStepAt(w, a);
    if (st && st.key !== L.home && !(L.pose === "lie" && L.on && st.phase === "before")) {
      L.home = st.key; L.beat = 0;
      if (L.state !== "aside") { L.state = "idle"; L.spot = null; L.path = []; }
    }
  }

  // somewhere else entirely (down a stair after the golem): back by the way that leads there
  const home = desiredArea(a, plan);
  if (home !== a.area) {
    const door = portalsOf(area).find((p) => p.to.area === home && portalOpen(w, p));
    if (!door) { settle(w, a); return; }
    const gx = door.x + door.w / 2, gy = door.y + door.h - 1;
    if (!L.goal || L.goal.x !== gx || L.goal.y !== gy) { L.goal = { x: gx, y: gy, facing: door.dir as Facing }; L.spot = null; L.path = []; L.state = "walk"; }
    const r = walk(w, a, area, dt);
    if (r === "stuck") { settle(w, a); return; }
    if (r === "arrived" || Math.hypot(a.x - gx, a.y - gy) < 6) {
      const out = getArea(w, home), op = portalById(out, door.to.portal), at = op ? portalArrival(op) : { x: out.start.x, y: out.start.y, facing: "down" as Facing };
      moveTo(w, a, out.id, at.x, at.y); a.facing = at.facing; resetLeg(L); L.spot = null; L.state = "idle"; L.seen = w.time;
    }
    return;
  }

  switch (L.state) {
    case "idle": {
      const g = nextGoal(w, a, area, plan);
      if (!g && plan.act === "shop") L.spot = null; // no place free at this step: nothing held while they look again
      if (g && L.on && g.spot === L.on) { L.spot = L.on; L.state = "do"; const s = stopFor(w, a, plan); L.pose = s.pose; L.wait = s.wait; break; } // (in it already)
      if (!g) { L.state = "do"; const s = stopFor(w, a, plan); L.pose = s.pose === "lie" ? "stand" : s.pose; L.wait = s.wait; aimSideOn(w, a); break; }
      L.goal = { x: g.x, y: g.y, facing: g.facing }; L.spot = g.spot; L.room = g.room ?? null; L.path = []; L.state = "walk"; L.dawdled = false;
      break;
    }
    case "walk": {
      const r = walk(w, a, area, dt);
      if (r === "arrived") { arrive(w, a, plan); if (!isFolk(a)) return; } // (behind the counter: sim/shops.ts has them)
      else if (r === "stuck") { L.visit++; L.leg = (L.leg ?? 0) + 1; L.state = "do"; L.pose = "stand"; L.wait = 1.5; L.goal = null; L.spot = null; }
      break;
    }
    case "aside": {
      const r = walk(w, a, area, dt);
      if (r !== "moving") { L.state = L.goal ? "do" : "idle"; L.wait = Math.max(L.wait, 1.2); L.pose = "stand"; L.path = []; }
      break;
    }
    case "do": {
      L.wait -= dt;
      fidget(w, a, plan, dt);
      // the post is free: step up to it at once
      if (L.relieving && !sentryAt(w, a, L.relieving)) { L.relieving = null; L.state = "idle"; break; }
      if (L.post && !archetypeOf(a).construct) {
        const pl = player(w);
        if (pl.area === a.area && Math.hypot(pl.x - a.x, pl.y - a.y) < 48 && Math.hypot(pl.vx, pl.vy) > 6) mutter(w, a, "sentry_golem", 0.6);
      }
      if (L.wait <= 0) {
        // a pause on the way (a dawdle, a chat, a step aside), not the stop: carry on, so a stool's pose is only ever
        // taken at the stool (it used to be struck wherever the pause was: sitting on the cobbles)
        if (L.goal && Math.hypot(L.goal.x - a.x, L.goal.y - a.y) > 3) { L.state = "idle"; break; }
        if (plan.act === "post" && plan.post) {
          // stepped off it (made way for something): back to the post. On it: the next of a sentry's moments
          const s = spotById(area, plan.post, zoneFor(a, area));
          L.visit++;
          if (L.post !== plan.post || !s || Math.hypot(s.x - a.x, s.y - a.y) > 3) L.state = "idle";
          else { const n = stopFor(w, a, plan); L.pose = n.pose; L.wait = n.wait; }
          break;
        }
        if (livingIn(w, a, plan)) {
          // the next beat of whatever they are at: another place to sweep, or the same place and the next pose
          L.beat = (L.beat ?? 0) + 1;
          if (homeRoams(w, a) || !L.spot) { L.visit++; L.state = "idle"; break; }
          const s = stopFor(w, a, plan), at = placeIn(area, a, L.spot, room), pool = homeMutter(w, a);
          L.pose = s.pose; L.wait = s.wait;
          if (at && L.glance <= 0 && !L.on) a.facing = at.facing;
          if (pool && L.pose !== "lie") mutter(w, a, pool, 0.16);
          break;
        }
        if (plan.act === "work" && L.spot?.startsWith("work.haul")) {
          // hauling: pick a load up here, carry it to the next pile, set it down there
          L.carry = !L.carry; L.visit++; L.state = "idle";
        } else if (plan.act === "lamps" && L.spot?.startsWith("lamp:")) {
          const hour = wrapHour((w.day - Math.floor(w.day)) * 24), lamp = lampRound(a, area, hour, plan.route).find((l) => `lamp:${l.id}` === L.spot);
          if (lamp && lamp.at > hour + 0.01) { L.wait = 0.4; break; } // early: hold the pole up until it is time
          L.state = "idle"; L.visit++;
        } else if (plan.act === "shop") shopBeat(w, a, area, plan);
        else if (ROVING[plan.act] || plan.key === "duty") { L.visit++; if (plan.act === "patrol") L.leg = (L.leg ?? 0) + 1; L.state = "idle"; }
        else if (plan.at && !L.spot) { L.visit++; L.state = "idle"; } // nowhere was free: look again
        else { const s = stopFor(w, a, plan); L.pose = s.pose; L.wait = s.wait; L.visit++; if (plan.act !== "sleep" && roll(w, a) < 0.25) L.state = "idle"; }
      }
      break;
    }
  }
  noticeGolem(w, a, area);
  if (L.state === "do" || (L.state === "walk" && (plan.act === "wander" || plan.act === "errand"))) seekChat(w, a, plan);
  makeWay(w, a, area, dt);
}

function arrive(w: World, a: Actor, plan: Plan) {
  const L = a.life!, g = L.goal!;
  a.facing = g.facing;
  if (plan.act === "keep") { takeCounter(w, a); return; }
  if (upstairs(a, plan)) { L.state = "indoors"; L.pose = "stand"; L.carry = false; return; }
  if (plan.act === "post" && plan.post) {
    if (L.spot?.startsWith("relief:")) L.relieving = plan.post;
    else if (L.post !== plan.post) {
      L.post = plan.post; L.relieving = null;
      if (!archetypeOf(a).construct) emit(w, { t: "folkSay", folk: a.id, line: fromPool(w, a, wordsOf(a, "relief_on")) });
    }
  }
  const s = stopFor(w, a, plan);
  L.state = "do"; L.pose = s.pose; L.wait = s.wait;
  if (livingIn(w, a, plan)) takePlace(w, a);
  // a hunter faces out into the wood, a lamplighter up at the lamp
  if (plan.act === "hunt") a.facing = roll(w, a) < 0.5 ? "left" : "right";
}

/** Small life at a stop: looking about, shifting weight, a quirk now and then. */
function fidget(w: World, a: Actor, plan: Plan, dt: number) {
  const L = a.life!;
  if (L.glance > 0) return;
  const quiet = L.pose === "stand" || L.pose === "lean" || L.pose === "sit" || L.pose === "warm";
  if (!quiet) return;
  // a look about, every so often (by a hash of time, so it is deterministic and unsynchronised)
  const tick = Math.floor((w.time + H(w, a.id, 21) * 9) / 3.2);
  if (Math.floor((w.time - dt + H(w, a.id, 21) * 9) / 3.2) !== tick) {
    const r = H(w, a.id, 4000 + tick);
    L.head = r < 0.3 ? turn(a.facing, 1) : r < 0.6 ? turn(a.facing, -1) : null;
    if (L.head) L.glance = 0.8 + r * 1.6; // held a moment (until the glance runs out), not for a single frame
    const quirk = traitsOf(a.person!).find((t) => t.quirk)?.quirk;
    if (L.pose === "stand" && quirk === "stretch" && r > 0.92) { L.pose = "stretch"; L.wait = Math.max(L.wait, 1.4); }
    if (plan.act === "gather" && r > 0.55) L.pose = L.pose === "stand" ? "drink" : "stand";
  }
}

// ---------------------------------------------------------------- walking
/** Follow the goal: plan a path (string-pulled), walk it at the person's pace, steer round the golem and others. */
export function walk(w: World, a: Actor, area: Area, dt: number): "arrived" | "moving" | "stuck" {
  const L = a.life!, aim = L.goal;
  if (L.on) { leavePlace(w, a); L.goal = aim; } // (up from the chair, out of the bed: beside it, and then on)
  const g = L.goal;
  if (!g) return "arrived";
  if (Math.hypot(g.x - a.x, g.y - a.y) < 1.5) { a.x = g.x; a.y = g.y; return "arrived"; }
  // somebody is standing where they are going: beside them is near enough (not for a gate, a door or a chase)
  if (L.act !== "post" && !L.fight && !a.reaction && L.spot && !L.on && Math.hypot(g.x - a.x, g.y - a.y) < 13) {
    const b = actorsNear(w, a.area, g.x, g.y, 6).find((o) => o !== a && !o.moving && Math.hypot(o.x - g.x, o.y - g.y) < 6 && bodied(o) && touching(a, o));
    if (b && !isExclusiveAt(area, a, L.spot)) { L.goal = { x: a.x, y: a.y, facing: g.facing }; L.path = []; return "arrived"; }
  }
  const grid = navGrid(area, a);
  if (!L.path.length) {
    // A stale waypoint or an off-centre aisle can defeat the tile route.
    const nearby = () => {
      const path = localPath(a, g, grid.free);
      return path && { path, partial: false };
    };
    // (going about their business they come in at the door of a house, and think where to go in there once they are through it)
    const there = a.reaction || L.fight ? null : houseUnder(area, g.x, g.y), by = there && roomOf(w, a) !== there.id ? doorIn(there, nearDoor(there, a.x, a.y)) : null;
    const leg = by && planPath(w, a, { x: by.x, y: by.y, range: 2 }, false);
    const planned = leg ? { path: leg.partial ? leg.path : [...leg.path, by!], partial: true }
      : (L.stall ? nearby() : null) ?? planPath(w, a, { x: g.x, y: g.y, range: 2 }, false) ?? (L.stall ? null : nearby());
    if (!planned) return "stuck";
    let raw = planned.path;
    if (!planned.partial && L.room && (L.act === "shop" || L.act === "tavern")) raw = roundTheCounter(w, a, area, L.room, g, raw) ?? raw;
    // (a leg of a long walk ends at a waypoint on the way: only the last leg ends at the goal itself)
    L.path = smooth({ x: a.x, y: a.y }, planned.partial ? raw : [...raw, { x: g.x, y: g.y }], grid.free);
  }
  let speed = speedOf(a);
  // a pause mid-walk now and then: stop, look about, carry on (idlers more, the brisk never)
  if (!L.dawdled && L.state === "walk" && L.path.length > 3 && L.act !== "post") {
    L.dawdled = true;
    if (roll(w, a) < 0.12 * dial(a.person!, "dawdle") && L.act !== "lamps" && L.act !== "keep") { L.state = "do"; L.pose = "stand"; L.wait = 1.5 + roll(w, a) * 2.5; L.goal = g; resumeAfter(L); return "moving"; }
  }
  // ease in and out
  const remaining = L.path.reduce((s, p, i) => s + Math.hypot(p.x - (i ? L.path[i - 1].x : a.x), p.y - (i ? L.path[i - 1].y : a.y)), 0);
  if (remaining < 10) speed *= 0.55 + remaining / 22;
  if (L.act === "hunt" && remaining < 36) speed *= 0.5; // stalking the last stretch
  // (what they could cover on paving: rougher ground spends more of it to the px)
  let budget = speed * dt;
  const start = { x: a.x, y: a.y };
  const avoid = obstacles(w, a, budget);
  while (L.path.length && budget > 0.01) {
    const p = L.path[0], dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy);
    if (d < 0.001) { L.path.shift(); continue; }
    let ux = dx / d, uy = dy / d;
    // steer: something in the way ahead (the golem, a worker, another person) -> veer to the side it is not on
    for (const o of avoid) {
      const ox = o.x - a.x, oy = o.y - a.y, ahead = ox * ux + oy * uy, side = ox * -uy + oy * ux;
      if (d > 4 && ahead > 0 && ahead < o.r + 10 && Math.abs(side) < o.r) {
        const k = side > 0 ? -1 : 1, nx = ux + -uy * k * 0.9, ny = uy + ux * k * 0.9, n = Math.hypot(nx, ny);
        // Only veer once, and keep the next corner reachable after the sidestep.
        const offset = Math.min(2, budget);
        const sideStep = { x: a.x + nx / n * offset, y: a.y + ny / n * offset };
        if (grid.free(sideStep.x, sideStep.y) && sweptFree(sideStep, p, grid.free)) {
          ux = nx / n; uy = ny / n; break;
        }
      }
    }
    const pace = groundSpeed(area, a.x, a.y), step = Math.min(d, budget * pace, 2), nx = a.x + ux * step, ny = a.y + uy * step;
    if (grid.free(nx, ny)) { a.x = nx; a.y = ny; }
    else {
      // the veer would clip something: take the plain step instead (or, standing inside a seat's box, just go)
      const sx = a.x + dx / d * step, sy = a.y + dy / d * step;
      if (grid.free(sx, sy) || !grid.free(a.x, a.y)) { a.x = sx; a.y = sy; }
      // Replan from here instead of oscillating along the face of a prop.
      else { L.path = []; break; }
    }
    budget -= step / pace;
    if (Math.hypot(p.x - a.x, p.y - a.y) < 0.001) L.path.shift();
    a.facing = faceTo(dx, dy);
  }
  const moved = Math.hypot(a.x - start.x, a.y - start.y);
  if (moved > 0.001) { a.moving = true; a.vx = (a.x - start.x) / dt; a.vy = (a.y - start.y) / dt; L.phase += moved * 0.26; L.pose = "walk"; L.stall = 0; }
  // treading on the spot (every way on clips something): give up on this leg after a moment, and the caller thinks again
  else if ((L.stall = (L.stall ?? 0) + dt) > 0.45) { L.stall = 0; L.path = []; return "stuck"; }
  if (!L.path.length) {
    if (Math.hypot(g.x - a.x, g.y - a.y) < 3) { a.x = g.x; a.y = g.y; return "arrived"; }
    return "moving"; // replan next step
  }
  return "moving";
}
/**
 * Customers keep to their side of a counter: a way that would cut behind it, past the keeper, goes round by the end
 * of the queue instead (two legs). Null: the way is fine as it is, or there is no other.
 */
function roundTheCounter(w: World, a: Actor, area: Area, room: string, g: { x: number; y: number }, raw: { x: number; y: number }[]): { x: number; y: number }[] | null {
  const k = spotById(area, "keeper", room), via = spotById(area, "queue.2", room);
  if (!k || !via) return null;
  const behind = (p: { x: number; y: number }) => Math.abs(p.x - k.x) < 44 && p.y < k.y + 6 && p.y > k.y - 30;
  if (behind(a) || behind(g) || !raw.some(behind)) return null;
  const first = findPath(w, a, { x: via.x, y: via.y, range: 2 }, false);
  if (!first || first.some(behind)) return null;
  const at = { x: a.x, y: a.y };
  a.x = via.x; a.y = via.y;
  const second = findPath(w, a, { x: g.x, y: g.y, range: 2 }, false);
  a.x = at.x; a.y = at.y;
  if (!second || second.some(behind)) return null;
  return [...first, { x: via.x, y: via.y }, ...second];
}

function resumeAfter(L: Life) { L.spot = L.spot; /* the pause keeps the goal; "do" ends -> idle -> same goal is chosen again */ L.visit--; }

/**
 * What there is to steer round in the next `reach` px walked: another person, or (wider) the golem, a worker, an animal.
 * Only what is within 23 px ahead and 13 to the side is ever steered round (walk), so no further than that is looked,
 * from wherever the step may take them.
 */
function obstacles(w: World, a: Actor, reach: number) {
  const out: { x: number; y: number; r: number }[] = [];
  for (const b of actorsNear(w, a.area, a.x, a.y, Math.min(50, 30 + reach * 2))) {
    if (b === a) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (isFolk(b)) { if (b.life!.state !== "indoors" && d < 30) out.push({ x: b.x, y: b.y, r: 6 }); }
    else if (d < 50) out.push({ x: b.x, y: b.y - 2, r: 13 });
  }
  return out;
}

/** The golem walks at someone standing in its way: they step aside, to the side they are already on. */
function makeWay(w: World, a: Actor, area: Area, dt: number) {
  const L = a.life!;
  if (L.state === "walk" || L.state === "aside" || L.pose === "lie" || SEATED.has(L.pose)) return;
  for (const b of actorsNear(w, a.area, a.x, a.y, 16)) {
    if (b === a || isFolk(b)) continue;
    // (stopped short against them it is hardly moving, but it is plain enough where it means to go: sim/bodies.ts)
    const lean = b.id === w.playerId ? pressedBy(w, a) : null, bx = lean ? lean.dx * 40 : b.vx, by = lean ? lean.dy * 40 : b.vy;
    const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy), v = Math.hypot(bx, by);
    if (d > 16 || v < 6 || (dx * bx + dy * by) <= 0 || !clearLine(area, a.x, a.y, b.x, b.y)) continue;
    const free = navGrid(area, a).free;
    const ux = bx / v, uy = by / v, side = dx * -uy + dy * ux >= 0 ? 1 : -1;
    for (const k of [side, -side]) {
      const tx = a.x + -uy * k * 16, ty = a.y + ux * k * 16;
      const f = nearestFree(area, tx, ty, [], [8, 4]);
      // (somewhere they can step straight to: the nearest free ground can be the far side of a wall)
      if (f && sweptFree(a, f, free) && Math.hypot(f.x - b.x - bx * 0.3, f.y - b.y - by * 0.3) > (lean ? 9 : 12)) {
        if (L.chat) endChat(w, a);
        const keep = L.goal;
        L.path = [{ x: f.x, y: f.y }]; L.state = "aside";
        L.goal = { x: f.x, y: f.y, facing: faceTo(b.x - f.x, b.y - f.y) };
        L.spot = keep ? L.spot : null;
        L.head = gazeAt(a.facing, -dx, -dy); L.glance = 1.2;
        return;
      }
    }
  }
  void dt;
}

// ---------------------------------------------------------------- noticing the golem
const UNEASY = { range: 88, react: "wary" as const };
export function noticeGolem(w: World, a: Actor, area: Area) {
  const L = a.life!, pl = player(w);
  if (isHostile(w, a)) return; // (it does more than glance: sim/goblins.ts)
  if (pl.area !== a.area || L.pose === "lie") return;
  // (whoever has something against it watches it from further off, and gives it room, whatever they are like otherwise)
  const n = grudge(w, a) ? UNEASY : traitsOf(a.person!).find((t) => t.notice)?.notice ?? { range: 52, react: "glance" as const };
  const range = archetypeOf(a).age === "young" ? Math.max(n.range, 80) : n.range;
  const dx = pl.x - a.x, dy = pl.y - a.y, d = Math.hypot(dx, dy);
  if (d > range || isHome(roomOf(w, a)) || !clearLine(area, a.x, a.y, pl.x, pl.y)) return; // (in somebody's house it gets more than a glance: sim/homes.ts: finds)
  // a glance follows the golem as far as the neck turns (stepping aside too: the body walks away, the eyes stay on it)
  if (L.glance > 0) { L.head = gazeAt(a.facing, dx, dy); return; }
  if (L.cool > 0 || L.state === "aside") return;
  const r = roll(w, a);
  L.glance = 1.4 + r * 2; L.cool = 7 + r * 10; L.head = gazeAt(a.facing, dx, dy);
  if (L.state !== "do" && L.state !== "idle") return;
  const quirk = traitsOf(a.person!).find((t) => t.quirk)?.quirk;
  // standing about: turn to look properly; the young and the friendly wave
  if (L.pose === "stand" || L.pose === "lean" || L.pose === "browse") {
    a.facing = faceTo(dx, dy); L.head = null;
    if ((quirk === "wave" || archetypeOf(a).age === "young") && d < 70 && r < 0.6) { L.pose = "wave"; L.wait = Math.max(L.wait, 1.6); }
  }
  if (n.react === "wary" && d < 34 && !L.post) {
    const f = nearestFree(area, a.x - dx / d * 18, a.y - dy / d * 18, [], [8, 4]);
    if (f) { L.path = [f]; L.goal = { x: f.x, y: f.y, facing: faceTo(dx, dy) }; L.state = "aside"; }
  } else if (n.react === "approach" && d > 30 && (L.act === "wander" || L.act === "socialize" || L.act === "camp") && L.state === "do") {
    const f = nearestFree(area, pl.x - dx / d * 26, pl.y - dy / d * 26, [], [8, 4]);
    if (f) { L.path = [f]; L.goal = { x: f.x, y: f.y, facing: faceTo(dx, dy) }; L.state = "aside"; L.wait = 3; }
  }
}

// ---------------------------------------------------------------- talking among themselves
function seekChat(w: World, a: Actor, plan: Plan) {
  const L = a.life!;
  const home = atHome(w, a), room = roomOf(w, a);
  if (!(SOCIAL[plan.act] || home) || archetypeOf(a).construct || L.chatCool > 0 || L.chat || L.pose === "lie" || L.relieving || L.handover) return;
  const reach = home ? 72 : L.state === "walk" ? 22 : 36; // (across a table, or the kitchen)
  for (const b of actorsNear(w, a.area, a.x, a.y, reach)) {
    if (b === a || !isFolk(b)) continue;
    const M = b.life!;
    if (b.reaction || M.fight || M.raid || archetypeOf(b).construct || a.person!.tribe !== b.person!.tribe) continue;
    if (M.chat || M.state === "indoors" || M.chatCool > 0 || M.attend > 0 || M.pose === "lie" || M.relieving || M.handover || !(SOCIAL[M.act] || atHome(w, b)) || roomOf(w, b) !== room) continue;
    if (M.state !== "do" && !(M.state === "walk" && (M.act === "wander" || M.act === "errand"))) continue;
    if (inLine(L) || inLine(M)) continue; // nobody holds up the queue at a counter
    const p = 0.35 * dial(a.person!, "chatty") * dial(b.person!, "chatty");
    if (roll(w, a) > p) { L.chatCool = 3 + roll(w, a) * 4; return; }
    // what they say: an exchange for where they are and who they are (content/talk.ts), never the one either had last;
    // with none that fits, the old talk in pictograms
    const ex = pickExchange(w, a, b, stirred(w, a, b) ? "uproar" : (!home && wordBetween(w, a, b)) || talkContext(w, a, b));
    const len = ex ? 90 : (4 + roll(w, a) * 6) * Math.sqrt(dial(a.person!, "chatty") * dial(b.person!, "chatty"));
    for (const [x, y, sp] of [[a, b, true], [b, a, false]] as [Actor, Actor, boolean][]) {
      const X = x.life!;
      if (X.state === "walk") { X.state = "do"; X.wait = ex ? 0.8 : len + 1; X.visit--; }
      X.chat = { with: y.id, t: len, turn: ex ? 0.4 : 0.4 + (sp ? 0 : 1.2), speaker: sp, ex: ex?.id, i: 0, lead: sp, pose: null };
      faceToward(x, y.x, y.y);
      if (X.pose === "walk" || X.pose === "browse") X.pose = "stand";
    }
    return;
  }
}

function tickChat(w: World, a: Actor, dt: number) {
  const L = a.life!, c = L.chat!, b = actorById(w, c.with);
  // the other side is a townsperson in the same talk, or (over a counter) the keeper serving them
  if (!b || b.area !== a.area || (isKeeper(b) ? b.keeper!.with !== a.id : !b.life?.chat)) { endChat(w, a); return; }
  c.t -= dt; c.turn -= dt;
  faceToward(a, b.x, b.y);
  if (c.ex) {
    // an exchange: the lead says (or cues) the next line when the last has had its time, so the bubbles come in turn
    if (c.lead && c.turn <= 0) nextLine(w, a, b);
    if (!L.chat) return;
  } else if (c.turn <= 0) {
    c.speaker = !c.speaker; c.turn = 1.3 + roll(w, a) * 1.2;
    if (c.speaker) {
      const topics = archetypeOf(a).topics, mood = traitsOf(a.person!).find((t) => t.quirk === "whistle" || t.quirk === "sigh");
      const icon: ChatIcon = roll(w, a) < 0.2 ? (mood?.quirk === "sigh" ? "ask" : "laugh") : topics[Math.floor(roll(w, a) * topics.length)];
      emit(w, { t: "folkChat", folk: a.id, icon });
    }
  }
  const sitting = rooted(L);
  if (!sitting && L.pose !== "drink") L.pose = !c.speaker ? "stand" : c.pose && c.pose !== "chat" ? c.pose : c.turn > 0.5 ? "chat" : "stand";
  if (c.t <= 0) endChat(w, a);
}

/** Something has happened, and one of them at least knows it: that is what they talk about, as often as not. */
const stirred = (w: World, a: Actor, b: Actor) => (grudge(w, a) > 0 || grudge(w, b) > 0) && roll(w, a) < 0.8;

/** Word gets round: hearing of it from someone who has something against the golem, the other is uneasy about it too. */
function gossip(w: World, a: Actor, b: Actor) {
  if (grudge(w, a) && !grudge(w, b)) bear(w, b, "told");
  else if (grudge(w, b) && !grudge(w, a)) bear(w, a, "told");
  shareFacts(w, a, b);
}

function endChat(w: World, a: Actor) {
  const L = a.life!, c = L.chat, b = c ? actorById(w, c.with) : undefined;
  // the exchange is remembered by both sides: the next one is another
  if (c?.ex) { L.lastEx = c.ex; if (b?.life) b.life.lastEx = c.ex; if (b?.keeper) b.keeper.lastEx = c.ex; if (b) gossip(w, a, b); }
  L.chat = null; L.chatCool = 10 + roll(w, a) * 14;
  if (c && TALK_POSES.includes(L.pose)) L.pose = "stand";
  if (b?.life?.chat?.with === a.id) { b.life.chat = null; b.life.chatCool = 10 + roll(w, b) * 14; if (TALK_POSES.includes(b.life.pose)) b.life.pose = "stand"; }
}

/** Poses struck while saying something: let go of when the talk ends. */
const TALK_POSES: FolkPose[] = ["chat", "pay", "point", "nod", "shake"];
/** How long a line is given before the next (seconds): the host shows its bubble for as long, so bubbles never overlap within a talk. */
export const sayTime = (line: string) => 1.4 + line.length * 0.055;
const TURN_GAP = 0.3;

/** Where two people are talking (content/talk.ts: TalkContext): it picks what they have to say. */
function talkContext(w: World, a: Actor, b: Actor): TalkContext {
  const A = a.life!, B = b.life!, room = roomOf(w, a);
  if (isHome(room)) return "home";
  if (A.spot?.startsWith(BOARD.spots) || B.spot?.startsWith(BOARD.spots)) return "board";
  if (room === FOLK_INTERIORS.tavern.room || A.act === "gather" || A.act === "tavern") return "ale";
  if (room !== baseRoom(a)) return "shop";
  if (archetypeOf(a).habitat === "forest" || (archetypeOf(a).habitat === "camp" && A.act === "camp")) return "camp";
  if (archetypeOf(a).garb === "watch" || archetypeOf(b).garb === "watch") return "watch";
  if (A.state === "walk" || B.state === "walk") return "pass";
  if (A.spot?.includes("well") || B.spot?.includes("well")) return "well";
  return "meet";
}

const whoFits = (who: Who | undefined, x: Actor) => {
  if (!who) return true;
  const arch = x.person?.archetype, traits = x.person?.traits ?? [];
  if (who.arch && !(arch && who.arch.includes(arch))) return false;
  if (who.trait && !who.trait.some((t) => traits.includes(t))) return false;
  return !who.not?.some((t) => t === arch || traits.includes(t));
};

/**
 * The exchange two people have in a context: one whose sides they fit, by weight (the talkative lean to the longer
 * ones, the reserved to the shorter), and never the one either of them had last. `b` may be a keeper (a deal).
 */
export function pickExchange(w: World, a: Actor, b: Actor, ctx: TalkContext, maxLines = 99): ExchangeDef | null {
  const last = [a.life?.lastEx, b.life?.lastEx, b.keeper?.lastEx];
  const tongue = peopleOf(a.person!.archetype);
  if (b.person && peopleOf(b.person.archetype) !== tongue) return null; // (nothing to say to each other)
  const chatty = Math.min(2, Math.max(0.5, Math.sqrt(dial(a.person!, "chatty") * (b.person ? dial(b.person, "chatty") : 1))));
  for (const c of ctx === "meet" || ctx.startsWith("deal.") ? [ctx] : [ctx, "meet" as TalkContext]) {
    const rows = EXCHANGES.filter((e) => (e.people ?? "human") === tongue && e.ctx.includes(c) && e.lines.length <= maxLines && !(e.camp && campCleared(w, e.camp)) && whoFits(e.a, a) && whoFits(e.b, b) && !last.includes(e.id));
    const weight = (e: ExchangeDef) => (e.weight ?? 1) * (e.lines.length > 2 ? chatty : 1 / chatty);
    let k = roll(w, a) * rows.reduce((s, e) => s + weight(e), 0);
    for (const e of rows) { k -= weight(e); if (k < 0) return e; }
    if (rows.length) return rows[rows.length - 1];
  }
  return null;
}

/** One of a pool of lines, never the one this person said last. */
function fromPool(w: World, sp: Actor, pool: string[]): string {
  const L = sp.life;
  if (!L || !pool.length) return pool[0] ?? "...";
  let i = Math.floor(roll(w, sp) * pool.length);
  if (pool[i] === L.lastSay) i = (i + 1) % pool.length;
  L.lastSay = pool[i];
  return pool[i];
}

/** A line of an exchange as said: the speaker's own line or answer for an @token, names and the hour's greeting filled in. */
export function sayLine(w: World, sp: Actor, to: Actor, raw: string, a: Actor, b: Actor): string {
  const given = (x: Actor) => (x.person?.name ?? "FRIEND").split(" ")[0];
  const traits = sp.person?.traits ?? [];
  let s = raw;
  if (raw === "@say") s = fromPool(w, sp, sp.person ? peerLines(sp.person.archetype, traits, sp.life?.act) : []);
  else if (raw === "@re") s = fromPool(w, sp, REACTIONS[traits.find((t) => REACTIONS[t]) ?? "DEFAULT"]);
  else if (raw === "@gripe") s = fromPool(w, sp, GRIPES);
  else if (raw === "@news") s = fromPool(w, sp, NEWS);
  return s.replace("{a}", given(a)).replace("{b}", given(b)).replace("{you}", given(to)).replace("{hail}", hail(hourOf(w.day)));
}

/** The lead says, or cues the other side to say, the next line of their exchange; after the last, they part. */
function nextLine(w: World, a: Actor, b: Actor) {
  const c = a.life!.chat!, ex = EXCHANGE_BY_ID[c.ex!], ln = ex?.lines[c.i ?? 0];
  if (!ln) { endChat(w, a); return; }
  const sp = ln[0] === "a" ? a : b, to = sp === a ? b : a, text = sayLine(w, sp, to, ln[1], a, b), pose = (ln[2] ?? null) as FolkPose | null;
  c.i = (c.i ?? 0) + 1; c.turn = sayTime(text) + TURN_GAP; c.speaker = sp === a; c.pose = sp === a ? pose : null;
  const bc = b.life?.chat;
  if (bc) { bc.speaker = sp === b; bc.pose = sp === b ? pose : null; bc.turn = c.turn; }
  if (isFolk(sp)) {
    // the pictogram of what it is about: what the host shows when the talk is far off or the street is already full of words
    const topics = archetypeOf(sp).topics, mood = traitsOf(sp.person!).find((t) => t.quirk === "whistle" || t.quirk === "sigh");
    const icon: ChatIcon = pose === "pay" ? "coin" : roll(w, sp) < 0.2 ? (mood?.quirk === "sigh" ? "ask" : "laugh") : topics[Math.floor(roll(w, sp) * topics.length)];
    emit(w, { t: "folkChat", folk: sp.id, icon });
  }
  emit(w, { t: "folkSay", folk: sp.id, to: to.id, line: text });
}

/** A pool of things said to oneself, as this one's own people say them where they have a way of their own. */
const wordsOf = (a: Actor, pool: string): string[] => MUTTERS[`${peopleOf(a.person!.archetype)}.${pool}`] ?? MUTTERS[pool];

/** A word to oneself (content/talk.ts: MUTTERS), now and then, never the same twice running. */
function mutter(w: World, a: Actor, pool: string, chance = 0.2) {
  const L = a.life!, lines = wordsOf(a, pool);
  if (!lines || L.chatCool > 0 || L.chat) return;
  if (roll(w, a) > chance * Math.min(1.5, dial(a.person!, "chatty"))) return;
  const line = lines[Math.floor(roll(w, a) * lines.length)];
  if (line === L.lastSay) return;
  L.lastSay = line; L.chatCool = 8 + roll(w, a) * 8;
  emit(w, { t: "folkSay", folk: a.id, line });
}

// ---------------------------------------------------------------- in a shop
/** The customer's place at a counter and the queue behind it, front to back. */
const COUNTER_LINE = ["customer", "queue.1", "queue.2"];
const VISIT_KINDS: Spot["kind"][] = ["browse", "idle", "seat"];
const inLine = (L: Life) => L.act === "shop" && !!L.spot && COUNTER_LINE.includes(L.spot);
/** The grumpy shake their heads where others nod; the cheerful nod where others shake theirs. */
function moodPose(a: Actor, pose: FolkPose): FolkPose {
  const t = a.person!.traits;
  return pose === "nod" && t.includes("grumpy") ? "shake" : pose === "shake" && t.includes("cheerful") ? "nod" : pose;
}

/**
 * Where the visit's step puts someone in the shop: a place at the shelves (theirs for the step: chosen by hash, never
 * one somebody holds), or at the counter: the customer's place if it is free, else the first free place in the queue
 * (they move up as it clears; nobody jumps it). Once their deal is done they drift off and leave the counter to the next.
 */
function shopGoal(w: World, a: Actor, area: Area, plan: Plan): Goal | null {
  const L = a.life!;
  if (!plan.trip) return null;
  const room = FOLK_INTERIORS[plan.trip.shop].room, st = shopStepAt(plan, w.day), spots = spotsIn(area, room), held = claimed(w, a, room);
  const done = !!st.step.deal && L.dealt === plan.key;
  let s: Spot | undefined;
  if (st.step.at[0] === "counter" && !done) {
    for (const id of COUNTER_LINE) {
      const q = spots.find((x) => x.id === id);
      if (q && (id === L.spot || !held.has(id))) { s = q; break; }
    }
  } else {
    const want = done ? st.step.after ?? ["browse", "idle."] : st.step.at;
    const fits = (x: Spot) => VISIT_KINDS.includes(x.kind) && want.some((p) => x.id.startsWith(p));
    const own = L.spot ? spots.find((x) => x.id === L.spot) : undefined;
    if (own && fits(own)) s = own;
    else {
      const list = spots.filter((x) => fits(x) && !held.has(x.id));
      const salt = 7000 + (plan.day % 1000) * 17 + plan.trip.n * 31 + st.index * 7 + (done ? 3 : 0);
      if (list.length) s = list[Math.floor(H(w, a.id, salt) * list.length)];
    }
  }
  if (!s) return null;
  const f = nearestFree(area, s.x, s.y, [], [8, 4]) ?? s;
  return { x: f.x, y: f.y, facing: s.facing, spot: s.id };
}

/** A beat at a place in a shop: the pose and how long it is held. At the counter and in the queue the beats are short. */
function shopStop(w: World, a: Actor, plan: Plan, r: number): { pose: FolkPose; wait: number } {
  const L = a.life!;
  if (!plan.trip || !L.spot || roomOf(w, a) !== FOLK_INTERIORS[plan.trip.shop].room) return { pose: "stand", wait: 1.5 + r * 1.5 };
  if (COUNTER_LINE.includes(L.spot)) return { pose: "stand", wait: 1 + r * 0.8 };
  if (L.spot.startsWith("seat")) return { pose: "sit", wait: 6 + r * 6 };
  const st = shopStepAt(plan, w.day);
  const poses: FolkPose[] = st.step.deal && L.dealt === plan.key ? ["stand", "browse", "nod", "browse"] : st.step.poses;
  const pose = moodPose(a, poses[(L.beat ?? 0) % poses.length]);
  return { pose, wait: pose === "nod" || pose === "shake" ? 1.5 : pose === "point" ? 1.9 : 2.6 + r * 2.2 };
}

/** The end of a beat in a shop: move up the queue, be served, leave the counter, or strike the next pose (and mutter). */
function shopBeat(w: World, a: Actor, area: Area, plan: Plan) {
  const L = a.life!;
  L.beat = (L.beat ?? 0) + 1;
  if (!plan.trip || !L.spot) { L.state = "idle"; return; } // nowhere was free: look again
  const st = shopStepAt(plan, w.day);
  if (L.spot.startsWith("queue.")) { if (a.person!.traits.includes("grumpy")) mutter(w, a, "queue", 0.3); L.state = "idle"; return; }
  if (L.spot === "customer") {
    if (st.step.deal && L.dealt !== plan.key) {
      const k = keeperOf(w, FOLK_INTERIORS[plan.trip.shop].room);
      // (a keeper who has been killed serves nobody: no queueing for them)
      if (!k) { L.dealt = plan.key; L.spot = null; L.state = "idle"; return; }
      if (keeperReady(k)) {
        // served: the exchange over the counter (the keeper is its other side)
        L.dealt = plan.key;
        // (only one there is time left for: nobody walks out in the middle of a haggle)
        const ex = pickExchange(w, a, k, `deal.${st.step.deal}`, Math.floor((plan.endDay - w.day) * DAY_SECONDS / 2.9));
        if (ex) { L.chat = { with: k.id, t: 90, turn: 0.5, speaker: false, ex: ex.id, i: 0, lead: true, pose: null }; keeperServe(k, a.id); a.facing = "up"; L.pose = "stand"; L.wait = 0.4; return; }
      } else { L.pose = "stand"; L.wait = 1; return; } // the keeper is at the shelves: wait
    }
    L.spot = null; L.state = "idle"; // done here: the counter is the next customer's
    return;
  }
  const s = shopStop(w, a, plan, roll(w, a)), here = placeIn(area, a, L.spot, roomOf(w, a));
  L.pose = s.pose; L.wait = s.wait;
  if (here && L.glance <= 0 && !rooted(L)) a.facing = here.facing; // back to the shelf after a look at the golem
  if (st.step.mutter && s.pose !== "sit") mutter(w, a, st.step.mutter);
}

// ---------------------------------------------------------------- the golem talks to them
/** After the talk they go on looking at it for a moment, the last `look` seconds of it in silence; whoever wants nothing to do with it is off sooner. */
export const ATTEND = { civil: 1.6, cold: 0.8, look: 1.3 };

/**
 * The `folkTalk` effect: they stop, turn to the golem and say something about it (the host shows it in the dialogue
 * window). It cannot answer and they know it, so it is never a conversation: content/talk.ts, golemLines.
 */
/** What somebody on a journey says of it, every other time (sim/journeys.ts). */
function roadLines(w: World, a: Actor): string[] | null {
  const L = a.life!, P = a.journey && L.talks % 2 === 0 ? w.travel?.out.find((q) => q.key === a.journey) : undefined, lines = P && tripLines(w.seed, P.key, P.t);
  return lines?.length ? lines : null;
}

export function folkTalk(w: World, by: Actor, targetId: string | undefined) {
  const a = targetId ? actorById(w, targetId) : undefined;
  if (!a || !isFolk(a) || a.area !== by.area || !folkPresent(a)) return;
  const L = a.life!;
  if (L.fight || L.raid || a.reaction || isHostile(w, a)) return; // mid-fight, or busy with what the golem just did: nothing to say
  // spoken to in somebody's kitchen, or in their sleep: that is how they find out it is there
  if (isHome(roomOf(w, a)) && !excused(w)) { if (L.pose === "lie") wake(w, a, by); else faceToward(a, by.x, by.y); finds(w, a); return; }
  if (L.chat) endChat(w, a);
  const arch = archetypeOf(a), held = grudge(w, a), M = a.recall;
  // one that has a voice for it: a talk, not a remark (content/dialogue.ts)
  if (arch.dialogue) {
    L.talks++; L.attend = ATTEND.civil; L.glance = 0; L.cool = 12;
    faceToward(a, by.x, by.y); a.moving = false; L.pose = "stand";
    applyDialogueEffect(w, by, { op: "talk" }, { kind: "folk", x: a.x, y: a.y, actorId: a.id });
    return;
  }
  const watchful = arch.reactions === "watch" || arch.construct ? w.time < Math.max(M?.waryUntil ?? 0, M?.warnedUntil ?? 0) : false;
  const own = natureOf(a)?.lines;
  // what it did has not been forgotten: a guard tells it to move along, anyone else wants nothing to do with it
  const cold = watchful ? own?.shadow ?? COMMON_LINES.shadow : held >= 2 ? own?.refuse ?? COMMON_LINES.refuse : undefined;
  if (cold && !watchful) a.recall = { ...M, level: STIMULI.dread.severity, until: w.time + ATTEND.cold }; // (they say it, and then they go)
  const jailer = excused(w) && L.duty?.label === "jailer";
  const pool = cold ?? (jailer ? JAILER_TALK : awareLines(w, a)) ?? roadLines(w, a) ?? golemLines(a.person!.archetype, a.person!.traits, L.act, L.talks), order = H(w, a.id, 5000);
  let line = pool[inTurn(pool.length, order, L.talks)];
  // (what they are doing changes what there is to say: still never the same thing twice running)
  if (line === L.lastSay) line = pool[inTurn(pool.length, order, L.talks + 1)];
  L.talks++; L.lastSay = line;
  L.attend = cold ? ATTEND.cold : ATTEND.civil; L.glance = 0; L.cool = 12;
  // (at once, not at their next step: the world stops while the window is up, and nobody is left in mid-stride)
  faceToward(a, by.x, by.y); a.moving = false;
  if (!rooted(L)) L.pose = "chat";
  spokenTo(w, by, a);
  emit(w, { t: "folkSpoke", actor: by.id, folk: a.id, line, mood: !cold ? "puzzled" : watchful ? "stern" : "afraid" });
}

/** Give someone a duty that outranks their routine (the seam for contracts and recruitment). */
export function assignDuty(a: Actor, duty: Duty | null) {
  if (!isFolk(a)) return;
  a.life!.duty = duty;
}

/** "ALDRIC KEMP - LABOURER": the name and what they are, for notes and the scan. */
export const folkLabel = (a: Actor) => `${a.person!.name} - ${archetypeOf(a).title}`;

// ---------------------------------------------------------------- helpers
export function faceTo(dx: number, dy: number): Facing {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}
const ROT: Facing[] = ["up", "right", "down", "left"];
const turn = (f: Facing, k: number): Facing => ROT[(ROT.indexOf(f) + k + 4) % 4];
const STEP: Record<Facing, [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };

// ---------------------------------------------------------------- heads
// A head turns a quarter turn either way from the body and no further, as a neck does. With four facings a head
// looks where the body faces (null) or to one side of it, never the other way from it.
/** The head as it can be on a body facing `facing`: null (straight ahead) for the body's own facing and the one behind it. */
export function naturalHead(facing: Facing, head: Facing | null | undefined): Facing | null {
  return !head || head === facing || head === turn(facing, 2) ? null : head;
}
/** Where the head turns to look at something (dx, dy) away: at it, within a quarter turn; if it is behind, over the shoulder on its side. */
export function gazeAt(facing: Facing, dx: number, dy: number): Facing | null {
  const want = faceTo(dx, dy);
  if (want !== turn(facing, 2)) return naturalHead(facing, want);
  const side = turn(facing, 1), [sx, sy] = STEP[side];
  return dx * sx + dy * sy >= 0 ? side : turn(facing, -1);
}
/** Poses struck sitting down. */
export const SEATED: ReadonlySet<FolkPose> = new Set<FolkPose>(["sit", "eat", "sup", "mend", "book", "play", "rein", "ride"]);
/** Seated, or warming at the fire: the body keeps to its place and only the head turns. */
const rooted = (L: Life) => SEATED.has(L.pose) || L.pose === "warm" || L.pose === "lie";
/** Turn to someone: a standing body faces them; a seated one keeps its seat and turns its head as far as it goes. */
function faceToward(a: Actor, x: number, y: number) {
  const L = a.life!;
  if (rooted(L)) L.head = gazeAt(a.facing, x - a.x, y - a.y);
  else { a.facing = faceTo(x - a.x, y - a.y); L.head = null; }
}
/** A drawn bow is held side-on (folkArt.ts draws the aim in profile): a hunter facing the camera, or away, turns to a side. */
function aimSideOn(w: World, a: Actor) {
  if (a.life!.pose === "aim" && a.facing !== "left" && a.facing !== "right") a.facing = H(w, a.id, 6000 + a.life!.visit) < 0.5 ? "left" : "right";
}
export { TS as FOLK_TS };
