// The discovery fog (Settings > Game): in the halls, ground the golem has never seen is solid black. Ground it has
// seen is drawn as it always is, whether or not the golem can see it now. Presentation only.
import { TS } from "../content/tiles";
import type { World } from "../world/world";
import type { Area } from "../world/area";

/** Where discovery applies. Everywhere else is drawn as usual, whatever the setting. */
export const fogArea = (area: string) => area === "dungeon";

/** Is the px point under the fog? (Only meaningful while the setting is on.) */
export function hiddenAt(w: World, area: Area, x: number, y: number): boolean {
  if (!fogArea(area.id)) return false;
  const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return true;
  return !w.explored.get(area.id)?.[ty * area.w + tx];
}

/** Black over every unseen tile of the view, a run of tiles at a time. */
export function drawDiscoveryFog(ctx: CanvasRenderingContext2D, w: World, area: Area, camX: number, camY: number, vw: number, vh: number) {
  if (!fogArea(area.id)) return;
  const seen = w.explored.get(area.id);
  const tx0 = Math.floor(camX / TS), tx1 = Math.floor((camX + vw - 1) / TS), ty0 = Math.floor(camY / TS), ty1 = Math.floor((camY + vh - 1) / TS);
  const dark = (tx: number, ty: number) => tx < 0 || ty < 0 || tx >= area.w || ty >= area.h || !seen?.[ty * area.w + tx];
  ctx.fillStyle = "#000";
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    if (!dark(tx, ty)) continue;
    const from = tx;
    while (tx < tx1 && dark(tx + 1, ty)) tx++;
    ctx.fillRect(from * TS - camX, ty * TS - camY, (tx - from + 1) * TS, TS);
  }
}
