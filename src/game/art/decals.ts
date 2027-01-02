// Decals: everything painted flat onto the baked background (dungeon debris,
// carpets, puddles, the surface's humps, ridges, moss, leaves, roots...).
// bakeRegion (art/tiles.ts) draws the ones whose bounds reach the baked region.
// Presentation only.
import type { DecalDef } from "../map";
import { hash2, Pen, Rng, mulberry } from "../util";
import { glyphCell } from "../font";
import { S, WD, IR, GD } from "./palette";
import { drawTownDecal, townDecalExtent } from "./town";
import { soilColor } from "./fall";
import { drawHallDecal, hallDecalExtent } from "./halls/decals";
import { vn } from "./halls/noise";
import { drawHomeDecal, homeDecalExtent } from "./homeFittings";
import { drawMessDecal, messDecalExtent } from "./mess";

/**
 * Pixel bounds [left, top, right, bottom] of a decal relative to its (x, y),
 * so chunked bakes only redraw the decals that actually reach the chunk.
 * Kinds without an entry use the original generous window.
 */
function decalExtent(dc: DecalDef): [number, number, number, number] | null {
  const w = dc.w ?? 0, h = dc.h ?? 0;
  const town = townDecalExtent(dc);
  if (town) return town;
  const hall = hallDecalExtent(dc);
  if (hall) return hall;
  const home = homeDecalExtent(dc.kind, w, h);
  if (home) return home;
  const mess = messDecalExtent(dc);
  if (mess) return mess;
  switch (dc.kind) {
    case "tuft": return [-4, -5, 4, 1];
    case "flowers": return [-6, -4, 5, 4];
    case "roots": return [-9, 0, 9, 9];
    case "debris": return [0, 0, 8, 8];
    case "puddle": return [-2, -2, (w || 30) + 3, (h || 12) + 3];
    case "hump": case "hollow": case "earthspill": {
      const rx = Math.min(dc.kind === "earthspill" ? 38 : 36, (w || 40) >> 1) + 1, ry = Math.min(30, (h || 20) >> 1) + 1;
      return [-rx, -ry, rx, ry];
    }
    case "ridge": { const len = Math.min(112, w || 48), m = (h || 10) + 4; return dc.v & 1 ? [-m, -m, m, len + m] : [-m, -m, len + m, m]; }
    case "shade": { const rr = Math.min(36, (w || 40) >> 1) + 1; return [-rr, -rr, rr, rr]; }
    case "mosspatch": return [-21, -21, 21, 21];
    case "leaves": return [-9, -7, 10, 8];
    case "wildflowers": return [-9, -6, 9, 8];
    case "weeds": return [-7, -10, 7, 1];
    case "ivy": { const l = Math.min(40, w || 18) + 2; return [-l, -l, l, l]; }
    case "pebbles": return [-7, -5, 8, 6];
    case "rootfall": return [-9, 0, 9, 22];
    case "stones": return [-7, -5, 12, 9];
    case "plotletter": return [0, 0, 3 * w + 1, 5 * w + 1];
  }
  return null;
}

/** Absolute bounds of every decal, cached per decal list (recomputed when decals are appended). */
const boundsCache = new WeakMap<readonly DecalDef[], { n: number; b: Float32Array; cells: Map<number, number[]> }>();
export function decalBounds(decals: readonly DecalDef[]): Float32Array {
  return indexOf(decals).b;
}

/** Side of a decal index cell (px). */
const DCELL = 128;
interface DecalIndex { n: number; b: Float32Array; cells: Map<number, number[]> }
const cellKey = (cx: number, cy: number) => (cy + 0x8000) * 0x10000 + (cx + 0x8000);

/**
 * Bounds and a coarse grid over a decal list, kept per list and extended as decals are appended (an area's list only
 * ever grows: world/area.ts). A list that has shrunk or been swapped for another is indexed afresh.
 */
