# Fallen stone in the halls

> Index: [docs/index.md](../index.md).

## Where it lies
Every fall is `T.RUBBLE`. Some block the way: between the throne and great halls, in the corridor east of the great hall, and at the head of each of the two long corridors. The others are loose falls under a broken roof, beside broken pillars, mid-span in wide rooms and where water seeps.

The halls' are listed in `HALL_FALLS` (`map.ts`), in the halls' own tiles. The [works'](sanctum.md) are in `WORKS_FALLS` (`works.ts`), in the drawing's tiles. One of those shuts the gallery from wall to wall, and the quarry's door with it. (The [old quarry](quarry.md) has its own, `QUARRY_FALLS` in `deep.ts`. Whole walls can be dug too: [mining](../sim/mining.md).) `tests/rubble.test.ts` and `tests/works.test.ts` hold that none lies on a prop, item or person, and that nothing is cut off but what is meant to be.

## Breaking it up (`sim/rubble.ts`)
The attack with a pick head on the arm works one tile per blow, the nearest in reach. A tile takes `RUBBLE_HP` (5) work and a punch does 1 + the pick bonus: three punches with a plain head, two with a fine one. A slam does three times that, so one clears it. A cleared tile becomes floor. It yields no stone.

`AreaData.deepFalls` never gives. Only the surface stair's passage is one, since it is dug from above. (Until v54 the falls at the head of the long corridors and on the kitchen's east side were too, for want of anything behind them.)

A fall that lies on a [mana line](../sim/mana.md) stops it until the fall is cleared.

## Art
Only the stair's fall lies in earth (`gateEarthSprite`). `hallFallSprite` (`art/fall.ts`) draws the same rock clean, bare on the floor, shaped by how many neighbouring tiles are rubble and split smaller by each blow. The stair's own fall keeps `gateRubbleSprite`. Floor styles, the throne runner and grit decals lie underneath.
