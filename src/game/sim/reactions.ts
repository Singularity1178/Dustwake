// NPC reactivity (sim): who notices what the golem does, what they decide, and carrying it out. No DOM, no
// Math.random: every choice is a hash of the world seed, the NPC and the clock.
//
// The system knows nothing of any particular NPC. A kind of actor joins it by registering a `Reactor`
// (sim/reactors.ts: how it stops, turns, runs and goes back to its day); what it makes of things is its profile
// (content/reactions.ts). Townsfolk are the first (sim/folk.ts).
//
// A reaction is a chain of steps on the actor (`Actor.reaction`), worked through one at a time. `Actor.recall` is
// what stays with them after: a warning given, something already shrugged off, how badly the golem has frightened
// them (sim/memory.ts). Both are saved.
//
// A reaction does not stop at a door. Somebody struck in a shop runs out of it, and finds one of the watch in the
// street; the watch come in by the same door (sim/doors.ts). "Here", all through this, is the same ROOM (world/rooms.ts):
// one house's floor, or out of doors. They are stepped wherever they are until it is over.
import {
  ASK, CHORUS, COMMON_LINES, OWNED_ZONES, REACT, REACTION_PROFILES, RESPONSE, SETTLED_ZONES, SOUNDS, STIMULI,
  type Outcome, type ReactionProfile, type ReactionStep, type Sound, type Stimulus,
} from "../content/reactions";
import { hash01 } from "../content/daycycle";
import type { ChatIcon } from "../content/folk";
import type { Area } from "../world/area";
import { actorById, emit, getArea, player, type Actor, type World } from "../world/world";
import { zoneAt } from "../world/zones";
import { actorsIn } from "../world/presence";
import { doorIn, doorMid, doorOut, doorsOf, houseById, houseUnder, roomAt } from "../world/houses";
import { TS } from "../content/tiles";
import type { House, HouseDoor } from "../map";
import { actorsInRoom, roomOf, sameRoom } from "../world/rooms";
import { nearestFree } from "./collision";
import { golemDead } from "./combat";
import { doorstep, farSide, goThrough, isRoom, wayById, wayIn, wayOut, type Way } from "./doors";
import { inCell } from "./justice";
import { lodTier } from "./lod";
import { bear, gravityOf, isNews, lastSaw, learnWarrant, newWarrant, warrantOf } from "./memory";
import { clearLine, clearReach, inSight } from "./senses";
import { isHome } from "../content/homes";
import { atHome, boltDoor, homeRoom, wake, wakeAll } from "./homes";
import { circleOf, sayWanted, settlementOf } from "./renown";
import { LISTENERS, REACTORS, type Lead } from "./reactors";

type Point = { x: number; y: number };

export interface ReactionState {
  stimulus: Stimulus;
  /** What is left to do; the first is being done now. */
  steps: ReactionStep[];
  /** Seconds into the current step. */
  t: number;
  /** World time of the thing they are reacting to. */
  since: number;
  /** Taken off their way (fled or ran): their day starts afresh afterwards, instead of carrying on where it stopped. */
  moved: boolean;
  /** A noise: where it came from. */
  at?: Point;
  /** Something seen: where the golem was then. It is what they report, and onlookers who see them run look back there. */
  from?: Point;
  /** Where they themselves last saw the golem since: what they watch, and run from. */
  eye?: Point;
  /** Something other than the golem that they are running from (an actor). */
  threat?: string;
  /** Somebody died of it. */
  grave?: boolean;
  /** Told of a noise: places still to check, and whether this is one of them. */
  sweeps?: number; sweeping?: boolean;
  /** Going to a call for help: they run, not stroll. */
  urgent?: boolean;
  /** Fleeing, reporting or investigating: where to. */
  to?: Point | null;
  /** Leaving the room they are in: by which door (null: they are not, undefined: not thought about yet at this step). */
  out?: string | null;
  /** It happened in a room they have since got out of: its door, as a way in from the street (sim/doors.ts). It is where they send the watch. */
  inside?: string;
  /** The house the golem was in when they set about getting it out of there: it has gone when it is out of that one. */
  site?: string;
  /** Seeing it out: where they stand, out of its way (null: nowhere). */
  aside?: Point | null;
  /** The room they were in when it began. */
  room?: string;
  /** Reporting: who they are making for, and anyone they found no way to. Answering: who is asking. */
  guard?: string | null;
  tried?: string[];
  /** Answering: they have said what they know. */
  told?: boolean;
  /** Telling it to get out of their house: how many times they have said so. It has gone since, and they know it. */
  said?: number; left?: boolean;
  /** The watch: sent here by a report of something nobody was hurt by, to put a stop to it (`attend`, and looking about once there). */
  called?: boolean;
  /** They have run from it, and how many times they have had to run again. */
  fled?: boolean; again?: number;
  /** Keeping an eye on it: seconds since they had it in view. */
  lost?: number;
}

export interface Recall {
  /** A warning given to the golem: when, and until when it counts. */
  warnedAt?: number; warnedUntil?: number;
  /** Something shrugged off: nothing of this severity or less stirs them until `until`. */
  level?: number; until?: number;
  /** Noises heard lately, when the last one counted, and until when they pay no more mind to any. */
  heard?: number; heardAt?: number; deafUntil?: number;
  /** When they last got out of a chase's way, and when something running past last caught their eye. */
  boltedAt?: number; noticedAt?: number;
  /** What they hold against the golem, and until when (sim/memory.ts). */
  grudge?: { level: number; until: number };
  /** When the watch last asked them about it, and when they last called out where it went (sim/asking.ts). */
  askedAt?: number; calledAt?: number;
  /** The watch: they know it on sight until then, and keep an eye on it until later still; and when they last did. */
  wantedUntil?: number; waryUntil?: number; shadowedAt?: number;
  /** ...and how bad the thing was that it is wanted for. */
  wantedLevel?: number;
  /** ...in which settlement, and until when (World.day) they remember that it resisted arrest (sim/memory.ts: Warrant). */
  wantedZone?: string; resistUntil?: number;
  /** How many comrades they still mean to go and tell of it. */
  toTell?: number;
}

export const natureOf = (a: Actor): ReactionProfile | undefined => {
  const r = REACTORS.get(a.kind);
  return r ? REACTION_PROFILES[r.profile(a)] : undefined;
};
/** Their profile, or null for an actor who does not react or cannot take anything in just now. */
export const profileOf = (w: World, a: Actor): ReactionProfile | null =>
  (REACTORS.get(a.kind)?.alert(w, a) ? natureOf(a) ?? null : null);

