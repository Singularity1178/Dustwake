// What goes on wheels along the roads, and the tents people carry with them (presentation). Sculpted form by form
// (art/sculpt.ts), in the same light as the people and the beasts that go with them.
//
// A wagon is seen from the side (facing right, mirrored for left), from behind as it goes up the screen and from the front
// as it comes down. Its wheels turn by the ground it covers. What it carries shows (content/travel.ts: LoadArt), and how
// much of it: it is loaded and unloaded in plain sight. Nobody is painted on it: whoever drives is a sprite of their own,
// lifted onto the bench (content/mounts.ts, view/actors.ts), and what pulls it is beastArt.ts's, in front of its pole or
// between its shafts.
import { Pen } from "./util";
import { Sculpt, drawRuns, ramp, type Ramp, type Runs } from "./art/sculpt";
import type { LoadArt, RigId } from "./content/travel";
import type { Actor } from "./world/world";

export interface RigPose {
  what: RigId | "tent";
  view: "side" | "front" | "back";
  /** Facing left (side view only). */
  flip: boolean;
  /** How far its wheels have turned: 0..3. */
  spin: number;
  load: LoadArt | null;
  /** How much of its load is on it: 0 none, 3 all. A tent: how much of it is up. */
  full: 0 | 1 | 2 | 3;
  /** Which paint, which canvas. */
  look: number;
  /** The Throne's: crimson and gold. */
  throne: boolean;
  /** Nothing in front of it: the pole or the shafts are down on the ground. */
  parked: boolean;
  /** Its lanterns are lit. */
  lamp: boolean;
  /** Somebody is inside (a carriage). */
  inside: boolean;
}

/** Ground covered in a quarter of the way from one spoke to the next (px). */
export const PER_SPIN = 1.5;

/** A wagon or a tent as the sim has it (sim/travel.ts), as a picture. `Actor.phase` of a wagon is the ground its wheels have covered. */
export function rigPose(a: Actor): RigPose {
  const R = a.rig!, tent = R.what === "tent";
  return {
    what: R.what, view: tent || a.facing === "left" || a.facing === "right" ? "side" : a.facing === "up" ? "back" : "front", flip: a.facing === "left",
    spin: tent ? 0 : ((Math.floor(a.phase / PER_SPIN) % 4) + 4) % 4, load: tent || !R.full ? null : R.load ?? null, full: Math.max(0, Math.min(3, Math.round(R.full))) as RigPose["full"],
    look: R.look, throne: !!R.throne, parked: !!R.parked, lamp: !!R.lamp, inside: !!R.inside,
  };
}
/** Where its lantern hangs over the ground (px from where it stands): the middle of the light it gives. */
export const lampAt = (o: RigPose) => (o.view === "side" ? { x: (o.what === "wagon" ? 19 : o.what === "carriage" ? 12 : 6) * (o.flip ? -1 : 1), y: -5 } : { x: o.view === "front" ? 6 : 0, y: o.view === "front" ? 6 : -18 });

const WOODS = [ramp("#8d6038"), ramp("#7c5c40"), ramp("#9a6c3e"), ramp("#6e5038")];
const CANVAS = [ramp("#dcd0b2"), ramp("#c6bda8"), ramp("#cfb98c"), ramp("#b7bca4")], CRIMSON = ramp("#8a1c24"), GOLD = ramp("#d8ac48");
const PAINT = [ramp("#31543f"), ramp("#2f4568"), ramp("#63304a"), ramp("#4a3a34")];
const IRON = ramp("#6a707a"), LEATHER = ramp("#4b2f1e"), ROPE = "#b79a68", DARK = "#241a1c", HOLLOW = "#33262a", BRASS = "#e0b84a", BRASS_D = "#9a7428";
const LAMP = { hot: "#fff0b0", mid: "#ffc060" };

