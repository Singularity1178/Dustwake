// A goblin camp (content/props.ts: GOBLIN_PROPS): everything in it was something else first. Hides and sacking over bent
// poles, other people's fence posts, bones. Procedural like every prop; albedo plus glow (p.g) for embers.
import type { Pen, Rng } from "../util";
import { BN, IR, WD } from "./palette";
import type { PropArt } from "./common";

const OUT = "#141016";
const HIDE = [
  { d: "#4a3426", m: "#6c4e36", l: "#8a6848", h: "#a5835c" },
  { d: "#48402c", m: "#67603e", l: "#857c52", h: "#a09468" },
  { d: "#4c3a34", m: "#6e544a", l: "#8a6e5e", h: "#a68874" },
];
const SACK = { d: "#6e5c3a", m: "#94805a", l: "#b29c70" };
const EARTH = { d: "#3a2a1c", m: "#5a432c", l: "#77593a", h: "#8e6e48" };
const EMBER = { low: "#8a2a10", mid: "#d8521a", hot: "#ffb050" };
/** Each tribe's rag (content/goblins.ts: TribeDef.banner): Mudear's clay yellow, Redthorn's red. */
const RAG = [{ d: "#7a5a1e", m: "#a87e2c", l: "#c89c44" }, { d: "#64201c", m: "#92302a", l: "#b54a3c" }];

const sh = (p: Pen, x: number, y: number, w: number, h = 3) => p.r(x, y, w, h, "rgba(0,0,0,0.32)");
const skull = (p: Pen, x: number, y: number) => { p.r(x - 1, y - 1, 7, 6, OUT); p.r(x, y - 1, 5, 4, BN.l); p.r(x + 1, y + 3, 3, 1, BN.m); p.r(x, y + 1, 2, 1, "#2a2020"); p.r(x + 3, y + 1, 2, 1, "#2a2020"); p.p(x + 2, y + 2, BN.d); };
const bone = (p: Pen, x: number, y: number, w: number) => { p.r(x, y, w, 1, BN.l); p.r(x, y + 1, w, 1, BN.d); p.p(x - 1, y, BN.m); p.p(x + w, y + 1, BN.m); };
/** A pole leaning from (x0, y0) down to (x1, y1). */
const pole = (p: Pen, x0: number, y0: number, x1: number, y1: number) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) { const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n); p.r(x, y, 2, 1, WD.m); p.p(x, y, WD.l); } };

/** A patched skin over a hump of poles, `w` across at the foot, its mouth at the front. */
function hovel(p: Pen, r: Rng, w: number, h: number, c: (typeof HIDE)[number], mouth: number) {
  const mid = w / 2;
  sh(p, 2, h - 4, w - 2, 4);
  for (let y = 5; y < h - 2; y++) {
    const k = (y - 5) / (h - 7), half = Math.round((0.2 + 0.8 * Math.sqrt(k)) * (mid - 2));
    p.r(mid - half - 1, y, half * 2 + 2, 1, OUT);
    p.r(mid - half, y, half * 2, 1, c.m);
    p.r(mid - half, y, Math.max(1, Math.round(half * 0.6)), 1, k < 0.35 ? c.h : c.l);
    p.r(mid + Math.round(half * 0.55), y, Math.max(1, half - Math.round(half * 0.55)), 1, c.d);
  }
  // patches sewn on, crooked, and the stitching
  for (let i = 0; i < 4; i++) {
    const x = Math.round(mid - w * 0.3 + r() * w * 0.5), y = Math.round(h * 0.35 + r() * h * 0.35), pw = 4 + Math.round(r() * 3), o = i % 2 ? SACK : HIDE[i % 3];
    p.r(x, y, pw, 4, o.m); p.r(x, y, pw, 1, o.l); p.p(x - 1, y + 1, "#241a12"); p.p(x + pw, y + 2, "#241a12"); p.p(x + 1, y + 4, "#241a12");
  }
  // the mouth
  p.r(mid - mouth, h - 12, mouth * 2, 9, "#17100c"); p.r(mid - mouth + 1, h - 14, mouth * 2 - 2, 2, "#17100c");
  p.r(mid - mouth - 1, h - 13, 1, 10, c.h); p.r(mid + mouth, h - 13, 1, 10, c.d);
  p.r(mid - mouth, h - 4, mouth * 2, 1, "#2c2018");
  // the poles, tied where they cross
  for (const dx of [-4, 0, 4]) pole(p, mid + dx, 0, Math.round(mid - dx * 0.5), 6);
  p.r(mid - 1, 5, 4, 2, SACK.d);
}
/** The same come down: broken poles and a heap of skins. */
function wreck(p: Pen, w: number, h: number, c: (typeof HIDE)[number]) {
  sh(p, 3, h - 4, w - 5, 4);
  for (let i = 0; i < 3; i++) p.r(5 + i * 2, h - 8 + i * 2, w - 10 - i * 3, 3, [c.d, c.m, c.l][i]);
  pole(p, 4, h - 9, w - 8, h - 3); pole(p, w - 6, h - 11, 9, h - 4);
  p.r(Math.round(w * 0.4), h - 6, 6, 3, SACK.m); p.r(Math.round(w * 0.4), h - 6, 6, 1, SACK.l);
}

