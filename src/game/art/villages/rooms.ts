// What hangs on the walls indoors, in the villages' workshops and Westwake's shops both: windows with the day in them,
// rails of herbs, yarn, eels and candles, nets, a tapestry in the Throne's colours. All of it is wall-mounted, made for a
// room's two-tile wall (art/rooms.ts). Presentation only.
import { hash2, shade, type Pen } from "../../util";
import type { PropArt } from "../common";
import { beam, GOLD, IRON, OUT, PALE, STONE, WOOD } from "../townKit";

const YARN = ["#a8303a", "#c89a2e", "#2e5a96", "#e4dcc8", "#3a7a4a", "#8a6a4a", "#6a3a8a"];
const peg = (p: Pen, x: number, y: number) => { p.r(x, y, 1, 2, "#c8b088"); };

export const ROOM_ART: Record<string, PropArt> = {
  /**
   * A window let into the north wall: 0 in an oak frame, 1 in dressed stone. Its glass is night blue in the sprite; the
   * daylight in it is the glow (the kind is `daylit`: as bright as the sun is up).
   */
  roomwindow: (v, _alt, M) => M(24, 24, (p) => {
    const st = v & 1, a = st ? STONE.g : WOOD.g, b = st ? STONE.h : WOOD.h, c = st ? STONE.l : WOOD.l, d = st ? STONE.d : WOOD.d;
    p.r(1, 0, 22, 22, OUT); p.r(2, 1, 20, 20, c); p.r(2, 1, 20, 1, a); p.r(2, 1, 1, 20, b); p.r(21, 2, 1, 19, d);
    if (st) { for (const y of [6, 11, 16]) { p.r(2, y, 3, 1, d); p.r(19, y, 3, 1, d); } p.r(10, 0, 4, 4, OUT); p.r(11, 1, 2, 3, a); }
    p.r(4, 3, 16, 16, OUT); p.r(5, 4, 14, 14, "#16222e");
    // leaded lights: small panes, each catching the sky a little differently
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = 5 + i * 4 - (i > 1 ? 1 : 0), y = 4 + j * 4 - (j > 1 ? 1 : 0), k = hash2(i + v * 5, j, 211), w = 3, h = 3;
      // (kept deep: the lighting adds a glowing pixel to its own lit colour, so pale glass burns out to a white square)
      const sky = j < 2 ? "#6a8a9e" : j === 2 ? "#64806e" : "#4c6448";
      p.g(x, y, w, h, shade(sky, 0.52 + k * 0.2)); p.g(x, y, 2, 1, shade(sky, 0.84 + k * 0.24)); p.gp(x, y + 1, shade(sky, 0.7 + k * 0.2));
    }
    for (const x of [8, 11, 15]) p.r(x, 4, 1, 14, "#2c3238"); for (const y of [7, 11, 14]) p.r(5, y, 14, 1, "#2c3238"); p.r(11, 4, 2, 14, st ? "#4a4640" : WOOD.m);
    // the sill, deep enough to stand things on
    p.r(0, 20, 24, 4, OUT); p.r(1, 21, 22, 1, a); p.r(1, 22, 22, 1, c);
    if (!st) { p.r(3, 17, 5, 4, OUT); p.r(4, 18, 3, 2, "#a8603a"); p.p(4, 18, "#d08a5c"); p.r(3, 14, 5, 3, "#3e6e30"); p.p(4, 14, "#7cb850"); p.p(6, 15, "#589a40"); p.p(5, 13, "#589a40"); }
  }),
  /** Herbs, onions and a ham, drying on a rail under the ceiling. */
  herbrail: (v, _alt, M) => M(40, 19, (p) => {
    beam(p, 0, 0, 40, 4, WOOD);
    const bunch = (x: number, h: number, a: string, tip: string) => { peg(p, x + 2, 4); p.r(x, 6, 5, h, OUT); p.r(x + 1, 6, 3, h - 1, a); for (let j = 0; j < h - 1; j++) { p.p(x + 1 + (j % 3), 6 + j, tip); if (j > h - 4) p.p(x + (j & 1 ? 0 : 4), 6 + j, a); } p.r(x + 1, 6, 3, 1, "#c8b088"); };
    bunch(2, 9, "#4e7034", "#8aa858"); bunch(8, 11, "#6a5a88", "#a898c8"); bunch(27, 10, "#7a7a34", "#b8b45c"); bunch(33, 8, "#4e7034", "#8aa858");
    if (v & 1) { peg(p, 18, 4); p.r(15, 6, 8, 11, OUT); p.r(16, 5, 5, 1, OUT); p.r(16, 7, 6, 8, "#8e4a34"); p.r(16, 7, 2, 7, "#c07a58"); p.r(17, 6, 3, 1, "#e8dcc0"); p.r(21, 8, 1, 7, "#5e2c20"); p.r(17, 15, 4, 1, "#6e3628"); }
    else for (let k = 0; k < 4; k++) { p.r(16 + (k & 1) * 2, 5 + k * 3, 5, 4, OUT); p.r(17 + (k & 1) * 2, 6 + k * 3, 3, 2, "#c8863a"); p.p(17 + (k & 1) * 2, 6 + k * 3, "#f0c47c"); }
  }),
  /** Hanks of dyed yarn, hung where the light is kindest to them. */
  yarnrail: (v, _alt, M) => M(44, 20, (p) => {
    beam(p, 0, 0, 44, 4, PALE);
    for (let k = 0; k < 7; k++) { const x = 2 + k * 6, c = YARN[(k + v * 2) % 7], h = 12 + (hash2(k, v, 221) * 3 | 0); peg(p, x + 2, 3); p.r(x, 5, 5, h, OUT); for (let j = 0; j < h - 1; j++) for (let i = 0; i < 3; i++) p.p(x + 1 + i, 5 + j, shade(c, ((i + j) % 4 === 0 ? 1.5 : i === 0 ? 1.22 : i === 2 ? 0.66 : 1) * (1.06 - j * 0.02))); p.r(x + 1, 9, 3, 1, shade(c, 0.5)); p.p(x, 4 + h, OUT); }
  }),
  /** Smoked eels in pairs, a week's worth. */
  eelrail: (_v, _alt, M) => M(40, 22, (p) => {
    beam(p, 0, 0, 40, 4, WOOD);
    for (let k = 0; k < 8; k++) { const x = 3 + k * 5, n = 13 + (hash2(k, 5, 222) * 4 | 0); p.p(x, 4, IRON.g); for (let j = 0; j < n; j++) { const s = Math.round(Math.sin(j * 0.6 + k * 2) * 0.8); p.r(x + s - 1, 5 + j, j > n - 3 ? 2 : 4, 1, OUT); p.p(x + s, 5 + j, j < 3 ? "#e4b46c" : j < 9 ? "#b87c40" : "#8a5a2e"); if (j < n - 3) p.p(x + s + 1, 5 + j, "#6a4224"); } }
  }),
  /** Candles in dipping pairs over a rod: honey wax, not tallow. */
  taperrail: (_v, _alt, M) => M(40, 17, (p) => {
    beam(p, 0, 0, 40, 4, PALE);
    for (let k = 0; k < 9; k++) { const x = 3 + k * 4, n = 9 + (hash2(k, 6, 223) * 3 | 0), c = k % 3 === 1 ? "#e8c868" : "#ecdcae"; peg(p, x, 3); p.r(x - 1, 5, 3, n, OUT); p.r(x - 1, 5, 1, n - 1, shade(c, 1.12)); p.r(x, 5, 1, n - 1, c); p.r(x + 1, 5, 1, n - 1, shade(c, 0.7)); p.p(x, 4 + n, shade(c, 0.6)); }
  }),
  /** A seine along the wall on its pegs, floats and all. */
  netwall: (_v, _alt, M) => M(48, 22, (p) => {
    for (let i = 0; i < 46; i++) { const swag = Math.abs(Math.sin((i / 45) * Math.PI * 3)), top = 2 + Math.round(swag * 4), bot = 14 + Math.round(swag * 6); for (let y = top; y < bot; y++) if ((i + y) % 4 === 0 || (i - y + 200) % 4 === 0) p.p(1 + i, y, y < top + 3 ? "#d0c090" : "#94885e"); p.p(1 + i, top, "#dccca0"); p.p(1 + i, bot, "#6e6444"); if (i % 6 === 3) { p.r(i, top - 1, 4, 4, OUT); p.r(i + 1, top, 2, 2, "#c4884a"); p.p(i + 1, top, "#ecbc84"); } }
    for (const x of [0, 15, 31, 46]) { p.r(x, 0, 3, 5, OUT); p.r(x + 1, 0, 1, 4, WOOD.g); }
  }),
  /** 0 the Throne's sun-wheel on crimson; 1 the Guild's compass on blue. */
  tapestry: (v, _alt, M) => M(26, 27, (p) => {
    const c = v & 1 ? "#28406c" : "#8e2430", g = GOLD.h;
    p.r(0, 0, 26, 4, OUT); p.r(1, 1, 24, 1, GOLD.g); p.r(1, 2, 24, 1, GOLD.m); p.r(0, 0, 2, 4, GOLD.l); p.r(24, 0, 2, 4, GOLD.m);
    for (let i = 0; i < 22; i++) { const n = 20 + Math.round(Math.abs(((i % 7) - 3)) * -0.6 + 2), fold = Math.sin(i * 0.7) * 0.13; for (let j = 0; j < n; j++) p.p(2 + i, 4 + j, i === 0 || i === 21 ? OUT : i === 1 || i === 20 || j === 1 || j === n - 3 ? shade(GOLD.l, 1 + fold) : shade(c, 1.24 - j * 0.02 + fold + (hash2(i, j, 224) - 0.5) * 0.08)); p.p(2 + i, 4 + n, i & 1 ? GOLD.l : OUT); }
    const cx = 13, cy = 14;
    if (v & 1) { for (let q = 1; q < 7; q++) { p.p(cx, cy - q, g); p.p(cx, cy + q, g); p.p(cx - q, cy, g); p.p(cx + q, cy, g); if (q < 4) for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) p.p(cx + i * q, cy + j * q, GOLD.l); } p.r(cx - 1, cy - 1, 3, 3, GOLD.g); }
    else { for (let a = 0; a < 32; a++) { const t = (a / 32) * 6.283; p.p(Math.round(cx + Math.cos(t) * 6), Math.round(cy + Math.sin(t) * 6), g); if (a % 4 === 0) for (let q = 2; q < 6; q++) p.p(Math.round(cx + Math.cos(t) * q), Math.round(cy + Math.sin(t) * q), GOLD.l); } p.r(cx - 1, cy - 1, 3, 3, GOLD.g); }
  }),
  /** A stone breast from the mantel to the rafters: what a hearth stands under (art/townFittings.ts: fireplace). */
  chimneybreast: (v, _alt, M) => M(36, 26, (p, r) => {
    p.r(0, 0, 36, 26, OUT);
    const c = v & 1 ? "#8a4a36" : STONE.l, step = v & 1 ? 3 : 5, wide = v & 1 ? 6 : 9;
    for (let y = 0, j = 0; y < 26; y += step, j++) for (let x = j & 1 ? -(wide >> 1) : 0; x < 34; x += wide) { const xx = Math.max(1, x + 1), w = Math.min(x + wide, 35) - xx; if (w <= 0) continue; const f = (0.86 + hash2(x, j, 225) * 0.26) * (xx > 25 ? 0.78 : xx < 5 ? 1.12 : 1) * (0.72 + y / 90); p.r(xx, y, w, Math.min(step - 1, 26 - y), shade(c, f)); p.r(xx, y, w, 1, shade(c, f * 1.22)); }
    for (let i = 0; i < 40; i++) p.p(9 + ((r() * 18) | 0), 25 - ((r() * r() * 16) | 0), "rgba(18,12,12,0.4)");
    p.r(0, 0, 36, 2, "rgba(0,0,0,0.5)"); p.r(0, 2, 36, 2, "rgba(0,0,0,0.25)");
  }),
};
