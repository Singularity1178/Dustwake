// What the golem's body shows when it mends, takes energy in, or lets it go. Presentation only: it watches the health
// and the stored energy from frame to frame (no sim events, nothing in the World), and each of the three has its own
// motion, so they can be told apart without the HUD, and even when two happen at once:
//
//   mending    gold: rubble lifts off the floor and snaps back into the body, and a tide of light climbs it
//   gaining    teal: motes spiral INTO the core
//   losing     teal cooling to indigo: sparks are flung OUT of the core and fall; a lump spend (a rune) bursts
//
// The HUD bar (view/healthBar.ts) reads the same tracker for its own side of it.
import { makeCanvas } from "../util";
import { ENERGY } from "../content/energy";
import type { Facing } from "../golemStyle";

export const VITALS = {
  /** A change in one frame bigger than this is worth showing as it happens (the bare trickle is under it). */
  live: 0.003,
  /** Seconds a stream carries on after the last change (the sim ticks slower than the screen draws). */
  hold: 0.25,
  /** Energy gone at once, beyond what mending took, that counts as a lump spend. */
  spend: 5,
  /** Seconds one climb of the mending tide takes. */
  tide: 0.9,
} as const;

/** Something worth a mark of its own: a whole point mended, taken in or lost, or a lump spent. */
export interface VitalsPulse { kind: "heal" | "gain" | "loss" | "spend"; n: number }

type Bit =
  /** A chip of stone on its way from the floor (x0, y0) back into the body (x1, y1). */
  | { k: "chip"; t: number; life: number; x0: number; y0: number; x1: number; y1: number; lift: number }
  /** Where a chip has seated. */
  | { k: "snap"; t: number; life: number; x: number; y: number }
  /** Energy spiralling in to the core: its starting angle and distance from it. */
  | { k: "mote"; t: number; life: number; a: number; r: number; turn: number }
  /** Energy thrown out of the core. */
  | { k: "vent"; t: number; life: number; vx: number; vy: number }
  | { k: "plus"; t: number; life: number; x: number; y: number }
  /** A ring on the floor about the feet, opening. */
  | { k: "floor"; t: number; life: number }
  /** A ring about the core, closing in (gain) or bursting out (spend). */
  | { k: "ring"; t: number; life: number; from: number; to: number }
  | { k: "bolt"; t: number; life: number; a: number; len: number; seed: number };

type Ctx = CanvasRenderingContext2D;
type Paint = (sc: Ctx, ec: Ctx, x: number, y: number) => void;

const hash = (a: number) => { const s = Math.sin(a * 127.1) * 43758.5453; return s - Math.floor(s); };
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Where the core sits from the feet, by the way the golem faces. */
export const coreAt = (f: Facing) => ({ x: f === "left" ? -4 : f === "right" ? 4 : 0, y: -11 });

const W = 64, H = 64, FX = 32, FY = 48;
let scratch: Record<"body" | "glow" | "tide", ReturnType<typeof makeCanvas>> | null = null;

export class VitalsFx {
  /** Seconds left of each stream: mending, taking energy in, letting it go. */
  healing = 0;
  gaining = 0;
  draining = 0;
  /** What happened this frame. */
  pulses: VitalsPulse[] = [];
  bits: Bit[] = [];
  /** The share of the streaming bits that are made (Settings > Display > Graphics > Particles). */
  density = 1;
  /** Seconds the tracker has run: the halo breathes by it. */
  private clock = 0;
  /** Seconds since mending began, which the tide climbs by. */
  private healT = 0;
  private last: { hp: number; mana: number } | null = null;
  private acc = { heal: 0, gain: 0, loss: 0 };
  private due = { chip: 0, mote: 0, vent: 0 };

  reset() {
    this.healing = this.gaining = this.draining = this.healT = 0;
    this.pulses = []; this.bits = []; this.last = null;
    this.acc = { heal: 0, gain: 0, loss: 0 };
    this.due = { chip: 0, mote: 0, vent: 0 };
  }

