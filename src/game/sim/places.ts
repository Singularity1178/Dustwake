// The keeper's painted zones (world/playerZones.ts) as places an order can name:
// what stands in one, what to call it, and where in it a body can stand. Pure
// sim. Every NPC's orders go through these, whatever its body.
//
// Something is "in" a zone when the tile it stands on (the foot of its sprite,
// as storage adjacency reads it: sim/storage.ts) is one of the zone's tiles.
// Orders name a zone by id, so repainting or renaming it changes what a running
// order means at once; a deleted zone's id is never reused.
//
// (Not world/zones.ts, whose zones are the authored places of the overworld.)
import { actorDef } from "../content/actors";
import { TS } from "../content/tiles";
import { cellKey, cellX, cellY, zoneWithId, type PlayerZone } from "../world/playerZones";
import type { Area } from "../world/area";
import type { Actor, World } from "../world/world";
import type { Point } from "../world/jobs";
import { actorBoxes, boxFree } from "./collision";
import { reachable } from "./navigation";

/** Is the px point (a body's or prop's feet) on one of the zone's tiles, in the zone's area? */
export const zoneHolds = (z: PlayerZone, area: string, x: number, y: number): boolean =>
  z.area === area && z.cells.has(cellKey(Math.floor(x / TS), Math.floor((y - 1) / TS)));

/** Where a body stands on a zone tile. */
const standAt = (k: number): Point => ({ x: cellX(k) * TS + 8, y: cellY(k) * TS + 11 });

/** The zone's tiles, nearest its middle first (ties by tile, so the order is fixed). */
function fromMiddle(z: PlayerZone): number[] {
  const cells = [...z.cells];
  const mx = cells.reduce((n, k) => n + cellX(k), 0) / cells.length, my = cells.reduce((n, k) => n + cellY(k), 0) / cells.length;
  const d = (k: number) => (cellX(k) - mx) ** 2 + (cellY(k) - my) ** 2;
  return cells.sort((a, b) => d(a) - d(b) || a - b);
}

/** The tile of the zone nearest its middle, whether or not it can be stood on: what to head for from another area. */
export const zoneMiddle = (z: PlayerZone): Point => standAt(fromMiddle(z)[0]);

/** How many tiles of a zone are tried before giving up on it: each try is a question to the region graph. */
const TRIES = 48;
/**
 * A spot in the zone for `a`, which is in the zone's area: free to stand on and walkable from where it is, as near
 * the middle as there is one. A big zone is sampled evenly rather than tried tile by tile. Null: no way in.
 */
export function zoneSpot(w: World, a: Actor, area: Area, z: PlayerZone): Point | null {
  if (area.id !== z.area || a.area !== z.area) return null;
  const box = actorDef(a).body.box, bodies = actorBoxes(w, area.id, a.id);
  const free = fromMiddle(z).map(standAt).filter((p) => boxFree(area, p.x, p.y, bodies, box));
  const step = Math.max(1, Math.floor(free.length / (TRIES / 2)));
  const tries = [...new Set([...free.slice(0, TRIES / 2), ...free.filter((_, i) => i % step === 0)])];
  return tries.find((p) => reachable(w, a, { ...p, range: 1 })) ?? null;
}

/**
 * What a zone is called on an order screen. Names need not be unique, so one that is shared also says which area it
 * is in, and if that is shared too, its number.
 */
export function zoneLabel(w: World, z: PlayerZone, areaName: (id: string) => string): string {
  const name = z.name.toUpperCase(), same = w.zoning.zones.filter((q) => q.name.toUpperCase() === name);
  if (same.length < 2) return name;
  const here = same.filter((q) => q.area === z.area);
  return here.length < 2 ? `${name}, ${areaName(z.area)}` : `${name} #${z.id}`;
}

export { zoneWithId };
