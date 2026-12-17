// NPC reactivity (data). Pure; no DOM, no World. sim/senses.ts says who can see what, sim/reactions.ts runs these rows.
//
// A kind of NPC reacts by its PROFILE: how it sees (SightDef) and hears, and for each thing the golem can do (Stimulus) a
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
 * `noise` is heard by someone who cannot see the golem (they have no row for it: sim/reactions.ts: hear). Everything
 * else needs the golem in sight. `chase` is raised by looking around, not by a deed (sim/awareness.ts).
 */
export type Stimulus =
  | "struck"       // the slam hit me
  | "assault"      // the slam hit somebody else
  | "chase"        // the watch is after the golem, here, in view
  | "harvest"      // cutting or breaking what the town owns (OWNED_ZONES)
  | "disturbance"  // a slam among people, hitting nobody
  | "slam"         // a slam with nobody close to it
  | "noise";       // breaking or fighting heard but not seen

/**
 * `severity`: a reaction under way gives way only to something worse. `fallback`: the row a profile without one of
 * its own answers with.
 */
export const STIMULI: Record<Stimulus, { severity: number; fallback?: Stimulus }> = {
  struck: { severity: 5 },
  assault: { severity: 4, fallback: "disturbance" },
  chase: { severity: 3.5 },
  harvest: { severity: 3 },
  disturbance: { severity: 2, fallback: "slam" },
  slam: { severity: 1 },
  noise: { severity: 0 }, // anything actually seen outranks it
};

/**
 * How far each sound carries to ordinary ears (px; a tile, 16px, is about a metre). Real crashes carry much further;
 * these are cut down to the size of the town and the screen.
 */
export type Sound = "thud" | "harvest" | "breaking" | "cry" | "shout" | "clash" | "scream";
export const SOUNDS: Record<Sound, number> = {
  thud: 192,     // fists on bare ground
  harvest: 256,  // chopping wood, splitting rock
  breaking: 288, // masonry and fallen stone
  cry: 288,      // somebody hit
  shout: 256,    // one of the watch giving chase
  clash: 192,    // a spear against stone
  scream: 224,   // somebody running in fright
};

export type ReactionStep =
  | "stare"    // stop and look at the golem
  | "confront" // stop and ask what it thinks it is doing
  | "warn"     // the watch: tell it to stop. Seeing it carry on turns this into "attack"
  | "flee"     // run from the golem
  | "report"   // run to a member of the watch and tell them
  | "attack"   // the watch: turn on the golem
  | "listen"      // stop and turn towards a sound
  | "investigate" // walk to where it came from
  | "search"      // look about once there
  | "question";   // found the golem there: ask it

/** One way it can go. No steps: they take no notice. */
export interface Outcome { weight: number; steps: ReactionStep[] }

/** What is said at a step: `step.stimulus` first, else `step`. At most LINE_MAX characters (content/talk.ts). */
export type ReactionLines = Partial<Record<
  | ReactionStep | `${ReactionStep}.${Stimulus}` | "alarm" | "seen" | "heard"
  /** The watch giving chase: the hue and cry, joining one, running to a call, losing the golem. */
  | "shout" | "join" | "rally" | "lost"
  /** ...finding it again, and giving it up. */
  | "spotted" | "gaveup"
  /** Told of the golem: taking others along, or finding it already seen to. */
  | "muster" | "covered"
  /** Onlookers who cannot see the golem: a guard tearing past, somebody running in fright (and the watch's answer). */
  | "pursuit" | "panic",
string[]>>;

export interface ReactionProfile {
  sight: SightDef;
  /** How sharp their ears are: scales how far every sound carries to them (SOUNDS). */
  hearing: number;
  on: Partial<Record<Stimulus, Outcome[]>>;
  /** Lines of their own, over COMMON_LINES. */
  lines?: ReactionLines;
  /** With the watch after the golem, this close (px) they get out of the way whatever else they thought of it. */
  danger?: number;
  /** One of the watch: people report to them, and they pass the word to each other. */
  authority?: boolean;
}

const o = (weight: number, ...steps: ReactionStep[]): Outcome => ({ weight, steps });

