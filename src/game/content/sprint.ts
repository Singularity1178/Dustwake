// The golem's sprint (data). Pure; no DOM, no World. sim/step.ts runs it, golem.ts draws it.

const amp = 6, stance = 0.28;

export const SPRINT = {
  /**
   * Ground speed, px/s, before runes and power effects. Noticeably faster than walking (~45-56 px/s) and the town
   * watch's chase (68 px/s, content/combat.ts: GUARD_FIGHT.chase), so it can break away from guards. Same with or
   * without the iron arm, and with no limp.
   */
  speed: 110,
  /** Energy spent per second of sprinting. */
  cost: 1,
  /**
   * Energy needed to break into a sprint. Once running it lasts until the store is empty; without this margin the
   * passive trickle would start and stop it every few ticks.
   */
  minStart: 0.5,
  /** How far a foot reaches ahead of and behind the hip, px. */
  amp,
  /** The part of a full cycle each foot spends planted. Under a half: between footfalls both are off the ground. */
  stance,
  /**
   * Ground covered by one full cycle (two footfalls), px. While a foot is planted it sweeps from +amp to -amp under
   * the body, so this is the one length at which it stays put on the ground.
   */
  cycle: (2 * amp) / stance,
};
