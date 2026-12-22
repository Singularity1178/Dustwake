// Marsh End: reeds, eels and thatch. What grows in the water, what is set in it, what is dragged out of it and hung up to
// dry. Lit from the upper left, outlined, a ramp to each material (art/townKit.ts). Presentation only.
import { clamp, hash2, shade } from "../../util";
import type { PropArt } from "../common";
import { beam, block, boards, cast, DARKWOOD, GOLD, IRON, moss, OUT, PALE, post, tufts, WOOD } from "../townKit";

const REED = ["#4c4a30", "#726c44", "#988e5c", "#bcae76", "#dccc98"];
const GREEN = ["#26381f", "#3a5428", "#557436", "#749246", "#96ae5c"];
const WITHY = ["#3c2a16", "#6a4c28", "#947040", "#b89458", "#d8b87c"];
const FLESH = ["#3a2416", "#6a4224", "#965f30", "#c08644", "#e4b46c"];

/** Bulrushes: a clump of long leaves, some bent over, with the brown heads standing above them. */
const bulrush: PropArt = (v, _alt, M) => M(26, 32, (p, r) => {
  p.r(4, 28, 18, 2, "rgba(10,20,20,0.4)"); p.r(2, 30, 22, 1, "rgba(150,186,176,0.28)");
  const n = 13 + v * 2;
  for (let k = 0; k < n; k++) {
    const x0 = 6 + ((r() * 14) | 0), len = 10 + ((r() * 13) | 0), lean = (r() - 0.5) * 9 + (x0 - 13) * 0.35, dry = r() < 0.26, c = dry ? REED : GREEN, tone = 1 + ((r() * 3) | 0), bend = r() < 0.26;
    for (let i = 0; i < len; i++) { const t = i / len, x = Math.round(x0 + lean * t * t), y = 29 - i + (bend && t > 0.7 ? Math.round((t - 0.7) * len * 1.1) : 0); p.p(x, y, c[clamp(tone + (t > 0.6 ? 1 : 0), 0, 4)]); if (t < 0.5) p.p(x + 1, y, c[Math.max(0, tone - 1)]); }
  }
  for (let k = 0; k < 2 + (v & 1); k++) {
    const x = 7 + k * 5 + ((r() * 3) | 0), top = 2 + ((r() * 6) | 0), lean = ((r() * 3) | 0) - 1;
    for (let y = top; y < 28; y++) p.p(x + (y < 14 ? lean : 0), y, y & 1 ? "#6e7c40" : "#8a9650");
    p.r(x + lean - 1, top + 2, 4, 8, OUT); p.r(x + lean, top + 2, 2, 7, "#6e4022"); p.r(x + lean, top + 2, 1, 6, "#a4683a"); p.p(x + lean, top + 2, "#c88a54"); p.p(x + lean, top + 1, "#c8b47c");
  }
}, 30);

/** A mooring post: a short oak bollard worn round at the head, a loop of rope dropped over it and the tail let fall. */
const mooring: PropArt = (_v, _alt, M) => M(12, 17, (p) => {
  p.r(1, 14, 10, 2, "rgba(8,12,14,0.42)");
  p.r(3, 0, 5, 1, OUT); p.r(2, 1, 7, 15, OUT);
  for (let i = 0; i < 5; i++) p.r(3 + i, 4, 1, 11, [WOOD.g, WOOD.h, WOOD.l, WOOD.m, WOOD.d][i]);
  p.r(3, 1, 5, 3, PALE.l); p.r(3, 1, 4, 1, PALE.g); p.p(5, 2, PALE.d); p.p(7, 3, PALE.m); p.r(3, 4, 5, 1, WOOD.d);
  p.r(1, 7, 9, 4, OUT); for (let i = 0; i < 7; i++) { p.p(2 + i, 8, i % 3 === 2 ? "#a48a5c" : i < 4 ? "#ecdcb2" : "#cdb888"); p.p(2 + i, 9, i % 3 === 1 ? "#7a6440" : "#a48a5c"); }
  p.p(9, 10, "#cdb888"); p.p(10, 11, "#cdb888"); p.p(10, 12, "#a48a5c"); p.p(9, 13, "#cdb888"); p.r(8, 14, 3, 1, "#a48a5c"); p.p(3, 14, "#4a6a34"); p.p(4, 13, "#33502a");
}, 15);

