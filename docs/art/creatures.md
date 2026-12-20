# People and creatures, redrawn

> Follows [Trees and stumps, redrawn](trees-and-stumps.md). Index: [docs/index.md](../index.md).

Art only: townsfolk, shopkeepers, skeletons, slimes, deer and wolves. The Treasury Guardian has a separate hand-pixelled pass below. Nothing here is simulated or saved, so there is no schema change and no migration.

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

## The Treasury Guardian

The Guardian remembers Westwake as a village. Its armour belongs to the sunken keep, not the blue watch on the Throne Road. The comb echoes the stone knights in the hall. The crimson, gilt and eye in the triangle come from the house banners and floor seal. The blow that took the right arm runs through that seal. The small ember behind the split is separate from the blue aether core the Guardian gives away.

`npcArt.ts` uses pixel maps like the maintainer's, with the halls' material ramps. Both boots stay planted. The torn leads move with the broken shoulder; the surviving hand braces, mends the maintainer's eye, cups the gift, then rests over the seal on "I held the door". Unlike the silent maintainer, the Guardian has a voice grille that lights with its speech.

`node scripts/preview.mjs guardian` shows wake, speech, repair, gift and farewell in `.preview/guardian.png`, first in plain colour and then in the dark. In play, `Ctrl+0` > `TELEPORT` > `TREASURY GUARDIAN` puts the maintainer in front of it. Tests: `node scripts/test.mjs guardianArt guardian zoom`.
