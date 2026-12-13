// The old road: a desire path worn from the Throne Road to the hunters' camp by
// the hunters going into the wood, and by nobody else. It crosses three sites of
// the overworld, so no one builder can lay it: this runs on the composed area,
// after woodGap.ts, and does two things.
//
//   1. Plants the ground where a straight track used to run, from the Throne
//      Road into the wood, so no ruled strip is left behind. The sites' builders
//      leave those rows bare, which keeps every older prop and id where it was.
//   2. Wears the path along content/geography.ts: HUNTERS_TRAIL. The line itself
//      is drawn into the floor (art/trail.ts); here the plants in it are trodden
//      out, the few things that block it are gone, and pebbles and the odd tuft
//      are left along it. Nothing built, mined or lived in is ever removed.
//
// Pure and deterministic (no DOM).
import { TS, T, FS } from "./content/tiles";
import { propDef } from "./content/props";
import { STRIP_AT as SITE_AT, ZONE, stripPx as sitePx, zoneRef, type StripSiteId } from "./content/places";
import { CAMP_WEAR, HUNTERS_TRAIL, WEST_ROAD } from "./content/geography";
import { hash2, mulberry } from "./core/rng";
import { landAt, WOOD_GAP } from "./woodGap";
import type { AreaData, PropDef, Trail } from "./map";

const SEED = 9511;
/** Half width (px) of the bare earth: on the path, and in the trodden ground round the fire. */
const PATH_R = 7, CAMP_R = 12;
/** No blocking footprint comes nearer the middle of the path than this (px): room for the golem and to spare. */
export const TRAIL_CLEAR = 12;
/** What feet can clear from a path. Anything else (remains, iron, the camp) stays, and the line must go round it. */
const TRODDEN_PROPS = new Set(["tree", "bush", "sapling", "stump", "log", "rock", "boulder", "fern", "tallgrass"]);
const TRODDEN_DECALS = new Set(["tuft", "flowers", "wildflowers", "weeds", "leaves", "mosspatch", "debris", "puddle", "hump", "hollow", "roots"]);
/** Where "go to the old road" arrived while the road ran straight (overworld tile): kept clear for orders saved then. */
const OLD_ANCHOR = { x: SITE_AT.oldroad.x + 24, y: 34 };

/** The middle waypoint of the path in a site, in that site's own px. */
export function trailAnchor(site: StripSiteId) {
  const mine = HUNTERS_TRAIL.filter((p) => p.site === site);
  const p = mine[mine.length >> 1];
  return { x: Math.round(p.x * TS), y: Math.round(p.y * TS) };
}

/** A smooth line (Catmull-Rom) through waypoints, sampled every few px, its width swelling and pinching. */
function line(way: readonly { site: StripSiteId; x: number; y: number }[], r: number, seed: number): Trail {
  const q = way.map((p) => { const o = sitePx(p.site); return { x: o.x + p.x * TS, y: o.y + p.y * TS }; });
  const pts: Trail["pts"] = [];
  for (let i = 0; i + 1 < q.length; i++) {
    const a = q[Math.max(0, i - 1)], b = q[i], c = q[i + 1], d = q[Math.min(q.length - 1, i + 2)];
    const steps = Math.max(1, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / 6));
    for (let s = i ? 1 : 0; s <= steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const at = (k: "x" | "y") => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
      const swell = (hash2(pts.length >> 3, seed, SEED) - 0.5) * 3;
      pts.push({ x: Math.round(at("x")), y: Math.round(at("y")), r: r + Math.round(swell) });
    }
  }
  return { pts };
}

const footprint = (kind: string, px: number, py: number) => {
  const b = propDef(kind).box;
  return b ? { x0: px - b[0] / 2, y0: py - b[1], x1: px + b[0] / 2, y1: py } : null;
};

