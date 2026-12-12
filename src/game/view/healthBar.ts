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
import { VITALS, type VitalsFx, type VitalsPulse } from "./vitalsFx";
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

/** A number leaving the plate: what was just gained or lost. */
interface Floater { t: number; life: number; text: string; col: string; row: number; big: boolean }
/** A loose pixel on the HUD, plate px. */
interface Spark { t: number; life: number; x: number; y: number; vx: number; vy: number; g: number; col: string }

const FLOAT: Record<VitalsPulse["kind"], { sign: string; col: string; row: number; life: number }> = {
  heal: { sign: "+", col: "#ffd060", row: 3, life: 0.9 },
  gain: { sign: "+", col: "#9af4f0", row: E_Y - 1, life: 0.9 },
  loss: { sign: "-", col: "#8a9ae8", row: E_Y - 1, life: 0.9 },
  spend: { sign: "-", col: "#e8fffc", row: E_Y - 1, life: 1.4 },
};

/** How far along the plate a health value reaches (px from its left edge). */
function hpEnd(hp: number) {
  const per = GOLEM_MAX_HP / SEGS, i = Math.min(SEGS - 1, Math.max(0, Math.floor(hp / per)));
  return BAR_X + i * (SEG_W + 1) + Math.round(SEG_W * Math.max(0, Math.min(1, (hp - i * per) / per)));
}
const energyWidth = (v: number) => Math.round(E_W * Math.max(0, Math.min(1, v / ENERGY.max)));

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
  /** The streams and pulses it shows (view/vitalsFx.ts), the numbers leaving the plate, the loose pixels. */
  vitals: VitalsFx | null = null;
  floaters: Floater[] = [];
  sparks: Spark[] = [];
  /** Seconds the plate still shakes after a lump spend. */
  jolt = 0;
  private due = { gain: 0, loss: 0 };
  reset() {
    this.ghost = this.last = -1; this.since = 99; this.eGhost = this.eLast = -1; this.eSince = 99;
    this.floaters = []; this.sparks = []; this.jolt = 0;
  }
  /** Sparks into the energy strip's leading edge while it gains, off it while it drains; a number for each pulse. */
  private stepFx(dt: number, v: VitalsFx, e: number) {
    this.vitals = v;
    this.jolt = Math.max(0, this.jolt - dt);
    for (const list of [this.floaters, this.sparks] as { t: number; life: number }[][])
      for (let i = list.length - 1; i >= 0; i--) if ((list[i].t += dt) >= list[i].life) list.splice(i, 1);
    for (const s of this.sparks) { s.vy += s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
    const end = BAR_X + energyWidth(e);
    for (const p of v.pulses) {
      const f = FLOAT[p.kind];
      this.floaters.push({ t: 0, life: f.life, text: f.sign + p.n, col: f.col, row: f.row, big: p.kind === "spend" });
      if (p.kind !== "spend") continue;
      // the spent stretch shatters and falls
      this.jolt = 0.25;
      const to = BAR_X + energyWidth(e + p.n);
      for (let x = end; x < to; x += 2) for (let j = 0; j < 2; j++)
        this.sparks.push({ t: 0, life: 0.5 + Math.random() * 0.4, x, y: E_Y + j * 2, vx: (Math.random() - 0.3) * 26, vy: -20 - Math.random() * 26, g: 130, col: Math.random() < 0.4 ? "#e8fffc" : "#38c8d4" });
    }
    const rate = (key: "gain" | "loss", on: boolean, make: () => void) => {
      if (!on) { this.due[key] = 0; return; }
      for (this.due[key] += dt * 12 * v.density; this.due[key] >= 1; this.due[key]--) make();
    };
    rate("gain", v.gaining > 0, () => {
      const life = 0.35;
      const x = end + 8 + Math.random() * 12, y = E_Y + 1 + (Math.random() - 0.5) * 10;
      this.sparks.push({ t: 0, life, x, y, vx: (end - x) / life, vy: (E_Y + 1 - y) / life, g: 0, col: Math.random() < 0.4 ? "#e8fffc" : "#9af4f0" });
    });
    rate("loss", v.draining > 0, () => {
      this.sparks.push({ t: 0, life: 0.55, x: end, y: E_Y + 1, vx: (Math.random() - 0.2) * 16, vy: -6 + Math.random() * 10, g: 70, col: Math.random() < 0.5 ? "#38c8d4" : "#6a7ad0" });
    });
  }
  update(dt: number, pl: Actor, vitals?: VitalsFx) {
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
    if (vitals) this.stepFx(dt, vitals, e);
  }
}