  update(dt: number, hp: number, mana: number) {
    this.pulses = [];
    // a fallen golem shows none of it
    if (hp <= 0) { this.reset(); return; }
    const last = this.last;
    this.last = { hp, mana };
    if (!last) return; // a world just presented: nothing has happened yet

    this.healing = Math.max(0, this.healing - dt);
    this.gaining = Math.max(0, this.gaining - dt);
    this.draining = Math.max(0, this.draining - dt);

    // Mending and absorbing can land in the same tick: what mending took is known from the health, so what came in
    // is what the store changed by, plus that.
    const healed = Math.max(0, hp - last.hp), mended = healed * ENERGY.healCost;
    const rest = mana - last.mana + mended, gained = Math.max(0, rest), spent = Math.max(0, -rest);
    const lump = spent >= VITALS.spend;
    const lost = mended + (lump ? 0 : spent);

    if (healed > VITALS.live) this.healing = VITALS.hold;
    if (gained > VITALS.live) this.gaining = VITALS.hold;
    if (lost > VITALS.live) this.draining = VITALS.hold;

    this.count("heal", healed);
    this.count("gain", gained);
    this.count("loss", lost);
    if (lump) this.pulses.push({ kind: "spend", n: Math.round(spent) });
    for (const p of this.pulses) this.mark(p);

    this.clock += dt;
    this.healT = this.healing > 0 ? this.healT + dt : 0;
    this.stream(dt);
    this.step(dt);
  }

  private count(kind: "heal" | "gain" | "loss", d: number) {
    this.acc[kind] += d;
    const n = Math.floor(this.acc[kind] + 1e-6);
    if (n < 1) return;
    this.acc[kind] = Math.max(0, this.acc[kind] - n);
    this.pulses.push({ kind, n });
  }

  /** The mark a pulse leaves on the body. */
  private mark(p: VitalsPulse) {
    if (p.kind === "heal") {
      this.bits.push({ k: "floor", t: 0, life: 0.55 });
      this.bits.push({ k: "plus", t: 0, life: 0.9, x: (Math.random() < 0.5 ? -1 : 1) * rand(5, 11), y: rand(-20, -14) });
    } else if (p.kind === "gain") {
      this.bits.push({ k: "ring", t: 0, life: 0.35, from: 14, to: 2 });
    } else if (p.kind === "spend") {
      this.bits.push({ k: "ring", t: 0, life: 0.45, from: 2, to: 26 });
      this.bits.push({ k: "ring", t: -0.12, life: 0.45, from: 2, to: 18 });
      for (let i = 0; i < 6; i++) this.bits.push({ k: "bolt", t: 0, life: rand(0.25, 0.45), a: (i + Math.random() * 0.6) * (Math.PI / 3), len: rand(12, 20), seed: Math.random() * 99 });
      const n = Math.round(22 * this.density);
      for (let i = 0; i < n; i++) this.vent(rand(30, 70));
    }
  }

  private vent(speed: number) {
    const a = Math.random() * Math.PI * 2;
    this.bits.push({ k: "vent", t: 0, life: rand(0.45, 0.8), vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.6 - 18 });
  }

  private stream(dt: number) {
    const due = this.due;
    const rate = (key: keyof typeof due, on: boolean, perSecond: number, make: () => void) => {
      if (!on) { due[key] = 0; return; }
      for (due[key] += dt * perSecond * this.density; due[key] >= 1; due[key]--) make();
    };
    rate("chip", this.healing > 0, 11, () => {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.bits.push({ k: "chip", t: 0, life: rand(0.55, 0.8), x0: side * rand(9, 20), y0: rand(-3, 4), x1: side * rand(0, 6), y1: rand(-17, -3), lift: rand(6, 14) });
    });
    rate("mote", this.gaining > 0, 15, () => {
      this.bits.push({ k: "mote", t: 0, life: rand(0.6, 0.85), a: Math.random() * Math.PI * 2, r: rand(15, 24), turn: rand(2.4, 3.4) });
    });
    rate("vent", this.draining > 0, 11, () => this.vent(rand(16, 34)));
  }

