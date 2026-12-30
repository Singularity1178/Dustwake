// Doors (sim): ways from one room into another, the leaves that open and shut in them, and going through on foot. No DOM.
//
// A WAY is how somebody after the golem, or running from it, thinks of a door. Two sorts are the same to them: a house's
// front door, whose two sides are both on this map (world/houses.ts), and a way from one area into another (a ladder, a
// stair: sim/portals.ts). A house's has two ways, one each way: `in:<house>` seen from the street and `out:<house>` seen
// from the room. Nobody is teleported by either: if it takes them four seconds to reach the smithy, that is how long the
// golem has in there before they are in the room with it. The way to it is found like any other, so if somebody has made
// a nearer hole in the wall, that is the way they come.
//
// THE LEAF. A door is shut unless somebody is going through it (`tickDoors`): it opens for whoever walks up to it, stays
// while they stand in it, and falls to behind them. It never stops anybody but the golem, and only while it is bolted
// (sim/homes.ts: `barred`). Shut, it is as good as a wall to eyes and lamplight (content/tiles.ts). Only doors near the
// player are worked: nobody is there to see the others, and a save has every door shut.
import { TS, isDoorT } from "../content/tiles";
import type { House, Portal } from "../map";
import type { Area } from "../world/area";
import { doorIn, doorMid, doorOut, doorTiles, houseById, houseOn, houseUnder, housesOf, isInner, roomAt } from "../world/houses";
import { actorsIn } from "../world/presence";
import { emit, getArea, player, type Actor, type World } from "../world/world";
import { navGrid } from "./navigation";
import { barred } from "./homes";
import { inPortal, portalById, portalOpen, portalStand, portalsOf, walkThrough } from "./portals";

type Point = { x: number; y: number };

export interface Way {
  id: string;
  /** The room it leads into: a house's id, or an area's (out of doors there). */
  to: string;
  /** What the place it leads into is called on the sign over it, if it has one. */
  label?: string;
  /** Which way somebody going through it faces. */
  dir: Portal["dir"];
  /** One of these: the house whose front door it is, or the portal. */
  house?: House; portal?: Portal;
}

/** Into a house by its front door, seen from the street. */
export const wayIn = (h: House): Way => ({ id: `in:${h.id}`, to: h.id, label: h.name, dir: "up", house: h });
/** Out of it again. */
const outOf = (area: Area, h: House): Way => ({ id: `out:${h.id}`, to: area.id, dir: "down", house: h });
const byPortal = (p: Portal): Way => ({ id: p.id, to: p.to.area, label: p.label, dir: p.dir, portal: p });

/** A way of `area` by its id. Undefined: there is none such (any more). */
export function wayById(area: Area, id: string | undefined | null): Way | undefined {
  if (!id) return undefined;
  const at = id.indexOf(":"), h = at > 0 ? houseById(area, id.slice(at + 1)) : undefined;
  if (h) return id.startsWith("in:") ? wayIn(h) : outOf(area, h);
  const p = portalById(area, id);
  return p && byPortal(p);
}

/** The place to stand at it, on the side it is seen from. */
export const doorstep = (d: Way): Point =>
  d.house ? (d.to === d.house.id ? doorOut(d.house) : doorIn(d.house)) : { x: d.portal!.x + d.portal!.w / 2, y: d.portal!.y + d.portal!.h / 2 };

/** The same door from its other side. */
export function farSide(w: World, d: Way): Way | undefined {
  if (d.house) return d.to === d.house.id ? { id: `out:${d.house.id}`, to: areaOfWay(w, d.house), dir: "down", house: d.house } : wayIn(d.house);
  const p = portalById(getArea(w, d.portal!.to.area), d.portal!.to.portal);
  return p && byPortal(p);
}
function areaOfWay(w: World, h: House): string {
  for (const area of w.areas.values()) if (houseById(area, h.id) === h) return area.id;
  return "";
}

/** The way out of a room by its door. Undefined out of doors. */
export const wayOut = (area: Area, room: string): Way | undefined => { const h = houseById(area, room); return h && outOf(area, h); };
/** Is this room a house's (and not the open air)? */
export const isRoom = (area: Area, room: string) => !!houseById(area, room);

/** The way to take from the room `from` of `area` to be in (or nearer) the room `to`. */
export function doorInto(w: World, area: Area, from: string, to: string): Way | undefined {
  if (from === to) return undefined;
  if (from !== area.id) return wayOut(area, from);
  const h = houseById(area, to);
  if (h) return wayIn(h);
  const p = portalsOf(area).find((q) => q.to.area === to && portalOpen(w, q));
  return p && byPortal(p);
}

/** Can it be gone through at all just now? (Every front door can: a bolt is only against the golem.) */
export const wayOpen = (w: World, d: Way) => !!d.house || portalOpen(w, d.portal!);

