// How a damaged buildable looks: made from its own sprite, so every buildable there is, or will be, can be battered
// without a picture being drawn for it. The other way round from how one goes up (art/blueprints.ts).
//
//   damaged   pieces of it are missing, in ragged bites and holes; what is left round them is dark at the edge; and cracks
//             run across it. Every pixel has its place in the order they go in, so a thing only ever loses more of itself,
//             and gets back just what it lost as it is repaired.
//   broken    a good deal more missing at a stroke, everything dulled, and no light left in it. Or, for the few things
//             that need it (Durability.brokenArt), a sprite of its own, whole as it was drawn.
//
// A sprite of its own is only ever for the broken state. Damage short of that is always this (docs/sim/durability.md).
//
// How much is missing is not how much is lost: a chair with a tenth of its hit points left that was nine tenths air could
// not be told for a chair. `missingShare` has the numbers. Presentation only; the hit points are content/durability.ts.
import { BROKEN_UNDER, durabilityOf, hpShare, isBroken, isDamaged } from "../content/durability";
import { propDef } from "../content/props";
import type { Side } from "../content/facing";
import { hash2, mulberry } from "../core/rng";
import { makeCanvas, type Sprite } from "../util";
import { propSprite } from "./props";

/**
 * The share of a thing's pixels that are missing:
 *   GONE    of one that is `destroyed` in the end, just before it is. It comes on evenly: 70% lost, 31% missing.
 *   WORN    of one that `breaks`, at the last hit point it still works with. It has to look usable down to there...
 *   BROKE   ...and here is the step to broken, too big to miss, and
 *   WRECK   what is missing with no hit points left.
 */
export const MISSING = { GONE: 0.44, WORN: 0.18, BROKE: 0.34, WRECK: 0.46 } as const;
export function missingShare(kind: string, left: number): number {
  const d = durabilityOf(kind), lost = 1 - left;
  if (!d || lost <= 0) return 0;
  if (d.end === "destroyed") return MISSING.GONE * lost;
  if (left >= BROKEN_UNDER) return (MISSING.WORN * lost) / (1 - BROKEN_UNDER);
  return MISSING.BROKE + (MISSING.WRECK - MISSING.BROKE) * (1 - left / BROKEN_UNDER);
}

/** Looks between whole and nothing left. BROKEN_UNDER falls between two of them, so broken never looks merely damaged. */
export const WEAR_STAGES = 20;
/** Ways the damage can lie, so that two of a kind side by side are not battered alike. */
export const PATTERNS = 4;
/** A pixel this opaque is part of the thing; the fainter ones are the ground shadow painted under it. */
const SOLID = 200;
/** A scrap of up to this share of a thing's pixels, and never more than so many, does not stay up by itself. */
const CRUMB = { share: 0.03, most: 14 } as const;
/** How dark: the edge of a hole, a crack, and all of a thing that is broken; and how much of its colour that one has lost. A crack has a pale lip, or it could not be seen on dark wood. */
const RIM = 0.58, CRACK = 0.3, LIP = 1.4, DULL = 0.78, ASHEN = 0.7;

interface Crack { at: number; /** It shows once this share is lost. */ from: number }
interface Read { a: Uint8ClampedArray; e: Uint8ClampedArray; orders: Map<string, { rank: Float32Array; cracks: Crack[] }> }
const reads = new WeakMap<Sprite, Read>();
const worn = new WeakMap<Sprite, Map<string, Sprite>>();

function readSprite(s: Sprite): Read {
  let r = reads.get(s);
  if (!r) {
    const px = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, s.w, s.h).data;
    reads.set(s, (r = { a: px(s.a), e: px(s.e), orders: new Map() }));
  }
  return r;
}

/** Noise that comes in lumps about `size` px across, 0..1. */
function lumps(x: number, y: number, size: number, seed: number): number {
  const gx = Math.floor(x / size), gy = Math.floor(y / size), s = (t: number) => t * t * (3 - 2 * t), fx = s(x / size - gx), fy = s(y / size - gy);
  const top = hash2(gx, gy, seed) * (1 - fx) + hash2(gx + 1, gy, seed) * fx, low = hash2(gx, gy + 1, seed) * (1 - fx) + hash2(gx + 1, gy + 1, seed) * fx;
  return top * (1 - fy) + low * fy;
}

