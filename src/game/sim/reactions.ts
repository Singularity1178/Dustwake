// NPC reactivity (sim): who notices what the golem does, what they decide, and carrying it out. No DOM, no
// Math.random: every choice is a hash of the world seed, the NPC and the clock.
//
// The system knows nothing of any particular NPC. A kind of actor joins it by registering a `Reactor`
// (sim/reactors.ts: how it stops, turns, runs and goes back to its day); what it makes of things is its profile
// (content/reactions.ts). Townsfolk are the first (sim/folk.ts).
//
// A reaction is a chain of steps on the actor (`Actor.reaction`), worked through one at a time. `Actor.recall` is
// what stays with them after: a warning given, or something already shrugged off. Neither survives a load.
import {
  CHORUS, COMMON_LINES, OWNED_ZONES, REACT, REACTION_PROFILES, RESPONSE, SOUNDS, STIMULI,
  type Outcome, type ReactionProfile, type ReactionStep, type Sound, type Stimulus,
} from "../content/reactions";
import { hash01 } from "../content/daycycle";
import type { ChatIcon } from "../content/folk";
import type { Area } from "../world/area";
import { actorById, emit, getArea, player, type Actor, type World } from "../world/world";
import { zoneAt } from "../world/zones";
import { actorsIn } from "../world/presence";
import { nearestFree } from "./collision";
import { golemDead } from "./combat";
import { clearLine, inSight } from "./senses";
import { REACTORS } from "./reactors";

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
  at?: { x: number; y: number };
  /** Something seen: where the golem was then. It is what they report, and onlookers who see them run look back there. */
  from?: { x: number; y: number };
  /** Where they themselves last saw the golem since: what they watch, and run from. */
  eye?: { x: number; y: number };
  /** Somebody died of it. */
  grave?: boolean;
  /** Told of a noise: places still to check, and whether this is one of them. */
  sweeps?: number; sweeping?: boolean;
  /** Going to a call for help: they run, not stroll. */
  urgent?: boolean;
  /** Fleeing, reporting or investigating: where to. */
  to?: { x: number; y: number } | null;
  /** Reporting: who they are making for, and anyone they found no way to. */
  guard?: string | null;
  tried?: string[];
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
  const p = profileOf(w, a), pl = player(w);
  return !!p && pl.area === a.area && inSight(getArea(w, a.area), a, REACTORS.get(a.kind)!.gaze(a), p.sight, pl.x, pl.y);
}

const roll = (w: World, a: Actor, what: string) => hash01(`${w.seed}:${a.id}:${what}`, Math.floor(w.time * 60));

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

/** Say one of their lines for `step` (and `stimulus`) aloud. False if there is none. */
export function sayFor(w: World, a: Actor, step: string, stimulus?: Stimulus, to?: Actor): boolean {
  const own = natureOf(a)?.lines as Record<string, string[] | undefined> | undefined;
  const common = COMMON_LINES as Record<string, string[] | undefined>;
  const keys = stimulus ? [`${step}.${stimulus}`, step] : [step];
  const pool = keys.map((k) => own?.[k]).find(Boolean) ?? keys.map((k) => common[k]).find(Boolean);
  if (!pool?.length || (CHORUS.has(step) && alreadySaid(w, a, step))) return false;
  emit(w, { t: "folkSay", folk: a.id, ...(to ? { to: to.id } : {}), line: pool[Math.floor(roll(w, a, `say.${step}`) * pool.length)], urgent: true });
  return true;
}

const icon = (w: World, a: Actor, i: ChatIcon) => emit(w, { t: "folkChat", folk: a.id, icon: i });

