// The WORK menu's Priorities page (RimWorld's work tab, by named list instead of by pawn): one row for each work
// priority list, one column for each work type (content/work.ts), and in each cell its number, 1 to 9 (9 goes first)
// or blank (not done). Drawn inside the rail's window (view/menuRail.ts), mouse only like the rest of the rail:
//
//   cell            left click: up one. Right click: down one. Both come round (9, blank, 1). Wheel: up / down,
//                   stopping at the ends.
//   column icon     hover: the work type's name and what it is.
//   list name       click to rename (Enter keeps, Esc gives up). The bin deletes the list (never the last one).
//   + New           another list, all blank.
//
// With more lists than rows fit, the wheel over the names (or the bar at the right) scrolls them; with more work
// types than columns fit, < and > page along them. It changes lists only through sim/workLists.ts.
import type { Game } from "../game";
import type { World } from "../world/world";
import { THEME, inside, type Rect } from "../ui/gui";
import { drawText2, textWidth2, clipText2, fitsFont2, CELL_H2 } from "../ui/font2";
import { ICON_SIZE } from "../ui/menus";
import { WORK_TYPES, type WorkTypeDef } from "../content/work";
import { WORK_NAME_MAX, priorityOf, workListWithId, type WorkList } from "../world/workLists";
import { addWorkList, deleteWorkList, renameWorkList, stepPriority } from "../sim/workLists";

export const WORK_GRID = {
  /** The list names' column, the headings' row and a list's row (logical px of the hi layer). */
  names: 74, head: 18, row: 14,
  /** A work type's column: as wide as this, narrowing no further than `min` before the columns are paged instead. */
  col: 17, min: 15,
  /** The scroll bar's room. */
  bar: 6,
} as const;

/** The footer's reminder. */
export const WORK_HINT = "Left/right click or wheel. 9 first, ties left";

const TRASH = ["..###..", "#######", ".#.#.#.", ".#.#.#.", ".#.#.#.", ".#.#.#.", ".#####."] as const;

export interface WorkLayout {
  newButton: Rect;
  /** The columns shown, left to right. */
  cols: { type: WorkTypeDef; head: Rect }[];
  /** The lists shown, top to bottom: the name, the bin, and a cell under each column. */
  rows: { list: WorkList; name: Rect; del: Rect; cells: Rect[] }[];
  /** Page along the work types (only when they don't all fit). */
  prev: Rect | null;
  next: Rect | null;
  /** The scroll bar (only when the lists don't all fit). */
  bar: Rect | null;
  /** How many rows and columns fit. */
  visible: number;
  fit: number;
}

export class WorkUi {
  /** First list and first work type shown. */
  scroll = 0;
  colStart = 0;
  /** The list being renamed, and what has been typed. */
  private renaming: { id: number; world: World; draft: string } | null = null;
  private fieldRect: Rect | null = null;
  private fresh = false;

  constructor(private g: Game) {}

  /** A new session. */
  reset() { this.scroll = 0; this.colStart = 0; this.renaming = null; }
  /** The window was closed or swapped for another. */
  closed() { this.blur(); }
  /** Another screen has come up over the play screen. */
  leave() { this.blur(); }

  /** Is a name being typed (the keyboard is the field's)? */
  get typing() { return this.renaming !== null; }

  /** The width the window asks for: every column at full width. */
  preferredWidth() { return 8 + WORK_GRID.names + WORK_TYPES.length * WORK_GRID.col + WORK_GRID.bar; }

  private get lists() { return this.g.world.work.lists; }
  private blip(f = 460) { this.g.sfx.tone(f, 0.04, "triangle", 0.025); }

  // ------------------------------------------------------------ typing a name
  private rename(l: WorkList) {
    if (this.renaming?.id === l.id) return;
    this.blur();
    this.renaming = { id: l.id, world: this.g.world, draft: l.name };
    this.fresh = true; this.fieldRect = null;
    this.blip(520);
  }
  /** Leave the field, keeping what was typed (an empty name is not: the old one stays). */
  blur() {
    // (never into another session's world: a loaded save has its own lists under the same ids)
    const r = this.renaming;
    if (r && r.world === this.g.world) renameWorkList(r.world, r.id, r.draft);
    this.renaming = null;
  }
  /** The keyboard, while a name is being typed. */
  keys(typed: readonly string[], enter: boolean, esc: boolean) {
    const r = this.renaming;
    if (!r) return;
    const before = r.draft;
    for (const ch of typed) {
      if (ch === "\b") r.draft = r.draft.slice(0, -1);
      else if (ch.length === 1 && fitsFont2(ch) && r.draft.length < WORK_NAME_MAX && !(ch === " " && (!r.draft || r.draft.endsWith(" ")))) r.draft += ch;
    }
    if (r.draft !== before) this.g.sfx.tone(620, 0.02, "square", 0.015);
    if (esc) { this.renaming = null; this.blip(340); }
    else if (enter) { this.blur(); this.blip(); }
  }

