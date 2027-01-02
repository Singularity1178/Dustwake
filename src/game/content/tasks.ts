// Work vocabulary. A Task is a timed piece of work an actor performs; when it
// reaches its fire point it applies one Effect to the world. Tasks and effects
// are plain data (no closures) so in-progress work can be saved, queued and
// performed by any actor — today only the golem, later NPCs and animals.
import type { ArrestAnswer } from "./justice";
import type { FactId } from "./reputation";
import type { GearSlot, ItemId } from "./items";
import { CLEAN } from "./mess";

export type TaskKind = "reach" | "push" | "attach" | "smash" | "carve" | "punch" | "channel" | "materialise" | "talk" | "dismantle" | "construct" | "repair" | "clean" | "slam" | "craft" | "scan";

/** Fraction of a slam where the blow lands: the effect fires here, and the art's impact frame (golemSlam.ts) is pinned to it. */
export const SLAM_HIT = 0.5;

/**
 * How far a slam's blow reaches, px, measured from where the fists meet the
 * ground (sim/tasks.ts: strikePoint), not from the golem's centre. Sized to the
 * dust ring the impact throws up (view/reactions.ts, case "slam"), so the blow
 * reaches as far as the dust visibly does: not quite two tiles (TS = 16), and
 * over twice as far as a punch.
 */
export const SLAM_RADIUS = 28;

/**
 * The shape of a body's passage through a rune, as fractions of the task that covers each half. Leaving (`channel`),
 * it only brightens until `charge`, then comes apart over the next `spread`. Arriving (`materialise`), nothing of it
 * stands until `land`, then it builds over `build`. The sim holds the body still for both; the look of it is
 * view/runeTransit.ts.
 */
export const RUNE_PASSAGE = { charge: 0.16, spread: 0.45, land: 0.34, build: 0.42 } as const;
/**
 * The first jump opens with the aether core going into the socket, the black hole at the middle of the halls' circle,
 * to power it; only then does the body start to come apart. Times are seconds into that channel (sim/ritual.ts:
 * stepCoreSlot moves the golem and seats the core; the view draws the core from the same clock).
 */
export const CORE_SLOT = {
  /** The golem stands at least this far (px) from the middle to watch, stepping back to it by `back` if it is nearer. */
  standR: 30, back: 0.55,
  /** The floating core rises from `lift`, drives down into the socket from `drop`, and is home at `seat`. */
  lift: 0.7, drop: 1.2, seat: 1.65,
  /** The golem steps up onto the middle of the circle between these. */
  walk: 2.15, arrive: 2.95,
  /** The body begins to come apart: the length of the opening. */
  lead: 3.15,
} as const;
/** How long a rune takes to give a body back (sim/runes.ts). */
export const MATERIALISE_DUR = 1.2;
/**
 * The progress of a re-forming that takes a body up where a departure broken off at progress `k` left it: as much of
 * it stands at once as was still standing.
 */
export function reformFrom(k: number): number {
  const P = RUNE_PASSAGE, standing = 1 - Math.max(0, Math.min(1, (k - P.charge) / P.spread));
  return P.land + P.build * standing;
}

/** When a task's effect fires, as a function of its duration. */
export const TASK_KINDS: Record<TaskKind, { fire: (dur: number) => number }> = {
  reach: { fire: (d) => d * 0.55 },
  push: { fire: (d) => d * 0.55 },
  attach: { fire: () => 0.9 },
  /** The old one-arm overhead smash. No rule starts it any more (the slam breaks walls); kept so saved work in progress still plays out. */
  smash: { fire: () => 0.62 },
  /** The heavy attack: a two-arm ground slam (sim/slam.ts). Both fists land at SLAM_HIT of its duration. */
  slam: { fire: (d) => d * SLAM_HIT },
  carve: { fire: (d) => d - 0.2 },
  /** Harvesting with fists: the blow lands just past half way. */
  punch: { fire: (d) => d * 0.5 },
  /** Rune travel: the jump happens at the very end of the channel. */
  channel: { fire: (d) => d },
  /** Being given back by a rune: nothing happens but the time it takes; the body can do nothing else meanwhile. */
  materialise: { fire: (d) => d },
  /** Addressing an NPC: the dialogue opens once the golem has turned to it. */
  talk: { fire: (d) => d },
  /** Taking a prop apart: it comes loose near the end. */
  dismantle: { fire: (d) => d * 0.85 },
  /** Putting one unit of material into a blueprint. A builder does one of these after another (sim/construct.ts). */
  construct: { fire: (d) => d * 0.6 },
  /** One stroke of putting right what is damaged, one after another in the same way (sim/durability.ts). */
  repair: { fire: (d) => d * 0.6 },
  /** One stroke of cleaning the floor, one after another again (sim/mess.ts). */
  clean: { fire: (d) => d * CLEAN.fire },
  /** Working at a bench: the product is made near the end. */
  craft: { fire: (d) => d * 0.85 },
  scan: { fire: (d) => d * 0.85 },
};

