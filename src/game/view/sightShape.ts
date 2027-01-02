// The ground golem vision covers, as a shape (presentation; no DOM but the canvas it is painted on).
//
// The golem sees as far as its light reaches, and no further than whatever stands in the way. So what it sees is no circle:
// it fills the room, runs out through the doorway as a wedge, and stops at the walls. Rays go out from the golem's light
// all round, through the tiles; how far each one gets is the shape, and the overlay draws everything by it: the ground that
// is clear, the sweep, the pulses, the line round it.
//
// A wall is seen, not seen past: a ray that meets one goes on through its thickness, and over its top where that stands over
// the ground behind (content/tiles.ts: THE SHAPE OF A WALL), so walls are clear right up to and including their far edge.
// Which THINGS are in sight is a rule of play and goes by light.ts: lightReaches, from the same place and as far.
import { TS, WALL_RISE, isOpaqueT, isWallMassT, wallRises } from "../content/tiles";
import { BAYER, type TileGrid } from "../light";
import { makeCanvas } from "../util";

/** Rays all round: about one for each pixel of the rim at the widest the golem's light gets. */
export const RAYS = 1024;
const COS = new Float64Array(RAYS), SIN = new Float64Array(RAYS);
for (let i = 0; i < RAYS; i++) { const a = ((i + 0.5) / RAYS) * Math.PI * 2; COS[i] = Math.cos(a); SIN[i] = Math.sin(a); }
/** The ray that goes the way of (dx, dy). */
export const rayOf = (dx: number, dy: number) => { const a = Math.atan2(dy, dx) / (Math.PI * 2); return Math.floor((a < 0 ? a + 1 : a) * RAYS) % RAYS; };

const opaque = (g: TileGrid, tx: number, ty: number) => tx < 0 || ty < 0 || tx >= g.w || ty >= g.h || isOpaqueT(g.grid[ty * g.w + tx]);
/** Part of a wall, whether or not it stops the sight: the windows in it go with the rest. */
const inWall = (g: TileGrid, tx: number, ty: number) => opaque(g, tx, ty) || isWallMassT(g.grid[ty * g.w + tx]);
/** Is this a wall with open ground beside it, or round a corner from it? What is further in than that is the mass of the stone. */
function skin(g: TileGrid, tx: number, ty: number): boolean {
  if (!inWall(g, tx, ty)) return false;
  for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) if (!inWall(g, x, y)) return true;
  return false;
}

/** How far a ray gets from (ox, oy), going (dx, dy), before something stops it; `far` at most. */
function cast(g: TileGrid, ox: number, oy: number, dx: number, dy: number, far: number): number {
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ax = Math.abs(dx), ay = Math.abs(dy);
  let tx = Math.floor(ox / TS), ty = Math.floor(oy / TS);
  let nx = ((dx > 0 ? (tx + 1) * TS - ox : ox - tx * TS)) / ax, ny = ((dy > 0 ? (ty + 1) * TS - oy : oy - ty * TS)) / ay;
  // `end`: where the wall it has gone into will stop it. `top`: it is out at the back of that, over what the wall hides
  let end = -1, top = false;
  for (;;) {
    const down = ny < nx, d = down ? ny : nx;
    if (d >= far) return end < 0 ? far : Math.min(end, far);
    if (end >= 0 && d >= end) return end;
    if (down) { ty += sy; ny += TS / ay; } else { tx += sx; nx += TS / ax; }
    // (into a wall, and as deep as it is thick; going north, its top where that stands over the ground behind)
    if (end < 0) { if (opaque(g, tx, ty)) end = d + (down ? (dy < 0 && wallRises(g, tx, ty) ? TS + WALL_RISE : TS) / ay : TS / ax); }
    else if (top) { if (!wallRises(g, tx, ty + 1)) return d; }
    else if (!skin(g, tx, ty)) {
      if (!down || dy > 0 || !wallRises(g, tx, ty + 1)) return d;
      top = true; end = Math.min(end, d + WALL_RISE / ay);
    }
  }
}