// ---------------------------------------------------------------- what happened
export interface GolemDeed {
  /** Where a slam's fists landed, if it was a slam. */
  strike?: { x: number; y: number };
  /** How near the fist someone must be to have been hit, px. Default REACT.struck. */
  struck?: number;
  /** Where the things it harvested stand. */
  harvested?: { x: number; y: number }[];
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
  if (golemDead(pl)) return;
  // everyone out here can be hit and makes a crowd; only the alert among them take anything in
  const people = actorsIn(w, area.id).filter((a) => a.area === area.id && !!REACTORS.get(a.kind)?.present(w, a));
  const at = deed.strike;
  const from = (a: Actor) => (at ? Math.hypot(a.x - at.x, a.y - at.y) : Infinity);
  // (a wall between the golem and someone keeps the fists off them)
  const hit = new Set(people.filter((a) => from(a) <= (deed.struck ?? REACT.struck) && clearLine(area, pl.x, pl.y, a.x, a.y)));
  const crowd = people.some((a) => from(a) <= REACT.crowd);
  const owned = !!deed.harvested?.some((p) => OWNED_ZONES.includes(zoneAt(area, p.x, p.y)?.id ?? ""));
  const source = at ?? deed.harvested?.[0];
  const sounds: Sound[] = [];
  if (at) sounds.push("thud");
  if (deed.harvested?.length) sounds.push("harvest");
  if (deed.broke) sounds.push("breaking");
  if (hit.size || deed.killed) sounds.push("cry");
  const loud = Math.max(0, ...sounds.map((s) => SOUNDS[s]));
  for (const a of people) {
    if (!profileOf(w, a)) continue;
    const seen: Stimulus[] = [];
    if (hit.has(a)) seen.push("struck");
    else if (!seesGolem(w, a)) { if (source) hear(w, a, source, loud); }
    else {
      const close = from(a) <= REACT.notice;
      if ((hit.size || deed.killed) && close) seen.push("assault");
      if (owned) seen.push("harvest");
      if (close) seen.push(crowd ? "disturbance" : "slam");
    }
    if (seen.length) consider(w, a, seen);
    if (deed.killed && a.reaction && (seen.includes("assault") || seen.includes("struck"))) a.reaction.grave = true;
  }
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

/** Decide what `a` does about what they have just taken in (`seen`: any order). */
export function consider(w: World, a: Actor, seen: Stimulus[]) {
  const p = profileOf(w, a);
  if (!p) return;
  const stimulus = [...seen].sort((x, y) => STIMULI[y].severity - STIMULI[x].severity).find((s) => rowFor(p, s));
  if (!stimulus) return;
  const row = rowFor(p, stimulus)!, level = STIMULI[stimulus].severity, M = a.recall;
  // warned already, and it carries on: whatever else they were doing, that is the end of their patience
  if (row.some((o) => o.steps.includes("warn")) && M?.warnedUntil !== undefined && w.time < M.warnedUntil) {
    if (w.time - M.warnedAt! >= REACT.warnGrace) start(w, a, stimulus, ["attack"]);
    return;
  }
  const now = a.reaction;
  if (now && level <= STIMULI[now.stimulus].severity) return;
  if (!now && M?.until !== undefined && w.time < M.until && level <= (M.level ?? 0)) return;
  const steps = [...choose(w, a, row).steps];
  if (!steps.length) { if (!now) a.recall = { ...M, level, until: w.time + REACT.shrug }; return; }
  // on the way to tell someone and then hit: they still mean to tell
  if (now && now.stimulus !== "noise" && now.steps.includes("report") && !steps.includes("report") && !steps.includes("attack")) steps.push("report");
  start(w, a, stimulus, steps);
}

export function start(w: World, a: Actor, stimulus: Stimulus, steps: ReactionStep[], at?: { x: number; y: number }) {
  const r = REACTORS.get(a.kind)!;
  if (!a.reaction) r.begin(w, a);
  const pl = player(w);
  a.reaction = { stimulus, steps, t: 0, since: w.time, moved: a.reaction?.moved ?? false, ...(at ? { at: { x: at.x, y: at.y } } : { from: { x: pl.x, y: pl.y } }) };
  enter(w, a);
}

// ---------------------------------------------------------------- what is heard
/** How far off a sound is to `a`, as a share of how far it carries to them: past 1, they do not hear it. */
export function earshot(w: World, a: Actor, at: { x: number; y: number }, loud: number): number {
  const p = profileOf(w, a);
  if (!p) return Infinity;
  const walled = !clearLine(getArea(w, a.area), a.x, a.y, at.x, at.y);
  return Math.hypot(a.x - at.x, a.y - at.y) / (loud * p.hearing * (walled ? REACT.muffle : 1));
}

/**
 * `a` cannot see the golem but there is a noise at `at`, carrying `loud` px to ordinary ears. Nearby they go and look.
 * Further off they wonder, and only if it carries on do they go, or tell the watch. Someone who has lately seen what
 * the golem was up to knows what they are hearing, and one of the watch standing a gate leaves it only for a close one.
 */
export function hear(w: World, a: Actor, at: { x: number; y: number }, loud: number) {
  const d = earshot(w, a, at, loud), now = a.reaction, M = a.recall;
  if (d > 1 || (now && now.stimulus !== "noise")) return;
  if ((M?.until !== undefined && w.time < M.until) || (M?.deafUntil !== undefined && w.time < M.deafUntil)) return;
  const r = REACTORS.get(a.kind)!, rooted = !!r.rooted;
  const close = d <= REACT.close, posted = !!r.posted?.(a);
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
    if (step === "question" || (step === "report" && !close)) return;
  }
  const go = !rooted && (close || (count >= REACT.persist && !posted && (d <= REACT.walk || !!natureOf(a)?.authority || !findGuard(w, a, [], true))));
  if (go) start(w, a, "noise", ["listen", "investigate", "search"], at);
  else if (count >= REACT.persist && !posted && !rooted) start(w, a, "noise", ["report"], at);
  else if (!now) start(w, a, "noise", ["listen"], at);
  else now.t = 0; // still listening
}

