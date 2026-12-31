// The discovery fog (Settings > Game): in the halls, what the golem has never seen is pure black, and what it has seen
// fades smoothly into it. It is the absence of sight, not a thing in the room: no colour, no texture, no motion of its
// own. Presentation only; docs/sim/vision.md#discovery-fog has the rules it keeps to.
import { TS, WALL_RISE, wallRises } from "../content/tiles";
import { isUnderground } from "../content/levels";
import { BAYER } from "../light";
import { blocksSight } from "../sim/explore";
import type { World } from "../world/world";
import type { Area } from "../world/area";

/** Where discovery applies: under the ground, on any level of it. Everywhere else is drawn as usual, whatever the setting. */
export const fogArea = isUnderground;

/** Is the px point under the fog? (Only meaningful while the setting is on.) */
export function hiddenAt(w: World, area: Area, x: number, y: number): boolean {
  if (!fogArea(area.id)) return false;
  const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return true;
  return !w.explored.get(area.id)?.[ty * area.w + tx];
}

/** How far past the edge of the screen the golem sees (px), so that what scrolls into view has already come out of the dark. */
export const SIGHT_PAST = 5 * TS;

/** Px across one cell the sight is worked out in. (Read back between cells for every world pixel, so no cell shows.) */
export const CELL = 4;
const PER = TS / CELL;
/** How softly seen ground gives way to unseen ground in the same room (px, a gaussian's width). */
const GROUND_SOFT = 15;
/** Rock round a seen room is seen whole this far in (px), and is lost in the dark by the second. */
const ROCK_CLEAR = 10, ROCK_FAR = 88, ROCK_BLUR = 26;
/**
 * Sight begins at the first of these shares and is whole at the second (rock: the third, so a wall is clear sooner). A straight edge reads a half, so the fade lies
 * on the seen side of it but for its last, near-black few px (without which a thin line of sight would be lost).
 */
const SEEN_FROM = 0.35, SEEN_WHOLE = 0.97, ROCK_WHOLE = 0.9;
/** The slowness of a reveal (s) at the golem's feet, what each px further off adds to it, and the most it comes to. */
const EASE = 0.17, EASE_PX = 0.0009, EASE_MOST = 0.42;

/**
 * How far the fade is dithered, at its middle, with the pattern the light bands are cut with. The rock is drawn in the
 * last few levels above black, where a bare fade would end in an outline.
 */
const GRAIN = 0.2;

/** The least time from working out one discovery to the next (s): walking makes them on nearly every frame, and the easing hides the wait. */
const REST = 0.22;

const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

interface Box { x0: number; y0: number; x1: number; y1: number }

/** One side of a gaussian `soft` px wide, in cells of `cell` px. */
function kernel(soft: number, reach: number, cell = CELL): Float64Array {
  const s = soft / cell, k = new Float64Array(Math.ceil(reach / cell) + 1);
  let sum = 0;
  for (let i = 0; i < k.length; i++) { k[i] = Math.exp(-(i * i) / (2 * s * s)); sum += i ? k[i] * 2 : k[i]; }
  return k.map((v) => v / sum);
}
/**
 * The blurs by which rock is shared between the seen and unseen ground round it: their widths (px, each twice the last)
 * and weights. Together they fall off about as a power of the distance, so whatever the thickness of the rock the
 * share changes over a like part of it: crisp in a thin wall, gradual in a thick one. All but the first are so soft
 * that they are worked out in cells twice the size (an eighth of the work).
 */
const ROCK = [6.5, 13, ROCK_BLUR].map((soft, i) => ({ k: kernel(soft, Math.min(ROCK_FAR, soft * 4.5), i ? CELL * 2 : CELL), half: i > 0, by: (6.5 / soft) ** 2.5 }));

/** `src` (w x h) blurred by a kernel, worked out for the box (x0, y0)-(x1, y1) of it. Nothing lies past its edges. */
function blur(src: Float64Array, w: number, h: number, k: Float64Array, { x0, y0, x1, y1 }: Box): Float64Array {
  const bw = x1 - x0, r = k.length - 1, mid = new Float64Array(bw * h), out = new Float64Array(w * h), some = new Uint8Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = src[y * w + x];
    if (!v) continue;
    some[y] = 1;
    const o = y * bw - x0, end = Math.min(x1 - 1, x + r);
    for (let i = Math.max(x0, x - r); i <= end; i++) mid[o + i] += v * k[i < x ? x - i : i - x];
  }
  for (let y = y0; y < y1; y++) for (let j = Math.max(0, y - r), end = Math.min(h - 1, y + r); j <= end; j++) {
    if (!some[j]) continue;
    const c = k[Math.abs(j - y)], o = y * w + x0, f = j * bw;
    for (let x = 0; x < bw; x++) out[o + x] += mid[f + x] * c;
  }
  return out;
}

