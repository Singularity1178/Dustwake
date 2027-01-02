// Health, attacks and damage types (data). Pure; no DOM, no World. sim/combat.ts does the arithmetic and the dying,
// sim/strike.ts says who a slam reaches, sim/folk.ts runs the watch's fight. What turns the watch hostile is in
// content/reactions.ts.
//
// Adding to it is adding rows:
//   - a kind of damage: a DamageType (anything with no entry for it takes it as "normal").
//   - an attack: an ATTACKS row.
//   - a body that is tougher, or takes some kind of damage differently: a BODIES row, named in BODY_BY_DEFINITION
//     (or BODY_BY_ARCHETYPE for a townsperson's trade).

export type DamageType = "blunt" | "piercing";

/** How well a kind of damage works on a body, and what it multiplies the damage by. */
export const EFFECTIVENESS = {
  effective2x: 4,
  effective: 2,
  normal: 1,
  resistant: 0.5,
  resistant2x: 0.25,
  immune: 0,
} as const;
export type Effectiveness = keyof typeof EFFECTIVENESS;

export interface AttackDef { damage: number; type: DamageType }

export const ATTACKS = {
  /** The maintainer's stone fist. It is built for work, not for fighting. */
  golemPunch: { damage: 8, type: "blunt" },
  /** The punch thrown by the iron arm: heavier than the stone arm's. */
  golemIronPunch: { damage: 12, type: "blunt" },
  /** Both fists brought down on the ground together (sim/slam.ts), to everyone in reach of them. */
  golemSlam: { damage: 24, type: "blunt" },
  guardSpear: { damage: 20, type: "piercing" },
  guardRunningThrust: { damage: 32, type: "piercing" },
  /** A guard golem's fists. Slow to come, and heavy when they do. */
  golemGuardFists: { damage: 30, type: "blunt" },
  golemGuardPunch: { damage: 18, type: "blunt" },
  /** Wolves bite deer (sim/wildlife.ts); nothing else. */
  wolfBite: { damage: 8, type: "piercing" },
  /** A skeleton's bare bony hands, thrown at its quarry with its whole weight (sim/skeletons.ts). It carries no weapon. */
  skeletonStrike: { damage: 10, type: "blunt" },
  /** A goblin's club, with nails in it for show: against stone it is only a stick (sim/goblins.ts). */
  goblinClub: { damage: 5, type: "blunt" },
  /** The boss's: half a fence post. */
  goblinGreatClub: { damage: 11, type: "blunt" },
  goblinStone: { damage: 3, type: "blunt" },
} satisfies Record<string, AttackDef>;

/** What of a golem says how it is striking: the punch in the air (sim/punch.ts), or the slam it is at work on (sim/slam.ts). */
interface Striker { punch?: { arm: 0 | 1 }; task?: { kind: string } | null }
/** Is it bringing both arms down, rather than punching? */
export const slamming = (a: Striker): boolean => a.task?.kind === "slam";
/** The blow a golem is landing: the slam, or its current punch (the iron arm, arm 1, hits harder than the stone arm). */
export const golemBlow = (a: Striker): AttackDef => (slamming(a) ? ATTACKS.golemSlam : a.punch?.arm === 1 ? ATTACKS.golemIronPunch : ATTACKS.golemPunch);
/** How many punches' worth of work a slam does on each thing it harvests or breaks up. */
export const SLAM_WORK = 3;

/**
 * How fast the golem's attack plays, against the original pace (1). Every time below is divided by it, so the fist
 * still lands on the beat of the animation. Walking and everything else keep their own pace.
 */
export const ATTACK_SPEED = 0.4;
const slow = (s: number) => Math.round((s / ATTACK_SPEED) * 1000) / 1000;

/**
 * The golem's punch (sim/punch.ts). Times in seconds (at ATTACK_SPEED), distances in px.
 */
