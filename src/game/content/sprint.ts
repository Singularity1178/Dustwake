// The golem's sprint (data). Pure; no DOM, no World. sim/step.ts runs it, golem.ts draws it.

const amp = 6, stance = 0.35;

export const SPRINT = {
  /**
   * Ground speed, px/s, before runes and power effects. The town watch chases at 68 (content/combat.ts:
   * GUARD_FIGHT.chase): the golem is ever so slightly faster. The same with or without the iron arm, and with no limp.
   */
  speed: 70,
  /** Energy spent per second of sprinting. */
  cost: 0.1,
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
