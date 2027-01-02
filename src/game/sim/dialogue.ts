// Dialogue engine (sim side, no DOM). Scripts are data (content/dialogue.ts),
// keyed by the script id an NpcDef names. Nothing here knows any particular
// NPC: which segment plays is "the first segment whose requirement is met and
// whose completion flag is unset", so progress is derived from flags and a
// later chapter is a new data row.
//
// The presentation layer (the dialogue screen) only displays pages and calls
// the commands below at the right moments; every state change goes through
// Effects applied here, so tests drive whole encounters headlessly.
import { DIALOGUE, BEATS, END, LEAVE, SILENCE, type DialogueOption, type DialoguePage, type DialogueScript, type DialogueSegment } from "../content/dialogue";
import { ARCHETYPES } from "../content/folk";
import { npcDef } from "../content/npcs";
import { SHOPS } from "../content/shops";
import type { Establishment } from "../content/town";
import { FLAGS, NPC_AWAKE, npcFlag } from "../content/flags";
import type { Effect, Target } from "../content/tasks";
import { emit, hasFlag, setFlag, clearFlag, actorById, type Actor, type World } from "../world/world";
import { meets } from "./requirements";
import { giveItem } from "./inventory";
import { LISTS, SCRIPTS, filled, holds } from "./talkTerms";
import { spokenTo } from "./knowledge";
import { applyEffect } from "./tasks";

/** An NPC's reversible awake state (flag npc.<id>.awake; absent = dormant). */
export const isAwake = (w: World, npcActorId: string) => hasFlag(w, npcFlag(npcActorId, NPC_AWAKE));

/** The NPC actor with this id, if it is one. */
export function npcActor(w: World, npcActorId: string): Actor | undefined {
  const a = actorById(w, npcActorId);
  return a && a.kind === "npc" && npcDef(a.npc) ? a : undefined;
}

/**
 * Anybody there is a script for: an NPC, one of the townsfolk whose kind the golem can speak with (content/folk.ts:
 * ArchetypeDef.dialogue), or a keeper with business of their own with it (content/shops.ts: KeeperDef.dialogue).
 */
export function speaker(w: World, id: string): Actor | undefined {
  const a = actorById(w, id);
  return a && scriptsOf(w, a).length ? a : undefined;
}
/** The scripts somebody may be spoken to by now: what has come up (sim/talkTerms.ts: SCRIPTS), then their own. */
function scriptsOf(w: World, a: Actor): string[] {
  // (a shopkeeper is one only behind the counter: sim/shops.ts)
  const own = a.kind === "npc" ? npcDef(a.npc)?.dialogue : a.kind === "keeper" && a.keeper ? SHOPS[a.keeper.shop as Establishment]?.keeper.dialogue : a.person ? ARCHETYPES[a.person.archetype]?.dialogue : undefined;
  return [...SCRIPTS.map((f) => f(w, a)), own].filter((s): s is string => !!s && !!DIALOGUE[s]);
}

/** Script id of whoever this is (its own: an NpcDef's, an archetype's, a keeper's). */
export function scriptIdOf(w: World, npcActorId: string): string | undefined {
  const a = speaker(w, npcActorId);
  return a ? scriptsOf(w, a).pop() : undefined;
}

export function scriptOf(w: World, npcActorId: string): DialogueScript | undefined {
  const id = scriptIdOf(w, npcActorId);
  return id ? DIALOGUE[id] : undefined;
}

/** The segment talking would play now: the first available, uncompleted one. */
export function currentSegment(w: World, listener: Actor, script: DialogueScript): DialogueSegment | null {
  return script.segments.find((s) => !(s.done && hasFlag(w, s.done)) && meets(w, listener, s.when)) ?? null;
}

/** A segment's pages as they would be shown now (optional pages filtered by their requirement). */
export function segmentPages(w: World, listener: Actor, seg: DialogueSegment, who?: Actor): DialoguePage[] {
  return seg.pages.filter((p) => meets(w, listener, p.when) && holds(w, listener, who, p.if)).map((p) => (p.text.includes("{") ? { ...p, text: filled(w, listener, who, p.text) } : p));
}