/** The same for a wide kernel in cells twice the size: `src` (w and h even) halved, blurred, and read back between them. */
function wideBlur(src: Float64Array, w: number, h: number, k: Float64Array, b: Box): Float64Array {
  const hw = w / 2, hh = h / 2, small = new Float64Array(hw * hh), out = new Float64Array(w * h);
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const i = y * 2 * w + x * 2; small[y * hw + x] = (src[i] + src[i + 1] + src[i + w] + src[i + w + 1]) / 4; }
  const v = blur(small, hw, hh, k, { x0: Math.max(0, (b.x0 >> 1) - 1), y0: Math.max(0, (b.y0 >> 1) - 1), x1: Math.min(hw, (b.x1 >> 1) + 2), y1: Math.min(hh, (b.y1 >> 1) + 2) });
  for (let y = b.y0; y < b.y1; y++) {
    // (a cell lies a quarter of a big one from the middle of its own, toward the next)
    const n = y >> 1, near = n * hw, far = Math.min(hh - 1, Math.max(0, n + (y & 1 ? 1 : -1))) * hw;
    for (let x = b.x0; x < b.x1; x++) {
      const m = x >> 1, o = Math.min(hw - 1, Math.max(0, m + (x & 1 ? 1 : -1)));
      out[y * w + x] = (v[near + m] * 9 + (v[near + o] + v[far + m]) * 3 + v[far + o]) / 16;
    }
  }
  return out;
}

/** The share of a gaussian lying past `d` widths (the tail of the normal curve): what a blurred straight edge reads, `d` out from it. */
function tail(d: number) {
  const t = 1 / (1 + 0.2316419 * d), p = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return 0.3989422804 * Math.exp((-d * d) / 2) * p;
}
/** How much of the rock is seen, by what its wide blur reads (0..0.5: a table over the distance it stands for). */
const FAR = (() => {
  const out = new Float32Array(1025).fill(1);
  let d = ROCK_FAR;
  for (let i = 0; i <= 1024; i++) {
    while (d > 0 && tail(d / ROCK_BLUR) < i / 2048) d -= 0.25;
    out[i] = 1 - smooth(ROCK_CLEAR, ROCK_FAR, d);
  }
  return out;
})();
const farAt = (v: number) => { const i = Math.min(1023, v * 2048), k = Math.floor(i); return FAR[k] + (FAR[k + 1] - FAR[k]) * Math.min(1, i - k); };

/** Cells that seen ground reaches into the rock round it. */
const REACH = Math.ceil(ROCK_FAR / CELL) + 4;
/** Steps of spreading that make GROUND_SOFT (each adds 2 x SPREAD to the square of its width, in cells). */
const SPREAD = 0.22, STEPS = Math.round((GROUND_SOFT / CELL) ** 2 / (2 * SPREAD));

/**
 * How well each place in an area is seen, 0..1, by cell: `to` is what it should be, `now` what is shown, easing there.
 *
 * Ground: whether it has been seen, spread softly over open ground only (never through a wall), and cut so that
 * the fade lies on the seen side. Rock: seen as the ground nearest to it is, so a wall is as clear as its room and the
 * rock between two rooms changes hands half way across, and less the deeper into the rock it lies. So rock and fallen
 * stone show all round a seen room, and an unseen one makes no outline in them.
 */
export class Sight {
  readonly cw: number;
  readonly ch: number;
  readonly to: Float32Array;
  readonly now: Float32Array;
  /** What `now` follows, itself following `to`: two steps of easing, so a reveal starts as gently as it ends. */
  private mid: Float32Array;
  private seen: Uint8Array;
  private solid: Uint8Array;
  /** Open ground with the top of a wall over its lower part (content/tiles.ts: wallRises): that part is rock. */
  private risen: Uint8Array;
  /** How well the ground is seen, for its own sake (0 in rock): kept, so a change is worked out only where it reaches. */
  private ground: Float64Array;
  /** Seconds since a discovery was last begun on. */
  private rest = REST;
  /** A discovery being worked out, a step a frame (the easing hides the wait), and the box it changes. */
  private job: { run: Generator<void>; box: Box } | null = null;
  /** The cells to be painted again: 1 for each that has moved since it last was. */
  private moved: Uint8Array;
  /** The cells still easing. */
  private busy: Box | null = null;

