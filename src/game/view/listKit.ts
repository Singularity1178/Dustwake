// What the Work menu's two grids (view/workUi.ts, view/scheduleUi.ts) share: a named row that is renamed in place, the
// bin that deletes it, and the bar that scrolls the rows.
import type { Game } from "../game";
import type { World } from "../world/world";
import { THEME, inside, type Rect } from "../ui/gui";
import { drawText2, textWidth2, clipText2, fitsFont2, CELL_H2 } from "../ui/font2";

const TRASH = ["..###..", "#######", ".#.#.#.", ".#.#.#.", ".#.#.#.", ".#.#.#.", ".#####."] as const;

export interface Named { id: number; name: string }

/** The name column of a grid: plain until clicked, then its own rename field. */
export class RenameField {
  /** The row being renamed, and what has been typed. */
  private renaming: { id: number; world: World; draft: string } | null = null;
  private fieldRect: Rect | null = null;
  private fresh = false;

  constructor(
    private g: Game,
    /** Prefix of the widgets' ids. */
    private key: string,
    private max: number,
    private commit: (w: World, id: number, name: string) => unknown,
  ) {}

  /** Is a name being typed (the keyboard is the field's)? */
  get typing() { return this.renaming !== null; }
  /** Forget the field without keeping anything. */
  drop() { this.renaming = null; }
  /** The row `id` is going: its field goes with it. */
  forget(id: number) { if (this.renaming?.id === id) this.renaming = null; }

  private blip(f = 460) { this.g.sfx.tone(f, 0.04, "triangle", 0.025); }

  private start(l: Named) {
    if (this.renaming?.id === l.id) return;
    this.blur();
    this.renaming = { id: l.id, world: this.g.world, draft: l.name };
    this.fresh = true; this.fieldRect = null;
    this.blip(520);
  }
  /** Leave the field, keeping what was typed (an empty name is not: the old one stays). */
  blur() {
    // (never into another session's world: a loaded save has its own rows under the same ids)
    const r = this.renaming;
    if (r && r.world === this.g.world) this.commit(r.world, r.id, r.draft);
    this.renaming = null;
  }
  /** The keyboard, while a name is being typed. */
  keys(typed: readonly string[], enter: boolean, esc: boolean) {
    const r = this.renaming;
    if (!r) return;
    const before = r.draft;
    for (const ch of typed) {
      if (ch === "\b") r.draft = r.draft.slice(0, -1);
      else if (ch.length === 1 && fitsFont2(ch) && r.draft.length < this.max && !(ch === " " && (!r.draft || r.draft.endsWith(" ")))) r.draft += ch;
    }
    if (r.draft !== before) this.g.sfx.tone(620, 0.02, "square", 0.015);
    if (esc) { this.renaming = null; this.blip(340); }
    else if (enter) { this.blur(); this.blip(); }
  }

  /** A row's name in `r`, its text at `ty`. */
  cell(l: Named, r: Rect, ty: number) {
    const gui = this.g.gui, editing = this.renaming?.id === l.id;
    const s = gui.hit(`${this.key}.name.${l.id}`, r, editing ? undefined : `${l.name}\nClick to rename`);
    const room = r.w - 6;
    if (editing) {
      gui.fill(r, "#08070a"); gui.stroke(r, THEME.focus);
      // the end of a long entry stays in view, where the caret is
      let shown = this.renaming!.draft;
      while (shown && textWidth2(shown) > room - 3) shown = shown.slice(1);
      drawText2(gui.ctx!, shown, r.x + 3, ty, THEME.text);
      const tail = shown.endsWith(" ") ? textWidth2("a a") - textWidth2("aa") : 0;
      if (Math.sin(this.g.t * 8) > -0.2) gui.fill({ x: r.x + 3 + textWidth2(shown) + tail + 1, y: ty - 1, w: 1, h: CELL_H2 }, THEME.accent);
      this.fieldRect = r;
    } else {
      if (s.hover) { gui.fill(r, THEME.panel2); gui.stroke(r, THEME.hi); }
      drawText2(gui.ctx!, clipText2(l.name, room), r.x + 3, ty, s.hover ? THEME.text : "#cfc8b8");
      if (s.clicked) this.start(l);
    }
  }

  /** After everything is drawn: a name field that went away, or a press outside it, leaves it. */
  endFrame(exists: (id: number) => boolean) {
    const inp = this.g.gui.input;
    if (this.renaming && !exists(this.renaming.id)) this.renaming = null;
    if (this.renaming && !this.fresh && (!this.fieldRect || ((inp.pressed || inp.rpressed) && !inside(this.fieldRect, inp.mx, inp.my)))) this.blur();
    this.fresh = false; this.fieldRect = null;
  }
}

/** A row's bin. Returns whether it was clicked. */
export function binButton(g: Game, id: string, r: Rect, tip: string): boolean {
  const gui = g.gui, s = gui.hit(id, r, tip);
  if (s.hover) { gui.fill(r, THEME.panel2); gui.stroke(r, "#ffb0a0"); }
  TRASH.forEach((row, v) => { for (let u = 0; u < row.length; u++) if (row[u] === "#") gui.fill({ x: r.x + 2 + u, y: r.y + 2 + v, w: 1, h: 1 }, s.hover ? "#ffb0a0" : "#8a6a68"); });
  return s.clicked;
}

/** A scroll bar in `tr` over `count` rows, `visible` at once. Returns the first row to show. */
export function scrollBar(g: Game, id: string, tr: Rect, scroll: number, count: number, visible: number): number {
  const gui = g.gui, inp = gui.input, max = count - visible;
  const s = gui.hit(id, tr);
  const th = Math.max(8, Math.round((tr.h * visible) / count));
  if (s.held) scroll = Math.round(Math.max(0, Math.min(1, (inp.my - tr.y - th / 2) / Math.max(1, tr.h - th))) * max);
  gui.fill(tr, THEME.track);
  gui.fill({ x: tr.x, y: tr.y + Math.round(((tr.h - th) * Math.min(scroll, max)) / Math.max(1, max)), w: tr.w, h: th }, s.held ? THEME.accent : THEME.hi);
  return scroll;
}
