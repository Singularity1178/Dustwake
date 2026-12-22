// Dale: wool and mutton. The fieldstone walls that hold the flock (the flock itself is alive: wildlifeArt.ts), the bales, the frames the cloth is stretched on,
// the dyer's vats, the shepherd's hut on its iron wheels. Lit from the upper left, outlined, a ramp to each material
// (art/townKit.ts). Presentation only.
import { clamp, hash2, shade, type Pen } from "../../util";
import type { PropArt } from "../common";
import { beam, block, boards, cast, DARKWOOD, IRON, moss, OUT, PALE, post, STONE, tufts, WOOD } from "../townKit";

const FLEECE = ["#8a806c", "#aea48c", "#cdc3aa", "#e4dcc8", "#f6f0e2"];
const DUN = ["#2c2420", "#453a34", "#5e5048", "#78685c", "#94826e"];
const FIELD = ["#8a7e67", "#7c7564", "#958a71", "#726d62", "#857658", "#69655e"];

/** One stone of a dry wall, `w` x `h` with its joint. */
function stone(p: Pen, x: number, y: number, w: number, h: number, k: number) {
  const c = FIELD[(k * FIELD.length) | 0], f = 0.86 + ((k * 13) % 1) * 0.26;
  p.r(x, y, w, h, "#241f1b"); p.r(x, y, w - 1, h - 1, shade(c, f)); p.r(x, y, w - 1, 1, shade(c, f * 1.26)); if (w > 3) { p.p(x + w - 2, y + h - 2, shade(c, f * 0.7)); p.p(x, y + 1, shade(c, f * 1.12)); }
  if (h > 3) p.r(x, y + h - 2, w - 1, 1, shade(c, f * 0.76));
}
/** A length of drystone wall, one tile: three courses of fieldstone under a row of cope stones set on edge. */
const drystone: PropArt = (v, _alt, M) => M(16, 21, (p, r) => {
  p.r(0, 18, 16, 3, "rgba(0,0,0,0.3)");
  p.r(0, 3, 16, 16, "#1c1815");
  for (let j = 0; j < 3; j++) for (let x = 0, k = 0; x < 16; k++) { const q = hash2(k + v * 5, j, 111), w = Math.min(16 - x, 4 + Math.floor(q * 4)); stone(p, x, 7 + j * 4, 16 - x - w < 3 ? 16 - x : w, 4, hash2(k + v * 5, j, 112)); x += 16 - x - w < 3 ? 16 : w; }
  // the cope: seen a little from above
  for (let x = 0, k = 0; x < 16; k++) { const w = Math.min(16 - x, 3 + Math.floor(hash2(k + v * 7, 9, 113) * 2)), up = hash2(k + v * 7, 8, 114) < 0.4 ? 1 : 0, q = hash2(k + v * 7, 7, 115); const c = FIELD[(q * 6) | 0]; p.r(x, 1 - up, w, 7 + up, "#241f1b"); p.r(x, 2 - up, w - 1, 5 + up, shade(c, 1.08)); p.r(x, 2 - up, w - 1, 2, shade(c, 1.34)); p.p(x, 2 - up, shade(c, 1.52)); if (w > 3) p.r(x + w - 2, 4 - up, 1, 3 + up, shade(c, 0.8)); x += w; }
  moss(p, r, 0, 2, 16, 4, v === 1 ? 9 : 3); moss(p, r, 0, 14, 16, 4, 5); tufts(p, r, 0, 20, 16, 3);
}, 20);
/** The same wall running away north: its cope from above, and its end when nothing stands south of it. */
const drystone_v: PropArt = (v, _alt, M) => M(13, 32, (p, r) => {
  p.r(11, 8, 2, 22, "rgba(0,0,0,0.28)");
  p.r(0, 3, 12, 28, "#1c1815");
  for (let y = 3, k = 0; y < 20; k++) { const h = 4 + Math.floor(hash2(k + v * 5, 3, 116) * 2), q = hash2(k + v * 5, 4, 117), c = FIELD[(q * 6) | 0], i = q < 0.3 ? 1 : 0; p.r(i, y, 12 - i, h, "#241f1b"); p.r(1 + i, y, 9 - i, h - 1, shade(c, 1.12)); p.r(1 + i, y, 9 - i, 1, shade(c, 1.42)); p.r(1 + i, y, 1, h - 1, shade(c, 1.28)); p.r(9, y + 1, 1, h - 2, shade(c, 0.78)); y += h; }
  for (let j = 0; j < 3; j++) { const a = 4 + Math.floor(hash2(j, v, 118) * 4); stone(p, 0, 19 + j * 4, a, 4, hash2(j, v, 119)); stone(p, a, 19 + j * 4, 12 - a, 4, hash2(j, v + 4, 119)); }
  moss(p, r, 1, 3, 9, 16, v === 1 ? 14 : 6); tufts(p, r, 0, 31, 12, 3);
}, 31);

