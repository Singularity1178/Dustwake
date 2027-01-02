# Hit points of buildables: damage, broken, destroyed, repair (v57)

> Index: [docs/index.md](../index.md). Code: `content/durability.ts` (the numbers and the rules), `sim/durability.ts` (damage and repair), `art/damage.ts` (how it looks), `view/hudHi.ts` (inspect, right-click). Tests: `tests/durability.test.ts`. The mana parts, which give less as they are damaged: [the mana works](mana.md).

Everything that can be built has hit points, whether the player built it or it was always there. Damage shows on it. What happens at the end depends on what it is:

| End | When | What happens | For |
|---|---|---|---|
| `breaks` | under 20% of its hit points | It is **broken**: still there, but of no use. More damage takes it down to 0 and no further | things worth mending where they stand: a workbench, a chest, a torch |
| `destroyed` | at 0 | It is **gone**, with no refund. What was in it or on it is left on the ground | slight things: a chair, a table, a banner, a barricade, a built wall (and what hangs on it) |

**Broken starts under 20%, not at 0** (`BROKEN_UNDER`). Repairing a thing to 20% or more makes it usable again.

## Hit points

The golem's first arm does 8 a blow, its iron arm 12, a slam 24.

| Buildable | Hit points | End | Broken look |
|---|---|---|---|
| Banner | 20 | destroyed | |
| Chair | 30 | destroyed | |
| Wall torch | 30 | breaks | general |
| Torch post | 40 | breaks | general |
| Mana line | 40 | breaks | its own |
| Table | 60 | destroyed | |
| Collector | 60 | breaks | its own |
| Reserve crystal | 80 | breaks | its own |
| Brazier | 100 | breaks | general |
| Workbench | 100 | breaks | general |
| Barricade | 120 | destroyed | |
| Storage chest | 150 | breaks | general |
| Mana charger | 150 | breaks | general |
| Smelter (`forge`) | 200 | breaks | general |
| Anvil | 300 | breaks | general |

A prop keeps the damage done to it (`PropInst.dmg`), not the hit points it has left, so changing a number here reaches everything that already stands, in old saves too.

Damage also makes a [mana part](mana.md#the-parts) worth less: a collector makes less, and a crystal or a charger has room for less. What no longer fits in it is lost.

## How damage looks

There are two ways to draw it, and a rule for which.

**The general look (`art/damage.ts`) is for all damage, and for most broken things.** It is made from the thing's own sprite, so it works on every buildable without anything being drawn for it. It is the building method run backwards: pixels are taken out of the sprite in ragged bites, the edges of the holes are dark, and cracks spread across what is left. The edges and the top go first, and the foot (or the hook, on a wall) last. Pixels go in a fixed order, so a thing only ever loses more of itself, and gets the same pieces back as it is repaired. A broken thing is also grey and dull, and gives no light.

**A sprite of its own (`Durability.brokenArt`) is only ever for the broken state, and only where the object needs it.**

- Damage short of broken always uses the general look. Never draw a "cracked" or "damaged" sprite.
- Most things should use the general look when broken too. Draw one only where missing pixels would not read as broken. A reserve crystal has to look snapped off and dead, a collector's crystal has to be gone from its claws, and a mana line has to look parted.
- It is an art key in `PROP_ART`, not a prop kind. The kind stays the same whatever state the thing is in.

**The pixels missing are not the health missing.** One to one, a chair at 10% would be nine tenths air. The shares are in `MISSING`:

| Hit points left | Missing, if it is destroyed at 0 | Missing, if it breaks |
|---|---|---|
| 75% | 11% | 6% |
| 50% | 22% | 11% |
| 30% | 31% | 16% |
| 20% | 35% | 18% |
| just under 20% | 35% | **34%** (broken) |
| 0 | gone (44% just before) | 46% |

What is destroyed wears down evenly. What breaks has to look usable for as long as it is, so it loses little down to 20%, and then a lot at once: the step is the sign that it is broken.

There are 20 looks between whole and nothing (`WEAR_STAGES`), and four ways for the damage to lie (`PATTERNS`, picked by the prop's id), so two chairs side by side are not battered alike. Each is drawn once and kept.

Everything that draws a prop asks `propArt` for its sprite. Use that, not `propSprite`, or the damage will not show.

## Taking damage

`hurtBuildable(w, area, prop, amount, by?)` is the one way in, for anything that does damage. It says whether the thing held, broke or was destroyed, and emits `buildableHurt`. So far only the golem's own blows use it: a punch hurts the nearest buildable it reaches, unless it hit a body, and a slam hurts all of them in its radius, lines in the floor included. A monster, a fire or a falling roof would call the same function.

What lies under a fall of stone cannot be hurt or repaired until it is dug out. A thing without a row in the table (a statue, a bookshelf) has no hit points, and nothing happens to it.

## Broken

Whatever a thing is for is refused where it is done: crafting, storage, light, the charger, orders that would use it. `E` on it only says that it is broken. A tool lying on a broken bench can still be picked up, what is in a broken chest stays in it until it is repaired, and a broken thing can still be scanned and taken apart.

## Repair

Stand close to it and press `F`, or right-click it and choose **Repair**. `F` repairs before it [cleans](mess.md#cleaning). It is free. The golem has to be within two tiles, puts back a tenth of the hit points with each stroke, and goes on until the thing is whole. Walking off or striking stops it, and what is done stays done. Only the player's golem repairs: labour golems do not, yet.

## What the player sees

- **[Golem vision](vision.md#the-card)**: pointing at it shows its hit points, and "Broken" if it is.
- **Selected**: the percentage after the name if it is damaged, and "(broken)" if it is. `Workbench 64%`, `Workbench 15% (broken)`. The percentage is rounded down, so nothing damaged says 100% and nothing broken says 20%.
- **Inspect**: `HP: 64 / 100 (64%)`, for whole ones too.

## Damaged from the start

`PropDef.startHp` is the share a thing has left when the game starts (`map.ts`, `works.ts`). The dungeon has had twenty years without repairs, so many of its fittings are damaged, and most of the mana works is broken. The only workbench, smelter and anvil all still work, because the tutorial needs them.

Changing a `startHp` is safe for saves: a save only records a thing whose damage differs from how the map has it. In the works, a share moved across 20% or 100% would change the prop's id. `works.ts: WAS` keeps the old one.

## Adding a buildable

1. Add its row to `DURABILITY`: hit points, and whether it breaks or is destroyed. The content lint fails without one.
2. That is all. The damage is drawn from its own sprite.
3. Look at it broken. Only if it does not read as broken, draw it a sprite and name it in `brokenArt`.
