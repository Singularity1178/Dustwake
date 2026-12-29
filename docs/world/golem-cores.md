# Golem cores

> Index: [docs/index.md](../index.md). Code: `content/power.ts` (`POWER_CORES`), `content/items.ts` (`ruby_core`, `large_ruby`), `content/crafting.ts` (the ruby chain). Tests: `tests/powerCores.test.ts`. Why a stone can power anything: [mana](mana.md). How power works in play: [actors, bodies and power](../sim/actors.md). Who sells which stones: [the Aligarch region](aligarch-region.md).

The first part of this page is setting. The second is what the game has.

## The rule

A golem is powered by its core. **A core can be made from most gems and crystals, not only from ruby.** The kind of stone sets how strong the core is, and so how powerful a body it can drive. The stone also has to be large and clean enough to carve.

| Stones | For example | What they drive |
|---|---|---|
| **Common** | quartz, garnet, amethyst, agate | Standard golems: workers, haulers, road gangs, [guard golems](../sim/guard-golems.md) |
| **Rare** | ruby, sapphire, emerald, diamond | Powerful golems, of which there are few |

The rule is fixed. The lists are examples and can grow.

- **Making a core takes energy.** The stone is filled with mana as it is cut, whatever stone it is. Every core recipe costs some.
- **Cores are cut at a core bench**, never at an ordinary crafting bench, and a core bench makes nothing else. In the sanctum it stands beside the [mana charger](mana.md#the-charger-in-the-artificery), which is there for this.
- **A stronger core than needed still works.** A body runs on any core strong enough for it, so a rare core can go in a common golem. It gains nothing by it: it is only a waste of a good stone.
- **Common stones make golems ordinary.** Aligarch digs its own at Candlestone in Midaure. This is why a market town can afford guard golems at its gates and haulers for hire. Skilled carvers are what limit the number, not stones.
- **Rare stones make strong golems scarce.** Most are bought abroad. The rubies come from the Hill Kings.
- **Red light does not mean ruby.** Garnet is red and common. A guard golem's glow is garnet, since guard golems are cheap and mass-produced. The jeweller who asks "IS THAT A RUBY IN ITS CHEST?" is guessing, and would be startled for good reason.

The atlas puts Aligarch's golems at about 20,000, or one for every 150 people. That is an estimate, not canon.

The **aether core** is something else. It wakes a teleportation circle and does not power a body.

## In the game

**The ruby and the dormant worker.** The worker golem in the artificery has no core. The only good stone at hand is the ruby in the broken crown, so the player takes it out and carves it into a core (crown, High-Grade Ruby, Ruby Golem Core). A worker needs far less. It is a waste of a ruby, and it works. The ruby comes out of the crown at the crafting bench. The core is cut at the **core bench** (`corebench`, station `cores`) for 75 energy, which the charger beside it can give.

| Core | Tier | How to get it |
|---|---|---|
| Quartz, garnet, amethyst, agate | 1 | Two of the stone and 40 energy, at the core bench |
| Ruby | 2 | Carved from the crown's ruby |
| Sapphire, emerald, diamond | 2 | One of the stone and 75 energy, at the core bench |

A body has a tier too (`content/actors.ts: power`) and runs on any core of its tier or above. A worker golem needs tier 1, so every core runs it. The Treasury Guardian needs tier 3, and no core reaches that yet.

**The stones are mined**, in [the old quarry](quarry.md) and anywhere else under the ground ([mining](../sim/mining.md)). All but the ruby: there is one of those, and it is in the crown. Cutting any core needs the chisel. The seven cut from mined stones have no effects of their own yet. To fit one, face the worker and press C, or pick one under MODIFY on its screen.

**The core is a part of its own.** The worker's body knows nothing about which core it holds. The hatch window, the glow through the back vent, the sparks and the light on the floor all come from the `look` on the core's row (`content/power.ts: CoreLook`). A core that is taken out keeps its colour while its glow dies. Town haulers have no core item, so they are drawn with the default look, the ruby's red.

### Adding a core

1. **Item**: an id in `ItemId` and a row in `ITEMS` (`content/items.ts`), tagged `power`.
2. **Core**: a row in `POWER_CORES` (`content/power.ts`) with its family, tier and `look`. One `color` is enough: `workerArt.ts: coreRamp` works out the rest. `hot`, `unlit`, `dark`, `sparks` and `light` are there to paint it by hand, as the ruby is. `effects` can add speed or harvest power.
3. **Icon**: an entry in `ITEM_ART` (`art/items.ts`). `cutCore` draws the collar and the cut stone from the gem's colours (`GEMS`).
4. **A way to get it**: a recipe, a shop or a find. A recipe goes on station `cores` and must have an `energy` (`tests/crafting.test.ts` checks both). If its stone is to be mined, give it a [lode](../sim/mining.md#lodes) too: `tests/powerCores.test.ts` holds that every cut core's stone can be dug up.
