// NPC reactivity (data). Pure; no DOM, no World. sim/senses.ts says who can see what, sim/reactions.ts runs these rows.
//
// A kind of NPC reacts by its PROFILE: how it sees (SightDef), and for each thing the golem can do (Stimulus) a
// weighted list of outcomes, each a short chain of steps. Adding to the system is adding rows:
//
//   - a kind of NPC that reacts differently: a REACTION_PROFILES row, named by whoever has it (townsfolk:
//     content/folk.ts, ArchetypeDef.reactions).
//   - a new thing to react to: a Stimulus, its STIMULI row, and a call that raises it (sim/reactions.ts).
//   - a new way of reacting: a ReactionStep and its case in sim/reactions.ts: tickReaction.
import { ZONE } from "./places";

export interface SightDef {
  /** How far they see (px; a tile is 16). */
  range: number;
  /** The width of the cone they see in, degrees, centred on where their head points. */
  fov: number;
  /** This close they notice from any side. Walls still block it. */
  near: number;
}

/**
 * What the golem can be seen doing. `struck` is felt, not seen: it needs no line of sight, only no wall between.
 * Everything else needs the golem in sight.
 */
export type Stimulus =
  | "struck"       // the slam hit me
  | "assault"      // the slam hit somebody else
  | "harvest"      // cutting or breaking what the town owns (OWNED_ZONES)
  | "disturbance"  // a slam among people, hitting nobody
  | "slam";        // a slam with nobody close to it

/**
 * `severity`: a reaction under way gives way only to something worse. `fallback`: the row a profile without one of
 * its own answers with.
 */
export const STIMULI: Record<Stimulus, { severity: number; fallback?: Stimulus }> = {
  struck: { severity: 5 },
  assault: { severity: 4, fallback: "disturbance" },
  harvest: { severity: 3 },
  disturbance: { severity: 2, fallback: "slam" },
  slam: { severity: 1 },
};

export type ReactionStep =
  | "stare"    // stop and look at the golem
  | "confront" // stop and ask what it thinks it is doing
  | "warn"     // the watch: tell it to stop. Seeing it carry on turns this into "attack"
  | "flee"     // run from the golem
  | "report"   // run to a member of the watch and tell them
  | "attack";  // the watch: turn on the golem

/** One way it can go. No steps: they take no notice. */
export interface Outcome { weight: number; steps: ReactionStep[] }

/** What is said at a step: `step.stimulus` first, else `step`. At most LINE_MAX characters (content/talk.ts). */
export type ReactionLines = Partial<Record<ReactionStep | `${ReactionStep}.${Stimulus}` | "alarm" | "seen", string[]>>;

export interface ReactionProfile {
  sight: SightDef;
  on: Partial<Record<Stimulus, Outcome[]>>;
  /** Lines of their own, over COMMON_LINES. */
  lines?: ReactionLines;
  /** One of the watch: people report to them, and they pass the word to each other. */
  authority?: boolean;
}

const o = (weight: number, ...steps: ReactionStep[]): Outcome => ({ weight, steps });

