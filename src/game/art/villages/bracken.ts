// Bracken: charcoal and honey. The clamps and what feeds them, the burners' own hut, the hives and what comes out of
// them. Lit from the upper left, outlined, a ramp to each material (art/townKit.ts). Presentation only.
import { clamp, hash2, shade, type Pen, type Rng } from "../../util";
import type { PropArt } from "../common";
import { beam, boards, cast, DARKWOOD, IRON, moss, OUT, PALE, post, STONE, STRAW, tufts, WOOD } from "../townKit";

const EARTH = ["#1f1815", "#352b24", "#4e4035", "#685645", "#847059", "#9c876c"];
const SOD = ["#212c18", "#324422", "#48602e", "#5f7c3c", "#7c9a4c"];
const COALGLOW = { low: "#8a2a10", mid: "#d8521a", hot: "#ffb050" };
const AMBER = ["#7a4212", "#b4661c", "#de942c", "#f8c454", "#ffe89a"];

/** A sawn billet end, `d` px across: bark, pale wood, a split running out from the heart. */
export function billet(p: Pen, x: number, y: number, d: number, k: number) {
  const c = k < 0.34 ? "#c49e66" : k < 0.67 ? "#ac8450" : "#957040";
  p.r(x + 1, y, d - 2, d, OUT); p.r(x, y + 1, d, d - 2, OUT);
  p.r(x + 1, y + 1, d - 2, d - 2, c); p.r(x + 1, y + 1, d - 3, 1, shade(c, 1.28)); p.p(x + 1, y + 2, shade(c, 1.14));
  p.p(x + (d >> 1), y + (d >> 1), shade(c, 0.58)); p.p(x + (d >> 1) + 1, y + (d >> 1), shade(c, 0.72)); if (d > 5) p.p(x + d - 2, y + d - 3, shade(c, 0.66));
}

/** A charcoal clamp: billets under turf under earth, burning without a flame, a man's height at the crown. */
const burn: PropArt = (_v, _alt, M) => M(48, 36, (p, r) => {
  cast(p, 1, 33, 46);
  // the ring of billets round its foot
  for (let i = 0; i < 9; i++) billet(p, 2 + i * 5, 28 - Math.round(Math.sin(((i + 0.5) / 9) * Math.PI) * -3), 5, hash2(i, 3, 5));
  for (let j = 0; j < 27; j++) {
    const v = j / 26, half = Math.round(20 * Math.sqrt(1 - (1 - v) ** 2 * 0.94) - (j < 2 ? 2 : 0));
    for (let i = -half; i <= half; i++) {
      const x = 24 + i, y = 5 + j, u = i / 21, edge = Math.abs(i) === half || j === 0;
      if (edge) { p.p(x, y, OUT); continue; }
      // sods laid like tiles over it, each with its own shade under its lower edge
      const row = Math.floor((j + Math.abs(i) * 0.16) / 5), t = (j + Math.abs(i) * 0.16) % 5, sh = i + row * 3 + 60, k = Math.floor(sh / 8), a = sh % 8;
      let l = 0.62 - u * 0.62 - v * 0.42 + (hash2(k, row, 31) - 0.5) * 0.3 + (hash2(x, y, 32) - 0.5) * 0.26;
      if (t < 1) l += 0.2; if (t >= 4) l -= 0.36; if (a === 7) l -= 0.24;
      const green = hash2(k, row, 33) < 0.42 - v * 0.2, ramp = green ? SOD : EARTH;
      p.p(x, y, ramp[clamp(Math.floor(l * ramp.length), 0, ramp.length - 1)]);
    }
  }
  // the flue at the crown, and the one crack nobody has patched
  p.r(19, 4, 10, 4, OUT); p.r(20, 5, 8, 2, "#1a0e0a"); p.g(21, 5, 6, 1, COALGLOW.low); p.g(23, 5, 2, 1, COALGLOW.mid); p.r(19, 3, 9, 1, EARTH[4]);
  for (const [x, y] of [[31, 15], [32, 16], [32, 17], [33, 18], [33, 19], [34, 20]]) { p.p(x - 1, y, "#120a08"); p.gp(x, y, y & 1 ? COALGLOW.mid : COALGLOW.low); } p.gp(33, 18, COALGLOW.hot);
  for (const x of [9, 17, 27, 37]) { p.r(x, 27, 3, 3, "#140c0a"); p.gp(x + 1, 28, COALGLOW.mid); p.gp(x + 1, 29, COALGLOW.low); }
  // a plank up its side to tread, a wisp of grass still growing on the old sods
  p.line(8, 32, 16, 9, OUT); p.line(9, 32, 17, 9, WOOD.h); p.line(10, 32, 18, 9, WOOD.m); p.line(11, 32, 19, 9, OUT);
  for (let k = 0; k < 6; k++) { const y = 29 - k * 4, x = 9 + Math.round(((32 - y) / 23) * 8); p.r(x, y, 3, 1, WOOD.g); }
  for (let i = 0; i < 9; i++) p.p(3 + ((r() * 42) | 0), 32 + ((r() * 3) | 0), r() < 0.7 ? "#15110f" : "#3a3430");
  tufts(p, r, 1, 35, 46, 6);
}, 35);

