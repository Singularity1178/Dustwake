// The watch taking the golem alive, and keeping it (sim). No DOM, no Math.random.
//
// THE ARREST. When one of the watch turns on the golem (sim/folk.ts: folkReactor.attack) it is to arrest it, unless what
// it did was a killing or it has lately resisted (`arrestable`). They run it down as they always did, but do not strike:
// close enough, they order it to halt. Standing still gives itself up; getting away is only a chase that goes on; walking
// on with a guard at its shoulder, or hitting anybody, is resisting, and then it is a fight like any other.
//
// Held (`Stop`), somebody puts it to the golem what it is held for and what it can do about it (content/dialogue.ts:
// `arrest`). It can only answer a guard golem, but the watch have to find that out: until they know it cannot speak to
// them (sim/renown.ts) a person asks, if there is one there to. They get no answer, and it comes to them that a golem
// might talk to a golem. So one is called: one near by walks over, one further off is sent for while the picture is dark.
// Once they know, that is the first thing they do. World.arrest is saved, and so is everybody's part in it.
//
// THE CELL. World.custody (saved): held until an hour of a day, in the watch house at Westwake's gate. It can wait, lie
// down and let the time go by (`serveTime`), or hit the door: a jailer hears the first blow, mends it after a few, and
// after a few more opens it and comes in (`storm`), as they do at once if it hits anybody through the bars. Out of the
// cell by whatever way before its time is an escape (`outOfCell`). The jailer is relieved every so often by somebody who
// walks in to do it; if they are gone, nobody is there until somebody does.
import { DAY_SECONDS, hash01 } from "../content/daycycle";
import { ARCHETYPES } from "../content/folk";
import { CAPTIONS, JAIL, JUSTICE, JUSTICE_LINES, chargeOf, type ArrestAnswer, type JusticeLine, type Stop } from "../content/justice";
import { moneyText } from "../content/money";
import { SOUNDS } from "../content/reactions";
import type { Area, PropInst } from "../world/area";
import { doorIn, houseById, type House } from "../world/houses";
import { actorsIn } from "../world/presence";
import { actorsInRoom, roomOf } from "../world/rooms";
import { spotIn } from "../world/zones";
import { actorById, emit, enterArea, getArea, player, type Actor, type World } from "../world/world";
import { rebuild } from "./breaking";
import { nearestFree } from "./collision";
import { golemDead } from "./combat";
import { assignDuty, calm, folkCatchUp, folkPresent, isFolk, setDown, turnHostile } from "./folk";
import { wakeAll } from "./homes";
import { interlude, interluding, passTime } from "./interlude";
import { canAfford, spendCoins } from "./money";
import { gravityOf, knowsResisted, learnWarrant, newWarrant } from "./memory";
import { circleOf, knows, ledgerOf, placeName, settlementOf } from "./renown";
import { REACTORS } from "./reactors";
import { clearReach } from "./senses";
import { SCRIPTS, TERMS, WORDS } from "./talkTerms";

const isConstruct = (a: Actor) => !!ARCHETYPES[a.person?.archetype ?? ""]?.construct;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const termsOf = (level: number) => JUSTICE.terms[Math.max(1, Math.min(2, level))];

function speak(w: World, a: Actor | undefined, what: JusticeLine, fill: Record<string, string> = {}) {
  if (!a) return;
  const pool = JUSTICE_LINES[what][isConstruct(a) ? "construct" : "watch"];
  let line: string = pool[Math.floor(hash01(`${w.seed}:${a.id}:${what}:${Math.floor(w.time)}`, 71) * pool.length)];
  for (const [k, v] of Object.entries(fill)) line = line.replace(`{${k}}`, v);
  emit(w, { t: "folkSay", folk: a.id, line, urgent: true });
}

