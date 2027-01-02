// Townsfolk sprites (presentation). One painter for every person in the world: a look (sim/folk.ts: FolkLook) and an
// outfit (content/folk.ts: Garb, or a shopkeeper's: keeperArt.ts) give skin, hair, build and clothes; a pose (what
// they are doing, which way they face and look, the animation frame) gives the posture and what is in their hands.
//
// A person is sculpted onto a small pixel grid (art/sculpt.ts: one light from the upper left, hue-shifted ramps,
// seams where an arm crosses the body, a dark outline), then emitted as rects through Pen, albedo and emissive (a
// lantern or a lamplighter's wick glows; nothing else does). Sprites are cached by everything that changes a pixel,
// so a crowd costs one drawImage each per frame.
import { makeSprite, type Sprite } from "./util";
import type { Facing } from "./golem";
import type { ChatIcon } from "./content/folk";
import { hatKind, type HatKind, type Outfit } from "./content/outfits";
import { drawText, textWidth } from "./font";
import { wrapText } from "./ui/textWrap";
import { naturalHead, SEATED, type FolkLook, type FolkPose } from "./sim/folk";
import { Sculpt, drawRuns, ramp, OUTLINE, type Ramp } from "./art/sculpt";

const OUT = OUTLINE;
const BW = 44, BH = 54, OX = 22, OY = 48;
/** Skin and hair by the look's picks, and the outfit's colours: the portraits (portraitArt.ts) are painted from the same ones. */
export const SKIN = ["#f0c9a6", "#e0ae86", "#c48e66", "#a4724c", "#85583a", "#62402c"];
export const HAIR = ["#35262a", "#56321f", "#7a4a28", "#a8602a", "#d3a24e", "#c4662c", "#8e8b8a", "#e2ddd2"];
const EYE = "#2a1a1c";
const WOOD = "#7a5230", WOOD_D = "#4e341e", IRON = "#a2adb8", IRON_D = "#636b76", STEEL = "#e2e9f0";
const GLOW = { hot: "#fff0b0", mid: "#ffc060", low: "#ff8a30" };

export { hatKind, type HatKind, type Outfit } from "./content/outfits";

export interface Garbs { body: string; body2: string; legs: string; shoe: string; trim: string; cloak?: string; apron?: string; sleeve?: string }
/** Outfit colours by garb and the look's cloth / trim picks: muted, so a crowd reads as one town. */
export function colours(garb: Outfit, l: FolkLook): Garbs {
  const pick = <T,>(a: T[], i: number) => a[i % a.length];
  switch (garb) {
    case "fleece": return { body: pick(["#815a43", "#6b7745", "#876837", "#56796b"], l.cloth), body2: "#614129", legs: "#504534", shoe: "#392719", trim: "#e4d8b2" };
    case "beekeeper": return { body: "#d0bd89", body2: "#7e5826", legs: "#665333", shoe: "#412c18", trim: "#f4d684", apron: "#b69543" };
    case "fen": return { body: pick(["#557e82", "#49666a", "#526c85", "#547166"], l.cloth), body2: "#3c3e34", legs: "#423834", shoe: "#38271b", trim: "#9fc4b7", apron: "#644933" };
    case "soot": return { body: "#60585a", body2: "#322f32", legs: "#474048", shoe: "#362620", trim: "#c47342", apron: "#453931" };
    case "goblin": return { body: pick(["#7a5a3c", "#6a6448", "#5e5662", "#84603a"], l.cloth), body2: "#553c28", legs: "#4c4234", shoe: "#3a281a", trim: "#c8b48a" };
    case "watch": return { body: "#33548a", body2: "#d2a844", legs: "#46403c", shoe: "#33241a", trim: "#d2a844", sleeve: "#848c96" };
    case "labourer": return { body: pick(["#c2b08c", "#b4723c", "#7e9058", "#967060"], l.cloth), body2: "#76502e", legs: pick(["#66503a", "#525246", "#645846"], l.trim), shoe: "#3a281a", trim: "#46321e", apron: "#80582f" };
    case "apprentice": return { body: pick(["#948260", "#6e8296", "#a86e4c", "#846e96"], l.cloth), body2: "#544030", legs: pick(["#544638", "#464c54"], l.trim), shoe: "#3a281a", trim: "#46321e", apron: "#6a4a36" };
    case "adventurer": return { body: pick(["#8a3434", "#326a56", "#66548c", "#9c7830"], l.cloth), body2: "#46321f", legs: pick(["#564430", "#444448", "#544e3e"], l.trim), shoe: "#48301e", trim: pick(["#d6ac44", "#b4b4be", "#b86440", "#72a0b4"], l.trim), cloak: pick(["#4a3830", "#2e3e50", "#584430", "#46304a"], l.acc) };
    case "resident": return { body: pick(["#b46060", "#5e82b4", "#d2a04e", "#6ea470"], l.cloth), body2: "#6a4a36", legs: pick(["#665440", "#525268", "#645846"], l.trim), shoe: "#3a281a", trim: pick(["#e8e0c8", "#e0d0a4", "#d4c2b0", "#c2d4c2"], l.trim), apron: l.acc < 2 ? "#ece4ce" : undefined };
    case "elder": return { body: pick(["#76647a", "#66684e", "#8a745e", "#52687c"], l.cloth), body2: "#44362c", legs: "#4a4036", shoe: "#33241a", trim: pick(["#b8a882", "#ac8472", "#9898ac"], l.trim) };
    case "hunter": return { body: "#7c5432", body2: "#543822", legs: pick(["#544a36", "#484434"], l.trim), shoe: "#3a281a", trim: "#46321e", cloak: pick(["#426a38", "#56682e", "#346050", "#6a5630"], l.cloth) };
    case "forager": return { body: pick(["#9a8850", "#788044", "#8c6652", "#66806a"], l.cloth), body2: "#56422a", legs: "#544a36", shoe: "#3a281a", trim: "#e0c06a" };
    // ---- people of the road (content/roadfolk.ts)
    case "carter": return { body: pick(["#a88a5c", "#7c8468", "#9c6c4c", "#6c7688"], l.cloth), body2: "#4a3220", legs: pick(["#5a4a36", "#4a4842", "#62503a"], l.trim), shoe: "#382718", trim: pick(["#b04a3a", "#3e6c8c", "#d0a448", "#5f8050"], l.acc) };
    case "traveller": return { body: pick(["#8e7450", "#6f7a5c", "#8a5f4c", "#66707e"], l.cloth), body2: "#553a24", legs: pick(["#54463a", "#484a4e", "#5e5040"], l.trim), shoe: "#3c2a1c", trim: pick(["#d8c8a0", "#c8b48c", "#bcc4b0"], l.hat), cloak: pick(["#56684c", "#74583e", "#4a5c70", "#7c4a42"], l.acc) };
    case "merchant": return { body: pick(["#6c3152", "#2c5f60", "#5a3c70", "#87512a"], l.cloth), body2: pick(["#a8413c", "#3d5f8c", "#c08a30"], l.trim), legs: "#3f3630", shoe: "#2c1e16", trim: pick(["#dccaa6", "#b39a78", "#e6dfd0"], l.acc) };
    case "soldier": return { body: "#8a1c24", body2: "#d8ac48", legs: "#3e3c44", shoe: "#2a1e18", trim: "#d8ac48", sleeve: "#848c96" };
    case "courier": return { body: "#a62c30", body2: "#e0b24c", legs: "#cdbf9c", shoe: "#33231a", trim: "#f0c860", cloak: "#6e1a24" };
    case "scholar": return { body: pick(["#3e4264", "#4c4652", "#2f4d4c", "#58423a"], l.cloth), body2: "#a8926a", legs: "#37343a", shoe: "#2c2018", trim: "#d4c8a6" };
    case "furs": return { body: pick(["#6c5b47", "#56606c", "#76523f", "#5d5f43"], l.cloth), body2: "#3f2d1f", legs: pick(["#4e4234", "#45484c"], l.trim), shoe: "#4a3626", trim: pick(["#9a8060", "#c0b094", "#7d6a5a"], l.acc) };
    case "doublet": return { body: pick(["#c65c2c", "#2b8a7c", "#b53c58", "#c99a24"], l.cloth), body2: pick(["#7a2f22", "#1f4f5e", "#3c3470"], l.trim), legs: pick(["#3b4a78", "#6c2c4a", "#345a40"], l.acc), shoe: "#3a281a", trim: "#f2e6c0", sleeve: pick(["#ecdcae", "#e2b454", "#d8cfe0", "#8fb0b8"], l.acc) };
    case "plaid": return { body: pick(["#8c7c5c", "#70705e", "#85694c"], l.cloth), body2: "#46331f", legs: "#5a4b3a", shoe: "#3b2a1c", trim: pick(["#913f38", "#3f6450", "#4c5080", "#8a682c"], l.trim) };
    case "smith": return { body: "#8c4a34", body2: "#3c2a22", legs: "#46403c", shoe: "#2e2018", trim: "#c89048", apron: "#5c4030" };
    case "armourer": return { body: "#4c566c", body2: "#8a2e30", legs: "#3c3840", shoe: "#2e2018", trim: "#d8b050", sleeve: "#7a2c30" };
    case "jeweller": return { body: "#62408a", body2: "#3e2a58", legs: "#3a3046", shoe: "#2e2028", trim: "#ecc456", sleeve: "#54367a" };
    case "tailor": return { body: "#2e7a78", body2: "#e8dcc0", legs: "#46405a", shoe: "#33241a", trim: "#f0d060", sleeve: "#e8dcc0" };
    case "innkeeper": return { body: "#a85a3a", body2: "#54382a", legs: "#56463a", shoe: "#33241a", trim: "#e8d4a0", apron: "#eee6d2" };
    case "clerk": return { body: "#3e6a4a", body2: "#dcd2b8", legs: "#453c34", shoe: "#2e2018", trim: "#c89c48" };
  }
}

/** The pixel grid one person is sculpted into, coordinates relative to the feet (x 0 is the middle column, y -1 the ground row). */
export class FolkGrid extends Sculpt {
  constructor(strike = false, box: [w: number, h: number, ox: number, oy: number] = strike ? [46, 60, 23, OY] : [BW, BH, OX, OY]) { super(...box); }
}

