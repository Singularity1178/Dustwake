// Item definitions (data). Adding an item = adding an entry here plus its icon
// in art/items.ts (ITEM_ART). Interaction, inventory and UI code read behaviour from
// these fields instead of switching on item ids.
import { FLAGS } from "./flags";
import { RUNE_SWIFT_SPEED_BONUS, RUNE_GLOW_LIGHT, LANTERN_LIGHT, GOLEM_LIGHT, type GearKind, type GearSlot, type GolemLight } from "./gear";
import { TOOL_TYPES, TOOL_TYPE_IDS, TOOL_BONUS, type ToolDef, type ToolItemId, type ToolRune } from "./tools";
import { MANA_CRYSTAL_MANA, MUSHROOM_MANA, SLIME_GEL_MANA, type ManaDef } from "./energy";

export type { GearKind, GearSlot } from "./gear";
export { GEAR_SLOTS } from "./gear";

export type ItemId =
  | "chisel" | "arm" | "key" | "core"
  | "schematic" | "crown" | "goblet" | "coin"
  | "wood" | "stone" | "planks" | "cut_stone" | "basket"
  | "rune_swift" | "rune_glow" | "ruby_core" | "large_ruby"
  // golem cores of the stones the deep gives (content/power.ts), and those stones as they come out of the rock
  | "quartz_core" | "garnet_core" | "amethyst_core" | "agate_core" | "sapphire_core" | "emerald_core" | "diamond_core"
  | "quartz" | "garnet" | "amethyst" | "agate" | "sapphire" | "emerald" | "diamond"
  | "iron_ore" | "iron_ingot" | "dirt" | "slime_gel" | "mana_crystal" | "mushroom"
  // what people wear and carry (content/corpses.ts: WARDROBE), taken off their bodies
  | "watch_helm" | "watch_tabard" | "watch_breeches" | "watch_spear" | "lantern"
  | "soldier_helm" | "soldier_surcoat" | "soldier_breeches" | "soldier_spear"
  | "felt_hat" | "homespun_tunic" | "homespun_trousers"
  | "goblin_rags" | "goblin_club" | "goblin_sling" | "dented_pot"
  // tool heads and hafted tools, every grade and inset (generated below from content/tools.ts)
  | ToolItemId;

export type ItemTag = "tool" | "part" | "key" | "relic" | "document" | "power" | "material" | "rune" | "magic" | "clothing" | "weapon";

/**
 * What an item does while it is worn (data, so a new rune is just a new row).
 * Several worn items combine: speed bonuses add up, the widest light wins.
 */
export interface WornEffects {
  /** Added to the speed multiplier: 1.5 = +150%, i.e. 2.5x the base. Read by the sim (sim/step.ts). */
  speed?: number;
  /** The golem's own light while worn. Read by the light system (sim/gear.ts golemGlow -> light.ts applyGlow). */
  light?: GolemLight;
  /** A 3x3 sigil that glows on the golem's body while worn (golem.ts): colour and pattern (# = lit). */
  mark?: { col: string; pat: [string, string, string] };
}