// ---------------------------------------------------------------- standing with the law
/** Is there anybody of this settlement who knows that it lately resisted arrest? They offer it no terms; the rest have not heard. */
export const isResisting = (w: World, zone: string) => w.actors.some((a) => knowsResisted(w, a) && settlementOf(a) === zone);
/** One of the watch learns that it resisted arrest: they were there, or it was their cell. */
const defiedBy = (w: World, a: Actor, zone: string, level: number) => learnWarrant(w, a, newWarrant(w, zone, level, w.day + JUSTICE.resisting / 24));
/** `a` comes up on comrades already fighting it: that tells them all they need to know. */
export function hearResisted(w: World, a: Actor): boolean {
  if (knowsResisted(w, a)) return true;
  const zone = settlementOf(a);
  const g = actorsIn(w, a.area).find((b) => b !== a && b.area === a.area && !!b.life?.fight && !b.life.fight.arrest && knowsResisted(w, b) && settlementOf(b) === zone && dist(a, b) <= SOUNDS.shout);
  if (g) defiedBy(w, a, zone!, Math.max(2, g.life!.fight!.level));
  return !!g;
}
/** Is it locked up (not: served its time and on its way out)? */
export const inCell = (w: World) => !!w.custody && !w.custody.free;
/** Nobody minds it being where it is: it was put there. */
export const excused = (w: World) => !!w.custody && inJail(w, player(w));
/** In the watch house, on whichever side of the bars. */
const inJail = (w: World, a: Actor) => a.area === JAIL.area && roomOf(w, a) === JAIL.room;
export const stopOf = (w: World): Readonly<Stop> | undefined => w.arrest.stop ?? undefined;
const letGo = (w: World) => { w.arrest = { stop: null, halt: null }; };

/** Would `a` take the golem alive, for a thing as bad as `level`? */
export function arrestable(w: World, a: Actor, level: number): boolean {
  const zone = settlementOf(a);
  return !!zone && level < JUSTICE.grave && !knowsResisted(w, a) && !inCell(w);
}

/** Everyone of a settlement who is out to arrest it. */
const arresting = (w: World, zone: string) => w.actors.filter((a) => a.life?.fight?.arrest && settlementOf(a) === zone);

/** It will not come quietly. Whoever was there arresting it fights it instead, and goes on wanting to for some hours. */
export function resist(w: World, zone: string) {
  const pl = player(w), S = w.arrest.stop, by = arresting(w, zone).filter((a) => a.area === pl.area && dist(a, pl) <= SOUNDS.shout);
  letGo(w);
  for (const a of by) { const F = a.life!.fight!; F.arrest = false; F.level = Math.max(F.level, 2); F.cool = Math.max(F.cool, 0.5); defiedBy(w, a, zone, F.level); }
  speak(w, by.find((a) => a.id === S?.captor) ?? by[0], "resist");
}

/** The golem has hit somebody (sim/strike.ts). With the watch in the middle of arresting it, that is an answer; through the bars, it brings them in. */
export function struckOut(w: World, killed: boolean) {
  if (inCell(w)) {
    const C = w.custody!, J = jailerOf(w);
    C.blood = Math.max(C.blood ?? 0, gravityOf("struck", killed));
    if (!C.storming) { C.storming = true; delete C.stepped; speak(w, J, "struck"); }
    return;
  }
  const zone = w.arrest.stop?.zone ?? w.arrest.halt?.zone;
  if (zone) resist(w, zone);
}

// ---------------------------------------------------------------- the arrest
/**
 * One step of somebody who is out to arrest the golem and has it in view (sim/folk.ts: tickFight, in place of a
 * thrust). `run` takes them a step of the chase.
 */
export function arrestStep(w: World, a: Actor, run: (to: { x: number; y: number }) => void) {
  const pl = player(w), L = a.life!, F = L.fight!, d = dist(a, pl), S = w.arrest.stop, zone = settlementOf(a)!;
  const stand = () => { L.goal = null; L.path = []; L.state = "do"; L.pose = "stand"; a.moving = false; REACTORS.get(a.kind)!.face(a, pl.x, pl.y); };
  // (come up on it with the others already fighting)
  if (!S && hearResisted(w, a)) { F.arrest = false; F.level = Math.max(F.level, 2); return; }
  if (S) {
    // it is held: whoever talks comes close, the rest stand round
    const near = a.id === S.speaker ? JUSTICE.speak : a.id === S.captor ? JUSTICE.reach : JUSTICE.ring;
    if (d > near) run(pl); else stand();
    return;
  }
  if (d > JUSTICE.reach) { run(pl); return; }
  let H = w.arrest.halt;
  if (!H || w.time - H.at > 6 || H.zone !== zone) {
    w.arrest.halt = H = { zone, t: 0, still: 0, at: w.time };
    speak(w, a, "halt"); F.shout = 6;
    emit(w, { t: "message", text: "STAND STILL TO GIVE YOURSELF UP" });
  }
  const dt = Math.min(0.1, w.time - H.at); // (several of them at its heels count the time once)
  H.at = w.time; H.t += dt;
  H.still = Math.hypot(pl.vx, pl.vy) < JUSTICE.still ? H.still + dt : 0;
  if (H.still >= JUSTICE.stillFor) seize(w, a);
  else if (H.t >= JUSTICE.patience) { resist(w, zone); return; }
  if (d > JUSTICE.close) run(pl); else stand();
}

