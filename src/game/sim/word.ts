// Word of the golem going round where nobody is looking (sim). No DOM, no Math.random.
//
// Near the golem people really walk about, and one tells another when they are near each other (sim/renown.ts). A town it
// has left stands still (sim/lod.ts): nobody in it is stepped, and the hour says where they would be. So that is what the
// word goes by there. Every WORD.step hours of the clock, whoever is not being stepped is put where the roster has them
// (`whereabouts`: a gate, so far along a beat, the tavern, their kitchen, in bed) and whoever that brings together talks:
//
//   the watch  one walking a beat tells the sentries at the gate as he passes it, and whoever he crosses; a sentry
//              tells the one who relieves him;
//   the rest   now and then strike up a talk with somebody in the same street or room.
//
// It is the same for a jump of the clock (a night in the cell): the hours in between are gone through one by one.
//
// THE ROADS. A few carts a day go from each settlement to each other one. A carter has what the people he talked to
// before leaving knew: that the golem cannot speak, or that it has hurt somebody. It is as long on the road as the
// way is, and he tells whoever keeps the gate when he gets there. After that it goes round there like anything else.
//
// World.word is saved: how far this has got (`step`), and what is on the road.
import { hash01 } from "../content/daycycle";
import { ROUTES } from "../content/folk";
import { JAIL } from "../content/justice";
import { OVERWORLD_ID } from "../content/places";
import { ACCOUNTS, FACTS, RENOWN, WORD, type FactId } from "../content/reputation";
import { zoneById } from "../world/zones";
import { getArea, player, type Actor, type World } from "../world/world";
import { desiredRoom, isFolk, planAt, spotById, type Plan } from "./folk";
import { foundEmpty } from "./justice";
import { roomOfKeeper } from "./shops";
import { learnWarrant, warrantOf, type Warrant } from "./memory";
import { anyWord, circleOf, knows, settlementOf, shareFacts, shareWarrants, tell } from "./renown";

export interface Carried { to: string; /** World.day he gets there. */ arrive: number; facts: FactId[]; warrant?: Warrant }
export interface WordState {
  /** Steps of the clock (WORD.step hours each, from the first day on) meetings have been worked out for. */
  step: number;
  road: Carried[];
  /** Broken out of the cell with nobody to see it: the day somebody looks in, and how bad it was. */
  empty?: { at: number; level: number };
}

type Point = { x: number; y: number };
/** Where somebody is: in which street or room, and (one of the watch on duty) at which spot of it. */
interface Where { place: string; at?: Point }

/** Steps in a day, and one of them in days. */
const STEPS = Math.round(24 / WORD.step), STEP = 1 / STEPS, DAY_S = 24 * 60;
const plans = new WeakMap<World, Map<string, { plan: Plan; until: number }>>();

/** planAt, looked up again once an hour at the least: a day gone through in one go asks it for the same hour many times. */
function planOf(w: World, a: Actor, day: number): Plan {
  let book = plans.get(w);
  if (!book) plans.set(w, (book = new Map()));
  const was = book.get(a.id);
  if (was && day < was.until && day >= was.plan.startDay && (a.life!.duty ? was.plan.key === "duty" : was.plan.key !== "duty")) return was.plan;
  const plan = planAt(w, a, day);
  book.set(a.id, { plan, until: Math.min(plan.endDay, (Math.floor(day * 24 + 1e-6) + 1) / 24) });
  return plan;
}

/** So far along a beat, there and back, `secs` into it. */
export function alongBeat(stops: readonly Point[], secs: number): Point {
  if (stops.length < 2) return stops[0];
  const legs = stops.slice(1).map((s, i) => WORD.pause + Math.hypot(s.x - stops[i].x, s.y - stops[i].y) / WORD.pace);
  const whole = legs.reduce((n, t) => n + t, 0);
  let t = secs % (2 * whole), back = false;
  if (t > whole) { t = 2 * whole - t; back = true; }
  for (let i = 0; i < legs.length; i++) {
    if (t > legs[i]) { t -= legs[i]; continue; }
    // (standing at the stop he has come to before he goes on)
    const f = Math.min(1, Math.max(0, (back ? t : t - WORD.pause) / (legs[i] - WORD.pause))), p = stops[i], q = stops[i + 1];
    return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
  }
  return stops[stops.length - 1];
}