  private step(dt: number) {
    const bits = this.bits;
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.t += dt;
      if (b.k === "vent") b.vy += 90 * dt;
      if (b.t < b.life) continue;
      bits.splice(i, 1);
      if (b.k === "chip") bits.push({ k: "snap", t: 0, life: 0.16, x: b.x1, y: b.y1 });
    }
  }

  /** What lies on the floor, under the body. (ox, oy) are the feet on screen. */
  drawUnder(sc: Ctx, ec: Ctx, ox: number, oy: number) {
    const x = Math.round(ox), y = Math.round(oy);
    for (const b of this.bits) {
      if (b.k !== "floor") continue;
      const k = b.t / b.life, r = 7 + 13 * (1 - (1 - k) * (1 - k)), a = 0.6 * (1 - k);
      const n = Math.ceil(r * 5);
      for (let i = 0; i < n; i++) {
        const th = (i / n) * Math.PI * 2;
        dot(sc, ec, x + Math.cos(th) * r, y + Math.sin(th) * r * 0.4, "#ffc050", a, 0.45);
      }
    }
  }

  /** Everything on and about the body, after it. `paint` draws the body itself, to cut the tide to its shape. */
  drawOver(sc: Ctx, ec: Ctx, ox: number, oy: number, facing: Facing, paint: Paint) {
    const x = Math.round(ox), y = Math.round(oy), c = coreAt(facing), cx = x + c.x, cy = y + c.y;
    if (this.healing > 0) this.drawTide(sc, ec, x, y, paint);
    // the core itself answers: a halo breathing while it takes in
    if (this.gaining > 0) {
      const a = Math.min(1, this.gaining / VITALS.hold) * (0.45 + 0.25 * Math.sin(this.clock * 9));
      for (let r = 2; r <= 4; r++) diamond(sc, ec, cx, cy, r, "#38c8d4", a / (r - 0.5));
    }
    for (const b of this.bits) {
      if (b.t < 0) continue;
      const k = b.t / b.life;
      if (b.k === "chip") {
        const at = (q: number) => {
          const e = q * q * (3 - 2 * q);
          return { x: x + b.x0 + (b.x1 - b.x0) * e, y: y + b.y0 + (b.y1 - b.y0) * e - Math.sin(Math.PI * e) * b.lift };
        };
        const tail = at(Math.max(0, k - 0.12)), p = at(k);
        dot(sc, ec, tail.x, tail.y, "#c07818", 0.6, 0.7);
        // a stone chip that heats as it nears the body
        square(sc, ec, p.x, p.y, 2, k < 0.45 ? "#8a8478" : "#ffb038", 1, k < 0.45 ? 0.25 : 1);
        if (k >= 0.45) dot(sc, ec, p.x, p.y, "#fff0c0", 1, 1);
      } else if (b.k === "snap") {
        cross(sc, ec, x + b.x, y + b.y, k < 0.5 ? 2 : 1, "#ffe090", 1 - k * 0.6);
      } else if (b.k === "mote") {
        for (let j = 3; j >= 0; j--) {
          const q = k - j * 0.07;
          if (q < 0) continue;
          const r = b.r * (1 - q * q), th = b.a + b.turn * q;
          const col = j === 0 ? (k > 0.75 ? "#e8fffc" : "#9af4f0") : "#38c8d4";
          square(sc, ec, cx + Math.cos(th) * r, cy + Math.sin(th) * r * 0.75, j === 0 && k < 0.7 ? 2 : 1, col, j === 0 ? 1 : 0.75 - j * 0.18, 0.5);
        }
      } else if (b.k === "vent") {
        const col = k < 0.25 ? "#e8fffc" : k < 0.55 ? "#38c8d4" : "#4a5ab8";
        // (they leave from the socket's rim, so a burst of them does not pile up into one white blot)
        const out = 3 / (Math.hypot(b.vx, b.vy) || 1);
        const px = cx + b.vx * (out + b.t * (1 - 0.35 * k)), py = cy + b.vy * (out + b.t);
        const a = 1 - k * k;
        square(sc, ec, px, py, k < 0.4 ? 2 : 1, col, a, 0.5);
        dot(sc, ec, px - b.vx * 0.04, py - b.vy * 0.04, col, a * 0.5, 1);
      } else if (b.k === "plus") {
        const px = x + b.x, py = y + b.y - 12 * k, a = k < 0.6 ? 1 : (1 - k) / 0.4;
        cross(sc, ec, px, py, 2, "#ffc050", a);
        dot(sc, ec, px, py, "#fff8e0", a, 1);
      } else if (b.k === "ring") {
        const r = b.from + (b.to - b.from) * (1 - (1 - k) * (1 - k));
        const a = b.to > b.from ? 1 - k : 0.35 + 0.65 * k;
        diamond(sc, ec, cx, cy, r, k < 0.35 && b.to > b.from ? "#e8fffc" : "#38c8d4", a);
      } else if (b.k === "bolt") {
        const flick = Math.floor(b.t * 24);
        let px = cx, py = cy;
        for (let s = 1; s <= 4; s++) {
          const d = (b.len * s) / 4, jog = (hash(b.seed + flick * 7 + s) - 0.5) * 7;
          const nx = cx + Math.cos(b.a) * d - Math.sin(b.a) * jog, ny = cy + Math.sin(b.a) * d * 0.75 + Math.cos(b.a) * jog;
          line(sc, ec, px, py, nx, ny, s === 2 ? "#e8fffc" : "#38c8d4", 0.85 * (1 - k * k));
          px = nx; py = ny;
        }
      }
    }
  }

  /** A band of gold light climbing the body from the feet to the crown, over its own pixels only. */
  private drawTide(sc: Ctx, ec: Ctx, x: number, y: number, paint: Paint) {
    const { body, glow, tide } = (scratch ??= { body: makeCanvas(W, H), glow: makeCanvas(W, H), tide: makeCanvas(W, H) });
    for (const s of [body, glow, tide]) s.ctx.clearRect(0, 0, W, H);
    paint(body.ctx, glow.ctx, FX, FY);
    const k = (this.healT / VITALS.tide) % 1, at = FY + 1 - Math.round(k * 30);
    const g = tide.ctx;
    // a few rows of gold with a bright leading edge, then cut to the body's shape
    const band = (dy: number, h: number, col: string) => { g.fillStyle = col; g.fillRect(0, at + dy, W, h); };
    band(0, 1, "#ffe090");
    band(1, 1, "#ffb038");
    band(2, 2, "#a86818");
    g.globalCompositeOperation = "destination-in";
    g.drawImage(body.c, 0, 0);
    g.globalCompositeOperation = "source-over";
    const fade = Math.min(1, this.healing / VITALS.hold);
    const dx = x - FX, dy = y - FY;
    sc.globalAlpha = 0.55 * fade; sc.drawImage(tide.c, dx, dy); sc.globalAlpha = 1;
    ec.globalAlpha = 0.16 * fade; ec.drawImage(tide.c, dx, dy); ec.globalAlpha = 1;
  }
}

