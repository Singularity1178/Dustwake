# Skeletons (v41)

> Index: [docs/index.md](../index.md). Code: `content/skeletons.ts`, `sim/skeletons.ts`, `skeletonArt.ts`. Tests: `tests/skeletons.test.ts`.

## Lore

Where the dead were left to rot in the ruins, some did not stay down. The undead form on their own out of the corpses as they decay: nobody raised them. They are bare bone, with no weapons and no clothes, nothing carried and nothing worn. They have no purpose beyond the one thing they still sense: life.

## Behaviour

- **Where**: eight fixed spots through the dungeon (`SKELETONS`): the throne hall, great hall, library, barracks, gaol, chapel, kitchen and armory. None is near where the golem wakes, or in the translocation room.
- **Aimless**: with nothing alive in sight a skeleton stands about for a few seconds, then shambles to a spot within `SKELETON.range` of where it rose, slowly (`walk`). It is not heading anywhere.
- **Sight**: a wide cone (150 degrees, 120 px) the way its head points, and anything alive within 20 px from any side. Walls hide things from it ([vision.md](vision.md): `sim/senses.ts`). One that sees something alive goes for the nearest. It keeps hold of its mark while that is in the open within `hold`, whichever way it faces, so turning your back does not shake it. Out of sight it goes on to where it last saw its mark, and gives up after `lose` seconds, then wanders again from where it is (and back towards home if it has strayed).
- **What is alive**: the golem, townsfolk and shopkeepers, and animals (`isLiving`). **Slimes are not**: an ooze with leftover magic in it is not life, so skeletons never attack plant or rock slimes, and slimes do nothing to them. Nor are other skeletons, the guard golems, worker golems and labour golems, which have no life in them. The golem is the exception among constructs: it is what the player is, and it is warm with aether.
- **One pace**: `chase` is its only speed. It cannot sprint, so a walking golem outruns it and a sprinting one far more so.
- **Strikes on the move**: a swing starts the moment its mark is in `reach` and runs on its own clock (`swingS`, the blow landing at `hitAt`), and the skeleton walks on throughout. Chasing something that moves away, it strikes on the way. Between swings it waits `again`. The blow lands only if the mark is still in reach (plus `slack`).
- **Attack**: `skeletonClaw`, 6 blunt damage ([health.md](health.md)). With no weapon, that is a bony hand.
- **Collision**: soft, like the slimes. They block nobody, and nobody blocks them.
- **Combat**: 30 to 32 health, and bone takes blunt damage twice as hard (`effective`): a slam does 16, so two kill one. A struck skeleton turns on whoever hit it, seen or not.
- **Drop**: nothing. It has nothing on it.
- **Saves**: living skeletons are saved as actors (a hunt resumes where it was); a broken one is the flag `<id>.slain`. They do not come back. A save from before them gains them on load.
- **LOD**: only the player's area is stepped, and only skeletons near enough (`sim/lod.ts`). Far ones stand as they were left.
- **Not in it**: respawning (the lore is that corpses rot into them: new ones do not form yet), other kinds of undead, anything hunting them, skeletons on the surface.

## Art

`skeletonArt.ts`, painted with `art/sculpt.ts` ([creatures.md](../art/creatures.md)): ivory bone, a skull with a loose jaw and a dim cold glint in each socket (it glows, so it shows in the dark), a caged ribcage with dark between the bars, thin limbs ending in bony fingers. Side (mirrored for left), front and back views; an eight-frame walk with the arms against the legs; a slow sway standing; and a swing that winds the hand up (behind the head from the side, over it from the front) and rakes it down. The walk is geared to the ground covered, so the feet do not slide. `node scripts/skeletonPreview.mjs` draws every pose to `.preview/skeleton/sheet.png`; `node scripts/dungeonPreview.mjs name=@30,26,4,dim` shows one in the great hall.
