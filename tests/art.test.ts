// Procedural art regression: renders every pre-existing prop sprite variant,
// item icon and the full dungeon background bake through a recording fake
// canvas, and compares the draw-call trace hash with a golden value captured
// from the original `switch`-based art.ts (before the registry refactor).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas, resetTrace, traceHash } from "./support/fakeCanvas";
installFakeCanvas();
import { propSprite } from "../src/game/art/props";
import { itemIcon } from "../src/game/art/items";
import { bakeRegion } from "../src/game/art/tiles";
import { buildDungeon } from "../src/game/map";
import { makeCanvas } from "../src/game/util";
import type { ItemId } from "../src/game/content/items";

/** Prop kinds that existed before this change (sprite keys in art/props.ts). */
const LEGACY_PROPS = [
  "torch", "banner", "chains", "bookshelf", "shelfrow", "shelf_fallen", "table", "lectern", "chair", "chair_fallen",
  "bed", "footlocker", "weaponrack", "limbrack", "armorstand", "barrel", "crate", "sack", "statue", "statue_fallen",
  "throne", "maptable", "altar", "pew", "workbench", "forge", "anvil", "cradle", "slab", "parts", "hearth",
  "longtable", "bench", "chest", "pot", "brazier", "fountain", "mushrooms", "skeleton", "candles",
  "ladder", "bucket",
];
const LEGACY_ITEMS: ItemId[] = ["chisel", "arm", "key", "core", "schematic", "crown", "goblet", "coin"];

