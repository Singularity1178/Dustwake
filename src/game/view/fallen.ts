// A dead body in the world (presentation): on the ground, under everything that walks, with a soft shadow round it. For
// the moment after the blow that killed them it is seen to drop: from the height of a stagger, a small bounce, and
// still, flashing as any struck body does (view/hitFx.ts). What it looks like is corpseArt.ts.
import { corpseSprite } from "../corpseArt";
import type { Corpse } from "../sim/corpses";
import { drawHit, type Hit } from "./hitFx";

/** How far off the ground a body is `t` seconds after the blow (px). */
export function dropAt(t: number): number {
  if (t < 0.14) return 9 * (1 - (t / 0.14) ** 2);
  const k = (t - 0.14) / 0.12;
  return k < 1 ? 2.4 * 4 * k * (1 - k) : 0;
}

export function drawFallen(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, c: Corpse, camX: number, camY: number, hit: Hit | undefined) {
  const s = corpseSprite(c), x = Math.round(c.x - camX), y = Math.round(c.y - camY);
  sc.fillStyle = "rgba(0,0,0,0.26)";
  sc.fillRect(x - 13, y - 7, 26, 10); sc.fillRect(x - 11, y - 9, 22, 14);
  const put = (a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, px: number, py: number) => { a.drawImage(s.a, px - s.ax, py - s.ay); e.drawImage(s.e, px - s.ax, py - s.ay); };
  if (hit) drawHit(sc, ec, x, y - Math.round(dropAt(hit.t)), hit, put); else put(sc, ec, x, y);
}
