// What a wall is, and how much of it is left (sim): what golem vision reads off one. No DOM. A wall has no mark of its own
// in the vision, there being far too many; it only answers to being pointed at.
//
// Hit points are of two kinds. A wall somebody built has its own (content/durability.ts). Any other is so many blows of work
// to get through (sim/breaking.ts, sim/mining.ts, sim/rubble.ts), which is the same thing said another way: a blow of the
// golem's bare fist is HP_PER_BLOW of them.
import { ATTACKS } from "../content/combat";
import { RECIPES } from "../content/build";
import { RUBBLE_HP } from "../content/digging";
import { hpLeft, maxHpOf } from "../content/durability";
import { LODES } from "../content/geology";
import { houseWS } from "../content/houseWalls";
import { T } from "../content/tiles";
import { ALL_BUILDINGS } from "../content/villages";
import { WALLS } from "../content/walls";
import type { Area } from "../world/area";
import { fabricAt } from "./breaking";
import { atFace, isMasonry, rockAt, rockHolds } from "./mining";
import { isDeepFall } from "./rubble";

export const HP_PER_BLOW = ATTACKS.golemPunch.damage;

export interface Structure {
  name: string;
  /** Left, of how many. Absent: `state` says why there is none to give. */
  hp?: [number, number];
  state?: string;
}

const NAME_OF = new Map(Object.values(WALLS).map((r) => [r.style, r.name]));
const HOLDS = "CANNOT BE BROKEN";
/** What else stands up to a wall's height and is none. */
const OTHERS: Partial<Record<number, Structure>> = {
  [T.CRACKED]: { name: "CRACKED WALL", state: "CRUMBLING" },
  [T.LOCKED]: { name: "LOCKED DOOR", state: HOLDS },
  [T.PILLAR]: { name: "STONE PILLAR", state: HOLDS },
  [T.BARS]: { name: "IRON BARS", state: HOLDS },
  [T.THICKET]: { name: "THICKET", state: HOLDS },
  [T.FRONT]: { name: "WALL", state: HOLDS },
};
const FABRIC = { door: "DOOR", window: "WINDOW", glass: "GLASS FRONT" } as const;

/** The wall, or what stands in for one, on a tile. Null: open ground. */
export function structureAt(area: Area, tx: number, ty: number): Structure | null {
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return null;
  const t = area.tile(tx, ty), i = ty * area.w + tx, done = area.tileDmg.get(i) ?? 0;
  const work = (name: string, of: number): Structure => ({ name, hp: [Math.max(0, of - done) * HP_PER_BLOW, of * HP_PER_BLOW] });
  const built = area.wallAt(tx, ty);
  if (built) return { name: RECIPES[built.recipe ?? ""]?.name ?? NAME_OF.get(area.style[i]) ?? "WALL", hp: [hpLeft(built), maxHpOf(built.kind)] };
  const house = fabricAt(area, tx, ty);
  if (house) {
    const own = NAME_OF.get(area.style[i]) ?? NAME_OF.get(houseWS(ALL_BUILDINGS[house.house.art]?.wall)) ?? "HOUSE WALL";
    return work(house.what === "wall" ? own : FABRIC[house.what], house.work);
  }
  if (t === T.RUBBLE) return isDeepFall(area, tx, ty) ? { name: "FALLEN STONE", state: HOLDS } : work("FALLEN STONE", RUBBLE_HP);
  const rock = rockAt(area, tx, ty);
  if (rock) {
    // (what is in the rock is known where it shows)
    const name = rock.lode && atFace(area, tx, ty) ? LODES[rock.lode].name : isMasonry(area.style[i]) ? NAME_OF.get(area.style[i]) ?? "STONE WALL" : "ROCK";
    return rockHolds(area, tx, ty) === "edge" ? { name, state: HOLDS } : work(name, rock.work);
  }
  if (t === T.WALL) return { name: NAME_OF.get(area.style[i]) ?? "WALL", state: HOLDS };
  return OTHERS[t] ?? null;
}
