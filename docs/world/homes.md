# People's homes (v44)

> Index: [docs/index.md](../index.md). Code: `content/homes.ts` (which houses, who, what they do), `homeInteriors.ts` (the rooms), `art/homeFittings.ts` (what is in them), `sim/homes.ts` (the hours, the doors, being heard). Tests: `tests/homes.test.ts`.

Every house in Westwake and the villages that somebody lives in can be walked into. Its people are inside when their routine says they are at home: asleep, washing, cooking, eating, at their trade.

## Which houses

No list. A home is a building with a door that a census row calls home (`CENSUS`) and that has no public room of its own (`Building.interior`). A new cottage or a new tenant is a row where it always was, and gets a room by itself.

- **The room** follows from the building's row (walls, chimney, door, light) and from who lives there: a bed each, a place at the table, the tools of their trade. The builder is pure: same house, same room, in every world.
- **Kinds:** `cottage` (one room), `house` (a bedchamber walled off), `townhouse` (the same, with money), `barracks` (the watch house), `barn`.
- **Area id:** `home_<zone>_<building>`. `homeAt(zone, door)` finds the home behind a door.
- Five people took Westwake's last empty houses (`V44_TENANTS`), so the town has 37.

## Rooms are built when somebody walks in

There are 42 homes, nearly all of which a player never enters, so none is built by loading a save, starting a world or passing a night in the street.

- Somebody at home in a room nobody has entered carries `Life.home = UNSEEN` and is in that area only by name. `settle` (`sim/folk.ts`) sets them down by the hour when the golem comes in.
- What they are doing is still known without the room: it is worked out from the clock and from the builder's plan (`placesOf`, kept once per process).
- Code that needs to know whether somebody is up asks `homeStepAt`, not their pose: an `UNSEEN` person has none.
- **Do not call `getArea` on a home for somebody the golem cannot see.** The test "nobody's room is built until somebody walks into it" fails if anything does.

Measured (Ryzen 5 7535HS): an ordinary save is 100 KB with no homes in it and loads in about 140 ms, as before homes. With all 42 visited it is 107 KB and loads in the same time.

## What people do there

`homeStepAt` lays a stretch at home out as steps (`HOME_DEEDS`: where in the room, the poses, who is inclined to it). It is a hash of the seed, the person and the day, so walking in at any hour finds the house as it would be. Nothing is caught up and only the step's key is saved.

- **Beds are their owners'.** `bed.<i>` belongs to `people[i]`. Anyone else who uses the front door as their home is a lodger: they sleep in a free chair, or stand if there is none.
- Candles are lit while somebody is in and up after dark (`lampsOf`); the fire is up while somebody is (`fireOf`).

## The golem in the house

- **Asleep:** they are woken by feet beside the bed, by a blow, or by the watch giving an order. Standing still makes no sound. Half way to waking they mumble. Numbers: `HOME_EARS`.
- **Awake:** the latch or a footfall behind them turns them round. Seeing it is `trespass`; somebody in the street who sees it go in has `breakin`.
- **What they do** is their profile's row: tell it to go (`eject`, `plead`), run, or fetch the watch. What the watch do about it is in [reactions.md](../sim/reactions.md#called-out).
- Gone when told, it may be let off (`forgive`), and the door is bolted behind it for `REACT.bolted` seconds. A house somebody has run into to hide is barred too.
- A worker cannot be sent into a home.

## The cell

The watch house (`barracks`) has a cell in its north-west corner, with a cot, a bucket and a barred door ([justice](../sim/justice.md#the-cell)). To make room for it the room grew from 16 to 18 tiles across and its six bunks moved to the south wall. A body or a dropped stack an older save has in the way of the new furniture is set down beside it on load (`V45_ROOMS`).

## Adding to it

- Something people do at home: a `HOME_DEEDS` row, and a place in the room for it if there is none.
- A house whose trade is not its tenant's: a `HOUSE_TRADES` row.
- A trade's corner: a case in `homeInteriors.ts`.

`node scripts/homePreview.mjs [sheet] [building ...]` renders the rooms to `.preview/homes/*.png` and prints the layout audit.
