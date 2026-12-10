// Health and the placeholder fight with the watch (sim/combat.ts, sim/folk.ts). Deliberately rudimentary: only the
// golem has health and only the watch attacks. What turns them hostile is in content/reactions.ts. To be expanded on.
export const GOLEM_MAX_HP = 100;

export const GUARD_FIGHT = {
  /** px between feet at which a guard stops and thrusts. */
  reach: 18,
  /** A golem this far off (or in another area) is let go. */
  leash: 160,
  /** Seconds a guard who was told of the golem keeps coming for it while still further off than the leash. */
  pursuit: 60,
  damage: 10,
  /** Seconds: from the start of a thrust to the blow, the whole thrust, the wait before the next, and the first wait. */
  windup: 0.4, swing: 0.75, cooldown: 0.8, react: 0.5,
  /** Walking pace multiplier while closing in. */
  chase: 1.8,
};