/** Rolled fleeces corded into a bale: canvas round the middle, the wool swelling out at both ends. */
const clip: PropArt = (v, _alt, M) => M(29, 23, (p) => {
  cast(p, 0, 20, 29);
  const wool = v === 2 ? DUN : FLEECE;
  for (let j = 0; j < 18; j++) for (let i = 0; i < 27; i++) {
    const u = ((i + 0.5) / 27) * 2 - 1, w = ((j + 0.5) / 18) * 2 - 1, d = Math.abs(u) ** 4 + Math.abs(w) ** 4 + (hash2(i >> 1, j >> 1, 121) - 0.5) * 0.16;
    if (d > 1.02) continue;
    if (d > 0.8) { p.p(1 + i, 3 + j, OUT); continue; }
    const sack = i > 6 && i < 20, curl = Math.sin(i * 1.7 + Math.sin(j * 1.3) * 1.6) * 0.14, l = 0.74 - u * 0.2 - w * 0.36 + (sack ? (hash2(i, j, 122) - 0.5) * 0.1 : curl + (hash2(i, j, 123) - 0.5) * 0.16);
    if (sack) { const c = ["#6a5a40", "#8a7654", "#a69068", "#beaa80", "#d2c096"][clamp(Math.floor(l * 5), 0, 4)]; p.p(1 + i, 3 + j, (i + j) & 1 ? c : shade(c, 0.95)); }
    else p.p(1 + i, 3 + j, wool[clamp(Math.floor(l * 5), 0, 4)]);
  }
  for (const x of [7, 20]) { p.r(x, 4, 1, 16, "#5a4426"); p.r(x + 1, 4, 1, 16, "#b89a64"); for (let y = 5; y < 20; y += 3) p.p(x + 1, y, "#8a6e40"); }
  p.r(2, 11, 25, 1, "#5a4426"); for (let x = 3; x < 27; x += 2) p.p(x, 11, "#b89a64");
  // a blue thread for the bales bound to Selhaven; a stencilled ram's head on the canvas
  p.r(12, 5, 5, 1, "#3e6494"); p.r(13, 4, 1, 3, "#6a94c4"); p.r(12, 14, 4, 3, "#4a3c28"); p.p(11, 14, "#4a3c28"); p.p(16, 14, "#4a3c28"); p.p(13, 17, "#4a3c28");
}, 22);

