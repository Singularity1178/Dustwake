# The rune network

> Index: [docs/index.md](../index.md).

**What the halls' circle needs.** Three things, in any order (`sim/ritual.ts: checkRune`, every tick):

1. the Guardian's **aether core** in its middle;
2. the **gap** in its carvings cut, with the rune chisel;
3. all the **mana** it draws, for as long as it is lit. That comes from the collectors, once enough of them and of the lines between are repaired ([the mana works](mana.md#the-circle)).

It goes out when its mana falls short, and lights again by itself when it is back. How it glows on the way there is in [the glow](mana.md#the-glow), and what the golem thinks at it in [what the golem thinks](mana.md#what-the-golem-thinks). (Until v58 it took four rune glyphs, set on pedestals round it. They are gone from the game.)

## Rune network
(The teleportation runes. Not the equippable runes of the gear slots above.)
`content/runes.ts` declares `RUNE_NODES` (a rune prop with a stable id in some area, its `rune.<id>.active` flag, and an arrival offset/facing) and `RUNE_LINKS` (declared once, bidirectional unless `oneWay`; `awakens` lets arriving at `b` from `a` wake a dormant `b`, and never the reverse). Interacting with an active rune runs a `channel` task whose `travel` effect resolves the link, places the actor at the destination prop + offset (nudged to the nearest free spot, deterministically), and calls `enterArea()`. The end of the tutorial uses the same path: standing on the charged circle starts the long first `channel` (one-shot, guarded by `tutorial.done`), whose `lead` (`content/tasks.ts: CORE_SLOT`) comes before any passage: `sim/ritual.ts: stepCoreSlot` stands the golem clear of the middle, the aether core goes into the socket there (`RitualState.seated`, drawn by `view/coreSocket.ts`; it never floats again) and the golem walks onto it. Both circles are arrived on in the middle. Arriving wakes the surface rune (which the cutscene shows the golem writing: nothing is drawn there before). The dungeon circle is a `runesite` prop (`rune.dungeon`); its flag follows the ritual's active state. A rune is used only while it is `linked`: lit, with a far end that answers (`sim/runes.ts: runeState`; see "Routes, the severed rune and the pack (v17)").

## The passage (motes)
A rune trip is two tasks: the `channel` with the `travel` effect (leaving), then a `materialise` task (`MATERIALISE_DUR`) targeting the rune that gives the body back. The view stores nothing: it derives the picture from their progress, so it holds under pause, game speed and save / load and works for any actor. `view/runeTransit.ts` is the pure particle maths (which pixel leaves when, where it is, how charged the circle is), `view/runeBodies.ts` captures a body's pixels once per task, and `view/worldRenderer.ts` draws them in depth order. `RUNE_PASSAGE` and `reformFrom` (`content/tasks.ts`) hold the timings the sim and the view share.

- Called off once the body has begun to come apart, or refused at the last moment, it is rebuilt at the rune it stood on, from as much of it as was still standing.
- `materialise` does not block a new order: the order waits for the body.
- The golem's first crossing has no `materialise`: the cutscene builds it.