/** Presentation-only cues an effect can request (sound/particles). */
export type Cue = "clank" | "scrape" | "scrapeDust" | "push" | "dud" | /** a rune refused to carry: its sputter, at the rune */ "runeDud";

export type Effect =
  | { op: "cue"; cue: Cue }
  | { op: "message"; text: string; cue?: Cue }
  | { op: "examine" }
  /** `n`: no more than that many of the stack (default: all that fits). */
  | { op: "takeLoose"; n?: number }
  | { op: "takePropItem" }
  /** Pick the prop target.propId (content/props.ts: `pick`): it goes, and what it gives is carried. With no room for any of it, it is left growing. */
  | { op: "pick" }
  | { op: "openContainer" }
  | { op: "grantItem"; item: ItemId }
  | { op: "equip"; item: ItemId }
  | { op: "unlockTile"; consume?: ItemId }
  | { op: "breakTile" }
  /**
   * A slam lands: emits `slam` at the strike point (between the fists), then
   * applies the SLAM_RULES outcome to everything slammable within SLAM_RADIUS of
   * it, and harvests every harvestable prop (tree, rock, log) in that radius.
   * Targets are found when the blow lands, so nothing needs re-validating.
   */
  | { op: "slam" }
  /** A blow the target withstands (cracked debris without the iron arm): the world doesn't change; emits `withstood`. */
  | { op: "withstand"; text?: string }
  | { op: "placeCore"; consume: ItemId }
  | { op: "carveGap" }
  /** E on the halls' circle while it is dark: the golem finds out what it is short of (the `runeTried` event). */
  | { op: "tryRune"; cue: Cue }
  /** Drop n units from an inventory slot onto the ground in front of the actor. */
  | { op: "drop"; slot: number; n: number }
  /** Put on the gear in inventory slot `slot` (the basket onto the back, a rune into a rune slot, or into `into` if given); what was worn there swaps into the pack. */
  | { op: "wear"; slot: number; into?: GearSlot }
  /** Take off the gear worn in `gear`, into the pack. Refused (nothing changes) unless everything still fits. */
  | { op: "takeOff"; gear: GearSlot }
  /** Make crafting recipe `recipe` (content/crafting.ts) at the station target.propId: re-validates, consumes the inputs, gives the output. */
  | { op: "craft"; recipe: string }
  /** Travel through the rune at target.propId to its linked rune. */
  | { op: "travel"; destination?: string }
  | { op: "analyze" }
  | { op: "useStorage" }
  /** Go through the dead body target.corpseId (sim/corpses.ts): presentation opens its screen. */
  | { op: "lootBody" }
  | { op: "manageActor" }
  /**
   * Slot a power core into the body at target.actorId (`item`), or take its core
   * out (`item: null`). One seam for both ways: the C key and the worker
   * management screen both start it. Re-validates when it fires (sim/power.ts).
   */
  | { op: "slotCore"; item: ItemId | null }
  | { op: "deposit"; item: ItemId; n: number }
  /** Take up to n of an item out of the storage prop target.propId, into the pack. */
  | { op: "withdraw"; item: ItemId; n: number }
  /** One blow against a harvestable prop (target.propId): a worker's job. The golem harvests with the slam instead, which needs no target. */
  | { op: "harvest" }
  /** One stroke at the dig site target.propId (content/digging.ts): re-validates the tool and the reach, clears work, pays what it dug. */
  | { op: "dig" }
  /** Regrowth hook for harvestables with a `regrow` time (none in v1). */
  | { op: "regrow"; prop: string }
  /** Put one unit of what the blueprint target.propId still needs into it, from the actor's pack; the last one finishes it (sim/construct.ts). */
  | { op: "construct" }
  /** One stroke of repair on the damaged buildable target.propId (sim/durability.ts). It costs nothing. */
  | { op: "repair" }
  /** One stroke of cleaning what lies round the actor: on target.messId first (sim/mess.ts). */
  | { op: "clean" }
  /** Take apart the prop at target.propId, refunding its recipe's full cost (re-validates). */
  | { op: "deconstruct" }
  /** Use the work station at target.propId: presentation opens its UI. */
  | { op: "useStation" }
  /** Step up to the mana charger at target.propId: presentation opens its screen (sim/charger.ts). */
  | { op: "openCharger" }
  /** Go through the portal that is climbed by the target prop. */
  | { op: "climb" }
  /** The actor thinks inner-monologue line `line` (content/monologue.ts), if its rules allow. Conditions see the target. */
  | { op: "think"; line: string }
  // ---- NPCs and dialogue (sim/dialogue.ts). The NPC is named by its actor id.
  /** Talk to the NPC actor at target.actorId: opens its first available dialogue segment, else its idle line. */
  | { op: "talk" }
  /** Talk to a townsperson (sim/folk.ts: folkTalk): the target carries its actor id. */
  | { op: "folkTalk" }
  | { op: "keeperTalk" }
  /** Set an NPC's reversible awake/dormant state (flag npc.<id>.awake). */
  | { op: "npcAwake"; npc: string; awake: boolean }
  /** Mend the golem's eye (golem.eye). Idempotent. */
  | { op: "repairEye" }
  /** An NPC gives the actor an item, at most once (guarded by the `once` flag). Overflow lands on the ground. */
  | { op: "npcGive"; npc: string; item: ItemId; once: string }
  /** A dialogue segment has been played through: set its completion flag. */
  | { op: "segmentDone"; npc: string; segment: string; flag: string }
  /** The actor tells whoever it is speaking to (target.actorId) something about itself (sim/renown.ts: tell). */
  | { op: "tell"; fact: FactId }
  /** The actor's answer to being arrested (sim/justice.ts: answerArrest). */
  | { op: "arrest"; answer: ArrestAnswer }
  /** Lie down on the cell's cot and let the sentence go by (sim/justice.ts: serveTime). */
  | { op: "serveTime" }
  /** Step up to the guild's board: presentation opens it (sim/guild.ts: readBoard). */
  | { op: "readBoard" }
  /** Have the keeper at target.actorId lay out what they sell: presentation opens the counter (sim/trade.ts). */
  | { op: "browseWares" }
  /** Something passes between the actor and the guild's clerk (sim/guild.ts: guildAct). `id`: the listing, or the quest. */
  | { op: "guild"; act: GuildAct; id?: string };