const DYES = [["#8c2e36", "#bc5a60"], ["#2c5080", "#5a84b4"], ["#a87c2c", "#d4ae5c"], ["#38684a", "#66987a"]];
/** New cloth on the tenter: hooked along two rails and drawn tight, so that it dries square. */
const tenter: PropArt = (v, _alt, M) => M(50, 33, (p, r) => {
  const [c, hi] = DYES[v & 3];
  cast(p, 1, 30, 48);
  p.r(5, 26, 40, 4, "rgba(0,0,0,0.18)");
  for (let i = 0; i < 40; i++) {
    const sag = (i % 8 === 0 ? 0 : [0, 1, 1, 2, 2, 1, 1, 0][i % 8]) >> 1, fold = Math.sin(i * 0.42 + v) * 0.09 + Math.sin(i * 0.13) * 0.08;
    for (let y = 6 + sag; y < 25 - sag; y++) { const t = (y - 6) / 19; p.p(5 + i, y, shade(c, 1.14 - t * 0.34 + fold + (hash2(i >> 1, y, 131) - 0.5) * 0.07)); }
    p.p(5 + i, 6 + sag, hi); p.p(5 + i, 24 - sag, shade(c, 0.6)); p.p(5 + i, 25 - sag, OUT);
  }
  p.r(4, 6, 1, 19, OUT); p.r(45, 6, 1, 19, OUT); p.r(5, 7, 1, 17, hi); p.r(44, 7, 1, 17, shade(c, 0.66));
  // a pale selvedge, and the weaver's bar across one end
  for (let i = 0; i < 40; i += 2) { p.p(5 + i, 8, "#e8dcc0"); p.p(5 + i, 22, shade(hi, 0.9)); } p.r(39, 7, 2, 17, shade(c, 1.4));
  beam(p, 1, 2, 48, 4, PALE); beam(p, 1, 25, 48, 4, WOOD);
  for (let x = 5; x < 46; x += 8) { p.p(x, 5, IRON.g); p.p(x, 6, IRON.l); p.p(x, 25, IRON.h); }
  post(p, 0, 0, 4, 31, WOOD); post(p, 23, 1, 4, 30, WOOD); post(p, 46, 0, 4, 31, DARKWOOD);
  tufts(p, r, 0, 32, 50, 7);
}, 32);

/** A dyer's vat: staves and hoops, a colour nobody could name on a stick, and the splashes round it. */
const dyevat: PropArt = (v, _alt, M) => M(28, 31, (p, r) => {
  const [c, hi] = DYES[v & 3];
  cast(p, 1, 28, 26);
  for (let i = 0; i < 12; i++) { const x = 1 + ((r() * 25) | 0); p.p(x, 27 + ((r() * 4) | 0), shade(c, 0.6 + r() * 0.4)); }
  p.r(3, 11, 22, 18, OUT); p.r(2, 12, 24, 15, OUT);
  for (let x = 3; x < 25; x++) { const t = (x - 3) / 21, l = (x - 3) % 4; for (let y = 13; y < 28; y++) p.p(x, y, shade(l === 3 ? WOOD.d : WOOD.l, (1.22 - t * 0.62) * (0.92 + hash2(x >> 2, y >> 1, 141) * 0.16))); }
  for (const y of [16, 23]) { p.r(2, y, 24, 2, IRON.d); p.r(3, y, 20, 1, IRON.l); p.r(4, y, 5, 1, IRON.g); }
  // the dye, one paler ring turning in it
  p.r(5, 8, 18, 1, OUT); p.r(3, 9, 22, 6, OUT); p.r(5, 15, 18, 1, OUT); p.r(4, 9, 20, 5, WOOD.g); p.r(6, 8, 16, 1, WOOD.g);
  p.r(6, 9, 16, 5, shade(c, 0.62)); p.r(5, 10, 18, 3, shade(c, 0.62)); p.r(7, 10, 14, 3, c); p.r(9, 10, 8, 1, hi); p.r(8, 12, 5, 1, shade(c, 1.2)); p.p(16, 11, hi); p.p(17, 12, hi);
  p.line(16, 11, 24, 0, OUT); p.line(15, 11, 23, 0, PALE.h); p.line(17, 11, 25, 0, PALE.m); p.r(15, 9, 3, 3, shade(c, 1.1));
  p.r(7, 15, 2, 5, shade(c, 0.86)); p.p(7, 20, c); p.r(19, 15, 1, 3, shade(c, 0.7));
  tufts(p, r, 0, 30, 28, 4);
}, 30);

