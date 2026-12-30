// Where the tests find Westwake now that it is a zone of the overworld (src/game/overworld.ts), not an area.
import { getArea, type Actor, type World } from "../../src/game/world/world";
import { zoneById } from "../../src/game/world/zones";
import { AREAS } from "../../src/game/world/areas";
import { buildTown } from "../../src/game/town";
import { buildSurface } from "../../src/game/surface";
import { buildVillage } from "../../src/game/village";
import { VILLAGES } from "../../src/game/content/villages";
import { OVERWORLD_ID, SITE_AT, ZONE, sitePx } from "../../src/game/content/places";
import { TS } from "../../src/game/content/tiles";
import { doorIn, floorOf, houseById } from "../../src/game/world/houses";
import type { AreaData } from "../../src/game/map";

/** The overworld's area id, and the zones of it the tests name. */
export const OVER = OVERWORLD_ID, WESTWAKE = ZONE.westwake, RUINS = ZONE.ruins;
/** px origins of the two authored sites on the overworld: add to a site-local position. */
export const TOWN_AT = sitePx("westwake"), RUINS_AT = sitePx("ruins");
export const townZone = (w: World) => zoneById(getArea(w, OVER), WESTWAKE)!;
/** Where one arrives in Westwake (just inside the East Gate): what the town area's `start` used to be. */
export const townStart = (w: World) => townZone(w).anchor;
/**
 * Where a developer tool stands the golem, by the names they have always used: "town" and "surface" are the two authored
 * sites, in each one's own tiles; a house's id is its room, in tiles of its floor (tx < 0: just inside its door); any other
 * name is an area (tx < 0: where it is entered).
 */
export function standAt(w: World, place: string, tx: number, ty: number): { area: string; x: number; y: number } {
  const site = place === "town" ? SITE_AT.westwake : place === "surface" ? SITE_AT.ruins : null;
  if (site) return { area: OVER, x: (site.x + (tx < 0 ? 105 : tx)) * TS + 8, y: (site.y + (tx < 0 ? 42 : ty)) * TS + 8 };
  const h = AREAS[place] ? undefined : houseById(getArea(w, OVER), place);
  if (h) return { area: OVER, ...(tx < 0 ? doorIn(h) : { x: (floorOf(h).x + tx) * TS + 8, y: (floorOf(h).y + ty) * TS + 8 }) };
  return tx < 0 ? { area: place, ...getArea(w, place).start } : { area: place, x: tx * TS + 8, y: ty * TS + 8 };
}
/** Does this person live in Westwake? */
export const fromTown = (a: Actor) => a.person?.zone === WESTWAKE;
/** Is this actor out in Westwake's streets (on the overworld, inside the town's rect)? */
export const inTown = (a: Actor) => a.area === OVER && a.x >= TOWN_AT.x && a.x < TOWN_AT.x + 120 * 16 && a.y >= TOWN_AT.y && a.y < TOWN_AT.y + 88 * 16;
/**
 * Builders audited on their own, by the names the audits have always used: every registered area, plus the two
 * authored sites standalone (`town`: Westwake's own map; `wild`: the ruins' own map) and the three villages, as their
 * builders lay them before the compositor sets them down.
 */
export const SITE_BUILDERS: Record<string, () => AreaData> = {
  ...AREAS, town: buildTown, wild: () => buildSurface(), ...Object.fromEntries(VILLAGES.map((v) => [v.id, () => buildVillage(v)])),
};