export interface ItemDef {
  name: string;
  tags: readonly ItemTag[];
  /** Max units per inventory slot. Absent = 1 (tools and unique items don't stack). */
  stack?: number;
  /**
   * A tutorial item. It moves like any other (dropped, stored, given), but a prop
   * holding one can't be taken apart (isCritical).
   */
  keyItem?: boolean;
  /** What the item is, for the pack's description panel: up to 3 lines, at most 34 characters each (bitmap font). */
  desc?: string[];
  /** Picking it up installs it on the golem instead of storing it (the iron arm: a `golem.*` flag, never a slot). */
  equip?: { flag: string; task: { kind: "attach"; dur: number } };
  /**
   * Gear: picked up into the pack like any item, then worn in a gear slot on
   * the body (Actor.gear) from the pack, and taken off again there. While worn
   * it is not in the pack. `kind` is which slots take it (content/gear.ts: it
   * goes in the first empty usable slot of that kind); `slot` restricts it to
   * one slot id. Capacity tiers can require it (content/inventory.ts).
   * `cut: "human"`: made for a person's body, so no golem can put it on whatever slots it has.
   */
  wear?: { kind: GearKind; slot?: GearSlot; cut?: "human" };
  /** Effects that apply only while it is worn (runes: speed, light). */
  worn?: WornEffects;
  /** A working tool (content/tools.ts): a head counts while fitted to an arm slot, a hafted tool in the pack of a body that can wield. */
  tool?: ToolDef;
  /** Magical: a golem can absorb it for energy (content/energy.ts, sim/energy.ts). The row says how much each unit gives. */
  mana?: ManaDef;
  /** Drawn as a separate icon when resting on a prop (false: part of the prop sprite). */
  showOnProp?: boolean;
  /** Inventory "use" opens a reading screen. */
  opens?: "schematic";
  /** Reading screen opens automatically shortly after pickup. */
  opensOnPickup?: boolean;
}

/** A golem core cut from a stone of the deep (content/power.ts says of what tier). */
const gemCore = (stone: string, kind: "COMMON" | "RARE"): ItemDef => ({
  name: `${stone} GOLEM CORE`, tags: ["power"],
  desc: [`A CORE CUT FROM A ${kind} STONE.`, "FACE A GOLEM AND PRESS C TO SLOT", "IT IN OR OUT."],
});
/** A gem as it comes out of the rock (content/geology.ts), rough: the core bench cuts it. */
const rawGem = (stone: string, ...desc: string[]): ItemDef => ({ name: `RAW ${stone}`, tags: ["material"], stack: 20, desc });

/** What each rune does while worn. One row per rune, read by the rune item and by a tool head with that rune set in it. */
const RUNE_WORN: Record<ToolRune, WornEffects> = {
  swift: { speed: RUNE_SWIFT_SPEED_BONUS, mark: { col: "#5cf0c8", pat: ["#..", ".#.", "#.."] } },
  glow: { light: RUNE_GLOW_LIGHT, mark: { col: "#ffffff", pat: [".#.", "###", ".#."] } },
};

