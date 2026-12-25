// The golem's death (presentation): it staggers, sags as its eye and core gutter out, then comes apart into a heap
// of rubble. It paints whichever golem sprite set is chosen (golemStyle.ts) and moves the pixels, so both fall alike.
import { Pen, clamp } from "../util";
import { drawGolem, type GolemPose } from "../golemStyle";

/** Seconds the whole fall takes. */
export const DEATH_DUR = 2.2;
/** Fraction of the fall at which the body breaks up. */
export const BREAK_AT = 0.5;

const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** A pen that drops what it is given: in 4 px chunks, each falling to the ground and scattering as `k` goes 0..1. */
class CrumblePen extends Pen {
  constructor(ctx: CanvasRenderingContext2D, emit: boolean, private k: number) { super(ctx, emit); }
  r(x: number, y: number, w: number, h: number, c: string) { this.fall(x, y, w, h, this.emit ? "#000" : c); }
  g(x: number, y: number, w: number, h: number, c: string) { this.fall(x, y, w, h, c); }
  private fall(x: number, y: number, w: number, h: number, c: string) {
    if (w <= 0 || h <= 0) return;
    this.ctx.fillStyle = c;
    const left = Math.round(this.X(x, w)) - this.ox, top = Math.round(y);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = left + i, py = top + j, cx = Math.floor((px + 32) / 4), cy = Math.floor((py + 40) / 4);
      const a = hash(cx, cy), b = hash(cy + 9, cx + 3);
      const q = clamp((this.k - a * 0.3) / 0.7, 0, 1), drop = q * q;
      const height = -(cy * 4 - 38); // the chunk's own height off the ground
      const rest = b * 5; // where in the heap it comes to lie
      const dy = Math.max(0, height - rest) * drop, dx = ((cx * 4 - 30) * 0.5 + (b - 0.5) * 10) * q;
      this.ctx.fillRect(this.ox + px + Math.round(dx), Math.round(this.oy + py + dy), 1, 1);
    }
  }
}

/** Draw the golem `t` seconds into its death at (x, y). `base`: its pose as it was standing. */
export function drawGolemDeath(ctx: CanvasRenderingContext2D, emit: boolean, x: number, y: number, base: GolemPose, t: number) {
  const k = clamp(t / DEATH_DUR, 0, 1);
  const sag = clamp((k - 0.18) / 0.3, 0, 1), broken = clamp((k - BREAK_AT) / (1 - BREAK_AT), 0, 1);
  const light = (1 - sag) * (Math.sin(t * 38) > -0.2 ? 1 : 0.25);
  const pose: GolemPose = {
    ...base, moving: false, raise: 0, reach: 0, pound: undefined, dip: undefined, punch: undefined,
    dormant: sag, eye: light, core: broken > 0 ? 0 : light,
  };
  const jolt = k < 0.18 ? Math.round(Math.sin(t * 60) * 2) : 0;
  const pen = broken > 0 ? new CrumblePen(ctx, emit, broken) : new Pen(ctx, emit);
  drawGolem(pen, x + jolt, y, pose);
}