function seize(w: World, a: Actor) {
  const pl = player(w), zone = settlementOf(a)!, by = arresting(w, zone), level = Math.max(...by.map((g) => g.life!.fight!.level));
  const S: Stop = {
    zone, area: pl.area, level, charge: by.map((g) => g.life!.fight!.charge).find((c) => !!c) ?? chargeOf(undefined, level),
    at: { x: pl.x, y: pl.y }, captor: a.id, speaker: a.id, phase: "over", t: 0, asks: 0,
  };
  w.arrest = { stop: S, halt: null };
  const known = by.some((g) => g.area === pl.area && dist(g, pl) <= JUSTICE.near && knows(w, g, "voiceless"));
  if (isConstruct(a)) {
    // (a person does the asking while they still think it can answer one)
    const man = known ? undefined : personNear(w, zone);
    if (man) { S.speaker = man.id; summon(w, man, S); speak(w, a, "over", { UNIT: man.person!.name }); }
    else speak(w, a, "seize");
    return;
  }
  const unit = known ? unitFor(w, zone, a) : undefined;
  if (unit) call(w, S, unit, a, true); else speak(w, a, "seize");
}

/** One of the watch, a person, near enough to come over and do the talking. */
function personNear(w: World, zone: string): Actor | undefined {
  const pl = player(w);
  return actorsIn(w, pl.area).filter((a) => a.area === pl.area && isFolk(a) && circleOf(a) === "watch" && settlementOf(a) === zone && folkPresent(a) && a.life!.pose !== "lie"
    && !a.task && !(a.job && a.job.status !== "done") && dist(a, pl) <= JUSTICE.near).sort((a, b) => dist(a, pl) - dist(b, pl))[0];
}
/** The guard golem that could be got to talk to it, now that a person has had no answer. Undefined: there is none, or it has been tried. */
function kinOf(w: World): Actor | undefined {
  const S = w.arrest.stop, who = S && actorById(w, S.speaker);
  return !S || S.called || !who || isConstruct(who) ? undefined : unitFor(w, S.zone, who);
}
/** `by` has a guard golem do the talking: over here, if it is near; else somebody goes for it. `known`: they know the golem cannot speak to them. */
function call(w: World, S: Stop, unit: Actor, by: Actor, known: boolean) {
  const pl = player(w), near = unit.area === pl.area && dist(unit, pl) <= JUSTICE.near;
  S.speaker = unit.id; S.called = true; S.t = 0; S.asks = 0; S.phase = near ? "over" : "fetch";
  if (near) summon(w, unit, S);
  speak(w, by, near ? (known ? "over" : "kin") : known ? "fetch" : "kinFetch", { UNIT: unit.person!.name });
}

/** The guard golem of a settlement that is nearest and can come. */
function unitFor(w: World, zone: string, near: Actor): Actor | undefined {
  const far = (a: Actor) => (a.area === near.area ? dist(a, near) : 1e6);
  return w.actors.filter((a) => isFolk(a) && isConstruct(a) && settlementOf(a) === zone && folkPresent(a) && !a.task && !(a.job && a.job.status !== "done")).sort((a, b) => far(a) - far(b))[0];
}
/** It joins the arrest: to talk, not to chase. */
function summon(w: World, unit: Actor, S: Stop) {
  if (!unit.life!.fight) turnHostile(w, unit, undefined, S.level);
  const F = unit.life!.fight;
  if (F) { F.arrest = true; F.charge = S.charge; }
  unit.life!.seen = w.time;
}

