// The overworld: the one continuous surface area, as a table of sites (west to east: the West Road, Westwake, the Throne Road, the old road, the ruins).
//
// Westwake, the old road and the ruins used to be reached through a fade
// between separate maps. They are one area now: you walk out of the East Gate,
// along the hunters' path and into the wood over the halls without a screen in between,
// and so does anyone else. The rooms of its houses are part of it too
// (docs/world/buildings.md). Only the halls underground stay an area of their
// own, joined to the overworld by stairs and runes as before.
//
// Adding a place is adding a row: a builder, where it goes, what it is called.
// content/places.ts holds the positions; world/compose.ts does the setting down;
// world/zones.ts is how the rest of the game refers to the result.
import { pitchCamps } from "./goblinCamp";
import { layWayside } from "./wayside";
import { FS } from "./content/tiles";
import { WEST_ROAD } from "./content/geography";
import { OVERWORLD_H, OVERWORLD_ID, OVERWORLD_W, STRIP_AT, STRIP_H, STRIP_ORIGIN, STRIP_W, SITE_AT, ZONE } from "./content/places";
import { TOWN_NAME } from "./content/town";
import type { AreaData } from "./map";
import { buildOldRoad } from "./oldRoad";
import { buildThroneRoad } from "./throneRoad";
import { buildWestRoad } from "./westRoad";
import { buildSurface } from "./surface";
import { buildTown } from "./town";
import { composeArea, insetSites, type ComposeDef, type SiteDef } from "./world/compose";
import { openWoodGap } from "./woodGap";
import { trailAnchor, wearHuntersTrail } from "./huntersTrail";
import { buildBand, finishLand } from "./wildland";
import { kingdomLand, kingdomSteps, markPlots } from "./kingdom";
import { VILLAGES } from "./content/villages";
import { buildVillage } from "./village";

/**
 * A site's own build is pure data that the compositor copies, so it is made once and kept: composing the overworld
 * again (a load, a route query, a test) costs a copy, not three builders.
 */
const built = new Map<() => AreaData, AreaData>();
const once = (build: () => AreaData) => () => {
  let d = built.get(build);
  if (!d) built.set(build, (d = build()));
  return d;
};

/**
 * What is set down on the land once it is finished (world/compose.ts: insetSites): the places people live, which have
 * grown since the country round them was laid, and the road that had to make room for one of them. The strip has only
 * meadow where the first two go.
 */
export const INSET_SITES: readonly SiteDef[] = [
  {
    // The market town. Its east road used to be a portal off the edge of its map; the road simply goes on now.
    zone: ZONE.westwake, name: TOWN_NAME, kind: "settlement", at: SITE_AT.westwake, build: once(buildTown), ids: `${ZONE.westwake}/`,
    label: `${TOWN_NAME}, MARKET TOWN`, dropPortals: ["east_road"],
  },
  ...VILLAGES.map((village): SiteDef => ({
    zone: village.id, at: SITE_AT[village.id], kind: "settlement", ids: `${village.id}/`,
    name: village.name, label: village.name, build: once(() => buildVillage(village)),
  })),
  {
    // The Throne's road out of the West Bar: how the empire's carriers come. It runs west to the edge of the map.
    zone: ZONE.westroad, name: "THE WEST ROAD", kind: "road", at: SITE_AT.westroad, build: once(buildWestRoad), ids: `${ZONE.westroad}/`,
    label: "THE WEST ROAD",
  },
];

