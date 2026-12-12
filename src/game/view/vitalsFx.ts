// Watches the health and the stored energy from frame to frame (no sim events, nothing in the World) and says whether
// the golem is mending, taking energy in, or letting it go. Presentation only, and only the HUD bar
// (view/healthBar.ts) reads it: nothing is drawn on the golem itself.
import { ENERGY } from "../content/energy";

export const VITALS = {
  /** A change in one frame bigger than this is worth showing as it happens (the bare trickle is under it). */
  live: 0.003,
  /** Seconds a stream carries on after the last change (the sim ticks slower than the screen draws). */
  hold: 0.25,
  /** Energy gone at once, beyond what mending took, that counts as a lump spend. */
  spend: 5,
  /** Seconds one pass of the mending glint along the HUD bar takes. */
  tide: 0.9,
} as const;

/** Something worth a mark of its own: a whole point mended, taken in or lost, or a lump spent. */
export interface VitalsPulse { kind: "heal" | "gain" | "loss" | "spend"; n: number }

export class VitalsFx {
  /** Seconds left of each stream: mending, taking energy in, letting it go. */
  healing = 0;
  gaining = 0;
  draining = 0;
  /** What happened this frame. */
  pulses: VitalsPulse[] = [];
  /** The share of the HUD's streaming sparks that are made (Settings > Display > Graphics > Particles). */
  density = 1;
  private last: { hp: number; mana: number } | null = null;
  private acc = { heal: 0, gain: 0, loss: 0 };

  reset() {
    this.healing = this.gaining = this.draining = 0;
    this.pulses = []; this.last = null;
    this.acc = { heal: 0, gain: 0, loss: 0 };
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
  }

  private count(kind: "heal" | "gain" | "loss", d: number) {
    this.acc[kind] += d;
    const n = Math.floor(this.acc[kind] + 1e-6);
    if (n < 1) return;
    this.acc[kind] = Math.max(0, this.acc[kind] - n);
    this.pulses.push({ kind, n });
  }
}