/** Ground a little way off that it could have walked from, in view of the golem. */
function approach(area: Area, pl: Actor): { x: number; y: number } {
  const [lo, hi] = JUSTICE.fetch.from;
  for (let r = hi; r >= lo; r -= 8) for (let i = 0; i < 16; i++) {
    const a = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 8), x = pl.x + Math.cos(a) * r, y = pl.y + Math.sin(a) * r * 0.8, f = nearestFree(area, x, y, [], [14, 7]);
    if (f && dist(f, { x, y }) < 6 && clearReach(area, f.x, f.y, pl.x, pl.y)) return f;
  }
  return nearestFree(area, pl.x + 24, pl.y, [], [10, 5]) ?? pl;
}

/** The golem's answer (the `arrest` effect: content/dialogue.ts), to whoever asked. */
export function answerArrest(w: World, a: Actor, answer: ArrestAnswer) {
  const S = w.arrest.stop;
  if (!S || a.id !== w.playerId || S.phase !== "ask") return;
  if (answer === "resist") { resist(w, S.zone); return; }
  if (answer === "fine") { if (spendCoins(w, a, termsOf(S.level).fine)) settled(w, S); return; }
  const unit = answer === "quiet" ? kinOf(w) : undefined;
  if (unit) { call(w, S, unit, actorById(w, S.speaker)!, false); return; }
  S.phase = "lead"; S.t = 0;
  speak(w, actorById(w, S.captor), "march");
}

/** Paid up: they have nothing more against it. */
function settled(w: World, S: Stop) {
  const L = ledgerOf(w, S.zone);
  L.record.fined++;
  speak(w, actorById(w, S.speaker), "paid");
  cleanSlate(w, S.zone);
}

/** The watch of a settlement want nothing more of the golem, and nobody anywhere wants it for what it did there. (Whoever it frightened has not forgotten it.) */
function cleanSlate(w: World, zone: string) {
  letGo(w);
  for (const a of w.actors) {
    if (!a.life) continue;
    if (settlementOf(a) !== zone) {
      if (a.recall?.wantedZone === zone) { const { wantedUntil: _u, waryUntil: _w, wantedLevel: _l, wantedZone: _z, resistUntil: _r, toTell: _t, ...rest } = a.recall; a.recall = rest; }
      continue;
    }
    if (a.life.fight) calm(a);
    if (!ARCHETYPES[a.person!.archetype].construct && ARCHETYPES[a.person!.archetype].reactions !== "watch") continue;
    if (a.reaction) { a.reaction = null; calm(a); }
    a.recall = { grudge: a.recall?.grudge };
  }
  // (and what is on the road about it comes to nothing)
  for (const c of w.word.road) if (c.warrant?.zone === zone) delete c.warrant;
  delete w.word.empty;
}

function tickStop(w: World, S: Stop, dt: number) {
  const pl = player(w);
  if (interluding(w)) return; // (the picture is going dark: whatever is next happens then)
  if (golemDead(pl) || !arresting(w, S.zone).length) { letGo(w); return; }
  if (pl.area !== S.area || dist(pl, S.at) > JUSTICE.leash) { resist(w, S.zone); return; }
  let captor = actorById(w, S.captor);
  if (!captor?.life?.fight?.arrest) { captor = arresting(w, S.zone)[0]; S.captor = captor.id; }
  let who = actorById(w, S.speaker);
  if (S.phase !== "fetch" && !who?.life?.fight?.arrest) { who = captor; S.speaker = captor.id; }
  S.t += dt;
  switch (S.phase) {
    case "fetch": {
      if (S.t < JUSTICE.fetch.beat) break;
      const unit = who, name = unit?.person?.name ?? "";
      interlude(w, CAPTIONS.fetch.map((l) => l.replace("{UNIT}", name)), () => {
        S.phase = "over"; S.t = 0;
        if (!unit || !actorById(w, unit.id)) { S.speaker = S.captor; return; }
        passTime(w, JUSTICE.fetch.hours);
        const at = approach(getArea(w, pl.area), pl);
        setDown(w, unit, pl.area, at.x, at.y);
        summon(w, unit, S);
      });
      break;
    }
    case "over":
      if (who && dist(who, pl) <= JUSTICE.speak + 6 && S.t > 0.6) ask(w, S, who);
      else if (S.t > JUSTICE.coming) { if (S.speaker === S.captor || (who && dist(who, pl) < 60)) ask(w, S, who!); else { S.speaker = S.captor; S.t = 0; } }
      break;
    case "ask":
      // (the world stands still while the window is up: time going by here is the window closed, and no answer given)
      if (S.t < JUSTICE.again) break;
      if (S.asks >= JUSTICE.asks) answerArrest(w, pl, "quiet");
      else { speak(w, who, "again"); ask(w, S, who!); }
      break;
    case "lead": {
      if (S.t < JUSTICE.lead) break;
      const near = S.zone === JAIL.zone;
      interlude(w, near ? CAPTIONS.march : CAPTIONS.road.map((l) => l.replace("{PLACE}", placeName(S.zone))), () => imprison(w, S.zone, S.level, S.charge));
      break;
    }
  }
}

