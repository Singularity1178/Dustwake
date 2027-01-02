// What a floor gathers that nobody cleans (content/mess.ts: dust and dirt; the webs are art/halls/decals.ts). Painted into
// the background bake like every other decal (art/decals.ts hands these kinds here). Each is centred on (x, y), as big as
// its `w` and `h`. Presentation only.
import type { DecalDef } from "../map";
import { hash2, type Pen, type Rng } from "../util";
import { vn } from "./halls/noise";

/** Pixel bounds relative to (x, y), or null for a kind that is not ours. */
export function messDecalExtent(dc: DecalDef): [number, number, number, number] | null {
  if (dc.kind !== "mess_dust" && dc.kind !== "mess_dirt") return null;
  const w = dc.w ?? 22, h = dc.h ?? 13;
  return [-(w >> 1) - 3, -(h >> 1) - 3, (w >> 1) + 4, (h >> 1) + 4];
}

export function drawMessDecal(p: Pen, dc: DecalDef, x: number, y: number, r: Rng): boolean {
  if (dc.kind !== "mess_dust" && dc.kind !== "mess_dirt") return false;
  const w = dc.w ?? 22, h = dc.h ?? 13, rx = w / 2, ry = h / 2, seed = 300 + dc.v, dust = dc.kind === "mess_dust";
  /** How far out of the patch a pixel lies: 0 the middle, 1 its ragged edge. */
  const out = (i: number, j: number) => Math.hypot(i / rx, j / ry) + (vn(x + i, y + j, 6, seed) - 0.5) * 0.8;
  for (let j = -Math.ceil(ry) - 2; j <= ry + 2; j++) for (let i = -Math.ceil(rx) - 2; i <= rx + 2; i++) {
    const v = out(i, j), px = x + i, py = y + j, n = hash2(px, py, seed);
    if (v >= 1) continue;
    if (dust) {
      // a film of it, thick enough in the middle to hide the joints, gone to specks at the edge
      if (v < 0.45 ? n < 0.92 : v < 0.75 ? n < 0.66 : n < 0.3) p.p(px, py, v < 0.45 ? "rgba(182,172,154,0.34)" : "rgba(170,160,142,0.22)");
    } else if (v < 0.55 ? n < 0.8 : n < 0.42) p.p(px, py, v < 0.3 && n < 0.3 ? "rgba(44,30,18,0.72)" : "rgba(70,50,30,0.56)");
  }
  const at = (): [number, number] => { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.85; return [x + Math.round(Math.cos(a) * d * rx), y + Math.round(Math.sin(a) * d * ry)]; };
  if (dust) {
    // balls of fluff, rolled up by the draught
    for (let i = 0; i < 2 + (dc.v & 1); i++) {
      const [bx, by] = at();
      p.r(bx - 1, by + 2, 4, 1, "rgba(0,0,0,0.26)");
      p.r(bx, by, 2, 2, "#8f887c"); p.p(bx, by, "#aaa294"); p.p(bx - 1, by + 1, "rgba(150,142,128,0.6)"); p.p(bx + 2, by, "rgba(150,142,128,0.5)");
    }
  } else {
    // crumbs of soil, a pebble among them
    for (let i = 0; i < 6 + dc.v; i++) {
      const [bx, by] = at();
      p.p(bx, by, r() < 0.5 ? "#6a4c30" : "#543a24");
      if (r() < 0.5) { p.p(bx + 1, by, "#3c2818"); p.p(bx, by + 1, "rgba(0,0,0,0.35)"); }
    }
    const [sx, sy] = at();
    p.r(sx, sy, 2, 1, "#8c8276"); p.r(sx, sy + 1, 2, 1, "#4c443c");
  }
  return true;
}
