# The halls retexture

> Index: [docs/index.md](../index.md). The place itself: [the sanctum](../world/sanctum.md).

The dungeon ("the halls") was an old map with one brick wall, one grid per floor and random litter. It is now painted
room by room, and each room shows what it was for and what twenty years did to it. Presentation only: the grid, the
tile plan, the falls, the door, the cracked wall and every item and prop id are as they were.

## Where it lives

- `content/halls.ts`: the halls' floor styles `HF` (40..59) and wall styles `HW` (60..79), kept clear of the surface and
  town styles in `content/tiles.ts`, and the fixed points the paving is set out from (`HALL_ANCHORS`).
- `art/halls/floors.ts`: one paving per room (polished slabs with inlay in the throne hall, rings of wedge stones round
  the translocation circle, rotted oak in the library, soot-black flags in the artificery, a processional way in the
  chapel, a rosette round the vestibule fountain, iron-strapped stone in the treasury, wet cobbles in the gaol,
  quarry tiles in the kitchen). Dust drifts over all of them (`settle`).
- `art/halls/walls.ts`: a face per room (pilasters, blind arches, signs cut in slate panels, wainscot, firebrick,
  niches, a frieze, iron bands, a peg rail, boarding, wet undressed stone, glazed dado) and the coping stones seen from
  above along every wall edge, so rooms read as built masonry. Water runs, spalling and moss are common to all.
- The shape of these walls, and where their coping goes, is [every wall's](../view/rendering.md#a-wall-has-one-shape) (`art/wallTop.ts`). Each style can be [built](../sim/building.md#walls).
- `art/halls/decals.ts`: inlays, rugs, the royal runner and dais, stains, fallen blocks and timber, rotted floor holes,
  webs, bones, straw, shards, wax, tally marks, drains and gutters. `art/decals.ts` hands these kinds over.
  Most of it can be cleaned away: a new kind of litter needs a row in `content/mess.ts` ([mess](../sim/mess.md)).
- `map.ts`: `HW`/`HF` assigned to rooms and passages; every wall takes the style of the room it faces; the dressing of
  each room is re-laid (see the comments there). Moved props keep their old ids.

## The works (v54)

The four rooms of [the works](../world/sanctum.md) are drawn the same way, by the same files, with styles of their own:

| Room | Floor | Walls |
|---|---|---|
| Mana reserve | `BASALT`: black six-sided blocks, a hair of old light in some joints | `RIBBED`: black stone between ribs, a socketed channel along it |
| Quarry head | `HEWN`: the living rock, cut level | `QUARRIED`: a cut face, scored by picks |
| Stores | `STORE`: big scraped flags | `LARDER`: plain big blocks, tally marks and hooks |
| Fungus garden | `PATH`: wet flags, moss in every joint; `BED`: black compost in furrows | `GROTTO`: living rock, wet and rooted, over a footing of brick |

What stands in them is in `art/propsSanctum.ts`. Mana is one colour everywhere, the violet of the rune circle, and how much of a thing glows is how much mana is in it: a whole crystal all through, a broken one not at all. Damaged ones are drawn as all damage is ([durability](../sim/durability.md)).

The halls' paving is set out from fixed points in the halls' own pixels. `AreaData.artAt` says where on the map those begin, so the paving did not change when the halls moved down it.

## Old saves

The grid did not change, so only furniture matters: MIGRATIONS[27] (save v28) sets a body down beside any new solid
footprint, inside its room. Saved state for the three props that were dropped (a ladder, a bucket, a shelf row) is
ignored on load, as for any prop that no longer exists. Props the player built are left where they are.

## Previewing

`node scripts/dungeonPreview.mjs` writes `.preview/dungeon/*.png`; see the script header for per-region arguments.
