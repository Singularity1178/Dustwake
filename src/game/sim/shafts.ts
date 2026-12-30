// Ladders between the world's levels (content/levels.ts), which anybody who can build may put anywhere: a hole in the ground
// with a ladder in it, and the ladder standing under it a floor down. Pure sim.
//
// A shaft is TWO props, one at each end, on the very same world tile (levels are 1:1), and nothing else: no link is saved,
// and no id written down. Which end is the other one is worked out from where this one stands, and so are the two portals
// that lead between them (`shaftPortals`, which sim/portals.ts adds to those the area was built with). So walking,
// routes, orders, workers and pursuit all take a shaft like any stair, and a save needs nothing new.
//
//   built     either end can be the one that is built, from above or from below. The last of its materials goes in, the rock
//             between is through, and the other end is there (`openShaft`). It goes ONE floor, always (content/levels.ts:
//             next). Coming out underground needs only rock or free floor; coming up on the surface needs clear
//             floor or open ground: into somebody's house is as good a place as any, under its wall is not.
//   shut      while either end is broken (content/durability.ts). Repaired, it is open again.
//   gone      take one end apart and the other goes with it.
import { UNDER1_ID, UNDER2_ID, above, below, isUnderground, levelOf } from "../content/levels";
import { OVERWORLD_ID } from "../content/places";
import { AREA_NAMES } from "../content/geography";
import { propDef } from "../content/props";
import { actorDef } from "../content/actors";
import { TS, T } from "../content/tiles";
import type { Portal } from "../map";
import { Area, type PropInst } from "../world/area";
import { AREAS } from "../world/areas";
import { getArea, type World } from "../world/world";
import { zoneAt } from "../world/zones";
import { actorBoxes, nearestFree, propBlocks } from "./collision";
import { rockHolds } from "./mining";

/** The prop kinds at a shaft's two ends, and which way each leads. */
export const SHAFTS: Readonly<Record<string, "down" | "up">> = { shaftdown: "down", shaftup: "up" };
const KIND = { down: "shaftdown", up: "shaftup" } as const, RECIPE = { down: "shaft_down", up: "shaft_up" } as const, OTHER = { down: "up", up: "down" } as const;
export const isShaft = (kind: string) => kind in SHAFTS;

/** The tile a shaft leads to from (tx, ty) of an area: straight up or straight down. */
const farTile = (area: string, tx: number, ty: number, dir: "down" | "up") => (dir === "down" ? below(area, tx, ty) : above(area, tx, ty));
const tileOf = (p: { x: number; y: number }) => ({ tx: Math.floor(p.x / TS), ty: Math.floor((p.y - 1) / TS) });
/** An end's prop id: what it is and where, so that each end can name the other. */
export const shaftId = (dir: "down" | "up", tx: number, ty: number) => `${KIND[dir]}@${tx},${ty}`;
/** Where it stands on its tile (px): as anything built on a floor does (sim/build.ts: buildAnchor). */
const anchor = (tx: number, ty: number) => ({ x: tx * TS + 8, y: ty * TS + 14 });

const cache = new WeakMap<Area, { rev: number; list: readonly Portal[] }>();
const NONE: readonly Portal[] = [];
/** The ways the shafts of an area lead, as portals: stand in front of (south of) an end and push on into it. */
export function shaftPortals(area: Area): readonly Portal[] {
  if (!levelOf(area.id)) return NONE;
  const ends = Object.keys(SHAFTS).flatMap((k) => area.propsOfKind(k));
  if (!ends.length) return NONE;
  const c = cache.get(area);
  if (c && c.rev === area.layoutRevision) return c.list;
  const list = ends.flatMap((p): Portal[] => {
    const dir = SHAFTS[p.kind], { tx, ty } = tileOf(p), far = farTile(area.id, tx, ty, dir);
    if (!far) return [];
    return [{
      id: p.id, x: p.x - 9, y: p.y, w: 18, h: 13, dir: "up", arrive: { x: p.x, y: p.y + 9 },
      to: { area: far.area, portal: shaftId(OTHER[dir], far.tx, far.ty) },
      needs: [{ area: area.id, prop: p.id }, { area: far.area, prop: shaftId(OTHER[dir], far.tx, far.ty) }],
    }];
  });
  cache.set(area, { rev: area.layoutRevision, list });
  return list;
}

// ---------------------------------------------------------------- where one may go
/** An area as it stands, or as it would be found if nobody has been there yet. Asking changes nothing in the world. */
const unseen = new Map<string, Area>();
function look(w: World, id: string): Area {
  const live = w.areas.get(id);
  if (live) { unseen.delete(id); return live; }
  let a = unseen.get(id);
  if (!a) unseen.set(id, (a = new Area(AREAS[id]())));
  return a;
}

/** Is a tile clear for an end of a shaft, or for whoever steps off it? `dig`: rock will do, for it can be cut away. */
function clearAt(area: Area, tx: number, ty: number, dig: boolean): boolean {
  area.layAround(tx, ty);
  const t = area.tile(tx, ty);
  if (t === T.WALL) return dig && !rockHolds(area, tx, ty);
  if (t !== T.FLOOR) return false;
  const x0 = tx * TS, y0 = ty * TS, x1 = x0 + TS, y1 = y0 + TS, m = Math.max(TS, area.propMargin);
  return !area.propsIn(x0 - m, y0 - m, x1 + m, y1 + m).some((p) => p.box && propBlocks(p) && p.box[2] > x0 && p.box[0] < x1 && p.box[3] > y0 && p.box[1] < y1)
    && !(area.base.portals ?? []).some((p) => p.x + p.w > x0 && p.x < x1 && p.y + p.h > y0 && p.y < y1);
}

