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
 * else needs the golem in sight. `chase`, `dread`, `suspect` and `rush` are raised by looking around, not by a deed
 * (sim/awareness.ts), and `asked` by one of the watch with a question (sim/asking.ts).
 */
export type Stimulus =
  | "struck"       // the slam hit me
  | "assault"      // the slam hit somebody else
  | "chase"        // the watch is after the golem, here, in view
  | "harvest"      // cutting or breaking what the town owns (OWNED_ZONES)
  | "property"     // breaking something else that is somebody's: a labour golem, a bench, a street lamp
  | "livestock"    // hitting a flock that has an owner
  | "disturbance"  // a slam among people, hitting nobody
  | "dread"        // the golem coming close to someone who knows what it can do (sim/memory.ts)
  | "slam"         // a slam with nobody close to it
  | "asked"        // one of the watch wants to know which way it went
  | "suspect"      // the watch: a golem they have warned or hunted, in view and doing nothing wrong
  | "rush"         // the golem sprinting past, close by
  | "noise";       // breaking or fighting heard but not seen

/**
 * `severity`: a reaction under way gives way only to something worse. `fallback`: the row a profile without one of
 * its own answers with.
 */
export const STIMULI: Record<Stimulus, { severity: number; fallback?: Stimulus }> = {
  struck: { severity: 5 },
  assault: { severity: 4, fallback: "disturbance" },
  chase: { severity: 3.5 },
  livestock: { severity: 3.2, fallback: "property" },
  property: { severity: 3.1, fallback: "harvest" },
  harvest: { severity: 3 },
  disturbance: { severity: 2, fallback: "slam" },
  dread: { severity: 1.5 },
  slam: { severity: 1 },
  asked: { severity: 0.5 },
  suspect: { severity: 0.4 },
  rush: { severity: 0.3 },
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
  | "flee"     // run from the golem (out of the door, if they are in a room). With nowhere to run: "cower"
  | "cower"    // cornered: down on the floor, hands up
  | "recover"  // got clear: turn round, look back, get their breath (and run again if it is still coming)
  | "hide"     // run to a door, bolt it behind them, and stay in until it has gone quiet
  | "report"   // run to a member of the watch and tell them (out into the street to find one, if they are in a room)
  | "attack"   // the watch: turn on the golem
  | "shadow"   // the watch: keep it in view, from a few paces off
  | "answer"   // wait for one of the watch who is coming over, and tell them what they saw
  | "listen"      // stop and turn towards a sound
  | "investigate" // walk to where it came from
  | "search"      // look about once there
  | "question";   // found the golem there: so that was it

/** One way it can go. No steps: they take no notice. */
export interface Outcome { weight: number; steps: ReactionStep[] }

/** What is said at a step: `step.stimulus` first, else `step`. At most LINE_MAX characters (content/talk.ts). */
export type ReactionLines = Partial<Record<
  | ReactionStep | `${ReactionStep}.${Stimulus}` | "alarm" | "seen" | "heard"
  /** The watch giving chase: the hue and cry, joining one, running to a call or a scream, losing the golem. */
  | "shout" | "join" | "rally" | "cry" | "lost"
  /** ...finding it again, giving it up, letting it go past the bounds of the town, knowing it on sight later on. */
  | "spotted" | "gaveup" | "beyond" | "again"
  /** Doors: going in after it, coming out after it, looking behind one on a search, nothing there, keeping the way out. */
  | "indoors" | "outdoors" | "room" | "clear" | "hold"
  /** Knocking at a house where somebody is in. */
  | "knock"
  /** Asking somebody (in the street, in a room), setting off on what they said, and no luck. */
  | "ask" | "ask.room" | "onit" | "noluck"
  /** What they are told: it is right there, it went through a door, back out, a way, a spot; nothing new; nothing; none of your business. */
  | "tell.here" | "tell.door" | "tell.out" | "tell.way" | "tell.spot" | "tell.stale" | "tell.none" | "tell.room" | "tell.wont"
  /** Told of the golem: taking others along, or finding it already seen to. */
  | "muster" | "covered"
  /** Onlookers who cannot see the golem: a guard tearing past, somebody running in fright (and the watch's answer). */
  | "pursuit" | "panic"
  /** Somebody in a room calling the watch in off the street; the golem coming up to someone who wants nothing to do with it. */
  | "callwatch" | "refuse"
  /** A keeper with the golem on the wrong side of the counter. */
  | "trespass",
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
  /**
   * How ready they are to tell the watch what they saw, 0 to 1: when asked, and calling it out unasked. Whoever the
   * golem has frightened badly tells them everything.
   */
  helpful?: number;
}

