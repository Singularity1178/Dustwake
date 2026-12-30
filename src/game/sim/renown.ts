// What people know of the golem, and the word of it going from one to another (sim). No DOM, no Math.random. Saved:
// World.renown, a ledger to each settlement the golem has made itself known in, and what the watch want it for
// (sim/memory.ts: Warrant), with each of them.
//
// Nobody knows a thing they have not been told. The ledger names everyone who has heard each fact; there is no hour by
// which a town simply knows. Here is the telling where it can be seen: two people near each other (`tickRenown`), or a
// chat between neighbours (sim/folk.ts: gossip). Where nobody is looking, sim/word.ts works out who has met whom.
import { isTribal } from "./tribes";
import { hash01 } from "../content/daycycle";
import { ARCHETYPES, CENSUS } from "../content/folk";
import { ACCOUNTS, AWARE, FACTS, HAILS, RENOWN, WANTED_LINES, type Circle, type FactId } from "../content/reputation";
import { BUILDINGS, interiorId, type Establishment } from "../content/town";
import { ZONE } from "../content/places";
import { VILLAGES } from "../content/villages";
import { actorsIn } from "../world/presence";
import { actorById, emit, getArea, player, type Actor, type World } from "../world/world";
import { isNews, learnWarrant, warrantOf } from "./memory";
import { REACTORS } from "./reactors";
import { clearReach } from "./senses";
import { TERMS, WORDS } from "./talkTerms";

export interface FactState {
  /** World.day it was first told here, and to whom. */
  day: number; by: string;
  /** Everybody else who has been told. */
  heard: string[];
}
export interface Ledger {
  facts: Partial<Record<FactId, FactState>>;
  /** What the watch here has written down of it. */
  record: { arrests: number; served: number; fined: number; escapes: number };
}

/** What a settlement has on the golem; made the first time there is something to put in it. */
export const ledgerOf = (w: World, zone: string): Ledger => (w.renown[zone] ??= { facts: {}, record: { arrests: 0, served: 0, fined: 0, escapes: 0 } });

// ---------------------------------------------------------------- whose settlement
const SHOP_ZONES: Record<string, string> = Object.fromEntries([
  ...BUILDINGS.filter((b) => b.interior).map((b) => [b.interior!, ZONE.westwake] as const),
  ...VILLAGES.flatMap((v) => v.houses.filter((b) => b.interior).map((b) => [b.interior!, v.id] as const)),
]);
/** The settlement somebody is of. Null: of none (the hunters' camp, a beast), or of another people's (sim/tribes.ts). */
export const settlementOf = (a: Actor): string | null => isTribal(a) ? null : a.person?.zone ?? (a.keeper ? SHOP_ZONES[interiorId(a.keeper.shop as Establishment)] ?? null : null);
export const placeName = (zone: string | null | undefined) => (zone && ACCOUNTS[zone]?.name) || "THESE PARTS";

export const circleOf = (a: Actor): Circle => {
  const arch = ARCHETYPES[a.person?.archetype ?? ""];
  return arch?.construct ? "construct" : arch?.reactions === "watch" ? "watch" : "folk";
};

// ---------------------------------------------------------------- who knows
const has = (f: FactState | undefined, id: string) => !!f && (f.by === id || f.heard.includes(id));

/** Does `a` know this of the golem? */
export function knows(w: World, a: Actor, fact: FactId): boolean {
  const zone = settlementOf(a);
  return !!zone && has(w.renown[zone]?.facts[fact], a.id);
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
    n++; if (has(f, a.id)) know++;
  }
  return n ? know / n : 0;
}

/** `a` is told it, by the golem itself or (`first` false) by somebody who knows. True: it was news to them. */
export function tell(w: World, a: Actor, fact: FactId, first = true): boolean {
  const zone = settlementOf(a);
  if (!zone || knows(w, a, fact)) return false;
  const L = ledgerOf(w, zone), f = L.facts[fact];
  if (f) f.heard.push(a.id);
  else {
    L.facts[fact] = { day: w.day, by: a.id, heard: [] };
    if (first) emit(w, { t: "message", text: FACTS[fact].told.replace("{PLACE}", placeName(zone)) });
  }
  return true;
}
/** Two people have been talking: whatever either knew, both know now (sim/folk.ts: gossip; sim/word.ts). */
export function shareFacts(w: World, a: Actor, b: Actor) {
  if (settlementOf(a) !== settlementOf(b)) return;
  for (const fact of Object.keys(FACTS) as FactId[]) {
    if (knows(w, a, fact)) tell(w, b, fact, false); else if (knows(w, b, fact)) tell(w, a, fact, false);
  }
}
/** ...and of the watch, what either wants the golem for. */
export function shareWarrants(w: World, a: Actor, b: Actor) {
  if (circleOf(a) === "folk" || circleOf(b) === "folk" || settlementOf(a) !== settlementOf(b)) return;
  const A = warrantOf(w, a), B = warrantOf(w, b);
  if (A && isNews(w, A, b)) learnWarrant(w, b, A);
  if (B && isNews(w, B, a)) learnWarrant(w, a, B);
}
/** Is there any word of it to go round at all? */
export const anyWord = (w: World) => Object.keys(w.renown).some((z) => Object.keys(w.renown[z].facts).length > 0) || w.actors.some((a) => !!a.recall && !!warrantOf(w, a));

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