export type ShaftBlock = "noBelow" | "noAbove" | "noStep";
/** What keeps a shaft from going down (or up) from a tile that is otherwise fit to build on. Null: nothing. */
export function shaftBlock(w: World, area: Area, dir: "down" | "up", tx: number, ty: number): ShaftBlock | null {
  const no = dir === "down" ? "noBelow" : "noAbove", far = farTile(area.id, tx, ty, dir);
  if (!far) return no;
  // (it is climbed from the tile in front of it, at both ends)
  if (area.tile(tx, ty + 1) !== T.FLOOR) return "noStep";
  const other = look(w, far.area), dig = isUnderground(far.area);
  return clearAt(other, far.tx, far.ty, dig) && clearAt(other, far.tx, far.ty + 1, dig) ? null : no;
}

// ---------------------------------------------------------------- opening and closing one
/** An end has been built: cut through to the other level, and set the other end there. */
export function openShaft(w: World, area: Area, end: PropInst) {
  const dir = SHAFTS[end.kind], { tx, ty } = tileOf(end), far = dir && farTile(area.id, tx, ty, dir);
  if (!far) return;
  const other = getArea(w, far.area), back = OTHER[dir], id = shaftId(back, far.tx, far.ty);
  for (const y of [far.ty, far.ty + 1]) if (other.tile(far.tx, y) === T.WALL) other.setTile(far.tx, y, T.FLOOR);
  if (other.prop(id)) return;
  const at = anchor(far.tx, far.ty);
  const made = other.addProp(KIND[back], at.x, at.y, { ...(end.recipe ? { recipe: RECIPE[back] } : {}), ...(end.refund ? { refund: end.refund.map((c) => ({ ...c })) } : {}) }, id);
  clearBodies(w, other, made);
}

/** Whoever stood where it came through steps back from it. */
function clearBodies(w: World, area: Area, p: PropInst) {
  const b = p.box;
  if (!b) return;
  for (const o of w.actors) {
    if (o.area !== area.id) continue;
    const [bw, bh] = actorDef(o).body.box;
    if (!(o.x + bw / 2 > b[0] && o.x - bw / 2 < b[2] && o.y > b[1] && o.y - bh < b[3])) continue;
    const spot = nearestFree(area, o.x, b[3] + bh + 1, actorBoxes(w, area.id, o.id), [bw, bh]);
    if (spot) { o.x = spot.x; o.y = spot.y; o.vx = 0; o.vy = 0; }
  }
}

/** An end is gone (taken apart): so is the other. */
export function closeShaft(w: World, areaId: string, end: { kind: string; x: number; y: number }) {
  const dir = SHAFTS[end.kind], { tx, ty } = tileOf(end), far = dir && farTile(areaId, tx, ty, dir);
  if (far) w.areas.get(far.area)?.removeProp(shaftId(OTHER[dir], far.tx, far.ty));
}

/**
 * Before v60 a ladder from open country went straight down to floor 2. On loading such a save each comes out on floor 1 as it
 * should, and what stood under it on floor 2 is moved two tiles along, to the foot of a second ladder: still a way up and down.
 */
export function rejoinShafts(w: World) {
  const top = w.areas.get(OVERWORLD_ID), deep = w.areas.get(UNDER2_ID);
  for (const end of [...(top?.propsOfKind(KIND.down) ?? [])]) {
    const { tx, ty } = tileOf(end), old = deep?.prop(shaftId("up", tx, ty));
    const mid = getArea(w, UNDER1_ID);
    if (mid.prop(shaftId("up", tx, ty))) continue;
    openShaft(w, top!, end);
    const fits = (a: Area, x: number) => clearAt(a, x, ty, true) && clearAt(a, x, ty + 1, true);
    const step = old && [2, -2, 3, -3].find((d) => fits(mid, tx + d) && fits(deep!, tx + d));
    if (!old || !step) continue;
    const x = tx + step, at = anchor(x, ty), open = (a: Area, i: number, j: number) => { if (a.tile(i, j) === T.WALL) a.setTile(i, j, T.FLOOR); };
    deep!.removeProp(old.id);
    open(mid, x, ty);
    for (let i = Math.min(tx, x); i <= Math.max(tx, x); i++) for (const a of [mid, deep!]) open(a, i, ty + 1);
    openShaft(w, mid, mid.addProp(KIND.down, at.x, at.y, { ...(old.recipe ? { recipe: RECIPE.down } : {}), ...(old.refund ? { refund: old.refund.map((c) => ({ ...c })) } : {}) }, shaftId("down", x, ty)));
  }
}

/** What a place is called to somebody who has just climbed into it. */
export function placeName(area: Area, x: number, y: number): string {
  const z = zoneAt(area, x, y);
  return z?.label ?? z?.name ?? AREA_NAMES[area.id] ?? area.id.toUpperCase();
}
export const isShaftPortal = (p: Portal) => propDef(p.id.split("@")[0]).use === "climb";
