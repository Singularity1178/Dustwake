# Golem vision and analysis

> Index: [docs/index.md](../index.md). Code: `content/vision.ts` (the marks), `content/knowledge.ts` (what can be known of somebody), `sim/analysis.ts` (the mode, what is marked, reading plans), `sim/regard.ts`, `sim/knowledge.ts`, `sim/structure.ts` (walls), `view/vision.ts` (the overlay), `view/sightShape.ts` (the ground it covers), `view/visionCard.ts` (what the card says), `view/hudHi.ts` (the pointer, and drawing the card). Tests: `tests/golemVision.test.ts`, `tests/vision.test.ts`. Look at it: `node scripts/visionPreview.mjs`.

## The rules
- **It is an analysis, not a filter.** The world under it stays there to be looked at: little colour drained, a light dimming, thin outlines. If something is harder to make out with it on than off, the effect is too strong.
- **It is given by the Treasury Guardian**, who mends the golem's eye (`golem.eye`). Until then Z does nothing but say so (`scanRefused`, "OPTICS DAMAGED. ANALYSIS OFFLINE."). Zooming has nothing to do with it: the view zooms from the start.
- **It shows the golem's line of sight, as it is.** What is clear on the ground is what the golem can see: the room, a wedge through the doorway, up to the walls. Never a plain circle where something is in the way.
- **Pointing at something says what it is, and only what applies.** A collector is not said to store nothing, nor a bench to be unbroken.
- **Of a person it says only what the golem knows.** A stranger is `???` and nothing else.
- **What a thing is can be told at a glance, and mixtures too.** A bench is something to work at *and* something to read, and shows both. No mark is told by its colour alone: each has a shape.
- **Walls are never marked**, there being so many. They still answer to the pointer, with a name and their health.
- **Outside golem vision the world says nothing to the pointer.** There are no hover names. The selection, the right-click menu and its Inspect panel are another matter, and work as ever.

## The marks
`visionTargets` is the read-only projection of the world: what there is to mark, each with its `traits` or its `regard`. Colours are `VISION_MARKS`, which the colour-blind palettes change.

| Trait of a thing | Badge | What gives it (`propTraits`) |
| --- | --- | --- |
| `relic` | star, gold | It matters to the story, or a relic rests on it (`RELIC_TAGS`) |
| `menu` | window, cyan | E opens a screen: a station, storage, or a rule in `RULES` whose effect is one of `MENU_OPS` |
| `plan` | pulsing diamond and marching dashes; a tick and a still, dim outline once read, violet | It teaches a plan (`buildRows`). `analysis` is `pending` until every plan of it is read |
| `lore` | speech bubble, cream | E gets a remark out of it, and does nothing else |
| `use` | none, a faint grey outline | Something else E does: pick up, open, dig |

With several, the outline is split between their colours and the badges stand side by side. `use` is left out next to any other.

| Somebody (`regardOf`) | Badge and ring | Who |
| --- | --- | --- |
| `friendly` | heart, unbroken ring that ripples, green | The golem's own (`ALLIES` in `content/npcs.ts`): the Guardian, awake or not, and a worker golem **once it is woken** |
| `neutral` | circle, dotted ring, white | Everybody else, a dormant worker golem too |
| `hostile` | crossed blades, spiked ring, red | A tribe that has not made its peace, and anybody fighting the golem just now |

It is asked each time, of something that can change ([NPCs and creatures](npcs-and-creatures.md)). **A creature** has an outline and no ring or badge, because it is nobody: tan, or red if it attacks on sight. A woken worker has the `menu` badge as well, for its own screen.

To add a trait: a row in `TRAITS` and `VISION_MARKS`, a line in `propTraits`, a glyph in `view/vision.ts`, and a colour in every palette (`ui/settings.ts`). To make somebody an ally: a row in `ALLIES`.

## The card
Shown for what is under the pointer, if that is in sight. `view/visionCard.ts` builds it, from nothing but the world:
- **A beast or a wagon on the road** ([travel.md](travel.md)): what it is, and "Carries" with its load. A horse is marked as any creature is; a wagon is a thing, and has no mark.
- **A thing**: its name; "Not analyzed" or "Analyzed" if there is a plan to read; health if it can be damaged; "Broken" if it is; and "Creates", "Uses" or "Stores mana", whichever it does (`manaRole`, [the mana works](mana.md)).
- **A wall** (`structureAt`): its name and its health. A built wall has hit points of its own. Any other wall, and rock, is so many blows of work to get through, and a blow of the bare fist counts as 8 (`HP_PER_BLOW`), so that the two can be compared. One that nothing breaks says so. Trees and rocks are counted the same way.
- **Somebody**: what is known, in the order of `FACTS`.
- **A body**: whose it is, if the golem knew them, and that they are dead.

Names come from `PropKindDef.title`, then `content/propNames.ts`, then the prop's id. Give a new kind a name in one of them if its id does not read well.

## What the golem knows of somebody
`FACTS`: name, race, health, mana, opinion of the golem. Each is a flag of theirs (`<actor id>.known.<fact>`), so it is saved, and holds for that one person. The first thing they say to the golem gives their name (`spokenTo`); waking a worker golem gives everything about it. Creatures have their names shown from the start, and so does a labour golem, which nobody ever named.

**This is made to be added to.** Nothing in the game gives away a townsman's race or health yet, and nobody but golems has mana, or an opinion that can be told. When something does, call `learnFact(w, id, "health")`: the card shows it from then on. When people have mana or opinions, write how they are read in `READ` (`sim/knowledge.ts`); until then knowing of them shows nothing.

