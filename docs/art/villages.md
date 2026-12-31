# Houses, rooms and the three villages, rebuilt

> Follows [The rest of Westwake, retextured](westwake.md). Index: [docs/index.md](../index.md). Lore: [the Aligarch region](../world/aligarch-region.md), [Westwake](../world/town.md).

The last step of improving the settlements' textures: every building in the land, the inside of every room, and nearly everything in Bracken, Dale and Marsh End. Props that Westwake's own passes had already redrawn were left as they are.

> **Since v62 the roofs of houses are flat stand-ins, to be painted again, and are only shown by the debug menu** ([buildings](../world/buildings.md#how-it-is-painted)). A house is now as big outside as the room in it, and these painters could not follow. "Houses" and "How each place builds" below say how they looked, for whoever paints them next; the code is in git at `e6bdab6`. Rooms, villages and everything out of doors kept their art.

To look at it: `node scripts/villagePreview.mjs [houses] [villages] [rooms] [sprites]` writes sheets to `.preview/village/` in about two seconds.

## Houses (`art/houses/`, until v62)

Still painted so: the four gate towers, the golem stands and the house going up (`index.ts`, and what is left of `roofs.ts`, `walls.ts` and `kit.ts`).

A building was a rectangle of repeated roof over a strip of front. Now it is painted as an object, larger than its footprint (`PAD`), so that eaves overhang, a gabled roof tapers away behind, and the doorstep stands out in the street.

| File | What |
| --- | --- |
| `index.ts` | One building, in order: its shade, the front, openings, goods, roof, what stands on the roof. Towers, the golem stands, the house going up |
| `roofs.ts` | Coverings as functions of a place on the slope (slate, clay tile, shingle, thatch, reed, turf), and the two roof shapes that lay them: ridge, verges, the thickness of an eave, the sag of an old back, dormers, stacks |
| `walls.ts` | Materials (ashlar, fieldstone, brick, limewash, boards, logs, weatherboard) and what is laid over them (timber frame, quoins, plinth, piles) |
| `openings.ts` | Windows and doors |
| `goods.ts` | What hangs on a house and leans against it: enough to tell its trade from the street. A row per house, by id |
| `kit.ts` | Noise, moss, ivy, grass along the foot of a wall |

- **Geometry is still content's.** `WIN`, `UPWIN`, `DOOR`, `FRONT_H`, `dormerPx` and `chimneyPx` place the painting *and* the sprites that glow over it (`winglow`, lamps, signs).
- **Painted in memory.** `art/raster.ts` is a `Pen` over bytes. A house is tens of thousands of single pixels; as `fillRect` calls that hitches when a street comes into view.
- **Bare ground behind a house.** Its tiles carry `TV.HOUSE` and keep the style of the ground they were built on, which shows wherever the roof does not reach.
- **Adding a house** was one row, and still is. `low` makes it one storey; `stilts` stands it on piles. For goods of its own, add a row to `TRADES`; otherwise it gets what a household keeps by its door.

- **Small windows.** Painted after the door, so the one over it is never buried by the door's head. A hauler door is as tall as both storeys and has none.

## How each place builds

| | Walls | Roofs | Told apart by |
| --- | --- | --- | --- |
| Westwake | timber frame, ashlar, brick, limewash | slate for money, tile, shingle, thatch in the old quarter | shop awnings, let-down boards of wares, the Throne's banners on the civic fronts, lead gutters where there are light runes |
| Bracken | whole logs | shingle, and turf on the burners' own | cord wood stacked in the walls, bee boles, tapers hung to set |
| Dale | fieldstone, limewash | wheat thatch | fleeces and dyed hanks under the eaves, a ram on the Wool Hall |
| Marsh End | tarred weatherboard on piles | reed | nets, oars, eels on a pole, boards up to every door |

## Out of doors

- Village ground is blended as Westwake's is (`TV.VILLAGE_GROUND`), with the worn lanes laid over it.
- **Water** (`art/water.ts`): the shore is a smooth line that wanders through the tiles, with an earth bank under a north shore, drowned mud in the shallows and duckweed where it is still. What can be walked on is still the tile. The brook uses it too. It laps round a house, never under it.
- Decks stand on piles where their edge is over water (`piles`, a decal), and lilies lie clear of them (`lilies`).
- Every village sprite was redrawn (`art/villages/`). New: the colliers' hut, cord wood, saw-horse, charcoal sacks and undergrowth; drystone walls, tenter frames, dye vats and the shepherd's hut; net racks, willows, herons, the fog bell, an eel tank, laden punts; a well in Bracken and in Dale.
- **The flock was already alive** (`content/wildlife.ts`), so nothing was added to it but curls in the fleece and the blue daub of a Dale sheep (`wildlifeArt.ts`).

## Rooms (`art/rooms.ts`)

- A room's walls are the house's own, one tile thick. The north wall, and any that parts the room, shows the lower half of its wall with its top standing up behind it; the others show their cut tops: [a wall is a solid thing](../view/rendering.md#a-wall-is-a-solid-thing-a-face-and-a-top).
- What hangs on it hangs `HOUSE_HANG` px up, and so does what the player builds there (`sim/build.ts`).
- New wall styles: `LOGS`, `RUBBLE`, `TARRED`. New floors: `SLAB`, `PAVER`, `FENBOARD`; no shop uses the halls' flagstones any more. Boards, glazed tile and rugs were redrawn.
- Windows (`roomwindow`) are `daylit`: their glass is as bright as the sun is up. The glass is dark in the sprite for the reason the lamps' is ([market square](market-square.md)).

## Old saves (v42)

No field changed shape, but there is solid scenery and furniture where there was none. Scenery and fittings that moved have new ids (ids are positions), so what a save held of the old ones is ignored: a felled tree that the builder now plants elsewhere stands again.

- `MIGRATIONS[41]` raises the wall torches and banners built in a room to eye level.
- What a save from before v42 had in the way of new scenery or furniture was moved aside on load. Since v62 that is done for every older save by [one step](../world/saves.md).
## Left alone

The remastered props of the square, the yards and the shops; the halls; the wild. No area, portal or person was added or removed.

## Goldens

None moved. The layout audit (`tests/support/townAudit.ts`) now covers the three villages as well.