/** A willow eel pot: a bottle of woven withies lying on its side, the way in narrowing to nothing. */
const eelpot: PropArt = (v, _alt, M) => M(28, 19, (p) => {
  const flip = !!(v & 1);
  if (flip) { p.flip = true; p.ox = 28; }
  cast(p, 1, 16, 26);
  for (let i = 0; i < 25; i++) {
    const t = i / 24, half = t < 0.12 ? 2 + t * 20 : t < 0.7 ? 5 + Math.sin((t - 0.12) * 3.6) * 2.2 : 6.4 + (t - 0.7) * 4;
    for (let j = -Math.round(half); j <= Math.round(half); j++) {
      const x = 1 + i, y = 9 + j, u = j / half;
      if (Math.abs(j) === Math.round(half) || i === 0) { p.p(x, y, OUT); continue; }
      const over = ((i >> 1) + ((j + 20) >> 1)) & 1, rib = i % 6 === 3;
      p.p(x, y, WITHY[clamp(Math.floor((0.66 - u * 0.4 + (over ? 0.14 : -0.16) + (rib ? -0.2 : 0)) * 5), 0, 4)]);
    }
  }
  for (const x of [6, 14, 21]) { p.r(x, 4, 1, 11, WITHY[1]); p.r(x + 1, 4, 1, 10, WITHY[4]); }
  p.r(23, 2, 4, 15, OUT); p.r(24, 3, 2, 13, WITHY[3]); p.r(24, 3, 1, 13, WITHY[4]); p.r(22, 5, 4, 9, OUT); p.r(23, 6, 2, 7, "#15100c"); p.p(23, 8, "#4c7a78"); p.p(23, 11, "#4c7a78");
  p.line(1, 9, -1, 13, "#c0a878"); p.r(9, 1, 5, 3, OUT); p.r(10, 1, 3, 2, "#c4884a"); p.p(10, 1, "#e8b478");
  p.flip = false; p.ox = 0;
}, 18);

/** Eels hung over alder: a pole between two forks, a long tray of embers, the fat dripping. */
const smokehouse: PropArt = (_v, _alt, M) => M(40, 34, (p, r) => {
  cast(p, 1, 31, 38);
  block(p, 5, 24, 30, 9, 3, IRON); p.r(7, 25, 26, 2, "#120c0a");
  for (let i = 0; i < 24; i++) { const k = r(); if (k < 0.62) p.gp(8 + i, 25 + ((r() * 2) | 0), k < 0.16 ? "#ffb050" : k < 0.36 ? "#d8521a" : "#8a2a10"); else p.p(8 + i, 25, "#3a3430"); }
  for (const x of [8, 18, 29]) { p.r(x, 29, 3, 2, OUT); p.gp(x + 1, 29, "#d8521a"); }
  post(p, 1, 1, 4, 32, WOOD); post(p, 35, 1, 4, 32, DARKWOOD); for (const x of [0, 34]) { p.r(x, 0, 2, 4, OUT); p.p(x, 1, WOOD.g); p.r(x + 4, 0, 2, 4, OUT); p.p(x + 4, 1, WOOD.h); }
  beam(p, 0, 3, 40, 4, PALE);
  for (let k = 0; k < 7; k++) {
    const x = 7 + k * 4, len = 13 + ((r() * 5) | 0); p.r(x, 6, 2, 2, IRON.h);
    for (let j = 0; j < len; j++) { const s = Math.round(Math.sin(j * 0.62 + k * 1.7) * 1.1 * (j / len + 0.3)), thin = j > len - 4; p.r(x + s - 1, 8 + j, thin ? 3 : 4, 1, OUT); p.p(x + s, 8 + j, FLESH[j < 3 ? 4 : j < 8 ? 3 : 2]); if (!thin) p.p(x + s + 1, 8 + j, FLESH[j < 8 ? 2 : 1]); }
    if (k % 3 === 1) p.p(x, 8 + len + 1, "#e4b46c");
  }
  tufts(p, r, 0, 33, 40, 3);
}, 33);

