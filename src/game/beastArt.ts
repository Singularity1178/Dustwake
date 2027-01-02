// Working beasts: horses, mules, oxen and cattle, sculpted form by form (art/sculpt.ts) the way the deer and the wolves are
// (wildlifeArt.ts, whose gaits they walk with). Presentation only: the pose is read from the sim's state (sim/travel.ts).
//
// What a beast is there for shows on it. TACK: a halter to be led by, a saddle and its blanket, the collar and traces of a
// team (an ox has a yoke), or a pack saddle with the load roped on either side. Nobody is ever painted on its back: whoever
// rides is a sprite of their own, lifted into the saddle (view/actors.ts, docs/sim/riding.md).
import { Pen } from "./util";
import { Sculpt, drawRuns, ramp, type Ramp, type Runs } from "./art/sculpt";
import { hash01 } from "./content/daycycle";
import type { BeastId, LoadArt } from "./content/travel";
import { feet, foot, leg, type AnimalPose, type Gait } from "./wildlifeArt";
import type { Actor } from "./world/world";

export type BeastAct = "stand" | "walk" | "trot" | "run" | "graze" | "doze" | "lie" | "shy";
/** What it wears (content/travel.ts says what it is there for). */
export type Tack = "bare" | "halter" | "saddle" | "harness" | "pack";
export interface BeastPose {
  kind: Exclude<BeastId, "ewe">;
  act: BeastAct;
  view: "side" | "front" | "back";
  /** Facing left (side view only). */
  flip: boolean;
  frame: number;
  /** Which of its kind's coats. */
  coat: number;
  tack: Tack;
  /** What is on a pack saddle. */
  load: LoadArt | null;
  /** The Throne's: crimson and gold. */
  throne: boolean;
  /** Which blanket, under the saddle or the pack. */
  cloth: number;
}

// ---------------------------------------------------------------- what colour they come in
interface Coat { coat: Ramp; mane: Ramp; legs: Ramp; muzzle: Ramp; patch?: Ramp; blaze?: true; dapple?: true; socks?: true }
const C = (coat: string, mane: string, legs: string, muzzle: string, o: { patch?: string; blaze?: true; dapple?: true; socks?: true } = {}): Coat =>
  ({ coat: ramp(coat), mane: ramp(mane), legs: ramp(legs), muzzle: ramp(muzzle), ...o, patch: o.patch ? ramp(o.patch) : undefined });
const COATS: Record<BeastPose["kind"], Coat[]> = {
  horse: [
    C("#8d5431", "#2c1e1c", "#3c2822", "#4a3028", { socks: true }),            // bay
    C("#a9622f", "#c08044", "#99572b", "#c49a78", { blaze: true }),            // chestnut
    C("#b7b2aa", "#85808a", "#7c7880", "#6a6468", { dapple: true }),           // grey
    C("#41363a", "#1f191d", "#30272b", "#2a2226", { blaze: true, socks: true }), // black
    C("#c09a63", "#3a2a22", "#5c4431", "#5a4434"),                             // dun
    C("#8a5a3a", "#2c1e1c", "#ddd4c4", "#c49a78", { patch: "#ebe3d4" }),       // skewbald
  ],
  mule: [C("#7c644e", "#3c2e28", "#5f4b3b", "#d2c2aa"), C("#5f5048", "#2c2422", "#493c36", "#c2b4a0"), C("#9a7a58", "#4a3628", "#6e5640", "#decdb2")],
  ox: [C("#9c5c36", "#6e3c22", "#84492a", "#d8b498"), C("#c6b28c", "#a08a64", "#a8946e", "#5e4c44"), C("#5c443a", "#3a2a26", "#4a3630", "#c8ac98", { patch: "#e6ddcc" })],
  cow: [
    C("#7d4c31", "#5c3422", "#6c4029", "#d8b4a0", { patch: "#ece4d4" }), C("#302a2e", "#1f1a1e", "#2a2428", "#d0aca0", { patch: "#ece4d4" }),
    C("#b57a49", "#8c5a34", "#9c683c", "#e0c4a8"), C("#d6c29e", "#b09a74", "#bca884", "#e6ccb4"),
  ],
};
export const coatsOf = (kind: BeastId) => (kind === "ewe" ? 1 : COATS[kind].length);
const LEATHER = ramp("#4b2f1e"), STRAP = "#3a2418", BRASS = "#e0b84a", BRASS_D = "#9a7428", HOOF = "#2b2220", HOOF_L = "#4c3e36", EYE = "#171012", GLINT = "#f2ece0", ROPE = ramp("#c2a672");
const BLANKETS = [ramp("#5e6f8c"), ramp("#6d7f4e"), ramp("#9a7340"), ramp("#7c4a4a")], THRONE = ramp("#8a1c24"), GOLD = ramp("#d8ac48"), HEMP = ramp("#b39a70");

// ---------------------------------------------------------------- how they go
const AMBLE: Gait = { off: [0.5, 0.75, 0, 0.25], stride: 9, lift: 2.6, duty: 0.62 };
/** Diagonal pairs. */
const TROT: Gait = { off: [0.5, 0, 0, 0.5], stride: 11, lift: 3.6, duty: 0.45 };
const GALLOP: Gait = { off: [0.12, 0.6, 0, 0.46], stride: 15, lift: 5, duty: 0.34 };
/** Ground covered in one frame of each gait, so that a planted hoof stays where it is (px). */
const PER_FRAME = { walk: 1.85, trot: 3.05, run: 5.6 } as const;
/** How much `Actor.phase` grows with each px a beast goes (sim/travel.ts, and sim/wildlife.ts: step). */
const PHASE = 0.22;

