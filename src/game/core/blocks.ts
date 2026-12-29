// The blocks a very wide level's ground is laid in (ground.ts lays them; world/area.ts says when). Pure.

/** The side of a block, in tiles. */
export const BLOCK = 64;

/** Which blocks a stretch of tiles reaches into. A block's number is `by * across + bx`. */
export function blocksIn(g: { across: number; down: number }, x0: number, y0: number, x1: number, y1: number): number[] {
  const out: number[] = [], c = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v / BLOCK)));
  for (let by = c(y0, g.down); by <= c(y1, g.down); by++) for (let bx = c(x0, g.across); bx <= c(x1, g.across); bx++) out.push(by * g.across + bx);
  return out;
}
