# Golem health and the watch's attack (v32)

> Index: [docs/index.md](../index.md).

A deliberately rudimentary placeholder to test the health bar; it is meant to be expanded.

- **Health** (`sim/combat.ts`): `Actor.hp`, golem only, absent means full (`GOLEM_MAX_HP`). Nothing restores it. `damageGolem` is the one way to lose it.
- **Aggro** (`sim/folk.ts: turnHostile`): decided by the reaction system ([reactions.md](reactions.md)): the golem hits someone in a guard's sight, carries on after a warning, or is reported.
- **Attack** (`tickFight`): the guard walks to a side of the golem and thrusts; the blow misses if the golem has moved away. They give up when the golem falls, leaves the area or gets `leash` px away (a guard who was only told of it first has `pursuit` seconds to get that close).
- **Numbers**: `content/combat.ts`.
- **Death**: the host plays `view/golemDeath.ts`, then `screens/death.ts` asks for a save to load (or a new game). A fallen golem is never saved or autosaved.
- **Saves**: `hp` is saved. A fight is not: after a load the guards are back to their routine.
- **Not in it**: damage to guards, healing, any lasting consequence in town.