/** What a beast is doing, as a picture (a ewe is wildlifeArt.ts's: ewePose). */
export function beastPose(a: Actor, t: number): BeastPose {
  const B = a.beast!, kind = B.kind as BeastPose["kind"], off = hash01(a.id, 8) * 10;
  const tick = (rate: number, n: number) => Math.floor((t + off) * rate) % n;
  let act: BeastAct = "stand", frame = tick(4, 16);
  if (B.state === "shy") { act = "shy"; frame = tick(7, 4); }
  else if (a.moving) { act = B.speed > 52 ? "run" : B.speed > 26 ? "trot" : "walk"; frame = Math.floor(a.phase / PHASE / PER_FRAME[act]) % 8; }
  else if (B.state === "graze") { act = "graze"; frame = tick(4, 8); }
  else if (B.state === "rest") { act = kind === "cow" || kind === "ox" ? "lie" : "doze"; frame = tick(1.6, 8); }
  // (at grass it shows its side, unless it is standing in front of a wagon)
  const upright = (a.facing === "up" || a.facing === "down") && (act !== "graze" || B.tack === "harness") && act !== "lie" && act !== "shy";
  return {
    kind, act, frame, view: upright ? (a.facing === "up" ? "back" : "front") : "side", flip: B.side === "left",
    coat: B.coat, tack: B.tack, load: B.tack === "pack" ? B.load ?? null : null, throne: !!B.throne, cloth: B.cloth,
  };
}
/** The same of a ewe in a drover's flock: a sheep like those at Dale. */
export function ewePose(a: Actor, t: number): AnimalPose {
  const B = a.beast!, tick = (rate: number, n: number) => Math.floor((t + hash01(a.id, 8) * 10) * rate) % n;
  const act = B.state === "shy" ? "alert" : a.moving ? (B.speed > 30 ? "run" : "walk") : B.state === "graze" ? "graze" : B.state === "rest" ? "lie" : "stand";
  const upright = (a.facing === "up" || a.facing === "down") && act !== "graze" && act !== "lie";
  return { species: "sheep", act, view: upright ? (a.facing === "up" ? "back" : "front") : "side", flip: B.side === "left", frame: a.moving ? Math.floor(a.phase * 2) % 8 : act === "graze" ? tick(5, 8) : act === "lie" ? tick(2, 8) : tick(4, 16), z: 0, lead: B.coat > 0 };
}

// ---------------------------------------------------------------- a load on a pack saddle
/** One side's pack, `w` wide with its top at `y`, hung at column `x`: what is in it is what the party carries. */
function pannier(s: Sculpt, load: LoadArt | null, x: number, y: number, w: number, group: number, bias = 0) {
  const o = { group, bias }, rope = (at: number) => { for (let j = 0; j < 9; j++) s.mark(at, y + j, ROPE, -1); };
  switch (load) {
    case "barrels": s.block(x, y + 1, w, 8, ramp("#8a5c34"), o); for (const r of [2, 7]) for (let i = 0; i < w; i++) s.px(x + i, y + r, i ? "#5c6068" : "#8a9098"); break;
    case "baskets": s.block(x, y + 2, w, 7, ramp("#ab8450"), o); for (let j = 3; j < 9; j += 2) for (let i = 1; i < w; i += 2) s.tint(x + i + ((j >> 1) & 1), y + j, -1); s.block(x, y + 1, w, 1, ramp("#d2ac6c"), { group: group + 1, bias }); break;
    case "hides": for (let k = 0; k < 4; k++) s.block(x - (k & 1), y + k * 2, w + 1, 2, ramp(["#8a6038", "#6a4a34", "#a07a4c", "#5c443a"][k]), { group: group + k, bias }); break;
    case "bolts": for (let k = 0; k < 3; k++) s.limb(x, y + 1 + k * 3, x + w - 1, y + 1 + k * 3, 1.4, 1.4, ramp(["#a8484a", "#4a6a94", "#c8a04c"][k]), { group: group + k, bias }); break;
    case "chest": s.block(x, y + 1, w, 7, ramp("#6a4226"), o); for (const i of [1, w - 2]) for (let j = 1; j < 8; j++) s.px(x + i, y + j, j % 3 ? "#7e848e" : "#b8bec8"); s.px(x + (w >> 1), y + 4, BRASS); break;
    case "crates": s.block(x, y + 1, w, 8, ramp("#9c7444"), o); for (let j = 3; j < 9; j += 3) for (let i = 0; i < w; i++) s.tint(x + i, y + j, -1); s.line(x + 1, y + 8, x + w - 2, y + 2, "#6e4e2c", true); break;
    case "timber": case "reeds": case "hay": for (let k = 0; k < 3; k++) s.limb(x - 2, y + 2 + k * 2.4, x + w + 1, y + 2 + k * 2.4, 1.3, 1.3, ramp(load === "timber" ? "#a87c48" : load === "hay" ? "#d2b052" : "#b8a860"), { group: group + k, bias }); break;
    default: s.ball(x + (w - 1) / 2, y + 4.6, w / 2 + 0.6, 4.6, ramp(load === "bales" ? "#e2d8c0" : "#c4b288"), o); s.tint(x + 1, y + 5, -1); s.tint(x + w - 2, y + 3, -1);
  }
  if (load !== "barrels" && load !== "chest") { rope(x + 1); rope(x + w - 2); }
}