const o = (weight: number, ...steps: ReactionStep[]): Outcome => ({ weight, steps });

/** The rules of engagement: the same for the watch and the guard golems. */
const WATCH_RULES: ReactionProfile["on"] = {
  struck: [o(1, "attack")],
  assault: [o(1, "attack")],
  chase: [o(1, "attack")],
  harvest: [o(1, "warn")],
  property: [o(1, "warn")],
  livestock: [o(1, "warn")],
  disturbance: [o(1, "warn")],
  slam: [o(1, "stare")],
  suspect: [o(1, "shadow")],
  rush: [o(4, "stare"), o(6)],
};

export const REACTION_PROFILES: Record<string, ReactionProfile> = {
  /** Residents, and anyone without a nature of their own. */
  villager: {
    sight: { range: 156, fov: 130, near: 22 },
    hearing: 1,
    danger: 56,
    helpful: 0.75,
    on: {
      chase: [o(4, "flee", "recover"), o(1.5, "flee", "hide"), o(1.5, "flee", "report"), o(3, "stare")],
      slam: [o(7, "stare"), o(3)],
      struck: [o(3, "flee", "hide"), o(2.5, "flee", "recover"), o(3.5, "flee", "report"), o(1, "report")],
      assault: [o(3, "report"), o(3, "flee", "report"), o(2.5, "flee", "hide"), o(1.5, "flee", "recover")],
      harvest: [o(4, "confront"), o(2.5, "confront", "report"), o(1.5, "report"), o(2)],
      dread: [o(5, "flee", "recover"), o(3, "flee", "hide"), o(2, "confront")],
      rush: [o(4, "stare"), o(6)],
    },
  },
  /** Hard to frighten: more likely to stand and say something, or go straight to the watch. */
  labourer: {
    sight: { range: 144, fov: 120, near: 22 },
    hearing: 0.9,
    danger: 36,
    helpful: 0.85,
    on: {
      chase: [o(5, "confront"), o(3, "stare"), o(2, "flee", "recover")],
      slam: [o(5, "stare"), o(5)],
      struck: [o(4, "confront", "report"), o(3, "report"), o(2, "flee", "report"), o(1, "flee", "recover")],
      assault: [o(4, "confront", "report"), o(4, "report"), o(2, "flee", "report")],
      harvest: [o(5, "confront"), o(2, "confront", "report"), o(1, "report"), o(2)],
      dread: [o(5, "confront"), o(3, "stare"), o(2, "flee", "recover")],
      rush: [o(4, "confront"), o(6)],
    },
    lines: {
      "confront.harvest": ["OI. THAT'S TOWN TIMBER.", "WHO TOLD IT TO BREAK THAT?"], "confront.struck": ["WATCH IT, YOU GREAT LUMP!"],
      "confront.assault": ["OI! PICK ON SOMEONE YOUR OWN SIZE!", "LEAVE THEM ALONE!"],
      "confront.property": ["THAT'S THE YARD'S GOLEM, THAT!", "OI! THAT COST MORE THAN I DO!"],
      "confront.chase": ["GET IT, LADS!", "THAT'S IT, RUN IT DOWN!"], "confront.dread": ["I SAW WHAT YOU DID.", "TRY IT WITH ME. GO ON."],
      "confront.rush": ["OI! MIND WHERE YOU'RE GOING!"],
      "tell.way": ["WENT {WAY}. BIG THING. CAN'T MISS IT.", "{WAY}. GO ON, YOU'LL CATCH IT."],
    },
  },
  /** Young and quick: stares at anything, bolts when it comes close. */
  apprentice: {
    sight: { range: 168, fov: 150, near: 22 },
    hearing: 1.1,
    danger: 64,
    helpful: 0.55,
    on: {
      chase: [o(4, "flee", "recover"), o(1, "flee", "hide"), o(3, "stare"), o(2, "flee", "report")],
      slam: [o(9, "stare"), o(1)],
      struck: [o(5, "flee", "hide"), o(1.5, "flee", "recover"), o(3.5, "flee", "report")],
      assault: [o(5, "flee", "report"), o(3, "flee", "hide"), o(2, "report")],
      harvest: [o(5, "confront"), o(2, "confront", "report"), o(3)],
      dread: [o(6, "flee", "hide"), o(4, "flee", "recover")],
      rush: [o(8, "stare"), o(2)],
    },
    lines: {
      stare: ["WHOA...", "DID YOU SEE THAT?"], "stare.chase": ["THEY'LL NEVER CATCH IT!", "LOOK AT THEM GO!"], "stare.rush": ["LOOK AT IT RUN!", "DO THAT AGAIN!"],
      "confront.harvest": ["IS IT ALLOWED TO DO THAT?"], flee: ["MASTER! HELP!", "I DIDN'T DO ANYTHING!"], cower: ["I'M ONLY AN APPRENTICE!"],
      "tell.way": ["THAT WAY, SIR! {WAY}!", "{WAY}! IT WAS SO FAST!"], "tell.wont": ["ER... NO. NOTHING. HONEST."],
    },
  },
  /** Has seen worse. */
  adventurer: {
    sight: { range: 174, fov: 140, near: 28 },
    hearing: 1.1,
    danger: 28,
    helpful: 0.4,
    on: {
      chase: [o(7, "stare"), o(2, "confront"), o(1)],
      slam: [o(3, "stare"), o(7)],
      struck: [o(5, "confront"), o(3, "confront", "report"), o(2, "flee", "recover")],
      assault: [o(5, "confront"), o(3, "confront", "report"), o(2, "report")],
      harvest: [o(3, "confront"), o(1, "report"), o(6)],
      dread: [o(6, "confront"), o(4)],
      rush: [o(2, "stare"), o(8)],
    },
    lines: {
      stare: ["SHOWING OFF, IS IT?"], "stare.chase": ["TEN COPPERS ON THE GOLEM."], "stare.rush": ["SOMEBODY'S LATE."],
      "confront.chase": ["RUN, STONE ONE, IF YOU CAN."], "confront.struck": ["TRY THAT AGAIN. GO ON."], "confront.harvest": ["THE WATCH WON'T LIKE THAT."],
      "confront.assault": ["THAT'S ENOUGH, BIG ONE.", "THEY'D NO CHANCE AGAINST THAT."], "confront.dread": ["THERE'S COIN ON YOUR HEAD SOON, I'D BET."],
      "tell.way": ["{WAY}. YOU'RE WELCOME."], "tell.wont": ["WHAT'S IT WORTH TO YOU?", "GUILD RATES FOR THAT SORT OF THING."],
    },
  },
  /** Slow, short-sighted, and would rather tell someone. */
  elder: {
    sight: { range: 114, fov: 110, near: 18 },
    hearing: 0.7,
    danger: 64,
    helpful: 0.9,
    on: {
      chase: [o(4, "flee", "recover"), o(2, "flee", "hide"), o(2, "flee", "report"), o(2, "stare")],
      slam: [o(6, "stare"), o(4)],
      struck: [o(3, "flee", "hide"), o(5, "flee", "report"), o(2, "report")],
      assault: [o(4, "flee", "hide"), o(4, "report"), o(2, "flee", "report")],
      harvest: [o(4, "confront"), o(4, "confront", "report"), o(1, "report"), o(1)],
      dread: [o(6, "flee", "hide"), o(4, "flee", "recover")],
      rush: [o(6, "confront"), o(4)],
    },
    lines: {
      stare: ["WHAT WAS THAT RACKET?"], "confront.harvest": ["THAT TREE IS OLDER THAN I AM!"], flee: ["OH! OH, MY BONES!"],
      "confront.rush": ["SLOW DOWN! SOME OF US ARE OLD!"], cower: ["HAVE PITY! I'M AN OLD SOUL!"],
      "tell.way": ["MY EYES ARE BAD. {WAY}, I THINK.", "{WAY}. IN MY DAY WE'D HAVE HAD IT."],
    },
  },
  /** The hunters and foragers: the woods are anyone's, and there is no watch out there. */
  woodsfolk: {
    sight: { range: 180, fov: 130, near: 24 },
    hearing: 1.3,
    danger: 56,
    helpful: 0.6,
    on: {
      chase: [o(7, "flee", "recover"), o(3, "stare")],
      slam: [o(6, "stare"), o(4)],
      struck: [o(7, "flee", "recover"), o(3, "confront", "flee")],
      assault: [o(6, "flee", "recover"), o(4, "confront")],
      dread: [o(6, "flee", "recover"), o(4, "confront")],
      rush: [o(5, "stare"), o(5)],
    },
    lines: {
      stare: ["IT'LL SCARE OFF THE GAME."], "stare.rush": ["THERE GOES EVERY DEER FOR A MILE."], "confront.struck": ["BACK OFF, STONE ONE!"],
      "confront.dread": ["KEEP TO YOUR SIDE OF THE WOOD."], recover: ["THE WOODS WERE QUIETER BEFORE."],
    },
  },
  /** The town watch: a warning first; hostile if it goes on, or if anyone is hit. */
  watch: {
    sight: { range: 192, fov: 150, near: 28 },
    hearing: 1.2,
    authority: true,
    on: WATCH_RULES,
    lines: {
      stare: ["HM. WHAT'S IT DOING?"], "stare.rush": ["SLOW DOWN THERE!", "NO RUNNING IN THE STREETS."],
      "warn.harvest": ["STOP! THAT BELONGS TO WESTWAKE.", "LEAVE THAT BE, GOLEM. LAST WARNING."],
      "warn.property": ["HANDS OFF! THAT'S TOWN PROPERTY.", "YOU BREAK IT, YOU ANSWER FOR IT."],
      "warn.livestock": ["LEAVE THE FLOCK ALONE!"],
      "warn.disturbance": ["STOP THAT! THERE ARE PEOPLE HERE.", "ENOUGH! PUT THOSE FISTS DOWN."],
      attack: ["THAT'S IT! YOU WERE WARNED!", "HALT, GOLEM!"],
      "attack.struck": ["HALT, GOLEM!"],
      "attack.assault": ["HALT! LEAVE THEM BE!"],
      "attack.chase": ["CUT IT OFF!", "I'M WITH YOU!"],
      recover: ["KEEP YOUR EYES OPEN.", "HUFF... IT'S QUICK, FOR A ROCK.", "IT'LL SHOW ITSELF."],
    },
  },
  /** Guard golems: the watch's rules, with keener eyes and ears, and a construct's few words. */
  guard_golem: {
    sight: { range: 264, fov: 170, near: 40 },
    hearing: 1.6,
    authority: true,
    on: WATCH_RULES,
    lines: {
      stare: ["OBSERVING."], "stare.rush": ["EXCESSIVE SPEED NOTED."], confront: ["CEASE."],
      "warn.harvest": ["CEASE. TOWN PROPERTY."], "warn.property": ["CEASE. TOWN PROPERTY."], "warn.livestock": ["CEASE. LIVESTOCK IS PROTECTED."],
      "warn.disturbance": ["CEASE. CITIZENS PRESENT."],
      attack: ["THREAT CONFIRMED."], "attack.chase": ["ASSISTING."],
      shout: ["HALT."], join: ["ASSISTING."], rally: ["RESPONDING."], cry: ["CITIZEN IN DISTRESS. RESPONDING."], lost: ["TARGET LOST."],
      spotted: ["TARGET FOUND."], again: ["KNOWN OFFENDER. HALT."], gaveup: ["RESUMING DUTY."], beyond: ["TARGET HAS LEFT THE BOUNDS."],
      indoors: ["TARGET INDOORS. ENTERING."], outdoors: ["TARGET HAS EXITED."], room: ["INSPECTING PREMISES."], clear: ["PREMISES CLEAR."], knock: ["CITIZEN. OPEN THIS DOOR."], hold: ["EXIT SECURED."],
      ask: ["CITIZEN. STATE THE GOLEM'S HEADING."], "ask.room": ["CITIZEN. IS THERE A GOLEM HERE?"], onit: ["ACKNOWLEDGED. PURSUING."], noluck: ["NOTED. REMAIN ALERT."],
      muster: ["RESPONDING."], covered: ["ALREADY RESPONDING."],
      pursuit: ["PURSUIT DETECTED."], panic: ["DISTRESS DETECTED."],
      listen: ["SOUND DETECTED."], investigate: ["INVESTIGATING."], search: ["NO THREAT FOUND."], question: ["SOURCE OF NOISE: ONE GOLEM."],
      heard: ["ACKNOWLEDGED."], seen: ["ACKNOWLEDGED. WARNING GIVEN."], alarm: ["THREAT. ASSIST."],
      shadow: ["MONITORING.", "YOU ARE BEING OBSERVED."], recover: ["TRAIL LOST. RECALIBRATING."], refuse: ["YOU ARE UNDER OBSERVATION."],
    },
  },
  /** Behind a counter: they have their say, and stay put (sim/shops.ts). */
  keeper: {
    sight: { range: 150, fov: 150, near: 28 },
    hearing: 1,
    helpful: 0.95,
    on: {
      struck: [o(1, "confront")],
      assault: [o(1, "confront")],
      disturbance: [o(1, "confront")],
      slam: [o(6, "stare"), o(4, "confront")],
      dread: [o(1, "confront")],
      rush: [o(6, "confront"), o(4)],
    },
    lines: {
      "confront.struck": ["OUT! OUT OF MY SHOP!"],
      "confront.assault": ["NOT IN MY SHOP, YOU DON'T!"],
      "confront.disturbance": ["MIND THE STOCK!"],
      "confront.slam": ["MIND THE FLOORBOARDS!"],
      "confront.dread": ["IT'S GOT A NERVE, COMING BACK HERE.", "I WANT THAT THING OUT."],
      "confront.rush": ["NO RUNNING IN THE SHOP!"],
      refuse: ["OUT. GET THAT THING OUT OF HERE.", "SOMEBODY FETCH THE WATCH."],
    },
  },
};