function ask(w: World, S: Stop, who: Actor) {
  S.phase = "ask"; S.t = 0; S.asks++;
  const pl = player(w);
  REACTORS.get(who.kind)!.face(who, pl.x, pl.y);
  emit(w, { t: "dialogue", actor: pl.id, npc: who.id, script: "arrest", segment: isConstruct(who) ? "arrest.golem" : "arrest.human" });
}

// ---------------------------------------------------------------- the cell
/** The cell's own fittings, by their ids (the surface has some thirty thousand props: they are looked for once). */
const fittings = new WeakMap<object, { door?: string; rail?: string }>();
function fittingOf(area: Area, what: "door" | "rail"): PropInst | undefined {
  let f = fittings.get(area.base);
  if (!f) fittings.set(area.base, (f = { door: area.props.find((p) => p.kind === JAIL.door)?.id, rail: area.props.find((p) => p.kind === JAIL.rail)?.id }));
  const id = f[what];
  return id ? area.prop(id) : undefined;
}
const cellDoor = (area: Area) => fittingOf(area, "door");
const spotAt = (area: Area, id: string) => spotIn(area, id, JAIL.room);
/** Hours still to serve. */
export const hoursLeft = (w: World) => (w.custody ? Math.max(0, (w.custody.until - w.day) * 24) : 0);

/** Into the cell with it, for a thing as bad as `level` done in `zone`. */
export function imprison(w: World, zone: string, level: number, charge = chargeOf(undefined, level)) {
  const pl = player(w), area = getArea(w, JAIL.area), at = spotAt(area, JAIL.spots.in)!;
  cleanSlate(w, zone);
  if (zone !== JAIL.zone) cleanSlate(w, JAIL.zone);
  ledgerOf(w, zone).record.arrests++;
  passTime(w, zone === JAIL.zone ? JUSTICE.road.near : JUSTICE.road.far);
  rebuild(w, area, houseById(area, JAIL.room)!, at); // (whoever broke out of it last, or into it, the hole is bricked up by now)
  enterArea(w, pl, area.id, at.x, at.y);
  pl.facing = "down"; pl.moving = false; pl.sprinting = false; pl.mode = "normal"; pl.queue = []; pl.job = null;
  const door = cellDoor(area);
  if (door) area.setPropState(door.id, { open: false, dmg: 0 });
  w.custody = { zone, area: area.id, charge, since: w.day, until: w.day + termsOf(level).hours / 24, free: false, blows: 0, added: 0, mended: 0, jailer: null, next: null, shift: 0 };
  folkCatchUp(w, area);
  postJailer(w, area);
  emit(w, { t: "jailed", actor: pl.id, hours: termsOf(level).hours });
}

