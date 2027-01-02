# Mess: what lies on a floor, and cleaning it (v64)

> Index: [docs/index.md](../index.md). Code: `content/mess.ts` (the kinds, the places, the numbers), `world/messes.ts` (what an area keeps, `Area.mess`), `sim/mess.ts` (cleaning, gathering, `spill`), `sim/tend.ts` (the key), `art/mess.ts` (dust and dirt). Tests: `tests/mess.test.ts`.

**The rule:** what lies on a floor is a thing, not a picture. The golem can clean it up, and then it is gone from the map. The system is for any place; for now only the dungeon uses it.

## Three classes

Where a mess comes from decides whether it comes back.

| Class | What it is | Comes back? |
|---|---|---|
| **ruin** | What happened to the place: pages across the library floor, rubble, bones, rust, old blood | Never. Nothing in play makes more of it |
| **enemy** | What creatures leave: blood, slime, footprints | **Nothing makes any yet.** Only the class is there ([adding it](#enemy-mess)) |
| **normal** | What gathers where nobody cleans: dust, dirt, webs | Yes, if the room is not kept up |

Every kind is a row in `MESSES`: its class, the decals it is painted as, and how many strokes it takes.

**Not mess**, so it cannot be cleaned: cracks, rugs, inlays, drains and gutters, and the **holes and fallen beams** (`h_hole`, `h_beam`), which are kept for something else. They have no row.

Coins and weapons lying on the floor are painted litter. Cleaning them gives nothing.

## Cleaning

`F` (**Repair / clean**) does the first of these that it can:

1. **Repair** something damaged close by ([durability](durability.md#repair)).
2. **Clean** everything within 24 px that nothing stands between, nearest first, until it is done. Small things take a stroke, a big heap up to six (0.32 s each).

Walking, striking or slamming stops it. A movement key that was already down when `F` was pressed does not, until it is let go.

**It is unobtrusive, on purpose.** No marks on messes, no prompt, no count, no message. One tip in the [tutorial](../ui/tutorial.md) names the key. When `F` is pressed the golem either bends down and cleans, or nothing happens. Keep it that way.

## Getting dirty

Only **normal** mess gathers, a room at a time (`AreaData.rooms`; `GATHER` has the numbers):

- A room of 100 tiles gets one mess every 1.2 to 2.4 days. A bigger room gets them faster.
- After any cleaning a room stays as it is for 2 to 3 days, so one that is kept up never gets dirty.
- It stops at one mess to ten tiles of floor. Ruin mess counts too.
- Nothing settles on a hole, a drain, under a thing or in a wall. Webs go in corners.
- The dungeon is `settled`: after twenty years nothing more gathers in a room until somebody has cleaned there.

It goes by `world.day`, so a night's sleep counts. Where and when come from the seed, the room and the day, never `w.rng`: the same world gets dirty the same way.

## Saves

An area saves what was cleaned of the builder's own (`swept`, as `kind@x,y`), what has come since (`live`) and when each room is next due (`due`). Cleaning all of the dungeon (about 1,300 messes) adds some 30 KB. Moving one of the builder's decals gives it a new name, so a save that had cleaned it shows it again.

## Making another place dirty

Add a row to `MESS_PLACES`: the area, the part of it, and `settled` if it should only gather after a first cleaning. What its builder strewed there that has a row in `MESSES` can be cleaned from then on, and its rooms gather dust. Look at what it strews first: a kind meant to stay has to be told apart by variant (`v`), as `h_grime` is.

## Enemy mess

1. Add a row to `MESSES` with `cls: "enemy"`, and draw its decal.
2. Call `spill(area, kind, decal)` where it happens. That is the one way anything new gets onto a floor; it does nothing where floors cannot be cleaned.
3. Decide how much may lie about. `spill` has no limit of its own.

## Drawing

Messes are baked into the ground with the other decals. Cleaning one repaints only the ground round it, and repaints that overlap are joined (`AreaView.flush`): about 2 to 5 ms each in a browser.