/** Can `a` see the golem right now? False for anyone who can take nothing in. */
export function seesGolem(w: World, a: Actor): boolean {
  const pl = player(w);
  if (pl.area !== a.area) return false;
  const p = profileOf(w, a);
  return !!p && inSight(getArea(w, a.area), a, REACTORS.get(a.kind)!.gaze(a), p.sight, pl.x, pl.y);
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** Is this one in the golem's room with it (or both of them out of doors)? */
const withIt = (w: World, a: Actor) => sameRoom(w, a, player(w));
export const roll = (w: World, a: Actor, what: string) => hash01(`${w.seed}:${a.id}:${what}`, Math.floor(w.time * 60));

/** What has been said lately, and where. */
const voices = new WeakMap<World, { step: string; area: string; x: number; y: number; t: number }[]>();

/**
 * Has someone nearby just said this? Either way this one is now counted as part of it, so that a line of people
 * strung out further than one voice carries still says it once.
 */
function alreadySaid(w: World, a: Actor, step: string): boolean {
  const live = (voices.get(w) ?? []).filter((v) => w.time - v.t < REACT.hush && v.t <= w.time);
  const by = live.find((v) => v.step === step && v.area === a.area && Math.hypot(v.x - a.x, v.y - a.y) <= REACT.chorus);
  live.push({ step, area: a.area, x: a.x, y: a.y, t: by?.t ?? w.time });
  voices.set(w, live);
  return !!by;
}

/** Say one of their lines for `step` (and `stimulus`) aloud, with `fill` put in for its {TOKENS}. False if there is none. */
export function sayFor(w: World, a: Actor, step: string, stimulus?: Stimulus, to?: Actor, fill?: Record<string, string>): boolean {
  const own = natureOf(a)?.lines as Record<string, string[] | undefined> | undefined;
  const common = COMMON_LINES as Record<string, string[] | undefined>;
  // (what they have to say of the thing itself, theirs or anyone's, before what they say of anything)
  const keys = stimulus ? [`${step}.${stimulus}`, step] : [step];
  const pool = own?.[keys[0]] ?? common[keys[0]] ?? own?.[step] ?? common[step];
  if (!pool?.length || (CHORUS.has(step) && alreadySaid(w, a, step))) return false;
  let line = pool[Math.floor(roll(w, a, `say.${step}`) * pool.length)];
  for (const [k, v] of Object.entries(fill ?? {})) line = line.replace(`{${k}}`, v);
  emit(w, { t: "folkSay", folk: a.id, ...(to ? { to: to.id } : {}), line, urgent: true });
  return true;
}

const icon = (w: World, a: Actor, i: ChatIcon) => emit(w, { t: "folkChat", folk: a.id, icon: i });

// ---------------------------------------------------------------- what happened
export interface GolemDeed {
  /** Where a slam's fists landed, if it was a slam. */
  strike?: Point;
  /** How near the fist someone must be to have been hit, px. Default REACT.struck. */
  struck?: number;
  /** Where the things it harvested stand. */
  harvested?: Point[];
  /** Where something that belongs to a settlement was broken, struck or taken apart (a labour golem, a bench, a lamp). */
  property?: Point;
  /** Where one of a flock was struck. */
  livestock?: Point;
  /** Somebody is there with it whose it is (a traveller's horse, a wagon), so it counts on the open road too. */
  owned?: boolean;
  /** The house's wall (or door, or window) the blow went into. */
  wall?: Point;
  /** How many the slam killed: they are no longer there to count as struck, but it was an attack all the same. */
  killed?: number;
  /** The blow landed on stone or masonry: louder than a thud on the ground. */
  broke?: boolean;
}

/**
 * The golem did something. Everyone who can take it in is given the worst of it that reaches them and that their
 * kind cares about: a slam that fells a town tree is one deed, not two. Whoever cannot see the golem may hear it.
 */
export function witness(w: World, area: Area, deed: GolemDeed) {
  const pl = player(w);
  if (golemDead(pl) || inCell(w)) return; // (in the cell its jailer sees to it: sim/justice.ts)
  // everyone out here can be hit and makes a crowd; only the alert among them take anything in
  const people = actorsIn(w, area.id).filter((a) => a.area === area.id && !!REACTORS.get(a.kind)?.present(w, a));
  const at = deed.strike, room = roomOf(w, pl);
  const from = (a: Actor) => (at ? Math.hypot(a.x - at.x, a.y - at.y) : Infinity);
  // (a wall between the golem and someone keeps the fists off them)
  const hit = new Set(people.filter((a) => from(a) <= (deed.struck ?? REACT.struck) && clearReach(area, pl.x, pl.y, a.x, a.y)));
  const crowd = people.some((a) => from(a) <= REACT.crowd && roomOf(w, a) === room);
  const zoneOf = (p: Point | undefined) => (p ? zoneAt(area, p.x, p.y)?.id ?? "" : "");
  const owned = !!deed.harvested?.some((p) => OWNED_ZONES.includes(zoneOf(p)));
  const theirs = (!!deed.property && !!deed.owned) || SETTLED_ZONES.includes(zoneOf(deed.property)), flock = (!!deed.livestock && !!deed.owned) || SETTLED_ZONES.includes(zoneOf(deed.livestock)), wrecks = SETTLED_ZONES.includes(zoneOf(deed.wall));
  const source = deed.wall ?? at ?? deed.harvested?.[0] ?? deed.property;
  const hurt = hit.size > 0 || !!deed.killed;
  const sounds: Sound[] = [];
  if (at) sounds.push("thud");
  if (deed.harvested?.length || deed.property || deed.wall) sounds.push("harvest");
  if (deed.broke) sounds.push("breaking");
  if (hurt) sounds.push("cry");
  const loud = Math.max(0, ...sounds.map((s) => SOUNDS[s]));
  // nobody sleeps through a blow, or through a crash in their own house
  for (const a of hit) wake(w, a, at);
  if (source) wakeAll(w, area, source, loud);
  for (const a of people) {
    if (!profileOf(w, a)) continue;
    const seen: Stimulus[] = [];
    if (hit.has(a)) seen.push("struck");
    else if (!seesGolem(w, a)) { if (source) hear(w, a, source, loud, hurt); }
    else {
      const close = from(a) <= REACT.notice;
      if (hurt && close) seen.push("assault");
      if (flock) seen.push("livestock");
      if (wrecks) seen.push("wreck");
      if (theirs) seen.push("property");
      if (owned) seen.push("harvest");
      if (close) seen.push(crowd ? "disturbance" : "slam");
    }
    // (what they have seen it do stays with them, whatever they do about it now)
    if (seen[0] === "struck") bear(w, a, "struck");
    else if (seen[0] === "assault") bear(w, a, deed.killed ? "grave" : "assault");
    if (seen.length) consider(w, a, seen);
    if (deed.killed && a.reaction && (seen.includes("assault") || seen.includes("struck"))) a.reaction.grave = true;
    // (one who turned on it just now, on the spot, did so before knowing anybody was dead)
    if (deed.killed && (seen.includes("assault") || seen.includes("struck"))) REACTORS.get(a.kind)!.escalate?.(a, gravityOf("assault", true));
  }
  // those already after it are past taking things in, but not past seeing somebody hurt
  if (hurt) {
    for (const a of people) {
      if (hit.has(a) || (from(a) <= REACT.notice && clearLine(area, a.x, a.y, pl.x, pl.y))) REACTORS.get(a.kind)!.escalate?.(a, gravityOf("assault", !!deed.killed));
    }
  }
  if (hurt && isRoom(area, room)) cryOut(w, area, room, people.filter((a) => roomOf(w, a) === room), !!deed.killed);
  if (source) for (const listen of LISTENERS) listen(w, area.id, source, loud);
}

/**
 * Somebody hurt in a room: whoever is left in there shouts for the watch, and those near its door in the street hear it
 * and come in, up to `want` of them.
 */
function cryOut(w: World, area: Area, room: string, people: Actor[], killed: boolean) {
  let want = killed ? REACT.grave : RESPONSE.struck ?? 1;
  const caller = people.find((a) => !!profileOf(w, a) && !natureOf(a)?.authority && w.actors.includes(a));
  const h = houseById(area, room), way = h && wayIn(h);
  if (!caller || !way) return;
  sayFor(w, caller, "callwatch");
  want -= people.filter((g) => !!REACTORS.get(g.kind)?.lead?.(g)).length;
  summon(w, area, way, want, SOUNDS.cry * REACT.outside, "assault", killed);
}

/** Those of the watch in the street who are within `reach` px of the door `way`, to ordinary ears, come in by it: the nearest `want` of them, to do what `stimulus` calls for (answerTo). */
function summon(w: World, area: Area, way: Way, want: number, reach: number, stimulus: Stimulus, grave = false, since = w.time) {
  const at = doorstep(way);
  const free: Actor[] = [];
  for (const g of [...actorsIn(w, area.id)]) {
    const r = REACTORS.get(g.kind), p = natureOf(g);
    if (!r || !p?.authority) continue;
    if (r.lead?.(g)) { if (g.life?.fight?.door === way.id) want--; continue; }
    if (onCall(g, way.id)) { want--; continue; }
    r.rouse?.(w, g);
    const far = r.posted?.(g) ? REACT.sentry : reach * p.hearing;
    if (g.area === area.id && roomOf(w, g) === area.id && r.alert(w, g) && dist(g, at) <= far) free.push(g);
  }
  const party = free.sort((x, y) => dist(x, at) - dist(y, at) || (x.id < y.id ? -1 : 1)).slice(0, Math.max(0, want));
  send(w, party, { x: at.x, y: at.y, door: way.id, level: gravityOf(stimulus, grave) }, stimulus, grave, since);
}

// ---------------------------------------------------------------- the watch: to have a word, or to fight
/** On their way to, or looking about, the place behind the door `door`, on a call (not after the golem). */
const onCall = (g: Actor, door: string | undefined) => !!g.reaction?.called && !!door && g.reaction.inside === door;

/** One of the watch in the house `room` dealing with a golem there: they have told it to go, or have come in to. */
export const inHand = (w: World, area: Area, room: string, not?: Actor): Actor | undefined =>
  !isHome(room) ? undefined : actorsInRoom(w, area, room).find((g) => {
    const R = g === not || g.life?.fight || !natureOf(g)?.authority ? null : g.reaction;
    return !!R && (!!R.called || R.steps[0] === "seeout" || (R.steps[0] === "warn" && R.steps.includes("seeout")));
  });

/** Has this one a warning to it, still remembered, that is for something before `since`? (Not one it is still being given the time to obey.) */
const defied = (w: World, g: Actor, stimulus: Stimulus, since: number) => {
  const M = g.recall;
  if (M?.warnedUntil === undefined || w.time >= M.warnedUntil || M.warnedAt! >= since - 1e-6) return false;
  return !(stimulus === "trespass" || stimulus === "breakin") || w.time - M.warnedAt! >= REACT.leave;
};

/**
 * What one of the watch does about a thing they are told of: just what they would if they had seen it. Somebody hurt,
 * a warning ignored, or a golem they already want: "attack". Anything they would only warn it for: "call". They go
 * there, and it is told to stop (or to get out), and has the same chance to do it as if they had been standing by.
 */
function answerTo(w: World, g: Actor, stimulus: Stimulus, grave: boolean, since: number): "attack" | "call" {
  const p = natureOf(g), row = p && rowFor(p, stimulus);
  if (grave || !row?.some((o) => o.steps.includes("warn"))) return "attack";
  if (g.recall?.wantedUntil !== undefined && w.time < g.recall.wantedUntil) return "attack";
  return defied(w, g, stimulus, since) ? "attack" : "call";
}

/** Off they go to `at`, each to do what it calls for. If it comes to a fight for one of them it does for them all. */
function send(w: World, party: Actor[], at: Lead, stimulus: Stimulus, grave: boolean, since: number): "attack" | "call" {
  const how = party.some((g) => answerTo(w, g, stimulus, grave, since) === "attack") ? "attack" : "call";
  party.forEach((g, slot) => {
    if (how === "attack") { REACTORS.get(g.kind)!.attack?.(w, g, { ...at, slot, party: party.length }); return; }
    start(w, g, stimulus, ["attend"], undefined, at, at.door);
    Object.assign(g.reaction!, { called: true, since });
  });
  return how;
}

/** Everyone of the watch in earshot of a warning counts it as theirs: it is told once, and has one length of time to do as it is told. */
function warned(w: World, a: Actor) {
  const M = { warnedAt: w.time, warnedUntil: w.time + REACT.warnMemory }, area = getArea(w, a.area), room = roomOf(w, a);
  a.recall = { ...a.recall, ...M };
  for (const g of actorsInRoom(w, area, room)) {
    if (g !== a && natureOf(g)?.authority && !!profileOf(w, g) && dist(g, a) <= REACT.chorus) g.recall = { ...g.recall, ...M };
  }
  // (nobody in the house sleeps through it, either)
  wakeAll(w, area, a, SOUNDS.shout);
  // those sent to the same house with them, and not in at the door yet, are only the second of two
  const h = isHome(room) ? houseById(area, room) : undefined, door = h && wayIn(h).id;
  if (door) for (const g of actorsIn(w, area.id)) if (onCall(g, door)) g.recall = { ...g.recall, ...M };
}

/** Told to get out of this house, and still being given the time to. */
const ordered = (w: World, a: Actor) => isHome(roomOf(w, a)) && a.recall?.warnedAt !== undefined && w.time - a.recall.warnedAt < REACT.leave;

/** Called to something, and there is the golem. */
function onScene(w: World, a: Actor) {
  const R = a.reaction!, pl = player(w);
  R.called = false; R.eye = { x: pl.x, y: pl.y };
  if (isHome(roomOf(w, a))) {
    R.stimulus = "trespass";
    R.steps = a.recall?.warnedUntil !== undefined && w.time < a.recall.warnedUntil && !ordered(w, a) ? ["attack"] : ["warn", "seeout"];
  } else if (a.recall?.warnedAt !== undefined && a.recall.warnedAt >= R.since) R.steps = ["shadow"]; // (it has had its warning for this from somebody)
  else R.steps = [!R.inside && R.from && dist(pl, R.from) <= REACT.covered && R.stimulus !== "trespass" && R.stimulus !== "breakin" ? "warn" : "caution"];
  enter(w, a);
}

/** Is the thing this one has to tell of already being dealt with: one of the watch in the house, or on the way in at its door? */
function dealtWith(w: World, a: Actor): boolean {
  const R = a.reaction!;
  if (R.stimulus !== "trespass" && R.stimulus !== "breakin") return false;
  const area = getArea(w, a.area), here = roomOf(w, a), room = R.inside ? wayById(area, R.inside)?.to : isHome(here) ? here : homeRoom(a);
  return !!(room && inHand(w, area, room)) || actorsIn(w, a.area).some((g) => onCall(g, R.inside));
}

/** One of the watch come to a noise finds the golem there, and somebody it has just hurt: they are told what the noise was. */
function accused(w: World, a: Actor): boolean {
  if (!natureOf(a)?.authority) return false;
  const pl = player(w);
  const by = actorsInRoom(w, getArea(w, a.area), roomOf(w, a)).find((b) => b !== a && !!b.reaction && (b.reaction.stimulus === "struck" || b.reaction.stimulus === "assault") && !b.reaction.threat
    && dist(b, a) <= SOUNDS.shout && dist(b, pl) <= REACT.notice);
  if (!by) return false;
  sayFor(w, by, "accuse", undefined, a);
  start(w, a, "assault", ["attack"]);
  return true;
}

/** The row a profile answers a stimulus with: its own, or the one it falls back on. */
function rowFor(p: ReactionProfile, s: Stimulus | undefined): Outcome[] | undefined {
  for (; s; s = STIMULI[s].fallback) if (p.on[s]) return p.on[s];
  return undefined;
}

function choose(w: World, a: Actor, row: Outcome[]): Outcome {
  let k = roll(w, a, "react") * row.reduce((s, o) => s + o.weight, 0);
  for (const o of row) { k -= o.weight; if (k < 0) return o; }
  return row[row.length - 1];
}

/** Decide what `a` does about what they have just taken in (`seen`: any order). `from`: where it was, if that is not where the golem is now; `inside`: the door it is behind. */
export function consider(w: World, a: Actor, seen: Stimulus[], from?: Point, inside?: string) {
  const p = profileOf(w, a);
  if (!p) return;
  const stimulus = [...seen].sort((x, y) => STIMULI[y].severity - STIMULI[x].severity).find((s) => rowFor(p, s));
  if (!stimulus) return;
  const row = rowFor(p, stimulus)!, level = STIMULI[stimulus].severity, M = a.recall;
  // warned already, and it carries on: whatever else they were doing, that is the end of their patience
  if (row.some((o) => o.steps.includes("warn")) && M?.warnedUntil !== undefined && w.time < M.warnedUntil) {
    // (told to get out of a house, it is given the time it takes to walk out of one)
    if (w.time - M.warnedAt! >= (stimulus === "trespass" ? REACT.leave : REACT.warnGrace)) start(w, a, stimulus, ["attack"], undefined, from, inside);
    // (a comrade has told it: they stand over it together)
    else if (stimulus === "trespass" && (!a.reaction || STIMULI[a.reaction.stimulus].severity < level)) start(w, a, stimulus, ["seeout"]);
    return;
  }
  const now = a.reaction;
  if (now && level <= STIMULI[now.stimulus].severity) return;
  // (nobody shrugs off a golem in their house because they have only just got rid of it)
  if (!now && stimulus !== "trespass" && M?.until !== undefined && w.time < M.until && level <= (M.level ?? 0)) return;
  if (stimulus === "chase" && !p.authority) bear(w, a, "chase");
  if (stimulus === "trespass" && !p.authority) bear(w, a, "trespass");
  // the watch are here and seeing to it: there is nobody to throw out, and nobody to fetch
  const steps = stimulus === "trespass" && !p.authority && inHand(w, getArea(w, a.area), roomOf(w, a)) ? ["defer" as const] : [...choose(w, a, row).steps] as ReactionStep[];
  if (!steps.length) { if (!now) a.recall = { ...a.recall, level, until: w.time + REACT.shrug }; return; }
  // on the way to tell someone and then hit: they still mean to tell
  if (now && now.stimulus !== "noise" && now.steps.includes("report") && !steps.includes("report") && !steps.includes("attack")) steps.push("report");
  start(w, a, stimulus, steps, undefined, from, inside);
}

export function start(w: World, a: Actor, stimulus: Stimulus, steps: ReactionStep[], at?: Point, from?: Point, inside?: string) {
  const r = REACTORS.get(a.kind)!;
  if (!a.reaction) r.begin(w, a);
  const pl = player(w);
  a.reaction = { stimulus, steps, t: 0, since: w.time, room: roomOf(w, a), moved: a.reaction?.moved ?? false, ...(at ? { at: { x: at.x, y: at.y } } : { from: from ? { x: from.x, y: from.y } : { x: pl.x, y: pl.y } }), ...(inside ? { inside } : {}) };
  enter(w, a);
}

/** Something that is not the golem has hurt them (a skeleton): they run from that. */
export function recoilFrom(w: World, a: Actor, threat: Actor) {
  const p = profileOf(w, a);
  if (!p || p.authority || REACTORS.get(a.kind)!.rooted || a.reaction?.steps[0] === "flee") return;
  start(w, a, "struck", ["flee", "recover"], threat);
  if (a.reaction) { a.reaction.threat = threat.id; a.reaction.eye = { x: threat.x, y: threat.y }; }
}

// ---------------------------------------------------------------- what is heard
/** How far off a sound is to `a`, as a share of how far it carries to them: past 1, they do not hear it. */
export function earshot(w: World, a: Actor, at: Point, loud: number): number {
  const p = profileOf(w, a);
  if (!p) return Infinity;
  const open = Math.hypot(a.x - at.x, a.y - at.y) / (loud * p.hearing);
  if (open > 1) return open; // (too far off, wall or no wall)
  return clearLine(getArea(w, a.area), a.x, a.y, at.x, at.y) ? open : open / REACT.muffle;
}

/**
 * `a` cannot see the golem but there is a noise at `at`, carrying `loud` px to ordinary ears. Nearby they go and look.
 * Further off they wonder, and only if it carries on do they go, or tell the watch. Someone who has lately seen what
 * the golem was up to knows what they are hearing, and one of the watch standing a gate leaves it only for a close one.
 * Through a wall (from the street into a house, out of one, or next door) it only makes them look up: going to see is for
 * the watch.
 * `alarm`: somebody is hurt. The watch do not stop to wonder at a scream.
 */
export function hear(w: World, a: Actor, at: Point, loud: number, alarm = false) {
  const d = earshot(w, a, at, loud), now = a.reaction, M = a.recall;
  if (d > 1 || (now && now.stimulus !== "noise")) return;
  if ((M?.until !== undefined && w.time < M.until) || (M?.deafUntil !== undefined && w.time < M.deafUntil)) return;
  const r = REACTORS.get(a.kind)!, rooted = !!r.rooted;
  const close = d <= REACT.close, posted = !!r.posted?.(a);
  if (alarm && natureOf(a)?.authority && !rooted && (close || !posted)) {
    if (!now?.urgent) sayFor(w, a, "cry");
    start(w, a, "noise", ["investigate", "search"], at);
    a.reaction!.urgent = true;
    return;
  }
  const last = M?.heardAt, fresh = last === undefined || w.time - last > REACT.noiseMemory;
  let count = fresh ? 0 : M!.heard ?? 0;
  if (fresh || w.time - last! >= REACT.noiseGap) { count++; a.recall = { ...M, heard: count, heardAt: w.time }; }
  if (now) {
    now.at = { x: at.x, y: at.y };
    const step = now.steps[0];
    // already on the way, or looking about: follow the new sound
    if (now.steps.includes("investigate") || step === "search") {
      if (step === "search") start(w, a, "noise", ["investigate", "search"], at);
      return;
    }
    if (step === "question" || step === "recover" || (step === "report" && !close)) return;
  }
  const area = getArea(w, a.area), apart = roomAt(area, at.x, at.y) !== roomOf(w, a) && !natureOf(a)?.authority;
  const go = !rooted && !apart && (close || (count >= REACT.persist && !posted && (d <= REACT.walk || !!natureOf(a)?.authority || !findGuard(w, a, [], true))));
  if (go) start(w, a, "noise", ["listen", "investigate", "search"], at);
  else if (count >= REACT.persist && !posted && !rooted && !apart) start(w, a, "noise", ["report"], at);
  else if (!now) start(w, a, "noise", ["listen"], at);
  else now.t = 0; // still listening
}

// ---------------------------------------------------------------- carrying it out
/** Steps about the golem being in somebody's house: whose, is kept (`site`), wherever the one it concerns is standing. */
const SITED = new Set<ReactionStep>(["warn", "seeout", "eject", "plead", "defer"]);
/** The first moment of a step: what is said and shown, and what happens at once. */
function enter(w: World, a: Actor) {
  const R = a.reaction!, r = REACTORS.get(a.kind)!, step = R.steps[0];
  const eye = R.eye ?? R.from ?? R.at ?? player(w);
  R.t = 0; R.to = null; R.tried = []; R.out = undefined;
  if (step !== "answer") R.guard = null; // (they are answering whoever they opened the door to)
  if (SITED.has(step) && !R.site) { const at = roomOf(w, player(w)); if (isHome(at)) R.site = at; }
  switch (step) {
    case "stare":
      r.face(a, eye.x, eye.y);
      // a word now and then; otherwise only the look
      if (roll(w, a, "mutter") >= 0.45 || !sayFor(w, a, step, R.stimulus)) icon(w, a, "ask");
      break;
    case "confront":
      r.face(a, eye.x, eye.y); icon(w, a, "ask"); sayFor(w, a, step, R.stimulus);
      break;
    case "warn": case "caution":
      if (step === "warn" && ordered(w, a)) { next(w, a); break; } // (a comrade got the words out first)
      r.rise?.(w, a);
      r.face(a, eye.x, eye.y); icon(w, a, "bang"); sayFor(w, a, step, R.stimulus);
      warned(w, a);
      break;
    case "attend": case "comeout": case "waitout":
      R.said = 0; R.moved = true; r.rise?.(w, a);
      break;
    case "seeout":
      R.moved = true; R.said = 0; r.rise?.(w, a); r.face(a, eye.x, eye.y);
      break;
    case "defer":
      r.rise?.(w, a); r.face(a, eye.x, eye.y); icon(w, a, "bang");
      break;
    case "flee":
      // (what they shout about a golem in the house is for in the house)
      R.moved = true; R.fled = true; icon(w, a, "bang"); sayFor(w, a, step, R.stimulus === "trespass" && !isHome(roomOf(w, a)) ? undefined : R.stimulus);
      break;
    case "cower":
      r.face(a, eye.x, eye.y); r.gesture?.(a, "crouch"); icon(w, a, "bang"); sayFor(w, a, step);
      break;
    case "recover":
      r.face(a, eye.x, eye.y);
      if (roll(w, a, "recover") >= 0.65 || !sayFor(w, a, step, R.stimulus)) icon(w, a, "ask");
      break;
    case "hide":
      R.moved = true; sayFor(w, a, step);
      break;
    case "report":
      R.moved = true; icon(w, a, R.stimulus === "noise" ? "ask" : "bang");
      break;
    case "shadow":
      R.moved = true; r.face(a, eye.x, eye.y); sayFor(w, a, step);
      break;
    case "open":
      R.moved = true; r.rise?.(w, a);
      break;
    case "answer":
      break; // (they turn to whoever is coming: tickReaction)
    case "listen":
      r.face(a, R.at!.x, R.at!.y); icon(w, a, "ask");
      // (a close one sets them straight off, with a word about that instead)
      if (!R.steps.includes("investigate")) sayFor(w, a, inTheHouse(w, a) ? "whosthere" : step);
      break;
    case "brief":
      R.moved = true;
      break;
    case "investigate":
      R.moved = true;
      if (!R.urgent && !R.sweeping) sayFor(w, a, inTheHouse(w, a) ? "whosthere" : step); // (a call has had its own word)
      break;
    case "search":
      icon(w, a, "ask");
      break;
    case "question":
      r.face(a, eye.x, eye.y); icon(w, a, "ask"); sayFor(w, a, step);
      break;
    case "eject": case "plead":
      r.rise?.(w, a); R.said = 0;
      r.face(a, eye.x, eye.y); icon(w, a, "bang"); sayFor(w, a, step);
      wakeAll(w, getArea(w, a.area), a, SOUNDS.shout);
      break;
    case "seeoff":
      R.moved = true; R.said = 0;
      break;
    case "goin":
      R.moved = true; r.rise?.(w, a); sayFor(w, a, step);
      break;
    case "attack":
      if (!r.attack) { next(w, a); break; }
      sayFor(w, a, step, R.stimulus);
      // (gone in at a door before they could turn on it: what they are after is behind that)
      r.attack(w, a, R.inside && !withIt(w, a) && R.from ? { ...R.from, door: R.inside, level: gravityOf(R.stimulus, R.grave) } : undefined, gravityOf(R.stimulus, R.grave)); // (takes the reaction over: nothing of it is left to run)
      break;
  }
}

/** Is the noise they have heard in the same house as they are? */
function inTheHouse(w: World, a: Actor): boolean {
  const room = roomOf(w, a), at = a.reaction!.at;
  return isHome(room) && !!at && roomAt(getArea(w, a.area), at.x, at.y) === room;
}

function next(w: World, a: Actor) {
  const R = a.reaction!;
  const done = R.steps.shift();
  if (!R.steps.length && done !== "waitout" && keptOut(w, a)) R.steps.push("waitout");
  if (R.steps.length) enter(w, a);
  else endReaction(w, a);
}

/** Out in the street, and the last they knew the golem was in their house: nobody goes home to that. */
function keptOut(w: World, a: Actor): boolean {
  const R = a.reaction!;
  if (!R.inside || R.left || natureOf(a)?.authority || isHome(roomOf(w, a))) return false;
  return wayById(getArea(w, a.area), R.inside)?.to === homeRoom(a);
}

/** Drop whatever they were doing about the golem and send them back to their day. */
export function endReaction(w: World, a: Actor) {
  const R = a.reaction;
  if (!R) return;
  // one of the watch, or a neighbour, in somebody else's house: they walk out of it
  if (isHome(roomOf(w, a)) && !atHome(w, a) && R.steps[0] !== "comeout" && !golemDead(player(w)) && !REACTORS.get(a.kind)?.rooted) {
    if (R.stimulus !== "noise") a.recall = { ...a.recall, level: STIMULI[R.stimulus].severity, until: w.time + REACT.shrug };
    a.reaction = { stimulus: "noise", steps: ["comeout"], t: 0, since: w.time, moved: true, at: { x: a.x, y: a.y } };
    enter(w, a);
    return;
  }
  a.reaction = null;
  if (R.stimulus !== "noise" && R.stimulus !== "asked") a.recall = { ...a.recall, level: STIMULI[R.stimulus].severity, until: w.time + REACT.shrug };
  REACTORS.get(a.kind)?.end(w, a, R.moved);
  // (whatever else came up on the way, they have still to tell somebody of it)
  if (a.recall?.toTell && !golemDead(player(w)) && !!profileOf(w, a)) {
    if (warrantOf(w, a)) start(w, a, "noise", ["brief"], a); else a.recall.toTell = 0;
  }
}

/** One step of a reaction under way. The golem need not be in the same room, or even near: they do not know that. */
export function tickReaction(w: World, a: Actor, dt: number) {
  const R = a.reaction, r = REACTORS.get(a.kind);
  if (!R || !r) return;
  const pl = player(w), room = roomOf(w, a), here = pl.area === a.area && roomOf(w, pl) === room, home = isHome(room);
  // (out of the room it happened in, on the way to tell somebody: it is that house they send them to)
  if (R.room && room !== R.room) {
    const h = room === a.area && R.stimulus !== "noise" && !R.inside && !natureOf(a)?.authority && (R.steps[0] === "flee" || R.steps[0] === "report") ? houseById(getArea(w, a.area), R.room) : null;
    if (h) gotOut(w, a, wayIn(h)); else R.room = undefined;
  }
  // is it still in the house this is about? (they may be on its doorstep, or out in the street with it by now)
  const still = R.site ? roomOf(w, pl) === R.site : here;
  if (golemDead(pl)) { endReaction(w, a); return; }
  R.t += dt;
  // the watch have come in, and are dealing with it: whoever was throwing it out, or off to fetch them, leaves it to them
  if (here && (R.stimulus === "trespass" || R.stimulus === "breakin") && DEFERS.has(R.steps[0]) && !natureOf(a)?.authority && inHand(w, getArea(w, a.area), room)) {
    R.stimulus = "trespass"; R.steps = ["defer"];
    enter(w, a);
    return;
  }
  // called to it, and there it is
  if (here && R.called && dist(a, pl) <= (home ? Infinity : REACT.speak) && seesGolem(w, a)) { onScene(w, a); return; }
  // on the way to a noise and there is the golem: that will be what it was
  if (here && (R.steps[0] === "investigate" || R.steps[0] === "search") && dist(a, pl) <= REACT.found && seesGolem(w, a)) {
    // with the watch on its heels there is nothing to ask
    if (chaseOn(w, pl)) consider(w, a, ["chase"]);
    else if (accused(w, a)) return;
    else if (home) consider(w, a, ["trespass"]); // (and here there is only the one thing to ask it)
    else { R.eye = { x: pl.x, y: pl.y }; R.steps = ["question"]; enter(w, a); }
    return;
  }
  const eye = follow(w, a);
  switch (R.steps[0]) {
    case "stare": case "confront": case "warn": case "caution":
      r.face(a, eye.x, eye.y);
      if (R.t >= REACT[R.steps[0]]) next(w, a);
      break;
    case "question":
      r.face(a, eye.x, eye.y);
      if (R.t >= REACT.question) { settled(w, a); next(w, a); }
      break;
    case "listen":
      r.face(a, R.at!.x, R.at!.y);
      if (R.t >= (R.steps.includes("investigate") ? REACT.startle : REACT.listen)) next(w, a);
      break;
    case "investigate": {
      const at = R.at!, area = getArea(w, a.area);
      const there = Math.hypot(a.x - at.x, a.y - at.y) <= REACT.arrive && clearLine(area, a.x, a.y, at.x, at.y);
      if (there || R.t >= REACT.investigateMax) { next(w, a); break; }
      // (the sound may have come from a tree or a wall: make for open ground by it)
      if (!R.to || Math.hypot(R.to.x - at.x, R.to.y - at.y) > 32) R.to = nearestFree(area, at.x, at.y, [], [8, 4]) ?? { x: at.x, y: at.y };
      if (r.run(w, a, R.to, dt) !== "moving") next(w, a);
      break;
    }
    case "search": {
      // a look each way in turn
      const [dx, dy] = LOOKS[Math.floor(R.t) % LOOKS.length];
      r.face(a, a.x + dx, a.y + dy);
      if (R.t < REACT.search) break;
      if (R.sweeps) sweep(w, a);
      else {
        sayFor(w, a, R.called ? "noshow" : "search"); settled(w, a);
        // (they know what it was about, and will have an eye on it when they do see it)
        if (R.called) a.recall = { ...a.recall, waryUntil: Math.max(a.recall?.waryUntil ?? 0, w.time + REACT.wary) };
        next(w, a);
      }
      break;
    }
    case "attend": {
      const area = getArea(w, a.area), p = wayById(area, R.inside);
      if (R.t >= REACT.attendMax) { next(w, a); break; }
      // in sight already, out here: over to it, wherever the trouble was
      const see = here && !home && seesGolem(w, a);
      if (see || !p) {
        const to = see ? pl : R.from ?? a;
        if (!R.to || dist(R.to, to) > 24) R.to = nearestFree(area, to.x, to.y, [], [8, 4]) ?? { x: to.x, y: to.y };
        if (r.run(w, a, R.to, dt) === "moving") break;
        if (see) { R.to = null; break; }
      } else {
        const went = goThrough(w, a, p, (to) => r.run(w, a, to, dt));
        if (went === "moving") break;
        R.inside = undefined;
      }
      // there, and it is not: a look round, in the other room or behind the trees
      R.at = { x: a.x, y: a.y }; R.steps = ["search"]; R.sweeps = REACT.sweeps;
      enter(w, a);
      break;
    }
    case "seeout": {
      // gone, as it was told: nothing more comes of it
      if (!still) {
        sayFor(w, a, "seenoff");
        a.recall = { ...a.recall, waryUntil: Math.max(a.recall?.waryUntil ?? 0, w.time + REACT.wary) };
        next(w, a);
        break;
      }
      const told = w.time - (a.recall?.warnedAt ?? R.since), seen = seesGolem(w, a);
      if (told >= REACT.leave) { start(w, a, "trespass", ["attack"]); break; }
      if (!R.said && told >= REACT.remind) { R.said = 1; sayFor(w, a, "seeout.again"); }
      // (not in the doorway it has to go out by: beside it, and out in the street if it is right behind the door)
      const area = getArea(w, a.area), h = R.site ? houseById(area, R.site) : null, out = !!h && room !== h.id && dist(pl, doorIn(h)) <= REACT.berth;
      if (h && (out || (Math.abs(a.x - doorIn(h).x) < h.door.w * TS / 2 + 8 && Math.abs(a.y - doorIn(h).y) < 2 * TS))) {
        const to = R.aside ??= besideDoor(area, a, h, !out);
        if (to && dist(a, to) > 6 && r.run(w, a, to, dt) === "moving") break;
        if (out) { r.face(a, h.door.x * TS + h.door.w * TS / 2, h.door.y * TS + 8); r.gesture?.(a, "point"); break; }
      } else R.aside = undefined;
      // (it is kept in view: into the other room after it, if that is where it goes)
      if (seen && dist(a, pl) <= REACT.berth * 1.5) { R.to = null; r.face(a, eye.x, eye.y); r.gesture?.(a, "point"); break; }
      if (!R.to || dist(R.to, eye) > 24) R.to = nearestFree(getArea(w, a.area), eye.x, eye.y, [], [8, 4]) ?? null;
      if (!R.to || r.run(w, a, R.to, dt) !== "moving") { R.to = null; r.face(a, eye.x, eye.y); }
      break;
    }
    case "waitout": {
      const area = getArea(w, a.area), p = wayById(area, R.inside);
      if (!p || R.t >= REACT.waitMax) { next(w, a); break; }
      // seen to: it has come out by, or whoever went in after it has
      const busy = actorsIn(w, a.area).some((g) => onCall(g, p.id)) || actorsInRoom(w, area, p.to).some((g) => !!natureOf(g)?.authority && (!!g.reaction || !!g.life?.fight));
      if (busy) R.said = 1;
      const s = lastSaw(w, a), out = !!s && s.area === a.area && !s.door && roomAt(area, s.x, s.y) === area.id && s.t > w.time - R.t;
      if (out ? dist(a, pl) > REACT.tooClose && !busy : !!R.said && !busy) {
        if (roomOf(w, pl) !== p.to) boltDoor(w, p.to, REACT.bolted);
        sayFor(w, a, R.said ? "relief" : "recover", R.said ? undefined : "trespass");
        next(w, a);
        break;
      }
      // back a little way from the door, and not so near that they meet it coming out
      const at = doorstep(p), d = dist(a, at);
      if (here && dist(a, pl) <= REACT.tooClose && seesGolem(w, a)) R.to = awayFrom(area, a, pl);
      else if (d < REACT.waitAt - 12 || d > REACT.waitAt + 40) R.to ??= nearestFree(area, at.x + (a.x < at.x ? -1 : 1) * REACT.waitAt, at.y + 22, [], [8, 4]) ?? null;
      if (!R.to || r.run(w, a, R.to, dt) !== "moving") { R.to = null; r.face(a, at.x, at.y - 8); }
      break;
    }
    case "comeout":
      if (!outOfDoors(w, a, dt, null)) next(w, a);
      break;
    case "defer": {
      if (!still) {
        // seen out: the bolt goes across, and that is that
        if (atHome(w, a)) boltDoor(w, room, REACT.bolted);
        sayFor(w, a, "relief");
        next(w, a);
        break;
      }
      // (nobody seeing to it after all: they are back where they were, with a golem in the house)
      if (!inHand(w, getArea(w, a.area), room)) { endReaction(w, a); break; }
      const off = dist(a, pl) < REACT.berth ? (R.to ??= awayFrom(getArea(w, a.area), a, pl)) : null;
      if (!off || r.run(w, a, off, dt) !== "moving") { R.to = null; r.face(a, eye.x, eye.y); }
      break;
    }
    case "flee": {
      if (outOfDoors(w, a, dt, eye)) break;
      if (!a.reaction || a.reaction !== R) break;
      const now = R.eye ?? eye, far = dist(a, now) >= REACT.fleeFar;
      if (far || R.t >= REACT.fleeMax) { next(w, a); break; }
      R.to ??= awayFrom(getArea(w, a.area), a, now);
      if (!R.to) { // cornered
        if (dist(a, now) <= REACT.cowerNear) { R.steps[0] = "cower"; enter(w, a); } else next(w, a);
        break;
      }
      if (r.run(w, a, R.to, dt) !== "moving") R.to = null;
      break;
    }
    case "cower": {
      r.face(a, eye.x, eye.y); r.gesture?.(a, "crouch");
      const near = here && dist(a, pl) <= REACT.cowerNear;
      if (R.t >= (near ? REACT.cowerMax : REACT.cower)) next(w, a);
      break;
    }
    case "recover": {
      if (natureOf(a)?.authority) {
        const [dx, dy] = LOOKS[Math.floor(R.t * 1.3) % LOOKS.length];
        r.face(a, a.x + dx, a.y + dy);
      } else {
        r.face(a, eye.x, eye.y);
        // it is still coming
        if ((R.again ?? 0) < REACT.again && dist(a, eye) <= REACT.tooClose && (R.threat ? !!actorById(w, R.threat) : seesGolem(w, a))) {
          R.again = (R.again ?? 0) + 1;
          R.steps.unshift("flee");
          enter(w, a);
          break;
        }
      }
      if (R.t >= REACT.recover) next(w, a);
      break;
    }
    case "hide": {
      R.to ??= r.refuge?.(w, a, eye) ?? null;
      if (!R.to || R.t >= REACT.hideMax) { next(w, a); break; }
      const at = R.to, went = r.run(w, a, at, dt);
      if (went === "moving") break;
      if (went === "stuck") { next(w, a); break; }
      const [lo, hi] = REACT.hide, secs = lo + (hi - lo) * roll(w, a, "hide");
      endReaction(w, a);
      r.shelter?.(w, a, at, secs);
      break;
    }
    case "eject": case "plead": {
      const step = R.steps[0];
      if (!still) { itHasGone(w, a, step); break; }
      // the timid say it from across the room
      const off = step === "plead" && dist(a, pl) < REACT.berth ? (R.to ??= awayFrom(getArea(w, a.area), a, pl)) : null;
      if (off && r.run(w, a, off, dt) !== "moving") R.to = null;
      if (!off) { R.to = null; r.face(a, eye.x, eye.y); }
      const n = R.said ?? 0;
      if (n < REACT.orders.length && R.t >= REACT.orders[n]) {
        R.said = n + 1;
        r.face(a, eye.x, eye.y);
        sayFor(w, a, `${step}.${n === REACT.orders.length - 1 ? "last" : "again"}`);
        // the last of it is meant for the street
        if (n === REACT.orders.length - 1) { const area = getArea(w, a.area), h = houseById(area, room); if (h) summon(w, area, wayIn(h), RESPONSE.trespass ?? 1, SOUNDS.scream, "trespass", false, R.since); }
      }
      if (R.t >= REACT.leave) next(w, a);
      break;
    }
    case "seeoff": {
      if (R.out !== null && outOfDoors(w, a, dt, null)) break;
      if (here) r.face(a, pl.x, pl.y);
      if (!R.said) { R.said = 1; R.t = 0; if (here && dist(a, pl) <= SOUNDS.shout) { r.gesture?.(a, "point"); sayFor(w, a, "seeoff"); } }
      if (R.t >= REACT.stare) next(w, a);
      break;
    }
    case "goin": {
      const p = wayById(getArea(w, a.area), R.inside), went = p && R.t < REACT.investigateMax ? goThrough(w, a, p, (to) => r.run(w, a, to, dt)) : "stuck";
      if (went === "moving") break;
      // in: and if it is not in front of them, look for it
      if (went === "through" && !seesGolem(w, a)) { R.stimulus = "noise"; R.steps = ["search"]; R.at = { x: a.x, y: a.y }; enter(w, a); break; }
      if (went === "through") { R.eye = { x: pl.x, y: pl.y }; next(w, a); } else endReaction(w, a);
      break;
    }
    case "shadow": {
      const seen = seesGolem(w, a), d = dist(a, eye);
      R.lost = seen ? 0 : (R.lost ?? 0) + dt;
      if (R.t >= REACT.shadow || R.lost > 2.5) { next(w, a); break; }
      if (d <= REACT.shadowAt + 14) { R.to = null; r.face(a, eye.x, eye.y); break; }
      const to = { x: eye.x + (a.x - eye.x) / d * REACT.shadowAt, y: eye.y + (a.y - eye.y) / d * REACT.shadowAt };
      if (!R.to || dist(R.to, to) > 24) R.to = nearestFree(getArea(w, a.area), to.x, to.y, [], [8, 4]) ?? null;
      if (!R.to || r.run(w, a, R.to, dt) === "stuck") r.face(a, eye.x, eye.y);
      break;
    }
    case "open": {
      // (into the doorway itself: the leaf swings back for whoever stands in it, sim/doors.ts)
      const h = houseUnder(getArea(w, a.area), a.x, a.y), to = h && doorMid(h);
      if (!to || R.t >= ASK.door) { endReaction(w, a); break; }
      if (r.run(w, a, to, dt) === "moving") break;
      a.facing = "down";
      next(w, a);
      break;
    }
    case "answer": {
      if (R.told) { if (R.t >= ASK.point) next(w, a); break; } // (still pointing)
      const g = R.guard ? actorById(w, R.guard) : undefined;
      if (!g || g.area !== a.area || REACTORS.get(g.kind)?.asking?.(g) !== a.id || R.t >= ASK.wait) { next(w, a); break; }
      r.face(a, g.x, g.y);
      break;
    }
    case "brief": {
      const M = a.recall!, W = warrantOf(w, a), done = () => { M.toTell = 0; next(w, a); };
      if (!W || !M.toTell || R.t >= REACT.briefMax) { done(); break; }
      let g = R.guard ? actorById(w, R.guard) : undefined;
      if (!g || !canBrief(w, a, g)) {
        g = comradeFor(w, a, R.tried ?? []);
        R.guard = g?.id ?? null; R.to = null;
      }
      if (!g) { done(); break; }
      if (dist(a, g) <= REACT.briefAt && clearReach(getArea(w, a.area), a.x, a.y, g.x, g.y)) {
        r.face(a, g.x, g.y);
        learnWarrant(w, g, W); sayWanted(w, a, g, W.level);
        M.toTell--; R.t = 0; R.guard = null; R.to = null;
        break;
      }
      if (!R.to || dist(R.to, g) > 20) R.to = { x: g.x, y: g.y };
      const went = r.run(w, a, R.to, dt);
      if (went === "stuck") { (R.tried ??= []).push(g.id); R.guard = null; R.to = null; }
      else if (went === "arrived") R.to = null;
      break;
    }
    case "report": {
      if (R.t >= REACT.reportMax) { next(w, a); break; }
      if (dealtWith(w, a)) { R.steps = ["recover"]; enter(w, a); break; }
      const noise = R.stimulus === "noise";
      let guard = R.guard ? actorById(w, R.guard) : undefined;
      if (!guard || !takesReports(w, guard, a)) {
        // (nobody frightened of it runs past it to get to one of the watch on the other side: they get clear, and if it
        // is still in the way after that, they get indoors and leave the telling to somebody else)
        const shun = STIMULI[R.stimulus].severity > STIMULI.harvest.severity ? eye : undefined;
        guard = findGuard(w, a, R.tried ?? [], noise, shun);
        if (!guard && shun && findGuard(w, a, R.tried ?? [], noise)) {
          R.steps.splice(0, R.fled ? 1 : 0, ...(R.fled ? ["hide", "recover"] as const : ["flee"] as const));
          enter(w, a);
          break;
        }
      }
      if (!guard) {
        // nobody in here to tell: out into the street to find one
        if (outOfDoors(w, a, dt, null)) break;
        if (R.out === null && R.inside && (guard = findGuard(w, a, R.tried ?? [], noise))) break; // (just come out: off to them next)
        // nobody at all: a noise they go and see to themselves; from anything bad they get clear, if they have not yet
        if (noise) R.steps.push("investigate", "search");
        else if (STIMULI[R.stimulus].severity >= STIMULI.assault.severity && !R.steps.includes("recover")) R.steps.push(...(R.fled ? ["recover"] as const : ["flee", "recover"] as const));
        next(w, a); break;
      }
      R.guard = guard.id;
      if (Math.hypot(guard.x - a.x, guard.y - a.y) <= REACT.tell && clearReach(getArea(w, a.area), a.x, a.y, guard.x, guard.y)) { tell(w, a, guard); next(w, a); break; }
      // (a new way is planned only once the guard has walked well off from where they were headed)
      if (!R.to || Math.hypot(R.to.x - guard.x, R.to.y - guard.y) > 20) R.to = { x: guard.x, y: guard.y };
      const went = r.run(w, a, R.to, dt);
      if (went === "stuck") { (R.tried ??= []).push(guard.id); R.guard = null; R.to = null; }
      else if (went === "arrived") R.to = null;
      break;
    }
  }
}

/**
 * Where they take what they are watching to be: where it is while they can follow it with their eyes (in range and in
 * the open), else where they last saw it.
 */
function follow(w: World, a: Actor): Point {
  const R = a.reaction!, pl = R.threat ? actorById(w, R.threat) : player(w), p = natureOf(a)!;
  if (pl && pl.area === a.area && dist(a, pl) <= p.sight.range && clearLine(getArea(w, a.area), a.x, a.y, pl.x, pl.y)) R.eye = { x: pl.x, y: pl.y };
  return R.eye ?? R.from ?? R.at ?? a;
}

/**
 * Out of the room they are in by its door, and into the street. True while they are on their way; false if they are not
 * in a room, there is no getting to the door, or they are out. `from`: what they are running from, if it is that sort of
 * leaving: nobody runs at it to get to the door.
 */
function outOfDoors(w: World, a: Actor, dt: number, from: Point | null): boolean {
  const R = a.reaction!, r = REACTORS.get(a.kind)!, area = getArea(w, a.area);
  if (R.out === undefined) {
    const p = r.rooted ? undefined : wayOut(area, roomOf(w, a), (h) => awayDoor(h, a, from)), at = p && doorstep(p);
    R.out = p && at && (!from || dist(from, at) > 30 || dist(a, at) < dist(from, at)) ? p.id : null;
  }
  const p = wayById(area, R.out);
  if (!p) return false;
  const went = R.t < REACT.outMax ? goThrough(w, a, p, (to) => r.run(w, a, to, dt)) : "stuck";
  if (went === "moving") return true;
  R.out = null; R.to = null;
  if (went === "stuck") { R.t = 0; return false; }
  gotOut(w, a, farSide(w, p));
  return true;
}

/** The door they would leave by: the nearest, but not one that what they are running from stands at. */
function awayDoor(h: House, a: Point, from: Point | null): HouseDoor | undefined {
  const free = doorsOf(h).filter((d) => { const at = doorIn(h, d); return !from || dist(from, at) > 30 || dist(a, at) < dist(from, at); });
  return free.length > 1 ? free.reduce((p, q) => (dist(a, doorIn(h, q)) < dist(a, doorIn(h, p)) ? q : p)) : free[0];
}

/** Out in the street: what they are running from, and what they have to tell of, is behind that door. */
function gotOut(_w: World, a: Actor, way: Way | undefined) {
  const R = a.reaction!;
  R.room = undefined;
  // (unless they have watched it go, and it is the street they have come to look for it in)
  if (way) { const at = doorstep(way); R.inside = R.left ? undefined : way.id; R.from = at; R.eye = { x: at.x, y: at.y - 8 }; }
  if (R.steps[0] === "flee") R.t = Math.max(0, REACT.fleeMax - 2);
}

/** Beside the door of `h`, clear of whoever comes through it: on the floor within, or in the street. */
function besideDoor(area: Area, a: Actor, h: House, within: boolean): Point | null {
  const d = within ? doorIn(h) : doorOut(h), off = h.door.w * TS / 2 + 14, side = a.x < d.x ? -1 : 1, room = within ? h.id : area.id;
  for (const s of [side, -side]) {
    const p = nearestFree(area, d.x + s * off, d.y + (within ? -4 : 6), [], [8, 4]);
    if (p && roomAt(area, p.x, p.y) === room && Math.abs(p.x - d.x) >= off - 4 && dist(p, d) < off + 24) return p;
  }
  return null;
}

/**
 * It has left the house, as it was told to. That may be the end of it: they see it off, or sit down until their heart
 * stops, and the bolt goes across. Or it may not, and the watch hears about it anyway.
 */
function itHasGone(w: World, a: Actor, step: "eject" | "plead") {
  const R = a.reaction!, quick = R.t <= REACT.prompt ? REACT.quick : 0;
  R.left = true;
  if (roll(w, a, "forgive") < (natureOf(a)?.forgive ?? 0.5) + quick) { boltDoor(w, roomOf(w, a), REACT.bolted); R.steps = [step === "eject" ? "seeoff" : "recover"]; }
  else R.steps = ["report"];
  enter(w, a);
}

/** Nothing at the spot itself: on to another place near it. */
function sweep(w: World, a: Actor) {
  const R = a.reaction!, angle = roll(w, a, "sweep") * Math.PI * 2;
  const area = getArea(w, a.area), f = nearestFree(area, a.x + Math.cos(angle) * REACT.sweep, a.y + Math.sin(angle) * REACT.sweep, [], [8, 4]);
  R.sweeps!--; R.sweeping = true;
  if (f && roomAt(area, f.x, f.y) === roomOf(w, a)) R.at = f; // (not through into the house next door)
  R.steps = ["investigate", "search"];
  enter(w, a);
}

/** What somebody is doing about a golem in a house that they give up as soon as the watch are in there doing it. */
const DEFERS: ReadonlySet<ReactionStep> = new Set<ReactionStep>(["eject", "plead", "flee", "report"]);

const LOOKS: [number, number][] = [[-16, 0], [0, 16], [16, 0], [0, -16]];

/** A noise seen to: the count starts again, and the same racket does not fetch them straight back. */
function settled(w: World, a: Actor) {
  a.recall = { ...a.recall, heard: 0, heardAt: undefined, deafUntil: w.time + REACT.shrug };
}

/**
 * Open ground leading away from the golem: straight back if there is room, else off to a side. Out of its sight, round
 * a corner, for choice.
 */
function awayFrom(area: Area, a: Actor, pl: Point): Point | null {
  const base = Math.atan2(a.y - pl.y, a.x - pl.x), here = Math.hypot(a.x - pl.x, a.y - pl.y), room = roomAt(area, a.x, a.y);
  let open: Point | null = null;
  for (const dist of [80, 44]) {
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
      const x = a.x + Math.cos(base + off) * dist, y = a.y + Math.sin(base + off) * dist;
      const f = nearestFree(area, x, y, [], [8, 4]);
      if (!f || roomAt(area, f.x, f.y) !== room || Math.hypot(f.x - pl.x, f.y - pl.y) <= here + 16 || Math.hypot(f.x - x, f.y - y) >= 24) continue;
      if (Math.abs(off) < 1.5 && !clearLine(area, pl.x, pl.y, f.x, f.y) && clearLine(area, a.x, a.y, f.x, f.y)) return f;
      open ??= f;
    }
    if (open) return open;
  }
  return null;
}

