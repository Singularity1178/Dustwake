# The sanctum: one floor that keeps itself going

> Index: [docs/index.md](../index.md). Code: `src/game/works.ts` (the works, the mana lines, the collectors), `src/game/map.ts` (the halls), `content/geography.ts` (where the halls lie on the map). Tests: `tests/works.test.ts`, `tests/manaWorks.test.ts`, `tests/dungeonAudit.test.ts`. Related: [mana](mana.md), [the mana works in the game](../sim/mana.md), [the entrance](entrance.md), [fallen stone](fallen-stone.md).

The dungeon is the Sanctum of Veyrhold. It was planned and built as a base that could go on without help from outside: it gathers its own mana, cuts its own stone, keeps its own stores, and grows its own food where its own water rises. It is one floor under a wood. Under that floor is the quarry it was cut from.

It has been left to itself for twenty years. Everything that kept it going is still there, and hardly any of it works as it should.

## Rules

These hold for anything added to the place, in the game or in its lore.

1. **The sanctum is one floor.** There is no tower, no upper ward and no cellar, and nothing should mention or show one. Below it is [the old quarry](quarry.md), on the next [level](levels.md) of the world, which is a working and not a part of the house. That goes for pictures too: the plan, and the cutaway behind the main menu. All that ever stood above ground was the gate court round the head of the stair.
2. **The works were planned with the base.** The mana reserve, the quarry, the stores and the garden are as old as the throne hall, and are built like it. In particular the **quarry** is a planned part of a base that feeds itself. Prisoners did not make it, and it has nothing to do with the gaol.
3. **The quarry is not near the entrance, the kitchen, or where people lived.** What is on this map is only the way in: the pit. The quarry lies straight under it ([the old quarry](quarry.md)).
4. **Players never manage water.** No cistern, no pumps, no thirst. The spring in the garden is there because a base needs one, and to be looked at.
5. **Mana lines run in the open.** They lie on the floor, along corridors and through doors. None is ever built through stone.
6. **Everything is twenty years old and shows it.** Passages are choked by falls that have to be mined, the stores were looted, the reserve is broken, the garden has run wild on one side and dried out on the other. New rooms get their own damage: `startHp` on what can be built ([durability](../sim/durability.md)).
7. **The mana reserve is a large cluster of crystals, never one big one.** People seldom went there: for maintenance, or to run a line to some new device.
8. **What will be played with later is made of what the game already has.** Props, tiles, recipes and falls, so that building, mending, saving and labour golems work on it from the start.
9. **The first rune jump needs repairs, and only ones that can be made without leaving.** The circle runs on mana, so the golem has to repair collectors and lines to go up. The pick and the iron come from the surface, so nothing the first jump needs may lie behind a fall, or cost anything.
10. **The reserve starts cut off from the lines.** Otherwise what is left in it could run the circle for a while, with nothing repaired.
11. **The first iron comes from the surface.** The quarry has iron, crystal and gems as well as stone, but it is behind falls, and those need a pick, and the pick needs iron. So the golem has to go up before it can mine. *(Until the quarry was made this rule read "Iron comes only from the surface".)*

## The plan

The works lie in one row across the north. The rooms people lived and worked in ("the halls") lie south of them, as they always did. Two long corridors join the two.

```text
 13 MANA RESERVE ===== gallery ===== 15 STORES === 16 FUNGUS GARDEN
        |                 |               |
        |          14 QUARRY HEAD         |
        |                                 |
   west corridor     1 THRONE HALL   east corridor
   3 TRANSLOCATION   2 GREAT HALL    8 TREASURY
   4 LIBRARY         7 VESTIBULE    10 BARRACKS -- 9 ARMORY
   5 ARTIFICERY           |         11 GAOL
   6 CHAPEL          surface stair  12 KITCHEN
```

