# Render layers and zoom

> Index: [docs/index.md](../index.md).

## Two render layers and zoom
The page stacks two canvases with the same display rect. The **UI layer** stays at the base 320x180: HUD, notes, toasts, every overlay, the title and chapter cards draw there exactly as before (`Game.ctx`). The **world layer** (`Game.wctx`) holds the lit scene and anything in world space (the interaction marker, the build ghost). Its size is the current view: `view/zoom.ts` maps a zoom level z to `(320z) x (180z)`, snapped to multiples of 16x9 so it is always integer and 16:9. One world pixel is one canvas pixel at every zoom, and the browser scales both layers with nearest-neighbour (`image-rendering: pixelated`), so there is no resampling blur. `Game.setZoom` reallocates the scene, emissive and lighting buffers only when the snapped size changes. Camera clamps, culling windows, the chunk-bake `prepare()` window, light tracing, particle spawn areas and the surface arrival use `vw/vh`, not the constants. Zoom is a presentation preference: it is not in the sim or the save. Before `golem.eye` it is fixed at 1x. The eye repair eases it out to 1.5x over about a second. After that the wheel steps 1x/1.5x/2x on the play screen only (non-passive listener, so the page never scrolls). A world loaded with `golem.eye` starts at 1.5x. At 2x on the 96x72 surface the first frame bakes 24 chunks (about 110 ms with a cold JIT, behind the arrival fade) and lighting costs about 5 ms per frame (`npm test` prints it).

## Time speed effects
`view/timeFx.ts` gives each game speed a look, so a pause (otherwise invisible) and a fast-forward can be told at a glance. Presentation only: the sim, the save and the clock never see it. Setting: Display, "Time speed effects", on by default (`timeFx`).

| Speed | Look |
| --- | --- |
| 1x | nothing: no overlay drawn, no filter set |
| Paused | quiet: colour drained a little, a soft neutral vignette that breathes (about 7 s a breath), and a "Paused" label (with a "Press P to resume" line) in the middle of the screen, drawn by `Game.renderPauseLabel` and faded with `pauseA` |
| 2x | quiet: a light vignette, a few faint streaks drifting along the top and bottom edges |
| 4x | plain: richer grade, deeper vignette, more and faster streaks, a soft band sweeping down the screen |
| 8x | strong: more saturated grade, heavy vignette, dense long fast streaks, a brighter sweep |

Pause and 2x are lived in, so they stay well under 4x (`tests/timeFx.test.ts` keeps the ordering). Nothing strobes: movement is slow drift and a vignette breathing under 1 Hz and a few percent deep, so it needs no separate accessibility switch. The look is a table of numbers per speed (`TIME_LOOKS`); `TimeFx.update` eases the current look toward the target (about a third of a second), so a speed change blends instead of snapping. It is shown only while the play screen is on top and the setting is on; a menu, dialogue or cutscene over the world eases it away (the world is paused by being covered, whatever the speed says).

Two layers carry it. The colour grade (saturate / brightness / contrast) is a CSS `filter` on the world canvas (`TimeFx.applyFilter`, only written when the quantised string changes), so the HUD canvases are never tinted. The vignettes, sweep and streaks are drawn on the fixed 320x180 layer (`TimeFx.render`, called from `Game.render` before the screens draw), which sits above the world and below the UI; its textures are baked once from image data. Streaks hug the top and bottom edges so the middle of the screen stays clear. `node scripts/timeFxPreview.mjs` renders the town at 1x, paused, 2x, 4x and 8x to `.preview/timefx/*.png` through the real host (the CSS grade is emulated per pixel from the game's own filter string).

## The background is a chunk cache

The world layer's ground is not one canvas per area. `view/areaView.ts` keeps a bounded cache of 128 px chunk canvases: `prepare` (what the camera sees, baked before the frame), `draw` (one whole-pixel copy per chunk under the camera), `idle` (one chunk a frame of a two-chunk margin, the side the camera is heading toward first). Props and lights for the frame come from spatial lookups (`Area.propsIn`, `AreaView.lightsNear`), in the same order a walk of the whole area would give, so a frame costs what is near the camera. Details and the tests that hold it pixel-identical to the old single canvas: [world/overworld.md](../world/overworld.md#the-view-at-scale-a-cache-of-chunk-canvases).

## A wall is a solid thing: a face and a top

**Rule: no wall is ever drawn as a flat strip.** Every wall shows a face and, behind it, its top seen from above, however thin it is and whatever it is built of, indoors and out. Walls that can be built are to follow it as they are.

- Two tiles deep or more, the front tile is the face and the tile behind it is the top.
- **One tile deep, the whole tile is the face, and the top stands up over the ground behind it**, `WALL_RISE` (12 px) of that tile. The corner where such a wall turns south rises with it. `content/tiles.ts: wallRises` says which tiles do; the bake (`art/tiles.ts: bakeRise`), the depth order, the light's classes and the discovery fog all ask it.
- It is a picture only. The tile behind is free: it can be walked on, and 4 px of it still show, so a wall one tile deep can be told from one two deep.
- Whoever stands behind the wall is hidden by it to the waist: the top is laid again over them in the depth order. A loose thing that lies there is drawn at the back edge of the top, in sight (`view/toss.ts: restSpot`).
- A room's own style (`art/rooms.ts`) has a face for a one-tile wall too: the lower half of the room's wall. Houses are walled so all round ([buildings](../world/buildings.md)), and a shut door and a window stand to the same height.

Tests: `tests/wallRise.test.ts`.

## Roofs

What is seen of a house, and when, is in [buildings](../world/buildings.md#what-is-seen-of-a-house). How it is drawn (`view/roofs.ts: Roofs`):

- A house's walls and floor are baked into the ground. Its outside is one picture (`art/houses/shell.ts: houseShell`) laid over them, `WALL_RISE` px taller than its footprint.
- The picture is laid down twice in a frame: with the ground, so that the shadow pass takes it for ground, and again in the depth order at its south wall, over whoever is inside or behind.
- It dissolves a pixel at a time, in the pattern the light bands are cut with, and is never half clear.
- Holes, the open door and the floor that is seen from outside are cut out of it. It is made again only when one of those changes. What is seen is worked out again only when the golem changes tile or a wall changes.
- `hides` is asked before anything in a house is drawn, `covers` before a bubble, a health bar or a pointer.

## Lighting and shadows
Contact shadows, sun and lamp cast shadows, bloom and the compose: [lighting.md](lighting.md).