export const PUNCH = {
  /** One arm's share of the chain. With both arms a punch every beat; with one, every second beat. */
  beat: slow(0.3),
  /** How long the arm is out and back, and when in that the fist arrives and the blow is applied. */
  swing: slow(0.3), hit: slow(0.09),
  /** After it is ready again, how long the second arm still follows on before the chain starts over. */
  chain: slow(0.45),
  /** The arms coming up to guard when a punch opens from rest, and coming down again once the chain has run out. */
  raise: slow(0.09), lower: slow(0.2),
  /** How far along the aim the fist lands (less up and down: the ground is seen at an angle) and the blow's radius there. */
  reachX: 14, reachY: 12, radius: 12,
  /** A person is hit within the radius plus this (their half width). */
  body: 4,
};

export interface BodyDef {
  /** Full health, least and most: each actor has their own, from the world seed. */
  hp: [number, number];
  /** Damage types this body does not take normally. */
  affinity?: Partial<Record<DamageType, Effectiveness>>;
  /** Nothing is left lying when it dies: it comes apart (slime, dry bone), or its own kind of remains are drawn by whoever steps it (animals: sim/wildlife.ts). Absent: it leaves a body (sim/corpses.ts). */
  noBody?: true;
}

export const GOLEM_MAX_HP = 100;

// A stone punch does 8: a citizen falls to 4 or 5 of them, one of the watch to 12 to 15. A slam does three times that.
export const BODIES = {
  maintainer: { hp: [GOLEM_MAX_HP, GOLEM_MAX_HP], affinity: { piercing: "resistant2x" } },
  citizen: { hp: [25, 40] },
  watch: { hp: [89, 120] },
  guardGolem: { hp: [220, 260], affinity: { piercing: "resistant2x" } },
  workerGolem: { hp: [96, 96], affinity: { piercing: "resistant2x" } },
  labourGolem: { hp: [80, 96], affinity: { piercing: "resistant2x" } },
  // The story needs the Treasury Guardian (its core, the golem's eye), so no blow of the golem's can touch it.
  guardian: { hp: [300, 300], affinity: { blunt: "immune", piercing: "resistant2x" } },
  slime: { hp: [16, 16], noBody: true },
  deer: { hp: [20, 24], noBody: true },
  sheep: { hp: [18, 20], noBody: true },
  wolf: { hp: [32, 32], noBody: true },
  // Small and quick, not tough: two or three punches, or a slam that catches several.
  goblin: { hp: [15, 23] },
  goblinBoss: { hp: [58, 72] },
  // Dry bone shatters under a hammering blow (two or three punches, or one slam) and slips past a point.
  skeleton: { hp: [24, 40], affinity: { blunt: "effective", piercing: "resistant" }, noBody: true },
} satisfies Record<string, BodyDef>;
export type BodyId = keyof typeof BODIES;

/** The body of each actor definition (content/actors.ts). Anything not named is a citizen. */
export const BODY_BY_DEFINITION: Record<string, BodyId> = {
  golem: "maintainer",
  guardian: "guardian",
  worker_golem: "workerGolem",
  labour_golem: "labourGolem",
  slime: "slime",
  rock_slime: "slime",
  deer: "deer",
  sheep: "sheep",
  wolf: "wolf",
  skeleton: "skeleton",
  goblin: "goblin",
};
/** Townsfolk whose trade (content/folk.ts: ARCHETYPES) gives them another body than a citizen's. A soldier of the Throne is as hard to put down as one of the watch. */
export const BODY_BY_ARCHETYPE: Record<string, BodyId> = { watch: "watch", soldier: "watch", guard_golem: "guardGolem", goblin_boss: "goblinBoss" };

