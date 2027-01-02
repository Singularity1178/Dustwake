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

## A wall has one shape

**Rule: every wall in the game is 1 tile wide and 1.5 tall, whatever it is built of and however it stands.** Alone, in a run, at a corner, two deep, a side of a room cut out of rock, indoors and out, there from the first or built by the golem. The numbers are in one place, `content/tiles.ts: WALL_RISE`.

| Part | Size | Where |
| --- | --- | --- |
| Face | 16 px, the whole tile | wherever the tile to the south is open |
| Top | seen from above; it lies `WALL_RISE` (8 px) up the map from the tiles it is the top of | so along the north side of any wall it stands 8 px over the ground behind it |

- Nothing beside, behind or in front of a wall changes either number. Take a wall away, and those that are left stay as tall as they were.
- `wallRises(m, x, y)` says whether a tile's top stands over the one behind it (yes, if that is open ground). The bake, the see-through, the light's classes and the fog all ask it.
- It is a picture only. The tile behind is free, and can be walked on.
- **How it is painted.** `art/wallTop.ts: rimAt` says which pixels are top and how far each is from an edge that looks down on something. Every painter of a top goes by it: the halls (`art/halls/walls.ts`), bare rock (`art/deep.ts`), the town wall (`art/tilesTown.ts`), rooms (`art/rooms.ts: cutPix`) and the street side of houses (`art/houses/street.ts`). A wall one tile thick is solid all the way across; only a block of two each way or more has the dark middle. Where the plain coping or oak plate did not look like the face under it (rough stone, gaol, garden rock, firebrick, fieldstone and limewash, plank, daub), the top is laid in the wall's own material (`art/topStuff.ts`), inside the same lit and inked edges.
- **A wall built in play covers what lies on the ground it stands on.** Litter, moss, grass and rugs are decals, baked into the ground after the tiles, so `bakeRegion` puts such a wall's tile back over them (`Area.raised`). They show again when it is taken down. On the walls that were there from the first decals stay on top: banners, webs and ivy are hung on those.
- **A new wall style** wants a face (`facePix` in `art/tiles.ts`), a top, and a row in `content/walls.ts`, which makes it a thing that can be built.

Tests: `tests/wallRise.test.ts` measures every style in every arrangement. `node scripts/wallPreview.mjs` draws them all.

## Nothing is lost behind a wall

A wall's top covers the near half of the tile behind it. `view/seeThrough.ts` keeps what is there in sight, for every wall alike:

- **A wall is solid wherever nothing is behind it**, whether or not the golem is in the room.
- **The veil.** Whoever and whatever is behind a wall is drawn whole, and the wall's top is laid over it like tinted glass (`VEIL`, 38% wall). It does not matter where the golem is. Nothing asks who is behind what: a top laid over itself changes nothing.
- **The fade.** With one of the build menu's tools in hand every top thins to an outline with the floor showing under it, so that no tile is hidden from the pointer. They stand up again when it is put away. To light and shadow a faded top is still a top: taken for floor, it caught the shadow of the side walls, which left a dark notch in each corner.

How it is laid into a frame: the floor under each fading top comes from `AreaView.floorBehind` (the ground baked without the tops); then the tops, whole or as thin as they are, over any zone's wash; then what lies flat, and the tops again over that, at `VEIL`; that look is kept, and laid once more over whoever stands behind, in the depth order. Laid over itself half clear, a pixel may come out a shade off, so the shadow pass takes a difference of up to 2 for none (`shadows.ts: differs`, and the same in `gpu/shaders.ts: FS_RECV`).

Tests: `tests/wallRise.test.ts`. To look at it: `node scripts/wallPreview.mjs room,shapes_behind` (`room_tool` has the Remove tool in hand).

## Roofs, and the haze in a house

What is seen of a house, and when, is in [buildings](../world/buildings.md#what-is-seen-of-a-house). How it is drawn (`view/roofs.ts: Roofs`):

- A house's walls and floor are baked into the ground, and the walls always show. What hides the room is a haze laid over the floor inside them, and a little way up the inner face of the north wall.
- The roofs (`art/houses/shell.ts: houseShell`, `WALL_RISE` px taller than the footprint) are not shown in play. `Roofs.shown` (debug menu, VIEW > ROOFS) lays them on in place of the haze, over the walls as well.
- **How well each place is seen** is `view/roomSight.ts: RoomSight`, one to a house: a value for every 4 px cell of the floor, easing from the golem outward to what it should be. Looking in and going in only change what it eases to. It is the [discovery fog](../sim/vision.md#discovery-fog)'s idea, for a room, and forgets.
- **The haze** (`view/haze.ts`) is a square of cloud that repeats, tied to the world, in a few flat tones, drifting slowly. Unlike the fog in the halls, which is black and still, it has a look of its own: out in the daylight black reads as a hole. It takes the brightness of the hour, a little of its colour, and no lamp's light. No tone of it may pass `BLOOM_KNEE`.
- **It is put down as light**, in the depth order at the house's south wall, over whoever is inside: the scene under it is darkened by its thickness, and its colour goes to the glow layer. So it may be half clear over a lit room, on either engine. The shadow pass tells floor from sprite by the bare ground, so it is laid over a copy of that as well (`stain`).
- **What stands against the north wall** is taller than the floor the haze covers. The frame there is kept before anything in the room is drawn, and laid back by as much as the floor at its foot is hidden (`northWall`).
- A roof is laid down twice in a frame: with the ground, so that the shadow pass takes it for ground, and again in the depth order. It dissolves a pixel at a time, in the pattern the light bands are cut with, and is never half clear.
- The pictures are made again only when what is seen changes, and the haze's colours a few times a second. What is seen is worked out again only when the golem has moved a cell or a wall or door has changed.
- What stands right behind a house shows through the top of its wall, as behind any wall. The south wall of a house that is shut keeps still for whoever is inside (`seeThrough.ts: shut`).
- `hides` is asked before anything in a house is drawn (of a house that is only looked into, what is away from the floor that is seen is left out, or it would stand up out of the haze), `covers` before a bubble, a health bar or a pointer.

## Lighting and shadows
Contact shadows, sun and lamp cast shadows, bloom and the compose: [lighting.md](lighting.md).
