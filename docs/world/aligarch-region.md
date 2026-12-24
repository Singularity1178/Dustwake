# The Aligarch region: where the map sits, and how big Aligarch is

> Index: [docs/index.md](../index.md). Code: `content/places.ts`, `content/villages.ts`, `village.ts`, `wildland.ts`. Source: the Aligarch atlas, all three sheets and `data/world.json`, not in this repo. See also [golem cores](golem-cores.md).

The atlas supplies the borders, bearings, populations and trades. It was redrawn to match this page, so the two agree. If one changes, change the other.

**Westwake, Dale, Marsh End and Bracken are built. Their places in the atlas are fixed.**

## Aligarch is an average kingdom

**Aligarch is three provinces: the Crownlands, the Wolds and Midaure.** That is about **150,000 km² and 3 million people**, the size of England and Wales. It has a real army, a sea trade through Solmere and Selhaven, and the Midaure grain. It does not have overwhelming numbers or depth. It is middle strength: not weak, not top tier.

**Its people are mostly human, and humans have no innate abilities.** Other kingdoms have peoples who are born with some. Aligarch's advantage is its golems, and they put it on an equal footing with those kingdoms, not above them. Which peoples live where is not decided; do not assume one in dialogue until it is.

**"Empire" is a faded title.** The game's text says "the empire" and "the Throne". Keep it. The Throne once held all the lands on the atlas and still styles itself an empire, though it is now a kingdom in everything but the name. Westwake's people say "the empire" the way a retired colonel says "the regiment".

| Neighbour | Once the province of | Role |
|---|---|---|
| **The northern kingdom** | Ysmark and Norreach | Timber, fur, pelts and iron; the Throne Road's other end. The first foreign town on the road is Cray Bridge. |
| **The Hill Realm** (the Hill Kings) | the Veyr March | Rubies from the Redseam, other rare stones, and silver. It buys golems and grain. |
| **The Free-Port League** | Southmarch | Wine, oil and overseas goods from Merrow. Rivals and partners at sea. |

### Golems, and what the neighbours have to do with them

Aligarch digs its own common gems, at Candlestone in Midaure, so its ordinary golems depend on nobody. The rare stones for its strongest golems are mostly bought, and the rubies come from the Hill Kings. That is the balance: they have the stone, Aligarch has the craft. "THE HILL KINGS SELL US RUBIES." "AND WE SELL THEM GOLEMS." The rest is in [golem cores](golem-cores.md).

### Westwake on that map

Westwake (atlas 560, 340) sits on the Throne Road in the north-east of the Wolds. It is near the frontier but **not** on it:

- **North:** the frontier follows the divide between the Wold Water and the Ysk. The customs post, Northbar, stands on the Throne Road 81 km from town, a little over three days. Cray Bridge is a further 77 km.
- **East:** the Hill Realm begins 49 km away in the Veyr Hills, past the Veyrhold ruins (23 km).

It is the first market a northern merchant reaches **inside** Aligarch. Pelts and iron come down the Throne Road and are sold there, to avoid paying more duty deeper in. That is the role the game gives it (a chartered market for wool, pelts and stone). Its supply is the Wolds behind it (Fleecewell, Cold Ashby, Pellow) and the road west to Elmsford, where the barges on the Sel begin.

The country round it is thin: about 20,000 people on the 74 x 54 km of sheet III, most on farms and in hamlets the sheet does not draw.

## Walks from Westwake

The new lanes keep the bearings on sheet III, not a uniform tiles-per-kilometre scale. The old scale put Dale and Marsh End more than six minutes away through empty ground. Here the three short journeys start at a gate, head out on a maintained road, turn at a trade sign and end in the village. The walk from the centre of town to that gate is extra.

| Settlement | Atlas offset | Roll | Market goods | From | Repaired | Damaged |
|---|---|---:|---|---|---:|---:|
| Bracken | 8.8 km E, 3.6 km N | 80 | Charcoal and honey | East Gate, north to the bee | 62.3 s | 77.8 s |
| Dale | 3.6 km W, 9.0 km N | 120 | Wool and mutton | West Bar, north at the fleece | 63.0 s | 78.7 s |
| Marsh End | 1.2 km W, 10.4 km S | 90 | Reeds, eels and thatch | East Gate, south to the eel | 65.6 s | 81.9 s |

`node scripts/test.mjs overworld` measures each gate-to-green walk at 60 Hz with the real acceleration, changing stride, diagonal input and collisions, no speed runes or time acceleration. The roll is a fictional population, as in Westwake. The simulation follows 25 outdoor residents and one worker inside each of the three workshops. They follow local work and social routines. Examine the produce and signs or talk to the workers; goods are not a buying and selling system.

Open downs, forest and marsh surround the lanes. The drovers' shelter, honey cart and reed stacks mark the approaches. Beyond the turnings the Throne Road and the West Road go on through the thicket that closes this country, into the rest of the Empire, which is laid out to the atlas's scale with its towns marked but not built: [the Empire in rough](kingdom.md). There are no tracks or markers for the atlas's smallest villages.

## Notes for building here

- Tile coordinates in code that name the overworld are absolute and changed by the expansion; always go through `SITE_AT` (a site's own origin), `STRIP_ORIGIN` or `sitePx`. The strip's own builders and steps work in strip coordinates and know nothing of the country.
- To grow the map again, change `COUNTRY_PAD` or `FAR_PAD` and bump the save version: the migration (`toWiderLand`) is frozen, so a new pad needs a new migration. Growing east or south moves nothing (v46 did); growing north or west moves every saved position.
- The Empire's ground is drawn from the atlas's lines (`content/kingdomMap.ts`). If the atlas changes there, change them too.
