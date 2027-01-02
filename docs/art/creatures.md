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
- **Skeletons** (`skeletonArt.ts`): bare ivory bone with the dark of the ribcage's hollow between the ribs and two empty black sockets (no glow: nothing of theirs is emissive). They are built like the townsfolk: the same height, a skull as big as a head (nine by eight), shoulders, hands and hips on a townsperson's rows. A pose is first a body (how far the hips have sunk, how the back is pitched, where each foot and hand is), and each view (side, front, back) paints that body as seen from there; bone that crosses bone gets a darker edge so it reads. Standing is a slumped sway of eight frames; the walk is a fourteen-frame shamble geared a frame a pixel to the ground (one leg steps, the other is dragged); with a quarry in sight the arms grope out ahead; the attack is ten frames drawn over the legs (rear back, arms flung wide; lunge; hang; rise). See [skeletons.md](../sim/skeletons.md).
- **Slimes** (`slimeArt.ts`): plant slimes are translucent jelly with a sprig, rock slimes grey ooze with stone plates; both have an eight-frame wobble, squat, stretch and splash.

- **Horses, mules, oxen, cows and ewes** (`beastArt.ts`): a walk, a trot and a run of eight frames each, three views, and what they have on: saddle, harness or pack. **Nobody is drawn on them**: a rider is a person in a pose of their own (`ride`), set on top ([riding.md](../sim/riding.md)).
- **Wagons, carts, carriages and tents** (`rigArt.ts`): built by the same painter, with turning wheels, and a load that shows what it is.

**Their bodies** are the same painters lying down, with whatever has been taken off left out ([corpses.md](../sim/corpses.md#the-look)): `node scripts/bodyPreview.mjs`.

Look at changes with `node scripts/folkPreview.mjs` (townsfolk), `node scripts/goblinPreview.mjs` (goblins, their camps and a fight), `node scripts/skeletonPreview.mjs` (every frame of the skeletons, beside townsfolk for scale, and in the dungeon; `.preview/skeleton/*.png`), `node scripts/travelPreview.mjs` (beasts, wagons, riders and a camp) and in the game (`?debug`).

## The Treasury Guardian

The Guardian remembers Westwake as a village. Its armour belongs to the sanctum, not the blue watch on the Throne Road. The comb echoes the stone knights in the hall. The crimson, gilt and eye in the triangle come from the house banners and floor seal. The blow that took the right arm runs through that seal. The small ember behind the split is separate from the blue aether core the Guardian gives away.

`npcArt.ts` uses pixel maps like the maintainer's, with the halls' material ramps. Both boots stay planted. The torn leads move with the broken shoulder; the surviving hand braces, mends the maintainer's eye, cups the gift, then rests over the seal on "I held the door". Unlike the silent maintainer, the Guardian has a voice grille that lights with its speech.

`node scripts/preview.mjs guardian` shows wake, speech, repair, gift and farewell in `.preview/guardian.png`, first in plain colour and then in the dark. In play, `Ctrl+0` > `TELEPORT` > `TREASURY GUARDIAN` puts the maintainer in front of it. Tests: `node scripts/test.mjs guardianArt guardian zoom`.

## Portraits
Everyone who can be talked to has a portrait in the dialogue window (`portraitArt.ts`, 42 x 54 px), made from what they already are:

- **People** are sculpted head and shoulders with the same `Sculpt`, light and ramps as their sprite, from the same look (`FolkLook`: skin, hair, style, beard, build), outfit colours (`folkArt.ts: colours`) and hat (`hatKind`). A new garb gets a plain coat in its own colours until it has a case in `clothes`; a new hat needs one in `hatOn`.
- **The Treasury Guardian** (`paintGuardian`) and **the guard golems** (`paintGuardGolem`) are painted at the portrait's own pixel, never as their sprite enlarged: that puts pixels of two sizes in one picture. They keep their sprite's inks and its proportions (the numbers are its rows and columns, x 1.85 and x 2.3): the Guardian's oval helm is sunk between pauldrons as high as its visor, the golem's squared one between its square shoulders. Change either sprite's design (`npcArt.ts`, `golemGuardArt.ts`) and its portrait wants changing with it.
- Their light speaks for them. The Guardian's visor catches as it wakes and burns brighter, with its voice grille, on the beat of its words; dark or bowed, the helm hangs forward. A guard golem's slit flares as it speaks.
- **A face** (`Face`) is a mood (puzzled, stern, afraid: mostly brows and how open the eyes are), a mouth that follows the letters as they are typed, and a blink. Pictures are cached by everything that changes a pixel.
- Behind them (`ui/dialogueBox.ts: scene`) is where they are standing: the sky of the hour over roofs or trees, a lit room, or the dark of the halls.
