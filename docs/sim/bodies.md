# Bodies in each other's way

> Index: [docs/index.md](../index.md). Code: `content/bodies.ts` (how big, how heavy), `sim/bodies.ts`, `sim/step.ts` (the player's step). Tests: `tests/bodies.test.ts`.

People, beasts and golems take up room. The golem cannot walk through them, and they do not stand on top of each other. It can push them.

## Pushing

**The golem pushes whoever it walks into, a little, so that nobody blocks it. Everything that is not hostile is pushed at the same rate, for convenience. What is hostile is pushed at a rate that varies: a guard golem at a lower rate, if at all, compared with a human guard.**

- The one rate for the calm is `BODIES_RULES.lean` (20 px/s): a person, a sheep, a slime, a labour golem, a guard golem, a powered worker.
- For whoever is after the golem it goes by weight (`leanHostile`, px/s): slight 16, person 10, golem 5, massive 1.
- The golem goes at the pace of the push: the two move together, along the way it is going. A row of bodies is pushed together, at the pace of the one hardest to shift.
- Nobody is pushed into a wall, a prop, water or a solid body. Against a wall they are slid along it, or off to the side.
- **A push is not an attack.** No reaction, no reputation, no quest.
- Afterwards they carry on by themselves: a hauler goes on with its run from where it is, a sentry walks back to its post, a worker goes back to its order.

**Some keep their place:** anyone seated or lying down, a shopkeeper behind the counter, a hauler sunk on its stand, anyone in the middle of a piece of work, and the Guardian and a dormant golem (solid, as before). All but the last two are squeezed past.

## At a run

Weight is a class (`HEFT`): slight (slimes, skeletons, sheep), person, golem (and horses, mules, oxen), massive (guard golems, the Guardian, wagons, tents).

**A body at a run goes through anybody lighter than itself, and through nobody else.** Running, the golem goes through people, the watch included, at `barge` of its speed, and knocks them aside. Golems it does not go through: it pushes them as it would walking. Nothing in the code says "guard" or "player". Whoever learns to run next, or is built heavier, follows the same rule.

## Travellers

Horses, wagons and tents are `planted`: nobody on foot shifts them. **A wagon does not run the golem over.** Its driver pulls up and calls out, and after a few seconds goes round. On a bridge with no way round they wait, call again, and in the end come on at a crawl ([travel.md](travel.md)).

## Nobody gets walled in

- People step out of the golem's way of their own accord where they can (`sim/folk.ts: makeWay`), as it comes at them. Somebody on a post does not: they are pushed off it, and walk back.
- Somebody who cannot be pushed on, leaned on for `ask` seconds, is asked again to step aside.
- Failing that, the golem squeezes past after `squeeze` seconds. Nobody hostile gives way like that.
- Whoever already overlaps somebody can always walk out of it.
- Two NPCs stuck against each other for `jam` seconds edge past. So does one whose way the golem is standing in: it cannot shut anybody in by blocking a door.

## NPCs among themselves

`tickBodies` runs once everyone has moved and pushes overlapping bodies apart, the lighter one further. Somebody sitting, behind a counter, on a gate or at work is not moved by other NPCs, nor is a `planted` build (that is between NPCs only; the golem's push has its own rule above). Only bodies near enough to be seen are looked at ([simulation by distance](lod.md)).

This is separate from `sim/collision.ts`, whose boxes are what walks are *planned* round. People move, so nobody plans round them. A powered worker has a box that NPCs plan round, but the golem's own step leaves it out (`actorBoxes`' `soft`) and meets it as a body.

## Adding to it

A kind of body is a `BUILDS` row, named in `BUILD_BY_DEFINITION` (by actor definition) or `BUILD_BY_ARCHETYPE` (by trade). Anyone not named is a `person`.
