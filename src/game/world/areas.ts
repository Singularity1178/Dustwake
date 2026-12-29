// Area registry: area id -> deterministic builder. Saves store only per-area
// diffs against these builders, so builders must be deterministic.
import { buildDungeon, type AreaData } from "../map";
import { buildOverworld } from "../overworld";
import { OVERWORLD_ID } from "../content/places";
import { UNDER1_ID, UNDER2_ID } from "../content/levels";
import { buildDeep } from "../deep";
import { buildUnderOne } from "../underOne";
import { INTERIOR_BUILDERS } from "../townInteriors";
import { HOME_BUILDERS } from "../homeInteriors";

export const AREAS: Record<string, () => AreaData> = {
  dungeon: buildDungeon,
  // The overworld: one continuous surface made of sites (overworld.ts): Westwake, the old road, the ruins.
  // Westwake is a zone of it (world/zones.ts), not an area of its own.
  [OVERWORLD_ID]: buildOverworld,
  // The dungeon's own floor wherever the dungeon is not: rock to be mined (underOne.ts).
  [UNDER1_ID]: buildUnderOne,
  // The floor under that, tile for tile (content/levels.ts): the old quarry, and rock to be mined.
  [UNDER2_ID]: buildDeep,
  // The six rooms behind Westwake's shop doors: under a roof, so areas of their own.
  ...INTERIOR_BUILDERS,
  // Every house somebody lives in, one room each (content/homes.ts says which; homeInteriors.ts lays them out).
  ...HOME_BUILDERS,
};
