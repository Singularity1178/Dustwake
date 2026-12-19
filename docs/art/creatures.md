# People and creatures, redrawn

> Follows [Trees and stumps, redrawn](trees-and-stumps.md). Index: [docs/index.md](../index.md).

Art only: townsfolk, shopkeepers, skeletons, slimes, deer and wolves. The golems (the player, the worker and hauler golems, the Treasury Guardian) are unchanged. Nothing here is simulated or saved, so there is no schema change and no migration.

## One painter (`art/sculpt.ts`)

A sprite is built from solid forms (`ball`, `limb`, `loft`) on a small pixel grid, then finished:

- **One light**, upper left (the rocks' `LIGHT`). Each form picks its tones from its own surface angle. Forms of one `group` join as one mass (the surface nearest the eye wins), and lone pixels of a tone are calmed into their neighbours.
- **Hue-shifted ramps** (`ramp`): shadows lean violet, lights lean warm.
- **Seams** where one mass stands in front of another, and the props' near-black **outline** round the whole.
- A sprite facing the other way is painted mirrored (`flip`) before it is lit, so the light never changes sides.

## Who is drawn how

- **Townsfolk** (`folkArt.ts`): about a golem's height, with faces, hair, jointed arms and legs, and a dress per garb. Walks are eight frames; the work swings in `SMOOTH` are four; standing and sitting breathe.
- **Shopkeepers** (`keeperArt.ts`): dressed for the trade (`KEEPER_ART`), face and build from the keeper's name, each with a habit at the counter.
- **Deer and wolves** (`wildlifeArt.ts`): legs follow a gait (`WALK`, `CREEP`, `BOUND`), eight frames each; side, front and back views; a pack leader is darker and a lead deer has antlers.
- **Skeletons** (`skeletonArt.ts`): bare ivory bone with a dark ribcage hollow and a faint cold glow in the sockets; side, front and back views, an eight-frame walk and an eight-frame swing drawn over it (they attack while walking).
- **Slimes** (`slimeArt.ts`): plant slimes are translucent jelly with a sprig, rock slimes grey ooze with stone plates; both have an eight-frame wobble, squat, stretch and splash.

Look at changes with `node scripts/folkPreview.mjs` and in the game (`?debug`).
