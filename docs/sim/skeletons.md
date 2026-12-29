# Skeletons (v41)

> Index: [docs/index.md](../index.md). Code: `content/skeletons.ts`, `sim/skeletons.ts`, `skeletonArt.ts`. Tests: `tests/skeletons.test.ts`, `tests/skeletonArt.test.ts`. Preview: `node scripts/skeletonPreview.mjs`.

Skeletons are **creatures**, for good: hostile by nature, with nobody inside to win over ([NPCs and creatures](npcs-and-creatures.md)).

## Lore

Skeletons formed of themselves, out of the corpses left to rot in the dungeon's halls. They carry no weapons and wear nothing: bare bone. They have lived beside the slimes so long that they take them for part of the place, and never touch them.

## Behaviour

- **Where**: twelve fixed spots on open dungeon floor (`SKELETONS`), scattered through the halls and away from where the golem wakes, and five in [the old quarry](../world/quarry.md), who worked there. A row says which area it is in, and its skeletons are set down when that area is first entered.
- **One pace**: a skeleton shambles at `SKELETON.speed` (14 px/s) and at nothing else. Wandering, going to look where something was and coming after a quarry are all that speed: it never hurries when it sees something, and an attack neither stops nor quickens it. That is slower than any grown townsperson walks (17 and up), under a third of the golem's walk (48) and an eighth of its sprint (110), so whatever keeps moving gets away, and whatever stands to work is walked down.
- **Idle**: they stand a while, then drift off with no aim, never far from where they were found (`SKELETON.range`; past it a wander turns for home).
- **Seeing**: a skeleton notices only what is **moving**, within `SKELETON.sight` (range, cone down the way its skull faces, a short all-round `near`, no wall between; `sim/senses.ts`). Still things are not seen.
- **Who they go for**: anything alive that is not undead: the golem, townsfolk, workers, animals. Never another skeleton and never a slime (they are left alone even when hopping in plain view).
- **Chase**: at the same shamble. Once it has something in its sights it keeps it there all round, however still the quarry stands. A second out of sight, it goes to where it last saw it, looks about, then gives up and wanders again.
- **Attack**: bare hands, `skeletonStrike` (10, blunt). It begins within `SKELETON.start` px: the skeleton rears back, then throws its weight at the quarry, and the blow comes down `windup` s in. **It never stops shambling to attack**: the lunge is in how it is drawn, not in the ground it covers. The blow lands only if the quarry is still within `reach` then, so a sidestep dodges it.
- **Struck**: a skeleton that survives a slam turns on whoever struck it.
- **Collision**: soft, like the slimes. They block nothing and cannot pin anyone.
- **Combat**: 24 to 40 health, blunt `effective` (a stone punch does 16, so two or three blows; a slam does 48, so one), piercing `resistant` ([health.md](health.md)). They carry nothing, so a broken one leaves nothing behind. Hits show as chips of bone (`skeletonHit`).
- **Saves**: living skeletons are saved as actors (`skeleton`: state, target, swing and all); a broken one is the flag `<id>.slain`. A save from before v41 gains them on load.
- **LOD**: only the player's area is stepped, and only skeletons near enough (`sim/lod.md`).
- **Not in it**: respawning, skeletons outside the dungeon, weapons or armour, hearing, calling others, orders to hunt them.

## How they look and move (`skeletonArt.ts`)

- **Build**: a townsperson's, with the flesh gone ([creatures.md](../art/creatures.md)): the same height, a skull the size of a head, shoulders, hands and hips on the same rows. `ACTORS.skeleton.body.height` is the townsfolk's.
- **Sockets**: empty and black. Nothing on a skeleton glows; it puts nothing in the emissive pass.
- **Standing**: slumped, the skull hung forward. Now and then it lolls over, teeters, and the jaw falls slack (`STAND_FRAMES`, each skeleton to its own time).
- **The shamble**: one leg takes a low, stiff step and the body falls onto it; the other is left behind and hauled up after it, toes trailing. The arms hang dead and swing late. The cycle is `WALK_FRAMES` (14) frames to `SKELETON.stride` (14) px, a frame a pixel, so a planted foot stays where it was put; `Actor.phase` counts strides for it. At 14 px/s that is one dragging stride a second.
- **Reaching**: in `chase` the arms come up and grope out ahead of it. With one pace for everything, this is what shows that it has seen something.
- **The attack**: `SWING_FRAMES` (10) frames over the legs. Up to the blow (`WIND_FRAMES`, 5) it rears back, arms flung wide and behind, skull back, jaw gaping; on the frame the blow lands it is thrown forward, arms closing on the quarry and the skull thrust out; then it hangs bent over and drags itself upright. The frames follow `SKELETON.windup` and `swing`, so retiming the attack keeps the blow on its frame.
- **Struck**: a pale flash, knocked back a little.