/** The colliers' hut: poles leaned together, bark and turf over them, a hide for a door. */
const collierhut: PropArt = (_v, _alt, M) => M(46, 48, (p, r) => {
  cast(p, 1, 45, 44);
  // the poles, crossed and lashed where they meet
  for (const [a, b, c] of [[16, 27, WOOD.m], [30, 18, WOOD.l], [21, 24, WOOD.h], [26, 21, WOOD.d]] as const) { p.line(a, 0, b, 9, OUT); p.line(a + 1, 0, b + 1, 9, c); }
  for (let j = 0; j < 41; j++) {
    const half = Math.round(2 + j * 0.49 + (j > 34 ? 1 : 0));
    for (let i = -half; i <= half; i++) {
      const x = 23 + i, y = 6 + j, u = i / (half + 1);
      if (Math.abs(i) === half || j === 40) { p.p(x, y, OUT); continue; }
      // courses of bark slab low down, sods above, each course hanging over the next
      const row = Math.floor(j / 6), t = j % 6, sh = i + row * 5 + 90, k = Math.floor(sh / 7), a = sh % 7;
      let l = 0.6 - u * 0.42 + (hash2(k, row, 41) - 0.5) * 0.34 + (hash2(x, y >> 1, 42) - 0.5) * 0.3 - j * 0.004;
      if (t === 0) l -= 0.42; else if (t === 1) l -= 0.14; else if (t === 5) l += 0.2; if (a === 6) l -= 0.22;
      const ramp = hash2(k, row, 43) < 0.62 - j * 0.006 ? SOD : ["#1e1713", "#33271f", "#4b3b2e", "#65513f", "#80694f"];
      p.p(x, y, ramp[clamp(Math.floor(l * 5), 0, 4)]);
    }
  }
  p.r(18, 8, 11, 2, "#8a7248"); p.r(18, 8, 11, 1, "#c8b088"); p.p(21, 9, "#5a4830"); p.p(25, 9, "#5a4830");
  // the doorway, a hide pulled back from it, a glimpse of a bed of fern
  for (let j = 0; j < 20; j++) { const h = Math.round(3 + j * 0.24); p.r(24 - h - 1, 26 + j, h * 2 + 2, 1, OUT); p.r(24 - h, 26 + j, h * 2, 1, j > 14 ? "#1c1512" : "#0c0908"); }
  p.r(19, 43, 10, 2, "#4a5a2a"); p.r(20, 42, 6, 1, "#6a7a3a"); p.p(24, 42, "#8a9a4c");
  for (let j = 0; j < 18; j++) { const w = Math.max(2, 6 - Math.round(Math.abs(j - 5) * 0.3)); p.r(26 + (j >> 3), 26 + j, w + 1, 1, OUT); p.r(26 + (j >> 3), 26 + j, w, 1, j < 3 ? "#b08a5c" : j < 11 ? "#96703f" : "#7a5634"); p.p(27 + (j >> 3), 26 + j, "#c8a272"); }
  p.r(17, 44, 13, 3, OUT); p.r(18, 44, 11, 1, WOOD.g); p.r(18, 45, 11, 1, WOOD.m);
  // his seat, and his axe left in it
  p.r(36, 39, 9, 8, OUT); p.r(37, 40, 7, 2, PALE.h); p.r(39, 40, 3, 1, PALE.m); p.r(37, 42, 7, 4, WOOD.m); p.r(37, 42, 2, 4, WOOD.h); p.r(42, 42, 2, 4, WOOD.d);
  p.line(40, 40, 45, 31, OUT); p.line(39, 40, 44, 31, PALE.h); p.r(38, 36, 4, 4, OUT); p.r(39, 37, 3, 2, IRON.h); p.p(39, 37, IRON.g);
  moss(p, r, 6, 34, 12, 8, 14); tufts(p, r, 0, 47, 46, 10);
}, 47);

