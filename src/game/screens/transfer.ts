// The transfer screen: opened by TRANSFER on a worker's management screen. Your
// pack on the left, the worker's pack on the right (8 slots for a worker golem).
// A description panel below names whatever the cursor is on. It moves items
// only: what the worker has equipped is on MODIFY (screens/modify.ts).
//
//   W A S D / arrows  move the cursor in a pane; A off the worker's first column
//                     steps over to your pack, D off your pack's last column to
//                     the worker
//   E / Enter / Space give the whole stack under the cursor / take it back
//   Q                 move one item
//   Esc               back to the worker's screen        I / Tab   close
//
// Mouse: click puts the cursor on a slot, double-click moves the stack,
// right-click moves one. The key hints are buttons, and the x closes.
//
// Presentation only. Every change is sim/commands.ts (transferWithActor):
// applied at once, saved, deterministic and testable headless. As much as fits
// moves; a full side, an empty slot and the tutorial's undroppable items are
// refused with a message.
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, describe, nav, hintButtons, closeButton, type HintButton } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { ITEMS, effectLines, isDroppable } from "../content/items";
import { actorById, type Actor, type Slot } from "../world/world";
import { capacity } from "../sim/inventory";
import { actorLabel } from "../sim/actorStats";
import { workerRefusal } from "../sim/jobs";
import { transferWithActor } from "../sim/commands";
import { itemIcon } from "../art/items";
import { label, labelS, clipLabel, shade } from "../ui/text";
import { clamp } from "../util";

export type TransferPane = "pack" | "carry";

const PX = 5, PY = 2, PW = 310, PH = 172;
const PANE = { pack: { x: 9, w: 150 }, carry: { x: 161, w: 150 } } as const;
const GY = PY + 16;

/** Grid layout per slot count: as the storage screen lays its panes out. Exported for tests. */
export function gridLayout(cap: number, pane: TransferPane) {
  const L = cap <= 8 ? { cols: 4, pitch: 28, cell: 24 } : cap <= 16 ? { cols: 4, pitch: 25, cell: 22 } : { cols: 8, pitch: 18, cell: 17 };
  const rows = Math.max(1, Math.ceil(cap / L.cols));
  const gw = L.cols * L.pitch - (L.pitch - L.cell), gh = rows * L.pitch - (L.pitch - L.cell);
  return { ...L, rows, gw, gh, gx: PANE[pane].x + Math.floor((PANE[pane].w - gw) / 2), gy: GY };
}

export class TransferUi {
  readonly screen: Screen;
  /** The worker being served. */
  targetId: string | null = null;
  pane: TransferPane = "pack";
  /** Cursor memory per pane. */
  cursors: Record<TransferPane, number> = { pack: 0, carry: 0 };
  private readonly spots = new HotSpots();

  /** `back` reopens the worker's management screen, which stepped aside for this one. */
  constructor(private g: UiHost, private back: (targetId: string) => void) {
    this.screen = { id: "transfer", opaque: false, t: 0, update: () => this.update(), render: () => this.render() };
  }

  get cursor() { return this.cursors[this.pane]; }
  get target(): Actor | undefined { return this.targetId ? actorById(this.g.world, this.targetId) : undefined; }

  /** New session (a world was loaded or restarted): nothing remembered. */
  reset() { this.targetId = null; this.pane = "pack"; this.cursors = { pack: 0, carry: 0 }; }

  open(targetId: string) {
    if (targetId !== this.targetId) this.cursors = { pack: 0, carry: 0 };
    this.targetId = targetId; this.pane = "pack";
    this.clampCursors();
    this.spots.reset();
    if (this.g.screens.is("manage")) this.g.screens.pop();
    this.g.screens.push(this.screen);
    this.g.sfx.open();
  }

  /** The slots shown in a pane, and how many there are. */
  slots(pane: TransferPane): { slots: readonly Slot[]; cap: number } {
    const g = this.g, a = this.target;
    if (pane === "pack") return { slots: g.pl.inventory, cap: capacity(g.world, g.pl) };
    return a ? { slots: a.inventory, cap: capacity(g.world, a) } : { slots: [], cap: 0 };
  }

  private clampCursors() {
    for (const k of ["pack", "carry"] as const) this.cursors[k] = clamp(this.cursors[k], 0, Math.max(0, this.slots(k).cap - 1));
  }

