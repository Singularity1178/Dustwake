// Portraits for the dialogue window (ui/dialogueBox.ts). Presentation only.
//
// Everybody who can be talked to has one, made from what they already are, so nobody has to be drawn twice and a face
// in the window is the face in the street:
//
//  - PEOPLE (townsfolk and shopkeepers) are sculpted head and shoulders (art/sculpt.ts: the sprites' own light, ramps
//    and seams) from the same look, outfit colours and hat as their sprite (folkArt.ts). A new garb needs a case in
//    `clothes`; without one it still gets a plain coat in its own colours.
//  - THE TREASURY GUARDIAN is sculpted the same way, in its sprite's inks (npcArt.ts): `paintGuardian`.
//  - THE GUARD GOLEMS are their own sprite brought up close: `closeUp` takes what any painter draws through a Pen and
//    doubles it, rounding the steps off its diagonals (Scale2x).
//
// A face shows how its owner takes the golem (FolkMood), opens its mouth as the words come and blinks. Pictures are
// cached by everything that changes a pixel.
import { Pen, makeCanvas } from "./util";
import { Sculpt, drawRuns, ramp, type Ramp } from "./art/sculpt";
import { HAIR, SKIN, colours, hatKind, type Garbs, type HatKind, type Outfit } from "./folkArt";
import { keeperDress } from "./keeperArt";
import { AU, CR, RU } from "./art/propsDungeonPal";
import { drawGuardGolem, guardGolemPose } from "./golemGuardArt";
import { archetypeOf, type FolkLook } from "./sim/folk";
import { hash01 } from "./content/daycycle";
import type { FolkMood } from "./content/talk";
import type { Actor } from "./world/world";

/** A portrait's size (px): the inside of its frame. */
export const PORTRAIT = { w: 42, h: 54 } as const;

export interface Face {
  mood: FolkMood;
  /** 0 shut, 1 speaking, 2 wide open. */
  mouth: 0 | 1 | 2;
  blink: boolean;
  /** The Guardian: 0 dark, 1 its visor lit, 2 flaring as it speaks; and its helm bowed. */
  light?: 0 | 1 | 2;
  bow?: boolean;
}

type Age = "young" | "adult" | "old";
const W = PORTRAIT.w, H = PORTRAIT.h;
const EYE = "#241719", WHITE = "#f3e8da", WHITE_D = "#cdb9ad";
const IRIS = ["#6a4426", "#3f6684", "#4d7042", "#6a6670", "#7a5a2e"];

// ---------------------------------------------------------------- people
/** Rows of a shape that is the same on both sides, from half widths. */
const even = (...half: number[]) => half.map((n) => [-n, n] as const);

/** Paint one person, head and shoulders. x 0 is the middle column, y -1 the bottom row. */
export function paintBust(s: Sculpt, garb: Outfit, l: FolkLook, age: Age, f: Face) {
  const C = colours(garb, l), young = age === "young", old = age === "old", fem = l.fem === 1;
  const skin = ramp(SKIN[l.skin % SKIN.length]), hair = ramp(HAIR[l.hair % HAIR.length]);
  const hat = hatKind(garb, l);
  const bald = (old && !fem && l.style === 0) || (garb === "smith" && l.style === 0);
  const long = l.style === 1 || (fem && l.style !== 0);
  const broad = l.build === 2 || garb === "smith" || garb === "innkeeper" || garb === "armourer";
  // the eyes' row; the crown is 13 above it, the chin 11 below
  const y = -31 + (young ? 3 : 0) + (old ? 2 : 0) - (l.tall && !old ? 1 : 0);
  const HEAD = { group: 50 }, HAIR_G = { group: 52 };

  // long hair falls behind the shoulders (inside a hood or a headscarf there is no seeing it)
  if (long && !old && hat !== "hood" && hat !== "shawl") s.loft(y - 8, even(10, 11, 12, 12, 12, 12, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 12, 12, 12, 11, 10), hair, { group: 5, bias: -1 });
  hatBehind(s, hat, y, C);

  // ---- neck, shoulders, clothes
  s.loft(y + 7, even(...Array(12).fill(fem || young ? 4 : 5)), skin, { group: 10, bias: -1 });
  for (let x = -5; x <= 5; x++) { s.tint(x, y + 11, -1); s.tint(x, y + 12, -1); }
  clothes(s, garb, C, y + 15, (broad ? 19 : young ? 14 : old ? 15 : fem ? 16 : 17), skin);

  // ---- the head: a skull, and a jaw that is square, narrow or round
  for (const m of [-1, 1]) {
    s.ball(m * 10, y + 2, 1.6, 2.8, skin, { group: 48 });
    s.tint(m * 10, y + 2, -1); s.tint(m * 10, y + 3, -1);
  }
  s.ball(0, y - 3, 9.4, 9.6, skin, HEAD);
  s.loft(y + 1, even(...(fem || young ? [9, 9, 9, 9, 8, 8, 7, 6, 5, 3] : broad ? [9, 9, 9, 9, 9, 9, 8, 8, 7, 5] : [9, 9, 9, 9, 9, 8, 8, 7, 6, 4])), skin, HEAD);
  // the hollow of the cheek, and the light on the near one
  for (const [x, dy] of [[8, 4], [8, 5], [7, 6], [7, 7], [6, 8]] as const) s.tint(x, y + dy, -1);
  if (young || fem) for (const [m, c] of [[-1, "#e29180"], [1, "#cc7a6a"]] as const) if (l.skin < 4) { s.rect(m * 6 - 1, y + 4, 3, 1, c); s.rect(m * 6 - 1, y + 5, 2, 1, c); }
  face(s, y, skin, hair, l, f, { fem, old, young });
  if (l.beard) beard(s, y, hair, l.beard, f);

  // ---- hair, then what is on the head
  if (!bald) hairOn(s, y, hair, l.style, { long, old, covered: hat !== "none" && hat !== "band" });
  else for (const m of [-1, 1]) { s.ball(m * 9.5, y - 2, 1.6, 3, hair, HAIR_G); s.px(m * 3 - 2, y - 10, skin[4]); }
  hatOn(s, hat, y, C, garb);
  if (garb === "clerk") { // spectacles
    for (const x0 of [-7, 2]) { s.rect(x0 + 1, y - 2, 4, 1, "#f0dc94"); s.rect(x0 + 1, y + 2, 4, 1, "#b0924c"); s.rect(x0, y - 1, 1, 3, "#e4cc80"); s.rect(x0 + 5, y - 1, 1, 3, "#c0a25a"); }
    s.rect(-1, y - 1, 3, 1, "#d0b468"); s.px(-8, y - 1, "#a88a44"); s.px(8, y - 1, "#a88a44");
  }
  if (garb === "jeweller") { // a loupe, screwed into the one eye
    s.ball(4.5, y + 0.5, 3.2, 3, ramp("#c8a040"), { group: 70 }); s.ball(4.5, y + 0.5, 1.8, 1.6, ramp("#86c8de"), { group: 71 });
    s.px(4, y, "#f4ffff"); s.line(8, y + 2, 9, y + 9, "#8a6a2c");
  }
  if (garb === "soot") for (const [x, dy] of [[-6, 4], [-5, 4], [-6, 5], [5, -4], [6, -4], [3, 9], [2, 9]] as const) s.tint(x, y + dy, -1);
  s.finish();
}

