// The adventurers' guild (sim): the papers on its board, the ones the golem has taken down, and what its clerk does with
// them. No DOM, no Math.random (which jobs are up is a hash of the world seed). Saved: World.guild.
//
// The way of a job:
//
//   on the board   stockBoard pins one to every bare pin, of a morning. Anybody may read them (E on the board: readBoard).
//   in hand        a member takes one down (takeListing). It is only a piece of paper: nothing has been agreed. Its pin
//                  is kept for it, and it can be put back (putBack).
//   on the counter the golem hands it to the clerk (`show`), who asks if it means it. A nod (`accept`) makes it a quest
//                  of its own (sim/quests.ts); a shake of the head (`handBack`) and it has the paper again.
//   under way      then done, then handed in to the clerk (`turnIn`), who takes what was asked for and pays.
//
// The guild knows nothing of what a job is about: a job to slay something or to walk somebody home would go the same way.
// What is said at the counter is a script (content/dialogue.ts: guild_clerk). The terms, words and lists it asks for are
// registered at the foot of this file.
import { hash01 } from "../content/daycycle";
import { GUILD_FLAGS, JOBS, PINS } from "../content/guild";
import { askText, payText, questDef, settledText, type QuestDef } from "../content/quests";
import { BOARD } from "../content/shops";
import type { GuildAct } from "../content/tasks";
import { emit, hasFlag, setFlag, type Actor, type World } from "../world/world";
import { roomOf } from "../world/rooms";
import { activeQuests, defOf, finishQuest, questById, questMoot, questReady, takeQuest } from "./quests";
import { knows } from "./renown";
import { LISTS, TERMS, WORDS } from "./talkTerms";

/** One paper: which job it is (content/quests.ts), and the pin it hangs from, or was taken from. */
export interface Listing { id: string; quest: string; pin: number }

export interface GuildState {
  /** The day (whole days of World.day) the board was last seen to; -1: never. */
  day: number;
  /** Papers written so far: each is named by its number, and the next job is chosen by it. */
  made: number;
  board: Listing[];
  /** Taken down by the golem and not yet agreed with the clerk. */
  held: Listing[];
  /** The paper on the counter, or the job last spoken of there (a listing's id, which its quest takes over). */
  counter: string | null;
}
export const newGuild = (): GuildState => ({ day: -1, made: 0, board: [], held: [], counter: null });

/** In the guild's hall. */
const inGuild = (w: World, a: Actor) => roomOf(w, a) === BOARD.room;
export const isMember = (w: World) => hasFlag(w, GUILD_FLAGS.member);

// ---------------------------------------------------------------- the board
/**
 * A new day: a job goes up on every bare pin. One that is up, in hand or under way does not go up twice, nor one there is
 * nothing left of to do; what cannot wait goes up first, and then those done longest ago.
 */
export function stockBoard(w: World) {
  const G = w.guild, day = Math.floor(w.day);
  if (day <= G.day) return;
  G.day = day;
  G.board = G.board.filter((l) => questDef(l.quest));
  G.held = G.held.filter((l) => questDef(l.quest));
  const papers = [...G.board, ...G.held], out = new Set([...papers, ...activeQuests(w)].map((x) => x.quest));
  const last = (id: string) => Math.max(-1, ...w.quests.filter((q) => q.quest === id).map((q) => q.done ?? -1));
  for (let pin = 0; pin < PINS.length; pin++) {
    if (papers.some((l) => l.pin === pin)) continue;
    const next = JOBS.filter((j) => !out.has(j.id) && !questMoot(w, j))
      .map((j) => ({ id: j.id, wait: j.urgent ? 0 : 1, last: last(j.id), roll: hash01(`${w.seed}:guild:${j.id}`, G.made) }))
      .sort((a, b) => a.wait - b.wait || a.last - b.last || a.roll - b.roll)[0];
    if (!next) break;
    out.add(next.id);
    G.board.push({ id: `job.${G.made++}`, quest: next.id, pin });
  }
}

/** The `readBoard` effect: the golem steps up to the board (the host shows it: screens/board.ts). */
export function readBoard(w: World, a: Actor) {
  if (!inGuild(w, a)) return;
  stockBoard(w);
  emit(w, { t: "openBoard", actor: a.id });
}

export type GuildOutcome = { ok: boolean; text: string };
const say = (w: World, a: Actor, ok: boolean, text: string): GuildOutcome => { emit(w, { t: "message", actor: a.id, text }); return { ok, text }; };

