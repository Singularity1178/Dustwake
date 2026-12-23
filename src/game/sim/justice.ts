// The watch taking the golem alive, and keeping it (sim). No DOM, no Math.random.
//
// THE ARREST. When one of the watch turns on the golem (sim/folk.ts: folkReactor.attack) it is to arrest it, unless what
// it did was a killing or it has lately resisted (`arrestable`). They run it down as they always did, but do not strike:
// close enough, they order it to halt. Standing still gives itself up; getting away is only a chase that goes on; walking
// on with a guard at its shoulder, or hitting anybody, is resisting, and then it is a fight like any other.
//
// Held (`Stop`), somebody puts it to the golem what it is held for and what it can do about it (content/dialogue.ts:
// `arrest`). It can only answer a guard golem, so that is who does it if there is one: the one who took it, one near by
// who walks over, or, if the watch know by now that it cannot speak to them (sim/renown.ts), one that is sent for while
// the picture is dark. Otherwise a guard asks, and gets no answer.
//
// THE CELL. World.custody (saved): held until an hour of a day, in the watch house at Westwake's gate. It can wait, lie
// down and let the time go by (`serveTime`), or hit the door: a jailer hears the first blow and comes over after a few.
import { DAY_SECONDS, hash01 } from "../content/daycycle";
import { ARCHETYPES } from "../content/folk";
import { CAPTIONS, JAIL, JUSTICE, JUSTICE_LINES, chargeOf, type ArrestAnswer, type JusticeLine } from "../content/justice";
import { SOUNDS } from "../content/reactions";
import type { Area, PropInst } from "../world/area";
import { actorsIn } from "../world/presence";
import { actorById, emit, enterArea, getArea, player, type Actor, type World } from "../world/world";
import { nearestFree } from "./collision";
import { golemDead } from "./combat";
import { assignDuty, calm, folkCatchUp, folkPresent, isFolk, setDown, turnHostile } from "./folk";
import { wakeAll } from "./homes";
import { interlude, interluding, passTime } from "./interlude";
import { awareness, knows, ledgerOf, placeName, settlementOf } from "./renown";
import { REACTORS } from "./reactors";
import { clearLine } from "./senses";
import { SCRIPTS, TERMS, WORDS } from "./talkTerms";

interface Stop {
  zone: string; area: string; level: number; charge: string;
  /** Where it stood when it was taken. */
  at: { x: number; y: number };
  /** Who took it, and who does the talking. */
  captor: string; speaker: string;
  /** `over`: whoever is to talk is on the way. `fetch`: somebody is about to go for one. `ask`: it has been put to it. `lead`: settled, and about to be marched off. `gone`: the picture is going dark. */
  phase: "over" | "fetch" | "ask" | "lead" | "gone";
  t: number; asks: number;
}
/** Ordered to halt, and not yet stopped. */
interface Halt { zone: string; t: number; still: number; at: number }
const stops = new WeakMap<World, Stop>(), halts = new WeakMap<World, Halt>();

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
/** Has it lately resisted the watch of this settlement? Then nobody offers it terms. */
export const isResisting = (w: World, zone: string) => (w.renown[zone]?.resisting ?? -1) > w.day;
/** Is it locked up (not: served its time and on its way out)? */
export const inCell = (w: World) => !!w.custody && !w.custody.free;
/** Nobody minds it being where it is: it was put there. */
export const excused = (w: World) => !!w.custody && player(w).area === w.custody.area;
export const stopOf = (w: World): Readonly<Stop> | undefined => stops.get(w);

/** Would `a` take the golem alive, for a thing as bad as `level`? */
export function arrestable(w: World, a: Actor, level: number): boolean {
  const zone = settlementOf(a);
  return !!zone && level < JUSTICE.grave && !isResisting(w, zone) && !inCell(w);
}

/** Everyone of a settlement who is out to arrest it. */
const arresting = (w: World, zone: string) => w.actors.filter((a) => a.life?.fight?.arrest && settlementOf(a) === zone);

