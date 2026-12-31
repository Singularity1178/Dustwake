// Breaking into a house: a blow goes into its wall, its door or a window, and what was wall is a hole to see and walk
// through (docs/world/buildings.md). What walls are made of is content/houseWalls.ts; this is the blow. Pure sim.
//
// As with rock (sim/mining.ts) there is no mode and no tool to pick out: a wall takes a blow that met nothing else on its
// way. Unlike rock it needs no pick (a pick head on the arm only makes it quicker), and it is somebody's, so whoever sees
// it done has something to say about it (sim/reactions.ts: `wreck`) and nobody in there sleeps through it.
//
//   which walls   the ring of any house of the area (world/houses.ts) and the partitions inside it. The town's own wall and
//                 its towers are no house's.
//   what falls    whatever hangs on that tile. What it held is on the ground.
//   what stays    the rest of the house: the roof does not come down, and the hole is as wide as was knocked out.
import { ALL_BUILDINGS } from "../content/villages";
import { DOOR_WORK, FIST_PER_PICK, GLASS_WORK, HOUSE_WALLS, type HouseWall, type HouseWallKind } from "../content/houseWalls";
import { SLAM_WORK, slamming } from "../content/combat";
import { SOUNDS } from "../content/reactions";
import type { ItemId } from "../content/items";
import { T, TS, isDoorT, isOpenDoorT, isOpeningT } from "../content/tiles";
import { hangsOn, type Area } from "../world/area";
import { doorAt, doorTiles, houseOn, type House } from "../world/houses";
import { actorsIn } from "../world/presence";
import { emit, type Actor, type World } from "../world/world";
import { salvageOf } from "./build";
import { groundNear } from "./construct";
import { wreck } from "./durability";
import { wakeAll } from "./homes";
import { spawnLoose, tossFrom } from "./inventory";
import { toolBonuses } from "./tools";

export type FabricKind = "wall" | "door" | "window" | "glass";
/** What a tile of a house is, to somebody who wants to be on the other side of it. */
export interface Fabric { house: House; what: FabricKind; /** Blows of a bare fist. */ work: number; gives: { item: ItemId; n: number } | null }

/** What a house's walls are built of. */
export const wallsOf = (h: House): HouseWall => HOUSE_WALLS[ALL_BUILDINGS[h.art]?.wall as HouseWallKind] ?? HOUSE_WALLS.timber;

/** The part of a house that stands on a tile. Null: open ground, or nothing of any house's. */
export function fabricAt(area: Area, tx: number, ty: number): Fabric | null {
  const t = area.tile(tx, ty);
  if (t !== T.WALL && !isOpeningT(t)) return null;
  const house = houseOn(area, tx, ty);
  if (!house) return null;
  const m = wallsOf(house);
  // (a barred window comes out with the wall it is set in, and not before)
  if (t === T.WINDOW || t === T.GLASS) return { house, what: t === T.GLASS ? "glass" : "window", work: t === T.WINDOW && ALL_BUILDINGS[house.art]?.barred ? m.work : GLASS_WORK, gives: null };
  if (isDoorT(t)) return { house, what: "door", work: DOOR_WORK, gives: { item: "planks", n: 1 } };
  return { house, what: "wall", work: m.work, gives: m.gives };
}

/** The part of a house a blow from `a` landing at `p` goes into: the first thing that is not open ground on the line from one to the other, and `radius` on past it. */
export function fabricAhead(area: Area, a: { x: number; y: number }, p: { x: number; y: number }, radius: number): { tx: number; ty: number } | null {
  if (!area.base.houses?.length) return null;
  const x0 = a.x, y0 = a.y - 3, d = Math.hypot(p.x - x0, p.y - y0) || 1, far = d + radius;
  for (let s = 0; s <= far; s++) {
    const tx = Math.floor((x0 + ((p.x - x0) / d) * s) / TS), ty = Math.floor((y0 + ((p.y - y0) / d) * s) / TS), t = area.tile(tx, ty);
    if (t === T.FLOOR || isOpenDoorT(t)) continue;
    return fabricAt(area, tx, ty) ? { tx, ty } : null;
  }
  return null;
}