/** A wheel seen from the side: an iron tyre, eight spokes and a hub, the light on its upper left. */
function wheel(s: Sculpt, cx: number, cy: number, r: number, spin: number, wood: Ramp, far = false) {
  const d0 = far ? -1 : 0, tone = (k: number) => Math.max(0, Math.min(4, k + d0));
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), lit = (-dx - dy) / (r * 1.4);
    if (d > r + 0.3) continue;
    if (d > r - 0.8) s.px(x, y, IRON[tone(lit > 0.45 ? 2 : lit > -0.2 ? 1 : 0)]);
    else if (d > r - 2) s.px(x, y, wood[tone(lit > 0.3 ? 3 : lit > -0.3 ? 2 : 1)]);
    else if (d < 1.9) s.px(x, y, d < 0.9 ? IRON[tone(3)] : wood[tone(1)]);
    else {
      const a = ((Math.atan2(dy, dx) - spin * (Math.PI / 16)) / (Math.PI / 4)) % 1, off = Math.min(Math.abs(a), 1 - Math.abs(a)) * (Math.PI / 4) * d;
      if (off < 0.56) s.px(x, y, wood[tone(lit > 0 ? 3 : 2)]);
    }
  }
}
/** The same wheel edge on. */
function wheelEnd(s: Sculpt, x: number, r: number, spin: number, wood: Ramp) {
  s.block(x, -2 * r, 3, 2 * r, wood, { group: 70 });
  for (let y = -2 * r; y < 0; y++) { s.px(x - (x < 0 ? 1 : -3), y, IRON[y < -r ? 2 : 1]); if ((y + spin + 40) % 4 === 0) s.tint(x + 1, y, -1); }
  s.rect(x < 0 ? x - 2 : x + 3, -r - 1, 2, 2, wood[1]);
}
const lantern = (s: Sculpt, x: number, y: number, lit: boolean) => {
  s.px(x, y - 1, "#4a4a52"); for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s.px(x + dx, y + dy, lit ? (dx ? LAMP.mid : LAMP.hot) : "#8a8468", true, lit);
  s.px(x, y + 2, "#4a4a52"); s.px(x + 1, y + 2, "#3a3a42"); s.px(x + 1, y - 1, "#3a3a42");
};

