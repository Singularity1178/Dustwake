# Goblins (v51)

> Index: [docs/index.md](../index.md). Code: `content/goblins.ts`, `sim/goblins.ts`, `sim/tribes.ts`, `goblinArt.ts`; their camps are [wild sites](../world/wild-sites.md). Tests: `tests/goblins.test.ts`, `tests/goblinCamps.test.ts`. Preview: `node scripts/goblinPreview.mjs`.

Goblins live in the empire's country and are no part of it. They are **NPCs, not creatures** ([the rule](npcs-and-creatures.md)): each has a name, a look, a bed and a day of their own. They are hostile *for now*. Later a tribe can be won over and its people recruited; that is not built, but nothing has to be undone to build it.

## A people, on the folk system
A goblin is an actor of `kind: "folk"` with a `person` and a `life`, made once from census rows ([folk.md](folk.md)). What makes them another people:

| | Where |
| --- | --- |
| `people: "goblin"` on an archetype, a trait or an exchange | People only draw traits from their own, and only talk to their own |
| `PEOPLES` (`content/folk.ts`) | The body each people has (`ACTORS.goblin`: half a person's size) |
| `CensusRow.tribe`, `Person.tribe` | Whose they are |
| `GOBLIN_ROUTINES` | They sleep through the day and are about by night, but for a lookout or two at each hour |

There are four sorts: **raiders** (clubs), **slingers** (stones, from a way off), **gatherers** (who will not fight) and one **boss** to a camp.

## Stance: the one question
`stanceOf(w, a)` in `sim/tribes.ts` says how somebody of a tribe stands towards the golem. Everything asks it, and nothing else decides. It is the tribe's own (`TRIBES`) unless the flag `tribe.<id>.peace` is set. Nothing in the game sets that flag yet: it is where making peace goes. With it, the camp goes on with its day, the golem can walk in and walk up to them, and another tribe is not concerned. (Still to do then: a goblin's portrait for the dialogue window, and something for them to say.)

`isTribal(a)` keeps them out of what is the empire's: the watch does not come for goblins, killing one is no crime, and no settlement hears of it.

## A raid
A hostile goblin that sees, hears or is told of the golem gets a `raid` (`Life.raid`, saved). Its routine waits until that is over.

| Phase | |
| --- | --- |
| `wake` | Roused by a yell or a noise. A sleeper takes 0.8 to 2.6 s to be up |
| `chase` | After the golem |
| `search`, `look`, `home` | Lost it, or only heard something; looks about; goes back |
| `scared`, `lie` | Gatherers: away, then flat on the ground until it is quiet |
| `rout` | They have had enough. They run, and do not come back |

- **The yell.** The first to see the golem shouts, and everyone within `GOBLIN.yell` comes. A camp is met one at a time only by whoever is not noticed.
- **Turns.** Only `press` of them (2, or 4 in a big camp) crowd in with clubs at once; the rest circle. This is what makes a camp a fight and not a wall of damage.
- **Warning.** An arm goes up before every blow (`windup`, 0.4 s or more). Stepping out of `reach` in that time is a miss. A stone flies to where the golem *was*: one that keeps moving is not hit.
- **A punch knocks them out of a blow**, except the boss once it has begun one.
- **Going quietly.** By day most are asleep and the sun is in their eyes. Bones on a string (`goblin_rattle`) are strung across the way in, with gaps.
- **The leash.** Past `GOBLIN.leash` from their ground they shout after it and go home.
- **The end.** With a third of the fighters left, or half once the boss is down, the rest rout.

Those who die leave a body with rags, a club or a sling, and a few coppers on it ([corpses.md](corpses.md)). `<id>.slain` and `<id>.fled` say who is gone; a camp with everyone in one or the other is **cleared** (`campCleared`), said once (`campCleared` event), and never filled again. Its tents may be left standing or broken up for wood.

## Balance
Measured with a scripted golem, at `GOBLIN_FIGHTS` and the `goblin*` rows of `ATTACKS` and `BODIES`:

| | Small camp (8) | Big camp (16) |
| --- | --- | --- |
| Both arms, only punching | Wins, with half to two thirds of its health | Usually wins, a third to three quarters left; sometimes dies |
| Both arms, slamming and stepping back | Wins, nearly whole | Wins, over half left |
| One arm, only punching | Usually dies | Dies |
| One arm, stepping back | Wins | Wins, slowly |

## Adding
- **A camp**: a row in `WILD_SITES` ([wild sites](../world/wild-sites.md)) and a job for it ([guild.md](guild.md)).
- **A tribe**: a row in `TRIBES`.
- **A sort of goblin**: an archetype, a `GOBLIN_FIGHTS` row, a purse, a wardrobe, and its look in `goblinArt.ts`.
