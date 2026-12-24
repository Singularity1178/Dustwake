// The game's name, carved: a letter grid of its own (9 x 11 cells, two pixels to a cell) shaded as worn stone, with the
// golem's eye looking out of the A. Drawn once and kept.
import { hash2 } from "../core/rng";
import { makeSprite, type Sprite } from "../util";
import { cached } from "./common";

const LETTERS: Record<string, readonly string[]> = {
  D: ["#######..", "########.", "##...###.", "##....###", "##.....##", "##.....##", "##.....##", "##....###", "##...###.", "########.", "#######.."],
  U: ["##.....##", "##.....##", "##.....##", "##.....##", "##.....##", "##.....##", "##.....##", "##.....##", "###...###", ".#######.", "..#####.."],
  S: ["..######.", ".########", "###....##", "##.......", "####.....", ".######..", "...#####.", ".....####", "##....###", "########.", ".######.."],
  T: ["#########", "#########", "#..###..#", "...###...", "...###...", "...###...", "...###...", "...###...", "...###...", "..#####..", "..#####.."],
  W: ["##.....##", "##.....##", "##.....##", "##.....##", "##..#..##", "##..#..##", "##.###.##", "##.###.##", "####.####", "###...###", "##.....##"],
  A: ["...###...", "...###...", "..#####..", "..##.##..", ".###.###.", ".##...##.", ".#######.", "#########", "##.....##", "##.....##", "##.....##"],
  K: ["##....###", "##...###.", "##..###..", "##.###...", "#####....", "####.....", "#####....", "##.###...", "##..###..", "##...###.", "##....###"],
  E: ["#########", "#########", "##.......", "##.......", "#######..", "#######..", "##.......", "##.......", "##.......", "#########", "#########"],
};
const NAME = "DUSTWAKE", CW = 9, CH = 11, PX = 2, GAP = 4;
/** The name's size, and where the eye is in it (px from its top left). */
export const LOGO = { w: NAME.length * CW * PX + (NAME.length - 1) * GAP, h: CH * PX, eye: { x: 5 * (CW * PX + GAP) + 4 * PX, y: 4 * PX + 1 } } as const;

const FACE = ["#fbf0d2", "#f2e3bd", "#e6d2a6", "#d6be92", "#c4a981", "#b09474", "#9c8069", "#8a6f60"];
const MARGIN = 2;

export function logoSprite(): Sprite {
  return cached("logo", () => makeSprite(LOGO.w + MARGIN * 2, LOGO.h + MARGIN * 2 + 2, MARGIN, MARGIN, 1, (p) => {
    const on = (x: number, y: number) => {
      const i = Math.floor(x / (CW * PX + GAP)), lx = x - i * (CW * PX + GAP);
      if (x < 0 || y < 0 || y >= LOGO.h || i >= NAME.length || lx >= CW * PX) return false;
      return LETTERS[NAME[i]][Math.floor(y / PX)][Math.floor(lx / PX)] === "#";
    };
    const at = (x: number, y: number, c: string) => p.p(x + MARGIN, y + MARGIN, c);
    // the outline and the depth under it, so it stands off a bright sky as well as a dark one
    for (let y = -2; y <= LOGO.h + 3; y++) for (let x = -2; x < LOGO.w + 2; x++) {
      let near = false;
      for (let dy = -3; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (on(x + dx, y + dy)) { near = true; break; }
      if (near) at(x, y, "#16101c");
    }
    for (let y = 0; y < LOGO.h; y++) for (let x = 0; x < LOGO.w; x++) {
      if (!on(x, y)) continue;
      let s = Math.floor((y / LOGO.h) * 6) + 1;
      if (!on(x, y - 1) || !on(x - 1, y)) s -= 1;
      if (!on(x, y + 1) || !on(x + 1, y)) s += 2;
      const h = hash2(x, y, 41);
      if (h > 0.93) s += 1;
      at(x, y, FACE[Math.max(0, Math.min(FACE.length - 1, s))]);
      // cracks: short runs, following the grain
      if (hash2(x >> 1, (y + (x >> 2)) >> 2, 43) > 0.93 && (x + y) % 3) at(x, y, "#5a4650");
    }
  }));
}