/** Brows, eyes, nose and mouth: the mood is mostly in the brows. `y` is the eyes' row. */
function face(s: Sculpt, y: number, skin: Ramp, hair: Ramp, l: FolkLook, f: Face, o: { fem: boolean; old: boolean; young: boolean }) {
  const iris = IRIS[(l.hair * 3 + l.skin + l.cloth) % IRIS.length], brow = o.old ? hair[2] : hair[0];
  // how open the eyes are: narrowed, open, wide (and the young are all eyes)
  const top = y + 2 - ({ stern: 2, puzzled: 3, afraid: 4 }[f.mood] + (o.young && f.mood !== "stern" ? 1 : 0)), lid = o.fem || o.young ? EYE : "#43291f";
  // the shade of the brow over the eyes
  for (const m of [-1, 1]) for (let i = 2; i <= 6; i++) s.tint(m * i, top - 2, -1);
  for (const [m, x0] of [[-1, -6], [1, 3]] as const) {
    if (f.blink) { s.rect(x0, y + 1, 4, 1, lid); s.px(m < 0 ? x0 - 1 : x0 + 4, y, skin[0]); s.rect(x0, y, 4, 1, skin[1]); continue; }
    // the lid (lashes at its corner), the white, the iris turned to the golem with a catch of light in it
    s.rect(x0, top - 1, 4, 1, lid); if (o.fem) s.px(m < 0 ? x0 - 1 : x0 + 4, top, EYE);
    for (let j = top; j <= y + 1; j++) { s.rect(x0, j, 4, 1, WHITE); s.px(m < 0 ? x0 : x0 + 3, j, WHITE_D); }
    s.rect(x0 + 1, top, 2, y + 2 - top, EYE); s.rect(x0 + 1, y + 1, 2, 1, iris);
    s.px(x0 + 1, top, "#fffaf0");
    s.rect(x0, y + 2, 4, 1, skin[1]);
  }
  // brows: [x, up] from the outer end in, for the left of the picture and the right
  const B: Record<FolkMood, [number[], number[]]> = {
    puzzled: [[4, 6, 7, 7, 6], [3, 4, 4, 4, 3]], // one up, one down
    stern: [[5, 4, 4, 3, 2], [5, 4, 4, 3, 2]],
    afraid: [[5, 5, 6, 7, 8], [5, 5, 6, 7, 8]],
  };
  B[f.mood].forEach((ups, k) => ups.forEach((up, i) => {
    const x = k ? 7 - i : -7 + i;
    s.px(x, y - up - 1, brow);
    if (!o.fem && i > 0 && i < 4) s.px(x, y - up, brow);
  }));
  if (f.mood === "stern") { s.tint(-1, y - 3, -1); s.tint(1, y - 3, -1); }
  // nose: a lit ridge, a shaded side, a nostril
  s.px(0, y + 1, skin[1]); s.px(1, y + 2, skin[1]); s.px(1, y + 3, skin[1]); s.px(-1, y + 2, skin[3]); s.px(-1, y + 3, skin[4]);
  s.rect(-1, y + 4, 3, 1, skin[1]); s.px(1, y + 4, skin[0]);
  // mouth
  const m = y + 7, lip = o.fem ? "#a84e48" : skin[0];
  if (f.mouth === 0) {
    if (f.mood === "puzzled") { s.rect(-3, m + 1, 4, 1, lip); s.rect(1, m, 2, 1, lip); }
    else if (f.mood === "stern") { s.rect(-2, m, 5, 1, lip); s.px(-3, m + 1, lip); s.px(3, m + 1, lip); }
    else { s.rect(-2, m, 5, 1, lip); s.rect(-2, m + 1, 5, 1, "#4a1c1c"); }
    s.rect(-1, m + 2, 3, 1, skin[1]);
  } else {
    const h = f.mouth === 2 || f.mood === "afraid" ? 3 : 2;
    s.rect(-2, m, 5, h, "#4a1c1c"); s.rect(-1, m, 3, 1, "#eadfd2");
    if (h > 2) s.rect(-1, m + 2, 3, 1, "#b0504c");
    s.rect(-2, m + h, 5, 1, o.fem ? lip : skin[1]);
  }
  if (o.old) for (const k of [-1, 1]) { s.tint(k * 8, y + 2, -1); s.tint(k * 8, y + 3, -1); s.tint(k * 4, y + 5, -1); s.tint(k * 5, y + 6, -1); s.tint(k * 5, y + 7, -1); s.tint(k * 3, y - 8, -1); s.tint(k * 2, y - 8, -1); }
}