export function drawHealthBar(ctx: CanvasRenderingContext2D, state: HealthBarState, pl: Actor, t: number, left: number, top: number) {
  const shake = state.jolt > 0 ? (Math.floor(state.jolt * 40) % 2 ? 1 : -1) : 0;
  const hp = golemHp(pl), x = left + MARGIN + shake, y = top + MARGIN;
  const healing = (state.vitals?.healing ?? 0) > 0;
  const low = hp <= GOLEM_MAX_HP * LOW, beat = low && hp > 0 && Math.sin(t * 7) > 0.2;
  const box = (c: string, bx: number, by: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x + bx, y + by, w, h); };
  const H = heightOf(pl);
  occlude(ctx, x, y, W, H);
  // the plate
  box("#141016", 1, 0, W - 2, H); box("#141016", 0, 1, W, H - 2);
  const rim = state.since < 0.15 ? "#e8e0d0" : healing ? (Math.sin(t * 6) > 0 ? "#c89038" : "#8a6a3a") : beat ? "#a03a34" : "#5a5362";
  box(rim, 1, 1, W - 2, H - 2);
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
  if (healing) drawMending(box, hp, t);
  label(ctx, String(Math.ceil(hp)), x + W - 4, y + 4, healing ? "#fff0c0" : low ? "#ff8a70" : "#e8d8a0", "right");
  if (H > H_HP) drawEnergyStrip(ctx, state, pl, t, x, y);
  drawLoose(ctx, state, box, x, y);
}

type Box = (c: string, bx: number, by: number, w: number, h: number) => void;

/** While mending: a glint runs along the filled segments, the leading edge burns white, the core sends out a ring. */
function drawMending(box: Box, hp: number, t: number) {
  const end = hpEnd(hp), span = end - BAR_X;
  if (span > 2) {
    const g = BAR_X + Math.floor(((t / VITALS.tide) % 1) * (span + 6)) - 3;
    for (let row = 0; row < SEG_H; row++) {
      const gx = g - row + 2, a = Math.max(BAR_X, gx), b = Math.min(end, gx + 3);
      // (the gaps between the segments stay dark)
      for (let px = a; px < b; px++) if ((px - BAR_X) % (SEG_W + 1) < SEG_W) box(px === gx + 1 ? "#fff8e0" : "#ffe090", px, 4 + row, 1, 1);
    }
  }
  box(Math.sin(t * 18) > 0 ? "#ffffff" : "#ffe090", end - 1, 3, 2, SEG_H + 2);
  const r = 3 + Math.floor(((t / 0.6) % 1) * 4);
  if (r < 6) for (let i = 0; i <= r; i++) for (const [dx, dy] of [[i, r - i], [-i, r - i], [i, i - r], [-i, i - r]]) box("#ffd060", 7 + dx, 6 + dy, 1, 1);
}

/** What flies about the plate: the strip's sparks, and the numbers drifting off its right-hand side. */
function drawLoose(ctx: CanvasRenderingContext2D, state: HealthBarState, box: Box, x: number, y: number) {
  for (const s of state.sparks) box(s.col, Math.round(s.x), Math.round(s.y), 1, 1);
  for (const f of state.floaters) {
    const k = f.t / f.life, out = 1 - (1 - k) * (1 - k);
    ctx.globalAlpha = k < 0.65 ? 1 : (1 - k) / 0.35;
    // out to the side, so the health's numbers and the energy's keep to their own rows
    label(ctx, f.text, x + W + 2 + Math.round(out * (f.big ? 6 : 12)), y + f.row + (f.big ? Math.round(out * 5) : 0), f.col, "left");
    ctx.globalAlpha = 1;
  }
}

/** The energy strip, in the plate's lower row: a bolt, the strip (the pale chunk after a spend), the number. */
function drawEnergyStrip(ctx: CanvasRenderingContext2D, state: HealthBarState, pl: Actor, t: number, x: number, y: number) {
  const e = manaOf(pl), absorbing = !!burnOf(pl);
  const box = (c: string, bx: number, by: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x + bx, y + by, w, h); };
  const frac = energyWidth;
  const gaining = (state.vitals?.gaining ?? 0) > 0, draining = (state.vitals?.draining ?? 0) > 0;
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
  // the leading edge: bright and tall while it fills, a flickering indigo while it is drawn off
  const end = BAR_X + full;
  if (gaining) box(Math.sin(t * 16) > 0 ? "#ffffff" : "#9af4f0", end - 1, E_Y - 1, 2, E_H + 2);
  else if (draining && full) box(Math.sin(t * 22) > 0 ? "#8a9ae8" : "#4a5ab8", end - 1, E_Y, 2, E_H);
  label(ctx, String(manaShown(pl)), x + W - 4, y + E_Y - 1, e > 0 ? ENERGY_UI.text : ENERGY_UI.dim, "right");
}