/** Legs, shoulders and a string of sausages under a scalloped awning. */
const meatstall: PropArt = (_v, _alt, M) => M(42, 38, (p, r) => {
  cast(p, 1, 35, 40);
  for (const x of [2, 36]) { p.r(x, 10, 4, 14, OUT); p.r(x + 1, 10, 1, 14, WOOD.h); p.r(x + 2, 10, 1, 14, WOOD.d); }
  for (const x of [3, 35]) { p.r(x, 29, 4, 7, OUT); p.r(x + 1, 30, 1, 5, WOOD.l); }
  p.r(1, 23, 40, 8, OUT); boards(p, r, 2, 25, 38, 5, 6); p.r(1, 21, 40, 4, OUT); p.r(2, 22, 38, 1, WOOD.g); p.r(2, 23, 38, 1, WOOD.h);
  // the block, a cleaver in it, and joints on a white cloth
  p.r(3, 18, 11, 5, OUT); p.r(4, 19, 9, 1, "#e0cca0"); p.r(4, 20, 9, 2, "#a8885c"); p.p(6, 19, "#a44a3a"); p.r(9, 13, 5, 6, OUT); p.r(10, 14, 3, 4, IRON.h); p.r(10, 14, 1, 4, IRON.g); p.r(13, 12, 1, 3, WOOD.m);
  p.r(17, 21, 21, 2, "#e8e0cc"); for (let x = 17; x < 38; x += 3) p.p(x, 24, "#e8e0cc");
  for (const [x, w] of [[18, 7], [26, 6], [32, 6]] as const) { p.r(x, 17, w, 5, OUT); p.r(x + 1, 18, w - 2, 3, "#a8483a"); p.r(x + 1, 18, w - 2, 1, "#d88468"); p.p(x + w - 2, 19, "#f0e4cc"); p.p(x + 2, 19, "#e8c0a0"); }
  // what hangs from the rail
  for (const [x, l] of [[9, 9], [16, 8], [30, 9]] as const) { p.r(x + 1, 9, 1, 3, IRON.h); p.r(x, 11, 5, l - 2, OUT); p.r(x - 1, 14, 7, l - 5, OUT); p.r(x + 1, 11, 3, 3, "#e8dcc0"); p.r(x, 14, 5, l - 6, "#9a3f32"); p.r(x, 14, 2, l - 6, "#c86a50"); p.p(x + 1, 14, "#eab090"); p.r(x + 4, 15, 1, l - 7, "#6c2820"); }
  for (let k = 0; k < 6; k++) { const x = 21 + k, y = 11 + Math.round(Math.sin((k / 5) * Math.PI) * 4); p.r(x, y, 2, 3, OUT); p.p(x, y + 1, k & 1 ? "#8a3a2c" : "#c0604a"); }
  p.r(0, 1, 42, 9, OUT);
  for (let x = 1; x < 41; x++) {
    const k = (x - 1) % 5, a = (((x - 1) / 5) | 0) & 1 ? "#dccfae" : "#9c3a30", fold = [0.86, 1.08, 1.12, 1, 0.9][k];
    [1.3, 1.16, 1.06, 0.88, 1.06, 0.96, 0.84].forEach((f, j) => p.p(x, 2 + j, shade(a, f * fold))); const drop = [1, 2, 3, 2, 1][k]; p.r(x, 9, 1, drop, shade(a, fold * 0.8)); p.p(x, 9 + drop, shade(a, 0.52)); p.p(x, 10 + drop, OUT);
  }
  tufts(p, r, 0, 37, 42, 4);
}, 37);

