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
| Code | The commit "A house is its walls, dark inside until looked into; doors in any wall, of one design" (it updated this page), but for its last lines in `world/save.ts`: see below |
| What ran | Everything, slow tests too: 133 files, 1444 tests |
| **Result** | **1443 passed, 1 failed, 0 skipped**. The one is `chunkView`'s known failure for want of memory; it passed when run by itself straight after |
| Type check | Clean (`tsc --noEmit`) |
| Machine | Windows 11, 12 threads, 16 GB, Node 26.13.0 |

It ran six files at a time, then `chunkView` and `soak` by themselves: 728 s in all, with no limit on a file, and with a browser running the game beside it for the first few minutes. The time budgets (`soak`, `shops`) were kept.

**After it**, a door that stands open was made to load shut from a save that holds a whole map as well (`world/save.ts: shutDoor`, and a check of it in `buildings`). On that code the `world` group ran again without its slow tests (351 passed, 2 skipped, 0 failed), and then `entrance` with them (10 of 10): those are the two that were skipped.

**In a real browser** (NVIDIA RTX 2050): the two lighting engines side by side on the same code as the full run, by `dustwake.gpuCheck` in the page (`?debug`) and not by `scripts/gpuCheck.mjs`, all 8 scenes on High and on Epic. At least 99.998% of pixels within 2 levels and all within 8. The other presets were not compared.

## Known failures

This one comes and goes. It failed in the last full run, and passed by itself:

| Test | What happens | Why |
|---|---|---|
| `chunkView`: "the world changing under the view: only what a change touches is baked again..." | `RangeError: Array buffer allocation failed` when the whole file is run | Memory, not the game. It holds a picture of the whole overworld, and the test before it has just held another. It has failed the same way since `ecdd0ab` at least, and **passes when run by itself**. It turns on how much memory is free: the whole file has passed in a full run too |

```bash
TEST_SLOW=1 node --test --test-name-pattern="the world changing under" .test-out/tests/chunkView.test.js
```

## Worth knowing

- More than about eight files at a time runs a 16 GB machine short of memory, and tests then fail with the same `RangeError`. Run such a test by itself before believing it.
- The slowest tests are a day in every shop (344 s with five other files running, 142 s with three), the watch's (215 s and 144 s by themselves), the two old saves of the entrance (116 s and 83 s) and a whole day in Westwake (104 s). Those that live through days in town take longer than they did before v62, when nobody in a room was stepped until the golem had been in it.
- Give `watch` more than ten minutes if other files run beside it.

## Since then

Nothing yet.
