# The old quarry

> Index: [docs/index.md](../index.md). Code: `content/quarry.ts` (the way in), `deep.ts` (the ground and everything in it), `content/geology.ts` (what is in the rock), `art/deep.ts`, `art/propsQuarry.ts`. Tests: `tests/quarry.test.ts`. Related: [levels](levels.md), [mining](../sim/mining.md), [the sanctum](sanctum.md), [golem cores](golem-cores.md).

You go down to it, get stone, ore, crystal and gems, and come out. It is on [underground floor 2](levels.md), straight under the halls, and it is a part of the world and not a level of its own: it has one way in of its own, more can be dug, and its walls open onto the rest of the ground.

## Rules

1. **It lies where it is.** Everything in it is under something, tile for tile. It is laid out in the halls' own tiles so that this can be read off the numbers.
2. **What is above is why it is there.** Crystal grows under the mana reserve's crystals. Mana has set in the rock under every break in the mana lines. The wet drift is under the garden's spring.
3. **It is shut in.** All of it is rock and workings: no trees, no soil, no daylight, and no way out to the surface. The pit is its only way in, and any other is a ladder somebody builds.
4. **Twenty years empty.** The work stopped in the middle of a day. Blocks stand cut and counted, a sledge is still loaded, wedges are still in the lines. Since then the roof has come down in places, ropes and props have rotted, water and crystal have got in, and the dead have got up. No flame burns.
5. **It gives nothing for free that the surface teaches.** The falls in front of it need a pick, and the pick needs iron from the surface, so the golem has been out in the world before it mines here ([the sanctum, rule 11](sanctum.md#rules)).

## The ways in

| Way | From | State as found |
|---|---|---|
| **The pit** (`quarrypit`) | The Quarry Head, room 14 of the halls | Broken. Right-click, **Repair**, which is free like any repair. Then `E`, or walk into it from the south |
| **A ladder** (`LADDER DOWN`, `LADDER UP`) | Anywhere on the dungeon's floor, which a ladder from the surface leads to | Built: 6 wood, 2 stone. The plan is read off the quarry's ladder or its pit ([levels](levels.md#ladders)) |

Both ends of the pit have to stand: break the ladder below and the pit is shut above.

## The workings

```text
   the cave (shut in)          the long drift (a dead end)
        \                      /
         ======= THE GREAT CUT ======= the iron gallery
                 pillars left to hold the roof
                      |        \
   the west drift == SHAFT FOOT   the wet drift
   (mana crystal)     (the pit)   (water, mushrooms)
```

| Part | Lies under | What is there |
|---|---|---|
| Foot of the shaft | the Quarry Head | The ladder, blocks that never went up |
| The great cut | the gallery and north of it | Stone. A robbed pillar and the fall it caused |
| West drift | the mana reserve | Mana crystal, on the floor and in the walls. Shut by a fall |
| Wet drift | the garden | Water, mushrooms |
| Iron gallery | north of the stores and the garden | Iron, on both sides |
| The cave | north of the reserve | Amethyst, quartz, agate, garnet, and one or two each of sapphire, emerald and diamond. Shut by a fall, with two of the dead inside |
| Long drift | the north woods | Amethyst, in the face at its end. Shut by a fall |

About three fifths of it can be walked as it is found. Falls shut off the west drift, the cave and the long drift (`QUARRY_FALLS`), and a pick clears all of them.

## What it gives

| From | Item | For |
|---|---|---|
| Rock | stone | building |
| Iron seam | 2 iron ore | the smelter |
| Mana crystal, in the wall or as a spur on the floor | mana crystal | 60 energy when absorbed, over a minute ([energy](../sim/energy.md)) |
| Quartz, agate, garnet, amethyst | the gem | a common [golem core](golem-cores.md), two gems each |
| Sapphire, emerald, diamond | the gem | a rare golem core, one gem each |

There is no ruby in it. Rubies come from the Hill Kings.

It does not run out, because it is not the quarry that holds these: veins and hollows lie all through the ground under the whole land (`geology.ts: STREWN`). Only the mana does not. It is found only where it has soaked down from something.

## Changing it

- `buildDeep` works in the halls' tiles. `QUARRY_RECT` is the zone. Every id begins `q.`, and the hollows' `h`. As everywhere, an id is what a save knows a thing by.
- The builder turns any pocket that is cut off back into rock, and throws if a fall is not on open floor.
- `node scripts/deepPreview.mjs name=quarry:x,y,w,h,scale,dim` draws a part of it to `.preview/deep/` with the halls' tile numbers along the edge. `name=quarry@x,y,scale,lit` draws what the player sees.