/** Cut reed stood up to dry: a sheaf tied twice, splayed at the foot, its feathered heads nodding. */
const reedshock: PropArt = (v, _alt, M) => M(24, 34, (p, r) => {
  cast(p, 2, 31, 20);
  for (let k = 0; k < 40; k++) {
    const u = (k / 39) * 2 - 1, top = 5 + Math.abs(u) * 5 + r() * 4, tone = clamp(Math.floor((0.72 - u * 0.36 + (r() - 0.5) * 0.7) * 5), 0, 4);
    for (let y = Math.round(top); y < 32; y++) { const t = (y - top) / (32 - top), w = 4.6 + Math.abs(t - 0.42) * 10.5; const x = Math.round(12 + u * w); p.p(x, y, REED[y > 29 ? Math.max(0, tone - 1) : tone]); }
    if (k % 3 === 0) { const x = Math.round(12 + u * 9), y = Math.round(top) - 2; p.r(x, y, 2, 4, k & 1 ? "#8a6a5a" : "#a88874"); p.p(x + (u < 0 ? -1 : 2), y + 1, "#c4a890"); p.p(x, y - 1, "#c4a890"); }
  }
  for (const y of [14, 22]) { const w = y === 14 ? 12 : 14; p.r(12 - (w >> 1), y, w, 3, OUT); for (let i = 0; i < w - 2; i++) p.p(13 - (w >> 1) + i, y + 1, i % 3 ? "#a8844c" : "#6a4c28"); }
  p.p(17, 16, "#a8844c"); p.p(18, 17, "#a8844c"); p.p(18, 18, "#6a4c28");
  if (v === 1) { p.r(19, 26, 5, 6, OUT); p.r(20, 27, 3, 4, REED[3]); p.r(20, 27, 1, 4, REED[4]); }
  tufts(p, r, 1, 33, 22, 4);
}, 32);

/** A punt: flat, square ended, tarred outside and silver within. 1: a load of reed; 2: pots and a net. */
const punt: PropArt = (v, _alt, M) => M(54, 25, (p, r) => {
  // its own dark water, and the ring that spreads from it
  p.r(4, 18, 46, 4, "rgba(6,16,20,0.5)"); p.r(8, 22, 38, 1, "rgba(150,186,176,0.4)"); p.r(1, 19, 4, 1, "rgba(150,186,176,0.4)"); p.r(49, 19, 4, 1, "rgba(150,186,176,0.4)");
  for (let i = 0; i < 52; i++) {
    const t = Math.abs(i - 25.5) / 26, rise = Math.round(t ** 3 * 4), top = 6 - rise + 3, bot = 19 - Math.round(t ** 4 * 5);
    p.r(1 + i, top, 1, bot - top + 1, OUT);
    for (let y = top + 1; y < bot; y++) {
      const wall = y > bot - 4, rim = y === top + 1 || y === bot - 4;
      const c = rim ? (y === top + 1 ? "#a08a68" : "#b8a07a") : wall ? shade("#4e4238", 1.1 - (y - bot + 4) * 0.14) : shade("#7a6a54", (y < top + 4 ? 0.62 : 0.9 + hash2(i, y >> 1, 171) * 0.2) * ((i + 2) % 9 === 0 ? 0.66 : 1));
      p.p(1 + i, y, c);
    }
  }
  for (const x of [13, 37]) { p.r(x, 6, 5, 10, OUT); p.r(x + 1, 6, 3, 9, PALE.l); p.r(x + 1, 6, 1, 9, PALE.g); p.r(x + 3, 6, 1, 9, PALE.d); }
  if (v === 1) for (let i = 0; i < 26; i++) { const x = 15 + i; for (let y = 1 + ((r() * 2) | 0); y < 13; y++) p.p(x, y, y === 12 ? OUT : REED[clamp(Math.floor((0.8 - y / 18 + (r() - 0.5) * 0.7) * 5), 0, 4)]); if (i === 0 || i === 25) p.r(x, 1, 1, 12, OUT); if (i === 7 || i === 18) p.r(x, 1, 1, 11, "#6a4c28"); }
  if (v === 2) {
    for (const x of [18, 26]) { p.r(x, 5, 9, 8, OUT); for (let j = 0; j < 6; j++) for (let i = 0; i < 7; i++) p.p(x + 1 + i, 6 + j, WITHY[clamp(3 - (j >> 1) + ((i + j) & 1), 0, 4)]); }
    for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) if ((i + j) % 3 === 0 || (i - j + 30) % 3 === 0) p.p(38 + i, 9 + j - (i > 3 && i < 7 ? 2 : 0), "#b8a67c");
  }
  // the pole, laid along her
  p.line(3, 7, 50, 14, OUT); p.line(3, 6, 50, 13, "#d0b078"); p.line(3, 8, 20, 10, "rgba(0,0,0,0.3)"); p.r(49, 12, 3, 3, IRON.l);
  p.r(5, 5, 3, 3, OUT); p.p(6, 5, IRON.g); p.p(6, 6, IRON.l);
}, 22);