function indexOf(decals: readonly DecalDef[]): DecalIndex {
  let c: DecalIndex | undefined = boundsCache.get(decals);
  if (c && c.n === decals.length) return c;
  if (!c || c.n > decals.length) c = { n: 0, b: new Float32Array(0), cells: new Map() };
  const b = new Float32Array(decals.length * 4);
  b.set(c.b.subarray(0, c.n * 4));
  for (let i = c.n; i < decals.length; i++) {
    const dc = decals[i], e = decalExtent(dc) ?? [-40, -40, 120, 200];
    const x0 = (b[i * 4] = dc.x + e[0]), y0 = (b[i * 4 + 1] = dc.y + e[1]), x1 = (b[i * 4 + 2] = dc.x + e[2]), y1 = (b[i * 4 + 3] = dc.y + e[3]);
    for (let cy = Math.floor(y0 / DCELL); cy <= Math.floor(y1 / DCELL); cy++)
      for (let cx = Math.floor(x0 / DCELL); cx <= Math.floor(x1 / DCELL); cx++) {
        const k = cellKey(cx, cy), list = c.cells.get(k);
        if (list) list.push(i); else c.cells.set(k, [i]);
      }
  }
  c = { n: decals.length, b, cells: c.cells };
  boundsCache.set(decals, c);
  return c;
}

/**
 * The indices of the decals whose bounds reach the px rect, ascending (so drawn in the order they were laid, as a walk
 * of the whole list would). Looks only at the index cells the rect touches: a bake costs the decals near it, however
 * many the area holds.
 */
export function decalsNear(decals: readonly DecalDef[], X0: number, Y0: number, X1: number, Y1: number): number[] {
  if (!decals.length) return [];
  const ix = indexOf(decals), b = ix.b, out: number[] = [];
  const cx0 = Math.floor(X0 / DCELL), cx1 = Math.floor(X1 / DCELL), cy0 = Math.floor(Y0 / DCELL), cy1 = Math.floor(Y1 / DCELL);
  const one = cx0 === cx1 && cy0 === cy1;
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const list = ix.cells.get(cellKey(cx, cy));
    if (!list) continue;
    for (const i of list) { const k = i * 4; if (!(b[k + 2] < X0 || b[k] > X1 || b[k + 3] < Y0 || b[k + 1] > Y1)) out.push(i); }
  }
  if (one) return out; // one cell: already ascending, nothing twice
  out.sort((p, q) => p - q);
  let n = 0;
  for (let i = 0; i < out.length; i++) if (i === 0 || out[i] !== out[i - 1]) out[n++] = out[i];
  out.length = n;
  return out;
}

function ellipseFill(p: Pen, cx: number, cy: number, rx: number, ry: number, fn: (x: number, y: number, edge: boolean) => string | null) {
  for (let y = -ry; y <= ry; y++)
    for (let x = -rx; x <= rx; x++) {
      const v = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (v <= 1) {
        const c = fn(x, y, v > 0.7);
        if (c) p.p(cx + x, cy + y, c);
      }
    }
}

