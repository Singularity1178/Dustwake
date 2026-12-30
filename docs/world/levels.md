# Levels: the ground under the world

> Index: [docs/index.md](../index.md). Code: `content/levels.ts` (the table and the arithmetic), `underOne.ts` (floor 1, with the dungeon in it), `deep.ts` (floor 2), `ground.ts` (rock laid as it is dug), `sim/shafts.ts` (ladders between levels), `world/overhead.ts` (what is above). Tests: `tests/levels.test.ts`, `tests/shafts.test.ts`, `tests/ground.test.ts`. Related: [the vision](../overview/vision.md), [the quarry](quarry.md), [mining](../sim/mining.md), [areas](areas.md).

The world is in floors:

| Level | Area | What it is |
|---|---|---|
| 0 | `surface` | The land: the ruins, Westwake, the villages, the country |
| 1 | `dungeon` | Underground floor 1. Rock, the dungeon (the sanctum's halls and works), and whatever is dug |
| 2 | `under2` | Underground floor 2, "the deep". Rock, the old quarry, and whatever is dug |

## The rule: 1:1

**A tile lies exactly under the tile above it.** One step on one level is one step on every other. Nothing is scaled, squeezed or moved to fit, and no level is a place "somewhere else" that a door happens to lead to.

So:

- Going down a shaft and up another a hundred tiles west puts you a hundred tiles west on the surface. A tunnel can go under a wall, a river or a town.
- What is on one level is a reason for what is under it. Mana crystals grow in the deep under the mana reserve, because that is where the mana has soaked down. The deep is wet under the garden's spring.
- Something that opens in a ceiling opens at that very tile in the floor above.

## The rule: one floor at a time

**The order is always the surface, then the dungeon's floor, then the quarry's floor.** A ladder down from the surface comes out on the dungeon's floor, even where there is no dungeon. Another ladder from there goes down to the quarry's floor. It is the same going up. No ladder ever skips a floor, wherever it is built.

## The rule: a structure is a place on its floor

**The dungeon is part of underground floor 1, not a map of its own.** So is the quarry on floor 2, and so is whatever is built underground later. A floor is one map, as wide as the land:

- You can tunnel out of the dungeon through any wall and go on mining. You can dig in from the rock, through any wall, into any room. Nothing loads and nothing is crossed on the way.
- **No room is protected.** Every wall of the dungeon gives to a pick, the throne hall's and the treasury's too. Its dressed masonry is only slower than rock ([mining](../sim/mining.md)). A pick would clear the ways that are blocked in any case.
- The rock round a structure is generated as it is dug, like the rest of the floor. Only the ground the structure stands in is laid from the start.

## How it is kept

- `LEVELS` (`content/levels.ts`) has a row per level's area: how deep it is, and the world tile its own (0, 0) lies at. World tiles are the surface's tiles. All three have the same size and the same coordinates: tile (x, y) of one is under tile (x, y) of the other. If the land grows, they grow with it.
- `toWorld`, `fromWorld`, `above` and `below` are the only arithmetic. Do not write an offset by hand.
- `above` and `below` only ever look one floor away.
- **Placing the dungeon.** It is drawn on a sheet of its own, 72 by 76 tiles (`map.ts: buildDungeon`), and `buildUnderOne` sets the sheet down at `DUNGEON_AT`, under the ruins. Two tiles of masonry go with every room; the rest of the sheet is left as rock. Prop ids still name the tiles of the drawing. Positions are world tiles: `fromHalls` and `underHalls` convert.
- The dungeon is a zone (`DUNGEON_ZONE`), so walking in out of a tunnel names it, and orders say "DUNGEON FORGE". `inDungeon` says whether a tile is on its ground.
- The area kept the id `dungeon` from when it was only that, as the overworld kept `surface`.
- `tests/levels.test.ts` holds the ways between the levels to the rule: both ends must lie at the same place in the world.
- The one way that is not straight up is the old stair, which is a flight with a length: it comes out where its top is.

## Ladders

Anybody who can build can join two levels anywhere (`sim/shafts.ts`). **LADDER DOWN** and **LADDER UP** cost 6 wood and 2 stone, and either end can be the one that is built.

- A ladder is two props on the same world tile, one on each level, and nothing else is saved. Which end belongs to which, and the way between them, are worked out from where they stand.
- It goes one floor. Coming out underground, from above or below, needs only rock or free floor, and digs its own way out. Coming up on the surface needs open ground or clear floor. The floor of a house will do, and is a way into it ([buildings](buildings.md)); under a wall or a piece of furniture will not.
- Leave the tile in front of it free, on both levels. It is climbed from the south.
- While either end is broken it is shut. Take one end apart and the other goes too. The hole stays.
- Workers, orders and anybody in pursuit use it like a stair or a door, since it is an ordinary portal.

## The rock is laid as it is dug

Floors 1 and 2 are as wide as the land, over ten million tiles each, and nearly all of that is rock nobody will see. So they are not generated whole (`ground.ts`):

- A new level holds plain rock (tile 0) and nothing else. Only the ground the dungeon or the quarry stands in is laid by its builder.
- When a tile is dug, or somebody lands or walks in, the 64 by 64 blocks within 48 tiles of them are laid: veins, hollows, the look of the rock (`Area.layAround`).
- A block depends on the level's seed and its own place, and on nothing else. The ground is the same whoever opens it and in whatever order.
- A save keeps the numbers of the blocks play has laid, and what was changed in them. Saving looks only at those blocks.
- Anything that goes over every tile of an area should use `Area.eachTile`, which passes over what is not laid.

## Knowing where you are

Out in the rock, on floor 1 or 2 (not in the dungeon's own rooms), the game says what you have come to be under: "You are under the mana reserve", "You are under Westwake". A place on the surface is named only if the golem has been there.

## Not there yet

- **Enemies that tunnel.** The rock can be [mined](../sim/mining.md) and the levels line up, so what is missing is somebody who does it.
- **More levels.** Another is a row in `LEVELS` and a builder.