// ---------------------------------------------------------------- horses and mules
/** Long in the leg, the neck carried up: seen from the side, facing right. */
function horseSide(s: Sculpt, o: BeastPose, c: Coat) {
  const f = o.frame, mule = o.kind === "mule", heavy = o.tack === "harness" && !mule;
  const walk = o.act === "walk", trot = o.act === "trot", run = o.act === "run", shy = o.act === "shy", still = !walk && !trot && !run && !shy;
  const ft = shy ? ([[1, 0], [5, 6 + (f & 1)], [0, 0], [6, 8 - (f & 1)]] as [number, number][]) : feet(run ? GALLOP : trot ? TROT : walk ? AMBLE : null, f);
  const bob = walk ? (f % 4 === 1 ? -1 : 0) : trot ? (f % 4 === 1 || f % 4 === 2 ? -1 : 0) : 0, pitch = run ? [1, 1, 0, -1, -2, -1, 0, 1][f] : 0;
  const low = mule ? 1 : 0, breath = still && f % 16 >= 9 ? 0.4 : 0, stout = heavy ? 0.7 : 0;
  const hip = { x: -8, y: -13 + low + bob - Math.max(0, pitch) }, sho = { x: 6, y: -13 + low + bob + Math.min(0, pitch) * 0.5 + (shy ? -4 : 0) };
  const rest = still && !run && f % 16 > 11 ? 1 : 0; // a hind foot tipped up while it stands
  const L = (i: number, far: boolean) => {
    const hind = i % 2 === 0, j = hind ? hip : sho, [dx, up] = ft[i];
    leg(s, hind, j.x + (far ? 2 : 0), j.y + 1, dx, up + (hind && !far && rest ? 1 : 0), { mat: c.legs, far, thigh: (hind ? 2.5 : 2) + stout * 0.5, shin: 0.75 + stout * 0.35, hoof: far ? HOOF : HOOF_L, paw: true, group: far ? 2 : 6 });
    const x = Math.round(j.x + (far ? 2 : 0) + dx), y = -2 - Math.round(up);
    // white to the fetlock, and a heavy horse's feather over the hoof
    if (heavy) { for (const [a, b] of [[-1, 0], [0, 0], [1, 0], [0, -1]]) s.px(x + a, y + b, far ? "#a89c8c" : a < 0 ? "#f2eadc" : "#d6ccba"); }
    else if (c.socks && i !== 1) s.px(x, y, far ? "#a89c8c" : "#e6dccc");
  };
  L(0, true); L(1, true);

  // ---- where the head is carried
  const chew = [0, 0, 1, 1, 0, 1, 0, 0][f % 8];
  const head = o.act === "graze" ? { x: 14, y: -7 + chew, tilt: 1.6 } : o.act === "doze" ? { x: 14, y: -20 + low + (f === 3 ? 1 : 0), tilt: 1.4 }
    : shy ? { x: 11, y: -31 + (f & 1), tilt: -1.4 } : run ? { x: 16, y: -25 + pitch, tilt: -0.6 } : trot ? { x: 13, y: -27 + bob, tilt: 0.6 }
    : walk ? { x: 14, y: -25 + low + (f % 4 === 2 ? 1 : 0), tilt: 0.4 } : { x: 13, y: -26 + low - (f % 16 === 5 || f % 16 === 6 ? 1 : 0), tilt: 0.6 };
  const hx = head.x, hy = head.y, down = hy > -12;

  // ---- the tail: streaming out behind it, or switching at the flies
  const sway = walk ? [0, 1, 1, 0, 0, -1, -1, 0][f] : still ? [0, 0, 0, 2, 3, 1, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0][f % 16] : 0;
  const tx = hip.x - 4.5, ty = hip.y - 5;
  if (run || shy) { s.limb(tx, ty, tx - 4, ty - 1, 1.3, 1.7, c.mane, { group: 9 }); s.limb(tx - 4, ty - 1, tx - 9, ty + 3, 1.7, 0.6, c.mane, { group: 9 }); }
  else { s.limb(tx, ty, tx - 1.6 - sway * 0.5, ty + 5, 1.2, mule ? 0.9 : 1.6, c.mane, { group: 9 }); s.limb(tx - 1.6 - sway * 0.5, ty + 5, tx - 1 - sway, ty + 11, mule ? 1.1 : 1.6, 0.6, c.mane, { group: 9 }); }

  // ---- quarters, barrel, shoulder: one mass, and the neck out of it
  s.ball(hip.x, hip.y - 3, 5.2 + stout * 0.4, 5.2 + stout * 0.5, c.coat, { group: 3 });
  s.ball(-1, (hip.y + sho.y) / 2 - 2.8, 8, 4.6 + breath + stout * 0.6, c.coat, { group: 3 });
  s.ball(sho.x, sho.y - 3.4, 4.8 + stout * 0.4, 5.2 + breath + stout * 0.5, c.coat, { group: 3 });
  const nx0 = sho.x + 1.5, ny0 = sho.y - 5;
  s.limb(nx0, ny0, hx - 1.5, hy + 1.5, 3.9 + stout * 0.4, 2.2 + stout * 0.3, c.coat, { group: down ? 4 : 3 });
  if (c.patch) {
    for (const [cx, cy, rx, ry] of [[-9, -4, 4, 4], [1, -2, 3.4, 3.4], [6, -7, 3, 3]] as const) for (let y = -12; y <= 6; y++) for (let x = -14; x <= 14; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) s.mark(x, Math.round((hip.y + sho.y) / 2) + y, c.patch);
  }
  if (c.dapple) for (const [x, y] of [[-10, -4], [-7, -6], [-6, -2], [-3, -4], [0, -6], [1, -3], [4, -5], [-8, -1]]) { s.tint(x, Math.round(hip.y) + y, 1); s.tint(x + 1, Math.round(hip.y) + y + 1, -1); }

  // ---- the near legs, and the mane down the crest
  L(2, false); L(3, false);
  const crest = (k: number): [number, number] => { const x = nx0 - 2.2 + (hx - 2.6 - nx0 + 2.2) * k, y = ny0 - 2.6 + (hy - 1.4 - ny0 + 2.6) * k; return [Math.round(x), Math.round(y)]; };
  for (let k = 0; k <= 12; k++) {
    const [x, y] = crest(k / 12);
    s.px(x, y, c.mane[k > 8 ? 3 : 2]);
    if (!mule) { s.px(x, y + 1, c.mane[1]); if (k % 3 !== 1) s.px(x + (down ? -1 : 0), y + 2, c.mane[k & 1 ? 1 : 2]); if (run) s.px(x - 1, y, c.mane[2]); }
  }

  horseHead(s, hx, hy, head.tilt, c, o, mule, shy || run ? "back" : f % 16 === 4 || o.act === "doze" ? "out" : "up");
  tackSide(s, o, { hipY: Math.round(hip.y), shoY: Math.round(sho.y), nx: nx0, ny: ny0, hx, hy });
}

