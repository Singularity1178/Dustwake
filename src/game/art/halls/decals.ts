// What lies flat on the halls' floors: the inlays and rugs they were furnished
// with, and what twenty years have left over them (stains, fallen masonry and
// timber, rotted boards, webs, bones, straw, broken crockery). Painted into the
// background bake after the floor (art/decals.ts hands these kinds here).
// Presentation only.
//
// Most take their place and size from (x, y, w, h) with (x, y) the top left of
// what they cover; the scattered ones are centred on (x, y).
import type { DecalDef } from "../../map";
import { hash2, Pen, Rng } from "../../util";
import { S, WD, IR, GD, BN } from "../palette";
import { cobbles, vn } from "./noise";

const rect = (dc: DecalDef, w: number, h: number): [number, number] => [dc.w ?? w, dc.h ?? h];

/** Pixel bounds [left, top, right, bottom] relative to (x, y), or null for a kind that is not ours. */
export function hallDecalExtent(dc: DecalDef): [number, number, number, number] | null {
  switch (dc.kind) {
    case "carpet": { const [w, h] = rect(dc, 32, 64); return [0, 0, w, h]; }
    case "dais": { const [w, h] = rect(dc, 96, 48); return [-4, 0, w + 4, h + 4]; }
    case "bones": return [-8, -7, 10, 8];
    case "cobweb": return [0, 0, 17, 17];
    case "crack": return [-14, -14, 16, 16];
    case "h_grime": case "h_straw": case "h_rubble": { const [w, h] = rect(dc, 32, 20); return [-(w >> 1) - 4, -(h >> 1) - 4, (w >> 1) + 5, (h >> 1) + 5]; }
    case "h_block": return [-12, -10, 16, 12];
    case "h_beam": { const [w] = rect(dc, 48, 6); return [-2, -2 - (w >> 2), w + 4, 12 + (w >> 2)]; }
    case "h_hole": case "h_rug": case "h_inlay": case "h_gutter": case "h_clean": case "h_cradle": case "h_kerb": case "h_ruts": { const [w, h] = rect(dc, 32, 20); return [-3, -3, w + 3, h + 3]; }
    case "h_seal": { const [w] = rect(dc, 40, 40); return [-(w >> 1) - 1, -(w >> 1) - 1, (w >> 1) + 2, (w >> 1) + 2]; }
    case "h_drain": return [-8, -7, 9, 8];
    case "h_socket": return [-9, -7, 10, 8];
    case "h_shards": return [-10, -8, 11, 9];
    case "h_wax": return [-7, -5, 8, 8];
    case "h_tally": return [0, 0, 30, 10];
    case "h_drag": { const [w] = rect(dc, 30, 8); return [-2, -4, w + 2, 10]; }
    case "h_ash": return [-12, -8, 13, 9];
    case "h_sprout": return [-10, -10, 11, 6];
    case "h_banner": return [-2, -2, 28, 18];
    case "h_books": return [-12, -9, 13, 10];
    case "h_arrow": return [-8, -8, 12, 12];
    case "h_page": return [-3, -1, 11, 8];
    case "h_chain": return [-2, -6, 22, 10];
    case "h_web": { const [w, h] = rect(dc, 28, 22); return [-1, -1, w + 1, h + 1]; }
  }
  return null;
}

/** A blot with a ragged, dithered edge: `fn` colours a pixel by how far out it lies (0 the middle, 1 the rim). */
function blot(p: Pen, cx: number, cy: number, w: number, h: number, seed: number, fn: (x: number, y: number, v: number) => string | null) {
  const rx = Math.max(1, w / 2), ry = Math.max(1, h / 2);
  for (let j = -Math.ceil(ry) - 3; j <= ry + 3; j++) for (let i = -Math.ceil(rx) - 3; i <= rx + 3; i++) {
    const x = cx + i, y = cy + j;
    const v = Math.hypot(i / rx, j / ry) + (vn(x, y, 7, seed) - 0.5) * 0.85;
    if (v >= 1) continue;
    const c = fn(x, y, Math.max(0, v));
    if (c) p.p(x, y, c);
  }
}

const GRIME: [string, string][] = [
  ["rgba(6,9,12,0.42)", "rgba(6,9,12,0.20)"], // 0 damp
  ["rgba(10,7,6,0.62)", "rgba(10,7,6,0.30)"], // 1 soot
  ["rgba(52,80,36,0.55)", "rgba(52,80,36,0.28)"], // 2 algae
  ["rgba(126,62,22,0.46)", "rgba(126,62,22,0.22)"], // 3 rust
  ["rgba(176,162,134,0.30)", "rgba(176,162,134,0.15)"], // 4 dust and fine mortar
  ["rgba(58,10,8,0.55)", "rgba(58,10,8,0.30)"], // 5 an old dark stain
  ["rgba(228,196,148,0.055)", "rgba(228,196,148,0.03)"], // 6 trodden pale
  ["rgba(40,26,12,0.46)", "rgba(40,26,12,0.24)"], // 7 grease and spilled drink
];
/** `h_grime` v 8: spilled meal, drawn as powder (thick and speckled in the middle, scattered at the edge). */
const FLOUR = 8;

