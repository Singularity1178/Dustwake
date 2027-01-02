# Money (v49)

> Index: [docs/index.md](../index.md).

Four coins, each worth a hundred of the one below: **copper, silver, gold, platinum**. People pay in copper and silver from day to day and in gold for dear things. Platinum is for banks and the Crown; most people never see one, and nobody quotes a price in it.

Money is counted, not carried: `Actor.coins` is an amount in copper and takes no pack slots. The four coins are only how an amount is shown (`inCoins`) and said (`moneyText`). All of it changes hands through `gainCoins` and `spendCoins` (`sim/money.ts`).

## What it buys

A labourer earns 5 silver a day and works six days in seven, so **a gold is about three weeks' wages**. One of the watch earns 7 silver.

| Thing | Costs |
|---|---|
| a loaf / a mug of ale | 10 / 12 copper |
| supper at the Sunken Crown / a bed there | 45 / 80 copper |
| a plain tunic / good boots | 4 / 9 silver |
| a working tool | 6 to 15 silver |
| a spear | 40 silver |
| a guard's whole kit | 6 gold |
| a proper breastplate | 9 gold |
| a cottage | 40 gold |
| a mansion | several hundred gold |

Only the wages are code (`WAGES`); the rest is the yardstick for prices to come. Shops do not sell anything yet.

## Where it is

- **On people**: a purse each, by trade (`PURSES`), found on [their body](corpses.md). Travellers have one too, and a merchant on the road the fullest of all, though never more than a gold and a half. Shopkeepers have the day's takings.
- **On the golem**: shown at the top left of INVENTORY, beside the helm.
- **On a body**: shown in the same place. Click it, or press **G**, to take it.
- **Fines**: 15 silver for a small offence, 60 for hurting somebody ([justice.md](justice.md)).

`tests/money.test.ts`, `tests/justice.test.ts`.
