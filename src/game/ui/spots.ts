// The mouse on the screens drawn by hand on the 320x180 grid (pack, storage, crafting, the build menu and the rest:
// the widget kit in ui/gui.ts handles its own). A screen lists its clickable rects as it draws them (`add`), and reads
// them at its next update (`update`), so the layout is written once, where it is drawn.
//
// A click is a press and release on the same spot; a second click on it soon after is a double-click; a right click
// fires on the press. The wheel goes to the top-most spot under the pointer that wants it. Spots drawn later are on
// top. Rects are given in the coordinates being drawn in: inside a centred frame (ui/text.ts `inFrame`) the offset is
// added here. `fixed` spots are on the fixed 320x180 layer (dialogue, cutscene cards, the title).
import { edge } from "./text";

/** The pointer as a screen sees it, with this frame's edges. x, y are NaN while it is off the canvas. */
export interface UiMouse {
  /** On the scaled UI canvas, in UI px. */
  x: number; y: number;
  /** On the fixed 320x180 layer (base px). */
  bx: number; by: number;
  down: boolean; pressed: boolean; released: boolean; rpressed: boolean;
  /** Wheel travel this frame (+ is down / toward the user). */
  wheel: number;
}
/** What a host gives the spots (a host without a mouse, like most headless tests, simply has no `uiMouse`). */
export interface MouseHost { readonly uiMouse?: UiMouse; readonly t: number }

export interface SpotRect { x: number; y: number; w: number; h: number }
export interface SpotActs {
  click?: () => void;
  /** The second click of a double-click (the first has already run `click`). Absent: it is just another click. */
  double?: () => void;
  right?: () => void;
  /** One wheel step: 1 down, -1 up. */
  wheel?: (d: 1 | -1) => void;
  /** Outline it under the pointer (default: yes, if it does anything on a click). */
  glow?: boolean;
  /** On the fixed layer. */
  fixed?: boolean;
}
interface Spot extends SpotActs { id: string; r: SpotRect }

export const DOUBLE_CLICK = 0.35;
const GLOW = "rgba(240,224,170,0.6)";

export class HotSpots {
  private list: Spot[] = [];
  private held: string | null = null;
  private last = { id: "", t: -9 };

  /** A new frame is being drawn: forget the last one's rects. */
  begin() { this.list = []; }
  /** The screen was (re)opened: nothing is held and nothing was just clicked. */
  reset() { this.list = []; this.held = null; this.last = { id: "", t: -9 }; }

  add(id: string, r: SpotRect, acts: SpotActs = {}) {
    // kept in canvas coordinates, whatever frame it was drawn in
    const e = acts.fixed ? null : edge();
    this.list.push({ ...acts, id, r: { x: r.x - (e ? e.l : 0), y: r.y - (e ? e.t : 0), w: r.w, h: r.h } });
  }

  private at(m: UiMouse, s: Spot) {
    const x = s.fixed ? m.bx : m.x, y = s.fixed ? m.by : m.y;
    return x >= s.r.x && y >= s.r.y && x < s.r.x + s.r.w && y < s.r.y + s.r.h;
  }
  private top(m: UiMouse, want?: (s: Spot) => boolean): Spot | undefined {
    for (let i = this.list.length - 1; i >= 0; i--) if (this.at(m, this.list[i]) && (!want || want(this.list[i]))) return this.list[i];
    return undefined;
  }

  /** The id of the top-most spot under the pointer, if any. */
  over(g: MouseHost): string | null {
    const m = g.uiMouse;
    return m ? this.top(m)?.id ?? null : null;
  }

  /** Run what the mouse did this frame. Returns the id of the spot that acted, or null. */
  update(g: MouseHost): string | null {
    const m = g.uiMouse;
    if (!m) return null;
    const s = this.top(m);
    if (m.rpressed && s?.right) { s.right(); return s.id; }
    if (m.wheel) {
      const w = this.top(m, (x) => !!x.wheel);
      if (w) { w.wheel!(m.wheel > 0 ? 1 : -1); return w.id; }
    }
    if (m.pressed) this.held = s?.id ?? null;
    if (m.released) {
      const held = this.held;
      this.held = null;
      if (!s || s.id !== held) return null;
      const again = this.last.id === s.id && g.t - this.last.t < DOUBLE_CLICK;
      if (again && s.double) { this.last = { id: "", t: -9 }; s.double(); return s.id; }
      this.last = { id: s.id, t: g.t };
      if (s.click) { s.click(); return s.id; }
      return null;
    }
    if (!m.down && !m.pressed) this.held = null;
    return null;
  }

  /** Outline the spot under the pointer. Call it last in `render`, in the same frame the spots were added in. */
  glow(ctx: CanvasRenderingContext2D, g: MouseHost) {
    const m = g.uiMouse;
    if (!m) return;
    const s = this.top(m);
    if (!s || !(s.glow ?? !!(s.click || s.double || s.right))) return;
    const e = s.fixed ? null : edge();
    const x = Math.round(s.r.x + (e ? e.l : 0)), y = Math.round(s.r.y + (e ? e.t : 0)), w = Math.round(s.r.w), h = Math.round(s.r.h);
    ctx.fillStyle = GLOW;
    ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y + 1, 1, h - 2); ctx.fillRect(x + w - 1, y + 1, 1, h - 2);
  }
}
