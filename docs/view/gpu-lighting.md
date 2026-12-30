# GPU lighting

> Index: [docs/index.md](../index.md). What the lighting does: [lighting.md](lighting.md). The options: [graphics-options.md](graphics-options.md).

The lighting and shadow engine has two implementations that draw the same picture:

- the **CPU engine** (`light.ts: Lighting`, `view/shadows.ts: ShadowPass`): loops over typed arrays, a screenful of pixels at a time. It is the reference: the snapshot tests hold it byte for byte, and it is what runs in Node.
- the **GPU pass** (`view/gpu/gpuLighting.ts`, `view/gpu/shaders.ts`): the same per-pixel work as WebGL2 fragment shaders.

`WorldRenderer.renderWorld` picks one each frame (`gpuPass()`). It is presentation only, like the rest of the lighting: the sim, the save and the vision never see which engine ran.

## Why

Every per-pixel pass of the CPU engine costs the whole view whether or not anything is there, and the lamps cost their area each. Over Westwake's square at night, at the largest view (640x360), `node scripts/perfBench.mjs` measured 28.8 ms a frame on Epic and 19.5 ms on High in the lighting and shadow passes alone: more than a 60 fps frame has in all. The passes that cost that (the compose, the lamps' sum, the bloom, the receiver map, the sprites' shade and relief) are the ones a fragment shader does well.

## What runs where

| Work | CPU engine | GPU pass |
| --- | --- | --- |
| Reading the scene and emissive layers | `getImageData` three times a frame (the ground, the scene, the emissive layer) | the two canvases uploaded as textures (the ground as a copy on the GPU); nothing is read back |
| The receiver map (floor, sprite, wall face, wall top) | `ShadowPass.receivers` | `FS_RECV` |
| The lamps: falloff and traced visibility, summed | `Lighting.accumulate` | `VS_LIGHT` / `fsLight`: one instanced quad per light, blended additively |
| Sprites in building shadow, surface relief | `ShadowPass.surface` | `FS_SURF`, and `FS_ROOF` (one quad per house) |
| The bloom | `Lighting.bloomFrom` | `FS_BLOOM_DOWN`, `fsBlur` (two passes, six with the wide halo) |
| The compose | `Lighting.compose`, `composeFx`, `composeEpic` | `FS_COMPOSE` |
| Presenting the frame | `putImageData` | `drawImage` of the pass's canvas onto the world canvas |
| **Where shadows fall**: each caster's silhouette thrown along the sun and away from the lamps, the walls' sweep, the houses' hulls, the contact pools | `ShadowPass.sky`, `lamps`, `walls`, `buildings`, `contact` | **the same code**; its three masks are uploaded as float textures |
| Tracing which tiles a light can see | `computeVis` | the same code; each light's grid is kept in an atlas texture |

The last two rows stay on the CPU on purpose. Throwing silhouettes is sparse work: it costs what the casters cover, not the screen (about 4 ms in the worst scene measured, against the 28.8 ms above). Keeping one implementation of it means a shadow has the same shape whichever engine draws the frame, and the shadow tests (`shadowContinuity`, `epicGraphics`) cover both.

The world itself is still drawn with the 2D canvas: the art is procedural painters, and that is not what was slow.

## The frame

`renderWorld` draws the ground, calls `gpu.keepGround(scene)` (a texture copy of the scene before anything stands on it), draws the sprites, lets `ShadowPass` rasterise its masks exactly as before, and hands the frame over (`GpuFrame`). `GpuLighting.draw` then runs:

1. **Upload** the scene and emissive canvases.
2. **Lamps.** `packLights` culls the lights by the tests `accumulate` uses and packs twelve floats each. A light's visibility grid lives in the `VisAtlas` (one 1024x1024 `R32F` texture, a slot per light on shelves); a grid is sent again only when the light is traced again (`ver`), and the atlas is emptied and refilled if it ever fills. The shader reads the four grid cells round the pixel and blends them itself, as `falloff` does. With surface relief, a second render target gathers where the light comes from.
3. **Receivers.** What the ground layer is, pixel by pixel (`ShadowPass.classes`: walls by their tiles, the outsides of houses as they lie this frame), is sent as a byte texture; a pixel that differs between the ground copy and the scene is a sprite.
4. **Masks.** `sun` and `ao` are uploaded as they are (`R32F`), `lamp` as `RGB32F` (the light kept off), each only if it holds a shadow.
5. **Surface** (Epic). A sprite pixel walks down its column to its lowest pixel and takes the wall shadow just under it; with relief it finds the ends of its run along the row and how far it is below the sprite's top. The wall shadow is the sun mask *as the walls and houses left it*: on the CPU `surface()` runs at that moment, so here `ShadowPass.keepWalls()` keeps a copy (`wallSun`) before the casters throw theirs.
6. **Bloom.** Quartered, then one separable 5-tap box; the wide halo is two more, and the last pass lays it into the tight one, so the compose reads one texture. Its alpha carries the brightest channel: the compose adds no bloom where that is faint, as the CPU engine's `bon` cells do.
7. **Compose**, onto the pass's canvas. With a house in view it also reads `uZone`, a byte a pixel: what is under a roof, or on one ([lighting.md](lighting.md#indoors-and-under-a-roof)). `uMode` 0 is the classic compose; 1 is the full one, with whichever masks and options the frame has as flags.

Then `gpu.blit(wctx)` copies the frame onto the world canvas and the vision overlay is drawn over it as before (it blends with what is under it, so the lit frame has to be on that canvas).

Everything is read a pixel at a time (`texelFetch`), never filtered, in the units the CPU engine uses. Render targets keep row 0 at the top, as the typed arrays do; only the compose flips, because a canvas's row 0 is its bottom. Buffers are sized to the view rounded up to 64 px and only grow, so an eased zoom re-makes them a few times, not every frame; the passes draw into, and read, the corner in use.

The numbers both engines share (the tile size, the dither matrix, the bloom's knee and cap, the contact shadow by receiver, how a lamp's shadow counts) are exported from `light.ts` and written into the shader source, so they cannot drift.

## The same picture

The two engines do the same arithmetic, the CPU in 64-bit floats and the GPU in 32-bit. A pixel whose light sits within a hair of the edge of a dithered band can therefore land a band apart, and a level that rounds differently is one level (of 255) off. Nothing else should differ. The compose keeps the band as a whole number so that albedo times band is exact, and rounds halves to even as `Uint8ClampedArray` does.

`node scripts/gpuCheck.mjs` measures it in a real browser: the same frame lit by both engines, over Westwake's square at noon, dusk and night, the gate in the morning, the tavern by day and night, the jeweller's glass front at dusk and the buried halls, under every preset (40 frames at 640x360). As measured in December 2026 on an RTX 2050: between 97.3% and 100% of pixels identical, at least 99.99% within 2 levels, and the largest difference 27 levels, on a handful of pixels a dithered band apart. The same holds at 960x540 and 1280x720 (in a room and before the glass front, 30 frames), at 320x180 and 480x270 (a smaller view inside larger buffers), and after a context is lost and restored.

Light sums use `RGBA32F` render targets where the browser can blend them (`EXT_color_buffer_float` with `EXT_float_blend`), and `RGBA16F` otherwise, which is a little coarser at band edges but not visibly so.

## The option, and the fallback

Settings > Display > Graphics > Lighting > **Renderer** (`gfxRenderer`, resolved into `gfx.renderer`):

| Value | What it does |
| --- | --- |
| Auto (default) | The GPU pass where the browser offers a hardware WebGL2 (`failIfMajorPerformanceCaveat`); otherwise the CPU engine |
| GPU | The GPU pass on whatever WebGL2 there is, software-rendered included; the CPU engine if there is none (the player is told once) |
| CPU | The CPU engine, always; no context is ever asked for |

It is a choice of machine, not of look, so no preset sets it and changing it leaves the preset as it reads.

The CPU engine lights the frame whenever the GPU pass cannot:

