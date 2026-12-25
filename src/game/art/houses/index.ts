// A whole building, painted once from its row in content/town.ts (or content/villages.ts) and kept. Presentation only.
//
// Seen the way the halls' walls are: from the south and above. The bottom 32 px of the footprint are the street front;
// everything above is roof. The painting is a little larger than the footprint (PAD), so that eaves can overhang, a
// gabled roof can taper away at the back, and a doorstep can stand out into the street: a house that stops dead at the
// edge of its tiles reads as a crate. What shows of its own tiles past the roof is bare ground (tiles.ts: TV.HOUSE).
//
// In order: the shade it stands in, the front (walls.ts), its openings (openings.ts), its goods (goods.ts), then the roof
// over the top of all that (roofs.ts), and whatever stands on the roof.
import { chimneyPx, dormerPx, FRONT_H, roofH, UPWIN, WIN, type Building } from "../../content/town";
import { hash2, mulberry, shade } from "../../util";
import { GD, IR } from "../palette";
import { Raster } from "../raster";
import { css, footing, mul, noise, OAK, OUT, PAD, type C3 } from "./kit";
import { dormer, eaveDrop, eaveLine, gableRise, overhang, roofEW, roofNS, stack, stackShade } from "./roofs";
import { doorAt, upperWindow, windowAt } from "./openings";
import { dressWall, STONE, wallOf } from "./walls";
import { hangGoods } from "./goods";

export { PAD } from "./kit";