## Analysis
`PlayerInput.toggleScan` toggles `Actor.mode`; the host forwards Z, and **the sim** chooses a scan task before the ordinary prop interaction. Buildable furniture is a scan-only target: it is not a normal interactable, so E on it does nothing unless golem vision is on, and it can still be targeted when it holds no item: `scanTargets` ignores `taken`, which on a buildable only means the item resting on it was picked up. Analysis revalidates the prop, reach and sight, emits an event and a short line, and grants `analysis.<key>` for every plan the prop's kind teaches (`buildRows`: recipes whose `prop` is that kind, or that name it in `learnFrom`). Taking a buildable apart reads its plans too (`learnPlans`, for actors that can scan), so no plan is lost with the last example of its kind. `Recipe.analysis` is optional: omit it for a plan that cannot be discovered in an area. Catalog status, the build effect and the menu's reason all read one gate, `planLock` (`knowledge` or `analysis`). For an analysis lock the reason names what to scan and that vision is Z ("SCAN A TABLE IN VISION (Z)", at most 36 characters); missing knowledge still reads "UNKNOWN RECIPE - NOT YET LEARNED".

## How it is drawn
`view/vision.ts: VisionView`. The host only calls `update` (in `updateWorldFx`, after the golem's light is traced), `draw` (after lighting compose) and `drawHud`, and maps the returned `VisionCue`s (`on`, `off`, `ping`, `lock`) to sound and particles. Nothing in it blocks input: the sim's mode flips instantly and the overlay catches up.
- **Which things are in sight** goes by the golem's light: within its radius (`Light.rad`, so a rune of glow widens it) *and* in a clear line (`lightReaches`). Wall-mounted props also count the floor tile in front of their wall.
- **The ground in sight** (`SightShape`) is 1024 rays from the same place, as far. A ray that meets a wall goes on through that wall's thickness, and over its top where that stands over open ground, so a wall is clear right up to its far edge and the mass of stone behind it is not. It is cast again only when the golem moves, its reach changes or the layout does (`layoutRevision`), and painted again only then or while the front is running.
- **Its edge** is a thin line where something stops the sight, and a dithered fade with a broken, turning line where the sight gives out of itself. A faint mark at every tile's corner lies over what is in sight.
- **Switching.** On: a front runs out through the rooms in 0.3 s, and each thing pings in (a flash, and a tick pitched by its mark) as it is reached. Off: it all squashes to a line and the front pulls back into the eye in about 0.16 s. While it holds, a faint pulse passes every few seconds.
- **Outlines** are traced from the sprite's own pixels, and cached per (sprite composite, look). NPCs are procedural, so they are traced again each frame through `drawActor`. Rune circles use their carved line art. They fade toward the edge of sight; one standing in front of the golem fades so the golem stays readable, and the golem has a faint outline of its own.
- **A reading that completes** flips the thing from pending to done on the frame the effect does (`lock`): a flash, an outline echo, motes and a chime. A scan in progress draws a beam reading the target top to bottom up to the task's fire point, with a dotted stream back to the eye. The top right counts the kinds of thing in sight still to read, and read.

It costs about 1.4 ms of a frame at 2x (measured in a browser, 2027-01-02).

`view/actors.ts` picks the painter of a body by its ActorDef's art key: `NPC_ART` (guardian-shaped poses), `BODY_ART` (`workerArt.ts`: bodies whose pose carries power, activity, walking and task motion), or the golem.

## Discovery fog
Settings > Game > **Underground discovery fog** (`discoveryFog`, on by default). Under the ground only, in the halls and on [every level below them](../world/levels.md) (`view/discoveryFog.ts: fogArea`), the layout is hidden until it is explored: a room cannot be made out until the golem has had a line of sight into it. Seen places are drawn as usual from then on, with whatever is happening on them.

What the dark must look like:
- **It means "you cannot see this", not weather.** A smooth blur into pure black, as smooth as the lighting on Epic. No haze, colour, texture or drift.
- **It never covers what is seen.** A seen room is clear right up to and including its walls.
- **The rock stays.** The packed stone behind the walls, and fallen stone in a blocked passage, show round a seen place and sink into the dark over about five tiles.
- **It gives nothing away.** Rock between a seen room and an unseen one goes dark by about half way across, so the unseen room makes no outline.
- **Discoveries ease in**, from the golem outward, over roughly a second. What is already known when the halls are entered is there at once.
- **No mixels.** The fade is worked out for every world pixel, and dithered lightly with the light bands' own pattern.

`Sight` works out how well each 4 px cell is seen, only round what has changed, and `paint` reads between the cells for each pixel. The halls are worked out whole. The deep is as wide as the world, so there it is a window round the view (`Pane`): near its edge the next one is made ready a step a frame, and takes over with whatever was still easing in.

A tile is seen when it is on screen, or within five tiles of its edge (`SIGHT_PAST`, so what scrolls into view has already come out of the dark), and there is a clear line to it from the golem (`sim/explore.ts`). The screen is the limit, not the golem's light, so zooming out can show more. Walls, shut doors, cracked walls and fallen stone stop the line; pillars do not. A wall is seen along with the open tile it borders.

The record (`world/explored.ts`, saved since v56) is kept whether or not the fog is on. The pointer and speech bubbles ignore what the fog hides. This is separate from `world/discovery.ts`, which says which places an order may name.