export function drawDecal(p: Pen, dc: DecalDef) {
  const r = mulberry(Math.floor(dc.x * 13 + dc.y * 7 + dc.v));
  const x = Math.round(dc.x), y = Math.round(dc.y);
  p.ox = 0; p.oy = 0;
  // the market town's buildings, rugs, ruts and the rest (art/town.ts)
  if (drawTownDecal(p, dc, r)) return;
  // the old halls' inlays, ruin and litter (art/halls/decals.ts)
  if (drawHallDecal(p, dc, x, y, r)) return;
  // rag rugs, sheepskins and rush mats, in people's houses (art/homeFittings.ts)
  if (drawHomeDecal(p, dc.kind, x, y, dc.w ?? 0, dc.h ?? 0, dc.v)) return;
  // the dust and dirt a floor gathers (art/mess.ts)
  if (drawMessDecal(p, dc, x, y, r)) return;
  switch (dc.kind) {
    case "tuft": {
      const cols = ["#4e7a3a", "#628e44", "#3a5e2c"];
      for (let i = 0; i < 5; i++) { const bx = x + ((r() * 6) | 0) - 3, h = 2 + ((r() * 3) | 0); p.r(bx, y - h, 1, h, cols[(r() * 3) | 0]); }
      break;
    }
    case "flowers": {
      const cols = ["#d8d0e8", "#e8c860", "#c86a8a", "#8ab0e8"];
      const c = cols[dc.v % cols.length];
      for (let i = 0; i < 4; i++) { const fx = x + ((r() * 10) | 0) - 5, fy = y + ((r() * 6) | 0) - 3; p.p(fx, fy + 1, "#3a5e2c"); p.p(fx, fy, c); }
      break;
    }
    case "dirtmound": {
      const w = dc.w ?? 40, h = dc.h ?? 18;
      ellipseFill(p, x, y, w >> 1, h >> 1, (ex, ey, edge) => edge ? (hash2(ex, ey, 51) < 0.5 ? "#5a4630" : null) : ey < -2 ? "#7a6448" : hash2(ex, ey, 52) < 0.06 ? "#8a8392" : "#6a5440");
      break;
    }
    case "stoneline": {
      // the top course of a buried wall, peeking through the turf
      const w = dc.w ?? 48;
      for (let bx = 0; bx < w; bx += 8) {
        if (r() < 0.25) continue;
        const sink = (r() * 3) | 0;
        p.o(x + bx, y + sink, 7, 4 - sink + 2, "#7a7268", "#2e2a26"); p.r(x + bx + 1, y + sink + 1, 4, 1, "#9a9288");
      }
      break;
    }
    case "roots": {
      for (let i = 0; i < 3; i++) { let rx = x, ry = y; for (let k = 0; k < 8; k++) { p.p(rx, ry, "#4a3420"); rx += ((r() * 3) | 0) - 1; ry += r() < 0.6 ? 1 : 0; } }
      break;
    }
    case "debris": {
      const k = 2 + ((r() * 3) | 0);
      for (let i = 0; i < k; i++) {
        const dx = (r() * 6) | 0, dy = (r() * 5) | 0;
        const s = r() < 0.3 ? 2 : 1;
        p.r(x + dx, y + dy + s, s, 1, "#18141a");
        p.r(x + dx, y + dy, s, s, r() < 0.5 ? S.l : S.m);
        if (s === 2) p.p(x + dx, y + dy, S.h);
      }
      break;
    }
    case "moss": {
      for (let i = 0; i < 9; i++) p.p(x + ((r() * 6) | 0), y + ((r() * 5) | 0), r() < 0.5 ? "#3e4a2a" : "#55633a");
      break;
    }
    case "puddle": {
      // organic noise-warped translucent stagnant water: darkened damp rim, glossy water letting floor paving show dimly through
      const rx = Math.max(4, Math.round((dc.w ?? 30) / 2)), ry = Math.max(3, Math.round((dc.h ?? 12) / 2));
      const cx = x + rx, cy = y + ry, seed = 70 + (dc.v & 7);
      for (let ey = -ry - 2; ey <= ry + 2; ey++)
        for (let ex = -rx - 2; ex <= rx + 2; ex++) {
          const wx = cx + ex, wy = cy + ey;
          const warp = (vn(wx, wy, 7, seed) - 0.5) * 0.42 + (vn(wx, wy, 3, seed + 9) - 0.5) * 0.16;
          const d = Math.hypot(ex / rx, ey / ry) + warp;
          if (d > 1.12) continue;
          if (d > 0.92) {
            // darkened damp absorption halo round the pool
            if (hash2(wx, wy, 4) > 0.32) p.p(wx, wy, "rgba(8,14,18,0.34)");
            continue;
          }
          // delicate meniscus catch-light along the far upper-left rim
          if (d > 0.80 && ey < 0 && ex < rx * 0.48 && hash2(wx >> 1, wy, 3) < 0.75) {
            p.p(wx, wy, "rgba(112,152,178,0.28)");
            continue;
          }
          // subtle lower-right rim refraction
          if (d > 0.85 && ey > 0 && hash2(wx, wy, 2) < 0.45) {
            p.p(wx, wy, "rgba(14,24,32,0.55)");
            continue;
          }
          // glossy semi-transparent dark water body letting refined paving dimly read through
          p.p(wx, wy, d < 0.46 ? "rgba(10,21,30,0.68)" : "rgba(16,30,42,0.52)");
          // soft diagonal vault sheen band + tiny ripple glint
          const sheen = Math.abs((ex * 0.45 + ey) + ry * 0.25);
          if (d < 0.68 && sheen < 0.72 && Math.abs(ex) < rx * 0.45 && hash2(wx >> 1, wy, 5) < 0.55) {
            p.p(wx, wy, "rgba(128,168,196,0.22)");
          } else if (d < 0.6 && hash2(wx, wy, 6) < 0.018) {
            p.p(wx, wy, "rgba(172,208,230,0.36)");
          }
        }
      break;
    }
    case "paper": {
      p.r(x, y, 4, 5, "#9a907a"); p.r(x + 1, y + 1, 2, 1, "#5a5040"); p.r(x + 1, y + 3, 2, 1, "#5a5040");
      break;
    }
    case "scorch": {
      for (let j = -8; j <= 8; j++) for (let i = -14; i <= 14; i++) {
        const v = (i * i) / 196 + (j * j) / 64;
        if (v < 1 && hash2(x + i, y + j, 50) > v * 0.9) p.p(x + i, y + j, v < 0.4 ? "#141010" : "#201a18");
      }
      break;
    }
    case "books": {
      const cols = ["#6e282d", "#2a3f68", "#36562e", "#72582a", "#5a2d5a"];
      const c = cols[(r() * cols.length) | 0];
      if (dc.v < 2) {
        p.r(x, y + 3, 5, 1, "rgba(0,0,0,0.36)");
        p.r(x, y, 5, 3, "#1a120c"); p.r(x, y, 4, 3, c); p.r(x + 1, y, 3, 1, "#cfc3a4"); p.p(x, y + 1, GD.m);
      } else {
        p.r(x + 1, y + 4, 3, 1, "rgba(0,0,0,0.36)");
        p.r(x, y, 4, 4, "#1a120c"); p.r(x, y, 3, 4, c); p.r(x, y + 1, 1, 2, "#c6b998"); p.p(x + 2, y + 1, GD.d);
      }
      if (dc.v === 3) {
        p.r(x + 4, y + 4, 5, 1, "rgba(0,0,0,0.32)");
        p.r(x + 4, y + 1, 5, 3, "#d0c6a8"); p.r(x + 4, y + 1, 2, 1, "#ebe2c6"); p.r(x + 6, y + 1, 1, 3, "#6e644e");
      }
      break;
    }
    case "chalk": {
      const c = "#7e7a86";
      if (dc.v === 0) { for (let i = 0; i < 6; i++) if (i % 2 === 0) p.p(x + i, y + ((i * 0.5) | 0), c); }
      else if (dc.v === 1) { p.p(x, y, c); p.p(x + 1, y - 1, c); p.p(x + 2, y, c); p.p(x + 1, y + 1, c); p.p(x + 4, y, c); }
      else { p.r(x, y, 1, 3, c); p.r(x, y, 3, 1, c); p.p(x + 2, y + 2, c); }
      break;
    }
    case "coins": {
      p.p(x, y, GD.m); p.p(x + 1, y, GD.l); p.p(x, y + 1, GD.d);
      if (dc.v) { p.p(x + 3, y + 2, GD.m); p.p(x + 4, y + 2, GD.d); }
      break;
    }
    case "weapon": {
      if (dc.v === 0) {
        // dropped weathered broadsword with fuller glint, crossguard & leather hilt
        p.r(x - 4, y + 1, 12, 1, "rgba(0,0,0,0.34)");
        p.r(x - 4, y, 3, 1, WD.d); p.p(x - 4, y, GD.m);
        p.r(x - 1, y - 1, 1, 3, IR.h); p.p(x - 1, y + 1, IR.d);
        p.r(x, y, 7, 1, IR.l); p.p(x + 2, y, "#7a4628"); p.p(x + 5, y, IR.h); p.p(x + 7, y, "#c4ced8");
      } else if (dc.v === 1) {
        // split iron-rimmed round wooden buckler
        p.r(x, y + 5, 7, 1, "rgba(0,0,0,0.34)");
        ellipseFill(p, x + 3, y + 3, 3, 2, (ex, ey, e) => (e ? (ey < 0 ? IR.l : IR.d) : ex < 0 ? "#7a5234" : "#523420"));
        p.p(x + 3, y + 3, IR.h); p.p(x + 2, y + 2, "#1a100a"); p.p(x + 4, y + 4, "#1a100a");
      } else {
        // snapped rusted spear lying on the flagstones
        p.r(x + 1, y - 1, 1, 10, "rgba(0,0,0,0.32)");
        p.r(x, y, 1, 8, WD.l); p.p(x, y + 4, WD.m); p.p(x, y + 8, "#b08a5a");
        p.r(x - 1, y - 2, 3, 2, IR.m); p.p(x, y - 3, IR.h); p.p(x - 1, y - 2, "#8e5a38");
      }
      break;
    }
    case "bars_broken": {
      // bent, wrenched-out gaol cell bars lying across the middle cell threshold
      p.r(x + 5, y + 1, 5, 2, IR.d); p.p(x + 6, y + 1, IR.h); // torn top socket
      p.r(x + 2, y + 7, 11, 1, "rgba(0,0,0,0.36)");
      p.line(x + 2, y + 6, x + 12, y + 5, IR.d); p.line(x + 3, y + 5, x + 9, y + 5, IR.l); p.p(x + 10, y + 5, "#8e5a38");
      p.r(x + 3, y + 11, 10, 1, "rgba(0,0,0,0.36)");
      p.line(x + 3, y + 10, x + 12, y + 11, IR.m); p.p(x + 4, y + 10, IR.h); p.p(x + 9, y + 11, "#7a4628");
      p.r(x + 1, y + 14, 8, 1, "rgba(0,0,0,0.34)");
      p.r(x + 1, y + 13, 8, 1, IR.d); p.r(x + 2, y + 13, 3, 1, IR.m);
      p.r(x + 5, y + 1, 1, 6, IR.l); p.p(x + 5, y + 7, "#8e5a38"); // jagged hanging stub
      p.r(x + 8, y + 1, 1, 3, IR.m);
      break;
    }
    case "door_open": {
      // unlocked heavy iron-bound vault door swung flush against the jamb
      p.r(x + 4, y - 1, 2, 15, "rgba(0,0,0,0.34)");
      p.r(x, y - 2, 4, 15, WD.o); p.r(x + 1, y - 1, 2, 13, WD.m); p.r(x + 1, y - 1, 1, 13, WD.l);
      for (const dy of [1, 6, 10]) { p.r(x, y + dy, 4, 1, IR.h); p.p(x + 3, y + dy, IR.d); }
      p.p(x + 3, y + 4, GD.l);
      break;
    }
    default:
      drawWildDecal(p, dc, x, y, r);
  }
}