/** Its skull at (x, y), the long face down and forward of it. */
function horseHead(s: Sculpt, x: number, y: number, tilt: number, c: Coat, o: BeastPose, mule: boolean, ears: "up" | "out" | "back") {
  const g = 40, len = mule ? 5.6 : 6, mx = x + len, my = y + 3.6 + tilt, tall = mule ? 7.5 : 4.6;
  const ear = (dx: number, far: number) => {
    if (ears === "back") s.limb(x - 1 + dx, y - 1.8, x - 3.6 + dx - (mule ? 2 : 0), y - 3.2, 1, 0.4, c.coat, { bias: far });
    else s.limb(x - 0.8 + dx, y - 1.8, x - (ears === "out" ? 2.4 : 0.6) + dx, y - (ears === "out" ? tall - 1.4 : tall), mule ? 1.15 : 1.05, 0.35, c.coat, { bias: far });
  };
  ear(1.8, -1);
  s.ball(x, y, 2.9, 2.8, c.coat, { group: g });
  s.limb(x + 0.6, y + 0.8, mx, my, 2.3, 1.55, c.coat, { group: g });
  for (const [dx, dy] of [[0, -1], [0, 0], [0, 1], [-1, 1], [1, 0], [1, -1]] as const) s.mark(Math.round(mx) + dx, Math.round(my) + dy, c.muzzle);
  if (c.blaze) for (let k = 1; k <= 5; k++) s.mark(Math.round(x + 0.6 + (mx - x) * (k / 6) + 1), Math.round(y - 1.6 + (my - y) * (k / 6)), ramp("#f0e8dc"));
  s.px(Math.round(mx) + 1, Math.round(my) - 1, "#241a1a"); // the nostril
  const ex = Math.round(x + 1.2), ey = Math.round(y - 0.2);
  if (o.act === "doze") { s.tint(ex, ey, -2); s.tint(ex + 1, ey, -2); } else { s.px(ex, ey, EYE); s.px(ex + 1, ey, EYE); s.px(ex, ey - 1, GLINT); }
  ear(0, 0);
  if (!mule) { s.px(Math.round(x) - 1, Math.round(y) - 3, c.mane[2]); s.px(Math.round(x), Math.round(y) - 3, c.mane[1]); s.px(Math.round(x) + 1, Math.round(y) - 2, c.mane[2]); }
  if (o.tack === "bare") return;
  // the cheek strap, the noseband and the bit
  const at = (k: number, d: number): [number, number] => [Math.round(x + (mx - x) * k - d * 0.5), Math.round(y + (my - y) * k + d)];
  const strap = o.tack === "halter" || o.tack === "pack" ? "#8a6a42" : o.throne ? "#8a1c24" : STRAP;
  for (const d of [-2, -1, 0, 1, 2]) { const [a, b] = at(0.66, d); s.mark(a, b, ramp(strap)); }
  for (const k of [0.1, 0.3, 0.5]) { const [a, b] = at(k, 1.6); s.mark(a, b, ramp(strap)); }
  const [bx, by] = at(0.72, 1.6); s.px(bx, by, o.tack === "halter" || o.tack === "pack" ? "#8a6a42" : BRASS);
  if (o.tack === "harness") { s.px(ex + 1, ey, STRAP); s.px(ex + 1, ey - 1, STRAP); s.px(ex + 2, ey, STRAP); } // blinkers
}

/** What it wears, over its flank. */
function tackSide(s: Sculpt, o: BeastPose, b: { hipY: number; shoY: number; nx: number; ny: number; hx: number; hy: number }) {
  const back = Math.round((b.hipY + b.shoY) / 2) - 8, cloth = o.throne ? THRONE : BLANKETS[o.cloth % BLANKETS.length], edge = o.throne ? GOLD : HEMP;
  const girth = (x: number) => { for (let y = back + 2; y < back + 12; y++) s.mark(x, y, LEATHER); };
  switch (o.tack) {
    case "saddle": {
      // the blanket hangs to the barrel's middle; the seat is over it
      s.loft(back, [[-5, 3], [-6, 4], [-6, 4], [-6, 4], [-6, 4], [-6, 4], [-6, 4]], cloth, { group: 20 });
      for (let x = -6; x <= 4; x++) s.mark(x, back + 6, edge); for (let y = back + 1; y < back + 6; y++) { s.mark(-6, y, edge, -1); s.mark(4, y, edge, -1); }
      girth(-1); girth(0);
      s.limb(-4, back - 1, 2, back - 0.6, 1.5, 1.3, LEATHER, { group: 21 }); s.px(3, back - 2, LEATHER[3]); s.px(3, back - 1, LEATHER[2]); s.px(-5, back - 2, LEATHER[3]);
      s.line(0, back + 2, 1, back + 7, STRAP, true); s.px(1, back + 8, "#9aa0a8"); s.px(2, back + 8, "#6c727c");
      // the reins, back to the saddle bow
      s.line(b.hx + 3, b.hy + 4, 4, back - 1, STRAP, true);
      break;
    }
    case "harness": {
      girth(-2); for (let x = -3; x <= -1; x++) s.mark(x, back, LEATHER);
      // the collar round the root of the neck, brass on it, and the trace along the flank to what it pulls
      s.limb(b.nx + 0.5, b.ny - 3.4, b.nx + 3, b.ny + 6, 1.5, 1.5, LEATHER, { group: 21 });
      s.px(Math.round(b.nx + 1), Math.round(b.ny - 4), BRASS); s.px(Math.round(b.nx + 2), Math.round(b.ny + 1), BRASS); s.px(Math.round(b.nx + 2), Math.round(b.ny + 2), BRASS_D);
      if (o.throne) for (let k = 0; k < 4; k++) s.px(Math.round(b.nx + 1 + k * 0.5), Math.round(b.ny - 2 + k * 2), "#c04234");
      s.line(b.nx + 2, b.ny + 4, -17, back + 7, STRAP, true); s.line(b.nx, b.ny - 2, -2, back, STRAP, true);
      break;
    }
    case "pack": {
      s.loft(back, [[-6, 4], [-7, 5], [-7, 5], [-7, 5]], cloth, { group: 20 });
      // roped high over its back, and one each side
      pannier(s, o.load, -5, back - 7, 9, 21); pannier(s, o.load, -6, back + 1, 10, 30);
      girth(-7 + 1);
      break;
    }
    default: break;
  }
}

