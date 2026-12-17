// The golem's transitions into and out of its sprint. The sim only knows sprinting or not; this eases the drawn body
// between the two (GolemPose.run), with a crouch to launch from a standstill and a brace to stop dead. Pure; no DOM.

type Kind = "launch" | "gather" | "settle" | "brake";

/** Seconds each transition takes at full length. */
export const SPRINT_BLEND: Record<Kind, number> = {
  launch: 0.34, // standing -> sprint
  gather: 0.24, // walking -> sprint
  settle: 0.28, // sprint -> walking
  brake: 0.34, // sprint -> standing
};

const smooth = (v: number) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };

export class SprintBlend {
  /** GolemPose.run this frame, 0..1. */
  run = 0;
  /** Extra sink of the body this frame, whole px (+down). */
  dip = 0;
  private kind: Kind = "settle";
  private t = 1;
  private from = 0;
  private sprinting = false;
  private going = false;

  reset() {
    this.run = this.dip = this.from = 0;
    this.kind = "settle";
    this.t = 1;
    this.sprinting = this.going = false;
  }

  /** Advance by `dt` seconds. `sprinting`: the sim's flag. `going`: a direction is held and the golem is moving. */
  step(dt: number, sprinting: boolean, going: boolean) {
    if (dt <= 0) return; // paused: hold the frame
    let next: Kind | null = null;
    if (sprinting && !this.sprinting) next = this.going || this.run > 0.2 ? "gather" : "launch";
    else if (!sprinting && this.sprinting) next = going ? "settle" : "brake";
    // the keys let go (or a wall met) partway through settling into a walk: it becomes a stop
    else if (!sprinting && !going && this.kind === "settle" && this.run > 0) next = "brake";
    if (next) { this.kind = next; this.t = 0; this.from = this.run; }
    this.sprinting = sprinting;
    this.going = going;
    this.t = Math.min(1, this.t + dt / SPRINT_BLEND[this.kind]);
    const k = this.t, into = this.kind === "launch" || this.kind === "gather";
    // from a standstill the body coils first and the run comes out of the crouch
    const e = smooth(this.kind === "launch" ? (k - 0.25) / 0.75 : k);
    this.run = this.from + ((into ? 1 : 0) - this.from) * e;
    this.dip = this.kind === "launch" ? Math.round(2 * Math.sin(Math.PI * Math.min(1, k / 0.65)))
      : this.kind === "brake" ? Math.round(2 * this.from * Math.sin(Math.PI * k)) : 0;
  }
}