export interface FolkArtPose {
  facing: Facing;
  /** Where the head looks, if not where the body faces. */
  head: Facing | null;
  pose: FolkPose;
  /** Walk frame (0..7), or the motion's frame (0..3 for a SMOOTH pose, else 0..1; strike 0..2). */
  frame: number;
  runFrame?: number;
  carry: boolean;
  /** A lit lantern in the off hand (the watch by night). */
  lantern: boolean;
  /** The lamplighter's pole instead of the spear. */
  pole: boolean;
  /** At home (the watch): the spear is on its hook. */
  offDuty?: boolean;
  blink: boolean;
  /** What is still on them: a body, which is stripped a piece at a time (corpseArt.ts). Absent: dressed, as the living are. */
  worn?: FolkWorn;
}
/** The pieces a person's clothes come off in, and what the watch hold. Where a piece is gone their linen shows. */
export interface FolkWorn { head: boolean; torso: boolean; legs: boolean; spear: boolean; lantern: boolean }
/** Undyed linen: what everybody has on under their clothes. */
const LINEN = "#d6ccb4";

/** Motions drawn in four frames (there and back through a middle), so the swing reads. */
export const SMOOTH: ReadonlySet<FolkPose> = new Set<FolkPose>(["hammer", "chop", "hoe", "dig", "sweep", "wave", "chat", "feed", "draw", "warm", "eat", "mend", "stir", "knead", "play"]);
export const WALK_FRAMES = 8;

/** A foot's place in a walk, `k` 0..1 round the cycle: [how far ahead, how high]. */
function stepAt(k: number, stride: number): [number, number] {
  k = ((k % 1) + 1) % 1;
  if (k < 0.5) return [stride / 2 - stride * (k / 0.5), 0];
  const s = (k - 0.5) / 0.5;
  return [-stride / 2 + stride * s, Math.sin(s * Math.PI) * 2.2];
}