/** Is one of the watch giving chase, close to the golem? */
export function chaseOn(w: World, pl: Actor): boolean {
  return actorsIn(w, pl.area).some((g) => !!REACTORS.get(g.kind)?.hunting?.(g) && Math.hypot(g.x - pl.x, g.y - pl.y) <= REACT.chase);
}

// ---------------------------------------------------------------- telling the watch
/** Is this one already after the golem? */
const after = (g: Actor) => !!REACTORS.get(g.kind)?.lead?.(g);

/**
 * Is `guard` someone `from` can take the news to: one of their watch, out and awake, and not already after the golem
 * (unless they have lost it, and could do with being told). Somebody in a house tells whoever is in there with them, or
 * goes out to find one: nobody knows who is behind the other doors.
 */
function takesReports(w: World, guard: Actor, from: Actor): boolean {
  return guard !== from && sameRoom(w, guard, from) && !!natureOf(guard)?.authority && !!REACTORS.get(guard.kind)?.answers?.(w, guard, from);
}

/** How near `p` is to the straight way from `a` to `b`. */
function wayPast(a: Point, b: Point, p: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y, k = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * k - p.x, a.y + dy * k - p.y);
}

/** With the golem gone from these parts nobody in the street has been stepped for a while: the watch of `a`'s own place are set down where the hour has them. */
function rouseWatch(w: World, a: Actor) {
  const pl = player(w);
  if (a.area === pl.area && lodTier(w, a, pl) !== "far") return;
  for (const g of [...actorsIn(w, a.area)]) if (natureOf(g)?.authority && !after(g) && settlementOf(g) === settlementOf(a)) REACTORS.get(g.kind)!.rouse?.(w, g);
}

