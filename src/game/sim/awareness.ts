// What NPCs take in by looking about them (sim). sim/reactions.ts is what they make of the golem's deeds; this is what
// they make of its simply being there, and of the commotion after a deed: the watch giving chase (seen, or only heard)
// and people running in fright. No DOM, no Math.random, nothing saved.
//
// Every REACT.look seconds each alert NPC
//   - who has the golem in view remembers where it is and which way it is going (sim/memory.ts). That is all that
//     happens in a calm street;
//   - takes in the first of these that applies, while there is something going on:
//       1. the golem in view with the watch after it: stimulus "chase" (their profile says what they do);
//       2. a guard giving chase in view: one of the watch joins in; anyone else looks after them;
//       3. somebody running in fright in view: the watch go to find out why; anyone else looks back the way they came;
//       4. shouts, spears or screams in earshot: the watch run to help; anyone else treats it as any noise (hear);
//   - and minds what they know of the golem already (`mind`): the watch know one they have hunted on sight, and keep an
//     eye on one they have warned; whoever it has frightened keeps clear of it.
// Whoever saw where it went calls out to a guard at a loss (sim/asking.ts: callAfter).
import { REACT, SOUNDS } from "../content/reactions";
import type { Portal } from "../map";
import type { Area } from "../world/area";
import { getArea, player, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import { callAfter } from "./asking";
import { golemDead } from "./combat";
import { doorstep } from "./doors";
import { isHome } from "../content/homes";
import { finds, homeRoom } from "./homes";
import { inCell } from "./justice";
import { grudge, noteDoor, noteSighting } from "./memory";
import { followOut } from "./pursuit";
import { PURSUIT } from "../content/combat";
import { REACTORS } from "./reactors";
import { clearLine, inSight } from "./senses";
import { consider, earshot, hear, natureOf, profileOf, sayFor, seesGolem, start } from "./reactions";

type Point = { x: number; y: number };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Running from the golem, or to the watch about it (not a stroll over to report a noise). */
const inFright = (a: Actor) => {
  const R = a.reaction;
  return !!R?.from && R.stimulus !== "noise" && (R.steps[0] === "flee" || R.steps[0] === "report" || R.steps[0] === "hide");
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
  // (behind bars there is nothing it can do that anyone need mind)
  if (!pl || golemDead(pl) || inCell(w)) return;
  const people = actorsIn(w, pl.area).filter((a) => {
    const r = REACTORS.get(a.kind);
    return a.area === pl.area && !!r && r.present(w, a) && (r.live?.(w, a) ?? true);
  });
  const chasers = people.filter((a) => REACTORS.get(a.kind)!.hunting?.(a));
  const runners = people.filter(inFright), stir = chasers.length > 0 || runners.length > 0;
  for (const a of people) {
    if (!profileOf(w, a)) continue;
    const seen = seesGolem(w, a);
    if (seen) noteSighting(w, a);
    // in somebody's house that is all it takes (sim/homes.ts)
    if (seen) finds(w, a);
    if (stir) perceive(w, a, pl, chasers, runners, seen);
    if (seen && profileOf(w, a)) mind(w, a, pl);
  }
  passWord(w, people);
  // (they may be in another area than the golem: in the street, with it gone to ground in a shop)
  for (const g of w.actors) if (REACTORS.get(g.kind)?.blind?.(g)) callAfter(w, g, actorsIn(w, g.area));
}

function perceive(w: World, a: Actor, pl: Actor, chasers: Actor[], fleeing: Actor[], seen: boolean) {
  // (someone on their way to tell this one is waited for, not run off to look into)
  const runners = fleeing.filter((b) => b.reaction!.guard !== a.id);
  const p = profileOf(w, a)!, r = REACTORS.get(a.kind)!;
  const posted = !!r.posted?.(a);
  if (seen) {
    // (with the golem in view and no chase, its own deeds have already had their say: sim/reactions.ts: witness)
    if (!chasers.some((g) => dist(g, pl) <= REACT.chase)) return;
    if (p.authority) { if (!posted || dist(a, pl) <= REACT.sentry) consider(w, a, ["chase"]); }
    else if (p.danger !== undefined && dist(a, pl) <= p.danger) bolt(w, a);
    else consider(w, a, ["chase"]);
    return;
  }
  const chaser = chasers.find((g) => sees(w, a, g));
  if (chaser) {
    if (p.authority) { if (!posted || dist(a, chaser) <= REACT.sentry) join(w, a, chaser); }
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
  start(w, a, "chase", R && R.stimulus !== "noise" && R.steps.includes("report") ? ["flee", "report"] : ["flee", "recover"]);
}

/** One of the watch sees a comrade giving chase: they need no telling. */
function join(w: World, a: Actor, chaser: Actor) {
  const lead = REACTORS.get(chaser.kind)!.lead?.(chaser);
  if (!lead) return;
  sayFor(w, a, "join");
  REACTORS.get(a.kind)!.attack?.(w, a, { x: lead.x, y: lead.y, dx: lead.dx, dy: lead.dy, v: lead.v, door: lead.door, level: lead.level });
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
  if (a.recall?.deafUntil !== undefined && w.time < a.recall.deafUntil) return;
  sayFor(w, a, line);
  start(w, a, "noise", ["investigate", "search"], at);
  a.reaction!.urgent = true;
}

// ---------------------------------------------------------------- what they know of it already
/** With the golem in view and nothing going on: do they know it for something? */
function mind(w: World, a: Actor, pl: Actor) {
  const R = a.reaction, M = a.recall, r = REACTORS.get(a.kind)!, d = dist(a, pl);
  // tearing past them: heads turn, whoever they are
  if (pl.sprinting && !R && d <= REACT.rush && !(w.time < (M?.wantedUntil ?? 0))) { consider(w, a, ["rush"]); if (a.reaction) return; }
  if (natureOf(a)!.authority) {
    // it got away from them not long ago: they do not need to be told twice
    if (M?.wantedUntil !== undefined && w.time < M.wantedUntil) {
      if (d > REACT.knows || (r.posted?.(a) && d > REACT.sentry) || (R && R.stimulus !== "noise" && R.stimulus !== "suspect" && R.stimulus !== "rush")) return;
      const level = M.wantedLevel ?? 1;
      if (!(r.covers?.(w, a, pl, level) ?? true)) return; // (they let it go out there: they do not start again)
      sayFor(w, a, "again");
      r.attack?.(w, a, undefined, level);
      return;
    }
    if (R || r.posted?.(a) || d > REACT.shadowFrom || w.time - (M?.shadowedAt ?? -1e9) < REACT.shadowEvery) return;
    if (!(w.time < (M?.waryUntil ?? 0) || w.time < (M?.warnedUntil ?? 0))) return;
    a.recall = { ...M, shadowedAt: w.time };
    start(w, a, "suspect", ["shadow"]);
    return;
  }
  if (grudge(w, a) >= 2 && d <= REACT.dread[grudge(w, a)]) consider(w, a, ["dread"]);
}

/** One of the watch who knows the golem for a wanted thing tells any other they come near. */
function passWord(w: World, people: Actor[]) {
  const watch = people.filter((a) => natureOf(a)?.authority);
  for (const a of watch) {
    const until = a.recall?.wantedUntil ?? 0;
    if (w.time >= until) continue;
    for (const b of watch) {
      if (b === a || (b.recall?.wantedUntil ?? 0) >= until || dist(a, b) > REACT.gossip) continue;
      b.recall = { ...b.recall, wantedUntil: until, waryUntil: a.recall!.waryUntil, wantedLevel: Math.max(a.recall!.wantedLevel ?? 1, b.recall?.wantedLevel ?? 1) };
    }
  }
}

/**
 * The golem has just gone out of `area` by `door`, from `at` (sim/step.ts). Whoever was looking knows which way it went:
 * the watch go through after it, and anyone else can tell them when they ask.
 */
export function sawItLeave(w: World, area: Area, door: Portal, at: Point) {
  if (golemDead(player(w))) return;
  for (const a of [...actorsIn(w, area.id)]) {
    const r = REACTORS.get(a.kind), p = natureOf(a), H = a.life?.fight;
    if (!r || !p || a.area !== area.id || !r.present(w, a) || !(r.live?.(w, a) ?? true)) continue;
    if (H) {
      const saw = H.unseen <= PURSUIT.grip ? dist(a, at) <= p.sight.range && clearLine(area, a.x, a.y, at.x, at.y) : inSight(area, a, r.gaze(a), p.sight, at.x, at.y);
      if (saw) followOut(w, a, H, door);
    } else if (r.alert(w, a) && inSight(area, a, r.gaze(a), p.sight, at.x, at.y)) {
      noteDoor(w, a, area.id, door.id, doorstep(door));
      if (isHome(door.to.area)) sawItGoIn(w, a, door);
    }
  }
}

/** ...and it was somebody's front door. It may be their own; one of the watch goes in after it; a neighbour may or may not think it any of theirs. */
function sawItGoIn(w: World, a: Actor, door: Portal) {
  const own = homeRoom(a) === door.to.area, step = doorstep(door);
  if (natureOf(a)!.authority && REACTORS.get(a.kind)!.posted?.(a)) return; // (a gate is not left for it)
  if (own && !natureOf(a)!.authority) start(w, a, "trespass", ["goin", "eject", "report"], undefined, step, door.id);
  else consider(w, a, ["breakin"], step, door.id);
  const R = a.reaction;
  if (R && (R.stimulus === "breakin" || own)) { R.inside = door.id; R.eye = { x: step.x, y: step.y - 8 }; }
}