  /** Move the cursor. Across the edge between the panes: the same row, or the nearest one the other pane has. */
  move(dir: "left" | "right" | "up" | "down") {
    const p = this.pane, c = this.cursor;
    const { cap } = this.slots(p), L = gridLayout(cap, p);
    const col = c % L.cols, row = Math.floor(c / L.cols);
    const cross = (to: TransferPane, atCol: "first" | "last") => {
      const o = this.slots(to), OL = gridLayout(o.cap, to);
      if (!o.cap) return;
      const r = Math.min(row, OL.rows - 1);
      this.cursors[to] = Math.min(o.cap - 1, r * OL.cols + (atCol === "first" ? 0 : OL.cols - 1));
      this.pane = to;
    };
    if (dir === "left") { if (col > 0) this.cursors[p] = c - 1; else if (p === "carry") cross("pack", "last"); }
    else if (dir === "right") { if (col < L.cols - 1 && c + 1 < cap) this.cursors[p] = c + 1; else if (p === "pack") cross("carry", "first"); }
    else if (dir === "up") { if (row > 0) this.cursors[p] = c - L.cols; }
    else if (row < L.rows - 1) this.cursors[p] = Math.min(cap - 1, c + L.cols);
  }

  /** E / Q: give or take the stack (or `n` of it) under the cursor. Returns whether anything changed. */
  act(n: number): boolean {
    const g = this.g;
    if (!this.targetId) return false;
    const ok = transferWithActor(g.world, g.pl, this.targetId, this.pane === "pack" ? "give" : "take", this.cursor, n).ok;
    if (ok) g.sfx.tone(this.pane === "pack" ? 420 : 520, 0.05, "triangle", 0.04); else g.sfx.thud();
    g.drainEvents();
    return ok;
  }

  private update() {
    const g = this.g, a = this.target;
    if (g.hit("i", "tab")) { g.screens.popToBase(); return; }
    if (!a) { g.screens.popToBase(); return; }
    if (g.hit("escape")) { this.leave(); return; }
    const gone = workerRefusal(g.world, g.pl, a.id);
    if (gone) { g.say(gone); g.screens.popToBase(); return; }
    if (this.spots.update(g)) return;
    this.clampCursors();
    const before = `${this.pane}:${this.cursor}`;
    if (nav(g, "arrowleft", "a")) this.move("left");
    if (nav(g, "arrowright", "d")) this.move("right");
    if (nav(g, "arrowup", "w")) this.move("up");
    if (nav(g, "arrowdown", "s")) this.move("down");
    if (`${this.pane}:${this.cursor}` !== before) g.sfx.tone(500, 0.04, "square", 0.02);
    if (g.hit("e", "enter", " ")) this.act(Infinity);
    else if (g.hit("q")) this.act(1);
  }

  /** Esc: back to the worker's own screen. */
  private leave() {
    const a = this.target;
    this.g.screens.pop();
    if (a) this.back(a.id);
  }

  /** The mouse puts the cursor on a slot. */
  private point(pane: TransferPane, i: number) {
    const before = `${this.pane}:${this.cursor}`;
    this.pane = pane; this.cursors[pane] = i;
    if (`${this.pane}:${this.cursor}` !== before) this.g.sfx.tone(500, 0.04, "square", 0.02);
  }

  // ---------------------------------------------------------------- drawing
  private render() {
    const g = this.g, ctx = g.ctx, a = this.target;
    this.clampCursors();
    this.spots.begin();
    shade(ctx, "rgba(0,0,0,0.55)");
    panel(ctx, PX, PY, PW, PH);
    if (!a) return;
    for (const k of ["pack", "carry"] as const) {
      const { slots, cap } = this.slots(k), used = slots.slice(0, cap).filter(Boolean).length;
      const head = k === "pack" ? "PACK" : actorLabel(a), on = this.pane === k, col = on ? UI.title : UI.mid;
      label(ctx, clipLabel(head, PANE[k].w - (k === "carry" ? 44 : 34), { case: "title", bold: on }), PANE[k].x + 2, PY + 6, col, "left", { case: "raw", bold: on });
      label(ctx, `${used}/${cap}`, PANE[k].x + PANE[k].w - (k === "carry" ? 12 : 2), PY + 6, used >= cap ? UI.amber : UI.dim, "right");
      this.grid(k, slots, cap);
    }
    // the keys, under the worker's pack
    const cl = gridLayout(this.slots("carry").cap, "carry"), ky = cl.gy + cl.gh + 10;
    const close = () => g.screens.popToBase();
    const keys: [HintButton, number, number, string][] = [
      [["E", "GIVE / TAKE", () => this.act(Infinity)], 0, 0, UI.mid], [["Q", "ONE ITEM", () => this.act(1)], 1, 0, UI.mid],
      [["A/D", "OTHER SIDE"], 0, 1, UI.dim],
      [["ESC", "BACK", () => this.leave()], 0, 2, UI.dim], [["TAB", "CLOSE", close], 1, 2, UI.dim],
    ];
    keys.forEach(([h, c, r, col], i) => hintButtons(ctx, this.spots, `key${i}`, [h], PANE.carry.x + 4 + c * 76, ky + r * 8, col));
    this.description();
    closeButton(ctx, this.spots, PX + PW - 12, PY + 4, close);
    this.spots.glow(ctx, g);
    g.renderNote(PY + PH + 1);
  }

