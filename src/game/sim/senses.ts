// What an NPC can see (sim). Pure; any actor may use it.
//
// Someone sees a point if it is within their range, inside the cone their head points down (or so close that they
// notice it from any side), and nothing solid enough to hide it stands between: walls, building fronts, rock, thicket.
// Trees and furniture do not hide anything.
import type { SightDef } from "../content/reactions";
import { T, isOpaqueT } from "../content/tiles";
import type { Facing } from "../golem";
import type { Area } from "../world/area";

const AHEAD: Record<Facing, [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
/** Feet to the point the line is drawn between (px up). */
const LIFT = 3;
/** A building's street front lets lamplight by (content/tiles.ts) but nobody sees through it. */
const hides = (t: number) => isOpaqueT(t) || t === T.FRONT;

/** Would something solid enough to hide them stand where these feet are? */
export const hiddenAt = (area: Area, x: number, y: number) => hides(area.tileAtPx(x, y - LIFT));

/** Is there an unbroken line between two pairs of feet? */
export function clearLine(area: Area, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0, dy = y1 - y0, n = Math.ceil(Math.hypot(dx, dy) / 4);
  for (let i = 1; i < n; i++) if (hides(area.tileAtPx(x0 + dx * i / n, y0 - LIFT + dy * i / n))) return false;
  return true;
}

/** Can someone standing at `eye`, head towards `facing`, with sight `s`, see the feet at (x, y)? */
export function inSight(area: Area, eye: { x: number; y: number }, facing: Facing, s: SightDef, x: number, y: number): boolean {
  const dx = x - eye.x, dy = y - eye.y, d = Math.hypot(dx, dy);
  if (d > s.range) return false;
  if (d > s.near) {
    const [fx, fy] = AHEAD[facing];
    if ((dx * fx + dy * fy) / d < Math.cos((s.fov / 2) * Math.PI / 180) - 1e-9) return false;
  }
  return clearLine(area, eye.x, eye.y, x, y);
}

/** The outline of everything in view, for the debug overlay: how far each of `rays` directions reaches. */
export function sightOutline(area: Area, eye: { x: number; y: number }, facing: Facing, s: SightDef, rays = 48): { x: number; y: number }[] {
  const [fx, fy] = AHEAD[facing], mid = Math.atan2(fy, fx), half = (s.fov / 2) * Math.PI / 180;
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < rays; i++) {
    const a = -Math.PI + (i + 0.5) / rays * Math.PI * 2;
    const reach = Math.abs(a) <= half ? s.range : s.near;
    const ux = Math.cos(mid + a), uy = Math.sin(mid + a);
    let r = 0;
    while (r < reach && !hides(area.tileAtPx(eye.x + ux * (r + 4), eye.y - LIFT + uy * (r + 4)))) r += 4;
    out.push({ x: eye.x + ux * Math.min(r, reach), y: eye.y + uy * Math.min(r, reach) });
  }
  return out;
}