function beard(s: Sculpt, y: number, hair: Ramp, kind: number, f: Face) {
  const G = { group: 56 }, open = f.mouth ? 1 : 0;
  // the moustache, parted under the nose
  s.loft(y + 5, [[-5, -1], [-6, -1]], hair, G); s.loft(y + 5, [[1, 5], [1, 6]], hair, { ...G, bias: -1 });
  if (kind !== 1) return;
  for (const m of [-1, 1]) s.loft(y + 1, [[m * 9, m * 9], [m * 9, m * 9], [m < 0 ? -9 : 8, m < 0 ? -8 : 9], [m < 0 ? -9 : 7, m < 0 ? -7 : 9], [m < 0 ? -9 : 7, m < 0 ? -7 : 9]], hair, G);
  s.loft(y + 6, [[-9, -4], [-9, -4], [-9, -4]], hair, G); s.loft(y + 6, [[4, 9], [4, 9], [4, 9]], hair, { ...G, bias: -1 });
  s.loft(y + 9 + open, even(9, 9, 8, 8, 7, 6, 4), hair, G);
  for (const [x, dy] of [[-5, 11], [-2, 12], [1, 11], [4, 12], [-3, 14], [2, 14]] as const) s.tint(x, y + dy + open, -1);
}

function hairOn(s: Sculpt, y: number, hair: Ramp, style: number, o: { long: boolean; old: boolean; covered: boolean }) {
  const G = { group: 52 }, L = (row: number, rows: [number, number][], bias = 0) => s.loft(y + row, rows, hair, { ...G, bias });
  /** A lock combed from one point to another, darker or lighter than what it lies in. */
  const strand = (x0: number, r0: number, x1: number, r1: number, d: number) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(r1 - r0), 1); for (let i = 0; i <= n; i++) s.tint(Math.round(x0 + ((x1 - x0) * i) / n), y + Math.round(r0 + ((r1 - r0) * i) / n), d); };
  // the crown and what falls over the brow are one mass, so no edge runs round the head as a hat's would
  const crown: [number, number][] = [[-5, 5], [-8, 8], [-9, 9], [-10, 10], [-10, 10], [-11, 11]];
  if (style === 2 && !o.covered) { s.ball(0.5, y - 17, 4.6, 3.6, hair, { group: 51 }); for (const x of [-2, 1, 3]) s.tint(x, y - 17, -1); } // a bun
  if (style === 3 && !o.covered) for (const [x, dy] of [[-8, -13], [-3, -15], [3, -15], [8, -13], [-10, -9], [10, -9]] as const) s.ball(x, y + dy, 2.8, 2.4, hair, G);
  if (style === 1) { // parted in the middle, drawn back to either side
    L(-14, [...crown, [-11, 11], [-11, -1], [-11, -4], [-11, -7], [-11, -8]]); L(-7, [[2, 11], [5, 11], [7, 11], [8, 11]], -1);
    strand(0, -14, 0, -9, -2); strand(-1, -12, -8, -6, -1); strand(1, -12, 8, -6, -1); strand(-3, -13, -9, -8, 1); strand(3, -13, 9, -9, -1);
  } else if (style === 2) { // combed up
    L(-14, [...crown, [-11, 11], [-11, -6], [-10, -8]]); L(-7, [[6, 11], [8, 10]], -1);
    for (const [x0, x1, d] of [[-8, -3, -1], [-5, -2, 1], [-1, 0, -1], [4, 2, -1], [8, 4, -1]] as const) strand(x0, -8, x1, -14, d);
  } else if (style === 3) { // curls
    L(-14, [...crown, [-11, 11], [-11, 10], [-11, -8]]); L(-6, [[8, 11]], -1);
    for (const [x, r] of [[-7, -6], [-4, -5], [-1, -6], [2, -5], [5, -6]] as const) s.ball(x + 0.5, y + r, 1.7, 1.4, hair, { ...G, bias: x > 0 ? -1 : 0 });
    for (const [x, r] of [[-6, -10], [-1, -12], [4, -11], [-3, -8], [2, -9], [7, -9], [-8, -8]] as const) { s.tint(x, y + r, -1); s.tint(x + 1, y + r, -1); s.tint(x, y + r - 1, 1); }
  } else { // short, combed over from a parting on the one side
    L(-14, o.old ? [...crown, [-11, -3], [-11, -7]] : [...crown, [-11, 9], [-11, 5], [-11, 0], [-11, -5], [-11, -8]]); L(-8, o.old ? [[8, 11], [9, 11]] : [[10, 11], [8, 11], [9, 11]], -1);
    strand(6, -13, 8, -9, -2); strand(5, -13, -8, -7, -1); strand(3, -14, -7, -10, 1); strand(4, -11, -4, -6, -1);
  }
  // sides: short to the ear, or all the way down in front of it
  const down = o.long ? 17 : 4;
  for (const m of [-1, 1]) s.loft(y - 5, Array.from({ length: down }, (_, j) => (m < 0 ? [j > 11 ? -12 : -11, j > 11 ? -9 : -10] : [j > 11 ? 9 : 10, j > 11 ? 12 : 11]) as [number, number]), hair, { ...G, bias: m < 0 ? 0 : -1 });
  for (const [x, dy] of [[-6, -11], [-5, -12], [-4, -12], [-7, -10]] as const) s.tint(x, y + dy, 1); // the light on the crown
}

/** The dark inside of a hood or a headscarf, behind the head and round the neck. */
function hatBehind(s: Sculpt, kind: HatKind, y: number, C: Garbs) {
  if (kind === "hood" || kind === "shawl") s.loft(y - 12, even(...Array(30).fill(12)), ramp(kind === "hood" ? C.cloak ?? "#426a38" : C.trim), { group: 6, bias: -3 });
}

/** Cloth hanging either side of the face from row `y` down: how far in and how far out it reaches on each row, its inner edge in shadow. */
function cowl(s: Sculpt, y: number, inner: number[], outer: number[], c: Ramp, o: { group: number }) {
  for (const m of [-1, 1]) {
    s.loft(y, inner.map((i, j) => (m < 0 ? [-outer[j], -i] : [i, outer[j]]) as [number, number]), c, { ...o, bias: m < 0 ? 0 : -1 });
    inner.forEach((i, j) => s.tint(m * i, y + j, -1));
  }
}

