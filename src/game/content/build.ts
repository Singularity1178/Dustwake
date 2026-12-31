// Things the golem can build (data): the build catalog. Each row is one entry
// in the build menu. Adding a buildable = a row here (plus its prop kind in
// props.ts and its sprite in PROP_ART (art/props.ts) if the kind is new).
//
// The golem has always known how to build. What it lacks is plans: a new game
// starts with none, and every row is locked until its plan is read.
//
// Knowledge gating: `requires` is an optional Requirement (know.* flags, items).
// Entries the builder doesn't meet are shown locked ("unknown": "locked",
// the default) or left out of the menu entirely ("hidden"), so recipes can be
// unlocked later by setting a flag.
//
// Analysis gating: a row with `analysis` needs its plan read from an
// example in the world first (golem vision, Z: scan a prop of the recipe's own
// kind, or of a `learnFrom` kind; taking one apart reads it too). The flag is
// analysis.<key>. Every row has one, so every row needs an example standing
// somewhere in the world, but for the mana works, whose craft comes whole with
// its flag. Nothing the tutorial needs is ever built, so no gate can block it
// (tests/rollout.test.ts).
//
// Blueprints: placing one of these sets down a plan of it, free and at once; it
// is built by putting its materials in one at a time (sim/construct.ts). That,
// how a part-built thing looks (art/blueprints.ts) and the workers who bring
// the materials (sim/constructing.ts) read only the row, so a new buildable
// needs nothing of its own for any of it.
//
// Deconstruction: anything built from a recipe can be taken apart for the full
// cost of that recipe, and so can every authored (map-placed) prop whose kind a
// recipe builds (AUTHORED_SALVAGE is derived from this table), unless its row
// is a `fixture`. Other authored kinds opt in with a data row in EXTRA_SALVAGE.
//
// Hit points: whatever a row builds can be damaged, and needs a row of its own
// in DURABILITY (content/durability.ts). Putting it right again is free.
//
// Materials: rough builds stay cheap and raw (wood, stone); better ones use
// crafted materials (planks, cut stone: content/crafting.ts), replacing the raw
// ones or mixing both. The crafting bench itself must stay raw: planks come
// from a bench, so a bench that needed planks could never be built.
import type { ItemId } from "./items";
import type { Requirement } from "./interactions";
import { FLAGS } from "./flags";
import { rawValue } from "./crafting";
import { WALLS, WALL_KIND } from "./walls";

export interface Cost { item: ItemId; n: number }

/** Build menu categories, in tab order. */
export const BUILD_CATEGORIES = [
  { id: "light", name: "LIGHT" },
  { id: "walls", name: "WALLS" },
  { id: "craft", name: "CRAFT" },
  { id: "defense", name: "DEFENSE" },
  { id: "furniture", name: "FURNITURE" },
  { id: "decor", name: "DECOR" },
] as const;
export type BuildCategory = (typeof BUILD_CATEGORIES)[number]["id"];
export const categoryName = (c: string) => BUILD_CATEGORIES.find((k) => k.id === c)?.name ?? c.toUpperCase();
export const categoryIndex = (c: string) => BUILD_CATEGORIES.findIndex((k) => k.id === c);

/**
 * Where a recipe may be placed (rules in sim/build.ts):
 *  - "floor": on open floor; the prop's whole collision footprint must be clear.
 *  - "wall":  on any side of a plain wall tile that open floor lies against: its
 *             south face, like the dungeon's authored wall torches and banners,
 *             or its west, north or east side. Wall props have no footprint.
 */
export type PlaceRule = "floor" | "wall";

export interface Recipe {
  /** Menu name (bitmap font: uppercase and FONT_GLYPHS only). */
  name: string;
  category: BuildCategory;
  /** Up to 3 short lines for the detail panel (at most 34 characters each). */
  desc: string[];
  /** Prop kind created. */
  prop: string;
  /** Prop variant (sprite `v`). Default 0. */
  v?: number;
  cost: Cost[];
  /** Knowledge or items it takes besides the plan. Absent: none. */
  requires?: Requirement;
  /** Analysis key: the plan is known once `analysis.<key>` is set. A row without one has no plan to scan, and is known as soon as `requires` is met. */
  analysis?: string;
  /**
   * Other prop kinds whose analysis also teaches this plan, with the name the
   * build menu points at ("SCAN AN OLD CHEST"). For a buildable with no example
   * of its own kind in the world: the storage chest is read off the dungeon's
   * looted chests. Only analysis reads it: those kinds don't become buildable
   * or deconstructable (AUTHORED_SALVAGE follows `prop` alone).
   */
  learnFrom?: { kind: string; name: string }[];
  /**
   * A knowledge flag that reading this plan also grants (a scan, or taking the
   * thing apart): the golem works out how a smelter is used by studying one.
   */
  teaches?: string;
  /** How the entry is shown while `requires` isn't met. Default "locked". */
  unknown?: "locked" | "hidden";
  /** Placement rule. Default "floor". */
  place?: PlaceRule;
  /** The ones that came with the place are part of it and are not taken apart. What is built still is. */
  fixture?: boolean;
  /** It can stand facing any of four ways (content/facing.ts). What hangs on a wall always can, by the side it hangs on. */
  turns?: boolean;
  /** It is a wall: the tile itself, of this style (content/walls.ts). */
  wall?: number;
  /** Laid in a row by dragging, as walls are: a blueprint on every tile the pointer is taken over. Default: one a click. */
  row?: boolean;
  /** Initial prop state. */
  lit?: boolean;
  /** Seconds of work to build it, spread evenly over its materials as they go in one by one (`unitTime`). Default BUILD_DUR. */
  dur?: number;
  /** Default sort order inside a category (lower first). */
  order?: number;
}

