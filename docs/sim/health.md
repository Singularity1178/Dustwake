# Health, damage and death (v32, v34)

> Index: [docs/index.md](../index.md).

- **Data (`content/combat.ts`).** Damage types, the effectiveness grades, `ATTACKS` (damage and type) and `BODIES` (health range and affinities).
- **Health (`sim/combat.ts`).** `Actor.hp` is what is left; absent means full. Full health is the body's range, picked per actor by a hash of the world seed. Nothing restores it by itself; the golem's core mends it by spending energy, 1 a second for 1 health a second, while it is hurt ([energy.md](energy.md)). Health can therefore be fractional while mending. Nobody's health is shown but the golem's own, except on the card in [golem vision](vision.md#what-the-golem-knows-of-somebody), for somebody whose health the golem has found out.
- **Damage** is the attack's amount times the body's grade against its type. A type a body does not name is `normal`.

| Grade | `effective2x` | `effective` | `normal` | `resistant` | `resistant2x` | `immune` |
| --- | --- | --- | --- | --- | --- | --- |
| Multiplier | 4 | 2 | 1 | 0.5 | 0.25 | 0 |

| Attack | Damage | Type |
| --- | --- | --- |
| `golemPunch` (stone arm) | 8 | blunt |
| `golemIronPunch` | 12 | blunt |
| `golemSlam` (both arms) | 24 | blunt |
| `guardSpear` | 20 | piercing |
| `guardRunningThrust` | 32 | piercing |
| `golemGuardPunch` | 18 | blunt |
| `golemGuardFists` | 30 | blunt |
| `skeletonStrike` | 10 | blunt |
| `goblinClub` | 5 | blunt |
| `goblinGreatClub` (the boss) | 11 | blunt |
| `goblinStone` (a sling) | 3 | blunt |

| Body | Health | Stone punches to kill | Affinities |
| --- | --- | --- | --- |
| `citizen` (townsfolk, shopkeepers) | 25-40 | 4-5 | |
| `watch` | 89-120 | 12-15 | |
| `workerGolem` | 96 | 12 | piercing `resistant2x` |
| `labourGolem` | 80-96 | 10-12 | piercing `resistant2x` |
| `guardian` | 300 | never | blunt `immune`, piercing `resistant2x` |
| `slime` (plant and rock) | 16 | 2 | |
| `skeleton` | 24-40 | 2-3 | blunt `effective`, piercing `resistant` |
| `goblin` | 15-23 | 2-3 | |
| `goblinBoss` | 58-72 | 8-9 | |
| `maintainer` (the player) | 100 | | piercing `resistant2x`: 5 from a standing thrust, 8 from a running thrust |

- **Hit effect (`view/hitFx.ts`).** The golem, NPCs and slimes flash white then red and are knocked a pixel or two away from any blow that does damage. No amount is shown. An `immune` body shows nothing, and a killing blow flashes the body as it drops (`view/fallen.ts`); whatever leaves none only raises its dust.
- **Reach (`sim/strike.ts`).** A blow hurts every NPC out in the world within its radius and a body's half width (`PUNCH.body`) of the fists, with no wall between: 16 px for a punch, 32 for a slam. Slimes keep their own reach (`sim/slimes.ts`).
- **Death.** The actor is removed and [its body](corpses.md) is left with everything on it (slimes, skeletons and beasts leave none, and drop what they carried), and the flag `<id>.slain` is set. Whatever makes actors on load checks that flag (townsfolk are covered by their census flag). Witnesses take a killing as an `assault` ([reactions.md](reactions.md)).
- **On approach** (`sim/folk.ts: tickFight`): a guard can thrust on the run, and a guard golem can step into a single punch. They wait for a clear approach and start closer if the player is retreating. Both commit to a direction, so a sidestep can dodge the hit. Losing sight cancels the advance. A miss still costs the recovery and cooldown.
- **Up close** they prefer an open flank and use a standing thrust or a two-fist slam. They stop when the golem falls or leaves the area, or when they have lost sight of it, searched and given up ([reactions.md](reactions.md)).
- **The golem's death**: the host plays `view/golemDeath.ts`, then `screens/death.ts` asks for a save to load (or a new game). A fallen golem is never saved or autosaved.
- **Saves**: `hp` and the slain flags are saved. A fight is not: after a load the guards are back to their routine.
- **Not in it**: healing, other attackers, any lasting consequence in town.

## Testing

`tests/health.test.ts` (the fight), `tests/reactions.test.ts` (chases and moving attacks), `tests/guardGolem.test.ts` (punch and slam poses), `tests/npcHealth.test.ts` (health, types, death).
