// Bodies and abilities, not player/NPC classes. A worker is an optional
// capability; dialogue identity and presentation state live elsewhere. Whether a new kind of being is a creature (it is
// for ever what it is) or an NPC (somebody, who can change) is docs/sim/npcs-and-creatures.md: decide that first.
import { CAPACITY_TIERS, type CapacityTier } from "./inventory";
import { GEAR_SLOTS, GEAR_SLOT_DEFS, type GearSlot } from "./gear";
import type { Requirement } from "./interactions";

/** The colours a body's art can be given, "#rrggbb". Anything left out keeps the art's own. */
export interface BodyColors {
  body?: string;
  eye?: string;
}

export interface ActorDef {
  name: string;
  body: { box: [number, number]; height: number; reach: number };
  /** Draw function: `golem` (golem.ts), an NPC_ART key (npcArt.ts) or a BODY_ART key (workerArt.ts). */
  /** `colors`: read by the worker art only (workerArt.ts), so a recoloured worker needs no new sprites. */
  art: { key: string; colors?: BodyColors };
  speed: number;
  speedTiers?: { requires: Requirement; speed: number }[];
  harvestPower: number;
  inventory: { slots: number; tiers?: CapacityTier[] };
  gearSlots: readonly GearSlot[];
  /** Locks belong to a body definition, not to the slot vocabulary. */
  gearUnlocks?: Partial<Record<GearSlot, Requirement>>;
  power?: { family: string; tier: number };
  /** Its core stores energy (content/energy.ts, sim/energy.ts): it mends the body and carves runes. Only the maintainer's does. */
  energy?: true;
  /** `wield`: works with a hafted tool carried in its pack (content/tools.ts). The maintainer fits heads to its arms instead. */
  capabilities: readonly string[];
  eyeLight?: { dx: number; dy: number; rad: number; col: [number, number, number] };
}

