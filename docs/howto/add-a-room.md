# How to add a room or an area kind

> Index: [docs/index.md](../index.md). Background: [world/buildings.md](../world/buildings.md), [world/areas.md](../world/areas.md), [world/dynamic-areas.md](../world/dynamic-areas.md).

**A room in a building** (a shop, a hall, a home): it is part of the building, on the surface, and as big as the building less its walls. Give the building's row a door and an `interior`, and write a `ROOMS` layout in `townInteriors.ts`. The steps are in [buildings](../world/buildings.md#adding-one). Do not make it an area.

**An authored area** (a level of its own): write a deterministic builder returning `AreaData` (`areaKit(w, h)`, a floor rect, walls, props with `Pt`, spots, a portal pair) and add it to `AREAS` in `world/areas.ts`. The area must be at least the widest view (40 x 22.5 tiles) so the camera never runs off its edge. Declare portals in pairs. Keep ids stable: saves diff against the builder.

**A room in the dungeon**: read [the sanctum's rules](../world/sanctum.md#rules) first (one floor, no water to manage, lines never through stone, twenty years of damage). Carve it in `works.ts: addWorks`, in the tiles of the dungeon's drawing, and give everything an id that begins `w.`. The map's size and `HALLS_AT` are in `content/geography.ts`. Moving the halls again would move every saved position, so grow the map only if you must, with a migration like v54's.

**Something underground, away from the halls**: the ground is there already ([levels](../world/levels.md)). Lay it out in `deep.ts`, in the tiles of whatever is over it, and use `content/levels.ts` for the arithmetic.

**A generated kind** (floors, caves, outposts): write `(spec: AreaSpec) => AreaData` in `world/areaSpec.ts`, deterministic in `spec.seed`, and register it in `AREA_KINDS`. End with `finish(...)` so the area gets its way up (a stair nook whose portal returns to the parent's link point). Make one with `createArea(w, { kind, seed, w, h, parent, depth, link, label })`. Use `store: "grid"` for ground the player builds (the save keeps the whole grid, compressed).

**Check it**: `tests/areaSpec.test.ts` shows the round trip to copy (create, enter, edit, save, load, leave); the content linter refuses an authored id in the `gen.` namespace.