/** The strip's sites, in the strip's own coordinates. */
export const STRIP_SITES: readonly SiteDef[] = [
  {
    // The Throne Road past the town's east wall, north and south, with the East Gate's spur running into it. It is
    // well away from the ruins (the hunters' track, not this, goes there).
    zone: ZONE.throneroad, name: "THE THRONE ROAD", kind: "road", at: STRIP_AT.throneroad, build: once(buildThroneRoad), ids: `${ZONE.throneroad}/`,
    label: "THE THRONE ROAD",
  },
  {
    zone: ZONE.oldroad, name: "THE OLD ROAD", kind: "road", at: STRIP_AT.oldroad, build: once(buildOldRoad), ids: `${ZONE.oldroad}/`,
    label: "THE OLD ROAD",
    // "go to the old road" arrives on the path itself
    anchor: trailAnchor("oldroad"),
  },
  {
    // The wild over the buried halls: the rune circle, the buried stair, the hunters' camp. Its ids stay bare, as
    // every save, rune and stair has always named them.
    zone: ZONE.ruins, name: "THE RUINS", kind: "wild", at: STRIP_AT.ruins, build: once(() => buildSurface()), ids: "",
    label: "THE RUINS", dropPortals: [WEST_ROAD.portal],
    // a small site with a camp in it: its people are simulated whenever the player is anywhere near it (see sim/lod.ts)
    wake: "whole",
  },
];

/** The strip as the game began with it: its sites composed in their own coordinates, with its own seams. */
export const STRIP: ComposeDef = {
  id: OVERWORLD_ID, w: STRIP_W, h: STRIP_H, sites: STRIP_SITES, start: ZONE.ruins, ambient: [0.32, 0.31, 0.42],
  // The ruins' builder opens the thicket up to, not through, its own first column (that was the edge of its map,
  // and the portal's box). The land goes on, so that column is opened.
  seams: [{ x: STRIP_AT.ruins.x, y: WEST_ROAD.surface.y0, w: 1, h: WEST_ROAD.surface.y1 - WEST_ROAD.surface.y0 + 1, style: FS.GRASS }],
};

/**
 * The strip: its sites set down side by side, then the band of thicket that stood between the old road and the ruins
 * opened (woodGap.ts), then the hunters' path worn across the result (huntersTrail.ts). All in the strip's own
 * coordinates, exactly as the overworld was before it had country round it; built once and kept.
 */
export const buildStrip = once(() => wearHuntersTrail(openWoodGap(composeArea(STRIP))));

/** The country round the strip: four bands, each a site (zone) of its own. */
const band = (zone: "northland" | "southland" | "westland" | "eastland", name: string): SiteDef => ({
  zone, name, kind: "wild", at: SITE_AT[zone], build: once(() => buildBand(zone)), ids: `${zone}/`, label: name,
});
export const COUNTRY_SITES: readonly SiteDef[] = [
  band(ZONE.northland, "THE NORTH COUNTRY"),
  band(ZONE.southland, "THE SOUTH COUNTRY"),
  band(ZONE.westland, "THE WOLD DOWNS"),
  band(ZONE.eastland, "THE EAST WOOD"),
];

/** The overworld's definition: the country's four bands, with the strip set down whole (`base`). */
export const overworldDef = (): ComposeDef => ({
  id: OVERWORLD_ID, w: OVERWORLD_W, h: OVERWORLD_H, sites: COUNTRY_SITES, start: ZONE.ruins, ambient: [0.32, 0.31, 0.42],
  base: { area: buildStrip(), at: STRIP_ORIGIN }, ground: kingdomLand(),
});

/**
 * Everything the overworld is made from that is built once and kept, a slice at a time: yields how far along it is,
 * 0..1 (screens/loading.ts). After it, building the overworld for a world is quick; without it, the first to ask waits.
 */
export function* overworldSteps(): Generator<number, void> {
  const LAND = 0.7, sites = [...STRIP_SITES, ...COUNTRY_SITES, ...INSET_SITES];
  for (const k of kingdomSteps()) yield k * LAND;
  for (const [i, s] of sites.entries()) { yield LAND + (0.95 - LAND) * (i / sites.length); s.build(); }
  yield 0.95;
  buildStrip();
}

/** The overworld: the strip set into its country, the strip's own closing thicket opened where the country meets it (wildland.ts), and the town, the villages and the west road on that. */
export const buildOverworld = (): AreaData => markPlots(layWayside(pitchCamps(insetSites(finishLand(composeArea(overworldDef())), INSET_SITES))));
