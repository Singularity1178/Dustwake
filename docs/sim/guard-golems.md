# Guard golems (v39)

> Index: [docs/index.md](../index.md). Tests: `tests/guardGolem.test.ts`.

Cheap, mass-produced golems that guard around the clock, on [common gem cores](../world/golem-cores.md). They are townsfolk actors of the archetype `guard_golem` (`construct: true`), so patrols, posts, reactions, reports, chases and searches are the watch's own code.

- **Where:** Westwake has four (one outside each gate, one round the low streets, one round the High Street and Old Quarter). Bracken, Dale and Marsh End have two each, walking opposite halves of the village. All rows are in `content/folk.ts: CENSUS`.
- **Hours:** all of them. A construct's plan does not come from the clock (`sim/folk.ts: planAt`): it is always its post or its round. No sleep, shifts, traits, shopping or small talk.
- **Against the watch:** slower (speed 13 / 19), more health (220-260 / 89-120), heavier blows (30 blunt, long wind-up; `content/combat.ts: fightOf`), keener senses (sight 264 px at 170 degrees / 192 at 150, hearing 1.6 / 1.2; `content/reactions.ts: guard_golem`).
- **Attacks:** on a clear approach a guard golem steps into an 18-damage punch. At close range it plants its feet for a slower 30-damage slam. Both deal blunt damage.
- **Art:** `golemGuardArt.ts` draws a tall slate body with blue shoulder plates, a crested helm and heavy gauntlets. The punch draws one arm back while the feet keep moving. For the slam, both fists pause overhead and land together.
- **Talk:** they can speak, and hear the golem, which people cannot ([the conversation](dialogue.md#talking-to-a-guard-golem)). They do the talking at an [arrest](justice.md#who-does-the-talking).
- **Weight:** nothing the golem has moves one, running or not ([bodies](bodies.md)).
- **Saves:** v39. An older save gains them on load (`world/save.ts`); a destroyed one stays destroyed.
