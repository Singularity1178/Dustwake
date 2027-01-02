// Inner monologue (data). The player golem "thinks" short lines: not dialogue
// (no box, no portrait, the game never pauses) and not a note/toast (those are
// the game talking to the player; a thought is the golem talking to itself).
//
// A line fires in one of three ways, all decided by the sim (sim/monologue.ts):
//   - `on`: an event trigger. When the player's sim event of that type is
//     emitted and its fields equal `match`, the line is considered.
//   - the `think` Effect op ({op: "think", line}): from interaction rules,
//     scheduled effects or dialogue beats, like any other effect.
//   - the `think` command: scripts and cutscenes fire a line by id.
// Whichever way, it then has to pass `once` / `cooldown`, `when` (a Requirement
// on the thinker) and `if` (named conditions, THOUGHT_CONDITIONS in
// sim/monologue.ts). Presentation (ui/monologue.ts) decides how it looks; the
// `tone` and `pace` fields are only hints to it.
//
// Text uses the bitmap font's glyphs (uppercase, no ellipsis character: write
// "..."). A line that ends in "..." is drawn as an ongoing process (its dots
// cycle while it is the newest line). Tests lint every row.
import type { Requirement } from "./interactions";
import type { SimEvent } from "../world/world";

/** How a line is coloured: status (cold, the default), warn (damage, faults), void (an absence; dim and slow). */
export type ThoughtTone = "status" | "warn" | "void";

/** Fire when the thinker's sim event of type `event` is emitted and each `match` field equals the event's. */
export interface ThoughtTrigger {
  event: SimEvent["t"];
  match?: Record<string, string | number | boolean>;
}

export interface ThoughtLine {
  text: string;
  /** Event triggers. Omit for lines that only scripts, cutscenes or `think` effects fire. */
  on?: ThoughtTrigger | ThoughtTrigger[];
  /** Requirement on the thinker (flags, items, actorFlags, worn). */
  when?: Requirement;
  /** Named conditions (sim/monologue.ts: THOUGHT_CONDITIONS), all of which must hold. */
  if?: string[];
  /** Thought at most once per world (saved). Default true; set false for lines that may recur. */
  once?: boolean;
  /** For recurring lines: sim seconds before this line may fire again (saved). */
  cooldown?: number;
  tone?: ThoughtTone;
  /** Typing speed multiplier (presentation hint; 1 = normal, below 1 = slower). */
  pace?: number;
}

export const THOUGHTS: Record<string, ThoughtLine> = {
  // ---- the opening (content/cutscenes.ts fires these by id)
  "intro.assessing": { text: "ASSESSING..." },
  "intro.damage": { text: "MILD DAMAGE DETECTED.", tone: "warn" },
  "intro.arm": { text: "MISSING LEFT ARM.", tone: "warn" },
  "intro.directive": { text: "PRIME DIRECTIVE: NONE.", tone: "void", pace: 0.7 },

  // ---- play
  /** Golem vision (Z): a buildable's pattern was learned. Each analysis emits one `analyzed` per plan, hence the cooldown. */
  "vision.analyzed": { text: "OBJECT ANALYZED.", on: { event: "analyzed" }, once: false, cooldown: 1 },
  /** Golem vision asked for before the Treasury Guardian has mended the eye. */
  "vision.damaged": { text: "OPTICS DAMAGED. ANALYSIS OFFLINE.", tone: "warn", on: { event: "scanRefused" }, once: false, cooldown: 2 },

  // ---- power. Only `dormantTouched` (E on a worker that has never had a core) diagnoses a body with no core:
  // `subjectNoPower` holds for the unpowered guardian too, and E on it is talk, so a broader trigger would say
  // this about the guardian. Once a core has been slotted in, the body's screen opens even with the core out
  // again, and the golem no longer says it.
  /** E on the dormant worker golem (or any worker) that has never held a core: its screen stays shut. */
  "golem.dormant": { text: "INTEGRITY INTACT, MISSING POWER SOURCE.", on: { event: "dormantTouched" }, if: ["subjectNoPower"], once: false, cooldown: 2 },
  /**
   * A body holding a core of its family too weak for it (the guardian given the ruby core): when the core goes in,
   * and on every interaction after. `talkedTo` fires on every talk, segment or idle line, unlike `dialogue`.
   */
  "golem.underpowered": {
    text: "INSUFFICIENT POWER SOURCE.", tone: "warn", once: false, cooldown: 2, if: ["subjectWeakPower"],
    on: [{ event: "manageActor" }, { event: "talkedTo" }, { event: "coreSlotted", match: { inserted: true } }],
  },
};