/**
 * What follows page `i` of `pages` once it is dismissed, with `option` picked if it offered any: the index of a page,
 * END or LEAVE. A lead to a page that is not among them (an optional page whose requirement is not met) is no lead.
 */
export function pageAfter(pages: readonly DialoguePage[], i: number, option?: DialogueOption): number | typeof END | typeof LEAVE {
  for (const to of [option?.to, pages[i].to]) {
    if (to === END || to === LEAVE) return to;
    const at = to === undefined ? -1 : pages.findIndex((p) => p.id === to);
    if (at >= 0) return at;
  }
  return i + 1 < pages.length ? i + 1 : END;
}

/** Why an answer that is on offer cannot be given. Null: it can. */
export const barredBy = (w: World, listener: Actor, who: Actor | undefined, o: DialogueOption): string | null => (o.barred && holds(w, listener, who, o.barred.by) ? o.barred.why : null);

/** An answer as it is offered: itself, or one for each thing on the list it names. */
const eachOf = (w: World, listener: Actor, who: Actor | undefined, o: DialogueOption): DialogueOption[] =>
  !o.each ? [o] : !who ? [] : (LISTS.get(o.each)?.(w, listener, who) ?? []).map(({ key, text }) => ({ ...o, each: undefined, arg: key, text: o.text.replace("{IT}", text) }));

/** What the golem can answer on page `i` of `pages` now. Empty: nothing to pick, the speaker has more to say. */
export function pageOptions(w: World, listener: Actor, pages: readonly DialoguePage[], i: number, who?: Actor): DialogueOption[] {
  const own = (pages[i].options ?? []).filter((o) => meets(w, listener, o.when) && holds(w, listener, who, o.if)).flatMap((o) => eachOf(w, listener, who, o));
  if (own.length) return own;
  return pages[i].options || typeof pageAfter(pages, i) !== "number" ? [SILENCE] : [];
}

const npcTarget = (a: Actor): Target => ({ kind: "npc", x: a.x, y: a.y, actorId: a.id, npc: a.npc });

/** Apply a dialogue/NPC effect (called from applyEffect). All of these are idempotent. */
export function applyDialogueEffect(w: World, a: Actor, e: Effect, target?: Target) {
  switch (e.op) {
    case "talk": {
      const npc = target?.actorId ? speaker(w, target.actorId) : undefined;
      if (!npc || npc.area !== a.area) break;
      const scriptId = scriptIdOf(w, npc.id)!;
      const script = DIALOGUE[scriptId];
      if (!script) break;
      const seg = currentSegment(w, a, script);
      // Every talk, whatever it shows: a segment's `dialogue` follows, or the idle line once the story is done.
      spokenTo(w, a, npc);
      if (seg) emit(w, { t: "dialogue", actor: a.id, npc: npc.id, script: scriptId, segment: seg.id });
      else emit(w, { t: "message", text: script.idle });
      break;
    }
    case "npcAwake": {
      const f = npcFlag(e.npc, NPC_AWAKE);
      if (hasFlag(w, f) === e.awake) break;
      if (e.awake) setFlag(w, f); else clearFlag(w, f);
      emit(w, { t: "npcState", npc: e.npc, awake: e.awake });
      break;
    }
    case "repairEye":
      if (hasFlag(w, FLAGS.golemEye)) break;
      setFlag(w, FLAGS.golemEye);
      emit(w, { t: "eyeRepaired", actor: a.id, by: target?.actorId });
      break;
    case "npcGive":
      if (hasFlag(w, e.once)) break;
      setFlag(w, e.once);
      giveItem(w, a, e.item, 1);
      break;
    case "segmentDone":
      setFlag(w, e.flag);
      break;
  }
}

