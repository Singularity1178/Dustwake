# Health, damage and death (v32, v34)

> Index: [docs/index.md](../index.md).

- **Data (`content/combat.ts`).** Damage types, the effectiveness grades, `ATTACKS` (damage and type) and `BODIES` (health range and affinities).
- **Health (`sim/combat.ts`).** `Actor.hp` is what is left; absent means full. Full health is the body's range, picked per actor by a hash of the world seed. Nothing restores it by itself; the golem's core mends it by spending energy, 1 a second for 1 health a second, while it is hurt ([energy.md](energy.md)). Health can therefore be fractional while mending. NPC health is never shown.
- **Damage** is the attack's amount times the body's grade against its type. A type a body does not name is `normal`.

| Grade | `effective2x` | `effective` | `normal` | `resistant` | `resistant2x` | `immune` |
| --- | --- | --- | --- | --- | --- | --- |
| Multiplier | 4 | 2 | 1 | 0.5 | 0.25 | 0 |

| Attack | Damage | Type |
| --- | --- | --- |
| `golemSlam` | 8 | blunt |
| `guardSpear` | 20 | piercing |

| Body | Health | Slams to kill | Affinities |
| --- | --- | --- | --- |
| `citizen` (townsfolk, shopkeepers) | 25-40 | 4-5 | |
| `watch` | 89-120 | 12-15 | |
| `workerGolem` | 96 | 12 | piercing `resistant2x` |
| `labourGolem` | 80-96 | 10-12 | piercing `resistant2x` |
| `guardian` | 300 | never | blunt `immune`, piercing `resistant2x` |
| `slime` | 16 | 2 | |
| `maintainer` (the player) | 100 | | piercing `resistant2x`: a spear does 5 |

- **Hit effect (`view/hitFx.ts`).** The golem, NPCs and slimes flash white then red and are knocked a pixel or two away from any blow that does damage. No amount is shown. An `immune` body shows nothing, and a killing blow only raises its dust, since the body is gone at once.
- **Reach (`sim/strike.ts`).** A slam hurts every NPC out in the world within `REACT.struck` of the fists, with no wall between. Slimes keep their own reach (`sim/slimes.ts`).
- **Death.** The actor is removed, drops its pack, gear and core, and the flag `<id>.slain` is set. Whatever makes actors on load checks that flag (townsfolk are covered by their census flag). Witnesses take a killing as an `assault` ([reactions.md](reactions.md)).
- **The watch's attack** (`sim/folk.ts: tickFight`): the guard walks to a side of the golem and thrusts; the blow misses if the golem has moved away. They stop when the golem falls, leaves the area or gets `leash` px away (a guard who was only told of it first has `pursuit` seconds to get that close); one merely shaken off goes to search where they last saw it ([reactions.md](reactions.md)).
- **The golem's death**: the host plays `view/golemDeath.ts`, then `screens/death.ts` asks for a save to load (or a new game). A fallen golem is never saved or autosaved.
- **Saves**: `hp` and the slain flags are saved. A fight is not: after a load the guards are back to their routine.
- **Not in it**: healing, bodies left behind, other attackers, any lasting consequence in town.

## Testing

`tests/health.test.ts` (the fight), `tests/npcHealth.test.ts` (health, types, death).
