// The rock of a level that is as wide as the land, laid a block at a time as somebody comes near it (docs/world/levels.md).
// Pure and deterministic; no DOM.
//
// Such a level is millions of tiles, nearly all of them plain rock nobody will ever see. So its builder lays none of it:
// solid rock is tile 0 (content/tiles.ts: T.WALL), which is what a new grid already holds, and what is IN the rock (its
// look, the veins, the hollows) is worked out only for the blocks round where somebody has dug, landed or walked in
// (world/area.ts: layAround). A block is a function of the level's seed and the block's place and of nothing else, so it
// does not matter who opens the ground, where from, or in what order: it is the same ground.
import { mulberry, hash2 } from "./core/rng";
import { HF, HW } from "./content/halls";
import { LODES, scatter, vein, type LodeId } from "./content/geology";
import { propDef } from "./content/props";
import { T, TS } from "./content/tiles";
import { vnoise } from "./surface";
import { BLOCK } from "./core/blocks";
import type { AreaData, Ground, LightDef, PropDef } from "./map";

interface Rect { x: number; y: number; w: number; h: number }
export interface GroundRule {
  seed: number;
  /** Ground whose rock holds nothing of its own (the level's own tiles): what is there was put there by the builder, or never opens. */
  bare?: Rect;
  /** Hollows nobody has seen, in about one block of three; none within this rect. Absent: no hollows. */
  hollows?: { keep: Rect };
}

type Grids = Pick<AreaData, "w" | "h" | "grid" | "style" | "tvar">;

export function makeGround(d: Grids, rule: GroundRule): Ground {
  const across = Math.ceil(d.w / BLOCK), down = Math.ceil(d.h / BLOCK), laid = new Set<number>();
  return {
    across, down, laid,
    lay(block) {
      const out = { props: [] as PropDef[], lights: [] as LightDef[] };
      if (laid.has(block)) return out;
      laid.add(block);
      layBlock(d, rule, block % across, Math.floor(block / across), out);
      return out;
    },
  };
}

function layBlock(d: Grids, rule: GroundRule, bx: number, by: number, out: { props: PropDef[]; lights: LightDef[] }) {
  const X = bx * BLOCK, Y = by * BLOCK, w = Math.min(BLOCK, d.w - X), h = Math.min(BLOCK, d.h - Y);
  // (worked out by itself and then set down, so that nothing in it can turn on whether the next block is there yet)
  const g = { w, h, grid: new Uint8Array(w * h).fill(T.WALL), style: new Uint8Array(w * h).fill(HW.ROCK), tvar: new Uint8Array(w * h) };
  scatter(g, rule.seed ^ Math.imul(bx + 1, 73856093) ^ Math.imul(by + 1, 19349663));
  if (rule.hollows && w === BLOCK && h === BLOCK) hollow(g, rule.seed, rule.hollows.keep, bx, by, out);
  const b = rule.bare;
  for (let y = 0; y < h; y++) {
    const from = y * w, to = (y + Y) * d.w + X;
    if (b && y + Y >= b.y && y + Y < b.y + b.h) for (let x = Math.max(0, b.x - X); x < Math.min(w, b.x + b.w - X); x++) g.tvar[from + x] = 0;
    d.grid.set(g.grid.subarray(from, from + w), to);
    d.style.set(g.style.subarray(from, from + w), to);
    d.tvar.set(g.tvar.subarray(from, from + w), to);
  }
}

const HOLLOW_KINDS: readonly [LodeId, number][] = [["quartz", 0.3], ["amethyst", 0.24], ["agate", 0.18], ["garnet", 0.16], ["sapphire", 0.05], ["emerald", 0.05], ["diamond", 0.02]];

/** A hollow nobody has seen: closed all round, with something grown in its walls. It lies well inside its own block. */
function hollow(g: Grids, seed: number, keep: Rect, bx: number, by: number, out: { props: PropDef[]; lights: LightDef[] }) {
  if (hash2(bx, by, seed + 1) > 0.35) return;
  const X = bx * BLOCK, Y = by * BLOCK, inside = (x: number, y: number) => x >= 0 && y >= 0 && x < g.w && y < g.h;
  const rng = mulberry((bx * 73856093) ^ (by * 19349663) ^ (seed + 2));
  const r = 3 + rng() * 4, cx = 12 + Math.floor(rng() * (BLOCK - 24)), cy = 12 + Math.floor(rng() * (BLOCK - 24));
  if (X + cx + r > keep.x && X + cx - r < keep.x + keep.w && Y + cy + r > keep.y && Y + cy - r < keep.y + keep.h) return;
  let floor = 0;
  for (let y = Math.floor(cy - r * 1.3); y <= cy + r * 1.3; y++) for (let x = Math.floor(cx - r * 1.5); x <= cx + r * 1.5; x++) {
    if (!inside(x, y) || Math.hypot((x - cx) / 1.25, y - cy) >= r * (0.7 + 0.6 * vnoise(x + X, y + Y, 3, 709))) continue;
    const i = y * g.w + x; g.grid[i] = T.FLOOR; g.style[i] = HF.DUG; g.tvar[i] = 0; floor++;
  }
  let roll = rng(); const kind = (HOLLOW_KINDS.find(([, share]) => (roll -= share) < 0) ?? HOLLOW_KINDS[0])[0], rare = LODES[kind].work > 10;
  for (let k = 0; k < (rare ? 2 : 4); k++) {
    const a = rng() * Math.PI * 2;
    for (let s = 1; s < r * 2; s++) {
      const x = Math.round(cx + Math.cos(a) * s * 1.25), y = Math.round(cy + Math.sin(a) * s);
      if (!inside(x, y)) break;
      if (g.grid[y * g.w + x] === T.WALL) { vein(g, kind, x, y, rare ? 1 : 2 + Math.floor(rng() * 2), rng); break; }
    }
  }
  if (floor < 20) return;
  const put = (name: string, what: string, v = 0) => {
    const x = cx + Math.round((rng() - 0.5) * r), y = cy + Math.round((rng() - 0.5) * r * 0.8);
    if (g.grid[y * g.w + x] !== T.FLOOR) return;
    const p: PropDef = { id: `h${bx},${by}.${name}`, kind: what, x: (x + X) * TS + 8, y: (y + Y) * TS + 14, v }, L = propDef(what).light;
    out.props.push(p);
    if (L?.when === "always") out.lights.push({ x: p.x + L.dx, y: p.y + L.dy, rad: L.rad, col: L.col, int: L.int, flick: L.flick, owner: p.id });
  };
  put("rock", "rock", Math.floor(rng() * 3));
  if (rng() < 0.4) put("caps", "mushrooms");
  if (rng() < 0.18) put("cap", "bigcap", Math.floor(rng() * 2));
}