// ---------------------------------------------------------------- what is on it
/** A load between columns `x0` and `x1`, standing on row `y` (its lowest), `full` thirds of it. */
function cargo(s: Sculpt, load: LoadArt, x0: number, x1: number, y: number, full: number, group = 30) {
  if (!full) return;
  const w = x1 - x0 + 1, cut = (n: number) => Math.ceil((n * full) / 3);
  /** As many as fit side by side in a course, then fewer on top of them. */
  const stack = (bw: number, bh: number, courses: number, draw: (x: number, y: number, k: number) => void) => {
    const spots: [number, number][] = [];
    for (let c = 0; c < courses; c++) { const n = Math.max(1, Math.floor(w / bw) - c), from = x0 + (w - n * bw) / 2; for (let i = 0; i < n; i++) spots.push([Math.round(from + i * bw), y - c * bh]); }
    spots.slice(0, cut(spots.length)).forEach(([a, b], k) => draw(a, b, k));
  };
  switch (load) {
    case "bales": stack(9, 7, 2, (x, b, k) => { const c = ramp(k % 3 === 1 ? "#cfc4a8" : "#e2d8c0"); s.loft(b - 6, [[x + 1, x + 7], [x, x + 8], [x, x + 8], [x, x + 8], [x, x + 8], [x, x + 8], [x + 1, x + 7]], c, { group: group + k }); for (let j = 0; j < 7; j++) { s.px(x + 2, b - j, ROPE); s.px(x + 6, b - j, "#97804f"); } s.tint(x + 4, b - 4, -1); }); break;
    case "sacks": stack(7, 5, 3, (x, b, k) => { const c = ramp(["#c4b288", "#b6a47c", "#cfbf98"][k % 3]); s.ball(x + 3, b - 2.6, 3.6, 3, c, { group: group + k }); s.mark(x + 3, b - 5, c, -2); s.mark(x + 4, b - 5, c, -2); s.px(x + 3, b - 6, c[3]); s.px(x + 5, b - 6, c[2]); s.tint(x + 2, b - 2, -1); s.tint(x + 5, b - 1, -1); }); break;
    case "barrels": stack(7, 9, 2, (x, b, k) => { const c = ramp(k % 2 ? "#82552f" : "#93643a"); s.loft(b - 8, [[x + 1, x + 5], [x, x + 6], [x, x + 6], [x, x + 6], [x, x + 6], [x, x + 6], [x, x + 6], [x, x + 6], [x + 1, x + 5]], c, { group: group + k }); for (const r of [7, 2]) for (let i = 0; i <= 6; i++) s.px(x + i, b - r, i < 3 ? "#9aa0a8" : "#62676f"); s.px(x + 3, b - 8, c[1]); }); break;
    case "crates": stack(9, 8, 2, (x, b, k) => { const c = ramp(["#9c7444", "#8a6640", "#ac8450"][k % 3]); s.block(x, b - 7, 9, 8, c, { group: group + k }); for (let i = 0; i < 9; i++) { s.tint(x + i, b - 4, -1); s.px(x + i, b - 7, c[3]); } s.line(x + 1, b, x + 7, b - 6, c[1], true); s.px(x, b - 7, IRON[2]); s.px(x + 8, b - 7, IRON[1]); s.px(x, b, IRON[1]); s.px(x + 8, b, IRON[1]); }); break;
    case "chest": for (let k = 0; k < Math.min(full, w > 18 ? 2 : 1); k++) { const x = x0 + 1 + k * 12, c = ramp("#6a4226"); s.loft(y - 8, [[x + 1, x + 9], [x, x + 10], [x, x + 10], [x, x + 10], [x, x + 10], [x, x + 10], [x, x + 10], [x, x + 10], [x, x + 10]], c, { group: group + k }); for (const i of [2, 8]) for (let j = 0; j < 9; j++) s.px(x + i, y - j, j > 5 ? "#aab0ba" : "#747a84"); for (let i = 0; i <= 10; i++) s.px(x + i, y - 5, "#5a6068"); s.px(x + 5, y - 5, BRASS); s.px(x + 5, y - 4, BRASS_D); } break;
    case "bolts": stack(w > 20 ? 13 : w, 4, 3, (x, b, k) => { const c = ramp(["#a8484a", "#4a6a94", "#c8a04c", "#5e8058", "#8a5a84", "#d8ccb0"][k % 6]), e = x + (w > 20 ? 12 : w - 1); s.limb(x + 1, b - 1.6, e - 1, b - 1.6, 2, 2, c, { group: group + k }); s.px(x, b - 2, c[4]); s.px(x, b - 1, c[3]); s.px(x + 1, b - 2, "#4a3626"); }); break;
    case "hides": for (let k = 0; k < full * 3; k++) { const c = ramp(["#8a6038", "#6a4a34", "#a07a4c", "#5c443a", "#94785c"][k % 5]), a = x0 + ((k * 5) % 3), e = x1 - ((k * 7) % 4); s.block(a, y - k * 1 - 1 - Math.floor(k / 2), e - a + 1, 2, c, { group: group + k }); if (k % 2) s.px(e + 1, y - k - Math.floor(k / 2), c[1]); } break;
    case "timber": for (let k = 0; k < full * 2 + 1; k++) { const c = ramp(k % 2 ? "#a87c48" : "#bc9058"), b = y - 1 - Math.floor(k / 2) * 3 - (k % 2), over = w > 20 ? 9 : 0; s.limb(x0 - over + (k % 3), b, x1 + 2 - (k % 2), b, 1.3, 1.3, c, { group: group + k }); if (over) { s.px(x0 - over + (k % 3) - 1, b, "#e4cc9a"); s.px(x0 - over + (k % 3) - 1, b - 1, "#d2b47e"); } } break;
    case "reeds": for (let k = 0; k < full * 2; k++) { const c = ramp(k % 2 ? "#b8a660" : "#a3944f"), b = y - 1.6 - Math.floor(k / 2) * 3.6, d = (k % 2) * 2, over = w > 20 ? 6 : 1; s.limb(x0 - over + d, b, x1 + over - d, b - 0.6, 2.2, 1.7, c, { group: group + k }); for (let x = x0 - over; x < x1 + over; x += 3) s.tint(x + (k % 3), Math.round(b), -1); s.px(x0 + (w >> 2), Math.round(b) - 1, "#6e5a30"); s.px(x0 + (w >> 2), Math.round(b), "#6e5a30"); s.px(x1 - (w >> 2), Math.round(b) - 1, "#6e5a30"); s.px(x1 - (w >> 2), Math.round(b), "#6e5a30"); } break;
    case "hay": { const c = ramp("#d0ae50"), h = full * 4.2; s.ball((x0 + x1) / 2, y - h * 0.8, w / 2 + 1, h, c, { group }); s.ball((x0 + x1) / 2 - 3, y - h * 1.3, w / 3.2, h * 0.7, c, { group }); for (let k = 0; k < full * 12; k++) { const x = x0 + ((k * 7) % w), r = Math.round(y - 1 - ((k * 5) % Math.max(2, h * 1.7))); s.tint(x, r, k % 2 ? 1 : -1); s.tint(x + 1, r, k % 2 ? 1 : -1); } for (const x of [x0 + 1, x1 - 2, x0 + (w >> 1)]) s.line(x, y - h, x - 2, y - h - 2, c[3]); break; }
    case "baskets": stack(8, 6, 2, (x, b, k) => { const c = ramp("#ab8450"); s.loft(b - 5, [[x, x + 7], [x, x + 7], [x, x + 7], [x, x + 7], [x + 1, x + 6], [x + 1, x + 6]], c, { group: group + k }); for (let j = 1; j < 6; j += 2) for (let i = 1; i < 7; i += 2) s.tint(x + i + ((j >> 1) & 1), b - 5 + j, -1); const top = ["#7ca048", "#e0c46a", "#d8d0bc", "#c05a48"][k % 4]; for (let i = 1; i < 7; i++) s.px(x + i, b - 6 - (i & 1 && k % 2 ? 1 : 0), i & 1 ? top : ramp(top)[3]); }); break;
    case "house": { // all they own: a mattress rolled on top of it, a chair with its legs in the air, a pot
      const c = ramp("#7c5636");
      s.block(x0 + 1, y - 7, Math.min(10, w - 2), 8, c, { group }); for (const j of [5, 2]) for (let i = 2; i < 9; i++) s.px(x0 + 1 + i, y - j, i === 5 ? BRASS : c[1]);
      if (full > 1) { s.ball(x1 - 4, y - 3, 4.4, 3.6, ramp("#6c7a94"), { group: group + 1 }); s.px(x1 - 3, y - 7, "#c8ccd8"); s.px(x1 - 5, y - 4, "#98a4bc"); }
      if (full > 2) {
        s.limb(x0 + 2, y - 10, x1 - 5, y - 10, 2.6, 2.6, ramp("#d6cab0"), { group: group + 2 }); for (let x = x0 + 1; x < x1 - 4; x += 3) for (let j = 0; j < 5; j++) s.px(x, y - 12 + j, "#8a5a54");
        for (const [x, t] of [[x1 - 6, -16], [x1 - 1, -15]]) s.line(x, y + t, x, y - 7, "#5c3e26", true); s.line(x1 - 6, y - 9, x1 - 1, y - 9, "#7a5434", true); s.line(x1 - 6, y - 12, x1 - 1, y - 12, "#5c3e26", true);
        s.ball(x0 + 3, y - 14, 2.4, 1.8, ramp("#4e525c"), { group: group + 3 });
      }
      break;
    }
  }
}

