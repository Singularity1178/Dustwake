// The golem has no voice, so it buys by writing down what it wants. Each time it does, a slip of paper comes up beside the
// counter, is scribbled on, and is handed over: under a second in all, so it never holds anybody up. Buying is done the
// moment the button is pressed and this only shows it: buy again at once and the next slip comes up over the last, each
// one going its own way in its own time.
//
// On each, drawn as roughly as the rest of it, is the thing asked for. A plain model (push, update) and its drawing.
import type { ItemId } from "../content/items";
import { itemIcon } from "../art/items";
import { hash2 } from "../util";
import { label, occlude } from "./text";

/** Seconds: it comes up, it is written on, it is held a moment, it is gone. */
export const PAPER = { in: 0.08, write: 0.34, hold: 0.08, out: 0.18 } as const;
export const PAPER_TTL = PAPER.in + PAPER.write + PAPER.hold + PAPER.out;
/** A slip's size, and how far from the middle of the pile one may lie. */
export const PAPER_W = 36, PAPER_H = 42, STRAY = { x: 9, y: 5 } as const;
/** Most at once: the oldest goes. */
const MOST = 12;

export interface Slip { item: ItemId; n: number; t: number; /** Which one it was: where it lies, and the hand it is written in. */ k: number }

export class PaperPile {
  slips: Slip[] = [];
  private k = 0;
  push(item: ItemId, n: number) {
    this.slips.push({ item, n, t: 0, k: this.k++ });
    if (this.slips.length > MOST) this.slips.shift();
  }
  update(dt: number) {
    if (!this.slips.length) return;
    for (const s of this.slips) s.t += dt;
    this.slips = this.slips.filter((s) => s.t < PAPER_TTL);
  }
  clear() { this.slips = []; }
}

const INK = "#2c2218", FACES = [["#f2eee2", "#fffdf6", "#c9c1ac"], ["#eae3cf", "#f8f3e4", "#bfb398"], ["#f6f3ea", "#ffffff", "#cdc6b5"]] as const;
/** The lines written on it: how far down, and where each word starts and ends (the same slip always has the same hand). */
function words(k: number): { y: number; x0: number; x1: number }[] {
  const out: { y: number; x0: number; x1: number }[] = [];
  for (let j = 0; j < 4; j++) {
    const end = PAPER_W - 5 - Math.floor(hash2(j, k, 31) * 9) - (j === 3 ? 8 : 0);
    for (let x = 5, i = 0; x < end - 2; i++) { const w = Math.min(end - x, 3 + Math.floor(hash2(i, j + k * 5, 32) * 7)); out.push({ y: 24 + j * 4, x0: x, x1: x + w }); x += w + 2; }
  }
  return out;
}

/** Draw the pile, its middle at (cx, cy). */
export function drawPapers(ctx: CanvasRenderingContext2D, pile: PaperPile, cx: number, cy: number) {
  const was = ctx.globalAlpha;
  for (const s of pile.slips) {
    const come = Math.min(1, s.t / PAPER.in), wrote = Math.max(0, Math.min(1, (s.t - PAPER.in) / PAPER.write)), go = Math.max(0, (s.t - (PAPER_TTL - PAPER.out)) / PAPER.out);
    // the pile is a loose one: no slip quite over the last, and each a little askew
    const ox = Math.round((hash2(s.k, 1, 33) * 2 - 1) * STRAY.x), oy = Math.round((hash2(s.k, 2, 33) * 2 - 1) * STRAY.y), lean = [-1, 1, 0, 1, -1][s.k % 5];
    const x = Math.round(cx - PAPER_W / 2 + ox), y = Math.round(cy - PAPER_H / 2 + oy + (1 - come) * (1 - come) * 16 - go * go * 26);
    const slant = (j: number) => Math.round((lean * (PAPER_H / 2 - j)) / 14), [face, lit, dark] = FACES[s.k % FACES.length];
    ctx.globalAlpha = was * come * (1 - go);
    if (ctx.globalAlpha > 0.9) occlude(ctx, x, y, PAPER_W, PAPER_H);
    for (let j = 0; j < PAPER_H; j += 7) { // (in strips, each a pixel over from the last where it leans)
      const h = Math.min(7, PAPER_H - j), sx = x + slant(j);
      ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(sx + 2, y + j + 2, PAPER_W, h);
      ctx.fillStyle = face; ctx.fillRect(sx, y + j, PAPER_W, h);
      ctx.fillStyle = lit; ctx.fillRect(sx, y + j, 1, h);
      ctx.fillStyle = dark; ctx.fillRect(sx + PAPER_W - 1, y + j, 1, h);
    }
    ctx.fillStyle = lit; ctx.fillRect(x + slant(0), y, PAPER_W, 1);
    ctx.fillStyle = dark; ctx.fillRect(x + slant(PAPER_H - 1), y + PAPER_H - 1, PAPER_W, 1);
    // what it is, sketched in the corner, faint at first; and how many
    const a = ctx.globalAlpha;
    ctx.globalAlpha = a * (0.25 + 0.6 * Math.min(1, wrote * 2));
    ctx.drawImage(itemIcon(s.item).a, x + slant(10) + 4, y + 4);
    ctx.globalAlpha = a;
    if (s.n > 1 && wrote > 0.15 && a > 0.5) label(ctx, `x${s.n}`, x + slant(10) + PAPER_W - 3, y + 10, INK, "right", { case: "raw" });
    // the writing, a stroke at a time, and the stick of charcoal doing it
    const list = words(s.k), total = list.reduce((n, w) => n + w.x1 - w.x0, 0);
    let left = Math.round(total * wrote), at: [number, number] | null = null;
    ctx.fillStyle = INK;
    for (const w of list) {
      if (left <= 0) break;
      const n = Math.min(left, w.x1 - w.x0), lx = x + slant(w.y);
      left -= n;
      // (not a ruled line: the strokes go up and down)
      for (let i = 0; i < n; i++) ctx.fillRect(lx + w.x0 + i, y + w.y - (hash2(w.x0 + i, w.y + s.k * 3, 34) < 0.35 ? 1 : 0), 1, 1);
      at = [lx + w.x0 + n, y + w.y];
    }
    if (at && wrote < 1) for (let i = 0; i < 7; i++) { ctx.fillStyle = i < 2 ? "#1c1814" : "#6a5038"; ctx.fillRect(at[0] + i, at[1] - 1 - i, 2, 1); }
  }
  ctx.globalAlpha = was;
}
