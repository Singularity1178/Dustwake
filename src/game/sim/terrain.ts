// The ground under a walker: how fast it goes there and what a way across it costs (content/terrain.ts).
// Pure sim. Both come from the floor style and the area's worn paths alone, neither of which changes in play, so
// the answers are the same whenever they are asked: navigation may keep them, and a replay or a load agrees.
import { TS, FS } from "../content/tiles";
import { GROUND, GROUND_OF, LANE_RUN, TRAIL_REACH, type Ground } from "../content/terrain";
import type { Area } from "../world/area";

const trodden = new WeakMap<Area, Set<number> | null>();

/** The tiles the area's worn paths run over (null: it has none). Worked out once. */
function pathTiles(area: Area): Set<number> | null {
  let set = trodden.get(area);
  if (set !== undefined) return set;
  set = area.trails?.length ? new Set<number>() : null;
  for (const t of area.trails ?? []) for (let i = 1; i < t.pts.length; i++) {
    const a = t.pts[i - 1], b = t.pts[i], dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy || 1;
    const most = Math.max(a.r, b.r, TRAIL_REACH.min) + TRAIL_REACH.more;
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - most) / TS)), x1 = Math.min(area.w - 1, Math.floor((Math.max(a.x, b.x) + most) / TS));
    const y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - most) / TS)), y1 = Math.min(area.h - 1, Math.floor((Math.max(a.y, b.y) + most) / TS));
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const cx = tx * TS + TS / 2, cy = ty * TS + TS / 2;
      const u = Math.max(0, Math.min(1, ((cx - a.x) * dx + (cy - a.y) * dy) / len2));
      const reach = Math.max(a.r + (b.r - a.r) * u, TRAIL_REACH.min) + TRAIL_REACH.more;
      if (Math.hypot(cx - a.x - dx * u, cy - a.y - dy * u) <= reach) set!.add(ty * area.w + tx);
    }
  }
  trodden.set(area, set);
  return set;
}

/** The going on tile `k` (a row-major index inside the area). */
function goingAt(area: Area, k: number): Ground {
  const g = GROUND_OF[area.style[k]] ?? GROUND.paved;
  return g !== GROUND.paved && pathTiles(area)?.has(k) ? GROUND.path : g;
}

/**
 * The share of its pace a walker makes with its feet at (x, y): 1 on paving and floors, a little under on earth, turf,
 * leaves and mud. Multiply a walking speed by it.
 */
export function groundSpeed(area: Area, x: number, y: number): number {
  // (a body's feet are at the bottom of its box: read a hair above them, as the path planner places them)
  const tx = Math.floor(x / TS), ty = Math.floor((y - 3) / TS);
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return 1;
  return goingAt(area, ty * area.w + tx).speed;
}

const bare = (s: number) => s === FS.DIRT || s === FS.EARTH;

/** Does the earth at tile `k` run on unbroken for LANE_RUN tiles along its row or its column? */
function inLane(area: Area, k: number): boolean {
  const { w, h, style } = area, x = k % w, y = (k - x) / w;
  let run = 1;
  for (let i = x - 1; i >= 0 && run < LANE_RUN && bare(style[y * w + i]); i--) run++;
  for (let i = x + 1; i < w && run < LANE_RUN && bare(style[y * w + i]); i++) run++;
  if (run >= LANE_RUN) return true;
  run = 1;
  for (let j = y - 1; j >= 0 && run < LANE_RUN && bare(style[j * w + x]); j--) run++;
  for (let j = y + 1; j < h && run < LANE_RUN && bare(style[j * w + x]); j++) run++;
  return run >= LANE_RUN;
}

/** What a step onto tile `k` counts for when a way is planned (content/terrain.ts: Ground.cost). */
export function groundCost(area: Area, k: number): number {
  const g = goingAt(area, k);
  return g === GROUND.earth && inLane(area, k) ? GROUND.path.cost : g.cost;
}
