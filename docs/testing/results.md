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
| Date | 2026-12-30 |
| Code | `a178f7f`, "Walls one tile thick show a top as well as a face, indoors and out" |
| What ran | Everything, slow tests too: 129 files, 1381 tests |
| **Result** | **1380 passed, 1 failed (known, below), 0 skipped** |
| Type check | Clean (`tsc --noEmit`) |
| Machine | Windows 11, 12 threads, 16 GB, Node 26.13.0 |

It ran as two halves side by side, four files at a time each (447 s and 311 s), then `chunkView` (54 s) and `soak` (8 s) by themselves.

## Known failures

| Test | What happens | Why |
|---|---|---|
| `chunkView`: "the world changing under the view: only what a change touches is baked again..." | `RangeError: Array buffer allocation failed` when the whole file is run | Memory, not the game. It holds a picture of the whole overworld, and the test before it has just held another. It fails the same way on `ecdd0ab`, and **passes on both when run by itself**: |

```bash
TEST_SLOW=1 node --test --test-name-pattern="the world changing under" .test-out/tests/chunkView.test.js
```

## Worth knowing

- More than about eight files at a time runs a 16 GB machine short of memory, and tests then fail with the same `RangeError`. Run such a test by itself before believing it.
- The slowest tests are the watch's (108 s and 86 s), the surface bake report (77 s) and a whole day in Westwake (72 s).

## Since then

- The commit that added this page changed only words (this page, `CLAUDE.md`, links to it). Nothing was run again.
