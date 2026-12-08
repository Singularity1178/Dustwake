// The WORK menu's Schedule page (RimWorld's schedule tab, by named schedule instead of by pawn): one row for each
// schedule, one box for each hour of the day, and under them the options to paint with. Drawn inside the rail's window
// (view/menuRail.ts), mouse only like the rest of the rail:
//
//   option          click to take it up (the pointer carries its colour); click it again to put it down.
//   box             with an option up, left click or drag paints (sim/schedules.ts: paintedBlock). With none, left
//                   click or drag swaps the order of a two-option box. Right click or drag erases: the second option
//                   first, then back to Anything. A drag changes each box it crosses once.
//   box, split      the top half is done first, the bottom half after it.
//   hour            the sky and the number over each column; the hour it is now is lit.
//   schedule name   click to rename (Enter keeps, Esc gives up). The bin deletes it (never the last one).
//   + New           another schedule, every hour Anything.
//
// It changes schedules only through sim/schedules.ts.
import type { Game } from "../game";
import { THEME, inside, type Rect } from "../ui/gui";
import { drawText2, textWidth2, CELL_H2 } from "../ui/font2";
import { HOURS, SCHEDULE_OPTIONS, optionDef, type ScheduleOption } from "../content/schedule";
import { phaseAt, type DayPhase } from "../content/daycycle";
import { scheduleWithId, type HourBlock, type Schedule } from "../world/schedules";
import { SCHEDULE_NAME_MAX, addSchedule, blockText, deleteSchedule, editHour, hourLabel, renameSchedule, type HourEdit } from "../sim/schedules";
import { worldHour } from "../sim/daytime";
import { RenameField, binButton, scrollBar } from "./listKit";

export const SCHEDULE_GRID = {
  /** The names' column, the hours' heading, a schedule's row and the strip of options (logical px of the hi layer). */
  names: 74, head: 22, row: 15, options: 17,
  /** An hour's column. */
  col: 14,
  /** The scroll bar's room. */
  bar: 6,
} as const;

/** The footer's reminder. */
export const SCHEDULE_HINT = "Pick one and drag. Right: erase. None picked: swap";

/** The sky over each hour, 7x5. */
const SKY_ICONS: Record<DayPhase, { rows: readonly string[]; color: string }> = {
  day: { rows: ["#..#..#", "..###..", "#.###.#", "..###..", "#..#..#"], color: "#ffd860" },
  night: { rows: ["..###..", ".##....", ".##....", ".##....", "..###.."], color: "#9ab0e8" },
  dawn: { rows: [".......", "...#...", "..###..", ".#####.", "#######"], color: "#f0a890" },
  dusk: { rows: [".......", "...#...", "..###..", ".#####.", "#######"], color: "#e08848" },
};

export interface ScheduleLayout {
  newButton: Rect;
  /** Each hour's heading, midnight first. */
  heads: Rect[];
  /** The schedules shown, top to bottom: the name, the bin, and a box for each hour. */
  rows: { schedule: Schedule; name: Rect; del: Rect; cells: Rect[] }[];
  /** The options to paint with, left to right. */
  options: { id: ScheduleOption; r: Rect }[];
  /** The scroll bar (only when the schedules don't all fit). */
  bar: Rect | null;
  /** How many rows fit. */
  visible: number;
}

interface Stroke {
  button: "left" | "right";
  edit: HourEdit;
  /** Boxes already done on this drag, "schedule.hour". */
  done: Set<string>;
  x: number; y: number;
}

export class ScheduleUi {
  /** First schedule shown. */
  scroll = 0;
  /** The option being painted with. */
  brush: ScheduleOption | null = null;
  private stroke: Stroke | null = null;
  private drawn = false;
  private field: RenameField;

  constructor(private g: Game) { this.field = new RenameField(g, "sched", SCHEDULE_NAME_MAX, renameSchedule); }

  /** A new session. */
  reset() { this.scroll = 0; this.brush = null; this.stroke = null; this.field.drop(); }
  /** The window was closed or swapped for another. */
  closed() { this.field.blur(); this.brush = null; this.stroke = null; }
  /** Another screen has come up over the play screen. */
  leave() { this.field.blur(); this.stroke = null; }

  get typing() { return this.field.typing; }
  keys(typed: readonly string[], enter: boolean, esc: boolean) { this.field.keys(typed, enter, esc); }

  /** The width the window asks for: every hour at full width. */
  preferredWidth() { return 8 + SCHEDULE_GRID.names + HOURS * SCHEDULE_GRID.col + SCHEDULE_GRID.bar; }

  private get list() { return this.g.world.schedules.list; }
  private blip(f = 460) { this.g.sfx.tone(f, 0.04, "triangle", 0.025); }

