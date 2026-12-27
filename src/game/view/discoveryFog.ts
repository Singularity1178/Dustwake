// The discovery fog (Settings > Game): in the halls, ground the golem has never seen is solid black,
// and the fog's edge drifts a little way onto what has been seen. Ground it has
// seen is drawn as it always is, whether or not the golem can see it now. Presentation only.
import { TS } from "../content/tiles";
import { makeCanvas } from "../util";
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

/** Px across one cell of the fog picture: chunky enough to sit with the pixel art. */
const CELL = 2;
/** How far the fog's edge creeps onto seen ground (px): from `REACH_MIN` to `REACH_MIN + REACH_VAR`, by the noise. Never over a tile. */
const REACH_MIN = 4, REACH_VAR = 12;
/** The haze in the thin of the fog. Unseen ground is pure black. */
const HAZE = [58, 62, 86] as const;
/** 4x4 ordered dither, and the steps of thickness it is cut into. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const STEPS = 8;

/** Smooth noise, 0..1, that repeats every 256 cells. */
const NOISE = (() => {
  const at = (x: number, y: number) => { const n = Math.sin((x & 31) * 127.1 + (y & 31) * 311.7) * 43758.5453; return n - Math.floor(n); };
  const out = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const i = x >> 3, j = y >> 3, fx = (x & 7) / 8, fy = (y & 7) / 8, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    out[y * 256 + x] = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }
  return out;
})();
const noise = (x: number, y: number) => NOISE[((y & 255) << 8) | (x & 255)];

/**
 * The fog's picture into `data` (RGBA, `cw` x `ch` cells), whose first cell is at cell (cx0, cy0) of the area, at time
 * `t`. A cell of an unseen tile is solid black. A cell of a seen tile next to one is hazed by how near the unseen
 * ground is, against a reach that drifts with the noise, so the edge billows and no tile's square shows.
 */
export function paintFog(data: Uint8ClampedArray, cw: number, ch: number, cx0: number, cy0: number, t: number, dark: (tx: number, ty: number) => boolean) {
  data.fill(0);
  const per = TS / CELL, near: number[] = [];
  for (let ty = Math.floor(cy0 / per); ty * per < cy0 + ch; ty++) for (let tx = Math.floor(cx0 / per); tx * per < cx0 + cw; tx++) {
    const unseen = dark(tx, ty);
    near.length = 0;
    if (!unseen) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && dark(tx + dx, ty + dy)) near.push(dx, dy);
      if (!near.length) continue;
    }
    for (let j = 0; j < per; j++) for (let i = 0; i < per; i++) {
      const cx = tx * per + i, cy = ty * per + j, x = cx - cx0, y = cy - cy0;
      if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
      const o = (y * cw + x) * 4;
      if (unseen) { data[o + 3] = 255; continue; }
      // px from the middle of this cell to the nearest unseen tile
      const px = (i + 0.5) * CELL, py = (j + 0.5) * CELL;
      let d = TS;
      for (let k = 0; k < near.length; k += 2) {
        const ex = near[k] < 0 ? px : near[k] > 0 ? TS - px : 0, ey = near[k + 1] < 0 ? py : near[k + 1] > 0 ? TS - py : 0;
        d = Math.min(d, Math.sqrt(ex * ex + ey * ey));
      }
      // two layers of noise sliding across each other
      const n = (noise(cx + Math.floor(t * 3), cy + Math.floor(t)) + noise(cx * 2 - Math.floor(t * 2), cy * 2 + Math.floor(t * 3))) / 2;
      const reach = REACH_MIN + REACH_VAR * Math.min(1, Math.max(0, n * 2 - 0.5));
      const thick = Math.max(0, 1 - d / reach);
      const a = Math.min(STEPS, Math.floor(thick * (2 - thick) * STEPS + BAYER[(cy & 3) * 4 + (cx & 3)])) / STEPS;
      if (!a) continue;
      const haze = (1 - a) * Math.min(1, n * 1.6);
      data[o] = HAZE[0] * haze; data[o + 1] = HAZE[1] * haze; data[o + 2] = HAZE[2] * haze; data[o + 3] = a * 255;
    }
  }
}

/** The fog picture's canvas, kept while the view is the same size. */
let sheet: { cv: ReturnType<typeof makeCanvas>; img: ImageData } | null = null;

/** The fog over the view: black on unseen ground, with a soft, drifting edge (paintFog). */
export function drawDiscoveryFog(ctx: CanvasRenderingContext2D, w: World, area: Area, camX: number, camY: number, vw: number, vh: number, t: number) {
  if (!fogArea(area.id)) return;
  const seen = w.explored.get(area.id);
  const dark = (tx: number, ty: number) => tx < 0 || ty < 0 || tx >= area.w || ty >= area.h || !seen?.[ty * area.w + tx];
  // (the cells are fixed to the ground, not the screen, so the fog does not swim as the camera moves)
  const cx0 = Math.floor(camX / CELL), cy0 = Math.floor(camY / CELL), cw = Math.ceil(vw / CELL) + 1, ch = Math.ceil(vh / CELL) + 1;
  if (!sheet || sheet.cv.c.width !== cw || sheet.cv.c.height !== ch) {
    const cv = makeCanvas(cw, ch);
    sheet = { cv, img: cv.ctx.createImageData(cw, ch) };
  }
  paintFog(sheet.img.data, cw, ch, cx0, cy0, t, dark);
  sheet.cv.ctx.putImageData(sheet.img, 0, 0);
  ctx.drawImage(sheet.cv.c, cx0 * CELL - camX, cy0 * CELL - camY, cw * CELL, ch * CELL);
}
