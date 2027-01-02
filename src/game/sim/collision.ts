// Collision queries shared by locomotion, drop placement, travel arrival and
// build placement. Pure sim.
//
// Props are looked up through the area's collision buckets (world/area.ts:
// blockedBy), so a query costs what stands near the box, not what stands in the
// whole area: the overworld holds thousands of props and is meant to grow.
import { TS, isSolidT } from "../content/tiles";
import { HARVEST } from "../content/harvest";
import { propDef } from "../content/props";
import { isBarePlan } from "../content/build";
import type { Area, PropInst } from "../world/area";
import type { Actor, World } from "../world/world";
import { solidActors } from "../world/presence";
import { actorDef } from "../content/actors";
import { houseAt, houseUnder } from "../world/houses";
import type { Box } from "./reach";

/** Every actor has its definition's body, centred on x and ending at its feet. */
export function actorBox(a: Actor): Box | null {
  // townsfolk (and the labour golems) are soft: they step out of the way themselves and never block anyone (sim/folk.ts)
  if (a.kind === "folk" || a.kind === "keeper" || a.kind === "hauler" || a.kind === "slime" || a.kind === "wildlife" || a.kind === "skeleton" || a.kind === "beast" || a.kind === "rig") return null;
  const [w, h] = actorDef(a).body.box;
  return [a.x - w / 2, a.y - h, a.x + w / 2, a.y];
}

/**
 * Blocking bodies of the actors in an area, except one (usually the mover). `soft`: those to leave out because the
 * mover meets them as it meets townsfolk (the golem and a powered worker: sim/bodies.ts).
 */
export function actorBoxes(w: World, areaId: string, except?: string, soft?: (a: Actor) => boolean): Box[] {
  const out: Box[] = [];
  for (const a of solidActors(w)) {
    if (a.area !== areaId || a.id === except || soft?.(a)) continue;
    const b = actorBox(a);
    if (b) out.push(b);
  }
  return out;
}

/** Does this prop currently block movement / placement? (A blueprint does once it has been begun; until then it is walked over.) */
export const propBlocks = (p: PropInst) => !!p.box && !(p.taken && HARVEST[p.kind]?.clearBox) && !(propDef(p.kind).openBox && !p.open) && !(propDef(p.kind).shutBox && p.open) && !isBarePlan(p);

/** Is a golem-sized box (10x5 px, feet at x,y) free of solid tiles, props and the given actor bodies? */
export function boxFree(area: Area, x: number, y: number, bodies: readonly Box[] = [], size: readonly [number, number] = [10, 5]) {
  const x0 = x - size[0] / 2, x1 = x + size[0] / 2, y0 = y - size[1], y1 = y;
  for (let ty = Math.floor(y0 / TS); ty <= Math.floor((y1 - 0.01) / TS); ty++)
    for (let tx = Math.floor(x0 / TS); tx <= Math.floor((x1 - 0.01) / TS); tx++) {
      if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return false;
      if (isSolidT(area.grid[ty * area.w + tx])) return false;
    }
  if (area.blockedBy(x0, y0, x1, y1, propBlocks)) return false;
  for (const b of bodies) if (x1 > b[0] && x0 < b[2] && y1 > b[1] && y0 < b[3]) return false;
  return true;
}

/**
 * Nearest free standing spot to (x, y): the spot itself, else rings of
 * candidates 8 px apart in a fixed order. Deterministic; null if nothing free
 * within ~6 tiles. What is on the other side of a house's wall is not near,
 * however few px off it is: from a room only that room's own floor is offered,
 * from the street only the street (from inside a wall itself, either).
 */
export function nearestFree(area: Area, x: number, y: number, bodies: readonly Box[] = [], size: readonly [number, number] = [10, 5]): { x: number; y: number } | null {
  if (boxFree(area, x, y, bodies, size)) return { x, y };
  const near = houseUnder(area, x, y), room = houseAt(area, x, y), either = !!near && !room;
  for (let r = 1; r <= 12; r++) {
    for (let i = -r; i <= r; i++)
      for (const [dx, dy] of [[i, r], [i, -r], [r, i], [-r, i]] as [number, number][]) {
        const px = x + dx * 8, py = y + dy * 8;
        if (boxFree(area, px, py, bodies, size) && (either || houseAt(area, px, py) === room)) return { x: px, y: py };
      }
  }
  return null;
}