  /** Where everything is, in the window's body `body`. */
  layout(body: Rect): ScheduleLayout {
    const G = SCHEDULE_GRID;
    const cw = Math.min(G.col, Math.floor((body.w - G.names - G.bar) / HOURS));
    const visible = Math.max(1, Math.floor((body.h - G.head - G.options) / G.row));
    this.scroll = Math.max(0, Math.min(this.list.length - visible, this.scroll));
    const x0 = body.x + G.names;
    const heads = Array.from({ length: HOURS }, (_, h) => ({ x: x0 + h * cw, y: body.y, w: cw, h: G.head }));
    const rows = this.list.slice(this.scroll, this.scroll + visible).map((schedule, j) => {
      const y = body.y + G.head + j * G.row;
      return {
        schedule,
        name: { x: body.x + 1, y, w: G.names - 13, h: G.row },
        del: { x: x0 - 11, y: y + 2, w: 10, h: G.row - 4 },
        cells: heads.map((c) => ({ x: c.x, y, w: cw, h: G.row })),
      };
    });
    const ow = 62;
    const options = SCHEDULE_OPTIONS.map((o, i) => ({ id: o.id, r: { x: x0 + i * (ow + 4), y: body.y + body.h - G.options + 2, w: ow, h: G.options - 4 } }));
    return {
      heads, rows, options, visible,
      newButton: { x: body.x + 2, y: body.y + 5, w: G.names - 6, h: 12 },
      bar: this.list.length > visible ? { x: body.x + body.w - G.bar + 1, y: body.y + G.head, w: G.bar - 2, h: visible * G.row } : null,
    };
  }