/** Cord wood: split billets stacked between stakes, bark side up over the top to shed the rain. */
const cordwood: PropArt = (v, _alt, M) => M(38, 27, (p, r) => {
  cast(p, 0, 24, 38);
  p.r(2, 5, 34, 20, "#15100e");
  for (let row = 0; row < 4; row++) for (let i = 0; i < 7; i++) { const x = 3 + i * 5 - (row & 1 ? 2 : 0); if (x < 1 || x > 32) continue; billet(p, x, 20 - row * 4 - (hash2(i, row + v * 9, 51) < 0.3 ? 1 : 0), 5, hash2(i + v * 7, row, 52)); }
  for (let i = 0; i < 5; i++) { const x = 2 + i * 7; p.r(x, 4 - (i & 1), 8, 4, OUT); p.r(x + 1, 5 - (i & 1), 6, 2, ["#6a543e", "#7c644a", "#5a4632"][i % 3]); p.r(x + 1, 5 - (i & 1), 6, 1, ["#947a58", "#a88c68", "#84694c"][i % 3]); }
  post(p, 0, 2, 4, 23, PALE); post(p, 34, 1, 4, 24, WOOD);
  if (v === 1) { p.line(15, 5, 26, 0, OUT); p.line(15, 4, 26, -1, PALE.g); p.r(12, 2, 5, 4, OUT); p.r(13, 3, 3, 2, IRON.h); }
  moss(p, r, 3, 4, 14, 3, 7); tufts(p, r, 0, 26, 38, 7);
}, 26);

/** A saw-horse with a trunk across it, half through, and the dust under the cut. */
const sawbuck: PropArt = (_v, _alt, M) => M(36, 25, (p, r) => {
  cast(p, 2, 22, 32);
  for (let i = 0; i < 34; i++) { const x = 12 + ((r() * 14) | 0); p.p(x, 21 + ((r() * 3) | 0), r() < 0.5 ? "#d8b47a" : "#b8905a"); }
  for (const x of [6, 23]) { for (const d of [-1, 1]) { p.line(x + (d < 0 ? 0 : 7), 6, x + (d < 0 ? 7 : 0), 22, OUT); p.line(x + 1 + (d < 0 ? 0 : 7), 6, x + 1 + (d < 0 ? 7 : 0), 22, d < 0 ? WOOD.h : WOOD.l); p.line(x + 2 + (d < 0 ? 0 : 7), 6, x + 2 + (d < 0 ? 7 : 0), 22, d < 0 ? WOOD.m : WOOD.d); } }
  p.r(9, 18, 17, 2, OUT); p.r(9, 18, 17, 1, WOOD.l);
  p.r(1, 6, 33, 9, OUT);
  ["#8c7454", "#a08664", "#7a6246", "#66503a", "#523e2c", "#3e2e22", "#2e221a"].forEach((c, j) => { for (let x = 2; x < 32; x++) p.p(x, 7 + j, shade(c, 0.88 + hash2(x >> 1, j, 61) * 0.26)); });
  billet(p, 28, 6, 8, 0.2); p.p(31, 9, PALE.d); p.p(32, 10, PALE.d); p.p(30, 11, PALE.m);
  // the cut, and the two-handed saw still in it
  p.r(18, 6, 1, 6, "#120c0a"); p.p(19, 6, "#e0bc84"); p.p(19, 7, "#d0aa70");
  p.r(6, 3, 25, 4, OUT); p.r(7, 4, 23, 1, IRON.g); p.r(7, 5, 23, 1, IRON.l); for (let x = 7; x < 30; x += 2) p.p(x, 6, IRON.h);
  for (const x of [4, 30]) { p.r(x, 0, 3, 6, OUT); p.r(x + 1, 0, 1, 5, PALE.h); }
  tufts(p, r, 0, 25, 10, 3);
}, 24);

