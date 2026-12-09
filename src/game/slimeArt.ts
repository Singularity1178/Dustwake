// A forest slime: a small greenish blob. It squats before a hop, stretches in the air, flattens as it lands.
// Presentation only: the pose is read from the sim's state.
import type { Pen } from "./util";
import type { Slime } from "./sim/slimes";

export interface SlimePose {
  /** Half width and height of the body (px). */
  hw: number;
  h: number;
  /** Height off the ground (px). */
  z: number;
  /** -1 looking left, 0 ahead, 1 right; `back`: facing away (no eyes). */
  look: number;
  back: boolean;
  /** Flashing from a blow. */
  hurt: boolean;
}

export function slimePose(s: Slime, facing: string, t: number): SlimePose {
  let hw = 5, h = 7, z = 0;
  if (s.state === "hop") {
    const k = Math.min(1, s.t / s.dur);
    z = Math.round(Math.sin(k * Math.PI) * 7);
    if (k > 0.15 && k < 0.7) { hw = 4; h = 8; }
  } else if (s.t < 0.14 || s.dur - s.t < 0.16) { hw = 6; h = 5; }
  else if (Math.sin(t * 3 + s.home.x) > 0.6) h = 6;
  return { hw, h, z, look: facing === "left" ? -1 : facing === "right" ? 1 : 0, back: facing === "up", hurt: s.hurt > 0 };
}

/** Feet at (x, y). */
export function drawSlime(p: Pen, x: number, y: number, o: SlimePose) {
  p.ox = x; p.oy = y - o.z;
  const line = "#16301a", body = o.hurt ? "#e4ffd8" : "#58b348", shade = o.hurt ? "#b6e8a4" : "#37823a", light = o.hurt ? "#ffffff" : "#8fdc6a";
  // a dome, row by row from the top: narrow crown, full sides, flat base
  for (let i = 0; i < o.h; i++) {
    const w = i === 0 ? o.hw - 3 : i === 1 ? o.hw - 1 : o.hw;
    const top = i - o.h;
    p.r(-w - 1, top, w * 2 + 2, 1, line);
    p.r(-w, top, w * 2, 1, i >= o.h - 2 ? shade : body);
  }
  p.r(-(o.hw - 3), -o.h - 1, (o.hw - 3) * 2, 1, line);
  p.r(-o.hw, 0, o.hw * 2, 1, line);
  p.r(-o.hw + 2, -o.h + 1, 2, 1, light);
  p.r(-o.hw + 1, -o.h + 2, 1, 2, light);
  if (o.back) return;
  const ey = -o.h + 3;
  p.r(-2 + o.look, ey, 1, 2, line);
  p.r(1 + o.look, ey, 1, 2, line);
}
