// Gear slots (data). Everything the pack screen, the wear/take-off rules and
// the debug kit know about the golem's body slots is a row here:
//   - which slots exist and what kind of item each takes,
//   - which are usable (an optional unlock Requirement: a world flag, an item
//     carried, an item worn) and why a locked one is locked.
// Nothing counts "usable slots": a slot is usable when its requirement is met,
// so unlocking one later is a data/state change (set its flag), not a code one.
import type { Requirement } from "./interactions";
import { FLAGS } from "./flags";

/** What a gear item declares it fits (ItemDef.wear.kind). */
export type GearKind = "back" | "head" | "torso" | "legs" | "arm" | "core" | "rune";

/** Body slots an actor wears gear in (Actor.gear is keyed by these). */
export type GearSlot = "back" | "head" | "torso" | "legs" | "armR" | "armL" | "core" | "rune0" | "rune1" | "rune2" | "rune3";

export interface GearSlotDef {
  id: GearSlot;
  kind: GearKind;
  /** Short label (bitmap font: uppercase, FONT_GLYPHS). */
  name: string;
  /** Up to 3 lines (at most 34 characters each) for the description panel while the slot is usable (locked slots use `locked`). */
  hint?: string[];
  /** Requirement to use the slot. Absent: always usable. */
  unlock?: Requirement;
  /** Why it is locked, shown with the cursor on it: the first entry whose `when` is met (or has none) wins. Same 3 x 34 limits. */
  locked?: { when?: Requirement; text: string[] }[];
}

const SEALED = ["THIS RUNE SLOT IS SEALED.", "SOMETHING WILL OPEN IT", "LATER."];

/**
 * Slot order is also the order a gear kind fills its slots in (the first empty
 * usable slot of the kind takes a new item).
 *
 * Which side is which: the golem's LEFT arm is the damaged one, the broken stub
 * the iron arm replaces (golem.ts draws it on screen-right facing down); its
 * RIGHT arm is the sound stone one. The right arm is usable from the start.
 * The left arm slot opens once there is an arm there to take fittings: the
 * iron arm (`golem.arm`: still an installed body part, never a slot item), or
 * the slot's own upgrade flag (`golem.slot.armL`, what the debug kit sets).
 * Nothing is stored for it: the slot is usable exactly while either holds.
 */
export const GEAR_SLOT_DEFS: readonly GearSlotDef[] = [
  { id: "head", kind: "head", name: "HELM", hint: ["A BARE HEAD.", "A HELM CUT FOR A GOLEM WOULD", "FIT HERE."] },
  { id: "back", kind: "back", name: "BACK", hint: ["NOTHING ON YOUR BACK.", "WEAR BACK GEAR FROM THE PACK."] },
  { id: "armR", kind: "arm", name: "R ARM", hint: ["THE SOUND STONE ARM. A TOOL", "HEAD OR A LANTERN FITS HERE."] },
  {
    id: "armL", kind: "arm", name: "L ARM", hint: ["THE IRON ARM.", "FITTINGS FOR AN ARM GO HERE."],
    unlock: { any: [{ actorFlags: [FLAGS.golemArm] }, { actorFlags: [FLAGS.slotArmLeft] }] },
    locked: [{ text: ["A BROKEN STUB. NOTHING CAN", "BE FITTED UNTIL THERE IS AN", "ARM HERE."] }],
  },
  { id: "core", kind: "core", name: "CORE", hint: ["A MOUNT BESIDE THE CORE.", "FOR ATTACHMENTS TO IT, NOT", "THE AETHER CORE ITSELF."] },
  { id: "rune0", kind: "rune", name: "RUNE 1", hint: ["AN OPEN RUNE SLOT.", "WEAR A RUNE FROM THE PACK."] },
  { id: "rune1", kind: "rune", name: "RUNE 2", unlock: { actorFlags: [FLAGS.slotRune1] }, locked: [{ text: SEALED }] },
  { id: "rune2", kind: "rune", name: "RUNE 3", unlock: { actorFlags: [FLAGS.slotRune2] }, locked: [{ text: SEALED }] },
  { id: "rune3", kind: "rune", name: "RUNE 4", unlock: { actorFlags: [FLAGS.slotRune3] }, locked: [{ text: SEALED }] },
];

/** The golem's own slots, in order. */
export const GEAR_SLOTS: readonly GearSlot[] = GEAR_SLOT_DEFS.map((d) => d.id);

/**
 * Where people wear things: what they have on is seen, and taken, on their bodies (sim/corpses.ts). A person has a
 * torso and legs to dress and nowhere to set a rune; a golem is the other way about. The slots both have share an id.
 */
export const HUMAN_SLOT_DEFS: readonly GearSlotDef[] = [
  { id: "head", kind: "head", name: "HEAD" },
  { id: "torso", kind: "torso", name: "TORSO" },
  { id: "legs", kind: "legs", name: "LEGS" },
  { id: "back", kind: "back", name: "BACK" },
  { id: "armR", kind: "arm", name: "R ARM" },
  { id: "armL", kind: "arm", name: "L ARM" },
];
export const HUMAN_SLOTS: readonly GearSlot[] = HUMAN_SLOT_DEFS.map((d) => d.id);

/** A slot by its id, as a golem's if it has one. */
export const slotDef = (id: GearSlot): GearSlotDef => (GEAR_SLOT_DEFS.find((d) => d.id === id) ?? HUMAN_SLOT_DEFS.find((d) => d.id === id))!;
/** The slots that take a kind of gear, in fill order. */
export const slotsOfKind = (kind: GearKind): GearSlot[] => GEAR_SLOT_DEFS.filter((d) => d.kind === kind).map((d) => d.id);
export const RUNE_SLOTS: readonly GearSlot[] = slotsOfKind("rune");

// ---------------------------------------------------------------- tunables
/**
 * RUNE OF SWIFT: "increases speed by 150%". Read literally as +150%, i.e. 2.5x
 * the base speed (the repo's own debug super-speed note reads "200% faster = 3x"
 * the same way). Effects add: the speed multiplier is 1 + the sum of the worn
 * bonuses. This is the one number to change.
 */
export const RUNE_SWIFT_SPEED_BONUS = 1.5;

/** The golem's own glow (it used to be hard-coded in the host). */
export interface GolemLight { rad: number; col: [number, number, number]; int: number }
export const GOLEM_LIGHT: GolemLight = { rad: 108, col: [1, 0.78, 0.5], int: 1 };
/** RUNE OF GLOW: a bright white light in a wider radius than the standard glow. */
export const RUNE_GLOW_LIGHT: GolemLight = { rad: 176, col: [1, 1, 1], int: 1.25 };
/** A lantern held in one hand: wider and warmer than the golem's own glow, short of what the rune gives. */
export const LANTERN_LIGHT: GolemLight = { rad: 168, col: [1, 0.82, 0.5], int: 1.4 };
