# Lighting and shadows

> Index: [docs/index.md](../index.md). Render layers and zoom: [rendering.md](rendering.md).

The world used to be lit by one rule: albedo × (ambient + the sum of the lamps, traced against opaque tiles), quantised to six dithered steps. Nothing stood *in* that light. A crate, a stall or a pillar was lit exactly like the floor under it, with no contact shadow and no cast shadow, so props looked pasted onto the ground. The lighting pass now builds three shadow masks every frame and the compose reads them (`view/shadows.ts`, `light.ts: Lighting.compose(..., fx)`). It is presentation only: the sim, the save and the vision never see it.

## The two engines

Everything below describes *what* the lighting does. It is done by one of two engines that draw the same picture: the loops over typed arrays described here (`light.ts`, `view/shadows.ts`), which are the reference and what the tests hold, and the same per-pixel work as WebGL2 shaders (`view/gpu/`), which is what a machine with a graphics card runs. Where shadows fall (the three masks' rasterising) is one piece of code that both share. [gpu-lighting.md](gpu-lighting.md) has the split, the fallback rules and how the two are compared.

## The three masks

`ShadowPass` (owned by `WorldRenderer`) holds three screen-sized `Float32Array`s. Each holds "how much is taken away" (0..1), and overlapping shadows combine by **max**, so two shadows never stack darker than the darker of the two.

| Mask | What it removes | Who writes it |
| --- | --- | --- |
| `sun` | the sky's direct light, outdoors | every caster's silhouette thrown along the sun (or moon), and wall mass (houses, the town wall, ruins, the thicket's edge) swept along the same offset |
| `lamp` | lamplight | 4 floats per pixel: the light each lamp's shadows keep off (r,g,b), and the least share (a); every light casts its own shadow of every caster |
| `ao` | all light (contact shadow) | a soft ellipse under each caster's footprint, scaled by how tall the caster stands |

**Casters** are registered while the sortables are queued: props (not `flat`, not `wallMounted`, not windows or rune circles), pillars and rubble tiles, loose items, NPCs and townsfolk (`actors.ts: actorShadowMask`), and the golem. A sprite's silhouette (`spriteMask`) is read once from its albedo canvas (alpha ≥ 200, so the faint shadows painted into some sprites don't count) and cached on the sprite. Casters are registered out to `CAST_X`/`CAST_UP`/`CAST_DOWN` px past the view (only what is inside the usual margin is drawn), so a long shadow does not grow in from the screen's edge. Painted bodies (the golem, keepers, NPCs) use a rounded column of their size (`bodyMask`).

**Height vs depth.** In this 3/4 view a sprite's rows are partly height and partly depth. A bed is 32 px tall on screen, but 26 px of that is its mattress seen receding. Each caster carries its footprint depth (the prop's collision `box[1]`), and the throw treats a row `hs` px above the foot as standing at `z = min(hs, top − depth)`, lying `hs − z` px back. Deep, low things throw short shadows and shallow, tall things throw long ones.

**The receiver map** says what each pixel is: floor, sprite, wall face or wall top. It is found by diffing the scene right after the ground went down against the finished scene, plus the ground layer's own classes (`ShadowPass.classes`): the tile grid for walls, and for houses their *paintings* (`art/houses: houseShape`), not their tiles. A roof is not its footprint. Its eaves hang out over the lane, and are roof (the lane's shadows run under them); the far corners of a north-south ridge fall short of the footprint, and what shows past them is ground (shadows run on across it). Cast shadows (sun and lamp) fall only on the floor. They never fall on sprites (nothing is darkened by its own shadow thrown behind it) or up walls (a bed against a wall would throw a dark wedge up the wall face). Contact shadow is full on the floor, 0.4 on a sprite's foot, 0.6 at the foot of a wall face, and zero on wall tops.

**The foot.** Sprites are anchored at the bottom of their canvas, and most props paint a soft ground shadow into the last 1-3 rows under themselves. A thing stands on its lowest *solid* row, so the mask carries `lift` (px that row stands above the anchor, at most 4): shadows are thrown from the foot and the contact shadow sits on it. `groundSprite(s)` also returns the sprite without those faint pixels (at or below the lowest solid row) for the lit world to draw, so the painted blob (a second shadow, fixed to the south) does not sit under the real ones. The original canvas, used by the build menu and inventory icons, is untouched.

**The footprint is swept with the front.** The front rows of a throw also cover `depth × 0.7` px behind where they land, so a shadow thrown level is a band as thick as the thing is deep, not a hairline, and nothing in the throw depends on the sign of the slope.

**No switches.** Nothing in this pass turns on or off, or flips, between two frames: see the lamps and the sky below.

## The sun and the moon

