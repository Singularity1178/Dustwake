// Nothing is ever lost behind a wall. The top of a wall stands over the near half of the tile behind it (content/tiles.ts:
// WALL_RISE), and this keeps that half in sight. Presentation only.
//
//   the veil   whoever and whatever is behind a wall is drawn whole, with the wall's top laid over it like tinted glass
//              (VEIL). It does not matter where the golem is. Where nothing is behind it, the wall is solid.
//   the fade   with one of the build menu's tools in hand every top thins to a pale outline with the floor showing under
//              it, right up to the wall itself, so that no tile is hidden from the pointer. Put away, they stand up again.
//
// Every wall there is goes by this, whatever it is built of. How it is laid into a frame (view/worldRenderer.ts):
//   `ground`  after the ground is drawn: the floor under each fading top, over it;
//   `stand`   over the washes the ground has been given (a zone's colour lies on the floor, not on the wall), and under all
//             else: the tops, whole, or as thin as they are. This is how the wall looks;
//   `lay`     when what lies flat on the floor is down: that look again, thin, over whatever lies behind. The frame as it
//             is then is kept;
//   `veil`    in the depth order, at each wall: what was kept, thin, over whoever stands behind.
// A wall laid over itself is the same wall, so none of this has to ask who is behind what.
import { TS, WALL_RISE, wallRises } from "../content/tiles";
import type { Area } from "../world/area";
import { houseOn, type House } from "../world/houses";
import { makeCanvas } from "../util";
import type { AreaView } from "./areaView";

type Ctx = CanvasRenderingContext2D;

/** How much of a wall's top is left to see over what is behind it. */
export const VEIL = 0.38;
/** How solid a faded top is over the floor, and its far edge: the outline of the wall that is there. */
const FADED = 0.32, LINE = 0.8;
/** How fast tops fade and come back (share of the way a second). */
const EASE = 9;

interface Strip { tx: number; ty: number; /** Place on the frame, cut to it. */ x: number; y: number; w: number; h: number }

export class SeeThrough {
  private area: Area | null = null;
  /** How far the tops have faded, 0..1: all of them alike. */
  private k = 0;
  private last = 0;
  private kept: { c: HTMLCanvasElement; ctx: Ctx } | null = null;
  private strips: Strip[] = [];

  /** How far the walls' tops have faded by now, 0..1. */
  get faded() { return this.k; }

  /** The walls in view. `tool`: is one of the build menu's in hand, so that they are to fade? */
  update(area: Area, tool: boolean, now: number, shut: (h: House, ty: number) => boolean, camX: number, camY: number, W: number, H: number) {
    if (area !== this.area) { this.area = area; this.k = 0; this.last = now - 1; }
    const dt = Math.max(0, Math.min(1, now - this.last)), want = tool ? 1 : 0;
    this.last = now;
    this.k += (want - this.k) * (1 - Math.exp(-dt * EASE));
    if (Math.abs(want - this.k) < 0.01) this.k = want;
    this.strips.length = 0;
    const x0 = Math.max(0, Math.floor(camX / TS)), x1 = Math.min(area.w - 1, Math.floor((camX + W - 1) / TS));
    const y0 = Math.max(1, Math.floor(camY / TS)), y1 = Math.min(area.h - 1, Math.floor((camY + H - 1 + WALL_RISE) / TS));
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (!wallRises(area, tx, ty)) continue;
      // (behind the south wall of a house that is not seen into there is only the haze: view/roofs.ts)
      const house = houseOn(area, tx, ty);
      if (house && shut(house, ty)) continue;
      const x = Math.max(0, tx * TS - camX), y = Math.max(0, ty * TS - WALL_RISE - camY);
      const w = Math.min(W, tx * TS + TS - camX) - x, h = Math.min(H, ty * TS - camY) - y;
      if (w > 0 && h > 0) this.strips.push({ tx, ty, x, y, w, h });
    }
  }

  /** The floor under every fading top, over the ground as it was baked. */
  ground(view: AreaView, sc: Ctx, camX: number, camY: number) {
    if (!this.k) return;
    sc.globalAlpha = this.k;
    for (const s of this.strips) {
      const f = view.floorBehind(s.tx, s.ty);
      sc.drawImage(f.c, f.x + s.x + camX - s.tx * TS, f.y + s.y + camY - (s.ty * TS - WALL_RISE), s.w, s.h, s.x, s.y, s.w, s.h);
    }
    sc.globalAlpha = 1;
  }

  /** The tops themselves, before anything is behind them. */
  stand(view: AreaView, sc: Ctx, ec: Ctx, camX: number, camY: number) {
    const a = 1 + (FADED - 1) * this.k;
    for (const s of this.strips) {
      sc.globalAlpha = a; view.draw(sc, camX + s.x, camY + s.y, s.w, s.h, s.x, s.y);
      if (this.k && s.y + camY === s.ty * TS - WALL_RISE) { sc.globalAlpha = LINE * this.k; view.draw(sc, camX + s.x, camY + s.y, s.w, 1, s.x, s.y); }
      dim(ec, s, a);
    }
    sc.globalAlpha = 1;
    this.keep(sc);
  }

  /** Over what lies flat on the floor behind them. */
  lay(sc: Ctx, ec: Ctx) {
    for (const s of this.strips) this.over(sc, ec, s);
    this.keep(sc);
  }

  /** For the depth order: each top over whoever stands behind it, and before what hangs on its face. */
  *veil(sc: Ctx, ec: Ctx): Generator<{ y: number; f: () => void }> {
    for (const s of this.strips) yield { y: s.ty * TS + 1, f: () => this.over(sc, ec, s) };
  }

  private over(sc: Ctx, ec: Ctx, s: Strip) {
    sc.globalAlpha = VEIL; sc.drawImage(this.kept!.c, s.x, s.y, s.w, s.h, s.x, s.y, s.w, s.h); sc.globalAlpha = 1;
    dim(ec, s, VEIL);
  }
  /** Keep the frame as it is now. */
  private keep(sc: Ctx) {
    const { width: W, height: H } = sc.canvas;
    if (!this.strips.length) return;
    if (!this.kept || this.kept.c.width !== W || this.kept.c.height !== H) this.kept = makeCanvas(W, H);
    this.kept.ctx.drawImage(sc.canvas, 0, 0);
  }
}
/** What glows behind it glows through it, that much less. */
function dim(ec: Ctx, s: Strip, a: number) { ec.fillStyle = `rgba(0,0,0,${a})`; ec.fillRect(s.x, s.y, s.w, s.h); }
