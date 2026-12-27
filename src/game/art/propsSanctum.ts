// What stands in the works (content/props.ts: SANCTUM_PROPS): the parts of the mana reserve, the fittings of the stores and the garden,
// and the head of the quarry. Merged into DUNGEON_PROP_ART by art/propsDungeon.ts. Presentation only.
//
// Mana is one colour everywhere, the violet of the rune circle. How much of it is in a thing is how much of the thing
// glows: a whole crystal all through, a cracked one in what is left of its foot, a dead one not at all.
import type { Pen, Rng } from "../util";
import type { PropArt } from "./common";
import { OUT, OK, ST, FE, RU, AU, MS, PA, cast, stoneChip, web, woodTop } from "./propsDungeonPal";

interface Tone { o: string; c: string; d: string; m: string; l: string; h: string; g: string }
/** Crystal with mana in it, with a little left, and with none. */
const FULL: Tone = { o: "#150f26", c: "#2a1f4c", d: "#45337c", m: "#6b4eb6", l: "#9474e4", h: "#bfa6ff", g: "#f0e8ff" };
const FAINT: Tone = { o: "#14101f", c: "#241d37", d: "#3a3055", m: "#56487c", l: "#7565a2", h: "#9a8bc4", g: "#cfc4ec" };
const DEAD: Tone = { o: "#131118", c: "#211e29", d: "#353141", m: "#4e495c", l: "#6c667c", h: "#918a9f", g: "#b9b2c5" };
/** A trickle of it in a line: hardly more than a stain of light, with a grain going by. */
const THIN: Tone = { o: "#14101f", c: "#1c1631", d: "#241b3e", m: "#2c2050", l: "#3a2a69", h: "#5b4499", g: "#a98cf0" };
/** Black stone, as the reserve is built of. */
const BK = { o: "#0f0d16", c: "#1b1926", x: "#292637", d: "#383449", m: "#4c4760", l: "#69637f", h: "#8983a0", g: "#a8a2bd" } as const;

/**
 * One six-sided crystal standing on (x, y): `w` px across, `h` tall, its tip `lean` px off its foot. `live` 0..1 is how
 * much of its height still has light in it. `cut`: it is snapped off that many px short of its tip.
 */
function crystal(p: Pen, r: Rng, x: number, y: number, w: number, h: number, lean: number, T: Tone, live: number, cut = 0) {
  const tip = Math.max(3, Math.round(w * 0.95)), top = h - cut;
  // where it snapped, each column ends at a height of its own
  const jag = Array.from({ length: w }, () => (cut ? (r() * 4) | 0 : 0));
  for (let j = 0; j < top; j++) {
    const under = h - 1 - j, ww = under >= tip ? w : Math.max(1, Math.round((w * (under + 1)) / tip));
    const x0 = Math.round(x + (lean * j) / h - ww / 2), ridge = Math.max(0, Math.round(ww * 0.36) - 1), far = Math.round(ww * 0.72);
    let any = false;
    for (let i = 0; i < ww; i++) {
      if (j >= top - jag[i]) continue;
      any = true;
      const lit = j < live * h, edge = j === top - 1 - jag[i] && cut > 0;
      let c = i < ridge ? T.l : i === ridge ? T.h : i < far ? T.m : T.d;
      if (i === ww - 1 && ww > 2) c = T.c;
      if (edge) c = T.h;
      p.p(x0 + i, y - 1 - j, c);
      if (!lit) continue;
      // the light stands in it like water in a glass: strongest at the core, thinning to the top
      const k = live * h - j;
      if (i === ridge && ww > 2) p.gp(x0 + i, y - 1 - j, k < 3 ? T.l : j % 5 === 2 ? T.g : T.h);
      else if (i > ridge && i < far) p.gp(x0 + i, y - 1 - j, k < 3 ? T.d : T.m);
      else if (i < ridge) p.gp(x0 + i, y - 1 - j, T.d);
    }
    if (any) { p.p(x0 - 1, y - 1 - j, T.o); p.p(x0 + ww, y - 1 - j, T.o); }
    if (under === 0 && !cut) p.p(x0, y - 2 - j, T.o);
  }
}

/** The crystals of the reserve, by how deep in the clump they stand (0 at its edge, 1, 2 at its heart) and which way they lean: v = depth * 2 + lean. */
const reserveCrystal = (T: Tone, state: "whole" | "cracked" | "broken"): PropArt => (v, _alt, M) => {
  const depth = Math.min(2, v >> 1), flip = v & 1;
  const h = [21, 33, 45][depth], w = [8, 10, 12][depth], H = state === "broken" ? 21 : h + 3;
  return M(28, H, (p, r) => {
    p.flip = !!flip; if (flip) p.ox = 28;
    cast(p, 2, H - 2, 24, 2);
    const y = H - 1, live = state === "whole" ? 0.94 : state === "cracked" ? 0.42 : 0;
    if (state === "broken") {
      // stumps, and what came off them
      crystal(p, r, 7, y - 2, 6, 16, -3, T, 0, 7);
      crystal(p, r, 15, y - 2, w, 26, 2, T, 0, 14 - depth * 2);
      crystal(p, r, 22, y, 5, 13, 3, T, 0, 5);
      crystal(p, r, 11, y, 4, 8, -2, T, 0, 2);
      for (const [x, yy, n] of [[2, y - 1, 3], [15, y, 5], [24, y - 1, 3]] as const) { p.r(x, yy, n, 1, T.m); p.r(x, yy - 1, n - 1, 1, T.h); p.r(x, yy + 1, n, 1, "rgba(0,0,0,0.35)"); }
      return;
    }
    // smaller ones shouldering up behind the big one, and before it
    crystal(p, r, 6, y - 3, 6, Math.round(h * 0.62), -4, T, live, state === "cracked" ? 3 : 0);
    crystal(p, r, 22, y - 3, 6, Math.round(h * 0.7), 4, T, live);
    crystal(p, r, 14, y - 1, w, h, -1, T, live, state === "cracked" ? 6 : 0);
    if (state === "cracked") {
      // the split, from the break to the foot
      let cx = 15;
      for (let j = h - 8; j > 2; j--) { p.p(cx, y - 1 - j, T.o); if (j % 4 === 1) p.p(cx + 1, y - 1 - j, T.h); if (r() < 0.45) cx += r() < 0.5 ? -1 : 1; cx = Math.max(12, Math.min(17, cx)); }
    }
    crystal(p, r, 9, y, 5, 11 + depth * 2, -2, T, live);
    crystal(p, r, 19, y, 5, 9 + depth * 2, 2, T, live, state === "cracked" ? 2 : 0);
    crystal(p, r, 14, y + 1, 4, 7 + depth, 0, T, live);
    if (state === "cracked") { p.r(2, y, 3, 1, T.l); p.r(24, y, 2, 1, T.m); }
  });
};