// ---- the halls' circle (sim/ritual.ts). What it is short of, whenever the golem has to do with it and it does not work.
THOUGHTS["rune.noMana"] = { text: "NOT ENOUGH MANA.", tone: "warn", on: { event: "runeTried" }, if: ["runeHasCore", "runeNoMana"], once: false, cooldown: 2 };
THOUGHTS["rune.noCore"] = { text: "MISSING CORE.", tone: "warn", on: { event: "runeTried" }, if: ["runeNoCore", "runeHasMana"], once: false, cooldown: 2 };
THOUGHTS["rune.neither"] = { text: "NOT ENOUGH MANA, MISSING CORE.", tone: "warn", on: { event: "runeTried" }, if: ["runeNoCore", "runeNoMana"], once: false, cooldown: 2 };

// ---- the town. The Treasury Guardian spoke of a village west of the halls; the road ends at a town.
THOUGHTS["town.arrive"] = { text: "ON RECORD: A VILLAGE. OBSERVED: A TOWN.", on: { event: "zoneEntered", match: { zone: "westwake" } } };

export const thoughtTriggers = (l: ThoughtLine): ThoughtTrigger[] => (!l.on ? [] : Array.isArray(l.on) ? l.on : [l.on]);

// ---- the crossing: the first jump through the rune network (content/cutscenes.ts: CROSSING fires these by id).
// The far rune has eroded away; the golem looks for the nearest ground that will take a circle and writes a new one.
THOUGHTS["cross.engage"] = { text: "TRANSLOCATION ENGAGED." };
THOUGHTS["cross.transit"] = { text: "TRANSLOCATING..." };
THOUGHTS["cross.anchor"] = { text: "DESTINATION ANCHOR: ERODED. NO LINK.", tone: "warn" };
THOUGHTS["cross.search"] = { text: "SEEKING NEAREST OPEN GROUND..." };
THOUGHTS["cross.grass"] = { text: "SITE 1: OVERGROWN. REJECTED.", tone: "warn" };
THOUGHTS["cross.stone"] = { text: "SITE 2: STONE ACROSS THE LINES. REJECTED.", tone: "warn" };
THOUGHTS["cross.timber"] = { text: "SITE 3: ROOT AND TIMBER. REJECTED.", tone: "warn" };
THOUGHTS["cross.clear"] = { text: "SITE 4: GROUND CLEAR." };
THOUGHTS["cross.rewrite"] = { text: "INSCRIBING NEW ANCHOR..." };
THOUGHTS["cross.arrived"] = { text: "ANCHOR SET. ARRIVAL CONFIRMED." };
THOUGHTS["cross.observed"] = { text: "ON RECORD: THE GATE COURT. OBSERVED: FOREST." };
THOUGHTS["cross.light"] = { text: "LIGHT LEVEL RISING.", tone: "void", pace: 0.7 };

// ---- people's houses (content/homes.ts). The first one it walks into, and the first time it is told to walk out again.
THOUGHTS["home.first"] = { text: "THIS IS WHERE THEY ARE KEPT AT NIGHT. NO LOCKS. NOTED.", on: { event: "roomEntered" }, if: ["inHouse"] };
THOUGHTS["home.told"] = { text: "RESIDENT DISTRESSED. CAUSE: PRESENCE.", tone: "warn", on: { event: "folkSay" }, if: ["inHouse", "toldOut"] };

// ---- the sky. The first dusk the golem stands under (the first dawn is the crossing's).
THOUGHTS["sky.dusk"] = { text: "LIGHT LEVEL FALLING. NIGHT CYCLE.", on: { event: "dayPhase", match: { phase: "dusk" } }, if: ["underSky"] };