export const REACTION_PROFILES: Record<string, ReactionProfile> = {
  /** Residents, and anyone without a nature of their own. */
  villager: {
    sight: { range: 156, fov: 130, near: 22 },
    hearing: 1,
    danger: 56,
    on: {
      chase: [o(5, "flee"), o(2, "flee", "report"), o(3, "stare")],
      slam: [o(7, "stare"), o(3)],
      struck: [o(4, "flee"), o(4, "flee", "report"), o(2, "report")],
      harvest: [o(4, "confront"), o(2.5, "confront", "report"), o(1.5, "report"), o(2)],
    },
  },
  /** Hard to frighten: more likely to stand and say something, or go straight to the watch. */
  labourer: {
    sight: { range: 144, fov: 120, near: 22 },
    hearing: 0.9,
    danger: 36,
    on: {
      chase: [o(5, "confront"), o(3, "stare"), o(2, "flee")],
      slam: [o(5, "stare"), o(5)],
      struck: [o(4, "confront", "report"), o(3, "report"), o(2, "flee", "report"), o(1, "flee")],
      harvest: [o(5, "confront"), o(2, "confront", "report"), o(1, "report"), o(2)],
    },
    lines: { "confront.harvest": ["OI. THAT'S TOWN TIMBER.", "WHO TOLD YOU TO BREAK THAT?"], "confront.struck": ["WATCH IT, YOU GREAT LUMP!"], "confront.chase": ["GET IT, LADS!", "THAT'S IT, RUN IT DOWN!"] },
  },
  /** Young and quick: stares at anything, bolts when it comes close. */
  apprentice: {
    sight: { range: 168, fov: 150, near: 22 },
    hearing: 1.1,
    danger: 64,
    on: {
      chase: [o(5, "flee"), o(3, "stare"), o(2, "flee", "report")],
      slam: [o(9, "stare"), o(1)],
      struck: [o(6, "flee"), o(4, "flee", "report")],
      harvest: [o(5, "confront"), o(2, "confront", "report"), o(3)],
    },
    lines: { stare: ["WHOA...", "DID YOU SEE THAT?"], "stare.chase": ["THEY'LL NEVER CATCH IT!", "LOOK AT THEM GO!"], "confront.harvest": ["ARE YOU ALLOWED TO DO THAT?"], flee: ["MASTER! HELP!", "I DIDN'T DO ANYTHING!"] },
  },
  /** Has seen worse. */
  adventurer: {
    sight: { range: 174, fov: 140, near: 28 },
    hearing: 1.1,
    danger: 28,
    on: {
      chase: [o(7, "stare"), o(2, "confront"), o(1)],
      slam: [o(3, "stare"), o(7)],
      struck: [o(5, "confront"), o(3, "confront", "report"), o(2, "flee")],
      harvest: [o(3, "confront"), o(1, "report"), o(6)],
    },
    lines: { stare: ["SHOWING OFF, ARE WE?"], "stare.chase": ["TEN COPPERS ON THE GOLEM."], "confront.chase": ["RUN, STONE ONE, IF YOU CAN."], "confront.struck": ["TRY THAT AGAIN. GO ON."], "confront.harvest": ["THE WATCH WON'T LIKE THAT."] },
  },
  /** Slow, short-sighted, and would rather tell someone. */
  elder: {
    sight: { range: 114, fov: 110, near: 18 },
    hearing: 0.7,
    danger: 64,
    on: {
      chase: [o(6, "flee"), o(2, "flee", "report"), o(2, "stare")],
      slam: [o(6, "stare"), o(4)],
      struck: [o(3, "flee"), o(5, "flee", "report"), o(2, "report")],
      harvest: [o(4, "confront"), o(4, "confront", "report"), o(1, "report"), o(1)],
    },
    lines: { stare: ["WHAT WAS THAT RACKET?"], "confront.harvest": ["THAT TREE IS OLDER THAN I AM!"], flee: ["OH! OH, MY BONES!"] },
  },
  /** The hunters and foragers: the woods are anyone's, and there is no watch out there. */
  woodsfolk: {
    sight: { range: 180, fov: 130, near: 24 },
    hearing: 1.3,
    danger: 56,
    on: {
      chase: [o(7, "flee"), o(3, "stare")],
      slam: [o(6, "stare"), o(4)],
      struck: [o(7, "flee"), o(3, "confront")],
    },
    lines: { stare: ["YOU'LL SCARE OFF THE GAME."], "confront.struck": ["BACK OFF, STONE ONE!"] },
  },
  /** The town watch: a warning first; hostile if it goes on, or if anyone is hit. */
  watch: {
    sight: { range: 192, fov: 150, near: 28 },
    hearing: 1.2,
    authority: true,
    on: {
      struck: [o(1, "attack")],
      assault: [o(1, "attack")],
      chase: [o(1, "attack")],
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
      "attack.chase": ["CUT IT OFF!", "I'M WITH YOU!"],
    },
  },
  /** Guard golems: the watch's rules, with keener eyes and ears, and a construct's few words. */
  guard_golem: {
    sight: { range: 264, fov: 170, near: 40 },
    hearing: 1.6,
    authority: true,
    on: {
      struck: [o(1, "attack")],
      assault: [o(1, "attack")],
      chase: [o(1, "attack")],
      harvest: [o(1, "warn")],
      disturbance: [o(1, "warn")],
      slam: [o(1, "stare")],
    },
    lines: {
      stare: ["OBSERVING."], confront: ["CEASE."],
      "warn.harvest": ["CEASE. TOWN PROPERTY."], "warn.disturbance": ["CEASE. CITIZENS PRESENT."],
      attack: ["THREAT CONFIRMED."], "attack.chase": ["ASSISTING."],
      shout: ["HALT."], join: ["ASSISTING."], rally: ["RESPONDING."], lost: ["TARGET LOST."],
      spotted: ["TARGET FOUND."], gaveup: ["RESUMING DUTY."], muster: ["RESPONDING."], covered: ["ALREADY RESPONDING."],
      pursuit: ["PURSUIT DETECTED."], panic: ["DISTRESS DETECTED."],
      listen: ["SOUND DETECTED."], investigate: ["INVESTIGATING."], search: ["NO THREAT FOUND."], question: ["STATE THE CAUSE OF THE NOISE."],
      heard: ["ACKNOWLEDGED."], seen: ["ACKNOWLEDGED. WARNING GIVEN."], alarm: ["THREAT. ASSIST."],
    },
  },
  /** Behind a counter: they have their say, and stay put (sim/shops.ts). */
  keeper: {
    sight: { range: 150, fov: 150, near: 28 },
    hearing: 1,
    on: {
      struck: [o(1, "confront")],
      assault: [o(1, "confront")],
      disturbance: [o(1, "confront")],
      slam: [o(6, "stare"), o(4, "confront")],
    },
    lines: {
      "confront.struck": ["OUT! OUT OF MY SHOP!"],
      "confront.assault": ["NOT IN MY SHOP, YOU DON'T!"],
      "confront.disturbance": ["MIND THE STOCK!"],
      "confront.slam": ["MIND THE FLOORBOARDS!"],
    },
  },
};

