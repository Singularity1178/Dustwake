// What each settlement knows of the golem, and the word of it going round (sim). No DOM, no Math.random: who has heard by
// when is a hash. Saved: World.renown, a ledger to each settlement the golem has made itself known in.
//
// The ledger holds when a fact was first told there, and who has had it to their face. Everybody else hears of it in
// time (content/reputation.ts: spread): the guard golems within the hour, the watch the same day, the town over the next.
// So nothing has to be simulated for a town to come to know a thing while the golem is elsewhere, and what is seen of it
// (two people meeting, one telling the other: `tickRenown`) only ever brings somebody's hour forward.
import { hash01 } from "../content/daycycle";
import { ARCHETYPES, CENSUS } from "../content/folk";
import { ACCOUNTS, AWARE, FACTS, HAILS, RENOWN, type Circle, type FactId } from "../content/reputation";
import { BUILDINGS } from "../content/town";
import { ZONE } from "../content/places";
import { VILLAGES } from "../content/villages";
import { actorsIn } from "../world/presence";
import { actorById, emit, player, type Actor, type World } from "../world/world";
import { REACTORS } from "./reactors";
import { TERMS, WORDS } from "./talkTerms";

export interface FactState {
  /** World.day it was first told here, and to whom. */
  day: number; by: string;
  /** Who else has been told to their face. */
  heard: string[];
}
export interface Ledger {
  facts: Partial<Record<FactId, FactState>>;
  /** What the watch here has written down of it. */
  record: { arrests: number; served: number; fined: number; escapes: number };
  /** World.day until which the watch here fight it on sight, for having resisted them (sim/justice.ts). */
  resisting?: number;
}

/** What a settlement has on the golem; made the first time there is something to put in it. */
export const ledgerOf = (w: World, zone: string): Ledger => (w.renown[zone] ??= { facts: {}, record: { arrests: 0, served: 0, fined: 0, escapes: 0 } });

// ---------------------------------------------------------------- whose settlement
const SHOP_ZONES: Record<string, string> = Object.fromEntries([
  ...BUILDINGS.filter((b) => b.interior).map((b) => [b.interior!, ZONE.westwake] as const),
  ...VILLAGES.flatMap((v) => v.houses.filter((b) => b.interior).map((b) => [b.interior!, v.id] as const)),
]);
/** The settlement somebody is of. Null: of none (the hunters' camp, a beast). */
export const settlementOf = (a: Actor): string | null => a.person?.zone ?? (a.keeper ? SHOP_ZONES[a.area] ?? null : null);
export const placeName = (zone: string | null | undefined) => (zone && ACCOUNTS[zone]?.name) || "THESE PARTS";

export const circleOf = (a: Actor): Circle => {
  const arch = ARCHETYPES[a.person?.archetype ?? ""];
  return arch?.construct ? "construct" : arch?.reactions === "watch" ? "watch" : "folk";
};

// ---------------------------------------------------------------- who knows
/** World.day by which `id` has heard, if nobody tells them sooner. */
function hearsBy(w: World, f: FactState, fact: FactId, id: string, circle: Circle): number {
  const [lo, hi] = FACTS[fact].spread[circle];
  return f.day + (lo + (hi - lo) * hash01(`${w.seed}:${id}:${fact}`, 61)) / 24;
}
const has = (w: World, f: FactState | undefined, fact: FactId, id: string, circle: Circle) =>
  !!f && (f.by === id || f.heard.includes(id) || w.day >= hearsBy(w, f, fact, id, circle));

/** Does `a` know this of the golem? */
export function knows(w: World, a: Actor, fact: FactId): boolean {
  const zone = settlementOf(a);
  return !!zone && has(w, w.renown[zone]?.facts[fact], fact, a.id, circleOf(a));
}
/** What share of a settlement's people know it, 0 to 1 (`circle`: of one circle of them). */
export function awareness(w: World, zone: string, fact: FactId, circle?: Circle): number {
  const f = w.renown[zone]?.facts[fact];
  if (!f) return 0;
  let n = 0, know = 0;
  for (const r of CENSUS) {
    if (r.zone !== zone) continue;
    const a = actorById(w, r.id), c = a ? circleOf(a) : null;
    if (!a || (circle && c !== circle)) continue;
    n++; if (has(w, f, fact, a.id, c!)) know++;
  }
  return n ? know / n : 0;
}

/** `a` is told it, by the golem itself or by somebody who knows. True: it was news to them. */
export function tell(w: World, a: Actor, fact: FactId): boolean {
  const zone = settlementOf(a);
  if (!zone || knows(w, a, fact)) return false;
  const L = ledgerOf(w, zone), f = L.facts[fact];
  if (f) f.heard.push(a.id);
  else {
    L.facts[fact] = { day: w.day, by: a.id, heard: [] };
    emit(w, { t: "message", text: FACTS[fact].told.replace("{PLACE}", placeName(zone)) });
  }
  return true;
}
/** Two people have been talking: whatever either knew, both know now (sim/folk.ts: gossip). */
export function shareFacts(w: World, a: Actor, b: Actor) {
  if (settlementOf(a) !== settlementOf(b)) return;
  for (const fact of Object.keys(FACTS) as FactId[]) {
    if (knows(w, a, fact)) tell(w, b, fact); else if (knows(w, b, fact)) tell(w, a, fact);
  }
}

/** Talk between two people about it: who of the two has something to tell the other (sim/folk.ts: seekChat). */
export function wordBetween(w: World, a: Actor, b: Actor): "word" | "wordAsk" | null {
  if (!Object.keys(w.renown).length || settlementOf(a) !== settlementOf(b)) return null;
  const A = knows(w, a, "voiceless"), B = knows(w, b, "voiceless");
  return A === B ? null : A ? "word" : "wordAsk";
}