/** Shading-only mound: sunlit crest, shadowed foot, dithered so it stays pixel art. v=1 shows bare soil on the crest. */
function hump(p: Pen, cx: number, cy: number, rx: number, ry: number, bare: boolean, seed: number) {
  ellipseFill(p, cx, cy, rx, ry, (ex, ey, edge) => {
    const wx = cx + ex, wy = cy + ey, d = hash2(wx, wy, seed);
    const v = (ex * ex) / (rx * rx) + (ey * ey) / (ry * ry);
    if (ey > ry * 0.35) return edge ? ((wx + wy) & 1 ? "rgba(8,10,6,0.30)" : null) : d < 0.5 ? "rgba(8,10,6,0.16)" : null;
    if (ey < -ry * 0.2 && v < 0.75) {
      if (bare && v < 0.45 && d < 0.75) return d < 0.08 ? "#8a7c66" : d < 0.4 ? "#6e5a42" : "#7a6448";
      return d < 0.55 ? "rgba(255,236,190,0.10)" : null;
    }
    return edge && d < 0.3 ? null : d < 0.3 ? "rgba(255,236,190,0.05)" : null;
  });
}

/** Surface wilderness decals and the dungeon's collapsed-entrance decals. */
function drawWildDecal(p: Pen, dc: DecalDef, x: number, y: number, r: Rng) {
  switch (dc.kind) {
    case "hump": {
      hump(p, x, y, Math.min(36, (dc.w ?? 28) >> 1), Math.min(30, (dc.h ?? 14) >> 1), dc.v === 1, 120);
      break;
    }
    case "ridge": {
      // a long low bank of earth over a buried wall course: chained humps with a wobble
      const len = Math.min(112, dc.w ?? 48), th = dc.h ?? 10, vert = dc.v & 1, bare = (dc.v & 2) !== 0;
      for (let s = 0; s < len; s += 6) {
        const wob = Math.round((hash2(x + s, y, 121) - 0.5) * 4);
        const rr = (th >> 1) + ((hash2(x, y + s, 122) * 3) | 0);
        if (vert) hump(p, x + wob, y + s, Math.max(3, rr - 1), rr + 2, bare, 123);
        else hump(p, x + s, y + wob, rr + 3, Math.max(3, rr - 1), bare, 123);
      }
      break;
    }
    case "hollow": {
      // a sunken patch: the shadow falls on the far (top) lip, light on the near one
      const rx = Math.min(36, (dc.w ?? 40) >> 1), ry = Math.min(30, (dc.h ?? 20) >> 1);
      ellipseFill(p, x, y, rx, ry, (ex, ey, edge) => {
        const wx = x + ex, wy = y + ey, d = hash2(wx, wy, 124);
        if (ey < -ry * 0.45) return edge ? (d < 0.6 ? "rgba(6,8,4,0.26)" : null) : d < 0.7 ? "rgba(6,8,4,0.20)" : null;
        if (ey > ry * 0.5 && edge) return d < 0.5 ? "rgba(255,236,190,0.10)" : null;
        return d < 0.4 ? "rgba(6,8,4,0.08)" : null;
      });
      break;
    }
    case "mosspatch": {
      const rr = Math.min(20, (dc.w ?? 14) >> 1), cols = dc.v === 1 ? ["#5a7a2c", "#6e8e34", "#46622a"] : ["#3e5e2a", "#527636", "#2e4a22"];
      ellipseFill(p, x, y, rr, Math.max(2, rr - 2 - (dc.v & 1)), (ex, ey, edge) => {
        const d = hash2(x + ex, y + ey, 125);
        if (edge && d < 0.55) return null;
        return d < 0.08 ? "#8aa848" : cols[(d * 3) | 0];
      });
      break;
    }
    case "leaves": {
      const cols = ["#7a5630", "#946a34", "#5e4228", "#8a4a2a", "#a07c40", "#4e6230"];
      const k = 5 + ((r() * 6) | 0);
      for (let i = 0; i < k; i++) {
        const lx = x + ((r() * 16) | 0) - 8, ly = y + ((r() * 12) | 0) - 6, c = cols[(r() * cols.length) | 0];
        p.r(lx, ly, 2, 1, c); if (r() < 0.5) p.p(lx + (r() < 0.5 ? 0 : 1), ly + 1, "#2a2014");
      }
      break;
    }
    case "wildflowers": {
      const sets = [["#d8d0e8", "#e8c860"], ["#c86a8a", "#e8a0b8"], ["#8ab0e8", "#d8d0e8"], ["#e8c860", "#e89a40"]];
      const cs = sets[dc.v % sets.length], k = 7 + ((r() * 6) | 0);
      for (let i = 0; i < k; i++) {
        const fx = x + ((r() * 14) | 0) - 7, fy = y + ((r() * 9) | 0) - 4, h = 1 + ((r() * 2) | 0);
        p.r(fx, fy + 1, 1, h, r() < 0.5 ? "#3a5e2c" : "#4e7a3a");
        p.p(fx, fy, cs[(r() * 2) | 0]);
        if (r() < 0.3) { p.p(fx - 1, fy, cs[0]); p.p(fx + 1, fy, cs[0]); }
      }
      break;
    }
    case "weeds": {
      // taller, seed-headed weeds: they grow thick on the soil over buried walls
      const cols = ["#5e7e3a", "#6e8a40", "#4a6a30", "#7a8a48"], k = 6 + ((r() * 4) | 0);
      for (let i = 0; i < k; i++) {
        const bx = x + ((r() * 10) | 0) - 5, h = 4 + ((r() * 5) | 0), lean = r() < 0.5 ? -1 : 1;
        for (let j = 0; j < h; j++) p.p(bx + (j > h * 0.6 ? lean : 0), y - j, cols[(r() * cols.length) | 0]);
        if (r() < 0.5) p.p(bx + lean, y - h, "#a89a5a");
      }
      break;
    }
    case "ivy": {
      // a creeping vine with paired leaves; v picks the general heading
      const dir = [[1, 0], [0, 1], [1, 1], [-1, 1]][dc.v & 3];
      let vx = x, vy = y;
      const len = Math.min(40, dc.w ?? 18);
      for (let i = 0; i < len; i++) {
        p.p(vx, vy, "#2e3e1c");
        if (i % 3 === 1) { p.p(vx - dir[1], vy + dir[0] - 1, r() < 0.5 ? "#4e7a34" : "#3a6228"); if (r() < 0.6) p.p(vx + dir[1], vy - dir[0] + 1, "#5a8a3c"); }
        vx += dir[0] + (r() < 0.25 ? (r() < 0.5 ? -1 : 1) : 0) * (dir[0] ? 0 : 1);
        vy += dir[1] + (r() < 0.25 ? (r() < 0.5 ? -1 : 1) : 0) * (dir[1] ? 0 : 1);
      }
      break;
    }
    case "shade": {
      // dappled canopy shadow: soft dark blotches with sun flecks left open (2px dapples)
      const rr = Math.min(36, (dc.w ?? 40) >> 1), ry = Math.min(28, Math.round(rr * 0.7));
      for (let ey = -ry; ey <= ry; ey += 2) for (let ex = -rr; ex <= rr; ex += 2) {
        const v = (ex * ex) / (rr * rr) + (ey * ey) / (ry * ry);
        if (v > 1) continue;
        const wx = x + ex, wy = y + ey;
        const b = hash2(wx >> 2, wy >> 2, 126) * 0.6 + hash2(wx >> 3, wy >> 3, 127) * 0.4;
        if (b > 0.68 || (v > 0.7 && hash2(wx, wy, 128) < 0.5)) continue;
        p.r(wx, wy, 2, 2, b < 0.3 ? "rgba(4,8,10,0.22)" : "rgba(4,8,10,0.12)");
      }
      break;
    }
    case "plotletter": {
      // one letter of a plot's name (kingdom.ts), marked out on the ground in limewash: `v` the character, `w` the side of
      // one cell of its 3 x 5 grid. Thin at the edges and worn through in places, over a darker line that lifts it off the grass
      const ch = String.fromCharCode(dc.v), s = dc.w ?? 4;
      const ink = (i: number, j: number) => i >= 0 && j >= 0 && i < 3 * s && j < 5 * s && glyphCell(ch, Math.floor(i / s), Math.floor(j / s));
      for (let j = 0; j <= 5 * s; j++) for (let i = 0; i <= 3 * s; i++) {
        if (!ink(i, j)) { if (ink(i - 1, j - 1)) p.p(x + i, y + j, "rgba(20,18,12,0.5)"); continue; }
        const h = hash2(x + i, y + j, 61), worn = hash2((x + i) >> 2, (y + j) >> 2, 62), rim = !ink(i - 1, j) || !ink(i + 1, j) || !ink(i, j - 1) || !ink(i, j + 1);
        if (s > 4 && h < (worn < 0.16 ? 0.4 : rim ? 0.12 : 0.03)) continue;
        p.p(x + i, y + j, h > 0.8 ? "#f0e8d0" : h > 0.25 ? "#e2d8bc" : "#c8bd9e");
      }
      break;
    }
    case "pebbles": {
      const k = 3 + ((r() * 4) | 0);
      for (let i = 0; i < k; i++) {
        const sx = x + ((r() * 12) | 0) - 6, sy = y + ((r() * 8) | 0) - 4, big = r() < 0.3;
        p.r(sx, sy + 1, big ? 2 : 1, 1, "#2a2420");
        p.r(sx, sy, big ? 2 : 1, 1, r() < 0.5 ? "#8a8478" : "#6e685e");
        if (r() < 0.3) p.p(sx + 1, sy + 1, "#4e6a30");
      }
      break;
    }
    // ---- dungeon: the collapsed surface gate
    case "earthspill": {
      // a fan of earth that poured in when the gate fell, the same clods as lie under the fall (art/fall.ts);
      // it thins toward the room
      const rx = Math.min(38, (dc.w ?? 48) >> 1), ry = Math.min(30, (dc.h ?? 24) >> 1);
      ellipseFill(p, x, y, rx, ry, (ex, ey) => {
        const wx = x + ex, wy = y + ey, d = hash2(wx, wy, 130), v = (ex * ex) / (rx * rx) + (ey * ey) / (ry * ry);
        if (d < v * 0.9 - 0.15) return null;
        return soilColor(wx, wy, v > 0.55 ? 2 : 3, 300, 0, true);
      });
      break;
    }
    case "rootfall": {
      // roots forced through the broken vault: they hang and trail across the floor
      const k = 2 + (dc.v & 1);
      for (let i = 0; i < k; i++) {
        let rx = x + ((r() * 10) | 0) - 5, ry = y;
        const len = 8 + ((r() * 10) | 0);
        for (let j = 0; j < len; j++) {
          p.p(rx, ry, j < 3 ? "#5a4028" : "#3e2c1a");
          if (j > 2 && r() < 0.18) p.p(rx + (r() < 0.5 ? -1 : 1), ry + 1, "#2e2214");
          rx += r() < 0.3 ? (r() < 0.5 ? -1 : 1) : 0; ry += 1;
        }
      }
      break;
    }
    case "stones": {
      const k = 2 + ((r() * 3) | 0);
      for (let i = 0; i < k; i++) {
        const sx = x + ((r() * 12) | 0) - 6, sy = y + ((r() * 8) | 0) - 4, w = 2 + ((r() * 3) | 0), h = 2 + ((r() * 2) | 0);
        p.r(sx, sy + h, w, 1, "#141016");
        p.r(sx, sy, w, h, r() < 0.5 ? S.m : S.l);
        p.r(sx, sy, w - 1, 1, S.h);
        p.p(sx + w - 1, sy + h - 1, S.d);
      }
      break;
    }
  }
}