/** What anyone says, where their profile has no line of its own. */
/** The lines that one says for all of those nearby (the rest are meant for somebody in particular). */
export const CHORUS = new Set([
  "alarm", "shout", "join", "rally", "lost", "spotted", "gaveup", "pursuit", "panic",
  "listen", "investigate", "search", "question", "stare", "confront", "attack", "flee",
]);

export const COMMON_LINES: ReactionLines = {
  stare: ["...WHAT IS IT DOING?", "ODD THING.", "IS IT BROKEN?"],
  "confront.harvest": ["WHAT ARE YOU DOING?!", "HEY! WHAT ARE YOU DOING TO THAT?"],
  confront: ["WHAT ARE YOU DOING?!"],
  flee: ["AAH! GET AWAY!", "IT'S GONE MAD!", "HELP!"],
  "report.struck": ["THE GOLEM'S ATTACKING PEOPLE!", "THAT GOLEM NEARLY CRUSHED ME!"],
  "report.harvest": ["THE GOLEM'S TEARING UP THE TOWN!", "THAT GOLEM'S HELPING ITSELF!"],
  report: ["IT'S THE GOLEM! COME QUICK!"],
  "report.chase": ["THE WATCH IS AFTER THE GOLEM!"],
  "stare.chase": ["THEY'RE AFTER THE GOLEM!", "WHAT HAS IT DONE?"],
  "confront.chase": ["GIVE IT UP, GOLEM!"],
  "flee.chase": ["OUT OF THE WAY!", "GET CLEAR!", "IT'S COMING THIS WAY!"],
  shout: ["STOP THAT GOLEM!", "HALT IN THE NAME OF WESTWAKE!", "TO ME! THE GOLEM!"],
  join: ["WAIT FOR ME!", "I'M COMING!"],
  rally: ["THAT'S THE WATCH CALLING!", "HOLD ON, I'M COMING!"],
  lost: ["WHERE DID IT GO?", "IT CAN'T BE FAR."],
  spotted: ["THERE IT IS!", "I SEE IT!"],
  gaveup: ["WE'VE LOST IT.", "IT'S GIVEN US THE SLIP."],
  muster: ["WITH ME. OVER THERE!"],
  covered: ["WE'RE ALREADY ON IT."],
  pursuit: ["WHERE ARE THEY OFF TO?", "SOMEBODY'S IN TROUBLE."],
  panic: ["WHAT'S GOT INTO THEM?", "WHAT ARE THEY RUNNING FROM?"],
  /** The watch's answer to news of something they saw for themselves. */
  seen: ["I SAW. I'VE WARNED IT."],
  /** Sounds: wondering, going to look, finding nothing, finding the golem, telling the watch and its answer. */
  listen: ["WHAT WAS THAT?", "DID YOU HEAR THAT?"],
  investigate: ["WHAT'S GOING ON OVER THERE?", "I'D BETTER TAKE A LOOK."],
  search: ["NOTHING NOW. HM.", "COULD HAVE SWORN..."],
  question: ["WAS THAT YOU MAKING THAT NOISE?"],
  "report.noise": ["THERE'S TROUBLE OVER THAT WAY!"],
  heard: ["I'LL GO AND SEE."],
  /** One of the watch passing the word to another on the way. */
  alarm: ["THE GOLEM'S MAKING TROUBLE! WITH ME!"],
};