/** w x w at the scene, and as much of it glowing of itself as `lit` says. */
function square(sc: Ctx, ec: Ctx, x: number, y: number, w: number, col: string, a: number, lit: number) {
  if (a <= 0) return;
  const px = Math.round(x), py = Math.round(y);
  sc.globalAlpha = Math.min(1, a); sc.fillStyle = col; sc.fillRect(px, py, w, w); sc.globalAlpha = 1;
  if (lit <= 0) return;
  ec.globalAlpha = Math.min(1, a * lit); ec.fillStyle = col; ec.fillRect(px, py, w, w); ec.globalAlpha = 1;
}
const dot = (sc: Ctx, ec: Ctx, x: number, y: number, col: string, a: number, lit: number) => square(sc, ec, x, y, 1, col, a, lit);

function cross(sc: Ctx, ec: Ctx, x: number, y: number, r: number, col: string, a: number) {
  for (let i = -r; i <= r; i++) { dot(sc, ec, x + i, y, col, a, 1); if (i) dot(sc, ec, x, y + i, col, a, 1); }
}

/** A pixel diamond, a little flattened. */
function diamond(sc: Ctx, ec: Ctx, x: number, y: number, r: number, col: string, a: number) {
  const n = Math.max(1, Math.round(r));
  for (let i = 0; i < n; i++) {
    const j = Math.round((n - i) * 0.75), u = Math.round(i * 0.75);
    dot(sc, ec, x + i, y - j, col, a, 0.9);
    dot(sc, ec, x + n - i, y + u, col, a, 0.9);
    dot(sc, ec, x - i, y + j, col, a, 0.9);
    dot(sc, ec, x - n + i, y - u, col, a, 0.9);
  }
}

function line(sc: Ctx, ec: Ctx, x0: number, y0: number, x1: number, y1: number, col: string, a: number) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) dot(sc, ec, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, col, a, 1);
}