/** The first moment of a step: what is said and shown, and what happens at once. */
function enter(w: World, a: Actor) {
  const R = a.reaction!, r = REACTORS.get(a.kind)!, pl = player(w), step = R.steps[0];
  R.t = 0; R.to = null; R.guard = null; R.tried = [];
  switch (step) {
    case "stare":
      r.face(a, pl.x, pl.y);
      // a word now and then; otherwise only the look
      if (roll(w, a, "mutter") >= 0.45 || !sayFor(w, a, step, R.stimulus)) icon(w, a, "ask");
      break;
    case "confront":
      r.face(a, pl.x, pl.y); icon(w, a, "ask"); sayFor(w, a, step, R.stimulus);
      break;
    case "warn":
      r.face(a, pl.x, pl.y); icon(w, a, "bang"); sayFor(w, a, step, R.stimulus);
      a.recall = { ...a.recall, warnedAt: w.time, warnedUntil: w.time + REACT.warnMemory };
      break;
    case "flee":
      R.moved = true; icon(w, a, "bang"); sayFor(w, a, step, R.stimulus);
      break;
    case "report":
      R.moved = true; icon(w, a, R.stimulus === "noise" ? "ask" : "bang");
      break;
    case "listen":
      r.face(a, R.at!.x, R.at!.y); icon(w, a, "ask");
      // (a close one sets them straight off, with a word about that instead)
      if (!R.steps.includes("investigate")) sayFor(w, a, step);
      break;
    case "investigate":
      R.moved = true;
      if (!R.urgent && !R.sweeping) sayFor(w, a, step); // (a call has had its own word)
      break;
    case "search":
      icon(w, a, "ask");
      break;
    case "question":
      r.face(a, pl.x, pl.y); icon(w, a, "ask"); sayFor(w, a, step);
      break;
    case "attack":
      if (!r.attack) { next(w, a); break; }
      sayFor(w, a, step, R.stimulus);
      r.attack(w, a); // (takes the reaction over: nothing of it is left to run)
      break;
  }
}

function next(w: World, a: Actor) {
  const R = a.reaction!;
  R.steps.shift();
  if (R.steps.length) enter(w, a);
  else endReaction(w, a);
}

/** Drop whatever they were doing about the golem and send them back to their day. */
export function endReaction(w: World, a: Actor) {
  const R = a.reaction;
  if (!R) return;
  a.reaction = null;
  if (R.stimulus !== "noise") a.recall = { ...a.recall, level: STIMULI[R.stimulus].severity, until: w.time + REACT.shrug };
  REACTORS.get(a.kind)?.end(w, a, R.moved);
}