// ---------------------------------------------------------------- a covered wagon
function wagonSide(s: Sculpt, o: RigPose) {
  const wood = WOODS[o.look % WOODS.length], cloth = o.throne ? CRIMSON : CANVAS[(o.look >> 2) % CANVAS.length], run = WOODS[1];
  wheel(s, -10, -8, 7, o.spin, wood, true); wheel(s, 13, -7, 6, o.spin, wood, true);
  // the pole the team is either side of
  if (o.parked) s.limb(17, -9, 36, -1.4, 1, 0.7, run, { group: 2 }); else s.limb(17, -9, 37, -11, 1, 0.7, run, { group: 2 });
  s.block(-16, -11, 33, 2, WOODS[3], { group: 3 });
  // the box: boards swept up at either end
  s.loft(-19, [[-21, -17]], wood, { group: 5 }); s.loft(-19, [[13, 18]], wood, { group: 5 });
  s.loft(-18, [[-21, 18], [-20, 18], [-20, 17], [-19, 17], [-19, 16], [-18, 16], [-17, 15]], wood, { group: 5 });
  for (const y of [-16, -13]) for (let x = -20; x <= 17; x++) s.tint(x, y, -1);
  for (const x of [-14, -5, 4, 12]) for (let y = -18; y < -11; y++) s.mark(x, y, WOODS[3], 0);
  if (o.throne) for (let x = -20; x <= 17; x++) s.mark(x, -18, GOLD);
  // canvas over its hoops, lacing out over the ends
  const H = 19, top = -37;
  for (let j = 0; j <= H; j++) {
    const k = j / H, a = Math.round(-20 + (j === 0 ? 4 : j === 1 ? 2 : j === 2 ? 1 : 0) + k * 2), b = Math.round(13 - (j === 0 ? 4 : j === 1 ? 2 : j === 2 ? 1 : 0) - k * 3);
    s.loft(top + j, [[a, b]], cloth, { group: 8, bias: j < 3 ? 1 : j < 9 ? 0 : -1 });
  }
  for (const x of [-14, -7, 0, 7]) for (let j = 1; j <= H; j++) { s.tint(x, top + j, -1); s.tint(x + 1, top + j, j < 12 ? 1 : 0); if (j > 4 && j % 5 === 0) s.tint(x + 3, top + j, -1); }
  for (let x = -18; x <= 9; x += 4) { s.px(x, top + H, ROPE); s.px(x, top + H + 1, ROPE); }
  for (let j = 2; j <= H - 1; j++) { s.tint(-19 + Math.round((j / H) * 2), top + j, 1); s.px(Math.round(12 - (j / H) * 3) + 1, top + j, j < 4 ? cloth[2] : HOLLOW); }
  if (o.throne) { for (let x = -18; x <= 10; x++) s.mark(x, top + H - 1, GOLD); crest(s, -4, -28); }
  // the bench and its footboard, a bucket behind, a lantern before
  s.block(11, -20, 6, 2, wood, { group: 9 }); s.limb(17, -18, 21, -13, 1, 0.9, wood, { group: 9 });
  s.block(-24, -13, 4, 5, WOODS[2], { group: 9 }); s.px(-24, -11, IRON[2]); s.px(-21, -11, IRON[1]); s.px(-22, -14, IRON[1]); s.px(-22, -15, IRON[1]);
  lantern(s, 19, -24, o.lamp); s.px(19, -26, "#5a4030"); s.px(18, -26, "#5a4030");
  wheel(s, -11, -7, 7, o.spin, wood); wheel(s, 12, -6, 6, o.spin, wood);
}
/** The Throne's sun, in gold. */
function crest(s: Sculpt, x: number, y: number) {
  for (const [dx, dy] of [[0, -4], [0, 4], [-4, 0], [4, 0], [-3, -3], [3, -3], [-3, 3], [3, 3]]) s.px(x + dx, y + dy, GOLD[2]);
  s.ball(x, y, 2.2, 2.2, GOLD, { group: 12 }); s.px(x - 1, y - 1, "#ffe9a8");
}
function wagonEnd(s: Sculpt, o: RigPose) {
  const wood = WOODS[o.look % WOODS.length], cloth = o.throne ? CRIMSON : CANVAS[(o.look >> 2) % CANVAS.length], back = o.view === "back";
  if (!back) s.limb(0, -9, 0, o.parked ? 14 : 12, 1, 0.8, WOODS[1], { group: 80 });
  for (const x of [-14, 12]) wheelEnd(s, x, back ? 7 : 6, o.spin, wood);
  s.block(-11, -11, 23, 3, WOODS[3], { group: 3 });
  // the vault of the canvas going away up the screen, hoop behind hoop
  for (let j = 0; j < 13; j++) { const w = [7, 9, 11, 12, 12, 13][Math.min(5, j)]; s.loft(-48 + j, [[-w, w]], cloth, { group: 7, bias: j < 2 ? 0 : 1 }); }
  for (const y of [-44, -40]) for (let x = -12; x <= 12; x++) s.tint(x, y + (Math.abs(x) > 9 ? 1 : 0), -1);
  // its near end, an arch: gathered close behind, open in front
  for (let j = 0; j < 19; j++) { const w = [8, 10, 11, 12, 13][Math.min(4, j)]; s.loft(-36 + j, [[-w, w]], cloth, { group: 8, bias: j > 13 ? -1 : 0 }); }
  const rx = back ? 5.2 : 9.6, ry = back ? 5.2 : 8.4, cy = back ? -27 : -25;
  for (let y = -36; y < -17; y++) for (let x = -12; x <= 12; x++) {
    const d = (x / rx) ** 2 + ((y - cy) / ry) ** 2;
    if (d <= 1) s.px(x, y, d > 0.72 ? DARK : HOLLOW);
    else if (back && d < 3 && (Math.round((Math.atan2(y - cy, x) / Math.PI) * 9) & 1)) s.tint(x, y, -1); // puckered to its cord
  }
  if (back && o.load && o.full) { const c = ramp(o.load === "bales" ? "#e2d8c0" : o.load === "bolts" ? "#a8484a" : o.load === "chest" ? "#6a4226" : o.load === "barrels" ? "#8a5c34" : "#b6a47c"); s.ball(-1.5, -24, 2.6, 2.2, c, { group: 9, bias: -1 }); if (o.full > 1) s.ball(2, -23.6, 2.2, 2, c, { group: 10, bias: -1 }); }
  if (o.throne) for (const m of [-1, 1]) for (let y = -32; y < -18; y++) s.mark(m * 12, y, GOLD);
  // the box: a tailboard on its chains, or the bench with the footboard under it
  s.loft(-18, [[-13, 13], [-13, 13], [-13, 13], [-13, 13], [-12, 12], [-12, 12], [-12, 12]], wood, { group: 11 });
  for (let x = -12; x <= 12; x++) { s.tint(x, -15, -1); if (o.throne) s.mark(x, -18, GOLD); }
  if (back) {
    for (const m of [-1, 1]) { s.line(m * 9, -18, m * 9, -12, "#7c828c", true); s.px(m * 9, -13, "#c0c6ce"); }
    s.block(-7, -12, 15, 3, WOODS[2], { group: 13 }); for (let x = -6; x < 7; x++) s.px(x, -12, x % 3 ? "#c8a84c" : "#a88834"); // the feed trough
  } else {
    s.block(-11, -19, 23, 2, WOODS[2], { group: 12 }); s.block(-11, -14, 23, 5, wood, { group: 13 }); for (let x = -10; x <= 10; x++) s.tint(x, -12, -1);
    lantern(s, 12, -25, o.lamp);
  }
}

