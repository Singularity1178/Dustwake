// Cutscene scripts (data). A cutscene is a fade-in plus an ordered list of
// beats. Each beat starts `wait` seconds after the one before it, so inserting
// or retiming a beat shifts everything after it and nothing before. A beat can
// fire presentation cues (sound/particles, interpreted by the cutscene's
// screen), make the golem think a line (content/monologue.ts, through the
// sim's `think` command), and change the golem's body tracks, which hold until
// a later beat changes them. The last beat carries `control`: that is the
// exact moment the player is handed control. ui/cutscene.ts is the runner;
// screens/intro.ts plays the opening; screens/crossing.ts plays the first
// crossing to the surface (CROSSING, below). Both can be skipped with Esc.

/** The golem's chest core: dark, booting (a flicker that steadies over `over`), lit, or running diagnostics. */
export type CoreMode = "off" | "boot" | "on" | "diagnose";
/** The golem's eye: dark, flickering, lit. */
export type EyeMode = "off" | "flicker" | "on";
/** The golem's body: slumped dormant, rising (over `over`), standing. */
export type BodyMode = "slumped" | "rise" | "up";

export interface CutsceneTracks { core: CoreMode; eye: EyeMode; body: BodyMode }

export interface CutsceneBeat {
  /** Seconds after the previous beat (the first beat: after the cutscene starts). */
  wait: number;
  /** Short name, for reading the script and the tests. */
  label: string;
  /** Presentation cues fired as the beat starts (the screen's cue table). */
  cues?: string[];
  /** Inner-monologue line the golem thinks as the beat starts. */
  think?: string;
  core?: CoreMode;
  eye?: EyeMode;
  body?: BodyMode;
  /** Seconds a ramping mode set by this beat ("boot", "rise") takes. */
  over?: number;
  /** The cutscene ends and the player has control. Only on the last beat. */
  control?: true;
}

/** An ordered beat list: all the timeline maths (ui/cutscene.ts) needs. */
export interface BeatScript { beats: CutsceneBeat[] }

export interface Cutscene extends BeatScript {
  /** Fade from black over this many seconds (from t = 0). */
  fadeIn: number;
  /** Track values before the first beat changes them. */
  start: CutsceneTracks;
}

/**
 * The opening. The first part is the original awakening, unchanged in timing
 * (sparks at 0.8, the core boots 1.2 -> 2.6, the eye flickers on 2.9 -> 3.5, the
 * golem rises 3.6 -> 5.0, the thud at 4.2). Then it runs diagnostics with its
 * core flickering, reports, and is handed control at 11.9 s (`controlAt(INTRO)`).
 */
export const INTRO: Cutscene = {
  fadeIn: 1.5,
  start: { core: "off", eye: "off", body: "slumped" },
  beats: [
    { wait: 0.8, label: "spark", cues: ["sparks"] },
    { wait: 0.4, label: "boot", cues: ["boot"], core: "boot", over: 1.4 },
    { wait: 0.4, label: "spark again", cues: ["sparksSmall"] },
    { wait: 1.0, label: "core lit", core: "on" },
    { wait: 0.3, label: "eye flickers", eye: "flicker" },
    { wait: 0.6, label: "eye lit", eye: "on" },
    { wait: 0.1, label: "rise", body: "rise", over: 1.4 },
    { wait: 0.6, label: "foot down", cues: ["thud"] },
    // awake (the rise ends at 5.0): diagnostics
    { wait: 0.8, label: "assessing", think: "intro.assessing", core: "diagnose" },
    { wait: 2.4, label: "diagnostics done", cues: ["diagDone"], core: "on" },
    { wait: 0.35, label: "damage", think: "intro.damage" },
    { wait: 1.1, label: "arm", think: "intro.arm", cues: ["armSparks"] },
    { wait: 1.25, label: "directive", think: "intro.directive", cues: ["hollow"] },
    // the directive line finishes typing at about 11.3; one held beat of nothing, then control
    { wait: 1.8, label: "control", control: true },
  ],
};

/**
 * The ground the golem tries on the surface before it finds somewhere a rune can be drawn (screens/crossing.ts),
 * in the order it tries them. Each is a real place in the ruins (tiles of that site, content/places.ts), picked for
 * what stands there: the failure on screen is worked out from the props and growth actually in the circle
 * (runeReveal.ts: obstaclesAt). All of them are far from Westwake, and from the hunters' camp.
 */
export interface CrossingSite {
  /** The beat the view arrives on, and the beat the drawing fails on. */
  arrive: string; fail: string;
  tile: { x: number; y: number };
  /** How far the pen gets (drawing progress 0..1) before it fails. */
  reach: number;
}
export const CROSSING_SITES: readonly CrossingSite[] = [
  { arrive: "surface", fail: "overgrown", tile: { x: 31, y: 26 }, reach: 0.78 }, // long grass
  { arrive: "stony ground", fail: "stone", tile: { x: 35, y: 51 }, reach: 0.58 }, // boulders and outcrops
  { arrive: "the wood", fail: "timber", tile: { x: 64, y: 22 }, reach: 0.48 }, // standing trees
];

