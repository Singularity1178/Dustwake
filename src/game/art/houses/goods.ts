// What hangs on, leans against and grows up a house: enough to tell from the street what is done inside it. Painted flat
// on the front, clear of the doors, the windows and the places the builder hangs signs and lamps. Presentation only.
import type { Building } from "../../content/town";
import { hash2, hex, shade, type Rng } from "../../util";
import type { Raster } from "../raster";
import { ivy, noise, OUT } from "./kit";
import { blank } from "./walls";

interface Front { p: Raster; r: Rng; b: Building; W: number; y0: number; H: number; /** The first row under the eave (or the storey rail) where a thing can hang. */ hang: number }

const PEG = "#c8b088";
/** A pole on pegs for things to hang from. */
function pole({ p }: Front, x: number, y: number, w: number) { p.r(x, y - 1, w, 3, OUT); p.r(x, y - 1, w, 1, "#b08a5a"); p.r(x, y, w, 1, "#7a5634"); }
function bunch({ p }: Front, x: number, y: number, a: string, tip = shade(a, 1.4)) {
  p.r(x - 1, y + 1, 5, 5, OUT); p.p(x + 1, y, PEG); p.p(x + 1, y + 1, PEG);
  p.r(x, y + 2, 3, 3, a); p.p(x, y + 2, tip); p.p(x + 1, y + 3, tip); p.p(x, y + 4, tip); p.p(x + 2, y + 4, shade(a, 0.6)); p.p(x + 1, y + 6, OUT); p.p(x + 1, y + 5, shade(a, 0.8));
}
function onions({ p }: Front, x: number, y: number) {
  p.r(x + 1, y, 1, 8, "#8a7248");
  for (let k = 0; k < 3; k++) { p.r(x - 1 + (k & 1), y + 1 + k * 3, 4, 3, OUT); p.r(x + (k & 1), y + 1 + k * 3, 2, 2, "#c88a3a"); p.p(x + (k & 1), y + 1 + k * 3, "#f0c878"); }
}
function hank({ p }: Front, x: number, y: number, c: string) {
  p.r(x - 1, y, 5, 8, OUT); p.p(x + 1, y - 1, PEG);
  for (let j = 0; j < 7; j++) { const t = j % 3; p.p(x, y + j, shade(c, t === 0 ? 1.5 : 1.2)); p.p(x + 1, y + j, shade(c, t === 1 ? 1.4 : 1)); p.p(x + 2, y + j, shade(c, t === 2 ? 0.95 : 0.66)); }
  p.r(x, y, 3, 1, shade(c, 1.5)); p.p(x, y + 7, OUT); p.p(x + 2, y + 7, OUT);
}
function tapers({ p }: Front, x: number, y: number, c = "#e8d8a4") { for (const i of [0, 2]) { p.r(x + i, y, 2, 7, OUT); p.r(x + i, y + 1, 1, 5, c); p.p(x + i, y + 5, shade(c, 0.72)); p.p(x + i, y, PEG); } }
function eel({ p }: Front, x: number, y: number, n = 9) {
  for (let j = 0; j < n; j++) { const s = Math.round(Math.sin(j * 0.8 + x) * 0.9); p.r(x + s - 1, y + j, 4, 1, OUT); p.p(x + s, y + j, j < 2 ? "#c89a5a" : "#8e6038"); p.p(x + s + 1, y + j, "#54361f"); }
}
function fleece({ p }: Front, x: number, y: number, w: number, h: number, c = "#d8d0bc") {
  for (let i = 0; i < w; i++) {
    const n = h - Math.round(hash2(i >> 1, x, 121) * 2.4) - (i === 0 || i === w - 1 ? 2 : 0);
    for (let j = 0; j <= n; j++) p.p(x + i, y + j, j === n ? OUT : shade(c, (1.12 - j / h * 0.34) * (0.86 + hash2(i >> 1, (j + (i >> 1)) >> 1, 122) * 0.26) * (i > w - 3 ? 0.82 : 1)));
  }
  p.p(x - 1, y + 1, OUT); p.p(x + w, y + 1, OUT);
}
function net({ p }: Front, x: number, y: number, w: number, h: number) {
  for (let i = 0; i < w; i++) {
    const n = h - Math.round(((i - w / 2) / (w / 2)) ** 2 * h * 0.35);
    for (let j = 0; j < n; j++) if ((i + j) % 4 === 0 || (i - j + 400) % 4 === 0) p.p(x + i, y + j, j < 2 ? "#c0ae84" : "#94845e");
    if (n > 1) p.p(x + i, y + n, "#5a4c34");
  }
  for (let i = 1; i < w; i += 5) { p.r(x + i, y - 1, 3, 3, OUT); p.r(x + i, y - 1, 2, 2, "#c4884a"); p.p(x + i, y - 1, "#e8b478"); }
}
function hoop({ p }: Front, x: number, y: number, d: number, c = "#9a7044") {
  for (let a = 0; a < 40; a++) { const t = (a / 40) * 6.283, i = Math.round(x + d / 2 + Math.cos(t) * d / 2), j = Math.round(y + d / 2 + Math.sin(t) * d / 2); p.p(i, j + 1, OUT); p.p(i, j, a > 18 && a < 34 ? shade(c, 1.4) : c); }
}
function shoe({ p }: Front, x: number, y: number) { p.r(x, y, 4, 4, OUT); p.r(x, y, 1, 3, "#c4ced8"); p.r(x + 3, y, 1, 3, "#717a85"); p.r(x + 1, y + 2, 2, 1, "#9aa4ae"); p.r(x + 1, y, 2, 2, OUT); }
/** Something long stood against the wall: a shaft from the ground to `h`, and what is on the end of it. */
function lean({ p, H }: Front, x: number, h: number, dir: number, head: "rake" | "shovel" | "crook" | "oar" | "broom" | "scythe" | "spear") {
  for (let j = 0; j < h; j++) { const i = x + Math.round((dir * j) / 7); p.p(i + 1, H - 3 - j, "#5b3d24"); p.p(i, H - 3 - j, j % 6 === 5 ? "#7a5634" : "#b08a5a"); p.tone(i + 2, H - 3 - j, 1, 1, 0.72); }
  const tx = x + Math.round((dir * h) / 7), ty = H - 3 - h;
  if (head === "rake") { p.r(tx - 3, ty, 7, 2, OUT); p.r(tx - 3, ty, 7, 1, "#93704a"); for (let i = -3; i < 4; i += 2) p.p(tx + i, ty + 2, "#7a5634"); }
  if (head === "shovel") { p.r(tx - 2, ty - 4, 5, 6, OUT); p.r(tx - 1, ty - 3, 3, 4, "#717a85"); p.r(tx - 1, ty - 3, 1, 4, "#b4bec8"); }
  if (head === "crook") { p.r(tx, ty - 3, 1, 3, "#c0a070"); p.r(tx + 1, ty - 4, 2, 1, "#d8c8a0"); p.r(tx + 3, ty - 3, 1, 2, "#a08050"); }
  if (head === "oar") { p.r(tx - 1, ty - 6, 4, 8, OUT); p.r(tx, ty - 5, 2, 6, "#a08050"); p.r(tx, ty - 5, 1, 6, "#d0b078"); p.r(tx, ty - 5, 2, 2, "#4a7f86"); }
  if (head === "broom") { p.r(x - 2, H - 8, 6, 6, OUT); p.r(x - 1, H - 7, 4, 5, "#9a843e"); p.p(x - 1, H - 7, "#d8c46c"); p.p(x + 1, H - 6, "#d8c46c"); p.r(x - 1, H - 7, 4, 1, "#6a4a28"); }
  if (head === "scythe") { p.line(tx, ty, tx + 7, ty + 3, OUT); p.line(tx, ty - 1, tx + 7, ty + 2, "#c4ced8"); }
  if (head === "spear") { p.r(tx - 1, ty - 4, 3, 5, OUT); p.r(tx, ty - 4, 1, 4, "#dfe7ee"); }
}
function sack({ p, H }: Front, x: number, c: string, tall = 9) {
  const y = H - 2 - tall;
  p.r(x, y + 2, 9, tall - 1, OUT); p.r(x + 2, y, 5, 3, OUT); p.r(x + 1, y + 3, 7, tall - 4, c); p.r(x + 3, y + 1, 3, 1, shade(c, 1.3)); p.r(x + 2, y + 2, 5, 1, "#c8b088");
  p.r(x + 1, y + 3, 1, tall - 4, shade(c, 1.4)); p.r(x + 6, y + 3, 2, tall - 4, shade(c, 0.66)); p.r(x + 3, y + 4, 1, tall - 6, shade(c, 0.8)); p.r(x, H - 1, 10, 1, "rgba(0,0,0,0.35)");
}
/** Bundled reeds, withies or kindling stood on end. */
function sheaf({ p, H, r }: Front, x: number, w: number, h: number, c: string) {
  p.r(x - 1, H - 2 - h, w + 2, h + 1, OUT);
  for (let i = 0; i < w; i++) { const t = Math.floor(r() * 4), k = 0.76 + r() * 0.6; p.r(x + i, H - 3 - h + t, 1, h + 1 - t, shade(c, k * (i > w * 0.65 ? 0.72 : 1))); p.p(x + i, H - 3 - h + t, shade(c, 1.5)); }
  for (const j of [0.32, 0.7]) { p.r(x, H - 3 - Math.round(h * j), w, 1, "#4e3a20"); p.p(x, H - 3 - Math.round(h * j), "#a07c44"); }
}
function shield({ p }: Front, x: number, y: number, c: string, d: string) {
  p.r(x, y, 9, 7, OUT); p.r(x + 1, y + 7, 7, 2, OUT); p.r(x + 3, y + 9, 3, 1, OUT);
  p.r(x + 1, y + 1, 7, 6, c); p.r(x + 2, y + 7, 5, 1, c); p.p(x + 4, y + 8, shade(c, 0.7)); p.r(x + 1, y + 1, 7, 1, shade(c, 1.6)); p.r(x + 1, y + 2, 1, 5, shade(c, 1.3)); p.r(x + 6, y + 2, 2, 5, shade(c, 0.7));
  p.r(x + 4, y + 2, 1, 6, d); p.r(x + 2, y + 4, 5, 1, d); p.p(x + 4, y + 4, "#fff0c0");
}
/** The Aligarch colours: crimson, a gold sun-wheel, swallow-tailed. */
function banner({ p }: Front, x: number, y: number, h: number) {
  p.r(x - 2, y - 2, 13, 3, OUT); p.r(x - 1, y - 1, 11, 1, "#e0c060"); p.p(x - 1, y - 1, "#fff0c0");
  for (let i = 0; i < 9; i++) for (let j = 1; j <= h - (4 - Math.abs(i - 4)) + 4; j++) {
    const last = j === h + Math.abs(i - 4), edge = i === 0 || i === 8;
    p.p(x + i, y + j, last || edge ? (last ? OUT : "#b08a34") : shade("#8e2430", [1, 1.18, 1.3, 1.1, 0.9, 0.98, 1.08, 0.78, 1][i] * (1.12 - j / h * 0.3)));
  }
  const cy = y + 5; for (const [i, j] of [[4, -2], [4, 2], [2, 0], [6, 0], [3, -1], [5, -1], [3, 1], [5, 1]]) p.p(x + i, cy + j, "#e0c060"); p.p(x + 4, cy, "#fff0c0");
  p.tone(x + 9, y + 1, 2, h, 0.7);
}
function awning({ p }: Front, x: number, y: number, w: number, a: string, b2: string) {
  p.r(x - 1, y - 1, w + 2, 6, OUT);
  for (let i = 0; i < w; i++) {
    const c = ((i / 3) | 0) & 1 ? b2 : a, k = i % 3, drop = k === 1 ? 1 : 0;
    p.p(x + i, y, shade(c, 1.35)); p.p(x + i, y + 1, shade(c, 1.12)); p.p(x + i, y + 2, c); p.p(x + i, y + 3, shade(c, 0.82)); p.p(x + i, y + 4, shade(c, k === 1 ? 0.7 : 0.5)); p.p(x + i, y + 4 + drop, drop ? shade(c, 0.7) : OUT); p.p(x + i, y + 5 + drop, OUT);
    p.tone(x + i, y + 6 + drop, 1, 1, 0.55); p.tone(x + i, y + 7 + drop, 1, 1, 0.76);
  }
}
/** The let-down shelf under a shop window, with a few of the day's goods on it. */
function board({ p, r, y0 }: Front, cx: number, wares: "bread" | "jars" | "cloth" | "honey" | "meat") {
  const y = y0 + 26; // (the tallest jar stops under the panes: they light at night)
  for (let i = 0; i < 4; i++) {
    const x = cx - 7 + i * 4;
    if (wares === "bread") { p.r(x - 1, y - 3, 5, 4, OUT); p.r(x, y - 2, 3, 2, "#c08a4a"); p.r(x, y - 2, 2, 1, "#ecc488"); p.p(x + 1, y - 1, "#8a5a2a"); }
    if (wares === "jars") { const c = ["#4a7a8a", "#a86a3a", "#6a8a4a", "#8a5a8a"][i]; p.r(x - 1, y - 4, 4, 5, OUT); p.r(x, y - 3, 2, 3, c); p.p(x, y - 3, shade(c, 1.6)); p.r(x, y - 4, 2, 1, "#d8c8a0"); }
    if (wares === "honey") { p.r(x - 1, y - 4, 4, 5, OUT); p.r(x, y - 3, 2, 3, "#d8902a"); p.p(x, y - 3, "#ffd870"); p.r(x, y - 4, 2, 1, "#e8dcb8"); }
    if (wares === "cloth") { const c = ["#6a3a8a", "#2e6a8a", "#a83a34", "#c8a040"][i]; p.r(x - 1, y - 3 - (i & 1), 5, 4 + (i & 1), OUT); p.r(x, y - 2 - (i & 1), 3, 2 + (i & 1), c); p.r(x, y - 2 - (i & 1), 3, 1, shade(c, 1.5)); }
    if (wares === "meat") { p.r(x - 1, y - 3, 5, 4, OUT); p.r(x, y - 2, 3, 2, "#a44a3a"); p.p(x, y - 2, "#e09a80"); p.p(x + 2, y - 2, "#e8dcc0"); }
  }
  p.r(cx - 9, y, 18, 4, OUT); p.r(cx - 8, y + 1, 16, 1, "#b08a5a"); p.r(cx - 8, y + 2, 16, 1, "#6a4a2c");
  for (const x of [cx - 7, cx + 5]) { p.p(x, y + 4, "#7a5634"); p.p(x + 1, y + 4, OUT); p.p(x, y + 5, OUT); }
  if (r() < 2) p.tone(cx - 8, y + 4, 16, 1, 0.66);
}
/** Split billets stacked in a bay, sawn ends out. */
function billets({ p }: Front, x: number, y: number, w: number, h: number) {
  p.r(x, y, w, h, "#15100e");
  for (let j = 0, row = 0; j + 4 <= h; j += 4, row++) for (let i = row & 1 ? 2 : 0; i + 4 <= w; i += 4) {
    const k = hash2(x + i, y + j, 131), c = k < 0.33 ? "#c09a62" : k < 0.66 ? "#a8824e" : "#94703f";
    if (k > 0.95) continue;
    const yy = y + h - 4 - j;
    p.r(x + i, yy, 4, 4, "#2a1c12"); p.r(x + i, yy, 3, 3, c); p.p(x + i, yy, shade(c, 1.35)); p.p(x + i + 1, yy + 1, shade(c, 0.62)); p.p(x + i + 2, yy + 2, shade(c, 0.74));
  }
}
/** A niche in the wall with a straw hive in it. */
function beeBole({ p }: Front, x: number, foot: number) {
  p.r(x + 2, foot - 12, 7, 1, OUT); p.r(x + 1, foot - 11, 9, 1, OUT); p.r(x, foot - 10, 11, 10, OUT);
  p.r(x + 2, foot - 11, 7, 1, "#b8b09c"); p.r(x + 1, foot - 10, 1, 9, "#a8a08c"); p.r(x + 9, foot - 10, 1, 9, "#6e685c");
  p.r(x + 2, foot - 10, 7, 9, "#12100e");
  for (let j = 0; j < 6; j++) { const w = [3, 5, 5, 7, 7, 7][j], c = j & 1 ? "#a8843c" : "#d0ac58"; p.r(x + 2 + ((7 - w) >> 1), foot - 7 + j, w, 1, c); p.p(x + 2 + ((7 - w) >> 1), foot - 7 + j, "#ecd084"); p.p(x + 1 + ((7 + w) >> 1), foot - 7 + j, "#6e5224"); }
  p.r(x + 5, foot - 3, 2, 2, "#1a1208"); p.r(x, foot - 1, 11, 2, "#a8a08c"); p.r(x, foot - 1, 11, 1, "#ccc4b0");
}
function antlers({ p }: Front, cx: number, y: number) {
  const c = "#e0d6bc", d = "#a89a7c";
  p.r(cx - 1, y + 3, 3, 4, OUT); p.r(cx - 1, y + 3, 2, 3, "#7a5634");
  for (const s of [-1, 1]) { for (const [i, j] of [[2, 3], [3, 2], [4, 1], [5, 0], [5, -1], [3, 0], [6, 1]]) { p.p(cx + s * i, y + j + 1, OUT); p.p(cx + s * i, y + j, s < 0 ? c : d); } }
}
/** A loft door with the hay pushing out of it, under a beam and its pulley. */
function loft({ p, r }: Front, cx: number, y: number) {
  p.r(cx - 6, y - 1, 13, 10, OUT); p.r(cx - 5, y, 11, 8, "#6f4e30"); p.r(cx - 5, y, 11, 1, "#a07c50"); p.r(cx - 4, y + 1, 9, 7, "#120e0c");
  for (let i = 0; i < 9; i++) { const h = 2 + ((r() * 3) | 0); p.r(cx - 4 + i, y + 8 - h, 1, h, ["#b89e4c", "#d4bc68", "#9a823a"][(r() * 3) | 0]); if (r() < 0.5) p.r(cx - 4 + i, y + 8, 1, 1 + ((r() * 3) | 0), "#c8ae58"); }
  p.r(cx - 1, y - 6, 3, 6, OUT); p.r(cx - 1, y - 5, 2, 4, "#8c6640"); p.p(cx - 1, y - 5, "#c09a68"); p.r(cx, y - 1, 1, 5, PEG); p.r(cx - 1, y + 3, 2, 2, "#9aa4ae");
}
/** Board pegged under the gable with a device on it. */
function plate({ p }: Front, cx: number, y: number, device: "comb" | "ram" | "bell") {
  if (device === "comb") {
    for (const [i, j] of [[0, 0], [-5, 3], [5, 3], [0, 6]]) { const x = cx + i - 2, yy = y + j; p.r(x - 1, yy + 1, 6, 3, OUT); p.r(x, yy, 4, 5, OUT); p.r(x, yy + 1, 4, 3, "#c8842a"); p.r(x + 1, yy + 1, 2, 3, "#e8b048"); p.p(x + 1, yy + 1, "#ffe090"); }
  } else if (device === "ram") {
    p.r(cx - 7, y, 14, 12, OUT); p.r(cx - 6, y + 1, 12, 10, "#a8a08c"); p.r(cx - 6, y + 1, 12, 1, "#d0c8b4"); p.r(cx + 4, y + 2, 2, 9, "#7c7666");
    p.r(cx - 2, y + 3, 4, 7, "#e8e0cc"); p.r(cx + 1, y + 3, 1, 7, "#b8b09c"); p.p(cx - 1, y + 6, OUT); p.p(cx + 1, y + 6, OUT); p.r(cx - 1, y + 9, 2, 1, "#6a6050");
    for (const s of [-1, 1]) { const x = s < 0 ? cx - 5 : cx + 2; p.r(x, y + 3, 3, 4, "#6a5a40"); p.p(x + 1, y + 4, "#a8a08c"); p.p(x + (s < 0 ? 0 : 2), y + 3, "#8a7858"); p.p(x + 1, y + 7, "#6a5a40"); }
  } else {
    p.r(cx - 6, y - 1, 12, 13, OUT); p.r(cx - 5, y, 10, 11, "#15100e"); p.r(cx - 5, y, 10, 2, "#6f4e30"); p.r(cx - 5, y, 10, 1, "#a07c50");
    p.r(cx - 2, y + 3, 4, 5, "#93702a"); p.r(cx - 3, y + 7, 6, 2, "#b08a34"); p.r(cx - 2, y + 3, 1, 5, "#e0c060"); p.r(cx - 3, y + 7, 2, 1, "#fff0c0"); p.r(cx - 1, y + 9, 2, 1, "#4a3a1a"); p.r(cx - 1, y + 2, 2, 1, "#4c535c");
  }
}
/** A colour run down the wall from the vats behind it. */
function stained({ p }: Front, x: number, y: number, w: number, h: number, c: string) {
  const [cr, cg, cb] = hex(c);
  for (let i = 0; i < w; i++) { const n = Math.round(h * (0.4 + noise(x + i, 1, 2.5, 1, 141) * 0.8)); for (let j = 0; j < n; j++) p.tint(x + i, y + j, cr, cg, cb, 0.5 * (1 - j / (n + 2)) + 0.08); }
}

