# Bodies in each other's way

> Index: [docs/index.md](../index.md). Code: `content/bodies.ts` (how big, how heavy), `sim/bodies.ts`, `sim/step.ts` (the player's step). Tests: `tests/bodies.test.ts`.

People, beasts and golems take up room. The golem cannot walk through them, and they do not stand on top of each other.

## The rule

**A body at a run goes through anybody lighter than itself, and through nobody else.** Weight is a class (`HEFT`): slight (slimes, skeletons, sheep), person, golem, massive (guard golems, the Guardian).

- **Walking,** the golem is stopped by anyone.
- **Running,** it goes through people, the watch included, at `barge` of its speed, and knocks them aside. It is still stopped by golems, and guard golems do not budge.
- Nothing in the code says "guard" or "player". Whoever learns to run next, or is built heavier, follows the same rule.

## Nobody gets walled in

- Somebody leaned on for `ask` seconds steps aside if they can.
- If they cannot, the golem squeezes past after `squeeze` seconds. Nobody hostile gives way at all.
- Whoever already overlaps somebody can always walk out of it.
- Two NPCs stuck against each other for `jam` seconds edge past. So does one whose way the golem is standing in: it cannot shut anybody in by blocking a door.

## NPCs among themselves

`tickBodies` runs once everyone has moved and pushes overlapping bodies apart, the lighter one further. Somebody sitting, behind a counter, on a gate or at work is not moved. Only bodies near enough to be seen are looked at ([simulation by distance](lod.md)).

This is separate from `sim/collision.ts`, whose boxes are what walks are *planned* round. People move, so nobody plans round them.

## Adding to it

A kind of body is a `BUILDS` row, named in `BUILD_BY_DEFINITION` (by actor definition) or `BUILD_BY_ARCHETYPE` (by trade). Anyone not named is a `person`.