/** Charcoal, bagged for the Black Anvil. */
const charsacks: PropArt = (_v, _alt, M) => M(32, 23, (p, r) => {
  cast(p, 0, 20, 32);
  // slumped burlap, bulging over its own foot; the open one heaped above its rolled mouth
  const slump = (x: number, y: number, w: number, h: number, c: string, open: boolean) => {
    for (let j = 0; j < h; j++) { const t = j / (h - 1), i = Math.round(t < 0.2 ? 2.4 - t * 6 : t > 0.86 ? (t - 0.86) * 12 : t < 0.55 ? 1 - (t - 0.2) * 2.4 : 0); for (let k = i; k < w - i; k++) { const e = k === i || k === w - i - 1 || j === h - 1, u = (k - i) / (w - i * 2); p.p(x + k, y + j, e ? OUT : shade(c, (1.34 - u * 0.72) * (0.9 + hash2(x + k, (y + j) >> 1, 71) * 0.18) * (Math.abs(((k * 3 + j) % 11) - 5) < 1 ? 0.82 : 1))); } }
    if (open) { p.r(x + 1, y - 1, w - 2, 3, OUT); p.r(x + 2, y, w - 4, 1, shade(c, 1.5)); for (let k = 3; k < w - 3; k++) { const up = 1 + Math.round(Math.sin(((k - 3) / (w - 7)) * 3.14) * 3); for (let q = 0; q < up; q++) p.p(x + k, y - 1 - q, hash2(k, q, 72) < 0.34 ? "#5a565e" : "#1c191e"); p.p(x + k, y - 1 - up, OUT); } }
    else { p.r(x + (w >> 1) - 3, y - 4, 6, 5, OUT); p.r(x + (w >> 1) - 2, y - 3, 4, 2, shade(c, 1.3)); p.p(x + (w >> 1), y - 3, shade(c, 0.6)); p.r(x + (w >> 1) - 2, y - 1, 4, 1, "#d0b888"); }
  };
  slump(0, 7, 13, 14, "#6e5f4c", false); slump(20, 10, 12, 11, "#64553f", false); slump(10, 6, 13, 16, "#7a6a54", true);
  for (let i = 0; i < 14; i++) { const x = 2 + ((r() * 26) | 0), y = 20 + ((r() * 3) | 0); p.r(x, y, 2, 1, "#17141a"); if (r() < 0.4) p.p(x, y, "#55505a"); }
}, 22);

/** A coiled straw hive on its bench. 1: under a hackle, the straw hat that keeps the rain off; 2: an old one, capped with a slate. */
const skep: PropArt = (v, _alt, M) => M(24, 28, (p, r) => {
  cast(p, 1, 25, 22);
  for (const x of [3, 18]) { p.r(x, 20, 4, 7, OUT); p.r(x + 1, 20, 1, 6, WOOD.h); p.r(x + 2, 20, 1, 6, WOOD.d); }
  p.r(0, 18, 24, 5, OUT); p.r(1, 19, 22, 2, WOOD.h); p.r(1, 19, 22, 1, WOOD.g); p.r(1, 21, 22, 1, WOOD.d); for (const x of [7, 15]) p.r(x, 19, 1, 3, WOOD.d);
  const ramp = v === 2 ? ["#4e4226", "#7a6838", "#9c8850", "#bca86e", "#d6c690"] : ["#6a4c1a", "#9a7428", "#c09a40", "#deba62", "#f4dc94"];
  for (let j = 0; j < 16; j++) {
    const half = [3, 4, 5, 6, 7, 7, 8, 8, 9, 9, 9, 9, 9, 9, 9, 8][j];
    for (let i = -half; i < half; i++) {
      const x = 12 + i, y = 4 + j, u = (i + 0.5) / half;
      if (i === -half || i === half - 1 || j === 0) { p.p(x, y, OUT); continue; }
      // each coil a rope of straw: bright along its shoulder, dark where it beds on the next, bound every few px
      const coil = j % 3, bind = (i + 40 + ((j / 3) | 0) * 2) % 5 === 0;
      const l = 0.66 - u * 0.36 - (u < -0.72 ? 0.16 : 0) + (coil === 0 ? 0.2 : coil === 2 ? -0.32 : 0) - (bind ? 0.16 : 0) + (hash2(x, y, 81 + v) - 0.5) * 0.12;
      p.p(x, y, ramp[clamp(Math.floor(l * 5), 0, 4)]);
    }
  }
  p.r(9, 15, 6, 5, OUT); p.r(10, 16, 4, 3, "#120c06"); p.r(10, 15, 4, 1, ramp[1]); p.r(8, 19, 8, 1, "#e0bc80");
  if (v === 1) for (let j = 0; j < 11; j++) { const half = Math.round(1 + j * 0.92); for (let i = -half; i <= half; i++) { const e = Math.abs(i) === half || (j === 10 && (i & 1)); p.p(12 + i, j, e ? OUT : [STRAW.d, STRAW.m, STRAW.l, STRAW.h][clamp(Math.floor((0.72 - i / (half + 1) * 0.4 + (hash2(i, 7, 82) - 0.5) * 0.6) * 4), 0, 3)]); } if (j === 3) p.r(12 - half, j, half * 2 + 1, 1, "#7a5634"); }
  if (v === 2) { p.r(4, 2, 16, 4, OUT); p.r(5, 3, 14, 1, "#7a8490"); p.r(5, 4, 14, 1, "#56606c"); p.r(9, 0, 6, 3, OUT); p.r(10, 1, 4, 1, STONE.g); moss(p, r, 4, 6, 8, 5, 8); }
  tufts(p, r, 0, 27, 24, 6);
}, 27);

