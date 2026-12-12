// The golem's health bar, top left on the scaled UI canvas: a carved stone plate, the core as its emblem, ten amber
// segments (one guard's blow each) and the number. A blow leaves a pale chunk that drains away; low health turns red
// and beats. Under it, a thin teal strip for the energy the core has stored (sim/energy.ts): it fills slowly, quicker
// while something is being absorbed (the strip shimmers), and what is spent mending the golem or carving a rune
// leaves the same pale chunk.
import { GOLEM_MAX_HP } from "../content/combat";
import { ENERGY } from "../content/energy";
import { golemHp } from "../sim/combat";
import { burnOf, hasEnergy, manaOf, manaShown } from "../sim/energy";
import { ENERGY_UI, drawBolt } from "../ui/energyIcon";
import { label, occlude } from "../ui/text";
import type { Actor } from "../world/world";

const SEGS = 10, SEG_W = 7, SEG_H = 5;
const BAR_X = 15, W = BAR_X + SEGS * (SEG_W + 1) + 22, MARGIN = 3;
/** The plate is a row taller where the golem has energy to show. */
const H_HP = 13, H_ENERGY = 20;
const heightOf = (pl?: Actor) => (pl && !hasEnergy(pl) ? H_HP : H_ENERGY);
const E_Y = 13, E_H = 3, E_W = SEGS * (SEG_W + 1) - 1;
const LOW = 0.3;

/** Where the golem's thoughts (the fixed 180-px-high layer) can start without running into the bar, for a UI `uh` px high. */
export const healthBarClearance = (uh: number) => Math.ceil(((MARGIN + H_ENERGY) * 180) / uh) + 3;

/** What the bar remembers between frames. */
export class HealthBarState {
  /** The health the pale chunk still reaches to, and how long since the last blow. */
  ghost = GOLEM_MAX_HP;
  since = 99;
  private last = GOLEM_MAX_HP;
  /** The same for the energy strip. */
  eGhost = 0;
  eSince = 99;
  private eLast = 0;
  reset() { this.ghost = this.last = -1; this.since = 99; this.eGhost = this.eLast = -1; this.eSince = 99; }
  update(dt: number, pl: Actor) {
    const hp = golemHp(pl);
    if (this.last < 0) this.ghost = this.last = hp; // a world just presented: nothing drains
    if (hp < this.last) this.since = 0; else this.since += dt;
    this.last = hp;
    if (this.since > 0.35) this.ghost = Math.max(hp, this.ghost - dt * 40);
    if (this.ghost < hp) this.ghost = hp;
    const e = manaOf(pl);
    if (this.eLast < 0) this.eGhost = this.eLast = e;
    if (e < this.eLast - 1e-6) this.eSince = 0; else this.eSince += dt;
    this.eLast = e;
    if (this.eSince > 0.35) this.eGhost = Math.max(e, this.eGhost - dt * 40);
    if (this.eGhost < e) this.eGhost = e;
  }
}

export function drawHealthBar(ctx: CanvasRenderingContext2D, state: HealthBarState, pl: Actor, t: number, left: number, top: number) {
  const hp = golemHp(pl), x = left + MARGIN, y = top + MARGIN;
  const low = hp <= GOLEM_MAX_HP * LOW, beat = low && hp > 0 && Math.sin(t * 7) > 0.2;
  const box = (c: string, bx: number, by: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x + bx, y + by, w, h); };
  const H = heightOf(pl);
  occlude(ctx, x, y, W, H);
  // the plate
  box("#141016", 1, 0, W - 2, H); box("#141016", 0, 1, W, H - 2);
  box(state.since < 0.15 ? "#e8e0d0" : beat ? "#a03a34" : "#5a5362", 1, 1, W - 2, H - 2);
  box("#1c1822", 2, 2, W - 4, H - 4);
  // the core: a diamond that gutters out with the golem
  const core = hp <= 0 ? "#3a3540" : low ? (beat ? "#ff6a50" : "#c03a2a") : "#ff9a30";
  box(core, 7, 3, 1, 7); box(core, 6, 4, 3, 5); box(core, 5, 5, 5, 3); box(core, 4, 6, 7, 1);
  if (hp > 0) box("#fff0c0", 6, 5, 2, 2);
  // the segments
  const per = GOLEM_MAX_HP / SEGS;
  for (let i = 0; i < SEGS; i++) {
    const sx = BAR_X + i * (SEG_W + 1), sy = 4;
    const full = Math.round(SEG_W * Math.max(0, Math.min(1, (hp - i * per) / per)));
    const pale = Math.round(SEG_W * Math.max(0, Math.min(1, (state.ghost - i * per) / per)));
    box("#322c38", sx, sy, SEG_W, SEG_H);
    box("#f0e4d0", sx, sy, pale, SEG_H);
    if (!full) continue;
    box(low ? "#c8402e" : "#e08a24", sx, sy, full, SEG_H);
    box(low ? "#ff7a5a" : "#ffc050", sx, sy, full, 1);
    box(low ? "#7a2018" : "#8a4a10", sx, sy + SEG_H - 1, full, 1);
  }
  label(ctx, String(Math.ceil(hp)), x + W - 4, y + 4, low ? "#ff8a70" : "#e8d8a0", "right");
  if (H > H_HP) drawEnergyStrip(ctx, state, pl, t, x, y);
}

/** The energy strip, in the plate's lower row: a bolt, the strip (the pale chunk after a spend), the number. */
function drawEnergyStrip(ctx: CanvasRenderingContext2D, state: HealthBarState, pl: Actor, t: number, x: number, y: number) {
  const e = manaOf(pl), absorbing = !!burnOf(pl);
  const box = (c: string, bx: number, by: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x + bx, y + by, w, h); };
  const frac = (v: number) => Math.round(E_W * Math.max(0, Math.min(1, v / ENERGY.max)));
  drawBolt(ctx, x + 5, y + E_Y - 3, e > 0 ? ENERGY_UI.fill : "#3a3540");
  box(ENERGY_UI.back, BAR_X, E_Y, E_W, E_H);
  box(ENERGY_UI.ghost, BAR_X, E_Y, frac(state.eGhost), E_H);
  const full = frac(e);
  if (full) {
    box(ENERGY_UI.fill, BAR_X, E_Y, full, E_H);
    box(ENERGY_UI.hi, BAR_X, E_Y, full, 1);
    box(ENERGY_UI.lo, BAR_X, E_Y + E_H - 1, full, 1);
    // while it is taking something in, a bright pip runs along the filled part
    if (absorbing) box("#e8fffc", BAR_X + Math.floor(((t * 14) % 1) * Math.max(1, full - 2)), E_Y, 2, E_H);
  }
  label(ctx, String(manaShown(pl)), x + W - 4, y + E_Y - 1, e > 0 ? ENERGY_UI.text : ENERGY_UI.dim, "right");
}