/** It will not come quietly. Whoever was arresting it fights it instead, and goes on wanting to for some hours. */
export function resist(w: World, zone: string) {
  const by = arresting(w, zone), S = stops.get(w);
  ledgerOf(w, zone).resisting = w.day + JUSTICE.resisting / 24;
  stops.delete(w); halts.delete(w);
  for (const a of by) { const F = a.life!.fight!; F.arrest = false; F.level = Math.max(F.level, 2); F.cool = Math.max(F.cool, 0.5); }
  speak(w, by.find((a) => a.id === S?.captor) ?? by[0], "resist");
}

/** The golem has hit somebody (sim/strike.ts). With the watch in the middle of arresting it, that is an answer. */
export function struckOut(w: World) {
  if (inCell(w)) return;
  const zone = stops.get(w)?.zone ?? (halts.has(w) ? halts.get(w)!.zone : undefined);
  if (zone) resist(w, zone);
}

// ---------------------------------------------------------------- the arrest
/**
 * One step of somebody who is out to arrest the golem and has it in view (sim/folk.ts: tickFight, in place of a
 * thrust). `run` takes them a step of the chase.
 */
export function arrestStep(w: World, a: Actor, run: (to: { x: number; y: number }) => void) {
  const pl = player(w), L = a.life!, F = L.fight!, d = dist(a, pl), S = stops.get(w), zone = settlementOf(a)!;
  const stand = () => { L.goal = null; L.path = []; L.state = "do"; L.pose = "stand"; a.moving = false; REACTORS.get(a.kind)!.face(a, pl.x, pl.y); };
  if (S) {
    // it is held: whoever talks comes close, the rest stand round
    const near = a.id === S.speaker ? JUSTICE.speak : a.id === S.captor ? JUSTICE.reach : JUSTICE.ring;
    if (d > near) run(pl); else stand();
    return;
  }
  if (d > JUSTICE.reach) { run(pl); return; }
  let H = halts.get(w);
  if (!H || w.time - H.at > 6 || H.zone !== zone) {
    halts.set(w, (H = { zone, t: 0, still: 0, at: w.time }));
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
  halts.delete(w); stops.set(w, S);
  if (isConstruct(a)) { speak(w, a, "seize"); return; }
  const unit = unitFor(w, zone, a);
  if (unit && unit.area === pl.area && dist(unit, pl) <= JUSTICE.near) { S.speaker = unit.id; summon(w, unit, S); speak(w, a, "over", { UNIT: unit.person!.name }); }
  else if (unit && (knows(w, a, "voiceless") || awareness(w, zone, "voiceless", "watch") >= JUSTICE.sendFor)) { S.speaker = unit.id; S.phase = "fetch"; speak(w, a, "fetch", { UNIT: unit.person!.name }); }
  else speak(w, a, "seize");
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
    if (f && dist(f, { x, y }) < 6 && clearLine(area, f.x, f.y, pl.x, pl.y)) return f;
  }
  return nearestFree(area, pl.x + 24, pl.y, [], [10, 5]) ?? pl;
}

/** The golem's answer (the `arrest` effect: content/dialogue.ts), to whoever asked. */
export function answerArrest(w: World, a: Actor, answer: ArrestAnswer) {
  const S = stops.get(w);
  if (!S || a.id !== w.playerId || S.phase !== "ask") return;
  if (answer === "resist") { resist(w, S.zone); return; }
  if (answer === "fine") { if (payFine(w, a, termsOf(S.level).fine)) settled(w, S); return; }
  S.phase = "lead"; S.t = 0;
  speak(w, actorById(w, S.captor), "march");
}

/** THE SEAM FOR MONEY. There is none yet, so nobody can pay: make these two count coin and take it, and the fine works. */
export const canPay = (_w: World, _a: Actor, _silver: number): boolean => false;
function payFine(w: World, a: Actor, silver: number): boolean { return canPay(w, a, silver); }

/** Paid up: they have nothing more against it. */
function settled(w: World, S: Stop) {
  const L = ledgerOf(w, S.zone);
  L.record.fined++;
  speak(w, actorById(w, S.speaker), "paid");
  cleanSlate(w, S.zone);
}

