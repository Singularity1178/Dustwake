# Areas

> Index: [docs/index.md](../index.md).

> Since v21 the surface is one area composed of sites, with zones, collision buckets and per-sector layout revisions: see [the overworld](overworld.md).

> Since v62 no room is an area: houses stand on the surface with their rooms in them. To ask who is in a room with somebody, use `roomOf`, not `actor.area`: see [buildings](buildings.md#which-room-somebody-is-in).

## Area: dimensions, identity, change propagation
- An `AreaData` carries its own `id`, `w` and `h`. Lighting (`computeVis`), background baking, collision, the camera clamp and the schematic all read those instead of global `MW/MH`. Adding the surface means adding a builder to `world/areas.ts`. `enterArea()` moves an actor between areas, and `Game.syncView()` rebuilds the view when the player's area changes. The tests travel to a fixture area of a different size.
- Props have **stable ids** (`kind@tx,ty`, or explicit ones like `ped0`), and loose items do too. Saves and prop-owned lights refer to these ids.
- **All mutation goes through `Area` methods.** `revision` counts all changes; `layoutRevision` tracks collision/layout, `interactionRevision` tracks interactables/light ownership, and `storageRevision` tracks contents. Storage deposits, fractional harvest progress and clock animation do not invalidate layout or interaction caches. Tile and decal changes also publish a padded dirty rectangle to subscribers.
  - Interactables and light reconciliation cache on `interactionRevision`; body-specific nav grids cache on `layoutRevision`. Save restoration and ritual changes also use Area methods.
  - `AreaView` merges dirty rects and catches up once per frame. It re-bakes only that region and re-traces visibility only for lights whose window overlaps it.
- Lights are **reconciled from world state**: area lights (prop-owned ones follow their prop) and the core light. The registry is insertion-ordered, so lights accumulate in the same order as before.
