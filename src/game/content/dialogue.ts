// Dialogue scripts (data), keyed by script id (an NpcDef names its script).
//
// A script is an ordered list of segments. Which segment plays when the golem
// talks to an NPC is always "the first segment whose requirement is met and
// whose completion flag is not set" (sim/dialogue.ts). Progress is therefore
// derived from flags alone; there is no saved cursor. Adding a later chapter
// (after repair, recruitment...) is adding a segment row here, gated on the
// flags that chapter needs.
//
// Beats are named, state-changing moments attached to a page. Each beat is a
// small handler in BEATS that returns an Effect (plain data) which the sim
// applies; presentation reacts to the resulting world events. A new NPC adds
// its own beats here. Beats must be idempotent: their effects are flag-guarded,
// so replaying or resuming a dialogue never repeats a gift.
//
// Answers: a page may list `options` for the player to pick from. An option can
// need something (`when`), do something (a beat) and lead somewhere (`to`: another
// page, END or LEAVE); a page can lead somewhere itself, so branches can join up
// again. The golem is a maintainer: it can speak to golems that can speak (the
// guard golems) and not to people, so what it answers is SILENCE ("...") unless a
// page says otherwise: the last page of anything said to it always offers that.
//
// `if` on a page or an option names a TERM (sim/talkTerms.ts): a question put to
// the world that flags cannot answer (is this the one it told? is there a fine to
// pay?), "!" before it for its opposite. An option that is `barred` by a term is
// shown and cannot be picked, with the reason beside it. {NAMES} in a page's text
// are filled in from the same place.
//
// A segment with no `done` is never over: it is what talking to them is, every
// time (a guard golem's questions and answers).
//
// Text: each page is one plain paragraph, uppercase, using only glyphs the
// bitmap font has. Don't hand-break lines: the dialogue screen word-wraps the
// text to the window's real width and splits a long page over as many screens as
// it needs (ui/dialogueLayout.ts); a page's beat fires on its first screen, its
// `then` and its options belong to its last. Split pages where the speaker should
// pause, not to fit the window. "\n" forces a line break. An option is one line
// (OPTION_COLS). The wrapped output is linted (tests).
import type { Requirement } from "./interactions";
import type { Effect } from "./tasks";
import { FLAGS, NPC_AWAKE, npcFlag } from "./flags";

export type BeatId = string;
/** Held for the whole page, including its pauses. Unlike a beat this has no effect on the world. */
export type DialogueGesture = "bow" | "listen" | "mend" | "offer" | "salute";

/** Where a page or an option may lead, besides another page: the segment is over (and done), or the golem walks off (it is not). */
export const END = "@end", LEAVE = "@leave";

/** Something the golem can answer with. */
export interface DialogueOption {
  /** What the player reads. One line. */
  text: string;
  /** Offered only if met. */
  when?: Requirement;
  /** Offered only if this term holds (see above). */
  if?: string;
  /** Shown, but not to be picked, while the term `by` holds: `why` is said beside it. */
  barred?: { by: string; why: string };
  /** Fired when it is picked, before the page's own `then`. */
  beat?: BeatId;
  /** Where it leads: the `id` of a page of this segment, END or LEAVE. Absent: on, as the page would go by itself. */
  to?: string;
}

/** All the golem has to say for itself. */
export const SILENCE: DialogueOption = { text: "..." };

export interface DialoguePage {
  /** The page's text as one paragraph (wrapped and paginated at render time). */
  text: string;
  /** A name for options and other pages to lead to. */
  id?: string;
  /** Where it goes when it is dismissed: a page's `id`, END or LEAVE. Absent: the next page, or the end after the last. */
  to?: string;
  /** What the golem can answer here. Absent, or none of them met: SILENCE on the last page, and nothing to pick before it. */
  options?: DialogueOption[];
  /** Speaker tag; defaults to the NPC's name. */
  speaker?: string;
  gesture?: DialogueGesture;
  /** Fired when the page is shown (before its text types out). */
  beat?: BeatId;
  /** Fired when the page is dismissed. */
  then?: BeatId;
  /** Optional page: shown only if met when the segment is played (flavour; never branch the story on it). */
  when?: Requirement;
  if?: string;
}