/** Which of Westwake's watch could sit with a prisoner: whoever is off the gates, the likeliest first (up, and in the house already). */
function couldMind(w: World): Actor[] {
  const C = w.custody!;
  const could = w.actors.filter((a) => isFolk(a) && a.person!.zone === JAIL.zone && a.person!.archetype === "watch" && a.id !== C.jailer && !a.life!.fight && !a.reaction && !a.life!.post && !a.task && !(a.job && a.job.status !== "done"));
  const rank = (a: Actor) => (a.life!.pose === "lie" ? 2 : inJail(w, a) ? 0 : 1) + hash01(`${w.seed}:${a.id}:${Math.floor(w.day * 24)}`, 72);
  return could.sort((x, y) => rank(x) - rank(y));
}
/** Give `a` the prisoner to mind, standing at (x, y): they go there at once, whatever they were in the middle of. */
function mind(w: World, a: Actor, area: Area, x: number, y: number, facing: Actor["facing"]) {
  assignDuty(a, { act: "post", area: area.id, x, y, facing, until: w.custody!.until + 1, label: "jailer" });
  a.life!.plan = "";
}
/** Nobody has a prisoner to mind any more. */
function dismiss(w: World) {
  for (const a of w.actors) if (a.life?.duty?.label === "jailer") { assignDuty(a, null); a.life.plan = ""; }
}
const minding = (w: World, id: string | null): Actor | undefined => {
  const a = id ? actorById(w, id) : undefined;
  return a?.life && inJail(w, a) ? a : undefined;
};
/** Whoever is minding the cell, if they still are. */
const jailerOf = (w: World) => minding(w, w.custody?.jailer ?? null);

/** The watch house has been laid out again round its prisoner (world/resettle.ts): it is in the cell, and somebody is with it. */
export function manTheCell(w: World) {
  const C = w.custody!, area = getArea(w, C.area), at = spotAt(area, JAIL.spots.in)!, pl = player(w), door = cellDoor(area);
  Object.assign(pl, { area: area.id, x: at.x, y: at.y });
  Object.assign(C, { blows: 0, jailer: null, next: null }); delete C.stepped;
  if (door) area.setPropState(door.id, { open: C.free, dmg: 0 });
  if (!C.free) postJailer(w, area);
}

/** Somebody is with the prisoner from the start: they came in together. */
function postJailer(w: World, area: Area) {
  const C = w.custody!, at = spotAt(area, JAIL.spots.guard), a = at && couldMind(w)[0];
  C.shift = w.day + (a ? JUSTICE.turn : JUSTICE.missing) / 24;
  if (!at || !a) return;
  C.jailer = a.id;
  setDown(w, a, area.id, at.x, at.y);
  mind(w, a, area, at.x, at.y, at.facing);
}

/** The next to sit there: when it is time, they come in from the street (or get up from where they are in the house) and walk over. */
function tickRelief(w: World, area: Area) {
  const C = w.custody!, at = spotAt(area, JAIL.spots.guard);
  if (!at) return;
  if (C.jailer && !jailerOf(w)) { C.jailer = null; delete C.stepped; C.shift = w.day + JUSTICE.missing / 24; }
  const J = jailerOf(w), N = minding(w, C.next);
  if (!N || N.life!.duty?.label !== "jailer") {
    C.next = null;
    // (with nobody at it, whoever is up and about in the house sees that for themselves)
    const could = couldMind(w), here = J ? undefined : could.find((a) => inJail(w, a) && a.life!.pose !== "lie");
    if (here && C.storming) { C.jailer = here.id; return; }
    if (!here && w.day < C.shift) return;
    const a = here ?? could[0];
    if (!a) { C.shift = w.day + JUSTICE.missing / 24; return; }
    C.next = a.id; C.shift = w.day;
    if (!inJail(w, a)) { const p = doorIn(houseById(area, JAIL.room)!); setDown(w, a, area.id, p.x, p.y); a.facing = "up"; }
    const side = nearestFree(area, at.x + JUSTICE.beside, at.y, [], [8, 4]) ?? at;
    mind(w, a, area, side.x, side.y, at.facing);
    return;
  }
  // (nobody changes places in the middle of seeing to the door; and one who cannot get through the crowd is near enough)
  if (C.stepped !== undefined || (dist(N, N.life!.duty!) > JUSTICE.there && w.day < C.shift + JUSTICE.turn / 24)) return;
  if (J) { speak(w, J, "off"); assignDuty(J, null); J.life!.plan = ""; speak(w, N, "on"); }
  else if (C.storming) speak(w, N, "found");
  C.jailer = N.id; C.next = null; C.shift = w.day + JUSTICE.turn / 24;
  mind(w, N, area, at.x, at.y, at.facing);
}

