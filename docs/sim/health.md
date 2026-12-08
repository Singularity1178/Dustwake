# Golem health and the watch's attack (v32)

> Index: [docs/index.md](../index.md).

A deliberately rudimentary placeholder to test the health bar; it is meant to be expanded.

- **Health** (`sim/combat.ts`): `Actor.hp`, golem only, absent means full (`GOLEM_MAX_HP`). Nothing restores it. `damageGolem` is the one way to lose it.
- **Aggro** (`sim/folk.ts: alertWatch`): the golem's slam landing within `GUARD_FIGHT.alert` px of a guard who is out and awake.
- **Attack** (`tickFight`): the guard walks to a side of the golem and thrusts; the blow misses if the golem has moved away. They give up when the golem falls, leaves the area or gets `leash` px away.
- **Numbers**: `content/combat.ts`.
- **Death**: the host plays `view/golemDeath.ts`, then `screens/death.ts` asks for a save to load (or a new game). A fallen golem is never saved or autosaved.
- **Saves**: `hp` is saved. A fight is not: after a load the guards are back to their routine.
- **Not in it**: damage to guards, healing, guards calling for help, any consequence in town.