/** Plants the old straight track's ground like the land either side of it. */
function plantOldRows(d: AreaData) {
  const W = d.w, rng = mulberry(SEED);
  const I = (x: number, y: number) => y * W + x;
  const { y0, y1 } = WEST_ROAD.surface;
  const x0 = SITE_AT.oldroad.x, x1 = WOOD_GAP.x1;
  const onRows = (y: number) => y >= y0 && y <= y1;
  // the wild's own end of the rows was opened from thicket and never given a ground
  for (let y = y0; y <= y1; y++) for (let x = SITE_AT.ruins.x; x < x1; x++) d.style[I(x, y)] = landAt(x, y).style;

  const occ = new Uint8Array(W * d.h), deco = new Uint8Array(W * d.h);
  const tiles = (f: { x0: number; y0: number; x1: number; y1: number }) => ({ x0: Math.floor(f.x0 / TS), y0: Math.floor(f.y0 / TS), x1: Math.floor((f.x1 - 0.01) / TS), y1: Math.floor((f.y1 - 0.01) / TS) });
  const take = (p: PropDef) => {
    const f = footprint(p.kind, p.x, p.y);
    if (!f) { deco[I(Math.floor(p.x / TS), Math.floor((p.y - 1) / TS))] = 1; return; }
    const t = tiles(f);
    for (let y = t.y0; y <= t.y1; y++) for (let x = t.x0; x <= t.x1; x++) occ[I(x, y)] = 1;
  };
  d.props.forEach(take);
  const tryPlace = (kind: string, tx: number, ty: number, v: number) => {
    const px = tx * TS + 8 + Math.round((hash2(tx, ty, SEED + 1) - 0.5) * 8), py = ty * TS + 16 - Math.round(hash2(tx, ty, SEED + 2) * 2.4);
    const f = footprint(kind, px, py), cx = Math.floor(px / TS), cy = Math.floor((py - 1) / TS);
    if (!f) { if (deco[I(cx, cy)] || occ[I(cx, cy)]) return; }
    else {
      // a blocking thing keeps the free ring every other has (so no pocket can form), and off the old arrival place
      if (Math.hypot(tx - OLD_ANCHOR.x, ty - OLD_ANCHOR.y) < 2.5) return;
      const t = tiles(f);
      for (let y = t.y0 - 1; y <= t.y1 + 1; y++) for (let x = t.x0 - 1; x <= t.x1 + 1; x++) {
        if (x <= x0 || d.grid[I(x, y)] !== T.FLOOR || occ[I(x, y)]) return;
        if (x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1 && deco[I(x, y)]) return;
      }
    }
    const zone = tx < SITE_AT.ruins.x ? zoneRef(ZONE.oldroad, "") : "";
    const p: PropDef = { id: `${zone}heal.${kind}@${tx},${ty}`, kind, x: px, y: py, v };
    d.props.push(p); take(p);
  };

  // the three rows and the row either side, where nothing that blocks was ever allowed; in a shuffled order
  const order: { x: number; y: number }[] = [];
  for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0; x < x1; x++) if (d.grid[I(x, y)] === T.FLOOR) order.push({ x, y });
  for (let i = order.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = order[i]; order[i] = order[j]; order[j] = t; }
  const first = d.props.length;
  for (const { x, y } of order) {
    const { land } = landAt(x, y), woods = land === "woods", r = rng();
    let c = 0;
    const pick = (p: number) => { c += p; return r < c; };
    if (pick(woods ? 0.28 : 0.04)) tryPlace("tree", x, y, (rng() * 3) | 0);
    else if (pick(woods ? 0.08 : 0.045)) tryPlace("bush", x, y, (rng() * 4) | 0);
    else if (pick(woods ? 0.04 : 0.015)) tryPlace("sapling", x, y, (rng() * 2) | 0);
    else if (pick(woods ? 0.012 : 0.018)) tryPlace("rock", x, y, (rng() * 4) | 0);
    // the rows either side already have their small plants
    else if (onRows(y) && pick(woods ? 0.24 : 0.07)) tryPlace(woods ? "fern" : "tallgrass", x, y, (rng() * 3) | 0);
  }

  const D = (kind: string, x: number, y: number, v = 0, w?: number) => { d.decals.push({ kind, x: Math.round(x), y: Math.round(y), v, ...(w ? { w } : {}) }); };
  for (const p of d.props.slice(first)) if (p.kind === "tree") {
    if (hash2(p.x, p.y, SEED + 3) < 0.65) D("shade", p.x + 6, p.y - 12, 0, 44 + Math.round(rng() * 14));
    if (rng() < 0.6) D("roots", p.x - 4, p.y - 4);
  }
  // the ground cover the builders never laid: the wild's end of the rows, and the Throne Road's east verge
  const verge = SITE_AT.oldroad.x - 2;
  for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = verge; x < x1; x++) {
    if (x >= SITE_AT.oldroad.x && (x < SITE_AT.ruins.x || !onRows(y))) continue;
    const s = d.style[I(x, y)], r = rng(), bx = x * TS, by = y * TS;
    if (s === FS.LEAF) { if (r < 0.38) D("leaves", bx + 8, by + 8); }
    else if (s === FS.GRASS || s === FS.MOSS) { if (r < 0.3) D("tuft", bx + 3 + rng() * 10, by + 6 + rng() * 9); else if (r < 0.34) D("flowers", bx + 8, by + 8, (rng() * 4) | 0); }
    else if (r < 0.08) D("pebbles", bx + 8, by + 8);
  }
}

