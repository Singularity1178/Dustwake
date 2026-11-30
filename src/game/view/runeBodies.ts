// The bodies going through runes right now, for the host and the renderer.
// Which body, which way and how far along is read off the sim (a `channel` or
// `materialise` task) or, in the golem's first crossing, off the cutscene's
// staging; its pixels are taken from its own painter once per passage, and
// view/runeTransit.ts does the rest. Presentation only.
import type { Game } from "../game";
import type { Actor } from "../world/world";
import { channelProgress, type Task } from "../content/tasks";
import { Pen } from "../util";
import { drawGolem } from "../golemStyle";
import { drawActor } from "./actors";
import { captureBody, solidity, runeCharge, runeBeam, type Body, type TransitPhase, type TransitRune } from "./runeTransit";

/** How far out on the carvings a body's motes go, px: an ordinary jump, and the golem's first arrival on a rune it has just drawn. */
export const REACH = { hop: 55, crossing: 56 } as const;
/** A rune and the passage aimed at it are the same one if their middles are this close, px. */
const SAME_RUNE = 8;

export interface Passage {
  phase: TransitPhase;
  /** Progress 0..1. */
  k: number;
  /** The middle of the rune it is going into or coming out of (world px). */
  at: { x: number; y: number };
  reach: number;
}
/** A passage with what is needed to draw it: the body's pixels, and where the rune lies from its feet. */
export interface Transit extends Passage { body: Body; rune: TransitRune }

export class RuneBodies {
  private taken = new WeakMap<Task, Body>();
  /** The golem's body for the crossing's arrival (no task drives that one). */
  private staged: Body | null = null;
  /** Passages already heard starting. */
  private heard = new WeakSet<Task>();
  constructor(private g: Game) {}

  /** The passage `a` is part way through, if it is going through a rune. */
  passage(a: Actor): Passage | null {
    if (a.id === this.g.world.playerId) {
      const c = this.g.crossingFx.arriving();
      if (c) return { phase: "arrive", k: c.k, at: c.at, reach: REACH.crossing };
    }
    const t = a.task;
    if (!t?.target) return null;
    const phase: TransitPhase | null = t.kind === "materialise" ? "arrive" : t.kind === "channel" && t.effect?.op === "travel" ? "depart" : null;
    // (in a channel's opening the body has not started through: it is simply standing, or walking)
    if (!phase || t.t < (t.lead ?? 0)) return null;
    return { phase, k: channelProgress(t), at: t.target, reach: REACH.hop };
  }

  /** The same, ready to draw. */
  of(a: Actor): Transit | null {
    const p = this.passage(a);
    if (!p) return null;
    const task = p.reach === REACH.crossing ? null : a.task;
    let body = task ? this.taken.get(task) : this.staged;
    if (!body) {
      body = this.capture(a);
      if (task) this.taken.set(task, body); else this.staged = body;
    }
    return { ...p, body, rune: { x: p.at.x - a.x, y: p.at.y - a.y, reach: p.reach } };
  }

  /** A body's pixels as its own painter draws it this moment, standing still. */
  capture(a: Actor): Body {
    const g = this.g;
    if (a.id === g.world.playerId) {
      const pose = { ...g.renderer.playerPose(), moving: false };
      return captureBody((sc, ec, x, y) => { drawGolem(new Pen(sc, false), x, y, pose); drawGolem(new Pen(ec, true), x, y, pose); });
    }
    return captureBody((sc, ec, x, y) => drawActor(sc, ec, g.world, a, Math.round(a.x) - x, Math.round(a.y) - y, g.envT, g.npcLook(a)));
  }

  /** Forget the staged body (a crossing begins or ends). */
  forget() { this.staged = null; }

  /** How much of `a` is there to cast a shadow and carry its light, 0..1. */
  solidity(a: Actor): number {
    const p = this.passage(a);
    return p ? solidity(p.phase, p.k) : 1;
  }

  /** What the rune centred on (x, y) holds of the bodies passing through it: its charge, and the beam off it (0..1). */
  rune(x: number, y: number): { charge: number; beam: number } {
    let charge = 0, beam = 0;
    const area = this.g.area.id;
    for (const a of this.g.world.actors) {
      if (a.area !== area) continue;
      const p = this.passage(a);
      if (!p || Math.abs(p.at.x - x) > SAME_RUNE || Math.abs(p.at.y - y) > SAME_RUNE) continue;
      charge = Math.max(charge, runeCharge(p.phase, p.k));
      beam = Math.max(beam, runeBeam(p.phase, p.k));
    }
    return { charge, beam };
  }

  /** Sound each passage in the player's area as it starts: the body coming apart, or being given back. */
  hear() {
    const g = this.g;
    for (const a of g.world.actors) {
      const t = a.task;
      if (!t || a.area !== g.area.id || (t.kind !== "channel" && t.kind !== "materialise") || this.heard.has(t) || !this.passage(a)) continue;
      this.heard.add(t);
      const v = a.id === g.world.playerId ? 1 : g.volAt(a.x, a.y) * 0.6;
      if (t.kind !== "channel") { g.sfx.reform(t.dur, v); continue; }
      g.sfx.dissolve((t.dur - (t.lead ?? 0)) * 0.8, v);
      if (t.lead && a.id === g.world.playerId) g.sfx.teleport(); // the first jump's own swell, once the core has powered it
    }
  }
}
