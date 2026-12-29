// Harvestable props (data). Damage is cumulative work, saved on the prop.
// `perHit` retains its legacy name but pays per whole unit of work, not per
// animation. Actor harvest power scales work; `final` is paid once on depletion.
//
// A rock that is broken up is gone for good. A tree becomes a stump, and a
// stump, a felled tree's or one of the woods, is broken up with one blow; but
// trees grow back where they stood, stump or no stump, over days of game time
// (content/regrowth.ts).
// `regrow` is a separate, plainer hook (seconds of world time): when set, the
// harvest effect schedules a `regrow` effect in the prop's area, which puts the
// prop straight back as it was. No row sets it; trees do not go through it.
import type { ItemId } from "./items";
import type { ToolType } from "./tools";

export interface HarvestDef {
  hp: number;
  perHit: { item: ItemId; n: number };
  final?: { item: ItemId; n: number };
  regrow?: number;
  /** Once depleted the prop is a stump, worked by the `stump` row. */
  leavesStump?: boolean;
  /** Any blow finishes it, whatever the power or tool: it pays `perHit` once and the prop is removed. */
  oneBlow?: boolean;
  /** Once depleted the prop no longer blocks movement (a broken rock vs. a stump). */
  clearBox?: boolean;
  /** The tool type that works this resource: one fitted (or wielded) multiplies each blow (content/tools.ts). Bare fists always work. */
  tool?: ToolType;
}

export const HARVEST: Record<string, HarvestDef> = {
  tree: { hp: 4, perHit: { item: "wood", n: 1 }, final: { item: "wood", n: 2 }, leavesStump: true, tool: "axe" },
  /** Westwake's trees were once scenery only (the town was its own map); they are timber like any other tree now. */
  towntree: { hp: 4, perHit: { item: "wood", n: 1 }, final: { item: "wood", n: 2 }, leavesStump: true, tool: "axe" },
  /** A stump: the woods' own, and what a felled tree or town tree leaves. */
  stump: { hp: 1, perHit: { item: "wood", n: 1 }, oneBlow: true, tool: "axe" },
  /** A fallen, rotting trunk: quick wood, and the way opens once it's broken up. */
  log: { hp: 3, perHit: { item: "wood", n: 1 }, final: { item: "wood", n: 1 }, clearBox: true, tool: "axe" },
  /** A goblin's hovel: skins over bent poles, which is all it gives (the boss's takes more). It lies where it falls. */
  goblin_tent: { hp: 3, perHit: { item: "wood", n: 1 }, clearBox: true, tool: "axe" },
  goblin_hall: { hp: 6, perHit: { item: "wood", n: 1 }, final: { item: "wood", n: 2 }, clearBox: true, tool: "axe" },
  rock: { hp: 3, perHit: { item: "stone", n: 1 }, final: { item: "stone", n: 2 }, clearBox: true, tool: "pickaxe" },
  /**
   * An outcrop veined with iron: half a piece per unit of work, so two bare-fisted
   * blows for each piece of ore, three pieces in all. A pickaxe head gets one a blow.
   */
  ironore: { hp: 6, perHit: { item: "iron_ore", n: 0.5 }, clearBox: true, tool: "pickaxe" },
  /** Mana that has set into crystal on open floor, down in the quarry (docs/world/quarry.md): two shards to a stand of it. */
  crystalspur: { hp: 6, perHit: { item: "mana_crystal", n: 1 / 3 }, clearBox: true, tool: "pickaxe" },
};

/** The row a prop is worked by as it stands now. Undefined: there is nothing (left) to harvest. */
export function harvestDefOf(p: { kind: string; taken: boolean }): HarvestDef | undefined {
  const def = HARVEST[p.kind];
  if (!p.taken) return def;
  return def?.leavesStump ? HARVEST.stump : undefined;
}