/** The tool rows: per type, the head in every grade and inset, and the hafted tool plain and tempered. */
function toolRows(): Record<ToolItemId, ItemDef> {
  const out: Partial<Record<ToolItemId, ItemDef>> = {};
  for (const t of TOOL_TYPE_IDS) {
    const T = TOOL_TYPES[t];
    const head = (bonus: number): ToolDef => ({ type: t, form: "head", bonus });
    out[`head_${t}`] = {
      name: `${T.name} HEAD`, tags: ["tool"], wear: { kind: "arm" }, tool: head(TOOL_BONUS.plain),
      desc: [`AN IRON ${T.name} HEAD FOR AN ARM`, "SLOT, OR TO HAFT AT A BENCH."],
    };
    out[`head_${t}_rusted`] = {
      name: `RUSTED ${T.name} HEAD`, tags: ["tool"],
      desc: [`A ${T.name} HEAD, EATEN BY RUST.`, "AN ANVIL AND ONE IRON INGOT", "WOULD MAKE IT SOUND AGAIN."],
    };
    out[`head_${t}_fine`] = {
      name: `FINE ${T.name} HEAD`, tags: ["tool"], wear: { kind: "arm" }, tool: head(TOOL_BONUS.fine),
      desc: [`A TEMPERED ${T.name} HEAD. ITS`, "IRON WILL HOLD A RUNE (ANVIL)."],
    };
    for (const r of ["swift", "glow"] as const) {
      // The rune's sigil is drawn for rune slots only, so an inset head carries the effect without the mark.
      const { mark: _mark, ...worn } = RUNE_WORN[r];
      out[`head_${t}_${r}`] = {
        name: `${r.toUpperCase()} ${T.name} HEAD`, tags: ["tool"], wear: { kind: "arm" }, tool: head(TOOL_BONUS.fine), worn,
        desc: [`A FINE ${T.name} HEAD, RUNE OF ${r.toUpperCase()}.`],
      };
    }
    out[t] = {
      name: T.full, tags: ["tool"], tool: { type: t, form: "full", bonus: TOOL_BONUS.plain },
      desc: [`A ${T.full} ON A WOODEN HAFT, FOR`, "HANDS. GIVE IT TO A WORKER."],
    };
    out[`${t}_fine`] = {
      name: `FINE ${T.full}`, tags: ["tool"], tool: { type: t, form: "full", bonus: TOOL_BONUS.fine },
      desc: [`A TEMPERED ${T.full} ON A HAFT.`, "GIVE IT TO A WORKER."],
    };
  }
  return out as Record<ToolItemId, ItemDef>;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  chisel: { name: "RUNE CHISEL", tags: ["tool"], keyItem: true, desc: ["A CHISEL FOR CARVING RUNES.", "CARRY IT TO CARVE. IT IS", "NEVER USED UP."] },
  arm: { name: "IRON ARM", tags: ["part"], keyItem: true, desc: ["AN IRON ARM FOR YOUR BROKEN", "SIDE. IT BOLTS ON AT ONCE."], equip: { flag: FLAGS.golemArm, task: { kind: "attach", dur: 1.8 } } },
  key: { name: "RUSTED KEY", tags: ["key"], keyItem: true, desc: ["A RUSTED KEY. IT FITS SOME", "OLD LOCK IN THE RUINS."] },
  core: { name: "AETHER CORE", tags: ["power"], keyItem: true, desc: ["AN AETHER CORE. THE CIRCLE", "NEEDS IT TO WAKE. IT STAYS", "IN YOUR PACK, NOT ON YOU."] },
  // The ruby chain: the crown's gem, carved at a bench into a golem core. A ruby is a rare stone (tier 2) and a worker
  // needs only tier 1, so it is a waste of a ruby, but it is the stone at hand and it wakes the dormant worker.
  ruby_core: { name: "RUBY GOLEM CORE", tags: ["power"], desc: ["A RARE CORE, MORE THAN ENOUGH TO", "RUN A WORKER. FACE A GOLEM AND", "PRESS C TO SLOT IT IN OR OUT."] },
  // The stones of the deep, cut at the same bench (content/crafting.ts).
  quartz_core: gemCore("QUARTZ", "COMMON"),
  garnet_core: gemCore("GARNET", "COMMON"),
  amethyst_core: gemCore("AMETHYST", "COMMON"),
  agate_core: gemCore("AGATE", "COMMON"),
  sapphire_core: gemCore("SAPPHIRE", "RARE"),
  emerald_core: gemCore("EMERALD", "RARE"),
  diamond_core: gemCore("DIAMOND", "RARE"),
  large_ruby: { name: "HIGH-GRADE RUBY", tags: ["material"], stack: 10, desc: ["A LARGE RUBY, CUT CLEAN AND", "DEEP RED. FINE ENOUGH TO", "CARVE INTO A GOLEM CORE."] },
  schematic: { name: "SCHEMATIC", tags: ["document"], keyItem: true, showOnProp: false, desc: ["THE PLAN OF THE CIRCLE.", "E TO STUDY IT AGAIN."], opens: "schematic", opensOnPickup: true },
  crown: { name: "BROKEN CROWN", tags: ["relic"], desc: ["A BROKEN CROWN. NO ONE", "RULES HERE ANY MORE."] },
  goblet: { name: "SILVER GOBLET", tags: ["relic"], desc: ["A SILVER GOBLET, DULL WITH", "AGE."] },
  coin: { name: "OLD COIN", tags: ["relic"], desc: ["AN OLD COIN FROM A LOST", "REALM."] },
  wood: { name: "WOOD", tags: ["material"], stack: 20, desc: ["ROUGH TIMBER. SAW IT INTO", "PLANKS AT A CRAFTING BENCH."] },
  stone: { name: "STONE", tags: ["material"], stack: 20, desc: ["ROUGH STONE. CUT IT AT A", "CRAFTING BENCH."] },
  // Processed materials (crafted at a bench: content/crafting.ts).
  planks: { name: "PLANKS", tags: ["material"], stack: 20, desc: ["SAWN PLANKS, FOR FINER", "BUILDS AND FURNITURE."] },
  cut_stone: { name: "CUT STONE", tags: ["material"], stack: 10, desc: ["SQUARED BLOCKS OF STONE, FOR", "MASONRY AND RUNE CARVING."] },
  // The iron chain: ore from the surface (content/harvest.ts), ingots from a smelter, tools from an anvil (content/crafting.ts).
  iron_ore: { name: "IRON ORE", tags: ["material"], stack: 20, desc: ["RUST-RED ORE. A SMELTER TURNS", "IT INTO IRON INGOTS."] },
  iron_ingot: { name: "IRON INGOT", tags: ["material"], stack: 20, desc: ["A BAR OF SMELTED IRON, READY", "FOR THE ANVIL."] },
  // The gems in the rock under the world (content/geology.ts): four common, three rare.
  quartz: rawGem("QUARTZ", "CLEAR CRYSTAL, COMMON IN DEEP", "ROCK. A CORE BENCH CAN CUT IT", "INTO A GOLEM CORE."),
  garnet: rawGem("GARNET", "A DARK RED STONE, COMMON IN DEEP", "ROCK. A CORE BENCH CAN CUT IT", "INTO A GOLEM CORE."),
  amethyst: rawGem("AMETHYST", "VIOLET CRYSTAL, COMMON IN DEEP", "ROCK. A CORE BENCH CAN CUT IT", "INTO A GOLEM CORE."),
  agate: rawGem("AGATE", "A BANDED STONE, COMMON IN DEEP", "ROCK. A CORE BENCH CAN CUT IT", "INTO A GOLEM CORE."),
  sapphire: rawGem("SAPPHIRE", "A RARE BLUE STONE. A CORE BENCH", "CAN CUT IT INTO A STRONG GOLEM", "CORE."),
  emerald: rawGem("EMERALD", "A RARE GREEN STONE. A CORE BENCH", "CAN CUT IT INTO A STRONG GOLEM", "CORE."),
  diamond: rawGem("DIAMOND", "THE RAREST STONE THERE IS, AND", "THE HARDEST. A CORE BENCH CAN", "CUT IT INTO A STRONG GOLEM CORE."),
  // What digging earth yields (content/digging.ts).
  dirt: { name: "DIRT", tags: ["material"], stack: 20, desc: ["LOOSE EARTH. NO USE FOR IT", "YET."] },
  // Faintly magical: the golem can absorb it for a small boost of energy (the pack's CORE tab).
  slime_gel: { name: "SLIME GEL", tags: ["material", "magic"], stack: 20, mana: SLIME_GEL_MANA, desc: ["A WOBBLING LUMP OF SLIME GEL.", "FAINTLY MAGICAL: A GOLEM CAN", "ABSORB IT FOR ENERGY."] },
  // Grows where mana soaks down into the rock (docs/world/quarry.md).
  mana_crystal: { name: "MANA CRYSTAL", tags: ["material", "magic"], stack: 20, mana: MANA_CRYSTAL_MANA, desc: ["MANA THAT SANK INTO THE ROCK AND", "SET THERE. A GOLEM CAN ABSORB IT", "FOR ENERGY."] },
  // Picked where they grow, in the dungeon and the caves under the land (content/props.ts: `pick`).
  mushroom: { name: "GLOWING MUSHROOM", tags: ["material", "magic"], stack: 20, mana: MUSHROOM_MANA, desc: ["IT GREW WHERE MANA IS THICK, AND", "GLOWS WITH IT. A GOLEM CAN ABSORB", "IT FOR A LITTLE ENERGY."] },
  ...toolRows(),
  // Gear for the back slot: an ordinary pack item until it is worn (sim/gear.ts); worn, it grows the pack.
  // Crafted at a bench from planks (content/crafting.ts), never found lying about. The id stays `basket`: saves and gear name it.
  basket: { name: "FORAGING BASKET", tags: ["part"], wear: { kind: "back" }, desc: ["A FORAGING BASKET. STRAP IT TO", "YOUR BACK TO CARRY MORE."] },
  // What people wear. None of it fits a golem, and nothing uses it yet: it can be carried, stored and dropped.
  watch_helm: { name: "WATCH HELM", tags: ["clothing"], wear: { kind: "head", cut: "human" }, desc: ["A STEEL HELM WITH A RED PLUME.", "MADE FOR A HEAD WITH A NECK", "UNDER IT."] },
  watch_tabard: { name: "WATCH TABARD", tags: ["clothing"], wear: { kind: "torso", cut: "human" }, desc: ["THE TOWN'S BLUE AND GOLD, SEWN", "OVER A SHIRT OF MAIL."] },
  watch_breeches: { name: "WATCH BREECHES", tags: ["clothing"], wear: { kind: "legs", cut: "human" }, desc: ["HARD-WEARING BREECHES AND A PAIR", "OF TALL BOOTS."] },
  watch_spear: { name: "WATCH SPEAR", tags: ["weapon"], wear: { kind: "arm", cut: "human" }, desc: ["AN ASH SPEAR, STEEL AT THE TIP.", "TOO SLIGHT FOR A GOLEM'S FIST."] },
  // The Throne's foot, on its roads (content/roadfolk.ts).
  soldier_helm: { name: "SOLDIER'S HELM", tags: ["clothing"], wear: { kind: "head", cut: "human" }, desc: ["STEEL, STAMPED WITH THE THRONE'S", "MARK. THE DENTS CAME LATER."] },
  soldier_surcoat: { name: "THRONE SURCOAT", tags: ["clothing"], wear: { kind: "torso", cut: "human" }, desc: ["THE THRONE'S CRIMSON AND GOLD,", "SEWN OVER A SHIRT OF MAIL."] },
  soldier_breeches: { name: "SOLDIER'S BREECHES", tags: ["clothing"], wear: { kind: "legs", cut: "human" }, desc: ["MADE FOR MARCHING IN, AND MARCHED", "IN. THE BOOTS COME WITH THEM."] },
  soldier_spear: { name: "SOLDIER'S SPEAR", tags: ["weapon"], wear: { kind: "arm", cut: "human" }, desc: ["AN ASH SPEAR WITH A NUMBER BURNT", "INTO THE SHAFT. TOO SLIGHT FOR A", "GOLEM'S FIST."] },
  felt_hat: { name: "FELT HAT", tags: ["clothing"], wear: { kind: "head", cut: "human" }, desc: ["A PLAIN HAT, WORN SOFT AT THE", "BRIM."] },
  homespun_tunic: { name: "HOMESPUN TUNIC", tags: ["clothing"], wear: { kind: "torso", cut: "human" }, desc: ["EVERYDAY CLOTH, WOVEN AND SEWN", "AT HOME."] },
  homespun_trousers: { name: "HOMESPUN TROUSERS", tags: ["clothing"], wear: { kind: "legs", cut: "human" }, desc: ["PLAIN TROUSERS, PATCHED AT THE", "KNEE, AND THE SHOES WITH THEM."] },
  // What goblins have on (content/corpses.ts: WARDROBE): most of it was somebody else's.
  goblin_rags: { name: "GOBLIN RAGS", tags: ["clothing"], wear: { kind: "torso", cut: "human" }, desc: ["SACKING AND SCRAPS OF HIDE,", "SEWN BY SOMEBODY IN A HURRY.", "IT SMELLS OF SMOKE."] },
  goblin_club: { name: "NAILED CLUB", tags: ["weapon"], wear: { kind: "arm", cut: "human" }, desc: ["A BRANCH WITH SOMEBODY ELSE'S", "NAILS KNOCKED INTO IT."] },
  goblin_sling: { name: "GOBLIN SLING", tags: ["weapon"], wear: { kind: "arm", cut: "human" }, desc: ["PLAITED CORD AND A LEATHER CUP.", "THE STONES ARE EVERYWHERE."] },
  dented_pot: { name: "DENTED POT", tags: ["clothing"], wear: { kind: "head", cut: "human" }, desc: ["AN IRON COOKING POT. IT HAS BEEN", "WORN AS A HELMET, AND NOT WASHED", "IN BETWEEN."] },
  // A lantern hangs from any fist: a golem fits it to an arm slot and carries the light with it.
  lantern: {
    name: "LANTERN", tags: ["tool"], wear: { kind: "arm" }, worn: { light: LANTERN_LIGHT },
    desc: ["AN IRON LANTERN, STILL BURNING.", "FIT IT TO AN ARM TO CARRY IT", "LIT."],
  },
  // Runes: worn in a rune slot, their effects apply only while worn.
  rune_swift: {
    name: "RUNE OF SWIFT", tags: ["rune"], wear: { kind: "rune" }, desc: ["A STONE CARVED WITH THE SIGN", "OF SWIFTNESS."],
    worn: RUNE_WORN.swift,
  },
  rune_glow: {
    name: "RUNE OF GLOW", tags: ["rune"], wear: { kind: "rune" }, desc: ["A STONE CARVED WITH THE SIGN", "OF LIGHT."],
    worn: RUNE_WORN.glow,
  },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const ITEM_NAMES = Object.fromEntries(ITEM_IDS.map((id) => [id, ITEMS[id].name])) as Record<ItemId, string>;
export const RELICS: ItemId[] = ITEM_IDS.filter((id) => ITEMS[id].tags.includes("relic"));
export const maxStack = (id: ItemId) => ITEMS[id].stack ?? 1;
/**
 * Progress hangs on it: the tutorial's items (`keyItem`). A prop holding one can't be taken apart until
 * the item is taken (sim/build.ts: deconstructCheck), so it is never put in play
 * loose by a deconstruction.
 */
export const isCritical = (id: ItemId) => !!ITEMS[id].keyItem;

/** The effect lines the pack shows for a worn item (generated from its data, so a new rune describes itself). The font has no percent sign: multipliers. */
export function effectLines(id: ItemId): string[] {
  const w = ITEMS[id].worn, tool = ITEMS[id].tool, mana = ITEMS[id].mana, out: string[] = [];
  if (mana) out.push(`ABSORBED: +${Math.round(mana.rate * mana.secs)} ENERGY`);
  if (tool) {
    // A shovel only digs (bonus units a stroke); the others multiply the work of a blow.
    const mult = tool.type === "shovel" ? tool.bonus : 1 + tool.bonus;
    const what = `${TOOL_TYPES[tool.type].works}${mult > 1 ? ` X${mult}` : ""}`;
    out.push(tool.form === "head" ? `ON AN ARM: ${what}` : tool.type === "shovel" ? "FOR HANDS. NO WORKER DIGS YET." : `WORKER'S TOOL: ${what}`);
  }
  if (!w) return out;
  if (w.speed) out.push(`WORN: SPEED X${(1 + w.speed).toFixed(1)}`);
  if (w.light) out.push(`WORN: ${w.light.col[0] > w.light.col[2] + 0.2 ? "WARM" : "BRIGHT WHITE"} LIGHT X${(w.light.rad / GOLEM_LIGHT.rad).toFixed(1)}`);
  return out;
}
