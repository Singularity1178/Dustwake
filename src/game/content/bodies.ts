// How much room a body takes up among other bodies, and how hard it is to shift (data). Pure; no DOM, no World.
// sim/bodies.ts is the one place it is used: who the golem walks into, who it can run through, who shoves whom aside.
//
// One rule covers everybody: **a body at a run goes through anybody lighter than itself, and through nobody else.** So
// a maintainer can barge past people (the watch included) and not past another golem, and nothing here says "guard" or
// "player". Whoever learns to run next, or is built heavier, follows the same rule.
//
// Adding to it is adding rows: a kind of body is a BUILDS row, named in BUILD_BY_DEFINITION (by content/actors.ts row) or
// BUILD_BY_ARCHETYPE (by a townsperson's trade: content/folk.ts). Anyone not named is a `person`.

/** Weight classes, lightest first. What a runner goes through is decided by comparing them. */
export const HEFT = { slight: 1, person: 2, golem: 3, massive: 4 } as const;
export type Heft = (typeof HEFT)[keyof typeof HEFT];

export interface Build {
  /** The ground it stands on: half its width and half its depth (px; less deep than wide, the ground being seen at an angle). */
  rx: number; ry: number;
  heft: Heft;
  /** Keeps its place whoever leans on it: everyone else goes round. */
  planted?: boolean;
}

export const BUILDS = {
  person: { rx: 4.5, ry: 3, heft: HEFT.person },
  /** Bones and jelly. */
  slime: { rx: 5, ry: 3, heft: HEFT.slight },
  skeleton: { rx: 4.5, ry: 3, heft: HEFT.slight },
  /** Half the size of anybody, and it shows. */
  goblin: { rx: 4, ry: 2.6, heft: HEFT.slight },
  goblinBoss: { rx: 5, ry: 3, heft: HEFT.person },
  sheep: { rx: 5, ry: 3, heft: HEFT.slight },
  beast: { rx: 5, ry: 3, heft: HEFT.person },
  maintainer: { rx: 5, ry: 2.5, heft: HEFT.golem },
  worker: { rx: 4, ry: 2, heft: HEFT.golem, planted: true },
  hauler: { rx: 5, ry: 3, heft: HEFT.golem, planted: true },
  /** Twice the stone of a maintainer: nothing the golem has moves one. */
  guardGolem: { rx: 7, ry: 4, heft: HEFT.massive },
  guardian: { rx: 12, ry: 5, heft: HEFT.massive, planted: true },
} satisfies Record<string, Build>;
export type BuildId = keyof typeof BUILDS;

export const BUILD_BY_DEFINITION: Record<string, BuildId> = {
  golem: "maintainer", guardian: "guardian", worker_golem: "worker", npc_worker: "worker", labour_golem: "hauler",
  slime: "slime", rock_slime: "slime", skeleton: "skeleton", goblin: "goblin", sheep: "sheep", deer: "beast", wolf: "beast",
};
export const BUILD_BY_ARCHETYPE: Record<string, BuildId> = { guard_golem: "guardGolem", goblin_boss: "goblinBoss" };

export const BODIES_RULES = {
  /** Share of a run's speed left while shouldering through somebody. Slower than the watch give chase, so a crowd still costs something. */
  barge: 0.55,
  /** Quickest two bodies are pushed apart (px/s): a shuffle, not a jump. Somebody run into goes quicker. */
  push: 46, shove: 110,
  /** Walking on into somebody: how long before they step aside if they can (s), and before the golem squeezes past them if they cannot. Nobody hostile gives way. */
  ask: 0.18, squeeze: 0.9,
  /** Two who are in each other's way this long, one of them walking, edge past each other (s): nobody is stuck for good in a doorway. */
  jam: 0.9,
  /** Which way somebody walking is turned by a body in front of them: this much sideways for each part straight back. */
  slip: 0.9,
} as const;
