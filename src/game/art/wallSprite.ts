// A wall as a sprite: what the build menu shows, and what its blueprint is drawn from (art/blueprints.ts). Cut from the
// very bake that puts walls on the ground (tiles.ts), so a plan is the wall it will be. Presentation only.
//
// `v` is the wall's style, and in the bits above it which of its four neighbours are wall too (WALL_JOINS): a plan in a run
// is drawn joined to the rest of it, plans and walls alike (view/wallPlans.ts).
import { T, TS, FS, WALL_RISE } from "../content/tiles";
import { makeCanvas, type Sprite } from "../util";
import { wallImage, type BakeSource } from "./tiles";

export const WALL_JOINS = { n: 256, e: 512, s: 1024, w: 2048 } as const;

export function wallSprite(v: number): Sprite {
  const style = v & 255, W = 3, H = 5, grid = new Uint8Array(W * H).fill(T.FLOOR), st = new Uint8Array(W * H).fill(FS.FLAG);
  const put = (x: number, y: number) => { grid[y * W + x] = T.WALL; st[y * W + x] = style; };
  put(1, 2);
  if (v & WALL_JOINS.n) put(1, 1);
  if (v & WALL_JOINS.s) put(1, 3);
  if (v & WALL_JOINS.e) put(2, 2);
  if (v & WALL_JOINS.w) put(0, 2);
  const m: BakeSource = { w: W, h: H, grid, style: st, decals: [] };
  const A = makeCanvas(TS, TS + WALL_RISE), E = makeCanvas(TS, TS + WALL_RISE), img = A.ctx.createImageData(TS, TS + WALL_RISE);
  wallImage(m, 1, 2, img.data);
  A.ctx.putImageData(img, 0, 0);
  E.ctx.fillStyle = "#000"; E.ctx.fillRect(0, 0, TS, TS + WALL_RISE);
  // (its prop is anchored where any floor prop is: 2 px up from the foot of its tile)
  return { a: A.c, e: E.c, w: TS, h: TS + WALL_RISE, ax: TS / 2, ay: TS + WALL_RISE - 2 };
}