  /** `later`: nothing is worked out yet, and `settle` is to be run before it is looked at. */
  constructor(readonly w: number, readonly h: number, grid: ArrayLike<number>, seen: Uint8Array | undefined, later = false) {
    this.cw = w * PER; this.ch = h * PER;
    const n = this.cw * this.ch;
    this.to = new Float32Array(n); this.now = new Float32Array(n); this.mid = new Float32Array(n);
    this.ground = new Float64Array(n); this.moved = new Uint8Array(n).fill(1);
    this.seen = new Uint8Array(w * h); this.solid = new Uint8Array(w * h); this.risen = new Uint8Array(w * h);
    this.take(grid, seen);
    if (!later) for (const run = this.settle(); !run.next().done;);
  }

  /** Work all of it out from nothing, in steps, and show it as it is: nothing eases in. */
  *settle(): Generator<void> {
    const all = { x0: 0, y0: 0, x1: this.cw, y1: this.ch };
    yield* this.work(all, all);
    this.now.set(this.to); this.mid.set(this.to);
  }

  /**
   * Go on from where another sight of the same area had got to, where the two overlap: whatever was still easing in goes on
   * easing in. (dx, dy): the other's first cell, in this one's cells. `edge`: cells in from the other's sides that it could not be sure of.
   */
  takeOver(o: Sight, dx: number, dy: number, edge: number) {
    const b: Box = { x0: this.cw, y0: this.ch, x1: 0, y1: 0 };
    for (let y = Math.max(0, dy + edge); y < Math.min(this.ch, dy + o.ch - edge); y++) for (let x = Math.max(0, dx + edge); x < Math.min(this.cw, dx + o.cw - edge); x++) {
      const i = y * this.cw + x, j = (y - dy) * o.cw + x - dx;
      if (this.now[i] === o.now[j] && this.mid[i] === o.mid[j] && this.to[i] === o.to[j]) continue;
      this.now[i] = o.now[j]; this.mid[i] = o.mid[j]; this.to[i] = o.to[j]; this.moved[i] = 1;
      if (x < b.x0) b.x0 = x; if (x >= b.x1) b.x1 = x + 1; if (y < b.y0) b.y0 = y; b.y1 = y + 1;
    }
    this.busy = b.x1 > b.x0 ? b : null;
  }

