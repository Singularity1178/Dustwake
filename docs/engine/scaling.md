# Off-screen simulation, large areas, save size

> Index: [docs/index.md](../index.md).

## Off-screen simulation
**Policy: tick everything that is loaded.** Every area the world has instantiated is simulated every `stepWorld`: non-player actors' tasks, the mana works, the ritual charge, and the global schedule. Areas are tiny state records, so this is cheap, needs no catch-up maths, and keeps determinism trivial. Two guards make work that spans a trip safe:
- `Scheduled` entries carry the `area` they were scheduled in and always apply there (a regrowing tree regrows on the surface while the golem is underground).
- Tasks record the `area` they were started in. `enterArea` drops queued work aimed at the area being left, and `tickTask` discards a task that would fire in another area.
If areas ever become expensive (many NPCs), switch unvisited areas to catch-up on entry using `world.time - area.lastTicked`. The guards above already make that switch local.

## Large areas
`AreaView` bakes the background in 8x8-tile chunks, each into its own canvas: those under the camera on demand, then a two-chunk margin around the view at one chunk per frame, and no further; chunks far from the camera are dropped and their canvases reused (a cache, since v22: [overworld.md](../world/overworld.md#the-view-at-scale-a-cache-of-chunk-canvases); before, one canvas held the whole area and the rest of it was baked in the background). Light visibility is traced the first time a light reaches the view window. Dirty-rect re-bakes and re-traces are unchanged. Measured in Node with the recording canvas (`npm test` prints it), for the 96x72 surface: a full bake took 420–600 ms. Chunked, the first frame takes about 40 ms (8 chunks, behind the arrival fade), then about 4 ms per frame in the background. Only lights near the view are traced (4 of 8 at the rune).

## Save size
A tile edit costs about 10 bytes in the diff (3000 surface edits: about 30 KB). Past a threshold the area saves its whole grid instead, run-length coded: 384 edits, or one tile in 1024 of a large area (`world/save.ts: wholeGridPast`). For the overworld that is about ten thousand edits, which is where a list of them grows as large as its coded grid (150 KB).

## The size of the overworld
Ten million tiles since v46 ([the Empire](../world/kingdom.md)). Measured in Node on the development machine, before and after: first build 0.6 s and 1.6 s (it is made once), later builds 57 ms and 88 ms, loading a save 130 ms and 145 ms, array memory with one walker 187 MB and 183 MB. Open water is baked by a shortcut (`art/water.ts: isOpen`), the same pixels about three times faster.
