# The Aligarch Empire, laid out in rough (v46)

> Index: [docs/index.md](../index.md). Code: `content/kingdomMap.ts` (the atlas's lines), `content/kingdom.ts` (scale, places), `kingdom.ts` (the builder), `world/compose.ts` (`ground`). Tests: `tests/kingdom.test.ts`. See also [the Aligarch region](aligarch-region.md) and [the overworld](overworld.md).

![The overworld: the Empire, its rivers and roads, and the outline of each place](kingdom.png)

The whole Empire is on the surface: coast, frontier, woods, hills, rivers, roads and bridges are real ground you can walk. Its towns are not built. Each has a **plot**: a line of kerb stones round the ground it will take, and inside it, written on the grass, its name, what it is and its size in tiles. The name is written again beside each road in.

Westwake, its villages, the ruins and the country round them are where they were. That is the early game. The rest is for later, when the player has faster ways to travel than walking.

## Scale

**5.5 tiles to an atlas kilometre**, the same in both directions (`KM`). The atlas is pinned to the ground at Westwake's crossroads (`toTile`, `toKm`). The surface is 3136 × 3376 tiles.

| From Westwake to | Tiles on foot | Walking, repaired |
|---|---:|---:|
| Northbar | 480 | 2 min |
| Elmsford | 650 | 3 min |
| Maddern, Corbel Cross | 900 | 4 min |
| Selhaven | 1,460 | 6.5 min |
| Ambrel | 2,120 | 9.5 min |
| **Solmere** | 2,540 | 11 min |
| Cape Sunwatch | 3,840 | 17 min |

(`tests/kingdom.test.ts` measures them: planned paths, counted in four-way steps, at 3.75 tiles a second. A sprint nearly halves them.) At the atlas's true size the capital would be days away. At a scale much smaller than this the Empire would be a park with a town every screen, and there would be no room for anything that is not the Throne's.

**The country already built is not to this scale.** A place you live in needs more ground than a place you pass through: at 5.5 tiles to the kilometre Dale would stand in Westwake's own fields. So the kingdom is fitted round the *home land* (`HOME_LAND`) and two lines are bent for it. The Sel is carried south past Marsh End, and the Throne Road and the West Road start where the old paving stopped. The home land keeps its closing thicket: the ways out are the three roads.

## The places

The atlas names about twenty-five. Sixteen are kept.

| Plot | Tiles | Why it is in |
|---|---:|---|
| **Solmere** | 240 × 180 | The capital: the Throne, the mint, the rune college. At the mouth of the Aure, harbour included (the atlas's Lanternhithe) |
| Selhaven | 160 × 120 | The western port; weavers |
| Ambrel | 150 × 110 | The grain exchange, where three rivers meet |
| Kilnholm | 120 × 90 | Clay pits and the golem works |
| Elmsford | 120 × 88 | The Legate's seat; the first town west, where the barges start |
| Maddern | 104 × 72 | The Throne Road's bridge over the Aure |
| Corbel Cross | 100 × 68 | The cattle and horse fair |
| Candlestone | 72 × 60 | The gem pits: common stones for golem cores |
| Fuller's Reach, Millrace, Longacre, Brackwater | about 60 × 46 | Stops on the long roads: fulling, flour, grain, salt |
| Cape Sunwatch | 56 × 48 | The lighthouse and sea fort at the land's end |
| Northbar, Eastbar, Southbar | 44 × 36 | The Empire's gates, each just inside the frontier on its road |

For comparison, Westwake is 120 × 88 and a village about 60 × 50. The sizes are guesses to plan with.

Left out: Highmead, Orrin, Pellow, Gannet Head, Fleecewell, Cold Ashby and Sheafton. They are small, near something that does the same job better, and would only thin the others out. Their positions are still in the atlas.

**Between them.** The plots take about 3% of the Empire's ground, and the closest two (Kilnholm and Solmere) are 100 tiles apart. The rest is free for things that are not the Throne's (ruins, dens, camps, a hermit, other peoples' enclaves). The largest open stretches, in overworld tiles:

| Ground | x | y |
|---|---|---|
| The western heaths, between Selhaven and Solmere, with a big wood in the middle | 100–1000 | 1500–2350 |
| The wolds north of the West Road | 1080–1770 | 550–1130 |
| The north-western arm, past Selhaven | 270–630 | 800–1190 |
| The downs between Elmsford and Corbel Cross | 1500–1950 | 1440–1640 |
| South of the Aure, below Ambrel | 1250–1900 | 2250–2700 |
| The south-western cape | 350–1400 | 2850–3300 |
| The eastern hills round Candlestone | 2300–3050 | 2120–2520 |

**Other kingdoms.** Beyond the frontier is solid thicket. Each border road runs a few tiles past it and stops. The northern kingdom has its ground waiting (everything above the frontier, about y 0–600, with its real coast); the Hill Realm (east) and the League (south) have a strip each, and will need the map widened.

## How it is made

`kingdomLand()` makes the ground once and keeps it: ten million tiles in about a second. In order: sea everywhere, land (thicket), the Empire's open ground and woods, the shore, the home land's thicket, river banks, rivers, road shoulders, roads (boards where one crosses water, so every crossing is a bridge), plots.

`composeArea` takes that ground as its bottom layer (`ComposeDef.ground`) and sets the sites down on it, so nothing already built is touched. `markPlots` then adds the plots' zones, after every zone there was, and their lettering (the `plotletter` decal, `art/decals.ts`).

**Nothing out there can be gathered**, no trees or bushes, on purpose. All that stands there is for the people on the roads: halts, wayhouses and gatehouses (`wayside.ts`, [travellers](../sim/travel.md)). Anything that can be gathered on ground no zone covers becomes work the golem can be sent to (`sim/orders.ts`), and a few hundred thousand of them would have to be kept, indexed and compared at every save. Woods are thicket tiles. Real planting should come with a zone of its own.

**The sea is drawn with the rivers' water**, weed and all. It needs art of its own (`art/water.ts`).

Look at it: `node scripts/kingdomPreview.mjs [tiles per pixel] [out.png] [x,y,w,h]` draws the map above, or part of it. In the game: `Ctrl+0`, TELEPORT, any of the places by name.

## Building one of these places

1. Write its site as usual ([adding a place](overworld.md#adding-a-place)), the size of its plot or smaller.
2. Put it at `plotRect(...)` in `SITE_AT`, and give it a row in `COUNTRY_SITES`.
3. Take its row out of `PLOTS`. The outline, the lettering, the placeholder zone and the wayhouse go with it. Keep the id for the site's zone, so a save that has discovered it still has.
4. The road or river that crossed the plot is ground under the site: the site covers it, so lay it again inside, or add a seam.
5. Give travellers somewhere to arrive: [what a new town needs](../sim/travel.md#when-a-town-gets-built). The journeys to it stay as they are.

If a plot turns out the wrong size, change its row: everything about it follows.