  // ------------------------------------------------------------ layout
  /** Where everything is, in the window's body `body`. */
  layout(body: Rect): WorkLayout {
    const G = WORK_GRID, n = WORK_TYPES.length, room = body.w - G.names - G.bar;
    const cw = Math.max(G.min, Math.min(G.col, Math.floor(room / n)));
    const fit = Math.max(1, Math.min(n, Math.floor(room / cw)));
    this.colStart = Math.max(0, Math.min(n - fit, this.colStart));
    const visible = Math.max(1, Math.floor((body.h - G.head) / G.row));
    this.scroll = Math.max(0, Math.min(this.lists.length - visible, this.scroll));
    const x0 = body.x + G.names;
    const cols = WORK_TYPES.slice(this.colStart, this.colStart + fit).map((type, i) => ({ type, head: { x: x0 + i * cw, y: body.y, w: cw, h: G.head } }));
    const rows = this.lists.slice(this.scroll, this.scroll + visible).map((list, j) => {
      const y = body.y + G.head + j * G.row;
      return {
        list,
        name: { x: body.x + 1, y, w: G.names - 13, h: G.row },
        del: { x: x0 - 11, y: y + 2, w: 10, h: G.row - 3 },
        cells: cols.map((c) => ({ x: c.head.x, y, w: cw, h: G.row })),
      };
    });
    const paged = fit < n;
    return {
      cols, rows, visible, fit,
      newButton: { x: body.x + 2, y: body.y + 3, w: paged ? G.names - 28 : G.names - 6, h: 12 },
      prev: paged ? { x: x0 - 24, y: body.y + 3, w: 11, h: 12 } : null,
      next: paged ? { x: x0 - 12, y: body.y + 3, w: 11, h: 12 } : null,
      bar: this.lists.length > visible ? { x: body.x + body.w - G.bar + 1, y: body.y + G.head, w: G.bar - 2, h: visible * G.row } : null,
    };
  }

  // ------------------------------------------------------------ drawing
  draw(body: Rect) {
    const gui = this.g.gui, inp = gui.input, w = this.g.world;
    gui.fill(body, THEME.bg);
    let L = this.layout(body);
    // the wheel over the names scrolls the lists (over the numbers it changes them)
    const overNames = inside({ x: body.x, y: body.y + WORK_GRID.head, w: WORK_GRID.names, h: body.h - WORK_GRID.head }, inp.mx, inp.my);
    if (inp.wheel && (overNames || (L.bar && inside(L.bar, inp.mx, inp.my)))) { this.scroll += Math.sign(inp.wheel); L = this.layout(body); }

    gui.fill({ x: body.x, y: body.y, w: body.w, h: WORK_GRID.head }, THEME.panel2);
    let hot = -1;
    L.cols.forEach((c, i) => {
      const s = gui.hit(`work.head.${c.type.id}`, c.head, `${c.type.name}\n${c.type.desc}${c.type.auto ? "" : "\nAuto-Work can't do this yet."}`);
      if (s.hover) { hot = i; gui.fill(c.head, THEME.sel); }
      this.icon(c.type, c.head.x + Math.floor((c.head.w - ICON_SIZE) / 2), c.head.y + Math.floor((c.head.h - ICON_SIZE) / 2), !!c.type.auto || s.hover);
    });

    let doomed: number | null = null;
    L.rows.forEach((r, j) => {
      const y = r.name.y, ty = y + Math.round((r.name.h - CELL_H2) / 2) + 1;
      gui.fill({ x: body.x, y, w: body.w - WORK_GRID.bar, h: r.name.h }, (j + this.scroll) % 2 ? THEME.rowAlt : THEME.row);
      this.nameCell(r.list, r.name, ty);
      if (this.lists.length > 1) {
        const s = gui.hit(`work.del.${r.list.id}`, r.del, "Delete this list");
        if (s.hover) { gui.fill(r.del, THEME.panel2); gui.stroke(r.del, "#ffb0a0"); }
        TRASH.forEach((row, v) => { for (let u = 0; u < row.length; u++) if (row[u] === "#") gui.fill({ x: r.del.x + 2 + u, y: r.del.y + 2 + v, w: 1, h: 1 }, s.hover ? "#ffb0a0" : "#8a6a68"); });
        if (s.clicked) doomed = r.list.id;
      }
      r.cells.forEach((cell, i) => this.cell(r.list, L.cols[i].type, cell, i === hot));
    });

    if (gui.button("work.new", L.newButton, "+ New", { tip: "Add a work priority list", noFocus: true })) {
      this.blur();
      addWorkList(w);
      this.scroll = this.lists.length; // the new one is last: bring it into view
      this.blip(560);
    }
    if (L.prev && gui.button("work.prev", L.prev, "<", { disabled: this.colStart === 0, noFocus: true })) { this.colStart--; this.blip(); }
    if (L.next && gui.button("work.next", L.next, ">", { disabled: this.colStart + L.fit >= WORK_TYPES.length, noFocus: true })) { this.colStart++; this.blip(); }
    if (L.bar) this.scrollBar(L);
    gui.fill({ x: body.x + WORK_GRID.names - 1, y: body.y, w: 1, h: body.h }, THEME.edge);
    gui.fill({ x: body.x, y: body.y + WORK_GRID.head - 1, w: body.w, h: 1 }, THEME.edge);
    gui.stroke(body, THEME.edge);

    if (doomed !== null) {
      if (this.renaming?.id === doomed) this.renaming = null;
      deleteWorkList(w, doomed);
      this.g.sfx.tone(300, 0.06, "triangle", 0.035);
    }
  }