const BUILD_DUR = 0.9;

export const RECIPES: Record<string, Recipe> = {
  torch_post: {
    name: "TORCH POST", category: "light", order: 0, prop: "torch_post", lit: true,
    desc: ["A FREESTANDING TORCH ON A", "WOODEN POLE. STANDS ON ANY", "OPEN GROUND."],
    cost: [{ item: "wood", n: 2 }, { item: "stone", n: 1 }], analysis: "torch_post",
  },
  wall_torch: {
    name: "WALL TORCH", category: "light", order: 1, prop: "torch", lit: true, place: "wall", dur: 0.7,
    desc: ["AN IRON SCONCE FOR WALLS. HANGS", "ON ANY SIDE OF ONE, WITH FLOOR", "IN FRONT OF IT."],
    cost: [{ item: "cut_stone", n: 1 }, { item: "wood", n: 1 }], analysis: "wall_torch",
  },
  brazier: {
    name: "BRAZIER", category: "light", order: 2, prop: "brazier", lit: true, dur: 1.8,
    desc: ["A STONE FIRE BOWL. BURNS", "BRIGHT AND WIDE. NEEDS THE", "MASON'S KNOWLEDGE."],
    cost: [{ item: "cut_stone", n: 4 }, { item: "wood", n: 2 }], requires: { flags: [FLAGS.knowMasonry] }, analysis: "brazier",
  },
  craftbench: {
    // Builds the same `workbench` prop the dungeon's artificery has (same sprite, same station).
    name: "CRAFTING BENCH", category: "craft", order: 0, prop: "workbench", dur: 2.4, turns: true,
    desc: ["A STURDY BENCH TO WORK AT.", "USE IT TO OPEN THE CRAFTING", "PLANS. TAKES THREE TILES."],
    cost: [{ item: "wood", n: 6 }, { item: "stone", n: 2 }], analysis: "craftbench",
  },
  smelter: {
    // Builds the artificery's own `forge` prop (same sprite, same station). Stone only: iron comes out of it.
    name: "SMELTER", category: "craft", order: 1, prop: "forge", dur: 3.0, turns: true,
    desc: ["A STONE FURNACE. MELTS ORE", "INTO INGOTS OVER A WOOD FIRE.", "TAKES THREE TILES."],
    cost: [{ item: "cut_stone", n: 6 }, { item: "stone", n: 4 }], analysis: "smelter", teaches: FLAGS.knowSmelt,
  },
  anvil: {
    name: "ANVIL", category: "craft", order: 2, prop: "anvil", dur: 2.1, turns: true,
    desc: ["AN IRON ANVIL ON AN OAK BLOCK.", "FORGE, REPAIR AND TEMPER TOOLS", "AND SET RUNES IN THEM."],
    cost: [{ item: "iron_ingot", n: 5 }, { item: "wood", n: 2 }], analysis: "anvil",
  },
  barricade: {
    // None stands anywhere: its plan is read off the sharpened stakes at the front of a goblin camp.
    name: "BARRICADE", category: "defense", order: 0, prop: "barricade", dur: 1.0, row: true, turns: true,
    desc: ["SHARPENED STAKES. NOTHING", "WALKS THROUGH IT. BLOCK A", "DOOR OR A PASSAGE."],
    cost: [{ item: "wood", n: 3 }],
    analysis: "barricade", learnFrom: [{ kind: "goblin_stakes", name: "GOBLIN STAKE" }],
  },
  table: {
    name: "TABLE", category: "furniture", order: 0, prop: "table", dur: 1.4, turns: true,
    desc: ["A PLAIN PLANK TABLE.", "TAKES THREE TILES OF FLOOR."],
    cost: [{ item: "planks", n: 4 }], analysis: "table",
  },
  chair: {
    name: "CHAIR", category: "furniture", order: 1, prop: "chair", dur: 0.7, turns: true,
    desc: ["SOMEWHERE TO SIT, IF A", "GOLEM EVER NEEDED TO."],
    cost: [{ item: "planks", n: 2 }], analysis: "chair",
  },
  storage_chest: {
    // Its own kind (sharing only the looted chest's art), never the dungeon's `chest`: those stay out of
    // AUTHORED_SALVAGE. No storage chest stands in the dungeon, so its plan is read off the looted ones.
    name: "STORAGE CHEST", category: "furniture", order: 2, prop: "storage_chest", dur: 1.4, turns: true,
    desc: ["A PLANK CHEST WITH 32 SLOTS", "FOR KEEPING MATERIALS. TAKES", "ONE TILE OF FLOOR."],
    cost: [{ item: "planks", n: 4 }],
    analysis: "storage_chest", learnFrom: [{ kind: "chest", name: "OLD CHEST" }],
  },
  wall_banner: {
    name: "WALL BANNER", category: "decor", order: 0, prop: "banner", v: 3, place: "wall", dur: 0.7,
    desc: ["A CRIMSON BANNER ON AN IRON", "ROD. HANGS ON ANY SIDE OF A", "WALL."],
    cost: [{ item: "planks", n: 1 }, { item: "cut_stone", n: 1 }], analysis: "wall_banner",
  },
  // ---- ways between the world's levels (sim/shafts.ts): each stands on its tile, and the other end of it on the very same
  // tile a floor away, dug through as it is finished. Both plans are read off the quarry's own ladder, or its pit.
  shaft_down: {
    name: "LADDER DOWN", category: "craft", order: 5, prop: "shaftdown", dur: 5,
    desc: ["DIGS A SHAFT TO THE FLOOR BELOW", "AND SETS A LADDER IN IT. COMES", "OUT STRAIGHT UNDER WHERE IT IS."],
    cost: [{ item: "wood", n: 6 }, { item: "stone", n: 2 }], analysis: "shaft_down", learnFrom: [{ kind: "quarryladder", name: "QUARRY LADDER" }, { kind: "quarrypit", name: "QUARRY PIT" }],
  },
  shaft_up: {
    name: "LADDER UP", category: "craft", order: 6, prop: "shaftup", dur: 5,
    desc: ["DIGS UP TO THE FLOOR ABOVE,", "STRAIGHT OVER WHERE IT STANDS.", "THE SURFACE NEEDS OPEN GROUND."],
    cost: [{ item: "wood", n: 6 }, { item: "stone", n: 2 }], analysis: "shaft_up", learnFrom: [{ kind: "quarryladder", name: "QUARRY LADDER" }, { kind: "quarrypit", name: "QUARRY PIT" }],
  },
  // ---- the mana works (content/mana.ts, docs/sim/mana.md). Ready to be built, and left out of the menu
  // until the golem knows how mana is led (FLAGS.knowMana): nothing teaches it yet. They have no plan to scan, so golem
  // vision passes over them. Costs are a first guess.
  collector: {
    name: "COLLECTOR", category: "craft", order: 10, prop: "collector", dur: 2.4, fixture: true,
    desc: ["DRAWS MANA OUT OF THE AIR INTO", "THE LINE BESIDE IT, A LITTLE", "AT A TIME, ALL BY ITSELF."],
    cost: [{ item: "cut_stone", n: 2 }, { item: "slime_gel", n: 3 }, { item: "iron_ingot", n: 1 }],
    requires: { flags: [FLAGS.knowMana] }, unknown: "hidden",
  },
  manacrystal: {
    name: "RESERVE CRYSTAL", category: "craft", order: 11, prop: "manacrystal", v: 2, dur: 3.0, fixture: true,
    desc: ["KEEPS WHAT THE COLLECTORS", "GATHER. GROWS TALLER AMONG", "OTHERS OF ITS KIND."],
    cost: [{ item: "cut_stone", n: 1 }, { item: "slime_gel", n: 5 }],
    requires: { flags: [FLAGS.knowMana] }, unknown: "hidden",
  },
  conduit: {
    name: "MANA LINE", category: "craft", order: 12, prop: "conduit", v: 10, dur: 0.8, row: true, fixture: true,
    desc: ["LEADS MANA FROM TILE TO TILE.", "LIES FLAT, AND IS WALKED OVER.", "NEVER THROUGH STONE."],
    cost: [{ item: "cut_stone", n: 1 }, { item: "iron_ingot", n: 1 }],
    requires: { flags: [FLAGS.knowMana] }, unknown: "hidden",
  },
  // ---- walls: every one there is (content/walls.ts). They have no plan to scan: stones on stones is something a golem
  // has always known. (`fixture`: the walls a place came with are dug through or broken down, not taken apart.)
  ...Object.fromEntries(Object.entries(WALLS).map(([id, r], i): [string, Recipe] => [`wall_${id}`, {
    name: r.name, category: "walls", order: i, prop: WALL_KIND[r.of], v: r.style, wall: r.style, cost: r.cost, desc: r.desc, dur: 0.8, row: true, fixture: true,
  }])),
};

