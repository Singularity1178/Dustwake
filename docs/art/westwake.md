# The rest of Westwake, retextured

> Follows [The market square, retextured](market-square.md). Index: [docs/index.md](../index.md).

The second step of improving Westwake's textures: the props the market pass did not reach, out of doors and in the six
shops, redrawn in the same style. Art only. No prop, tile, style or decal was added, moved or resized, so there is no
schema change and no migration. A shared sprite is redrawn wherever it is used.

## What changed

| Drawn | Where |
| --- | --- |
| `well`, `waymark`, `milestone`, `keepstone` | `art/townYards.ts` |
| `fence` (2), `fence_v`, `haybale`, `trough`, `hitchpost`, `woodpile`, `coop`, `laundry` | `art/townYards.ts` |
| `golempad`, `yokerack`, `tallyboard`, `stonestack`, `timberstack`, `scaffold`, `crane`, `grindstone`, `ingots` | `art/townYards.ts` |
| `chimney`, `lantern`, `torch_post` (also in the wild, and as built by the golem), the board and arm of `shopsign` | `art/townYards.ts` |
| `counter`, `bar`, `goodshelf`, `displaycase`, `mannequin`, `clothrack`, `loom`, `mirror`, `screen` | `art/townFittings.ts` |
| `kegrack`, `roundtable`, `stool`, `stairs_up`, `fireplace`, `cellarhatch`, `questboard`, `trophy`, `crownplaque` | `art/townFittings.ts` |
| `smithforge`, `bellows`, `toolrack`, `shoprack`, `shopstand`, `shieldwall`, `armordisplay`, `dummy`, `gembench` | `art/townFittings.ts` |
| `runestand`, `candlestand` | `art/townFittings.ts` |

The material ramps and the shared parts (posts, beams, blocks, boards) are in `art/townKit.ts`.

## Left alone

Window glow, the painted devices on the shop signs, `quench` and `coalbin` (already redrawn with the dungeon's objects),
the painted buildings, the ground and its decals (setts, cobbles, crop plots, rugs), and the foliage shared with the wild.

## Goldens

One hash moved (`tests/artRegistry.test.ts`, props: `torch_post`). Sprite by sprite, 54 of 159 kinds differ (the ones
above) and none changed size or anchor.