| Room | What it is for | Why it is there | What twenty years did |
|---|---|---|---|
| **13 Mana reserve** | Keeps the base's mana, in one clump of crystals on a cradle, with a ring of line round it, a gauge and a desk to set new lines from | At the head of the corridor to the translocation circle, which draws the most. The stores, the garden and the quarry are all reached by the other corridor, so few people had cause to come through it | The vault fell on the north-east side. Of 18 crystals 4 are whole. The ring has parted, and so has every line out of the room |
| **14 Quarry head** | The way down to the quarry: a pit with a hoist, cut blocks waiting, a cart | Off the gallery between the reserve and the stores | The gallery's fall blocks its door. The rope has rotted through and half the ladder has gone after it. Repaired, it is the way down |
| **15 Stores** | Stone, timber, food and gear | Between the quarry and the garden, on the corridor to the kitchen, and dry | Looted to the shelves, and some of those are down |
| **16 Fungus garden** | Food, and the base's fresh water | Beside the stores. Mushrooms want damp and dark, and the spring gives both | West beds flooded and run wild; east beds dried out, partly under a fall |

### Why the quarry is there

The base was cut out of the rock and is mended with the same rock, so the quarry was the first thing sunk. Its place follows from that:

- Blocks are heavy. They come up on the hoist, go through one door, and are at the stores seven tiles along the gallery.
- Dust stays in the works. The kitchen, the barracks and the hall are at the other end of the corridors.
- It is further from the surface stair than any other room, 86 tiles on foot. Nobody who comes down the stair gets to it first.

### Why the garden has the water

A spring rises at the head of the room and runs down the middle, between the beds. Water that has run through mushroom beds is not water to drink, so it is **drawn at the basin, before it reaches them**. What is left feeds the beds and leaves by a drain. That one room gives both food and water, and nothing has to be pumped.

The channel has silted up. The water backs up over the west beds and never reaches the east ones, which is the whole of the garden's trouble.

## Coming into it

As a game starts nobody can get to the works. Everything in the way can be broken up with a pick head ([fallen stone](fallen-stone.md)):

- the fall at the head of the **west corridor** opens the reserve;
- the fall at the head of the **east corridor** opens the stores and the garden;
- the fall in the **gallery** joins the two sides and opens the quarry's door.

Since the pick is made with iron from the surface, this is what the player comes home to do.

## Above ground

The gate court is gone. Its dressed stone went into Westwake's walls and floors, which is why the townsfolk say the sanctum's stone is in every wall. What is left is the buried stair, with a glyph on its lintel that was warded and so survived. The humps and banks in the wood are the vaults below, under the turf.

## Set up for later

None of this is in the game yet. The ground is prepared so that it can be added without moving anything.

- **Planting.** The garden's beds are a floor style of their own (`HF.BED`), 64 tiles in four beds. A crop is a prop on one of those tiles; "may I plant here" is a check of the tile's style.
- **Growing fungus.** The mushrooms (`mushrooms`, `bigcap`) can be picked and absorbed for [mana](../sim/energy.md), and do not come back: [regrowth](regrowth.md) is the pattern for that. Dead ones (`fungushusk`) are [mess](../sim/mess.md).
- **The charger.** It is damaged but works, and repaired it holds twice as much ([the charger](../sim/mana.md#the-charger)).
- **The reserve.** It works: joined up again, it stores what is left over and gives it back ([the mana works](../sim/mana.md#the-reserve)). The plans for new parts are hidden until something teaches them. The gauge (`managauge`) is where a screen for running it belongs.

## Changing the map

- `buildDungeon()` draws the place on a sheet of 72 x 76 tiles: the halls at `HALLS_DRAWN_AT` (0, 20), then `addWorks` adds the rest. `underOne.ts` sets the sheet down in the world, on [underground floor 1](levels.md). `buildHalls()` still works in the halls' own tiles. **Anything outside the builders uses world tiles**: `fromHalls(x, y)` for a hall tile, `underHalls(x, y)` for a tile of the drawing.
- Everything the works add has an id beginning `w.`, so it can never clash with the halls' ids. As everywhere, an id is what a save knows a thing by: when you move something, pass its old id.
- The builder throws if a mana line would run into stone.
- The crystals stand a golem's width apart on purpose. `tests/manaWorks.test.ts` checks that each can still be reached.
- Give a new kind of thing a `title` in `content/props.ts`, or a row in `content/propNames.ts`, if its id does not read well. That is what golem vision calls it.
- Run the layout audit after any change (`tests/dungeonAudit.test.ts`). It finds overlapping things, buried lights and closed-off ground.
