# How to add a test

> Index: [docs/index.md](../index.md). Background: [testing/index.md](../testing/index.md).

1. **Find its file.** Add to the `tests/*.test.ts` that already covers the system. Make a new file only for a new system.
2. **A new file goes in one group** in `scripts/test-groups.mjs` (`world`, `folk`, `play`, `ui`, `gfx` or `core`). The runner stops until it is listed.
3. **Write it** with the helpers in `tests/helpers.ts`:

   ```ts
   import { test } from "node:test";
   import assert from "node:assert/strict";
   import { newWorld, frames } from "./helpers";

   test("play time passes while the golem stands still", () => {
     const w = newWorld();
     frames(w, 60);
     assert.ok(w.time > 0);
   });
   ```

4. **Make it pass on its own.** Each test sets up what it needs (world, settings, fakes) and never relies on an earlier test having run. A shared stand-in is installed by every test that uses it, guarded so it installs once (`installFakeWebGL` in `tests/gpuLighting.test.ts`).
5. **Keep it quick.** Simulate the shortest span, with the fewest seeds, that still shows the behaviour. A test that needs about five seconds or more (whole days, every state of a screen) is declared with `slow` in place of `test`, so `npm test` skips it:

   ```ts
   import { slow } from "./support/slow";

   slow("three days of the watch in three towns", () => { /* ... */ });
   ```

   If the system has no quick test yet, add one beside the slow one, so `npm test` still covers it. `npm test` lists any test over 8 s that is not declared slow.
6. **If its result depends on how busy the machine is** (a time budget, or the real host at high game speed, which drops ticks), add the file to `ALONE` in `scripts/test-groups.mjs`. See [When a time budget fails](../testing/soak.md#when-a-time-budget-fails).

**Check it**: `npm test -- <file>`, then `npm run test:all` before pushing. To run one test by itself: `TEST_SLOW=1 node --test --test-name-pattern="part of its name" .test-out/tests/<file>.test.js`.

**A tile in the dungeon.** The dungeon is a place on underground floor 1 ([levels](../world/levels.md)), so its tiles are world tiles. `tests/support/dungeon.ts` lets a test name them as they are on its drawing: `area.tile(...dt(9, 58))`, or `DX`, `DY`, `PX`, `PY` to add by hand. Go over them with `dungeonTiles()`. A loop over the whole floor is ten million tiles.
