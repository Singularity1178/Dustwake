# The market square, retextured

> Follows [Trees and stumps, redrawn](trees-and-stumps.md). Index: [docs/index.md](../index.md).

The first step of improving Westwake's textures: the market square (the red brick floor and what stands on it) and
the rune lamps. Art only. No prop, tile, style or decal was added, moved or resized, so there is no schema change and
no migration. A shared sprite is redrawn wherever it is used.

## What changed

| Drawn | Where | Also seen |
| --- | --- | --- |
| Brick basket weave (10 px blocks, bevelled bricks) and its edging course with corner blocks | `art/townGround.ts: weave` | the square only |
| `rune_lamp`, `rune_sconce` | `art/market.ts` | every paved street, door lamps, the Throne Road |
| `marketcross`, `stall` (4), `noticeboard`, `bannerpole` (2), `planter` (4), `wagon` (4) | `art/market.ts` | planters, banners and wagons elsewhere in town |
| `crate` (2), `barrel` (2), `sack` | `art/market.ts` | yards, shop interiors, the surface and the halls |
| the `straw` decal (stalks with shadows, and chaff) | `art/town.ts` | wherever straw lies |

Everything is lit from the upper left, outlined, and shaded in a ramp per material, as the rocks and trees are.

The lamp glass is deliberately dark in the sprite. The compositor adds a glowing pixel to its own lit colour, so a
pale glass burns out to a white square; a deep blue one reads as blue glass with a bright rune in it.

## Left alone

The setts round the square, the buildings facing it, the drain and grass tufts on the border, the golden
`runestand` in the shops, and window glow.

## Goldens

Two prop hashes moved (`tests/art.test.ts`, `tests/artRegistry.test.ts`). Sprite by sprite, 11 of 147 kinds differ
(the ones above). Tile by tile in the town, 203 tiles differ: the 171 of the square's brick and 32 outside it that
lie under straw. The tavern (30) and guild (9) differences are straw too. The dungeon bake is unchanged.
