# Lighting and shadows

> Index: [docs/index.md](../index.md). Render layers and zoom: [rendering.md](rendering.md).

The world used to be lit by one rule: albedo × (ambient + the sum of the lamps, traced against opaque tiles), quantised to six dithered steps. Nothing stood *in* that light. A crate, a stall or a pillar was lit exactly like the floor under it, with no contact shadow and no cast shadow, so props looked pasted onto the ground. The lighting pass now builds three shadow masks every frame and the compose reads them (`view/shadows.ts`, `light.ts: Lighting.compose(..., fx)`). It is presentation only: the sim, the save and the vision never see it.

## The three masks

`ShadowPass` (owned by `WorldRenderer`) holds three screen-sized `Float32Array`s. Each holds "how much is taken away" (0..1), and overlapping shadows combine by **max**, so two shadows never stack darker than the darker of the two.

| Mask | What it removes | Who writes it |
| --- | --- | --- |
| `sun` | the sky's direct light, outdoors | every caster's silhouette thrown along the sun (or moon), and wall mass (houses, the town wall, ruins, the thicket's edge) swept along the same offset |
| `lamp` | lamplight | every caster's silhouette thrown away from the one or two lights that light its foot most, each as strong as that light's share of the lamplight there |
| `ao` | all light (contact shadow) | a soft ellipse under each caster's footprint, scaled by how tall the caster stands |

**Casters** are registered while the sortables are queued: props (not `flat`, not `wallMounted`, not windows or rune circles), pillars and rubble tiles, loose items, NPCs and townsfolk (`actors.ts: actorShadowMask`), and the golem. A sprite's silhouette (`spriteMask`) is read once from its albedo canvas (alpha ≥ 200, so the faint shadows painted into some sprites don't count) and cached on the sprite. Casters are registered out to `CAST_X`/`CAST_UP`/`CAST_DOWN` px past the view (only what is inside the usual margin is drawn), so a long shadow does not grow in from the screen's edge. Painted bodies (the golem, keepers, NPCs) use a rounded column of their size (`bodyMask`).

**Height vs depth.** In this 3/4 view a sprite's rows are partly height and partly depth. A bed is 32 px tall on screen, but 26 px of that is its mattress seen receding. Each caster carries its footprint depth (the prop's collision `box[1]`), and the throw treats a row `hs` px above the foot as standing at `z = min(hs, top − depth)`, lying `hs − z` px back. Deep, low things throw short shadows and shallow, tall things throw long ones.

**The receiver map** says what each pixel is: floor, sprite, wall face or wall top. It is found by diffing the scene right after the ground went down against the finished scene, plus the tile grid for walls. Cast shadows (sun and lamp) fall only on the floor. They never fall on sprites (nothing is darkened by its own shadow thrown behind it) or up walls (a bed against a wall would throw a dark wedge up the wall face). Contact shadow is full on the floor, 0.4 on a sprite's foot, 0.6 at the foot of a wall face, and zero on wall tops.

**The foot.** Sprites are anchored at the bottom of their canvas, and most props paint a soft ground shadow into the last 1-3 rows under themselves. A thing stands on its lowest *solid* row, so the mask carries `lift` (px that row stands above the anchor, at most 4): shadows are thrown from the foot and the contact shadow sits on it. `groundSprite(s)` also returns the sprite without those faint pixels (at or below the lowest solid row) for the lit world to draw, so the painted blob (a second shadow, fixed to the south) does not sit under the real ones. The original canvas, used by the build menu and inventory icons, is untouched.

**The footprint is swept with the front.** The front rows of a throw also cover `depth × 0.7` px behind where they land, so a shadow thrown level is a band as thick as the thing is deep, not a hairline, and nothing in the throw depends on the sign of the slope.

**No switches.** Nothing in this pass turns on or off, or flips, between two frames: see the lamps and the sky below.

## The sun and the moon

`skyShadow(hour, sunLevel)` maps the hour to an offset per px of height. From sunrise to sunset the shadows swing from long in the west, through short at noon, to long in the east. They always lean a little south, so a shadow shows in front of what throws it. By night a faint moon shadow falls from the south-west. `skyShadows` returns both the sun's (as strong as the sun is up) and the moon's (as strong as it is down), so at dusk and dawn both stand, one fading as the other rises, instead of the shadows turning at the moment one outweighs the other. Each is written into the mask at its share of the strongest (`skyK`, which scales the mask in the compose). Only `outdoor` areas get sky shadows. Wall mass stands `WALL_SHADOW_H` (30 px) tall, and the thicket stands at 70% of that.

## Lamps

For each caster, every active light within reach that the tile trace says can see it adds `(1 − d/r)² × strength`. The best two throw a shadow away from themselves. All of it is weights: a light's contribution is scaled by its traced visibility, blended between tiles as the light itself is (so a caster leaves a light's sight gradually) and by how far it is from being the caster's own light (a smooth zone, not a box); each shadow fades in with its share (0.03 to 0.16); and the second fades with its margin over the third, so two lights trading places never pop. The slope is the light's own, of either sign, so a light passing level with a thing swings its shadow round smoothly (it used to be clamped to ±0.4 and flip behind-to-front). The length grows with distance, up to 1.3 px per px of height. A light standing on the caster itself (a lamp post's lamp, a brazier's fire, the golem's own eye) throws no shadow. Walking the golem past a pillar swings the pillar's shadow around it.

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

## Cost

Measured in Node at 2x zoom (640×360, the largest view), per frame: receivers about 0.6 ms, casters and walls under 1 ms together, bloom about 1.2 ms, and the full compose about 3 ms more than the plain one. That is roughly 5 ms in all, and about half of that at the default 1.5x.

## Previews

`node scripts/fxPreview.mjs [prefix] [only]` renders Westwake at morning, noon, dusk and night, Low Street, the wild, five places in the halls and the tavern through the real host to `.preview/fx/*.png`.