/** Tower: a paved platform inside its battlements, a hatch down, and a corbelled parapet over an ashlar front. */
function towerTop(p: Raster, W: number, RH: number, seed: number) {
  const s = [140, 134, 124] as C3;
  for (let y = 0; y < RH + 4; y++) for (let x = 0; x < W; x++) {
    const row = Math.floor(y / 7), sh = x + (row & 1 ? 5 : 0), k = hash2(Math.floor(sh / 10), row, seed), joint = y % 7 === 6 || sh % 10 === 9;
    const c = joint ? mul(s, 0.42) : mul(s, (0.6 + k * 0.14) * (y % 7 === 0 ? 1.16 : 1) * (0.92 + noise(x, y, 13, 11, seed) * 0.16));
    p.dot(x, y, c[0], c[1], c[2]);
    if (!joint && noise(x, y, 11, 9, seed + 3) > 0.7 && hash2(x, y, 5) < 0.3) p.p(x, y, "#4e6a34");
  }
  p.tone(4, 5, W - 8, 2, 0.6); p.tone(4, 7, W - 8, 2, 0.8); p.tone(4, 5, 3, RH - 8, 0.7);
  // the hatch
  p.r((W >> 1) - 7, 13, 14, 12, OUT); p.r((W >> 1) - 6, 14, 12, 10, "#5b3d24"); for (let i = 0; i < 12; i += 4) { p.r((W >> 1) - 6 + i, 14, 1, 10, "#93704a"); p.r((W >> 1) - 3 + i, 14, 1, 10, "#2a1c12"); }
  p.r((W >> 1) - 6, 16, 12, 1, IR.l); p.r((W >> 1) - 6, 21, 12, 1, IR.l); p.r((W >> 1) + 2, 18, 3, 2, OUT); p.p((W >> 1) + 3, 18, IR.h);
  // the merlons: a lit top, a shaded inner face
  const merlon = (x: number, y: number, w: number, h: number, face: number) => {
    p.r(x, y, w, h + face, OUT); p.r(x + 1, y + 1, w - 2, h - 1, css(mul(s, 1.08))); p.r(x + 1, y + 1, w - 2, 1, css(mul(s, 1.36))); p.r(x + 1, y + 1, 1, h - 1, css(mul(s, 1.24)));
    if (face > 1) { p.r(x + 1, y + h, w - 2, face - 1, css(mul(s, 0.74))); p.r(x + w - 2, y + h, 1, face - 1, css(mul(s, 0.54))); }
  };
  for (let y = 0; y < RH - 4; y += 11) { merlon(0, y, 6, 7, 2); merlon(W - 6, y, 6, 7, 2); }
  for (let x = 0; x < W - 6; x += 12) merlon(x, 0, 8, 5, 2);
  p.r(0, RH + 1, W, 8, OUT); p.r(1, RH + 2, W - 2, 6, css(mul(s, 0.9))); p.r(1, RH + 2, W - 2, 1, css(mul(s, 1.3))); p.r(1, RH + 7, W - 2, 1, css(mul(s, 0.55)));
  for (let x = 9; x < W; x += 13) p.r(x, RH + 3, 1, 4, css(mul(s, 0.55)));
  for (let x = 0; x < W - 6; x += 12) merlon(x, RH - 4, 8, 6, 2);
  // corbels under it
  for (let x = 3; x < W - 3; x += 9) { p.r(x, RH + 9, 5, 4, OUT); p.r(x + 1, RH + 9, 3, 2, css(mul(s, 1.02))); p.r(x + 1, RH + 11, 2, 1, css(mul(s, 0.66))); }
  for (let x = 1; x < W - 1; x++) for (let j = 0; j < 4; j++) p.tone(x, RH + 9 + j, 1, 1, 0.56 + j * 0.12);
}
function towerFront(p: Raster, b: Building, W: number, y0: number) {
  const s = STONE[b.tint % STONE.length];
  // arrow loops splayed wide on the outside, and the Throne's colours between them
  for (const x of [11, W - 13]) { p.r(x - 2, y0 + 14, 6, 13, shade(s, 0.6)); p.r(x - 1, y0 + 14, 4, 13, shade(s, 0.4)); p.r(x, y0 + 15, 2, 11, "#0c0a0e"); p.r(x - 2, y0 + 19, 6, 2, "#0c0a0e"); p.r(x + 3, y0 + 14, 1, 13, shade(s, 1.3)); }
  const cx = W >> 1;
  p.r(cx - 6, y0 + 9, 12, 2, OUT); p.r(cx - 5, y0 + 9, 10, 1, GD.l);
  for (let i = -5; i < 5; i++) { const n = 14 + Math.min(4, Math.abs(i + 0.5)) * 0.9; for (let j = 0; j < n; j++) p.p(cx + i, y0 + 11 + j, j > n - 2 ? OUT : i === -5 || i === 4 ? GD.m : shade("#8e2430", [1, 1.2, 1.3, 1.08, 0.9, 1, 1.1, 0.86, 0.76, 1][i + 5] * (1.1 - j / 50))); }
  for (const [i, j] of [[-1, 2], [0, 2], [-1, 7], [0, 7], [-3, 4], [-3, 5], [2, 4], [2, 5], [-2, 3], [1, 3], [-2, 6], [1, 6]]) p.p(cx + i, y0 + 12 + j, GD.l); p.r(cx - 1, y0 + 16, 2, 2, "#fff0c0");
  p.tone(cx + 5, y0 + 11, 2, 14, 0.72);
}

