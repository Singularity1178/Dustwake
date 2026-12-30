// Which room somebody is in (pure; no DOM). docs/world/buildings.md.
//
// A house stands on the ground of the area it is in (world/houses.ts), so being in the same area says nothing any more
// about being in the same place: the baker abed and the watch in the street outside are both on the surface. What does is
// their ROOM: the id of the house whose floor they stand on, or the area's own id for anyone out of doors (in a doorway,
// or in a gap somebody has knocked in a wall, counts as out).
import type { Area } from "./area";
import { houseById, roomAt } from "./houses";
import { actorsIn, actorsNear } from "./presence";
import type { Actor, World } from "./world";
import { TS } from "../content/tiles";

/** The room `a` is in: a house's id, or their area's where they are out of doors. */
export function roomOf(w: World, a: { area: string; x: number; y: number }): string {
  const area = w.areas.get(a.area);
  return area ? roomAt(area, a.x, a.y) : a.area;
}
/** Are these two in one room together (or both out of doors in one area)? */
export const sameRoom = (w: World, a: { area: string; x: number; y: number }, b: { area: string; x: number; y: number }) => a.area === b.area && roomOf(w, a) === roomOf(w, b);

/** Everyone in a room of `area`, in `World.actors` order: under one house's roof, or out of doors. */
export function actorsInRoom(w: World, area: Area, room: string): Actor[] {
  const h = houseById(area, room);
  if (!h) return actorsIn(w, area.id).filter((a) => a.area === area.id && roomAt(area, a.x, a.y) === room);
  return actorsNear(w, area.id, (h.x + h.w / 2) * TS, (h.y + h.h / 2) * TS, Math.hypot(h.w, h.h) / 2 * TS).filter((a) => roomAt(area, a.x, a.y) === room);
}
