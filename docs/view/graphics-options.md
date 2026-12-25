# Graphics options

> Index: [docs/index.md](../index.md). Lighting and shadows: [lighting.md](lighting.md). Render layers: [rendering.md](rendering.md).

Settings > Display > Graphics (Display has two subsections, General and Graphics) switches or scales what the renderer already draws. Nothing in it draws anything of its own, and the sim, the save and the vision never see it. The options live in the settings registry (`ui/settings.ts`, `section: "graphics"`, one `group` per page); `Game.applySettings` resolves them with `applyGfx` (`view/gfx.ts`) into plain flags the renderer reads each frame.

The ones that bring back how the game looked before the lighting and retexture commits use the code of those commits, kept as they were: the plain `Lighting.compose` (it was always the path without `fx`), `golemClassic.ts` (the old `golem.ts`, behind `golemStyle.ts`), the old iron arm icon (`art/items.ts`), the narrower wall shade (`art/tiles.ts`) and the painted blobs under actors.

| Page | Option | What it does |
| --- | --- | --- |
| Lighting | Renderer: Auto / GPU / CPU | Which engine lights the frame: the WebGL2 pass (`view/gpu/gpuLighting.ts`) or the CPU engine (`light.ts`). Both draw the same picture, so no preset sets it. Auto takes the GPU only on real graphics hardware; see [gpu-lighting.md](gpu-lighting.md) |
| Lighting | Lighting: Enhanced / Classic | Enhanced is the full pass (`fx` in the compose); Classic is the plain compose and gathers no shadow masks |
| | Light bands 4 / 6 / 10 / 16 | the compose's dithered `steps` |
| | Ambient light, Lamp strength | scale the ambient colour and the lamp gain (100%: as designed) |
| | Bloom, Bloom strength, Vignette | `bloomK` and `vignette` of the compose |
| Shadows | Contact, Sun and moon, Building, Lamp shadows | which of `contact`, `sky`, `walls`, `lamps` the shadow pass runs |
| | Shadow strength | scales `sunK`, `lampK` and `aoK` (kept short of taking all the light) |
| | Painted ground shadows | the blobs painted under sprites and drawn under actors before shadows were cast |
| World art | Golem sprites: Redrawn / Original | `golem.ts` or `golemClassic.ts`, and the iron arm icon to match; the spark origin follows the arm |
| | Wall edge shading: Soft / Classic / Off | `art/tiles.ts` `bakeStyle.wallShade` |
| | Blended town ground | `bakeStyle.townBlend`: Westwake's ground as one surface, or tile by tile |
| | Foliage sway | `drawSwaying` |
| Detail | Rich contact shadows | `contact(..., rich)`: two pools per caster (under and in front), deeper under tables, stalls and trees, the base of a self-lit lamp, a cached crease at the foot |
| | Traced roof shadows | `ShadowPass.buildings`: each house's front and roof prism thrown as convex polygons; sprites in a house's shadow take it at their foot (`surface`) |
| | Exact actor shadows | `paintedMask` (pose-hashed and cached) for painted bodies, the folk sprite's own mask |
| | Soft distant shadows | `gfx.softShadows` (`gfxSoftSh`, needs lamp shadows): `ShadowPass.lamps(..., {blur})` blurs each lamp shadow more and fades it a little more the farther its light is from the caster. Lamp shadows only, not the sun or moon. On in Epic | a summed-area-table box blur per shadow; shapes cached |
| | Soft light blocking | `lightOpts.soft`: pillars, rubble and tall props dim the light behind them in the trace (`computeVis`) |
| | Surface relief | screen-space normals from the receiver map (`surface`), the lamps' direction from `accumulate(..., dir)`, the floor's relief baked (`bakeStyle.relief`) |
| | Sky and sun light | `EpicFx.split`: cool sky light in the shade, warm direct sun (golden at dusk), cool moon |
| | Wide bloom halo, Doorway daylight | a second quarter-size halo folded into the first; the daylight wedge inside interior doors |
| Effects | Smooth motion, Time speed effects | the existing `interp` and `timeFx` settings, moved here with their ids |
| | Particles | the share of particles `ParticleSystem.spawn` makes (drips keep their sound) |
| | Light flicker | scales every light's `flick` |

**Presets** (Classic, Low, Medium, High, Epic, Custom) set the toggles and choices at once; the sliders for strength, brightness and flicker are left as the player set them. The preset shown is worked out from the options (`Settings.graphicsPreset`), so changing one option reads as Custom. Options that need Enhanced lighting are hidden while it is Classic.

**The floor bake.** Wall shading and the town ground are baked into the area view's chunks, so changing either calls `AreaView.rebake` (the chunks come back at the next frame). Everything else takes effect on the next frame.

`node scripts/gfxPreview.mjs [only]` renders three scenes under each preset and a few single options, and the Graphics pages at each UI scale, to `.preview/gfx/*.png`. `tests/graphicsSettings.test.ts` holds the registry, the presets and the wiring.

## Epic

Epic is High plus every Detail option, 18 light bands and the **Deep** wall edge shading. The Detail options came from
the `feature/enhance-lighting-and-shadows` branch, which redid the whole pass and ran at about 10 fps fully zoomed out
over Westwake. Here they are rebuilt on top of main's pass (its masks, its receiver map and its compose), not ported
as they were. Each one is a separate option, off in High, and the High compose is byte for byte what it was. The
details are in [lighting.md](lighting.md) under "The Epic preset". `node scripts/perfBench.mjs [frames] [scene] [detail]`
times the lighting and shadow passes at 2x zoom under each preset (`tests/support/perfSnapshot.ts`).
