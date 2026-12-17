// A guard golem (procedural): the worker golem's mass-produced body (workerArt.ts) fired in slate clay with a red eye,
// an iron crest bolted on in place of the lifting ring and the town's blue across its chest. It carries nothing: it
// fights with its fists. Drawn twice a frame, like every body: albedo and emissive.
import { drawWorker, workerPose, FE, type WorkerPose } from "./workerArt";
import { GOLEM_GUARD_FIGHT as F } from "./content/combat";
import type { Facing } from "./golem";
import type { Pen } from "./util";

export const GUARD_GOLEM_COLORS = { body: "#687382", eye: "#ff4a32" };
const SASH = "#3f63a8", SASH_D = "#27407a";
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** `swing`: seconds into a blow, -1 when not striking. */
export function guardGolemPose(m: { facing: Facing; phase: number; moving: boolean; t: number; swing: number }): WorkerPose {
  const g = workerPose("work", { facing: m.facing, phase: m.phase, moving: m.moving, t: m.t, hasCore: true, colors: GUARD_GOLEM_COLORS });
  const t = m.swing;
  if (t >= 0) {
    const drop = F.windup - 0.14;
    if (t < drop) { const k = clamp01(t / drop); g.swing = k * k * (3 - 2 * k); } // fists hauled overhead
    else if (t < F.windup + 0.25) { g.chop = true; g.swing = 1 - 2 * clamp01((t - drop) / 0.14); g.dip = t >= F.windup ? 1 : 0; } // and down
    else g.swing = -1 + clamp01((t - F.windup - 0.25) / (F.swing - F.windup - 0.25));
  }
  return g;
}

export function drawGuardGolem(p: Pen, x: number, y: number, g: WorkerPose) {
  drawWorker(p, x, y, g);
  p.ox = Math.round(x); p.oy = Math.round(y);
  p.flip = g.facing === "left";
  const s = g.moving ? Math.sin(g.phase) : 0;
  const bob = g.moving && Math.abs(s) < 0.4 ? 1 : 0;
  const nod = g.moving && !bob && Math.abs(Math.sin(g.phase - 0.7)) < 0.4 ? 1 : 0;
  const T0 = -12 + bob + Math.round(g.dip), hy = T0 - 5 + nod;
  const side = g.facing === "left" || g.facing === "right";
  const sway = !side && g.moving ? Math.round(s * 0.8) : 0;
  // the crest: a fin seen from the side, a ridge seen from the front or back
  if (side) { p.r(-4, hy - 4, 7, 4, FE.d); p.r(-3, hy - 3, 5, 3, FE.m); p.r(-3, hy - 3, 5, 1, FE.h); }
  else { p.r(sway - 2, hy - 5, 4, 6, FE.d); p.r(sway - 1, hy - 4, 2, 4, FE.m); p.r(sway - 1, hy - 4, 2, 1, FE.h); }
  // the town's colour, where nothing is in front of the chest
  if (g.swing !== 0 || g.chop) return;
  if (side) { p.r(0, T0 + 1, 3, 1, SASH); p.r(1, T0 + 2, 2, 1, SASH_D); }
  else if (g.facing === "down") { p.r(sway - 4, T0 + 1, 8, 1, SASH); p.r(sway + 3, T0 + 2, 1, 3, SASH_D); }
  else { p.r(sway - 4, T0 + 1, 8, 1, SASH_D); }
}
