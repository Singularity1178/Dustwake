# The Aligarch region: where the map sits, and how big Aligarch is

> Index: [docs/index.md](../index.md). Code: `content/places.ts` (`COUNTRY_PAD`, `FAR_PAD`), `content/geography.ts` (`STUB_VILLAGES`), `wildland.ts`. Source: the Aligarch atlas (the `Aligarch_atlas_source` zip: `world.py`, `sheet3.py` and the rest; **not** in this repo).

This is a worldbuilding note. Nothing in it is in the game's text yet, and nothing in the code depends on it except the seven placeholder villages and the names and character of the four bands of country round the map.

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

## What is on the map now

The playable map is the old strip with country set round it. Scale between places (not inside a town) is **about 0.15 km a tile**: the ruins are 23 km from Westwake and about 150 tiles away. So the new ground reaches roughly 8 to 14 km past the old edges, and the whole map lies deep inside Aligarch under the new borders.

| Band | Atlas feature it stands for | Character |
|---|---|---|
| THE NORTH COUNTRY | Throne Road north toward the post and Cray Bridge | Mixed meadow and wood. Throne Road runs on, paved. |
| THE SOUTH COUNTRY | The Sel valley, toward Maddern and Midaure | Meadow, wetter ground and hollows to the south. Throne Road runs on. |
| THE WOLD DOWNS | The wool country west of Westwake | Open, rockier, few trees. The West Road runs on toward Elmsford. |
| THE EAST WOOD | The East Wood, toward Veyrhold's hills | Thickest wood. No road. |

The map is closed by thicket on all sides except where the Throne Road leaves north and south and the West Road leaves west. The edge is the map's, not the world's: the roads are the ways out.

### Placeholder villages

The atlas puts these beyond the country, at their real distance (108 tiles to the km: `TILES_PER_KM`). Each is **one marker stone in a bare clearing at the end of a walkable track** (the Throne Road and West Road run on into black, solid far ground), with no zone and nobody living there, so they are easy to replace when a village is wanted (`content/geography.ts: STUB_VILLAGES`, offsets in `km`; examine the stone for the atlas's note). Overworld tile (x, y):

| Village | Offset from Westwake | Direct | Tile | Walk (x1.25 on tracks, 3.48 tiles/s) | Pop | Trade |
|---|---|---|---|---|---|---|
| Dale | 9.0 km N, 3.6 km W | 9.7 km | 1541, 191 | about 1310 tiles / 376 s | 120 | wool and mutton |
| Hale | 10.4 km N, 3.4 km E | 10.9 km | 2297, 40 | about 1480 tiles / 424 s | 140 | oats and flax |
| Greaves | 9.5 km N, 16.5 km W | 19.0 km | 148, 137 | about 2570 tiles / 739 s | 110 | sheep folds |
| Wick | 5.6 km S, 3.4 km W | 6.6 km | 1563, 1768 | about 880 tiles / 254 s | 210 | greens and geese |
| Marsh End | 10.4 km S, 1.2 km W | 10.5 km | 1800, 2286 | about 1410 tiles / 406 s | 90 | reeds, eels, thatch |
| Farrow | 8.2 km S, 5.6 km E | 9.9 km | 2535, 2049 | about 1340 tiles / 385 s | 150 | pigs and beans |
| Thatcher's Cross | 9.0 km S, 17.5 km W | 19.7 km | 40, 2135 | about 2660 tiles / 763 s | 150 | wheat |

Hale: the atlas data (`sheet3.py`) puts it 10.9 km from the town (3.4 km E, 10.4 km N); a map measurement of 6.0 km (2.2 E, 5.6 N) would be `km: { dx: 2.2, dy: -5.6 }`. The atlas figure is used so all seven are consistent.

Other atlas villages (Barrow, Wells Green, Bracken, Kemp's Mill and so on) fall **inside the old strip** and were not added. Hollow, Fletcher's End, Pike's Ford and Salter's Rest are not placed.

## Notes for building here

- Tile coordinates in code that name the overworld are absolute and changed by the expansion; always go through `SITE_AT` (a site's own origin), `STRIP_ORIGIN` or `sitePx`. The strip's own builders and steps work in strip coordinates and know nothing of the country.
- To grow the map again, change `COUNTRY_PAD` or `FAR_PAD` and bump the save version: the migration (`toWiderLand`) is frozen, so a new pad needs a new migration.
