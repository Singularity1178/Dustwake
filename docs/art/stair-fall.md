# The buried stair, retextured

> Index: [docs/index.md](../index.md). Follows [Rocks and the stair, redrawn](rocks-and-stair.md).

Art only: no prop, tile, footprint, id or saved field changed, so there is **no schema change and no migration**. The work it takes to dig the stair out is unchanged (8 earth, 8 stone); only how many pictures that work passes through has grown.

The stair is buried in rock with earth in the gaps, and both ends of it are drawn that way, in `art/fall.ts`.

- **Rocks** are the harvestable rocks' cut chunks (`art/rocks.ts`), under the same light and stone ramp, with a few squared blocks of the fallen vault. `paintRock` gained two options for this: `buried` (only what stands above that height shows) and `clip`.
- **Earth** is `soilColor`: small clods lit from the upper left. `bedRock` puts a rock in it: a shadow on what lies behind, earth banked over its foot and clinging to its upper faces.
- **Below**, the gate's rubble tiles (`inGateFall`) have their own sprites over a flat bed of earth, drawn before the shadow pass so it counts as ground. `rockpile`, `stairfall` and the `earthspill` decals match. Rubble elsewhere in the halls is unchanged.

## The stair head, look by look

The fill is drawn as an old one would settle: a packed, rooted cap of soil, then less earth the deeper the dig goes (water carries only fines down between the stones), ending in open, dark gaps and a little silt on the steps. The kerb is squared stones round a one-piece lintel.

| Look | What shows |
| --- | --- |
| 0 | A few crowns through the turf |
| 1, 2 | Packed earth, lowering round the same rocks; they reach right up to the lintel |
| 3 | The first course: boulders bedded in thick earth, with roots |
| 4 | The second course, sunk below the kerb, with less earth; the well's walls begin to show |
| 5 | The fill down to the stair: loose rock on the flight, up to the lintel |
| 6 to 10 | The flight cleared from the top step (south, nearest) downward, a step or so at a time |
| 11 | The open flight, silt in the corners and chips on the treads; the glyph wakes |

**Rocks on a stair.** From look 5 the stones are placed by how far down the flight they lie, not on a flat picture (`StairRock`, `dumped`, `stairPile`). Each sits on its step, between walls that close in as the flight descends (`wallInset`), shrinks and darkens with depth, and hides every step behind the front of the pile, so none can seem to hang over the well. `CLEARED` is the depth, in steps, that each of looks 5 to 10 is clear to, and `stairRow` maps it to a row of the sprite. The well is painted from a fixed seed, so the uncovered steps are identical from one look to the next.

## Looks and work

`content/digging.ts`: each `DigLayer` says how many `looks` it passes through (earth 2, stone 8), spread evenly over its `work`, and `digOpenStage` is the one past the last. Changing `work` rebalances the dig without touching the art. With 8 work for 8 stone looks, every plain stroke changes the picture; a tool that clears two units a stroke skips every other one, and with less work than looks some are never seen. A different number of looks needs matching art (`CLEARED` has one depth per stone look after the first two).

`node scripts/rockPreview.mjs` renders every look and the passage below.
