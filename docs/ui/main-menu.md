# The main menu and the loading screen

> Index: [docs/index.md](../index.md).

## The main menu
`screens/mainMenu.ts` (screen id `title`): **Continue**, **New game**, **Load game**, **Settings**, in a column of dark rock beside the halls. Keys, pad and mouse all work; `L` is Continue. Hovering picks a row only when the pointer moves, so a still pointer never fights the keys. With no saves, Continue and Load game are dim and skipped.

- **Continue** opens the newest save of any slot (`Game.openSave`).
- **New game** asks about the tutorial in the same column ([tutorial](tutorial.md)), then the opening plays.
- **Load game** and **Settings** are the system menu's own pages (`screens/system.ts`) opened over the menu: Load game shows only Saves (nothing to save here, so no "Save here"), Settings shows Settings and Controls. `fromMenu` tells the two uses apart: there is no `play` screen on the stack. `Game.menuOverPlay` asks the same, so no world runs behind it.

## The picture behind it
`screens/menuScene.ts` draws the country and, cut open beneath it, the halls. They are **one row of rooms, because the place is one floor** ([the sanctum's rules](../world/sanctum.md#rules)): the mana reserve, the circle, the forge, and the stair up to the gate court with the stores under it. A line runs along the floor from the reserve towards the circle, and mushrooms glow where it has parted. The rooms are a selection, not a map. It is a picture, not the sim: no world is built for it. What it shows comes from the newest save through `screens/menuStory.ts: readStory`, which reads a few facts off the stored text (the hour, whether the golem was above ground, how many powered workers there are, the circle, the arm, the eye).

| In the save | In the picture |
| --- | --- |
| The hour | The sky; people and sheep on the road by day, the watch with a lantern by night |
| Workers with a core | Golems at work in the halls |
| The translocation circle, the arm, the eye | Lit, fitted, mended |
| The golem above ground | It stands by the stair up there |

Picking **New game** puts it all out (`MenuScene.awake` eases to 0): rubble back, lamps dead, the reserve down to a glimmer, the golem slumped in a shaft of moonlight. That is also what a player with no saves sees. The golem looks toward the pointer, and people on the road stop and wave at it.

A new fact for the picture is a field on `MenuStory`, read in `readStory`, drawn in `MenuScene`. `SaveStore.revision` goes up whenever stored saves change, and the menu reads them again then.

## The loading screen
`screens/loading.ts`: a rune circle carved round as the work gets done. It runs `LoadStep`s for about 20 ms a frame, and starts only once it has been drawn, so the player never waits on the previous picture. A step that can be cut up is a generator that yields how far along it is (`stepOf`).

- **Start-up** (`Game.boot`, called by `App.tsx`): the overworld's ground (`overworldSteps`, by far the most of it, made once a session and kept), a first world frame, the menu's art, then up to 4 s for the browser's save store. Before this the ground was made the first time it was needed, which froze the game for well over a second.
- **Opening a save** from the menu (`Game.openSave`). One that will not open comes back to the menu, which says so.
- Before any of the script has run, `index.html` shows its own still-turning circle (`#boot`), removed after the first frame. The build is one file, so there is nothing smaller to load first.

## Back to the main menu
The Esc menu's Game tab has **Main menu**: *Save and leave* (an autosave, which Continue then goes on with), *Leave*, or *Cancel*. If the save fails the game is not left. The death prompt has it too, without the save. Both are `Game.quitToMenu`, which puts a fresh world behind the menu.

Tests: `tests/mainMenu.test.ts`.