/** A collector: a crystal held in three iron claws on a black stone foot. */
const collectorArt = (state: "whole" | "cracked" | "broken"): PropArt => (_v, _alt, M) =>
  M(18, 34, (p, r) => {
    cast(p, 2, 31, 14, 3);
    // the foot: two steps of black stone, eight-sided, with a socket for the line at the front
    p.r(2, 27, 14, 6, BK.o); p.r(3, 26, 12, 1, BK.o);
    p.r(3, 28, 12, 2, BK.m); p.r(3, 27, 12, 1, BK.h); p.r(4, 27, 5, 1, BK.g); p.r(3, 30, 12, 2, BK.d); p.r(3, 30, 2, 2, BK.l); p.r(13, 28, 2, 4, BK.x);
    p.r(4, 22, 10, 5, BK.o); p.r(5, 23, 8, 3, BK.m); p.r(5, 23, 8, 1, BK.h); p.r(5, 24, 2, 2, BK.l); p.r(11, 24, 2, 2, BK.x);
    p.r(7, 30, 4, 3, "#120e1b"); p.r(7, 30, 4, 1, AU.d);
    if (state !== "broken") { p.gp(8, 31, state === "whole" ? FULL.h : FAINT.m); p.gp(9, 31, state === "whole" ? FULL.l : FAINT.d); }
    // the stem, and the ring the claws are riveted to
    p.r(7, 17, 4, 6, FE.o); p.r(8, 17, 1, 6, FE.l); p.r(9, 17, 1, 6, FE.d);
    p.r(4, 16, 10, 3, FE.o); p.r(5, 17, 8, 1, state === "broken" ? RU.w : FE.m); p.r(5, 17, 3, 1, FE.h); p.p(11, 17, RU.m);
    // the claw behind
    p.r(8, 4, 2, 3, FE.o); p.p(8, 5, FE.d);
    if (state === "whole") crystal(p, r, 9, 17, 7, 16, 0, FULL, 1);
    else if (state === "cracked") {
      crystal(p, r, 9, 17, 7, 16, 0, FAINT, 0.55, 3);
      for (const [x, y] of [[10, 6], [10, 7], [9, 8], [9, 9], [10, 10], [11, 11], [10, 12]]) p.p(x, y, FAINT.o);
      p.p(11, 8, FAINT.h); p.p(10, 9, FAINT.h);
    } else crystal(p, r, 9, 17, 7, 16, 0, DEAD, 0, 11);
    // the claws at the sides: on a broken one the east claw has been wrenched outward
    const claw = (x: number, dir: 1 | -1, bent: boolean) => {
      const at: [number, number][] = bent ? [[0, 15], [1, 14], [2, 13], [3, 12], [3, 11], [4, 10]] : [[0, 15], [1, 14], [1, 13], [1, 12], [1, 11], [1, 10], [0, 9], [-1, 8]];
      for (const [i, y] of at) { p.p(x + i * dir - 1, y, FE.o); p.p(x + i * dir + 1, y, FE.o); }
      for (const [i, y] of at) p.p(x + i * dir, y, dir < 0 ? FE.h : FE.m);
      const [i, y] = at[at.length - 1]; p.p(x + i * dir, y - 1, FE.g);
    };
    claw(4, -1, false); claw(13, 1, state === "broken");
    if (state === "broken") {
      for (const [x, y, w] of [[1, 32, 3], [12, 32, 3], [15, 30, 2]] as const) { p.r(x, y, w, 1, DEAD.m); p.p(x, y - 1, DEAD.h); }
      web(p, [[5, 13, 0.3], [6, 14, 0.22], [12, 13, 0.24], [11, 14, 0.18]]);
    }
    p.r(4, 31, 2, 1, MS.d); p.p(3, 32, MS.m);
  });

// ---------------------------------------------------------------- the lines
const N = 1, E = 2, S = 4, W = 8;
/** Drawn a tile at a time, from the edge to the middle: (step, across) to (x, y) for each way out. */
const WAY: Record<number, (t: number, a: number) => [number, number]> = {
  [N]: (t, a) => [5 + a, t], [S]: (t, a) => [5 + a, 15 - t], [W]: (t, a) => [t, 5 + a], [E]: (t, a) => [15 - t, 5 + a],
};
/** Across a line: a lip of stone, a bronze rail, the groove two px wide, the other rail, the other lip. */
const RAIL = ["#17131a", "#8f7349", "", "", "#5c472c", "#120f15"];

