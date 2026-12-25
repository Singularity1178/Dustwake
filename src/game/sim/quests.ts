// The golem's quests (sim). No DOM. Saved: World.quests, every quest it has taken on, the finished ones with them.
//
// What a quest is, is content/quests.ts; who gives one out and takes it back is somebody else's business (sim/guild.ts is
// the first). Here is what they have in common: a record of each one taken, how far along it is, and what handing it in
// takes and pays. GOALS says how each kind of goal is measured, so nothing else needs to know the kinds:
//
//   - a goal that is had or not had (so much of an item) is asked of the world each time: `have`.
//   - a goal that is a tally of what has happened (kills, places reached) says how much an event is worth: `count`.
//     trackQuests offers it every event of the tick while the quest is under way, and the record keeps the sum.
import { questDef, type GoalKind, type QuestDef, type QuestGoal } from "../content/quests";
import { siteCrew, wildSite } from "../content/wildSites";
import { emit, player, type Actor, type SimEvent, type World } from "../world/world";
import { countItem, giveItem, removeItems } from "./inventory";
import { gainCoins } from "./money";
import { campCleared, campGone } from "./tribes";

export interface QuestRecord {
  /** Its own: the same job can be taken again another day. */
  id: string;
  /** Which quest (content/quests.ts). */
  quest: string;
  /** World.day it was taken on, and handed in (null: it is still under way). */
  taken: number;
  done: number | null;
  /** One to a goal: what has been counted towards it (goals that are a tally). */
  tally: number[];
  /** Everything it asks for was in hand when last looked at: it has been said. */
  ready: boolean;
}

export interface GoalRules<G> {
  /** How many it takes. */
  need(g: G): number;
  /** How many there are so far (it may be more than it takes). */
  have(w: World, a: Actor, g: G, tally: number): number;
  /** What an event adds to the tally. */
  count?(w: World, a: Actor, g: G, e: SimEvent): number;
  /** Handed in: whatever changes hands does. Only called once every goal of the quest is met. */
  settle?(w: World, a: Actor, g: G): void;
  /** There is nothing left of it to ask for: nobody writes a new paper for it (sim/guild.ts: stockBoard). */
  moot?(w: World, g: G): boolean;
}
export const GOALS: { [K in GoalKind]: GoalRules<Extract<QuestGoal, { kind: K }>> } = {
  gather: {
    need: (g) => g.n,
    have: (_w, a, g) => countItem(a, g.item),
    settle: (_w, a, g) => { removeItems(a, g.item, g.n); },
  },
  clear: {
    need: (g) => siteCrew(wildSite(g.site)!),
    have: (w, _a, g) => campGone(w, g.site).gone,
    moot: (w, g) => campCleared(w, g.site),
  },
};
const rulesOf = (g: QuestGoal): GoalRules<QuestGoal> => GOALS[g.kind];

// ---------------------------------------------------------------- asking
export const defOf = (q: QuestRecord): QuestDef | undefined => questDef(q.quest);
export const questById = (w: World, id: string): QuestRecord | undefined => w.quests.find((q) => q.id === id);
/** The quests under way, the first taken first. */
export const activeQuests = (w: World): QuestRecord[] => w.quests.filter((q) => q.done === null && defOf(q));

/** How one goal of a quest stands: never more than it takes. */
export function goalProgress(w: World, a: Actor, q: QuestRecord, i: number): { have: number; need: number; met: boolean } {
  const g = defOf(q)!.goals[i], r = rulesOf(g), need = r.need(g);
  const have = q.done !== null ? need : Math.min(need, r.have(w, a, g, q.tally[i] ?? 0));
  return { have, need, met: have >= need };
}
/** How far along a quest is, 0 to 1. */
export function questProgress(w: World, a: Actor, q: QuestRecord): number {
  const goals = defOf(q)?.goals ?? [];
  return goals.reduce((sum, _g, i) => { const p = goalProgress(w, a, q, i); return sum + p.have / p.need; }, 0) / Math.max(1, goals.length);
}
/** Is everything it asks for done, so that it only wants handing in? */
export const questReady = (w: World, a: Actor, q: QuestRecord): boolean =>
  q.done === null && !!defOf(q) && defOf(q)!.goals.every((_g, i) => goalProgress(w, a, q, i).met);

/** Is there nothing left to do about it, whoever asks? */
export const questMoot = (w: World, def: QuestDef): boolean => def.goals.some((g) => rulesOf(g).moot?.(w, g));

// ---------------------------------------------------------------- taking on, handing in
/** `a` takes a quest on. `id` is the record's own. */
export function takeQuest(w: World, a: Actor, id: string, quest: string): QuestRecord | null {
  const def = questDef(quest);
  if (!def || questById(w, id)) return null;
  const q: QuestRecord = { id, quest, taken: w.day, done: null, tally: def.goals.map(() => 0), ready: false };
  w.quests.push(q);
  emit(w, { t: "questTaken", actor: a.id, quest });
  return q;
}

/** Hand a quest in: what it asked for goes, what it pays comes. False, and nothing changes, if it is not done. */
export function finishQuest(w: World, a: Actor, id: string): boolean {
  const q = questById(w, id);
  if (!q || !questReady(w, a, q)) return false;
  const def = defOf(q)!;
  for (const g of def.goals) rulesOf(g).settle?.(w, a, g);
  q.done = w.day;
  emit(w, { t: "questDone", actor: a.id, quest: q.quest });
  gainCoins(w, a, def.reward.coins);
  for (const it of def.reward.items ?? []) giveItem(w, a, it.item, it.n);
  return true;
}

// ---------------------------------------------------------------- keeping count
const seen = new WeakSet<SimEvent>();

/** stepWorld calls this last: what happened this tick is counted, and a quest that has just come good is said to have. */
export function trackQuests(w: World) {
  const under = w.quests.length ? activeQuests(w) : [];
  if (!under.length) return;
  const a = player(w);
  for (const e of w.events) {
    if (seen.has(e)) continue;
    seen.add(e);
    for (const q of under) defOf(q)!.goals.forEach((g, i) => { q.tally[i] = (q.tally[i] ?? 0) + (rulesOf(g).count?.(w, a, g, e) ?? 0); });
  }
  for (const q of under) {
    const ready = questReady(w, a, q);
    if (ready === q.ready) continue;
    q.ready = ready;
    if (ready) emit(w, { t: "questReady", actor: a.id, quest: q.quest });
  }
}