/** The labour golems' stands: an open-fronted shed of numbered bays, each with a standing slab worn into two hollows. */
function bays(p: Raster, W: number, RH: number) {
  const y0 = RH, H = RH + FRONT_H, n = Math.max(2, Math.round(W / 40)), bw = W / n;
  // the back wall, deep in shade, and a floor of rammed earth coming out into the light
  for (let y = y0; y < H; y++) for (let x = 0; x < W; x++) {
    const wall = y < y0 + 20, k = wall ? 0.34 + (y - y0) * 0.011 : 0.52 + (y - y0 - 20) * 0.04;
    const c = wall ? mul([96, 74, 52], k * (x % 6 === 5 ? 0.5 : 0.86 + hash2(Math.floor(x / 6), 3, 161) * 0.3)) : mul([104, 86, 64], k * (0.86 + hash2(x >> 1, y, 162) * 0.26));
    p.dot(x, y, c[0], c[1], c[2]);
  }
  for (let i = 0; i < n; i++) {
    const mid = Math.round(i * bw + bw / 2);
    // a yoke on its hook, a chain, and the slab with two feet worn into it
    p.r(mid - 11, y0 + 9, 10, 3, OUT); p.r(mid - 10, y0 + 9, 8, 1, "#8c6640"); p.p(mid - 11, y0 + 12, "#573a22"); p.p(mid - 2, y0 + 12, "#573a22");
    for (let k = 0; k < 9; k++) p.p(mid + 7, y0 + 8 + k, k & 1 ? IR.l : IR.d); p.r(mid + 6, y0 + 17, 3, 2, IR.h);
    p.r(mid - 13, H - 11, 26, 10, OUT); p.r(mid - 12, H - 10, 24, 6, "#7c766a"); p.r(mid - 12, H - 10, 24, 1, "#a8a296"); p.r(mid - 12, H - 4, 24, 2, "#504b44"); p.r(mid - 12, H - 4, 24, 1, "#6e685e");
    for (const x of [mid - 9, mid + 2]) { p.r(x, H - 9, 7, 4, "#4a4640"); p.r(x, H - 9, 7, 1, "#2e2a28"); p.r(x + 1, H - 5, 6, 1, "#9a9488"); }
  }
  p.r(0, y0 + 2, W, 8, OUT); p.r(0, y0 + 3, W, 5, OAK.m); p.r(0, y0 + 3, W, 1, OAK.g); p.r(0, y0 + 4, W, 1, OAK.l); p.r(0, y0 + 7, W, 1, OAK.d);
  for (let x = 5; x < W; x += 9) p.r(x, y0 + 5, 4, 1, OAK.d);
  // tally strokes burnt pale into the lintel: bay one, two, three...
  for (let i = 0; i < n; i++) { const mid = Math.round(i * bw + bw / 2); p.r(mid - 8, y0 + 3, 16, 5, "#2e2016"); for (let k = 0; k <= i; k++) { p.r(mid - Math.round(i * 1.5) + k * 3 - 1, y0 + 4, 1, 3, "#ecdfb8"); } }
  for (let i = 0; i <= n; i++) {
    const px = Math.min(W - 6, Math.max(0, Math.round(i * bw) - 3));
    p.r(px, y0 + 2, 6, FRONT_H - 2, OUT); p.r(px + 1, y0 + 3, 4, FRONT_H - 6, OAK.m); p.r(px + 1, y0 + 3, 1, FRONT_H - 6, OAK.g); p.r(px + 2, y0 + 3, 1, FRONT_H - 6, OAK.l); p.r(px + 4, y0 + 3, 1, FRONT_H - 6, OAK.d);
    p.r(px + 1, y0 + 14, 4, 2, IR.d); p.r(px + 1, y0 + 14, 4, 1, IR.h); p.r(px, H - 5, 6, 5, OUT); p.r(px + 1, H - 4, 4, 3, "#8a847a"); p.r(px + 1, H - 4, 4, 1, "#beb8aa");
  }
}