/** `phase`: how far the light in it has run, north and west; `about`: this one runs south or east. */
function lineArm(p: Pen, way: number, from: number, to: number, live: boolean, phase: number, tone: Tone, about = false) {
  for (let t = from; t < to; t++) for (let a = 0; a < 6; a++) {
    const [x, y] = WAY[way](t, a);
    if (RAIL[a]) { p.p(x, y, RAIL[a]); continue; }
    if (!live) { p.p(x, y, a === 2 ? "#0e0b14" : "#1c1727"); continue; }
    // the light runs along it: a bright bead every eight px, moving a quarter of that with each phase
    const along = way & (N | W) ? t : 15 - t, bead = (about ? along - phase * 2 : along + phase * 2) & 7;
    p.gp(x, y, bead === 0 ? tone.g : bead === 1 || bead === 7 ? tone.h : a === 2 ? tone.l : tone.m);
  }
  // a rivet to each rail, and wear
  if (from <= 2 && to > 2) for (const a of [1, 4]) { const [x, y] = WAY[way](2, a); p.p(x, y, a === 1 ? "#d0ae74" : "#8a6c42"); }
}

/** v (view/manaLook.ts): the ways out (N 1, E 2, S 4, W 8), + 16 if mana is in it, + 32 * the phase (0..3) of what runs along it, + 128 * the ways it runs south or east by, + 2048 if it is more than a trickle. */
const conduit: PropArt = (v, _alt, M) => M(16, 16, (p) => {
  const mask = v & 15, live = !!(v & 16), phase = (v >> 5) & 3, about = (v >> 7) & 15, tone = v & 2048 ? FULL : THIN, ways = [N, E, S, W].filter((w) => mask & w);
  for (const w of ways) lineArm(p, w, 0, 8, live, phase, tone, !!(about & w));
  const straight = mask === (N | S) || mask === (E | W);
  if (straight) return;
  // a plate over every corner, end and joining
  p.r(4, 4, 8, 8, "#17131a"); p.r(5, 5, 6, 6, "#6f5735"); p.r(5, 5, 6, 1, "#a88756"); p.r(5, 5, 1, 6, "#94764a"); p.r(10, 6, 1, 5, "#4a3823"); p.r(6, 10, 5, 1, "#4a3823");
  for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11]]) p.p(x, y, "#201a1e");
  if (live) { p.g(7, 7, 2, 2, tone.l); p.gp(7, 7, tone.h); } else { p.r(7, 7, 2, 2, "#15111d"); p.p(8, 8, "#241d33"); }
}, 14);

/** A piece that has parted. v: the ways out, + 16 * the ways mana still comes in by (it leaks away at the break). */
const conduit_broken: PropArt = (v, _alt, M) => M(16, 16, (p, r) => {
  const mask = v & 15, fed = (v >> 4) & 15, ways = [N, E, S, W].filter((w) => mask & w);
  // what has seeped out, and the slab split under it
  if (fed) for (let i = 0; i < 16; i++) { const a = r() * 6.3, d = r() * 5.5; p.gp(Math.round(7.5 + Math.cos(a) * d), Math.round(7.5 + Math.sin(a) * d * 0.8), r() < 0.35 ? FAINT.l : FAINT.d); }
  p.line(3, 9, 6, 7, "rgba(0,0,0,0.5)"); p.line(6, 7, 9, 9, "rgba(0,0,0,0.5)"); p.line(9, 9, 13, 6, "rgba(0,0,0,0.5)");
  for (const w of ways) lineArm(p, w, 0, 3 + ((r() * 2) | 0), !!(fed & w), 0, FAINT);
  // the rails, sprung out of their bed
  p.line(5, 6, 8, 4, "#17131a"); p.line(5, 5, 8, 3, "#8f7349"); p.p(8, 3, "#d0ae74");
  p.line(8, 11, 11, 12, "#120f15"); p.line(8, 10, 11, 11, "#6f5735"); p.p(11, 11, "#a88756");
  p.r(6, 8, 2, 1, "#4a3823"); p.p(10, 7, "#5c472c"); p.p(4, 11, ST.l); p.p(12, 9, ST.m); p.p(12, 10, "rgba(0,0,0,0.4)");
}, 14);

const RACK_D = 34;
/** The frame of a store rack seen from the front, its shelves deep and dark. `sag`: a shelf that has dropped at one end. */
function rackFrame(p: Pen, sag: boolean) {
  cast(p, 0, RACK_D - 2, 32, 2);
  p.r(0, 2, 32, RACK_D - 3, OK.o);
  p.r(2, 6, 28, RACK_D - 9, "#120c08"); // the dark behind
  for (const x of [3, 28]) p.r(x, 6, 1, RACK_D - 9, "#1d140c");
  p.r(1, 1, 30, 5, OK.o); woodTop(p, 1, 1, 30, 4, () => 0.3, false);
  for (const y of [14, 23, 31]) {
    if (sag && y === 23) {
      for (let i = 0; i < 26; i++) { const yy = 20 + Math.round(i * 0.33); p.p(3 + i, yy, i < 9 ? OK.h : OK.l); p.p(3 + i, yy + 1, OK.w); p.p(3 + i, yy + 2, OK.c); }
      continue;
    }
    p.r(2, y, 28, 1, OK.h); p.r(14, y, 16, 1, OK.l); p.r(2, y + 1, 28, 1, OK.w); p.r(2, y + 2, 28, 1, OK.c);
  }
  // posts
  for (const x of [0, 29]) { p.r(x, 3, 3, RACK_D - 4, OK.o); p.r(x + (x ? 0 : 1), 4, 2, RACK_D - 6, OK.m); p.r(x + (x ? 0 : 1), 4, 1, RACK_D - 6, x ? OK.w : OK.l); }
  p.p(1, 15, FE.l); p.p(30, 15, FE.m); p.p(1, 24, FE.l); p.p(30, 24, FE.m);
}

