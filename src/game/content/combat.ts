// Health and the placeholder fight with the watch (sim/combat.ts, sim/folk.ts). Deliberately rudimentary: only the
// golem has health, only the watch attacks, and only after a slam lands near them. To be expanded on.
export const GOLEM_MAX_HP = 100;

export const GUARD_FIGHT = {
  /** px from where the slam lands within which a member of the watch takes it as an attack. */
  alert: 48,
  /** px between feet at which a guard stops and thrusts. */
  reach: 18,
  /** A golem this far off (or in another area) is let go. */
  leash: 160,
  damage: 10,
  /** Seconds: from the start of a thrust to the blow, the whole thrust, the wait before the next, and the first wait. */
  windup: 0.4, swing: 0.75, cooldown: 0.8, react: 0.5,
  /** Walking pace multiplier while closing in. */
  chase: 1.8,
};