/** Nets hung to dry between poles: mesh you can see through, corks along the head rope, leads along the foot. */
const netrack: PropArt = (v, _alt, M) => M(50, 35, (p, r) => {
  cast(p, 1, 32, 48);
  const rust = v & 1, c = rust ? "#a4744c" : "#a89c74", d = rust ? "#6e4a30" : "#6e6648";
  for (let i = 0; i < 42; i++) {
    const swag = Math.sin((i / 41) * Math.PI * 3) ** 2, top = 6 + Math.round(swag * 3), bot = 25 + Math.round(Math.sin((i / 41) * Math.PI * 2.4 + 0.6) * 3);
    for (let y = top; y < bot; y++) { const a = (i + y) % 4 === 0, b = (i - y + 400) % 4 === 0; if (a || b) p.p(4 + i, y, a && b ? shade(c, 1.3) : i & 8 ? c : d); }
    p.p(4 + i, top, "#d8c8a0"); p.p(4 + i, bot, d); if (i % 6 === 2) { p.r(3 + i, bot, 3, 2, OUT); p.p(4 + i, bot, IRON.h); }
    if (i % 7 === 3) { p.r(2 + i, top - 2, 5, 4, OUT); p.r(3 + i, top - 1, 3, 2, "#c4884a"); p.p(3 + i, top - 1, "#ecbc84"); p.p(5 + i, top, "#8a5a2c"); }
  }
  // a second net thrown over the end
  for (let j = 0; j < 20; j++) { const w = 7 - Math.round(j * 0.12); for (let i = 0; i < w; i++) if ((i + j) % 3 === 0 || (i - j + 60) % 3 === 0) p.p(38 + i, 5 + j, rust ? "#8a9474" : "#8a6a50"); }
  beam(p, 0, 2, 50, 4, PALE); post(p, 1, 0, 4, 33, WOOD); post(p, 23, 1, 4, 32, WOOD); post(p, 45, 0, 4, 33, DARKWOOD);
  for (const x of [1, 23, 45]) { p.r(x, 3, 4, 2, "#c8b088"); p.p(x + 1, 4, "#8a7248"); }
  tufts(p, r, 0, 34, 50, 6);
}, 33);

