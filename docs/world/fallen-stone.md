# Fallen stone in the halls

> Index: [docs/index.md](../index.md).

## Where it lies
Every fall is `T.RUBBLE`. Blockages: between the throne and great halls, and the corridor east of the great hall. Loose falls are listed in `HALL_FALLS` (`map.ts`): under the throne hall's open roof, beside broken pillars, mid-span in wide rooms and where water seeps. `tests/rubble.test.ts` holds that none of them cuts off ground that would otherwise be walkable, or lies on a prop, item or person.

## Breaking it up (`sim/rubble.ts`)
The attack with a pick head on the arm works one tile per blow, the nearest in reach. A tile takes `RUBBLE_HP` (6) work and a punch does 1 + the pick bonus: three punches with a plain head, two with a fine one. A slam does three times that, so one clears it. A cleared tile becomes floor. It yields no stone.

`AreaData.deepFalls` never gives: the three falls closing ways to unbuilt places (top of each long corridor, the kitchen's east side) and the surface stair's passage, which is dug from above.

## Art
Only the stair's fall lies in earth (`gateEarthSprite`). `hallFallSprite` (`art/fall.ts`) draws the same rock clean, bare on the floor, shaped by how many neighbouring tiles are rubble and split smaller by each blow. The stair's own fall keeps `gateRubbleSprite`. Floor styles, the throne runner and grit decals lie underneath.
