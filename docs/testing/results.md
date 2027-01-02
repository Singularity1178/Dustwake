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
| Date | 2027-01-02 |
| Code | The commit "Golem vision is an analysis of what the golem sees: marks, a card, and what it knows of people" (it updated this page) |
| What ran | Everything, slow tests too: 134 files, 1461 tests |
| **Result** | **1460 passed, 1 failed, 0 skipped; the one that failed has been put right and passes** (below) |
| Type check | Clean (`tsc --noEmit`) |
| Machine | Windows 11, 12 threads, 16 GB (5 GB of it free), Node 26.13.0 |

It ran six files at a time, each in a process of its own and the slowest started first, then `chunkView` and `soak` by themselves: 623 s in all, with no limit on a file. The time budgets (`soak`, `shops`) were kept.

The one failure was `works`: "what stands in the works has a name fit to be shown under the pointer...". It held the fallen shelf up as a thing that goes by its id, and the shelf now has a name (`content/propNames.ts`). The test was corrected and its file run again by itself: 10 passed. Nothing in `src/` changed after the full run.

**Looked at**: `node scripts/visionPreview.mjs` (golem vision in the halls, the town, a goblin camp and the wood), and the game itself in a browser: Z before and after the eye is mended, the card on the workbench, zooming with the wheel, no errors in the console. The two lighting engines were last compared in a browser on 2026-12-31, and nothing of theirs has changed since.

## Known failures

This one comes and goes. It passed in the last full run, where its file ran with nothing beside it, and failed in the one before:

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
