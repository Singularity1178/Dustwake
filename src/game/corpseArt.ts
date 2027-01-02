// The dead (presentation): a body lying where it fell, wearing what is still on it.
//
// No picture here is drawn by hand. A body is the living one's own painter, standing and facing us, turned a quarter
// turn onto the ground: a person through folkArt.ts (Sculpt.lay, so it is lit as it lies), a golem through its body
// painter and a pen that turns every rectangle. What has been taken off is left out by the painter (FolkArtPose.worn)
// and the linen under it shows, so a new outfit, hat or look needs nothing done here.
//
// Sprites are cached by what changes a pixel: who it was, which way the head lies, and what is left on them.
import { FolkGrid, paintFolk, type FolkArtPose } from "./folkArt";
import { LAY_MID, LAY_OFF, Sculpt, drawRuns } from "./art/sculpt";
import { paintGoblin } from "./goblinArt";
import { ARCHETYPES } from "./content/folk";
import { isSpear } from "./content/corpses";
import { coreLook } from "./content/power";
import { hash01 } from "./content/daycycle";
import { keeperDress, type Outfit } from "./content/outfits";
import type { FolkLook } from "./sim/folk";
import type { Corpse } from "./sim/corpses";
import { drawGuardGolem, guardGolemPose } from "./golemGuardArt";
import { drawWorker, workerPose } from "./workerArt";
import { Pen, hex, makeCanvas, makeSprite, type Sprite } from "./util";

/** The sprite's box, its anchor (the middle of the body, on the ground) included. */
export const BODY_W = 68, BODY_H = 34, BODY_AX = 34, BODY_AY = 22;

const dim = (c: string) => { if (c[0] !== "#") return "#1c181e"; const [r, g, b] = hex(c); return `rgb(${(r * 0.28 + 12) | 0},${(g * 0.26 + 10) | 0},${(b * 0.28 + 14) | 0})`; };

/** Draws whatever a standing body's painter draws, lying down; and with the light gone out of it (nothing glows). */
class LyingPen extends Pen {
  constructor(ctx: CanvasRenderingContext2D, emit: boolean, private lay: -1 | 1) { super(ctx, emit); }
  r(x: number, y: number, w: number, h: number, c: string) {
    if (w <= 0 || h <= 0) return;
    x = Math.round(x); y = Math.round(y);
    if (this.flip) x = -x - w;
    const X = this.lay > 0 ? -(y + h - 1) - LAY_MID : y + LAY_MID, Y = this.lay > 0 ? x + LAY_OFF : -(x + w - 1) + LAY_OFF;
    this.ctx.fillStyle = this.emit ? "#000" : c;
    this.ctx.fillRect(this.ox + X, this.oy + Y, h, w);
  }
  g(x: number, y: number, w: number, h: number, c: string) { this.r(x, y, w, h, dim(c)); }
}

/** Who somebody was, as folkArt.ts paints them. */
function dressOf(c: Corpse): { garb: Outfit; look: FolkLook; age: "young" | "adult" | "old" } | null {
  if (c.person) { const A = ARCHETYPES[c.person.archetype]; return A.construct ? null : { garb: A.garb, look: c.person.look, age: A.age }; }
  // (one who fell before shopkeepers had lives of their own: v64)
  if (c.keeper) { const d = keeperDress(c.keeper.shop, c.keeper.name); return { garb: d.outfit, look: d.look, age: "adult" }; }
  return null;
}

const PLAIN: FolkLook = { skin: 1, hair: 1, style: 0, beard: 0, build: 1, tall: 0, cloth: 0, trim: 0, hat: 0, acc: 0, fem: 0 };

/** How a body lies: its head fallen to one side or face up. */
const pose = (c: Corpse): FolkArtPose => {
  const h = hash01(`${c.id}:fell`, 1);
  return {
    facing: "down", head: h < 0.3 ? "left" : h < 0.6 ? "right" : null, pose: "stand", frame: 0, carry: false, lantern: false, pole: false, blink: true,
    worn: { head: !!c.gear.head, torso: !!c.gear.torso, legs: !!c.gear.legs, spear: isSpear(c.gear.armR), lantern: c.gear.armL === "lantern" },
  };
};

function paint(c: Corpse): Sprite {
  if (c.plan === "human") {
    const d = dressOf(c) ?? { garb: "resident" as const, look: PLAIN, age: "adult" as const };
    const gd = new FolkGrid(false, [BODY_W, BODY_H, BODY_AX, BODY_AY]);
    gd.lay = c.head;
    paintFolk(gd, d.garb, d.look, d.age, pose(c));
    const runs = gd.runs();
    return makeSprite(BODY_W, BODY_H, BODY_AX, BODY_AY, 0, (pen) => { pen.ox = BODY_AX; pen.oy = BODY_AY; drawRuns(pen, runs); });
  }
  if (c.plan === "goblin" && c.person) {
    const gd = new Sculpt(BODY_W, BODY_H, BODY_AX, BODY_AY), h = hash01(`${c.id}:fell`, 1);
    gd.lay = c.head;
    paintGoblin(gd, c.person.archetype, c.person.look, {
      act: "stand", frame: 0, facing: "down", head: h < 0.3 ? "left" : h < 0.6 ? "right" : null, armed: true, blink: true,
      worn: { head: !!c.gear.head, torso: !!c.gear.torso, armR: !!c.gear.armR },
    });
    const runs = gd.finish().runs();
    return makeSprite(BODY_W, BODY_H, BODY_AX, BODY_AY, 0, (pen) => { pen.ox = BODY_AX; pen.oy = BODY_AY; drawRuns(pen, runs); });
  }
  const A = makeCanvas(BODY_W, BODY_H), E = makeCanvas(BODY_W, BODY_H);
  for (const [cv, emit] of [[A, false], [E, true]] as const) {
    const pen = new LyingPen(cv.ctx, emit, c.head), at = { facing: "down" as const, phase: 0, moving: false, t: 0 };
    if (c.person) drawGuardGolem(pen, BODY_AX, BODY_AY, guardGolemPose({ ...at, swing: -1 }));
    else {
      const p = workerPose("off", { ...at, hasCore: !!c.powerCore, gem: coreLook(c.powerCore), colors: c.clay ? { body: c.clay } : undefined });
      // stretched out as it stood at work, and dark
      drawWorker(pen, BODY_AX, BODY_AY, { ...p, rise: 1, neck: 1, arms: 1 });
    }
  }
  return { a: A.c, e: E.c, w: BODY_W, h: BODY_H, ax: BODY_AX, ay: BODY_AY };
}

const cache = new Map<string, Sprite>();
/** A body as it is now: take something off it and it is another sprite. */
export function corpseSprite(c: Corpse): Sprite {
  const g = c.gear;
  // (the id stands for who it was: it is never anybody else's, and nobody's look changes)
  const key = `${c.id}|${c.name}|${c.person ? Object.values(c.person.look).join("") : ""}|${c.head}|${+!!g.head}${+!!g.torso}${+!!g.legs}${+!!g.armR}${+!!g.armL}|${c.powerCore ?? "-"}`;
  let s = cache.get(key);
  if (!s) {
    if (cache.size > 400) cache.clear();
    cache.set(key, (s = paint(c)));
  }
  return s;
}
