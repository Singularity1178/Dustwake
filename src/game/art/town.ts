// Town art that is painted flat into the baked background: whole buildings
// (art/houses: roof and street front, drawn once per building from its row in
// content/town.ts and cached) and the town's ground decals (rugs, cart ruts,
// the flat-footed tracks of labour golems, garden plots, straw...).
// art/decals.ts hands every decal here first. Presentation only.
//
// Lit windows, signs and lamps are props laid over a building's painting by the
// builder, because only sprites can glow.
import type { DecalDef } from "../map";
import { hash2, shade, Pen, type Rng } from "../util";
import { ALL_BUILDINGS as BUILDINGS } from "../content/villages";
import { houseCanvas, PAD } from "./houses";

// ---------------------------------------------------------------- ground decals
/** Rug schemes: border, field, pattern, fringe. */
const RUGS = [["#3a1014", "#7a2428", "#c89a4a", "#d8c8a0"], ["#101a3a", "#24407a", "#b8c4d8", "#d8d8e0"], ["#14301c", "#2e5a3a", "#d0c088", "#e0d8b0"], ["#2a1030", "#5a2a66", "#c8a0d0", "#e0d0e0"]];

/** Pixel bounds of the town's decal kinds relative to their (x, y); null for a kind that is not the town's. */
export function townDecalExtent(dc: DecalDef): [number, number, number, number] | null {
  const w = dc.w ?? 0, h = dc.h ?? 0;
  switch (dc.kind) {
    case "building": return [-PAD.l, -PAD.t, w + PAD.r, h + PAD.b];
    case "plot": case "planks": case "shadowband": return [0, 0, w, h];
    case "rug": return [-1, -1, w + 2, h + 2];
    case "doormat": return [-8, -4, 8, 4];
    case "threshold": return [0, 0, w || 16, 16];
    case "ruts": case "golemtrack": return dc.v & 1 ? [-7, 0, 7, w] : [0, -7, w, 7];
    case "straw": case "wear": case "stain": { const rx = (w || 20) / 2 + 2, ry = (h || w || 20) / 2 + 2; return [-rx, -ry, rx, ry]; }
    case "drain": return [-5, -5, 5, 5];
    case "piles": return [-1, 0, w + 1, (h || 0) + 15];
    case "lilies": return [-15, -9, 15, 10];
  }
  return null;
}

