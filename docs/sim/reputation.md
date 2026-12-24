# What a settlement knows of the golem (v45)

> Index: [docs/index.md](../index.md). Code: `content/reputation.ts` (the facts and what is said), `sim/renown.ts`. Tests: `tests/renown.test.ts`.

The golem is a maintainer: it minds other golems, and it can speak to those that have a voice. It cannot speak to people, though it understands them. Nobody in a new place knows any of this.

## Facts

A **fact** (`FACTS`) is one thing that can be known of the golem. Each settlement keeps its own ledger (`World.renown[zone]`, saved) and learns for itself. There is one fact so far, `voiceless`: it cannot speak.

1. The golem tells a guard golem "I CAN'T SPEAK WITH HUMANS." ([the talk](dialogue.md#talking-to-a-guard-golem)).
2. It goes round by word of mouth, one circle after another:

| Circle | Everyone in it has heard, at the latest, after |
| --- | --- |
| guard golems | 0.6 h |
| the watch | 2.5 h |
| everybody else | 30 h (the first after 3) |

- **By the clock:** each person has an hour of their own in that range, by hash. This needs nobody to be simulated.
- **Face to face:** where it can be seen, those who know tell those who do not, in bubbles, and the listener knows at once.
- Telling Westwake tells nobody in Bracken.

## What knowing changes

- **Talk.** Whoever does not know is puzzled (`PUZZLED`). Whoever does (`AWARE`) knows what it is, and still says "WHAT?", because nobody can tell why it has come up to them.
- **Arrest.** The watch have a guard golem do the talking from the start, instead of trying a person first ([justice](justice.md#who-does-the-talking)).

Ask `knows(w, actor, fact)` for one person and `awareness(w, zone, fact, circle?)` for the share of a place.

## The record

The ledger also holds what the watch have on file: `record` (arrests, sentences served, fines, escapes) and `resisting`, the day until which they fight it on sight.

## Adding to it

- Something else to be known: a `FACTS` row, and something that tells it (the `tell` effect, or `tell()`).
- Another way of taking the golem for it: a use of `knows`.
- Another settlement: an `ACCOUNTS` row, which is what its guard golems say of the place.
