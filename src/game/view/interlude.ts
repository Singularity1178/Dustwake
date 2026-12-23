// The dark between two moments (sim/interlude.ts), drawn: the picture goes out, a line or two says what went on, and it
// comes back. The world is held while the words are up; E, Enter, Space, Esc or a click moves them along.
import { drawTextS, textWidth } from "../font";
import { INTERLUDE_FADE } from "../sim/interlude";

type Ctx = CanvasRenderingContext2D;
/** Seconds: each line to come up and be read, and the picture to come back. */
const LINE = 1.5, TAIL = 0.5, BACK = 0.7;

export class InterludeView {
  private lines: readonly string[] = [];
  private phase: "none" | "out" | "words" | "in" = "none";
  private t = 0;

  reset() { this.phase = "none"; }
  begin(lines: readonly string[]) { this.lines = lines; this.phase = "out"; this.t = 0; }
  /** The world has done its part, out of sight. */
  turn() { if (this.phase === "out") { this.phase = "words"; this.t = 0; } }

  get active() { return this.phase !== "none"; }
  /** The words are up: nothing in the world moves meanwhile. */
  get holding() { return this.phase === "words"; }

  update(dt: number, skip: boolean) {
    if (this.phase === "none") return;
    this.t += dt;
    if (this.phase === "words" && (skip || this.t >= this.lines.length * LINE + TAIL)) { this.phase = "in"; this.t = 0; }
    else if (this.phase === "in" && this.t >= BACK) this.phase = "none";
  }

  /** `w` x `h`: the fixed layer. */
  draw(ctx: Ctx, w: number, h: number) {
    if (this.phase === "none") return;
    const dark = this.phase === "out" ? Math.min(1, this.t / INTERLUDE_FADE) : this.phase === "words" ? 1 : 1 - this.t / BACK;
    ctx.fillStyle = `rgba(6,5,9,${Math.max(0, Math.min(1, dark))})`; ctx.fillRect(0, 0, w, h);
    if (this.phase !== "words") return;
    const was = ctx.globalAlpha, y0 = Math.round(h / 2 - this.lines.length * 7);
    this.lines.forEach((l, i) => {
      const k = Math.max(0, Math.min(1, (this.t - i * LINE) / 0.4));
      if (k <= 0) return;
      ctx.globalAlpha = was * k;
      drawTextS(ctx, l, Math.round(w / 2 - textWidth(l) / 2), y0 + i * 14, i === this.lines.length - 1 ? "#d8cfa8" : "#a89c86", 1, "left", "#000");
    });
    ctx.globalAlpha = was;
  }
}
