// Interaction rules (data). For each interactable kind, the first rule whose
// requirement is met decides which task the golem performs. Kinds with
// bespoke branching (runes, whose rule set depends on that rune's own flag)
// pick a rule list in sim/interact.ts; everything else is described here.
import type { ItemId } from "./items";
import { CORE_SLOT, type Effect, type TaskSpec } from "./tasks";
import type { ToolType } from "./tools";
import { FLAGS } from "./flags";
import { DIG_DUR } from "./digging";
import { DECONSTRUCT_DUR } from "./build";

export interface Requirement {
  items?: ItemId[];
  flags?: string[];
  /** Body upgrades of the actor being checked, never another actor's flags. */
  actorFlags?: string[];
  /** Items the actor must be wearing (Actor.gear, any slot), e.g. the basket on its back. */
  worn?: ItemId[];
  /** Tool types the actor must have working (sim/tools.ts): a head fitted to an arm, of any grade. */
  tools?: ToolType[];
  /** Which arm threw the blow being resolved (sim/punch.ts: 0 the stone arm, 1 the iron arm; a slam counts as the iron one). Only meaningful for SLAM_RULES. */
  punchArm?: 0 | 1;
  /** Alternatives: at least one of these must be met as well. */
  any?: Requirement[];
}
export interface Rule { when?: Requirement; task: TaskSpec }

export const RULES: Record<string, Rule[]> = {
  item: [{ task: { kind: "reach", dur: 0.45, effect: { op: "takeLoose" } } }],
  propItem: [{ task: { kind: "reach", dur: 0.45, effect: { op: "takePropItem" } } }],
  /** Something that grows, and can be picked (content/props.ts: `pick`). */
  pick: [{ task: { kind: "reach", dur: 0.45, effect: { op: "pick" } } }],
  container: [{ task: { kind: "reach", dur: 0.6, effect: { op: "openContainer" } } }],
  door: [
    { when: { items: ["key"] }, task: { kind: "reach", dur: 0.9, effect: { op: "unlockTile", consume: "key" } } },
    { task: { kind: "reach", dur: 0.5, effect: { op: "cue", cue: "clank" } } },
  ],
  // Cracked walls only break under the attack (SLAM_RULES below). E pushes (the old shudder) and says so.
  cracked: [
    { when: { actorFlags: [FLAGS.golemArm] }, task: { kind: "push", dur: 0.7, effect: { op: "message", text: "IT WON'T PUSH. A HEAVY BLOW WILL BREAK IT (LEFT CLICK)", cue: "push" } } },
    { task: { kind: "push", dur: 0.7, effect: { op: "message", text: "IT SHIFTS, BUT HOLDS. IT NEEDS A HEAVY BLOW (LEFT CLICK)", cue: "push" } } },
  ],
  center: [
    { when: { items: ["core"] }, task: { kind: "reach", dur: 0.6, effect: { op: "placeCore", consume: "core" } } },
    { task: { kind: "reach", dur: 0.4, effect: { op: "tryRune", cue: "scrape" } } },
  ],
  gap: [
    { when: { items: ["chisel"], flags: [FLAGS.knowSchematic] }, task: { kind: "carve", dur: 3.2, effect: { op: "carveGap" } } },
    { task: { kind: "reach", dur: 0.5, effect: { op: "cue", cue: "scrapeDust" } } },
  ],
  // ---- rune network
  /** An active rune: channel, then travel. The first jump (end of tutorial) is the long cinematic one, and opens with the core going into its socket. */
  rune: [
    { when: { flags: [FLAGS.tutorialDone] }, task: { kind: "channel", dur: 2.2, effect: { op: "travel" } } },
    { task: { kind: "channel", dur: CORE_SLOT.lead + 4.6, lead: CORE_SLOT.lead, effect: { op: "travel" } } },
  ],
  // A rune that will not carry (sim/runes.ts: runeState). Nothing is channelled: the golem reaches, and the rune refuses
  // (`runeDud`: the host plays its sputter, view/runeFx.ts) and the golem is told why.
  /** Dark: its own flag is unset. */
  runeDormant: [{ task: { kind: "reach", dur: 0.5, effect: { op: "message", text: "THE RUNE IS DARK AND SILENT", cue: "runeDud" } } }],
  /**
   * The halls' own circle, dark with its core in: it is short of mana, or its gap is not carved. Only heard (`dud`): it
   * throws no sparks and never flares, for anything rising off it says that it has its mana (view/circleGlow.ts).
   */
  runeStarved: [{ task: { kind: "reach", dur: 0.5, effect: { op: "tryRune", cue: "dud" } } }],
  /** Lit, but nothing answers it: the rune it is linked to is dark (the surface rune while the circle below is out of mana). */
  runeSevered: [{ task: { kind: "reach", dur: 0.9, effect: { op: "message", text: "THE RUNE GUTTERS OUT. NOTHING ANSWERS ON THE OTHER SIDE", cue: "runeDud" } } }],
  // ---- surface
  // Trees, rocks and logs have no row: they aren't interactables. The golem harvests them with the attack (SLAM_RULES' note below).
  examine: [{ task: { kind: "reach", dur: 0.4, effect: { op: "examine" } } }],
  /** The cot in the cell: lie down on it, and let the sentence go by (sim/justice.ts). */
  cot: [{ task: { kind: "reach", dur: 0.5, effect: { op: "serveTime" } } }],
  /** The guild's board: read what is pinned to it, and take a job down (sim/guild.ts). */
  questboard: [{ task: { kind: "reach", dur: 0.35, effect: { op: "readBoard" } } }],
  // ---- digging (content/digging.ts): the row is picked by the material of the layer reached. A stroke is the
  // harvesting blow driven into the ground; without the tool the golem only learns what it would take.
  digDirt: [
    { when: { tools: ["shovel"] }, task: { kind: "punch", dur: DIG_DUR, effect: { op: "dig" } } },
    { task: { kind: "reach", dur: 0.5, effect: { op: "message", text: "THE GROUND SOUNDS HOLLOW HERE. DIGGING IT OUT NEEDS A SHOVEL HEAD ON YOUR ARM", cue: "dud" } } },
  ],
  digStone: [
    { when: { tools: ["pickaxe"] }, task: { kind: "punch", dur: DIG_DUR, effect: { op: "dig" } } },
    { task: { kind: "reach", dur: 0.5, effect: { op: "message", text: "FALLEN STONE UNDER THE EARTH. A SHOVEL WILL NOT MOVE IT. IT NEEDS A PICKAXE HEAD ON YOUR ARM", cue: "dud" } } },
  ],
  // ---- work stations (props with a `station`, e.g. the crafting bench)
  station: [{ task: { kind: "reach", dur: 0.35, effect: { op: "useStation" } } }],
  /** A mana charger: fill the core out of it, or put energy by in it (sim/charger.ts). */
  charger: [{ task: { kind: "reach", dur: 0.35, effect: { op: "openCharger" } } }],
  /** A ladder, or anything else that is climbed from one level of the world to the next (sim/portals.ts: portalBy). */
  climb: [{ task: { kind: "reach", dur: 0.45, effect: { op: "climb" } } }],
  /** A dead body: stoop, and go through what is on it. */
  corpse: [{ task: { kind: "reach", dur: 0.45, effect: { op: "lootBody" } } }],
  storage: [{ task: { kind: "reach", dur: 0.35, effect: { op: "useStorage" } } }],
  /** Anything of use that is broken (content/durability.ts): it says so, and how it is put right. */
  broken: [{ task: { kind: "reach", dur: 0.35, effect: { op: "message", text: "IT IS BROKEN. RIGHT-CLICK IT TO REPAIR IT", cue: "dud" } } }],
  // ---- building: a thing marked in the build menu to be taken apart. (E on a blueprint is as many `construct` tasks as
  // the golem has units for it: sim/interact.ts.)
  dismantle: [{ task: { kind: "dismantle", dur: DECONSTRUCT_DUR, effect: { op: "deconstruct" } } }],
  worker: [{ task: { kind: "reach", dur: 0.3, effect: { op: "manageActor" } } }],
  // ---- NPCs: any actor of kind "npc". The target carries its actor id and NpcDef id;
  // what is said comes from that NPC's dialogue script (content/dialogue.ts).
  npc: [{ task: { kind: "talk", dur: 0.3, effect: { op: "talk" } } }],
  // ---- townsfolk (sim/folk.ts): they stop, turn to the golem and say a line, in the dialogue window; "..." is all it can answer
  folk: [{ task: { kind: "talk", dur: 0.3, effect: { op: "folkTalk" } } }],
  // ---- shopkeepers (sim/shops.ts): the same, across the counter. One with a script of their own has that instead (the guild's clerk). The seam for a shop screen.
  keeper: [{ task: { kind: "talk", dur: 0.3, effect: { op: "keeperTalk" } } }],
};