function hatOn(s: Sculpt, kind: HatKind, y: number, C: Garbs, garb: Outfit) {
  const G = { group: 60 }, G2 = { group: 61 };
  /** A shadow cast on the brow by whatever is over it. */
  const shade = (row: number, half = 9) => { for (let x = -half; x <= half; x++) s.tint(x, y + row, -1); };
  switch (kind) {
    case "helm": {
      const steel = ramp("#9ca8b6"), dark = ramp("#6c7684");
      shade(-6); shade(-5);
      s.loft(y - 20, even(2, 3, 2), ramp("#c04234"), { group: 59 }); // the plume's stub
      s.ball(0, y - 9, 11.6, 9.6, steel, G);
      s.loft(y - 9, even(12, 12, 12), steel, G);
      s.line(0, y - 18, 0, y - 8, steel[1], true); s.line(-1, y - 18, -1, y - 8, steel[4], true);
      s.loft(y - 7, even(13, 13), dark, G2);
      for (const x of [-11, -6, 6, 11]) s.px(x, y - 7, "#e8c868");
      s.loft(y - 5, [[-1, 1], [-1, 1], [-1, 1], [0, 0]], dark, G2); s.px(0, y - 6, C.trim); // the nasal
      for (const m of [-1, 1]) s.loft(y - 5, Array.from({ length: 13 }, (_, j) => (m < 0 ? [-12, j < 4 ? -11 : j < 10 ? -9 : -10] : [j < 4 ? 11 : j < 10 ? 9 : 10, 12]) as [number, number]), dark, { ...G2, bias: m < 0 ? 1 : 0 });
      break;
    }
    case "hood": {
      const c = ramp(C.cloak ?? "#426a38");
      shade(-8); shade(-7);
      s.loft(y - 18, even(3, 6, 8, 10, 11, 12, 13, 13, 13), c, G);
      // round the face, then down onto the shoulders, closing under the chin
      cowl(s, y - 9, [8, 9, 10, 10, 11, 11, 11, 11, 11, 11, 11, 11, 10, 10, 9, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], [14, 14, 14, 14, 14, 14, 14, 14, 14, 13, 13, 13, 13, 13, 13, 14, 14, 15, 15, 16, 16, 17, 17, 17, 16], c, G);
      s.line(-12, y - 7, -12, y + 4, c[3], true); s.line(3, y - 17, 8, y - 12, c[1], true); s.line(12, y - 4, 12, y + 6, c[0], true);
      for (const [x0, r0, x1, r1] of [[-9, 9, -6, 14], [9, 9, 7, 14]] as const) s.line(x0, y + r0, x1, y + r1, c[1], true);
      break;
    }
    case "cap": {
      const c = ramp(garb === "apprentice" ? "#6e5a44" : "#7c5a38");
      shade(-7);
      s.loft(y - 16, even(6, 9, 11, 11, 12, 12), c, G); s.loft(y - 10, even(11, 11, 10), ramp("#5a4028"), G2);
      s.px(0, y - 17, c[3]); s.px(-1, y - 17, c[4]); s.line(5, y - 15, 8, y - 11, c[1], true); s.line(-3, y - 15, -5, y - 11, c[3], true);
      break;
    }
    case "straw": {
      const c = ramp("#dcbc66");
      for (let r = -8; r <= -4; r++) shade(r, 10);
      s.loft(y - 19, even(6, 8, 9, 9, 10, 10), c, G); s.loft(y - 13, even(10, 10), ramp("#a0502e"), G2);
      s.loft(y - 11, even(17, 20, 20, 18), c, { group: 62 });
      for (let x = -19; x <= 19; x += 3) { s.tint(x, y - 10, -1); s.tint(x + 1, y - 9, -1); }
      for (let x = -7; x <= 7; x += 3) { s.tint(x, y - 17, -1); s.tint(x + 1, y - 15, -1); }
      for (let x = -17; x <= 17; x++) s.tint(x, y - 8, -1);
      break;
    }
    case "kerchief": {
      const c = ramp(C.trim);
      shade(-7);
      s.loft(y - 16, even(6, 9, 11, 11, 12, 12, 12), c, G); s.loft(y - 9, [[-12, 12], [-12, -7]], c, G); s.loft(y - 8, [[8, 12]], c, G);
      for (const [x, dy] of [[-4, -14], [-5, -12], [-7, -10], [3, -14], [5, -12], [7, -10], [0, -13], [0, -11]] as const) s.tint(x, y + dy, -1);
      s.ball(11, y - 5, 2.4, 2, c, { group: 62 }); s.limb(12, y - 4, 15, y + 1, 1.2, 0.8, c, { group: 62 });
      break;
    }
    case "band": {
      const c = ramp(C.trim);
      s.loft(y - 10, even(11, 11, 11), c, G);
      s.limb(11, y - 8, 14, y - 3, 1.2, 0.8, c, { group: 62 }); s.limb(11, y - 8, 13, y + 1, 1, 0.7, c, { group: 62, bias: -1 });
      if (garb === "smith") { s.px(-1, y - 9, "#fff0b0"); s.px(0, y - 9, "#f0c070"); }
      break;
    }
    case "shawl": {
      const c = ramp(C.trim);
      // a headscarf: close over the crown, back from the brow, down the cheeks to a knot under the chin
      shade(-8);
      s.loft(y - 16, even(5, 8, 10, 11, 12, 12, 13), c, G);
      cowl(s, y - 9, [1, 5, 7, 9, 10, 10, 10, 10, 10, 10, 10, 10, 9, 9, 8, 8, 7, 6, 5, 3, 1], [13, 13, 13, 13, 13, 13, 13, 12, 12, 12, 12, 12, 11, 11, 11, 10, 9, 8, 7, 5, 4], c, G);
      for (const [x0, r0, x1, r1] of [[-3, -15, -11, -6], [3, -15, 11, -6], [0, -15, -4, -10], [-11, 0, -8, 7], [11, 0, 8, 7]] as const) s.line(x0, y + r0, x1, y + r1, c[1], true);
      s.limb(-1, y + 13, -5, y + 18, 1.3, 1.6, c, { group: 62 }); s.limb(1, y + 13, 4, y + 19, 1.3, 1.6, c, { group: 62, bias: -1 });
      s.ball(0, y + 12, 2.2, 1.8, c, { group: 63 });
      break;
    }
    case "flatcap": {
      const c = ramp("#6a5e54");
      shade(-7); shade(-6);
      s.loft(y - 16, even(8, 12, 13, 14, 13, 12), c, G); s.loft(y - 10, even(11, 11), ramp("#4a4038"), G2); s.loft(y - 8, even(9), ramp("#4a4038"), { group: 62, bias: 1 });
      s.line(-7, y - 15, -10, y - 12, c[4], true); s.line(3, y - 15, 5, y - 11, c[1], true);
      break;
    }
    case "skullcap": {
      const c = ramp("#4a2e68");
      s.loft(y - 16, even(5, 8, 9, 10, 10, 10), c, G); s.loft(y - 10, even(10), ramp("#ecc456"), G2);
      s.px(0, y - 17, "#ecc456"); s.px(-1, y - 17, "#fff0b0"); s.line(-4, y - 14, -5, y - 12, c[4], true);
      break;
    }
    case "none": break;
  }
}