/** A pollard willow at the water's edge: a knuckled head on a thick stem, and a fountain of thin branches falling from it. */
const willow: PropArt = (v, _alt, M) => M(62, 66, (p, r) => {
  p.r(14, 61, 34, 3, "rgba(0,0,0,0.3)"); p.r(20, 64, 22, 1, "rgba(0,0,0,0.2)");
  // roots, stem, the scarred head it is cut back to
  for (let y = 30; y < 63; y++) {
    const t = (y - 30) / 33, half = 5 + (t > 0.72 ? (t - 0.72) * 16 : 0) + (t < 0.2 ? (0.2 - t) * 18 : 0), cx = 31 + Math.sin(y * 0.16) * 1.2;
    for (let i = -Math.round(half); i <= Math.round(half); i++) { const u = i / half, e = Math.abs(i) === Math.round(half), rib = Math.sin(i * 1.5 + y * 0.12 + hash2(i, 1, 181) * 2); p.p(Math.round(cx + i), y, e ? OUT : ["#2c2219", "#46382a", "#62503c", "#7e6a50", "#9a8668"][clamp(Math.floor((0.62 - u * 0.42 + rib * 0.16) * 5), 0, 4)]); }
  }
  p.r(29, 42, 4, 6, OUT); p.r(30, 43, 2, 4, "#120d0a"); p.r(33, 43, 1, 4, "#8a7458");
  // the fountain: long strands, back ones first and darkest
  const L = v === 1 ? ["#2c3a1e", "#4a5a2a", "#6e7c38", "#94a04c", "#bcc46c"] : ["#23381f", "#3a5a2c", "#577c3a", "#7ca04c", "#a8c46a"];
  const strands: [number, number, number, number, number][] = [];
  for (let k = 0; k < 120; k++) { const a = r() * 2 - 1, depth = r(); strands.push([depth, 31 + a * 9, 24 - (1 - a * a) * 11 + r() * 5, 31 + a * (19 + r() * 11), 38 + r() * 18 - Math.abs(a) * 4]); }
  strands.sort((a, b) => a[0] - b[0]);
  for (const [z, x0, y0, x1, y1] of strands) {
    const n = 34;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = Math.round(x0 + (x1 - x0) * Math.sin(t * 1.57)), y = Math.round(y0 + (y1 - y0) * t * t - Math.sin(t * 3.14) * 6), l = z * 0.62 + 0.24 - (x - 31) / 90 - t * 0.24 + (y < 20 ? 0.12 : 0) + (r() - 0.5) * 0.24;
      const c = clamp(Math.floor(l * 5), 0, 4); p.p(x, y, L[c]); if (i & 1) p.p(x + (x1 > 31 ? 1 : -1), y + 1, L[Math.max(0, c - 1)]); if (z < 0.2) p.p(x, y + 1, L[0]);
    }
  }
  for (let i = 0; i < 90; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 12, x = Math.round(30 + Math.cos(a) * d * 1.2), y = Math.round(17 + Math.sin(a) * d * 0.7); p.r(x, y, 2, 1, L[clamp(Math.floor((0.76 - (x - 30) / 34 - (y - 14) / 26) * 5), 0, 4)]); }
  tufts(p, r, 12, 64, 38, 12); moss(p, r, 26, 52, 11, 9, 12);
}, 63);

