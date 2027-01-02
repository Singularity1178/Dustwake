# Travellers: who is on the roads, and why (v63)

> Index: [docs/index.md](../index.md). What they ride and drive: [riding.md](riding.md). The country they cross: [the Empire](../world/kingdom.md). Tests: `tests/roads.test.ts`, `tests/travel.test.ts`, `tests/riding.test.ts`.

People go from place to place all over the Empire, by day and in all its towns, built or not. They haul, sell, stock up, visit, look for work, carry the post, guard what is worth stealing, or are only passing through.

## The rules

- **Everybody on the road has a reason to be there.** A trip is not written until it says who goes, with what, where to and why. They say why to each other on the way, and to the golem.
- **How they go fits how far.** A short way is walked. A long one is ridden or driven, and goods go on wheels or on a pack animal.
- **Nobody crosses the Empire in a day.** They stop at noon, and at dusk they make camp: a fire, tents, the beasts tied and fed. Only the post rides through the night.
- **It holds for the whole Empire**, and not only for the country that is built. Where a town is not built yet the journey ends at a stand-in (below).
- **Goods go the way the atlas says they do**: grain and silver to the capital, gems to Kilnholm and golems from it, iron from the north, salt from the coast. See [the Aligarch region](../world/aligarch-region.md).
- **Which peoples live in the other kingdoms is undecided.** Foreigners differ in dress and in name, and in nothing else. Their names (`content/roadfolk.ts: FOREIGN_NAMES`) are stand-ins until that is settled.

## How it works

| | Is | Where |
| --- | --- | --- |
| **Trips** | The table of who goes where, how often, with what, and what they say about it | `content/travel.ts: TRIPS`, `PARTIES`, `CARGO` |
| **Road people** | Their trades, outfits, hours and talk | `content/roadfolk.ts` |
| **The roads** | The highways, lanes and Westwake's streets as one network: the shortest way between any two places, as one line | `world/roads.ts` |
| **The timetable** | Where every party is at any moment | `sim/journeys.ts` |
| **A party on the move** | Who goes where in the line | `sim/lineup.ts` |
| **A stop** | What each of them does at a camp, at noon and in a town | `sim/camps.ts` |
| **Those near the golem** | The people, beasts and wagons that are really there | `sim/travel.ts` |
| **Light and sound** | Campfires, lanterns, hooves and wheels | `view/roadFx.ts` |

**The timetable is worked out and never stored.** A journey is a list of stretches: `road`, `halt` (noon or night) and `stay` (in a place). It follows from the world's seed and the trip's id, so the whole Empire travels at no cost: fifty to eighty parties are out at any hour, and none of them exists until the golem comes near. Chance goes by the trip's id and not by its row, so a new trip changes nobody else's.

**Near the golem a party is made real**, set down where it has got to, and goes on from there on its own feet (`NEAR`). Well away from the golem it is let go again (`FAR`) and the timetable has it back. **In a town it is the town that has to be near**, not the head of the line: the wagon stands in a yard while its people are at the stalls and the inn, and they would otherwise come out of nothing in a street the golem is in (`within`). A party is not let go for distance while one of them is in view. So somebody met on the road has come from where they say, can be met again further on, and is at home when they are home. Regulars are the same people every time. Whoever dies on the road is not on it again.

A party that is held up (talking, frightened, or with a golem standing in front of the horses) is late, and makes up the time afterwards. A wagon goes round the golem where there is room. Where there is none, as on a bridge, it waits and calls out.

Every seventh day is market day at Westwake, and the roads to it are busier the evening before and that morning.

Travellers are NPCs like any townsperson. Horses, cattle and wagons are actors of their own ([which is which](npcs-and-creatures.md)). The parties that are out are in the save (`World.travel`). An older save starts with empty roads, which fill at once.

## Halts, wayhouses and gatehouses

`wayside.ts` sets these out beside the roads. Their ids begin with `wayside/`, and nothing of them can be gathered ([why](../world/kingdom.md#how-it-is-made)).

- **Halts**: cold fire rings with logs and a hitching post, every five or six minutes' walk. Each has room for one to three parties. Every third one has a trough and a stone as well.
- **Wayhouses**: one on each plot that has no town yet. **This is the stand-in for the end of a journey**: people arrive, go in, and come out again when it is time to leave.
- **Gatehouses**: one across each of the three roads out of the Empire. Foreigners come in by them, and whoever goes abroad leaves by them.

## When a town gets built

No trip has to change. The wayhouse goes when the town's row leaves `PLOTS`. In its place the town needs:

1. Its streets, and where on them a journey ends, in `world/roads.ts: homeLines`.
2. A row in `content/travel.ts: STAYS`: where a load comes off, where beasts are tied, and where people spend the day, eat and sleep. Westwake's rows and the villages' are the examples.

`tests/roads.test.ts` fails if any place cannot be reached from any other, or if something stands in a road that is used.

## Adding a trip

Add a row to `TRIPS`. The comments on `TripDef` and `StopDef` say what each field is. If nobody suitable travels that way yet, add a party to `PARTIES` first. Then run `node scripts/lint-content.mjs`: its `travel` rule checks the row, and the length of what they say.

## Looking at it

In the game with `?debug`: `Ctrl+0`, TELEPORT. NEAREST PARTY ON THE ROAD and NEAREST HALT WITH PEOPLE AT IT are under ROADS AND COUNTRY. Every wayhouse and gatehouse is under EMPIRE TOWNS.

Pictures without the game: `node scripts/travelPreview.mjs <people|beasts|rigs|road|noon|night|towns>`, into `.preview/travel/`.
