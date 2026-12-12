// What NPCs notice of each other (sim). sim/reactions.ts is what they make of the golem's deeds; this is what they
// make of the commotion after: the watch giving chase (seen, or only heard) and people running in fright. No DOM, no
// Math.random, nothing saved. It does nothing at all while the streets are calm.
//
// Every REACT.look seconds each alert NPC takes in the first of these that applies:
//   1. the golem in view with the watch after it: stimulus "chase" (their profile says what they do);
//   2. a guard giving chase in view: one of the watch joins in; anyone else looks after them;
//   3. somebody running in fright in view: the watch go to find out why; anyone else looks back the way they came;
//   4. shouts, spears or screams in earshot: the watch run to help; anyone else treats it as any noise (hear).
import { REACT, SOUNDS } from "../content/reactions";
import { getArea, player, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import { golemDead } from "./combat";
import { REACTORS } from "./reactors";
import { inSight } from "./senses";
import { consider, earshot, hear, natureOf, profileOf, sayFor, seesGolem, start } from "./reactions";

type Point = { x: number; y: number };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Running from the golem, or to the watch about it (not a stroll over to report a noise). */
const inFright = (a: Actor) => {
  const R = a.reaction;
  return !!R?.from && R.stimulus !== "noise" && (R.steps[0] === "flee" || R.steps[0] === "report");
};

/** Can `a` see where `b` stands? */
function sees(w: World, a: Actor, b: Point): boolean {
  return inSight(getArea(w, a.area), a, REACTORS.get(a.kind)!.gaze(a), profileOf(w, a)!.sight, b.x, b.y);
}

/** Which REACT.look-long beat of its clock each world last looked around in. */
const looked = new WeakMap<World, number>();

/** stepWorld calls this after everyone has moved. */
export function tickAwareness(w: World) {
  const beat = Math.floor(w.time / REACT.look);
  if (looked.get(w) === beat) return;
  looked.set(w, beat);
  const pl = player(w);
  if (!pl || golemDead(pl)) return;
  const people = actorsIn(w, pl.area).filter((a) => {
    const r = REACTORS.get(a.kind);
    return a.area === pl.area && !!r && r.present(w, a) && (r.live?.(w, a) ?? true);
  });
  const chasers = people.filter((a) => REACTORS.get(a.kind)!.hunting?.(a));
  const runners = people.filter(inFright);
  if (!chasers.length && !runners.length) return;
  for (const a of people) if (profileOf(w, a)) perceive(w, a, pl, chasers, runners);
}

function perceive(w: World, a: Actor, pl: Actor, chasers: Actor[], fleeing: Actor[]) {
  // (someone on their way to tell this one is waited for, not run off to look into)
  const runners = fleeing.filter((b) => b.reaction!.guard !== a.id);
  const p = profileOf(w, a)!, r = REACTORS.get(a.kind)!;
  const posted = !!r.posted?.(a);
  if (seesGolem(w, a)) {
    // (with the golem in view and no chase, its own deeds have already had their say: sim/reactions.ts: witness)
    if (!chasers.some((g) => dist(g, pl) <= REACT.chase)) return;
    if (p.authority) { if (!posted || dist(a, pl) <= REACT.sentry) consider(w, a, ["chase"]); }
    else if (p.danger !== undefined && dist(a, pl) <= p.danger) bolt(w, a);
    else consider(w, a, ["chase"]);
    return;
  }
  const chaser = chasers.find((g) => sees(w, a, g));
  if (chaser) {
    if (p.authority) { if (!posted || dist(a, chaser) <= REACT.sentry) join(w, a); }
    else glance(w, a, chaser, "pursuit");
    return;
  }
  const runner = runners.find((b) => b !== a && sees(w, a, b));
  if (runner) {
    const from = runner.reaction!.from!;
    if (p.authority) { if (!posted) rally(w, a, from, "panic"); }
    else glance(w, a, from, "panic");
    if (a.reaction) return;
  }
  // nothing to see: the nearest of what there is to hear
  let best = Infinity, at: Point | undefined, loud = 0;
  const listen = (b: Actor, sound: number) => {
    if (b === a) return;
    const d = earshot(w, a, b, sound);
    if (d < best) { best = d; at = b; loud = sound; }
  };
  for (const g of chasers) listen(g, g.life?.pose === "strike" ? Math.max(SOUNDS.clash, SOUNDS.shout) : SOUNDS.shout);
  for (const b of runners) listen(b, SOUNDS.scream);
  if (!at || best > 1) return;
  if (!p.authority) hear(w, a, at, loud);
  else if (!posted || best <= REACT.close) rally(w, a, at, "rally");
}

/** Too close to a chase: out of the way, whatever else they were about (someone on the way to the watch still goes). */
function bolt(w: World, a: Actor) {
  const R = a.reaction, at = a.recall?.boltedAt;
  if (R?.steps[0] === "flee" || (at !== undefined && w.time - at < REACT.bolt)) return;
  a.recall = { ...a.recall, boltedAt: w.time };
  start(w, a, "chase", R && R.stimulus !== "noise" && R.steps.includes("report") ? ["flee", "report"] : ["flee"]);
}

/** One of the watch sees a comrade giving chase: they need no telling. */
function join(w: World, a: Actor) {
  sayFor(w, a, "join");
  REACTORS.get(a.kind)!.attack?.(w, a, true);
}

/** Something hurries past, or they hear of it: stop and look that way, once in a while. */
function glance(w: World, a: Actor, at: Point, line: "pursuit" | "panic") {
  const M = a.recall;
  if (a.reaction || (M?.noticedAt !== undefined && w.time - M.noticedAt < REACT.shrug)) return;
  a.recall = { ...M, noticedAt: w.time };
  start(w, a, "noise", ["listen"], at);
  sayFor(w, a, line);
}

/** One of the watch hears a call (or sees someone running): they go there at once, and follow as it moves. */
function rally(w: World, a: Actor, at: Point, line: "rally" | "panic") {
  const R = a.reaction;
  if (R && R.stimulus !== "noise") return; // taken up with something they saw for themselves
  if (R?.steps.includes("investigate")) { R.at = { x: at.x, y: at.y }; R.urgent = true; return; }
  // (they have just been there and found nothing: give it a moment before the same call fetches them again)
  if (!R && a.recall?.deafUntil !== undefined && w.time < a.recall.deafUntil) return;
  sayFor(w, a, line);
  start(w, a, "noise", ["investigate", "search"], at);
  a.reaction!.urgent = true;
}

/** The golem has shaken one of the watch off: go to where it was last seen and look about. */
export function searchFor(w: World, a: Actor, at: Point) {
  if (!natureOf(a) || !profileOf(w, a)) return;
  sayFor(w, a, "lost");
  start(w, a, "noise", ["investigate", "search"], at);
  a.reaction!.lost = true;
}