// ---------------------------------------------------------------- a cart, and a handcart
function cartSide(s: Sculpt, o: RigPose) {
  const hand = o.what === "handcart", wood = WOODS[o.look % WOODS.length], r = hand ? 6 : 8, a = hand ? -10 : -15, b = hand ? 8 : 12, floor = hand ? -9 : -12, tall = hand ? 3 : 5;
  const reach = hand ? 21 : 36, tip = o.parked ? -1.4 : hand ? -11 : -13;
  wheel(s, 0, -r - 1, r, o.spin, wood, true);
  s.limb(b - 4, floor + 1, reach, tip - 0.6, 0.9, 0.7, WOODS[3], { group: 2, bias: -1 }); // the far shaft
  if (o.load) cargo(s, o.load, a + 1, b - (hand ? 1 : 4), floor - 1, o.full, 30);
  s.block(a, floor, b - a + 1, 2, WOODS[3], { group: 50 });
  s.loft(floor - tall, Array.from({ length: tall }, () => [a, b] as [number, number]), wood, { group: 51 });
  for (let x = a; x <= b; x++) { s.tint(x, floor - Math.ceil(tall / 2), -1); s.mark(x, floor - tall, wood, 1); }
  for (let x = a + 2; x < b; x += hand ? 6 : 8) for (let y = floor - tall - 1; y < floor + 1; y++) s.px(x, y, WOODS[3][y < floor - 2 ? 3 : 2]);
  if (!hand) { s.block(b - 4, floor - tall - 1, 5, 2, WOODS[2], { group: 52 }); s.limb(b + 1, floor - 2, b + 4, floor + 2, 0.9, 0.8, wood, { group: 52 }); lantern(s, b - 6, floor + 1, o.lamp); }
  s.limb(b - 4, floor + 2, reach, tip, 1, 0.75, WOODS[1], { group: 60 });
  if (o.parked) s.limb(a + 3, floor + 2, a + 1, -1, 0.8, 0.7, WOODS[3], { group: 60 }); // the prop that keeps it level
  wheel(s, 0, -r, r, o.spin, wood);
}
function cartEnd(s: Sculpt, o: RigPose) {
  const hand = o.what === "handcart", back = o.view === "back", wood = WOODS[o.look % WOODS.length], r = hand ? 6 : 8, w = hand ? 7 : 10, floor = hand ? -9 : -12, tall = hand ? 3 : 5;
  const ends = o.parked ? 12 : hand ? 6 : 12;
  if (!back) for (const m of [-1, 1]) s.limb(m * (w - 3), floor + 1, m * (hand ? 4 : 6), ends, 0.9, 0.7, WOODS[1], { group: 80 });
  else if (!hand) for (const m of [-1, 1]) s.limb(m * (w - 3), floor - 8, m * 6, floor - 22, 0.8, 0.6, WOODS[1], { group: 1 });
  for (const x of [-w - 4, w + 2]) wheelEnd(s, x, r, o.spin, wood);
  // the bed going away up the screen, and what is on it
  s.block(-w, floor - tall - 7, 2 * w + 1, 8, wood, { group: 20 }); for (let x = -w + 2; x <= w - 2; x++) for (let y = floor - tall - 5; y < floor - tall + 1; y++) s.px(x, y, WOODS[3][(x + 40) % 4 ? 1 : 0]);
  if (o.load) cargo(s, o.load, -w + 1, w - 1, floor - 1, o.full, 30);
  s.loft(floor - tall, Array.from({ length: tall + 2 }, () => [-w, w] as [number, number]), wood, { group: 60 });
  for (let x = -w; x <= w; x++) { s.tint(x, floor - Math.ceil(tall / 2), -1); s.mark(x, floor - tall, wood, 1); }
  for (const m of [-1, 1]) for (let y = floor - tall - 1; y < floor + 2; y++) s.px(m * (w - 2), y, WOODS[3][2]);
  if (!back && !hand) { s.block(-w, floor - tall - 1, 2 * w + 1, 2, WOODS[2], { group: 61 }); lantern(s, w - 1, floor - tall - 5, o.lamp); }
}

