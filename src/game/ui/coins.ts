// A purse, as the menus show it: a small coin of each metal there is any of, with how many. Presentation only; what an
// amount comes to in coins is content/money.ts.
import { inCoins, type CoinId } from "../content/money";
import { UI } from "./kit";
import { label, labelW } from "./text";

const METAL: Record<CoinId, { edge: string; face: string; hi: string }> = {
  platinum: { edge: "#4a6a78", face: "#a8d4dc", hi: "#f0ffff" },
  gold: { edge: "#8a5a14", face: "#eab83c", hi: "#fff0a8" },
  silver: { edge: "#5a606c", face: "#b0b8c4", hi: "#f2f6fa" },
  copper: { edge: "#6a3018", face: "#c4703c", hi: "#f0b080" },
};

/** One coin, 6x6. */
export function drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, id: CoinId) {
  const c = METAL[id];
  ctx.fillStyle = c.edge; ctx.fillRect(x + 1, y, 4, 6); ctx.fillRect(x, y + 1, 6, 4);
  ctx.fillStyle = c.face; ctx.fillRect(x + 1, y + 1, 4, 4);
  ctx.fillStyle = c.hi; ctx.fillRect(x + 1, y + 1, 2, 1); ctx.fillRect(x + 1, y + 2, 1, 1);
}

/** A sum in its coins on one line, from `x` on. Returns where it ends. */
export function drawSum(ctx: CanvasRenderingContext2D, copper: number, x: number, y: number, color: string = UI.text): number {
  for (const c of inCoins(copper)) { drawCoin(ctx, x, y, c.id); label(ctx, String(c.n), x + 8, y + 1, color); x += 8 + Math.ceil(labelW(String(c.n))) + 4; }
  return x;
}

/** The room a purse is drawn in: two coins to a row, two rows. */
export const PURSE_W = 50, PURSE_H = 15;
/** A purse in its corner, the most precious metal first. An empty one is a dim nought. */
export function drawPurse(ctx: CanvasRenderingContext2D, x: number, y: number, copper: number) {
  const rows = inCoins(copper);
  if (!rows.length) {
    ctx.globalAlpha = 0.35; drawCoin(ctx, x, y, "copper"); ctx.globalAlpha = 1;
    label(ctx, "0", x + 8, y + 1, UI.dim);
    return;
  }
  // (two rows of two, filled so that silver and copper keep each other company)
  const lines = rows.length > 2 ? [rows.slice(0, rows.length - 2), rows.slice(-2)] : [rows];
  lines.forEach((line, j) => {
    let cx = x;
    for (const r of line) {
      drawCoin(ctx, cx, y + j * 8, r.id);
      const s = String(r.n);
      label(ctx, s, cx + 8, y + j * 8 + 1, UI.text);
      cx += Math.max(23, 8 + Math.ceil(labelW(s)) + 4);
    }
  });
}