/** Every house with something to say for itself, by id. `f.hang` is where things hang; bays are 16 px. */
const TRADES: Record<string, (f: Front) => void> = {
  // ---- Westwake
  bakery: (f) => { board(f, 24, "bread"); board(f, 88, "bread"); sack(f, 99, "#cdbf9a"); lean(f, 5, 18, 1, "rake"); },
  apothecary: (f) => { board(f, 24, "jars"); board(f, 88, "jars"); for (const [x, c] of [[2, "#5e7a3a"], [8, "#7a5a8a"], [98, "#6a8a4a"], [104, "#a8843c"]] as const) bunch(f, x, f.hang, c); ivy(f.p, f.r, 108, f.H - 4, 34, 7, -0.5); },
  tailor: (f) => { awning(f, 1, f.y0 + 11, 15, "#6a3a8a", "#e4dcc8"); awning(f, 65, f.y0 + 11, 15, "#6a3a8a", "#e4dcc8"); board(f, 8, "cloth"); board(f, 72, "cloth"); },
  jeweler: (f) => { awning(f, 17, f.y0 + 11, 15, "#24508a", "#e8dcb0"); awning(f, 81, f.y0 + 11, 15, "#24508a", "#e8dcb0"); },
  guild: (f) => { banner(f, 36, f.y0 + 3, 19); banner(f, 132, f.y0 + 3, 19); shield(f, 3, f.hang + 1, "#2e4a6a", "#d8dce4"); shield(f, 164, f.hang + 1, "#8e2430", "#e0c060"); },
  reeve: (f) => { banner(f, 36, f.y0 + 3, 17); banner(f, 132, f.y0 + 3, 17); ivy(f.p, f.r, 172, f.H - 4, 40, 8, -0.6); },
  armory: (f) => { shield(f, 3, f.hang + 1, "#7a2430", "#e0c060"); shield(f, 100, f.hang + 1, "#2e5a4a", "#e0c060"); lean(f, 36, 22, 1, "spear"); },
  watch: (f) => { shield(f, 3, f.hang + 1, "#8e2430", "#e0c060"); lean(f, 34, 22, 1, "spear"); lean(f, 38, 21, 1, "spear"); },
  smithy: (f) => { for (const x of [34, 40, 46]) shoe(f, x, f.y0 + 4); lean(f, 4, 17, 1, "shovel"); hoop(f, 114, f.y0 + 16, 8, "#717a85"); stained(f, 78, f.y0 + 15, 16, 12, "#1a1412"); },
  stable: (f) => { loft(f, 40, f.y0 - 1); for (const x of [4, 10, 150]) shoe(f, x, f.hang); lean(f, 104, 19, 1, "rake"); sheaf(f, 112, 8, 11, "#c8ae58"); },
  cooper: (f) => { hoop(f, 19, f.y0 + 2, 8); hoop(f, 53, f.y0 + 2, 8); },
  warehouse: (f) => { loft(f, 80, f.y0 - 2); sack(f, 106, "#b8a67c"); sack(f, 113, "#a8966c", 7); },
  tavern: (f) => { ivy(f.p, f.r, 5, f.H - 5, 44, 9, 0.4); for (const x of [52, 56, 94, 98]) bunch(f, x, f.hang, "#8a9a3a", "#c8d06a"); lean(f, 88, 16, -1, "broom"); },
  house_w1: (f) => { onions(f, 36, f.hang); bunch(f, 42, f.hang, "#5e7a3a"); },
  townhouse_e: (f) => ivy(f.p, f.r, 107, f.H - 5, 42, 9, -0.5),
  townhouse_w: (f) => ivy(f.p, f.r, 5, f.H - 5, 38, 8, 0.6),
  cot_old: (f) => { ivy(f.p, f.r, 92, f.H - 6, 30, 8, -0.5); lean(f, 52, 14, 1, "broom"); },
  // ---- Bracken: charcoal and honey
  coaler: (f) => { billets(f, 50, f.H - 21, 15, 16); lean(f, 24, 17, -1, "shovel"); sack(f, 66, "#3c3632", 8); },
  cordwood: (f) => { billets(f, 3, f.H - 21, 12, 16); billets(f, 34, f.H - 21, 26, 16); billets(f, 100, f.H - 21, 11, 16); billets(f, 130, f.H - 21, 11, 16); },
  bee_house: (f) => { plate(f, 56, f.y0 - 13, "comb"); beeBole(f, 2, f.H - 8); beeBole(f, 99, f.H - 8); board(f, 24, "honey"); board(f, 88, "honey"); },
  hollow_oak: (f) => { antlers(f, 56, f.y0 + 5); ivy(f.p, f.r, 106, f.H - 6, 32, 9, -0.5); bunch(f, 4, f.hang, "#8a5a3a"); bunch(f, 10, f.hang, "#5e7a3a"); },
  comb: (f) => { pole(f, 17, f.hang, 13); for (const x of [18, 23]) tapers(f, x, f.hang + 1, "#e8c878"); ivy(f.p, f.r, 1, f.H - 6, 18, 3, -0.3); },
  hazel: (f) => { sheaf(f, 50, 6, 17, "#8a6a44"); sheaf(f, 57, 6, 14, "#a07c50"); lean(f, 25, 16, -1, "scythe"); },
  wax: (f) => { pole(f, 50, f.hang, 27); for (const x of [52, 58, 64, 70]) tapers(f, x, f.hang + 1, x & 2 ? "#e8d8a4" : "#dcb860"); },
  // ---- Dale: wool and mutton
  fell: (f) => { pole(f, 49, f.hang, 28); fleece(f, 51, f.hang + 1, 11, 10); fleece(f, 64, f.hang + 1, 10, 9, "#b8a890"); lean(f, 26, 18, -1, "crook"); },
  lamb: (f) => { lean(f, 52, 17, 1, "crook"); onions(f, 62, f.hang); onions(f, 68, f.hang); ivy(f.p, f.r, 4, f.H - 6, 18, 6, 0.4); },
  woolhall: (f) => { plate(f, 56, f.y0 + 13, "ram"); banner(f, 36, f.y0 + 3, 18); banner(f, 130, f.y0 + 3, 18); fleece(f, 163, f.y0 + 15, 9, 10); },
  shearing: (f) => { loft(f, 72, f.y0 - 2); fleece(f, 34, f.y0 + 15, 12, 10); fleece(f, 47, f.y0 + 15, 10, 9, "#c8bca4"); pole(f, 32, f.y0 + 14, 27); lean(f, 106, 18, 1, "crook"); },
  bell: (f) => { plate(f, 56, f.y0 - 12, "bell"); ivy(f.p, f.r, 5, f.H - 6, 34, 8, 0.6); },
  butcher: (f) => { awning(f, 16, f.y0 + 9, 17, "#a03a30", "#e4d8bc"); awning(f, 80, f.y0 + 9, 17, "#a03a30", "#e4d8bc"); board(f, 24, "meat"); board(f, 88, "meat"); },
  croft: (f) => { onions(f, 50, f.hang); onions(f, 56, f.hang); bunch(f, 62, f.hang, "#5e7a3a"); bunch(f, 68, f.hang, "#a84a3a"); lean(f, 26, 15, -1, "rake"); },
  spinner: (f) => { pole(f, 49, f.hang, 29); ["#d8d0bc", "#8a6a4a", "#b8a890", "#e8e0cc", "#6a5444"].forEach((c, i) => hank(f, 51 + i * 5, f.hang + 1, c)); },
  dyer: (f) => { stained(f, 48, f.H - 16, 30, 11, "#4a3a7a"); stained(f, 18, f.H - 13, 10, 8, "#8e2a34"); pole(f, 49, f.hang, 29); ["#a8303a", "#2e5a96", "#c89a2e", "#3a7a4a", "#6a3a8a"].forEach((c, i) => hank(f, 51 + i * 5, f.hang + 1, c)); },
  byre: (f) => { sheaf(f, 72, 9, 12, "#c8ae58"); lean(f, 84, 17, 1, "rake"); shoe(f, 6, f.hang + 2); },
  // ---- Marsh End: reeds, eels and thatch
  reedcut: (f) => { sheaf(f, 1, 6, 17, "#b0a272"); sheaf(f, 8, 6, 14, "#9a8c5e"); lean(f, 98, 18, 1, "scythe"); },
  sedge: (f) => { net(f, 50, f.hang + 1, 26, 11); lean(f, 26, 19, -1, "oar"); },
  thatch: (f) => { sheaf(f, 34, 7, 19, "#b0a272"); sheaf(f, 42, 7, 16, "#c0b080"); sheaf(f, 50, 7, 18, "#9a8c5e"); sheaf(f, 100, 7, 18, "#b0a272"); sheaf(f, 131, 7, 16, "#9a8c5e"); },
  osier: (f) => { hoop(f, 18, f.hang + 1, 7, "#8a6a3a"); hoop(f, 53, f.hang + 1, 8, "#a07c44"); sheaf(f, 51, 5, 9, "#8a6a44"); },
  eelhouse: (f) => { pole(f, 2, f.hang, 13); for (const x of [4, 8, 12]) eel(f, x, f.hang + 1); pole(f, 97, f.hang, 13); for (const x of [99, 103, 107]) eel(f, x, f.hang + 1); },
  ferryman: (f) => { lean(f, 52, 20, 1, "oar"); lean(f, 58, 18, 1, "oar"); hoop(f, 66, f.hang + 2, 8, "#c8b088"); hoop(f, 67, f.hang + 3, 6, "#a08a5e"); },
  cork: (f) => { net(f, 49, f.hang + 1, 28, 9); sack(f, 18, "#a08a5e", 7); },
  net: (f) => { net(f, 1, f.hang + 1, 15, 14); net(f, 97, f.hang + 1, 14, 14); lean(f, 70, 18, 1, "oar"); },
};

export function hangGoods(p: Raster, r: Rng, b: Building, W: number, y0: number, H: number) {
  const f: Front = { p, r, b, W, y0, H, hang: y0 + (b.low ? (b.roof === "tile" || b.roof === "shingle" || b.roof === "slate" ? 11 : 13) : 15) };
  const own = TRADES[b.id];
  if (own) { own(f); return; }
  // everyone else: what a household keeps by its door
  const free = [...Array(b.w).keys()].filter((c) => blank(b, c) && Math.abs(c - (b.door?.col ?? -9)) > 1);
  for (const c of free) {
    const k = hash2(c + b.x, b.y, 151), x = c * 16 + 5;
    if (k < 0.24) { onions(f, x, f.hang); bunch(f, x + 5, f.hang, "#5e7a3a"); }
    else if (k < 0.44) lean(f, x + 2, 15, k < 0.34 ? 1 : -1, k < 0.38 ? "broom" : "rake");
    else if (k < 0.58) sheaf(f, x, 6, 12, "#8a6a44");
    else if (k < 0.78 && b.wall !== "brick") ivy(p, r, c * 16 + (c ? 12 : 4), H - 5, 20 + k * 20, 7, c ? -0.5 : 0.5);
  }
}
