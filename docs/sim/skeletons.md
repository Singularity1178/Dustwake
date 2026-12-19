# Skeletons (v41)

> Index: [docs/index.md](../index.md). Code: `content/skeletons.ts`, `sim/skeletons.ts`, `skeletonArt.ts`. Tests: `tests/skeletons.test.ts`.

## Lore

Skeletons formed of themselves, out of the corpses left to rot in the dungeon's halls. They carry no weapons and wear nothing: bare bone. They have lived beside the slimes so long that they take them for part of the place, and never touch them.

## Behaviour

- **Where**: twelve fixed spots on open dungeon floor (`SKELETONS`), scattered through the halls and away from where the golem wakes.
- **Idle**: they stand a while, then drift off with no aim (`wander`, 13 px/s), never far from where they were found (`SKELETON.range`; past it a wander turns for home).
- **Seeing**: a skeleton notices only what is **moving**, within `SKELETON.sight` (range, cone down the way its skull faces, a short all-round `near`, no wall between; `sim/senses.ts`). Still things are not seen.
- **Who they go for**: anything alive that is not undead: the golem, townsfolk, workers, animals. Never another skeleton and never a slime (they are left alone even when hopping in plain view).
- **Chase**: at `SKELETON.chase` (40 px/s). That is a walk, slower than the golem's walk (48) and far slower than its sprint (110). They cannot sprint, so the golem can get away. Once it has something in its sights it keeps it there all round, however still the quarry stands. A second out of sight, it goes to where it last saw it, looks about, then gives up and wanders again.
- **Attack**: a bare fist, `skeletonStrike` (10, blunt). A swing begins within `SKELETON.start` px and the blow comes down `windup` s in. **It never stops walking to swing**: a skeleton attacks on the move, and the swing is drawn over the walk. The blow lands only if the quarry is still within `reach` then, so a sidestep dodges it.
- **Struck**: a skeleton that survives a slam turns on whoever struck it.
- **Collision**: soft, like the slimes. They block nothing and cannot pin anyone.
- **Combat**: 24 to 40 health, blunt `effective` (the slam does 16, so two or three blows), piercing `resistant` ([health.md](health.md)). They carry nothing, so a broken one leaves nothing behind. Hits show as chips of bone (`skeletonHit`).
- **Saves**: living skeletons are saved as actors (`skeleton`: state, target, swing and all); a broken one is the flag `<id>.slain`. A save from before v41 gains them on load.
- **LOD**: only the player's area is stepped, and only skeletons near enough (`sim/lod.md`).
- **Not in it**: respawning, skeletons outside the dungeon, weapons or armour, hearing, calling others, orders to hunt them.
