# The golem's energy (v35)

Code: `content/energy.ts` (numbers), `sim/energy.ts` (the rules), `sim/combat.ts` (mending), `sim/crafting.ts` (rune cost),
`screens/pack.ts` (the CORE tab), `view/healthBar.ts` (the HUD strip).

In the lore a golem's core holds enough mana to keep the body going for ever, and can store more. That stored mana is
**energy**. It is not needed to live or move; it **mends** the golem and **carves runes**. Only the maintainer has a
store (`ActorDef.energy`); a worker golem has none, and carves runes for nothing as before.

## Numbers (all in `content/energy.ts` and the item rows)

| | |
| --- | --- |
| Start | 0 |
| Store | 100 (`ENERGY.max`) |
| Trickle | 0.02 a second (`ENERGY.passive`), one point per 50 s: deliberately weak |
| Mending | 1 energy per point of health (`ENERGY.healCost`) |
| Slime gel | `ItemDef.mana = { rate: 0.5, secs: 60 }`: +0.5 a second for 60 s per unit = 30 energy |
| Rune of Swift / Glow | 25 / 40 energy (`CraftRecipe.energy`) |

## Absorbing

The pack's **Core** tab (`R`) has one slot. `E` on a pack item with `ItemDef.mana` moves its stack (up to a stack, one
kind at a time) into it; `E` on the slot takes back what is still waiting. The golem absorbs one unit at a time: while a
unit is absorbed the gain rate is the trickle plus the item's `rate`, for the item's `secs`, then the next unit comes out
of the slot. Only one unit is absorbed at once, so a stack lengthens the boost rather than stacking it. At a full store
nothing is gained and nothing is absorbed: the item waits in the slot. The world is paused while the pack is open, so
absorbing runs in play.

Adding a magical item: give its `ItemDef` a `mana` and the `"magic"` tag. A stronger item is a higher `rate`, a longer
`secs`, or both.

## Mending

`damageGolem` takes the blow, then spends energy to mend as many whole points of health as it can (up to full, so an
earlier wound is mended with it), **before** the fall is decided: a blow the energy covers does not drop the golem. With
no energy it falls as before. Wounds taken while empty are not mended by the trickle; they wait for the next blow.

## Runes

A recipe with `energy` shows it in the plan ("25 Energy, have 12") and is refused with NOT ENOUGH ENERGY until the
golem has it. It is taken when the work fires, with the materials, and checked again then.

## Saves

`Actor.energy = { mana, feed, burn }` (absent: none). v35 only adds the field; `MIGRATIONS[34]` bumps the version.

## Not done yet

Slimes do not respawn, so gel is finite (12 in the woods). The Core menu is a placeholder.