/** Paint one person. Exported for the preview sheet and tests. */
export function paintFolk(gd: FolkGrid, garb: Outfit, l: FolkLook, age: "young" | "adult" | "old", p: FolkArtPose) {
  const C = colours(garb, l);
  const skin = ramp(SKIN[l.skin % SKIN.length]), hair = ramp(HAIR[l.hair % HAIR.length]);
  // (a body: what has been taken off it. The linen under it is a short shirt and knee drawers, a child's down to the wrist and ankle)
  const W = p.worn, noTorso = !!W && !W.torso, noLegs = !!W && !W.legs, linen = ramp(LINEN);
  const body = noTorso ? linen : ramp(C.body), body2 = ramp(C.body2), legs = noLegs ? linen : ramp(C.legs), shoe = noLegs ? skin : ramp(C.shoe), trim = ramp(C.trim);
  const cloakR = C.cloak ? ramp(C.cloak) : null, apron = C.apron ? ramp(C.apron) : null;
  const side = p.facing === "left" || p.facing === "right", back = p.facing === "up";
  // a body facing right is one facing left, mirrored before it is lit
  gd.flip = p.facing === "right";
  const pose = p.pose;
  const young = age === "young", old = age === "old";
  const hw = l.build === 2 || garb === "smith" || garb === "innkeeper" ? 4 : 3;
  const broad = l.build === 2 || garb === "smith" || garb === "innkeeper" || garb === "armourer";
  const legH = young ? 4 : 5 + (l.tall && !old ? 1 : 0);
  const torsoH = young ? 6 : 7;
  const running = p.runFrame !== undefined, gait = p.runFrame ?? p.frame;
  const walking = pose === "walk" || running;
  const f = p.frame & 1;
  // how far through a two-ended motion this frame is (0 .. 1)
  const k = SMOOTH.has(pose) ? [0, 0.5, 1, 0.5][p.frame & 3] : f;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * k);
  const bob = running ? [0, 1, 0, -1][gait % 4] : walking && gait % 4 === 1 ? -1 : 0;
  const breath = (pose === "stand" || pose === "sit" || pose === "lean") && f ? 1 : 0;
  const sitting = SEATED.has(pose), crouching = pose === "crouch";
  const lower = sitting ? 3 : crouching ? 3 : 0;
  const hips = -legH - 2 + lower + bob; // the torso's bottom row
  const tb = hips, tt = tb - torsoH + 1 + breath; // torso top row
  const stoop = old ? 1 : 0;
  const skirt = !noTorso && ((garb === "resident" && l.fem === 1) || garb === "elder" || garb === "jeweller" || garb === "merchant" || garb === "scholar");
  const bare = noTorso ? !young : garb === "labourer" || garb === "smith" || garb === "innkeeper";
  const sleeve = C.sleeve && !noTorso ? ramp(C.sleeve) : body;

  // ------------------------------------------------------------ lying down (asleep on a bedroll, seen from above)
  if (pose === "lie") {
    gd.flip = false;
    gd.loft(-22, [[-4, 4], [-4, 4], [-4, 4], [-4, 4], [-4, 4], [-4, 4]], ramp("#d8d0bc"));                    // pillow
    gd.ball(0, -18, 3.4, 3.2, skin);
    gd.loft(-22, [[-2, 2], [-3, 3], [-4, 4]], hair);
    gd.rect(-4, -19, 1, 3, hair[2]); gd.rect(4, -19, 1, 3, hair[1]);
    gd.px(-2, -17, skin[0]); gd.px(-1, -17, skin[0]); gd.px(1, -17, skin[0]); gd.px(2, -17, skin[0]);
    gd.px(0, -15, skin[1]);
    if (l.beard === 1) gd.loft(-15, [[-2, 2], [-1, 1]], hair);
    const blanket = ramp(C.body);
    gd.loft(-14, [[-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-4, 4]], blanket);
    gd.rect(-5, -14, 11, 2, trim[3]); gd.rect(-5, -12, 11, 1, trim[1]);
    for (const [x, y] of [[-2, -8], [-2, -7], [-2, -6], [2, -8], [2, -7], [2, -6], [0, -10]]) gd.tint(x, y, -1);
    gd.finish();
    return;
  }

  // ------------------------------------------------------------ things worn on the back
  const tw = side ? 2 : hw + (broad ? 1 : 0); // half width of the torso
  const backItem = () => {
    if (garb === "forager") { // a wicker basket
      const a = side ? 2 : -5, b = side ? 7 : 5, y0 = tt - 2;
      const wicker = ramp("#ab8450");
      gd.loft(y0, [[a, b], [a, b], [a, b], [a, b], [a, b], [a, b], [a, b], [a + 1, b - 1], [a + 1, b - 1]], wicker);
      for (let y = y0 + 2; y < y0 + 9; y += 2) for (let x = a + 1; x < b; x += 2) gd.tint(x + ((y >> 1) & 1), y, -1);
      gd.loft(y0 - 1, [[a, b]], ramp("#d2ac6c"));
      gd.px(a + 1, y0 - 2, "#6a9a3a"); gd.px(a + 2, y0 - 3, "#8abc48"); gd.px(b - 2, y0 - 2, "#8abc48"); gd.px(b - 1, y0 - 2, "#6a9a3a");
    }
    if (garb === "hunter") { // a quiver, fletchings over the shoulder
      const x = side ? 4 : 3;
      gd.limb(x, tt - 1, x - (side ? 0 : 1), tt + 6, 1.1, 1.1, ramp("#6a4226"));
      for (const [dx, dy, c] of [[0, -3, "#e4dccc"], [1, -4, "#d2503c"], [2, -3, "#e4dccc"], [1, -2, "#8a6a44"], [0, -2, "#d2503c"]] as const) gd.px(x + dx, tt + dy, c);
    }
    if (garb === "adventurer" || garb === "traveller" || garb === "furs" || garb === "plaid") { // a pack with a rolled blanket strapped over it
      const a = side ? 2 : -4, b = side ? 6 : 4;
      gd.loft(tt + 1, [[a, b], [a, b], [a, b], [a, b], [a + 1, b - 1]], ramp("#7a5432"));
      gd.limb(a, tt, b, tt, 1.2, 1.2, ramp(garb === "adventurer" ? (C.trim === "#d6ac44" ? "#8a4438" : "#5a7a66") : garb === "traveller" ? "#a89468" : C.trim));
      gd.px((a + b) >> 1, tt + 3, C.trim);
    }
  };
  const cloak = () => {
    if (!cloakR) return;
    const len = garb === "hunter" || garb === "courier" || sitting ? torsoH + 1 : torsoH + legH - 1;
    const sway = walking ? [0, 0, 1, 1, 0, 0, -1, -1][p.frame & 7] : 0;
    const rows: [number, number][] = [];
    for (let j = 0; j < len; j++) {
      const flare = j > len * 0.55 ? 1 : 0;
      rows.push(side ? [0 + (j > 2 ? 1 : 0), 3 + flare + (walking && j > len - 4 ? 1 : 0)] : [-tw - 2 - flare + (j < 1 ? 1 : 0) + (j > len - 3 ? sway : 0), tw + 2 + flare - (j < 1 ? 1 : 0) + (j > len - 3 ? sway : 0)]);
    }
    gd.loft(tt, rows, cloakR, { bias: back ? 0 : -1 });
    if (back) for (let j = 2; j < len; j++) { gd.tint(-2 + (j > len - 4 ? sway : 0), tt + j, -1); gd.tint(2 + (j > len - 4 ? sway : 0), tt + j, -1); }
  };

  if (!back && !W) backItem();
  if (!back && !noTorso) cloak();

  // ------------------------------------------------------------ legs and boots
  const tall = !noLegs && (garb === "adventurer" || garb === "hunter" || garb === "watch" || garb === "smith" || garb === "traveller" || garb === "soldier" || garb === "courier" || garb === "furs");
  /** A boot: its sole on row `y`, toe towards the facing. */
  const boot = (x0: number, w: number, y: number, far: boolean) => {
    gd.block(x0, y - 1, w, 2, shoe, { bias: far ? -1 : 0 });
    if (tall) gd.block(x0 + (side ? 1 : 0), y - 3, side ? 2 : w, 2, shoe, { bias: far ? -1 : 1 });
  };
  if (pose === "ride") {
    // astride: the thigh down along the saddle, the foot in its stirrup below the line the others stand on
    if (side) { gd.limb(0, tb + 1, -3.5, tb + 4, 1.4, 1.1, legs); gd.limb(-3.5, tb + 4, -3, tb + 7, 1, 0.8, legs); boot(-5, 4, tb + 8, false); }
    else for (const m of [-1, 1]) { gd.limb(m * 3, tb + 1, m * 5.5, tb + 3, 1.4, 1.1, legs, { bias: m > 0 ? -1 : 0 }); gd.limb(m * 5.5, tb + 3, m * 6, tb + 6, 1, 0.9, legs, { bias: m > 0 ? -1 : 0 }); boot(m < 0 ? -7 : 5, 3, tb + 8, false); }
  } else if (sitting || crouching) {
    if (side) {
      gd.limb(1, tb + 1, -4, tb + 1, 1.2, 1, legs, { bias: -1 });
      gd.limb(0, tb + 2, -5, tb + 2, 1.2, 1, legs);
      gd.limb(-5, tb + 2, -5, -2, 1, 0.8, legs);
      boot(-7, 4, -1, false);
    } else {
      for (const m of [-1, 1]) {
        const x0 = m < 0 ? -4 : 1;
        gd.block(x0, tb + 1, 4, 2, legs, { bias: 0 });
        gd.block(x0 + (m < 0 ? 0 : 1), tb + 3, 3, Math.max(0, -3 - tb - 2), legs, { bias: -1 });
        boot(x0 + (m < 0 ? 0 : 1), 3, -1, false);
      }
    }
  } else if (side) {
    for (const [off, far] of [[0.5, true], [0, false]] as const) {
      const [ahead, rise] = walking ? stepAt(gait / 8 + off, running ? 10 : 7) : [far ? -1 : 1, 0];
      const lift = running ? rise * 1.6 : rise;
      const fx = -Math.round(ahead) + (far ? 1 : 0), fy = -1 - Math.round(lift);
      const kx = fx * 0.5 - (lift > 0.5 ? 1.5 : 0), ky = (tb + fy) / 2;
      gd.limb(far ? 0.5 : -0.5, tb, kx, ky, 1.15, 0.9, legs, { bias: far ? -1 : 0, group: far ? 11 : 12 });
      gd.limb(kx, ky, fx, fy - 1, 0.9, 0.75, legs, { bias: far ? -1 : 0, group: far ? 11 : 12 });
      boot(fx - 2, 4, fy, far);
    }
  } else {
    for (const [m, off] of [[-1, 0], [1, 0.5]] as const) {
      const lift = walking ? Math.round(stepAt(gait / 8 + off, 2)[1] * (running ? 1.6 : 1)) : 0;
      const x0 = m < 0 ? -3 : 1;
      gd.block(x0, tb + 1, 3, Math.max(1, -2 - tb - lift), legs, { bias: m > 0 ? -1 : 0 });
      if (noLegs && !young) gd.block(x0, -4, 3, 2, skin, { bias: m > 0 ? -1 : 0 }); // the shins, below the knee
      if (noLegs) gd.block(x0, -2, 3, 2, skin, { bias: m > 0 ? -1 : 0 });
      else boot(x0 - (m < 0 ? 1 : 0), 4, -1 - lift, false);
    }
  }

  // ------------------------------------------------------------ torso
  const top = tt, T = { group: 20 };
  {
    const rows: [number, number][] = [];
    for (let j = 0; j < torsoH - breath; j++) {
      if (side) rows.push(j === 0 ? [-2, 2] : broad && j > 2 ? [-4, 3] : [-3, 3]);
      else {
        const gut = (garb === "innkeeper") && j > 2 ? 1 : 0;
        const waist = !broad && j > 2 && j < torsoH - 2 ? 1 : 0;
        rows.push(j === 0 ? [-tw + 1, tw - 1] : [-tw + waist - gut, tw - waist + gut]);
      }
    }
    gd.loft(top, rows, body, T);
  }
  const belt = tb - 1;
  const front = !back;
  if (skirt && !sitting && !crouching) {
    // a dress or a long robe: the skirt widens to the ankles and hides the legs
    const rows: [number, number][] = [];
    const sway = walking ? [0, 1, 1, 0, 0, -1, -1, 0][p.frame & 7] : 0;
    for (let y = tb + 1, j = 0; y <= -3; y++, j++) {
      const flare = Math.min(2, Math.floor((j + 1) / 2)), s = y > -5 ? sway : 0;
      rows.push(side ? [-3 - (flare > 1 ? 1 : 0) + s, 2 + (flare > 0 ? 1 : 0) + s] : [-tw - flare + 1 + s, tw + flare - 1 + s]);
    }
    gd.loft(tb + 1, rows, body, T);
    for (let j = 1; j < rows.length; j++) { const [a, b] = rows[j]; gd.tint(a + 2, tb + 1 + j, -1); if (!side) gd.tint(b - 2, tb + 1 + j, -1); }
    if (rows.length) for (let x = rows[rows.length - 1][0]; x <= rows[rows.length - 1][1]; x++) gd.tint(x, tb + rows.length, -1);
  }
  /** A bib and skirt of cloth or leather over the front. */
  const wearApron = (m: Ramp, bib: boolean, drop: number) => {
    if (!front) { for (let x = -tw; x <= tw; x++) gd.mark(x, belt, m); if (!side) { gd.mark(-2, top + 1, m); gd.mark(2, top + 1, m); gd.mark(-1, top + 2, m); gd.mark(1, top + 2, m); gd.mark(0, top + 3, m); } return; }
    const rows: [number, number][] = [];
    const y0 = bib ? top + 2 : belt, y1 = sitting || crouching ? tb + 1 : tb + drop;
    for (let y = y0; y <= y1; y++) rows.push(side ? [-4 + (y < top + 3 ? 1 : 0), -2] : y < belt ? [-2, 2] : [-tw + 1, tw - 1]);
    gd.loft(y0, rows, m, { group: 21 });
    if (bib && !side) { gd.mark(-2, top + 1, m); gd.mark(2, top + 1, m); gd.mark(-3, top, m, -1); gd.mark(3, top, m, -1); }
    for (let x = -tw; x <= tw; x++) gd.tint(x, belt, -1);
  };
  const beltRow = (col: string, buckle?: string) => {
    for (let x = -tw - 1; x <= tw + 1; x++) gd.mark(x, belt, ramp(col));
    if (buckle && front) { gd.px(side ? -3 : 0, belt, buckle); gd.px(side ? -2 : 1, belt, buckle); }
  };
  const vee = (m: Ramp) => { if (!front) return; if (side) { gd.mark(-3, top + 1, m); gd.mark(-2, top, m); return; } for (const [x, y] of [[-1, 0], [0, 0], [1, 0], [0, 1], [0, 2]]) gd.mark(x, top + y, m); };

  if (noTorso) {
    // the shirt: open at the neck, loose over the waist
    vee(skin);
    if (!side) for (const x of [-2, 2]) gd.tint(x, belt, -1);
  } else switch (garb) {
    case "watch": case "soldier": {
      if (!side) {
        // the tabard: the town's blue, or the Throne's crimson, over mail, gold down its edges and a gold badge
        const mail = ramp("#848c96");
        for (let y = top; y <= belt; y++) { for (const x of [-tw, tw]) gd.mark(x, y, mail); if (y < belt) for (const x of [-tw + 1, tw - 1]) gd.mark(x, y, trim, -1); }
        if (front) for (const [x, y, c] of [[0, 1, "#ffe890"], [-1, 2, "#d2a844"], [0, 2, "#ffe890"], [1, 2, "#d2a844"], [0, 3, "#a87c2c"]] as const) gd.px(x, top + y, c);
      } else for (let y = top; y < belt; y++) gd.mark(-3, y, trim, -1);
      beltRow("#5a3c22", "#ffe890");
      gd.loft(tb + 1, [side ? [-3, 2] : [-tw, tw]], body, T);
      for (let x = side ? -3 : -tw; x <= (side ? 2 : tw); x++) gd.mark(x, tb + 1, trim);
      break;
    }
    case "fleece":
      gd.loft(top, side ? [[-3, 3], [-4, 3], [-3, 2]] : [[-tw, tw], [-tw - 1, tw + 1], [-tw, tw]], trim, { group: 22 });
      if (front) gd.px(0, top + 2, "#aa702b");
      beltRow(C.body2); break;
    case "fen": case "beekeeper": case "soot": vee(trim); wearApron(apron!, true, garb === "fen" ? 3 : 2); break;
    case "carter": // a smock, loose over the hips, and a neckerchief
      gd.loft(tb + 1, [side ? [-3, 2] : [-tw, tw]], body, T);
      beltRow(C.body2, "#c8a860");
      if (side) { for (let x = -3; x <= 1; x++) gd.mark(x, top, trim); gd.mark(-3, top + 1, trim, -1); }
      else { for (let x = -2; x <= 2; x++) gd.mark(x, top, trim); if (front) { for (let x = -1; x <= 1; x++) gd.mark(x, top + 1, trim); gd.mark(0, top + 2, trim, -1); } }
      break;
    case "traveller": {
      beltRow(C.body2, "#c8b070");
      if (!front) break;
      vee(trim);
      if (!side) for (let j = 0; j < torsoH - 2; j++) gd.mark(tw - 1 - j, top + j, body2);
      const x = side ? 1 : -tw - 1; // the satchel
      gd.block(x, belt, 3, 3, ramp("#7a5632")); gd.px(x + 1, belt + 1, "#c8a860");
      break;
    }
    case "merchant": { // a long coat, fur at the collar and down the front, and a purse
      if (front && !side) for (let y = top + 1; y <= (sitting || crouching ? belt : -4); y++) { gd.mark(0, y, trim, y & 1 ? 0 : -1); gd.mark(1, y, trim, -1); }
      gd.loft(top, side ? [[-3, 2], [-3, 3]] : [[-tw, tw], [-tw, tw]], trim, { group: 22 });
      for (let x = -tw; x <= tw; x += 2) gd.tint(x, top + 1, -1);
      beltRow(C.body2, "#f0d070");
      if (front) { const x = side ? 0 : -tw + 1; gd.block(x, belt + 1, 2, 2, ramp("#c89a3c")); gd.px(x, belt, "#7a5418"); }
      break;
    }
    case "courier": { // a short coat, gold down its front, and the bag with the Throne's seal
      if (front) { if (side) for (let y = top + 1; y < belt; y += 2) gd.px(-3, y, C.trim); else for (let y = top + 1; y < belt; y += 2) { gd.px(-1, y, C.trim); gd.px(1, y, C.trim); } }
      beltRow("#2e1e16", C.trim);
      if (!side) for (let j = 0; j < torsoH - 2; j++) gd.mark(front ? -tw + 1 + j : tw - 1 - j, top + j, ramp("#5a3a22"));
      const x = side ? 1 : front ? tw - 1 : -tw - 2;
      gd.block(x, belt - 1, 4, 4, ramp("#8a5a32")); gd.px(x + 1, belt + 1, "#f0c860"); gd.px(x + 2, belt + 1, "#c04234");
      break;
    }
    case "scholar": { // a gown, a cord round it, and a book on a strap
      vee(trim); beltRow(C.body2);
      if (!front) break;
      if (!side) { gd.px(-1, belt + 1, C.body2); gd.px(-1, belt + 2, C.body2); }
      const x = side ? 0 : tw - 1;
      gd.block(x, belt + 1, 3, 3, ramp("#8a3238")); gd.px(x + 2, belt + 2, "#efe8d6");
      break;
    }
    case "furs": { // a pelt over the shoulders and a fur hem
      beltRow(C.body2, "#b8b0a0");
      const hem: [number, number] = side ? [-3, 2] : [-tw, tw];
      gd.loft(tb + 1, [hem], trim, T);
      gd.loft(top, side ? [[-3, 3], [-4, 4], [-4, 4], [-3, 3]] : [[-tw, tw], [-tw - 1, tw + 1], [-tw - 1, tw + 1], [-tw, tw]], trim, { group: 22 });
      for (let j = 0; j < 4; j++) for (let x = -tw - 1 + (j & 1); x <= tw + 1; x += 2) gd.tint(x, top + j, j === 3 ? -2 : -1);
      for (let x = hem[0]; x <= hem[1]; x += 2) gd.tint(x, tb + 1, -1);
      if (front) { gd.px(side ? -3 : 0, top + 2, "#d8c070"); if (!side) gd.px(0, top + 3, "#a88a3c"); }
      break;
    }
    case "doublet": // slashed in another colour, and a ruff
      for (let y = top + 1; y < belt; y++) for (const x of side ? [-1, 1] : [-2, 0, 2]) gd.mark(x, y, body2, x > 0 ? -1 : 0);
      for (let x = side ? -3 : -tw + 1; x <= (side ? 2 : tw - 1); x++) gd.mark(x, top, trim, x & 1 ? 0 : -1);
      beltRow(C.body2, C.trim);
      if (!sitting && !crouching) gd.loft(tb + 1, [side ? [-3, 2] : [-tw, tw]], body, T);
      break;
    case "plaid": { // a length of checked wool: round the waist, and over the one shoulder
      const check = (x: number, y: number) => gd.mark(x, y, trim, ((x + 40) % 3 === 0 ? -1 : 0) + ((y + 40) % 3 === 0 ? -1 : 0));
      if (!sitting && !crouching) { gd.loft(tb + 1, side ? [[-3, 2], [-3, 3], [-3, 3]] : [[-tw, tw], [-tw, tw], [-tw - 1, tw + 1]], trim, T); for (let y = tb + 1; y <= tb + 3; y++) for (let x = side ? -3 : -tw - 1; x <= (side ? 3 : tw + 1); x++) check(x, y); }
      beltRow(C.body2, "#c0b8a8");
      for (let j = 0; j < torsoH - 1; j++) for (let d = 0; d < 3; d++) { const x = side ? -3 + d + (j >> 1) : front ? -tw + j + d : tw - j - d; if (Math.abs(x) <= tw + 1) check(x, top + j); }
      break;
    }
    case "labourer": vee(skin); wearApron(apron!, true, 2); break;
    case "apprentice":
      vee(trim); wearApron(apron!, true, 1);
      if (front && !side) { gd.tint(-1, top + 4, -1); gd.tint(1, belt + 1, -1); }
      break;
    case "smith":
      wearApron(apron!, true, 3);
      if (front) { if (!side) { gd.px(-2, top + 2, C.trim); gd.px(2, top + 2, C.trim); } for (const x of side ? [-3] : [-1, 1]) gd.tint(x, belt + 2, -1); gd.px(side ? -3 : 2, belt + 1, IRON); gd.px(side ? -3 : 2, belt + 2, WOOD); }
      break;
    case "innkeeper": vee(trim); wearApron(apron!, false, 3); break;
    case "adventurer": {
      beltRow("#3a2818", C.trim);
      if (front) {
        if (!side) { for (let j = 0; j < torsoH - 2; j++) gd.mark(-tw + 1 + j, top + j, body2); vee(trim); }
        // a sword at the hip
        const sx = side ? 2 : -tw - 1;
        gd.line(sx, belt, sx + (side ? 2 : -2), belt + 5, "#5a5560", true); gd.px(sx, belt - 1, C.trim); gd.px(sx - 1, belt, C.trim); gd.px(sx + 1, belt, C.trim); gd.px(sx, belt - 2, WOOD_D);
      }
      break;
    }
    case "resident":
      vee(trim);
      if (apron && front) wearApron(apron, false, skirt ? 3 : 1);
      if (!skirt) { beltRow(C.body2, "#d8c070"); if (front && !side) for (let y = top + 1; y < belt; y++) { gd.mark(-tw + 1, y, body2); gd.mark(tw - 1, y, body2, -1); gd.mark(-tw, y, body2); gd.mark(tw, y, body2); } }
      else beltRow(C.body2);
      break;
    case "elder": {
      // a shawl round the shoulders, knotted in front
      gd.loft(top, side ? [[-3, 2], [-4, 3], [-3, 3]] : [[-tw, tw], [-tw - 1, tw + 1], [-tw, tw]], trim, { group: 22 });
      if (front && !side) { gd.px(0, top + 3, trim[1]); gd.px(-1, top + 3, trim[2]); gd.px(0, top + 4, trim[0]); gd.tint(0, top + 1, -1); }
      else if (back) { gd.tint(0, top + 2, -1); gd.px(0, top + 3, trim[1]); }
      break;
    }
    case "hunter":
      beltRow("#3a2818", "#c8c0b0");
      if (front) for (let j = 0; j < torsoH - 2; j++) gd.mark(side ? -2 + (j >> 1) : -tw + j, top + j, ramp("#4a2e1a"));
      if (front && !side) { gd.tint(-1, top + 1, 1); gd.px(tw - 1, belt + 1, "#8a6238"); gd.px(tw - 1, belt + 2, "#6a4a2a"); }
      break;
    case "forager":
      beltRow(C.body2);
      if (front && !side) { for (let y = top; y < belt; y++) { gd.mark(-tw + 1, y, ramp("#8a623a")); gd.mark(tw - 1, y, ramp("#8a623a"), -1); } }
      if (front) { const x = side ? -1 : -tw - 1; gd.block(x, belt + 1, 3, 3, ramp("#9a7244")); gd.px(x + 1, belt + 1, C.trim); }
      vee(trim);
      break;
    case "armourer": {
      // a polished breastplate over a red gambeson
      const steel = ramp("#8c98a8");
      for (let y = top + 1; y < belt; y++) for (let x = side ? -3 : -tw + 1; x <= (side ? 1 : tw - 1); x++) gd.mark(x, y, steel);
      if (front && !side) { for (let y = top + 1; y < belt; y++) gd.tint(0, y, 1); gd.px(-2, top + 2, STEEL); gd.px(-2, top + 3, STEEL); gd.px(tw - 1, top + 1, C.trim); gd.px(-tw + 1, top + 1, C.trim); }
      beltRow("#46301e", C.trim);
      for (let x = side ? -3 : -tw; x <= (side ? 2 : tw); x++) gd.mark(x, tb, body2);
      break;
    }
    case "jeweller":
      beltRow(C.trim);
      if (front) {
        if (!side) { for (const [x, y] of [[-2, 0], [-2, 1], [-1, 2], [0, 3], [1, 2], [2, 1], [2, 0]]) gd.px(x, top + y, y === 3 ? "#ff6a7a" : C.trim); gd.px(0, top + 4, "#c8324a"); }
        else { gd.px(-3, top + 1, C.trim); gd.px(-3, top + 2, C.trim); gd.px(-3, top + 3, "#ff6a7a"); }
        for (let y = tb + 2; y <= -4; y++) gd.mark(side ? -3 : 0, y, trim, -1);
      }
      break;
    case "tailor":
      if (!side) { for (let y = top; y <= belt; y++) for (const x of [-1, 0, 1]) if (front) gd.mark(x, y, body2); if (front) { gd.px(0, top + 2, "#8a6a40"); gd.px(0, top + 4, "#8a6a40"); } }
      else gd.mark(-3, top + 1, body2);
      // the measuring tape, loose about the neck
      if (front) for (const x of side ? [-2] : [-2, 2]) for (let y = 0; y < 6; y++) gd.px(x, top + y, y % 3 === 2 ? "#6a4a20" : C.trim);
      else { gd.px(-1, top, C.trim); gd.px(0, top, C.trim); gd.px(1, top, C.trim); }
      beltRow(C.body2 === "#e8dcc0" ? "#3a2c44" : C.body2);
      if (front && !side) { gd.px(tw - 1, belt - 1, "#d84050"); gd.px(tw - 1, belt - 2, STEEL); }
      break;
    case "clerk":
      vee(body2);
      beltRow("#46321e", C.trim);
      if (front && !side) { for (let y = top + 3; y < belt; y++) gd.px(0, y, C.trim); gd.tint(-2, top + 2, 1); }
      break;
  }

  // ------------------------------------------------------------ arms
  const armMat = sleeve, shoulderY = top + 1;
  type H = { x: number; y: number };
  const arm = (sx: number, dx: number, dy: number, far: boolean, out: number): H => {
    const hx = sx + dx, hy = Math.min(-2, shoulderY + dy);
    // the elbow: a bend outward, deeper the nearer the hand is to the shoulder
    const d = Math.hypot(hx - sx, hy - shoulderY), bend = Math.max(0, 7 - d) * 0.42;
    const ex = (sx + hx) / 2 + out * bend, ey = (shoulderY + hy) / 2 + bend * 0.4;
    const g = far ? 30 : out < 0 ? 31 : 32, o = { group: g, bias: far ? -1 : 0 };
    gd.limb(sx, shoulderY, ex, ey, 0.95, 0.75, armMat, o);
    gd.limb(ex, ey, hx, hy - 0.5, 0.75, 0.65, bare ? skin : armMat, o);
    const X = Math.round(hx - 0.25), Y = Math.round(hy);
    gd.block(X - (out < 0 ? 1 : 0), Y - 1, 2, 2, skin, { group: g, bias: far ? -1 : 0 });
    return { x: X, y: Y };
  };
  const A = side ? 0 : tw + 1.4, dn = torsoH - 1;
  let main: H, off: H;
  if (side) {
    // the far arm first (darker), then the body's near side over it
    const far = (dx: number, dy: number) => arm(1, dx, dy, true, 1);
    const near = (dx: number, dy: number) => arm(0, dx, dy, false, 1);
    const sw = walking ? Math.round(stepAt(p.frame / 8, 6)[0]) : 0;
    switch (pose) {
      case "aim": off = far(-8, 1); main = near(1, 1); break;
      case "hammer": off = far(-5, 4); main = near(mix(-1, -5), mix(-7, 4)); break;
      case "chop": case "dig": case "hoe": off = far(mix(-1, -6), mix(-4, 5)); main = near(mix(1, -4), mix(-5, 5)); break;
      case "sweep": off = far(-3, 4); main = near(mix(-2, -5), 5); break;
      case "hang": case "stretch": off = far(-3, -8); main = near(-4, -8); break;
      case "wave": off = far(0, dn); main = near(mix(-2, -5), -8); break;
      case "chat": off = far(0, dn); main = near(-5, mix(2, -1)); break;
      case "drink": off = far(0, dn); main = near(-5, f ? -3 : 3); break;
      // at home: a cup or a spoon lifted from the table, a needle drawn, a book held up, the pot and the dough
      case "sup": off = far(-4, 3); main = near(-5, f ? -3 : 3); break;
      case "eat": off = far(-5, 3); main = near(mix(-6, -5), mix(3, -2)); break;
      case "mend": off = far(-5, 2); main = near(mix(-6, -3), mix(2, -1)); break;
      case "book": off = far(-5, 1); main = near(-5, 2); break;
      case "stir": off = far(-1, 4); main = near(mix(-7, -5), mix(3, 1)); break;
      case "knead": off = far(-5, mix(3, 5)); main = near(-5, mix(5, 3)); break;
      case "feed": off = far(-2, 4); main = near(-6, mix(1, 3)); break;
      case "draw": off = far(-5, mix(3, 1)); main = near(-5, mix(5, 2)); break;
      case "browse": off = far(-4, 3); main = near(-4, 4); break;
      case "warm": off = far(-6, mix(2, 1)); main = near(-6, mix(1, 2)); break;
      case "raise": off = far(0, dn); main = near(-3, -8); break;
      case "play": off = far(-7, 1); main = near(mix(-2, -3), mix(3, 5)); break;
      case "rein": case "ride": off = far(-5, 3); main = near(-5, 3 - f); break;
      case "lean": off = far(-3, 3); main = near(-3, 4); break;
      case "pay": off = far(0, dn); main = near(f ? -8 : -6, 1); break;
      case "point": off = far(0, dn); main = near(-7, f ? -3 : -1); break;
      case "note": off = far(-5, 2); main = near(f ? -4 : -5, 1); break;
      case "read": off = far(-5, 2); main = near(-5, 3); break;
      case "crouch": off = far(-5, -shoulderY - 3); main = near(-5 - f, -shoulderY - 3 - f); break;
      // frame 0 drawn back, 1 thrust home, 2 on guard
      case "strike": off = far(p.frame === 1 ? -7 : p.frame === 0 ? -1 : -5, 3); main = near(p.frame === 1 ? -7 : p.frame === 0 ? 4 : -2, p.frame === 1 ? 2 : 3); break;
      default: off = far(sw, dn - (sw ? 1 : 0)); main = near(-sw, dn - (sw ? 1 : 0));
    }
  } else {
    const L_ = (dx: number, dy: number) => arm(-A, dx, dy, false, -1);
    const R_ = (dx: number, dy: number) => arm(A, dx, dy, false, 1);
    const lu = walking ? Math.round(stepAt(p.frame / 8, 3)[0]) : 0;
    switch (pose) {
      case "hammer": off = L_(2, 4); main = R_(mix(1, -2), mix(-8, 4)); break;
      case "chop": case "dig": case "hoe": off = L_(mix(5, 3), mix(-3, 5)); main = R_(mix(-3, -4), mix(-6, 5)); break;
      case "sweep": off = L_(4, 3); main = R_(mix(-1, -3), 5); break;
      case "hang": case "stretch": off = L_(-1, -7); main = R_(1, -7); break;
      case "wave": off = L_(0, dn); main = R_(mix(1, 4), -8); break;
      case "chat": off = L_(0, dn); main = R_(mix(-2, -4), mix(3, 0)); break;
      case "drink": off = L_(0, dn); main = R_(-3, f ? -3 : 4); break;
      case "sup": off = L_(2, 4); main = R_(-3, f ? -3 : 4); break;
      case "eat": off = L_(3, 4); main = R_(mix(-2, -4), mix(4, -2)); break;
      case "mend": off = L_(3, 3); main = R_(mix(-3, 1), mix(3, 0)); break;
      case "book": off = L_(3, 2); main = R_(-3, 2); break;
      case "stir": off = L_(1, dn); main = R_(mix(-4, -1), mix(2, 3)); break;
      case "knead": off = L_(3, mix(3, 5)); main = R_(-3, mix(5, 3)); break;
      case "feed": off = L_(2, 4); main = R_(mix(2, 4), mix(4, 1)); break;
      case "draw": off = L_(4, mix(3, 1)); main = R_(-4, mix(2, 4)); break;
      case "browse": off = L_(3, 4); main = R_(-3, 4); break;
      case "warm": off = L_(3, mix(2, 3)); main = R_(-3, mix(3, 2)); break;
      case "raise": off = L_(0, dn); main = R_(1, -8); break;
      case "play": off = L_(-2, 1); main = R_(mix(-3, -2), mix(3, 5)); break;
      case "rein": case "ride": off = L_(3, 4 - f); main = R_(-3, 4 - f); break;
      case "lean": off = L_(0, dn); main = R_(0, 3); break;
      case "pay": off = L_(0, dn); main = R_(f ? 4 : 2, 2); break;
      case "point": off = L_(0, dn); main = R_(f ? 5 : 3, -4); break;
      case "note": off = L_(3, 3); main = R_(f ? -4 : -3, 3); break;
      case "read": off = L_(3, 3); main = R_(-3, 3); break;
      case "crouch": off = L_(2, -shoulderY - 3 - f); main = R_(-2, -shoulderY - 3 - (1 - f)); break;
      case "strike": {
        const reach = back ? (p.frame === 1 ? -3 : p.frame === 0 ? 4 : 0) : p.frame === 1 ? 6 : p.frame === 0 ? 0 : 3;
        off = L_(4, reach); main = R_(0, reach); break;
      }
      // (a body lies with one arm flung a little out)
      default: off = L_(W ? -2 : 0, dn + Math.min(0, lu) - (W ? 1 : 0)); main = R_(0, dn + Math.min(0, -lu));
    }
  }

  // ------------------------------------------------------------ what the hands hold
  const tool = (kind: string) => {
    const m = main, o = off;
    switch (kind) {
      case "spear": {
        const x = m.x + (side ? -1 : 1);
        gd.line(x, -1, x, -31 + (sitting ? 3 : 0), WOOD_D);
        const y = -32 + (sitting ? 3 : 0);
        gd.px(x, y, STEEL); gd.px(x, y - 1, STEEL); gd.px(x - 1, y, IRON); gd.px(x + 1, y, IRON_D); gd.px(x, y - 2, STEEL); gd.px(x, y - 3, IRON);
        gd.px(x - 1, y + 2, "#c84a3a"); gd.px(x + 1, y + 2, "#a03830"); gd.px(x - 1, y + 3, "#c84a3a");
        break;
      }
      case "thrust": {
        if (side) {
          // levelled at the golem (painted facing left)
          const tip = m.x - 11, butt = m.x + 10;
          gd.line(butt, m.y, tip, m.y, WOOD, true);
          gd.px(tip - 1, m.y, STEEL); gd.px(tip - 2, m.y, STEEL); gd.px(tip - 3, m.y, IRON); gd.px(tip - 1, m.y - 1, IRON); gd.px(tip - 1, m.y + 1, IRON_D);
          gd.px(tip + 1, m.y, "#c84a3a"); gd.px(tip + 2, m.y + 1, "#a03830");
        } else {
          const d = back ? -1 : 1, len = p.frame === 1 ? 11 : p.frame === 0 ? 5 : 8, x = m.x + 1, tip = m.y + d * len;
          gd.line(x, m.y - d * (18 - len), x, tip, WOOD, true);
          gd.px(x, tip + d, STEEL); gd.px(x, tip + 2 * d, STEEL); gd.px(x, tip + 3 * d, IRON); gd.px(x - 1, tip + d, IRON); gd.px(x + 1, tip + d, IRON_D);
        }
        break;
      }
      case "pole": {
        const top2 = pose === "raise" ? -41 : -32, x = m.x + 1;
        gd.line(x, pose === "raise" ? m.y + 5 : -1, x, top2 + 1, WOOD);
        gd.px(x + 1, top2, IRON_D, false); gd.px(x + 1, top2 + 1, IRON_D, false);
        gd.px(x + 1, top2 - 1, GLOW.hot, false, true); gd.px(x + 1, top2 - 2, GLOW.mid, false, true); gd.px(x + 2, top2 - 1, GLOW.low, false, true);
        break;
      }
      case "lantern": {
        const x = o.x, y = o.y + 1;
        gd.px(x, y, IRON_D, false); gd.rect(x - 1, y + 1, 3, 1, IRON_D);
        for (const [dx, dy] of [[-1, 2], [0, 2], [1, 2], [-1, 3], [0, 3], [1, 3]]) gd.px(x + dx, y + dy, dx === 0 ? GLOW.hot : GLOW.mid, true, true);
        gd.rect(x - 1, y + 4, 3, 1, IRON_D);
        break;
      }
      case "hammer": { const d = side ? -1 : 1; gd.line(m.x, m.y, m.x + d, m.y - 4, WOOD, true); gd.block(m.x + d - 2, m.y - 6, 4, 3, ramp("#767e8a")); gd.px(m.x + d - 2, m.y - 6, STEEL); break; }
      case "axe": {
        const ex = side ? m.x - mix(1, 4) : m.x + mix(1, -2), ey = m.y + mix(-6, 3);
        gd.line(m.x, m.y, ex, ey, WOOD, true); gd.block(ex - 2, ey - 1, 4, 3, ramp("#9aa4b0")); gd.px(ex - 2, ey, STEEL); gd.px(ex - 2, ey + 1, STEEL);
        break;
      }
      case "hoe": case "dig": {
        const ex = side ? m.x - mix(5, 6) : m.x - 5, ey = mix(m.y - 2, -1);
        gd.line(m.x + (side ? 1 : 2), m.y - 2, ex, ey, WOOD, true);
        if (kind === "hoe") gd.rect(ex - 1, ey, 3, 2, IRON_D); else { gd.rect(ex - 2, ey - 1, 3, 3, IRON); gd.px(ex - 2, ey, STEEL); }
        break;
      }
      case "broom": {
        const ex = (side ? m.x - 5 : m.x - 4) + mix(-1, 2);
        gd.line(m.x + 1, m.y - 4, ex, -3, WOOD, true); gd.loft(-3, [[ex - 1, ex + 1], [ex - 2, ex + 2], [ex - 2, ex + 2]], ramp("#ccaa5a"));
        gd.tint(ex - 1, -1, -1); gd.tint(ex + 1, -1, -1);
        break;
      }
      case "mug": gd.block(m.x - (side ? 2 : 1), m.y - 2, 3, 3, ramp("#96744a")); gd.rect(m.x - (side ? 2 : 1), m.y - 3, 3, 1, "#f6f0dc"); break;
      // a lute across the lap, its neck towards the off hand
      case "lute": {
        const wood = ramp("#b87a3c"), cx = side ? -2 : 1, cy = tb - 1;
        gd.limb(cx, cy, o.x + (side ? 0 : 1), o.y - 1, 0.7, 0.6, ramp("#5c3a22"), { group: 41 });
        gd.ball(cx, cy, side ? 2.6 : 3.2, 2.4, wood, { group: 42 }); gd.px(cx, cy, "#3a2414"); gd.px(cx - 1, cy, "#3a2414");
        gd.px(o.x + (side ? -1 : 0), o.y - 2, "#3a2414");
        break;
      }
      case "staff": { const x = m.x + (side ? -1 : 1); gd.line(x, -1, x, -24, WOOD_D); gd.px(x, -25, WOOD); gd.px(x, -12, WOOD); break; }
      case "goad": gd.line(m.x, m.y + 2, m.x + (side ? -5 : 3), m.y - 12, WOOD, true); break;
      // both reins, away over the beast's neck
      case "reins": if (side) gd.line(m.x - 1, m.y, m.x - 6, m.y + 1, "#4a3020"); else if (!back) for (const h of [m, o]) gd.px(h.x, h.y + 1, "#4a3020"); break;
      case "cane": gd.line(m.x + (side ? -1 : 1), m.y, m.x + (side ? -2 : 1), -1, WOOD, true); gd.px(m.x + (side ? 0 : 2), m.y - 1, WOOD_D); break;
      case "basket": { const x = m.x - 2; gd.loft(m.y + 1, [[x, x + 4], [x, x + 4], [x + 1, x + 3]], ramp("#ab8450")); gd.px(x + 1, m.y, "#8a623a"); gd.px(x + 3, m.y, "#8a623a"); gd.px(x + 1, m.y + 1, "#c8404a"); gd.px(x + 3, m.y + 1, "#d8a040"); break; }
      case "bow": {
        const x = o.x - (side ? 1 : 0), y = o.y;
        gd.line(x + 2, y - 8, x, y - 4, WOOD, true); gd.line(x, y - 4, x, y + 4, WOOD, true); gd.line(x, y + 4, x + 2, y + 8, WOOD, true);
        gd.line(x + 2, y - 8, main.x, main.y, "#e4dccc"); gd.line(main.x, main.y, x + 2, y + 8, "#e4dccc");
        gd.line(main.x, main.y, x - 2, y, "#c8b898"); gd.px(x - 3, y, STEEL, false); gd.px(x - 4, y, IRON, false);
        break;
      }
      case "sack": { const x = side ? -1 : main.x - 3; gd.loft(top - 6, [[x, x + 3], [x - 2, x + 5], [x - 2, x + 5], [x - 1, x + 4]], ramp("#ccbc8e"), { group: 40 }); gd.px(x + 1, top - 7, "#ab9a6c"); gd.px(x + 2, top - 7, "#e2d6ac"); gd.tint(x + 1, top - 4, -1); break; }
      case "cloth": gd.block(Math.min(m.x, o.x), Math.min(m.y, o.y) - 1, Math.abs(m.x - o.x) + 1, 5, ramp("#ece4d4")); break;
      case "rag": gd.block(Math.min(m.x, o.x), m.y - 1, 3, 3, ramp("#ece4d4")); break;
      case "grain": if (k > 0.3) for (const [a, b] of [[2, 2], [3, 4], [2, 6]]) gd.px(m.x + (side ? -a : a), m.y + Math.round(b * k), "#eccb78", false); break;
      case "rope": gd.line(m.x, m.y, m.x + (side ? -2 : -1), m.y + 6, "#bc9a68"); break;
      case "coin": { const cx = m.x + (side ? -2 : 2); gd.px(cx, m.y - 1, "#e8b830", false); gd.px(cx, m.y - 2, "#fff0a0", false); break; }
      case "slate": gd.block(o.x - 2, o.y - 3, 4, 4, ramp("#ece4cc")); gd.px(o.x - 1, o.y - 2, "#8a8478"); gd.px(o.x, o.y - 1, "#8a8478"); gd.px(m.x, m.y - 2, "#3a3028", false); break;
      // a spoon and the bowl it goes to; linen and a bright needle; an open book; a long ladle; dough
      case "spoon": gd.block(o.x - 2, o.y - 1, 5, 2, ramp("#b0683e")); gd.rect(o.x - 1, o.y - 2, 3, 1, "#c8963e"); gd.px(m.x, m.y - 2, STEEL); gd.px(m.x - (side ? 1 : 0), m.y - 3, IRON); break;
      case "linen": { const x0 = Math.min(m.x, o.x) - 1; gd.block(x0, Math.max(m.y, o.y), 6, 4, ramp("#d8ccb0")); gd.px(x0 + 1, Math.max(m.y, o.y) + 2, "#a83a34"); gd.px(m.x, m.y - 2, STEEL); break; }
      case "tome": { const x0 = side ? o.x - 3 : -3, y0 = Math.min(m.y, o.y) - 3; gd.block(x0, y0, side ? 4 : 7, 4, ramp("#7a2a30")); gd.rect(x0 + (side ? 0 : 1), y0, side ? 3 : 5, 3, "#efe8d6"); gd.px(x0 + (side ? 1 : 3), y0 + 1, "#a89e88"); if (!side) gd.px(x0 + 1, y0 + 1, "#8a8478"); break; }
      case "ladle": gd.line(m.x, m.y - 3, m.x + (side ? -2 : 0), m.y + 4, WOOD, true); gd.px(m.x + (side ? -3 : 0), m.y + 5, IRON); break;
      case "dough": gd.block(Math.min(m.x, o.x) - (side ? 2 : 0), Math.max(m.y, o.y), side ? 4 : Math.abs(m.x - o.x) + 1, 3, ramp("#ece0c4")); break;
      case "quill": gd.px(m.x, m.y - 2, "#f4f0e0"); gd.px(m.x + 1, m.y - 3, "#f4f0e0"); gd.px(m.x + 2, m.y - 4, "#d8d0c0"); break;
    }
  };

  // what each garb carries, by pose
  const held: string[] = [], armed = (garb === "watch" || garb === "soldier") && !p.offDuty && pose !== "play";
  if (W) { if (W.spear) held.push("spear"); }
  else if (armed) held.push(pose === "strike" ? "thrust" : p.pole ? "pole" : "spear");
  if (W ? W.lantern : p.lantern) held.push("lantern");
  if (garb === "elder" && !W && (pose === "stand" || pose === "walk" || pose === "lean")) held.push("cane");
  if (garb === "resident" && !W && l.acc === 0 && (pose === "walk" || pose === "browse" || pose === "stand")) held.push("basket");
  if (garb === "hunter" && pose === "aim") held.push("bow");
  if ((garb === "traveller" || garb === "furs") && !W && !p.carry && (pose === "stand" || pose === "walk" || pose === "lean")) held.push("staff");
  if (p.carry) held.push("sack");
  switch (pose) {
    case "hammer": held.push("hammer"); break;
    case "chop": held.push("axe"); break;
    case "hoe": held.push("hoe"); break;
    case "dig": held.push("dig"); break;
    case "sweep": held.push("broom"); break;
    case "drink": case "sup": held.push("mug"); break;
    case "eat": held.push("spoon"); break;
    case "mend": held.push("linen"); break;
    case "book": held.push("tome"); break;
    case "stir": held.push("ladle"); break;
    case "knead": held.push("dough"); break;
    case "hang": held.push("cloth"); break;
    case "feed": held.push("grain"); break;
    case "draw": held.push("rope"); break;
    case "play": held.push("lute"); break;
    case "rein": case "ride": held.push("reins"); break;
    case "pay": held.push("coin"); break;
    case "note": held.push("slate"); if (garb === "clerk") held.push("quill"); break;
    case "warm": if (garb === "innkeeper") held.push("rag"); break;
  }
  // the watch's spear rests in the off hand while the main hand works or waves
  const swap = armed && !W && !p.pole && pose !== "lean" && pose !== "stand" && pose !== "walk" && pose !== "strike";
  if (swap) { const t = main; main = off; off = t; }
  for (const h of held) tool(h);
  if (swap) { const t = main; main = off; off = t; }

  // ------------------------------------------------------------ the head
  // (it may look elsewhere than the body faces, a quarter turn at most: never round to the back)
  const hf: Facing = naturalHead(p.facing, p.head) ?? p.facing;
  const hside = hf === "left" || hf === "right", hback = hf === "up";
  // in the space the body is painted in (facing right is painted facing left), which way the head's profile points
  const headRight = hside && (p.facing === "right" ? hf === "left" : hf === "right");
  const lean = running && side ? 2 : 0;
  const M = (x: number) => (headRight ? -x : x) - lean;
  const HP = (x: number, y: number, c: string, line = true) => gd.px(M(x), y, c, line);
  const HL = (y: number, rows: [number, number][], m: Ramp, o: { group?: number; bias?: number } = { group: 50 }) =>
    gd.loft(y, rows.map(([a, b]) => (headRight ? [M(b), M(a)] : [M(a), M(b)]) as [number, number]), m, o);
  // (a nod dips the head, taking a note bows it, reading a board lifts it now and then)
  const dip = (pose === "browse" || pose === "crouch" || pose === "note" || pose === "mend" || pose === "book" || pose === "stir" || pose === "knead" ? 1 : 0) + (pose === "drink" && f ? -1 : 0) + (pose === "nod" && f ? 1 : 0) + (pose === "read" && f ? -1 : 0);
  const hb = tt - 1 + stoop + dip; // the chin's row
  const y = hb - 7;                // the crown's row
  const hat = W && !W.head ? "none" : hatKind(garb, l);
  const long = l.style === 1 || (l.fem === 1 && l.style !== 0);
  const bald = (old && !l.fem && l.style === 0) || (garb === "smith" && l.style === 0);
  const H = { group: 50 }, HH = { group: 51 };

  // long hair falls behind the shoulders
  if (long && !hback) {
    if (hside) HL(y + 3, [[1, 4], [1, 5], [1, 5], [1, 5], [2, 5], [2, 4]], hair, { group: 52, bias: -1 });
    else HL(y + 3, [[-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-4, 4]], hair, { group: 52, bias: -1 });
  }
  if (hback) {
    HL(y, [[-2, 2], [-3, 3], [-4, 4], [-4, 4], [-4, 4], [-4, 4], [-3, 3], [-2, 2]], bald ? skin : hair, H);
    if (bald) HL(y + 4, [[-4, 4], [-4, 4], [-3, 3]], hair, HH);
    if (long) HL(y + 6, [[-4, 4], [-4, 4], [-3, 3], [-2, 2]], hair, H);
    if (!bald) { HP(-2, y + 2, hair[4]); HP(-1, y + 1, hair[4]); HP(1, y + 4, hair[1]); HP(1, y + 5, hair[1]); HP(-2, y + 5, hair[1]); }
  } else if (hside) {
    // profile, facing left
    HL(y + 1, [[-3, 2], [-4, 3], [-4, 3], [-4, 3], [-4, 3], [-3, 2], [-2, 1]], skin, H);
    HP(-5, y + 5, skin[1], false);                            // nose
    HL(y, bald ? [[-1, 2], [1, 3]] : [[-2, 2], [-4, 3], [-4, 4]], bald ? skin : hair, HH);
    HL(y + 3, [[1, 4], [2, 4], [2, 4], [2, 3]], hair, HH);
    if (!bald) { HP(-2, y + 1, hair[4]); HP(-1, y + 1, hair[4]); HP(-4, y + 3, hair[1]); }
    // eye, brow, ear, mouth
    if (!p.blink) { HP(-3, y + 4, EYE); HP(-3, y + 5, EYE); } else HP(-3, y + 5, skin[0]);
    HP(-3, y + 3, hair[1]);
    HP(1, y + 4, skin[3]); HP(1, y + 5, skin[1]); HP(0, y + 4, skin[1]);
    HP(-3, y + 6, skin[1]);
    if (young || l.fem) HP(-2, y + 6, "#e08878");
    if (l.beard === 1) HL(y + 5, [[-4, -3], [-4, 0], [-3, 0], [-2, -1]], hair, HH);
    else if (l.beard === 2) { HP(-4, y + 6, hair[2]); HP(-3, y + 6, hair[2]); }
  } else {
    HL(y + 1, [[-3, 3], [-4, 4], [-4, 4], [-4, 4], [-4, 4], [-3, 3], [-2, 2]], skin, H);
    // ears
    HP(-5, y + 4, skin[2]); HP(5, y + 4, skin[1]); HP(-5, y + 5, skin[1]); HP(5, y + 5, skin[0]);
    if (bald) { HP(-4, y + 3, hair[2]); HP(-4, y + 4, hair[2]); HP(4, y + 3, hair[1]); HP(4, y + 4, hair[1]); HP(-2, y + 1, skin[4]); HP(-1, y + 1, skin[4]); HL(y, [[-2, 2]], skin, H); }
    else {
      HL(y, [[-2, 2], [-4, 3], [-4, 4]], hair, HH);
      // the fringe: parted, swept, or ragged
      const fr: [number, number][] = l.style === 3 ? [[-4, 0], [-2, 0], [0, 0], [2, 0], [4, 0]] : l.style === 1 ? [[-4, 0], [-3, 0], [3, 0], [4, 0]] : l.style === 2 ? [[-4, 0], [4, 0]] : [[-4, 0], [-3, 0], [-2, 0], [-1, 0], [4, 0]];
      for (const [x] of fr) HP(x, y + 3, hair[x < 0 ? 2 : 1]);
      HP(-4, y + 4, hair[2]); HP(4, y + 4, hair[0]);
      HP(-2, y + 1, hair[4]); HP(-1, y + 1, hair[4]); HP(-3, y + 2, hair[3]); HP(2, y + 2, hair[1]);
    }
    if (long) { for (let j = 3; j < 8; j++) { HP(-4, y + j, hair[2]); HP(4, y + j, hair[1]); } HP(-5, y + 6, hair[2]); HP(5, y + 6, hair[0]); }
    // brows, eyes, nose, mouth
    if (!p.blink) { for (const x of [-2, 2]) { HP(x, y + 4, EYE); HP(x, y + 5, EYE); } }
    else for (const x of [-3, -2, 2, 3]) HP(x, y + 5, skin[0]);
    HP(0, y + 5, skin[1]);
    HP(0, y + 6, skin[0]);
    if (young || l.fem) { HP(-3, y + 6, "#e08878"); HP(3, y + 6, "#d07868"); }
    if (l.beard === 1) { HL(y + 6, [[-4, 4], [-3, 3], [-2, 2]], hair, HH); HP(0, y + 6, skin[0]); HP(-4, y + 5, hair[2]); HP(4, y + 5, hair[1]); }
    else if (l.beard === 2) { HP(-2, y + 6, hair[2]); HP(-1, y + 6, hair[2]); HP(1, y + 6, hair[1]); HP(2, y + 6, hair[1]); }
  }
  // a bun or topknot
  if (l.style === 2 && hat === "none" && !bald) {
    if (hside) gd.ball(M(4), y + 1, 1.6, 1.6, hair);
    else { gd.ball(M(0), y - 1, 1.8, 1.4, hair, { group: 53 }); if (hback) HP(0, y, trim[3]); }
  }
  headwear(gd, hat, hf, y, C, M, HP, HL);
  // the jeweller's loupe and the clerk's spectacles
  if (garb === "clerk" && !hback) { if (hside) { HP(-4, y + 4, "#d8c070"); HP(-2, y + 4, "#d8c070"); HP(-1, y + 4, "#d8c070"); } else for (const x of [-3, -1, 0, 1, 3]) HP(x, y + 4, "#d8c070"); }
  if (garb === "jeweller" && !hback) { const x = hside ? -4 : 3; HP(x, y + 4, "#ecc456"); HP(x, y + 5, "#9adcf0"); if (!hside) { HP(3, y + 3, "#ecc456"); HP(4, y + 5, "#ecc456"); HP(3, y + 6, "#ecc456"); } }

  // things on the back, over the body when seen from behind
  if (back && !W) { cloak(); backItem(); if (garb === "hunter") gd.line(-4, top, 3, tb + 1, WOOD_D, true); }
  gd.finish();
}