/** A house going up: joists seen from above with boards going down over them, bare studs along the street on a new footing. */
function site(p: Raster, W: number, H: number, RH: number) {
  const NEW = { o: OUT, d: "#6e563a", m: "#8e7250", l: "#a88a62", h: "#c4a67c" };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = 0.8 + hash2(x >> 1, y >> 1, 171) * 0.3; p.dot(x, y, 44 * k, 36 * k, 30 * k); }
  const beam = (x: number, y: number, w: number, h: number) => { p.r(x - 1, y - 1, w + 2, h + 2, OUT); p.r(x, y, w, h, NEW.m); if (w > h) { p.r(x, y, w, 1, NEW.h); p.r(x, y + h - 1, w, 1, NEW.d); } else { p.r(x, y, 1, h, NEW.h); p.r(x + w - 1, y, 1, h, NEW.d); } p.tone(x + 1, y + h + 1, w, 1, 0.6); };
  for (let x = 9; x < W - 6; x += 9) beam(x, 4, 3, RH - 6);
  // the first of the floor
  for (let y = 7, k = 0; y < RH * 0.6; y += 5, k++) { const w = Math.round(W * (0.4 + hash2(k, 7, 172) * 0.2)), f = 0.86 + hash2(k, 3, 78) * 0.28; p.r(4, y, w, 5, OUT); p.r(4, y, w - 1, 4, shade("#94785a", f)); p.r(4, y, w - 1, 1, shade("#b89a74", f)); for (let i = 5; i < w; i += 9) p.p(4 + i, y + 2, "#4a3420"); }
  beam(1, 1, W - 2, 4); beam(1, 1, 4, RH - 2); beam(W - 5, 1, 4, RH - 2); beam(1, RH - 2, W - 2, 4);
  for (const [x, y] of [[1, 1], [W - 6, 1], [(W >> 1) - 2, 1]]) { p.r(x, y, 5, 5, OUT); p.r(x + 1, y + 1, 3, 3, NEW.h); p.p(x + 2, y + 2, "#5b3d24"); }
  // a ladder across the joists, a mallet and a scatter of shavings
  for (const x of [W - 32, W - 24]) { p.r(x - 1, 12, 4, 34, OUT); p.r(x, 13, 2, 32, "#93704a"); p.r(x, 13, 1, 32, "#c09a68"); }
  for (let y = 16; y < 44; y += 5) { p.r(W - 30, y, 6, 2, OUT); p.r(W - 30, y, 6, 1, "#a8825a"); }
  p.r(20, RH - 14, 9, 4, OUT); p.r(21, RH - 13, 4, 2, "#93704a"); p.r(25, RH - 14, 4, 4, "#7a5634"); p.r(25, RH - 14, 4, 1, "#b08a5a");
  for (let i = 0; i < 26; i++) p.p(12 + hash2(i, 1, 173) * 40, 12 + hash2(i, 2, 173) * (RH - 20), i & 1 ? "#e4c890" : "#c8a468");
  // the street side
  const y0 = RH;
  p.r(0, y0 + 2, W, FRONT_H - 2, "#1a1614");
  for (let x = 1; x < W - 2; x += 10) { p.r(x - 1, y0 + 2, 5, FRONT_H - 9, OUT); p.r(x, y0 + 2, 3, FRONT_H - 9, NEW.m); p.r(x, y0 + 2, 1, FRONT_H - 9, NEW.h); p.r(x + 2, y0 + 2, 1, FRONT_H - 9, NEW.d); }
  for (const y of [y0 + 1, y0 + 12]) { p.r(0, y - 1, W, 5, OUT); p.r(0, y, W, 3, NEW.m); p.r(0, y, W, 1, NEW.h); p.r(0, y + 2, W, 1, NEW.d); }
  for (const s of [0, 1]) for (let i = 0; i < 12; i++) { const x = s ? W - 4 - i : 3 + i, y = y0 + 24 - i; p.p(x, y, NEW.h); p.p(x + 1, y, NEW.m); p.p(x + 2, y, OUT); }
  p.r(0, H - 9, W, 9, OUT);
  for (let j = 0; j < 2; j++) for (let x = j ? -5 : 0, k = 0; x < W; x += 11, k++) { const f = 0.88 + hash2(k, j, 79) * 0.24, xx = Math.max(0, x), w = Math.min(W, x + 10) - xx; p.r(xx, H - 8 + j * 4, w, 3, shade("#a8a296", f)); p.r(xx, H - 8 + j * 4, w, 1, shade("#d0cabc", f)); }
}