/** Is it on the wrong side of the bars? */
function outOfCell(area: Area, pl: Actor): boolean {
  const door = cellDoor(area), rail = fittingOf(area, "rail"), at = spotAt(area, JAIL.spots.in);
  return !!door && !!rail && !!at && (pl.y > door.y || pl.x > rail.x !== at.x > rail.x);
}

function tickCustody(w: World) {
  const C = w.custody!, pl = player(w), area = getArea(w, C.area);
  if (C.free) { if (!inJail(w, pl)) w.custody = null; return; } // out of the building: that is the end of it
  if (golemDead(pl)) return;
  if (!inJail(w, pl) || outOfCell(area, pl)) { escape(w, area); return; }
  if (w.day >= C.until && !C.storming) { release(w); return; }
  tickRelief(w, area);
  const J = jailerOf(w), door = cellDoor(area);
  if (!J) return;
  if (C.storming && C.stepped === undefined) stepOver(w, area, J);
  if (C.stepped === undefined) return;
  // on the way over to put a stop to the noise
  const there = !door || Math.abs(J.x - door.x) + Math.abs(J.y - door.y) <= JUSTICE.mend;
  if (!there && w.time - C.stepped < JUSTICE.mendBy) return;
  if (C.storming) { storm(w, area); return; }
  delete C.stepped;
  C.blows = 0; C.mended++;
  if (door) area.setPropState(door.id, { dmg: 0 });
  rebuild(w, area, houseById(area, JAIL.room)!, spotAt(area, JAIL.spots.in)!);
  const at = spotAt(area, JAIL.spots.guard), last = C.mended >= JUSTICE.mends;
  C.added += JUSTICE.extra; C.until += JUSTICE.extra / 24;
  speak(w, J, last ? "last" : "stop");
  emit(w, { t: "message", text: `THE CELL IS MENDED. ${JUSTICE.extra} HOURS ADDED TO YOUR SENTENCE` });
  // (and back to where they were sitting)
  if (at) mind(w, J, area, at.x, at.y, at.facing);
}

/** The jailer gets up and goes to the door. */
function stepOver(w: World, area: Area, J: Actor) {
  const door = cellDoor(area);
  w.custody!.stepped = w.time;
  if (door) mind(w, J, area, door.x, door.y + 14, "up");
}

/** It is a prisoner no longer, and has not been let go. */
function outlaw(w: World) {
  w.custody = null;
  dismiss(w);
}
/**
 * Every one of the watch in the house who is up knows that it is out, and goes for it, offering no terms. (A shout wakes
 * those it reaches.) The rest hear of it from them; with nobody there to see, when somebody next looks in at the cell.
 */
function allOnIt(w: World, area: Area, level: number) {
  const pl = player(w);
  if (pl.area === area.id) wakeAll(w, area, pl, SOUNDS.shout, JAIL.room);
  let seen = false;
  for (const a of actorsInRoom(w, area, JAIL.room)) {
    const r = REACTORS.get(a.kind);
    if (!a.life || circleOf(a) === "folk" || !r?.alert(w, a)) continue;
    seen = true;
    defiedBy(w, a, JAIL.zone, level);
    if (pl.area === area.id) r.attack?.(w, a, undefined, level);
  }
  if (!seen) w.word.empty = { at: w.day + JUSTICE.missing / 24, level };
}
/** Somebody has looked in, and there is nobody in the cell (sim/word.ts). */
export const foundEmpty = (w: World, a: Actor, level: number) => defiedBy(w, a, JAIL.zone, level);

/** They have had enough: the door is opened from outside, and they come in after it. */
function storm(w: World, area: Area) {
  const level = w.custody!.blood ?? 2, door = cellDoor(area);
  if (door) area.setPropState(door.id, { open: true, dmg: 0 });
  outlaw(w);
  emit(w, { t: "message", text: "THEY ARE COMING IN" });
  allOnIt(w, area, level);
}