// bake: updated deliberately for the collapsed SURFACE GATE (map.ts): the
// corridor's floor style became spilled earth, two rubble tiles at the corridor
// mouth, and 39 entrance decals appended after the procedural pass (all within
// tiles x 32-39, y 46-49). Everything else in the dungeon is unchanged
// (was "558f8993").
// items: updated deliberately for the crown's retexture (its main stone is now the High-Grade Ruby, set in the
// band): with the old crown function swapped back in, this list still hashes to the previous "6cae5365", so
// no other legacy icon moved.
// props and bake: updated deliberately for the dungeon audit (docs/world/dungeon-audit.md).
// Compared pixel for pixel with the art and the builder as they were before it:
//   props (was "9b046139"): of every prop sprite only `bed` (no black band across the unmade cot; two new
//     variants with the head to the south) and `brazier` (a tripod that shows on dark tiles) differ.
//   bake (was "c475d9be"): only the cracked wall's two tiles and the six round them differ (it bakes as wall
//     mass now: tiles 46-48,9-12), and tiles 32-33,48-50 and 38,48-50, where three root decals at the SURFACE
//     GATE were moved off the top of the south wall. The 667 other decals are where they were: the throne
//     hall's pillars were re-spaced without disturbing the scatter (map.ts).
// The entrance update (v14) redrew the artificery's smelter and anvil and the armory's rack and stand, and laid
// the stair up to the surface. Checked against the tree as it was, sprite by sprite and pixel by pixel:
//   props (was "4dffe010"): of the legacy sprites only `forge`, `anvil`, `weaponrack` and `armorstand` differ
//     (the town keeps the old rack and stand as `shoprack` / `shopstand`).
//   bake (was "21fe34d"): 35 tiles differ, all meant to: the stair (tiles 34-37,50-55 and the two wall tiles
//     beside its last row: steps under the fall, where there was earth and wall) and the six decals added to the
//     two rooms (scorch 5-6,40-41; chalk and paper 6,8,9,44; fallen weapons 65,8 and 63,9).
// The rock and stair retexture (docs/art/rocks-and-stair.md) gave the flight in the
// halls the same steps as its head and its foot (art/stairs.ts). Checked against the tree as it was, pixel by
// pixel:
//   bake (was "d198b0dd"): 24 tiles differ, the stair's own (34-37,50-55) and nothing else; no tile, style or
//     decal changed, only how a stair tile is drawn.
//   props: unmoved. None of the legacy sprites was touched (the rocks and the stair's props came later).
// bake: updated deliberately for the stair below, redrawn with depth (docs/art/stair-depth.md): compared tile by tile
// with the bake as it was, 32 tiles differ, all within x 34-37, y 48-55: the passage's own 24 (two rows of flags,
// then the flight with its cheek walls) and the earth laid at its mouth, where the stair's foot used to be drawn.
// The other 4000 tiles are unchanged (was "e5a0da2e").
// The market square retexture (docs/art/market-square.md): props (was "e200e828"): compared sprite by sprite with the
// tree as it was (trace hash per kind, six variants, both states), of the legacy sprites only `barrel`, `crate` and
// `sack` differ. items and bake: unmoved.
// The lighting and shadow pass (docs/view/lighting.md): bake (was "6623af73"): the ambient occlusion at the foot of
// and beside wall mass reaches further and eases out more softly (art/tiles.ts: AO_FOOT, AO_SIDE), and inner corners
// (wall on the diagonal only) are shaded. Only floor pixels within 8 px of a wall change; walls, styles and decals
// are as they were. props and items: unmoved.
// The golem retexture: items were updated deliberately for the iron arm's icon, redrawn to match the arm as worn.
// With the old `arm` function swapped back in, the list still hashes to the previous "7dcab441".
// The buried stair retexture (docs/art/stair-fall.md): bake (was "7d0d49ac"): compared pixel by pixel with the
// bake as it was, 29 tiles differ, all within x 33-38, y 47-52: the earth spilled round the gate (`earthspill`
// decals, now the same clods as lie under the fall). No tile, style or decal moved. props and items: unmoved.
// The item icon retexture: every icon but the iron arm, aether core, silver goblet and old coin was redrawn
// (art/items.ts), so this golden was updated deliberately.
// The halls retexture (docs/art/halls.md): bake (was "66544fce"): every dungeon floor and wall is repainted (art/halls/:
// a paving and a masonry per room, coping along the wall tops) and the decals are the halls' own; the grid, the tile
// plan and the styles' meanings elsewhere are as they were. props (was "108afa11"): `candles` is an iron dish of burnt
// stubs, a different sprite size; no other legacy sprite moved. items: unmoved.
// The dungeon object retexture: every dungeon prop in DUNGEON_PROP_ART (plus shared quench/coalbin in propsTown.ts)
// was redrawn to match art/halls/* and pillarSprite, and shared decals (puddle, weapon, books, bars_broken, door_open)
// plus prop/decal placements in map.ts (throne seated on dais, library puddles clear of holes, etc.) were updated.
// Pickable items and pillarSprite are untouched (props was "5a4f230d", bake was "4211ae3c").
// The works (docs/world/sanctum.md): bake (was "a1cf683f"): the map grew to the north, so the trace is a new one. Compared
// pixel by pixel with the bake as it was, the halls 20 rows further down: 73 of their 4032 tiles differ, all where they
// were changed on purpose (the heads of the two long corridors, now open under their falls; the wall behind the quarry;
// grit under the three falls that give now; two drains and the barracks' banner, set on their tiles). props and items:
// unmoved.
// The glyphs left the game: `pedestal` and the four glyph stones went from the two lists. props was "7f40f9e8", items was
// "207d5142"; compared sprite by sprite with the tree as it was, no other one moved. bake: unmoved.
// Wall tops in their own material (art/topStuff.ts): bake (was "55c3acac"): compared pixel by pixel with the bake as it
// was, 426 tiles differ, only in wall tiles and the tops over them, and only of the rough stone, gaol, garden rock and
// firebrick walls. props and items: unmoved.
const GOLDEN = { props: "b13ea1f0", items: "69d77662", bake: "4b6a78c3" };

test("legacy prop sprites are pixel-identical", () => {
  resetTrace();
  for (const k of LEGACY_PROPS) for (let v = 0; v < 4; v++) for (const alt of [false, true]) propSprite(k, v, alt);
  assert.equal(traceHash(), GOLDEN.props);
});

test("legacy item icons are pixel-identical", () => {
  resetTrace();
  for (const id of LEGACY_ITEMS) itemIcon(id);
  assert.equal(traceHash(), GOLDEN.items);
});

test("dungeon background bake is pixel-identical", () => {
  resetTrace();
  const d = buildDungeon();
  const c = makeCanvas(d.w * 16, d.h * 16);
  bakeRegion(c.ctx, d, 0, 0, d.w - 1, d.h - 1);
  assert.equal(traceHash(), GOLDEN.bake);
});
