# Deferred work and next steps

> Index: [docs/index.md](index.md).

## Deliberately deferred
- **Entity/component framework.** `Actor` remains a plain record with optional dialogue identity and durable order, selected by a data definition and capabilities. No ECS or inheritance hierarchy is needed for these foundations.
- **Job board / automatic allocation.** Auto-Work with priority lists exists for constructing, mining and lumbering ([work priorities](sim/work-priorities.md)); the other work types, a board of open jobs, and dividing work between several workers are later.
- **Recruitment.** Orders, following and pathfinding exist; recruitment and its story conditions are later handlers and content.
- **Stats and dialogue for generic NPCs.** Archetypes, traits and generated looks exist (townsfolk, v18); a townsperson has one line at a time for the golem in the dialogue window, not a dialogue script (guard golems have one), and has no stats. (The window takes answers to pick from, for whoever has something to ask.)
- **More kinds of guild job.** Jobs are gathering wood and stone. Slaying, exploring and guarding somebody are each a goal kind to add ([the guild](sim/guild.md#adding-a-kind-of-job)). Abandoning a quest, ranks and deadlines are undecided.
- **Goods for the shops.** The counters are open ([buying and selling](sim/trade.md)), but the armoury and the tavern have only dirt to sell, and the tailor and the guild little else. What each ought to have, with prices, is [worked out](sim/trade.md#goods-to-make).
- **Consequences of a body.** Nobody minds one lying in the street, or its being robbed, and nobody buries it ([the dead](sim/corpses.md#not-in-it)).
- **A voice for the golem.** Setting the flag `golem.voice` opens every answer it cannot give people today ([dialogue](sim/dialogue.md#answers-that-cannot-be-given)).

## Next up
- **More of the world's levels.** The old quarry, the ground under the whole land and mineable walls are in ([levels](world/levels.md), [mining](sim/mining.md)). Still to do: workers that dig walls marked for them, and enemies that tunnel in, from below or from the side.
- **More on the mana works.** Making, storing and using mana all work, and the circle and the charger run on it. Still to do: something that teaches the plans, more things that use mana, switches, and a screen in place of reading it off **Inspect** ([what to add next](sim/mana.md#what-to-add-next)).
- **Planting fungus** in the garden's beds, and having it grow back ([the sanctum](world/sanctum.md#set-up-for-later)). Picking it is in.
- **More mess.** Enemies leave none yet, and only the dungeon gets dirty ([mess](sim/mess.md#enemy-mess)). The holes and fallen beams in its floors cannot be cleared: they are kept for something else.
- **The Empire's towns.** Sixteen places are marked out on the ground with their names and sizes, and none is built ([the Empire in rough](world/kingdom.md#building-one-of-these-places)). Elmsford is the nearest. The country between them has no plants, animals or people yet.
- **Faster ways to travel**: wagons between the stops, more runes, quick golems. The roads' lines are kept as data for whatever follows them (`kingdomLand().roads`).
- **Walk spots the player picks on the map**, for a worker's GO TO. Any later analysis gate needs its own frozen grant in a migration, like v12's. Do not reuse the dungeon's `chest` kind for storage.
- **A source for `know.masonry`** (an NPC, say): until then the brazier can't be learned in normal play.
- **Guardian repair and recruitment**: a way for the golem to learn repair and the effect of it (neither exists), then guardian segments gated on it, plus speech. These are data rows plus a repair effect.
- More rune sites are rows in `RUNE_NODES` / `RUNE_LINKS`. More recipes, rows in `RECIPES`.
- **Equipment for the helm, core and extra rune slots**, and whatever opens `rune1..3` (the arm slots take tool heads since v14, and the iron arm opens the left one): only the slots, their rules and the two runes exist. Items are `ITEMS` rows with `wear`, unlocks are flags.
- **Effects for golem cores.** Eight cores can be made, and within a tier they differ only in colour. Each stone could do something of its own. See [golem cores](world/golem-cores.md#adding-a-core).
