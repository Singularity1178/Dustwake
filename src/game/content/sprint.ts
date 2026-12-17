// The golem's sprint (data). Pure; no DOM, no World. sim/step.ts runs it, golem.ts draws it.

const amp = 6, stance = 0.28, cadence = 0.55, geared = (2 * amp) / stance;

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
   * How fast the legs run against the ground that passes: 0.55 is 45% slower. The stride keeps its reach and stance
   * (the golem scurried when the legs were geared 1:1 to the ground); a planted foot now sweeps back at this fraction
   * of the ground's speed, slipping forward by the rest.
   */
  cadence,
  /**
   * Ground covered by one full cycle (two footfalls), px: the ground-geared length (`2 * amp / stance`, at which a
   * planted foot would stay put) stretched by `cadence`, so the leg cycle plays 45% slower for the same ground speed.
   */
  cycle: geared / cadence,
};
