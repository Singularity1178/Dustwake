// What any body can have fitted, as one list of slots, and what could go in each.
// Pure sim; the management screen's MODIFY view (screens/modify.ts) reads it for every NPC.
//
// A body's slots come from its definition (content/actors.ts), so a new kind of
// NPC needs no code here:
//   - `power`: it takes a power core (Actor.powerCore; sim/power.ts),
//   - `gearSlots`: what it wears (Actor.gear; sim/gear.ts).
// What fits comes from the item rows: a power core is a row of POWER_CORES of
// the body's family, a rune is any item with `wear.kind: "rune"`. Adding a core
// or a rune adds it to every slot it fits.
//
// The two kinds are changed by different commands (sim/commands.ts): a core by
// orderCoreSwap, which the golem walks through as a reach; gear by equipActor /
// unequipActor, applied at once.
import { actorDef } from "../content/actors";
import { slotDef, type GearKind } from "../content/gear";
import { ITEMS, isDroppable, type ItemId } from "../content/items";
import type { GearSlot } from "../content/items";
import type { Actor, World } from "../world/world";
import { lockedText, slotUsable, slotsFor, wornIn } from "./gear";
import { coreCheck } from "./power";

export type EquipSlotId = "power" | GearSlot;
export interface EquipSlot {
  id: EquipSlotId;
  /** "CORE", "RUNE", "R ARM". */
  name: string;
  /** What kind of thing it takes (for its icon). */
  kind: GearKind;
  item: ItemId | null;
  /** Why it can't be used (up to 3 lines), or null if it can. */
  locked: readonly string[] | null;
}

/** A gear slot's name on this body: the kind alone where the body has one of it ("RUNE"), else the slot's own ("RUNE 2"). */
function gearName(a: Actor, id: GearSlot): string {
  const d = actorDef(a), def = slotDef(id);
  // the gear slot called "core" is a mount beside the power core, not the core socket
  if (def.kind === "core") return d.power ? "CORE MOUNT" : def.name;
  if (def.kind !== "rune") return def.name;
  return d.gearSlots.filter((s) => slotDef(s).kind === "rune").length > 1 ? def.name : "RUNE";
}

/** Every slot this body has: its power core first, then what it wears, in its definition's order. */
export function equipSlots(w: World, a: Actor): EquipSlot[] {
  const d = actorDef(a);
  const core: EquipSlot[] = d.power ? [{ id: "power", name: "CORE", kind: "core", item: a.powerCore, locked: null }] : [];
  return [...core, ...d.gearSlots.map((id): EquipSlot => ({
    id, name: gearName(a, id), kind: slotDef(id).kind, item: wornIn(a, id) ?? null,
    locked: slotUsable(w, a, id) ? null : lockedText(w, a, slotDef(id)),
  }))];
}

export interface EquipChoice {
  item: ItemId;
  /** The fitter's pack slot it is in (the first, if there are several). */
  index: number;
  n: number;
}

/**
 * What the fitter could put into slot `id` of `target` right now, one entry per item. Only the fitter's pack counts:
 * the body's own is TRANSFER's business. What is already in the slot is not listed again.
 */
export function equipChoices(w: World, fitter: Actor, target: Actor, id: EquipSlotId): EquipChoice[] {
  const slot = equipSlots(w, target).find((s) => s.id === id);
  if (!slot || slot.locked) return [];
  const fits = (item: ItemId) => (id === "power" ? coreCheck(target, item).accepts : slotsFor(w, target, item).includes(id));
  const out: EquipChoice[] = [];
  fitter.inventory.forEach((s, index) => {
    if (!s || s.item === slot.item || !ITEMS[s.item] || !fits(s.item) || !isDroppable(s.item)) return;
    const had = out.find((c) => c.item === s.item);
    if (had) had.n += s.n; else out.push({ item: s.item, index, n: s.n });
  });
  return out;
}