  /** Note what has been seen and what is solid; the box of tiles that changed. */
  private take(grid: ArrayLike<number>, seen: Uint8Array | undefined): Box | null {
    const { w, h } = this;
    let b: Box | null = null;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const s = seen?.[i] ? 1 : 0, r = blocksSight(grid[i]) ? 1 : 0, t = !r && wallRises({ w, h, grid }, x, y + 1) ? 1 : 0;
      if (s === this.seen[i] && r === this.solid[i] && t === this.risen[i]) continue;
      this.seen[i] = s; this.solid[i] = r; this.risen[i] = t;
      if (!b) b = { x0: x, y0: y, x1: x + 1, y1: y + 1 };
      else { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x + 1); b.y1 = y + 1; }
    }
    return b;
  }

  /** Take in what has changed and ease on by `dt` s, from the golem at (gx, gy) px outward. The box of cells redrawn, if any. */
  update(grid: ArrayLike<number>, seen: Uint8Array | undefined, dt: number, gx: number, gy: number): Box | null {
    this.rest += dt;
    const c = this.job || this.rest < REST ? null : this.take(grid, seen);
    if (c) {
      this.rest = 0;
      const grow = (by: number): Box => ({ x0: Math.max(0, c.x0 * PER - by), y0: Math.max(0, c.y0 * PER - by), x1: Math.min(this.cw, c.x1 * PER + by), y1: Math.min(this.ch, c.y1 * PER + by) });
      const box = grow(STEPS + REACH);
      this.job = { run: this.work(grow(STEPS), box), box };
    }
    if (this.job?.run.next().done) {
      const b = this.job.box, o = this.busy;
      this.job = null;
      this.busy = o ? { x0: Math.min(o.x0, b.x0), y0: Math.min(o.y0, b.y0), x1: Math.max(o.x1, b.x1), y1: Math.max(o.y1, b.y1) } : b;
    }
    const b = this.busy;
    if (!b || dt <= 0) return null;
    const { cw, to, mid, now, moved } = this;
    const left: Box = { x0: b.x1, y0: b.y1, x1: b.x0, y1: b.y0 };
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) {
      const i = y * cw + x, want = to[i];
      if (now[i] === want && mid[i] === want) continue;
      moved[i] = 1;
      const dx = (x + 0.5) * CELL - gx, dy = (y + 0.5) * CELL - gy;
      const k = 1 - Math.exp(-dt / Math.min(EASE_MOST, EASE + EASE_PX * Math.sqrt(dx * dx + dy * dy)));
      mid[i] += (want - mid[i]) * k;
      now[i] += (mid[i] - now[i]) * k;
      if (Math.abs(want - mid[i]) < 0.002 && Math.abs(want - now[i]) < 0.002) { mid[i] = now[i] = want; continue; }
      if (x < left.x0) left.x0 = x;
      if (x >= left.x1) left.x1 = x + 1;
      if (y < left.y0) left.y0 = y;
      left.y1 = y + 1;
    }
    this.busy = left.x1 > left.x0 ? left : null;
    return b;
  }

  /** Work out the ground over the box `gb`, then `to` over the box `b`, in steps. */
  private *work(gb: Box, b: Box): Generator<void> {
    const { cw, ch, ground } = this;
    const solid = (cx: number, cy: number) => { const i = Math.floor(cy / PER) * this.w + Math.floor(cx / PER); return this.solid[i] || (this.risen[i] && cy % PER >= PER - WALL_RISE / CELL); };
    // the ground: spread over open ground alone, so a seen room is not dimmed by an unseen one through the wall
    {
      const x0 = Math.max(0, gb.x0 - STEPS), y0 = Math.max(0, gb.y0 - STEPS), w = Math.min(cw, gb.x1 + STEPS) - x0, h = Math.min(ch, gb.y1 + STEPS) - y0;
      let g = new Float64Array(w * h), next = new Float64Array(w * h), n = 0;
      const open = new Uint8Array(w * h), cells = new Int32Array(w * h * 5);
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (!solid(x + x0, y + y0)) {
        open[i] = 1; g[i] = this.seen[Math.floor((y + y0) / PER) * this.w + Math.floor((x + x0) / PER)];
      }
      // (each open cell and the four beside it: itself, where one is rock and nothing passes)
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (open[i]) {
        cells[n++] = i;
        cells[n++] = x > 0 && open[i - 1] ? i - 1 : i;
        cells[n++] = x < w - 1 && open[i + 1] ? i + 1 : i;
        cells[n++] = y > 0 && open[i - w] ? i - w : i;
        cells[n++] = y < h - 1 && open[i + w] ? i + w : i;
      }
      for (let s = 0; s < STEPS; s++) {
        for (let c = 0; c < n; c += 5) {
          const i = cells[c], v = g[i];
          next[i] = v + (g[cells[c + 1]] + g[cells[c + 2]] + g[cells[c + 3]] + g[cells[c + 4]] - 4 * v) * SPREAD;
        }
        [g, next] = [next, g];
        if (s % 11 === 10) yield;
      }
      for (let y = gb.y0; y < gb.y1; y++) for (let x = gb.x0; x < gb.x1; x++) ground[y * cw + x] = g[(y - y0) * w + x - x0];
    }
    yield;
    // the rock takes after the ground nearest it. The face of a wall belongs to the ground at its foot, so the rock over it is measured from its head.
    const x0 = Math.max(0, b.x0 - REACH) & ~1, y0 = Math.max(0, b.y0 - REACH) & ~1, w = Math.min(cw - x0, (b.x1 + REACH - x0 + 1) & ~1), h = Math.min(ch - y0, (b.y1 + REACH - y0 + 1) & ~1);
    const lit = new Float64Array(w * h), all = new Float64Array(w * h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const cx = x + x0, cy = y + y0;
      if (!solid(cx, cy)) { lit[i] = ground[cy * cw + cx]; all[i] = 1; continue; }
      const foot = cy + PER - (cy % PER); // (the first row of the tile below)
      // (a wall's top over the ground behind it is seen from either side of the wall: by who sees that ground, and by who sees its face)
      if (this.risen[Math.floor(cy / PER) * this.w + Math.floor(cx / PER)]) {
        const fore = foot + PER;
        lit[i] = Math.max(ground[(foot - WALL_RISE / CELL - 1) * cw + cx], fore < ch && !solid(cx, fore) ? ground[fore * cw + cx] : 0); all[i] = 1;
        continue;
      }
      if (foot < ch && !solid(cx, foot)) lit[i] = all[i] = ground[foot * cw + cx];
    }
    const at = { x0: b.x0 - x0, y0: b.y0 - y0, x1: b.x1 - x0, y1: b.y1 - y0 };
    const near = new Float64Array(w * h), nearAll = new Float64Array(w * h);
    let far: Float64Array = near;
    for (const { k, half, by } of ROCK) {
      const soften = half ? wideBlur : blur;
      far = soften(lit, w, h, k, at);
      const v = soften(all, w, h, k, at);
      for (let i = 0; i < near.length; i++) { near[i] += far[i] * by; nearAll[i] += v[i] * by; }
      yield;
    }
    // (`far` is the widest of them now)
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) {
      const i = (y - y0) * w + x - x0;
      this.to[y * cw + x] = !solid(x, y) ? smooth(SEEN_FROM, SEEN_WHOLE, ground[y * cw + x])
        : nearAll[i] > 1e-12 ? smooth(SEEN_FROM, ROCK_WHOLE, near[i] / nearAll[i]) * farAt(far[i]) : 0;
    }
  }

  /** The dark over what has moved in a box of cells, as black of the right thickness for every pixel, into a picture of the whole area (RGBA). */
  paint(data: Uint8ClampedArray, b: Box) {
    const { cw, ch, now, moved } = this, W = cw * CELL, H = ch * CELL, half = CELL / 2;
    // each square between the middles of four cells, read across from its corners (at the area's edge two are the same cell)
    const i0 = Math.max(-1, b.x0 - 1), j0 = Math.max(-1, b.y0 - 1), i1 = Math.min(cw - 1, b.x1), j1 = Math.min(ch - 1, b.y1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const l = Math.max(0, i), r = Math.min(cw - 1, i + 1), u = Math.max(0, j) * cw, d = Math.min(ch - 1, j + 1) * cw;
      if (!(moved[u + l] | moved[u + r] | moved[d + l] | moved[d + r])) continue;
      const a = now[u + l], ar = now[u + r] - a, c = now[d + l], cr = now[d + r] - c, x0 = i * CELL + half, y0 = j * CELL + half;
      for (let y = Math.max(0, y0); y < Math.min(H, y0 + CELL); y++) {
        const v = (y - y0 + 0.5) / CELL, e = a + (c - a) * v, er = ar + (cr - ar) * v;
        for (let x = Math.max(0, x0); x < Math.min(W, x0 + CELL); x++) {
          const s = e + er * ((x - x0 + 0.5) / CELL);
          data[(y * W + x) * 4 + 3] = 255 - (s + (BAYER[(y & 3) * 4 + (x & 3)] - 0.5) * GRAIN * 4 * s * (1 - s)) * 255;
        }
      }
    }
    for (let y = b.y0; y < b.y1; y++) moved.fill(0, y * cw + b.x0, y * cw + b.x1);
    const x = Math.max(0, i0 * CELL + half), y = Math.max(0, j0 * CELL + half);
    return { x, y, w: Math.min(W, (i1 + 1) * CELL + half) - x, h: Math.min(H, (j1 + 1) * CELL + half) - y };
  }
}

