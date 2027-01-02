// Procedural art regression for EVERYTHING the art modules draw, captured
// before art.ts was split into src/game/art/* (tests/art.test.ts only covers
// the pre-registry legacy sprites and the dungeon bake). Every PROP_ART kind
// (4 variants x alt), every ITEM_ART icon, the tile-standing sprites, glyph
// patterns and the full surface bake go through the recording fake canvas and
// are compared with golden draw-call trace hashes.
//
// Its own file on purpose: node --test runs each file in a fresh process, so
// the shared sprite cache starts empty and the traces don't depend on which
// other tests ran first. Keep the order of the tests below.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas, resetTrace, traceHash } from "./support/fakeCanvas";
installFakeCanvas();
import { PROP_ART, propSprite } from "../src/game/art/props";
import { TOWN_PROP_ART } from "../src/game/art/propsTown";
import { FOLK_PROP_ART } from "../src/game/art/propsFolk";
import { VILLAGE_ART } from "../src/game/art/propsVillage";
import { GOBLIN_PROP_ART } from "../src/game/art/propsGoblin";
import { HOME_ART } from "../src/game/art/homeFittings";
import { SANCTUM_PROP_ART } from "../src/game/art/propsSanctum";
import { QUARRY_PROP_ART } from "../src/game/art/propsQuarry";
import { WAY_PROP_ART } from "../src/game/art/propsWay";
import { ITEM_ART, itemIcon } from "../src/game/art/items";
import { rubbleSprite, pillarSprite, doorSprite, barsSprite, bakeRegion } from "../src/game/art/tiles";
import { buildSurface } from "../src/game/surface";
import { makeCanvas } from "../src/game/util";
import type { ItemId } from "../src/game/content/items";

// items: the two books left the game, and this list (no other icon moved). Before that, updated deliberately for the crown's retexture (its main stone is the High-Grade Ruby now); with the old
// crown swapped back in the list still hashes to the previous "6253c0e8", so no other legacy icon moved.
// props and tiles: updated deliberately for the dungeon audit (docs/world/dungeon-audit.md).
// Compared pixel for pixel with the art as it was: of the prop sprites only `bed` and `brazier` differ
// (props was "e4c643ed"), and of the tile sprites only the cracked wall, redrawn as a stretch of the wall it
// stands in (tiles was "5eb324bb"); rubble, both pillars, the door and the bars are untouched.
// The entrance update (v14): props (was "9ff9b39a"): `buriedgate`, `forge`, `anvil`, `weaponrack` and
// `armorstand` were redrawn and eleven kinds added (ironore, toolboard, runetable, clayvat, husk, staffrack,
// wallhooks, armorpile, stairfoot, stairfall, stairlight); the 123 other sprites hash as before. surface (was
// "c332aec8"): only tiles inside 46-50,56-62 differ, where the round hollow and hump over the buried stair
// were taken out (compared pixel by pixel against the bake as it was).
// The rock and stair retexture (docs/art/rocks-and-stair.md): props (was "b2f6aee3"):
// compared sprite by sprite with the tree as it was (trace hash per kind, six variants, both states), exactly six
// kinds differ, all redrawn on purpose: `rock`, `ironore`, `boulder` and `outcrop` (cut stone instead of two
// ellipses, art/rocks.ts), `stairfoot` (the flight's own steps) and `buriedgate` (the fall as boulders at dig
// stage 3; stages 4 and 5, the breach and the open stair, are variants this list does not reach and are pinned
// in tests/rockArt.test.ts). The 135 other sprites hash as before, and no kind was added or removed. surface:
// unmoved, as it must be: the bake holds no props, and no tile of the surface changed (0 of 6912 differ).
// The stair below, with depth (docs/art/stair-depth.md): props (was "a5f81c69"): compared sprite by sprite with the tree
// as it was (pixel hash per kind, six variants, both states), no sprite that was there changed; `stairfoot` was
// removed and `stairpost` and `staircheek` added, which is all that moved this hash. surface: unmoved (0 of 6912
// tiles differ).
// The tree and stump retexture (docs/art/trees-and-stumps.md): props (was "694d07cd"): compared sprite by sprite with
// the tree as it was (trace hash per kind, six variants, both states), exactly two kinds differ, both redrawn on
// purpose: `tree` (with its felled "taken" stump, which `towntree` shares) and `stump`. The 145 other sprites hash as
// before, and no kind was added or removed. surface: unmoved (the bake holds no props). Their own golden is in
// tests/treeArt.test.ts.
// The market square retexture (docs/art/market-square.md): props (was "8a1fa652"): compared sprite by sprite with the
// tree as it was (trace hash per kind, six variants, both states), 11 of 147 kinds differ, all redrawn on purpose:
// `barrel`, `crate` and `sack` (in this list), and the town's `rune_lamp`, `rune_sconce`, `marketcross`, `stall`,
// `wagon`, `noticeboard`, `bannerpole` and `planter` (not in it). No kind was added or removed. surface: unmoved
// (this bake leaves the west road and the town out).
// The golem retexture: items were updated deliberately for the iron arm's icon, redrawn to match the arm as worn.
// With the old `arm` function swapped back in, the list still hashes to the previous "94b2678e".
// The buried stair retexture (docs/art/stair-fall.md): props (was "4daca0f7"): compared sprite by sprite with the
// tree as it was (trace hash per kind, six variants, both states), of 150 comparisons (every prop kind, the halls'
// rubble tiles and both builders' map data) exactly three differ, all redrawn on purpose: `buriedgate`, `rockpile`
// and `stairfall`.
// The buried stair in twelve looks (docs/art/stair-fall.md): props (was "2c9d7bca"): compared sprite by sprite with
// the tree as it was, only `buriedgate` differs.
// The item icon retexture: every icon but the iron arm, aether core, silver goblet and old coin was redrawn
// (art/items.ts), so this golden was updated deliberately.
// The halls retexture (docs/art/halls.md): props (was "167b0bf6"): `candles` only (burnt stubs on an iron dish). tiles (was
// "c9958a0"): `pillarSprite` only: a moulded capital, fluted shaft and plinth, cracked and mossed at the foot; rubble,
// cracked wall, door and bars are as they were. items, glyphs and surface: unmoved.
// The dungeon object retexture: DUNGEON_PROP_ART redrawn (props was "962fbc20"); cracked wall, doorSprite and barsSprite
// redrawn with pillarSprite untouched (tiles was "dc1ebb23"); shared translucent puddle decal redrawn, also improving
// surface mud puddles (surface was "6b2c4609"). items and glyphs are unmoved.
// The Westwake retexture (docs/art/westwake.md): props (was "647b849b"): compared sprite by sprite with the tree as it was
// (pixel hash per kind, six variants, both states, albedo and emissive), 54 of 159 kinds differ, all redrawn on purpose and
// none resized; of the kinds in this list only `torch_post` is among them. items, tiles, glyphs and surface: unmoved.
// Trees come back (docs/world/regrowth.md): props (was "c4fddf1"): one kind added, `youngtree`; with it taken out of the
// registry the list hashes as before, so no other sprite moved (`sprout` draws the sapling's own art).
// The glyphs left the game: `pedestal` and the four glyph stones went from the lists, and the glyph patterns' own golden
// with them. props was "5c0ac650", items was "f9ec975d"; compared sprite by sprite with the tree as it was (trace hash per
// kind), the 248 other props and 61 other icons are the same. tiles and surface: unmoved.
const GOLDEN = { props: "9a7c1d7a", items: "3055628b", tiles: "e9c5204c", surface: "78d887b0" };

