# NPC reactivity: sight, reactions, the watch

> Index: [docs/index.md](../index.md).

How NPCs notice what the golem does and what they do about it. Townsfolk (and so the watch) are the first to use it; shopkeepers, labour golems and the Treasury Guardian do not react yet.

## Pieces

- **Data (`content/reactions.ts`).** `REACTION_PROFILES`: how a kind of NPC sees, and for each stimulus a weighted list of outcomes, each a chain of steps (`stare`, `confront`, `warn`, `flee`, `report`, `attack`; an empty chain is taking no notice). Lines, `OWNED_ZONES` and every distance and time (`REACT`) are here too. A townsperson's archetype names its profile (`ArchetypeDef.reactions`).
- **Sight (`sim/senses.ts`).** A cone down the way the head points (`range`, `fov`) plus a small circle all round (`near`). Walls, building fronts, rock and thicket block it; trees and furniture do not.
- **Hearing (`sim/reactions.ts: hear`).** A circle all round, sized by the sound and the listener's ears. See below.
- **The system (`sim/reactions.ts`).** `witness` is told what the golem did (where a slam landed, what was harvested). Each onlooker gets the worst stimulus that reaches them, rolls an outcome and works through it.
- **Bodies (`sim/reactors.ts`).** A kind of actor joins by registering a `Reactor`: how it stops, turns, runs and goes back to its day. `sim/folk.ts` registers townsfolk.

## Stimuli

| Stimulus | When | Needs sight |
| --- | --- | --- |
| `struck` | within `REACT.struck` of where the fists land | no (it is felt; a wall still blocks it) |
| `assault` | someone else was struck | yes |
| `harvest` | a tree or rock in an owned zone (Westwake) took a blow | yes |
| `disturbance` | a slam with somebody within `REACT.crowd` of it | yes |
| `slam` | a slam with nobody that close | yes |
| `noise` | a slam or harvesting by someone who cannot see the golem | no (it is heard) |

A profile without a row for `assault` or `disturbance` answers with the next one down (`STIMULI.fallback`).

## Hearing

Each sound carries a distance (`SOUNDS`; a tile is about a metre), scaled by the profile's `hearing` and cut to `REACT.muffle` when a wall or house is between.

| Sound | Carries to ordinary ears |
| --- | --- |
| fists on bare ground | 192 px (12 tiles) |
| chopping wood, splitting rock | 256 px (16 tiles) |
| breaking masonry or fallen stone | 288 px (18 tiles) |
| someone hit | 288 px (18 tiles) |

Ears: elder 0.7, labourer 0.9, villager 1, apprentice and adventurer 1.1, watch 1.2, woodsfolk 1.3.

What they do goes by the distance as a share of that reach:

- **Up to half (`REACT.close`):** turn, walk there, look about.
- **Further:** "WHAT WAS THAT?" If they hear it `REACT.persist` (3) times with no more than `REACT.noiseMemory` seconds between, those within `REACT.walk` (three quarters) go themselves and those beyond tell the watch, who goes to look. The watch always go themselves, as does anyone with no guard to tell.
- Finding the golem there, they ask it about the noise. That is not a warning and never turns the watch hostile.
- A sentry leaves a gate only for a close noise, and is not sent to one.
- Someone who has just watched the golem (within `REACT.shrug`) is not puzzled by what they hear. Anything seen outranks a noise.
- Only what the golem does makes a noise that counts. Worker golems and townsfolk at work do not.

## Rules

- A reaction under way gives way only to something worse. Afterwards, nothing as mild stirs them for `REACT.shrug` seconds.
- **Warnings.** `warn` is remembered for `REACT.warnMemory` seconds. Anything that would earn another warning in that time is `attack` instead (a blow in the first `REACT.warnGrace` seconds is let off).
- **Reporting.** The reporter runs to the nearest guard of their own town who is out, awake and not already after the golem. The guard turns hostile and comes. A guard who saw the same thing and has already warned the golem holds to the warning. With nobody to find (the woods, indoors) the step is dropped.
- **Passing it on.** A hostile guard still on the way to the golem tells guards within `REACT.hearing`; each gets one chance (`REACT.spread`) per chase.
- A guard who was told keeps coming for `GUARD_FIGHT.pursuit` seconds until within the leash; after that the fight is as in [health.md](health.md).
- Reactions end if the golem falls or leaves the area. None of it survives a load.

## Adding to it

- A kind that reacts differently: a `REACTION_PROFILES` row, named from the archetype.
- Another sort of NPC: `registerReactor(kind, ...)`.
- Something new to react to: a `Stimulus`, its `STIMULI` row, and a call from where it happens.

## Testing

`tests/reactions.test.ts`. In play, the debug menu's WORLD tab has **NPC SIGHT**: each NPC's view is outlined in yellow, red while they can see the golem.
