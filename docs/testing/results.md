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
| Code | Buying and selling, and shopkeepers with homes (v65), on `feature/shop-menus`, from `main` at `98aa8e9` |
| What ran | Everything, slow tests too: 140 files, 1536 tests |
| **Result** | **1534 passed, 2 failed, 0 skipped. Both put right since, and their files run again: 45 passed, 0 failed** |
| Type check | Clean (`tsc --noEmit`); `npm run build` clean |
| Machine | Windows 11, 12 threads, 16 GB, Node 26.13.0 |

It ran six files at a time, then `soak` by itself: 1092 s in all, with no limit on a file. The time budgets (`soak`, `shops`) were kept. The content lint found nothing.

**The two that failed** were put right in the tests, and the game was not changed after the run:

- `overworld`: "a settlement nobody is near sleeps..." counted 37 people in Westwake. There are 43 with the shopkeepers. It also takes a keeper at an open shop's counter as being where the hour says.
- `surface`: "save-size report: mass tile edits on the surface" came to 160,915 B, over its limit of 160,000. Six shopkeepers now have a home and a day, about 550 B more each. The limit is 165,000.

**Looked at**, in the game (`?debug`): the smith at the counter and tidying, their window, the BUY tab, several purchases in a row with the slips of paper and what was got at the top right, the SELL tab and a sale; the smith and the tenant asleep in their house at 02:00; the bakery and the tailor's house in the evening; no errors in the console. Tested but not looked at in the game: a keeper walking to work and opening up, the till filling again the next day, selling several of the same unstackable item in a row, and an older save being brought up to v65. The two lighting engines were last compared in a browser on 2026-12-31.

## Known failures

This one comes and goes. It passed in the last three full runs (in the latest with five other files beside it), and failed in the one before those:

| Test | What happens | Why |
|---|---|---|
| `chunkView`: "the world changing under the view: only what a change touches is baked again..." | `RangeError: Array buffer allocation failed` when the whole file is run | Memory, not the game. It holds a picture of the whole overworld, and the test before it has just held another. It has failed the same way since `ecdd0ab` at least, and **passes when run by itself**. It turns on how much memory is free: the whole file has passed in a full run too |

```bash
TEST_SLOW=1 node --test --test-name-pattern="the world changing under" .test-out/tests/chunkView.test.js
```

## Worth knowing

- More than about eight files at a time runs a 16 GB machine short of memory, and tests then fail with the same `RangeError`. Run such a test by itself before believing it.
- The slowest tests are a day in every shop (248 to 344 s with five other files running, 142 s with three), the watch's (197 s and 164 s with five others), the two old saves of the entrance (116 s and 83 s) and a whole day in Westwake (104 s). Those that live through days in town take longer than they did before v62, when nobody in a room was stepped until the golem had been in it.
- Give `watch` more than ten minutes if other files run beside it.

## Since then

Nothing yet.
