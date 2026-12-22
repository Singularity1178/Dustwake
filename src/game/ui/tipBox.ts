// Draws a tutorial tip (ui/tutorial.ts): a small panel of running text with its keys on key caps. Presentation only;
// it takes no clicks and covers nothing the player has to press.
import { label, labelW, hints, hintsW, lineH, occlude } from "./text";
import type { TipPart } from "./tutorial";
import { UI } from "./kit";

const PAD = 5, LEAD = 3;
const LINE = () => Math.ceil(lineH()) + LEAD;
const SPACE = () => labelW("a a", { case: "raw" }) - 2 * labelW("a", { case: "raw" });
const width = (p: TipPart) => (p.key ? hintsW([[p.text, ""]]) : labelW(p.text, { case: "raw" }));

export interface TipLayout { lines: { part: TipPart; x: number; w: number }[][]; widths: number[]; w: number; h: number }

/** Break the parts into lines no wider than `maxW` (the panel's padding included). */
export function layoutTip(parts: readonly TipPart[], maxW: number): TipLayout {
  const room = maxW - PAD * 2, sp = Math.max(1.5, SPACE());
  const lines: TipLayout["lines"] = [[]], widths = [0];
  for (let i = 0; i < parts.length;) {
    // a key and what is glued to it stay together
    let n = i + 1;
    while (n < parts.length && parts[n].glue) n++;
    const group = parts.slice(i, n), ws = group.map(width), gw = ws.reduce((a, b) => a + b, 0) + (group.length - 1) * 0.7;
    let li = lines.length - 1;
    if (lines[li].length && widths[li] + sp + gw > room) { lines.push([]); widths.push(0); li++; }
    let x = lines[li].length ? widths[li] + sp : 0;
    group.forEach((part, k) => { if (k) x += 0.7; lines[li].push({ part, x, w: ws[k] }); x += ws[k]; });
    widths[li] = x;
    i = n;
  }
  return { lines, widths, w: Math.ceil(Math.max(...widths)) + PAD * 2, h: lines.length * LINE() - LEAD + PAD * 2 };
}

/** Draw it with its top centre at (cx, y). */
export function drawTip(ctx: CanvasRenderingContext2D, L: TipLayout, cx: number, y: number, alpha: number) {
  const x = Math.round(cx - L.w / 2), was = ctx.globalAlpha;
  occlude(ctx, x, y, L.w, L.h);
  ctx.globalAlpha = was * alpha * 0.88;
  ctx.fillStyle = "#0c0a0e"; ctx.fillRect(x, y, L.w, L.h);
  ctx.globalAlpha = was * alpha;
  ctx.fillStyle = "#6a5634";
  ctx.fillRect(x, y, L.w, 1); ctx.fillRect(x, y + L.h - 1, L.w, 1); ctx.fillRect(x, y, 1, L.h); ctx.fillRect(x + L.w - 1, y, 1, L.h);
  L.lines.forEach((line, i) => {
    const lx = x + (L.w - L.widths[i]) / 2, ly = y + PAD + 1 + i * LINE();
    for (const { part, x: px } of line) {
      if (part.key) hints(ctx, [[part.text, ""]], lx + px, ly, UI.title);
      else label(ctx, part.text, lx + px, ly, UI.text, "left", { case: "raw" });
    }
  });
  ctx.globalAlpha = was;
}
