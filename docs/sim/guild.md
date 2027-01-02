# The adventurers' guild and quests (v50)

> Index: [docs/index.md](../index.md). Code: `content/quests.ts`, `content/guild.ts`, `sim/quests.ts`, `sim/guild.ts`, `screens/board.ts`, the `guild_clerk` script in `content/dialogue.ts`. Tests: `tests/guild.test.ts`.

The golem reads the board in Westwake's guild hall, takes a job down, has it accepted by the clerk, does it, and hands it in to the clerk for its pay.

| Where a job is | Kept in | What moves it on |
| --- | --- | --- |
| On the board | `World.guild.board` | `takeListing`: members only |
| In the golem's hand: a piece of paper, nothing agreed | `World.guild.held` | the clerk (`show`, then `accept` or `handBack`), or `putBack` |
| Under way | `World.quests`, `done: null` | `finishQuest`, once every goal is met |
| Done | `World.quests`, `done`: the day | it stays in the log, and the job can come round again |

## Two layers
**Quests** (`sim/quests.ts`) know nothing of the guild: a record of each one taken, how far along it is, and what handing it in takes and pays. Anyone could give one out (`QuestDef.from`).

**The guild** (`sim/guild.ts`) knows nothing of what a job is about. It has papers, pins and a counter. A job to slay something goes the same way as one to fetch wood.

### Adding a job
A row in `QUESTS` (`content/quests.ts`). The board, the clerk and the quest log read the rest from it. Most are wood and stone, at most 20 of each. `urgent` puts a job up before anything that can wait.

**Clearing a camp** (`{ kind: "clear", site }`) is one job for each [goblin camp](goblins.md). It counts whoever is dead or driven off, whoever did it and whenever: a camp cleared before the paper was taken is still paid for. Once a camp is empty nobody writes a new paper for it (`GOALS.clear.moot`).

### Adding a kind of job
1. A member of the `QuestGoal` union, with what it needs to say (`{ kind: "slay"; prey: string; n: number }`).
2. Its words in `GOAL_KINDS`: the label at the head of the paper, what is asked, what the clerk finds when it is handed in, and the icon that shows at a glance what it is about.
3. Its rules in `GOALS` (`sim/quests.ts`): how many it takes (`need`), how many there are (`have`), and either
   - nothing more, if it can be asked of the world at any time (so much of an item in the pack), or
   - `count`: what a `SimEvent` adds to the tally. `trackQuests` offers it every event of the tick, at the end of `stepWorld`, and the record saves the sum. A kill, a place reached or somebody brought home is an event.
   - `settle`, if anything changes hands when it is handed in.
   - `moot`, if there can come a day when there is nothing left of it to ask for.

The compiler asks for 2 and 3 once 1 is there. The last test in `tests/guild.test.ts` takes a made-up `slay` job from the board to its pay this way, with no other change.

## The board
`E` on it runs `readBoard`, which stocks it and opens `screens/board.ts`. Each morning a job goes up on every bare pin. Which one is a hash of the world seed; one that is up, in hand or under way does not go up twice, and those done longest ago come round first. A paper in hand keeps its pin.

`PINS` (`content/guild.ts`) is where the papers hang and how big they are. They overlap; a pin's `in` says how much of its left and right a neighbour covers, so the title, what is wanted and the pay always stand clear. The test holds that for every job on every pin at every UI scale. The board is drawn on the fixed 320 x 180 layer, so it fills the screen at every UI size.

## The clerk
The guild's keeper has a script instead of remarks (`KeeperDef.dialogue`). Three segments: `guild.welcome` (once), `guild.form` (until it signs up) and `guild.desk` (from then on). Hurt or frightened by the golem, the clerk will not deal with it, like any keeper. While the clerk is at the counter, `*BROWSE WARES*` is among the answers ([buying and selling](trade.md)).

**Whether they know it cannot speak** is the term `guild.knows`: they have heard the `voiceless` fact ([reputation](reputation.md)), or the flag `guild.understood` is set, which their accepting its first job does. Knowing, they are never at a loss: not at the welcome, nor over the first job. Seeing it nod teaches only the clerk; it does not start the word going round.

`*HAND OVER JOB LISTING*` and `*COMPLETE QUEST*` are answers with `each`: one for every paper in hand, one for every quest that is ready ([dialogue](dialogue.md)).

## Not built yet
- **ABANDON** in the quest log is there and does nothing (`QuestLog.abandon`).
- Jobs other than gathering and clearing camps, ranks, deadlines, and other adventurers taking jobs off the board.