/** A head that is down at the grass, seen end on, goes up and down a little as it pulls (px). */
const PULL = [0, 0, 1, 1, 0, 1, 0, 0];
/** Head on, and from behind. */
function horseEnd(s: Sculpt, o: BeastPose, c: Coat) {
  const graze = o.act === "graze";
  const back = o.view === "back", f = o.frame, mule = o.kind === "mule", heavy = o.tack === "harness" && !mule, moving = o.act === "walk" || o.act === "trot" || o.act === "run";
  const up = (k: number) => (moving ? Math.round(foot(f / 8 + k, 2, o.act === "walk" ? 2.6 : 4.2, 0.55)[1]) : 0);
  const bob = moving && f % 4 === 1 ? -1 : 0, breath = !moving && f % 16 >= 9 ? 0.3 : 0, w = (heavy ? 6.4 : 5.7) - (mule ? 0.5 : 0);
  const cloth = o.throne ? THRONE : BLANKETS[o.cloth % BLANKETS.length], edge = o.throne ? GOLD : HEMP;
  const hoof = (x: number, y: number, far: boolean) => { s.px(x, y, far ? HOOF : HOOF_L); s.px(x + 1, y, HOOF); if (heavy) { s.px(x, y - 1, far ? "#a89c8c" : "#ece4d6"); s.px(x + 1, y - 1, far ? "#948a7c" : "#d6ccba"); } else if (c.socks) { s.px(x, y - 1, "#d6ccba"); } };
  for (const [x, k] of [[-3, 0.25], [2, 0.75]] as const) { const u = up(k); s.limb(x + 0.5, -11, x + 0.5, -3 - u, 1.2, 0.8, c.legs, { bias: -2 }); hoof(x, -3 - u, true); }
  const near = () => { for (const [x, k] of [[-5, 0], [4, 0.5]] as const) { const u = up(k); s.limb(x + 0.5, -12 + bob, x + 0.5, -6 - u * 0.6, 2.1, 1.1, c.coat, { group: 3 }); s.limb(x + 0.5, -6 - u * 0.6, x + 0.5, -2 - u, 1.05, 0.85, c.legs, { group: 3 }); hoof(x, -1 - u, false); } };
  const tall = mule ? 7 : back ? 3.6 : 4.4;
  const ears = (hy: number, r: number) => { for (const m of [-1, 1]) { const flat = o.act === "run" || o.act === "doze"; s.limb(m * 2, hy - r + 0.6, m * (flat ? 3.8 : mule ? 3.2 : 2.8), hy - r - (flat ? tall - 2.6 : tall - 1), 1, 0.35, c.coat); if (!back && !flat) s.px(Math.round(m * 2), Math.round(hy - r - 1), c.muzzle[1]); } };
  const sides = () => {
    if (o.tack === "pack") { for (const m of [-1, 1]) pannier(s, o.load, m < 0 ? -10 : 5, -21 + bob, 6, m < 0 ? 24 : 27, m < 0 ? 0 : -1); pannier(s, o.load, -5, -28 + bob, 11, 21); }
    if (o.tack === "saddle") for (const m of [-1, 1]) { const x = m < 0 ? -7 : 6; s.block(x, -19 + bob, 2, 7, cloth, { group: 20, bias: m < 0 ? 0 : -1 }); s.mark(x, -13 + bob, edge); s.mark(x + 1, -13 + bob, edge); }
  };
  if (back) {
    const hy = (o.act === "run" ? -25 : o.act === "doze" ? -23 : -27) + bob;
    // (at grass there is only the rise of its withers to be seen over its rump)
    if (graze) s.ball(0, -18.5, 4.2, 3, c.coat, { group: 40 });
    else {
      ears(hy, 2.2);
      // the back of its neck, broad at the withers, and the mane fallen to one side of it
      s.limb(0, -18 + bob, 0, hy + 1, 4.3, 2.9, c.coat, { group: 40 });
      s.ball(0, hy, 3.3, 2.7, c.coat, { group: 40 });
    }
    for (let y = graze ? -21 : hy - 2; y <= -18 + bob; y++) { s.px(0, y, c.mane[3]); if (!mule) { s.px(1, y, c.mane[2]); s.px(2, y, c.mane[y & 1 ? 1 : 2]); if ((y + 40) % 3) s.px(3, y, c.mane[1]); } }
    near();
    s.ball(0, -15.5 + bob, w, 5.6 + breath, c.coat, { group: 3 });
    if (c.patch) for (let y = -19; y <= -12; y++) for (let x = -6; x <= -1; x++) if ((x + 4) ** 2 + (y + 16) ** 2 < 12) s.mark(x, y + bob, c.patch);
    for (let y = -20; y <= -12; y++) s.tint(0, y + bob, -1);
    sides();
    if (o.tack === "harness") { for (let x = -6; x <= 6; x++) s.mark(x, -17 + bob, LEATHER); for (const x of [-4, 4]) for (let y = -19; y <= -17; y++) s.mark(x, y + bob, LEATHER); }
    if (o.tack === "saddle") { s.loft(-22 + bob, [[-4, 4], [-5, 5]], LEATHER, { group: 21 }); }
    const sw = moving ? [0, 1, 1, 0, 0, -1, -1, 0][f % 8] : [0, 0, 0, 1, 2, 1, 0, 0, 0, 0, 0, 0, -1, -1, 0, 0][f % 16];
    s.limb(0, -19 + bob, sw * 0.5, -12 + bob, 1.2, mule ? 1 : 1.9, c.mane, { group: 22 }); s.limb(sw * 0.5, -12 + bob, sw, -5, mule ? 1.1 : 1.9, 0.7, c.mane, { group: 22 });
  } else {
    near();
    // (a head in front of it stands out against a chest in its shade)
    s.ball(0, -15 + bob, w, 5.4 + breath, c.coat, { group: 3, bias: graze ? -1 : 0 });
    sides();
    const hy = (graze ? -10 + PULL[o.frame % 8] : o.act === "doze" ? -19 : -23) + bob;
    s.limb(0, -15 + bob, 0, hy + 1, 3.7, 2.6, c.coat, { group: 41, bias: graze ? -1 : 0 });
    if (o.tack === "harness") {
      for (let k = 0; k < 20; k++) { const a = (k / 20) * Math.PI * 2, x = Math.cos(a) * 4.6, y = -16 + bob + Math.sin(a) * 5.4; s.ball(x, y, 0.9, 0.9, LEATHER, { group: 23 }); }
      for (const m of [-1, 1]) { s.px(m * 5, -17 + bob, BRASS); s.px(m * 4, -20 + bob, BRASS_D); }
    }
    ears(hy, 2.8);
    s.ball(0, hy, 3.1, 3, c.coat, { group: 42 });
    s.limb(0, hy + 1, 0, hy + 7, 2.4, 1.9, c.coat, { group: 42 });
    if (c.blaze || c.patch) for (let y = 0; y <= 6; y++) s.mark(0, hy + y, ramp("#f0e8dc"));
    for (let x = -2; x <= 2; x++) { s.mark(x, hy + 7, c.muzzle); s.mark(x, hy + 8, c.muzzle); }
    s.px(-1, hy + 7, "#241a1a"); s.px(1, hy + 7, "#241a1a");
    for (const m of [-1, 1]) { if (o.act === "doze") s.tint(m * 2, hy + 1, -2); else { s.px(m * 2, hy, EYE); s.px(m * 2, hy + 1, EYE); } }
    if (o.act !== "doze") s.px(-2, hy, GLINT);
    if (!mule) { s.px(0, hy - 2, c.mane[2]); s.px(0, hy - 1, c.mane[2]); s.px(-1, hy - 2, c.mane[3]); s.px(1, hy - 2, c.mane[1]); }
    if (o.tack !== "bare") { const strap = ramp(o.tack === "halter" || o.tack === "pack" ? "#8a6a42" : o.throne ? "#8a1c24" : STRAP); for (let x = -3; x <= 3; x++) s.mark(x, hy + 5, strap); for (let y = 2; y < 5; y++) { s.mark(-3, hy + y, strap); s.mark(3, hy + y, strap); } if (o.tack === "harness" || o.tack === "saddle") { s.px(-3, hy + 6, BRASS); s.px(3, hy + 6, BRASS_D); } }
  }
}

