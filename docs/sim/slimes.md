# Slimes (plant v33, rock v40)

> Index: [docs/index.md](../index.md). Code: `content/slimes.ts`, `sim/slimes.ts`, `slimeArt.ts`. Tests: `tests/slimes.test.ts`.

## Lore

Slimes form from leftover magical energy that turns into an ooze, and the ooze has a chance of becoming sentient. A slime usually sticks to something, and that shapes its appearance and texture: plants, rocks, water. Some stick to nothing and are pure magical energy.

- **Plant slimes** formed among the growth of the woods: green jelly with a sprig caught on the crown.
- **Rock slimes** formed slowly, over a long time, in the dungeon. The ruins were full of rock debris, and they took it as their base: grey ooze with stone plates set in it, chips on the crown and a little magic showing between them.

## Behaviour

- **Where**: plant slimes at twelve fixed spots among the trees, nine in the wood round the ruins and three along the old road (`SLIMES`). Rock slimes at six fixed spots in the dungeon, near its fallen stone, and four in [the old quarry](../world/quarry.md) (`ROCK_SLIMES`; a row says which area).
- **Ids**: the plant slime's actor definition is `slime` (it predates the other kinds and is in saves); the rock slime's is `rock_slime`.
- **Movement**: both sit, then hop to free ground within `SLIME.range` px of home. Neutral: they never attack or flee.
- **Collision**: soft, like townsfolk. They block nothing.
- **Combat**: 16 health, so two punches of 8 or one slam kill ([health.md](health.md)). Workers do not attack them.
- **Drop**: one `slime_gel` on the ground, picked up like any item. The golem can absorb it for energy ([energy.md](energy.md)).
- **Saves**: living slimes are saved as actors (health and hop included); a slain one is the flag `<id>.slain`.
- **Not in it**: respawning, water or pure-energy slimes, orders to hunt them.