/** What the build menu tells the player to scan for a plan: the first `learnFrom` example, else the thing itself. */
export function scanHint(r: Recipe): string {
  const name = r.learnFrom?.[0]?.name ?? r.name;
  return `${/^[AEIOU]/.test(name) ? "AN" : "A"} ${name}`;
}
export const placeRule = (r: Recipe): PlaceRule => r.place ?? "floor";
/** Is it something with a side to it, that the turn key turns as it is placed? */
export const turns = (r: Recipe) => !!r.turns || placeRule(r) === "wall";

/**
 * What a plan stands in the world as until it is built: one prop kind for things on the floor and one for things on a
 * wall, whatever the recipe. The prop names its recipe (`PropDef.recipe`) and keeps what has been put into it so far
 * (`PropDef.placed`); it claims the footprint of the thing it is a plan of (world/area.ts).
 */
export const BLUEPRINT_KIND: Record<PlaceRule, string> = { floor: "blueprint", wall: "blueprint_wall" };
export const isBlueprint = (p: { kind: string }) => p.kind === BLUEPRINT_KIND.floor || p.kind === BLUEPRINT_KIND.wall;
/** The recipe a blueprint is of. Null: not a blueprint, or one of a thing this version no longer builds (it can only be called off). */
export const planOf = (p: { kind: string; recipe?: string }): Recipe | null => (isBlueprint(p) && p.recipe ? RECIPES[p.recipe] ?? null : null);
/** A blueprint nothing has been put into yet: lines on the ground, which anyone walks over. Begun, it stands in the way as the thing will. */
export const isBarePlan = (p: { kind: string; placed?: readonly Cost[] }) => isBlueprint(p) && !p.placed?.length;