/** What a blow of the golem's does to a house: a fist is enough, and a pick head is worth several. */
export const houseWork = (a: Actor) => Math.max(1, toolBonuses(a, "pickaxe").reduce((s, b) => s + 1 + b, 0) * FIST_PER_PICK) * (slamming(a) ? SLAM_WORK : 1);

/** `work` blows' worth on one tile of a house, by anybody. True: it is open now. Null: there is nothing of a house there. */
export function breakInto(w: World, by: Actor, area: Area, at: { tx: number; ty: number }, work: number): { fabric: Fabric; opened: boolean } | null {
  const { tx, ty } = at, fabric = fabricAt(area, tx, ty), x = tx * TS + 8, y = ty * TS + 8;
  if (!fabric) return null;
  const { house, what, gives } = fabric;
  area.damageTile(tx, ty, work);
  const opened = (area.tileDmg.get(ty * area.w + tx) ?? 0) >= fabric.work;
  if (opened) {
    // (a door goes whole, both its leaves)
    for (const [ox, oy] of what === "door" ? [...doorTiles(house, doorAt(house, tx, ty) ?? undefined)] : [[tx, ty]]) open(w, area, ox, oy);
    if (gives) spawnLoose(area, gives.item, gives.n, x, ty * TS + 11, tossFrom(w, { x, y: y + 2 }, 8));
  }
  emit(w, { t: "houseHit", actor: by.id, area: area.id, house: house.id, what, x, y, tx, ty, opened });
  wakeAll(w, area, { x, y }, opened || what === "window" || what === "glass" ? SOUNDS.breaking : SOUNDS.harvest, house.id);
  return { fabric, opened };
}

function open(w: World, area: Area, tx: number, ty: number) {
  // (what is hung on it: the lamp by the door, a shelf, a torch somebody put up)
  const x = tx * TS + 8, y = (ty + 1) * TS;
  for (const p of area.propsIn(x - 14, y - TS - 2, x + 14, y + 2))
    if (hangsOn(p, tx, ty)) wreck(w, area, p);
  area.setTile(tx, ty, T.FLOOR);
}

/**
 * A house's walls put back as they were built: what blows have cracked, and what they have brought down. Whatever is in
 * the way goes to the nearest free ground (a thing built there, to its materials), and the golem to `aside`.
 */
export function rebuild(w: World, area: Area, h: House, aside: { x: number; y: number }) {
  for (let ty = h.y; ty < h.y + h.h; ty++) for (let tx = h.x; tx < h.x + h.w; tx++) {
    if (!area.isBreach(tx, ty)) { area.mendTile(tx, ty); continue; }
    const x = tx * TS, y = ty * TS, on = (p: { x: number; y: number }, bx = 0, by = 0) => p.x + bx > x && p.x - bx < x + TS && p.y + by > y && p.y - by < y + TS;
    const cleared = area.propsIn(x - TS * 2, y - TS, x + TS * 3, y + TS * 3).filter((p) => p.dyn && (p.box ? p.box[0] < x + TS && p.box[2] > x && p.box[1] < y + TS && p.box[3] > y : on(p)));
    for (const p of cleared) wreck(w, area, p);
    area.closeBreach(tx, ty);
    const near = () => groundNear(w, area, aside);
    for (const a of actorsIn(w, area.id)) if (on(a, 6, 4)) Object.assign(a, a.id === w.playerId ? aside : near(), { vx: 0, vy: 0, moving: false });
    for (const c of w.corpses) if (c.area === area.id && on(c)) Object.assign(c, near());
    for (const l of area.loose) if (!l.taken && on(l)) Object.assign(l, near());
    for (const p of cleared) for (const g of salvageOf(p) ?? []) { const q = near(); spawnLoose(area, g.item, g.n, q.x, q.y); }
  }
}