  private grid(k: TransferPane, slots: readonly Slot[], cap: number) {
    const g = this.g, ctx = g.ctx, L = gridLayout(cap, k), active = this.pane === k;
    for (let i = 0; i < cap; i++) {
      const x = L.gx + (i % L.cols) * L.pitch, y = L.gy + Math.floor(i / L.cols) * L.pitch, s = slots[i] ?? null, sel = active && i === this.cursor;
      frame(ctx, x, y, L.cell, L.cell, s ? "#17141b" : "#100e12", sel ? selEdge(g.t) : s ? "#3a3540" : "#2a2630", "#4a4552");
      if (s) {
        const o = Math.floor((L.cell - 16) / 2);
        ctx.drawImage(itemIcon(s.item).a, x + o, y + o);
        if (s.n > 1) labelS(ctx, String(s.n), x + L.cell - 2, y + L.cell - 7, "#f0e8d0", "right", "#000");
      }
      if (sel) this.ticks(x, y, L.cell);
      this.spots.add(`${k}:${i}`, { x, y, w: L.cell, h: L.cell }, {
        click: () => this.point(k, i), double: () => { this.point(k, i); this.act(Infinity); }, right: () => { this.point(k, i); this.act(1); },
      });
    }
  }

  /** Corner brackets round the selected cell, as in the pack: the cursor reads at a glance, even on an empty slot. */
  private ticks(x: number, y: number, cell: number) {
    const ctx = this.g.ctx;
    ctx.fillStyle = selEdge(this.g.t);
    for (const [cx, cy, sx, sy] of [[x - 2, y - 2, 1, 1], [x + cell + 1, y - 2, -1, 1], [x - 2, y + cell + 1, 1, -1], [x + cell + 1, y + cell + 1, -1, -1]] as const) {
      ctx.fillRect(sx > 0 ? cx : cx - 2, cy, 3, 1); ctx.fillRect(cx, sy > 0 ? cy : cy - 2, 1, 3);
    }
  }

  /** The panel under both panes: what the cursor is on and what the keys will do to it. */
  private description() {
    const g = this.g, ctx = g.ctx;
    const bx = PX + 4, by = PY + PH - 38, bw = PW - 8, bh = 34;
    frame(ctx, bx, by, bw, bh, "#0e0c10", "#2a2630", "#3a3540");
    frame(ctx, bx + 4, by + 5, 22, 22, "#100e12", "#2a2630", "#3a3540");
    const item: Slot | null = this.slots(this.pane).slots[this.cursor] ?? null;
    if (!item) {
      describe(ctx, bx + 31, by, bx + bw - 5, { name: "EMPTY", sub: `${this.pane === "pack" ? "PACK" : "ITS PACK"} SLOT ${this.cursor + 1}` });
      return;
    }
    const def = ITEMS[item.item];
    ctx.drawImage(itemIcon(item.item).a, bx + 7, by + 8);
    const name = def.name + (item.n > 1 ? ` X${item.n}` : "");
    const stuck = this.pane === "pack" && !isDroppable(item.item);
    const keys = stuck ? ["CAN'T GIVE THIS"] : [this.pane === "pack" ? "E GIVE STACK" : "E TAKE STACK", this.pane === "pack" ? "Q GIVE ONE" : "Q TAKE ONE"];
    const acts = stuck ? [] : [() => this.act(Infinity), () => this.act(1)];
    describe(ctx, bx + 31, by, bx + bw - 5, { name, sub: def.tags.join(", "), lines: def.desc ?? [], facts: effectLines(item.item), keys, acts, spots: this.spots });
  }
}