`skyShadow(hour, sunLevel)` maps the hour to an offset per px of height. From sunrise to sunset the shadows swing from long in the west, through short at noon, to long in the east. They always lean a little south, so a shadow shows in front of what throws it. By night a faint moon shadow falls from the south-west. `skyShadows` returns both the sun's (as strong as the sun is up) and the moon's (as strong as it is down), so at dusk and dawn both stand, one fading as the other rises, instead of the shadows turning at the moment one outweighs the other. Each is written into the mask at its share of the strongest (`skyK`, which scales the mask in the compose). Only `outdoor` areas get sky shadows. Wall mass stands `WALL_SHADOW_H` (30 px) tall, and the thicket stands at 70% of that.

## Lamps

**Every light casts its own shadows; there is no cap.** Each light the trace says can see a caster throws that caster's shadow away from the light's own foot (a lamp post's foot, not its head). Shadows of different lights add: each removes that light's own colour from the lamplight (`unshadowed`), so two lamps give two shadows, and the golem's glow never replaces a lamp's. On top of that physical removal each shadow keeps a minimum share (`leastShare`, scaled by how bright the light is) so a distant lamp's shadow stays readable. Lights up to `LAMP_OVERRUN` px past the view's edge cast too, so shadows do not pop in as lamps scroll into view. Shadows ease toward their tips (`tipFade`; walls and houses per pixel along the throw) but can be read to the end. The sky's (`SKY_FADE`) are full for half their length and keep 62% at the tip; a lamp's (`LAMP_FADE`) give way sooner, to 34%, as its light is running out there too. And the holder of a light (a lamp's own post, the golem's own light) throws none. With **Soft distant shadows** (`gfxSoftSh`) the stamp is blurred by a variable box blur from 0.35R at the foot to R at the tip, R growing with the light's distance (`penumbra`), and the shadow is a little fainter far from its light. The gaps a thin shadow could show at steep slopes are filled (pixels doubled when |kx|>1). 

**Kept from frame to frame.** What a light's shadows are depends on where it and the things in its reach stand, not on how brightly it burns or where the camera is. So each light keeps its finished shadows (`LampCast`: which pixels, how much of the light, the least share) with a hash of all that shaped them, and they are worked out again only when the light is moved or traced again, or a caster in its reach moves. A flicker, the hour and the camera only scale and shift them. Over Westwake's square at night that is about a dozen of a hundred lights a frame (the ones people are walking past), and none in a still scene.

Flat props (hatches, pads) are drawn as floor so shadows run across them. The golem's hop and a rune transit fade their shadow instead of switching it.

## The compose

`Lighting.compose(scene, emit, out, amb, steps, gain, fx)`. Without `fx` it is the old compose, byte for byte. That is what the snapshot tools' `dim` and `flat` audit modes call, and what the tests hold. With `fx`:

- the ambient is reduced by `sun × sunK` on floor pixels, a touch less in blue (shade is lit by the sky). `sunK` is 0.52 × the sun level, or 0.2 by moonlight;
- the lamplight is reduced by `lamp × 0.9` on floor pixels;
- both are reduced by the contact shadow (`aoK`: 0.5 to 0.62);
- a soft shoulder replaces the hard clip at 1.5: light above 1.1 keeps rising, ever more slowly, toward about 1.7;
- **10** dithered steps instead of 6: smoother falloff, less grain in the dark, and still pixel-art;
- a faint vignette (12% at the corners);
- **bloom**: the emissive layer above a knee (90/255) is quartered, blurred (one separable 5-tap box) and added back bilinearly, capped at 84 per channel. Flames, lamps, lit windows and runes get a halo, and a broad faint glow (a moonbeam) does not turn into haze.

## The bake

The ambient occlusion baked into the ground at the foot of wall mass now eases out over 8 rows (it used to be 4) and 5 columns at the sides (it used to be 2). Inner corners (wall on the diagonal only) get a radial shade (`art/tiles.ts: AO_FOOT, AO_SIDE`).

**Behind houses** the ground is baked as one surface with the ground beyond, up to the line of the roof as painted, and shaded along that line (`art/tiles.ts: bakeHouseShade`; a crease on Soft, a pool on Deep), so no seam shows at the footprint's edge.

## Cost

Measured in Node at 2x zoom (640×360, the largest view), per frame: receivers about 0.6 ms, casters and walls under 1 ms together, bloom about 1.2 ms, and the full compose about 3 ms more than the plain one. That is roughly 5 ms in all, and about half of that at the default 1.5x.

With the GPU pass on ([gpu-lighting.md](gpu-lighting.md)), receivers, the lamps' sum, the bloom and the compose leave the CPU; the casters, walls and contact shadows above are what stays.

## Previews

`node scripts/fxPreview.mjs [prefix] [only]` renders Westwake at morning, noon, dusk and night, Low Street, the wild, five places in the halls and the tavern through the real host to `.preview/fx/*.png`.

## The Epic preset

These are the Detail options (Settings > Display > Graphics > Detail). Every per-frame cost scales with the view, not
with the size of the world: props, decals and lights are looked up by place, and anything static is baked.

| What | How | Why it is cheap |
| --- | --- | --- |
| Rich contact shadows | `ShadowPass.richContact`: two soft pools per caster (under its footprint and in front of its base, using `under` and `bw` from the renderer: canopy props 0.62, soft foliage 0.32), a pool under the base of a lit lamp post or brazier (`self`), and a crease round the foot pixels | the crease is worked out once per silhouette (`footCrease`) and copied; each pool is an ellipse |
| Deep wall shade | `bakeStyle.wallShade = "deep"`: the foot shade reaches 14 rows and the side shade 10 columns, rooms pool shade in their corners, the ground north of a wall and the lower inner corners are shaded, and round each house `bakeHouseShade` adds its street front, alleys, back strip, eave shadow and plinth crease | baked into the floor chunks: zero per frame (the old branch worked it out for every pixel of every frame) |
| Traced roof shadows | `ShadowPass.buildings`: a house is a box as tall as its eaves (the front) plus a prism (the roof, ridge east-west, north-south or flat). A convex solid's parallel shadow is the convex hull of its thrown corners, so each part is one polygon filled a span per row, fading along the throw. `walls()` leaves the house tiles to it. (With the option off each house is one box, `WALL_SHADOW_H` tall, thrown the same way.) | cost is the shadow's area: no per-pixel ray march (the old branch took about 13 samples per pixel over each house's whole bounding box) |
| Sprites in building shadow | `ShadowPass.surface(foot)`, run after the walls and houses and before the casters. Each column of sprite pixels takes the sun mask just below its lowest pixel | one bottom-up pass. It fixes the old branch's bug: sprites that were never stamped counted as floor and got covered by shadow. Here a sprite only ever takes a house's or wall's shadow, never its own or a small caster's |
| Exact actor shadows | `paintedMask`: the painter runs into a `MaskPen` that paints nothing, only hashing its rectangles (faint rgba-black shadow paint left out). The mask is built on a cache miss only (bounded cache). Townsfolk use their sprite's cached `spriteMask` | a pose seen before costs only the painter's calls (the old branch rebuilt the geometry of every actor on every frame) |
| Soft light blocking | `computeVis` with `lightOpts.soft`: a per-light transmission grid (pillar 0.16, broken pillar 0.5, rubble 0.56, `PROP_LIGHT_TRANS` per prop kind, never the light's own prop) multiplied along the same march into `Light.svis`. `vis` stays exactly as it was for vision and the sim. Props built or taken away retrace the lights (`AreaView.syncLights`) | one march at tile resolution with one lookup per cell (the old branch used a 4x denser grid and tested every ray against every prop box) |
| Surface relief | `surface(relief)` gets normals from the receiver map: rounded across each run of sprite pixels, the top edge facing up, the lower body facing the viewer; wall faces face south and tops face up; house fronts and roof slopes come from `buildingBoxes`. `accumulate(..., dir, recv)` gathers which way the lamplight comes from (non-floor pixels only). The compose sets each pixel against the sun's direction and the lamps'. The floor's relief is baked (`bakeStyle.relief`) | one screen pass and two extra sums; no per-light, per-pixel 3D maths (the old branch called `Math.hypot` per light per pixel) |
| Sky and sun light | `skySplit` (worldRenderer): the outdoor ambient as cool sky light plus warm direct sun (golden by `twilight`) or cool moon, normalised so full light keeps the ambient's luminance. A sun shadow takes the direct part | a few constants per frame |
| Wide bloom | two more 5-tap boxes at quarter size, folded into the tight halo before the compose samples it | quarter-size buffers; one sample per pixel (the old branch blurred full-size buffers twice) |
| 18 bands, doorway daylight | Light bands `18`; a fading wedge drawn inside interior doors by day | none to speak of |

`Lighting.composeEpic` is a separate loop, so the other presets pay nothing for these options. `accumulate` now works
out once per light what does not change along a column, giving the same sums to the bit (the lit goldens hold); it is
faster for every preset, most at night.

Measured with `node scripts/perfBench.mjs` (Node, lighting and shadow passes only, 640x360) over Westwake's square.
Main's High takes about 9-10 ms by day and 20 at night. Epic takes about 13-17 by day and 29-31 at night. The old
branch took 37 by day and 71 at night. The sandbox timings vary by about ±20%.
