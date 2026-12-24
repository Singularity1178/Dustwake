// Developer tool: the whole overworld as a map, one pixel to `k` x `k` tiles, with the plots outlined and named. It reads
// the area's tiles, not its baked ground (that would be 50,000 pixels across), so it takes seconds.
//   node scripts/kingdomPreview.mjs [k] [out.png]     (default 2, .preview/kingdom.png)
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { deflateSync } from "node:zlib";
import { FS, T } from "../../src/game/content/tiles";
import { PLOTS, plotRect } from "../../src/game/content/kingdom";
import { drawText, textWidth } from "../../src/game/font";
import { kingdomLand } from "../../src/game/kingdom";
import { buildOverworld } from "../../src/game/overworld";

type C3 = [number, number, number];
const GROUND: Record<number, C3> = {
  [FS.GRASS]: [126, 150, 84], [FS.MOSS]: [112, 142, 84], [FS.LEAF]: [104, 122, 66], [FS.DIRT]: [164, 146, 98], [FS.EARTH]: [150, 124, 86],
  [FS.MUD]: [120, 108, 78], [FS.ROAD]: [240, 226, 190], [FS.WOOD]: [196, 120, 60], [FS.SETT]: [150, 40, 34],
};

function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const table = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, "latin1"); data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length); return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (1 + w * 3) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

export function run(k = 2, out = ".preview/kingdom.png", crop?: [number, number, number, number]) {
  const o = buildOverworld(), [cx, cy, cw, ch] = crop ?? [0, 0, o.w, o.h], w = Math.floor(cw / k), h = Math.floor(ch / k), rgb = new Uint8Array(w * h * 3);
  // the tile that matters most in each square: an outline, a bridge, a road, water; else the middle one
  const rank = (i: number) => o.grid[i] === T.WATER ? 1 : o.grid[i] !== T.FLOOR ? 0 : o.style[i] === FS.SETT ? 4 : o.style[i] === FS.WOOD ? 3 : o.style[i] === FS.ROAD ? 2 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = (y * k + cy + (k >> 1)) * o.w + x * k + cx + (k >> 1), top = rank(best);
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const at = (y * k + cy + j) * o.w + x * k + cx + i, r = rank(at); if (r > top) { top = r; best = at; } }
    const t = o.grid[best], c: C3 = t === T.WATER ? [74, 110, 128] : t === T.THICKET ? [62, 82, 50] : t === T.FLOOR ? GROUND[o.style[best]] ?? [190, 170, 130] : [92, 76, 64];
    rgb.set(c, (y * w + x) * 3);
  }
  // cart roads are packed earth, the colour of any other bare ground: drawn from their lines, dashed
  for (const road of kingdomLand().roads) if (road.cls === "gravel") for (let i = 1, gone = 0; i < road.line.length; i++) {
    const a = road.line[i - 1], b = road.line[i], len = Math.hypot(b.x - a.x, b.y - a.y);
    for (let t = 0; t < len; t += k / 2) {
      const x = Math.floor((a.x + (b.x - a.x) * t / len - cx) / k), y = Math.floor((a.y + (b.y - a.y) * t / len - cy) / k);
      if ((gone + t) % (6 * k) < 4 * k && x >= 0 && y >= 0 && x < w && y < h) rgb.set([226, 196, 140], (y * w + x) * 3);
    }
    gone += len;
  }
  const ctx = {
    fillStyle: "",
    fillRect(x: number, y: number, rw: number, rh: number) {
      const v = parseInt(this.fillStyle.slice(1), 16);
      for (let j = Math.max(0, y); j < Math.min(h, y + rh); j++) for (let i = Math.max(0, x); i < Math.min(w, x + rw); i++) rgb.set([v >> 16, (v >> 8) & 255, v & 255], (j * w + i) * 3);
    },
  };
  const name = (text: string, x: number, y: number, s: number) => {
    const c = ctx as unknown as CanvasRenderingContext2D, left = Math.round(x - textWidth(text, s) / 2);
    ctx.fillStyle = "#f2ead2"; ctx.fillRect(left - s, Math.round(y) - s, textWidth(text, s) + 2 * s, 7 * s);
    drawText(c, text, left, Math.round(y), "#2a1c14", s);
  };
  for (const p of PLOTS) { // a city's name across it, a smaller place's under it (its outline is smaller than its name)
    const r = plotRect(p), city = p.kind === "city";
    name(p.name, (r.x + r.w / 2 - cx) / k, city ? (r.y + r.h / 2 - cy) / k - 7 : (r.y + r.h - cy) / k + 4, city ? 3 : 2);
  }
  for (const z of o.zones ?? []) if (z.kind === "settlement") name(z.name, (z.x + z.w / 2 - cx) / k, (z.y + z.h / 2 - cy) / k - 2, 1);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, png(w, h, rgb));
  console.log(`${out}: ${w} x ${h}, ${k} x ${k} tiles to a pixel`);
}
