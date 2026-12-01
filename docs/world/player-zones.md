# Player zones

> Index: [docs/index.md](../index.md). Code: `world/playerZones.ts` (data, lookups, saving), `sim/zoning.ts` (every change), `view/zoneUi.ts` (menu, drawing mode, panel), `view/zoneOverlay.ts` (how they look). Tests: `tests/zoning.test.ts`, `tests/zoneScreen.test.ts`.

Tiles the player paints, names and labels, after RimWorld's zones. Nothing in the simulation reads them yet: they are the ground another system is to be built on.

Not the same thing as `world/zones.ts`, the authored places of the overworld (Westwake, the old road).

## Reading them (for the next system)
`World.zoning` holds `zones`, `types`, `nextId` and `hidden`. A `PlayerZone` is `{ id, name, type, area, color, cells }`.

| Wanted | Call (`world/playerZones.ts`) |
| --- | --- |
| The zone on a tile | `zoneOnTile(world.zoning, area, tx, ty)` |
| An area's zones | `zonesInArea(world.zoning, area)` |
| Zones of one type | `zonesOfType(world.zoning, "Storage")` |
| One zone | `zoneWithId(world.zoning, id)` |
| Its tiles | `for (const k of zone.cells) { cellX(k); cellY(k) }` |

- Refer to a zone by `id` (never reused). Names can be changed and need not be unique.
- A type is a plain label, and **the player can remove any of them, presets included**. Do not assume `"Storage"` exists.
- Hiding the overlay is presentation only: hidden zones exist as much as shown ones.

## Rules (`sim/zoning.ts`)
- A drag that starts on open ground makes a new zone; one that starts on a zone grows that zone.
- Solid tiles are left out. A tile belongs to one zone at most; painting never takes it from another.
- A zone is one piece, joined edge to edge. New ground split by a wall or a zone becomes a zone per piece; cut-off ground is not taken when growing; a zone trimmed in two keeps its name on the larger part and the rest become new zones of the same type.
- A zone with no tiles left is removed.
- A new zone is `Zone N`, with the lowest N no zone is called, and no type.
- Zones are only checked against the ground when painted. Whatever later changes tiles under a zone leaves the zone as it was.
