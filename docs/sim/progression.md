# Progression

> Index: [docs/index.md](../index.md).

## Progression
`world.flags` holds shared progression: `know.schematic`, `know.smelt`, `tutorial.insight`, `golem.eye` (the guardian's eye repair, which [golem vision](vision.md) needs), rune activation, analysis and relic discovery. Body upgrades (`golem.arm`, `golem.slot.*`) moved to actors in v10; even a legacy `Requirement.flags` body name is checked against the actor being tested, not the player. NPC story state is namespaced by actor id: `npc.guardian.awake`, `met`, `coreGiven`, `farewell`. So is what the golem knows of somebody: `<actor id>.known.name`. The ritual's `core` and `carved` describe a world structure and live on its Area. Whether it has its mana is never stored: it is read off [the mana works](mana.md).