/** A heron, standing in the shallows as though nailed there. `v`: bit 0 stoops it to look at something, bit 1 turns it round. */
const heron: PropArt = (v, _alt, M) => M(24, 32, (p) => {
  if (v & 2) { p.flip = true; p.ox = 24; }
  const G = ["#3a424e", "#566270", "#76838f", "#9aa6b0", "#c4ccd2"];
  p.r(5, 30, 12, 1, "rgba(150,186,176,0.45)"); p.r(8, 31, 7, 1, "rgba(120,160,156,0.3)");
  for (const x of [9, 12]) { p.r(x, 20, 1, 11, "#8a7440"); p.r(x + 1, 20, 1, 11, "#3c3018"); p.p(x, 25, "#b89c5c"); }
  // the body: folded wings over a pale breast, dark primaries behind
  for (let j = 0; j < 10; j++) { const a = 4 - (j >> 2), b = 15 - Math.round((j / 9) ** 2 * 5); for (let x = a; x <= b; x++) { const e = x === a || x === b || j === 0 || j === 9; p.p(x, 12 + j, e ? OUT : j > 6 && x < 9 ? "#262c36" : G[clamp(Math.floor((0.36 + (x - a) / 16 - j * 0.03 + (((x + j) % 3) === 0 ? -0.1 : 0.06)) * 5), 0, 4)]); } }
  p.r(2, 19, 5, 2, OUT); p.r(3, 19, 3, 1, "#262c36"); p.r(12, 15, 2, 5, G[4]);
  const neck: [number, number][] = v & 1 ? [[14, 13], [15, 12], [16, 12], [17, 13], [18, 14], [18, 15], [19, 16]] : [[14, 13], [14, 12], [13, 11], [13, 10], [13, 9], [14, 8], [14, 7], [14, 6], [14, 5]];
  for (const [x, y] of neck) { p.r(x - 1, y, 4, 2, OUT); } for (const [x, y] of neck) { p.r(x, y, 2, 1, G[4]); p.p(x + 1, y, "#8a949e"); }
  const [hx, hy] = v & 1 ? [18, 17] : [13, 2];
  p.r(hx - 1, hy - 1, 6, 5, OUT); p.r(hx, hy, 4, 3, "#e6eaec"); p.r(hx - 1, hy, 3, 1, "#262c36"); p.r(hx - 4, hy + 1, 4, 1, "#262c36"); p.p(hx + 2, hy + 1, "#e8c040");
  if (v & 1) { p.line(hx + 3, hy + 3, hx + 4, hy + 8, OUT); p.line(hx + 2, hy + 3, hx + 3, hy + 8, "#d0a848"); }
  else { p.r(hx + 4, hy, 7, 3, OUT); p.r(hx + 4, hy + 1, 6, 1, "#d0a848"); p.p(hx + 4, hy, "#8a7440"); }
  p.flip = false; p.ox = 0;
}, 30);

/** The fog bell, under its own small roof: how the punts find home. */
const fogbell: PropArt = (_v, _alt, M) => M(30, 50, (p, r) => {
  cast(p, 6, 47, 18);
  block(p, 8, 42, 14, 7, 2, WOOD); post(p, 12, 12, 6, 32, WOOD); p.line(12, 30, 5, 22, WOOD.h); p.line(18, 30, 25, 22, WOOD.d);
  post(p, 3, 11, 4, 12, WOOD); post(p, 23, 11, 4, 12, DARKWOOD); beam(p, 2, 21, 26, 4, DARKWOOD);
  for (let row = 0; row < 5; row++) { const y = 2 + row * 2, w = 8 + row * 5; p.r(15 - (w >> 1) - 1, y - 1, w + 2, 4, OUT); for (let x = 0; x < w; x++) { const f = 1.16 - x / w * 0.5; p.p(15 - (w >> 1) + x, y, shade((x + row * 2) % 4 === 0 ? "#3a3026" : "#8c7a5c", f * 1.12)); p.p(15 - (w >> 1) + x, y + 1, shade((x + row * 2) % 4 === 0 ? "#2a221a" : "#66573f", f)); } }
  p.r(11, 0, 8, 2, OUT); p.r(12, 0, 6, 1, "#b0a07c"); moss(p, r, 4, 7, 14, 4, 8);
  // the bell itself, green in its creases, and its rope
  p.r(9, 13, 12, 12, OUT); p.r(7, 22, 16, 4, OUT); p.r(10, 13, 10, 3, GOLD.m); p.r(10, 15, 10, 8, GOLD.m); p.r(8, 23, 14, 2, GOLD.l);
  p.r(10, 13, 3, 10, GOLD.l); p.r(11, 13, 1, 10, GOLD.g); p.r(17, 13, 3, 10, GOLD.d); p.r(8, 23, 5, 1, GOLD.g); p.r(18, 24, 4, 1, GOLD.d); p.r(10, 20, 10, 1, "#5c7a5c"); p.p(15, 17, "#5c7a5c"); p.p(18, 21, "#7c9c78");
  p.r(14, 26, 2, 2, OUT); p.p(14, 26, IRON.h); for (let y = 28; y < 41; y++) p.p(15 + (y % 4 === 0 ? 1 : 0), y, y & 1 ? "#e0cca0" : "#8a7248"); p.r(14, 40, 3, 4, "#c0a878"); p.p(14, 40, "#e8d8b0");
  tufts(p, r, 4, 49, 22, 6);
}, 48);