  draw(body: Rect) {
    const gui = this.g.gui, inp = gui.input, w = this.g.world, G = SCHEDULE_GRID;
    this.drawn = true;
    gui.fill(body, THEME.bg);
    let L = this.layout(body);
    if (inp.wheel && inside({ x: body.x, y: body.y + G.head, w: body.w, h: body.h - G.head - G.options }, inp.mx, inp.my)) {
      this.scroll += Math.sign(inp.wheel); L = this.layout(body);
    }
    this.paint(L);

    // the hours
    gui.fill({ x: body.x, y: body.y, w: body.w, h: G.head }, THEME.panel2);
    const now = Math.floor(worldHour(w)) % HOURS;
    L.heads.forEach((r, h) => {
      const s = gui.hit(`sched.head.${h}`, r, `${hourLabel(h)}${h === now ? "\nThe hour it is now." : ""}`);
      if (h === now || s.hover) gui.fill(r, h === now ? THEME.accentDim : THEME.sel);
      const sky = SKY_ICONS[phaseAt(h)], ix = r.x + Math.floor((r.w - 7) / 2);
      sky.rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "#") gui.fill({ x: ix + i, y: r.y + 3 + j, w: 1, h: 1 }, sky.color); });
      const n = String(h);
      drawText2(gui.ctx!, n, r.x + Math.floor((r.w - textWidth2(n)) / 2), r.y + 12, h === now ? THEME.text : "#cfc8b8");
    });

    let doomed: number | null = null;
    L.rows.forEach((r, j) => {
      const y = r.name.y, ty = y + Math.round((r.name.h - CELL_H2) / 2) + 1;
      gui.fill({ x: body.x, y, w: body.w - G.bar, h: r.name.h }, (j + this.scroll) % 2 ? THEME.rowAlt : THEME.row);
      this.field.cell(r.schedule, r.name, ty);
      if (this.list.length > 1 && binButton(this.g, `sched.del.${r.schedule.id}`, r.del, "Delete this schedule")) doomed = r.schedule.id;
      r.cells.forEach((cell, h) => this.box(r.schedule, h, cell));
    });

    if (gui.button("sched.new", L.newButton, "+ New", { tip: "Add a schedule", noFocus: true })) {
      this.field.blur();
      addSchedule(w);
      this.scroll = this.list.length; // the new one is last: bring it into view
      this.blip(560);
    }
    if (L.bar) this.scroll = scrollBar(this.g, "sched.bar", L.bar, this.scroll, this.list.length, L.visible);
    gui.fill({ x: body.x + G.names - 1, y: body.y, w: 1, h: body.h - G.options }, THEME.edge);
    gui.fill({ x: body.x, y: body.y + G.head - 1, w: body.w, h: 1 }, THEME.edge);
    this.optionStrip(body, L);
    gui.stroke(body, THEME.edge);
    // the pointer carries the colour it paints with
    if (this.brush && inside(body, inp.mx, inp.my)) {
      const chip = { x: Math.round(inp.mx) + 6, y: Math.round(inp.my) + 7, w: 7, h: 7 };
      gui.fill({ x: chip.x - 1, y: chip.y - 1, w: chip.w + 2, h: chip.h + 2 }, THEME.text);
      gui.fill(chip, optionDef(this.brush).color);
    }

    if (doomed !== null) {
      this.field.forget(doomed);
      deleteSchedule(w, doomed);
      this.g.sfx.tone(300, 0.06, "triangle", 0.035);
    }
  }

  /** Start, carry on or end a drag over the boxes. */
  private paint(L: ScheduleLayout) {
    const inp = this.g.gui.input;
    const at = (x: number, y: number) => {
      for (const r of L.rows) for (let h = 0; h < r.cells.length; h++) if (inside(r.cells[h], x, y)) return { id: r.schedule.id, hour: h };
      return null;
    };
    if ((inp.pressed || inp.rpressed) && at(inp.mx, inp.my)) {
      const erase = inp.rpressed;
      const edit: HourEdit = erase ? { op: "erase" } : this.brush ? { op: "paint", option: this.brush } : { op: "flip" };
      this.stroke = { button: erase ? "right" : "left", edit, done: new Set(), x: inp.mx, y: inp.my };
    }
    const s = this.stroke;
    if (!s) return;
    if (Number.isFinite(inp.mx)) {
      // every box between where the pointer was and where it is, so a quick drag skips none
      const dx = inp.mx - s.x, dy = inp.my - s.y, steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4));
      let changed = false;
      for (let i = 0; i <= steps; i++) {
        const c = at(s.x + (dx * i) / steps, s.y + (dy * i) / steps);
        if (!c || s.done.has(`${c.id}.${c.hour}`)) continue;
        s.done.add(`${c.id}.${c.hour}`);
        if (editHour(this.g.world, c.id, c.hour, s.edit)) changed = true;
      }
      if (changed) this.blip(s.button === "right" ? 420 : 540);
      s.x = inp.mx; s.y = inp.my;
    }
    if (!(s.button === "right" ? inp.rdown : inp.down)) this.stroke = null;
  }

  private box(schedule: Schedule, hour: number, r: Rect) {
    const gui = this.g.gui, b: HourBlock = schedule.hours[hour];
    // (no tooltip while painting: it would lie over the boxes below)
    const tip = this.brush || this.stroke ? undefined : `${hourLabel(hour)}\n${blockText(b)}${b.then ? "\nClick to swap the order" : ""}`;
    gui.hit(`sched.cell.${schedule.id}.${hour}`, r, tip);
    const box = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
    gui.fill(box, optionDef(b.first).color);
    if (b.then) {
      const half = Math.floor(box.h / 2);
      gui.fill({ x: box.x, y: box.y + box.h - half, w: box.w, h: half }, optionDef(b.then).color);
      gui.fill({ x: box.x, y: box.y + box.h - half - 1, w: box.w, h: 1 }, "#0a090c");
    }
    gui.stroke(box, inside(r, gui.input.mx, gui.input.my) ? THEME.text : "#0a090c");
  }

  private optionStrip(body: Rect, L: ScheduleLayout) {
    const gui = this.g.gui, y = body.y + body.h - SCHEDULE_GRID.options;
    gui.fill({ x: body.x, y, w: body.w, h: SCHEDULE_GRID.options }, THEME.panel2);
    gui.fill({ x: body.x, y, w: body.w, h: 1 }, THEME.edge);
    drawText2(gui.ctx!, "Paint with", body.x + 4, y + 5, THEME.dim);
    for (const { id, r } of L.options) {
      const o = optionDef(id), on = this.brush === id;
      const s = gui.hit(`sched.option.${id}`, r, on ? `${o.name}\nClick again to put it down` : `${o.name}\nClick, then paint the hours`);
      gui.fill(r, on ? THEME.accentDim : s.hover ? THEME.sel : THEME.row);
      gui.stroke(r, on ? THEME.accent : s.hover ? THEME.hi : THEME.edge);
      const chip = { x: r.x + 3, y: r.y + 3, w: 7, h: 7 };
      gui.fill(chip, o.color); gui.stroke(chip, "#0a090c");
      gui.textIn(o.name, r.x + 13, r.y + Math.round((r.h - CELL_H2) / 2) + 1, r.w - 15, on ? THEME.text : "#cfc8b8");
      if (s.clicked) { this.brush = on ? null : id; this.blip(on ? 340 : 520); }
    }
  }

  /** After everything is drawn: a drag whose grid went away is over, and so is a name field's. */
  endFrame() {
    if (!this.drawn) this.stroke = null;
    this.drawn = false;
    this.field.endFrame((id) => !!scheduleWithId(this.g.world.schedules, id));
  }
}