// ---------------------------------------------------------------- a carriage
function carriageSide(s: Sculpt, o: RigPose) {
  const paint = o.throne ? CRIMSON : PAINT[o.look % PAINT.length], wood = o.throne ? GOLD : WOODS[3], roof = ramp("#2e2a30");
  wheel(s, -14, -9, 8, o.spin, wood, true); wheel(s, 16, -7, 6, o.spin, wood, true);
  if (o.parked) s.limb(18, -8, 36, -1.4, 1, 0.7, WOODS[1], { group: 2 }); else s.limb(18, -8, 37, -11, 1, 0.7, WOODS[1], { group: 2 });
  s.limb(-16, -10, 18, -10, 1, 1, WOODS[3], { group: 3 });
  // slung on leather from two iron springs
  s.line(-18, -10, -18, -19, IRON[1], true); s.line(-18, -19, -13, -15, LEATHER[2], true); s.line(13, -9, 14, -16, IRON[1], true); s.line(14, -16, 11, -14, LEATHER[2], true);
  s.loft(-34, [[-14, 12]], roof, { group: 9 });
  s.loft(-33, [[-15, 13], [-14, 12]], roof, { group: 9 });
  s.loft(-31, [[-13, 11], [-13, 11], [-13, 11], [-13, 11], [-13, 11], [-13, 11], [-14, 12], [-14, 12], [-14, 12], [-14, 12], [-13, 11], [-12, 10], [-11, 9], [-9, 7], [-6, 4]], paint, { group: 8 });
  for (let x = -14; x <= 12; x++) s.mark(x, -24, GOLD, x > 4 ? -1 : 0);
  for (const x of [-5, 4]) for (let y = -31; y < -17; y++) s.mark(x, y, GOLD, -1); // the door
  // windows: a curtain, and the glow of a lamp inside after dark, somebody against it
  for (const [a, b] of [[-11, -7], [-3, 2], [6, 9]] as const) {
    for (let y = -30; y <= -26; y++) for (let x = a; x <= b; x++) s.px(x, y, o.lamp ? (y > -28 ? "#ffcf78" : "#e8a850") : y + x < -28 + b ? "#8fa9b8" : "#62808f", true, o.lamp);
    s.px(a, -30, paint[4]); s.px(b, -30, paint[3]); for (let y = -30; y <= -26; y++) s.px(a, y, o.throne ? "#d8ac48" : "#a04a44");
  }
  if (o.inside) { s.rect(-1, -28, 2, 3, "#5a3c30"); s.px(0, -29, "#3a2622"); s.rect(-9, -28, 2, 3, "#4a3430"); s.px(-9, -29, "#8a5a3a"); }
  s.px(2, -21, BRASS); s.px(3, -21, BRASS_D);
  if (o.throne) crest(s, -1, -20);
  // a trunk strapped on the roof, the box the driver sits on, and its lamp
  s.block(-11, -39, 11, 5, ramp("#7a5230"), { group: 10 }); for (const x of [-9, -3]) for (let y = -39; y < -34; y++) s.px(x, y, "#3a2418"); s.px(-6, -37, BRASS);
  s.block(12, -24, 7, 2, LEATHER, { group: 11 }); s.block(12, -22, 4, 9, paint, { group: 11 }); s.limb(18, -19, 22, -13, 1, 0.9, paint, { group: 11 });
  lantern(s, 12, -29, o.lamp);
  wheel(s, -15, -8, 8, o.spin, wood); wheel(s, 15, -6, 6, o.spin, wood);
}
function carriageEnd(s: Sculpt, o: RigPose) {
  const back = o.view === "back", paint = o.throne ? CRIMSON : PAINT[o.look % PAINT.length], wood = o.throne ? GOLD : WOODS[3], roof = ramp("#2e2a30");
  if (!back) s.limb(0, -8, 0, o.parked ? 14 : 12, 1, 0.8, WOODS[1], { group: 80 });
  for (const x of [-14, 12]) wheelEnd(s, x, back ? 8 : 6, o.spin, wood);
  s.block(-11, -10, 23, 2, WOODS[3], { group: 3 });
  s.loft(-43, [[-8, 8], [-10, 10], [-11, 11], [-11, 11], [-11, 11], [-11, 11], [-11, 11], [-11, 11], [-11, 11], [-12, 12]], roof, { group: 7 });
  s.block(-6, -44, 13, 7, ramp("#7a5230"), { group: 8 }); for (const x of [-3, 4]) for (let y = -44; y < -37; y++) s.px(x, y, "#3a2418");
  s.loft(-33, [[-10, 10], [-10, 10], [-10, 10], [-10, 10], [-10, 10], [-10, 10], [-10, 10], [-11, 11], [-11, 11], [-11, 11], [-11, 11], [-11, 11], [-11, 11], [-11, 11], [-10, 10], [-9, 9], [-8, 8], [-6, 6]], paint, { group: 9 });
  for (let x = -11; x <= 11; x++) s.mark(x, -26, GOLD, x > 3 ? -1 : 0);
  for (let y = -31; y <= -28; y++) for (let x = -4; x <= 4; x++) s.px(x, y, o.lamp ? "#f0b860" : x + y < -30 ? "#8fa9b8" : "#62808f", true, o.lamp);
  if (o.inside) { s.rect(-2, -30, 3, 3, "#5a3c30"); }
  if (back) {
    s.block(-9, -21, 19, 8, ramp("#8a5c38"), { group: 12 }); for (const x of [-5, 5]) for (let y = -21; y < -13; y++) s.px(x, y, "#3a2418"); s.px(0, -18, BRASS); s.px(1, -18, BRASS_D); // the boot
  } else {
    s.block(-10, -24, 21, 2, LEATHER, { group: 12 }); s.block(-10, -22, 21, 5, paint, { group: 13 }); s.block(-9, -16, 19, 6, paint, { group: 14 }); for (let x = -9; x <= 9; x++) s.mark(x, -16, GOLD, -1);
    if (o.throne) crest(s, 0, -18);
  }
  for (const x of [-13, 12]) lantern(s, x, -30, o.lamp);
}

