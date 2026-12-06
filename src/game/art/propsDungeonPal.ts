// Shared multi-stop material ramps and pixel-art helpers for dungeon prop
// sprites (light from upper left, cool shadow to lower right, 20 years of wear).
// Matches the craft and palettes of art/halls/*, art/market.ts, and pillarSprite.
import { shade, type Pen, type Rng } from "../util";

/** Deep warm-black / ink-slate outlines. */
export const OUT = "#141016";
export const WOUT = "#160f09";

/** Aged oak timber: crevice -> glint -> splinter. */
export const OK = {
  o: WOUT, c: "#26190e", d: "#3a2616", m: "#553921", w: "#6f4c2d", l: "#8c6640", h: "#aa8458", s: "#c6a272",
} as const;

/** Cool dressed hall stone (matches pillarSprite in art/tiles.ts). */
export const ST = {
  o: OUT, c: "#25202d", x: "#36313e", d: "#4a4354", m: "#625b6e", l: "#7f788c", h: "#9b94a6", g: "#b6afc0",
} as const;

/** Warm rose-violet slate for the Throne Hall (matches dais in art/halls/decals.ts). */
export const RS = {
  o: "#161119", c: "#2a232f", x: "#423948", d: "#584c5c", m: "#706272", l: "#897987", h: "#a89aa6", g: "#c4b8c0",
} as const;

/** Warm ochre limestone for the Chapel (matches HF.CHAPEL / HW.NICHE). */
export const SS = {
  o: "#18130e", c: "#30271c", x: "#4b3f2f", d: "#62533e", m: "#7b6a50", l: "#968466", h: "#b29f7f", g: "#cab99a",
} as const;

/** Dark blue-violet slate for the Translocation Room (matches HF.SLATE). */
export const AS = {
  o: "#111018", c: "#201e2c", x: "#302e42", d: "#44415a", m: "#5a5672", l: "#75708f", h: "#938ead", g: "#b0abc8",
  r: "#6e5596", rl: "#9a7ec9",
} as const;

/** Forged iron & weathered steel. */
export const FE = {
  o: "#101216", c: "#1e2228", d: "#30363e", m: "#4a525d", l: "#6d7785", h: "#96a2b0", g: "#c4ced8",
} as const;

/** Pitted iron rust. */
export const RU = {
  o: "#1b100b", d: "#3a1e12", m: "#5e321d", w: "#824829", l: "#a5633a", h: "#c28254",
} as const;

/** Royal crimson velvet / banner cloth (matches carpet runner in art/halls/decals.ts). */
export const CR = {
  o: "#1c0709", d: "#3e1015", m: "#641920", l: "#84262d", h: "#a43a3e", f: "#785e52",
} as const;

/** Tarnished gold & aged brass. */
export const AU = {
  o: "#2c1e07", d: "#5e4313", m: "#8e6a22", l: "#ba9234", h: "#dfc05c", g: "#f5e292",
} as const;

/** Creeping damp moss. */
export const MS = { d: "#293b1d", m: "#3c5428", l: "#567236", h: "#729046" } as const;

/** Aged ivory bone. */
export const BO = {
  o: "#1f1912", d: "#564d3d", s: "#7d735e", m: "#a99e84", l: "#ccc3a8", g: "#e5dec6",
} as const;

/** Aged parchment & melted beeswax. */
export const PA = {
  d: "#5b503c", m: "#897c60", l: "#b2a584", h: "#d5caa6", g: "#ebe2c6",
} as const;

/** Unfired / kiln terracotta clay. */
export const TC = {
  o: "#21100a", d: "#4a2317", s: "#6c3623", m: "#904c33", l: "#b16648", h: "#cc8362",
} as const;

/** Soft contact shadow beneath a standing prop (auto-stripped by groundSprite when dynamic shadows run). */
export function cast(p: Pen, x: number, y: number, w: number, h = 2) {
  if (h <= 1) {
    p.r(x, y, w, 1, "rgba(0,0,0,0.34)");
    return;
  }
  if (w > 4) p.r(x + 1, y, w - 2, 1, "rgba(0,0,0,0.36)");
  p.r(x, y + 1, w, 1, "rgba(0,0,0,0.26)");
  if (h >= 3 && w > 6) p.r(x + 2, y + 2, w - 4, 1, "rgba(0,0,0,0.16)");
}

/** Paint a character pixel map ("." is transparent; chars in `glow` also emit). */
export function stamp(p: Pen, ox: number, oy: number, rows: readonly string[], pal: Record<string, string>, glow = "") {
  for (let y = 0; y < rows.length; y++)
    for (let x = 0; x < rows[y].length; x++) {
      const c = rows[y][x];
      if (c === ".") continue;
      if (glow.includes(c)) p.gp(ox + x, oy + y, pal[c]);
      else p.p(ox + x, oy + y, pal[c]);
    }
}

/** Light wispy corner cobweb. */
export function web(p: Pen, pts: readonly (readonly [number, number, number?])[]) {
  for (const [x, y, a] of pts) p.p(x, y, `rgba(218,218,228,${a ?? 0.3})`);
}

