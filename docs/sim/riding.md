# Riding and driving

> Index: [docs/index.md](../index.md). Who is on the roads and why: [travel.md](travel.md). How the sprites are made: [people and creatures](../art/creatures.md).

**A rider is its own sprite and never part of the animal.** A horse is drawn as a horse. Whoever is on it is drawn as themselves, sitting, and lifted into the saddle. Nobody paints "a guard on a horse".

The reason is what comes later: any NPC added to the game can then ride anything that can be ridden, with no new art for the animal, and a new animal can be ridden by everybody there already is. The same goes for the bench of a wagon.

## The three parts

| | Is | Where |
| --- | --- | --- |
| **The mount** | An actor of its own, with its own sprite. It knows nothing of riders | `beastArt.ts` (horses, mules, cattle), `rigArt.ts` (what goes on wheels) |
| **The rider** | The same actor they are on foot, in a pose for sitting there: `ride` (astride) or `rein` (on a bench) | `folkArt.ts` for people |
| **The seat** | Where on it somebody sits: how high, how far forward, in which pose, and from which side it stands in front of them | One row in `content/mounts.ts: SEATS` |

`Actor.riding` is the id of what somebody is on. It is on the actor, and not in the travellers' own state, so that anybody can have it. `sim/riding.ts` has all of it: `stepUp` says where to stand to get up, `mount` puts somebody up, `carry` keeps them where it is as it goes, and `dismount` sets them down on free ground beside it. `view/actors.ts: riderLift` lifts whoever has it by the seat, whatever sort of actor they are, and by the animal's stride.

## Putting somebody new on a horse

1. If they are drawn by `folkArt.ts`, there is nothing to draw: every trade and every outfit has the poses.
2. If their people have a painter of their own (the goblins do), give that painter a seated pose. Paint it standing on the ground line like any other. The seat does the lifting.
3. Call `mount(w, them, horse)`.

## Adding something to ride

1. Give it a row in `content/actors.ts` and a painter, with nobody on it.
2. Give it a row in `SEATS`. Check all four ways it can face in the picture sheets: `node scripts/travelPreview.mjs beasts,rigs`.

Saddles, collars and packs are the animal's, because they are on it whether or not anybody is (`beastArt.ts: Tack`).