export function paintHouse(b: Building): Raster {
  const W = b.w * 16, H = b.h * 16, RH = roofH(b), seed = b.x * 7 + b.y * 13 + b.w, r = mulberry(b.x * 131 + b.y * 17 + b.w);
  const p = new Raster(W + PAD.l + PAD.r, H + PAD.t + PAD.b, PAD.l, PAD.t);
  // where it meets the ground
  [0.46, 0.32, 0.2, 0.1].forEach((a, j) => p.r(-1 - j, H + j, W + 3 + j * 2, 1, `rgba(8,6,10,${a})`));
  for (let i = 0; i < 5; i++) p.r(W + i, Math.round(RH * 0.45) + i * 2, 1, H - Math.round(RH * 0.45) - i, `rgba(8,6,10,${(0.4 - i * 0.075).toFixed(3)})`);
  if (b.wall === "frame") { site(p, W, H, RH); return p; }
  if (b.wall === "tower") {
    const wall = wallOf(b, RH, RH, H, seed);
    for (let y = RH; y < H; y++) for (let x = 0; x < W; x++) { const c = wall.at(x, y); p.dot(x, y, c[0], c[1], c[2]); }
    for (let x = 0; x < W; x++) for (let j = 0; j < 8; j++) if (noise(x, j, 9, 5, seed + 9) > 0.5 && hash2(x, j, 7) < 0.14 + j * 0.07) p.p(x, H - 8 + j, ["#3e5e2a", "#527636", "#2e4a22"][(hash2(x, j, 8) * 3) | 0]);
    towerTop(p, W, RH, seed); towerFront(p, b, W, RH);
    p.r(0, 0, 1, H, OUT); p.r(W - 1, 0, 1, H, OUT); p.r(0, 0, W, 1, OUT); p.tone(W - 4, RH + 9, 3, FRONT_H - 9, 0.8);
    footing(p, r, 0, W, H, 0.3, []);
    return p;
  }

  const y0 = RH, gabled = b.ridge === "ns", top = gabled ? y0 - gableRise(b, RH) - 2 : y0 - 2, door = b.door?.col ?? -9, hauler = b.door?.kind === "hauler";
  const wide = (b.door ? { plain: 12, double: 20, hauler: 28 }[b.door.kind ?? "plain"] : 0) / 2 + 5, dx = door * 16 + (hauler ? 16 : 8);
  /** The heads of the upper windows: thatch lifts over them. */
  const brows = b.low ? [] : [...Array(b.w).keys()].filter((c) => b.win?.includes(c) || c === door).map((c) => c * 16 + 8 + (c === door && hauler ? 8 : 0));
  let tone: C3 = [106, 102, 94];
  if (b.wall === "bays") bays(p, W, RH);
  else {
    const wall = wallOf(b, top, y0, H, seed);
    tone = wall.tone;
    for (let y = top; y < H; y++) for (let x = 0; x < W; x++) { const c = wall.at(x, y); p.dot(x, y, c[0], c[1], c[2]); }
    dressWall(p, r, b, W, top, y0, H, wall.tone, seed);
    if (gabled) attic(p, b, W, y0, top);
    for (const c of b.win ?? []) windowAt(p, r, b, c * 16 + 8, y0 + WIN.top, [!!b.win?.includes(c - 1), !!b.win?.includes(c + 1)]);
    if (b.door) doorAt(p, b, dx, H);
    // Over the door too, painted last: a stone door's head reaches up to the eave and would bury the pane the builder
    // lights. A hauler door is as tall as both storeys, so it has no window over it.
    for (const cx of brows) if (!(hauler && cx === dx)) upperWindow(p, b, cx, y0 + UPWIN.top);
    hangGoods(p, r, b, W, y0, H);
    // the corners: lit on the west, turning away on the east
    p.tone(W - 3, y0, 3, FRONT_H, 0.8); p.tone(W - 6, y0, 3, FRONT_H, 0.92);
    p.r(0, y0, 1, FRONT_H, OUT); p.r(W - 1, y0, 1, FRONT_H, OUT);
  }
  // rainwater goods, on the houses that can pay for lead
  if (b.light === "rune" && !gabled) {
    const y = RH + eaveDrop(b) + 1;
    p.r(-overhang(b) + 1, y, W + overhang(b) * 2 - 2, 2, "#7a8490"); p.r(-overhang(b) + 1, y, W + overhang(b) * 2 - 2, 1, "#a8b4c0"); p.r(-overhang(b) + 1, y + 2, W + overhang(b) * 2 - 2, 1, OUT);
    p.r(W - 6, y + 1, 5, 4, OUT); p.r(W - 5, y + 1, 3, 3, "#8c98a4"); p.r(W - 5, y + 4, 3, H - y - 6, OUT); p.r(W - 5, y + 4, 2, H - y - 7, "#6c7682"); p.r(W - 5, y + 4, 1, H - y - 7, "#a8b4c0"); for (const j of [12, 20]) p.r(W - 6, y + j, 5, 1, "#4c535c");
  }
  if (gabled) roofNS(p, b, W, RH, seed); else { roofEW(p, b, W, RH, seed, brows); eaveLine(p, b, W, RH, brows); }
  if (!gabled) for (const c of b.dormers ?? []) { const d = dormerPx(b, c); dormer(p, b, d.x - b.x * 16, d.y - b.y * 16, seed + c, tone); }
  const ch = chimneyPx(b);
  if (ch) { const cx = ch.x - b.x * 16, ty = ch.y - b.y * 16; stackShade(p, cx, ty + 17, RH); stack(p, b, cx, ty); }
  footing(p, r, 1, W - 1, H, b.stilts ? 0.2 : 0.34, b.door ? [[dx - wide - 1, dx + wide + 1]] : []);
  if (b.stilts) for (let x = 2; x < W - 2; x++) if (Math.abs(x - dx) > wide + 3 && r() < 0.13) { const h = 4 + ((r() * 6) | 0); p.r(x, H - h, 1, h + 2, r() < 0.5 ? "#5c7a3a" : "#7a8a46"); p.p(x, H - h, "#a8a45a"); }
  return p;
}