// ---------------------------------------------------------------- oxen and cattle
const HORN = ramp("#d8cba8"), UDDER = ramp("#d8a294"), YOKE = ramp("#9a7040");
function cattlePatches(s: Sculpt, c: Coat, y: number, spots: readonly (readonly [number, number, number, number])[]) {
  if (!c.patch) return;
  for (const [cx, cy, rx, ry] of spots) for (let j = -8; j <= 8; j++) for (let x = -16; x <= 16; x++) if (((x - cx) / rx) ** 2 + ((j - cy) / ry) ** 2 <= 1) s.mark(x, Math.round(y) + j, c.patch);
}
/** Deep in the body and short in the leg, the head carried low. */
function oxSide(s: Sculpt, o: BeastPose, c: Coat) {
  const f = o.frame, ox = o.kind === "ox", lying = o.act === "lie", walk = o.act === "walk" || o.act === "trot" || o.act === "run", shy = o.act === "shy";
  const ft = feet(walk ? { ...AMBLE, stride: 8 } : null, f), bob = walk && f % 4 === 1 ? -1 : 0, breath = !walk && f % 8 >= 4 ? 0.4 : 0;
  const drop = lying ? 6 : 0, big = ox ? 0.6 : 0, hip = { x: -8, y: -10 + bob + drop }, sho = { x: 6, y: -10 + bob + drop - (shy ? 2 : 0) };
  const L = (i: number, far: boolean) => { const hind = i % 2 === 0, j = hind ? hip : sho; leg(s, hind, j.x + (far ? 2 : 0), j.y + 1, ft[i][0], ft[i][1] + (shy && !hind ? 3 : 0), { mat: c.legs, far, thigh: hind ? 2.6 : 2.2, shin: 0.95, hoof: HOOF, paw: true, group: far ? 2 : 6 }); };
  if (!lying) { L(0, true); L(1, true); }
  const chew = [0, 0, 1, 1, 0, 1, 0, 0][f % 8];
  const hx = o.act === "graze" ? 15 : lying ? 13 : 15, hy = (o.act === "graze" ? -5 + chew : lying ? -13 + (f === 2 ? 1 : 0) : shy ? -22 : -18) + bob;
  // the tail, a tuft at its end
  const sway = [0, 0, 1, 2, 1, 0, -1, 0][f % 8];
  s.limb(hip.x - 5, hip.y - 7, hip.x - 6 - sway * 0.4, hip.y + 2, 0.8, 0.6, c.coat, { group: 9 }); s.ball(hip.x - 6 - sway * 0.6, Math.min(-2, hip.y + 4), 1.2, 1.6, c.mane, { group: 9 });
  s.ball(hip.x, hip.y - 3.6, 5.6 + big, 5.6 + big, c.coat, { group: 3 });
  s.ball(-1, hip.y - 3.2, 9, 5.6 + breath + big, c.coat, { group: 3 });
  s.ball(sho.x, sho.y - 4, 5.2 + big, 5.8 + breath + big, c.coat, { group: 3 });
  // a flat back with the hips standing at its end, the dewlap under a short neck
  s.limb(sho.x + 1.5, sho.y - 4.6, hx - 2, hy + 1.2, 4, 2.8, c.coat, { group: 3 });
  s.limb(sho.x + 3, sho.y - 0.5, hx - 2, hy + 3.5, 1.9, 1, c.coat, { group: 3, bias: -1 });
  cattlePatches(s, c, hip.y - 3, [[-9, -1, 4, 5], [-1, 2, 4.4, 3.2], [6, -3, 3, 4]]);
  for (let x = -3; x <= 4; x++) s.tint(x, Math.round(hip.y + 1.6 + big), -1);
  if (!ox && !lying) { s.ball(-5, hip.y + 2.4, 2.4, 1.8, UDDER, { group: 5 }); s.px(-6, Math.round(hip.y) + 5, UDDER[1]); s.px(-4, Math.round(hip.y) + 5, UDDER[1]); }
  if (!lying) { L(2, false); L(3, false); } else { s.limb(sho.x + 1, -4, sho.x + 7, -1.6, 2, 1, c.legs, { group: 7 }); s.px(sho.x + 8, -1, HOOF); s.limb(hip.x, -4, hip.x + 6, -1.6, 2.6, 1, c.coat, { group: 8 }); s.px(hip.x + 7, -1, HOOF); }
  // ---- the head: a broad muzzle, ears out to the sides and the horns over them
  const g = 40, mx = hx + 5, my = hy + 2.6, big2 = ox ? 1 : 0;
  s.limb(hx - 0.5, hy - 2, hx + 1.5, hy - 4.6 - big2, 0.9, 0.5, HORN, { group: 38, bias: -1 });
  s.ball(hx, hy, 3.3, 3.1, c.coat, { group: g }); s.limb(hx + 1, hy + 0.8, mx, my, 2.5, 2.1, c.coat, { group: g });
  for (let dx = 0; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) s.mark(Math.round(mx) + dx, Math.round(my) + dy, c.muzzle);
  s.px(Math.round(mx) + 1, Math.round(my) - 1, "#3a2624");
  if (c.patch) for (let k = 0; k < 4; k++) s.mark(Math.round(hx + 1 + k), Math.round(hy - 1 + k * 0.6), c.patch);
  const ex = Math.round(hx + 1.4), ey = Math.round(hy - 0.3);
  if (lying && f < 4) s.tint(ex, ey, -2); else { s.px(ex, ey, EYE); s.px(ex, ey - 1, GLINT); }
  s.limb(hx - 2, hy - 0.8, hx - 5, hy + 0.2, 1.1, 0.5, c.coat, { group: 43 });
  s.limb(hx - 0.8, hy - 2.4, hx - 2.4, hy - 3.6, 1, 0.8, HORN, { group: 44 }); s.limb(hx - 2.4, hy - 3.6, hx - 1.6 + big2, hy - 6.4 - big2, 0.8, 0.35, HORN, { group: 44 });
  if (o.tack === "harness") {
    // the yoke over its neck, the bow round its throat, a chain back to what it pulls
    s.limb(sho.x + 3, sho.y - 9.4, sho.x + 7, sho.y - 9.8, 1.7, 1.5, YOKE, { group: 46 });
    s.line(sho.x + 4, sho.y - 7, sho.x + 4, sho.y + 1, YOKE[1], true); s.line(sho.x + 6, sho.y - 8, sho.x + 6, sho.y, YOKE[2], true); s.line(sho.x + 4, sho.y + 1, sho.x + 6, sho.y, YOKE[1], true);
    s.line(sho.x + 2, sho.y - 5, -17, hip.y - 1, "#6c727c", true);
  } else if (o.tack === "halter") { s.line(hx - 1, hy - 3, hx + 3, hy + 3, "#b08a58", true); s.line(hx + 2, hy - 1, hx + 3, hy + 4, "#b08a58", true); }
  else if (!ox) { s.px(hx - 3, hy + 3, BRASS); s.px(hx - 3, hy + 4, BRASS_D); } // a bell
}
function oxEnd(s: Sculpt, o: BeastPose, c: Coat) {
  const graze = o.act === "graze";
  const back = o.view === "back", f = o.frame, ox = o.kind === "ox", moving = o.act === "walk" || o.act === "trot" || o.act === "run", big = ox ? 0.5 : 0;
  const up = (k: number) => (moving ? Math.round(foot(f / 8 + k, 2, 2.4, 0.55)[1]) : 0), bob = moving && f % 4 === 1 ? -1 : 0, breath = !moving && f % 8 >= 4 ? 0.3 : 0;
  for (const [x, k] of [[-3, 0.25], [2, 0.75]] as const) { const u = up(k); s.limb(x + 0.5, -9, x + 0.5, -3 - u, 1.3, 1, c.legs, { bias: -2 }); s.px(x, -3 - u, HOOF); s.px(x + 1, -3 - u, HOOF); }
  const near = () => { for (const [x, k] of [[-5, 0], [4, 0.5]] as const) { const u = up(k); s.limb(x + 0.5, -10 + bob, x + 0.5, -2 - u, 2.3, 1, c.legs, { group: 3 }); s.px(x, -1 - u, HOOF); s.px(x + 1, -1 - u, HOOF); } };
  const horns = (hy: number) => { for (const m of [-1, 1]) { s.limb(m * 2, hy - 2.4, m * 5, hy - 3.4, 1, 0.8, HORN, { group: 45, bias: m < 0 ? 0 : -1 }); s.limb(m * 5, hy - 3.4, m * (5.4 + big), hy - 6.6 - big, 0.8, 0.35, HORN, { group: 45, bias: m < 0 ? 0 : -1 }); } };
  const flaps = (hy: number) => { for (const m of [-1, 1]) s.limb(m * 3, hy - 0.6, m * 6.4, hy + 0.6, 1.2, 0.5, c.coat, { group: 44, bias: m < 0 ? 0 : -1 }); };
  if (back) {
    const hy = -20 + bob;
    if (!graze) { horns(hy); flaps(hy); s.ball(0, hy, 3.2, 2.8, c.coat, { group: 40 }); s.limb(0, -14 + bob, 0, hy + 1, 3.6, 2.6, c.coat, { group: 40 }); }
    near();
    if (!ox) s.ball(0, -7 + bob, 2.8, 2, UDDER, { group: 2 });
    s.ball(0, -13 + bob, 6.4 + big, 5.8 + breath + big, c.coat, { group: 3 });
    for (const m of [-1, 1]) s.ball(m * 3.4, -17 + bob, 2.4, 1.8, c.coat, { group: 3 });
    cattlePatches(s, c, -13 + bob, [[-4, -1, 3.4, 4], [4, 3, 2.6, 2.6]]);
    const sw = [0, 0, 1, 2, 1, 0, -1, 0][f % 8];
    s.limb(0, -18 + bob, sw * 0.5, -8, 0.9, 0.7, c.coat, { group: 22 }); s.ball(sw * 0.7, -6, 1.3, 1.8, c.mane, { group: 22 });
  } else {
    near();
    s.ball(0, -13 + bob, 6.6 + big, 5.8 + breath + big, c.coat, { group: 3 });
    cattlePatches(s, c, -13 + bob, [[-5, -1, 2.6, 4], [5, 2, 2.4, 3]]);
    const hy = (graze ? -8 + PULL[o.frame % 8] : -17) + bob;
    s.limb(0, -12 + bob, 0, hy + 2, 3.6, 3, c.coat, { group: 41 });
    if (o.tack === "harness") { s.limb(-9, -20 + bob, 9, -20 + bob, 1.5, 1.5, YOKE, { group: 46 }); for (const m of [-1, 1]) s.line(m * 4, -19 + bob, m * 4, -11 + bob, YOKE[1], true); }
    horns(hy); flaps(hy);
    s.ball(0, hy, 3.5, 3.1, c.coat, { group: 42 }); s.limb(0, hy + 1, 0, hy + 5.5, 2.7, 2.4, c.coat, { group: 42 });
    if (c.patch) for (let y = -2; y <= 4; y++) { s.mark(0, hy + y, c.patch); if (y > 0) s.mark(1, hy + y, c.patch); }
    for (let x = -3; x <= 3; x++) for (const y of [5, 6, 7]) s.mark(x, hy + y, c.muzzle);
    s.px(-1, hy + 6, "#3a2624"); s.px(1, hy + 6, "#3a2624");
    for (const m of [-1, 1]) { s.px(m * 2, hy, EYE); s.px(m * 2, hy + 1, EYE); } s.px(-2, hy, GLINT);
    if (o.tack === "halter") for (let x = -3; x <= 3; x++) s.mark(x, hy + 4, ramp("#b08a58"));
    else if (!ox) { s.px(0, hy + 9, BRASS); s.px(0, hy + 10, BRASS_D); s.px(1, hy + 9, BRASS_D); }
  }
}