// ---------------------------------------------------------------- the word going round, where it can be seen
interface Wire { at: number; told: Map<string, number>; replies: { at: number; who: string; to: string; line: string }[] }
const wires = new WeakMap<World, Wire>();
const RANK: Record<Circle, number> = { construct: 0, watch: 1, folk: 2 };
/** About, on their feet, and with nothing more pressing on. */
const free = (w: World, a: Actor) => {
  const L = a.life, r = REACTORS.get(a.kind);
  return !!L && !!r?.alert(w, a) && !a.reaction && !L.chat && !L.attend && !L.fight && L.state !== "indoors";
};

/** stepWorld calls this: whoever knows a thing tells somebody near them who does not. The guard golems and the watch make a point of it; the rest leave it to their gossip. */
export function tickRenown(w: World) {
  if (!Object.keys(w.renown).length) return;
  let W = wires.get(w);
  if (!W) wires.set(w, (W = { at: -1, told: new Map(), replies: [] }));
  const due = W.replies.filter((r) => r.at <= w.time);
  if (due.length) {
    W.replies = W.replies.filter((r) => r.at > w.time);
    for (const r of due) { const a = actorById(w, r.who); if (a && free(w, a)) emit(w, { t: "folkSay", folk: a.id, to: r.to, line: r.line }); }
  }
  if (w.time - W.at < RENOWN.every) return;
  W.at = w.time;
  const pl = player(w), here = actorsIn(w, pl.area).filter((a) => a.area === pl.area && a.life && free(w, a));
  for (const fact of Object.keys(FACTS) as FactId[]) for (const a of here) {
    const from = circleOf(a), zone = settlementOf(a);
    if (from === "folk" || !zone || !w.renown[zone]?.facts[fact] || w.time - (W.told.get(a.id) ?? -1e9) < RENOWN.again || !knows(w, a, fact)) continue;
    // (up to those of their own circle and the next)
    const b = here.find((o) => o !== a && settlementOf(o) === zone && RANK[circleOf(o)] <= RANK[from] + 1 && Math.hypot(o.x - a.x, o.y - a.y) <= RENOWN.near && !knows(w, o, fact));
    if (!b) continue;
    tell(w, b, fact);
    W.told.set(a.id, w.time);
    const D = FACTS[fact], say = D.tell[from], back = D.hear[circleOf(b)], n = hash01(`${w.seed}:${a.id}:${b.id}`, 62);
    emit(w, { t: "folkSay", folk: a.id, to: b.id, line: say[Math.floor(n * say.length)] });
    W.replies.push({ at: w.time + RENOWN.reply, who: b.id, to: a.id, line: back[Math.floor(n * 97) % back.length] });
  }
}

// ---------------------------------------------------------------- how they take it, and what a guard golem has to say
/** The lines somebody who knows it cannot speak has for it, coming up to them. Null: they do not know. */
export const awareLines = (w: World, a: Actor): readonly string[] | null =>
  !knows(w, a, "voiceless") ? null : a.keeper ? AWARE.keeper : circleOf(a) === "watch" ? AWARE.watch : AWARE.folk;

/** The golem has no voice for people. (It is meant to be given one: set the flag then, and all that hangs on this gives way.) */
TERMS.set("mute", (w) => !w.flags.has("golem.voice"));
TERMS.set("heard.voiceless", (w, _l, s) => knows(w, s, "voiceless"));
WORDS.set("PLACE", (_w, _l, s) => placeName(settlementOf(s)));
WORDS.set("WHERE", (_w, _l, s) => ACCOUNTS[settlementOf(s) ?? ""]?.where ?? "UNKNOWN. MY ROUND DOES NOT INCLUDE THIS.");
WORDS.set("BEYOND", (_w, _l, s) => ACCOUNTS[settlementOf(s) ?? ""]?.beyond ?? "UNKNOWN. I HAVE NO ORDERS BEYOND HERE.");
WORDS.set("ME", (_w, _l, s) => s.person?.name ?? "UNIT");
WORDS.set("POST", (_w, _l, s) => (s.person?.post ? "I HOLD THIS GATE." : "I WALK THIS ROUND."));
WORDS.set("GREET", (w, _l, s) => {
  const n = s.life?.talks ?? 0, M = s.recall;
  if (w.time < Math.max(M?.waryUntil ?? 0, M?.warnedUntil ?? 0)) return "MAINTAINER. YOU ARE UNDER OBSERVATION. SPEAK.";
  return HAILS[n <= 1 ? 0 : 1 + ((n - 2) % (HAILS.length - 1))];
});
const SHARES: [number, string][] = [[0.999, "ALL"], [0.6, "MOST"], [0.3, "MANY"], [0.001, "A FEW"], [0, "NONE"]];
const share = (k: number) => SHARES.find(([at]) => k >= at)![1];
WORDS.set("WORD", (w, _l, s) => {
  const z = settlementOf(s) ?? "", of = (c: Circle) => awareness(w, z, "voiceless", c);
  if (of("folk") >= 0.999) return `EVERYONE IN ${placeName(z)}. THEY WILL STILL ASK WHAT YOU WANT. THAT IS NOT MISTRUST. THEY DO NOT KNOW.`;
  const watch = CENSUS.some((r) => r.zone === z && ARCHETYPES[r.archetype].reactions === "watch");
  return `BY MY COUNT: ${share(of("construct"))} OF THE GUARD UNITS${watch ? `, ${share(of("watch"))} OF THE WATCH` : ""}, ${share(of("folk"))} OF THE PEOPLE. IT TAKES A DAY OR SO.`;
});
