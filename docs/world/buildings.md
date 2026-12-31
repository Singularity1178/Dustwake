# Buildings: as big inside as out (v62)

> Index: [docs/index.md](../index.md). Code: `raiseHouse.ts` (puts one up), `houseRooms.ts` (which room goes in which building), `townInteriors.ts` and `homeInteriors.ts` (what is in them), `world/houses.ts` and `world/rooms.ts` (which house, which room), `content/houseWalls.ts`, `sim/breaking.ts`, `sim/breach.ts`, `sim/doors.ts`, `sim/explore.ts: seenInto`, `view/roofs.ts`, `view/roomSight.ts`, `view/haze.ts`, `art/houses/shell.ts`, `art/houses/doors.ts`. Tests: `tests/buildings.test.ts`, `tests/breaking.test.ts`, `tests/savesInside.test.ts`.

## The owner's rules

1. **A building is as big inside as it is outside, less its walls.** One of 5 x 5 tiles has a room of 3 x 3.
2. **The room is on the surface itself**, where the building stands. It is not another area behind a door.
3. **The walls are real tiles, and the player and NPCs can break them.** Through the gap one can see in, and walk in.
4. **Some things are there to be seen through**: windows, and walls of glass.
5. **From outside, a house is its walls, and a haze inside.** What is in it shows when the player looks in or goes in, and not before. The haze must say "you cannot see in here": never a flat black area, which says "there is nothing here". It clears and closes smoothly, never at a stroke and never in squares, and going in carries on from what a peek had already cleared.
6. **The roofs are kept in the code, whole and at full size, and are not shown in play.** The debug menu lays them on.
7. **There is one door.** Every door of every house is of the same design, in whichever wall it stands. One in a side wall is seen edge on. A door takes a tile, in line with the wall, and needs nothing round it to show that it is there.
8. **A wall looks the same from the street as from the room**, and it is the room's look that counts: walls the player builds join on to it.
9. Later on, a player is to put up buildings of their own with rooms in them, and to come up into one from below. Nothing here may stand in the way of that.

## What a building is

A row of `BUILDINGS` (`content/town.ts`) or of a village's `houses` (`content/villages.ts`). With a `door` it is a **house**:

- **A ring of wall one tile thick**, all round. Its south side is in the building's own material (`WS.HOUSE`), the rest in the room's. They are [walls like any other](../view/rendering.md#a-wall-has-one-shape), and as tall.
- **Floor** everywhere inside it. A large room may be parted by a wall of its own, on what would be its floor.
- **A front door** in the south wall, one tile wide or two (`door`). It is the one meant wherever no door is named.
- **Other doors**, a tile each, in the north, east or west wall, where the row says (`more: [{ side: "w", at: 3 }]`: so many tiles along the wall from its north or west end). The stable has one in every wall.
- No door is at a corner.
- **Windows** in the south wall where the row says (`win`), and in the north where the room asks (`window()`). `glass: { col, w }` makes a stretch of the south wall glass; no building has one (glass is rare, and the jeweller's front is solid stone).

Six buildings have no door and so no room: the four gate towers, the golem stands and the house going up.

| Tile | Walk through | See and shine through | Notes |
| --- | --- | --- | --- |
| `T.WALL` | no | no | |
| `T.DOOR`, `T.SIDE_DOOR` | yes | no | shut. The second is one in an east or a west wall |
| `T.DOORWAY`, `T.SIDE_DOORWAY` | yes | yes | the same, open: somebody is in it |
| `T.WINDOW` | no | yes | |
| `T.GLASS` | no | yes | |

Code that asks whether a tile is a door asks `isDoorT`, `isOpenDoorT` or `isOpeningT` (`content/tiles.ts`), never `=== T.DOOR`: there are four of them. A side door is no wall mass, so the wall is drawn with an end on either side of it.

A pane stops hands, blows, thrown things and words. So there are two questions, and code has to ask the right one (`sim/senses.ts`): `clearLine` is *can they see it*, `clearReach` is *can they get at it*.

## Which room somebody is in

`AreaData.houses` lists an area's houses. A house's **id** is what its room was called when it was an area (`town_smithy`, `home_westwake_cot_old`), and shops, homes, orders and discovery go by it as they did.

- `roomOf(w, actor)`: the house whose floor they stand on, or else the area's id. **This is the question to ask where code used to compare `actor.area`.** Two people in one street and two houses are all in the area `surface`.
- `houseOn`, `houseUnder`: whose footprint, walls and all. `houseAt`: whose floor.
- Spots in a room carry the house's id as their `zone`. Its props are named after it: `westwake/town_smithy/townanvil@3,3`, in tiles of the room, so moving a house renames nothing.
- Walking in emits `roomEntered`. It names the place, puts a shop on record, autosaves, and starts what follows from being in [somebody's home](homes.md#the-golem-in-the-house).

## Doors

A door opens for whoever walks up to it and falls shut behind them (`tickDoors`). Only a bolted one stops anybody, and only the golem. A bolt holds every door of the house. A door that has been broken down is a gap, and cannot be bolted. An open door is [saved](saves.md) shut.

To somebody giving chase, a house's door is a `Way`, like a ladder or a stair (`sim/doors.ts`). The front door's way is `in:<house>`, another's has its number after a bar (`in:town_stable|1`). They go in by it on foot, or by a hole if that is nearer. People going about their business come in by the door nearest to them (`world/houses.ts: nearDoor`).

## What is seen of a house

Its walls, always, with the doors and windows in them. Over the floor lies a haze, and nothing under it shows, people, words and lamps included, except:

| Where the golem is | What it sees |
| --- | --- |
| in the house, or on its threshold | all of it: the haze clears from the golem outward in about a second, and closes again as it leaves |
| at a window or an open door, within 3 tiles | the floor it has a clear line to through it |
| within 10 tiles of a glass wall, or of a hole | the same |
| at a shut door | nothing |

What is seen is worked out every 4 px, not by tiles, so it has the shape of the view through the opening and swings as the golem moves. Its edge is soft. `RoomSight` eases each place from what it shows now to what it should show, whatever the reason: so a room that has been looked into goes on clearing from there when the golem steps in.

The distances are `SEE_THROUGH` and `HOLE_SHOWS` in `content/tiles.ts`. A window's and a door's are short, so that rooms do not come and go all along a street as one walks by.

It goes both ways. Somebody indoors sees the golem at their window and what it does out there, and has something to say about it.

**The roofs** are laid on in place of the haze by the debug menu (VIEW > ROOFS; `Game.debugRoofs`). What is seen, and when, is the same with them on.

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
- The room stays hidden, but for what is seen through the hole, however much wall is gone.
- Westwake's own wall and its towers are no house's, and take no harm.

**Those who hunt the golem do it too** (`sim/breach.ts`): the watch, goblins and skeletons. If it is in a house and there is no way to it, or only one three times as long as the straight line, they go to the nearest wall and strike it until it opens. One strikes and the rest stand by. Townsfolk never do.

**From below:** a [ladder](levels.md) up from the level underneath comes out through the floor of a room as it does in open country.

**Not in it:** nobody mends a wall, except that of the [cell](../sim/justice.md#the-cell).

## How it is painted

**Walls.** Baked into the ground, the same whether the golem is in the house or out of it. The south one is seen from the street and is in the building's own material (`art/houses/street.ts: streetPix`, eight of them); the other three are in the room's (`art/rooms.ts`). So a house with a stone front may have wooden sides.

**Doors** (`art/houses/doors.ts`). One design. In a north or south wall the leaf fills the wall's face between two posts and the wall's top runs on over it; the back door is the same picture as the front one. In a side wall the leaf is seen edge on: a thin upright slab in a gap, with a handle on either side and the end of the wall showing behind it. Two tiles of door side by side are two leaves with no post between them.

**Roofs and panes** are still flat colours, to be painted over by somebody else, in `art/houses/shell.ts`: `ringPix` draws a window or a glass wall, and `houseShell(b)` the outside with its roof on, a colour by `RoofKind`, which only the debug menu shows. `Building.tint`, `dormers`, `low` and `stilts` are there for the painter; the flat stand-ins show none of them. The painters they replaced are in git at `e6bdab6` (`src/game/art/houses/`).

The picture has to cover the footprint and `WALL_RISE` px above it, and be opaque all over. How roofs are laid and lit is in [rendering](../view/rendering.md#roofs-and-the-haze-in-a-house) and [lighting](../view/lighting.md#indoors-and-under-a-roof).

## Adding one

A building row with a door, in `BUILDINGS` or a village's `houses`. Somebody whose census row calls it home gives it a home by itself ([homes](homes.md)); for any other room write a layout in `townInteriors.ts: ROOMS`, in room tiles (0,0 is the floor's north-west corner), and name it in the row's `interior`. It must be at least 3 x 3. Then:

- `node scripts/townAudit.mjs` says what stands in a wall, in something else, or out of reach.
- `node scripts/housePreview.mjs` draws a street of houses through the real renderer: shut, open, looked into and broken into, and (`doors_*`) one with a door in every wall.

Moving a building that is already there breaks nothing in a new save, but an older one was saved round the old place: it needs a migration ([saves](saves.md)).
