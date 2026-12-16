# The Aligarch region: where the map sits, and how big Aligarch is

> Index: [docs/index.md](../index.md). Code: `content/places.ts`, `content/villages.ts`, `village.ts`, `wildland.ts`. Source: the Aligarch atlas, sheet III and `data/world.json` (`westwake_district`), not in this repo.

The atlas supplies the local bearings, populations and trades. Its old imperial borders do not apply. Westwake is a market near the frontier of the smaller south-western empire.

## The decision: Aligarch is a middle-strength realm

The atlas draws Aligarch as a continental power: seven provinces, about 476,000 km² and 8.5 million people. That is too much for this world. Aligarch should be **middle strength: not weak, not top tier.**

**Aligarch is the south-west corner of the atlas: the Crownlands, the Wolds and Midaure, and nothing else.** By the atlas's own province areas that is about 43,000 + 62,000 + 54,000 = **160,000 km²**, a little more once the eastern frontier is pushed out (below): call it **160,000 to 180,000 km² and about 3 million people**. That is England and Wales (about 151,000 km²) to Piast Poland (about 233,000 km²): big enough for real armies, the Solmere and Selhaven sea trade, and the Midaure grain, with no overwhelming manpower or depth. The other four provinces become other powers:

| Atlas province(s) | Becomes | Role |
|---|---|---|
| Ysmark and Norreach (north) | **a northern kingdom** | Timber, fur and iron; the Throne Road's other end. First foreign town on the road is Cray Bridge. |
| Veyr March and the Veyr Hills (east) | **a hill realm** | Holds the Redseam rubies (see below) and the Veyrhold ruins' hinterland. |
| Southmarch (south coast: Merrow, Westcliff) | **a free-port league** | Rivals and partners at sea. |
| The remaining eastern provinces | not needed | Off the map; leave them vague. |

### Where this differs from the suggestion this came from

The suggestion (keep the Crownlands, Wolds and Midaure; push the east border 30 to 50 km into the Veyr Hills) is right, and Westwake does work as a market town on it. Three things I changed or added:

1. **The Redseam rubies.** In the atlas the Veyr March holds the Redseam and the crown monopoly on ruby. Golem cores are ruby. If the March is a foreign realm, Aligarch's golem trade, the thing this whole game is about, **depends on importing its cores.** Keep that. It is the best argument for "middle strength": Aligarch has the craft (the Kilnholm works, the rune colleges) and its neighbour has the stone. It makes cores dear and rationed, gives the hill realm leverage, and explains why a ruin in the hills (Veyrhold, 23 km east of Westwake) matters to everyone.
2. **"Empire" stays, as a faded title.** The game's text already says "the empire" and "the Throne". Do not rewrite it. In the fiction the Throne still styles itself an empire because it once held all seven provinces; the four that left are why it is now a kingdom in everything but the title. Westwake's people say "the empire" the way a retired colonel says "the regiment".
3. **Pin the north border, not just the east.** The suggestion only pushes the east frontier. The northern edge needs a line too: the divide between the Wold Water and the Ysk, about 85 to 90 km north of Westwake (3 to 4 days). The toll and customs post sits there on the Throne Road. Cray Bridge, the first foreign town, is a further 70 km on.

### Westwake on that map

Westwake (atlas 560, 340) sits on the Throne Road in the north-east of the Wolds. It is **not** on the border. With the east frontier 30 to 50 km out in the Veyr Hills and the north post 85 km up the road, it is the first big market a northern or hill merchant reaches **inside** Aligarch: pelts and iron come down the Throne Road and are sold there, to avoid paying more duty deeper in. That is the role the game gives it (a chartered market for wool, pelts and stone). Its east flank is the Veyrhold marsh and then the hills; its supply is the Wolds behind it (Fleecewell, Cold Ashby, Pellow) and the barge route west to Elmsford on the Sel. None of that is exposed to the east.

## Walks from Westwake

The new lanes keep the bearings on sheet III, not a uniform tiles-per-kilometre scale. The old scale put Dale and Marsh End more than six minutes away through empty ground. Here the three short journeys start at a gate, head out on a maintained road, turn at a trade sign and end in the village. The walk from the centre of town to that gate is extra.

| Settlement | Atlas offset | Roll | Market goods | From | Repaired | Damaged |
|---|---|---:|---|---|---:|---:|
| Bracken | 8.8 km E, 3.6 km N | 80 | Charcoal and honey | East Gate, north to the bee | 62.3 s | 77.8 s |
| Dale | 3.6 km W, 9.0 km N | 120 | Wool and mutton | West Bar, north at the fleece | 63.0 s | 78.7 s |
| Marsh End | 1.2 km W, 10.4 km S | 90 | Reeds, eels and thatch | East Gate, south to the eel | 65.6 s | 81.9 s |

`node scripts/test.mjs overworld` measures each gate-to-green walk at 60 Hz with the real acceleration, changing stride, diagonal input and collisions, no speed runes or time acceleration. The roll is a fictional population, as in Westwake. The simulation follows 25 outdoor residents and one worker inside each of the three workshops. They follow local work and social routines. Examine the produce and signs or talk to the workers; goods are not a buying and selling system.

Open downs, forest and marsh surround the lanes. The drovers' shelter, honey cart and reed stacks mark the approaches. The Throne Road and West Road stop in thicket beyond the turnings; the edge of the playable ground is not a political boundary. There are no tracks or settlement markers for the other atlas villages.

## Notes for building here

- Tile coordinates in code that name the overworld are absolute and changed by the expansion; always go through `SITE_AT` (a site's own origin), `STRIP_ORIGIN` or `sitePx`. The strip's own builders and steps work in strip coordinates and know nothing of the country.
- To grow the map again, change `COUNTRY_PAD` or `FAR_PAD` and bump the save version: the migration (`toWiderLand`) is frozen, so a new pad needs a new migration.
