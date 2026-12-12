// The golem's energy as the interface draws it: one colour set and one small mark (a bolt), shared by the HUD bar
// (view/healthBar.ts), the pack's CORE tab (screens/pack.ts) and a recipe's cost (screens/crafting.ts).

export const ENERGY_UI = {
  fill: "#38c8d4", hi: "#9af4f0", lo: "#17707e", back: "#18262c", edge: "#2a4650",
  /** The pale chunk that drains away after energy is spent. */
  ghost: "#d8f8f4", text: "#9ae8ec", dim: "#4a8a94",
} as const;

const BOLT = ["...##", "..##.", ".##..", "#####", "..##.", ".##..", "##..."];

/** The bolt, 5x7 px, top left at (x, y). */
export function drawBolt(ctx: CanvasRenderingContext2D, x: number, y: number, col: string = ENERGY_UI.fill) {
  ctx.fillStyle = col;
  BOLT.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "#") ctx.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1); });
}

/** A rate, unsigned, per second: 0.02 reads "0.02/s", 0.52 reads "0.52/s". */
export const rateAbs = (r: number) => `${Math.abs(r).toFixed(2)}/s`;
/** A net rate with its sign: "+0.22/s", or "-0.30/s" below nothing (a rate that rounds to 0.00 reads "+"). */
export const rateText = (r: number) => `${Math.round(r * 100) < 0 ? "-" : "+"}${rateAbs(r)}`;
