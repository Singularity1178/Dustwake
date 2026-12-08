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
import { THEME, inside, type Rect } from "../ui/gui";
import { CELL_H2 } from "../ui/font2";
import { ICON_SIZE } from "../ui/menus";
import { WORK_TYPES, type WorkTypeDef } from "../content/work";
import { WORK_NAME_MAX, priorityOf, workListWithId, type WorkList } from "../world/workLists";
import { addWorkList, deleteWorkList, renameWorkList, stepPriority } from "../sim/workLists";
import { RenameField, binButton, scrollBar } from "./listKit";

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
  private field: RenameField;

  constructor(private g: Game) { this.field = new RenameField(g, "work", WORK_NAME_MAX, renameWorkList); }

  /** A new session. */
  reset() { this.scroll = 0; this.colStart = 0; this.field.drop(); }
  /** The window was closed or swapped for another. */
  closed() { this.field.blur(); }
  /** Another screen has come up over the play screen. */
  leave() { this.field.blur(); }

  /** The width the window asks for: every column at full width. */
  preferredWidth() { return 8 + WORK_GRID.names + WORK_TYPES.length * WORK_GRID.col + WORK_GRID.bar; }

  private get lists() { return this.g.world.work.lists; }
  private blip(f = 460) { this.g.sfx.tone(f, 0.04, "triangle", 0.025); }

  /** Is a name being typed (the keyboard is the field's)? */
  get typing() { return this.field.typing; }
  keys(typed: readonly string[], enter: boolean, esc: boolean) { this.field.keys(typed, enter, esc); }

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
      this.field.cell(r.list, r.name, ty);
      if (this.lists.length > 1 && binButton(this.g, `work.del.${r.list.id}`, r.del, "Delete this list")) doomed = r.list.id;
      r.cells.forEach((cell, i) => this.cell(r.list, L.cols[i].type, cell, i === hot));
    });

    if (gui.button("work.new", L.newButton, "+ New", { tip: "Add a work priority list", noFocus: true })) {
      this.field.blur();
      addWorkList(w);
      this.scroll = this.lists.length; // the new one is last: bring it into view
      this.blip(560);
    }
    if (L.prev && gui.button("work.prev", L.prev, "<", { disabled: this.colStart === 0, noFocus: true })) { this.colStart--; this.blip(); }
    if (L.next && gui.button("work.next", L.next, ">", { disabled: this.colStart + L.fit >= WORK_TYPES.length, noFocus: true })) { this.colStart++; this.blip(); }
    if (L.bar) this.scroll = scrollBar(this.g, "work.bar", L.bar, this.scroll, this.lists.length, L.visible);
    gui.fill({ x: body.x + WORK_GRID.names - 1, y: body.y, w: 1, h: body.h }, THEME.edge);
    gui.fill({ x: body.x, y: body.y + WORK_GRID.head - 1, w: body.w, h: 1 }, THEME.edge);
    gui.stroke(body, THEME.edge);

    if (doomed !== null) {
      this.field.forget(doomed);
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

  /** After everything is drawn: a name field that went away, or a press outside it, leaves it. */
  endFrame() { this.field.endFrame((id) => !!workListWithId(this.g.world.work, id)); }
}
