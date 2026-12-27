# The mana works

> Index: [docs/index.md](../index.md). Code: `content/mana.ts` (numbers), `sim/mana.ts` (the network), `view/manaLook.ts` (which sprite), `art/propsSanctum.ts` (the sprites), `content/build.ts` (the recipes), `works.ts` (where they stand). Tests: `tests/manaWorks.test.ts`. The lore: [mana](../world/mana.md).

Collectors gather mana, lines carry it, and the crystals of the reserve hold it. All of them are in the dungeon now, broken, and all of them can be built and mended. **Nothing in play teaches the plans yet, and what the reserve gains is not kept or spent yet.** Both are left for when the reserve becomes something to manage.

## Trying it

Open the debug menu (`Ctrl+0`), go to FLAGS and switch on `know.mana`. (`Ctrl+4` and `Ctrl+6` switch it on along with every other plan.) COLLECTOR, RESERVE CRYSTAL and MANA LINE then appear in the build menu under CRAFT.

To mend something, set its plan down on top of the broken one. What is still good in it counts as already paid.

## The parts

How sound a part is, is its prop kind. There is no hidden condition on a prop, so saves, lights, art and salvage need nothing special.

| Part | Kinds | What it does | New | Mending a cracked one | Mending a broken one |
|---|---|---|---|---|---|
| Collector | `collector`, `_cracked`, `_broken` | 0.05, 0.02 or 0 mana a second | 2 cut stone, 3 gel, 1 iron | 2 gel, 1 iron | 3 gel, 1 iron |
| Reserve crystal | `manacrystal`, `_cracked`, `_broken` | holds 100, 35 or 0 | 1 cut stone, 5 gel | 3 gel | 5 gel |
| Mana line | `conduit`, `conduit_broken` | passes mana, or does not | 1 cut stone, 1 iron | | 1 iron |

The numbers are a first guess. They are only in `content/mana.ts` and `content/build.ts`.

As the game starts the reserve gains nothing and could hold 680 of a possible 1,800. With every fall cleared, three cracked collectors reach it: 0.06 a second. With everything mended it is 0.4. For comparison, the golem's own core gains 0.02 a second.

## The network

`manaNet(area)` reads the whole of it off the props that stand in an area: which way each line runs, where mana is in it, which collectors reach the reserve, how fast the reserve gains (`rate`) and how much it can keep (`holds`). It is worked out again when the area's layout changes, and cached until then. **Nothing about it is stored**, so nothing can fall out of step: mending a line, digging out a fall or building a collector changes the answer by itself.

- A line joins whatever is on the four tiles beside it: another piece, a collector, a crystal, the gauge.
- A piece passes mana if it is whole and no fall lies on it.
- A collector feeds a line on its own tile or beside it. It counts once whole line runs from there to the reserve.
- Crystals within about two tiles of each other are one clump, and a line that touches any of them feeds all of them.
- **Where a collector stands does not change its rate yet.** The rates are flat.

What it looks like follows from the same answer (`manaLook`): a piece of line takes the shape its neighbours give it, shows light running towards the reserve, and is faint while only cracked collectors feed it. Crystals stand taller the deeper they are in the clump. The plan of a line is drawn the way the line will run (`planLook`): joined to whatever is beside it, plans for more of it included.

## Mending is building

Three fields on a build recipe do it ([building](building.md)). None of them is only for mana.

- `mends`: the broken kinds this may be built over, and what is still good in each. The blueprint takes the broken thing's place and remembers it (`over`, saved). Called off, the broken thing comes back, and only what was brought is returned.
- `fixture`: the ones that came with the place cannot be taken apart, so the base cannot be stripped for materials. Ones you built can.
- `row`: laid in a row by dragging. Mana lines use it, as barricades do.

`E` prefers a plan within reach to something that can only be looked at. Without that, standing among the crystals, it would always read out the broken one next door.

## What to add next

- **Teaching the plans.** Set `FLAGS.knowMana` from a story step, or give the recipes an `analysis` key so they can be scanned.
- **Keeping what is gathered.** Add one number for the reserve to the save, raised by `rate` and capped at `holds`. Use the time the area was away, as [LOD catch-up](lod.md) does, so it fills while the player is elsewhere.
- **Spending it.** A device is a prop with a line to it. Decide what it draws, and take it from that number. Keep the first rune jump free of it.
- **Upgrades.** A better collector or crystal is a new kind with a row in `content/mana.ts`, and a recipe that `mends` the kind before it.
- **Richer places.** To make a collector worth more in the treasury or the garden, multiply its rate in `sim/mana.ts` by something read off the tile or the room.
- **A screen.** The gauge in the reserve (`managauge`) only has a line to read today.
