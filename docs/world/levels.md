# Levels: the ground under the world

> Index: [docs/index.md](../index.md). Code: `content/levels.ts` (the table and the arithmetic), `deep.ts` (the second level's ground), `sim/shafts.ts` (ladders between levels), `world/overhead.ts` (what is above). Tests: `tests/levels.test.ts`, `tests/shafts.test.ts`. Related: [the vision](../overview/vision.md), [the quarry](quarry.md), [mining](../sim/mining.md), [areas](areas.md).

The world is in floors:

| Level | Area | What it is |
|---|---|---|
| 0 | `surface` | The land: the ruins, Westwake, the villages, the country |
| 1 | `dungeon` | Underground floor 1. The sanctum's halls and works |
| 2 | `under2` | Underground floor 2, "the deep". Rock, the old quarry, and whatever is dug |

## The rule: 1:1

**A tile lies exactly under the tile above it.** One step on one level is one step on every other. Nothing is scaled, squeezed or moved to fit, and no level is a place "somewhere else" that a door happens to lead to.

So:

- Going down a shaft and up another a hundred tiles west puts you a hundred tiles west on the surface. A tunnel can go under a wall, a river or a town.
- What is on one level is a reason for what is under it. Mana crystals grow in the deep under the mana reserve, because that is where the mana has soaked down. The deep is wet under the garden's spring.
- Something that opens in a ceiling opens at that very tile in the floor above.

## How it is kept

- `LEVELS` (`content/levels.ts`) has a row per level's area: how deep it is, and the world tile its own (0, 0) lies at. World tiles are the surface's tiles. The dungeon's row is worked out from the constant that already placed it under the ruins (`DUNGEON_TO_SURFACE`).
- `toWorld`, `fromWorld`, `above` and `below` are the only arithmetic. Do not write an offset by hand.
- The deep has the same size and the same coordinates as the surface: tile (x, y) of one is under tile (x, y) of the other. If the land grows, it grows with it.
- `tests/levels.test.ts` holds the ways between the levels to the rule: both ends must lie at the same place in the world.
- The one way that is not straight up is the old stair, which is a flight with a length: it comes out where its top is.

## Ladders

Anybody who can build can join two levels anywhere (`sim/shafts.ts`). **LADDER DOWN** and **LADDER UP** cost 6 wood and 2 stone, and either end can be the one that is built.

- A ladder is two props on the same world tile, one on each level, and nothing else is saved. Which end belongs to which, and the way between them, are worked out from where they stand.
- Going down needs only rock or free floor underneath. Going up needs open ground: nobody comes up inside a wall or under a house.
- Leave the tile in front of it free, on both levels. It is climbed from the south.
- While either end is broken it is shut. Take one end apart and the other goes too. The hole stays.
- Workers, orders and anybody in pursuit use it like a stair or a door, since it is an ordinary portal.

## Knowing where you are

On floor 2 the game says what you have come to be under: "You are under the mana reserve", "You are under Westwake". A place on the surface is named only if the golem has been there.

## Not there yet

- **Level 1 outside the sanctum.** The dungeon's map is 72 by 76 tiles, and round it level 1 is taken to be solid rock. A shaft sunk from open country passes through it to the deep. Making level 1 as wide as the world is the next step for a base dug elsewhere.
- **Enemies that tunnel.** The rock can be [mined](../sim/mining.md) and the levels line up, so what is missing is somebody who does it.
- **More levels.** Another is a row in `LEVELS` and a builder.