/** The lines that one says for all of those nearby (the rest are meant for somebody in particular). */
export const CHORUS = new Set([
  "alarm", "shout", "join", "rally", "cry", "lost", "spotted", "again", "gaveup", "beyond", "pursuit", "panic",
  "indoors", "outdoors", "room", "clear", "knock", "onit", "recover", "hide", "callwatch",
  "listen", "investigate", "search", "question", "stare", "confront", "attack", "flee",
]);

/** What anyone says, where their profile has no line of its own. {WAY}: a point of the compass; {PLACE}: a shop's name. */
export const COMMON_LINES: ReactionLines = {
  stare: ["...WHAT IS IT DOING?", "ODD THING.", "IS IT BROKEN?"],
  "stare.rush": ["WHERE'S THE FIRE?", "IT CAN RUN?!"],
  "confront.harvest": ["WHAT IS IT DOING?!", "HEY! WHAT'S IT DOING TO THAT?"],
  "confront.property": ["THAT ISN'T YOURS!", "HEY! SOMEBODY OWNS THAT!"],
  "confront.livestock": ["GET AWAY FROM THOSE SHEEP!", "THOSE ARE OUR EWES, YOU BRUTE!"],
  "confront.rush": ["WATCH WHERE YOU'RE GOING!"],
  "confront.dread": ["YOU KEEP AWAY FROM ME.", "WE ALL KNOW WHAT YOU DID."],
  confront: ["WHAT IS IT DOING?!"],
  flee: ["AAH! GET AWAY!", "IT'S GONE MAD!", "HELP!"],
  "flee.dread": ["NOT YOU AGAIN!", "IT'S BACK! IT'S BACK!", "STAY AWAY FROM ME!"],
  "flee.assault": ["IT HIT THEM! RUN!", "SOMEBODY FETCH THE WATCH!"],
  cower: ["PLEASE! DON'T!", "TAKE WHAT YOU LIKE! JUST GO!"],
  recover: ["IS IT GONE?", "THAT WAS TOO CLOSE.", "MY HEART..."],
  "recover.chase": ["DID YOU SEE THE SIZE OF IT?", "I'M STAYING WELL CLEAR."],
  hide: ["BOLT THE DOORS!", "INSIDE! GET INSIDE!"],
  "report.struck": ["THE GOLEM'S ATTACKING PEOPLE!", "THAT GOLEM NEARLY CRUSHED ME!"],
  "report.assault": ["THE GOLEM'S HURTING PEOPLE!", "IT HIT SOMEONE! COME QUICK!"],
  "report.harvest": ["THE GOLEM'S TEARING UP THE TOWN!", "THAT GOLEM'S HELPING ITSELF!"],
  "report.property": ["THE GOLEM'S BREAKING THINGS!"],
  "report.livestock": ["THE GOLEM'S AT THE SHEEP!"],
  report: ["IT'S THE GOLEM! COME QUICK!"],
  "report.chase": ["THE WATCH IS AFTER THE GOLEM!"],
  "stare.chase": ["THEY'RE AFTER THE GOLEM!", "WHAT HAS IT DONE?"],
  "confront.chase": ["GIVE IT UP, GOLEM!"],
  "flee.chase": ["OUT OF THE WAY!", "GET CLEAR!", "IT'S COMING THIS WAY!"],
  shout: ["STOP THAT GOLEM!", "HALT IN THE NAME OF WESTWAKE!", "TO ME! THE GOLEM!"],
  join: ["WAIT FOR ME!", "I'M COMING!"],
  rally: ["THAT'S THE WATCH CALLING!", "HOLD ON, I'M COMING!"],
  cry: ["SOMEBODY'S HURT! MOVE!", "THAT WAS A SCREAM!"],
  lost: ["WHERE DID IT GO?", "IT CAN'T BE FAR."],
  spotted: ["THERE IT IS!", "I SEE IT!"],
  again: ["YOU AGAIN! STOP RIGHT THERE!", "THAT'S THE ONE! GET IT!"],
  gaveup: ["WE'VE LOST IT.", "IT'S GIVEN US THE SLIP."],
  beyond: ["IT'S OUT OF TOWN. LET IT RUN.", "THE WOODS CAN HAVE IT."],
  indoors: ["IT WENT IN THERE!", "INSIDE! AFTER IT!"],
  outdoors: ["IT'S OUT THE DOOR!", "BACK OUTSIDE! QUICK!"],
  room: ["TRY THE DOORS!", "I'LL CHECK INSIDE."],
  clear: ["NOT IN HERE.", "NOTHING. BACK OUT."],
  knock: ["OPEN UP! TOWN WATCH!", "WATCH! ANYBODY IN?"],
  hold: ["I'LL WATCH THE DOOR!", "GO ON IN. I'VE GOT THE DOOR."],
  ask: ["YOU! WHICH WAY DID IT GO?", "DID A GOLEM COME PAST HERE?", "THE GOLEM! WHERE DID IT GO?"],
  "ask.room": ["DID A GOLEM COME IN HERE?", "SEEN A GOLEM, KEEPER?"],
  onit: ["THIS WAY!", "AFTER IT!", "COME ON!"],
  noluck: ["KEEP YOUR EYES OPEN.", "SHOUT IF YOU SEE IT.", "GET INDOORS."],
  "tell.here": ["THERE! RIGHT THERE!", "IT'S THERE! LOOK!"],
  "tell.door": ["IT WENT INTO {PLACE}!", "IN THERE! {PLACE}!"],
  "tell.out": ["IT RAN BACK OUT!", "OUT THE DOOR, JUST NOW!"],
  "tell.way": ["THAT WAY! IT WENT {WAY}!", "IT RAN {WAY}!", "{WAY}! HURRY!"],
  "tell.spot": ["IT WAS RIGHT THERE!", "OVER THERE, A MOMENT AGO!"],
  "tell.stale": ["IT CAME BY. THAT'S ALL I SAW.", "I LOST SIGHT OF IT TOO."],
  "tell.none": ["HAVEN'T SEEN IT.", "NO GOLEM'S COME BY HERE.", "SORRY. I SAW NOTHING."],
  "tell.room": ["NO GOLEMS IN HERE.", "ONLY CUSTOMERS IN HERE."],
  "tell.wont": ["LEAVE ME OUT OF IT.", "DIDN'T SEE A THING."],
  muster: ["WITH ME. OVER THERE!"],
  covered: ["WE'RE ALREADY ON IT."],
  pursuit: ["WHERE ARE THEY OFF TO?", "SOMEBODY'S IN TROUBLE."],
  panic: ["WHAT'S GOT INTO THEM?", "WHAT ARE THEY RUNNING FROM?"],
  callwatch: ["WATCH! WATCH! IN HERE!", "HELP! SOMEBODY! THE GOLEM!"],
  refuse: ["GET AWAY FROM ME!", "DON'T LET IT NEAR ME!", "HELP! IT'S COME FOR ME!"],
  shadow: ["I'VE GOT MY EYE ON YOU.", "MOVE ALONG, GOLEM.", "NO MORE TROUBLE, NOW."],
  trespass: ["OTHER SIDE OF THE COUNTER, YOU!", "OUT FROM BEHIND THERE!"],
  /** The watch's answer to news of something they saw for themselves. */
  seen: ["I SAW. I'VE WARNED IT."],
  /** Sounds: wondering, going to look, finding nothing, finding the golem, telling the watch and its answer. */
  listen: ["WHAT WAS THAT?", "DID YOU HEAR THAT?"],
  investigate: ["WHAT'S GOING ON OVER THERE?", "I'D BETTER TAKE A LOOK."],
  search: ["NOTHING NOW. HM.", "COULD HAVE SWORN..."],
  question: ["SO THAT'S WHAT WAS MAKING THE NOISE."],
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
/** Zones whose furniture, lamps, benches and golems are somebody's: every settlement. */
export const SETTLED_ZONES: string[] = [ZONE.westwake, "bracken", "dale", "marshend"];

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
  /** Fleeing ends this far from the golem (px), or after this long (s). In a room they make for the door for up to `outMax`. */
  fleeFar: 90, fleeMax: 4, outMax: 8,
  /** Got clear: seconds spent looking back. With the golem this close again (px) they run again, this many times at most. */
  recover: 2.4, tooClose: 60, again: 3,
  /** Cornered: seconds on the floor, and the longest of it while the golem stands within `cowerNear` px. */
  cower: 2.5, cowerNear: 56, cowerMax: 9,
  /** Hiding: how far off a door may be (px), how long they run for it (s), and how long they stay behind it (s, least and most). */
  hideWithin: 460, hideMax: 16, hide: [40, 95] as [number, number],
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
  /** Seconds between looks around. */
  look: 0.25,
  /** A guard giving chase this close to the golem (px) makes it a chase to whoever sees the golem. */
  chase: 160,
  /** A sentry leaves a gate to join a chase only if it comes this close (px). */
  sentry: 96,
  /** Seconds between a chasing guard's shouts, and before someone who has just got clear will bolt again. */
  shout: 6, bolt: 5,
  /** People this close together (px) speak as one: once one has said a thing, the rest leave it unsaid this long (s). */
  chorus: 160, hush: 8,
  /**
   * Having hunted it, the watch know it on sight: for `wanted` seconds after losing it (`wantedGrave` if somebody died)
   * they are after it again the moment they see it within `knows` px, and pass the word to any of the watch within
   * `gossip` px. For `wary` seconds beyond that they only keep an eye on it.
   */
  wanted: 150, wantedGrave: 480, knows: 144, wary: 150, gossip: 72,
  /** Keeping an eye on it: how near it has to be to start (px), how far off they stay, for how long, and how often (s). */
  shadowFrom: 120, shadowAt: 64, shadow: 11, shadowEvery: 36,
  /** What somebody holds against the golem (0: nothing. sim/memory.ts), by how they came by it: how bad, and for how long (s). */
  grudge: { struck: [3, 300], grave: [3, 300], assault: [2, 220], chase: [1, 90], told: [1, 110] } as Record<"struck" | "grave" | "assault" | "chase" | "told", [number, number]>,
  /** How near the golem has to come (px) to frighten someone, by how much they hold against it. */
  dread: [0, 0, 64, 104],
  /** The golem sprinting past this close (px) turns heads. */
  rush: 44,
  /** What a cry inside a room comes to in the street outside its door (share of its reach). */
  outside: 0.9,
};

/** The watch asking people where the golem went, and people calling it out (sim/asking.ts). Distances in px, times in seconds. */
export const ASK = {
  /** How far out of their way they go to ask someone; how near they come; and across a counter. */
  range: 124, reach: 22, counter: 48,
  /** Someone who sees them coming this near stops and waits, for this long at most; and the longest they take to get there. */
  hail: 72, wait: 7, approach: 5,
  /** Waiting for the answer, taking it in, and how long the one who gave it stands pointing. */
  listen: 0.9, digest: 0.7, point: 1.9,
  /** How long what someone saw is worth telling, and how long before anyone asks the same person again. */
  memory: 45, again: 22,
  /** How far on along its way they reckon it has got since (px at most). */
  reckon: 120,
  /** Calling out unasked: how near the guard has to be, how fresh the sighting, and how often one person does it. */
  call: 118, callFresh: 7, callEvery: 14,
};