export const REACTION_PROFILES: Record<string, ReactionProfile> = {
  /** Residents, and anyone without a nature of their own. */
  villager: {
    sight: { range: 104, fov: 130, near: 22 },
    on: {
      slam: [o(7, "stare"), o(3)],
      struck: [o(4, "flee"), o(4, "flee", "report"), o(2, "report")],
      harvest: [o(4, "confront"), o(2.5, "confront", "report"), o(1.5, "report"), o(2)],
    },
  },
  /** Hard to frighten: more likely to stand and say something, or go straight to the watch. */
  labourer: {
    sight: { range: 96, fov: 120, near: 22 },
    on: {
      slam: [o(5, "stare"), o(5)],
      struck: [o(4, "confront", "report"), o(3, "report"), o(2, "flee", "report"), o(1, "flee")],
      harvest: [o(5, "confront"), o(2, "confront", "report"), o(1, "report"), o(2)],
    },
    lines: { "confront.harvest": ["OI. THAT'S TOWN TIMBER.", "WHO TOLD YOU TO BREAK THAT?"], "confront.struck": ["WATCH IT, YOU GREAT LUMP!"] },
  },
  /** Young and quick: stares at anything, bolts when it comes close. */
  apprentice: {
    sight: { range: 112, fov: 150, near: 22 },
    on: {
      slam: [o(9, "stare"), o(1)],
      struck: [o(6, "flee"), o(4, "flee", "report")],
      harvest: [o(5, "confront"), o(2, "confront", "report"), o(3)],
    },
    lines: { stare: ["WHOA...", "DID YOU SEE THAT?"], "confront.harvest": ["ARE YOU ALLOWED TO DO THAT?"], flee: ["MASTER! HELP!", "I DIDN'T DO ANYTHING!"] },
  },
  /** Has seen worse. */
  adventurer: {
    sight: { range: 116, fov: 140, near: 28 },
    on: {
      slam: [o(3, "stare"), o(7)],
      struck: [o(5, "confront"), o(3, "confront", "report"), o(2, "flee")],
      harvest: [o(3, "confront"), o(1, "report"), o(6)],
    },
    lines: { stare: ["SHOWING OFF, ARE WE?"], "confront.struck": ["TRY THAT AGAIN. GO ON."], "confront.harvest": ["THE WATCH WON'T LIKE THAT."] },
  },
  /** Slow, short-sighted, and would rather tell someone. */
  elder: {
    sight: { range: 76, fov: 110, near: 18 },
    on: {
      slam: [o(6, "stare"), o(4)],
      struck: [o(3, "flee"), o(5, "flee", "report"), o(2, "report")],
      harvest: [o(4, "confront"), o(4, "confront", "report"), o(1, "report"), o(1)],
    },
    lines: { stare: ["WHAT WAS THAT RACKET?"], "confront.harvest": ["THAT TREE IS OLDER THAN I AM!"], flee: ["OH! OH, MY BONES!"] },
  },
  /** The hunters and foragers: the woods are anyone's, and there is no watch out there. */
  woodsfolk: {
    sight: { range: 120, fov: 130, near: 24 },
    on: {
      slam: [o(6, "stare"), o(4)],
      struck: [o(7, "flee"), o(3, "confront")],
    },
    lines: { stare: ["YOU'LL SCARE OFF THE GAME."], "confront.struck": ["BACK OFF, STONE ONE!"] },
  },
  /** The town watch: a warning first; hostile if it goes on, or if anyone is hit. */
  watch: {
    sight: { range: 128, fov: 150, near: 28 },
    authority: true,
    on: {
      struck: [o(1, "attack")],
      assault: [o(1, "attack")],
      harvest: [o(1, "warn")],
      disturbance: [o(1, "warn")],
      slam: [o(1, "stare")],
    },
    lines: {
      stare: ["HM. WHAT'S IT DOING?"],
      "warn.harvest": ["STOP! THAT BELONGS TO WESTWAKE.", "LEAVE THAT BE, GOLEM. LAST WARNING."],
      "warn.disturbance": ["STOP THAT! THERE ARE PEOPLE HERE.", "ENOUGH! PUT THOSE FISTS DOWN."],
      attack: ["THAT'S IT! YOU WERE WARNED!", "HALT, GOLEM!"],
      "attack.struck": ["HALT, GOLEM!"],
      "attack.assault": ["HALT! LEAVE THEM BE!"],
    },
  },
};

/** What anyone says, where their profile has no line of its own. */
export const COMMON_LINES: ReactionLines = {
  stare: ["...WHAT IS IT DOING?", "ODD THING.", "IS IT BROKEN?"],
  "confront.harvest": ["WHAT ARE YOU DOING?!", "HEY! WHAT ARE YOU DOING TO THAT?"],
  confront: ["WHAT ARE YOU DOING?!"],
  flee: ["AAH! GET AWAY!", "IT'S GONE MAD!", "HELP!"],
  "report.struck": ["THE GOLEM'S ATTACKING PEOPLE!", "THAT GOLEM NEARLY CRUSHED ME!"],
  "report.harvest": ["THE GOLEM'S TEARING UP THE TOWN!", "THAT GOLEM'S HELPING ITSELF!"],
  report: ["IT'S THE GOLEM! COME QUICK!"],
  /** The watch's answer to news of something they saw for themselves. */
  seen: ["I SAW. I'VE WARNED IT."],
  /** One of the watch passing the word to another on the way. */
  alarm: ["THE GOLEM'S MAKING TROUBLE! WITH ME!"],
};

/** Zones whose trees and stone belong to the people there. Harvesting anywhere else offends nobody. */
export const OWNED_ZONES: string[] = [ZONE.westwake];

export const REACT = {
  /** px from where the fists land within which someone is hit by the slam (its radius and a body's half width). */
  struck: 24,
  /** px from where the fists land within which a slam is "among people" (somebody stands that close). */
  crowd: 48,
  /** px from where the fists land past which a slam is not worth a look. */
  notice: 96,
  /** Seconds a stop to look, to ask, or to warn lasts. */
  stare: 2.6, confront: 3, warn: 3,
  /** Seconds after a reaction in which nothing as mild stirs them again. */
  shrug: 15,
  /** The watch's warning: seconds it is remembered, and the first moment of it in which a blow already swinging is let off. */
  warnMemory: 30, warnGrace: 1.5,
  /** Running pace over walking pace. */
  run: 2.2,
  /** Fleeing ends this far from the golem (px), or after this long (s). */
  fleeFar: 90, fleeMax: 4,
  /** Close enough to a guard to be heard (px), and how long someone keeps looking for one (s). */
  tell: 22, reportMax: 60,
  /** One of the watch on the way to the golem: how near another must be to hear (px), and the chance they are told. */
  hearing: 56, spread: 0.65,
};