/** Shoulders and chest from row `t` down, `half` wide each way. */
function clothes(s: Sculpt, garb: Outfit, C: Garbs, t: number, half: number, skin: Ramp) {
  const body = ramp(C.body), body2 = ramp(C.body2), trim = ramp(C.trim), sleeve = C.sleeve ? ramp(C.sleeve) : body, apron = C.apron ? ramp(C.apron) : null;
  const G = { group: 20 }, down = -t; // rows to the foot of the picture
  // arms, then the chest between them
  for (const m of [-1, 1]) s.limb(m * (half - 3), t + 6, m * (half - 1), 4, 5, 5.4, sleeve, { group: 18, bias: m < 0 ? 0 : -1 });
  const slope = [6, 9, 11, 13, 14];
  s.loft(t, Array.from({ length: down }, (_, j) => { const w = Math.min(half - 4, slope[j] ?? 99); return [-w, w] as const; }), body, G);
  // folds
  for (let j = 7; j < down; j++) { s.tint(-9 + (j >> 2), t + j, -1); s.tint(9 - (j >> 2), t + j, -1); }
  const vee = (m: Ramp, n: number) => { for (let j = 0; j < n; j++) for (let x = -(n - j); x <= n - j; x++) s.mark(x, t + j, m, x > 1 ? -1 : 0); };
  /** A row of studs or a seam down the middle. */
  const studs = (c: string, from: number, step = 4) => { for (let j = from; j < down; j += step) { s.px(0, t + j, c); s.px(1, t + j, "#1a1418"); } };
  /** Straps over the shoulders to a bib. */
  const bib = (m: Ramp, top: number) => {
    for (const k of [-1, 1]) s.limb(k * 8, t + 1, k * 6, t + top + 2, 1.1, 1.1, m, { group: 22 });
    s.loft(t + top, Array.from({ length: Math.max(0, down - top) }, (_, j) => (j < 1 ? [-6, 6] : [-7, 7]) as [number, number]), m, { group: 23 });
    for (let x = -5; x <= 5; x += 2) s.tint(x, t + top + 1, -1);
    s.px(-6, t + top + 1, "#d8c088"); s.px(6, t + top + 1, "#d8c088");
  };
  const collar = (m: Ramp, w = 7) => { s.loft(t - 1, [[-w, -2], [-w - 1, -2], [-w, -3]], m, { group: 24 }); s.loft(t - 1, [[2, w], [2, w + 1], [3, w]], m, { group: 24, bias: -1 }); };
  switch (garb) {
    case "watch": {
      // mail to the throat, the town's blue over it, gold down its edges and the badge on the breast
      const mail = ramp("#848c96");
      s.loft(t - 2, even(6, 7, 7, 6), mail, { group: 24 });
      for (let j = -2; j < 2; j++) for (let x = -7; x <= 7; x++) if ((x + j) & 1) s.tint(x, t + j, -1);
      for (const m of [-1, 1]) for (let j = 3; j < down; j++) for (let x = half - 6; x <= half + 3; x++) if ((x + j) & 1) s.tint(m * x, t + j, -1);
      for (let j = 2; j < down; j++) for (const m of [-1, 1]) { const e = Math.min(half - 6, 7 + j); s.mark(m * e, t + j, trim); s.mark(m * (e - 1), t + j, trim, -1); }
      for (const [x, dy, c] of [[0, 5, "#ffe890"], [-1, 6, "#e8c050"], [0, 6, "#fff6c8"], [1, 6, "#d2a844"], [-2, 7, "#e8c050"], [-1, 7, "#ffe890"], [0, 7, "#ffe890"], [1, 7, "#d2a844"], [2, 7, "#a87c2c"], [-1, 8, "#d2a844"], [0, 8, "#e8c050"], [1, 8, "#a87c2c"], [0, 9, "#a87c2c"]] as const) s.px(x, t + dy, c);
      break;
    }
    case "fleece": // a fleece round the shoulders, toggled at the neck
      s.loft(t - 2, even(8, 11, 13, 14, 15, 14, 12), trim, { group: 24 });
      for (let j = 0; j < 7; j++) for (let x = -14; x <= 14; x += 3) s.tint(x + (j & 1), t - 2 + j, -1);
      s.rect(-1, t + 3, 3, 2, "#8a5a24"); s.px(-1, t + 3, "#c88a3c");
      break;
    case "beekeeper": case "fen": case "soot": vee(trim, 4); bib(apron!, 5); break;
    case "labourer": vee(skin, 4); collar(body, 6); bib(apron!, 6); break;
    case "apprentice": vee(trim, 3); collar(trim, 5); bib(apron!, 6); break;
    case "smith":
      vee(skin, 3); bib(apron!, 4);
      for (const [x, dy] of [[-3, 9], [4, 11], [1, 7]] as const) { s.tint(x, t + dy, -1); s.tint(x + 1, t + dy, -1); }
      break;
    case "innkeeper": vee(trim, 4); collar(trim, 7); bib(apron!, 8); break;
    case "adventurer": {
      const cloak = ramp(C.cloak ?? "#4a3830");
      for (const m of [-1, 1]) s.loft(t, Array.from({ length: down }, (_, j) => { const o = Math.min(half + 2, 9 + j * 2), i = Math.min(half - 4, 5 + j); return (m < 0 ? [-o, -i] : [i, o]) as [number, number]; }), cloak, { group: 26, bias: m < 0 ? 0 : -1 });
      s.loft(t - 2, even(7, 8, 7), cloak, { group: 27 });
      vee(trim, 2); s.limb(-10, t + 3, 9, t + 15, 1.2, 1.2, body2, { group: 28 }); // the pack's strap
      s.ball(0, t + 1, 2, 1.8, trim, { group: 29 }); s.px(-1, t, "#fff6d0");
      break;
    }
    case "resident":
      if (apron) { vee(skin, 3); collar(apron, 7); bib(apron, 7); } else { vee(trim, 5); collar(trim, 6); studs(C.trim, 6); }
      break;
    case "elder": // a wrap, crossed over the chest
      vee(body2, 3);
      s.limb(-13, t + 3, 3, t + 16, 3, 3.4, trim, { group: 24 }); s.limb(13, t + 3, -3, t + 16, 3, 3.4, trim, { group: 25, bias: -1 });
      s.ball(0, t + 13, 1.6, 1.6, ramp("#c89c48"), { group: 29 });
      break;
    case "hunter": { // the hood's cape, and the quiver's strap
      const cape = ramp(C.cloak ?? "#426a38");
      s.loft(t - 1, even(8, 11, 13, 15, 16, 17, 16, 14), cape, { group: 24 });
      for (const x of [-9, -3, 4, 10]) for (let j = 3; j < 7; j++) s.tint(x, t - 1 + j, -1);
      s.limb(-9, t + 6, 6, t + 17, 1.2, 1.2, ramp("#6a4226"), { group: 28 }); s.px(0, t + 2, "#c89c48"); s.px(1, t + 2, "#8a6420");
      break;
    }
    case "forager": // the basket's straps, and a sprig in the shirt
      vee(skin, 3); collar(body, 6);
      for (const m of [-1, 1]) s.limb(m * 8, t + 1, m * 9, 0, 1.3, 1.3, ramp("#ab8450"), { group: 28 });
      s.line(-3, t + 11, -1, t + 7, "#6a9a3a", true); s.px(-2, t + 7, "#8abc48"); s.px(0, t + 8, "#8abc48"); s.px(0, t + 6, "#c8e070");
      break;
    case "armourer": { // a grey doublet, red in the slashes, buckled at the throat
      collar(body, 6);
      for (const m of [-1, 1]) for (const j of [8, 12, 16]) s.limb(m * (half - 2), t + j, m * (half + 1), t + j - 1, 0.7, 0.7, ramp("#c89a4a"), { group: 30 });
      for (const x of [-4, 4]) for (let j = 5; j < down; j++) s.mark(x, t + j, body2);
      studs(C.trim, 3, 3);
      break;
    }
    case "jeweller": { // a robe, its collar gold, a stone at the throat
      s.loft(t - 2, [[-7, -2], [-8, -3], [-9, -4], [-8, -5]], trim, { group: 24 }); s.loft(t - 2, [[2, 7], [3, 8], [4, 9], [5, 8]], trim, { group: 24, bias: -1 });
      for (let j = 2; j < down; j++) { s.mark(-3, t + j, trim, -1); s.mark(3, t + j, trim, -1); }
      s.ball(0, t + 3, 1.8, 1.8, ramp("#d23c50"), { group: 29 }); s.px(-1, t + 2, "#ffc8d0");
      break;
    }
    case "tailor": { // shirtsleeves and a waistcoat, the tape round the neck
      vee(body2, 6); studs(C.trim, 8, 3);
      for (const m of [-1, 1]) for (let j = 0; j < down; j++) { const x = m * (6 + (j > 6 ? 0 : 0)); s.mark(x, t + j, trim); s.mark(x + 1, t + j, trim, -1); if (j % 3 === 0) s.px(x, t + j, "#6a4a20"); }
      break;
    }
    case "clerk": vee(body2, 6); collar(body, 7); s.loft(t + 1, [[-1, 1], [-2, 2], [-1, 1]], ramp("#a03c34"), { group: 29 }); s.px(8, t + 8, "#f4f0e0"); s.line(8, t + 8, 10, t + 4, "#f4f0e0", true); break;
  }
}

