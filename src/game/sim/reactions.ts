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
  COMMON_LINES, OWNED_ZONES, REACT, REACTION_PROFILES, STIMULI,
  type Outcome, type ReactionProfile, type ReactionStep, type Stimulus,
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
  /** Fleeing: where to. */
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
}

const natureOf = (a: Actor): ReactionProfile | undefined => {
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

/** Say one of their lines for `step` (and `stimulus`) aloud. False if there is none. */
function sayFor(w: World, a: Actor, step: string, stimulus?: Stimulus, to?: Actor): boolean {
  const own = natureOf(a)?.lines as Record<string, string[] | undefined> | undefined;
  const common = COMMON_LINES as Record<string, string[] | undefined>;
  const keys = stimulus ? [`${step}.${stimulus}`, step] : [step];
  const pool = keys.map((k) => own?.[k]).find(Boolean) ?? keys.map((k) => common[k]).find(Boolean);
  if (!pool?.length) return false;
  emit(w, { t: "folkSay", folk: a.id, ...(to ? { to: to.id } : {}), line: pool[Math.floor(roll(w, a, `say.${step}`) * pool.length)], urgent: true });
  return true;
}

const icon = (w: World, a: Actor, i: ChatIcon) => emit(w, { t: "folkChat", folk: a.id, icon: i });

// ---------------------------------------------------------------- what happened
export interface GolemDeed {
  /** Where a slam's fists landed, if it was a slam. */
  strike?: { x: number; y: number };
  /** Where the things it harvested stand. */
  harvested?: { x: number; y: number }[];
  /** How many the slam killed: they are no longer there to count as struck, but it was an attack all the same. */
  killed?: number;
}

/**
 * The golem did something. Everyone who can take it in is given the worst of it that reaches them and that their
 * kind cares about: a slam that fells a town tree is one deed, not two.
 */
export function witness(w: World, area: Area, deed: GolemDeed) {
  const pl = player(w);
  if (golemDead(pl)) return;
  // everyone out here can be hit and makes a crowd; only the alert among them take anything in
  const people = actorsIn(w, area.id).filter((a) => a.area === area.id && !!REACTORS.get(a.kind)?.present(w, a));
  const at = deed.strike;
  const from = (a: Actor) => (at ? Math.hypot(a.x - at.x, a.y - at.y) : Infinity);
  // (a wall between the golem and someone keeps the fists off them)
  const hit = new Set(people.filter((a) => from(a) <= REACT.struck && clearLine(area, pl.x, pl.y, a.x, a.y)));
  const crowd = people.some((a) => from(a) <= REACT.crowd);
  const owned = !!deed.harvested?.some((p) => OWNED_ZONES.includes(zoneAt(area, p.x, p.y)?.id ?? ""));
  for (const a of people) {
    if (!profileOf(w, a)) continue;
    const seen: Stimulus[] = [];
    if (hit.has(a)) seen.push("struck");
    else if (seesGolem(w, a)) {
      const close = from(a) <= REACT.notice;
      if ((hit.size || deed.killed) && close) seen.push("assault");
      if (owned) seen.push("harvest");
      if (close) seen.push(crowd ? "disturbance" : "slam");
    }
    if (seen.length) consider(w, a, seen);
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
  if (now?.steps.includes("report") && !steps.includes("report") && !steps.includes("attack")) steps.push("report");
  start(w, a, stimulus, steps);
}

function start(w: World, a: Actor, stimulus: Stimulus, steps: ReactionStep[]) {
  const r = REACTORS.get(a.kind)!;
  if (!a.reaction) r.begin(w, a);
  a.reaction = { stimulus, steps, t: 0, since: w.time, moved: a.reaction?.moved ?? false };
  enter(w, a);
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
      R.moved = true; icon(w, a, "bang");
      break;
    case "attack":
      if (!r.attack) { next(w, a); break; }
      sayFor(w, a, step, R.stimulus);
      r.attack(w, a, false); // (takes the reaction over: nothing of it is left to run)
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
  a.recall = { ...a.recall, level: STIMULI[R.stimulus].severity, until: w.time + REACT.shrug };
  REACTORS.get(a.kind)?.end(w, a, R.moved);
}

/** One step of a reaction under way. */
export function tickReaction(w: World, a: Actor, dt: number) {
  const R = a.reaction, r = REACTORS.get(a.kind);
  if (!R || !r) return;
  const pl = player(w);
  if (golemDead(pl) || pl.area !== a.area) { endReaction(w, a); return; }
  R.t += dt;
  switch (R.steps[0]) {
    case "stare": case "confront": case "warn":
      r.face(a, pl.x, pl.y);
      if (R.t >= REACT[R.steps[0]]) next(w, a);
      break;
    case "flee": {
      const far = Math.hypot(a.x - pl.x, a.y - pl.y) >= REACT.fleeFar;
      if (far || R.t >= REACT.fleeMax) { next(w, a); break; }
      R.to ??= awayFrom(getArea(w, a.area), a, pl);
      if (!R.to) { next(w, a); break; } // cornered
      if (r.run(w, a, R.to, dt) !== "moving") R.to = null;
      break;
    }
    case "report": {
      if (R.t >= REACT.reportMax) { next(w, a); break; }
      let guard = R.guard ? actorById(w, R.guard) : undefined;
      if (!guard || !takesReports(w, guard, a)) guard = findGuard(w, a, R.tried ?? []);
      if (!guard) { next(w, a); break; } // nobody to tell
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

/** Open ground leading away from the golem: straight back if there is room, else off to a side. */
function awayFrom(area: Area, a: Actor, pl: Actor): { x: number; y: number } | null {
  const base = Math.atan2(a.y - pl.y, a.x - pl.x), here = Math.hypot(a.x - pl.x, a.y - pl.y);
  for (const dist of [80, 44]) for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
    const x = a.x + Math.cos(base + off) * dist, y = a.y + Math.sin(base + off) * dist;
    const f = nearestFree(area, x, y, [], [8, 4]);
    if (f && Math.hypot(f.x - pl.x, f.y - pl.y) > here + 16 && Math.hypot(f.x - x, f.y - y) < 24) return f;
  }
  return null;
}

// ---------------------------------------------------------------- telling the watch
/** Is `guard` someone `from` can take the news to: one of their watch, out, awake, and not already after the golem. */
function takesReports(w: World, guard: Actor, from: Actor): boolean {
  return guard !== from && guard.area === from.area && !!profileOf(w, guard)?.authority && !!REACTORS.get(guard.kind)?.answers?.(w, guard, from);
}

function findGuard(w: World, a: Actor, not: string[]): Actor | undefined {
  let best: Actor | undefined, d = Infinity;
  for (const g of actorsIn(w, a.area)) {
    if (not.includes(g.id) || !takesReports(w, g, a)) continue;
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
  const seen = guard.recall?.warnedAt !== undefined && guard.recall.warnedAt >= R.since - 1e-6;
  if (seen) { sayFor(w, guard, "seen"); return; }
  REACTORS.get(guard.kind)!.attack?.(w, guard, true);
}

/**
 * One of the watch on the way to the golem passes another within earshot, who may be told and join in. `told`: who
 * this one has already tried (one chance each).
 */
export function spreadAlarm(w: World, a: Actor, told: string[]) {
  for (const g of actorsIn(w, a.area)) {
    if (told.includes(g.id) || Math.hypot(g.x - a.x, g.y - a.y) > REACT.hearing || !takesReports(w, g, a)) continue;
    told.push(g.id);
    if (roll(w, g, "alarm") >= REACT.spread) continue;
    sayFor(w, a, "alarm", undefined, g);
    REACTORS.get(g.kind)!.attack?.(w, g, true);
  }
}