/** `y` the crown's row; `HP` / `HL` paint in the head's own space (facing left in profile). */
function headwear(gd: Sculpt, kind: HatKind, hf: Facing, y: number, C: Garbs, M: (x: number) => number,
  HP: (x: number, y: number, c: string, line?: boolean) => void, HL: (y: number, rows: [number, number][], m: Ramp, o?: { group?: number; bias?: number }) => void) {
  const side = hf === "left" || hf === "right", back = hf === "up", G = { group: 60 };
  switch (kind) {
    case "helm": {
      const steel = ramp("#9ca8b6"), dark = ramp("#6c7684");
      HL(y - 2, side ? [[-2, 1], [-3, 3], [-4, 3], [-4, 4]] : [[-2, 2], [-3, 3], [-4, 4], [-4, 4]], steel, G);
      HL(y + 2, side ? [[-5, 5]] : [[-5, 5]], dark, { group: 61 });
      HP(0, y - 3, "#c84a3a"); HP(1, y - 3, "#a03830"); HP(side ? 1 : 0, y - 4, "#c84a3a");
      HP(-2, y - 1, "#f2f6fa"); HP(-3, y, "#f2f6fa");
      if (!back) { if (side) HL(y + 3, [[2, 4], [2, 4]], dark, { group: 61 }); else { HP(0, y + 3, C.trim); HP(-5, y + 3, "#6c7684"); HP(5, y + 3, "#525a68"); HP(-5, y + 4, "#6c7684"); HP(5, y + 4, "#525a68"); } }
      else HL(y + 3, [[-4, 4]], dark, { group: 61 });
      break;
    }
    case "hood": {
      const c = ramp(C.cloak ?? "#426a38");
      if (back) HL(y - 1, [[-2, 2], [-4, 4], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-4, 4], [-3, 3]], c, G);
      else if (side) { HL(y - 1, [[-3, 2], [-4, 4], [-5, 5]], c, G); HL(y + 2, [[0, 5], [1, 5], [1, 5], [1, 5], [1, 5], [0, 4]], c, G); }
      else {
        HL(y - 2, [[-1, 1], [-3, 3], [-4, 4], [-5, 5]], c, G);
        for (let j = 2; j < 9; j++) { gd.block(M(0) - 5, y + j, j < 7 ? 1 : 2, 1, c, G); gd.block(M(0) + (j < 7 ? 5 : 4), y + j, j < 7 ? 1 : 2, 1, c, G); }
        for (let x = -4; x <= 4; x++) gd.tint(x, y + 2, -1);
      }
      break;
    }
    case "cap": {
      const c = ramp(C.cloak ?? "#7c5a38");
      HL(y - 1, side ? [[-2, 2], [-4, 3], [-4, 4]] : [[-3, 2], [-4, 4], [-4, 4]], c, G);
      if (side) { HP(-5, y + 1, c[1]); HP(-6, y + 1, c[1]); } else if (!back) HL(y + 2, [[-3, 3]], ramp("#5a4028"), { group: 61 });
      HP(0, y - 2, c[3]);
      break;
    }
    case "straw": {
      const s = ramp("#dcbc66");
      HL(y - 2, side ? [[-2, 2], [-3, 3], [-3, 3]] : [[-2, 2], [-3, 3], [-3, 3]], s, G);
      HL(y + 1, side ? [[-3, 3]] : [[-3, 3]], ramp("#a0502e"), { group: 61 });
      HL(y + 2, side ? [[-7, 6]] : [[-7, 7]], s, G);
      HL(y + 3, [[-5, -4]], s, G); HL(y + 3, [[4, 5]], s, G);
      for (const x of [-5, -2, 1, 4]) gd.tint(M(x), y + 2, -1);
      break;
    }
    case "kerchief": {
      const c = ramp(C.trim);
      HL(y - 1, side ? [[-2, 2], [-4, 3], [-4, 4], [1, 4]] : [[-3, 2], [-4, 4], [-4, 4]], c, G);
      if (back) { HL(y + 2, [[-3, 3], [-2, 2], [-1, 1]], c, G); }
      else if (side) { HP(5, y + 2, c[1]); HP(5, y + 3, c[1]); HP(6, y + 4, c[0]); }
      else { HP(-4, y + 2, c[1]); HP(4, y + 2, c[0]); }
      HP(-2, y, c[4]);
      break;
    }
    case "band": {
      const c = ramp(C.trim);
      HL(y + 2, side ? [[-4, 3]] : [[-4, 4]], c, G);
      if (side || back) { HP(side ? 4 : 2, y + 3, c[1]); HP(side ? 5 : 2, y + 4, c[0]); }
      else if (C.trim === "#c89048") HP(0, y + 2, "#f0c070");
      break;
    }
    case "shawl": {
      const c = ramp(C.trim);
      if (back) HL(y - 1, [[-2, 2], [-4, 4], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-5, 5], [-4, 4]], c, G);
      else if (side) { HL(y - 1, [[-3, 2], [-4, 4], [-4, 5]], c, G); HL(y + 2, [[1, 5], [1, 5], [2, 5], [2, 5], [1, 4]], c, G); }
      else { HL(y - 1, [[-2, 2], [-4, 4], [-5, 5]], c, G); for (let j = 2; j < 8; j++) { gd.block(-5, y + j, 1, 1, c, G); gd.block(5, y + j, 1, 1, c, G); } }
      break;
    }
    case "flatcap": {
      const c = ramp("#6a5e54");
      HL(y - 1, side ? [[-3, 2], [-5, 4], [-4, 4]] : [[-3, 3], [-5, 5], [-4, 4]], c, G);
      if (side) { HP(-6, y, c[1]); } else if (!back) HL(y + 2, [[-3, 3]], ramp("#4a4038"), { group: 61 });
      HP(-2, y - 1, c[4]);
      break;
    }
    case "skullcap": {
      const c = ramp("#4a2e68");
      HL(y - 1, side ? [[-2, 2], [-3, 3], [-4, 3]] : [[-2, 2], [-3, 3], [-4, 4]], c, G);
      HP(0, y - 2, "#ecc456");
      break;
    }
    case "chaperon": { // a padded roll round the head, its cloth standing up out of it and hanging down one side
      const c = ramp(C.body2);
      HL(y - 3, side ? [[0, 3], [-2, 4], [-3, 4]] : [[1, 4], [-2, 5], [-4, 4]], c, G);
      HL(y, [[-5, 5], [-5, 5]], c, { group: 61 });
      for (const x of [-4, -1, 2]) { gd.tint(M(x), y, -1); gd.tint(M(x) + 1, y + 1, -1); }
      if (side) HL(y + 2, [[3, 5], [4, 5], [4, 5], [4, 5]], c, { group: 62, bias: -1 });
      else HL(y + 2, [[5, 6], [5, 6], [5, 6], [5, 5]], c, { group: 62, bias: -1 });
      break;
    }
    case "furcap": {
      const c = ramp(C.trim), crown = ramp(C.body);
      HL(y - 3, side ? [[-2, 2], [-3, 3]] : [[-2, 2], [-3, 3]], crown, G);
      HL(y - 1, side ? [[-5, 4], [-5, 5], [-5, 5]] : [[-5, 5], [-5, 5], [-5, 5]], c, { group: 61 });
      for (let r = -1; r < 2; r++) for (let x = -4 + (r & 1); x <= 4; x += 2) gd.tint(M(x), y + r, -1);
      if (back) HL(y + 2, [[-4, 4]], c, { group: 61 });
      break;
    }
    case "feather": {
      const c = ramp(C.body2);
      HL(y - 1, side ? [[-3, 2], [-5, 4], [-5, 5]] : [[-3, 3], [-5, 5], [-5, 5]], c, G);
      if (!back) for (const x of side ? [-6] : [-4, 4]) gd.tint(M(x), y + 1, -1);
      const s = side ? 1 : 3;
      for (const [x, r, k] of [[s, -1, 0], [s + 1, -2, 1], [s + 1, -3, 1], [s + 2, -4, 1], [s + 3, -4, 0], [s + 3, -5, 1], [s + 4, -5, 0]] as const) HP(x, y + r, k ? "#fff4d8" : "#d8c49a");
      break;
    }
    case "none": break;
  }
}