// ---------------------------------------------------------------- the watch telling each other
/** Is `g` a comrade of `a`, up and about, who has not heard what `a` has to tell? */
function canBrief(w: World, a: Actor, g: Actor): boolean {
  const W = warrantOf(w, a), r = REACTORS.get(g.kind);
  return !!W && g !== a && sameRoom(w, g, a) && settlementOf(g) === settlementOf(a) && !!natureOf(g)?.authority && !!r?.alert(w, g) && !after(g) && isNews(w, W, g);
}
/** The nearest of them that nobody else is on the way to. */
function comradeFor(w: World, a: Actor, not: string[]): Actor | undefined {
  rouseWatch(w, a);
  const people = actorsIn(w, a.area), taken = new Set(people.map((b) => (b !== a && b.reaction?.steps[0] === "brief" ? b.reaction.guard : null)));
  return people.filter((g) => !not.includes(g.id) && !taken.has(g.id) && canBrief(w, a, g)).sort((x, y) => dist(x, a) - dist(y, a) || (x.id < y.id ? -1 : 1))[0];
}

/**
 * The nearest of the watch to tell. `noise`: to look into a sound, which one standing a gate, or busy hunting, will not
 * leave it for. `shun`: something they will not go near on the way.
 */
function findGuard(w: World, a: Actor, not: string[], noise = false, shun?: Point): Actor | undefined {
  rouseWatch(w, a);
  let best: Actor | undefined, d = Infinity;
  for (const g of actorsIn(w, a.area)) {
    if (not.includes(g.id) || !takesReports(w, g, a) || (noise && (after(g) || REACTORS.get(g.kind)!.posted?.(g)))) continue;
    if (shun && dist(a, g) > REACT.tell && wayPast(a, g, shun) < Math.min(44, dist(a, shun) - 2)) continue;
    const e = Math.hypot(g.x - a.x, g.y - a.y);
    if (e < d || (e === d && best && g.id < best.id)) { best = g; d = e; }
  }
  return best;
}