function jar(p: Pen, x: number, foot: number, w: number, h: number, dark: boolean) {
  p.r(x, foot - h, w, h, OUT); const n = w - 2;
  for (let i = 0; i < n; i++) for (let j = 1; j < h - 1; j++) { const t = i / Math.max(1, n - 1); p.p(x + 1 + i, foot - h + j, AMBER[clamp((dark ? 2 : 3) - Math.floor(t * 2.4) + (j < 3 ? 1 : 0), 0, 4)]); }
  p.p(x + 1, foot - h + 2, "#fff4c8"); p.p(x + 1, foot - h + 3, "#ffe89a");
  p.r(x - 1, foot - h - 2, w + 2, 3, OUT); p.r(x, foot - h - 2, w, 1, "#efe4c8"); p.r(x, foot - h - 1, w, 1, "#c4b490"); p.p(x + (w >> 1), foot - h - 1, "#8a4a3a");
}
/** Honey, clear and dark, with a frame of comb and the wax that came off it. */
const honeybench: PropArt = (_v, _alt, M) => M(36, 30, (p, r) => {
  cast(p, 1, 27, 34);
  for (const x of [3, 29]) { p.r(x, 19, 4, 10, OUT); p.r(x + 1, 19, 1, 9, WOOD.h); p.r(x + 2, 19, 1, 9, WOOD.d); }
  p.r(6, 25, 24, 2, OUT); p.r(6, 25, 24, 1, WOOD.m);
  p.r(0, 14, 36, 7, OUT); p.r(1, 15, 34, 3, WOOD.h); p.r(1, 15, 34, 1, WOOD.g); p.r(1, 18, 34, 2, WOOD.m); boards(p, r, 1, 18, 34, 2, 7);
  // a linen runner, and what has dripped on it
  p.r(11, 15, 14, 7, "#d8ccb0"); p.r(11, 15, 14, 1, "#f0e8d0"); p.r(11, 18, 14, 3, "#b4a686"); for (let x = 11; x < 25; x += 2) p.p(x, 22, "#d8ccb0"); p.r(15, 18, 1, 3, AMBER[2]); p.p(15, 21, AMBER[3]);
  // comb in its frame, propped at the back
  p.r(22, 1, 13, 15, OUT); p.r(23, 2, 11, 13, WOOD.l); p.r(23, 2, 11, 1, WOOD.g); p.r(24, 4, 9, 10, AMBER[0]);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) { const x = 24 + i * 2 + (j & 1), y = 4 + j * 2; p.p(x, y, hash2(i, j, 91) < 0.2 ? "#f0e0b0" : AMBER[3]); p.p(x + 1, y, AMBER[1]); if (hash2(i, j, 92) < 0.4) p.p(x, y + 1, AMBER[2]); }
  jar(p, 2, 17, 6, 9, false); jar(p, 9, 18, 7, 11, true); jar(p, 17, 17, 5, 7, false);
  p.r(24, 15, 8, 4, OUT); p.r(25, 15, 6, 2, "#e8c860"); p.r(25, 15, 6, 1, "#f8e090"); p.r(25, 17, 6, 1, "#a87c28");
}, 29);