/** The shepherd's hut: a boarded room on iron wheels that goes where the flock goes. */
const shepherdhut: PropArt = (_v, _alt, M) => M(56, 54, (p, r) => {
  cast(p, 2, 50, 52);
  p.r(8, 38, 40, 10, "rgba(8,6,10,0.5)");
  const wheel = (cx: number, cy: number) => { for (let a = 0; a < 48; a++) { const t = (a / 48) * 6.283, x = Math.round(cx + Math.cos(t) * 6), y = Math.round(cy + Math.sin(t) * 6); p.r(x - 1, y, 3, 1, OUT); p.r(x, y - 1, 1, 3, OUT); } for (let a = 0; a < 48; a++) { const t = (a / 48) * 6.283; p.p(Math.round(cx + Math.cos(t) * 6), Math.round(cy + Math.sin(t) * 6), a > 22 && a < 40 ? IRON.g : IRON.l); } for (const [i, j] of [[1, 0], [0, 1], [0.7, 0.7], [0.7, -0.7]]) for (const s of [-1, 1]) for (let q = 1; q < 6; q++) p.p(Math.round(cx + i * q * s), Math.round(cy + j * q * s), s < 0 ? IRON.h : IRON.m); p.r(cx - 1, cy - 1, 3, 3, OUT); p.p(cx, cy, IRON.g); };
  // the body: lapped boards in faded green, a pale corner post at each end
  p.r(4, 13, 48, 28, OUT);
  for (let y = 14; y < 38; y++) for (let x = 5; x < 51; x++) { const t = (y - 14) % 4, k = (y - 14) >> 2, f = [0.7, 1, 1.05, 1.24][t] * (0.9 + hash2(k, x >> 4, 151) * 0.2) * (1.08 - (x - 5) / 46 * 0.24); p.p(x, y, shade(hash2(x >> 1, k, 152) < 0.07 ? "#8a8468" : "#5c7458", f)); }
  for (const x of [5, 48]) { p.r(x, 14, 3, 24, x < 9 ? "#a89a78" : "#7c7054"); p.r(x, 14, 1, 24, x < 9 ? "#d0c4a0" : "#9a8c6c"); }
  beam(p, 3, 37, 50, 5, DARKWOOD);
  // a rounded roof of tarred boards under a stovepipe
  for (let i = -28; i < 28; i++) { const top = Math.round(3 + (i / 28) ** 2 * 7), bot = 14 + Math.round((i / 28) ** 2 * 2); for (let y = top; y <= bot; y++) p.p(28 + i, y, y === top || y === bot || i === -28 || i === 27 ? OUT : shade(["#6c6864", "#5e5a58", "#767068"][((i + 60) / 5 | 0) % 3], (y - top < 2 ? 1.4 : 1.1 - (y - top) * 0.05) * ((i + 60) % 5 === 0 ? 0.6 : 1) * (1.06 - i / 100))); }
  for (let x = 5; x < 51; x++) p.r(x, 15 + Math.round(((x - 28) / 28) ** 2 * 2), 1, 2, "rgba(0,0,0,0.34)");
  p.r(38, 0, 5, 9, OUT); p.r(39, 1, 1, 7, IRON.h); p.r(40, 1, 2, 7, IRON.m); p.r(37, 0, 7, 2, OUT); p.r(38, 0, 5, 1, IRON.l);
  // half a door, the top leaf open; steps down from it; a window with a lamp shelf
  p.r(12, 17, 13, 24, OUT); p.r(13, 18, 11, 10, "#0f0c0c"); p.r(13, 28, 11, 11, "#7a3a30"); for (let x = 13; x < 24; x += 3) { p.r(x, 28, 1, 11, "#a05a4a"); p.r(x + 2, 28, 1, 11, "#4c221e"); } p.r(13, 28, 11, 1, "#c08070"); p.r(13, 32, 5, 1, IRON.l); p.r(21, 32, 2, 2, IRON.g);
  p.r(15, 21, 5, 7, "#5c4a34"); p.r(15, 21, 5, 1, "#8a7250"); p.r(20, 23, 3, 5, "#3a3028");
  for (let k = 0; k < 3; k++) { p.r(11 - k, 41 + k * 3, 15 + k * 2, 4, OUT); p.r(12 - k, 41 + k * 3, 13 + k * 2, 2, PALE.l); p.r(12 - k, 41 + k * 3, 13 + k * 2, 1, PALE.g); }
  p.r(31, 19, 13, 12, OUT); p.r(32, 20, 11, 10, "#a89a78"); p.r(32, 20, 11, 1, "#d0c4a0"); p.r(33, 21, 9, 8, "#141d28"); p.r(37, 21, 1, 8, "#a89a78"); p.r(33, 25, 9, 1, "#a89a78"); for (const [x, y] of [[33, 21], [38, 21], [33, 26], [38, 26]]) { p.p(x, y, "#7896ac"); p.p(x + 1, y, "#45607a"); p.p(x, y + 1, "#45607a"); }
  p.r(30, 31, 15, 3, OUT); p.r(31, 31, 13, 1, "#d0c4a0"); p.r(31, 32, 13, 1, "#7c7054");
  wheel(33, 45); wheel(47, 45);
  // a crook against the end wall, a pail on its hook
  p.line(52, 48, 50, 18, OUT); p.line(51, 48, 49, 18, "#d8c09a"); p.r(49, 15, 3, 1, "#d8c09a"); p.p(52, 16, "#d8c09a"); p.p(52, 17, "#b09468");
  tufts(p, r, 0, 53, 56, 10);
}, 52);