- **No WebGL2, or no float render target, or a shader that does not compile or link:** `GpuLighting.create` returns null (the reason goes to the console). It is tried once.
- **The context is lost** (a driver reset, a tab put to sleep): `render` returns false and `renderWorld` lights *that same frame* again on the CPU, so no frame is dropped. The pass is kept; on `webglcontextrestored` it rebuilds everything and takes over again.
- **A GL error** in the first frames after the buffers are made, or anything thrown: the pass is dropped for good (`broken`) and the CPU engine lights on.
- **Node:** there is no `WebGL2RenderingContext`, so the snapshot tests, the previews and the bench all run the CPU engine, unchanged.

Settings > Display > Show performance names the engine that lit the last frame (`light GPU` with the float format, or `light CPU`). With `?debug`, `window.dustwake.gpu()` returns the same and the graphics driver's name.

## Cost

The first two were measured in a sandbox with no graphics card. Read them for what they are.

- **What leaves the CPU** (`node scripts/perfBench.mjs`, Node, lighting and shadow passes only, 640x360, Westwake's square at night). Epic: 28.8 ms a frame on the CPU engine, of which about 4.1 ms is the shadow masks that stay (lamps 2.1, contact 0.5, sky 0.5, buildings 0.5, the rest under 0.4). High: 19.5 ms, of which about 3.5 ms stays. Medium: 12.3 ms, about 1 ms stays. Classic and Low: 8.9 ms, nothing stays. On top of the bench's figures, the CPU engine in a browser also reads the canvases back three times a frame and writes the frame once; the GPU pass does neither.
- **The whole frame in a browser** (`scripts/gpuCheck.mjs`, headless Chromium, WebGL *software-rendered* by SwiftShader, so the "GPU" here is also the CPU). Even so, the GPU pass was the faster in nearly every scene and preset: Westwake at night on Epic about 59 ms against 42 ms, the halls on Epic about 45 ms against 11 ms. These timings are noisy and say nothing certain about a real graphics card, where the shader work itself is expected to be a small fraction of a millisecond at this resolution.
- **On a real graphics card** (a laptop's GeForce RTX 2050, a desktop Chromium, 640x360, the golem walking; the whole world frame with the GPU's work waited for), CPU engine against GPU pass: the square at night 35 against 12 ms on High and 58 against 14 on Epic, the halls 20 against 7 and 30 against 8.

What is left on the CPU each frame with the GPU pass on: drawing the world with the 2D canvas, the shadow masks above, and uploading the canvases and masks (at most three canvases and four float masks at 640x360).

**Since then** each light keeps its shadows between frames ([lighting.md](lighting.md#lamps)), which was the largest part of what stays on the CPU. Measured before and after on one machine (Node, square at night, 640x360): lamps 10.0 to 1.7 ms on High, 15.6 to 3.2 ms on Epic.

## Changing the lighting

A change to what a pixel looks like has to be made in both engines: the loop in `light.ts` or `shadows.ts`, and its shader in `view/gpu/shaders.ts` (each shader names the CPU method it mirrors). Then:

```
npm test                       # the CPU engine's goldens, and tests/gpuLighting.test.ts
npm run build && node scripts/gpuCheck.mjs [scene] [preset] --images
```

`--images` writes each frame from both engines and their difference (sixteen times over) to `.preview/gpu/`. A change to where shadows fall (`ShadowPass.sky`, `lamps`, `walls`, `buildings`, `contact`) needs nothing here: both engines read the same masks.

## Tests

`tests/gpuLighting.test.ts` covers what does not need a graphics card. A scripted stand-in for WebGL2 plays the browser: every preset's frame, by day and night and at two view sizes, goes through the pass's own code; a lost context has the same frame lit on the CPU and the GPU back when the context returns; a GL error drops the pass for good; Auto asks for hardware only, GPU asks again with software allowed, CPU never asks. The lights packed for the light shader are worked through the shader's formula in software and add up to what `Lighting.accumulate` sums, hard and soft; the ground classes sent to the receiver shader are the ones `ShadowPass.receivers` reads; the atlas places, re-sends and empties as it should; and the shaders carry the engine's constants. What a shader actually draws is `scripts/gpuCheck.mjs`'s to say: it needs a browser, so it is a developer tool beside `npm test`, not part of it.
