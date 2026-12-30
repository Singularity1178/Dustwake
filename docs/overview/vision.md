# What the game is

> Index: [docs/index.md](../index.md). Related: [levels](../world/levels.md), [buildings](../world/buildings.md), [the sanctum](../world/sanctum.md), [the Empire in rough](../world/kingdom.md), [deferred work](../roadmap.md).

These are the owner's own statements of what the game is meant to be. Check a new feature against them before building it.

1. **The core is a dungeon management simulator that is also open world.** Neither half is a mode or a minigame of the other.
2. **The dungeon is a thing, but not the sole thing.** There is an entire world to consider while you run your dungeon. You might visit a kingdom and raid its supplies. You might leave this dungeon and make your own somewhere else.
3. **No exclusive spaces.** A place should not be a sealed level that can only be reached through one door and has nothing to do with what lies round it. It has a position in the world, other ways in (or a way to make one), and what happens there can matter elsewhere.
4. **The world is in floors, and they line up.** The surface, the dungeon under it, and the deep under that are stacked tile for tile ([levels](../world/levels.md)). What is under a place is really under it.
5. **A building is as big inside as out**, and stands in the world rather than behind a door: its walls can be broken, its windows looked in at, and one can come up into it from below. Everybody can do this, not only the player. In time the player puts up buildings with rooms in them too ([buildings](../world/buildings.md)).
6. **The dungeon has been abandoned for twenty years.** Anything in it or belonging to it shows that.

## What follows for a new feature

- Ask where it is, in world tiles, and what is above, below and beside it.
- Ask how somebody other than the player could get there. Raiders tunnelling in from below is wanted later, so nothing may assume that the only way into the dungeon is the stair.
- Do not tie a system to the area called `dungeon`. A base the player makes elsewhere must be able to use it.
