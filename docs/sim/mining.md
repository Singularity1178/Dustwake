# Mining walls

> Index: [docs/index.md](../index.md). Code: `sim/mining.ts` (the blow), `content/geology.ts` (what the rock is and holds), `art/deep.ts` (how it looks). Tests: `tests/mining.test.ts`. Related: [levels](../world/levels.md), [breaking into a house](../world/buildings.md#breaking-in), [the quarry](../world/quarry.md), [fallen stone](../world/fallen-stone.md), [tasks and the attack](tasks.md).

Underground, a wall is rock, and a pick goes into it. What was wall is floor, and what was in it lies there to be picked up.

A wall somebody [built](building.md#walls) is no rock, though it stands underground: it is broken down by blows, or taken apart. A dressed wall of the halls can be mined, or [taken apart](building.md#old-walls) for what it is made of; while it is marked for that, a pick is only a blow to it.

## Rules

1. **It is the attack.** No mode and no extra key: a [pick head](inventory.md) on an arm, and a wall in front of the fist. Two heads do twice the work, and the slam three times, as with fallen stone.
2. **Any wall on an underground level**, every wall of the dungeon as well: out into the rock, or in from it. A house's walls are broken too, by a bare fist and by rules of their own ([breaking in](../world/buildings.md#breaking-in)); a town's wall never.
3. **A wall is the last thing a blow counts for.** A body, a bench, a loose rock or a fall in the way takes it instead, so nobody brings a wall down in a fight or by missing a crate.
4. **One tile at a time**: the first wall on the line of the blow.
5. **All of it comes at once**, when the tile opens. Nothing comes of a half-dug one, but it stays half dug, and is saved so.
6. **Two things hold.** The last two tiles at the edge of the map, and a wall with something hung on it (a torch, a sign): take that down first.
7. **Nothing falls in.** There are no cave-ins. Dig as wide as you like.

| Rock | Work | Plain pick head (2 a blow) |
|---|---|---|
| Rock | 6 | 3 blows |
| Iron, and the common gems | 8 | 4 |
| Mana crystal | 6 | 3 |
| Dressed masonry (the halls' walls) | 10 | 5 |
| Sapphire, emerald | 14 | 7 |
| Diamond | 18 | 9 |

## Lodes

A **lode** is one wall tile with something in it. It is a mark on the tile (`AreaData.tvar`, `LODES[..].tv`), set by whoever builds the area, so what a wall gives, how hard it is and how it is drawn cannot disagree. It shows wherever the rock is open to the air, and the pointer names it.

- `scatter` strews veins through a whole level from a table (`STREWN`), the same ones every time.
- `vein` puts one just where a builder wants it.

**To add one**: an item, a row in `LODES` with a `tv` nobody has used, and a row in `STREWN` if it is to be found anywhere. The painter needs only its three colours and how it lies (`seam`, `stones` or `crystal`).

## Feedback

`rockHit` is emitted for every blow that does anything (`cleared` on the last), and `view/reactions.ts` turns it into the ring, the chips and the dust. A part-dug wall shows splits that grow with it (`rockCrackSprite`).

## Not there yet

- **Workers do not mine walls.** They fetch what has been dug out, and they break up loose rock and ore. Marking walls for them to dig is the next step.
- **Nobody else digs.** Enemies that tunnel in need only call `mineWall`: it asks nothing of a digger but a pick.
