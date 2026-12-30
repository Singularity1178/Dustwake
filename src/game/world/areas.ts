// Area registry: area id -> deterministic builder. Saves store only per-area
// diffs against these builders, so builders must be deterministic.
import type { AreaData } from "../map";
import { buildOverworld } from "../overworld";
import { OVERWORLD_ID } from "../content/places";
import { UNDER1_ID, UNDER2_ID } from "../content/levels";
import { buildDeep } from "../deep";
import { buildUnderOne } from "../underOne";

export const AREAS: Record<string, () => AreaData> = {
  // The overworld: one continuous surface made of sites (overworld.ts): Westwake, the old road, the ruins.
  // Westwake is a zone of it (world/zones.ts), not an area of its own.
  [OVERWORLD_ID]: buildOverworld,
  // The floor under it, with the dungeon in it, and rock to be mined all round (underOne.ts).
  [UNDER1_ID]: buildUnderOne,
  // The floor under that, tile for tile (content/levels.ts): the old quarry, and rock to be mined.
  [UNDER2_ID]: buildDeep,
  // (what is inside a building is part of the ground it stands on: raiseHouse.ts, world/houses.ts)
};
