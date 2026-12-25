# Wild sites: places out in the country that no village owns (v51)

> Index: [docs/index.md](../index.md). Code: `content/wildSites.ts` (where), `goblinCamp.ts` (the camp builder). Tests: `tests/goblinCamps.test.ts`. Who lives in a camp: [goblins](../sim/goblins.md).

A wild site is a place somebody has made in the kingdom's country without being part of the kingdom. The first are goblin camps. Others will come (`WildSiteKind`), and they share the same land, so they share the same spacing.

## Few, and far apart
The whole kingdom will be full of things one day, and the player's early game is spent in one small part of it: Westwake, Bracken, Dale and Marsh End. **A camp is somewhere to come across, or to be sent to. It must never be one of a cluster.** So the home country has two, at opposite ends:

| | Where | Who | For |
| --- | --- | --- | --- |
| Mudear camp | The woods east of Bracken | 8 | The first one: near a village, a short fight |
| Redthorn camp | The far south-east, as far from anybody as this country goes | 16 | Somebody who has done this before |

`SITE_SPACING` is the least distance in tiles, and the test holds every row to it:

| Between | Tiles | Why |
| --- | --- | --- |
| Two tribes | 200 | Neither would stand for the other's fires |
| Any two wild sites | 90 | Whatever they are: near half a minute's walk, three screens, with nothing in it |
| A site and a settlement's edge | 20 | Near enough to steal from, too far to see |
| A site and a road | 40 | Nobody is set upon for keeping to the road |

The golem covers 3.75 tiles a second with its arm, 3 without. In a straight line, which no path is:

| | Mudear camp | Redthorn camp |
| --- | --- | --- |
| The other camp | 233 tiles, 62 s | |
| Westwake | 247 tiles, 66 s | 201 tiles, 53 s |
| Bracken | 64 tiles, 17 s | 199 tiles, 53 s |
| Dale | 293 tiles, 78 s | 377 tiles, 101 s |
| Marsh End | 416 tiles, 111 s | 270 tiles, 72 s |

New country should get its own few, by the same rule. Do not add a third to this part of it.

## Where goblins choose
Woods or broken ground with one way in; within a night's walk of something to steal; never in sight of a house or a road. They keep watch on the way in and leave thicket at their backs.

## What a camp is made of
`pitchCamps` runs over the finished land, so nothing that was there before changes its id. For each row it clears the ground, then sets a fire in the middle, the boss's hall at the back, hovels and burrows down the sides with a nest each, the heap of what they have stolen, a pen, drying racks, and stakes and lookouts' perches at the front. Alarms of bones hang round it, and there are signs on the way in for whoever looks: a marker, a snare, old bones.

Each camp is a zone of its own (`wake: "whole"`: [level of detail](../sim/lod.md)) with everything in it under `<site>/`. Spots: `bed.N`, `camp.N` (by the fire), `post.N`, `hunt.N`, `forage.N`.

## Another sort of place
A `WildSiteKind`, a builder called where `pitchCamps` is, and rows. Whoever lives there is an NPC or a creature: decide which first ([the rule](../sim/npcs-and-creatures.md)).
