# NPC reactivity: sight, reactions, the watch

> Index: [docs/index.md](../index.md).

How NPCs notice what the golem does, and what each other are doing about it. Townsfolk (and so the watch) and shopkeepers use it; labour golems and the Treasury Guardian do not react yet.

## Pieces

- **Data (`content/reactions.ts`).** `REACTION_PROFILES`: how a kind of NPC sees, and for each stimulus a weighted list of outcomes, each a chain of steps (`stare`, `confront`, `warn`, `flee`, `report`, `attack`; an empty chain is taking no notice). Lines, `OWNED_ZONES` and every distance and time (`REACT`) are here too. A townsperson's archetype names its profile (`ArchetypeDef.reactions`).
- **Sight (`sim/senses.ts`).** A cone down the way the head points (`range`, `fov`) plus a small circle all round (`near`). Walls, building fronts, rock and thicket block it; trees and furniture do not.
- **Hearing (`sim/reactions.ts: hear`).** A circle all round, sized by the sound and the listener's ears. See below.
- **Looking around (`sim/awareness.ts`).** What NPCs notice of each other: a chase, a guard's shout, someone running. See below.
- **Giving chase (`sim/pursuit.ts`).** What a hostile guard knows of where the golem is, and how they hunt for it. See below.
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
- **Shouts.** A chasing guard shouts as it turns and then every `REACT.shout` seconds; guards within `REACT.chorus` of each other share one voice.
- **One voice.** Once somebody has said a thing (losing it, spotting it, giving chase, and the other lines in `CHORUS`), others within `REACT.chorus` px leave it unsaid for `REACT.hush` seconds; a strung-out line of people counts as one group. Only the last to leave a search says it is given up. A guard who is only searching tells no one passing to join.
- **Keepers** (`sim/shops.ts`) take in the golem's own deeds in their shop: they look and have their say, and never leave the counter.
- None of this is saved.

## Giving chase (`sim/pursuit.ts`, `content/combat.ts: PURSUIT`)

A hostile guard reads the golem's position only while they can see it. Otherwise they work from a **lead**: where they last saw it, where a comrade's shout puts it, or the spot somebody reported.

- **In view.** The watch sprints at 68 px/s and guard golems close at 24 px/s. Both can [attack on the move](health.md). While they have hold of the player their eyes follow it anywhere in sight range with nothing solid between. Losing sight immediately drops them to walking pace (19 and 13 px/s) for leads and searches. After `grip` seconds out of sight, they must catch it in their view cone again.
- **Calling out.** Whoever has it in view keeps comrades within a shout who cannot see it up to date.
- **Go** to the lead. **Follow** on the way it was heading when last seen (turned aside if something is in the way; a party splits left and right). **Search** round about, looking each way at every spot. Then they give it up and go back to their day.
- **Searching as one** (`sim/search.ts`). Guards whose leads are within `share` px search as a team. It lays `spotsEach` spots per guard (at least `spotsMin`, at most `spotsMax`), `spacing` apart in rings round a point a little ahead of the golem's way, so more guards cover more ground. The spots are cut into wedges round that point, one to each guard, whoever is best placed for it; they are shared out again when the team changes or someone finishes early. Spots that are a long walk round are left out. A guard arriving where a team is already at work takes a share at once, only one runs on after the golem, and comrades who came on a call and are standing about join in.
- Found at any point, the chase is on again, with no warning.
- **How bad it was** (`sim/memory.ts: gravityOf`): 1 a trespass on what is the town's, or a warning ignored; 2 somebody hurt; 3 somebody dead. It sets how long they search (`patience`: 38, 55, 80 s), how far past their own town they follow (`leash`: 420, 560, 960 px) and how often a search that has looked everywhere widens (`waves`: 0, 1, 2). It goes with every word passed on, rises if the golem hurts or kills somebody mid-chase, and is remembered while it is wanted.
- **Severity** (`RESPONSE`, `REACT.grave`): a report of the golem hitting someone sends three, a chase two, a death four, anything else one. Extra guards are those nearest the one told, within `REACT.muster`, and never a sentry off a gate. Guards already making for the spot count towards the number.
- **Noise reports** are not a chase: the guard told goes to the spot, checks `REACT.sweeps` places near it and goes back.
- A golem that leaves the area ends it. Nothing is remembered afterwards beyond the warning below.

## Rules

- A reaction under way gives way only to something worse. Afterwards, nothing as mild stirs them for `REACT.shrug` seconds.
- **Warnings.** `warn` is remembered for `REACT.warnMemory` seconds. Anything that would earn another warning in that time is `attack` instead (a blow in the first `REACT.warnGrace` seconds is let off).
- **Reporting.** The reporter runs to the nearest guard of their own town who is out, awake and not already after the golem. The guard turns hostile and makes for the spot the golem was at when the reporter saw it, not for the golem. A guard who saw the same thing and has already warned the golem holds to the warning. With nobody to find (the woods, indoors) the step is dropped.
- **Passing it on.** A hostile guard still on the way to the golem tells guards within `REACT.hearing` what they know; each gets one chance (`REACT.spread`) per chase.
- Townsfolk watch, and run from, where they last saw the golem themselves.
- Reactions end if the golem falls or leaves the area. None of it survives a load.

## Adding to it

- A kind that reacts differently: a `REACTION_PROFILES` row, named from the archetype.
- Another sort of NPC: `registerReactor(kind, ...)`.
- Something new to react to: a `Stimulus`, its `STIMULI` row, and a call from where it happens.

## Testing

`tests/reactions.test.ts`. In play, the debug menu's WORLD tab has **NPC SIGHT**: each NPC's view is outlined in yellow, red while they can see the golem.