/** The great scale every clip goes over before it leaves for market: a fleece in one pan, the Hall's weights in the other. */
const woolscale: PropArt = (_v, _alt, M) => M(46, 44, (p, r) => {
  cast(p, 6, 41, 34);
  block(p, 12, 34, 22, 9, 3, STONE); moss(p, r, 13, 39, 20, 3, 4);
  post(p, 20, 5, 6, 31, WOOD); p.r(19, 30, 8, 2, IRON.d); p.r(19, 30, 7, 1, IRON.h); p.r(19, 12, 8, 2, IRON.d); p.r(19, 12, 7, 1, IRON.h);
  // the beam, dipping to the wool
  for (let x = 2; x < 44; x++) { const y = Math.round(9 - (x - 23) * 0.07); p.r(x, y - 1, 1, 5, OUT); p.p(x, y, IRON.g); p.p(x, y + 1, IRON.l); p.p(x, y + 2, IRON.m); }
  p.r(20, 3, 6, 6, OUT); p.r(21, 4, 4, 4, "#b08a34"); p.r(21, 4, 4, 1, "#f0d880"); p.r(22, 0, 2, 5, OUT); p.p(22, 1, "#e0c060");
  for (const [cx, top, pan] of [[7, 11, 30], [39, 9, 26]] as const) {
    for (const s of [-6, 6]) p.line(cx, top + 1, cx + s, pan, "#8a929c"); p.line(cx, top + 1, cx, pan, "#5a626c"); p.r(cx - 1, top, 3, 2, OUT); p.p(cx, top, IRON.g);
    p.r(cx - 8, pan, 17, 4, OUT); p.r(cx - 7, pan, 15, 1, "#e0c060"); p.r(cx - 7, pan + 1, 15, 2, "#93702a"); p.r(cx - 5, pan + 3, 11, 1, OUT); p.r(cx - 6, pan + 1, 4, 1, "#c8a040");
  }
  for (let j = 0; j < 9; j++) { const half = [3, 5, 6, 6, 7, 7, 7, 7, 6][j]; for (let i = -half; i <= half; i++) { const e = Math.abs(i) === half || j === 0; p.p(7 + i, 21 + j, e ? OUT : FLEECE[clamp(Math.floor((0.78 - i / 16 - j / 20 + Math.sin(i * 1.6 + j) * 0.14) * 5), 0, 4)]); } }
  for (const [x, w, h] of [[33, 5, 7], [38, 4, 5], [42, 4, 4]] as const) { p.r(x, 26 - h, w, h, OUT); p.r(x + 1, 27 - h, w - 2, h - 2, IRON.m); p.r(x + 1, 27 - h, 1, h - 2, IRON.g); p.r(x + 1, 25 - h, w - 2, 2, OUT); p.p(x + 1, 25 - h, IRON.l); }
}, 43);

export const DALE_ART: Record<string, PropArt> = { drystone, drystone_v, clip, tenter, dyevat, meatstall, shepherdhut, woolscale };
