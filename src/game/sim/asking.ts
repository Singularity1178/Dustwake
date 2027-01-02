// The watch asking people where the golem went (sim). No DOM, no Math.random, nothing saved.
//
// One of the watch who has lost it goes up to somebody near ("YOU! WHICH WAY DID IT GO?"). They see who is coming, stop
// and wait, and answer with what they themselves saw and nothing else (sim/memory.ts): it is right there; it went into
// the smithy; it ran east; they saw no more of it than the guard did; they saw nothing. How ready they are to say so is
// their profile's `helpful`, but someone the golem has hurt always is. The guard runs on what they are told, and shouts
// it to the others.
//
// The other way about, somebody who has just seen it and sees a guard casting about calls out unasked (`callAfter`).
import { ASK } from "../content/reactions";
import { actorById, getArea, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import type { Area } from "../world/area";
import { nearestFree } from "./collision";
import { roomOf } from "../world/rooms";
import { doorstep, farSide, isRoom, wayById } from "./doors";
import { grudge, lastSaw, wayName, type Sighting } from "./memory";
import { informed, passOn, type Hunt, type Phase, type Went } from "./pursuit";
import { natureOf, roll, sayFor, seesGolem, start } from "./reactions";
import { REACTORS, type Gesture, type Lead } from "./reactors";
import { clearReach, hiddenAt } from "./senses";

type Point = { x: number; y: number };

export interface Question {
  who: string;
  /** Seconds into this part of it: going over, waiting for the answer, taking it in. */
  t: number; asked: boolean; answered: boolean;
  /** What they said, once they have said it. */
  lead: Lead | null;
  /** What to go back to if it comes to nothing. */
  back: Phase;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Something of theirs worth hearing, for someone whose own news is `news` seconds old. */
function freshOf(w: World, b: Actor, news: number): Sighting | null {
  const s = lastSaw(w, b);
  return s && s.area === b.area && w.time - s.t <= ASK.memory && s.t > w.time - news + 0.25 ? s : null;
}

/** Somebody near who can be asked, and has not been lately. One who saw something catches the eye first; so does a keeper. */
function witnessNear(w: World, a: Actor, H: Hunt): Actor | null {
  const area = getArea(w, a.area);
  let best: Actor | null = null, cost = Infinity;
  for (const b of actorsIn(w, a.area)) {
    if (b === a || b.area !== a.area || H.asked.includes(b.id)) continue;
    // (a shopkeeper nobody has looked in on is at the counter by now, or gone from it)
    if (b.keeper) REACTORS.get(b.kind)?.rouse?.(w, b);
    const r = REACTORS.get(b.kind), d = dist(a, b);
    if (!r || d > ASK.range || natureOf(b)?.authority || !r.present(w, b) || !r.alert(w, b) || !(r.live?.(w, b) ?? true)) continue;
    // (nobody running for their life stops to talk, and one on the way to tell the watch is coming anyway)
    const step = b.reaction?.steps[0];
    if (step === "flee" || step === "hide" || step === "cower" || step === "report" || step === "answer") continue;
    if (w.time - (b.recall?.askedAt ?? -1e9) < ASK.again || !clearReach(area, a.x, a.y, b.x, b.y)) continue;
    const c = d - (freshOf(w, b, H.news) ? 56 : 0) - (r.rooted ? 40 : 0);
    if (c < cost) { cost = c; best = b; }
  }
  return best;
}

/** Go and ask somebody, if there is anybody. `back`: what to go on with if they are no help. */
export function askSomeone(w: World, a: Actor, H: Hunt, back: Phase): boolean {
  const b = witnessNear(w, a, H);
  if (!b) return false;
  H.ask = { who: b.id, t: 0, asked: false, answered: false, lead: null, back };
  H.phase = "ask"; H.to = null; H.t = 0;
  return true;
}

/** Having knocked at `who`'s door: they come and open it, and are asked in the doorway. False: they do not come to it. */
export function askAt(w: World, a: Actor, H: Hunt, who: string): boolean {
  const b = actorById(w, who);
  if (!b || !REACTORS.get(b.kind)?.openDoor?.(w, b)) return false;
  b.reaction!.guard = a.id;
  H.ask = { who, t: 0, asked: false, answered: false, lead: null, back: "search" };
  H.phase = "ask"; H.to = null; H.t = 0;
  return true;
}

/** Stand and look at them. */
function attend(a: Actor, b: Actor, pose: "stand" | "chat") {
  REACTORS.get(a.kind)!.face(a, b.x, b.y);
  a.life!.pose = pose;
}

/** One step of asking: over to them, the question, the answer, and off again. */
export function tickQuestion(w: World, a: Actor, H: Hunt, dt: number, run: (to: Point) => Went) {
  const Q = H.ask!, b = actorById(w, Q.who), r = b && REACTORS.get(b.kind);
  const drop = () => { H.asked.push(Q.who); H.ask = null; H.phase = Q.back; H.to = null; H.t = 0; };
  const step = b?.reaction?.steps[0];
  if (!b || !r || b.area !== a.area || !r.present(w, b) || !r.alert(w, b) || step === "flee" || step === "hide") { drop(); return; }
  Q.t += dt;
  const area = getArea(w, a.area), reach = r.rooted ? ASK.counter : ASK.reach;
  // (footsteps on the other side of the door)
  if (step === "open") { Q.t = 0; a.moving = false; a.vx = 0; a.vy = 0; a.life!.pose = "stand"; a.facing = "up"; return; }
  if (!Q.asked) {
    // they see who is making for them, and wait
    if (dist(a, b) <= ASK.hail && step !== "answer") {
      start(w, b, "asked", ["answer"]);
      b.reaction!.guard = a.id;
    }
    if (dist(a, b) > reach || !clearReach(area, a.x, a.y, b.x, b.y)) {
      if (Q.t > ASK.approach) { drop(); return; }
      if (!H.to || dist(H.to, b) > reach + 4) H.to = beside(area, a, b, reach);
      if (run(H.to) === "moving") return;
      if (dist(a, b) > reach + 10) { drop(); return; } // no way to them
    }
    attend(a, b, "chat");
    sayFor(w, a, isRoom(area, roomOf(w, a)) && r.rooted ? "ask.room" : "ask", undefined, b);
    Q.asked = true; Q.t = 0;
    return;
  }
  attend(a, b, Q.answered ? "stand" : "chat");
  if (!Q.answered) {
    if (Q.t < ASK.listen) return;
    Q.answered = true; Q.t = 0;
    Q.lead = answer(w, b, a, H.news);
    return;
  }
  if (Q.t < ASK.digest) return;
  if (!Q.lead) {
    if (roll(w, a, "noluck") < 0.4) sayFor(w, a, "noluck", undefined, b);
    drop();
    return;
  }
  const lead = Q.lead;
  H.asked.push(b.id);
  sayFor(w, a, "onit");
  informed(H, lead);
  passOn(w, a, H);
}

/** A place to stand and talk to them, on the asker's own side. */
function beside(area: Area, a: Actor, b: Actor, reach: number): Point {
  const d = dist(a, b) || 1, off = Math.min(d, reach - 6);
  return nearestFree(area, b.x + (a.x - b.x) / d * off, b.y + (a.y - b.y) / d * off, [], [8, 4]) ?? { x: b.x, y: b.y };
}

/** `b` answers `to` as they are able: says it, shows it, and (if it is any use) hands over a lead. */
function answer(w: World, b: Actor, to: Actor, news: number): Lead | null {
  const { step, fill, lead, look, pose } = testimony(w, b, news), r = REACTORS.get(b.kind)!;
  b.recall = { ...b.recall, askedAt: w.time };
  const at = look ?? to;
  r.face(b, at.x, at.y);
  r.gesture?.(b, pose);
  sayFor(w, b, step, undefined, to, fill);
  if (b.reaction?.steps[0] === "answer") { b.reaction.told = true; b.reaction.t = 0; }
  return lead;
}

interface Testimony { step: string; fill?: Record<string, string>; lead: Lead | null; look?: Point; pose: Gesture }

/** What `b` has to say to one whose own news of it is `news` seconds old. Only ever what they saw. */
export function testimony(w: World, b: Actor, news: number): Testimony {
  const area = getArea(w, b.area), indoors = isRoom(area, roomOf(w, b));
  const willing = grudge(w, b) >= 2 || roll(w, b, "tell") < (natureOf(b)?.helpful ?? 0.6);
  const now = seesGolem(w, b), s = now ? lastSaw(w, b) ?? null : freshOf(w, b, news);
  if (!s) {
    const old = lastSaw(w, b);
    if (old && old.area === b.area && w.time - old.t <= ASK.memory) return { step: "tell.stale", lead: null, pose: "shake" };
    return { step: indoors ? "tell.room" : "tell.none", lead: null, pose: "shake" };
  }
  if (!willing) return { step: "tell.wont", lead: null, pose: "shake" };
  if (now) return { step: "tell.here", lead: { x: s.x, y: s.y, dx: s.dx, dy: s.dy, v: s.v }, look: s, pose: "point" };
  if (s.door) {
    const p = wayById(area, s.door), at = p ? doorstep(p) : s;
    const lead = { x: at.x, y: at.y, door: s.door };
    const place = p && (p.house ? p.label : farSide(w, p)?.label);
    return indoors || !place ? { step: indoors ? "tell.out" : "tell.spot", lead, look: at, pose: "point" }
      : { step: "tell.door", fill: { PLACE: place }, lead, look: at, pose: "point" };
  }
  if (!s.dx && !s.dy) return { step: "tell.spot", lead: { x: s.x, y: s.y }, look: s, pose: "point" };
  const at = reckon(area, s, w.time - s.t);
  return { step: "tell.way", fill: { WAY: wayName(s.dx, s.dy) }, lead: { x: at.x, y: at.y, dx: s.dx, dy: s.dy, v: s.v }, look: { x: b.x + s.dx * 40, y: b.y + s.dy * 40 }, pose: "point" };
}

/** Where something seen `age` seconds ago has got to if it kept on: along its way, as far as the ground is open. */
function reckon(area: Area, s: Sighting, age: number): Point {
  const far = Math.min(ASK.reckon, Math.max(s.v, 30) * age);
  let d = 0;
  while (d + 8 <= far && !hiddenAt(area, s.x + s.dx * (d + 16), s.y + s.dy * (d + 16))) d += 8;
  return { x: s.x + s.dx * d, y: s.y + s.dy * d };
}

/** What someone taken up with something can still break off to shout. */
const FREE = new Set<string | undefined>([undefined, "stare", "confront", "recover", "listen", "search"]);

/**
 * Those of `people` who have just seen the golem call out to one of the watch near them who has lost it: now and then,
 * and only if they are the sort. Called on the watch's look round (sim/awareness.ts), for each guard at a loss.
 */
export function callAfter(w: World, guard: Actor, people: readonly Actor[]) {
  const H = guard.life?.fight;
  if (!H || H.ask || H.news < 1.5) return;
  const area = getArea(w, guard.area);
  for (const b of people) {
    const r = REACTORS.get(b.kind);
    if (b === guard || b.area !== guard.area || !r || natureOf(b)?.authority || dist(b, guard) > ASK.call) continue;
    if (!FREE.has(b.reaction?.steps[0]) || w.time - (b.recall?.calledAt ?? -1e9) < ASK.callEvery) continue;
    if (!r.present(w, b) || !r.alert(w, b) || !(r.live?.(w, b) ?? true) || !clearReach(area, b.x, b.y, guard.x, guard.y)) continue;
    const s = freshOf(w, b, H.news);
    if (!s || (w.time - s.t > ASK.callFresh && !s.door)) continue;
    b.recall = { ...b.recall, calledAt: w.time };
    const said = testimony(w, b, H.news);
    if (!said.lead) continue; // (they saw, and keep it to themselves)
    start(w, b, "asked", ["answer"]);
    b.reaction!.guard = guard.id;
    const lead = answer(w, b, guard, H.news);
    if (!lead) continue;
    sayFor(w, guard, "onit");
    informed(H, lead);
    passOn(w, guard, H);
    return;
  }
}