/** The timings inside the surface acts, seconds. Beat times (CROSSING) set when each starts. */
export const STAGE = {
  /** The pattern drops onto a site this long after the view arrives, then the pen starts. */
  enter: 0.3,
  /** A failed drawing gutters this long, then comes apart and is gathered up over `scatter`. */
  gutter: 0.5, scatter: 0.45,
  /** The view flies on to the next site over the last `pan` seconds before its beat; the last leg is slower. */
  pan: 0.75, lastPan: 0.85,
  /** On clear ground the pen has everything round the middle written this long before the ground is declared good. */
  hold: 0.15,
  /** The clear ground is sounded out (a ring of light across it) over this long. */
  probe: 0.9,
  /** The finished circle surges to full power over the end of the inscription. */
  pulse: 0.7,
  /** The beam coming into the new rune dies away over this long once the golem has formed. */
  settle: 1.0,
  /** How wide the view pulls to watch the whole rune drawn (1 = the plain view). */
  wide: 1.5,
} as const;

export interface CrossingScript extends BeatScript {
  /** The white of the jump clears over this many seconds as the cutscene begins. */
  whiteOut: number;
  /** First light: the calendar clock runs on to morning over this many seconds. */
  lapse: number;
  /** The chapter card takes a key (any: go on, R: wake again) this long after it appears. */
  promptAfter: number;
}

/**
 * The crossing: the first jump through the rune network (screens/crossing.ts). It follows the golem coming apart
 * into the circle (the rune's own effect, view/runeTransit.ts), and it is the story of why that jump is not a hop:
 * the rune it is bound for has eroded to nothing.
 *
 *   link        between runes. The golem's pattern runs out to the destination, which crumbles as it arrives; twice
 *               it finds nothing to take hold of. It will have to make an anchor of its own.
 *   search      the surface, from the ground: the nearest places are tried, a rune half drawn on each and broken by
 *               what grows or stands there (CROSSING_SITES).
 *   inscribe    clear ground. The pen starts as it did everywhere else, and this time nothing stops it: everything
 *               round the middle is written. Only then is the ground declared good (the ring that sounds it out), and
 *               the middle, the base a traveller stands on, is made last.
 *   arrival     the new rune gives the golem back: motes rise from the carvings and build its body.
 *   first light it looks about; what it has on record is not what is there. The night ends while it stands there.
 *               A chapter card (the run so far) closes it, and waits a while for a key.
 *
 * The labels "surface" .. "control" named in screens/crossing.ts and view/crossingStage.ts are the act marks; the
 * waits are free to retime.
 */
export const CROSSING: CrossingScript = {
  whiteOut: 0.8,
  lapse: 6,
  promptAfter: 1.6,
  beats: [
    // ---- link (a card)
    { wait: 0.5, label: "link", think: "cross.transit", cues: ["link"] },
    { wait: 1.4, label: "strike", cues: ["strike"] },
    { wait: 0.25, label: "anchor lost", think: "cross.anchor" },
    { wait: 1.05, label: "strike again", cues: ["strike"] },
    { wait: 1.0, label: "search", think: "cross.search", cues: ["gather"] },
    // ---- search (the world; the host stages it from these marks)
    { wait: 1.3, label: "surface", cues: ["attempt"] },
    { wait: 1.6, label: "overgrown", think: "cross.grass", cues: ["fault"] },
    { wait: 1.4, label: "stony ground", cues: ["attempt"] },
    { wait: 1.35, label: "stone", think: "cross.stone", cues: ["fault"] },
    { wait: 1.5, label: "the wood", cues: ["attempt"] },
    { wait: 1.25, label: "timber", think: "cross.timber", cues: ["fault"] },
    // ---- inscribe
    { wait: 1.9, label: "open ground", cues: ["attempt"] },
    { wait: 2.6, label: "clear ground", think: "cross.clear", cues: ["probe"] },
    { wait: 1.0, label: "inscribe", think: "cross.rewrite", cues: ["inscribe"] },
    // ---- arrival
    { wait: 2.3, label: "summon", cues: ["summon"] },
    { wait: 2.7, label: "formed", cues: ["formed"] },
    { wait: 0.7, label: "arrived", think: "cross.arrived" },
    { wait: 1.5, label: "look left", cues: ["faceLeft"] },
    { wait: 0.7, label: "look right", cues: ["faceRight"] },
    { wait: 0.8, label: "observed", think: "cross.observed", cues: ["faceDown"] },
    // ---- first light
    { wait: 2.4, label: "first light", cues: ["dawn"] },
    { wait: 1.8, label: "light", think: "cross.light", cues: ["faceRight"] },
    { wait: 3.4, label: "chapter", cues: ["chapter"] },
    // the card holds for a key; left alone, the golem is handed over anyway
    { wait: 10, label: "control", control: true },
  ],
};