/** Why the golem may not take jobs off the board, or null. */
export const takingRefusal = (w: World): string | null => (isMember(w) ? null : "ONLY MEMBERS MAY TAKE A JOB. THE GUILD CLERK SIGNS PEOPLE UP");

/** Take a paper down off the board. */
export function takeListing(w: World, a: Actor, id: string): GuildOutcome {
  const G = w.guild, l = G.board.find((x) => x.id === id);
  if (!l || !inGuild(w, a)) return say(w, a, false, "IT IS NOT ON THE BOARD");
  const why = takingRefusal(w);
  if (why) return say(w, a, false, why);
  G.board = G.board.filter((x) => x !== l);
  G.held.push(l);
  return say(w, a, true, "TAKE THE LISTING TO THE GUILD CLERK TO HAVE IT ACCEPTED");
}

/** Pin one back up where it hung. */
export function putBack(w: World, a: Actor, id: string): GuildOutcome {
  const G = w.guild, l = G.held.find((x) => x.id === id);
  if (!l || !inGuild(w, a)) return say(w, a, false, "THAT LISTING IS NOT IN HAND");
  G.held = G.held.filter((x) => x !== l);
  G.board.push(l);
  return say(w, a, true, "THE LISTING IS BACK ON THE BOARD");
}

// ---------------------------------------------------------------- the counter
/** The `guild` effect: what passes between the golem and the clerk. `id`: which listing, or which quest. */
export function guildAct(w: World, a: Actor, act: GuildAct, id?: string) {
  const G = w.guild;
  if (!inGuild(w, a)) return;
  switch (act) {
    case "welcome": setFlag(w, GUILD_FLAGS.welcomed); break;
    case "join":
      if (isMember(w)) break;
      setFlag(w, GUILD_FLAGS.welcomed); setFlag(w, GUILD_FLAGS.member);
      emit(w, { t: "joinedGuild", actor: a.id });
      break;
    case "show": if (isMember(w) && G.held.some((l) => l.id === id)) G.counter = id!; break;
    case "accept": {
      const l = G.held.find((x) => x.id === G.counter);
      if (!l || !isMember(w) || !takeQuest(w, a, l.id, l.quest)) break;
      G.held = G.held.filter((x) => x !== l);
      setFlag(w, GUILD_FLAGS.understood);
      break;
    }
    case "handBack": {
      // (to the foot of the pile, so that the next one down is the next one offered)
      const l = G.held.find((x) => x.id === G.counter);
      if (l) G.held = [...G.held.filter((x) => x !== l), l];
      break;
    }
    case "turnIn": if (id && finishQuest(w, a, id)) G.counter = id; break;
  }
}

/** The job on the counter: still a paper, or a quest by now. */
const onCounter = (w: World): QuestDef | undefined => {
  const G = w.guild, l = G.held.find((x) => x.id === G.counter), q = G.counter ? questById(w, G.counter) : undefined;
  return l ? questDef(l.quest) : q && defOf(q);
};

/** Does the clerk know that it cannot speak? Somebody has told them (sim/renown.ts), or they have seen it nod. */
TERMS.set("guild.knows", (w, _l, s) => hasFlag(w, GUILD_FLAGS.understood) || knows(w, s, "voiceless"));
/** The listings in hand: named only when there is more than one to choose between. */
LISTS.set("guild.held", (w) => w.guild.held.map((l, _i, all) => ({ key: l.id, text: all.length > 1 ? `: ${questDef(l.quest)?.name ?? "?"}` : "" })));
/** The guild's quests that only want handing in. */
LISTS.set("guild.ready", (w, a) => activeQuests(w).filter((q) => defOf(q)!.from === "guild" && questReady(w, a, q)).map((q) => ({ key: q.id, text: defOf(q)!.name })));
WORDS.set("JOB", (w) => onCounter(w)?.name ?? "NOTHING");
WORDS.set("CLIENT", (w) => onCounter(w)?.client ?? "NOBODY");
WORDS.set("ASK", (w) => { const d = onCounter(w); return d ? askText(d) : "NOTHING"; });
WORDS.set("SETTLED", (w) => { const d = onCounter(w); return d ? settledText(d) : ""; });
WORDS.set("PAY", (w) => { const d = onCounter(w); return d ? payText(d.reward) : "NOTHING"; });