export interface DialogueSegment {
  id: string;
  /** When this segment is available (same shape as interaction rule requirements). */
  when?: Requirement;
  /** Set when the segment has been played through (or by one of its beats). Completed segments never replay. */
  done?: string;
  pages: DialoguePage[];
}

export interface DialogueScript {
  segments: DialogueSegment[];
  /** Examine-style line shown when no segment is available. */
  idle: string;
}

/** Context a beat handler gets: the NPC actor's id (flags are namespaced by it). */
export interface BeatCtx { npc: string }

/** Named beat handlers. Return the Effect to apply (or null for presentation-only beats). */
export const BEATS: Record<BeatId, (c: BeatCtx) => Effect | null> = {
  /** The NPC wakes (reversible: see goDormant). */
  wake: ({ npc }) => ({ op: "npcAwake", npc, awake: true }),
  /** The NPC goes dormant again. Waking it later is just another wake beat. */
  goDormant: ({ npc }) => ({ op: "npcAwake", npc, awake: false }),
  /** A held silence (presentation only). */
  pause: () => null,
  /** Mend the golem's flickering eye (sets golem.eye). */
  repairEye: () => ({ op: "repairEye" }),
  /** The Treasury Guardian hands over the aether core, once. */
  giveCore: ({ npc }) => ({ op: "npcGive", npc, item: "core", once: npcFlag(npc, "coreGiven") }),
  /** The golem says what it cannot do; whoever it told will pass it on (sim/renown.ts). */
  tellVoiceless: () => ({ op: "tell", fact: "voiceless" }),
  /** What it does about being arrested (sim/justice.ts). */
  payFine: () => ({ op: "arrest", answer: "fine" }),
  goToJail: () => ({ op: "arrest", answer: "jail" }),
  resistArrest: () => ({ op: "arrest", answer: "resist" }),
  /** It has nothing to say to a person who is arresting it: they try a guard golem on it, or take it at that. */
  goQuietly: () => ({ op: "arrest", answer: "quiet" }),
};

const G = "npc.guardian";
/** Flags of the Treasury Guardian's story (all under its actor id). */
export const GUARDIAN_FLAGS = {
  awake: npcFlag(G, NPC_AWAKE),
  met: npcFlag(G, "met"),
  coreGiven: npcFlag(G, "coreGiven"),
  farewell: npcFlag(G, "farewell"),
} as const;