/** What is in the point of a gable: a loft door on a barn, an owl hole in fieldstone, a small window in the rest. */
function attic(p: Raster, b: Building, W: number, y0: number, top: number) {
  const cx = W >> 1, y = Math.round(y0 - (y0 - top) * 0.46);
  if (b.id === "bee_house" || b.id === "bell") return; // (they carry their sign there: goods.ts)
  if (b.wall === "rubble" || b.wall === "log") { p.r(cx - 3, y - 2, 6, 7, OUT); p.r(cx - 2, y - 3, 4, 9, OUT); p.r(cx - 2, y - 1, 4, 5, "#0c0a0e"); p.r(cx - 3, y + 5, 6, 1, "#a8a08c"); return; }
  upperWindow(p, b, cx, y - 2);
}

/**
 * What of its painting is house, pixel by pixel (the lighting reads it: view/shadows.ts, art/tiles.ts). A roof is not
 * its footprint: its eaves hang out over the ground beside it, and the far corners of a ridge running away from the
 * street fall short of it and show the ground behind.
 */
export interface HouseShape {
  /** The painting's size (PAD larger than the footprint on every side), and per pixel 0 (not house), 2 (front) or 3 (roof): shadows.ts RECV. */
  w: number; h: number; cls: Uint8Array;
  /** Per column of the footprint: how far below the footprint's top edge the house begins (px; its full height where nothing is painted). */
  back: Int16Array;
}
function shapeOf(p: Raster, b: Building): HouseShape {
  const W = b.w * 16, H = b.h * 16, front = PAD.t + roofH(b), cls = new Uint8Array(p.w * p.h), back = new Int16Array(W).fill(H);
  // (what is painted fainter than this is the shade it throws at its foot, not the house: Raster.has)
  for (let i = 0; i < cls.length; i++) if (p.d[i * 4 + 3] > 200) cls[i] = i >= front * p.w ? 2 : 3;
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (cls[(y + PAD.t) * p.w + x + PAD.l]) { back[x] = y; break; }
  return { w: p.w, h: p.h, cls, back };
}

const built = new Map<string, { c: HTMLCanvasElement; shape: HouseShape }>();
function house(b: Building) {
  let k = built.get(b.id);
  if (!k) { const p = paintHouse(b); built.set(b.id, (k = { c: p.canvas(), shape: shapeOf(p, b) })); }
  return k;
}
/** A building's painting, PAD larger than its footprint on every side; drawn once and kept. */
export const houseCanvas = (b: Building): HTMLCanvasElement => house(b).c;
/** What of that painting is house (kept with it). */
export const houseShape = (b: Building): HouseShape => house(b).shape;