// ---------------------------------------------------------------- the cache and the draw call
const cache = new Map<string, Sprite>();
const lookKey = (l: FolkLook) => `${l.skin}${l.hair}${l.style}${l.beard}${l.build}${l.tall}${l.cloth}${l.trim}${l.hat}${l.acc}${l.fem}`;

export function folkSprite(garb: Outfit, age: "young" | "adult" | "old", l: FolkLook, p: FolkArtPose): Sprite {
  p = { ...p, head: naturalHead(p.facing, p.head) }; // one sprite (and cache entry) for every head that draws the same
  const key = `${garb}|${age}|${lookKey(l)}|${p.facing}|${p.head ?? "-"}|${p.pose}|${p.frame}|${p.runFrame ?? "-"}|${+p.carry}${+p.lantern}${+p.pole}${+p.blink}${+!!p.offDuty}`;
  let s = cache.get(key);
  if (s) return s;
  if (cache.size > 6000) cache.clear();
  const gd = new FolkGrid(p.pose === "strike");
  paintFolk(gd, garb, l, age, p);
  const runs = gd.runs();
  s = makeSprite(gd.w, gd.h, gd.ox, gd.oy, 0, (pen) => { pen.ox = gd.ox; pen.oy = gd.oy; drawRuns(pen, runs); });
  cache.set(key, s);
  return s;
}