/** The press that wrings the last honey from the comb: a screw in an oak frame, a tub under it, cakes of clean wax. */
const waxpress: PropArt = (_v, _alt, M) => M(34, 38, (p, r) => {
  cast(p, 1, 35, 32);
  post(p, 4, 4, 5, 32, WOOD); post(p, 23, 4, 5, 32, DARKWOOD); beam(p, 1, 3, 30, 6, WOOD); beam(p, 1, 30, 30, 5, DARKWOOD);
  // the screw, its bar, the plate it drives
  p.r(13, 0, 6, 20, OUT); for (let y = 0; y < 19; y++) { p.p(14, y, y % 3 ? PALE.h : PALE.d); p.p(15, y, y % 3 === 1 ? PALE.g : PALE.l); p.p(16, y, y % 3 === 2 ? PALE.l : PALE.m); p.p(17, y, PALE.d); }
  beam(p, 5, 11, 22, 4, PALE); beam(p, 9, 19, 14, 4, WOOD);
  p.r(9, 23, 14, 9, OUT); boards(p, r, 10, 23, 12, 8, 3, WOOD); p.r(9, 25, 14, 1, IRON.m); p.p(10, 25, IRON.g); p.r(9, 29, 14, 1, IRON.m); p.r(10, 23, 12, 1, AMBER[2]); p.r(11, 23, 5, 1, AMBER[4]);
  p.r(15, 32, 2, 3, AMBER[3]); p.p(15, 32, AMBER[4]);
  for (const [x, y] of [[27, 31], [27, 27], [29, 23]] as const) { p.r(x, y, 7, 5, OUT); p.r(x + 1, y + 1, 5, 1, "#f6e6a0"); p.r(x + 1, y + 2, 5, 2, "#d8b448"); p.p(x + 5, y + 3, "#a88028"); }
}, 37);

/** Ferns and bramble at a wood's edge, and the odd russet cap. */
const undergrowth: PropArt = (v, _alt, M) => M(26, 18, (p, r: Rng) => {
  p.r(3, 15, 20, 2, "rgba(0,0,0,0.26)");
  const F = v === 1 ? ["#3c3a1c", "#6a5a26", "#947a34", "#b89a4c"] : ["#22381c", "#365a28", "#527c36", "#78a04c"];
  for (let k = 0; k < 9; k++) {
    const dir = (k - 4) / 4, len = 9 + ((r() * 5) | 0), lean = dir * 1.1;
    for (let i = 0; i < len; i++) {
      const t = i / len, x = Math.round(13 + dir * 2 + lean * i * 0.95), y = Math.round(15 - i * (1.1 - Math.abs(dir) * 0.45) + t * t * 5 * Math.abs(dir)), n = Math.round((1 - t) * 2.6);
      p.p(x, y, F[1]); for (let q = 1; q <= n; q++) { p.p(x - q, y - (q >> 1) + 1, F[dir < 0 ? 3 : 2]); p.p(x + q, y - (q >> 1) + 1, F[dir > 0.3 ? 1 : 2]); }
    }
    p.p(Math.round(13 + dir * 2 + lean * len * 0.95), Math.round(15 - len * (1.1 - Math.abs(dir) * 0.45) + 5 * Math.abs(dir)), F[3]);
  }
  if (v === 2) for (const [x, y] of [[4, 13], [8, 15], [20, 14]]) { p.r(x + 1, y, 2, 3, "#d8ccb0"); p.r(x - 1, y - 2, 6, 3, OUT); p.r(x, y - 2, 4, 1, "#c8603a"); p.r(x, y - 1, 4, 1, "#94402a"); p.p(x + 1, y - 2, "#f0d8c0"); }
}, 17);

export const BRACKEN_ART: Record<string, PropArt> = { burn, collierhut, cordwood, sawbuck, charsacks, skep, honeybench, waxpress, undergrowth };