export const GUARD_FIGHT = {
  /** px between feet at which a guard stops and thrusts. */
  reach: 18,
  /** Seconds: from the start of a thrust to the blow, the whole thrust, the wait before the next, and the first wait. */
  windup: 0.4, swing: 0.75, cooldown: 0.8, react: 0.5,
  chase: 68, attack: ATTACKS.guardSpear,
  advance: { speed: 68, reach: 23, width: 8, windup: 0.25, swing: 0.55, cooldown: 0.9, attack: ATTACKS.guardRunningThrust },
};

/** How a guard golem fights, in the watch's terms (GUARD_FIGHT): a long wind-up, a heavy blow, a long recovery. */
export const GOLEM_GUARD_FIGHT = {
  reach: 20, windup: 0.75, swing: 1.25, cooldown: 1.3, react: 0.7,
  chase: 24, attack: ATTACKS.golemGuardFists,
  advance: { speed: 46, reach: 21, width: 10, windup: 0.4, swing: 0.8, cooldown: 1.1, attack: ATTACKS.golemGuardPunch },
};
/** How each trade that fights does it. Anyone not named fights as the watch does: a spear. */
export const fightOf = (archetype: string) => archetype === "guard_golem" ? GOLEM_GUARD_FIGHT : GUARD_FIGHT;

/** A guard after a golem they cannot see (sim/pursuit.ts). Distances in px, times in seconds. */
export const PURSUIT = {
  /** Out of sight this long, their eyes no longer follow it: they must catch it in view again. */
  grip: 0.8,
  /** Out of sight less than this, they are still visibly giving chase (others join, people get clear). */
  hot: 7,
  /**
   * How fast they go with it out of sight. Nobody stops dead: they keep to a full run for `run` seconds after the last
   * word of it (their own eyes, a comrade's shout, somebody's answer), then ease to a jog over `ease` more. `jog` is a
   * share of the way from a walk to a run. A search starts at a jog and settles to `plod` times a walk over `tire`
   * seconds. `brake`: how quickly any of them slows (px/s each second).
   */
  run: 9, ease: 6, jog: 0.55, plod: 1.4, tire: 20, brake: 60,
  /** For this long after it slips out of sight they take it to be still going the way it was, round the corner and on. */
  carry: 1.1,
  /** Out of sight this long, they start to glance down each side as they run, turning the head this often. */
  eyes: 1.2, glance: 0.65,
  /** A look both ways where they lost it, or on coming out of a door, before deciding what next. */
  glimpse: 0.6,
  /** Doors: how many a search looks behind, how near they must be; how many go in before the next one stays to hold the way out, and for how long. */
  doors: 2, doorsWithin: 176, inside: 2, holdMax: 40,
  /** Houses with somebody up and at home: how many a search knocks at, how near they must be, and how long they wait at the door. */
  knocks: 2, knockWithin: 150, knock: 1.3,
  /**
   * How hard they try goes by how bad the thing was: index 1 trespass on what is the town's (or a warning ignored),
   * 2 somebody hurt, 3 somebody dead. They follow it `leash` px beyond the edge of their own town and no further,
   * search for `patience` seconds, and, with everything looked at and time to spare, widen the search `waves` times.
   */
  leash: [0, 420, 560, 960],
  patience: [0, 38, 55, 80],
  waves: [0, 0, 1, 2],
  /** "Out of sight" for one who has only been told of it. */
  cold: 1e6,
  /** A comrade's shout changes where they are heading only if it puts the golem this far from their lead. */
  stale: 16,
  /** Longest run to a lead, and on past it the way the golem was going. */
  goMax: 45, followMax: 10,
  /** How far on from where it was last seen they guess it went. */
  ahead: 96,
  /** Searching: seconds looking about at each spot, and longest walk to one. */
  look: 2, placeMax: 10,
  /** Leads this close belong to the same search, which is centred this far on the way the golem was going. */
  share: 160, lean: 48,
  /** Spots laid per guard searching (within these limits), this far apart, on at most this many rings. */
  spotsEach: 4, spotsMin: 7, spotsMax: 40, spacing: 80, rings: 6,
};
