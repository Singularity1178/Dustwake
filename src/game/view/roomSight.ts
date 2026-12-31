// How well each place in a house is seen, eased (presentation): to a room what `Sight` is to the halls (view/discoveryFog.ts).
// view/roofs.ts draws the haze from it. Pure; no DOM.
//
// It is ONE thing for looking in and for going in: a peek by a door sets what is wanted for the floor that is seen, stepping
// inside sets it for all of the floor, and either way it goes on from what is shown now. So what a peek has cleared stays
// clear when the golem goes in, and only the rest of the haze has anything left to do.
import { TS } from "../content/tiles";
import { SEEN_PER, blocksSight } from "../sim/explore";
import type { House } from "../world/houses";
import type { Area } from "../world/area";

/** Px across a cell. */
const CELL = TS / SEEN_PER;
/** How softly what is seen gives way to what is not (px, a gaussian's width), and the shares of it sight begins and is whole at. */
const SOFT = 6, FROM = 0.2, WHOLE = 0.75;
/** The slowness of a change (s) at the golem, what each px further off adds to it, and the most it comes to: a little quicker than in the halls. */
const EASE = 0.1, EASE_PX = 0.0007, EASE_MOST = 0.24;
/** Nearer than this to where it is going, a cell is there. */
const DONE = 0.004;

const KERNEL = Float64Array.from({ length: Math.ceil((SOFT * 3) / CELL) + 1 }, (_, i) => Math.exp(-((i * CELL) ** 2) / (2 * SOFT * SOFT)));
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export class RoomSight {
  /** Cells across and down: the floor inside the walls. */
  readonly cw: number;
  readonly ch: number;
  /** 0 hidden .. 1 seen, by cell: what is shown. */
  readonly now: Float32Array;
  /** What it is on its way to, and what follows that and is followed by `now` (so that it starts as gently as it ends). */
  private to: Float32Array;
  private mid: Float32Array;
  private busy = false;
  /** Is any of it seen at all, however little yet? */
  any = false;
  /** Is all of it seen, and in full? */
  all = false;
  /** A number that changes with `now`. */
  ver = 0;

  constructor(readonly h: House) {
    this.cw = (h.w - 2) * SEEN_PER; this.ch = (h.h - 2) * SEEN_PER;
    const n = this.cw * this.ch;
    this.now = new Float32Array(n); this.to = new Float32Array(n); this.mid = new Float32Array(n);
  }

  /** What is to be seen from now on: the whole room, the cells marked in `seen` (sim/explore.ts: seenInto), or nothing. */
  aim(area: Area, seen: Uint8Array | "all" | null) {
    this.busy = true;
    if (seen === "all" || !seen) { this.to.fill(seen ? 1 : 0); return; }
    // spread softly over the open floor. A wall in the room, and the edge of it, take after the floor beside them.
    const { cw, ch, h } = this, n = cw * ch, open = new Float64Array(n), lit = new Float64Array(n);
    for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i++)
      if (!blocksSight(area.grid[(h.y + 1 + Math.floor(y / SEEN_PER)) * area.w + h.x + 1 + Math.floor(x / SEEN_PER)])) { open[i] = 1; lit[i] = seen[i]; }
    const all = this.spread(open), some = this.spread(lit);
    for (let i = 0; i < n; i++) this.to[i] = all[i] > 1e-9 ? smooth(FROM, WHOLE, some[i] / all[i]) : 0;
  }
  private spread(src: Float64Array): Float64Array {
    const { cw, ch } = this, r = KERNEL.length - 1, mid = new Float64Array(src.length), out = new Float64Array(src.length);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) for (let i = Math.max(0, x - r); i <= Math.min(cw - 1, x + r); i++) mid[y * cw + x] += src[y * cw + i] * KERNEL[Math.abs(i - x)];
    for (let y = 0; y < ch; y++) for (let j = Math.max(0, y - r); j <= Math.min(ch - 1, y + r); j++) { const k = KERNEL[Math.abs(j - y)]; for (let x = 0; x < cw; x++) out[y * cw + x] += mid[j * cw + x] * k; }
    return out;
  }

  /** Ease on by `dt` s, from the golem at the area's px (gx, gy) outward. `atOnce`: be there. */
  ease(dt: number, gx: number, gy: number, atOnce = false) {
    if (!this.busy || (dt <= 0 && !atOnce)) return;
    const { cw, ch, to, mid, now, h } = this, ox = gx - (h.x + 1) * TS, oy = gy - (h.y + 1) * TS;
    this.busy = this.any = false;
    this.all = true;
    this.ver++;
    for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i++) {
      const want = to[i];
      if (now[i] !== want || mid[i] !== want) {
        const k = atOnce ? 1 : 1 - Math.exp(-dt / Math.min(EASE_MOST, EASE + EASE_PX * Math.hypot((x + 0.5) * CELL - ox, (y + 0.5) * CELL - oy)));
        mid[i] += (want - mid[i]) * k;
        now[i] += (mid[i] - now[i]) * k;
        if (Math.abs(want - mid[i]) < DONE && Math.abs(want - now[i]) < DONE) mid[i] = now[i] = want; else this.busy = true;
      }
      if (now[i] > 0) this.any = true;
      if (now[i] < 1) this.all = false;
    }
  }

  /** How well the px point (x, y) of the area is seen, read between the cells. Outside the floor: as the floor nearest to it. */
  at(x: number, y: number): number {
    const { cw, ch, now } = this;
    const fx = Math.min(cw - 1, Math.max(0, (x - (this.h.x + 1) * TS) / CELL - 0.5)), fy = Math.min(ch - 1, Math.max(0, (y - (this.h.y + 1) * TS) / CELL - 0.5));
    const l = Math.floor(fx), u = Math.floor(fy), r = Math.min(cw - 1, l + 1), d = Math.min(ch - 1, u + 1), kx = fx - l;
    const a = now[u * cw + l], b = now[d * cw + l], top = a + (now[u * cw + r] - a) * kx;
    return top + (b + (now[d * cw + r] - b) * kx - top) * (fy - u);
  }

  /** Is anything seen of the floor tile (tx, ty), counted from the house's own corner? */
  tile(tx: number, ty: number): boolean {
    for (let y = (ty - 1) * SEEN_PER; y < ty * SEEN_PER; y++) for (let x = (tx - 1) * SEEN_PER; x < tx * SEEN_PER; x++) if (this.now[y * this.cw + x] > 0) return true;
    return false;
  }
}
