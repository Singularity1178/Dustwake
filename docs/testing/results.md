# The latest test results

> Index: [docs/index.md](../index.md). How to run them: [testing](index.md).

**For whoever works on the code next, AI agents above all: this is the baseline. Do not run the tests before a change to find out where things stand. Read it here.**

## Rules

1. **Before a change**: take the results below as what passes and fails now. A failure that is not listed here is yours.
2. **After a change**: test it as usual ([testing](index.md)). This page stands in for the baseline, not for testing your own work.
3. **Every commit updates this page, in the same commit.** Write down what was really run and what came of it, the failures too. Never carry a number over as if it had been run again:
   - the whole suite was run: replace "The last full run", and empty "Since then";
   - only some of it was run: add a line to "Since then" with what ran and the result;
   - nothing was run (words only): add a line that says so.
4. A test that starts or stops failing goes in or out of "Known failures", with the reason.
5. **Is it up to date?** `git log -1 --format=%h -- docs/testing/results.md` should be the newest commit. If there are later ones, only what they touched is in doubt: run those groups, not everything.

## The last full run

| | |
|---|---|
| Date | 2026-12-31 |
| Code | The commit "Every wall has one shape, can be built, and can be taken apart; things turn four ways" (it updated this page) |
| What ran | Everything, slow tests too: 133 files, 1438 tests |
| **Result** | **1438 passed, 0 failed, 0 skipped** |
| Type check | Clean (`tsc --noEmit`) |
| Machine | Windows 11, 12 threads, 16 GB, Node 26.13.0 |

It ran six files at a time, then `chunkView` and `soak` by themselves: 646 s in all, with no limit on a file. The time budgets (`soak`, `shops`) were kept.

**Not run on this code**: the two lighting engines side by side in a real browser (`scripts/gpuCheck.mjs`). The pictures of walls were judged from `scripts/wallPreview.mjs`, which draws with the CPU engine.

## Known failures

None in the last full run. This one comes and goes:

| Test | What happens | Why |
|---|---|---|
| `chunkView`: "the world changing under the view: only what a change touches is baked again..." | `RangeError: Array buffer allocation failed` when the whole file is run | Memory, not the game. It holds a picture of the whole overworld, and the test before it has just held another. It has failed the same way since `ecdd0ab` at least, and **passes when run by itself**. It turns on how much memory is free: in the last full run the whole file passed |

```bash
TEST_SLOW=1 node --test --test-name-pattern="the world changing under" .test-out/tests/chunkView.test.js
```

## Worth knowing

- More than about eight files at a time runs a 16 GB machine short of memory, and tests then fail with the same `RangeError`. Run such a test by itself before believing it.
- The slowest tests are a day in every shop (344 s with five other files running, 142 s with three), the watch's (215 s and 144 s by themselves), the two old saves of the entrance (116 s and 83 s) and a whole day in Westwake (104 s). Those that live through days in town take longer than they did before v62, when nobody in a room was stepped until the golem had been in it.
- Give `watch` more than ten minutes if other files run beside it.

## Since then

- **Wall tops in their own material** (`art/topStuff.ts`): all 133 files, one at a time, without the slow tests, on Linux, 1 core, 3 GB, Node 22.24.0. 132 passed after the dungeon bake golden in `art` was updated on purpose (`art` alone run again: 3 of 3). `chunkView` fails here with `Array buffer allocation failed` in "the world changing under the view" and "memory is the view's", and does the same on the code without this change: memory. `tsc --noEmit` clean. Pictures judged from `scripts/wallPreview.mjs` (CPU engine).
- **The jeweller's front is solid stone** (no glass wall; `breaking` and `buildings` now glaze a pane themselves): all 133 files, one at a time, without the slow tests, on Linux, 1 core, 3 GB, Node 22.24.0. 1416 passed, 20 skipped, 2 failed, both in `chunkView` with `Array buffer allocation failed` ("the world changing under the view" and "memory is the view's"): memory, as before. `tsc --noEmit` clean. Not looked at in a browser; `gpuCheck.mjs` not run.