/** The watch of a settlement want nothing more of the golem. (Whoever it frightened has not forgotten it.) */
function cleanSlate(w: World, zone: string) {
  stops.delete(w); halts.delete(w);
  for (const a of w.actors) {
    if (!a.life || settlementOf(a) !== zone) continue;
    if (a.life.fight) calm(a);
    if (!ARCHETYPES[a.person!.archetype].construct && ARCHETYPES[a.person!.archetype].reactions !== "watch") continue;
    if (a.reaction) { a.reaction = null; calm(a); }
    a.recall = { grudge: a.recall?.grudge };
  }
  const L = ledgerOf(w, zone);
  delete L.resisting;
}

function tickStop(w: World, S: Stop, dt: number) {
  const pl = player(w);
  if (S.phase === "gone") return;
  if (golemDead(pl) || !arresting(w, S.zone).length) { stops.delete(w); return; }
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
      S.phase = "gone";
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
      S.phase = "gone";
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
const cellDoor = (area: Area): PropInst | undefined => area.props.find((p) => p.kind === JAIL.door);
const spotAt = (area: Area, id: string) => area.base.spots?.find((s) => s.id === id);
/** Hours still to serve. */
export const hoursLeft = (w: World) => (w.custody ? Math.max(0, (w.custody.until - w.day) * 24) : 0);

/** Into the cell with it, for a thing as bad as `level` done in `zone`. */
export function imprison(w: World, zone: string, level: number, charge = chargeOf(undefined, level)) {
  const pl = player(w), area = getArea(w, JAIL.area), at = spotAt(area, JAIL.spots.in)!;
  cleanSlate(w, zone);
  if (zone !== JAIL.zone) cleanSlate(w, JAIL.zone);
  ledgerOf(w, zone).record.arrests++;
  passTime(w, zone === JAIL.zone ? JUSTICE.road.near : JUSTICE.road.far);
  enterArea(w, pl, area.id, at.x, at.y);
  pl.facing = "down"; pl.moving = false; pl.sprinting = false; pl.mode = "normal"; pl.queue = []; pl.job = null;
  const door = cellDoor(area);
  if (door) area.setPropState(door.id, { open: false, dmg: 0 });
  w.custody = { zone, area: area.id, charge, since: w.day, until: w.day + termsOf(level).hours / 24, free: false, blows: 0, added: 0, jailer: null };
  folkCatchUp(w, area);
  postJailer(w, area);
  emit(w, { t: "jailed", actor: pl.id, hours: termsOf(level).hours });
}

/** One of Westwake's watch sits with a prisoner: whoever is off the gates. */
function postJailer(w: World, area: Area) {
  const C = w.custody!, at = spotAt(area, JAIL.spots.guard);
  if (!at) return;
  const could = w.actors.filter((a) => isFolk(a) && a.person!.zone === JAIL.zone && a.person!.archetype === "watch" && !a.life!.fight && !a.reaction && !a.life!.post && !a.task && !(a.job && a.job.status !== "done"));
  const rank = (a: Actor) => (a.life!.pose === "lie" ? 2 : a.area === area.id ? 0 : 1) + hash01(`${w.seed}:${a.id}:${Math.floor(C.since)}`, 72);
  const a = could.sort((x, y) => rank(x) - rank(y))[0];
  C.jailer = a?.id ?? null;
  if (!a) return;
  setDown(w, a, area.id, at.x, at.y);
  a.life!.seen = w.time;
  assignDuty(a, { act: "post", area: area.id, x: at.x, y: at.y, facing: at.facing, until: C.until, label: "jailer" });
}
/** Whoever is minding the cell, if they still are. */
const jailerOf = (w: World): Actor | undefined => {
  const a = w.custody?.jailer ? actorById(w, w.custody.jailer) : undefined;
  return a?.life && a.area === w.custody!.area ? a : undefined;
};

function tickCustody(w: World) {
  const C = w.custody!, pl = player(w), area = getArea(w, C.area);
  if (pl.area !== C.area) { w.custody = null; return; } // out of the building: that is the end of it
  if (C.free) return;
  if (w.day >= C.until) { release(w); return; }
  let J = jailerOf(w);
  if (!J) { postJailer(w, area); J = jailerOf(w); }
  if (!J || C.stepped === undefined) return;
  // on the way over to put a stop to the noise
  const door = cellDoor(area), there = !door || Math.abs(J.x - door.x) + Math.abs(J.y - door.y) <= JUSTICE.mend;
  if (!there && w.time - C.stepped < JUSTICE.mendBy) return;
  delete C.stepped;
  C.blows = 0;
  if (door) area.setPropState(door.id, { dmg: 0 });
  const more = C.added < JUSTICE.most ? JUSTICE.extra : 0, at = spotAt(area, JAIL.spots.guard);
  C.added += more; C.until += more / 24;
  speak(w, J, more ? "stop" : "enough");
  emit(w, { t: "message", text: more ? `THE DOOR IS MENDED. ${more} HOURS ADDED TO YOUR SENTENCE` : "THE DOOR IS MENDED" });
  // (and back to where they were sitting)
  if (at) assignDuty(J, { act: "post", area: area.id, x: at.x, y: at.y, facing: at.facing, until: C.until, label: "jailer" });
}

/** Time served. */
function release(w: World) {
  const C = w.custody!, area = getArea(w, C.area), door = cellDoor(area), J = jailerOf(w);
  C.free = true; delete C.stepped;
  ledgerOf(w, C.zone).record.served++;
  if (door) area.setPropState(door.id, { open: true, dmg: 0 });
  if (J) { speak(w, J, "out"); assignDuty(J, null); }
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
    passTime(w, hoursLeft(w) + 1 / DAY_SECONDS, [C.jailer]);
    folkCatchUp(w, getArea(w, C.area));
    release(w);
  });
}