// ---------------------------------------------------------------- made things
// ---- the Treasury Guardian, in the inks of its sprite (npcArt.ts), at the portrait's own pixel
const PLATE: Ramp = ["#222333", "#374058", "#55637c", "#8194ab", "#aec2d1"], GILT: Ramp = [AU.d, AU.m, AU.l, AU.h, AU.g];
const VELVET: Ramp = [CR.d, CR.m, CR.l, CR.h, "#d8755b"], COPPER: Ramp = [RU.d, RU.m, RU.w, RU.l, RU.h];
const PIT = "#14151f", GLINT = "#d9e0de";

/**
 * Paint the Treasury Guardian's helm, gorget and breast. It is drawn at the picture's own size like everybody else, never
 * its sprite enlarged: pixels of two sizes in one picture show. Dark or bowed, the helm hangs forward and shows its crown.
 */
export function paintGuardian(s: Sculpt, f: Face) {
  const light = f.light ?? 1, low = !!f.bow || light === 0, y = low ? -27 : -33; // y: the visor's top row

  /** Plate beaten into a dome: polished, so the light sits high on it and its underside goes dark. */
  const dome = (cx: number, cy: number, rx: number, ry: number, group: number) => {
    s.ball(cx, cy, rx, ry, PLATE, { group });
    for (let r = Math.ceil(cy - ry); r <= cy + ry; r++) for (let x = Math.ceil(cx - rx); x <= cx + rx; x++) {
      const u = (x - cx) / rx, v = (r - cy) / ry;
      if (u * u + v * v <= 1) s.tint(x, r, Math.round(-1.5 * v - 0.3 * u));
    }
  };

  // ---- the breastplate, and the keep's seal cut into it: the eye in the triangle
  s.loft(-16, even(11, 13, 14, 15, 15, 15, 15, 15, 15, 14, 14, 14, 13, 13, 13, 12), PLATE, { group: 10, bias: -1 });
  for (let j = 0; j < 10; j++) { s.mark(-j - 1, -11 + j, GILT, 1); s.mark(-j, -11 + j, GILT, 1); s.mark(j, -11 + j, GILT); s.mark(j + 1, -11 + j, GILT); }
  for (let j = 2; j < 10; j++) s.rect(1 - j, -11 + j, 2 * j - 1, 1, PIT);
  s.rect(-3, -5, 7, 1, PLATE[3]); s.rect(-2, -6, 5, 1, PLATE[2]); s.rect(-2, -4, 5, 1, PLATE[2]);
  // (only a coal behind the split: the gem is not what drives it)
  s.rect(0, -6, 1, 3, light ? "#e6944c" : "#6a3a24"); s.px(0, -5, light ? "#ffd08a" : "#8a4a2a");
  for (const [x, r] of [[-12, -9], [-11, -8], [-11, -7], [-12, -6]] as const) s.tint(x, r, -1); // struck through from the missing shoulder

  // ---- the broken shoulder: a shell with the arm gone from under it, and what hangs out
  for (const [x0, r0, x1, r1] of [[-19, -9, -20, -1], [-16, -8, -17, -3], [-14, -8, -14, -1]] as const) s.limb(x0, r0, x1, r1, 0.7, 0.5, COPPER, { group: 14 });
  dome(-17, -14, 6.4, 6.6, 20);
  for (const [x, r, n] of [[-19, -16, 3], [-20, -15, 4], [-19, -14, 5], [-18, -13, 3], [-17, -12, 2]] as const) s.rect(x, r, n, 1, PIT);
  s.px(-16, -16, PLATE[4]); s.px(-15, -15, PLATE[4]); s.px(-14, -13, PLATE[3]);
  for (let x = -21; x <= -12; x++) s.mark(x, -9, GILT);

  // ---- the good one: a bell, two chevrons chased round it
  dome(18, -10, 7.6, 9.4, 20);
  for (let x = 11; x <= 20; x++) for (const r of [-12, -6]) { const v = r + Math.abs(x - 16) * -0.5; s.mark(x, Math.round(v), GILT, 1); s.mark(x, Math.round(v) + 1, GILT, -1); }

  // ---- velvet at the throat, in folds
  s.loft(-22, even(9, 11, 12, 13, 13, 12, 10, 7), VELVET, { group: 30 });
  for (const [x0, r0, x1, r1] of [[-11, -19, -4, -16], [-7, -20, 0, -17], [11, -19, 4, -16], [7, -20, 1, -18]] as const) s.line(x0, r0, x1, r1, VELVET[0], true);
  for (const [x0, r0, x1, r1] of [[-10, -20, -4, -17], [9, -20, 4, -18]] as const) s.line(x0, r0, x1, r1, VELVET[3], true);

  // ---- the comb: horsehair blown back from a gilt socket, ragged at its end
  const top = y - 14;
  s.limb(1, top - 2, -7, top - 4, 2.4, 2.8, VELVET, { group: 40 });
  s.limb(-7, top - 4, -13, top + 1, 2.8, 1.8, VELVET, { group: 40 });
  s.limb(-13, top + 1, -15, top + 6, 1.7, 0.6, VELVET, { group: 40 }); s.limb(-11, top + 1, -11, top + 5, 1.4, 0.5, VELVET, { group: 40, bias: -1 });
  for (const [x0, r0, x1, r1, k] of [[0, -3, -7, -5, 3], [-1, -1, -7, -3, 0], [-7, -3, -12, 1, 0], [-8, -5, -13, -1, 3], [-10, -3, -14, 2, 1]] as const) s.line(x0, top + r0, x1, top + r1, VELVET[k], true);
  s.loft(top - 4, [[1, 5], [0, 6], [0, 6], [0, 5], [-1, 4], [-2, 3]], GILT, { group: 42 });

  // ---- the helm: a round skull, then the face
  const HELM = { group: 50 };
  if (low) dome(0, y - 5, 12.4, 9, HELM.group); else dome(0, y - 3, 12.4, 10.4, HELM.group);
  s.loft(y - 2, low ? even(12, 12, 12, 12, 12, 11, 10, 8) : even(12, 12, 12, 12, 12, 12, 12, 11, 11, 10, 10, 9, 7, 5), PLATE, HELM);
  const chin = low ? y + 5 : y + 11;
  // the crest band over the crown, and the brow, dipping to a nasal
  for (let r = y - 14; r < y - 2; r++) { s.mark(-2, r, GILT, 1); s.mark(-1, r, GILT, 1); s.mark(0, r, GILT); s.mark(1, r, GILT, -1); s.tint(2, r, -1); }
  for (let x = -13; x <= 13; x++) { const r = y - 3 + (Math.abs(x) < 3 ? 1 : 0); s.mark(x, r, GILT, x < 2 ? 1 : 0); s.mark(x, r + 1, GILT, x < 2 ? 0 : -1); }
  // old dents, and the light on the near side
  for (const [x, r] of [[6, -9], [7, -9], [7, -8], [8, -8], [-7, -6], [-6, -6], [-6, -5]] as const) s.tint(x, y + r, -1);
  s.line(-8, y - 9, -6, y - 11, GLINT, true);

  // ---- the visor
  const deep = low ? 3 : 5;
  for (let j = 0; j < deep; j++) { const w = 11 - (j === deep - 1 ? 2 : j === 0 ? 1 : 0); s.rect(-w, y + j, w * 2 + 1, 1, PIT); }
  s.mark(-1, y, GILT); s.px(0, y, GILT[1]);
  if (light) {
    const [edge, ice, hot, core] = light === 2 ? ["#2f86b8", "#7fd4ec", "#d2f6ff", "#ffffff"] : ["#1f5f92", "#329ed7", "#74dcf8", "#c4f4ff"];
    const e = y + (low ? 1 : 2);
    s.rect(-9, e, 19, 1, edge); s.rect(-7, e, 15, 1, ice); s.rect(-4, e, 9, 1, hot); s.rect(-2, e, 5, 1, core);
    if (!low) { s.rect(-7, e + 1, 15, 1, edge); s.rect(-4, e + 1, 9, 1, ice); s.rect(-2, e + 1, 5, 1, hot); }
  }

  // ---- under it the voice's grille, and a gilt rim round the jaw
  if (!low) for (const x of [-6, -4, -2, 0, 2, 4, 6]) { s.rect(x, y + 7, 1, Math.abs(x) > 4 ? 2 : 3, light === 2 ? "#3f94ac" : PIT); }
  const jaw = low ? [11, 10, 8] : [10, 9, 7, 5];
  jaw.forEach((w, j) => { const r = chin - jaw.length + 1 + j, inner = jaw[j + 1] ?? -1; for (let x = Math.max(0, inner); x <= w; x++) { s.mark(-x, r, GILT); s.mark(x, r, GILT, -1); } });
  for (const m of [-1, 1]) { s.ball(m * 11, y + (low ? 3 : 5), 1.5, 1.5, GILT, { group: 52 }); }
  s.finish();
}

