// The look of a body being struck, for the golem and every NPC alike: it flashes white, then red, and is knocked a
// pixel or two away from the blow. It says that a blow landed, never how hard. Presentation only.
import { makeCanvas } from "../util";

/** Seconds: the whole effect, its white first part, and the knock. */
export const HIT = { dur: 0.3, white: 0.07, jolt: 0.18 } as const;

/** A blow being shown: seconds since it landed, and which way it knocks the body. */
export interface Hit { t: number; dx: number; dy: number }

/** A blow from `from` on a body at `at`: the knock is along the longer axis, away from the blow. */
export function hitFrom(at: { x: number; y: number }, from: { x: number; y: number }): Hit {
  const dx = at.x - from.x, dy = at.y - from.y, side = Math.abs(dx) >= Math.abs(dy);
  return { t: 0, dx: side ? Math.sign(dx) : 0, dy: side ? 0 : Math.sign(dy) };
}

/** How far the body is knocked out of place this frame (px). */
export function hitShift(h: Hit): { x: number; y: number } {
  const k = h.t < HIT.jolt / 2 ? 2 : h.t < HIT.jolt ? 1 : 0;
  return { x: h.dx * k, y: h.dy * k };
}

// A body is painted here on its own, so that the tint covers its pixels and nothing behind it.
const W = 96, H = 96, FX = 48, FY = 72;
let scratch: Record<"body" | "glow" | "tint", ReturnType<typeof makeCanvas>> | null = null;

/** Paint a body standing at (x, y) through `paint` (albedo and emissive), knocked and flashing as `h` has it. */
export function drawHit(
  sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, x: number, y: number, h: Hit,
  paint: (sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, x: number, y: number) => void,
) {
  const { body, glow, tint } = (scratch ??= { body: makeCanvas(W, H), glow: makeCanvas(W, H), tint: makeCanvas(W, H) });
  for (const s of [body, glow, tint]) s.ctx.clearRect(0, 0, W, H);
  paint(body.ctx, glow.ctx, FX, FY);
  const white = h.t < HIT.white, fade = 1 - h.t / HIT.dur;
  tint.ctx.drawImage(body.c, 0, 0);
  tint.ctx.globalCompositeOperation = "source-in";
  tint.ctx.fillStyle = white ? "#ffffff" : "#ff3828";
  tint.ctx.fillRect(0, 0, W, H);
  tint.ctx.globalCompositeOperation = "source-over";

  const s = hitShift(h), dx = Math.round(x) + s.x - FX, dy = Math.round(y) + s.y - FY;
  const alpha = white ? 0.9 : 0.75 * fade;
  sc.drawImage(body.c, dx, dy);
  sc.globalAlpha = alpha;
  sc.drawImage(tint.c, dx, dy);
  sc.globalAlpha = 1;
  ec.drawImage(glow.c, dx, dy);
  // (some of the tint glows of itself, or the flash would be lost in the dark)
  ec.globalAlpha = alpha * 0.6;
  ec.drawImage(tint.c, dx, dy);
  ec.globalAlpha = 1;
}
