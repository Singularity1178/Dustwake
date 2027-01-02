// Progression flags. Progression is a set of namespaced string flags on the
// World, not boolean fields on a game object. Naming convention:
//   golem.arm / golem.slot.* are actor upgrades (v10); the legacy flag API
//                 redirects them to the player. golem.eye remains story progress.
//   know.*      — knowledge the golem has acquired
//   tutorial.*  — one-shot tutorial beats
//   rune.*      — teleportation rune sites (rune.<site>.active)
//   npc.<id>.*  — per-NPC runtime state and story progress, namespaced by the
//                 NPC actor's id (npc.guardian.awake, npc.guardian.met, ...).
//                 NPC state never lives under golem.* (that is the player).
//   guild.*     — how the golem stands with the adventurers' guild (sim/guild.ts)
export const FLAGS = {
  golemArm: "golem.arm",
  /** The golem's flickering eye has been repaired (by the Treasury Guardian). Unlocks golem vision (sim/analysis.ts: toggleScan). */
  golemEye: "golem.eye",
  // "golem.basket" (the basket installed on pickup) was retired in save v8: the
  // basket is gear worn in the actor's own back slot (Actor.gear, sim/gear.ts).
  knowSchematic: "know.schematic",
  /** Smelting ore into ingots. Nobody teaches it: the golem reads it off a smelter (content/build.ts: Recipe.teaches). */
  knowSmelt: "know.smelt",
  /** Stonework (the brazier recipe). Nothing teaches it yet; Ctrl+4 grants it. */
  knowMasonry: "know.masonry",
  /** How mana is gathered, led and kept: the mana works can be built and mended (content/build.ts). Nothing teaches it yet; the debug menu's flags grant it. */
  knowMana: "know.mana",
  /**
   * Gear slot unlocks (content/gear.ts: GEAR_SLOT_DEFS[].unlock). A slot with no
   * unlock requirement is always usable; the ones below are locked until their
   * flag is set. Unlocking a slot later is setting its flag, nothing more.
   */
  slotArmLeft: "golem.slot.armL",
  slotRune1: "golem.slot.rune1",
  slotRune2: "golem.slot.rune2",
  slotRune3: "golem.slot.rune3",
  tutorialInsight: "tutorial.insight",
  /** Set when the golem first travels through the rune network (end of tutorial). */
  tutorialDone: "tutorial.done",
  /** The player asked for the tutorial's tips when this game began (ui/tutorial.ts). Cleared when it ends. */
  tutorialOn: "tutorial.on",
  /** Prefix: a tip that is finished with (tutorial.tip.<id>). */
  tutorialTip: "tutorial.tip.",
  /** The adventurers' guild (content/guild.ts: GUILD_FLAGS): signed up; been told what the guild is; been seen to nod. */
  guildMember: "guild.member",
  guildWelcomed: "guild.welcomed",
  guildUnderstood: "guild.understood",
} as const;

/** The note shown once when a knowledge flag is learned (the `learned` event). Unlisted flags show their name. */
export const LEARNED_TEXT: Record<string, string> = {
  [FLAGS.knowMasonry]: "YOU LEARNED THE MASON'S CRAFT",
  [FLAGS.knowSmelt]: "YOU LEARNED TO SMELT ORE.",
  [FLAGS.knowMana]: "YOU LEARNED HOW MANA IS LED AND KEPT.",
};
export const learnedText = (flag: string) => LEARNED_TEXT[flag] ?? `YOU LEARNED ${flag}`;

/** A flag namespaced by an NPC actor's id: npcFlag("npc.guardian", "met") -> "npc.guardian.met". */
export const npcFlag = (actorId: string, key: string) => `${actorId}.${key}`;
/** Runtime state every NPC has: present = awake, absent = dormant. Reversible by design. */
export const NPC_AWAKE = "awake";
/** Set once a body has had a power core in it (slotted, or taken out of one it held): a worker golem's management screen opens from then on, core or not. */
export const CORE_SEATED = "coreSeated";