/** The order a sprite's pixels go in, 0..1 (NaN: nothing solid there), and where its cracks run. */
function orderOf(s: Sprite, r: Read, hangs: boolean, pattern: number) {
  const key = `${hangs}|${pattern}`, had = r.orders.get(key);
  if (had) return had;
  const { w, h } = s, rank = new Float32Array(w * h).fill(NaN);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && r.a[(y * w + x) * 4 + 3] >= SOLID;
  const list: { i: number; k: number }[] = [];
  let y0 = h, y1 = -1;
  for (let i = 0; i < w * h; i++) if (r.a[i * 4 + 3] >= SOLID) { const y = Math.floor(i / w); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y)) continue;
    // how deep in the thing it is (its edges go before its middle), and how near what holds it up: its foot, or its hook
    let deep = 1;
    while (deep < 5 && solid(x - deep, y) && solid(x + deep, y) && solid(x, y - deep) && solid(x, y + deep)) deep++;
    const held = y1 > y0 ? (hangs ? y1 - y : y - y0) / (y1 - y0) : 1;
    const k = lumps(x, y, 5, 311 + pattern) + 0.35 * hash2(x >> 1, y >> 1, 57 + pattern) + 0.07 * deep + 0.5 * held * held;
    list.push({ i: y * w + x, k });
  }
  list.sort((p, q) => p.k - q.k || p.i - q.i).forEach((o, n) => { rank[o.i] = n / list.length; });

  // cracks: each sets out from an edge and wanders across, forking off its way as it likes
  const rng = mulberry(w * 7919 + h * 104729 + pattern * 31 + (hangs ? 5 : 0)), cracks: Crack[] = [];
  const many = Math.max(1, Math.min(5, Math.round(list.length / 110)));
  for (let c = 0; c < many; c++) {
    const across = rng() < 0.5, back = rng() < 0.5;
    let x = across ? (back ? w - 1 : 0) : Math.floor(rng() * w), y = across ? y0 + Math.floor(rng() * (y1 - y0 + 1)) : back ? y1 : y0;
    const dx = across ? (back ? -1 : 1) : 0, dy = across ? 0 : back ? -1 : 1, steps = across ? w : y1 - y0 + 1;
    for (let n = 0; n < steps && !solid(x, y); n++) { x += dx; y += dy; }
    const far = Math.max(4, Math.round(steps * (0.4 + rng() * 0.45))), first = (c / many) * 0.45;
    for (let n = 0; n < far; n++) {
      if (solid(x, y)) cracks.push({ at: y * w + x, from: first + (n / far) * 0.5 });
      const turn = rng(), side = turn < 0.3 ? -1 : turn > 0.7 ? 1 : 0;
      if (across) { y += side; if (side === 0 || rng() < 0.75) x += dx; } else { x += side; if (side === 0 || rng() < 0.75) y += dy; }
    }
  }
  const made = { rank, cracks };
  r.orders.set(key, made);
  return made;
}

/** A scrap cut off from the rest would hang in the air: any that is small, and touches neither the floor nor the hook, goes with what held it. */
function dropCrumbs(w: number, h: number, gone: Uint8Array, stands: (x: number, y: number) => boolean, hangs: boolean, size: number) {
  const seen = new Uint8Array(w * h), parts: number[][] = [];
  let all = 0, y0 = h, y1 = -1;
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || !stands(i % w, Math.floor(i / w))) continue;
    const part = [i];
    seen[i] = 1;
    for (let q = 0; q < part.length; q++) {
      const x = part[q] % w, y = (part[q] - x) / w;
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = (y + dy) * w + x + dx; if (stands(x + dx, y + dy) && !seen[j]) { seen[j] = 1; part.push(j); } }
    }
    parts.push(part); all += part.length;
  }
  for (const part of parts) {
    if (part.length > size || part.length === all) continue;
    if (!part.some((i) => (hangs ? Math.floor(i / w) <= y0 + 1 : Math.floor(i / w) >= y1 - 1))) for (const i of part) gone[i] = 1;
  }
}