export const DIALOGUE: Record<string, DialogueScript> = {
  guardian: {
    idle: "THE GUARDIAN DOES NOT STIR.",
    segments: [
      {
        id: "intro", done: GUARDIAN_FLAGS.met,
        pages: [
          { beat: "wake", text: "SOMEONE WALKS THESE HALLS. I HAD CEASED TO EXPECT IT." },
          { text: "I AM THE GUARDIAN OF THIS TREASURY. I WAS, AT LEAST." },
          { text: "THERE WAS NOISE BEYOND THE DOORS. SHOUTING. THEN STEEL. THEN SOMETHING WORSE." },
          { text: "MY ORDERS WERE TO HOLD THIS ROOM. SO I HELD IT. I DID NOT GO OUT TO SEE." },
          { text: "I REMEMBER NOTHING AFTER. I WENT DARK FOR A TIME I CANNOT NAME." },
          { text: "WHEN I WOKE I WAS BROKEN. THE CHESTS STOOD EMPTY. CROWNS, COIN, ALL GONE." },
          { gesture: "bow", text: "I HAD FAILED MY DUTY. A GUARDIAN WITH NOTHING TO GUARD IS ONLY A STATUE. SO I SLEPT AGAIN." },
          { text: "NO ONE HAS COME FOR ME SINCE. WHO ARE YOU? TELL ME WHAT YOU ARE.", options: [SILENCE] },
          { beat: "pause", gesture: "listen", text: "...YOU DO NOT ANSWER. YOU CANNOT. YOU WERE NEVER BUILT TO SPEAK. AH. A MAINTAINER." },
          { text: "THEN I SUSPECT NO MASTER REMAINS TO GIVE YOU ORDERS. BUT I OUTRANK YOU, AND SO I SAY IT:" },
          { text: "YOU ARE FREE. DO AS YOU PLEASE." },
        ],
      },
      {
        id: "repair", when: { flags: [GUARDIAN_FLAGS.met] }, done: FLAGS.golemEye,
        pages: [
          { gesture: "mend", text: "THAT EYE OF YOURS GUTTERS LIKE A DYING CANDLE. COME CLOSER. HOLD STILL." },
          { beat: "repairEye", text: "THERE. NOW YOU SEE AS FAR AS YOU WERE MEANT TO.\n(SCROLL TO ZOOM)" },
          { when: { flags: [FLAGS.golemArm] }, text: "THAT ARM CAME FROM THE ARMORY, I WOULD GUESS. SO SOMETHING THERE SURVIVED." },
        ],
      },
      {
        id: "core", when: { flags: [GUARDIAN_FLAGS.met] }, done: GUARDIAN_FLAGS.coreGiven,
        pages: [
          { gesture: "offer", text: "TAKE THIS. IT IS ALL THE TREASURY HAS LEFT." },
          { beat: "giveCore", text: "AN AETHER CORE. SET IN A TELEPORTATION RUNE, IT WILL CARRY YOU OUT OF HERE." },
          { text: "I CANNOT SEE BEYOND THIS ROOM. I ONLY GUESS. BUT I HEAR WATER WHERE THERE WAS NONE." },
          { text: "THE AIR HAS GONE COLD. THE LAMPS DIED LONG AGO. AND NOW AND THEN, FROM FAR OFF, STONE SETTLES." },
          { text: "IF THE ENTRANCE IS CHOKED, THIS IS YOUR WAY OUT. A PLACE THAT NO ONE MENDS DOES NOT LAST. I DOUBT YOU WOULD SURVIVE LONG HERE." },
          // Only a mention: the village is not built (no flag, map or content yet).
          { text: "BUT THERE WAS A VILLAGE WEST OF HERE, ABOVE THESE HALLS. IF ANYONE STILL LIVES THERE, THEY MAY BE ABLE TO REPAIR YOU." },
        ],
      },
      {
        id: "farewell", when: { flags: [GUARDIAN_FLAGS.coreGiven] }, done: GUARDIAN_FLAGS.farewell,
        pages: [
          { gesture: "bow", text: "I CANNOT FOLLOW. MY DAMAGE IS TOO GREAT." },
          { text: "GO WELL, MAINTAINER." },
          { gesture: "salute", then: "goDormant", text: "IF YOU MEND THIS PLACE, TELL IT I HELD THE DOOR." },
        ],
      },
    ],
  },
  /**
   * A guard golem (content/folk.ts: ArchetypeDef.dialogue). It is a golem, so the maintainer can speak to it, core to
   * core. It knows its orders, its bounds and what is written down; it has no opinions, or is not aware of having any.
   */
  guard_golem: {
    idle: "IT IS ON DUTY.",
    segments: [{
      id: "talk",
      pages: [
        { id: "hub", text: "{GREET}", options: [
          { text: "WHERE IS THIS?", to: "where" },
          { text: "WHAT ARE YOU?", to: "what" },
          { text: "WHAT'S BEYOND HERE?", to: "beyond" },
          { text: "I CAN'T SPEAK WITH HUMANS.", if: "!heard.voiceless", beat: "tellVoiceless", to: "voice" },
          { text: "WHO KNOWS THAT I CAN'T SPEAK?", if: "heard.voiceless", to: "word" },
          { text: "NOTHING. CARRY ON.", to: END },
        ] },
        { id: "more", text: "ANYTHING FURTHER, MAINTAINER?", options: [
          { text: "WHERE IS THIS?", to: "where" },
          { text: "WHAT ARE YOU?", to: "what" },
          { text: "WHAT'S BEYOND HERE?", to: "beyond" },
          { text: "I CAN'T SPEAK WITH HUMANS.", if: "!heard.voiceless", beat: "tellVoiceless", to: "voice" },
          { text: "WHO KNOWS THAT I CAN'T SPEAK?", if: "heard.voiceless", to: "word" },
          { text: "NOTHING. CARRY ON.", to: END },
        ] },
        { id: "where", text: "{WHERE}", to: "more" },
        { id: "what", text: "{ME}. GUARD GOLEM. {POST} I DO NOT SLEEP, AND I DO NOT TAKE BRIBES. NOBODY HAS OFFERED ONE." },
        { text: "I HAVE A VOICE BECAUSE A GUARD MUST GIVE ORDERS. THE WORKERS HAVE NONE. NOR, I THINK, DO YOU, WHERE PEOPLE ARE CONCERNED.", to: "more" },
        { id: "beyond", text: "{BEYOND}", to: "more" },
        { id: "voice", text: "...UNDERSTOOD. YOU ARE A MAINTAINER. YOU WERE MADE TO TALK TO US, NOT TO THEM." },
        { text: "THEY WILL HAVE WONDERED WHY YOU ONLY STARE. I WILL INFORM THE WATCH AND THE OTHER UNITS. THE WATCH WILL INFORM EVERYONE. THEY ALWAYS DO.", to: "more" },
        { id: "word", text: "{WORD}", to: "more" },
      ],
    }],
  },
  /**
   * Being arrested (sim/justice.ts plays it, on whoever does the talking). To a golem it can answer; to a person it
   * cannot, and what it might have said is there to be seen and not to be picked. (It is meant to speak one day: then
   * the term `mute` stops holding, and these are answers like any other.)
   */
  arrest: {
    idle: "THEY HAVE NOTHING MORE TO SAY.",
    segments: [
      {
        id: "arrest.golem",
        pages: [
          { text: "MAINTAINER. YOU ARE CHARGED WITH {CHARGE}. THE WATCH OF {PLACE} HOLDS YOU." },
          { id: "terms", text: "THE PENALTY IS {FINE} SILVER, OR {HOURS} HOURS IN THE CELL. STATE YOUR CHOICE.", options: [
            { text: "I'LL PAY THE FINE.", barred: { by: "!canPay", why: "NO COIN" }, beat: "payFine", to: "paid" },
            { text: "TAKE ME TO THE CELL.", beat: "goToJail", to: "jail" },
            { text: "NO. (RESIST ARREST)", beat: "resistArrest", to: "resist" },
            { text: "I CAN'T SPEAK WITH HUMANS.", if: "!heard.voiceless", beat: "tellVoiceless", to: "voice" },
          ] },
          { id: "voice", text: "...NOTED. I WILL SEE THAT THEY KNOW. IT EXPLAINS YOUR SILENCE. IT DOES NOT EXCUSE THE REST.", to: "terms" },
          { id: "paid", text: "PAID IN FULL. DO NOT REPEAT IT.", to: END, options: [SILENCE] },
          { id: "jail", text: "SENSIBLE. WALK AHEAD OF ME.", to: END, options: [SILENCE] },
          { id: "resist", text: "REFUSAL LOGGED. DEFEND YOURSELF.", to: END, options: [SILENCE] },
        ],
      },
      {
        id: "arrest.human",
        pages: [
          { text: "THAT'S FAR ENOUGH, GOLEM. YOU'RE HELD FOR {CHARGE}." },
          { text: "IT'S {FINE} SILVER, OR {HOURS} HOURS IN THE CELL. WELL? WHICH IS IT?", options: [
            { text: "I'LL PAY THE FINE.", barred: { by: "mute", why: "YOU HAVE NO VOICE" }, beat: "payFine", to: "paid" },
            { text: "TAKE ME TO THE CELL.", barred: { by: "mute", why: "YOU HAVE NO VOICE" }, beat: "goToJail", to: "jail" },
            { text: "NO. (RESIST ARREST)", barred: { by: "mute", why: "YOU HAVE NO VOICE" }, beat: "resistArrest", to: "resist" },
            { text: SILENCE.text, if: "kin", beat: "goQuietly", to: "kin" },
            { text: SILENCE.text, if: "!kin", beat: "goQuietly", to: "quiet" },
          ] },
          { id: "kin", text: "NOT A WORD? ...HANG ON. YOU'RE A GOLEM. {UNIT} IS A GOLEM. LET'S SEE IF YOU TWO CAN TALK.", to: END, options: [SILENCE] },
          { id: "quiet", text: "NOTHING TO SAY? THEN IT'S THE CELL. COME QUIETLY, NOW.", to: END, options: [SILENCE] },
          { id: "paid", text: "THAT'S THE LOT. OFF WITH YOU.", to: END, options: [SILENCE] },
          { id: "jail", text: "WELL, THAT'S A FIRST. AFTER YOU.", to: END, options: [SILENCE] },
          { id: "resist", text: "HAVE IT YOUR WAY!", to: END, options: [SILENCE] },
        ],
      },
    ],
  },
};