/** Wears the path into a freshly composed overworld (in place) and returns it. */
export function wearHuntersTrail(d: AreaData): AreaData {
  plantOldRows(d);
  const path = line(HUNTERS_TRAIL, PATH_R, 1), camp = line(CAMP_WEAR, CAMP_R, 2);
  d.trails = [path, camp];
  const pts = [...path.pts, ...camp.pts];
  /** Does anything of the rect (or point) come within `by` px of the middle of the path? */
  const near = (x0: number, y0: number, x1: number, y1: number, by: number) =>
    pts.some((p) => Math.hypot(p.x - Math.max(x0, Math.min(x1, p.x)), p.y - Math.max(y0, Math.min(y1, p.y))) < by);

  const felled: PropDef[] = [];
  d.props = d.props.filter((p) => {
    if (!TRODDEN_PROPS.has(p.kind)) return true;
    const f = footprint(p.kind, p.x, p.y);
    const gone = f ? near(f.x0, f.y0, f.x1, f.y1, TRAIL_CLEAR) : near(p.x, p.y - 3, p.x, p.y - 3, PATH_R + 5);
    if (gone) felled.push(p);
    return !gone;
  });
  d.decals = d.decals.filter((c) => {
    // what lay under a felled tree goes with it
    if ((c.kind === "shade" || c.kind === "roots") && felled.some((p) => p.kind === "tree" && Math.abs(c.x - p.x) < 12 && Math.abs(c.y - p.y + 8) < 10)) return false;
    return !TRODDEN_DECALS.has(c.kind) || !near(c.x, c.y - 2, c.x, c.y - 2, PATH_R + 2);
  });
  // what a path gathers: grit in the middle, and grass hanging on along its edges
  for (let i = 3; i < path.pts.length - 1; i++) {
    const a = path.pts[i - 1], p = path.pts[i], len = Math.hypot(p.x - a.x, p.y - a.y) || 1;
    const nx = -(p.y - a.y) / len, ny = (p.x - a.x) / len, h = hash2(i, 3, SEED + 4);
    if (h < 0.07) d.decals.push({ kind: "pebbles", x: Math.round(p.x + (hash2(i, 4, SEED + 5) - 0.5) * 8), y: Math.round(p.y), v: 0 });
    else if (h > 0.8) {
      const side = (hash2(i, 5, SEED + 6) < 0.5 ? -1 : 1) * (p.r + 3 + hash2(i, 6, SEED + 7) * 6);
      d.decals.push({ kind: h > 0.93 ? "weeds" : "tuft", x: Math.round(p.x + nx * side), y: Math.round(p.y + ny * side + 3), v: 0 });
    }
  }
  return d;
}
