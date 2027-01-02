# Buying and selling (v65)

> Index: [docs/index.md](../index.md). Who keeps the shops and when: [shops.md](shops.md). The coins and what they buy: [money.md](money.md).

**E** on a shopkeeper at their counter opens their window, with two answers: `*BROWSE WARES*`, which opens the counter, and `...`, which leaves.

`content/wares.ts` has what is sold, what things are worth and what is in the tills; `sim/trade.ts` the rules; `screens/shop.ts` the counter; `content/itemStats.ts` what there is to say of an item; `ui/papers.ts` the slips of paper; `ui/gains.ts` what the golem has just got.

## Rules

These were asked for. Keep to them.

- **Prices follow the yardstick** in [money.md](money.md): a labourer's day is 5 silver.
- **A keeper has only so much money**, and it comes back by itself.
- **The golem buys by writing its order on paper**, as it cannot speak. The animation is very short, one can start while others are still going, and it does not cover the counter.
- **Everything the golem gets is shown at the top right of the screen**, never at the bottom: bought, picked up, made, taken out of a chest or off a body, given.
- **A shop with nothing fitting to sell sells dirt**, until its own goods are made.
- **Shopkeepers live somewhere** and have a day beyond the shop.

## The counter

Two tabs, BUY and SELL, laid out the same.

- **The list** is at the left, with what one of each costs or would bring.
- **Beside it** is all there is to know of one item: its name, picture, kind, description and figures. It is the one picked, or the one the mouse is over when none is picked. Click again to let go.
- **Along the bottom** is the deal: the price of one, how many, and what that comes to.
- **At the right**, off the panel, are the keeper's money and the golem's. The slips of paper appear above them, and what was got above those.

| Key | |
| --- | --- |
| `W` `S`, up, down | choose |
| `A` `D`, left, right | fewer, more |
| `F` | as many as can be had |
| `E`, `Enter`, `Space` | buy or sell |
| `Q`, `R` | the other tab |
| `Esc`, `I`, `Tab` | leave |

The arrows beside the amount, the wheel and the tabs work with the mouse. The world stands still while the counter is open. Buying is done when the button is pressed, so the slip of paper never holds anybody up: it takes 0.68 s (`PAPER`), and up to twelve lie on one another.

**Figures** come from the item's own row (`itemStats`), so a new item describes itself. There are no stats to fight by yet. When there are, they are rows in `itemStats` like any other, and the counter will show them.

## Prices

`WORTH` is what a shop asks for one. Something with no row there is worth nothing, and no shop will have it. The tutorial's items have none on purpose, and are never for sale (`isCritical`).

- **What a keeper gives** (`BUYING`): half of that in their own line of trade (`deals`), a quarter for anything else, rounded down.
- **No money from going round in a circle:** what is made at a station is worth at most twice what its materials cost. `tests/trade.test.ts` goes through the recipes.

## The till

| Shop | In the till of a morning |
| --- | --- |
| Sunken Crown (tavern) | 25 to 50 silver |
| Black Anvil (smithy) | 25 to 45 silver |
| Silver Needle (tailor) | 20 to 40 silver |
| Gilded Buckler (armoury) | 50 to 90 silver |
| Guild hall | 60 silver to 1 gold 20 |
| Bright Facet (jeweller) | 2 to 5 gold |

How much it is on a day is a hash of the world, the shop and the day (`floatOf`). What the golem buys goes in, what it sells comes out (`keeper.till`), and that is forgotten when the next trading day starts, **an hour before the shop opens**. Nothing ticks for it.

A keeper takes only as many of a thing as they can pay for. One the golem has wronged will not deal at all (`grudge`). Killing a keeper at the counter leaves the till on [their body](corpses.md), along with their own purse.

## What they sell

| Shop | Sells now |
| --- | --- |
| Smithy | shovels, axes and pickaxes, plain and fine, and their heads; iron ingots; lanterns |
| Jeweller | the stones of the deep, rough; mana crystals |
| Tailor | felt hat, homespun tunic, homespun trousers; dirt |
| Guild | lantern; dirt |
| Armoury | dirt |
| Tavern | dirt |

### Goods to make

None of these are in the game. `toCome` in each `WARES` row lists them, and the prices are for when they are made. Take the dirt out of `sells` as they come in.

| Shop | Goods, and about what one costs |
| --- | --- |
| Smithy | nails (a dozen) 15 c, hinges 60 c, horseshoes 50 c, kitchen knife 2 s, chain 5 s, kettle 6 s |
| Armoury | ash spear 40 s, short sword 1 g 20 s, round shield 60 s, steel cap 80 s, padded coat 90 s, mail shirt 5 g, golem plating 7 g |
| Jeweller | brooch 15 s, silver ring 20 s, locket 30 s, a light rune for the house 1 g |
| Tailor | gloves 2 s, bolt of cloth 3 s, satchel 5 s, good boots 9 s, cloak 12 s, a cloak cut for a golem 25 s |
| Tavern | bread 10 c, ale 12 c, cider 14 c, Dale cheese 20 c, smoked eel 25 c, stew 45 c, a bed for the night 80 c |
| Guild | torch 8 c, bandages 25 c, trail rations 30 c, rope 1 s, local map 3 s, bedroll 4 s |

## Adding to it

- **Something to sell:** its `WORTH`, and its place in a shop's `sells`. It has to fit the list with its price.
- **What a shop pays its better price for:** `deals`, by tag or by item.
- **Another shop:** a `WARES` row and a `SHOPS` row ([shops.md](shops.md)), and somebody to keep it.

`tests/trade.test.ts`, `tests/keepers.test.ts`.