/** `s` with `missing` (0..1) of its pixels gone and the cracks of having lost `lost`. */
function wear(s: Sprite, missing: number, lost: number, broken: boolean, hangs: boolean, pattern: number): Sprite {
  const r = readSprite(s), { rank, cracks } = orderOf(s, r, hangs, pattern), { w, h } = s, n = w * h;
  const A = makeCanvas(w, h), E = makeCanvas(w, h), oa = A.ctx.createImageData(w, h), oe = E.ctx.createImageData(w, h);
  const gone = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (rank[i] < missing) gone[i] = 1;
  const stands = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && !Number.isNaN(rank[y * w + x]) && !gone[y * w + x];
  if (missing > 0) dropCrumbs(w, h, gone, stands, hangs, Math.min(CRUMB.most, Math.max(1, Math.round(rank.reduce((k, x) => (Number.isNaN(x) ? k : k + 1), 0) * CRUMB.share))));
  // the shadow painted with a thing goes where all of it that stood just there has gone
  const casts = (x: number, y: number) => {
    let was = false;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { if (stands(x + dx, y + dy)) return true; was ||= hole(x + dx, y + dy); }
    return !was;
  };
  const shade = new Float32Array(n).fill(broken ? DULL : 1);
  const hole = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && gone[y * w + x] === 1;
  for (let i = 0; i < n; i++) { const x = i % w, y = (i - x) / w; if (!gone[i] && (hole(x - 1, y) || hole(x + 1, y) || hole(x, y - 1) || hole(x, y + 1))) shade[i] *= RIM; }
  const open = cracks.filter((c) => broken || c.from < lost);
  for (const c of open) if ((c.at + 1) % w && shade[c.at + 1] === (broken ? DULL : 1)) shade[c.at + 1] *= LIP;
  for (const c of open) shade[c.at] = CRACK;
  for (let i = 0, d = 0; i < n; i++, d += 4) {
    if (gone[i] || (Number.isNaN(rank[i]) && r.a[d + 3] && !casts(i % w, Math.floor(i / w)))) continue;
    const grey = broken ? (r.a[d] * 0.3 + r.a[d + 1] * 0.59 + r.a[d + 2] * 0.11) * ASHEN : 0, own = broken ? 1 - ASHEN : 1;
    for (let c = 0; c < 3; c++) { oa.data[d + c] = (r.a[d + c] * own + grey) * shade[i]; oe.data[d + c] = broken ? 0 : r.e[d + c] * Math.min(1, shade[i]); }
    oa.data[d + 3] = r.a[d + 3]; oe.data[d + 3] = broken ? 0 : r.e[d + 3];
  }
  A.ctx.putImageData(oa, 0, 0); E.ctx.putImageData(oe, 0, 0);
  return { a: A.c, e: E.c, w, h, ax: s.ax, ay: s.ay };
}

/** The sprite of a kind with `left` (0..1) of its hit points: whole, damaged or broken. `pattern`: which way the damage lies. */
export function damagedSprite(kind: string, v: number, alt: boolean, left: number, pattern = 0, dir?: Side): Sprite | null {
  const d = durabilityOf(kind), stage = Math.floor(left * WEAR_STAGES + 1e-6), broken = d?.end === "breaks" && left < BROKEN_UNDER - 1e-9;
  if (broken && d.brokenArt) return propSprite(d.brokenArt, v, false);
  const s = propSprite(kind, v, alt && !broken, dir);
  if (!s || !d || stage >= WEAR_STAGES) return s;
  let looks = worn.get(s);
  if (!looks) worn.set(s, (looks = new Map()));
  const key = `${stage}|${pattern}`, had = looks.get(key);
  if (had) return had;
  const shown = stage / WEAR_STAGES, made = wear(s, missingShare(kind, shown), 1 - shown, broken, !!propDef(kind).wallMounted, pattern);
  looks.set(key, made);
  return made;
}

/** Which way the damage lies on this one. */
export function patternOf(id: string): number {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (Math.imul(n, 31) + id.charCodeAt(i)) | 0;
  return (n >>> 0) % PATTERNS;
}

/** A prop's sprite as it is now, damage and all: what everything that draws one asks for. `v`, `alt`: as for `propSprite`. */
export const propArt = (p: { id: string; kind: string; dmg: number; dir?: Side }, v: number, alt: boolean): Sprite | null =>
  isDamaged(p) || isBroken(p) ? damagedSprite(p.kind, v, alt, hpShare(p), patternOf(p.id), p.dir) : propSprite(p.kind, v, alt, p.dir);