/** A half cask of live eels, turning over one another in brown water. */
const eeltank: PropArt = (_v, _alt, M) => M(36, 26, (p, r) => {
  cast(p, 1, 23, 34);
  p.r(3, 8, 30, 16, OUT); p.r(1, 9, 34, 12, OUT);
  boards(p, r, 2, 12, 32, 10, 5, WOOD); p.r(26, 12, 8, 10, "rgba(0,0,0,0.26)"); for (const y of [13, 19]) { p.r(1, y, 34, 2, IRON.d); p.r(2, y, 30, 1, IRON.l); p.r(4, y, 7, 1, IRON.g); }
  p.r(4, 2, 28, 1, OUT); p.r(1, 3, 34, 9, OUT); p.r(4, 12, 28, 1, OUT); p.r(3, 3, 30, 8, WOOD.g); p.r(2, 4, 32, 6, WOOD.h); p.r(5, 4, 26, 7, "#1c3030"); p.r(4, 5, 28, 5, "#1c3030"); p.r(6, 5, 24, 1, "#33504e");
  for (const [x0, y0, s, c] of [[7, 6, 1, "#5e5a3a"], [15, 8, -1, "#4e4a30"], [20, 6, 1, "#6e6844"]] as const) for (let i = 0; i < 10; i++) { const y = y0 + Math.round(Math.sin(i * 0.8 + x0) * 1.4) * s; p.r(x0 + i, y, 1, 2, i === 9 ? "#9a925e" : c); p.p(x0 + i, y, shade(c, 1.5)); if (i % 3 === 0) p.p(x0 + i, y - 1, "#7ca09a"); }
  p.line(27, 9, 34, 0, OUT); p.line(28, 9, 35, 0, PALE.h); p.r(23, 7, 6, 4, OUT); for (let i = 0; i < 4; i++) p.p(24 + i, 8 + (i & 1), "#c0ae84");
}, 25);

export const MARSHEND_ART: Record<string, PropArt> = { bulrush, mooring, eelpot, smokehouse, reedshock, punt, netrack, willow, heron, fogbell, eeltank };

/** What a heron is doing: standing, mostly; now and then it leans over to look closer. (Its variant's bit 1 is which way it faces.) */
export function heronLook(v: number, x: number, y: number, t: number): number {
  const own = hash2(x, y, 191), turn = Math.floor(t / 7 + own * 40);
  return (v & 2) | (hash2(turn, Math.round(x), 192) < 0.28 ? 1 : 0);
}

/** An eel's track on open water: a dark back sliding under a broken gleam. */
export function eelRipple(scene: CanvasRenderingContext2D, left: number, top: number, time: number, seed: number) {
  const phase = time * 0.72 + seed, east = Math.round(left + 8 * Math.cos(phase)), south = Math.round(top + Math.sin(phase) * 3), direction = Math.sin(phase) < 0 ? 1 : -1;
  for (let segment = 0; segment < 14; segment++) {
    const offset = Math.round(Math.sin(phase * 11 - segment * 0.55) * (1 + segment / 9)), x = east - direction * segment;
    scene.fillStyle = segment < 3 ? "#0e2226" : "#152c30"; scene.fillRect(x, south + offset, 1, segment < 9 ? 2 : 1);
    if (segment % 4 === 1) { scene.fillStyle = "#4a6e70"; scene.fillRect(x, south + offset - 1, 1, 1); }
  }
  scene.fillStyle = "#7a9e9a"; scene.fillRect(east - 2, south + 3, 5, 1); scene.fillRect(east + direction * 2, south - 1, 2, 1);
}