/** A fallen stone seen from above and a little to the south: shadow, lit top, darker front. */
function stone(p: Pen, x: number, y: number, w: number, h: number, tone: number) {
  const top = ["#6e6874", "#76685a", "#6c7080"][tone % 3], lit = ["#948d9a", "#9a8a76", "#8e94a6"][tone % 3], front = ["#3c3743", "#44392f", "#3a3e4c"][tone % 3];
  p.r(x + 1, y + h, w, 2, "rgba(0,0,0,0.38)");
  p.r(x, y, w, h, front);
  p.r(x, y, w, Math.max(1, h - 2), top);
  p.r(x, y, w - 1, 1, lit);
  p.r(x, y, 1, Math.max(1, h - 2), lit);
}

function skull(p: Pen, x: number, y: number) {
  p.r(x - 1, y + 4, 6, 1, "rgba(0,0,0,0.4)");
  p.r(x, y, 4, 1, BN.l); p.r(x - 1, y + 1, 6, 2, BN.m); p.r(x, y + 3, 4, 1, BN.d);
  p.p(x, y + 2, "#1a1410"); p.p(x + 3, y + 2, "#1a1410"); p.p(x + 1, y + 3, "#3a3428"); p.p(x + 1, y + 1, BN.l);
}

export function drawHallDecal(p: Pen, dc: DecalDef, x: number, y: number, r: Rng): boolean {
  switch (dc.kind) {
    case "carpet": {
      // the royal runner: faded in drifts, gnawed through, its ends frayed to threads
      const w = dc.w ?? 32, h = dc.h ?? 64;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const wx = x + i, wy = y + j, edge = Math.min(i, w - 1 - i);
        const gone = vn(wx, wy, 9, 40) * 0.7 + vn(wx, wy, 3, 41) * 0.3 + (edge < 3 ? 0.1 : 0) + (j < 8 || j > h - 12 ? 0.14 : 0);
        if (gone > 0.77) continue;
        const dx = Math.abs(i - (w - 1) / 2), m = ((j % 24) + 24) % 24, dm = Math.abs(m - 12);
        let c: string;
        if (edge === 0) c = "#3a1014";
        else if (edge === 1 || edge === 5) c = GD.d;
        else if (edge < 5) c = edge === 3 && j % 6 < 3 ? GD.m : "#48141c";
        else if (dx + dm < 7) c = dx + dm > 5 ? GD.d : dx + dm < 2 ? "#a24038" : "#5c181e";
        else c = (i + j) & 1 ? "#721f25" : "#68191f";
        if (gone > 0.72) c = (wx + wy) & 1 ? "#3c1418" : "#6a5640"; // threadbare: the backing shows
        p.p(wx, wy, c);
        const fade = vn(wx, wy, 19, 42);
        if (fade > 0.6) p.p(wx, wy, fade > 0.72 || (wx + wy) & 1 ? "rgba(150,124,104,0.17)" : "rgba(150,124,104,0.09)");
      }
      // the shadow of its thickness
      for (let j = 4; j < h - 6; j++) if (vn(x + w, y + j, 9, 40) < 0.6) p.p(x + w, y + j, "rgba(0,0,0,0.35)");
      return true;
    }
    case "dais": {
      // three steps up to the throne, the lowest the widest
      const w = dc.w ?? 96, h = dc.h ?? 48;
      const step = (sx: number, sy: number, sw: number, sh: number, top: string, seed: number) => {
        p.r(sx, sy, sw, sh, top);
        for (let i = 0; i < sw; i++) for (let j = 0; j < sh - 5; j++) {
          const n = vn(sx + i, sy + j, 11, seed);
          if (n > 0.66) p.p(sx + i, sy + j, "rgba(255,244,230,0.07)");
          else if (n < 0.3) p.p(sx + i, sy + j, "rgba(0,0,0,0.12)");
        }
        for (let i = 21; i < sw - 4; i += 24) p.r(sx + i, sy + 1, 1, sh - 6, "rgba(0,0,0,0.30)");
        p.r(sx, sy, 1, sh - 4, "#b0a4b0"); p.r(sx + sw - 1, sy, 1, sh - 4, "#4a424e");
        p.r(sx, sy + sh - 5, sw, 1, "#c0b4bc"); // the nosing
        p.r(sx, sy + sh - 4, sw, 3, "#544a58");
        p.r(sx, sy + sh - 1, sw, 1, "#1e1a22");
        for (let i = 0; i < sw; i += 1) if (hash2(sx + i, sy, 43) < 0.04) p.r(sx + i, sy + sh - 5, 2, 2, "#2a242e");
      };
      p.r(x - 3, y + h, w + 6, 3, "rgba(0,0,0,0.35)");
      step(x - 3, y + h - 18, w + 6, 18, "#6a5e6a", 44);
      step(x + 5, y + h - 28, w - 10, 20, "#766874", 45);
      step(x + 13, y, w - 26, h - 17, "#82727e", 46);
      p.r(x + 13, y, w - 26, 1, "#2a242e");
      return true;
    }
    case "bones": {
      if (dc.v === 0) { skull(p, x, y); p.r(x - 6, y + 4, 4, 1, BN.d); p.r(x + 5, y + 5, 4, 1, BN.m); p.p(x + 8, y + 4, BN.m); }
      else if (dc.v === 1) {
        // a ribcage on its back: the spine, the ribs curving down to it, some of them gone
        p.r(x - 4, y + 5, 10, 1, "rgba(0,0,0,0.35)");
        for (let k = 0; k < 6; k++) p.p(x, y - 4 + k * 2, BN.d);
        for (let k = 0; k < 4; k++) {
          const yy = y - 3 + k * 2, span = k === 0 || k === 3 ? 3 : 4;
          for (const side of [-1, 1]) {
            if (k === 3 && side > 0) continue;
            for (let i = 1; i <= span; i++) p.p(x + side * i, yy + (i === span ? 1 : i === 1 ? 0 : -1), i === span ? BN.d : BN.m);
          }
        }
        p.r(x - 2, y + 6, 5, 1, BN.d); p.line(x + 5, y + 3, x + 8, y + 6, BN.m);
      } else {
        // long bones lying where they were dragged, and a skull rolled off
        p.line(x - 6, y + 2, x + 2, y - 1, BN.m); p.line(x - 2, y - 3, x + 3, y + 4, BN.d);
        p.p(x - 7, y + 2, BN.l); p.p(x + 3, y + 5, BN.m);
        skull(p, x + 4, y - 2);
      }
      return true;
    }
    case "cobweb": {
      // v 0: a north-west corner, v 1: north-east. Strands from the corner, hung with arcs.
      const left = !dc.v, bx = left ? x : x + 15, s = left ? 1 : -1;
      const web = (a: number) => `rgba(206,204,214,${a})`;
      for (const [ex, ey] of [[15, 1], [13, 7], [8, 12], [1, 15]]) {
        const n = Math.max(ex, ey);
        for (let i = 0; i <= n; i++) p.p(bx + s * Math.round((ex * i) / n), y + Math.round((ey * i) / n), web(0.34));
      }
      for (const rad of [5, 9, 13]) for (let a = 0; a <= 24; a++) {
        const t = (a / 24) * (Math.PI / 2), sag = 1 - Math.abs(Math.sin(t * 3)) * 0.14;
        p.p(bx + s * Math.round(Math.cos(t) * rad * sag), y + Math.round(Math.sin(t) * rad * sag), web(rad > 9 ? 0.16 : 0.24));
      }
      return true;
    }
    case "h_web": {
      // a great drape of web slung across a corner or between two things
      const w = dc.w ?? 28, h = dc.h ?? 22, flip = dc.v & 1;
      for (let k = 0; k < 7; k++) {
        const y0 = Math.round((k / 7) * h), x1 = Math.round(w - (k / 7) * w);
        const n = Math.max(x1, 1);
        for (let i = 0; i <= n; i++) {
          const t = i / n, sag = Math.sin(t * Math.PI) * (2 + k * 0.5);
          const xx = flip ? w - i : i;
          if (hash2(x + i, y + k, 47) < 0.8) p.p(x + xx, y + Math.round(y0 * (1 - t) + sag), `rgba(206,204,214,${0.26 - k * 0.02})`);
        }
      }
      for (let i = 0; i < 9; i++) p.p(x + ((r() * w * 0.6) | 0) + (flip ? w * 0.4 : 0), y + ((r() * h * 0.5) | 0), "rgba(220,218,226,0.4)");
      return true;
    }
    case "crack": {
      // a split running across the paving, forking
      const draw = (cx: number, cy: number, dx: number, dy: number, len: number) => {
        for (let i = 0; i < len; i++) {
          p.p(cx, cy, "rgba(8,6,8,0.78)");
          p.p(cx, cy + 1, "rgba(255,240,220,0.13)");
          const j = r();
          cx += dx + (dy && j < 0.3 ? (j < 0.15 ? -1 : 1) : 0);
          cy += dy + (dx && j < 0.45 ? (j < 0.22 ? -1 : 1) : 0);
        }
        return [cx, cy] as const;
      };
      const dx = dc.v & 1 ? -1 : 1, down = dc.v & 2 ? 1 : 0;
      const [mx, my] = draw(x, y, down ? 0 : dx, down, 6 + ((r() * 6) | 0));
      draw(mx, my, down ? dx : dx, down ? 0 : 1, 3 + ((r() * 3) | 0));
      draw(mx, my, down ? 0 : dx, down ? 1 : 0, 3 + ((r() * 5) | 0));
      return true;
    }
    case "h_grime": {
      if (dc.v === FLOUR) {
        blot(p, x, y, dc.w ?? 24, dc.h ?? 14, 56, (px, py, v) => (hash2(px, py, 49) < 1 - v * 1.1 ? (hash2(px, py, 46) < 0.18 ? "#e0d6bc" : "#bcb094") : null));
        return true;
      }
      const [deep, light] = GRIME[dc.v % GRIME.length];
      const solid = dc.v !== 6;
      blot(p, x, y, dc.w ?? 32, dc.h ?? 20, 48 + dc.v, (px, py, v) => (v < 0.55 ? (hash2(px, py, 49) < 0.9 ? deep : light) : v < 0.82 ? light : solid && (px + py) & 1 ? light : null));
      return true;
    }
    case "h_rubble": {
      // grit and broken stone strewn over a patch: thick in the middle, a few big pieces
      const w = dc.w ?? 32, h = dc.h ?? 20, tone = dc.v % 3;
      blot(p, x, y, w, h, 50, (px, py, v) => (hash2(px, py, 51) < 0.2 * (1 - v) ? (hash2(px, py, 52) < 0.5 ? "#8c8690" : "#2a262e") : v < 0.5 ? "rgba(150,138,118,0.18)" : null));
      const n = Math.max(2, Math.round((w * h) / 90));
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r());
        const sx = x + Math.round(Math.cos(a) * d * w * 0.48), sy = y + Math.round(Math.sin(a) * d * h * 0.48);
        const big = r() < 0.2 && d < 0.7;
        stone(p, sx, sy, big ? 4 + ((r() * 3) | 0) : 2 + ((r() * 2) | 0), big ? 4 : 2 + ((r() * 2) | 0), tone);
      }
      return true;
    }
    case "h_block": {
      const tone = (dc.v >> 2) % 3;
      switch (dc.v & 3) {
        case 0: // a squared block, cracked across
          stone(p, x - 6, y - 4, 12, 9, tone); p.line(x - 1, y - 4, x + 2, y + 2, "#1c1820"); break;
        case 1: // a drum of a column, rolled on its side
          p.r(x - 8, y + 6, 17, 2, "rgba(0,0,0,0.38)");
          p.r(x - 8, y - 4, 14, 10, "#625c6a"); p.r(x - 8, y - 4, 14, 1, "#948e9c"); p.r(x - 8, y + 3, 14, 3, "#3a3642");
          for (let k = 0; k < 4; k++) p.r(x - 8, y - 2 + k * 2, 14, 1, "#787282");
          p.r(x + 6, y - 3, 4, 8, "#8a8494"); p.r(x + 7, y - 2, 2, 6, "#a49eae"); p.p(x + 7, y + 1, "#4a4654");
          break;
        case 2: // two lengths of coping, broken where they landed
          stone(p, x - 10, y - 3, 9, 5, tone); stone(p, x + 1, y, 10, 5, tone); stone(p, x - 2, y + 4, 3, 2, tone); break;
        default: // small heap of three
          stone(p, x - 7, y - 1, 7, 6, tone); stone(p, x + 1, y - 4, 6, 5, tone); stone(p, x + 2, y + 3, 4, 3, tone);
      }
      return true;
    }
    case "h_beam": {
      // a roof timber that came down: split ends, a bite of rot, its shadow
      const w = dc.w ?? 48, slope = (dc.v & 1 ? -1 : 1) * (dc.v & 2 ? 0.24 : 0.1);
      for (let i = 0; i < w; i++) {
        const yy = y + Math.round((i - w / 2) * slope);
        const end = Math.min(i, w - 1 - i);
        const t0 = end < 4 ? (hash2(x + i, y, 53) * (4 - end)) | 0 : 0;
        p.r(x + i, yy + 7, 1, 2, "rgba(0,0,0,0.40)");
        for (let j = t0; j < 7 - (end < 3 ? (hash2(x + i, y, 54) * 3) | 0 : 0); j++) {
          const g = hash2((x + i) >> 3, j, 55);
          let c = j === 0 ? WD.h : j === 1 ? WD.l : j >= 5 ? WD.o : g < 0.3 ? WD.d : WD.m;
          if (vn(x + i, yy + j, 5, 56) > 0.76) c = "#1c140e";
          if (vn(x + i, yy + j, 7, 57) > 0.72 && j < 3) c = "#4a5a30";
          p.p(x + i, yy + j, c);
        }
        if (i === (w >> 2) || i === w - (w >> 2)) { p.r(x + i, yy, 2, 6, IR.d); p.p(x + i, yy + 1, IR.l); }
      }
      return true;
    }
    case "h_hole": {
      // boards rotted through and snapped off, each at its own length: black under them, a joist crossing
      const w = dc.w ?? 28, h = dc.h ?? 18, joist = x + Math.floor(w * 0.55);
      const rows: [number, number, number, number][] = []; // top, depth, left, right
      for (let top = y, k = 0; top < y + h - 2; top += 5, k++) {
        const mid = 1 - Math.abs((k + 0.5) * 5 - h / 2) / (h / 2 + 3);
        const half = (w / 2) * (0.35 + mid * 0.65);
        rows.push([top, Math.min(5, y + h - top), Math.round(x + w / 2 - half + (hash2(x, k, 58) - 0.5) * 7), Math.round(x + w / 2 + half + (hash2(x, k, 59) - 0.5) * 7)]);
      }
      for (const [top, dep, lo, hi] of rows) {
        for (let j = 0; j < dep; j++) {
          const jagL = lo + ((hash2(lo, top + j, 60) * 3) | 0), jagR = hi - ((hash2(hi, top + j, 60) * 3) | 0);
          p.r(jagL, top + j, jagR - jagL, 1, top === y && j < 2 ? "#241810" : "#0c090b");
          p.p(jagL - 1, top + j, "#7a5834"); p.p(jagR, top + j, "#7a5834");
        }
      }
      for (const [top, dep, lo, hi] of rows) if (joist > lo + 3 && joist < hi - 3) { p.r(joist, top, 3, dep, "#2c1f14"); p.r(joist, top, 1, dep, "#453020"); }
      for (let i = 0; i < 6; i++) p.r(x + ((r() * w) | 0) - 2, y + (r() < 0.5 ? -1 - ((r() * 2) | 0) : h + ((r() * 3) | 0)), 3 + ((r() * 4) | 0), 1, r() < 0.5 ? "#6a4a2e" : "#8a6440");
      return true;
    }
    case "h_rug": {
      const w = dc.w ?? 48, h = dc.h ?? 32;
      const [field, dark, trim] = [["#35503c", "#223426", "#8a7640"], ["#5c2228", "#38141a", "#8a7038"], ["#3e4660", "#272c40", "#7a7258"]][dc.v % 3];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const wx = x + i, wy = y + j, edge = Math.min(i, j, w - 1 - i, h - 1 - j);
        const moth = vn(wx, wy, 8, 61) * 0.65 + vn(wx, wy, 3, 62) * 0.35 + (edge < 2 ? 0.1 : 0);
        if (moth > 0.74) continue;
        const dx = Math.abs(i - (w - 1) / 2), dy = Math.abs(j - (h - 1) / 2);
        let c = edge === 0 ? dark : edge === 2 ? trim : edge < 5 ? (edge === 4 ? dark : field) : dx / w + dy / h < 0.2 ? (dx / w + dy / h > 0.16 ? trim : dark) : (i + j) % 6 === 0 ? dark : field;
        if (vn(wx, wy, 17, 63) > 0.64) c = edge === 2 ? "#6a6250" : field;
        if (moth > 0.69) c = "#4e4436";
        p.p(wx, wy, c);
      }
      for (let i = 1; i < w; i += 3) { if (r() < 0.6) p.r(x + i, y - 2, 1, 2, "#7a7058"); if (r() < 0.6) p.r(x + i, y + h, 1, 2, "#7a7058"); }
      return true;
    }
    case "h_inlay": {
      // a double band of another stone let into the floor round a space, lifted and lost in places
      const w = dc.w ?? 64, h = dc.h ?? 64;
      const [main, line] = [["#7a6438", "#2a242c"], ["#3c3e52", "#686a80"], ["#6e4434", "#2e221e"], ["#413654", "#655d7e"]][dc.v % 4];
      const lay = (px: number, py: number, c: string) => { if (vn(px, py, 11, 64) < 0.72) p.p(px, py, c); };
      for (let i = 0; i < w; i++) for (const [off, c] of [[0, line], [1, main], [2, main], [3, line]] as const) {
        if (i >= off && i < w - off) { lay(x + i, y + off, c); lay(x + i, y + h - 1 - off, c); }
      }
      for (let j = 4; j < h - 4; j++) for (const [off, c] of [[0, line], [1, main], [2, main], [3, line]] as const) { lay(x + off, y + j, c); lay(x + w - 1 - off, y + j, c); }
      for (const [cx, cy] of [[x, y], [x + w - 6, y], [x, y + h - 6], [x + w - 6, y + h - 6]]) {
        p.r(cx, cy, 6, 6, line); p.r(cx + 1, cy + 1, 4, 4, main); p.r(cx + 2, cy + 2, 2, 2, line);
      }
      return true;
    }
    case "h_seal": {
      // the house's seal laid into the floor: the eye in the triangle, in a wheel
      const rad = (dc.w ?? 40) / 2;
      for (let j = -rad; j <= rad; j++) for (let i = -rad; i <= rad; i++) {
        const d = Math.hypot(i, j);
        if (d > rad || vn(x + i, y + j, 8, 65) > 0.74) continue;
        let c: string | null = d > rad - 1.2 ? "#26202a" : d > rad - 4 ? "#8a7240" : d > rad - 5.2 ? "#26202a" : "#4a404e";
        const tri = j > -rad * 0.55 && j < rad * 0.38 && Math.abs(i) < (j + rad * 0.55) * 0.82;
        const rim = tri && (j > rad * 0.38 - 2 || Math.abs(i) > (j + rad * 0.55) * 0.82 - 2);
        if (rim) c = "#a08850";
        else if (tri && Math.hypot(i, (j - 1) * 1.9) < rad * 0.24) c = Math.hypot(i, j - 1) < 2 ? "#5a1c1c" : "#a49aa4";
        if (d > rad - 4 && d <= rad - 1.2 && Math.floor((Math.atan2(j, i) + Math.PI) * 8 / Math.PI) % 2) c = "#6a5834";
        if (c) p.p(x + i, y + j, c);
      }
      return true;
    }
    case "h_cradle": {
      // the low bed the reserve's crystals are set in: black stone, its corners cut off, a step down at the front
      const w = dc.w ?? 160, h = dc.h ?? 88, lip = 6, cut = 22;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const top = j < h - lip, ii = Math.min(i, w - 1 - i), jj = Math.min(j, h - lip - 1 - j);
        const rim = Math.min(ii, jj, (ii + jj - cut) * 0.7);
        if (top && ii + jj < cut) continue;
        if (!top) { // the front of the step, only under the edge that has nothing before it
          if (ii < cut) continue;
          p.p(x + i, y + j, j === h - 1 ? "rgba(0,0,0,0.5)" : j === h - lip ? "#2a2638" : (x + i) % 23 === 0 ? "#14121d" : "#211e2e");
          continue;
        }
        const s = cobbles(x + i, (y + j) * 1.15, 15, 79), seam = s.d2 - s.d1 < 1.2, t = Math.round((hash2(s.id, 1, 80) - 0.5) * 12);
        if (rim < 1) p.p(x + i, y + j, j < h / 2 ? "#6e6886" : "#8f88aa");
        else if (rim < 6) p.p(x + i, y + j, (i + j * 2) % 19 === 0 ? "#231f30" : rim < 2 ? "#7a7394" : "#575170");
        else if (rim < 7) p.p(x + i, y + j, "#1a1725");
        // (small dead crystal has grown over the bed of it, and here and there a grain is still alight)
        else if (hash2((x + i) >> 1, (y + j) >> 1, 81) < 0.09) p.p(x + i, y + j, (i + j) & 1 ? "#7a6fa0" : "#4a4168");
        else p.p(x + i, y + j, seam ? "#17141f" : `rgb(${52 + t},${48 + t},${68 + t})`);
      }
      return true;
    }
    case "h_ruts": {
      // two grooves worn into the floor by whatever was rolled along here, the long way of (w, h)
      const w = dc.w ?? 64, h = dc.h ?? 14, flat = w >= h, len = flat ? w : h, wide = flat ? h : w;
      for (let t = 0; t < len; t++) for (const side of [0, wide - 3]) {
        const q = flat ? x + t : y + t, off = Math.round((vn(q, side, 19, 88) - 0.5) * 2);
        if (vn(q, side + 50, 11, 89) > 0.74) continue; // (worn out of a softer slab, and not of its neighbour)
        for (let a = 0; a < 3; a++) { const X = flat ? x + t : x + side + off + a, Y = flat ? y + side + off + a : y + t; p.p(X, Y, a === 0 ? "rgba(8,7,9,0.62)" : a === 1 ? "rgba(8,7,9,0.38)" : "rgba(190,182,170,0.26)"); }
      }
      return true;
    }
    case "h_socket": {
      // a seat for a crystal, empty: a ring of cut stone round a dark hole, a splinter or two left in it
      blot(p, x, y, 15, 10, 82, (_a, _b, v) => (v < 0.98 ? "#59536f" : null));
      for (let i = -6; i <= 6; i++) { p.p(x + i, y - Math.round(Math.sqrt(36 - i * i) * 0.62) - 1, "#8983a0"); p.p(x + i, y + Math.round(Math.sqrt(36 - i * i) * 0.62), "#36314a"); }
      for (let j = -3; j <= 3; j++) for (let i = -5; i <= 5; i++) if ((i * i) / 25 + (j * j) / 10 <= 1) p.p(x + i, y + j, j < -1 ? "#0b0911" : "#15121e");
      p.p(x - 2, y + 1, "#8d86a4"); p.p(x - 2, y, "#6c667c"); p.p(x + 2, y + 2, "#6c667c");
      return true;
    }
    case "h_kerb": {
      // the edging of a planting bed: old brick on end, sunk, gapped and mossed over
      const w = dc.w ?? 64, h = dc.h ?? 48;
      for (let j = -2; j < h + 2; j++) for (let i = -2; i < w + 2; i++) {
        const out = Math.min(i + 2, w + 1 - i, j + 2, h + 1 - j);
        if (out > 3) continue;
        const along = i < 2 || i > w - 3 ? y + j : x + i, brick = Math.floor(along / 5), gone = hash2(brick, (i < 2 ? 1 : i > w - 3 ? 2 : j < 2 ? 3 : 4) + x, 83) < 0.14;
        if (gone) { if (out === 1 && hash2(x + i, y + j, 84) < 0.4) p.p(x + i, y + j, "#2c2119"); continue; }
        const t = Math.round((hash2(brick, x + (j < 2 ? 1 : 2), 85) - 0.5) * 22);
        let c = along % 5 === 0 ? "#231a15" : `rgb(${94 + t},${70 + t},${56 + t})`;
        if (out === 0) c = j < 0 || i < 0 ? "#8a7260" : "#2a201a"; else if (out === 3) c = "#1d1611";
        if (vn(x + i, y + j, 8, 86) > 0.62) c = hash2(x + i, y + j, 87) < 0.3 ? "#6c8a46" : "#445c30";
        p.p(x + i, y + j, c);
      }
      return true;
    }
    case "h_drain": {
      p.r(x - 7, y - 6, 15, 13, "#2c2828"); p.r(x - 7, y - 6, 15, 1, "#8a8284"); p.r(x - 6, y - 5, 13, 11, "#0a090b");
      for (let i = -5; i <= 5; i += 3) { p.r(x + i, y - 5, 1, 11, "#5a5456"); p.p(x + i, y - 5, "#8a8284"); }
      p.r(x - 6, y, 13, 1, "#4a4446");
      blot(p, x, y + 1, 24, 20, 66, (_a, _b, v) => (v > 0.7 ? "rgba(10,14,12,0.28)" : null));
      return true;
    }
    case "h_gutter": {
      // an open channel cut in the floor, with a skin of black water and a green lip. v 1: clear water running; 2: silted up
      const w = dc.w ?? 64, h = dc.h ?? 6, flat = w >= h;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const across = flat ? j : i, size = flat ? h : w, along = flat ? x + i : y + j;
        let c = across === 0 ? "#8a8480" : across === size - 1 ? "#6a6460" : across === 1 ? "#0c0c0e" : "#14191c";
        if (across > 1 && across < size - 1 && hash2(x + i, y + j, 67) < 0.05) c = "#4a6470";
        if (dc.v === 1 && across > 0 && across < size - 1) { const k = hash2(x + i, (y + j) >> 1, 77); c = across === 1 ? "#1c3a45" : k < 0.1 ? "#b4dbe4" : k < 0.34 ? "#4d8799" : k < 0.62 ? "#38697a" : "#2a5363"; }
        if (dc.v === 2 && across > 0 && across < size - 1) { const k = vn(x + i, y + j, 6, 78); c = k > 0.7 ? "#3b5130" : k > 0.42 ? "#3d3325" : k > 0.3 ? "#2c261d" : "#19231f"; }
        if ((across === 0 || across === size - 1) && along % 17 === 0) c = "#3a3636";
        if ((across === 1 || across === size - 2) && vn(x + i, y + j, 9, 68) > 0.6) c = "#34482a";
        p.p(x + i, y + j, c);
      }
      return true;
    }
    case "h_straw": {
      const w = dc.w ?? 28, h = dc.h ?? 18;
      const cols = dc.v === 1 ? ["#5a4a2c", "#6a5a34", "#443820"] : ["#a08a4a", "#887238", "#b8a25e"];
      blot(p, x, y, w, h, 69, (px, py, v) => (v < 0.5 && hash2(px, py, 70) < 0.55 ? "rgba(60,46,22,0.55)" : null));
      const n = Math.round((w * h) / 11);
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 1.05;
        const sx = x + Math.round(Math.cos(a) * d * w * 0.5), sy = y + Math.round(Math.sin(a) * d * h * 0.5);
        const c = cols[(r() * 3) | 0], kind = (r() * 4) | 0, len = 3 + ((r() * 3) | 0);
        for (let k = 0; k < len; k++) p.p(sx + k, sy + (kind === 0 ? 0 : kind === 1 ? k >> 1 : kind === 2 ? -(k >> 1) : k >> 2), c);
      }
      return true;
    }
    case "h_shards": {
      const [a, b] = [["#9a5a38", "#c07a4a"], ["#6a6a70", "#9a9aa2"], ["#3e5a50", "#6a8a7a"], ["#7a6a52", "#a49478"], ["#4e495c", "#a89fc0"]][dc.v % 5];
      p.r(x - 3, y, 5, 3, a); p.r(x - 3, y, 5, 1, b); p.r(x - 2, y + 1, 3, 1, "#241812"); p.r(x - 2, y + 3, 5, 1, "rgba(0,0,0,0.35)");
      for (let i = 0; i < 9; i++) {
        const sx = x + ((r() * 18) | 0) - 9, sy = y + ((r() * 12) | 0) - 6;
        p.r(sx, sy, 2 + ((r() * 2) | 0), 1, a); p.p(sx, sy - 1, b); p.p(sx + 1, sy + 1, "rgba(0,0,0,0.4)");
      }
      return true;
    }
    case "h_wax": {
      blot(p, x, y, 11, 7, 71, (_a, _b, v) => (v < 0.5 ? "#b8ac8e" : v < 0.8 ? "#8e826a" : "rgba(0,0,0,0.3)"));
      p.r(x - 1, y - 3, 2, 3, "#d4c8a8"); p.p(x - 1, y - 4, "#221a14"); p.r(x + 3, y + 3, 1, 3, "#a09478"); p.p(x - 5, y + 2, "#b8ac8e");
      return true;
    }
    case "h_tally": {
      // days scratched into the wall, in fives, until they stop
      const n = 8 + (dc.v % 3) * 5;
      for (let i = 0; i < n; i++) {
        const g = Math.floor(i / 5), k = i % 5, gx = x + g * 9;
        if (k < 4) p.r(gx + k * 2, y + (hash2(i, x, 72) < 0.3 ? 1 : 0), 1, 5, "#8e887e");
        else p.line(gx - 1, y + 4, gx + 7, y + 1, "#8e887e");
      }
      return true;
    }
    case "h_drag": {
      const w = dc.w ?? 30;
      for (const off of [0, 5]) for (let i = 0; i < w; i++) {
        const yy = y + off + Math.round(Math.sin(i / 9 + dc.v) * 1.5);
        if (hash2(x + i, y + off, 73) < 0.78) { p.p(x + i, yy, "rgba(226,214,196,0.28)"); p.p(x + i, yy + 1, "rgba(0,0,0,0.30)"); }
      }
      return true;
    }
    case "h_clean": {
      // where something heavy stood for years: the floor under it never took the dust, dust banked soft round it,
      // and its four feet have left their dents
      const w = dc.w ?? 20, h = dc.h ?? 12;
      p.r(x, y, w, h, "rgba(168,184,220,0.10)");
      for (let i = -3; i < w + 3; i++) for (let j = -3; j < h + 3; j++) {
        const out = Math.max(-i, i - w + 1, -j, j - h + 1);
        if (out > 0 && hash2(x + i, y + j, 74) < 0.55 - out * 0.14) p.p(x + i, y + j, "rgba(176,156,118,0.34)");
      }
      for (const [fx, fy] of [[1, 1], [w - 3, 1], [1, h - 3], [w - 3, h - 3]]) { p.r(x + fx, y + fy, 2, 2, "rgba(0,0,0,0.5)"); p.r(x + fx, y + fy + 2, 2, 1, "rgba(255,240,220,0.18)"); }
      return true;
    }
    case "h_ash": {
      blot(p, x, y, 18, 10, 76, (px, py, v) => (v < 0.3 ? (hash2(px, py, 77) < 0.25 ? "#8a847e" : "#605a58") : v < 0.7 ? (hash2(px, py, 77) < 0.35 ? "#4a4442" : "rgba(40,34,34,0.65)") : hash2(px, py, 77) < 0.3 ? "rgba(30,26,26,0.5)" : null));
      p.line(x - 6, y + 2, x + 1, y - 2, "#14100e"); p.line(x - 1, y + 3, x + 6, y, "#1c1614"); p.p(x + 2, y - 1, "#6a3a24");
      return true;
    }
    case "h_sprout": {
      // ferns and grass that found the light and the wet
      blot(p, x, y + 2, 18, 8, 78, (px, py, v) => (v < 0.8 && hash2(px, py, 79) < 0.7 ? (hash2(px, py, 80) < 0.4 ? "#4a6a2c" : "#34501f") : null));
      const cols = ["#6a9a3c", "#548030", "#86b04c"];
      for (let f = 0; f < 5; f++) {
        const a = -Math.PI * (0.1 + (f / 4) * 0.8) + (r() - 0.5) * 0.3, len = 5 + ((r() * 4) | 0), c = cols[(r() * 3) | 0];
        for (let i = 1; i < len; i++) {
          const bend = (i / len) * (i / len) * 4;
          const fx = x + Math.round(Math.cos(a) * i), fy = y + 2 + Math.round(Math.sin(a) * i + bend);
          p.p(fx, fy, c);
          if (i % 2 === 0) { p.p(fx, fy - 1, c); p.p(fx + (Math.cos(a) > 0 ? -1 : 1), fy + 1, "#3a5a24"); }
        }
      }
      if (dc.v === 1) { p.p(x - 3, y - 2, "#d8d0e8"); p.p(x + 4, y, "#d8d0e8"); }
      return true;
    }
    case "h_banner": {
      // a hanging that came down with its rod and has lain in a heap since
      const [a, b] = [["#6a1c22", "#3e1016"], ["#2e3a5e", "#1c2440"]][dc.v & 1];
      p.line(x - 1, y + 2, x + 24, y - 1, IR.m); p.p(x - 2, y + 2, GD.m); p.p(x + 25, y - 1, GD.m);
      for (let j = 0; j < 13; j++) for (let i = 0; i < 24; i++) {
        const fold = Math.sin(i * 0.55 + j * 0.2 + vn(x + i, y + j, 6, 81) * 4);
        if (j > 6 + vn(x + i, y, 7, 82) * 9 || vn(x + i, y + j, 4, 83) > 0.76) continue;
        p.p(x + i, y + 2 + j - ((i * 3) / 24) | 0, fold > 0.45 ? a : fold < -0.5 ? b : j % 5 === 4 ? GD.d : a === "#6a1c22" ? "#541820" : "#26304e");
      }
      return true;
    }
    case "h_books": {
      // a heap of books off the shelves: swollen, split, pages fanned
      const cols = ["#5a2a2a", "#2a3a5a", "#3a4a2a", "#5a4a2a", "#4a2a4a"];
      for (let i = 0; i < 5; i++) {
        const bx = x + ((r() * 18) | 0) - 10, by = y + ((r() * 11) | 0) - 6, c = cols[(r() * cols.length) | 0];
        p.r(bx + 1, by + 4, 6, 1, "rgba(0,0,0,0.35)");
        if (r() < 0.5) { p.r(bx, by, 6, 4, c); p.r(bx + 1, by + 3, 5, 1, "#b0a482"); p.p(bx + 1, by + 1, GD.m); }
        else { p.r(bx, by, 4, 5, "#a89c7c"); p.r(bx + 4, by, 4, 5, "#968a6c"); p.r(bx + 4, by, 1, 5, "#4a4234"); p.r(bx + 1, by + 1, 2, 1, "#5a5040"); p.r(bx + 5, by + 3, 2, 1, "#5a5040"); }
      }
      for (let i = 0; i < 5; i++) { const px = x + ((r() * 22) | 0) - 11, py = y + ((r() * 16) | 0) - 8; p.r(px, py, 3, 2, "#b6ac90"); p.p(px + 1, py, "#6a604c"); }
      return true;
    }
    case "h_page": {
      // a leaf out of a book, foxed, lines of writing on it, one corner turned up
      const tilt = (dc.v % 3) - 1;
      for (let j = 0; j < 6; j++) {
        const xx = x + Math.round((j * tilt) / 3);
        p.r(xx + 1, y + j + 1, 7, 1, "rgba(0,0,0,0.30)");
        p.r(xx, y + j, 7, 1, j === 0 ? "#c2b898" : "#aea485");
        if (j === 1 || j === 3) p.r(xx + 1, y + j, j === 3 ? 3 : 5, 1, "#6e6450");
      }
      p.p(x + 6 + tilt, y + 5, "#d4cab0"); p.p(x + 2, y + 4, "#8a6e46");
      return true;
    }
    case "h_arrow": {
      // what is left of the fighting: a snapped shaft, its head, the fletching
      const a = (dc.v * 0.9 + 0.4) % (Math.PI * 2), dx = Math.cos(a), dy = Math.sin(a) * 0.7;
      p.line(x, y, x + dx * 8, y + dy * 8, WD.h);
      p.p(Math.round(x + dx * 9), Math.round(y + dy * 9), IR.h);
      p.p(Math.round(x - dy * 2), Math.round(y + dx * 2), "#8a8478"); p.p(Math.round(x + dy * 2), Math.round(y - dx * 2), "#8a8478");
      p.line(x - dx * 6 + 3, y - dy * 6 + 3, x - dx * 3 + 3, y - dy * 3 + 3, WD.l);
      return true;
    }
    case "h_chain": {
      for (let i = 0; i < 20; i += 3) {
        const yy = y + Math.round(Math.sin(i / 4 + dc.v * 2) * 3);
        p.r(x + i, yy, 3, 3, IR.d); p.p(x + i + 1, yy + 1, "#14161a"); p.p(x + i, yy, IR.l);
        if (hash2(x + i, y, 84) < 0.4) p.p(x + i + 2, yy + 2, "#7a4a2a");
      }
      p.r(x + 18, y - 1, 3, 5, S.d); p.p(x + 19, y + 1, "#14161a");
      return true;
    }
  }
  return false;
}