/**
 * What `paint` draws through a Pen, seen close: the part of it `sw` x `sh` px from (sx, sy) at twice the size, its
 * diagonals smoothed (Scale2x: a corner takes the colour of two like neighbours that meet at it).
 */
export function closeUp(paint: (p: Pen) => void, sx: number, sy: number, sw = W >> 1, sh = H >> 1): HTMLCanvasElement {
  const px: (string | null)[] = new Array(sw * sh).fill(null);
  // a stand-in for a canvas: only what a Pen uses of one
  const into = {
    fillStyle: "#000",
    fillRect(x: number, y: number, w: number, h: number) {
      for (let j = Math.max(0, y - sy); j < Math.min(sh, y - sy + h); j++) for (let i = Math.max(0, x - sx); i < Math.min(sw, x - sx + w); i++) px[j * sw + i] = this.fillStyle;
    },
  };
  paint(new Pen(into as unknown as CanvasRenderingContext2D, false));
  const { c, ctx } = makeCanvas(sw * 2, sh * 2);
  const at = (x: number, y: number) => px[Math.min(sh - 1, Math.max(0, y)) * sw + Math.min(sw - 1, Math.max(0, x))];
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const o = at(x, y), up = at(x, y - 1), right = at(x + 1, y), left = at(x - 1, y), low = at(x, y + 1);
    const quarter = [
      left === up && left !== low && up !== right ? up : o, up === right && up !== left && right !== low ? right : o,
      low === left && low !== right && left !== up ? left : o, right === low && right !== up && low !== left ? low : o,
    ];
    quarter.forEach((col, k) => { if (col) { ctx.fillStyle = col; ctx.fillRect(x * 2 + (k & 1), y * 2 + (k >> 1), 1, 1); } });
  }
  return c;
}