/** The segment `segId` of an NPC's script, if `listener` may play it now (NPC present, requirement met). */
function playable(w: World, listener: Actor, npcActorId: string, segId: string) {
  const npc = speaker(w, npcActorId);
  if (!npc || npc.area !== listener.area) return null;
  const script = scriptsOf(w, npc).map((id) => DIALOGUE[id]).find((d) => d.segments.some((s) => s.id === segId));
  const seg = script?.segments.find((s) => s.id === segId);
  if (!script || !seg || !meets(w, listener, seg.when)) return null;
  return { npc, script, seg };
}

// ------------------------------------------------------------------ commands
// Issued by the dialogue screen (world paused, like the pack's drop command)
// and by tests. Each validates and then applies plain Effects.

/** Talk to an NPC right now (the interaction path does the same via a `talk` task). Returns the segment that opens, if any. */
export function talkTo(w: World, a: Actor, npcActorId: string): DialogueSegment | null {
  const npc = speaker(w, npcActorId);
  if (!npc) return null;
  applyEffect(w, a, { op: "talk" }, npcTarget(npc));
  const script = scriptOf(w, npcActorId)!;
  return currentSegment(w, a, script);
}

/** Fire a beat that belongs to segment `segId` of the NPC's script (`arg`: which of the things on a list the answer was about). Returns false if not allowed. */
export function dialogueBeat(w: World, a: Actor, npcActorId: string, segId: string, beat: string, arg?: string): boolean {
  const c = playable(w, a, npcActorId, segId);
  if (!c || !c.seg.pages.some((p) => p.beat === beat || p.then === beat || p.options?.some((o) => o.beat === beat && holds(w, a, c.npc, o.if) && !barredBy(w, a, c.npc, o) && eachOf(w, a, c.npc, o).some((x) => x.arg === arg)))) return false;
  const h = BEATS[beat];
  if (!h) return false;
  const e = h({ npc: npcActorId, arg });
  if (e) applyEffect(w, a, e, npcTarget(c.npc));
  return true;
}

/** A segment was played through: set its completion flag. Returns the segment that follows now, if any. */
export function finishSegment(w: World, a: Actor, npcActorId: string, segId: string): DialogueSegment | null {
  const c = playable(w, a, npcActorId, segId);
  if (!c) return null;
  if (!c.seg.done) return null; // (one that is never over: it is there again next time)
  applyEffect(w, a, { op: "segmentDone", npc: npcActorId, segment: segId, flag: c.seg.done }, npcTarget(c.npc));
  return currentSegment(w, a, c.script);
}

/**
 * Play a whole segment headlessly in screen order: show-beats, the answer (its beat), dismiss (then-beats), then
 * finish. `upto` stops before dismissing that page index (an interrupted dialogue); `pick` chooses among the options a
 * page offers (the first, unless told); `shown` is told of every page as it comes up. Used by tests and handy for
 * debugging.
 */
export function playSegment(w: World, a: Actor, npcActorId: string, seg: DialogueSegment, upto = Infinity, pick: (options: readonly DialogueOption[], page: DialoguePage) => number = () => 0, shown?: (page: DialoguePage) => void): DialogueSegment | null {
  const who = actorById(w, npcActorId);
  let pages = segmentPages(w, a, seg, who);
  const beat = (id: string, arg?: string) => {
    dialogueBeat(w, a, npcActorId, seg.id, id, arg);
    // (as the window does: the words are filled in again, unless it changed which pages there are)
    const now = segmentPages(w, a, seg, who);
    if (now.length === pages.length) pages = now;
  };
  // (a script may lead back to an earlier page: a run that never picks its way out of a loop is stopped)
  for (let i = 0, turns = 0; i < pages.length && turns < 500; turns++) {
    const p = pages[i];
    shown?.(p);
    if (p.beat) beat(p.beat);
    if (i >= upto) return null;
    const options = pageOptions(w, a, pages, i, who), picked = [options[options.length ? pick(options, p) : 0], ...options].find((o) => o && !barredBy(w, a, who, o));
    if (picked?.beat) beat(picked.beat, picked.arg);
    if (p.then) beat(p.then);
    const next = pageAfter(pages, i, picked);
    if (next === LEAVE) return null;
    if (next === END) break;
    i = next;
  }
  return finishSegment(w, a, npcActorId, seg.id);
}