/** Draw a town decal. False if `dc` is not one of the town's kinds (art/decals.ts then draws it). */
export function drawTownDecal(p: Pen, dc: DecalDef, r: Rng): boolean {
  const x = Math.round(dc.x), y = Math.round(dc.y), w = Math.round(dc.w ?? 0), h = Math.round(dc.h ?? 0);
  switch (dc.kind) {
    case "building": { const b = BUILDINGS[dc.v]; if (b) p.ctx.drawImage(houseCanvas(b), x - PAD.l, y - PAD.t); return true; }
    case "rug": {
      // knotted pile: a gold-edged border of running diamonds round a field of medallions, faded where it is walked on
      const [edge, field, motif, pale] = RUGS[dc.v % RUGS.length], band = Math.min(w, h) < 30 ? 5 : 7, wide = w >= h;
      p.r(x + 1, y + h, w, 1, "rgba(0,0,0,0.36)"); p.r(x + w, y + 1, 1, h, "rgba(0,0,0,0.26)");
      const long = wide ? w : h, short = wide ? h : w, n = Math.max(1, Math.round((long - band * 2) / Math.max(18, short - band * 2 + 6))), step = (long - band * 2) / n;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const e = Math.min(i, j, w - 1 - i, h - 1 - j), run = e === j || e === h - 1 - j ? i : j, a = wide ? i : j, b2 = wide ? j : i;
        let c = field, k = 1;
        if (e === 0) c = edge; else if (e === 1 || e === band) c = motif; else if (e < band) {
          const u = run % 6, q = Math.abs(u - 3) + Math.abs(e - ((band + 1) >> 1)); c = q === 0 ? pale : q === 1 ? motif : edge; k = q > 1 ? 1.25 : 1;
        } else {
          const m = ((a - band) % step + step) % step - step / 2, q = Math.abs(m) + Math.abs(b2 - (short - 1) / 2) * 1.05, r2 = Math.min(step, short - band * 2) / 2;
          if (q < 1.6) c = pale; else if (q < 3) c = edge; else if (Math.abs(q - r2 * 0.62) < 0.7) c = motif; else if (Math.abs(q - r2 * 0.86) < 0.6) c = pale; else if (q < r2 * 0.62) k = 1.22;
          else if (q > r2 * 1.1 && (i + j) % 4 === 0 && (i - j + 400) % 4 === 0) { c = motif; k = 0.86; }
        }
        // the lie of the pile, the weave under it, and the path worn down the middle
        const worn = Math.max(0, 1 - Math.abs(b2 - short / 2) / (short * 0.3)) * 0.14;
        p.p(x + i, y + j, shade(c, k * ((i + j) & 1 ? 0.95 : 1.04) * (0.92 + hash2(i >> 1, j >> 1, 102) * 0.14 + worn) * (j === 0 ? 1.2 : j === h - 1 ? 0.8 : 1)));
      }
      if (wide) for (let j = 1; j < h; j += 2) { p.p(x - 1, y + j, pale); p.p(x + w, y + j, shade(pale, 0.8)); }
      else for (let i = 1; i < w; i += 2) { p.p(x + i, y - 1, pale); p.p(x + i, y + h, shade(pale, 0.8)); }
      return true;
    }
    case "doormat": {
      p.r(x - 7, y - 3, 14, 6, "#3a2c1c"); p.r(x - 6, y - 2, 12, 4, "#7a6440");
      for (let i = -5; i < 6; i += 2) p.r(x + i, y - 2, 1, 4, "#5e4c30");
      return true;
    }
    case "threshold": {
      // the way out: a worn stone sill, and the night beyond the open door
      const ww = w || 16;
      p.r(x, y, ww, 16, "#6e685e"); p.r(x, y, ww, 1, "#8a847a");
      for (let i = 3; i < ww; i += 6) p.r(x + i, y + 1, 1, 9, "#5a544c");
      p.r(x, y + 10, ww, 6, "#1a2030"); p.r(x, y + 10, ww, 1, "#2e2a28"); p.r(x + 1, y + 12, ww - 2, 3, "#2a3448");
      p.r(x, y + 3, ww, 3, "rgba(60,50,40,0.25)");
      return true;
    }
    case "ruts": case "golemtrack": {
      const vert = (dc.v & 1) === 1, len = w || 48;
      const px = (a: number, o: number, ww: number, hh: number, c: string) => vert ? p.r(x + o, y + a, hh, ww, c) : p.r(x + a, y + o, ww, hh, c);
      if (dc.kind === "ruts") {
        // (v & 2: ruts worn into dressed paving, fainter than those cut in earth, broken, with no pale lip)
        if (dc.v & 2) {
          for (let a = 0; a < len; a++) {
            const wob = Math.round(Math.sin(a * 0.11 + dc.x * 0.3) * 1.2), k = Math.sin(a * 0.043 + 1.7) + Math.sin(a * 0.017);
            for (const o of [-4, 3]) if (hash2(a, o + y, 92) < 0.35 + k * 0.2) px(a, o + wob, 1, 2, "rgba(38,28,16,0.2)");
          }
          return true;
        }
        for (let a = 0; a < len; a++) {
          const wob = Math.round(Math.sin(a * 0.11 + dc.x * 0.3) * 1.2);
          if (hash2(a, y + x, 92) < 0.88) { px(a, -4 + wob, 1, 2, "rgba(20,14,8,0.34)"); px(a, 3 + wob, 1, 2, "rgba(20,14,8,0.34)"); }
          if (hash2(a, x, 93) < 0.5) { px(a, -5 + wob, 1, 1, "rgba(200,180,140,0.12)"); px(a, 2 + wob, 1, 1, "rgba(200,180,140,0.12)"); }
        }
      } else {
        // broad, square, flat prints in pairs, deeper than any boot leaves: something heavy walks this line every day
        // (v & 2: where they cross stone they leave only a scuff of carried earth, no depth)
        const stone = (dc.v & 2) !== 0;
        for (let a = 2, k = 0; a < len - 5; a += 9, k++) {
          const o = k & 1 ? 2 : -6;
          if (r() < 0.12) continue;
          if (stone) { px(a + 1, o, 4, 5, "rgba(52,38,22,0.15)"); px(a, o + 1, 6, 3, "rgba(52,38,22,0.12)"); continue; }
          px(a, o, 6, 5, "rgba(16,12,8,0.3)"); px(a + 1, o + 1, 4, 3, "rgba(16,12,8,0.22)"); px(a, o + 5, 6, 1, "rgba(210,190,150,0.12)");
        }
      }
      return true;
    }
    case "plot": {
      // dug earth with no ruled edge: solid in the middle, crumbling into the grass over its last few px
      const inset = (i: number, j: number) => Math.min(i, w - 1 - i, j, h - 1 - j) + (hash2((x + i) >> 1, (y + j) >> 1, 98) - 0.5) * 3.2 + (hash2(x + i, y + j, 99) - 0.5) * 1.4;
      const strip = (j: number, c: string) => { for (let i = 0; i < w; i++) if (inset(i, j) > 0.9) p.p(x + i, y + j, c); };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const e = inset(i, j);
        if (e > 2.2) p.p(x + i, y + j, "#46321f"); else if (e > 1) p.p(x + i, y + j, "rgba(70,50,31,0.78)"); else if (e > -0.2) p.p(x + i, y + j, "rgba(74,55,36,0.42)");
      }
      for (let j = 1; j < h - 1; j += 4) {
        strip(j, "#5e4630"); strip(j + 2, "#32240f");
        for (let i = 1 + ((j >> 2) & 1); i < w - 2; i += 4 + (dc.v % 3)) {
          if (r() < 0.14) continue;
          if (dc.v % 3 === 0) { p.r(x + i, y + j - 1, 2, 2, "#4e8a3a"); p.p(x + i, y + j - 1, "#7ab050"); }
          else if (dc.v % 3 === 1) { p.r(x + i, y + j - 2, 1, 3, "#6a9a44"); p.p(x + i + 1, y + j - 1, "#3e6a30"); }
          else { p.p(x + i, y + j, "#3e6a30"); p.p(x + i, y + j - 1, ["#c84858", "#e0c060", "#d8d0e8"][Math.floor(r() * 3)]); }
        }
      }
      return true;
    }
    case "planks": {
      // a boardwalk: boards laid across the way it runs, no two alike, on two bearers; worn pale down the middle
      const across = w >= h, len = across ? w : h, deep = across ? h : w;
      const at = (a: number, o: number, ww: number, hh: number, c: string) => across ? p.r(x + a, y + o, ww, hh, c) : p.r(x + o, y + a, hh, ww, c);
      for (let a = 0, k = 0; a < len; k++) {
        const bw = Math.min(len - a, 4 + Math.floor(hash2(k, x + y, 94) * 3)), f = 0.78 + hash2(k, x - y, 95) * 0.36, grey = hash2(k, x * 3 + y, 96) < 0.3;
        const c = grey ? "#77695a" : "#7a5e40";
        at(a, 0, bw, deep, "#1c140e");
        at(a, 0, bw - 1, deep, shade(c, f)); at(a, 0, 1, deep, shade(c, f * 1.24));
        for (let o = 1; o < deep - 1; o++) {
          const mid = 1 - Math.abs(o / deep - 0.5) * 2;
          if (hash2(o >> 2, k, 97) < 0.26) at(a + 1 + (o & 1), o, 1, 1, shade(c, f * 0.76));
          else if (hash2(o, k, 98) < mid * 0.16) at(a + 1, o, bw - 2, 1, shade(c, f * 1.14));
        }
        // nails over the bearers; now and then a split end, or a tuft come up through the gap
        for (const o of [2, deep - 4]) { at(a + (bw >> 1), o, 1, 1, "#17110c"); at(a + (bw >> 1) - 1, o - 1, 1, 1, shade(c, f * 1.4)); }
        if (hash2(k, y, 99) < 0.12) at(a + 1, deep - 5, 1, 5, "#241a12");
        if (hash2(k, y, 100) < 0.08) { const o = 1 + Math.floor(hash2(k, x, 101) * (deep - 3)); at(a + bw - 1, o, 1, 2, "#5a7a3a"); }
        a += bw;
      }
      at(0, 0, len, 1, "rgba(255,226,170,0.16)"); at(0, deep - 1, len, 1, "rgba(0,0,0,0.42)");
      return true;
    }
    case "piles": {
      // the edge of a deck over water: a bearer, the piles it rests on standing in their own ripples, the dark beneath
      if (dc.v & 1) { for (let i = 0; i < 4; i++) p.r(x + i, y, 1, h, `rgba(6,14,18,${[0.5, 0.36, 0.22, 0.1][i]})`); return true; }
      for (let j = 0; j < 8; j++) p.r(x, y + 3 + j, w, 1, `rgba(6,14,18,${(0.62 - j * 0.075).toFixed(3)})`);
      p.r(x, y, w, 4, "#17110c"); p.r(x, y, w, 2, "#5e4830"); p.r(x, y, w, 1, "#8a6c48");
      for (let i = 5; i < w; i += 11) p.p(x + i, y + 1, "#241a12");
      for (let i = 3; i < w - 3; i += 20) {
        p.r(x + i, y + 1, 6, 11, "#120e0c"); p.r(x + i + 1, y + 1, 4, 10, "#5b4630"); p.r(x + i + 1, y + 1, 1, 10, "#8c7050"); p.r(x + i + 4, y + 1, 1, 10, "#36291c");
        p.r(x + i + 1, y + 8, 4, 3, "#43553a"); p.p(x + i + 1, y + 8, "#6e8650");
        p.r(x + i - 2, y + 12, 10, 1, "rgba(150,186,176,0.5)"); p.r(x + i, y + 13, 7, 1, "rgba(120,160,156,0.28)"); p.p(x + i - 3, y + 11, "rgba(150,186,176,0.4)"); p.p(x + i + 8, y + 11, "rgba(150,186,176,0.4)");
      }
      return true;
    }
    case "lilies": {
      // round leaves lying on the water, each notched, one or two in flower
      const pads = 3 + ((r() * 4) | 0);
      for (let k = 0; k < pads; k++) {
        const px = x + Math.round((r() - 0.5) * 20), py = y + Math.round((r() - 0.5) * 11), rx = 2 + ((r() * 2) | 0), cut = (r() * 4) | 0, tone = r();
        for (let j = -2; j <= 2; j++) for (let i = -rx - 1; i <= rx + 1; i++) {
          const e = (i * i) / ((rx + 0.6) ** 2) + (j * j) / 3.4;
          if (e > 1) continue;
          if ((cut === 0 && i > 0 && j === 0) || (cut === 1 && i < 0 && j === 0) || (cut === 2 && i === 0 && j > 0)) continue;
          p.p(px + i, py + j + 1, "rgba(6,18,20,0.5)");
          p.p(px + i, py + j, j < -0.5 || (i < 0 && j < 1) ? (tone < 0.5 ? "#6e9450" : "#7e9c4c") : tone < 0.5 ? "#4a7040" : "#5a7a3a");
        }
        if (r() < 0.34) { const c = r() < 0.6 ? ["#f4eef0", "#d8c0cc"] : ["#f0d060", "#c89a34"]; p.r(px - 1, py - 1, 3, 2, c[1]); p.p(px, py - 2, c[0]); p.p(px - 1, py - 1, c[0]); p.p(px + 1, py - 1, c[0]); p.p(px, py - 1, "#f8e070"); }
      }
      return true;
    }
    case "shadowband": {
      // shade under an eave: deepest against the wall, ragged and thinning at its foot and ends
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const foot = Math.min(1, (h - j) / (h * 0.55)), ends = Math.min(1, (Math.min(i, w - 1 - i) + 2) / 12);
        const a = Math.floor(foot * ends * 5 + hash2(x + i, y + j, 96) * 0.8);
        if (a > 0) p.p(x + i, y + j, `rgba(0,0,0,${(Math.min(5, a) * 0.052).toFixed(3)})`);
      }
      return true;
    }
    case "straw": {
      // loose stalks lying every which way, thick at the middle and thinning out, each over its own shadow
      const rad = (w || 20) / 2, reach = Math.max(1, rad - 3);
      const stalks: [number, number, number, number, number][] = [];
      for (let i = 0; i < rad * 1.7; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * reach;
        const dir = (r() * 4) | 0, len = 2 + ((r() * 3) | 0), tone = (r() * 3) | 0;
        stalks.push([Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * 0.65), dir, len, tone]);
      }
      const DIR = [[1, 0], [1, 1], [1, -1], [0, 1]];
      const lay = (sx: number, sy: number, dir: number, len: number, c: string) => {
        for (let k = 0; k < len; k++) p.p(sx + DIR[dir][0] * k, sy + DIR[dir][1] * k, c);
      };
      // chaff first, then the stalks' shadows, then the stalks
      for (let i = 0; i < rad * 1.5; i++) p.p(x + Math.round((r() - 0.5) * reach * 2), y + Math.round((r() - 0.5) * reach * 1.2), r() < 0.5 ? "#8a7434" : "#a89046");
      for (const [sx, sy, dir, len] of stalks) lay(sx, sy + 1, dir, len, "rgba(24,14,6,0.3)");
      for (const [sx, sy, dir, len, tone] of stalks) {
        lay(sx, sy, dir, len, ["#9a823a", "#b89e4c", "#d4bc68"][tone]);
        if (tone === 2) p.p(sx, sy, "#eedc90");
      }
      return true;
    }
    case "wear": {
      // ground polished and dusted pale by feet: a soft, uneven bloom with no outline of its own
      const rx = Math.max(2, (w || 20) / 2), ry = Math.max(2, (h || w || 20) / 2);
      for (let j = -Math.ceil(ry); j <= ry; j++) for (let i = -Math.ceil(rx); i <= rx; i++) {
        const v = (i * i) / (rx * rx) + (j * j) / (ry * ry);
        if (v >= 1) continue;
        const mottle = (hash2((x + i) >> 2, (y + j) >> 1, 95) - 0.5) * 1.1 + (hash2(x + i, y + j, 97) - 0.5) * 0.7;
        const a = Math.round((1 - v) * 3.4 + mottle);
        if (a > 0) p.p(x + i, y + j, `rgba(214,190,150,${(Math.min(3, a) * 0.04).toFixed(2)})`);
      }
      return true;
    }
    case "stain": {
      if (dc.v === 2) {
        // soot and slop trodden into open ground: darkest at the heart, mottled away to nothing
        const rx = Math.max(2, (w || 20) / 2), ry = Math.max(2, (h || w || 20) / 2);
        for (let j = -Math.ceil(ry); j <= ry; j++) for (let i = -Math.ceil(rx); i <= rx; i++) {
          const v = (i * i) / (rx * rx) + (j * j) / (ry * ry);
          if (v >= 1) continue;
          const a = Math.round((1 - v) * 4.6 + (hash2((x + i) >> 2, (y + j) >> 1, 95) - 0.5) * 1.6 + (hash2(x + i, y + j, 97) - 0.5));
          if (a > 0) p.p(x + i, y + j, `rgba(10,8,6,${(Math.min(4, a) * 0.08).toFixed(2)})`);
        }
        return true;
      }
      const rx = Math.max(2, (w || 20) / 2), ry = Math.max(2, (h || w || 20) / 2);
      const c = dc.v === 1 ? "rgba(40,60,90,0.3)" : "rgba(8,6,6,0.34)";
      for (let j = -Math.ceil(ry); j <= ry; j++) for (let i = -Math.ceil(rx); i <= rx; i++) {
        const v = (i * i) / (rx * rx) + (j * j) / (ry * ry);
        if (v > 1 || (v > 0.55 && ((i + j) & 1)) || (v > 0.85 && hash2(i, j, 95) < 0.5)) continue;
        p.p(x + i, y + j, c);
      }
      return true;
    }
    case "drain": {
      p.r(x - 4, y - 4, 8, 8, "#2e2e34"); p.r(x - 3, y - 3, 6, 6, "#0c0c10");
      for (let i = -2; i < 3; i += 2) p.r(x + i, y - 3, 1, 6, "#4c535c");
      return true;
    }
  }
  return false;
}
