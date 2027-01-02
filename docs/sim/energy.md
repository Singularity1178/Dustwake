# The golem's energy (v35)

> Index: [docs/index.md](../index.md). What mana is: [mana](../world/mana.md). The base's own store of it: [the mana works](mana.md).

Code: `content/energy.ts` (numbers), `sim/energy.ts` (the rules), `sim/crafting.ts` (rune cost),
`screens/pack.ts` (the CORE tab), `view/healthBar.ts` (the HUD strip).

In the lore a golem's core holds enough mana to keep the body going for ever, and can store more. That stored mana is
**energy**. It is not needed to live or move; it **mends** the golem and **carves runes and cores**. Only the maintainer has a
store (`ActorDef.energy`); a worker golem has none, and carves runes for nothing as before.

## Numbers (all in `content/energy.ts` and the item rows)

| | |
| --- | --- |
| Start | 0 |
| Store | 100 (`ENERGY.max`) |
| Trickle | 0.02 a second (`ENERGY.passive`), one point per 50 s: deliberately weak |
| Mending | 1 energy per point of health (`ENERGY.healCost`), spent at 1 energy a second (`ENERGY.healRate`): 1 health a second |
| Slime gel | `ItemDef.mana = { rate: 0.5, secs: 60 }`: +0.5 a second for 60 s per unit = 30 energy |
| Mana crystal | `{ rate: 1, secs: 60 }`: +1 a second for 60 s per unit = 60 energy. Mined under the mana reserve and under breaks in the mana lines ([the old quarry](../world/quarry.md)) |
| Glowing mushroom | `MUSHROOM_MANA`, `{ rate: 0.25, secs: 40 }`: +0.25 a second for 40 s per unit = 10 energy. Picked with `E` in the dungeon: 2 from a clump, 4 from a big one. They do not grow back |
| Rune of Swift / Glow | 25 / 40 energy (`CraftRecipe.energy`) |
| Ruby Golem Core | 75 energy (the same field): every core recipe costs some |
| Mana charger | holds 400, gains 0.40 a second; the damaged one in the artificery half of that until it is repaired ([the charger](mana.md#the-charger)) |

## Absorbing

The pack's **Core** tab (`R`) has one slot. `E` on a pack item with `ItemDef.mana` moves its stack (up to a stack, one
kind at a time) into it; `E` on the slot takes back what is still waiting. The golem absorbs one unit at a time: while a
unit is absorbed the gain rate is the trickle plus the item's `rate`, for the item's `secs`, then the next unit comes out
of the slot. Only one unit is absorbed at once, so a stack lengthens the boost rather than stacking it. At a full store
nothing is gained and nothing is absorbed: the item waits in the slot. The world is paused while the pack is open, so
absorbing runs in play.

Adding a magical item: give its `ItemDef` a `mana` and the `"magic"` tag. A stronger item is a higher `rate`, a longer
`secs`, or both.

## The charger

The artificery's mana charger is a second store the golem can draw on or fill (`E`; [the mana works](mana.md#the-charger)). `stockEnergy` is the one way energy moves in or out of a core that is neither absorbed nor spent.

## Mending

The core mends the golem by itself, by default (`ENERGY.healRate`) at 1 energy a second for 1 health a second
(`ENERGY.healCost`), for as long as the golem is hurt and has energy; once it is whole nothing is spent. `tickEnergy`
does it each step: what is gained, then what the core spends, in steps of at most a quarter second while hurt, so the
size of the step hardly matters. Health is therefore not always a whole number while mending (the HUD rounds it up).
`damageGolem` only takes the blow: nothing is mended on the spot, and a killing blow still kills whatever is stored. A
fallen golem neither gains nor spends. With an empty store the core can only mend with what trickles in, so a hurt golem
with no energy heals at the trickle's pace (0.02 a second).

## The Core menu's rates

Under the meter, `Gaining x/s` is `energyRate` (the trickle plus what is being absorbed); below it, `Losing x/s` is
`energyDrain` (the core mending the golem) and appears only while something is draining. Beside the word `Energy` is
the net, `energyNet` = gained less lost, signed: `+0.22/s` for 0.52 gained and 0.3 lost, `-0.48/s` for 0.52 gained and
1 lost. (`ui/energyIcon.ts`: `rateAbs`, `rateText`.)

## The look of it (`view/vitalsFx.ts`)

Presentation only, and only on the HUD bar: nothing is drawn on the golem. `VitalsFx` compares health and energy from
frame to frame, so the sim raises no events for it.

| | On the HUD bar |
| --- | --- |
| Mending | a glint along the segments, a ringing core, a gold rim |
| Gaining | sparks into the strip's leading edge; while absorbing, a slow soft swell of light drifts along the strip |
| Losing | sparks falling off the edge |
| Lump spend (a rune) | the spent stretch shatters, the plate jolts |

The bare trickle (0.02 a second) starts no stream. `VITALS` holds the thresholds, and
Settings > Display > Graphics > Particles thins the streams.

## Runes and cores

A recipe with `energy` shows it in the plan ("25 Energy, have 12") and is refused with NOT ENOUGH ENERGY until the
golem has it. It is taken when the work fires, with the materials, and checked again then.

## Sprinting

Holding (or toggling) the sprint key spends `SPRINT.cost` (1) a second while the golem is covering ground. It takes
`SPRINT.minStart` (0.5) to break into a sprint, which then lasts until the store is empty. The legs keep their stride
(`SPRINT.amp`, `SPRINT.stance`) and run at `SPRINT.cadence` (0.55, 45% slower) of the ground-geared cycle, so a
planted foot slips forward slightly rather than the stride lengthening. Numbers: `content/sprint.ts`; the rule:
`sim/step.ts: stepPlayer`; tests: `tests/sprint.test.ts`.

The drawn golem eases into and out of the sprint: `view/sprintBlend.ts` turns `Actor.sprinting` into `GolemPose.run`
(0..1, blended in `golem.ts`), with a crouch when launching from a standstill and a brace when stopping dead.
Presentation only: speed and cost change with the flag, and nothing is saved.

## Saves

`Actor.energy = { mana, feed, burn }` (absent: none). v35 only adds the field; `MIGRATIONS[34]` bumps the version.

## Not done yet

Slimes do not respawn, so gel is finite (12 in the woods, 6 in the dungeon). The Core menu is a placeholder.