// ---------------------------------------------------------------- a tent
/** Ridge poles and canvas, its mouth to the viewer. `full`: a roll on the ground, pegged out, half up, up. */
function tent(s: Sculpt, o: RigPose) {
  const c = o.throne ? CRIMSON : CANVAS[o.look % CANVAS.length], c2 = o.throne ? GOLD : ramp(["#a04a44", "#4a6a7a", "#6a7a44", "#8a6a3c"][(o.look >> 2) % 4]), pole = WOODS[1];
  if (o.full === 0) { s.limb(-9, -3, 9, -3, 2.8, 2.8, c, { group: 1 }); for (const x of [-5, 5]) for (let y = -6; y < 0; y++) s.px(x, y, ROPE); s.limb(-10, -7, 10, -6.4, 0.8, 0.8, pole, { group: 2 }); return; }
  if (o.full === 1) { s.loft(-8, [[-12, 12], [-13, 13], [-14, 14], [-15, 15], [-16, 16], [-16, 16], [-17, 17], [-17, 17]], c, { group: 1 }); for (let x = -12; x <= 12; x += 6) for (let y = -7; y < 0; y += 2) s.tint(x, y, -1); s.limb(-14, -4, 12, -7, 0.9, 0.9, pole, { group: 2 }); for (const x of [-18, 18]) { s.px(x, -1, "#8a6a42"); s.px(x, -2, "#a8845a"); } return; }
  // a ridge running away up the screen: both slopes and the far gable first (the near one's outline, carried back), then the near gable
  const H = o.full === 2 ? 14 : 23, deep = o.full === 2 ? 5 : 9, half = 17, sag = o.full === 2 ? 3 : 0;
  const wide = (k: number) => Math.round(1 + Math.max(0, Math.min(1, k)) * half);
  for (let j = 0; j < H + deep; j++) s.loft(-H - deep + j, [[-wide(j / H), wide(j / H)]], c, { group: 3, bias: 1 });
  for (let j = 0; j < H + deep; j++) for (let x = 1; x <= wide(j / H); x++) s.tint(x, -H - deep + j, -1); // the lee side
  for (let k = 1; k < 3; k++) for (let j = 2; j < H; j++) { const w = wide((j - 1) / H), y = -H - Math.round((deep * k) / 3) + j; s.tint(-w, y, -1); s.tint(w, y, -1); } // its seams
  for (let j = 0; j < H; j++) s.loft(-H + j, [[-wide(j / H), wide(j / H)]], c, { group: 4 });
  for (let j = 0; j < H; j++) for (let x = 1; x <= wide(j / H); x++) s.tint(x, -H + j, -1);
  for (let k = 0; k < deep; k++) s.px(0, -H - k, c[4]);
  for (let x = -half; x <= half; x++) s.mark(x, -2, c2, x > 0 ? -1 : 0);
  // the mouth: flaps tied back, dark inside, a blanket
  if (o.full === 3) {
    for (let j = 6; j < H; j++) { const w = Math.round(((j - 6) / (H - 6)) * 7); for (let x = -w; x <= w; x++) s.px(x, -H + j, j > H - 4 ? "#3e2f30" : x < -w + 2 ? "#4a3a38" : HOLLOW); }
    for (let x = -5; x <= 5; x++) s.px(x, -1, x & 1 ? c2[1] : c2[2]); for (let x = -4; x <= 4; x++) s.px(x, -2, c2[2]);
    for (const m of [-1, 1]) { s.limb(m * 1, -H + 6, m * 8, -2, 0.8, 1.4, c, { group: 5, bias: m < 0 ? 1 : 0 }); s.px(m * 6, -7, ROPE); }
  }
  s.line(0, -H - 1 + sag, 0, -H + 5, pole[2], true); s.px(0, -H - 2, pole[3]);
  for (const m of [-1, 1]) { s.line(m * 15, -4, m * 20, -1, ROPE); s.px(m * 20, -1, "#a8845a"); s.px(m * 20, -2, "#8a6a42"); }
  if (o.lamp && o.full === 3) { s.px(0, -13, "#5a4030"); lantern(s, 0, -12, true); }
}

// ---------------------------------------------------------------- the cache and the draw call
const cache = new Map<string, Runs>();
export function rigSprite(o: RigPose): Runs {
  const flip = o.view === "side" && o.flip && o.what !== "tent", key = `${o.what}|${o.view}|${+flip}|${o.spin}|${o.load ?? "-"}|${o.full}|${o.look}|${+o.throne}${+o.parked}${+o.lamp}${+o.inside}`;
  let r = cache.get(key);
  if (!r) {
    if (cache.size > 1500) cache.clear();
    const s = new Sculpt(80, 68, 40, 51);
    s.flip = flip;
    const side = o.view === "side";
    if (o.what === "tent") tent(s, o);
    else if (o.what === "wagon") (side ? wagonSide : wagonEnd)(s, o);
    else if (o.what === "carriage") (side ? carriageSide : carriageEnd)(s, o);
    else (side ? cartSide : cartEnd)(s, o);
    cache.set(key, (r = s.finish().runs()));
  }
  return r;
}
/** Wheels at (x, y). */
export function drawRig(p: Pen, x: number, y: number, o: RigPose) { p.ox = x; p.oy = y; p.flip = false; drawRuns(p, rigSprite(o)); }