export const ACTORS: Record<string, ActorDef> = {
  golem: {
    name: "MAINTAINER", body: { box: [10, 5], height: 24, reach: 20 }, art: { key: "golem" },
    speed: 48, speedTiers: [{ requires: { actorFlags: ["golem.arm"] }, speed: 60 }], harvestPower: 1,
    inventory: { slots: 8, tiers: CAPACITY_TIERS }, gearSlots: GEAR_SLOTS,
    gearUnlocks: Object.fromEntries(GEAR_SLOT_DEFS.flatMap((d) => d.unlock ? [[d.id, d.unlock]] : [])),
    energy: true,
    capabilities: ["move", "harvest", "craft", "build", "travel", "scan", "attack"],
  },
  guardian: {
    name: "TREASURY GUARDIAN", body: { box: [24, 10], height: 44, reach: 24 }, art: { key: "guardian" },
    speed: 0, harvestPower: 2, inventory: { slots: 0 }, gearSlots: ["core"],
    power: { family: "golem", tier: 3 }, capabilities: ["talk"],
    eyeLight: { dx: 0, dy: -24, rad: 46, col: [0.5, 0.85, 1] },
  },
  // The general worker body: a low-tier golem built for grunt work and dumb labour. Slow, but tireless. No autonomy,
  // only what it is tasked. No `art.colors`: it keeps the original red clay and amber eye.
  // One stands dormant in the artificery (map.ts, `npc.worker.artificery`); the ?debug fixture uses it too.
  worker_golem: {
    name: "WORKER GOLEM", body: { box: [8, 4], height: 20, reach: 18 }, art: { key: "worker" },
    speed: 16, harvestPower: 0.5, inventory: { slots: 8 }, gearSlots: ["rune0"],
    power: { family: "golem", tier: 1 }, capabilities: ["move", "harvest", "craft", "build", "travel", "worker", "wield"],
  },
  // Townsfolk (sim/folk.ts): every generic NPC's body. Soft (sim/collision.ts: actorBox gives none), so nobody can
  // be blocked by one; who they are and how they look is the actor's own `person` (folkArt.ts draws it).
  townsfolk: {
    name: "TOWNSFOLK", body: { box: [8, 4], height: 22, reach: 18 }, art: { key: "folk" },
    speed: 18, harvestPower: 0.5, inventory: { slots: 0 }, gearSlots: [], capabilities: ["move", "talk", "travel"],
  },
  // Goblins (content/goblins.ts): a people of their own, and NPCs like the townsfolk (the same `person` and `life`), in a
  // smaller body. goblinArt.ts draws them; how fast each goes when it means it is GOBLIN_FIGHTS.
  goblin: {
    name: "GOBLIN", body: { box: [8, 4], height: 17, reach: 18 }, art: { key: "folk" },
    speed: 23, harvestPower: 0.5, inventory: { slots: 0 }, gearSlots: [], capabilities: ["move", "talk", "travel"],
  },
  // Shopkeepers (sim/shops.ts): one behind each of Westwake's counters. Soft like townsfolk. The art key "keeper" is
  // dressed for its shop (keeperArt.ts: KEEPER_ART).
  shopkeeper: {
    name: "SHOPKEEPER", body: { box: [10, 4], height: 22, reach: 18 }, art: { key: "keeper" },
    speed: 15, harvestPower: 0.5, inventory: { slots: 0 }, gearSlots: [], capabilities: ["talk"],
  },
  // Slimes (sim/slimes.ts): small neutral creatures. Soft like townsfolk; the art key "slime" is slimeArt.ts.
  // `slime` is the plant slime (the id is in saves).
  slime: {
    name: "PLANT SLIME", body: { box: [10, 5], height: 9, reach: 12 }, art: { key: "slime" },
    speed: 0, harvestPower: 0, inventory: { slots: 0 }, gearSlots: [], capabilities: [],
  },
  rock_slime: {
    name: "ROCK SLIME", body: { box: [10, 5], height: 9, reach: 12 }, art: { key: "slime" },
    speed: 0, harvestPower: 0, inventory: { slots: 0 }, gearSlots: [], capabilities: [],
  },
  // Deer and wolves (sim/wildlife.ts). Soft like the slimes; wildlifeArt.ts draws them.
  deer: {
    name: "DEER", body: { box: [10, 5], height: 18, reach: 12 }, art: { key: "deer" },
    speed: 0, harvestPower: 0, inventory: { slots: 0 }, gearSlots: [], capabilities: [],
  },
  sheep: {
    name: "SHEEP", body: { box: [10, 5], height: 13, reach: 12 }, art: { key: "sheep" },
    speed: 0, harvestPower: 0, inventory: { slots: 0 }, gearSlots: [], capabilities: [],
  },
  wolf: {
    name: "WOLF", body: { box: [10, 5], height: 13, reach: 12 }, art: { key: "wolf" },
    speed: 0, harvestPower: 0, inventory: { slots: 0 }, gearSlots: [], capabilities: [],
  },
  // Skeletons (sim/skeletons.ts): the dungeon's hostile undead. Soft like the slimes (they overlap what they fight, so
  // nothing can be pinned inside one); the art key "skeleton" is skeletonArt.ts. They carry nothing and wear nothing.
  // They stand as tall as the people they were (the townsfolk's height). `speed` is unused: their one pace is
  // content/skeletons.ts (a shamble, slower than anyone walks).
  skeleton: {
    name: "SKELETON", body: { box: [10, 5], height: 22, reach: 18 }, art: { key: "skeleton" },
    speed: 0, harvestPower: 0, inventory: { slots: 0 }, gearSlots: [], capabilities: ["move"],
  },
  // Westwake's labour golems (sim/haulers.ts): hired hauling bodies on a fixed run. Soft like townsfolk, with no
  // power socket, pack or orders. The art key "hauler" is the worker's body in the golem's own colour (haulerArt.ts).
  labour_golem: {
    name: "LABOUR GOLEM", body: { box: [8, 4], height: 20, reach: 18 }, art: { key: "hauler" },
    speed: 16, harvestPower: 0.5, inventory: { slots: 0 }, gearSlots: [], capabilities: ["move"],
  },
  // Somebody's beasts, on the road with a party (sim/travel.ts). Soft like the townsfolk; beastArt.ts draws them, and a ewe
  // as the sheep at Dale are. Whoever rides one is an actor of their own (content/mounts.ts).
  ...Object.fromEntries(([["horse", "HORSE", 21], ["mule", "MULE", 20], ["ox", "OX", 19], ["cow", "COW", 18], ["ewe", "EWE", 13]] as const).map(([id, name, height]) => [id, {
    name, body: { box: [10, 5], height, reach: 14 }, art: { key: "beast" }, speed: 0, harvestPower: 0, inventory: { slots: 0 }, gearSlots: [], capabilities: [],
  } satisfies ActorDef])),
  // What goes on wheels behind them, and the tents they put up (rigArt.ts).
  ...Object.fromEntries(([["wagon", "WAGON", 30], ["cart", "CART", 22], ["carriage", "CARRIAGE", 30], ["handcart", "HANDCART", 16], ["tent", "TENT", 24]] as const).map(([id, name, height]) => [id, {
    name, body: { box: [14, 6], height, reach: 16 }, art: { key: "rig" }, speed: 0, harvestPower: 0, inventory: { slots: 0 }, gearSlots: [], capabilities: [],
  } satisfies ActorDef])),
  // Fixture-only (tests): no builder, NPCS row or migration produces one, and its "human" art is a stand-in.
  npc_worker: {
    name: "WORKER", body: { box: [8, 6], height: 22, reach: 18 }, art: { key: "human" },
    speed: 20, harvestPower: 0.75, inventory: { slots: 8 }, gearSlots: ["head", "back", "armR", "armL"],
    capabilities: ["move", "harvest", "craft", "travel", "worker", "wield"],
  },
};

export function actorDef(a: { definition: string }): ActorDef {
  const d = ACTORS[a.definition];
  if (!d) throw new Error(`unknown actor definition "${a.definition}"`);
  return d;
}
export const capable = (a: { definition: string }, capability: string) => actorDef(a).capabilities.includes(capability);
