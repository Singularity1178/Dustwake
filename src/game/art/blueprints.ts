// How a blueprint looks, and every stage from there to the finished thing: made from the finished thing's own sprite, so
// a new buildable has all of it as soon as it has a sprite.
//
//   the plan    the sprite redrawn as a drawing: its outline and the lines inside it in pale blue ink over a thin hatched
//               wash, all of it see-through, and glowing a little so it can be read in the dark.
//   part built  the thing itself, pixel for pixel, up to a ragged working edge; beyond it the plan. Every pixel has its
//               place in the order they go in (from the ground up, in small blocks; downward for what hangs on a wall),
//               so with half of its materials in, half of the thing stands: exactly half of its pixels.
//   working     while it is going up, the pixels that have just gone in are hot.
//
// Presentation only. How far it is comes from the world (sim/construct.ts: builtShare), eased by view/buildSites.ts.
import { RECIPES, placeRule, type Recipe } from "../content/build";
import { propDef } from "../content/props";
import type { Side } from "../content/facing";
import { hash2 } from "../core/rng";
import { makeCanvas, type Sprite } from "../util";
import { propSprite } from "./props";
import { WALL_JOINS } from "./wallSprite";

/** Stages a sprite goes up in (0: only the plan; STAGES: the thing itself). */
export const STAGES = 40;
/** A pixel this opaque is part of the thing; the fainter ones are the ground shadow painted under it. */
const SOLID = 200;
/** How ragged the working edge is, as a share of the sprite's height, and the size of the blocks it goes up in (px). */
const RAGGED = 0.16, BLOCK = 2;
/** The share of a plan's inside drawn as lines: where the sprite's light and dark meet hardest, and never softer than this. */
const LINES = 0.2, FAINTEST = 30;

type RGB = readonly [number, number, number];
interface Ink { line: RGB; inner: RGB; wash: RGB }
/** A plan's ink; and the ink of one that does not fit where it is being held. */
const INK: Record<"plan" | "bad", Ink> = {
  plan: { line: [186, 224, 255], inner: [134, 190, 246], wash: [54, 106, 190] },
  bad: { line: [255, 176, 162], inner: [240, 128, 114], wash: [186, 50, 46] },
};
const HOT: RGB = [255, 226, 160];

/** The finished look of what a recipe builds (`v`: another variant of it than the recipe's own; `dir`: turned that way). */
export function recipeSprite(r: Recipe, v = r.v ?? 0, dir?: Side): Sprite | null {
  return propSprite(r.prop, v, propDef(r.prop).alt === "lit" ? !!r.lit : false, dir);
}

interface Plan {
  s: Sprite;
  a: Uint8ClampedArray; e: Uint8ClampedArray;
  /** Per pixel: its place in the building order, 0..1 (NaN: nothing there). */
  at: Float32Array;
  /** Per pixel: 0 nothing, 1 wash, 2 a line inside, 3 the outline. */
  part: Uint8Array;
}
const plans = new Map<string, Plan | null>();
const looks = new Map<string, Sprite>();

/** Read a recipe's sprite once: which pixel goes in when, and which are lines in the drawing. */
function planFor(id: string, v?: number, dir?: Side): Plan | null {
  const key = `${id}|${v ?? ""}|${dir ?? ""}`, known = plans.get(key);
  if (known !== undefined) return known;
  const r = RECIPES[id], s = r ? recipeSprite(r, v, dir) : null;
  let plan: Plan | null = null;
  if (r && s) {
    const read = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, s.w, s.h).data;
    const a = read(s.a), e = read(s.e), n = s.w * s.h, part = new Uint8Array(n), at = new Float32Array(n).fill(NaN);
    // (a wall runs on into the ones beside it, with no line between: `v` says which sides those are on)
    const on = r.wall !== undefined && v ? v : 0, more = (x: number, y: number) => (x < 0 && on & WALL_JOINS.w) || (x >= s.w && on & WALL_JOINS.e) || (y < 0 && on & WALL_JOINS.n) || (y >= s.h && on & WALL_JOINS.s);
    const solid = (x: number, y: number) => !!more(x, y) || x >= 0 && y >= 0 && x < s.w && y < s.h && a[(y * s.w + x) * 4 + 3] >= SOLID;
    const lum = (x: number, y: number) => { const i = (y * s.w + x) * 4; return a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11; };
    const down = placeRule(r) === "wall", order: { i: number; k: number }[] = [], inside: { i: number; step: number }[] = [];
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const i = y * s.w + x;
      if (!a[i * 4 + 3]) continue;
      order.push({ i, k: (down ? y : s.h - 1 - y) / s.h + (hash2(Math.floor(x / BLOCK), Math.floor(y / BLOCK), 77) - 0.5) * RAGGED * 2 });
      if (!solid(x, y)) continue;
      part[i] = 3;
      if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1)) continue;
      part[i] = 1;
      // (from dark to light only, so that a line is one pixel wide and not one on either side)
      inside.push({ i, step: Math.max(lum(x, y) - lum(x + 1, y), lum(x, y) - lum(x - 1, y), lum(x, y) - lum(x, y + 1), lum(x, y) - lum(x, y - 1)) });
    }
    inside.sort((p, q) => q.step - p.step || p.i - q.i).slice(0, Math.ceil(inside.length * LINES)).forEach((l) => { if (l.step > FAINTEST) part[l.i] = 2; });
    // (by rank, so that the share that is in is the share of the thing that stands, whatever its shape)
    order.sort((p, q) => p.k - q.k || p.i - q.i).forEach((o, rank) => { at[o.i] = rank / order.length; });
    plan = { s, a, e, at, part };
  }
  plans.set(key, plan);
  return plan;
}

