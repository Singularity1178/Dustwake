// Houses: the buildings of an area that can be walked into (pure; no DOM). docs/world/buildings.md.
//
// A house is part of the ground it stands on: a ring of wall tiles one thick, and floor inside it. It has an id, which is
// what the game means by "that room": a shop, somebody's home and a discovery are all kept under it, and `roomOf` is how
// everything that used to ask which area somebody was in asks which room they are in now.
//
// Lookups go by a coarse cell index, built once per AreaData, as zones do (world/zones.ts).
import { STEP } from "../content/facing";
import { T, TS } from "../content/tiles";
import type { AreaData, House, HouseDoor } from "../map";

export type { House, HouseDoor } from "../map";

type HasBase = { base: AreaData } | AreaData;
const baseOf = (a: HasBase): AreaData => ("base" in a ? a.base : a);

/** Tiles per side of an index cell. */
const CELL = 8;
interface Index { cells: Map<number, House[]>; cw: number; byId: Map<string, House> }
const cache = new WeakMap<AreaData, Index>();
const NONE: readonly House[] = [];

function indexOf(a: HasBase): Index {
  const base = baseOf(a);
  let ix = cache.get(base);
  if (ix) return ix;
  const cw = Math.ceil(base.w / CELL), cells = new Map<number, House[]>();
  for (const h of base.houses ?? NONE)
    for (let cy = Math.floor(h.y / CELL); cy <= Math.floor((h.y + h.h - 1) / CELL); cy++)
      for (let cx = Math.floor(h.x / CELL); cx <= Math.floor((h.x + h.w - 1) / CELL); cx++) {
        const k = cy * cw + cx, list = cells.get(k);
        if (list) list.push(h); else cells.set(k, [h]);
      }
  ix = { cells, cw, byId: new Map((base.houses ?? NONE).map((h) => [h.id, h])) };
  cache.set(base, ix);
  return ix;
}

export const housesOf = (a: HasBase): readonly House[] => baseOf(a).houses ?? NONE;
export const houseById = (a: HasBase, id: string | undefined | null): House | undefined => (id ? indexOf(a).byId.get(id) : undefined);

/** The house whose footprint, walls and all, tile (tx, ty) is in. */
export function houseOn(a: HasBase, tx: number, ty: number): House | null {
  const base = baseOf(a);
  if (!base.houses?.length || tx < 0 || ty < 0 || tx >= base.w) return null;
  const ix = indexOf(base);
  for (const h of ix.cells.get(Math.floor(ty / CELL) * ix.cw + Math.floor(tx / CELL)) ?? NONE) if (tx >= h.x && ty >= h.y && tx < h.x + h.w && ty < h.y + h.h) return h;
  return null;
}
/** Feet at the px point (x, y) stand on this tile: a foot on a tile's bottom edge is still on it. */
export const footTile = (x: number, y: number) => ({ tx: Math.floor(x / TS), ty: Math.floor((y - 0.01) / TS) });
/** The house feet at (x, y) are in or under the walls of (in its doorway, say). */
export const houseUnder = (a: HasBase, x: number, y: number): House | null => { const t = footTile(x, y); return houseOn(a, t.tx, t.ty); };

/** Is a tile inside the ring of a house's walls? */
export const isInner = (h: House, tx: number, ty: number) => tx > h.x && ty > h.y && tx < h.x + h.w - 1 && ty < h.y + h.h - 1;
/** The house whose floor feet at (x, y) are on: not its doorway, nor a gap in its walls. */
export function houseAt(a: HasBase, x: number, y: number): House | null {
  const t = footTile(x, y), h = houseOn(a, t.tx, t.ty);
  return h && isInner(h, t.tx, t.ty) ? h : null;
}

/** Which room feet at (x, y) are in: a house's id, or the area's own where they are out of doors. */
export const roomAt = (a: HasBase, x: number, y: number): string => houseAt(a, x, y)?.id ?? baseOf(a).id;

/**
 * The house that a thing standing or hanging at (x, y) is in: on its floor, or on the inside of its north wall. What is
 * on its south wall (a sign, a lamp by the door) hangs in the street.
 */
export function fittedIn(a: HasBase, x: number, y: number): House | null {
  const t = footTile(x, y), h = houseOn(a, t.tx, t.ty);
  return h && t.ty < h.y + h.h - 1 ? h : null;
}

/** Its floor, in tiles: what is left of the footprint inside the walls. */
export const floorOf = (h: House) => ({ x: h.x + 1, y: h.y + 1, w: h.w - 2, h: h.h - 2 });
/** The tiles of its wall, round the ring. */
export function* ringOf(h: House): Generator<[number, number]> {
  for (let x = h.x; x < h.x + h.w; x++) { yield [x, h.y]; yield [x, h.y + h.h - 1]; }
  for (let y = h.y + 1; y < h.y + h.h - 1; y++) { yield [h.x, y]; yield [h.x + h.w - 1, y]; }
}
export const isRing = (h: House, tx: number, ty: number) => tx >= h.x && ty >= h.y && tx < h.x + h.w && ty < h.y + h.h && !isInner(h, tx, ty);

const fronts = new WeakMap<House, HouseDoor>();
/** Its front door, in the south wall. Every house has one, and it is the door meant where none is named. */
export function frontDoor(h: House): HouseDoor {
  let d = fronts.get(h);
  if (!d) fronts.set(h, (d = { ...h.door, side: "s" }));
  return d;
}
/** All its doors, the front one first. */
export const doorsOf = (h: House): readonly HouseDoor[] => (h.more?.length ? [frontDoor(h), ...h.more] : [frontDoor(h)]);
/** The door on a tile. */
export const doorAt = (h: House, tx: number, ty: number): HouseDoor | null => doorsOf(h).find((d) => ty === d.y && tx >= d.x && tx < d.x + d.w) ?? null;
/** The door nearest to somebody at the px point (x, y). */
export function nearDoor(h: House, x: number, y: number): HouseDoor {
  let best = frontDoor(h), least = Infinity;
  if (h.more?.length) for (const d of doorsOf(h)) { const m = doorMid(h, d), far = Math.hypot(m.x - x, m.y - y); if (far < least) { least = far; best = d; } }
  return best;
}
/** The middle of a doorway (px), on the ground: inside the wall's own thickness. */
export const doorMid = (_h: House, d = frontDoor(_h)) => ({ x: (d.x + d.w / 2) * TS, y: d.y * TS + 10 });
/** One step out of a door, and one step in. */
export const doorOut = (_h: House, d = frontDoor(_h)) => stepFrom(d, STEP[d.side]);
export const doorIn = (_h: House, d = frontDoor(_h)) => stepFrom(d, [-STEP[d.side][0], -STEP[d.side][1]]);
const stepFrom = (d: HouseDoor, [dx, dy]: readonly number[]) => ({ x: (d.x + d.w / 2 + dx) * TS, y: dy > 0 ? (d.y + 1) * TS + 10 : dy < 0 ? d.y * TS - 4 : d.y * TS + 10 });
/** A door's tiles. */
export function* doorTiles(h: House, d = frontDoor(h)): Generator<[number, number]> { for (let i = 0; i < d.w; i++) yield [d.x + i, d.y]; }
/** Is there still a door there to shut (nobody has broken it down)? */
export const doorStands = (a: { tile(tx: number, ty: number): number }, h: House, d = frontDoor(h)): boolean => { for (const [x, y] of doorTiles(h, d)) if (a.tile(x, y) === T.FLOOR) return false; return true; };
