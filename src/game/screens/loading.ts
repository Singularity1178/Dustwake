// The loading screen: long work done a slice at a time, so the picture keeps moving while it happens.
//
// Work is a list of steps. Each frame runs slices for a few milliseconds, then the frame is drawn. The picture is the
// work: the translocation circle is carved round as far as the loading has got, and the golem in it lights as it closes.
// The page's own splash (index.html) covers the time before any of this code is there to run.
import type { Screen } from "../ui/screens";
import type { UiHost } from "../ui/kit";
import { circlePixels } from "../circle";
import { drawGolem } from "../golemStyle";
import { label } from "../ui/text";
import { Pen, clamp } from "../util";
import { BASE_W as W, BASE_H as H } from "../view/zoom";

export interface LoadStep {
  label: string;
  /** Its share of the bar, against the other steps'. */
  weight: number;
  /** One slice of it. Returns how much of the step is done, 0..1: it is called again until that is 1. */
  slice(): number;
}

/** A generator that yields how far along it is, as a step. */
export function stepOf(name: string, weight: number, work: () => Generator<number, void>): LoadStep {
  let g: Generator<number, void> | null = null;
  return { label: name, weight, slice: () => { const r = (g ??= work()).next(); return r.done ? 1 : Math.min(0.999, r.value); } };
}

/** Slices are started for this long each frame (ms); one that runs over only makes that frame late. */
const BUDGET_MS = 20;
/** The bar fills at most this fast (per second), so a load that is quick is still seen to finish. */
const FILL = 2.6;
const now = () => globalThis.performance?.now?.() ?? Date.now();

export class LoadingUi {
  readonly screen: Screen;
  private steps: LoadStep[] = [];
  private i = 0;
  private part = 0;
  private shown = 0;
  private drawn = false;
  private done: () => void = () => {};
  private art: { x: number; y: number; at: number }[] | null = null;

  constructor(private g: UiHost) {
    this.screen = { id: "loading", opaque: true, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
  }

  /** Show the screen, do `steps` in order, then call `done` (which goes to another screen). */
  run(steps: LoadStep[], done: () => void) {
    this.steps = steps; this.i = 0; this.part = 0; this.shown = 0; this.drawn = false; this.done = done;
    this.g.screens.set(this.screen);
  }

  /** How far the work has got, 0..1. */
  get progress() {
    const total = this.steps.reduce((n, s) => n + s.weight, 0) || 1;
    return this.steps.reduce((n, s, k) => n + s.weight * (k < this.i ? 1 : k === this.i ? this.part : 0), 0) / total;
  }

  private waiting = false;
  /** Called from a slice that is waiting on something outside the page's own work: look again next frame. */
  wait() { this.waiting = true; }

  private update(dt: number) {
    // (nothing starts until the screen has been seen: the first slice may be a long one)
    if (this.drawn) {
      const t0 = now();
      while (this.i < this.steps.length) {
        this.part = this.steps[this.i].slice();
        if (!this.g.screens.is("loading")) return; // the step itself went somewhere (a save that opened)
        if (this.waiting) { this.waiting = false; break; }
        if (this.part < 1) { if (now() - t0 > BUDGET_MS) break; continue; }
        this.i++; this.part = 0;
        break; // the next step's name is shown before it starts
      }
    }
    this.shown = Math.min(this.progress, this.shown + dt * FILL);
    if (this.i >= this.steps.length && this.shown >= 1) this.done();
  }

  private render() {
    const ctx = this.g.fctx, t = this.g.t, k = this.shown, cx = W / 2, cy = 74;
    this.drawn = true;
    ctx.fillStyle = "#060508"; ctx.fillRect(0, 0, W, H);
    // the circle, carved clockwise from the top; the last few marks are still white hot
    this.art ??= circlePixels().map((p) => ({ x: p.x, y: p.y, at: (Math.atan2(p.x, -p.y) / (Math.PI * 2) + 1) % 1 }));
    for (const p of this.art) {
      const past = k - p.at;
      ctx.fillStyle = past < 0 ? "#17131f" : past < 0.012 && k < 1 ? "#ffffff" : past < 0.05 && k < 1 ? "#d8c0ff" : (p.x + p.y + Math.floor(t * 6)) % 7 === 0 ? "#b48cff" : "#8658dc";
      ctx.fillRect(cx + p.x, cy + p.y, 1, 1);
    }
    // the golem in the middle of it: slumped, then up as the circle closes
    const up = clamp((k - 0.55) / 0.4, 0, 1), rise = up * up * (3 - 2 * up);
    drawGolem(new Pen(ctx, false), cx, cy + 10, {
      facing: "down", phase: 0, moving: false, hasArm: false, dormant: 1 - rise, eye: k > 0.5 ? (Math.sin(t * 40) > 0 || k > 0.7 ? 1 : 0.2) : 0, core: 0.25 + 0.75 * k, raise: 0, reach: 0, t,
    });
    const step = this.steps[Math.min(this.i, this.steps.length - 1)];
    label(ctx, step?.label ?? "", W / 2, 149, "#a8a0b0", "center");
    ctx.fillStyle = "#2a2530"; ctx.fillRect(W / 2 - 60, 160, 120, 3);
    ctx.fillStyle = "#7fe8ff"; ctx.fillRect(W / 2 - 60, 160, Math.round(120 * k), 3);
    ctx.fillStyle = "#2a6a7a"; ctx.fillRect(W / 2 - 60, 162, Math.round(120 * k), 1);
  }
}