/** Slotting or removing a power core (C, facing a golem body): a short reach into its chest. sim/power.ts adds the effect. */
export const CORE_TASK: TaskSpec = { kind: "reach", dur: 0.9 };

/** The two-arm ground slam (sim/slam.ts). A task, so the golem stands still for as long as it lasts. */
export const SLAM_TASK: TaskSpec = { kind: "slam", dur: 1.6, effect: { op: "slam" } };

/**
 * What an attack (a punch, or the slam) does to a slammable thing, by kind.
 * When the blow lands (sim/tasks.ts: strike), everything of these kinds in
 * reach of the fists is hit, and for each the first rule whose requirement is
 * met gives the effect applied to it. Kinds without rules, and empty ground,
 * just take the blow: it plays in full and nothing changes. Interacting (E) is
 * separate: RULES above.
 *
 * Harvestable props (content/harvest.ts) are not in this table: every one in
 * reach of the blow is harvested by it (SLAM_WORK: how much more a slam does).
 */
export const SLAM_RULES: Record<string, { when?: Requirement; then: Effect }[]> = {
  cracked: [
    // Only the iron arm breaks it: its punch, or the slam it has a share in.
    { when: { actorFlags: [FLAGS.golemArm], punchArm: 1 }, then: { op: "breakTile" } },
    // The stone arm's punch (with the iron arm fitted) is held without comment: the line would only nag on every hit.
    { when: { actorFlags: [FLAGS.golemArm] }, then: { op: "withstand" } },
    // No iron arm yet: the debris takes the hit and holds, and says why.
    { then: { op: "withstand", text: "IT NEEDS SOMETHING STRONGER TO BREAK." } },
  ],
};
