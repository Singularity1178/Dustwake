# Simulation level of detail (Phase 0.2)

> Index: [docs/index.md](../index.md). Code: `sim/lod.ts`, `stepWorld` (`sim/step.ts`), `tickFolk` (`sim/folk.ts`). Tests: `tests/timestep.test.ts`, `tests/soak.test.ts`.

## Tiers
| Tier | Who | How it is stepped |
| --- | --- | --- |
| active | within the in-view box round the player (the widest zoom's 640x360 view plus 96 px) | every tick |
| near | the player's area, inside the bubble round the player (1040 x 720 px each way), or anywhere in a settlement zone that is awake | on a 0.1 s beat, the step that long, cut into pieces of at most `maxStep` (0.1 s) |
| far | any other area, and the same area beyond the bubble | routine actors (townsfolk) not at all: they are set down where the hour says when someone comes near; actors with work (a task, a queue, an order) on a 0.5 s beat, walking abstractly (their planned path, no other bodies) |

Since v21 the surface is one large area ([the overworld](../world/overworld.md)), so "near" is no longer "the rest of the player's area". Zones decide it: a zone that wakes whole (a town) is awake while the player's bubble touches its rect, and then all of it is near; open country is near only inside the bubble. `wakeZones` works that out each tick; `LodState.awake` holds the result.

The beat is `floor((time + hash(id) * period) / period)` changing: a pure function of world time and the actor's id. There is no per-actor LOD state, so LOD is deterministic, survives a save and load exactly, and gives the same world at 1x and 8x.

## Travellers
People on the roads ([travel.md](travel.md)) are not actors at all until the golem is near. Where a party is at any moment is read off the timetable (`sim/journeys.ts`), a pure function of the seed and the clock, so hundreds of journeys cost nothing. A party is made when it is within `NEAR` (640 by 480 px, and the length of its line) of the golem and taken away beyond `FAR` (880 by 700), both out of view at the widest zoom. While it stops in a town, that is measured to the town (its zone) and not to the party, since its people are all over it. `enableTravel(w)` switches them on, as `enableLod(w)` does this; a headless test without it has empty roads.

## Areas and catch-up
With LOD on, areas other than the player's do not tick their own features (the mana works, the ritual's charge). `Area.lastTicked` records when one last did (saved in v20 as `lastTicked` when it differs from the save's time). When the player comes into an area, `focusTick` runs the `CATCH_UP` hooks (`sim/step.ts`) with `world.time - area.lastTicked`: the mana works run for the time away and the ritual advances by it, and `folkCatchUp` settles the area's people (the townsfolk's `settle`, generalised into a hook). Add a hook for any new area feature that runs on time.

## Policy
`World.lod` is a host policy, never saved: `null` steps everything every tick, as before (the default for headless behaviour tests, which specify exact timings). The game enables it from settings ("Simulation LOD", on by default); the soak harness always does.

## Who is beside whom
Whatever a person asks about those round them (who to steer round, who to step aside for, who to talk to, is somebody standing where they are going) goes through `actorsNear(w, area, x, y, r)` (`world/presence.ts`), never a walk through `actorsIn`: everybody asking about everybody is the square of the crowd. While the townsfolk take their turns (`tickFolk`) the player's area is kept as a grid of 48 px cells and only the cells round the point are looked in. The answer comes in `World.actors` order, so it is what walking the list would give.

- The grid is made between `openNear` and `closeNear` and nowhere else. Outside them, or for another area, the list is walked: the same answer, slower.
- `tickFolk` reports each person's move after their turn (`movedFrom`). Code that sets somebody *else* down elsewhere in the same area during a turn must call `nearLost()` (`moveTo` does); a change of area is seen through `presenceChanged()`.

What a person is doing by the hour (`planAt`) is likewise kept until the clock leaves that stretch of their routine. The plan returned is shared: read it, never write to it. `tests/presence.test.ts` holds both against the plain way.

## What a sleeping settlement costs
The world will hold many more people than anybody can see, so what somebody far away costs each tick is kept to a glance:

- **One sort, one list.** A system that ticks keepers, goblins, slimes, animals, skeletons or labour golems walks `actorsWho(w, is)` (`world/presence.ts`), a list kept while the same actors are there, never `World.actors`. `is` asks only what somebody was made as, never where they are or what they are at. `actorById` goes by a kept index too.
- **The cheap question first.** In a loop over people, where they are comes before anything that has to be worked out (are they hostile, what is their plan, is their body about). `lodTier` itself first asks whether they are on the ground the awake settlements cover (`LodState.within`).
- **Nobody is asked where they want to be if it could not be here** (`tickOne`): with the golem in a street, only that street's own people and those on a duty are.
- Townsfolk and beasts have neither pack nor gear slots, so their gear and pack are looked over once when the list of actors changes, not every tick (`stepWorld`).
- Interpolation remembers only those in view (`view/interp.ts`).

Measured December 2026, 150 people round the golem, mean per tick: 0.6 ms alone, 1.1 ms with 1,700 more asleep elsewhere, 6 ms with 9,000 (before: 2.7, 8.1 and 49 ms). It is still a little for each of them; past several thousand the next step is to not look at a sleeping settlement's people at all.

## Budget
`tests/soak.test.ts` runs a 300-actor town (60 s of game time, the player walking) and fails if the mean simulation time per tick exceeds 4 ms (a quarter of a 60 Hz frame) or p95 exceeds 12 ms. Since v62 people indoors are on the same map as those in the street, and are stepped with them: 3.2 ms mean and 5.1 ms p95 (about 80 active, 235 near, 130 far). If that ever runs out, people under shut roofs are the first who can go to a slower beat. Before v62, on the reference machine, a 45 s midday soak with the player walking among the townsfolk (about 80 actors active, 170 near, 55 far): 2.7 ms mean and 5.4 ms p95 per tick with LOD; with LOD off the same run takes 5.8 ms mean and 9.1 ms p95 and fails the budget (`node scripts/soak.mjs --residents 300 --seconds 45 --walk --no-lod`). LOD is what makes the 300-actor exit criterion hold. The first second (settling 300 people in where the hour says) costs about 0.5 s in total and is reported apart.
