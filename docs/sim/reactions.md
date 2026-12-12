# NPC reactivity: sight, reactions, the watch

> Index: [docs/index.md](../index.md).

How NPCs notice what the golem does, and what each other are doing about it. Townsfolk (and so the watch) and shopkeepers use it; labour golems and the Treasury Guardian do not react yet.

## Pieces

- **Data (`content/reactions.ts`).** `REACTION_PROFILES`: how a kind of NPC sees, and for each stimulus a weighted list of outcomes, each a chain of steps (`stare`, `confront`, `warn`, `flee`, `report`, `attack`; an empty chain is taking no notice). Lines, `OWNED_ZONES` and every distance and time (`REACT`) are here too. A townsperson's archetype names its profile (`ArchetypeDef.reactions`).
- **Sight (`sim/senses.ts`).** A cone down the way the head points (`range`, `fov`) plus a small circle all round (`near`). Walls, building fronts, rock and thicket block it; trees and furniture do not.
- **Hearing (`sim/reactions.ts: hear`).** A circle all round, sized by the sound and the listener's ears. See below.
- **Looking around (`sim/awareness.ts`).** What NPCs notice of each other: a chase, a guard's shout, someone running. See below.
- **The system (`sim/reactions.ts`).** `witness` is told what the golem did (where a slam landed, what was harvested). Each onlooker gets the worst stimulus that reaches them, rolls an outcome and works through it.
- **Bodies (`sim/reactors.ts`).** A kind of actor joins by registering a `Reactor`: how it stops, turns, runs and goes back to its day. `sim/folk.ts` registers townsfolk.

## Stimuli

| Stimulus | When | Needs sight |
| --- | --- | --- |
| `struck` | within `REACT.struck` of where the fists land | no (it is felt; a wall still blocks it) |
| `assault` | someone else was struck | yes |
| `chase` | the golem is in view with a guard giving chase within `REACT.chase` of it | yes |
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
| a chasing guard's shouts | 256 px (16 tiles) |
| someone running in fright | 224 px (14 tiles) |
| spear against stone | 192 px (12 tiles) |

Ears: elder 0.7, labourer 0.9, villager 1, apprentice and adventurer 1.1, watch 1.2, woodsfolk 1.3.

What they do goes by the distance as a share of that reach:

- **Up to half (`REACT.close`):** turn, walk there, look about.
- **Further:** "WHAT WAS THAT?" If they hear it `REACT.persist` (3) times with no more than `REACT.noiseMemory` seconds between, those within `REACT.walk` (three quarters) go themselves and those beyond tell the watch, who goes to look. The watch always go themselves, as does anyone with no guard to tell.
- Finding the golem there, they ask it about the noise. That is not a warning and never turns the watch hostile.
- A sentry leaves a gate only for a close noise, and is not sent to one.
- Someone who has just watched the golem (within `REACT.shrug`) is not puzzled by what they hear. Anything seen outranks a noise.
- What the golem does, a chase and a fright make noises that count. Worker golems and townsfolk at work do not.

## Awareness of each other (`sim/awareness.ts`)

While a guard is giving chase or someone is running in fright, everyone alert looks about every `REACT.look` seconds and takes in the first of these:

| What they notice | The watch | Everyone else |
| --- | --- | --- |
| the golem in view, being chased | join in | their profile's `chase` row; within `danger` px they get out of the way regardless |
| a guard giving chase, golem not in view | follow | stop and look after them |
| someone running in fright | go to where they ran from | look back that way |
| shouts, spears or screams | run to it at once, and follow as it moves | as any noise (above) |

- A sentry joins only if the chase or the golem comes within `REACT.sentry`, and runs to a call only when it is close.
- A guard does not leave to investigate someone who is on the way to tell them.
- **Losing the golem.** A guard shaken off (see [health.md](health.md)) goes to where they last saw it and looks about. Finding it, they go straight back after it, with no warning.
- **Shouts.** A chasing guard shouts as it turns and then every `REACT.shout` seconds; guards within `REACT.chorus` of each other share one voice.
- **Keepers** (`sim/shops.ts`) take in the golem's own deeds in their shop: they look and have their say, and never leave the counter.
- None of this is saved.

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
