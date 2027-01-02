# The tutorial

> Index: [docs/index.md](../index.md). Code: `ui/tutorial.ts` (the tips and when they show), `ui/tipBox.ts` (drawing), `screens/tutorialPrompt.ts` (the question). Tests: `tests/tutorialTips.test.ts`.

**It only watches.** No tip pauses the game, takes input or gates anything. A tip comes up when the player meets the thing it is about, and someone who already does it is not told.

## The question
Every new game (the main menu, and each "Wake again") opens on `tutorialPrompt`: **With tips** or **No tips**, before the opening cutscene. Esc goes back to the [main menu](main-menu.md). Yes sets the world flag `tutorial.on`. A world without it (skipped, older saves, debug worlds) has no tips.

## The tips
`TIPS` is the content, **most urgent first**: of the tips whose `when` holds, the first in the list shows. A row has:

- `where`: `play` (top centre, under the bars), `gear` or `core` (those tabs of the pack, under the grid).
- `text`: `{interact}`, `{pack}` and so on are drawn as the key the player has set, `{move}` as all four, `[LMB]` as a fixed key. `{magic}` is the absorbable item being carried.
- `when` and `done`: read off the world each frame, or off events (`Tutorial.note`). `done` counts even if the tip never showed.
- `max`: seconds on screen before an ignored tip is let go. `min`: seconds it stays up so it can be read (`TIP_MIN` by default), unless a more urgent tip needs the place.

A tip that is finished with sets `tutorial.tip.<id>`, so a save resumes the tutorial where it was.

The usual order: move, interact at the first arrow, `F` to clean (once, after a short walk), the pack, the inventory; then as they are met, attacking, gel and bones, absorbing in the Core tab, energy, sprinting, the cracked wall, the iron arm, the locked door, the key; at the circle, the circle itself, its gap, the core, the way out.

**No tip says that the circle needs mana.** The tip there only says to press `E` on it. The golem's own thoughts say what it is short of ([the circle](../sim/mana.md#what-the-golem-thinks)).

**It ends** when the golem leaves through the rune (`tutorial.done`). The host says so once, and every `tutorial.on` / `tutorial.tip.*` flag is cleared.

## Bones
The text already says that skeletons leave bones. They do not yet. Once an item with a `mana` value drops from them, the absorbing tips name it by themselves: they read the item's row.