/** Where the hour has `a`. Null: asleep, or nowhere anybody would meet them. */
export function whereabouts(w: World, a: Actor, day: number): Where | null {
  if (a.keeper) { const h = (day % 1) * 24; return h >= WORD.shop[0] && h < WORD.shop[1] ? { place: roomOfKeeper(a) } : null; }
  if (!isFolk(a)) return null;
  const plan = planOf(w, a, day), p = a.person!, L = a.life!;
  if (plan.key === "duty") return { place: desiredRoom(w, a, plan), at: L.duty! };
  if (plan.act === "sleep") return null;
  const place = desiredRoom(w, a, plan);
  if (place !== p.origin) return { place };
  // (at home, where home is no room of its own)
  if (plan.act === "indoors") return { place: `${p.zone}/${p.home}` };
  const area = getArea(w, p.origin);
  if (plan.act === "post" && plan.post) { const s = spotById(area, plan.post, p.zone); if (s) return { place, at: s }; }
  if (plan.act === "patrol") {
    const stops = (ROUTES[p.zone ?? p.origin]?.[plan.route ?? p.route ?? ""] ?? []).flatMap((id) => spotById(area, id, p.zone) ?? []);
    // (each sets out from his own place on it)
    if (stops.length) return { place, at: alongBeat(stops, (day - plan.startDay) * DAY_S + hash01(a.id, 9) * 240) };
  }
  return { place };
}

/** Everything either knows, both know. */
function talk(w: World, a: Actor, b: Actor) { shareFacts(w, a, b); shareWarrants(w, a, b); }

/** Who is about in a settlement at `day`, of those not being stepped where they stand (`all`: of everybody). */
function about(w: World, people: readonly Actor[], day: number, all: boolean): { a: Actor; where: Where }[] {
  const pl = player(w);
  return people.flatMap((a) => {
    const L = a.life;
    // (one after the golem, or on the way to somebody with news of it, is really on his feet: sim/folk.ts)
    if (L?.fight || a.reaction || a.task || (a.job && a.job.status !== "done")) return [];
    if (!all && (L || a.keeper ? w.time - (L ?? a.keeper!).seen < 1 : a.area === pl.area)) return [];
    const where = whereabouts(w, a, day);
    return where ? [{ a, where }] : [];
  });
}

/** Whoever the hour brings together in one settlement, talks. */
function meet(w: World, people: readonly Actor[], day: number, n: number, all: boolean) {
  const out = about(w, people, day, all), watch = out.filter((o) => circleOf(o.a) !== "folk");
  for (let i = 0; i < watch.length; i++) {
    const { a, where } = watch[i];
    if (!where.at) continue;
    for (let j = i + 1; j < watch.length; j++) {
      const o = watch[j].where;
      if (o.at && o.place === where.place && Math.hypot(o.at.x - where.at.x, o.at.y - where.at.y) <= RENOWN.call) talk(w, a, watch[j].a);
    }
    // the changing of the guard: a word with whoever had the gate until now
    const plan = a.life ? planOf(w, a, day) : null;
    if (plan?.post && plan.startDay > day - STEP) {
      const before = watch.find((o) => o.a !== a && !!o.a.life && settlementOf(o.a) === settlementOf(a) && planAt(w, o.a, plan.startDay - 1e-4).post === plan.post);
      if (before) talk(w, a, before.a);
    }
  }
  for (const { a, where } of out) {
    if (where.at) continue;
    const street = where.place === a.person?.origin;
    if (hash01(`${w.seed}:${a.id}:word`, n) >= (street ? WORD.street : WORD.room) * WORD.step) continue;
    const near = out.filter((o) => o.a !== a && o.where.place === where.place);
    if (near.length) talk(w, a, near[Math.floor(hash01(`${w.seed}:${a.id}:whom`, n) * near.length)].a);
  }
}

