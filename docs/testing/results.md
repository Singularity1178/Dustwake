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
| Code | Travellers on the roads (v63), on `feature/travelers`, from `main` at `8f57394` |
| What ran | Everything, slow tests too: 137 files, 1497 tests |
| **Result** | **1497 passed, 0 failed, 0 skipped** |
| Type check | Clean (`tsc --noEmit`); `npm run build` clean |
| Machine | Windows 11, 12 threads, 16 GB, Node 26.13.0 |

It ran six files at a time, then `chunkView` and `soak` by themselves: 970 s in all, with no limit on a file. The time budgets (`soak`, `shops`) were kept. The content lint found nothing.

**Looked at**: the travellers in the game (`?debug`, the debug menu's TELEPORT): riders, pack animals and a caravan on the road by day and by night, a wagon pulling up for the golem and going round it, talking to a carter, a camp at supper and asleep, a wayhouse, golem vision over a party, no errors in the console. After that, three things were changed that were tested and replayed but not looked at again: which side a groom stands, people on foot keeping clear of other people's horses, and five spoken lines. All 108 trips were replayed without a picture, one journey of each with its long stops sampled. The two lighting engines were last compared in a browser on 2026-12-31.

## Known failures

This one comes and goes. It passed in the last full run, where its file ran with nothing beside it, and failed in the one before, run the same way:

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