const wireOf = (w: World): Wire => {
  let W = wires.get(w);
  if (!W) wires.set(w, (W = { at: -1, told: new Map(), replies: [] }));
  return W;
};
/** `a` says one of `say` to `b`, who has one of `back` to answer with in a moment. */
function exchange(w: World, a: Actor, b: Actor, say: readonly string[], back: readonly string[]) {
  const W = wireOf(w), n = hash01(`${w.seed}:${a.id}:${b.id}`, 62);
  W.told.set(a.id, w.time);
  emit(w, { t: "folkSay", folk: a.id, to: b.id, line: say[Math.floor(n * say.length)] });
  W.replies.push({ at: w.time + RENOWN.reply, who: b.id, to: a.id, line: back[Math.floor(n * 97) % back.length] });
}
/** One of the watch tells another what the golem is wanted for, aloud. */
export function sayWanted(w: World, a: Actor, b: Actor, level: number) {
  const of = (x: Actor) => (circleOf(x) === "construct" ? "construct" as const : "watch" as const);
  exchange(w, a, b, WANTED_LINES.tell[of(a)][level], WANTED_LINES.hear[of(b)]);
}

/** stepWorld calls this: whoever knows a thing tells somebody near them who does not. The guard golems and the watch make a point of it; the rest leave it to their gossip. */
export function tickRenown(w: World) {
  const W = wireOf(w);
  if (w.time - W.at < RENOWN.every) return;
  W.at = w.time;
  const due = W.replies.filter((r) => r.at <= w.time);
  if (due.length) {
    W.replies = W.replies.filter((r) => r.at > w.time);
    for (const r of due) { const a = actorById(w, r.who); if (a && free(w, a)) emit(w, { t: "folkSay", folk: a.id, to: r.to, line: r.line }); }
  }
  if (!anyWord(w)) return;
  const pl = player(w), area = getArea(w, pl.area), here = actorsIn(w, pl.area).filter((a) => a.area === pl.area && a.life && w.time - a.life.seen < 1 && free(w, a));
  for (const a of here) {
    const from = circleOf(a), zone = settlementOf(a);
    if (from === "folk" || !zone || w.time - (W.told.get(a.id) ?? -1e9) < RENOWN.again) continue;
    // (up to those of their own circle and the next; the watch call to each other from further off)
    const by = (o: Actor) => o !== a && settlementOf(o) === zone && RANK[circleOf(o)] <= RANK[from] + 1
      && Math.hypot(o.x - a.x, o.y - a.y) <= (circleOf(o) === "folk" ? RENOWN.near : RENOWN.call);
    const heard = (o: Actor) => clearReach(area, a.x, a.y, o.x, o.y);
    const wanted = warrantOf(w, a), c = wanted && here.find((o) => circleOf(o) !== "folk" && by(o) && isNews(w, wanted, o) && heard(o));
    if (wanted && c) { learnWarrant(w, c, wanted); sayWanted(w, a, c, wanted.level); continue; }
    for (const fact of Object.keys(FACTS) as FactId[]) {
      const b = knows(w, a, fact) ? here.find((o) => by(o) && !knows(w, o, fact) && heard(o)) : undefined;
      if (!b) continue;
      tell(w, b, fact, false);
      exchange(w, a, b, FACTS[fact].tell[from], FACTS[fact].hear[circleOf(b)]);
      break;
    }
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
  return `BY MY COUNT: ${share(of("construct"))} OF THE GUARD UNITS${watch ? `, ${share(of("watch"))} OF THE WATCH` : ""}, ${share(of("folk"))} OF THE PEOPLE. IT GOES AS FAST AS THEY TALK.`;
});