/** What they have to tell: where they last saw it, if they have seen it since, else where it did the thing (and behind which door). */
function wordOf(w: World, a: Actor): Lead {
  const R = a.reaction!, at = R.from ?? a, s = lastSaw(w, a), level = gravityOf(R.stimulus, R.grave), area = getArea(w, a.area);
  // (seen in a room they are out of now: it is the door of it that they send people to)
  const same = s && s.area === a.area && (!!s.door || !R.inside || roomAt(area, s.x, s.y) === roomOf(w, a));
  if (s && same && s.t > R.since + 0.3) return { x: s.x, y: s.y, dx: s.dx, dy: s.dy, v: s.v, door: s.door, level };
  return { x: at.x, y: at.y, level, ...(R.inside ? { door: R.inside } : {}) };
}

/** The news is delivered. A guard who saw it for themselves, and has warned the golem, holds to the warning. */
function tell(w: World, a: Actor, guard: Actor) {
  const R = a.reaction!, r = REACTORS.get(a.kind)!;
  r.face(a, guard.x, guard.y);
  sayFor(w, a, "report", R.stimulus, guard);
  if (R.stimulus === "noise") {
    settled(w, a);
    // a guard busy with something they saw for themselves has bigger things on
    if (guard.reaction && guard.reaction.stimulus !== "noise") return;
    sayFor(w, guard, "heard");
    start(w, guard, "noise", ["investigate", "search"], R.at);
    guard.reaction!.sweeps = REACT.sweeps;
    return;
  }
  // one who was after it, and had lost it
  if (after(guard)) { sayFor(w, guard, "onit"); REACTORS.get(guard.kind)!.inform?.(w, guard, wordOf(w, a)); return; }
  const G = guard.reaction, seen = guard.recall?.warnedAt !== undefined && guard.recall.warnedAt >= R.since - 1e-6;
  if ((seen || G?.steps[0] === "seeout") && !R.grave && gravityOf(R.stimulus) < 2 && R.stimulus !== "chase") { sayFor(w, guard, "seen"); return; }
  // (somebody hurt: they know it for that from now on, whether or not they are the one to go)
  const level = gravityOf(R.stimulus, R.grave), zone = settlementOf(guard);
  if (level >= 2 && zone && circleOf(guard) !== "folk") learnWarrant(w, guard, newWarrant(w, zone, level));
  dispatch(w, a, guard);
}