/** Horizontal oak plank surface with bevel, seams, and subtle deterministic grain. */
export function woodTop(p: Pen, x: number, y: number, w: number, h: number, r: Rng, worn = true) {
  p.r(x, y, w, h, OK.w);
  p.r(x, y, w, 1, OK.h);
  p.r(x, y, 1, h, OK.l);
  p.r(x + w - 1, y + 1, 1, h - 1, OK.m);
  p.r(x, y + h - 1, w, 1, OK.d);
  // plank joint seams every 3-4 px
  for (let py = y + 3; py < y + h - 1; py += 3) {
    p.r(x, py, w, 1, OK.d);
    if (py + 1 < y + h - 1) p.r(x, py + 1, w - 1, 1, OK.l);
  }
  // subtle wood grain streaks
  const n = Math.max(4, (w * h) >> 4);
  for (let i = 0; i < n; i++) {
    const gx = x + 1 + ((r() * Math.max(1, w - 4)) | 0);
    const gy = y + 1 + ((r() * Math.max(1, h - 2)) | 0);
    const gl = 2 + ((r() * 3) | 0);
    p.r(gx, gy, Math.min(gl, x + w - 1 - gx), 1, r() < 0.55 ? OK.m : OK.l);
  }
  if (worn && w >= 12 && h >= 5) {
    const wx = x + (w >> 2), ww = w >> 1;
    p.r(wx, y + 1, ww, Math.max(1, h - 3), "rgba(215,185,140,0.08)");
  }
  // tiny end-grain nail/peg dots
  if (w >= 14) {
    p.p(x + 2, y + 1, OK.c); p.p(x + w - 3, y + 1, OK.c);
    if (h >= 5) { p.p(x + 2, y + h - 2, OK.c); p.p(x + w - 3, y + h - 2, OK.c); }
  }
}

/** Horizontal forged-iron band with upper-left specular glint and end rivets. */
export function ironBand(p: Pen, x: number, y: number, w: number, glintX = 2, rusty = false) {
  p.r(x, y, w, 1, rusty ? RU.d : FE.d);
  if (w > 2) p.r(x + 1, y, Math.max(1, w - 3), 1, rusty ? RU.m : FE.m);
  if (glintX >= 0 && glintX < w) p.p(x + glintX, y, rusty ? RU.l : FE.h);
  if (glintX + 1 < w) p.p(x + glintX + 1, y, rusty ? RU.w : FE.l);
  p.p(x + 1, y, rusty ? RU.l : FE.l);
  if (w >= 6) p.p(x + w - 2, y, rusty ? RU.d : FE.c);
}

/** Rich shelf row of bound leather tomes, gilt spine bands, leaning books, and gaps. */
export function booksRow(p: Pen, x: number, y: number, w: number, h: number, r: Rng, sparse = 0) {
  const spines = ["#74262b", "#2a3e68", "#35582e", "#765c29", "#5c2d5c", "#725b44", "#495664", "#8a422c"];
  let i = 0;
  while (i < w) {
    if (r() < 0.14 + sparse) {
      // occasional flat-stacked duo in a gap
      if (i + 4 <= w && r() < 0.34 - sparse * 0.3) {
        const c1 = spines[(r() * spines.length) | 0], c2 = spines[(r() * spines.length) | 0];
        p.r(x + i, y + h - 2, 4, 2, c1);
        p.r(x + i, y + h - 2, 4, 1, PA.l);
        if (r() < 0.65) { p.r(x + i, y + h - 3, 3, 1, c2); p.p(x + i + 2, y + h - 3, PA.h); }
        i += 4;
        continue;
      }
      i += 1 + ((r() * 2) | 0);
      continue;
    }
    const bw = r() < 0.68 || i + 2 > w ? 1 : 2;
    const bh = Math.max(3, h - ((r() * 2) | 0));
    const by = y + h - bh;
    const base = spines[(r() * spines.length) | 0];
    p.r(x + i, by, bw, bh, base);
    if (bw === 2) {
      p.r(x + i, by, 1, bh, shade(base, 1.24));
      p.r(x + i + 1, by, 1, bh, shade(base, 0.72));
    } else if (r() < 0.45) {
      p.p(x + i, by + 1, shade(base, 1.28));
    }
    // pale top page edge
    p.p(x + i, by, r() < 0.5 ? PA.h : PA.l);
    // gilt spine band or cord
    if (bh >= 4 && r() < 0.55) p.p(x + i, by + bh - 2, r() < 0.5 ? AU.m : AU.l);
    if (bh >= 5 && r() < 0.35) p.p(x + i, by + 2, AU.d);
    i += bw;
  }
  // slight top-of-bay cast shadow over the page tops
  p.r(x, y, w, 1, "rgba(0,0,0,0.34)");
}

/** Angular faceted stone chip / small fallen chunk (replaces blobby stoneBlob inside props). */
export function stoneChip(p: Pen, x: number, y: number, w: number, h: number, pal: { o: string; d: string; m: string; l: string; h: string } = ST) {
  p.r(x, y + h - 1, w, 1, "rgba(0,0,0,0.32)");
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const corner = (i === 0 || i === w - 1) && (j === 0 || j === h - 1);
      if (corner && w >= 4 && h >= 4) continue;
      const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
      let c = edge ? pal.o : j === 1 ? pal.h : i === 1 ? pal.l : j === h - 2 || i === w - 2 ? pal.d : pal.m;
      if (!edge && i === 1 && j === 1) c = pal.h;
      p.p(x + i, y + j, c);
    }
}