export const GOBLIN_PROP_ART: Record<string, PropArt> = {
  // a wide fire in a scraped pit, something with ribs on the spit; the flame is the host's (drawFlame, fire.dy)
  goblin_fire: (_v, lit, M) => M(34, 26, (p: Pen, r: Rng) => {
    sh(p, 4, 21, 26, 4);
    p.r(6, 16, 22, 7, EARTH.d); p.r(8, 15, 18, 1, EARTH.d); p.r(8, 17, 18, 5, "#201612");
    if (lit) { p.g(9, 18, 16, 4, EMBER.low); p.g(11, 18, 11, 3, EMBER.mid); p.g(14, 18, 5, 2, EMBER.hot); }
    else { p.r(9, 18, 16, 3, "#3a3430"); p.r(13, 19, 4, 1, "#5a524a"); }
    p.r(7, 17, 9, 2, WD.m); p.r(7, 17, 9, 1, WD.l); p.r(17, 20, 9, 2, WD.m); p.r(17, 20, 9, 1, WD.l);
    for (const [x, y] of [[4, 17], [7, 22], [13, 24], [20, 24], [26, 21], [28, 17]]) { p.r(x - 1, y - 1, 4, 3, OUT); p.r(x, y - 1, 2, 2, r() < 0.5 ? "#6e685e" : "#8e877b"); }
    // two forked posts and the spit across them
    for (const x of [3, 29]) { p.r(x, 4, 2, 17, WD.m); p.r(x, 4, 1, 17, WD.l); p.p(x - 1, 3, WD.l); p.p(x + 2, 3, WD.m); }
    p.r(1, 6, 32, 1, WD.h); p.r(1, 7, 32, 1, WD.d);
    p.r(10, 4, 14, 6, OUT); p.r(11, 5, 12, 4, "#8a4a2c"); p.r(11, 5, 12, 1, "#b06a3e"); p.r(11, 8, 12, 1, "#5e2e1c");
    for (let x = 12; x < 22; x += 3) p.r(x, 5, 1, 4, BN.m);
  }, 23),
  goblin_tent: (v, down, M) => M(38, 31, (p: Pen, r: Rng) => (down ? wreck(p, 38, 31, HIDE[v % 3]) : hovel(p, r, 38, 31, HIDE[v % 3], 5)), 30),
  // the boss's: half as big again, a beast's skull over the door and the tribe's rag on it
  goblin_hall: (v, down, M) => M(58, 46, (p: Pen, r: Rng) => {
    const rag = RAG[v % RAG.length];
    if (down) { wreck(p, 58, 46, HIDE[0]); p.r(24, 36, 9, 5, rag.m); p.r(24, 36, 9, 1, rag.l); return; }
    hovel(p, r, 58, 46, HIDE[0], 7);
    for (const m of [-1, 1]) for (let j = 0; j < 9; j++) p.r(29 + m * (11 + (j >> 2)) - 1, 30 + j, 4, 1, j > 6 && j % 2 ? rag.d : j < 2 ? rag.l : rag.m);
    // the skull: horned, too long in the jaw for anything you would like to meet
    p.r(23, 23, 13, 10, OUT); p.r(24, 24, 11, 6, BN.l); p.r(26, 30, 7, 2, BN.m); p.r(25, 26, 3, 2, "#2a2020"); p.r(31, 26, 3, 2, "#2a2020"); p.r(28, 28, 3, 1, BN.d);
    p.r(19, 22, 5, 2, BN.m); p.r(18, 19, 2, 4, BN.m); p.r(35, 22, 5, 2, BN.d); p.r(39, 19, 2, 4, BN.d);
  }, 45),
  // a hole dug into a bank it threw up itself, roofed with branches
  goblin_burrow: (_v, _alt, M) => M(36, 22, (p: Pen, r: Rng) => {
    sh(p, 2, 18, 32, 4);
    for (let y = 3; y < 20; y++) { const k = (y - 3) / 17, half = Math.round(16 * Math.sqrt(0.15 + 0.85 * k)); p.r(18 - half - 1, y, half * 2 + 2, 1, OUT); p.r(18 - half, y, half * 2, 1, k < 0.3 ? EARTH.h : k < 0.65 ? EARTH.l : EARTH.m); p.r(18 + (half >> 1), y, half - (half >> 1), 1, EARTH.d); }
    for (let i = 0; i < 16; i++) p.p(5 + Math.round(r() * 26), 6 + Math.round(r() * 11), r() < 0.5 ? EARTH.d : "#6f7a3c");
    p.r(11, 11, 14, 9, OUT); p.r(12, 12, 12, 8, "#120c0a"); p.r(12, 18, 12, 2, "#2a1e16");
    for (let i = 0; i < 5; i++) pole(p, 8 + i * 4, 7 + (i % 2), 11 + i * 4, 12);
    p.r(9, 9, 5, 2, "#5c6a34"); p.r(20, 8, 6, 2, "#6b7a3c");
  }, 20),
  // a heap of bracken and rags with a hollow worn in it
  goblin_nest: (v, _alt, M) => M(16, 21, (p: Pen, r: Rng) => {
    const wool = ["#6a4a3a", "#5a5634", "#5a4650", "#6e5a3c"][v % 4];
    p.r(1, 2, 14, 18, "rgba(0,0,0,0.25)");
    p.r(1, 1, 14, 18, "#5c5230"); p.r(2, 1, 12, 17, "#7a6c3e");
    for (let i = 0; i < 26; i++) p.r(1 + Math.round(r() * 11), 1 + Math.round(r() * 17), 3, 1, r() < 0.5 ? "#94864e" : "#5c5230");
    p.r(3, 2, 10, 4, SACK.m); p.r(3, 2, 10, 1, SACK.l); p.r(3, 8, 10, 9, wool); p.r(3, 8, 10, 1, "rgba(255,255,255,0.14)"); p.r(5, 12, 4, 3, SACK.d);
  }, 20),
  // everything they have carried off that they could not eat: a chest, a wheel, sacks, a chair, somebody's kettle
  goblin_hoard: (_v, _alt, M) => M(44, 30, (p: Pen) => {
    sh(p, 2, 25, 40, 5);
    p.r(2, 14, 40, 13, OUT); p.r(3, 15, 38, 11, "#4a3a28");
    p.r(4, 12, 15, 13, OUT); p.r(5, 13, 13, 11, WD.m); p.r(5, 13, 13, 4, WD.l); p.r(5, 17, 13, 1, WD.d); p.r(10, 16, 3, 3, "#c8a040");
    p.r(23, 9, 9, 9, OUT); p.r(24, 10, 7, 7, SACK.m); p.r(24, 10, 4, 3, SACK.l); p.r(26, 8, 3, 2, SACK.d);
    p.r(30, 15, 11, 10, OUT); p.r(31, 16, 9, 8, SACK.d); p.r(31, 16, 6, 4, SACK.m); p.r(34, 14, 3, 2, SACK.d);
    // the wheel, leaning at the back
    for (let a = 0; a < 24; a++) { const t = (a / 24) * Math.PI * 2, x = 20 + Math.cos(t) * 8, y = 9 + Math.sin(t) * 8; p.r(Math.round(x), Math.round(y), 2, 2, a % 3 ? WD.l : WD.d); }
    p.r(20, 2, 1, 15, WD.m); p.r(13, 9, 15, 1, WD.m); p.r(19, 8, 3, 3, WD.h);
    p.r(20, 19, 9, 7, OUT); p.r(21, 20, 7, 5, IR.m); p.r(21, 20, 7, 1, IR.h); p.r(22, 18, 5, 1, IR.l);
    p.p(8, 26, "#e0c060"); p.p(33, 26, "#e0c060"); p.r(16, 26, 2, 1, "#e0c060");
  }, 27),
  // somebody's fence, in no particular order. Tufts of wool, and nothing left inside
  goblin_pen: (_v, _alt, M) => M(52, 32, (p: Pen, r: Rng) => {
    sh(p, 2, 28, 48, 3);
    p.r(5, 12, 42, 16, "rgba(58,42,28,0.55)");
    const rail = (y: number) => { p.r(1, y, 50, 2, WD.m); p.r(1, y, 50, 1, WD.l); };
    rail(8); for (let x = 3; x < 50; x += 9) { const h = 9 + Math.round(r() * 3); p.r(x, 14 - h, 3, h + 1, OUT); p.r(x, 14 - h, 2, h, WD.h); }
    for (let i = 0; i < 9; i++) { const x = 8 + Math.round(r() * 36), y = 14 + Math.round(r() * 9); p.r(x, y, 3, 2, "#d8d2c0"); p.p(x + 1, y - 1, "#f0ecdc"); }
    bone(p, 24, 20, 6); skull(p, 34, 17);
    rail(23); rail(26); for (let x = 2; x < 50; x += 8) { const h = 11 + Math.round(r() * 4); p.r(x - 1, 30 - h, 5, h + 1, OUT); p.r(x, 30 - h, 3, h, WD.l); p.r(x + 2, 30 - h, 1, h, WD.d); }
    p.r(1, 6, 2, 23, WD.m); p.r(49, 6, 2, 23, WD.d);
  }, 31),
  // strips of meat and a skin, drying
  goblin_racks: (_v, _alt, M) => M(28, 23, (p: Pen) => {
    sh(p, 2, 20, 24, 3);
    for (const [a, b] of [[2, 6], [24, 20]]) { pole(p, a, 1, a, 21); pole(p, b, 2, a + (a < 10 ? 3 : -3), 21); }
    p.r(0, 3, 28, 2, WD.m); p.r(0, 3, 28, 1, WD.h);
    for (let i = 0; i < 5; i++) { const x = 6 + i * 3, h = 6 + ((i * 5) % 4); p.r(x - 1, 5, 4, h + 1, OUT); p.r(x, 5, 2, h, i % 2 ? "#8a3c2c" : "#a85440"); p.r(x, 5, 1, h, "#c4705a"); }
  }, 22),
  // a platform of stolen planks on three legs, with a rag of shade over it
  goblin_perch: (v, _alt, M) => M(30, 50, (p: Pen) => {
    sh(p, 3, 45, 24, 4);
    pole(p, 7, 20, 3, 47); pole(p, 21, 20, 25, 47); pole(p, 14, 20, 14, 46);
    for (const y of [28, 35, 41]) { p.r(8, y, 14, 2, WD.m); p.r(8, y, 14, 1, WD.l); }
    p.r(2, 17, 26, 5, OUT); p.r(3, 18, 24, 3, WD.l); p.r(3, 18, 24, 1, WD.h); for (const x of [8, 14, 20]) p.r(x, 18, 1, 3, WD.d);
    p.r(4, 5, 2, 13, WD.m); p.r(24, 5, 2, 13, WD.m); p.r(4, 11, 22, 1, WD.d);
    const c = HIDE[v % 3]; p.r(2, 2, 26, 5, OUT); p.r(3, 3, 24, 3, c.m); p.r(3, 3, 24, 1, c.h); p.r(8, 6, 4, 2, c.d); p.r(18, 6, 6, 3, c.m);
  }, 48),
  // sharpened stakes, leaning the way the trouble comes from
  goblin_stakes: (_v, _alt, M) => M(34, 24, (p: Pen, r: Rng) => {
    sh(p, 2, 20, 30, 4);
    p.r(3, 18, 28, 4, EARTH.d); p.r(4, 18, 25, 2, EARTH.l);
    for (let i = 0; i < 7; i++) { const x = 4 + i * 4, lean = (i % 2 ? 2 : -2) + Math.round(r() * 2 - 1), top = 3 + Math.round(r() * 4); for (let y = top; y < 20; y++) { const X = Math.round(x + lean * (1 - (y - top) / (20 - top))); p.r(X - 1, y, 4, 1, OUT); p.r(X, y, 2, 1, y < top + 4 ? "#c8ae84" : WD.l); if (y >= top + 4) p.p(X + 1, y, WD.d); } }
    p.r(3, 14, 28, 1, SACK.d); p.r(3, 15, 28, 1, "#4a3c24");
  }, 22),
  // bones and bits of tin on a string between two sticks
  goblin_rattle: (v, _alt, M) => M(32, 15, (p: Pen) => {
    for (const x of [1, 29]) { p.r(x, 2, 2, 12, WD.m); p.r(x, 2, 1, 12, WD.h); }
    for (let x = 3; x < 29; x++) p.p(x, 4 + Math.round(3 * Math.sin(((x - 3) / 26) * Math.PI)), SACK.l);
    for (let i = 0; i < 5; i++) { const x = 6 + i * 5, y = 5 + Math.round(3 * Math.sin(((x - 3) / 26) * Math.PI)); if ((i + v) % 2) { p.r(x, y, 2, 3, IR.l); p.p(x, y, IR.h); } else { p.r(x, y, 1, 4, BN.l); p.p(x + 1, y + 3, BN.m); } }
  }, 14),
  // the tribe's own mark: a post, skulls up it, the rag at the top
  goblin_totem: (v, _alt, M) => M(26, 50, (p: Pen) => {
    const rag = RAG[v % RAG.length];
    sh(p, 6, 46, 14, 3);
    p.r(11, 2, 4, 46, OUT); p.r(12, 3, 2, 44, WD.l); p.r(13, 3, 1, 44, WD.d); p.r(3, 9, 20, 2, WD.m); p.r(3, 9, 20, 1, WD.h);
    for (let j = 0; j < 17; j++) { const w = 13 - (j > 11 ? (j - 11) * 2 : 0); if (w > 0) { p.r(5, 11 + j, w + 2, 1, OUT); p.r(6, 11 + j, w, 1, j < 3 ? rag.l : j % 5 === 4 ? rag.d : rag.m); } }
    // the mark on it: an ear, or a thorn
    if (v % 2) { p.r(11, 14, 2, 9, "#f0e2c0"); p.r(8, 17, 3, 1, "#f0e2c0"); p.r(13, 19, 3, 1, "#f0e2c0"); p.p(8, 16, "#f0e2c0"); p.p(15, 18, "#f0e2c0"); }
    else { p.r(8, 17, 8, 4, "#4a3418"); p.r(14, 14, 3, 4, "#4a3418"); p.r(10, 21, 4, 2, "#4a3418"); }
    skull(p, 10, 30); skull(p, 10, 38); p.r(9, 45, 8, 3, "#6e685e"); p.r(10, 45, 5, 1, "#8e877b");
  }, 47),
  // keep out, for anybody who cannot read
  goblin_marker: (v, _alt, M) => M(14, 27, (p: Pen) => {
    sh(p, 3, 24, 8, 2);
    p.r(6, 7, 2, 18, WD.m); p.r(6, 7, 1, 18, WD.h); p.r(2, 13, 10, 1, WD.l);
    skull(p, 4, 3); p.r(3, 14, 1, 4, BN.m); p.r(10, 14, 1, 5, BN.l); if (v % 2) { p.r(1, 1, 3, 1, BN.m); p.r(10, 1, 3, 1, BN.m); } else p.r(7, 15, 3, 4, SACK.m);
  }, 25),
  goblin_bones: (v, _alt, M) => M(18, 9, (p: Pen) => { p.r(1, 5, 15, 3, "rgba(0,0,0,0.18)"); bone(p, 2, 5, 7); if (v !== 1) skull(p, 11, 3); if (v !== 0) { p.r(8, 2, 1, 5, BN.m); p.r(10, 1, 1, 5, BN.l); p.r(6, 3, 1, 4, BN.d); } }, 8),
  goblin_snare: (_v, _alt, M) => M(16, 14, (p: Pen) => { pole(p, 2, 1, 4, 12); p.r(4, 2, 7, 1, SACK.d); p.r(10, 3, 1, 5, SACK.d); for (const [x, y] of [[8, 9], [9, 8], [12, 8], [13, 9], [13, 11], [11, 12], [9, 12], [8, 11]]) p.p(x, y, SACK.l); }, 13),
};