  private icon(t: WorkTypeDef, x: number, y: number, bright: boolean) {
    const gui = this.g.gui, ctx = gui.ctx!;
    ctx.globalAlpha = bright ? 1 : 0.5;
    t.icon.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] !== ".") gui.fill({ x: x + i, y: y + j, w: 1, h: 1 }, row[i] === "+" ? t.shade : t.color);
    });
    ctx.globalAlpha = 1;
  }

  /** A list's name: plain until clicked, then its own rename field. */
  private nameCell(l: WorkList, r: Rect, ty: number) {
    const gui = this.g.gui, editing = this.renaming?.id === l.id;
    const s = gui.hit(`work.name.${l.id}`, r, editing ? undefined : `${l.name}\nClick to rename`);
    const room = r.w - 6;
    if (editing) {
      gui.fill(r, "#08070a"); gui.stroke(r, THEME.focus);
      // the end of a long entry stays in view, where the caret is
      const draft = this.renaming!.draft;
      let shown = draft;
      while (shown && textWidth2(shown) > room - 3) shown = shown.slice(1);
      drawText2(gui.ctx!, shown, r.x + 3, ty, THEME.text);
      const tail = shown.endsWith(" ") ? textWidth2("a a") - textWidth2("aa") : 0;
      if (Math.sin(this.g.t * 8) > -0.2) gui.fill({ x: r.x + 3 + textWidth2(shown) + tail + 1, y: ty - 1, w: 1, h: CELL_H2 }, THEME.accent);
      this.fieldRect = r;
    } else {
      if (s.hover) { gui.fill(r, THEME.panel2); gui.stroke(r, THEME.hi); }
      drawText2(gui.ctx!, clipText2(l.name, room), r.x + 3, ty, s.hover ? THEME.text : "#cfc8b8");
      if (s.clicked) this.rename(l);
    }
  }

  private cell(l: WorkList, t: WorkTypeDef, r: Rect, hotColumn: boolean) {
    const gui = this.g.gui, inp = gui.input, w = this.g.world;
    const s = gui.hit(`work.cell.${l.id}.${t.id}`, r);
    let d = 0, wrap = true;
    if (s.clicked) d = 1;
    else if (s.hover && inp.rpressed) d = -1;
    else if (s.hover && inp.wheel) { d = -Math.sign(inp.wheel); wrap = false; }
    if (d && stepPriority(w, l.id, t.id, d, wrap)) this.blip(d > 0 ? 540 : 420);
    const n = priorityOf(l, t.id), box = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
    gui.fill(box, s.hover ? THEME.sel : hotColumn ? THEME.panel2 : THEME.bg);
    gui.stroke(box, s.hover ? THEME.accent : THEME.edge);
    if (!n) return;
    // higher numbers are warmer; work Auto-Work can't do yet is dimmed
    const color = !t.auto ? THEME.dim : n >= 7 ? "#ffd860" : n >= 4 ? THEME.text : "#b8b0a0";
    gui.text(String(n), r.x + r.w / 2, r.y + Math.round((r.h - CELL_H2) / 2) + 1, color, "center");
  }

  private scrollBar(L: WorkLayout) {
    const gui = this.g.gui, inp = gui.input, tr = L.bar!, count = this.lists.length, max = count - L.visible;
    const s = gui.hit("work.bar", tr);
    const th = Math.max(8, Math.round((tr.h * L.visible) / count));
    if (s.held) this.scroll = Math.round(Math.max(0, Math.min(1, (inp.my - tr.y - th / 2) / Math.max(1, tr.h - th))) * max);
    gui.fill(tr, THEME.track);
    gui.fill({ x: tr.x, y: tr.y + Math.round(((tr.h - th) * Math.min(this.scroll, max)) / Math.max(1, max)), w: tr.w, h: th }, s.held ? THEME.accent : THEME.hi);
  }

  /** After everything is drawn: a name field that went away, or a press outside it, leaves it. */
  endFrame() {
    const inp = this.g.gui.input;
    if (this.renaming && !workListWithId(this.g.world.work, this.renaming.id)) this.renaming = null;
    if (this.renaming && !this.fresh && (!this.fieldRect || ((inp.pressed || inp.rpressed) && !inside(this.fieldRect, inp.mx, inp.my)))) this.blur();
    this.fresh = false; this.fieldRect = null;
  }
}