/** Where to come to inside a house: just in at its door, or, with something standing there, the nearest free floor to it. */
export function inAt(h: House, free: (x: number, y: number) => boolean): { x: number; y: number } {
  const at = doorIn(h);
  if (free(at.x, at.y)) return at;
  let best: { x: number; y: number } | null = null, least = Infinity;
  for (let ty = h.y + 1; ty < h.y + h.h - 1; ty++) for (let tx = h.x + 1; tx < h.x + h.w - 1; tx++) {
    const p = { x: tx * TS + 8, y: ty * TS + 11 }, d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < least && isInner(h, tx, ty) && free(p.x, p.y)) { best = p; least = d; }
  }
  return best ?? at;
}

/** One step of going to the door `d` and through it. `run` moves them towards a point. "stuck": there is no way to it. */
export function goThrough(w: World, a: Actor, d: Way, run: (to: Point) => "arrived" | "moving" | "stuck"): "through" | "moving" | "stuck" {
  const area = getArea(w, a.area);
  if (d.house) {
    // (the other side of it, by whatever way is shortest; and right through, not to a stop in the doorway)
    const h = d.house, there = () => (d.to === h.id ? roomAt(area, a.x, a.y) === h.id : houseUnder(area, a.x, a.y) !== h);
    if (!there()) {
      const went = run(d.to === h.id ? inAt(h, navGrid(area, a).free) : doorOut(h));
      if (went === "stuck") return "stuck";
      if (!there()) return went === "arrived" ? "stuck" : "moving";
    }
  } else {
    const p = d.portal!;
    if (!inPortal(p, a.x, a.y)) {
      const went = run(portalStand(p, navGrid(area, a).free) ?? doorstep(d));
      if (went === "stuck") return "stuck";
      if (!inPortal(p, a.x, a.y)) return went === "arrived" ? "stuck" : "moving";
    }
    if (!walkThrough(w, a, area, p)) return "stuck";
  }
  // (wherever they were heading was in the place they have just left)
  const L = a.life;
  if (L) { L.path = []; L.goal = null; L.spot = null; L.stall = 0; L.head = null; L.seen = w.time; }
  return "through";
}

// ---------------------------------------------------------------- the leaf
/** How far from the player doors are worked (px), how near somebody walking has to be for one to open (px beyond its own tiles), and how long it takes to fall to (s). */
const DOORS = { within: 620, reach: 7, shut: 0.5 } as const;
/** Is somebody at (x, y) in this door, or right at it? */
const atDoor = (h: House, x: number, y: number) =>
  x > h.door.x * TS - 2 && x < (h.door.x + h.door.w) * TS + 2 && y > h.door.y * TS - DOORS.reach && y < (h.door.y + 1) * TS + DOORS.reach;

/** Open or shut both leaves of a door. */
function swing(w: World, area: Area, h: House, open: boolean) {
  let moved = false;
  for (const [tx, ty] of doorTiles(h)) {
    const i = ty * area.w + tx, is = area.openDoors.has(i);
    if (open && isDoorT(area.grid[i])) area.openDoors.set(i, w.time); else area.openDoors.delete(i);
    if (is === open || !isDoorT(area.grid[i])) continue;
    area.setDoor(tx, ty, open);
    moved = true;
  }
  if (moved) { const m = doorMid(h); emit(w, { t: "door", area: area.id, house: h.id, open, x: m.x, y: m.y }); }
}

/** stepWorld calls this once everybody has moved: doors open for whoever is at them, and shut behind them. */
export function tickDoors(w: World) {
  const pl = player(w), area = pl && w.areas.get(pl.area);
  if (!area || !area.base.houses?.length) return;
  const about = housesOf(area).filter((h) => { const m = doorMid(h); return Math.abs(m.x - pl.x) < DOORS.within && Math.abs(m.y - pl.y) < DOORS.within; });
  if (about.length) {
    for (const a of actorsIn(w, area.id)) {
      if (a.area !== area.id || Math.abs(a.x - pl.x) > DOORS.within + 40 || Math.abs(a.y - pl.y) > DOORS.within + 40) continue;
      for (const h of about) {
        if (!atDoor(h, a.x, a.y)) continue;
        // (standing beside it is not going through it, and leaning on a bolted one does not open it)
        const within = Math.floor((a.y - 0.01) / TS) === h.door.y;
        if (within || (a.moving && !(a.id === w.playerId && barred(w, area, h)))) swing(w, area, h, true);
      }
    }
  }
  for (const [i, at] of [...area.openDoors]) {
    if (w.time >= at && w.time - at < DOORS.shut) continue;
    const h = houseOn(area, i % area.w, Math.floor(i / area.w));
    if (h) swing(w, area, h, false); else area.openDoors.delete(i);
  }
}