/** Units of material a cost comes to. */
export const costUnits = (cost: readonly Cost[]) => cost.reduce((n, c) => n + c.n, 0);
/** Seconds it takes to put one unit of a recipe's materials in place, at the golem's pace. */
export const unitTime = (r: Recipe) => (r.dur ?? BUILD_DUR) / Math.max(1, costUnits(r.cost));
/** What a recipe costs in raw-material units (crafted materials weigh what they cost to make): the build menu's cost sort. */
export const costTotal = (r: Recipe) => Math.round(r.cost.reduce((s, c) => s + c.n * rawValue(c.item), 0) * 100) / 100;

/**
 * Authored (area-builder) prop kinds that may be deconstructed, and what they
 * refund: the full cost of a recipe, or an explicit refund. Built props are
 * always deconstructable (they remember what they cost); an authored prop only
 * if its kind has a row here. Every kind a recipe builds is in it already (but for a `fixture`), so a
 * new buildable is deconstructable everywhere it appears (the dungeon's torches,
 * braziers, workbench, tables, chairs and banners) with no extra row.
 */
export type SalvageRow = { recipe: string } | { refund: Cost[] };
/** Authored kinds that no recipe builds but may still be taken apart: the looted stores' racks, so the room can be cleared and used. */
export const EXTRA_SALVAGE: Record<string, SalvageRow> = {
  storerack: { refund: [{ item: "planks", n: 2 }] },
  storerack_fallen: { refund: [{ item: "planks", n: 1 }] },
};
export const AUTHORED_SALVAGE: Record<string, SalvageRow> = (() => {
  const t: Record<string, SalvageRow> = {};
  for (const [id, r] of Object.entries(RECIPES)) if (!r.fixture && !(r.prop in t)) t[r.prop] = { recipe: id };
  return { ...t, ...EXTRA_SALVAGE };
})();

/** The recipe that builds a prop kind (first match), for built props saved before recipes were recorded. */
export const recipeForProp = (kind: string) => Object.keys(RECIPES).find((id) => RECIPES[id].prop === kind);

/** How far (in tiles, Chebyshev) a builder may stand from a thing to take it apart. Placing a blueprint has no such limit. */
export const BUILD_REACH = 2;
/** Seconds of work to take a prop apart. */
export const DECONSTRUCT_DUR = 0.9;