/**
 * Send the watch to the spot that was reported (not to wherever the golem has got to since): the one told and, the
 * worse the news, more of those nearby. What they go there to do is `answerTo`'s to say.
 */
function dispatch(w: World, a: Actor, guard: Actor) {
  const R = a.reaction!, at = wordOf(w, a), grave = !!R.grave, how = answerTo(w, guard, R.stimulus, grave, R.since);
  const want = grave ? REACT.grave : RESPONSE[R.stimulus] ?? 1, behind = wayById(getArea(w, a.area), at.door)?.to;
  const busy = w.actors.filter((g) => {
    const l = REACTORS.get(g.kind)?.lead?.(g);
    // (somebody on the way to have a word with it is answer enough to a complaint, and none to somebody hurt)
    if (!l) return how === "call" && !!g.reaction?.called && (at.door ? onCall(g, at.door) : !!g.reaction.from && g.area === a.area && dist(g.reaction.from, at) <= REACT.covered);
    return at.door ? l.door === at.door || roomOf(w, g) === behind : g.area === a.area && Math.hypot(l.x - at.x, l.y - at.y) <= REACT.covered;
  }).length;
  const taken = how === "call" && !!guard.reaction && STIMULI[guard.reaction.stimulus].severity > STIMULI[R.stimulus].severity;
  if (busy >= want || taken) { sayFor(w, guard, "covered"); return; }
  const near = (g: Actor) => Math.hypot(g.x - guard.x, g.y - guard.y);
  const others = actorsIn(w, a.area)
    .filter((g) => g !== guard && takesReports(w, g, a) && !after(g) && !g.reaction?.called && !REACTORS.get(g.kind)!.posted?.(g) && near(g) <= REACT.muster)
    .sort((x, y) => near(x) - near(y) || (x.id < y.id ? -1 : 1));
  // (a gate is not left to go and have a word with it, if there is anyone else to send)
  const party = how === "call" && REACTORS.get(guard.kind)!.posted?.(guard) && others.length ? others.slice(0, want - busy) : [guard, ...others.slice(0, want - busy - 1)];
  const sent = send(w, party, at, R.stimulus, grave, R.since);
  if (sent === "call") sayFor(w, guard, "call", R.stimulus);
  else sayFor(w, guard, gravityOf(R.stimulus, grave) >= 2 ? "arms" : party.length > 1 ? "muster" : "heard");
}

/**
 * One of the watch on the way to the golem passes another within earshot, who may be told and join in. `told`: who
 * this one has already tried (one chance each).
 */
export function spreadAlarm(w: World, a: Actor, told: string[]) {
  const lead = REACTORS.get(a.kind)!.lead?.(a);
  if (!lead) return;
  for (const g of actorsIn(w, a.area)) {
    if (told.includes(g.id) || Math.hypot(g.x - a.x, g.y - a.y) > REACT.hearing || !takesReports(w, g, a) || after(g)) continue;
    told.push(g.id);
    if (roll(w, g, "alarm") >= REACT.spread) continue;
    sayFor(w, a, "alarm", undefined, g);
    REACTORS.get(g.kind)!.attack?.(w, g, { ...lead, slot: 1, party: 2 });
  }
}
