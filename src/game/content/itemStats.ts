// What there is to say of an item in figures, a name and a value to each: what a tool does, what it is worth to a core,
// where it is worn. Worked out from the item's own row (content/items.ts, content/power.ts), so a new item describes
// itself. Pure; no DOM, no World. A shop's counter shows it (screens/shop.ts).
//
// The game has no stats to fight by yet. When it does (damage, armour, what a ring adds), they are rows here like any
// other, the ones that matter most first: whatever shows these shows them too.
import { ITEMS, maxStack, type ItemId, type ItemTag } from "./items";
import { GEAR_SLOT_DEFS, GOLEM_LIGHT, HUMAN_SLOT_DEFS } from "./gear";
import { POWER_CORES } from "./power";
import { TOOL_TYPES } from "./tools";

export interface ItemStat {
  name: string; value: string;
  /** `boon`: something it adds. `mana`: energy, for a core. Absent: a plain fact. */
  tone?: "boon" | "mana";
}

/** What kind of thing it is, as its heading has it. */
const KINDS: Record<ItemTag, string> = {
  tool: "TOOL", part: "GOLEM PART", key: "KEY", relic: "RELIC", document: "DOCUMENT", power: "GOLEM CORE", material: "MATERIAL",
  rune: "RUNE", magic: "MAGIC", clothing: "CLOTHING", weapon: "WEAPON",
};
export const itemKind = (id: ItemId): string => ITEMS[id].tags.map((t) => KINDS[t]).join(", ");

const times = (k: number) => `x${Number(k.toFixed(1))}`;

export function itemStats(id: ItemId): ItemStat[] {
  const d = ITEMS[id], core = POWER_CORES[id], out: ItemStat[] = [];
  const add = (name: string, value: string, tone?: ItemStat["tone"]) => { out.push({ name, value, tone }); };
  if (d.tool) {
    const T = TOOL_TYPES[d.tool.type];
    add("WORKS", T.works);
    if (d.tool.type === "shovel") add("EARTH A STROKE", `+${d.tool.bonus}`, "boon");
    else add("WORK A BLOW", times(1 + d.tool.bonus), "boon");
  }
  if (d.worn?.speed) add("SPEED", times(1 + d.worn.speed), "boon");
  if (d.worn?.light) add("LIGHT", times(d.worn.light.rad / GOLEM_LIGHT.rad), "boon");
  if (d.mana) {
    add("ENERGY", `+${Math.round(d.mana.rate * d.mana.secs)}`, "mana");
    add("ABSORBED IN", `${d.mana.secs} SECONDS`);
  }
  if (core) add("RUNS GOLEMS", core.tier > 1 ? `UP TO TIER ${core.tier}` : "OF TIER 1", "mana");
  if (d.tool?.form === "full") add("MADE FOR", "A WORKER'S HANDS");
  else if (d.wear) {
    const people = d.wear.cut === "human", slot = (people ? HUMAN_SLOT_DEFS : GEAR_SLOT_DEFS).find((s) => s.kind === d.wear!.kind);
    add("WORN ON", d.wear.kind === "arm" ? "AN ARM" : d.wear.kind === "rune" ? "A RUNE SLOT" : `THE ${slot?.name ?? d.wear.kind.toUpperCase()}`);
    add("MADE FOR", people ? "PEOPLE" : "GOLEMS");
  }
  if (maxStack(id) > 1) add("STACKS TO", String(maxStack(id)));
  return out;
}
