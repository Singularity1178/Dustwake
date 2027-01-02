// Which test files belong to which area, so `npm test -- <group>` can run only what a change touches
// (docs/testing/index.md). Every tests/*.test.ts is listed here exactly once: scripts/test.mjs refuses to run otherwise.
export const GROUPS = {
  // saves, areas, travel, the town and the wild
  world: [
    "analysisMigration", "areaSpec", "buildings", "coreSocket", "crossing", "discovery", "discoveryFog", "dungeonAudit", "entrance",
    "drops", "entranceHost", "foundation", "foundationEdges", "ground", "kingdom", "levels", "mining", "overworld", "quarry", "regrowth", "roads", "rollout", "routes", "rubble", "runeHost", "runePower",
    "runeTransit", "runes", "savesInside", "saveStore", "shafts", "surface", "terrain", "town", "townHost", "townWall", "wild", "works", "zoning",
  ],
  // townsfolk, the watch, shops, workers, travellers and other actors
  folk: [
    "actorsStorage", "autoWork", "bodies", "breaking", "corpses", "dormantGolem", "folk", "goblinCamps", "goblins", "guardGolem", "guardian", "guild", "haulers", "homes", "jobs", "justice", "keepers", "monologue", "npcHealth", "renown",
    "npcOrders", "powerCores", "pursuit", "reactions", "riding", "schedules", "shops", "skeletons", "slimes", "trade", "travel", "watch", "wildlife", "word",
  ],
  // what the player does: fighting, building, crafting, gear, energy
  play: [
    "attack", "build", "charger", "crafting", "durability", "energy", "gear", "health", "manaWorks", "mess", "money", "salvage", "slots", "smithing", "sprint", "transfer", "tutorial", "tutorialTips",
  ],
  // screens, menus, input, text and settings
  ui: [
    "debugMenu", "dialogueWindow", "dialogueWrap", "golemMenu", "graphicsSettings", "host", "hostPhase0", "keyRepeat", "mainMenu", "manageScreen", "menuRail",
    "mouseScreens", "pauseOnMenu", "storageScreen", "uiFramework", "uiText", "workerHost", "zoneScreen", "zoom",
  ],
  // sprites, lighting and effects
  gfx: [
    "art", "artRegistry", "chunkView", "daycycle", "epicGraphics", "fireflies", "gearArt", "golemArt", "gpuLighting", "guardianArt",
    "hitFx", "lampShadows", "lightTrace", "rockArt", "rubyArt", "shadowContinuity", "skeletonArt", "timeFx", "treeArt", "villageArt", "golemVision", "vision", "vitalsFx", "wallRise", "walls",
    "workerAnim",
  ],
  // the tick, event audiences, the soak and the content linter
  core: ["audience", "presence", "soak", "timestep"],
};

/** Files whose results depend on how busy the machine is, run one at a time after the rest: the soak has a per-tick time budget. */
export const ALONE = ["soak"];
