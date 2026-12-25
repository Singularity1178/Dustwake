// A labour golem (procedural): the worker golem's body (workerArt.ts) in its own clay colour, with the load it is
// heaving. Only the body colour is given; the eye keeps the worker's amber. Drawn twice a frame, like every body:
// albedo and emissive.
import { drawWorker, workerPose, WORKER_CORE, type WorkerPose } from "./workerArt";
import { HEAVE_S, type HaulLoad } from "./content/haulers";
import type { Hauler } from "./sim/haulers";
import type { Facing } from "./golem";
import type { Pen } from "./util";

export interface HaulerPose { body: WorkerPose; load: HaulLoad; /** Where the load is: null none, else 0 on the ground .. 1 overhead. */ lift: number | null }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function haulerPose(H: Hauler, load: HaulLoad, m: { facing: Facing; phase: number; moving: boolean; t: number }): HaulerPose {
  const body = workerPose("work", { ...m, hasCore: true, colors: { body: H.color } });
  // standing or sinking onto its stand: legs, neck and arms fold together, the lid comes down, the core eases down
  body.rise = body.neck = body.arms = H.up;
  body.eye = H.up > 0.6 ? 1 : 0;
  body.core = WORKER_CORE.idle + (1 - WORKER_CORE.idle) * H.up;
  let lift: number | null = H.carry ? 1 : null;
  if (H.state === "lift" || H.state === "set") {
    // 0 .. 0.4: stoop to the load; 0.4 .. 1: heave it up. Setting down is the same run backwards.
    const k = clamp01(H.t / HEAVE_S), u = H.state === "lift" ? k : 1 - k;
    const up = clamp01((u - 0.4) / 0.6);
    body.swing = u < 0.4 ? -u / 0.4 : -1 + 2 * up;
    body.dip = Math.round(2 * (1 - up) * clamp01(u / 0.4));
    lift = up;
  } else if (H.carry) body.swing = 1;
  return { body, load, lift };
}

function drawLoad(p: Pen, load: HaulLoad, x: number, y: number) {
  // (x, y): the middle of the load's underside
  if (load === "stone") {
    p.o(x - 7, y - 7, 14, 7, "#8d8a86", "#2a2826");
    p.r(x - 6, y - 6, 12, 1, "#b5b1aa"); p.r(x - 6, y - 2, 12, 1, "#6a6764"); p.r(x - 1, y - 5, 1, 3, "#6a6764");
  } else if (load === "timber") {
    for (const [dx, dy] of [[0, -3], [1, -6]]) {
      p.o(x - 10 + dx, y + dy, 19, 3, "#8a5a32", "#2b190d");
      p.r(x - 9 + dx, y + dy, 17, 1, "#b07c48"); p.r(x + 7 + dx, y + dy + 1, 2, 1, "#d8aa70");
    }
  } else if (load === "barrel") {
    p.o(x - 5, y - 10, 10, 10, "#8f5f36", "#2b190d");
    p.r(x - 4, y - 9, 2, 8, "#b8834e"); p.r(x + 3, y - 9, 1, 8, "#6b4425");
    for (const h of [-8, -3]) { p.r(x - 5, y + h, 10, 1, "#717a85"); p.r(x - 4, y + h, 3, 1, "#b4bec8"); }
  } else if (load === "sack") {
    p.o(x - 6, y - 7, 12, 7, "#b59a6a", "#3a2c18");
    p.r(x - 5, y - 6, 9, 1, "#d8c090"); p.r(x - 5, y - 2, 10, 1, "#8a7248"); p.o(x + 5, y - 6, 2, 3, "#cdb382", "#3a2c18");
  } else {
    p.o(x - 6, y - 8, 12, 8, "#a57a45", "#33210f");
    p.r(x - 5, y - 7, 10, 1, "#c99c60"); p.r(x - 5, y - 4, 10, 1, "#6e4c28"); p.r(x - 1, y - 7, 2, 6, "#6e4c28");
  }
}

export function drawHauler(p: Pen, x: number, y: number, h: HaulerPose) {
  const f = h.body.facing, lift = h.lift;
  // from the ground on the side it faces (where the pile is) up to resting on its raised fists
  const load = () => {
    if (lift === null) return;
    p.ox = Math.round(x); p.oy = Math.round(y); p.flip = false;
    const side = f === "left" ? 1 : f === "right" ? -1 : 0, low = 1 - lift;
    drawLoad(p, h.load, Math.round(side * lift - side * 11 * low), Math.round((f === "down" ? 2 : f === "up" ? -7 : 0) * low - 18 * lift + h.body.dip));
  };
  // (a load beyond it, still low, is behind its body)
  const behind = f === "up" && lift !== null && lift < 0.5;
  if (behind) load();
  drawWorker(p, x, y, h.body);
  if (!behind) load();
}