export const SANCTUM_PROP_ART: Record<string, PropArt> = {
  collector: collectorArt("whole"), collector_cracked: collectorArt("cracked"), collector_broken: collectorArt("broken"),
  manacrystal: reserveCrystal(FULL, "whole"), manacrystal_cracked: reserveCrystal(FAINT, "cracked"), manacrystal_broken: reserveCrystal(DEAD, "broken"),
  conduit, conduit_broken,

  // ---- the artificery's charger: a crystal held upright between two bronze horns on a stepped foot. It took a blow when the
  // vault shook: the east horn is snapped, the crystal split near its head, and an iron strap holds the foot together.
  manacharger_cracked: (_v, _alt, M) =>
    M(26, 42, (p, r) => {
      cast(p, 2, 39, 22, 3);
      // the foot, with the socket the line runs into at the back and a worn plate for a golem's hand at the front
      p.r(3, 33, 20, 8, BK.o); p.r(4, 34, 18, 2, BK.h); p.r(4, 34, 9, 1, BK.g); p.r(4, 36, 18, 4, BK.d); p.r(4, 36, 3, 4, BK.m); p.r(19, 36, 3, 4, BK.x);
      p.r(5, 28, 16, 6, BK.o); p.r(6, 29, 14, 4, BK.m); p.r(6, 29, 14, 1, BK.h); p.r(6, 30, 3, 3, BK.l); p.r(17, 30, 3, 3, BK.x);
      p.r(9, 35, 8, 5, AU.o); p.r(10, 36, 6, 3, AU.d); p.r(10, 36, 6, 1, AU.l); p.gp(12, 37, FULL.h); p.gp(13, 37, FULL.l); p.gp(12, 38, FULL.m); p.gp(13, 38, FULL.m);
      // the strap, and the split it holds
      p.line(18, 33, 20, 39, BK.o); p.r(16, 31, 6, 2, FE.o); p.r(17, 31, 4, 1, FE.l); p.p(20, 31, RU.l);
      // the ring the crystal is seated in
      p.r(6, 25, 14, 4, AU.o); p.r(7, 26, 12, 2, AU.m); p.r(7, 26, 5, 1, AU.g); p.r(12, 26, 5, 1, AU.l); p.r(16, 27, 3, 1, AU.d);
      crystal(p, r, 13, 26, 9, 22, 0, FULL, 0.72, 3);
      for (const [x, y] of [[14, 7], [14, 8], [13, 9], [13, 10], [14, 11], [15, 12], [14, 13], [14, 14]]) p.p(x, y, FULL.o);
      p.p(15, 9, FULL.g); p.p(16, 12, FULL.h);
      // the horns: the west one whole, curling in over the crystal; the east one a stump, its end on the floor
      const horn = (at: readonly (readonly [number, number])[], dark: boolean) => {
        for (const [x, y] of at) p.r(x - 1, y, 4, 1, AU.o);
        for (const [x, y] of at) { p.p(x, y, dark ? AU.m : AU.h); p.p(x + 1, y, dark ? AU.d : AU.m); }
      };
      horn([[5, 25], [4, 24], [3, 23], [3, 22], [2, 21], [2, 20], [2, 19], [2, 18], [2, 17], [2, 16], [2, 15], [3, 14], [3, 13], [4, 12], [5, 11], [6, 10]], false);
      p.p(7, 9, AU.g); p.p(6, 9, AU.l);
      horn([[19, 25], [20, 24], [21, 23], [21, 22], [22, 21], [22, 20]], true);
      p.p(22, 19, AU.g); p.p(23, 18, AU.l);
      p.r(20, 40, 5, 2, AU.o); p.r(20, 40, 4, 1, AU.l);
      // what jumps the gap the broken horn left
      p.gp(20, 16, FULL.g); p.gp(19, 14, FULL.h); p.gp(21, 17, FULL.l);
    }),

  // ---- the core bench: a black stone table with a channel of mana let into it, and the cradle a core is cut in
  corebench: (_v, _alt, M) =>
    M(32, 34, (p) => {
      cast(p, 1, 31, 30, 3);
      for (const x of [2, 24]) { p.r(x, 25, 6, 8, BK.o); p.r(x + 1, 26, 4, 6, BK.d); p.r(x + 1, 26, 1, 6, BK.l); p.r(x + 4, 26, 1, 6, BK.x); }
      p.r(8, 27, 16, 3, BK.o); p.r(8, 28, 16, 1, BK.d);
      p.r(0, 14, 32, 13, BK.o); p.r(1, 15, 30, 8, BK.m); p.r(1, 15, 30, 1, BK.g); p.r(1, 16, 5, 7, BK.l); p.r(25, 16, 6, 7, BK.d);
      p.r(1, 23, 30, 3, BK.x); p.r(1, 23, 14, 1, BK.l);
      // the channel, from the table's edge to the cradle
      p.r(12, 20, 5, 6, BK.o); p.r(13, 20, 1, 6, AU.m); p.r(16, 20, 1, 6, AU.d); for (let y = 20; y < 26; y++) { p.gp(14, y, y % 3 ? FULL.l : FULL.g); p.gp(15, y, FULL.m); }
      // the cradle: an iron ring on four claws, with a blank dome half cut in it
      p.r(8, 12, 14, 8, FE.o); p.r(9, 13, 12, 6, FE.d); p.r(9, 13, 12, 1, FE.h); p.r(9, 13, 1, 6, FE.l); p.r(10, 18, 10, 1, FE.m);
      p.r(11, 9, 8, 9, FULL.o); p.r(12, 8, 6, 1, FULL.o); p.r(12, 10, 6, 7, FULL.d); p.r(12, 10, 3, 4, FULL.m); p.r(12, 9, 5, 1, FULL.l); p.p(12, 10, FULL.h);
      p.gp(14, 12, FULL.g); p.gp(15, 12, FULL.h); p.gp(14, 13, FULL.h); p.gp(15, 13, FULL.l); p.gp(14, 14, FULL.l); p.p(17, 11, FULL.h); p.p(16, 15, FULL.l);
      for (const x of [8, 20]) { p.r(x, 10, 2, 4, FE.o); p.p(x, 10, FE.g); p.p(x, 11, FE.l); }
      // the lens on its arm, swung over the work
      p.r(27, 4, 2, 12, FE.o); p.r(27, 4, 1, 12, FE.l); p.r(20, 3, 9, 2, FE.o); p.r(20, 3, 8, 1, FE.h);
      p.r(16, 2, 6, 5, AU.o); p.r(17, 2, 4, 1, AU.h); p.r(17, 3, 4, 3, "#5a7f92"); p.r(17, 3, 2, 1, "#c4e8ef"); p.r(17, 6, 4, 1, AU.d);
      // two empty collars and a tray of chips
      for (const x of [2, 5]) { p.r(x, 17, 4, 4, FE.o); p.r(x + 1, 17, 2, 1, FE.g); p.p(x, 18, FE.l); p.p(x + 3, 18, FE.m); p.r(x + 1, 18, 2, 2, BK.c); }
      p.r(23, 18, 7, 4, OK.o); p.r(24, 19, 5, 2, OK.m); p.p(24, 19, FAINT.h); p.p(26, 20, FAINT.l); p.p(27, 19, "#c43a4a"); p.p(28, 20, FAINT.g);
    }),

  managauge: (_v, _alt, M) =>
    M(22, 36, (p) => {
      cast(p, 1, 33, 20, 3);
      // the desk: a black stone block with a sloped top, and three levers for the lines
      p.r(1, 22, 20, 13, BK.o);
      p.r(2, 27, 18, 7, BK.d); p.r(2, 27, 3, 7, BK.m); p.r(16, 27, 4, 7, BK.x); p.r(2, 33, 18, 1, BK.c);
      p.r(6, 28, 9, 5, BK.o); p.r(7, 29, 7, 3, BK.x); p.r(7, 29, 7, 1, BK.c); p.p(10, 30, AU.d); p.p(11, 30, AU.m);
      p.r(2, 23, 18, 4, BK.l); p.r(2, 23, 18, 1, BK.g); p.r(12, 24, 8, 3, BK.m); p.r(2, 26, 18, 1, BK.m);
      for (const [x, up] of [[4, 1], [8, 0], [12, 1]] as const) { p.r(x, 24, 2, 2, BK.o); p.r(x, up ? 21 : 25, 1, 3, AU.l); p.p(x, up ? 20 : 27, AU.g); p.p(x + 1, up ? 22 : 26, AU.d); }
      p.r(15, 24, 4, 2, PA.d); p.r(15, 24, 4, 1, PA.l);
      // the dial, on its post: brass rim, a face that has gone brown, the glass cracked across and the needle at rest
      p.r(9, 16, 4, 7, FE.o); p.r(10, 16, 1, 7, FE.l); p.r(11, 16, 1, 7, FE.d);
      const R = 8, cx = 10.5, cy = 8.5;
      for (let y = 0; y < 18; y++) for (let x = 0; x < 22; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > R + 0.6) continue;
        const lit = -(x - cx) - (y - cy);
        p.p(x, y, d > R - 0.5 ? OUT : d > R - 2 ? (lit > 3 ? AU.h : lit > -3 ? AU.m : AU.d) : d > R - 2.9 ? "#2b2316" : lit > 4 ? "#a4977a" : "#8d8166");
      }
      for (let k = 0; k < 7; k++) { const a = Math.PI * (0.82 + (k * 1.36) / 6); p.p(Math.round(cx + Math.cos(a) * 4.6), Math.round(cy + Math.sin(a) * 4.6), k > 4 ? FULL.m : "#3a3020"); }
      p.line(10, 9, 7, 11, "#5e1a12"); p.p(10, 9, AU.g); p.p(11, 9, AU.d);
      p.line(7, 4, 11, 7, "#d8d2c0"); p.line(11, 7, 10, 12, "#d8d2c0"); p.line(11, 7, 15, 9, "rgba(220,214,196,0.6)");
      web(p, [[3, 14, 0.28], [4, 15, 0.2], [17, 15, 0.24], [16, 16, 0.18]]);
    }),

  // ---- the stores: 0 stripped to the boards, 1 with what nobody wanted left on it, 2 with a shelf pulled down
  storerack: (v, _alt, M) =>
    M(32, RACK_D, (p, r) => {
      rackFrame(p, v === 2);
      if (v === 0) web(p, [[4, 7, 0.34], [5, 7, 0.26], [6, 8, 0.24], [4, 8, 0.28], [5, 9, 0.22], [4, 10, 0.2], [27, 16, 0.26], [26, 17, 0.2], [27, 18, 0.18]]);
      if (v === 1) {
        // a cracked crock, a coil of rope, an empty box
        p.r(5, 9, 6, 5, "#241009"); p.r(6, 10, 4, 4, "#8e4c33"); p.r(6, 10, 1, 4, "#b86a4a"); p.r(6, 9, 4, 1, "#c98464"); p.p(8, 11, "#241009"); p.p(8, 12, "#241009");
        p.r(19, 18, 9, 5, "#1f160c"); p.r(20, 19, 7, 3, "#8c7448"); p.r(20, 19, 7, 1, "#b49a66"); p.r(20, 21, 7, 1, "#6a5632"); p.r(22, 20, 3, 1, "#1f160c");
        p.r(6, 26, 9, 5, OK.o); p.r(7, 27, 7, 4, OK.m); p.r(7, 27, 7, 1, OK.l); p.r(8, 28, 5, 2, OK.c);
        p.r(17, 12, 7, 2, "#3b2f22"); p.r(17, 12, 7, 1, "#6d5a40");
      }
      if (v === 2) {
        for (const [x, y, w] of [[8, 29, 5], [15, 30, 4], [21, 28, 6]] as const) { p.r(x, y, w, 2, "#6c3623"); p.r(x, y, w, 1, "#b16648"); }
        web(p, [[4, 7, 0.3], [5, 8, 0.24], [4, 9, 0.2]]);
      }
      for (let i = 0; i < 5; i++) p.p(4 + ((r() * 24) | 0), 2 + ((r() * 2) | 0), "rgba(214,204,184,0.35)");
    }),

  storerack_fallen: (v, _alt, M) =>
    M(36, 24, (p, r) => {
      cast(p, 1, 20, 34, 3);
      p.flip = v === 1; if (v === 1) p.ox = 36;
      // on its face, seen from behind: two long posts, the shelves edge on between them, one of them out and broken
      p.r(1, 6, 34, 15, "rgba(0,0,0,0.42)");
      for (const x of [8, 17, 27]) { p.r(x - 1, 6, 4, 14, OK.o); p.r(x, 7, 2, 12, OK.w); p.r(x, 7, 1, 12, OK.l); }
      for (const [y, c] of [[4, 0], [17, 1]] as const) {
        p.r(1, y, 34, 4, OK.o); p.r(2, y + 1, 32, 2, c ? OK.m : OK.w); p.r(2, y + 1, 32, 1, c ? OK.l : OK.h);
        for (const x of [9, 18, 28]) p.p(x, y + 1, FE.l);
        for (let i = 0; i < 6; i++) p.r(4 + ((r() * 26) | 0), y + 2, 3, 1, OK.d);
      }
      // back boards, sprung
      for (const [x0, y0, x1, y1] of [[10, 9, 17, 7], [19, 13, 27, 15], [2, 12, 8, 14]]) { p.line(x0, y0 + 1, x1, y1 + 1, OK.o); p.line(x0, y0, x1, y1, OK.h); }
      // splintered ends
      p.r(33, 0, 2, 5, OK.o); p.r(33, 1, 1, 4, OK.s); p.p(34, 3, OK.l); p.p(0, 5, OK.s); p.p(0, 18, OK.s);
      p.r(12, 21, 7, 2, OK.o); p.r(12, 21, 6, 1, OK.l); p.r(24, 22, 5, 1, OK.m);
    }),

  sack_burst: (_v, _alt, M) =>
    M(18, 10, (p, r) => {
      // slit down one side, and trodden about: what was in it is dust and husks
      for (let i = 0; i < 46; i++) p.p(2 + ((r() * 15) | 0), 4 + ((r() * 6) | 0), ["#a8946a", "#8a764e", "#c0ae84", "#6e5c3a"][(r() * 4) | 0]);
      p.r(1, 2, 10, 6, "#241a0e"); p.r(2, 3, 8, 4, "#7e6c48"); p.r(2, 3, 7, 1, "#a8925f"); p.r(2, 6, 8, 1, "#5a4a30");
      p.r(4, 4, 5, 2, "#1d150b"); p.p(3, 4, "#bca676"); p.p(9, 5, "#a8925f"); p.r(0, 4, 2, 3, "#241a0e"); p.p(1, 5, "#8e7a50");
      p.r(5, 1, 4, 2, "#241a0e"); p.r(6, 1, 2, 1, "#9e8a5e");
    }),

  // ---- the garden
  gardenspring: (_v, _alt, M) =>
    M(52, 38, (p, r) => {
      cast(p, 3, 35, 46, 3);
      // the rock it comes out of, dark and running wet
      for (let y = 0; y < 26; y++) for (let x = 6; x < 46; x++) {
        const d = Math.hypot((x - 26) / 20, (y - 26) / 26);
        if (d > 1 - (r() < 0.3 ? 0.03 : 0)) continue;
        const k = r();
        p.p(x, y, d > 0.95 ? OUT : (x - 26) * 0.6 + (y - 14) < -6 ? (k < 0.2 ? ST.l : ST.m) : k < 0.16 ? ST.x : ST.d);
      }
      for (const [x, y, w] of [[13, 9, 7], [30, 7, 8], [11, 16, 6], [35, 15, 7], [22, 4, 6]] as const) { p.r(x, y, w, 1, ST.h); p.r(x, y + 1, w, 1, ST.c); }
      // the cleft, and the water falling clear out of it
      p.r(22, 9, 8, 5, OUT); p.r(23, 10, 6, 4, "#0a0d12"); p.r(23, 13, 6, 1, "#3f6f80");
      for (let y = 14; y < 26; y++) for (let x = 24; x < 28; x++) p.p(x, y, (x + ((y * 3) >> 1)) % 4 === 0 ? "#dff4f8" : x === 24 ? "#5c93a6" : (y + x) % 3 ? "#8fc2d0" : "#73aabb");
      p.p(23, 17, "#4c8092"); p.p(28, 20, "#4c8092");
      // the basin: a long trough of dressed stone with a worn front lip
      p.r(2, 22, 48, 14, ST.o);
      p.r(3, 23, 46, 2, ST.g); p.r(3, 24, 46, 1, ST.l); p.r(3, 25, 2, 6, ST.h); p.r(47, 25, 2, 6, ST.m);
      p.r(5, 25, 42, 5, "#16303c");
      for (let x = 5; x < 47; x++) for (let y = 25; y < 30; y++) { const k = r(); p.p(x, y, y === 25 ? "#0f222b" : k < 0.08 ? "#a9d6e0" : k < 0.3 ? "#3d7486" : k < 0.55 ? "#2c5a6b" : "#214857"); }
      p.r(21, 26, 10, 1, "#c4e8ef"); p.r(19, 27, 3, 1, "#8fc2d0"); p.r(30, 27, 4, 1, "#8fc2d0"); p.r(23, 28, 6, 1, "#73aabb");
      p.r(3, 30, 46, 2, ST.h); p.r(3, 30, 20, 1, ST.g); p.r(3, 32, 46, 3, ST.d); p.r(3, 32, 3, 3, ST.l); p.r(3, 34, 46, 1, ST.x);
      for (const x of [12, 21, 31, 40]) p.r(x, 32, 1, 3, ST.c);
      p.r(17, 30, 9, 1, ST.m); // the lip worn down by buckets
      // the notch it runs out by, into the channel
      p.r(24, 30, 5, 6, "#16303c"); p.r(25, 30, 3, 6, "#5c93a6"); p.p(25, 32, "#c4e8ef"); p.p(27, 34, "#c4e8ef");
      // moss and cress
      for (const [x, y, w] of [[3, 29, 5], [40, 30, 7], [9, 21, 8], [34, 21, 9], [3, 34, 6], [42, 33, 6]] as const) for (let i = 0; i < w; i++) { p.p(x + i, y, [MS.m, MS.l, MS.d, MS.h][(r() * 4) | 0]); if (r() < 0.5) p.p(x + i, y + 1, MS.d); }
    }),

  // great caps, that nobody has picked back for twenty years
  bigcap: (v, _alt, M) =>
    M(26, 32, (p, r) => {
      p.flip = v === 1; if (v === 1) p.ox = 26;
      p.r(5, 30, 16, 2, "rgba(0,0,0,0.34)");
      // stalk: pale, thick at the foot, ringed
      for (let y = 12; y < 31; y++) {
        const w = y > 26 ? 8 : y > 20 ? 6 : 5, x = 12 - (w >> 1) + (y < 18 ? 1 : 0);
        p.r(x - 1, y, w + 2, 1, "#1c2a28"); p.r(x, y, w, 1, "#8fa99c"); p.p(x, y, "#c3d6ca"); p.p(x + 1, y, "#adc4b7"); p.r(x + w - 2, y, 2, 1, "#5f766c");
      }
      p.r(8, 19, 10, 2, "#1c2a28"); p.r(9, 19, 8, 1, "#a9c0b4");
      // the gills, lit from inside
      p.r(3, 12, 20, 4, "#12302c");
      for (let x = 4; x < 22; x++) { p.gp(x, 13, x % 2 ? "#5fe6cf" : "#2a9d8a"); if (x > 5 && x < 20) p.gp(x, 14, x % 2 ? "#36b8a2" : "#1c7466"); }
      // the cap
      for (let y = 0; y < 13; y++) {
        const w = Math.round(12.4 * Math.sqrt(Math.max(0, 1 - ((12.5 - y) / 13) ** 2)));
        p.r(13 - w, y, w * 2, 1, "#0e2a27");
        for (let x = 13 - w + 1; x < 13 + w - 1; x++) { const k = (x - 13) / 12 + (y - 6) / 12; p.gp(x, y, k < -0.55 ? "#56d8c2" : k < 0 ? "#2f9f8d" : k < 0.55 ? "#1f7a6b" : "#165a50"); }
      }
      for (const [x, y, w] of [[8, 4, 3], [14, 2, 2], [16, 7, 3], [6, 9, 2], [11, 9, 2]] as const) { p.g(x, y, w, 1, "#b6fff2"); p.g(x, y + 1, w, 1, "#6cecd6"); }
      // young ones at the foot
      p.r(4, 27, 1, 4, "#9cbcb0"); p.g(3, 26, 3, 1, "#3cc6ae"); p.gp(4, 25, "#a6ffee");
      p.r(20, 26, 1, 5, "#9cbcb0"); p.g(18, 25, 4, 1, "#2cb49c"); p.gp(19, 24, "#8efce6");
      for (let i = 0; i < 6; i++) p.p(6 + ((r() * 14) | 0), 30, MS.m);
    }),

  // caps that dried where they stood
  fungushusk: (v, _alt, M) =>
    M(16, 13, (p) => {
      p.r(2, 11, 12, 2, "rgba(0,0,0,0.26)");
      const cap = (x: number, y: number, w: number, foot: number) => {
        p.r(x + (w >> 1), y + 2, 1, foot - y - 2, "#5f5444"); p.p(x + (w >> 1) - 1, foot - 1, "#4a4034");
        p.r(x, y, w, 3, "#1e1812"); p.r(x + 1, y, w - 2, 1, "#8a785e"); p.r(x + 1, y + 1, w - 2, 1, "#665742"); p.p(x + 2, y + 1, "#3a3024"); p.p(x + w - 1, y + 2, "#665742");
      };
      if (v === 1) { cap(7, 4, 7, 12); cap(1, 7, 5, 12); p.r(10, 11, 4, 1, "#665742"); p.r(10, 10, 3, 1, "#8a785e"); }
      else { cap(2, 3, 7, 12); cap(9, 6, 6, 12); p.line(5, 11, 8, 12, "#5f5444"); }
    }),

  // ---- the head of the quarry: a timbered shaft under a hoist frame, its rope rotted through
  quarrypit: (_v, _alt, M) =>
    M(58, 66, (p, r) => {
      cast(p, 2, 62, 54, 4);
      // the back legs of the frame and the ladder stand behind the mouth
      const leg = (x: number, y0: number, y1: number, w: number, dx: number) => {
        for (let y = y0; y < y1; y++) { const x0 = Math.round(x + (dx * (y - y0)) / (y1 - y0)); p.p(x0 - 1, y, OK.o); p.p(x0 + w, y, OK.o); p.r(x0, y, w, 1, OK.m); p.p(x0, y, OK.h); p.p(x0 + w - 1, y, OK.d); if (y % 9 === 4) p.p(x0 + 1, y, OK.d); }
      };
      leg(13, 10, 36, 3, -3); leg(42, 10, 36, 3, 3);
      // the kerb of cut blocks round the mouth
      p.r(2, 32, 54, 32, ST.o);
      p.r(3, 33, 52, 5, ST.h); p.r(3, 33, 52, 1, ST.g); p.r(3, 37, 52, 1, ST.d);
      p.r(3, 38, 6, 20, ST.l); p.r(3, 38, 1, 20, ST.h); p.r(49, 38, 6, 20, ST.d); p.r(54, 38, 1, 20, ST.x);
      p.r(3, 56, 52, 4, ST.l); p.r(3, 56, 52, 1, ST.g); p.r(3, 60, 52, 3, ST.d); p.r(3, 62, 52, 1, ST.x);
      for (const x of [14, 25, 35, 46]) { p.r(x, 33, 1, 5, ST.x); p.r(x + 3, 56, 1, 7, ST.x); }
      for (const y of [44, 51]) { p.r(3, y, 6, 1, ST.x); p.r(49, y - 2, 6, 1, ST.c); }
      // down into the dark: the far wall catches a little light, then nothing
      p.r(9, 38, 40, 18, OUT);
      for (let y = 38; y < 55; y++) for (let x = 10; x < 48; x++) {
        const k = y - 38; if (k > 9) continue;
        const c = [58, 54, 58].map((q) => Math.round(q * Math.max(0, 1 - k / 9) * (0.75 + r() * 0.3)));
        p.p(x, y, x % 11 === 3 || k % 5 === 4 ? "#0b0910" : `rgb(${c[0]},${c[1]},${c[2]})`);
      }
      // the ladder, going down, a rung out
      for (const x of [14, 20]) { p.r(x, 31, 2, 20, OK.o); p.r(x, 31, 1, 12, OK.l); p.r(x, 43, 1, 5, OK.d); }
      for (const y of [33, 37, 45]) { p.r(15, y, 6, 1, y < 40 ? OK.h : OK.d); p.r(15, y + 1, 6, 1, OK.o); }
      // the front legs, the head beam and the wheel
      leg(7, 6, 60, 4, -3); leg(47, 6, 60, 4, 3);
      p.r(2, 3, 54, 7, OK.o); p.r(3, 4, 52, 5, OK.m); p.r(3, 4, 52, 1, OK.s); p.r(3, 5, 52, 1, OK.l); p.r(3, 8, 52, 1, OK.d);
      for (const x of [9, 48]) { p.r(x - 1, 4, 3, 5, FE.d); p.p(x, 5, FE.h); p.p(x, 7, FE.m); }
      for (let y = 0; y < 14; y++) for (let x = 22; x < 37; x++) { const d = Math.hypot(x - 29, y - 7); if (d <= 7 && d > 6) p.p(x, y, FE.o); else if (d <= 6 && d > 4) p.p(x, y, x + y < 34 ? FE.h : x + y < 39 ? FE.m : RU.w); else if (d <= 4 && d > 3) p.p(x, y, FE.o); else if (d <= 1.6) p.p(x, y, FE.l); else if (d <= 3 && (x === 29 || y === 7)) p.p(x, y, RU.m); }
      // the rope: over the wheel, and an arm's length below it frayed through
      p.r(23, 8, 1, 14, "#9c8456"); p.r(24, 8, 1, 14, "#5e4c2c"); p.p(22, 22, "#b89e6c"); p.p(24, 22, "#b89e6c"); p.p(23, 23, "#9c8456"); p.p(21, 24, "#7c683e"); p.p(25, 24, "#7c683e");
      // the rest of the coil where it fell, and dust
      p.r(36, 57, 9, 3, "#3a2f1c"); p.r(37, 57, 7, 1, "#b89e6c"); p.r(37, 58, 7, 1, "#7c683e"); p.r(39, 58, 3, 1, "#3a2f1c");
      stoneChip(p, 27, 57, 6, 5); stoneChip(p, 5, 58, 5, 5);
    }),
};