/**
 * A recipe's thing at a stage of being built. `hot`: work is going on, and what went in last glows. `bad`: the plan as
 * it shows over ground it does not fit. `v`: a variant other than the recipe's (view/manaLook.ts: planLook; view/wallPlans.ts). `dir`: which way it is turned. Null: a
 * recipe (or its art) that is not there.
 */
export function blueprintSprite(id: string, stage: number, o: { hot?: boolean; bad?: boolean; v?: number; dir?: Side } = {}): Sprite | null {
  const plan = planFor(id, o.v, o.dir);
  if (!plan) return null;
  const n = Math.max(0, Math.min(STAGES, Math.round(stage)));
  if (n === STAGES && !o.hot) return plan.s;
  const key = `${id}|${o.v ?? ""}|${o.dir ?? ""}|${n}|${o.hot ? "h" : ""}${o.bad ? "b" : ""}`, had = looks.get(key);
  if (had) return had;
  const { s, at, part } = plan, A = makeCanvas(s.w, s.h), E = makeCanvas(s.w, s.h), oa = A.ctx.createImageData(s.w, s.h), oe = E.ctx.createImageData(s.w, s.h);
  const share = n / STAGES, ink = INK[o.bad ? "bad" : "plan"];
  const put = (d: Uint8ClampedArray, i: number, c: RGB, alpha: number) => { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = alpha * 255; };
  for (let p = 0, i = 0; p < at.length; p++, i += 4) {
    if (Number.isNaN(at[p])) continue;
    if (at[p] < share) {
      // in place: the thing's own pixel, light and all
      for (let c = 0; c < 4; c++) { oa.data[i + c] = plan.a[i + c]; oe.data[i + c] = plan.e[i + c]; }
      const fresh = o.hot && part[p] ? 1 - (share - at[p]) / (2.5 / STAGES) : 0;
      if (fresh > 0) {
        for (let c = 0; c < 3; c++) oa.data[i + c] += (HOT[c] - oa.data[i + c]) * fresh * 0.6;
        put(oe.data, i, [HOT[0] * fresh * 0.75, HOT[1] * fresh * 0.62, HOT[2] * fresh * 0.4], 1);
      }
      continue;
    }
    if (!part[p]) continue;
    const x = p % s.w, y = (p - x) / s.w;
    if (part[p] === 3) { put(oa.data, i, ink.line, 0.82); put(oe.data, i, ink.line, 0.42); }
    else if (part[p] === 2) { put(oa.data, i, ink.inner, 0.6); put(oe.data, i, ink.inner, 0.28); }
    else { const hatch = (x + y) % 4 === 0; put(oa.data, i, ink.wash, hatch ? 0.52 : 0.3); put(oe.data, i, ink.wash, hatch ? 0.24 : 0.12); }
  }
  A.ctx.putImageData(oa, 0, 0); E.ctx.putImageData(oe, 0, 0);
  const out: Sprite = { a: A.c, e: E.c, w: s.w, h: s.h, ax: s.ax, ay: s.ay };
  looks.set(key, out);
  return out;
}