// ---------------------------------------------------------------- how it is painted
/** The tint laid over what is seen and over what is not, and how strong each is. Light, both: it is a reading, not a mask. */
const SEEN = [26, 78, 92, 0.1] as const, UNSEEN = [5, 11, 20, 0.36] as const;
/** The line round the shape, where something stops the sight, and the marks a tile apart over the ground that is read. */
const LINE = [150, 236, 250, 0.42] as const, MARK = [150, 236, 250, 0.3] as const;
/** Where nothing stops it, it gives out by degrees over this many px. */
const FADE = 16;
const word = (c: readonly [number, number, number, number]) => ((Math.round(c[3] * 255) << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
const SEEN_W = word(SEEN), UNSEEN_W = word(UNSEEN), LINE_W = word(LINE), MARK_W = word(MARK);
export const UNSEEN_CSS = `rgba(${UNSEEN[0]},${UNSEEN[1]},${UNSEEN[2]},${UNSEEN[3]})`;

/** For every pixel of a square round the golem: which ray goes there, and how far off it is. Kept for the reach in use. */
let polar: { R: number; ray: Uint16Array; dist: Float32Array } | null = null;
function polarOf(R: number) {
  if (polar?.R === R) return polar;
  const s = R * 2 + 1, ray = new Uint16Array(s * s), dist = new Float32Array(s * s);
  for (let y = 0, k = 0; y < s; y++) for (let x = 0; x < s; x++, k++) { ray[k] = rayOf(x - R, y - R); dist[k] = Math.hypot(x - R, y - R); }
  return (polar = { R, ray, dist });
}

export class SightShape {
  /** Where it is seen from (area px), and how far at most. */
  x = 0; y = 0; R = 0;
  /** How far each ray gets, in px. */
  readonly reach = new Float32Array(RAYS);
  private of: TileGrid | null = null;
  private rev = -1;
  private ver = 0;
  private painted = "";
  private pic: { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData; px: Uint32Array; inside: Uint8Array } | null = null;

  /** Cast it again, if anything it depends on has changed: the golem has moved, its light reaches another way, a door has opened. */
  trace(area: TileGrid & { layoutRevision?: number }, x: number, y: number, rad: number) {
    const R = Math.round(rad), rev = area.layoutRevision ?? 0;
    let cx = Math.round(x), cy = Math.round(y);
    // (up against a wall, the light is at a height where the wall already is: it is seen from the ground before it)
    const t = Math.floor(cx / TS), ty = Math.floor(cy / TS);
    if (isOpaqueT(area.grid[ty * area.w + t]) && !isOpaqueT(area.grid[(ty + 1) * area.w + t])) cy = (ty + 1) * TS;
    if (area === this.of && rev === this.rev && cx === this.x && cy === this.y && R === this.R) return;
    this.of = area; this.rev = rev; this.x = cx; this.y = cy; this.R = R; this.ver++;
    for (let i = 0; i < RAYS; i++) this.reach[i] = cast(area, cx + 0.5, cy + 0.5, COS[i], SIN[i], R);
  }

  /** Is this point of the area in it? */
  sees(x: number, y: number): boolean {
    const dx = Math.floor(x) - this.x, dy = Math.floor(y) - this.y;
    return Math.hypot(dx, dy) <= this.reach[rayOf(dx, dy)];
  }

  /**
   * Pixels of everything at `r` from the golem that is in sight, as one path: a front running out through the rooms. With
   * `dash` and `gap`, broken up; `rim`: only where the sight runs out of itself, and nothing stops it.
   */
  arc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, step = 1, dash = 0, gap = 0, phase = 0, rim = false) {
    if (r < 1) return;
    const n = Math.max(8, Math.ceil((Math.PI * 2 * r) / step)), period = dash + gap;
    for (let i = 0; i < n; i++) {
      if (period) { const s = (((i * step + phase) % period) + period) % period; if (s >= dash) continue; }
      const ray = Math.floor((i / n) * RAYS);
      if (rim ? this.reach[ray] < this.R - 0.5 : this.reach[ray] < r) continue;
      ctx.rect(Math.round(cx + COS[ray] * r), Math.round(cy + SIN[ray] * r), 1, 1);
    }
  }

  /**
   * The picture of it, `2R + 1` px square with the golem in the middle: what is within `front` of the golem and in sight
   * is clear, and all else dimmed (UNSEEN_CSS beyond its edges). Painted again only when the shape or the front has moved.
   */
  picture(front: number): HTMLCanvasElement {
    const { R, reach } = this, s = R * 2 + 1, f = Math.min(R, Math.round(front * 2) / 2), key = `${this.ver}|${f}`;
    if (!this.pic || this.pic.c.width !== s) {
      const m = makeCanvas(s, s), img = m.ctx.createImageData(s, s);
      this.pic = { c: m.c, ctx: m.ctx, img, px: new Uint32Array(img.data.buffer), inside: new Uint8Array(s * s) };
      this.painted = "";
    }
    const { c, ctx, img, px, inside } = this.pic;
    if (key === this.painted) return c;
    this.painted = key;
    const { ray, dist } = polarOf(R), x0 = this.x - R, y0 = this.y - R;
    for (let k = 0; k < px.length; k++) { const d = dist[k]; inside[k] = d <= f && d <= reach[ray[k]] ? 1 : 0; }
    for (let y = 0, k = 0; y < s; y++) for (let x = 0; x < s; x++, k++) {
      if (!inside[k]) { px[k] = UNSEEN_W; continue; }
      const d = dist[k], out = (d - (R - FADE)) / FADE;
      // where nothing is in the way it thins out, in the lighting's own dither; a line where something is
      if (out > 0 && out * out > BAYER[((y + y0) & 3) * 4 + ((x + x0) & 3)]) { px[k] = UNSEEN_W; continue; }
      const edge = d < f - 1 && ((x > 0 && !inside[k - 1]) || (x < s - 1 && !inside[k + 1]) || (y > 0 && !inside[k - s]) || (y < s - 1 && !inside[k + s]));
      px[k] = edge ? LINE_W : ((x + x0) & 15) === 0 && ((y + y0) & 15) === 0 && d > 10 ? MARK_W : SEEN_W;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }
}
