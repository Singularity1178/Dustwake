# Soak tests and the content linter (Phase 0.8)

> Index: [docs/index.md](../index.md). Code: `sim/soak.ts`, `sim/contentLint.ts`, `scripts/soak.mjs`, `scripts/lint-content.mjs`. Tests: `tests/soak.test.ts`.

## The soak
`runSoak({ residents, days | seconds, walk, lod, stuckSeconds, budgetMs, roundTripEvery, hour })` builds a town of M residents (the census's people plus clones of its rows: homes and routines reused, people new), puts the player in it (optionally walking a square, so the in-view window moves and LOD tiers change) and runs at the fixed tick, checking:

- **stuck**: no one being simulated stays walking without getting anywhere for longer than X seconds (far actors are abstract and excluded);
- **items**: the census of every pack, worn slot, core, prop and loose stack is the same at the end (areas loaded mid-run join with their builder's items);
- **place**: no exclusive place (`EXCLUSIVE_KINDS`, `EXCLUSIVE_IDS`, lamps on the round) is held by two people; a household's door is not exclusive;
- **roundTrip**: save, load, save gives the live world's save (every N ticks and at the end);
- **budget**: the mean simulation time per tick (after the first second, when everyone is settled in) is within the budget.

`npm run test:all` runs a 300-actor, 60-second soak (`tests/soak.test.ts`; it is a slow test, so `npm test` skips it). Longer runs: `node scripts/soak.mjs --residents 300 --days 1 --walk` (prints the report, exits non-zero on any violation).

The roads are in use during a soak as in the game ([travel.md](../sim/travel.md)). Parties that come near are counted with everybody else.

## When a time budget fails

**A time budget that fails is not by itself a bug, and needs no report.** The figure depends on the machine and on what else it is doing, so the same code passes in one run and fails in the next. Two tests have one:

| Test | Budget |
| --- | --- |
| `tests/soak.test.ts`, the 300-actor soak | mean 4 ms a tick, p95 12 ms |
| `tests/shops.test.ts`, "performance holds with shops in use" | 4 ms a tick |

What moves it:

- **In a batch or alone.** Beside other test files the shops test has read 5.9 ms and failed; alone, the same build reads 2.0 to 2.1 ms. `soak` is in `ALONE` and runs after the rest, but the processor may still be hot and clocked down.
- **The machine.** A laptop on a balanced power plan, or with a browser or a paint program open, can miss 4 ms every time.

Reference, one at a time on an otherwise quiet Ryzen 5 7535HS laptop (balanced plan), December 2026:

| | Before homes (v43) | With homes (v44) |
| --- | --- | --- |
| Soak, mean ms a tick (two runs) | 5.78, 5.98 | 5.03, 4.90 |
| Soak, p95 | 8.2, 8.6 | 7.3, 7.2 |
| Shops, the town (two runs) | 2.01, 1.96 | 2.13, 2.04 |

So on that machine the soak's budget is missed by both, alone or not. That is known, and is not a regression.

**It is a regression only if the change made it slower.** To find out:

1. Run it alone: `npm test -- shops`, or `npm run test:all -- soak`.
2. If it still fails, run the same thing on `main` (a `git worktree`), on the same machine, one after the other, twice each.
3. Report it only if the change is slower than `main` by more than the runs differ among themselves (about 10%). Give both figures.

Any other violation the soak reports (stuck, items, place, roundTrip) does not depend on the machine and is always real.

## The content linter
`lintContent()` runs every rule in `RULES` over every content row:
- `font1`: display text (names, descriptions, lines, notes: any string under a display key, talk templates' `{slots}` and `@table` references stripped) fits the bitmap font it is drawn in;
- `font2`: settings and action labels fit the v2 font;
- `items`, `props`, `stations`: every reference resolves;
- `travel`: every trip runs between places that are on the roads, its party has as many people as it names, whoever rides has a seat to ride on, and what they say fits;
- `census`: archetypes, routines and areas exist;
- `ids`: no duplicate ids; `areas`: no authored area in the generated `gen.` namespace.

It generalises the older data-resolution tests (every shop step resolves, every line fits the font). `npm test` requires zero issues; `node scripts/lint-content.mjs` prints them. Add a rule by pushing `{ id, run }` to `RULES`.