/** The golem has hit something sturdy (sim/sturdy.ts). In the cell, that is the door, and it is heard. */
export function rattled(w: World, area: Area, p: PropInst, broke: boolean) {
  if (!inCell(w) || p.kind !== JAIL.door) return;
  const C = w.custody!;
  wakeAll(w, area, p, SOUNDS.breaking);
  if (broke) { escape(w, area); return; }
  C.blows++;
  const J = jailerOf(w);
  if (!J || C.stepped !== undefined) return;
  if (C.blows >= JUSTICE.tolerate) {
    C.stepped = w.time;
    assignDuty(J, { act: "post", area: area.id, x: p.x, y: p.y + 14, facing: "up", until: C.until, label: "jailer" });
    J.life!.plan = ""; // (at once: they do not finish leaning on the wall first)
  } else speak(w, J, C.blows === 1 ? "noise" : "noise2");
}

/** Out through what was left of the door. Everyone in Westwake's watch knows it at once, and nobody offers terms twice. */
function escape(w: World, area: Area) {
  const C = w.custody!, J = jailerOf(w);
  ledgerOf(w, C.zone).record.escapes++;
  w.custody = null;
  for (const zone of new Set([JAIL.zone, C.zone])) ledgerOf(w, zone).resisting = w.day + JUSTICE.resisting / 24;
  if (J) { assignDuty(J, null); speak(w, J, "broke"); }
  for (const a of actorsIn(w, area.id)) if (a.area === area.id && a.life && ARCHETYPES[a.person?.archetype ?? ""]?.reactions === "watch") REACTORS.get(a.kind)?.attack?.(w, a, undefined, 2);
}

/** stepWorld calls this once everyone has had their step. */
export function tickJustice(w: World, dt: number) {
  const S = stops.get(w);
  if (S) tickStop(w, S, dt);
  if (w.custody) tickCustody(w);
}

// ---------------------------------------------------------------- what the arrest script asks (content/dialogue.ts)
SCRIPTS.push((w, a) => (stops.get(w)?.speaker === a.id && stops.get(w)!.phase === "ask" ? "arrest" : undefined));
const fineNow = (w: World) => termsOf(stops.get(w)?.level ?? 1);
TERMS.set("canPay", (w, l) => canPay(w, l, fineNow(w).fine));
WORDS.set("CHARGE", (w) => stops.get(w)?.charge ?? "NOTHING");
WORDS.set("FINE", (w) => String(fineNow(w).fine));
WORDS.set("HOURS", (w) => ["NO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX"][fineNow(w).hours] ?? String(fineNow(w).hours));