/**
 * How many of the watch a report sends to the spot, by what was reported (anything else: one). A death: REACT.grave.
 * Only those not standing a gate can be taken along, so a company rarely has more than four to spare.
 */
export const RESPONSE: Partial<Record<Stimulus, number>> = { struck: 3, assault: 3, chase: 2 };

/** Zones whose trees and stone belong to the people there. Harvesting anywhere else offends nobody. */
export const OWNED_ZONES: string[] = [ZONE.westwake];

export const REACT = {
  /** px from where the fists land within which someone is hit by the slam (its radius and a body's half width). */
  struck: 24,
  /** px from where the fists land within which a slam is "among people" (somebody stands that close). */
  crowd: 48,
  /** px from where the fists land past which a slam is not worth a look. */
  notice: 144,
  /** Seconds a stop to look, to ask, or to warn lasts. */
  stare: 2.6, confront: 3, warn: 3, question: 3,
  /**
   * Hearing, as shares of how far a sound carries to someone. Within `close` they go to look at once. Further off they
   * wonder what it was; once they have heard it `persist` times, those within `walk` go themselves and those beyond it
   * tell the watch (or go anyway, if there is nobody to tell).
   */
  close: 0.5, walk: 0.75, persist: 3,
  /** Share of a sound's reach left when a wall or house stands between. */
  muffle: 0.55,
  /** Seconds: sounds closer together than `noiseGap` count once; the count is forgotten after `noiseMemory` of quiet. */
  noiseGap: 0.8, noiseMemory: 12,
  /** Seconds spent turned to a sound: before setting off for a close one, or just wondering about a far one. */
  startle: 0.8, listen: 3,
  /** Pace over walking pace on the way to a noise. */
  inquire: 1.3,
  /** Near enough to where it came from (px), the longest walk there (s), and how long they look about (s). */
  arrive: 28, investigateMax: 20, search: 4,
  /** Going to a noise, the golem seen this close (px) is taken to be the cause. */
  found: 80,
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
  /** A report of a death: how many go. How far off (px) another guard can be and still be taken along. */
  grave: 4, muster: 480,
  /** Guards whose lead is this close (px) to a reported spot count as already seeing to it. */
  covered: 96,
  /** Told of a noise, a guard checks this many places nearby as well, this far out (px). */
  sweeps: 2, sweep: 40,
  /** One of the watch on the way to the golem: how near another must be to hear (px), and the chance they are told. */
  hearing: 56, spread: 0.65,
  /** Seconds between looks around while there is something going on. */
  look: 0.25,
  /** A guard giving chase this close to the golem (px) makes it a chase to whoever sees the golem. */
  chase: 160,
  /** A sentry leaves a gate to join a chase only if it comes this close (px). */
  sentry: 96,
  /** Seconds between a chasing guard's shouts, and before someone who has just got clear will bolt again. */
  shout: 6, bolt: 5,
  /** People this close together (px) speak as one: once one has said a thing, the rest leave it unsaid this long (s). */
  chorus: 160, hush: 8,
};