/**
 * The dark over the ground round the view, kept from frame to frame: a still one costs one drawImage. The halls are small
 * enough to be worked out whole. The deep (deep.ts) is as wide as the world, so there it is a PANE of it, which the view
 * moves about in: near its edge the next pane is made ready behind it, a step a frame, and takes its place.
 */
interface Pane { x: number; y: number; w: number; h: number; sight: Sight; ctx: CanvasRenderingContext2D; img: ImageData }
let kept: { area: Area; pane: Pane; next: { pane: Pane; run: Generator<void> } | null; spare?: Pane; t: number } | null = null;

/** An area of no more tiles than this is one pane. */
const WHOLE = 96 * 96;
/**
 * Tiles past the edge of the view. What lies beyond a pane is not counted in it, so within SURE of its edge it is not
 * to be trusted (STEPS and REACH together); the next one is begun at BEGIN, and is laid out with ROOM all round.
 */
export const SURE = Math.ceil((STEPS + REACH) / PER);
const BEGIN = SURE + 6, ROOM = SURE + 21;

/** Does a pane hold the view (tiles) with so much to spare on every side that is not the area's own edge? */
const holds = (p: Pane, a: Area, v: Box, spare: number) =>
  (p.x === 0 || v.x0 - p.x >= spare) && (p.y === 0 || v.y0 - p.y >= spare) && (p.x + p.w === a.w || p.x + p.w - v.x1 >= spare) && (p.y + p.h === a.h || p.y + p.h - v.y1 >= spare);