/** One step of a reaction under way. */
export function tickReaction(w: World, a: Actor, dt: number) {
  const R = a.reaction, r = REACTORS.get(a.kind);
  if (!R || !r) return;
  const pl = player(w);
  if (golemDead(pl) || pl.area !== a.area) { endReaction(w, a); return; }
  R.t += dt;
  // on the way to a noise and there is the golem: that will be what it was
  if ((R.steps[0] === "investigate" || R.steps[0] === "search") && Math.hypot(a.x - pl.x, a.y - pl.y) <= REACT.found && seesGolem(w, a)) {
    // with the watch on its heels there is nothing to ask
    if (chaseOn(w, pl)) consider(w, a, ["chase"]);
    else { R.steps = ["question"]; enter(w, a); }
    return;
  }
  const eye = follow(w, a);
  switch (R.steps[0]) {
    case "stare": case "confront": case "warn":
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
      else { sayFor(w, a, "search"); settled(w, a); next(w, a); }
      break;
    }
    case "flee": {
      const far = Math.hypot(a.x - eye.x, a.y - eye.y) >= REACT.fleeFar;
      if (far || R.t >= REACT.fleeMax) { next(w, a); break; }
      R.to ??= awayFrom(getArea(w, a.area), a, eye);
      if (!R.to) { next(w, a); break; } // cornered
      if (r.run(w, a, R.to, dt) !== "moving") R.to = null;
      break;
    }
    case "report": {
      if (R.t >= REACT.reportMax) { next(w, a); break; }
      let guard = R.guard ? actorById(w, R.guard) : undefined;
      const noise = R.stimulus === "noise";
      if (!guard || !takesReports(w, guard, a)) guard = findGuard(w, a, R.tried ?? [], noise);
      if (!guard) {
        // nobody to tell: a noise they go and see to themselves
        if (R.stimulus === "noise") R.steps.push("investigate", "search");
        next(w, a); break;
      }
      R.guard = guard.id;
      if (Math.hypot(guard.x - a.x, guard.y - a.y) <= REACT.tell && clearLine(getArea(w, a.area), a.x, a.y, guard.x, guard.y)) { tell(w, a, guard); next(w, a); break; }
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
 * Where they take the golem to be: where it is while they can follow it with their eyes (in range and in the open),
 * else where they last saw it.
 */
function follow(w: World, a: Actor): { x: number; y: number } {
  const R = a.reaction!, pl = player(w), p = natureOf(a)!;
  if (Math.hypot(a.x - pl.x, a.y - pl.y) <= p.sight.range && clearLine(getArea(w, a.area), a.x, a.y, pl.x, pl.y)) R.eye = { x: pl.x, y: pl.y };
  return R.eye ?? R.from ?? R.at ?? pl;
}

/** Nothing at the spot itself: on to another place near it. */
function sweep(w: World, a: Actor) {
  const R = a.reaction!, angle = roll(w, a, "sweep") * Math.PI * 2;
  const f = nearestFree(getArea(w, a.area), a.x + Math.cos(angle) * REACT.sweep, a.y + Math.sin(angle) * REACT.sweep, [], [8, 4]);
  R.sweeps!--; R.sweeping = true;
  if (f) R.at = f;
  R.steps = ["investigate", "search"];
  enter(w, a);
}

const LOOKS: [number, number][] = [[-16, 0], [0, 16], [16, 0], [0, -16]];

/** A noise seen to: the count starts again, and the same racket does not fetch them straight back. */
function settled(w: World, a: Actor) {
  a.recall = { ...a.recall, heard: 0, heardAt: undefined, deafUntil: w.time + REACT.shrug };
}

/** Open ground leading away from the golem: straight back if there is room, else off to a side. */
function awayFrom(area: Area, a: Actor, pl: { x: number; y: number }): { x: number; y: number } | null {
  const base = Math.atan2(a.y - pl.y, a.x - pl.x), here = Math.hypot(a.x - pl.x, a.y - pl.y);
  for (const dist of [80, 44]) for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
    const x = a.x + Math.cos(base + off) * dist, y = a.y + Math.sin(base + off) * dist;
    const f = nearestFree(area, x, y, [], [8, 4]);
    if (f && Math.hypot(f.x - pl.x, f.y - pl.y) > here + 16 && Math.hypot(f.x - x, f.y - y) < 24) return f;
  }
  return null;
}

/** Is one of the watch giving chase, close to the golem? */
export function chaseOn(w: World, pl: Actor): boolean {
  return actorsIn(w, pl.area).some((g) => !!REACTORS.get(g.kind)?.hunting?.(g) && Math.hypot(g.x - pl.x, g.y - pl.y) <= REACT.chase);
}

// ---------------------------------------------------------------- telling the watch
/** Is `guard` someone `from` can take the news to: one of their watch, out, awake, and not already after the golem. */
function takesReports(w: World, guard: Actor, from: Actor): boolean {
  return guard !== from && guard.area === from.area && !!profileOf(w, guard)?.authority && !!REACTORS.get(guard.kind)?.answers?.(w, guard, from);
}

/** `noise`: to look into a sound, which one of the watch standing a gate will not leave it for. */
function findGuard(w: World, a: Actor, not: string[], noise = false): Actor | undefined {
  let best: Actor | undefined, d = Infinity;
  for (const g of actorsIn(w, a.area)) {
    if (not.includes(g.id) || !takesReports(w, g, a) || (noise && REACTORS.get(g.kind)!.posted?.(g))) continue;
    const e = Math.hypot(g.x - a.x, g.y - a.y);
    if (e < d || (e === d && best && g.id < best.id)) { best = g; d = e; }
  }
  return best;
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
  const seen = guard.recall?.warnedAt !== undefined && guard.recall.warnedAt >= R.since - 1e-6;
  if (seen) { sayFor(w, guard, "seen"); return; }
  dispatch(w, a, guard);
}

/**
 * Send the watch to the spot that was reported (not to wherever the golem has got to since): the one told and, the
 * worse the news, more of those nearby.
 */
function dispatch(w: World, a: Actor, guard: Actor) {
  const R = a.reaction!, at = R.from ?? guard;
  const want = R.grave ? REACT.grave : RESPONSE[R.stimulus] ?? 1;
  const busy = actorsIn(w, a.area).filter((g) => {
    const l = REACTORS.get(g.kind)?.lead?.(g);
    return !!l && Math.hypot(l.x - at.x, l.y - at.y) <= REACT.covered;
  }).length;
  if (busy >= want) { sayFor(w, guard, "covered"); return; }
  const near = (g: Actor) => Math.hypot(g.x - guard.x, g.y - guard.y);
  const others = actorsIn(w, a.area)
    .filter((g) => g !== guard && takesReports(w, g, a) && !REACTORS.get(g.kind)!.posted?.(g) && near(g) <= REACT.muster)
    .sort((x, y) => near(x) - near(y) || (x.id < y.id ? -1 : 1));
  const party = [guard, ...others.slice(0, want - busy - 1)];
  sayFor(w, guard, party.length > 1 ? "muster" : "heard");
  party.forEach((g, slot) => REACTORS.get(g.kind)!.attack?.(w, g, { x: at.x, y: at.y, slot, party: party.length }));
}

/**
 * One of the watch on the way to the golem passes another within earshot, who may be told and join in. `told`: who
 * this one has already tried (one chance each).
 */
export function spreadAlarm(w: World, a: Actor, told: string[]) {
  const lead = REACTORS.get(a.kind)!.lead?.(a);
  if (!lead) return;
  for (const g of actorsIn(w, a.area)) {
    if (told.includes(g.id) || Math.hypot(g.x - a.x, g.y - a.y) > REACT.hearing || !takesReports(w, g, a)) continue;
    told.push(g.id);
    if (roll(w, g, "alarm") >= REACT.spread) continue;
    sayFor(w, a, "alarm", undefined, g);
    REACTORS.get(g.kind)!.attack?.(w, g, { ...lead, slot: 1, party: 2 });
  }
}
