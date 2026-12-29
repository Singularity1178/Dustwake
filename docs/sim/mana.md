# The mana works

> Index: [docs/index.md](../index.md). Code: `content/mana.ts` (the table: what makes, carries, keeps and uses mana), `sim/mana.ts` (the networks, and running them), `sim/ritual.ts` (the circle), `sim/charger.ts` and `screens/charger.ts` (the charger), `view/manaText.ts` (inspecting), `view/circleGlow.ts` (the circle's glow), `view/manaLook.ts` (which sprite), `art/propsSanctum.ts` (the sprites), `content/build.ts` (the recipes), `works.ts` (where they stand). Tests: `tests/manaWorks.test.ts`, `tests/charger.test.ts`, `tests/runePower.test.ts`. The lore: [mana](../world/mana.md).

Mana works as power does in RimWorld. Some things make it, some keep it, some use it, and lines join them. What is joined by whole line is one network, and everything on a network shares.

It is a **general system**. The rune circle and the charger are only the first two things to use it, and it is meant to run many parts of the base later.

## Rules

1. **One row in `MANA` is all a new thing needs** ([adding one](#adding-something-that-uses-makes-or-keeps-mana)). `sim/mana.ts` never names a kind, and nothing should be added to it that does.
2. **The reserve starts cut off.** Every way from it to the lines is broken as a game begins, so it can never run the circle for a while and let the player skip the repairs. Keep it so if the lines are moved.
3. **A whole collector makes 0.5 mana a second**, and less as it is damaged.
4. **The artificery's one collector keeps the charger going by itself**, and is really on its network.
5. **The circle never needs every collector.** Five whole ones are enough, even with the charger's line joined to the main one.
6. **What the circle is short of is a thought of the golem's**, never a tutorial tip.
7. **The circle glows steadily until it has enough mana.** No beat and no particles before that ([the glow](#the-glow)).
8. **The circle runs on the collectors of the halls, on both sides.** The lines down the two long corridors are joined across the great hall, so nothing has to go round by the works.
9. **The works to the north are not part of powering the circle**: the garden's two collectors and the reserve are parted from both corridors. Keep it so if the lines are moved.

## The parts

| Kind | Role | Whole, it |
|---|---|---|
| `collector` | maker | makes 0.5 a second |
| `conduit` | line | passes everything until it breaks |
| `manacrystal` | store | holds 250 |
| `manacharger` | tank | draws 0.4 a second until it is full, holds 400 |
| `runesite` (the halls' circle) | user | draws 2.1 a second, always |
| `managauge` | none | a line runs up to it |

A part is worth as much as is left of it (`worth`): a collector at 40% makes 40% of its rate. Under 20% it is broken and does nothing ([durability](durability.md)). A line is the exception: it passes everything until it breaks.

`content/mana.ts` has all of these numbers. What a new part costs to build is in `content/build.ts`.

## Roles

| In the row | What it is |
|---|---|
| `makes` | **A maker.** Puts so much a second into its network |
| `draws` | **A user.** Wants so much a second, all the time |
| `holds` | **A store.** Keeps what nobody wants, and gives it back when more is wanted than made |
| `draws` and `holds` | **A tank.** Draws until it is full. What is in it is its own, and no line gets it back |
| `carries` | A piece of line |
| `reach` | For a thing larger than its tile: how near its middle a line has to come (px) |

A tank is why a full charger can never run the circle.

## What goes round

`stepMana(area, dt)` runs every network, every tick:

- **More made than wanted:** users get all they want, and the rest goes into the stores.
- **Less made than wanted:** the stores make up the difference.
- **Less made than wanted, and the stores are empty:** every user gets the same share of what it wants.

A thing asks `manaShare(area, propId)` how much of what it wants it is getting, from 0 to 1, and decides for itself what to do with less. The circle needs all of it. The charger fills more slowly.

It gives the same answer for an hour at once as for an hour of ticks, so an area the golem has left is caught up with when it comes back ([LOD](lod.md)).

**What is saved** is only what is in each store and tank (`PropInst.mana`).

## What is joined to what

`manaWorks(area)` reads the networks off the props that stand in an area. It is worked out again when the layout changes or something is damaged or repaired, and cached until then. **None of it is stored**, so breaking a line, repairing one, digging out a fall or building a collector changes the answer by itself.

- A line joins whatever is on the four tiles beside it, if that has a row in `MANA`.
- A piece passes mana unless it is broken or a fall lies on it. One under a fall still shows the light that comes up to it, so the line does not look cut where the stone only covers it.
- Crystals within about two tiles of each other are one clump. A line that touches any of them feeds all of them.
- **Where a collector stands does not change its rate.**

What the lines look like follows from the same answer (`manaLook`): a piece takes the shape its neighbours give it, shows light running the way the mana goes, and is faint while only damaged collectors feed it. The plan of a line is drawn the way it will run (`planLook`).

## How the lines run

| Line | Where |
|---|---|
| West | Up the long corridor from the chapel, past the workshop, the library and the circle |
| East | Up the long corridor from the barracks, past the gaol's and armory's branch and the treasury's |
| Across | Over the great hall, from the library's branch to the foot of the east line |
| North | The ring round the reserve, the gallery, the stores and the garden |

The north is parted from the west line under the reserve (21,17) and from the east line by the stores (50,13). Falls lie across both corridors there too, so digging those out joins nothing by itself. Whoever repairs either piece joins the north on as well.

## The circle

The circle in the halls lights when three things are true, in any order ([the rune network](runes.md)):

1. the aether core is in it;
2. its gap is carved;
3. it gets **all** the mana it draws, for as long as it is lit.

If the mana falls short it goes out, and it comes back when the mana does.

### Getting there

It draws 2.1 a second: what five whole collectors make (2.5), less what a whole charger draws (0.4). Six stand in the halls, on its side of the breaks.

| As the game goes | Share it gets |
|---|---|
| As found: one damaged collector reaches it | 10% |
| The collector in the circle's room repaired | 24% |
| Five whole collectors reach it | 100% |

- It takes five whole collectors, or a little less, and the breaks between them and the circle. The artificery's is whole already. `tests/helpers.ts: CIRCLE_FEED` lists one set of repairs that does it, 16 of them, and there are shorter ones. They are free and need no plan, and all of them can be reached from the start, with no fall cleared.
- **Any five of the six are enough**, even while an empty charger fills off the same line. Four are not, though a damaged one repaired or not may make up the little that is short.

### What the golem thinks

`E` on the circle while it is short of something gives one of these thoughts ([monologue](../content/monologue.md)), as often as it is asked:

| Short of | Thought |
|---|---|
| Mana | NOT ENOUGH MANA. |
| The core | MISSING CORE. |
| Both | NOT ENOUGH MANA, MISSING CORE. |

### The glow

`view/circleGlow.ts` has all of it:

| | Lines | Beat | Motes |
|---|---|---|---|
| Short of mana | Steady, brighter with each repair | None | None |
| Enough mana | Bright | Yes | A few |
| Lit | Full strength | Yes | Many |

**The change from steady to beating is how the player sees that it works.** So nothing else may move or rise off the circle before it has its mana. `E` on it while it is dark is only heard, where other runes that refuse throw sparks.

## The charger

A mana charger is a tank. The golem fills its own [core](energy.md) from it, or puts energy by in it. `E` opens its screen: both stores, and buttons to take or deposit 10, or as much as will go.

The one in the artificery took a blow when the vault shook and has half its hit points left:

| `manacharger` | Holds | Draws |
|---|---|---|
| Whole | 400 | 0.4 a second |
| At 50%, as the game starts | 200, and it is full | 0.2 a second |

- **The workshop's own collector feeds it.** It is at 16,58, it works, and it makes 0.5, which is more than a whole charger draws. Cut the line between them and the charger stops filling.
- **The line from there to the rest is broken** at 18,60, in the doorway. Repaired, the workshop's collector helps to run the circle as well.
- Repairing the charger makes room for more, but puts none in. If damage leaves less room than there is mana, the rest is lost.
- No recipe builds one yet.

## The reserve

Eighteen crystals, 250 each: 4,500 when all are whole. As the game starts there is room for 1,700 and 744 is in them.

**It is on no network.** Its lines are broken at each place they leave the crystals, and falls that need a pick lie in the way, so it cannot be joined up before the golem has been to the surface. Afterwards it is a store like any other: it fills with what is left over and carries the base through a shortage. A full one could run the circle alone for over half an hour. That takes repairs at both ends: one of the four lines in to it, and one of the two that part the north from the corridors.

## Reading it

Right-click a part and choose **Inspect**. It says what the part makes, draws and stores, and how its line is doing. **This is a placeholder** until mana has a screen of its own. Anything with a row in `MANA` gets its lines by itself.

## Trying it

- **Repairing** needs no plan and costs nothing: right-click, **Repair**.
- **Building** needs the plans, and nothing in play teaches them yet. Open the debug menu (`Ctrl+0`), go to FLAGS and switch on `know.mana`. COLLECTOR, RESERVE CRYSTAL and MANA LINE then appear in the build menu under CRAFT. (`Ctrl+4` and `Ctrl+6` switch it on along with every other plan.)

Two fields on a build recipe matter here ([building](building.md)), and neither is only for mana:

- `fixture`: the ones that came with the place cannot be taken apart, so the base cannot be stripped for materials. Ones you built can.
- `row`: laid in a row by dragging, as barricades are.

## Adding something that uses, makes or keeps mana

1. **Give its prop kind a row in `MANA`.** For a lamp: `manalamp: { draws: 0.1 }`. Lines now join it, it takes its share, damage makes it worth less, saves keep what is in it, and Inspect describes it.
2. **If it does something with the mana, ask for its share.** `manaShare(area, prop.id)` is 0 to 1. Decide there what less than 1 means: off, slower or dimmer.
3. **If it is wider than a tile, give it a `reach`.**
4. **If it can be damaged**, give it a row in `content/durability.ts`.
5. **Check the balance.** A new user on the main line takes its share from the circle. `tests/manaWorks.test.ts` fails if the circle can no longer be lit without every collector.

`tests/manaWorks.test.ts` adds a made-up kind by its row alone and checks that all of this follows.

## What to add next

- **Teaching the plans.** Set `FLAGS.knowMana` from a story step, or give the recipes an `analysis` key so they can be scanned.
- **More users.** Lamps, doors, wards, workstations, golems charging by themselves.
- **Switches and priorities.** Everything on a network shares alike today. A switch would be a piece of line that can be opened.
- **Richer places.** To make a collector worth more in the treasury or the garden, multiply its rate in `sim/mana.ts: survey` by something read off the tile or the room.
- **A screen.** The gauge in the reserve (`managauge`) is the place for it.