/** A pane's own piece of a grid of the whole area. */
function piece(src: Uint8Array | undefined, a: Area, p: { x: number; y: number; w: number; h: number }): Uint8Array | undefined {
  if (!src || (p.w === a.w && p.h === a.h)) return src;
  const out = new Uint8Array(p.w * p.h);
  for (let y = 0; y < p.h; y++) out.set(src.subarray((p.y + y) * a.w + p.x, (p.y + y) * a.w + p.x + p.w), y * p.w);
  return out;
}

/** A pane for the view, not worked out yet. `spare`: one that is done with, whose picture can be painted over. */
function lay(a: Area, seen: Uint8Array | undefined, v: Box, spare?: Pane): Pane {
  const all = a.w * a.h <= WHOLE, w = all ? a.w : Math.min(a.w, v.x1 - v.x0 + ROOM * 2), h = all ? a.h : Math.min(a.h, v.y1 - v.y0 + ROOM * 2);
  const at = { x: Math.max(0, Math.min(a.w - w, v.x0 - ROOM)), y: Math.max(0, Math.min(a.h - h, v.y0 - ROOM)), w, h }, sight = new Sight(w, h, piece(a.grid, a, at)!, piece(seen, a, at), true);
  if (spare && spare.w === w && spare.h === h) return { ...at, sight, ctx: spare.ctx, img: spare.img };
  const c = document.createElement("canvas");
  c.width = w * TS; c.height = h * TS;
  // (never read back, so it is left where the browser draws fastest: only what changes is sent there)
  const ctx = c.getContext("2d")!;
  return { ...at, sight, ctx, img: ctx.createImageData(w * TS, h * TS) };
}

/** Rows of cells painted at a time while a pane is made ready. */
const STRIP = 40;
/** Work a pane out and paint it, in steps. */
function* ready(p: Pane): Generator<void> {
  yield* p.sight.settle();
  for (let y0 = 0; y0 < p.sight.ch; y0 += STRIP) { show(p, { x0: 0, y0, x1: p.sight.cw, y1: Math.min(p.sight.ch, y0 + STRIP) }); yield; }
}
function show(p: Pane, box: Box) {
  const r = p.sight.paint(p.img.data, box);
  p.ctx.putImageData(p.img, 0, 0, r.x, r.y, r.w, r.h);
}

/** The fog over the view. `t`: a clock (s) to ease by; (gx, gy): the golem, px. */
export function drawDiscoveryFog(ctx: CanvasRenderingContext2D, w: World, area: Area, camX: number, camY: number, vw: number, vh: number, t: number, gx: number, gy: number) {
  if (!fogArea(area.id)) { kept = null; return; }
  const seen = w.explored.get(area.id);
  const v: Box = { x0: Math.floor(camX / TS), y0: Math.floor(camY / TS), x1: Math.ceil((camX + vw) / TS), y1: Math.ceil((camY + vh) / TS) };
  // (coming into the area, or turning the setting on, shows what is already known at once: only a discovery eases in)
  if (kept?.area !== area || !holds(kept.pane, area, v, Math.min(SURE, 4))) {
    const pane = lay(area, seen, v);
    for (const run = ready(pane); !run.next().done;);
    kept = { area, pane, next: null, t };
  } else {
    // the next pane, if the view is getting near the edge of this one. (One the view has left behind already is begun again.)
    if (kept.next && !holds(kept.next.pane, area, v, SURE)) kept.next = null;
    if (!kept.next && !holds(kept.pane, area, v, BEGIN)) { const pane = lay(area, seen, v, kept.spare); kept.spare = undefined; kept.next = { pane, run: ready(pane) }; }
    if (kept.next?.run.next().done) {
      const { pane } = kept.next, old = kept.pane;
      pane.sight.takeOver(old.sight, (old.x - pane.x) * PER, (old.y - pane.y) * PER, SURE * PER);
      kept.pane = pane; kept.spare = old; kept.next = null;
    }
    const p = kept.pane, box = p.sight.update(piece(area.grid, area, p)!, piece(seen, area, p), Math.min(0.1, Math.max(0, t - kept.t)), gx - p.x * TS, gy - p.y * TS);
    if (box) show(p, box);
    kept.t = t;
  }
  ctx.drawImage(kept.pane.ctx.canvas, camX - kept.pane.x * TS, camY - kept.pane.y * TS, vw, vh, 0, 0, vw, vh);
}
