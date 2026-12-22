// Doors, for people in a hurry (sim). Somebody after the golem, or running from it, goes from one area into the next as
// the golem does: on foot to the door, and through it (sim/portals.ts). Nothing is teleported: if it takes them four
// seconds to reach the smithy, that is how long the golem has in there before they are in the room with it. No DOM.
//
// Whoever is on such an errand is stepped wherever they are, whether or not the golem is in the same area
// (sim/folk.ts: tickFolk); everyone else still waits for the player to come near.
import type { Portal } from "../map";
import type { Area } from "../world/area";
import { getArea, type Actor, type World } from "../world/world";
import { navGrid } from "./navigation";
import { inPortal, portalById, portalOpen, portalStand, portalsOf, walkThrough } from "./portals";

type Point = { x: number; y: number };

/** The middle of a doorway, seen from the side it is on. */
export const doorstep = (p: Portal): Point => ({ x: p.x + p.w / 2, y: p.y + p.h / 2 });

/** The other side of a door: the portal of the next area it opens on. */
export const farSide = (w: World, p: Portal): Portal | undefined => portalById(getArea(w, p.to.area), p.to.portal);

/** The way out of a room. Undefined out of doors. */
export const wayOut = (w: World, area: Area): Portal | undefined =>
  area.base.interior ? portalsOf(area).find((p) => p.door && portalOpen(w, p)) : undefined;

/** The door of `area` that leads into the area `to`. */
export const doorInto = (w: World, area: Area, to: string): Portal | undefined =>
  portalsOf(area).find((p) => p.to.area === to && portalOpen(w, p));

/** One step of going to the door `p` and through it. `run` moves them towards a point. "stuck": there is no way to it. */
export function goThrough(w: World, a: Actor, p: Portal, run: (to: Point) => "arrived" | "moving" | "stuck"): "through" | "moving" | "stuck" {
  const area = getArea(w, a.area);
  if (!inPortal(p, a.x, a.y)) {
    const went = run(portalStand(p, navGrid(area, a).free) ?? doorstep(p));
    if (went === "stuck") return "stuck";
    if (!inPortal(p, a.x, a.y)) return went === "arrived" ? "stuck" : "moving";
  }
  if (!walkThrough(w, a, area, p)) return "stuck";
  // (wherever they were heading was in the place they have just left)
  const L = a.life;
  if (L) { L.path = []; L.goal = null; L.spot = null; L.stall = 0; L.head = null; L.seen = w.time; }
  return "through";
}