/** What can be done at the guild's counter. */
export type GuildAct = "welcome" | "join" | "show" | "accept" | "handBack" | "turnIn";

/** What a task is aimed at. Plain data so it serialises. */
export interface Target {
  kind: string;
  x: number;
  y: number;
  propId?: string;
  looseId?: string;
  tx?: number;
  ty?: number;
  /** Target actor (NPCs). */
  actorId?: string;
  /** NpcDef id of the target actor (content/npcs.ts). */
  npc?: string;
  /** A dead body (World.corpses). */
  corpseId?: string;
  /** The mess being cleaned (world/messes.ts), and the strokes already spent on it. */
  messId?: string;
  work?: number;
}

/**
 * How far through its passage a `channel` is, 0..1: the share of it after any opening (`lead` seconds in which the body
 * has not begun to come apart).
 */
export function channelProgress(t: { t: number; dur: number; lead?: number }): number {
  const lead = t.lead ?? 0;
  return Math.max(0, Math.min(1, (t.t - lead) / (t.dur - lead)));
}

export interface TaskSpec { kind: TaskKind; dur: number; effect?: Effect; /** A channel's opening, seconds, before the body starts through (CORE_SLOT). */ lead?: number }

export interface Task extends TaskSpec {
  /** Ownership prevents a replaced order from receiving an old task's result. */
  jobId?: number;
  t: number;
  fired: boolean;
  target?: Target;
  /** Where the body stood as a channel's opening began (sim/ritual.ts: stepCoreSlot). */
  from?: { x: number; y: number };
  /** Area the task was started in. A task never fires in a different area (see enterArea / tickTask). */
  area?: string;
  /** `construct`: seconds it has waited for whoever stands where the thing is to go (sim/construct.ts: waitForRoom). */
  held?: number;
}
