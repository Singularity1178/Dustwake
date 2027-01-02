# People's homes (v44)

> Index: [docs/index.md](../index.md). Code: `content/homes.ts` (which houses, who, what they do), `homeInteriors.ts` (the rooms), `art/homeFittings.ts` (what is in them), `sim/homes.ts` (the hours, the doors, being heard). Tests: `tests/homes.test.ts`.

Every house in Westwake and the villages that somebody lives in can be walked into. The room is inside the building, on the surface: [buildings](buildings.md) has the walls, the doors and what is seen from the street. Its people are inside when their routine says they are at home: asleep, washing, cooking, eating, at their trade.

## Which houses

No list. A home is a building with a door that a census row calls home (`CENSUS`) and that has no public room of its own (`Building.interior`). A new cottage or a new tenant is a row where it always was, and gets a room by itself.

- **The room** follows from the building's row (walls, chimney, door, light) and from who lives there: a bed each, a place at the table, the tools of their trade. The builder is pure: same house, same room, in every world.
- **Kinds**, by how big the building is: `cottage` (up to 9 tiles wide: one room), `house` (a bedchamber walled off), `barn` (16 or more); and `townhouse` (a house with money) and `barracks` (the watch house).
- **House id:** `home_<zone>_<building>`. `homeAt(zone, door)` finds the home behind a door.

| | Building | Room |
| --- | --- | --- |
| Cottage | 9 x 8 | 7 x 6 |
| House | 11 or 12 x 9 | 9 or 10 x 7 |
| Townhouse | 14 x 9 | 12 x 7 |
| Barn | 17 x 10 | 15 x 8 |
| Watch house | 17 x 10 | 15 x 8 |
- Five people took Westwake's last empty houses (`V44_TENANTS`), so the town has 37, and its six [shopkeepers](../sim/shops.md#shopkeepers-v65) besides. Four of those share a house or live over a shop, and two sleep at the tavern.
- **Two in a narrow house** (11 tiles wide): the table stands against the wall with a seat above and below it, and there is no rocking chair, so there is a way past everything.

## Always there

The rooms are part of the surface, so they and everybody in them are there whether or not the golem has been in. (Until v61 a room was built when somebody walked in, and people at home in one nobody had entered had no place in it.)

- People at home are stepped as people in the street are: by [how near the golem is](../sim/lod.md), and set down by the hour when it comes near.
- They come and go by the door on foot.
- What somebody is doing at home is worked out from the clock, so `homeStepAt` is still the thing to ask, near or far.

## What people do there

`homeStepAt` lays a stretch at home out as steps (`HOME_DEEDS`: where in the room, the poses, who is inclined to it). It is a hash of the seed, the person and the day, so walking in at any hour finds the house as it would be. Nothing is caught up and only the step's key is saved.

- **Beds are their owners'.** `bed.<i>` belongs to `people[i]`. Anyone else who uses the front door as their home is a lodger: they sleep in a free chair, or stand if there is none.
- Candles are lit while somebody is in and up after dark (`lampsOf`); the fire is up while somebody is (`fireOf`).

## The golem in the house

- **Asleep:** they are woken by feet beside the bed, by a blow, or by the watch giving an order. Standing still makes no sound. Half way to waking they mumble. Numbers: `HOME_EARS`.
- **Awake:** the latch or a footfall behind them turns them round. Seeing it is `trespass`; somebody in the street who sees it go in has `breakin`.
- **Heard at the wall:** a wall between muffles what they hear, and a blow to the house itself wakes everybody in it (`wakeAll`).
- **What they do** is their profile's row: tell it to go (`eject`, `plead`), run, or fetch the watch. What the watch do about it is in [reactions.md](../sim/reactions.md#called-out).
- Gone when told, it may be let off (`forgive`), and the door is bolted behind it for `REACT.bolted` seconds. A house somebody has run into to hide is barred too. A bolted door stops only the golem, and can be broken down like any other.
- A worker cannot be sent into a home.

## The cell

The watch house (`barracks`) has a cell in its north-west corner, with a cot, a bucket and a barred door ([justice](../sim/justice.md#the-cell)). The six bunks are along the south wall.

## Adding to it

- Something people do at home: a `HOME_DEEDS` row, and a place in the room for it if there is none.
- A house whose trade is not its tenant's: a `HOUSE_TRADES` row.
- A trade's corner: a case in `homeInteriors.ts`.

`node scripts/homePreview.mjs [sheet] [building ...]` renders the rooms to `.preview/homes/*.png` and prints the layout audit.
