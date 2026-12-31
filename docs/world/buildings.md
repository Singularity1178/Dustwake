# Buildings: as big inside as out (v62)

> Index: [docs/index.md](../index.md). Code: `raiseHouse.ts` (puts one up), `houseRooms.ts` (which room goes in which building), `townInteriors.ts` and `homeInteriors.ts` (what is in them), `world/houses.ts` and `world/rooms.ts` (which house, which room), `content/houseWalls.ts`, `sim/breaking.ts`, `sim/breach.ts`, `sim/doors.ts`, `sim/explore.ts: seenInto`, `view/roofs.ts`, `art/houses/shell.ts`. Tests: `tests/buildings.test.ts`, `tests/breaking.test.ts`, `tests/savesInside.test.ts`.

## The owner's rules

1. **A building is as big inside as it is outside, less its walls.** One of 5 x 5 tiles has a room of 3 x 3.
2. **The room is on the surface itself**, where the building stands. It is not another area behind a door.
3. **The walls are real tiles, and the player and NPCs can break them.** Through the gap one can see in, and walk in.
4. **Some things are there to be seen through**: windows, and walls of glass.
5. Later on, a player is to put up buildings of their own with rooms in them, and to come up into one from below. Nothing here may stand in the way of that.

## What a building is

A row of `BUILDINGS` (`content/town.ts`) or of a village's `houses` (`content/villages.ts`). With a `door` it is a **house**:

- **A ring of wall one tile thick**, all round. Its south side is in the building's own material (`WS.HOUSE`), the rest in the room's. They are [walls like any other](../view/rendering.md#a-wall-has-one-shape), and as tall.
- **Floor** everywhere inside it. A large room may be parted by a wall of its own, on what would be its floor.
- **A door** in the south wall, one tile wide or two, never at a corner.
- **Windows** in the south wall where the row says (`win`), and in the north where the room asks (`window()`). `glass: { col, w }` makes a stretch of the south wall glass; no building has one (glass is rare, and the jeweller's front is solid stone).

Six buildings have no door and so no room: the four gate towers, the golem stands and the house going up.

| Tile | Walk through | See and shine through | Notes |
| --- | --- | --- | --- |
| `T.WALL` | no | no | |
| `T.DOOR` | yes | no | shut |
| `T.DOORWAY` | yes | yes | open: somebody is in it |
| `T.WINDOW` | no | yes | |
| `T.GLASS` | no | yes | |

A pane stops hands, blows, thrown things and words. So there are two questions, and code has to ask the right one (`sim/senses.ts`): `clearLine` is *can they see it*, `clearReach` is *can they get at it*.

## Which room somebody is in

`AreaData.houses` lists an area's houses. A house's **id** is what its room was called when it was an area (`town_smithy`, `home_westwake_cot_old`), and shops, homes, orders and discovery go by it as they did.

- `roomOf(w, actor)`: the house whose floor they stand on, or else the area's id. **This is the question to ask where code used to compare `actor.area`.** Two people in one street and two houses are all in the area `surface`.
- `houseOn`, `houseUnder`: whose footprint, walls and all. `houseAt`: whose floor.
- Spots in a room carry the house's id as their `zone`. Its props are named after it: `westwake/town_smithy/townanvil@3,3`, in tiles of the room, so moving a house renames nothing.
- Walking in emits `roomEntered`. It names the place, puts a shop on record, autosaves, and starts what follows from being in [somebody's home](homes.md#the-golem-in-the-house).

## Doors

A door opens for whoever walks up to it and falls shut behind them (`tickDoors`). Only a bolted one stops anybody, and only the golem. A door that has been broken down is a gap, and cannot be bolted.

To somebody giving chase, a house's door is a `Way`, like a ladder or a stair (`sim/doors.ts`). They go in by it on foot, or by a hole if that is nearer.

## What is seen of a house

The roof covers everything in it, people, words and lamps included, except:

| Where the golem is | What it sees |
| --- | --- |
| in the house, or on its threshold | all of it: the roof fades in a quarter of a second, and comes back as it leaves |
| at a window, within 3 tiles | the floor it has a clear line to through the pane |
| within 10 tiles of a glass wall, or of a hole | the same |
| at a door, open or shut | nothing: it opens for everybody, and roofs would come and go all along a street |

The distances are `SEE_THROUGH` and `HOLE_SHOWS` in `content/tiles.ts`. The windows' is short so that roofs do not flicker as one walks by.

It goes both ways. Somebody indoors sees the golem at their window and what it does out there, and has something to say about it.

**To add something to see through** (a grille, a shop hatch): a tile in `T`, a row in `SEE_THROUGH` with its distance, and its answer in `isSolidT` and `isOpaqueT`. Sight, light and roofs all read those.

## Breaking in

A wall takes a blow that met nothing else on its way. A bare fist is enough; a pick head counts as three. Damage is kept, and saved.

| | Blows of a fist |
| --- | --- |
| window, glass | 1 (a `barred` window: as its wall) |
| daub | 4 |
| door, planks, weatherboard | 5 |
| timber frame | 6 |
| logs | 8 |
| brick, fieldstone | 10 |
| ashlar | 12 |

- What hangs on the tile comes down with it. The tile becomes floor, and some of the wall is left lying there.
- It is **housebreaking**: anybody who sees it reacts (`wreck`), and nobody in the house sleeps through it.
- The roof stays up however much wall is gone.
- Westwake's own wall and its towers are no house's, and take no harm.

**Those who hunt the golem do it too** (`sim/breach.ts`): the watch, goblins and skeletons. If it is in a house and there is no way to it, or only one three times as long as the straight line, they go to the nearest wall and strike it until it opens. One strikes and the rest stand by. Townsfolk never do.

**From below:** a [ladder](levels.md) up from the level underneath comes out through the floor of a room as it does in open country.

**Not in it:** nobody mends a wall, except that of the [cell](../sim/justice.md#the-cell).

## How it is painted

The walls are painted (`art/houses/street.ts: streetPix`: the eight materials, one painter for the front with its roof on and for the wall tile without it). The roofs, doors and windows are still flat colours, to be painted over by somebody else. `art/houses/shell.ts` is the one place: `houseShell(b)` is the outside, a roof colour by `RoofKind` over the painted front, with plain rectangles for doors, windows and glass. The room's side of the walls is `art/rooms.ts`, and kept its art. `Building.tint`, `dormers`, `low` and `stilts` are there for the painter; the flat stand-ins show none of them. The painters they replaced are in git at `e6bdab6` (`src/game/art/houses/`).

The picture has to cover the footprint and `WALL_RISE` px above it, and be opaque all over. How roofs are laid and lit is in [rendering](../view/rendering.md#roofs) and [lighting](../view/lighting.md#indoors-and-under-a-roof).

## Adding one

A building row with a door, in `BUILDINGS` or a village's `houses`. Somebody whose census row calls it home gives it a home by itself ([homes](homes.md)); for any other room write a layout in `townInteriors.ts: ROOMS`, in room tiles (0,0 is the floor's north-west corner), and name it in the row's `interior`. It must be at least 3 x 3. Then:

- `node scripts/townAudit.mjs` says what stands in a wall, in something else, or out of reach.
- `node scripts/housePreview.mjs` draws a street of houses through the real renderer: shut, open, looked into and broken into.

Moving a building that is already there breaks nothing in a new save, but an older one was saved round the old place: it needs a migration ([saves](saves.md)).
