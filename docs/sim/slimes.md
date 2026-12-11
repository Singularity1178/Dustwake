# Forest slimes (v33)

> Index: [docs/index.md](../index.md). Code: `content/slimes.ts`, `sim/slimes.ts`, `slimeArt.ts`. Tests: `tests/slimes.test.ts`.

- **Where**: twelve fixed spots among the trees, nine in the wood round the ruins and three along the old road (`SLIMES`).
- **Behaviour**: sits, then hops to free ground within `SLIME.range` px of home. Neutral: it never attacks or flees.
- **Collision**: soft, like townsfolk. It blocks nothing.
- **Combat**: 16 health, so two slams of 8 kill ([health.md](health.md)). Workers do not attack them.
- **Drop**: one `slime_gel` on the ground, picked up like any item. Nothing uses it yet.
- **Saves**: living slimes are saved as actors (health and hop included); a slain one is the flag `<id>.slain`.
- **Not in it**: respawning, a use for the gel, orders to hunt them.