/** A guard golem's; the slit burns brighter as it speaks. */
const guardGolem = (f: Face) => closeUp((p) => {
  drawGuardGolem(p, 0, 0, guardGolemPose({ facing: "down", phase: 0, moving: false, t: 0, swing: -1 }));
  if (f.mouth) { p.r(-3, -20, 6, 1, "#ff3926"); p.r(-2, -20, 4, 1, "#fff0c0"); }
}, -11, -29);

// ---------------------------------------------------------------- the pictures
const cache = new Map<string, HTMLCanvasElement>();
function picture(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = cache.get(key);
  if (!c) {
    if (cache.size > 400) cache.clear();
    cache.set(key, (c = make()));
  }
  return c;
}

/** Paint a picture of the portrait's size with a Sculpt. */
function sculpted(paint: (s: Sculpt) => void): HTMLCanvasElement {
  const s = new Sculpt(W, H, W >> 1, H), { c, ctx } = makeCanvas(W, H), p = new Pen(ctx, false);
  paint(s);
  p.ox = s.ox; p.oy = s.oy;
  drawRuns(p, s.runs());
  return c;
}

/** A person's portrait, by outfit, look and face. */
export function bust(garb: Outfit, l: FolkLook, age: Age, f: Face): HTMLCanvasElement {
  return picture(`${garb}|${age}|${Object.values(l).join(",")}|${f.mood}|${f.mouth}|${+f.blink}`, () => sculpted((s) => paintBust(s, garb, l, age, f)));
}

/** The portrait of whoever is speaking (transparent round them), or null for a body nobody has made one for. */
export function portraitOf(a: Actor, f: Face): HTMLCanvasElement | null {
  if (a.npc === "guardian") return picture(`guardian|${f.light ?? 1}|${+!!f.bow}`, () => sculpted((s) => paintGuardian(s, f)));
  if (a.person) {
    const arch = archetypeOf(a);
    return arch.construct ? picture(`golem|${+!!f.mouth}`, () => guardGolem(f)) : bust(arch.garb, a.person.look, arch.age, f);
  }
  if (a.keeper) { const d = keeperDress(a.keeper.shop, a.keeper.name); return bust(d.outfit, d.look, "adult", f); }
  return null;
}

/** Does somebody blink at `t` (seconds)? Each at a time of their own, now and then twice. */
export function blinks(id: string, t: number): boolean {
  const k = (t + hash01(id, 31) * 10) % 4.3;
  return k < 0.13 || (k > 0.3 && k < 0.4 && hash01(id, 32) < 0.5);
}
