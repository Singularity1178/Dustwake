# The going: terrain underfoot

> Index: [docs/index.md](../index.md). Code: `content/terrain.ts` (the numbers), `sim/terrain.ts` (`groundSpeed`, `groundCost`), `sim/navigation.ts` (planning). Tests: `tests/terrain.test.ts`.

Grass, earth and mud drag a little on whoever walks them, and walkers keep to streets, lanes and paths where that is not much farther.

## The rule

People use the roads. Rough ground slows a walker **slightly** (never below four fifths), and a way is planned to keep to paving and paths when the way round is reasonable, and to cut across when it would be silly.

| Going | Ground | Speed | Planning cost |
| --- | --- | --- | --- |
| paved | paving, metalled road, boards, every indoor floor | 1 | 10 |
| path | a worn path (`Trail`, over any natural ground) or an earth lane | 0.95 | 11 |
| earth | bare dirt and earth | 0.95 | 14 |
| turf | grass, moss | 0.9 | 16 |
| litter | fallen leaves | 0.86 | 17 |
| mud | wet mud | 0.8 | 20 |

Cost is stronger than speed on purpose: at the speed ratios alone a walker would hardly ever go a step out of its way. A walker goes round by paving up to about 1.6 times as far as straight across grass (16 to 10), and no further.

Water, thicket, rubble and walls are solid, so they have no going. Tall grass and ferns are decoration and add nothing.

**Telling a lane from a bare patch.** Westwake's back lane and its alleys are painted with the same `FS.DIRT` as the bare patches in its meadow, and a gravel road with the same `FS.EARTH` as a rocky hillside. Both walk the same (0.95). For planning, earth that runs unbroken for `LANE_RUN` (8) tiles along a row or a column counts as a lane (cost 11); a patch is only a little better than the grass round it (14), so walkers do not zigzag from one bare spot to the next. A wide earth yard counts as trodden too. A gravel road running at an odd angle may not have runs that long; it is then merely earth, and still better than grass.

**Villages' paths and the hunters' trail** are `Trail` overlays (`map.ts`), not floor styles: a tile whose centre is within the path's half width plus 4 px of its line is path.

Both numbers come from the floor style and the trails only, which never change in play. So they can be cached, and a replay or a loaded save agrees.

## Who it slows

`groundSpeed(area, x, y)` multiplies the walking speed of the golem (walking and sprinting; not under noclip), townsfolk and the watch (and a guard's lunge), goblins, skeletons, Westwake's labour golems, and workers under orders, near or far (`walkTo`: rough ground spends more of the step's budget, so a walk far off takes as long as one in view).

**Beasts are exempt:** deer, wolves, sheep and slimes are at home on rough ground. Wolves never go for the golem and deer outrun it anyway, so no chase turns on it. Anyone who chases and is chased on the same ground (the watch, goblins, skeletons, the golem) is slowed by the same share, so who gains on whom is as before.

The little steps of giving way (`sim/jobs.ts: giveWay`, `sim/construct.ts: stepOut`) and shopkeepers behind their counters are not scaled. Estimates of how long a walk takes (`sim/folk.ts: settle`, `walkHome`) are straight-line guesses that only place people nobody has been watching; they take no account of the going.

**Any new walker** multiplies its speed by `groundSpeed` where it moves. With a budget of px per step: `step = min(dist, budget * pace)`, then `budget -= step / pace`.

## Planning

- **Tiles.** A* pays `groundCost` for the tile stepped onto. The heuristic prices the whole way left as paving (the least cost), so it never overstates.
- **Regions.** The corridor (the region graph) leans the same way, gently: a hop into a region with a road in it (8 cells or more of paving, lane or path) counts 10, else 12. The tile search may also use the regions **beside** the corridor that have a road in them, or a road one sector to the side could never be taken.
- **Legs.** A leg of a long walk ends at whichever cell of its last region is cheapest to reach, which is on the road where one crosses it.
- **String pulling.** `smooth` replaces a run of the path with a straight line only if the ground under the line is, px for px, no rougher than under the path it replaces. Without that it cuts every corner of a road straight back over the grass. It learns which area it is on from the grid's own `free`, so every caller that passes `grid.free` gets this; a wrapped `free` gets the old, blind pulling.
- Chasers (`pursuitStep`) still go straight at their quarry when the line is clear.

## What it does and costs

Measured on 327 ways between places in Westwake, the share of the way (after string pulling) on paving, lanes and paths went from 69% to 88%, and on grass from 28% to 10%. Three long walks out to the villages went from 9 to 38% on roads and paths to 75 to 100%.

A plan within town costs about what it did (0.1 to 0.2 ms). A leg of a long walk over open country costs more, about 1.5 ms where it was 0.25 to 0.5: the search has grass to weigh against a road, and looks at more cells. A walker plans a leg once in every hundred tiles or so.