test("every PROP_ART sprite is pixel-identical", () => {
  resetTrace();
  // The surface's and the dungeon's sprites, in registry order. The market town's kinds were added after them
  // (art/propsTown.ts, checked in tests/town.test.ts) and are left out here, so this golden never has to move. So were
  // (`stonewall` is no picture of its own but a tile of the ground's bake: tests/wallRise.test.ts.)
  // the works' (art/propsSanctum.ts, checked in tests/manaWorks.test.ts) and the quarry's (art/propsQuarry.ts, tests/quarry.test.ts), and the wayside's (art/propsWay.ts, tests/roads.test.ts).
  for (const k of Object.keys(PROP_ART)) { if (k in TOWN_PROP_ART || k in FOLK_PROP_ART || k in VILLAGE_ART || k in HOME_ART || k in GOBLIN_PROP_ART || k in SANCTUM_PROP_ART || k in QUARRY_PROP_ART || k in WAY_PROP_ART || k === "stonewall") continue; for (let v = 0; v < 4; v++) for (const alt of [false, true]) propSprite(k, v, alt); }
  assert.equal(traceHash(), GOLDEN.props);
});

test("village goods, waymarks and fittings have registered sprites", () => {
  for (const kind of Object.keys(WAY_PROP_ART)) for (const variant of [0, 1]) assert.ok(propSprite(kind, variant, false), kind);
  for (const kind of Object.keys(VILLAGE_ART)) for (const variant of [0, 1, 2]) assert.ok(propSprite(kind, variant, false), kind);
});

// The icons that existed before crafted materials, runes and slot silhouettes, in their original registry order.
// Items added since have their own golden below (tests/gearArt.test.ts); this one must never move.
const LEGACY_ITEMS: ItemId[] = ["chisel", "arm", "key", "core", "schematic", "crown", "goblet", "coin", "wood", "stone", "basket"];

test("every ITEM_ART icon is pixel-identical", () => {
  resetTrace();
  for (const id of LEGACY_ITEMS) itemIcon(id);
  assert.equal(traceHash(), GOLDEN.items);
  assert.ok(LEGACY_ITEMS.every((id) => id in ITEM_ART));
});

test("tile sprites (rubble, cracked wall, pillars, door, bars) are pixel-identical", () => {
  resetTrace();
  for (let v = 0; v < 3; v++) for (const cracked of [false, true]) rubbleSprite(v, cracked);
  for (let v = 3; v < 6; v++) rubbleSprite(v, true);
  pillarSprite(false); pillarSprite(true); doorSprite(); barsSprite();
  assert.equal(traceHash(), GOLDEN.tiles);
});

test("surface background bake is pixel-identical", () => {
  resetTrace();
  // The wild as it was before the town: the old road west (cut last in the builder, with no rng) is left out, so
  // this golden proves that adding the road and the town's tile styles moved no pixel of the existing surface.
  const s = buildSurface({ westRoad: false });
  const c = makeCanvas(s.w * 16, s.h * 16);
  bakeRegion(c.ctx, s, 0, 0, s.w - 1, s.h - 1);
  assert.equal(traceHash(), GOLDEN.surface);
});