/** Time served. */
function release(w: World) {
  const C = w.custody!, area = getArea(w, C.area), door = cellDoor(area), J = jailerOf(w);
  C.free = true; delete C.stepped; C.next = null;
  ledgerOf(w, C.zone).record.served++;
  if (door) area.setPropState(door.id, { open: true, dmg: 0 });
  speak(w, J, "out");
  dismiss(w);
  emit(w, { t: "released", actor: w.playerId });
}

/** The `serveTime` effect: it lies down on the cot, and the sentence is over. */
export function serveTime(w: World, a: Actor) {
  if (a.id !== w.playerId) return;
  if (!inCell(w)) { emit(w, { t: "message", text: "A COT, OF SORTS. IT IS NOT MADE FOR STONE" }); return; }
  if (interluding(w)) return;
  interlude(w, CAPTIONS.serve, () => {
    const C = w.custody;
    if (!C || C.free) return;
    delete C.stepped;
    passTime(w, hoursLeft(w) + 1 / DAY_SECONDS, [C.jailer, C.next]);
    folkCatchUp(w, getArea(w, C.area));
    release(w);
  });
}

/** The golem has hit something sturdy (sim/sturdy.ts). In the cell, that is the door, and it is heard. */
export function rattled(w: World, area: Area, p: PropInst, broke: boolean) {
  if (!inCell(w) || p.kind !== JAIL.door) return;
  wakeAll(w, area, p, SOUNDS.breaking, JAIL.room);
  if (broke) { escape(w, area); return; }
  racket(w, area);
}
/** ...or the wall of it, from inside: heard the same. A hole brings them over at once, but it is out only when it steps out (tickCustody). */
export function wallStruck(w: World, area: Area, h: House, opened: boolean) {
  if (inCell(w) && h.id === JAIL.room) racket(w, area, opened ? Math.max(JUSTICE.tolerate, JUSTICE.last) : 1);
}
/** Another blow, or what is worth `n` of them, and the jailer has something to say about it, or has had enough. */
function racket(w: World, area: Area, n = 1) {
  const C = w.custody!;
  C.blows += n;
  const J = jailerOf(w), warned = C.mended >= JUSTICE.mends;
  if (!J || C.stepped !== undefined || C.storming) return;
  if (C.blows >= (warned ? JUSTICE.last : JUSTICE.tolerate)) {
    if (warned) { C.storming = true; speak(w, J, "storm"); }
    stepOver(w, area, J);
  } else if (!warned) speak(w, J, C.blows === 1 ? "noise" : "noise2");
}

/** Out before its time, through what was left of the door or any other way. Those in the house see it go; nobody offers terms twice. */
function escape(w: World, area: Area) {
  const C = w.custody!, J = jailerOf(w), level = Math.max(2, C.blood ?? 0);
  ledgerOf(w, C.zone).record.escapes++;
  outlaw(w);
  speak(w, J, "broke");
  allOnIt(w, area, level);
}

/** stepWorld calls this once everyone has had their step. */
export function tickJustice(w: World, dt: number) {
  const S = w.arrest.stop;
  if (S) tickStop(w, S, dt);
  if (w.custody) tickCustody(w);
}

// ---------------------------------------------------------------- what the arrest script asks (content/dialogue.ts)
SCRIPTS.push((w, a) => (w.arrest.stop?.speaker === a.id && w.arrest.stop.phase === "ask" ? "arrest" : undefined));
const fineNow = (w: World) => termsOf(w.arrest.stop?.level ?? 1);
TERMS.set("kin", (w) => !!kinOf(w));
TERMS.set("canPay", (w, l) => canAfford(l, fineNow(w).fine));
WORDS.set("UNIT", (w) => { const S = w.arrest.stop, who = S && actorById(w, S.speaker); return (who && isConstruct(who) ? who : kinOf(w))?.person?.name ?? "A GUARD GOLEM"; });
WORDS.set("CHARGE", (w) => w.arrest.stop?.charge ?? "NOTHING");
WORDS.set("FINE", (w) => moneyText(fineNow(w).fine));
WORDS.set("HOURS", (w) => ["NO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX"][fineNow(w).hours] ?? String(fineNow(w).hours));