/** Animation rate (frames per second) of each motion; 0: a still pose. */
export const POSE_RATE: Partial<Record<FolkPose, number>> = {
  stand: 1.1, sit: 0.8, lean: 0.9, hammer: 2.4, chop: 1.6, hoe: 1.3, dig: 1.4, sweep: 2.6, hang: 0.9, feed: 1.6, draw: 1.1, chat: 2.6, wave: 4, crouch: 0.8, warm: 0.6, browse: 0.4,
  pay: 1.6, point: 0.9, note: 3.2, nod: 2.8, shake: 3.2, read: 0.45,
  eat: 0.75, mend: 0.9, stir: 1, knead: 1.7, book: 0.3,
};

// ---------------------------------------------------------------- speech bubbles (drawn by the host on the world layer)
const PAPER = "#f2ead6", INK = "#2a2024";
/** Where a speech bubble went (px), so the next one does not cover it. */
export interface SpeechRect { x: number; y: number; w: number; h: number }

/** Something called out or said to a neighbour, in a bubble over the speaker's head (`x`: their middle, `y`: the bubble's foot). */
export function drawSpeech(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, viewW: number, placed: SpeechRect[] = []) {
  const lines = wrapText(text, 22).slice(0, 4);
  const w = Math.max(...lines.map((l) => textWidth(l))) + 8, h = lines.length * 7 + 5;
  const bx = Math.round(Math.min(Math.max(x - w / 2, 2), viewW - w - 2));
  let by = Math.round(y - h - 3);
  // several shouting at once: a bubble that would cover one already up goes above it
  for (let over: SpeechRect | undefined; (over = placed.find((r) => bx < r.x + r.w && bx + w > r.x && by < r.y + r.h && by + h > r.y));) by = over.y - h - 3;
  placed.push({ x: bx, y: by, w, h });
  ctx.fillStyle = OUT; ctx.fillRect(bx + 1, by, w - 2, h); ctx.fillRect(bx, by + 1, w, h - 2);
  ctx.fillStyle = PAPER; ctx.fillRect(bx + 1, by + 1, w - 2, h - 2);
  ctx.fillStyle = "#d8ccb0"; ctx.fillRect(bx + 1, by + h - 2, w - 2, 1);
  // the tail, pointing at the speaker
  const tx = Math.min(Math.max(x, bx + 4), bx + w - 5);
  ctx.fillStyle = OUT; ctx.fillRect(tx - 2, by + h - 1, 5, 1); ctx.fillRect(tx - 1, by + h, 3, 1); ctx.fillRect(tx, by + h + 1, 1, 2);
  ctx.fillStyle = PAPER; ctx.fillRect(tx - 1, by + h - 1, 3, 1); ctx.fillRect(tx, by + h, 1, 1);
  lines.forEach((l, i) => drawText(ctx, l, bx + 4, by + 3 + i * 7, INK));
}

