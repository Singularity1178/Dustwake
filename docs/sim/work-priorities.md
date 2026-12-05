# Auto-Work and work priorities (v26)

> Index: [docs/index.md](../index.md). Code: `content/work.ts`, `world/workLists.ts`, `sim/workLists.ts`, `sim/autoWork.ts`, `sim/jobs.ts` (the `autoWork` handler), `view/workUi.ts`. Tests: `tests/autoWork.test.ts`.

A worker golem on **Auto-Work** chooses its own work, by the numbers in a **priority list**.

## Priority lists

Lists belong to the world, not to a worker, and are known by name (as zones are). `World.work` holds them. A new world has one, STANDARD, with Mining and Lumbering at 5. A new list starts blank. The last list cannot be deleted; a worker on a deleted list moves to the first.

A number is 1-9, 9 first. Blank (no entry) means that work is not done. Equal numbers go left to right, which is the order of `WORK_TYPES`:

Custom, Guarding, Cooking, Constructing, Digging, Mining, Lumbering, Smelting, Smithing, Crafting, Hauling

That is: your own custom orders, safety and food, building, raw materials, the processing chain from ore to goods, and hauling last.

## What Auto-Work does

- The first work type, in priority order, that has anything to do wins, even if it is further off than a lower one's work. Within it, the nearest source in the worker's own area, else one in another discovered area it can get to. Nothing on undiscovered ground is touched.
- It gathers until it has a full stack or no room, then puts the wood, stone and iron ore it carries (including any you handed it) in the nearest storage chest with room. With no chest it keeps them. Other items stay in its pack.
- With nothing to do it does not block: it waits and looks again every few seconds, showing NO WORK SET, NOTHING TO DO or PACK FULL. Changing a number takes effect at once.
- It is an ordinary order (`Actor.job`, kind `autoWork`), so any other order replaces it, which is how orders turn it off. Cancel turns it off, pause holds it. Turning it off leaves the worker with no order.

## Adding a work type, or making one work

A work type is a row in `WORK_TYPES` (`content/work.ts`): id, name, one-line description, an 11x11 icon and its colours. Its position in the list is its tie-break order, and the grid and the saves follow the data (priorities are stored by id; the grid pages if the columns no longer fit).

A row with no `auto` rule is shown dimmed and ignored by Auto-Work. To make one work, give it an `auto` rule. The only kind today is `harvest` (everything in `content/harvest.ts` worked by that tool). A new kind of rule needs its case in `sim/autoWork.ts` (finding something to do) and in the `autoWork` handler (doing it).

Still to come: crafting, smithing, smelting and cooking need a way to say which recipes; constructing, guarding, digging, hauling and custom orders need their own sim support.
