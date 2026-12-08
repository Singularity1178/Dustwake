# Schedules (v30)

> Index: [docs/index.md](../index.md). Code: `content/schedule.ts`, `world/schedules.ts`, `sim/schedules.ts`, `sim/commands.ts` (`setWorkerSchedule`), `view/scheduleUi.ts`, `screens/manage.ts`. Tests: `tests/schedules.test.ts`.

A **schedule** is a named day of 24 hours. A worker golem is put on one from its management screen (SCHEDULE).

**Schedules do not change what a worker does yet.** They are edited, saved and assigned, and nothing in the sim reads them.

## Schedules

Schedules belong to the world (`World.schedules`), like work priority lists. A new world has one, STANDARD, every hour Anything. A new schedule starts the same. The last one cannot be deleted; a worker on a deleted one moves to the first. A body with no `Actor.schedule` is on the first.

Each hour holds `first` and optionally `then`, from Rest, Anything and Work. Order matters: `Work, then Rest` is not `Rest, then Work`. The two are always different.

## Editing an hour

| Action | Result |
|---|---|
| Paint an untouched hour (plain Anything) | the option alone |
| Paint an hour with one option | the option becomes the second |
| Paint an hour with two options | the second is replaced |
| Paint what it already holds | nothing |
| Right click | drops the second option; with one, back to Anything |
| Left click with no option picked | swaps the two |

So `Anything, then Rest` is made by painting Rest, then Anything, then swapping.

## When behaviour is built

Intended meaning: do `first` until it can't go on, then `then`. `blockNow(w, actor)` gives the block for the current hour. Still to decide or build:

- Rest: what tires a body, and what resting does.
- A schedule is meant to apply to every order, not to Auto-Work only.
- A worker with no order stays idle in a Work hour.
