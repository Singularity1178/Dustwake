# Word of mouth (v48)

> Index: [docs/index.md](../index.md). Code: `sim/word.ts` (out of sight, and the roads), `sim/renown.ts` (`tickRenown`: in sight), `sim/reactions.ts` (the `brief` step), `sim/memory.ts` (`Warrant`), `content/reputation.ts` (`RENOWN`, `WORD`, `WANTED_LINES`). Tests: `tests/word.test.ts`.

A town never knows anything. People do, and only what they saw or were told. Two kinds of thing go round:

- **facts** ([reputation](reputation.md)): the golem cannot speak. Everybody can know them.
- **warrants**: what one of the watch wants the golem for: how bad, until when, in which settlement, and whether it resisted arrest. Kept in their `recall`. Good for 5, 24 or 72 hours of the clock by how bad it was (`REACT.wanted`).

## How somebody hears

1. **They are told on purpose.** A guard who has lost the golem gets their breath back, then walks to the nearest comrade who has not heard, and the next: 1, 2 or 3 of them by how bad it was (`REACT.brief`). They split up. One with a gate to go back to tells one.
2. **In passing.** The guard golems and the watch tell each other within `RENOWN.call` px, and people within `RENOWN.near`.
3. **In a chat** between neighbours.
4. **A report.** A guard told that somebody was hurt knows it from then on.

If everyone who knows is killed before they tell anybody, nobody knows.

## Out of sight

People are only stepped near the golem ([lod](lod.md)). For everyone else, every `WORD.step` hours, `whereabouts` puts them where the roster has them and whoever that brings together talks: a beat passes a gate, a sentry is relieved, two people share a tavern. A jump of the clock is gone through step by step. Guards already chasing, or on the way to a comrade, go on doing it for real wherever the golem is.

## Between settlements

`WORD.road.carts` a day go from each settlement to each other one. The carter knows what the last `chats` people he spoke to knew (of crimes, only from level 2), takes as long as the way is, and tells whoever keeps the gate. He is not seen on the road: **the travellers there ([travel.md](travel.md)) carry no news yet.** They are strangers in every town they stop in, and a crime against them is theirs to shout about and the watch's only if the watch is there. A settlement joins in by having an `ACCOUNTS` row and people in the `CENSUS`; the Empire's towns have neither yet, so there is nobody in them to tell.

## The end of it

A fine paid or a sentence begun clears the warrant with everybody, in every settlement, and on the road.

## In Westwake, by day

Trouble at the East Gate reaches the West Bar in about two minutes of play (two hours), the other company when it comes on, and the nearest village the same day at the earliest.
