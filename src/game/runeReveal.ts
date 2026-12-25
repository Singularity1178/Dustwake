// The rune the golem draws on the surface, as a pure model (no DOM): the order
// its pen writes a translocation circle's carvings in, and what of the ground
// it is drawn on gets in the way. Presentation only: surfaceRune.ts rasterises
// the finished rune and its drawing; view/crossingStage.ts and the renderer
// play the attempts that fail. The tests check it.
//
// - Every carved pixel has an inscription key in (0, 1). At progress t a pixel
//   is written if key <= t, so the drawing is monotonic, t = 0 is bare ground
//   and t = 1 is the whole circle.
// - The order reads as a drawing from the inside out round an empty middle: the
//   ring about it, the spokes shooting outward, the diamond, the middle ring,
//   the two outer rings and the glyphs between them, stamped one at a time round
//   the circle. Only then, with the ground proven, the middle itself: the base a
//   traveller stands on (SURROUND is where the pen waits before it).
// - A pixel written within the last PEN of progress is still under the pen:
//   white-hot, and the place sparks come from.

/** Canvas half size the model is laid out in (matches circle.ts CR). */
export const RUNE_HALF = 64;
/** How far behind the pen (in progress) a written pixel stays white-hot. */
export const PEN = 0.022;

export type RuneStroke = "core" | "ring" | "spoke" | "diamond" | "middle" | "outer" | "glyph";
export interface RunePixel { x: number; y: number; key: number; stroke: RuneStroke }
export interface RuneModel { pixels: RunePixel[] }

/** Where along the drawing each kind of stroke is written: [from, to]. */
export const STROKES: Record<RuneStroke, readonly [number, number]> = {
  ring: [0.03, 0.11], spoke: [0.11, 0.27], diamond: [0.25, 0.39], middle: [0.37, 0.53], outer: [0.51, 0.72], glyph: [0.7, 0.85], core: [0.9, 0.995],
};
/** Progress at which everything round the middle is written and none of it still under the pen; the middle is not begun. */
export const SURROUND = 0.88;

/** Glyphs between the outer and middle rings (circle.ts draws this many). */
const GLYPHS = 24;

function strokeAt(x: number, y: number): { stroke: RuneStroke; k: number } {
  const r = Math.hypot(x, y);
  // 0 at the top, running clockwise to 1
  const f = (Math.atan2(x, -y) / (Math.PI * 2) + 1) % 1;
  const bothWays = 2 * Math.min(f, 1 - f);
  if (r < 14) return { stroke: "core", k: bothWays };
  if (r < 19.5) return { stroke: "ring", k: bothWays };
  if (r < 42.6) {
    // a spoke if it lies on one of the eight rays between the sockets
    const a = Math.atan2(y, x) - Math.PI / 8, off = a - Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
    return Math.abs(Math.sin(off)) * r < 1.2 ? { stroke: "spoke", k: (r - 19.5) / 23.1 } : { stroke: "diamond", k: (f * 4) % 1 };
  }
  if (r < 45.6) return { stroke: "middle", k: (f * 2) % 1 };
  if (r < 53.8) return { stroke: "glyph", k: Math.floor(f * GLYPHS) / (GLYPHS - 1) };
  return { stroke: "outer", k: (f * 2 + (r > 56 ? 0 : 0.5)) % 1 };
}

export function runeModel(carved: { x: number; y: number }[]): RuneModel {
  return {
    pixels: carved.map((p) => {
      const s = strokeAt(p.x, p.y), [from, to] = STROKES[s.stroke];
      return { x: p.x, y: p.y, stroke: s.stroke, key: from + (to - from) * Math.max(0, Math.min(1, s.k)) };
    }),
  };
}

/** Is carved pixel `p` written at drawing progress `t` (0 bare ground .. 1 the whole circle)? */
export const carvingVisible = (p: RunePixel, t: number) => t > 0 && (t >= 1 || p.key <= t);
/** Is it still under the pen (just written, white-hot)? */
export const underPen = (p: RunePixel, t: number) => t > 0 && t < 1 && p.key <= t && p.key > t - PEN;

// ---------------------------------------------------------------- obstructions
/** Something standing on the ground a rune is drawn on: an ellipse (px, relative to the rune's centre). */
export interface Obstacle { x: number; y: number; rx: number; ry: number; /** The prop it is, if one (the host lights it up when the drawing fails). */ prop?: string }

/**
 * The ground each growing or standing thing takes up, px: [half width, half depth, how far its middle lies above
 * the foot of its sprite]. What a pen cannot cross. A kind with no row does not get in a rune's way.
 */
export const OBSTRUCTS: Record<string, readonly [number, number, number]> = {
  tallgrass: [8, 5, 3], fern: [7, 4, 2], bush: [9, 6, 4], sapling: [5, 4, 3], sprout: [5, 4, 3], youngtree: [7, 5, 3],
  tree: [11, 7, 4], stump: [8, 5, 3], log: [13, 5, 3],
  rock: [10, 7, 4], boulder: [15, 10, 6], outcrop: [19, 12, 7], ironore: [10, 7, 4],
  cairn: [9, 6, 4], masonry: [17, 9, 5], wallstub: [17, 8, 4], standingstone: [7, 5, 3], stoneslab: [14, 8, 3], statue_toppled: [18, 9, 4],
  // low growth painted into the ground itself (decals)
  tuft: [4, 3, 1], weeds: [6, 4, 1],
};

/**
 * What stands within a rune drawn centred on (cx, cy): every prop and ground decal with a row in OBSTRUCTS whose
 * footprint reaches the circle.
 */
export function obstaclesAt(cx: number, cy: number, things: readonly { kind: string; x: number; y: number; id?: string }[]): Obstacle[] {
  const out: Obstacle[] = [];
  for (const t of things) {
    const row = OBSTRUCTS[t.kind];
    if (!row) continue;
    const [rx, ry, up] = row, x = t.x - cx, y = t.y - up - cy;
    if (Math.abs(x) > RUNE_HALF + rx || Math.abs(y) > RUNE_HALF + ry) continue;
    out.push({ x, y, rx, ry, prop: t.id });
  }
  return out;
}

/** For each pixel of the model, the obstacle in its way (an index into `obstacles`), or -1 for clear ground. */
export function blockedBy(m: RuneModel, obstacles: readonly Obstacle[]): Int16Array {
  const out = new Int16Array(m.pixels.length).fill(-1);
  m.pixels.forEach((p, i) => {
    for (let k = 0; k < obstacles.length; k++) {
      const o = obstacles[k], dx = (p.x - o.x) / o.rx, dy = (p.y - o.y) / o.ry;
      if (dx * dx + dy * dy <= 1) { out[i] = k; return; }
    }
  });
  return out;
}