/** The middle of a settlement on the overworld. */
function middle(w: World, zone: string): Point | null {
  const z = zoneById(getArea(w, OVERWORLD_ID), zone);
  return z ? { x: (z.x + z.w / 2) * 16, y: (z.y + z.h / 2) * 16 } : null;
}

/** The carts that set out in the step ending at `day`, and those that have arrived. */
function roads(w: World, by: Map<string, Actor[]>, day: number) {
  const S = w.word, R = WORD.road, d = Math.floor(day), places = Object.keys(ACCOUNTS).filter((z) => by.has(z));
  for (const from of places) for (const to of places) {
    if (from === to) continue;
    for (let k = 0; k < R.carts; k++) {
      const key = `${w.seed}:${from}:${to}:${d}:${k}`, leaves = d + (R.from + (R.to - R.from) * hash01(key, 81)) / 24;
      if (leaves > day || leaves <= day - STEP) continue;
      const up = about(w, by.get(from)!, day, true), facts = new Set<FactId>();
      let warrant: Warrant | undefined;
      for (let c = 0; c < R.chats && up.length; c++) {
        const { a } = up[Math.floor(hash01(key, 90 + c) * up.length)], W = warrantOf(w, a);
        for (const f of Object.keys(FACTS) as FactId[]) if (knows(w, a, f)) facts.add(f);
        if (W && W.level >= R.level && (!warrant || W.level > warrant.level)) warrant = W;
      }
      const p = middle(w, from), q = middle(w, to);
      if (!p || !q || (!facts.size && !warrant)) continue;
      S.road.push({ to, arrive: day + Math.hypot(p.x - q.x, p.y - q.y) / R.pace / DAY_S, facts: [...facts], ...(warrant ? { warrant } : {}) });
    }
  }
  if (!S.road.some((c) => c.arrive <= day)) return;
  S.road = S.road.filter((c) => {
    if (c.arrive > day) return true;
    const up = about(w, by.get(c.to) ?? [], day, true), watch = up.filter((o) => circleOf(o.a) !== "folk");
    const a = (watch.find((o) => o.a.life && planOf(w, o.a, day).act === "post") ?? watch[0] ?? up[0])?.a;
    if (!a) return true; // (nobody up: he waits for the morning)
    for (const f of c.facts) tell(w, a, f, false);
    if (c.warrant && circleOf(a) !== "folk") learnWarrant(w, a, c.warrant);
    return false;
  });
}

/** Somebody looks in at the cell the golem broke out of unseen. */
function lookIn(w: World, day: number) {
  const E = w.word.empty;
  if (!E || day < E.at) return;
  const up = w.actors.filter((a) => isFolk(a) && a.person!.zone === JAIL.zone && a.person!.archetype === "watch" && !a.life!.fight && whereabouts(w, a, day));
  const a = up.find((g) => planOf(w, g, day).act !== "post") ?? up[0];
  if (!a) return;
  delete w.word.empty;
  foundEmpty(w, a, E.level);
}

/** stepWorld calls this: every step of the clock since the last, however many there are. */
export function tickWord(w: World) {
  const S = w.word, now = Math.floor(w.day * STEPS);
  if (now <= S.step) return;
  if (!S.empty && !S.road.length && !anyWord(w)) { S.step = now; return; }
  S.step = Math.max(S.step, now - Math.round(WORD.most / WORD.step));
  // (the clock has jumped: nobody, however near the golem, was stepped through that)
  const jumped = now - S.step > 4;
  const by = new Map<string, Actor[]>();
  for (const a of w.actors) {
    const z = a.id === w.playerId ? null : settlementOf(a);
    if (z && ACCOUNTS[z]) { const l = by.get(z); if (l) l.push(a); else by.set(z, [a]); }
  }
  while (S.step < now) {
    const n = ++S.step, day = n / STEPS;
    lookIn(w, day);
    for (const people of by.values()) if (people.some((a) => warrantOf(w, a)) || Object.keys(w.renown[settlementOf(people[0])!]?.facts ?? {}).length) meet(w, people, day, n, jumped);
    roads(w, by, day);
  }
}