/** Pictograms for townsfolk's own talk (7 x 6, `a` / `b` the icon's two colours). */
const ICONS: Record<ChatIcon, { px: string[]; a: string; b: string }> = {
  heart: { px: [".aa.aa.", "aabaaaa", "aaaaaaa", ".aaaaa.", "..aaa..", "...a..."], a: "#d84a5a", b: "#ffb0b8" },
  note: { px: ["...aaa.", "...a.a.", "...a.a.", ".aaa.a.", "aaaa.a.", ".aa.aa."], a: "#3a3060", b: "#3a3060" },
  mug: { px: ["bbbbb..", "aaaaaa.", "aaaaa.a", "aaaaa.a", "aaaaaa.", "aaaaa.."], a: "#a87a42", b: "#ffffff" },
  coin: { px: [".aaaaa.", "aabbbaa", "aabaaaa", "aabaaaa", "aabbbaa", ".aaaaa."], a: "#d8a830", b: "#fff0a0" },
  sword: { px: ["......a", ".....a.", "b...a..", ".b.a...", "..b....", ".b.b..."], a: "#a8b4c0", b: "#6a4a2a" },
  bang: { px: ["...a...", "...a...", "...a...", "...a...", ".......", "...a..."], a: "#c83a2a", b: "#c83a2a" },
  ask: { px: ["..aaa..", ".a...a.", "....a..", "...a...", ".......", "...a..."], a: "#3a5a9a", b: "#3a5a9a" },
  sun: { px: ["a..a..a", ".abbba.", "abbbbba", ".abbba.", "a..a..a", "......."], a: "#e0a020", b: "#ffd860" },
  moon: { px: ["..aaa..", ".aa....", "aa.....", "aa.....", ".aa....", "..aaa.."], a: "#7a86c8", b: "#7a86c8" },
  bread: { px: [".......", ".aaaaa.", "abababa", "aaaaaaa", ".aaaaa.", "......."], a: "#c88a3a", b: "#f0c878" },
  deer: { px: ["a.a.a.a", ".aa.aa.", "..aaa..", "..bbb..", "..bbb..", "...b..."], a: "#7a5434", b: "#9a6a44" },
  leaf: { px: ["....aa.", "..aaaa.", ".aabaa.", ".abaa..", "ba.....", "b......"], a: "#4a9a3a", b: "#6a4a2a" },
  stone: { px: [".......", "..aaa..", ".abbaa.", "aabaaaa", "aaaaaaa", "......."], a: "#7a7a80", b: "#a8a8b0" },
  laugh: { px: ["a..a..a", ".......", "aaaaaaa", "abbbbba", ".abbba.", "..aaa.."], a: "#3a2a20", b: "#e85a5a" },
  skull: { px: [".aaaaa.", "aaaaaaa", "ab.a.ba", "aaaaaaa", ".aa.aa.", ".a.a.a."], a: "#e8e0d0", b: "#e8e0d0" },
  hammer: { px: ["aaaa...", "aaaab..", ".....b.", "......b", ".......", "......."], a: "#7c838c", b: "#8a5a32" },
};
/** A small bubble with a pictogram (`x`, `y`: where its tail points). */
export function drawChatIcon(ctx: CanvasRenderingContext2D, icon: ChatIcon, x: number, y: number) {
  const I = ICONS[icon], bx = x - 2, by = y - 12;
  ctx.fillStyle = OUT; ctx.fillRect(bx + 1, by, 9, 10); ctx.fillRect(bx, by + 1, 11, 8); ctx.fillRect(bx + 1, by + 10, 2, 1); ctx.fillRect(bx, by + 11, 1, 1);
  ctx.fillStyle = PAPER; ctx.fillRect(bx + 1, by + 1, 9, 8); ctx.fillRect(bx + 1, by + 9, 1, 1);
  I.px.forEach((row, j) => { for (let i = 0; i < 7; i++) { const c = row[i]; if (c === ".") continue; ctx.fillStyle = c === "a" ? I.a : I.b; ctx.fillRect(bx + 2 + i, by + 2 + j, 1, 1); } });
}
