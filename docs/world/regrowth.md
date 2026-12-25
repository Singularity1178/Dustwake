# Trees come back (v52)

> Index: [docs/index.md](../index.md). Code: `content/regrowth.ts` (the numbers), `sim/regrowth.ts` (the rules), `Area.growth` (`world/area.ts`). Tests: `tests/regrowth.test.ts`.

**The rule:** the world can never run out of wood. Wherever the builder planted a tree, one grows again, however it was taken. Rocks and iron stay as they were: gone for good.

## Where, and how many

A tree only ever comes back **where the builder planted one** (`Area.treeSlot`): the same spot, the same footprint, the same variant, and in the end the same prop under the same id (a grown tree leaves no diff in a save at all). So a wood recovers to what the land started with and can never outgrow it, and it grows on a footprint the land was already laid out round. `tree` and `towntree` grow back (`REGROWING`).

The scenery `sapling`s and the stumps standing in the woods are scenery still. They never grow and are counted in no wood: letting them would have overgrown the map.

## The stages

| Stage | What stands there | Lasts (game days) |
| --- | --- | --- |
| 0 | the stump, or bare ground if it was broken up | 3 to 6 |
| 1 | a sapling (`sprout`): no footprint, examined only | 3 to 5 |
| 2 | a young tree (`youngtree`): a 6 x 4 px stem, examined only | 4 to 7 |
| | the tree | |

So 10 to 18 days from the axe to the next timber. Every tree draws its own length for every stage from the world seed, its id and the day the stage began (`growthDays`), so a cleared wood comes back a few at a time, and the same world grows the same way. A stump that nobody breaks up rots away when the sapling comes.

Time is `world.day`, not `world.time`: the calendar, so a night's sleep or any other skip ([time](../engine/time.md)) counts. Growth runs in every loaded area, far from the golem or not, whatever [level of detail](../sim/lod.md) its actors are stepped at. A skip over several stages lands where the days would have.

## What holds it back

Checked at each step (`roomToGrow`); a tree with no room waits and tries again 0.25 days later.

- **The ground.** Open sky only (never indoors or underground), rooted in natural ground: not a road, paving, a floor or water. Ground that has been changed since the land was made (any tile under the footprint) is left alone.
- **The player's.** A [player zone](player-zones.md) over the footprint; anything built or planned there (a blueprint too), on its tile or over its footprint.
- **Things and people.** A body or a corpse on or right beside it, a dropped stack on it, a standing place or a road out.
- **The way through** (young tree and tree only). The trunk must not cut the ground round it into two pieces that each lead somewhere, nor shut anybody in (`closesAWay`: every place a golem could stand within 24 px, joined up without the trunk and with it). A sapling has no footprint, so it may come up in a passage and wait there as long as the passage is the only way.

The kingdom's [plots](kingdom.md) are ground marked out and not built: whatever trees the builder left in one grow back like any other until something is built there.

None of the trees of the land as made is held back by these rules.

## Clearing and working them

A sapling and a young tree are not in `HARVEST`: no order or Auto-Work ever picks one, and nothing waits on them. A blow of the golem's (punch or slam) that reaches one flattens it for nothing, and the spot starts over from bare ground, so clearing puts a tree off and never does away with it. That is how to make room to build where one has come up.

## Cost and saving

Nothing walks an area's props each tick. Taking a tree (felled, broken up, removed for any reason) notes its slot (`Area.vacated`); the next tick dates it (`Area.growth`), and from then on only the earliest due day is compared until something is due. At most 16 trees a tick move on in one area, so a long skip after a forest was cleared is caught up over a few seconds. A change touches the layout the way felling does: only the [sectors](overworld.md) round the tree.

A save holds `growth` for each area: `[tree id, stage, due day]`, sorted. The sapling or young tree itself is an ordinary built prop (`<tree id>~1`, `~2`). Loading a save from before v52 needs no rewrite: its stumps and missing trees are noted as the save is applied, and dated from the day it is loaded.

## Not in it

No planting of trees by the player, no orchards, no seeds spreading to new ground, and no felling of saplings for anything.