// ---------------------------------------------------------------- the cache and the draw call
const cache = new Map<string, Runs>();
export function beastSprite(o: BeastPose): Runs {
  const flip = o.view === "side" && o.flip, coat = COATS[o.kind][o.coat % COATS[o.kind].length];
  const key = `${o.kind}|${o.act}|${o.view}|${+flip}|${o.frame}|${o.coat}|${o.tack}|${o.load ?? "-"}|${+o.throne}|${o.cloth}`;
  let r = cache.get(key);
  if (!r) {
    if (cache.size > 2500) cache.clear();
    const s = new Sculpt(64, 52, 32, 46);
    s.flip = flip;
    const cattle = o.kind === "ox" || o.kind === "cow";
    (o.view === "side" ? (cattle ? oxSide : horseSide) : cattle ? oxEnd : horseEnd)(s, o, coat);
    cache.set(key, (r = s.finish().runs()));
  }
  return r;
}
/** Feet at (x, y). */
export function drawBeast(p: Pen, x: number, y: number, o: BeastPose) { p.ox = x; p.oy = y; p.flip = false; drawRuns(p, beastSprite(o)); }

/** How much higher its back is at this moment of its stride than when it stands (px): what is added to a seat's height (content/mounts.ts). */
export function strideOf(o: BeastPose): number {
  return o.act === "walk" ? (o.frame % 4 === 1 ? 1 : 0) : o.act === "trot" ? (o.frame % 4 === 1 || o.frame % 4 === 2 ? 1 : 0) : o.act === "run" ? [0, 0, 0, 1, 1, 1, 0, 0][o.frame] : o.act === "shy" ? 2 : 0;
}
