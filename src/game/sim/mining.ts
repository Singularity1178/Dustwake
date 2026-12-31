// Mining: a pick goes into a wall underground, and what was wall is floor (docs/sim/mining.md). The rock is content/geology.ts;
// this is the blow. Pure sim.
//
// It is the attack again, as with fallen stone (sim/rubble.ts): no mode and no tool to pick out, only a pick head on the
// arm and a wall in front of the fist. A wall is the LAST thing a blow counts for. Whatever else it met (a body, a bench, a
// loose rock, a fall) takes it instead, so nobody brings a wall down in a fight or by missing a crate.
//
//   which walls   any on a level under the ground (content/levels.ts), dressed or not. Never the surface's; a house's is another matter (sim/breaking.ts).
//   which tile    the first wall on the line of the blow, so a tunnel goes where it is pointed and its sides are left be.
//   what holds    the rim of the map, and a wall with something hung on it.
//   what comes    all of a tile's worth at once, on the floor it leaves, to be picked up or fetched like anything else.
import { TS, T } from "../content/tiles";
import { isHallWS, HW } from "../content/halls";
import { inDungeon, levelOf } from "../content/levels";
import { LODES, ROCK, lodeAt, type LodeId } from "../content/geology";
import { SLAM_WORK, slamming } from "../content/combat";
import type { ItemId } from "../content/items";
import { hangsOn, type Area } from "../world/area";
import { emit, type Actor, type World } from "../world/world";
import { fabricAt } from "./breaking";
import { spawnLoose, tossFrom } from "./inventory";
import { toolBonuses } from "./tools";

export const MINE_TEXT = {
  edge: "THE ROCK HERE TURNS THE PICK. THERE IS NO GOING ON THIS WAY",
  hung: "SOMETHING HANGS ON THAT WALL. TAKE IT DOWN FIRST",
} as const;

/** Tiles in from the edge of a level's map that never give. */
const RIM = 2;

/** Rock nobody has built with: cut faces and bare stone. Anything else that stands down here was dressed and laid. */
const LIVING = new Set<number>([HW.ROCK, HW.CUT, HW.QUARRIED, HW.GROTTO]);
export const isMasonry = (style: number) => isHallWS(style) && !LIVING.has(style);

/** What a wall tile is made of: what is in it, the work to open it, and what it gives. Null: not a wall that can be mined at all. */
export function rockAt(area: Area, tx: number, ty: number): { lode?: LodeId; work: number; gives: { item: ItemId; n: number } } | null {
  if (!levelOf(area.id)?.depth || area.tile(tx, ty) !== T.WALL || tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return null;
  // (a wall somebody built is no rock: it is broken down as anything built is, sim/durability.ts)
  if (area.wallAt(tx, ty)) return null;
  const i = ty * area.w + tx, lode = lodeAt(area.tvar[i]);
  if (lode) return { lode, work: LODES[lode].work, gives: LODES[lode].gives };
  return { work: isMasonry(area.style[i]) ? ROCK.masonry : ROCK.work, gives: ROCK.gives };
}

/** Why a wall that is rock will not give, if it will not. */
export function rockHolds(area: Area, tx: number, ty: number): keyof typeof MINE_TEXT | null {
  if (tx < RIM || ty < RIM || tx >= area.w - RIM || ty >= area.h - RIM) return "edge";
  const x = tx * TS + 8, y = (ty + 1) * TS;
  return area.propsIn(x - 14, y - TS - 2, x + 14, y + 2).some((p) => hangsOn(p, tx, ty)) ? "hung" : null;
}

/** Is a wall tile open to the air on any side or corner, so that what is in it can be seen? */
export function atFace(area: Area, tx: number, ty: number): boolean {
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (area.tile(tx + i, ty + j) !== T.WALL) return true;
  return false;
}

/** How far it is through, 0..1. A house's wall as well (sim/breaking.ts). */
export function mined(area: Area, tx: number, ty: number): number {
  const done = area.tileDmg.get(ty * area.w + tx), rock = done ? rockAt(area, tx, ty) ?? fabricAt(area, tx, ty) : null;
  return rock ? Math.min(1, done! / rock.work) : 0;
}

/** The wall a blow from `a` landing at `p` goes into: the first tile that is not open ground on the line from one to the other, and `radius` on past it. */
export function wallAhead(area: Area, a: { x: number; y: number }, p: { x: number; y: number }, radius: number): { tx: number; ty: number } | null {
  const x0 = a.x, y0 = a.y - 3, d = Math.hypot(p.x - x0, p.y - y0) || 1, far = d + radius;
  for (let s = 0; s <= far; s++) {
    const tx = Math.floor((x0 + ((p.x - x0) / d) * s) / TS), ty = Math.floor((y0 + ((p.y - y0) / d) * s) / TS), t = area.tile(tx, ty);
    if (t === T.FLOOR) continue;
    return t === T.WALL && rockAt(area, tx, ty) ? { tx, ty } : null;
  }
  return null;
}

/** What a blow of `a`'s does to rock: a share for every pick head on the arms (sim/rubble.ts goes by the same). 0: it has none. */
export const pickWork = (a: Actor) => toolBonuses(a, "pickaxe").reduce((s, b) => s + 1 + b, 0) * (slamming(a) ? SLAM_WORK : 1);

/**
 * One blow on a wall. Without a pick head nothing comes of it; down in the bare rock the wall says so, while a fist on the
 * halls' masonry is let pass in silence, as it always was. True: the wall was worked.
 */
export function mineWall(w: World, a: Actor, area: Area, at: { tx: number; ty: number }): boolean {
  const { tx, ty } = at, rock = rockAt(area, tx, ty), work = pickWork(a), x = tx * TS + 8, y = ty * TS + 8;
  if (!rock) return false;
  if (!work) {
    if (!isMasonry(area.style[ty * area.w + tx]) && !inDungeon(area.id, tx, ty)) emit(w, { t: "withstood", actor: a.id, x, y, tx, ty });
    return false;
  }
  const holds = rockHolds(area, tx, ty);
  if (holds) {
    emit(w, { t: "withstood", actor: a.id, x, y, tx, ty });
    emit(w, { t: "message", text: MINE_TEXT[holds] });
    return false;
  }
  area.damageTile(tx, ty, work);
  const cleared = (area.tileDmg.get(ty * area.w + tx) ?? 0) >= rock.work;
  if (cleared) {
    area.setTile(tx, ty, T.FLOOR);
    // (on the tile it came out of: open ground now, and right in front of whoever opened it)
    spawnLoose(area, rock.gives.item, rock.gives.n, x, ty * TS + 11, tossFrom(w, { x, y: y + 2 }, 8));
  }
  emit(w, { t: "rockHit", actor: a.id, x, y, tx, ty, cleared, ...(rock.lode ? { lode: rock.lode } : {}) });
  return true;
}
