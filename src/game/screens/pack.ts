// The pack (inventory) overlay: an RPG-style paper doll beside the pack grid.
//
//   left   the golem figure in a niche, with every gear slot arranged around it
//          (helm, back, both arms, core attachment, four rune slots). All of
//          them are always drawn. Slots with a requirement the golem doesn't
//          meet yet (content/gear.ts: `unlock`) are greyed out with a padlock,
//          take nothing, and say why when the cursor is on them.
//   right  the pack grid (8 / 16 / 48 slots by capacity tier).
//   below  a description panel for whatever the cursor is on: an item, an
//          empty slot, a locked slot and the reason it is locked.
//
// The cursor is either on a pack slot (`cursor`) or on a doll slot (`slot`).
// Movement keys move it spatially: inside the doll to the nearest slot in that
// direction, and across between doll and pack (right off the doll's right-hand
// column into the pack, left off the pack's first column onto the doll).
//   view   - E reads a book / the schematic, or puts gear on (it goes to the
//            first free usable slot of its kind: the basket on the back, a rune
//            into a rune slot) and the cursor follows it; Q drops one. E on a
//            worn slot takes the item off, if everything still fits.
// Mouse: click puts the cursor on a slot; double-click or right-click does what
// E does there (read, wear, take off, place). The key hints are buttons (that is
// how to drop with the mouse), and the x closes.
//   select - opened by the play screen when the golem uses an empty ritual
//            socket: only glyphs are pickable, E places the selected one; the
//            doll is dimmed and out of reach.
// A second tab, CORE (R, or a click on its name), replaces the paper doll with the
// golem's energy store: a meter and one slot. E on a magical pack item puts it in
// the slot; the golem then absorbs it a unit at a time (sim/energy.ts), which
// raises how fast its energy fills. E on the slot takes what is still waiting
// back. The menu is a placeholder for more to come; the slot is all it has.
// Presentation only: dropping, placing and wearing go through sim commands.
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, describe, nav, closeButton } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { ITEMS, effectLines, isGlyph, type GearSlot, type ItemId } from "../content/items";
import { ENERGY } from "../content/energy";
import { GEAR_SLOT_DEFS, slotDef, type GearKind, type GearSlotDef } from "../content/gear";
import { FLAGS } from "../content/flags";
import { capacity } from "../sim/inventory";
import { relicCount } from "../sim/discovery";
import { lockedText, runeMarks, slotUsable, targetSlot, wornIn } from "../sim/gear";
import { dropFromSlot, wearFromSlot, takeOffGear, feedFromSlot, takeFeed } from "../sim/commands";
import { burnOf, energyDrain, energyNet, energyRate, feedOf, manaOf, manaShown } from "../sim/energy";
import { ENERGY_UI, drawBolt, rateAbs, rateText } from "../ui/energyIcon";
import { placeGlyph } from "../sim/ritual";
import { hasFlag } from "../world/world";
import { itemIcon } from "../art/items";
import { slotIcon } from "../art/slots";
import { propSprite } from "../art/props";
import { drawGolem, type GolemPose } from "../golemStyle";
import { label, labelS, labelW, shade } from "../ui/text";
import { makeCanvas, Pen, clamp } from "../util";

export type PackMode = "view" | "select";
/** The two menus: the paper doll with the pack, or the energy store (a placeholder with one slot) with the pack. */
export type PackTab = "gear" | "core";

/** Panel and the doll's origin. The 320x180 screen is laid out by hand: nothing here scrolls. */
const PX = 5, PY = 2, PW = 310, PH = 172;
const DX = PX + 8, DY = PY + 16;
/** Doll slot size (16px icon in a 2px frame). */
export const SS = 20;
/** Where each gear slot sits, relative to the doll's origin (DX, DY): helm over the head, back and core at the shoulders, arms at the hands, the runes in a row below. */
export const DOLL: Record<GearSlot, { x: number; y: number }> = {
  head: { x: 57, y: 0 },
  back: { x: 9, y: 28 }, core: { x: 105, y: 28 },
  armR: { x: 9, y: 58 }, armL: { x: 105, y: 58 },
  rune0: { x: 18, y: 94 }, rune1: { x: 44, y: 94 }, rune2: { x: 70, y: 94 }, rune3: { x: 96, y: 94 },
};
/** The CORE tab: the energy meter's frame, and where its one slot sits (relative to the doll origin). */
const METER = { x: 0, y: 0, w: 126, h: 39 };
const FEED = { x: 53, y: 49 };
/** The figure's niche and where its feet stand (relative to the doll origin). */
const NICHE = { x: 32, y: 16, w: 70, h: 64 };
const FEET = { x: 67, y: 76 };

/** Pack grid layout per capacity tier: stays readable at 8, 16 and 48 slots without scrolling. */
export function packLayout(cap: number) {
  const L = cap <= 8 ? { cols: 4, pitch: 28, cell: 24 } : cap <= 16 ? { cols: 4, pitch: 25, cell: 22 } : { cols: 8, pitch: 19, cell: 18 };
  const rows = Math.ceil(cap / L.cols);
  const gw = L.cols * L.pitch - (L.pitch - L.cell), gh = rows * L.pitch - (L.pitch - L.cell);
  /** The grid sits centred in the right-hand column (x 156..307). */
  const gx = 156 + Math.floor((151 - gw) / 2), gy = DY;
  return { ...L, rows, gw, gh, gx, gy };
}

type Rect = { x: number; y: number; w: number; h: number };
type Dir = "left" | "right" | "up" | "down";

/** The rect, in screen px, of a doll slot. */
export const dollRect = (s: GearSlot): Rect => ({ x: DX + DOLL[s].x, y: DY + DOLL[s].y, w: SS, h: SS });
/** The rect, in screen px, of the CORE tab's slot. */
export const feedRect = (): Rect => ({ x: DX + FEED.x, y: DY + FEED.y, w: SS, h: SS });

/**
 * The nearest candidate in a direction from a rect. Candidates inside a 50 degree
 * cone round the direction win (right from the right arm goes to the left arm,
 * not the rune slot just below it); if the cone is empty, anything that lies that
 * way will do. Within either set the score is the distance along the direction
 * plus twice the sideways drift, so what is lined up wins. Undefined if nothing
 * lies that way.
 */
export function neighbor<T extends { r: Rect }>(from: Rect, dir: Dir, cands: readonly T[]): T | undefined {
  const fx = from.x + from.w / 2, fy = from.y + from.h / 2;
  const scored = cands.flatMap((c) => {
    const dx = c.r.x + c.r.w / 2 - fx, dy = c.r.y + c.r.h / 2 - fy;
    const along = dir === "left" ? -dx : dir === "right" ? dx : dir === "up" ? -dy : dy;
    if (along <= 1) return [];
    const side = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
    return [{ c, score: along + 2 * side, cone: side <= along * 1.2 }];
  });
  const pool = scored.some((s) => s.cone) ? scored.filter((s) => s.cone) : scored;
  return pool.reduce<{ c: T; score: number } | undefined>((b, s) => (!b || s.score < b.score ? s : b), undefined)?.c;
}

/** Corner brackets round the selected cell: the cursor reads at a glance, even on a filled slot. */
export function slotTicks(ctx: CanvasRenderingContext2D, r: Rect, t: number) {
  ctx.fillStyle = selEdge(t);
  for (const [x, y, sx, sy] of [[r.x - 2, r.y - 2, 1, 1], [r.x + r.w + 1, r.y - 2, -1, 1], [r.x - 2, r.y + r.h + 1, 1, -1], [r.x + r.w + 1, r.y + r.h + 1, -1, -1]] as const) {
    ctx.fillRect(sx > 0 ? x : x - 2, y, 3, 1); ctx.fillRect(x, sy > 0 ? y : y - 2, 1, 3);
  }
}

/** One equipment slot: empty (faint silhouette of what it takes), filled (the item, a warm frame) or locked (greyed, hatched, a padlock). */
export function drawGearSlot(ctx: CanvasRenderingContext2D, r: Rect, t: number, s: { kind: GearKind; item: ItemId | null | undefined; usable: boolean; sel: boolean }) {
  const { kind, item, usable, sel } = s;
  if (!usable) {
    frame(ctx, r.x, r.y, r.w, r.h, "#0c0b0e", sel ? selEdge(t) : "#1c1a20", sel ? "#e8d8a8" : "#26232b");
    ctx.fillStyle = "#17151c";
    for (let j = 0; j < r.h - 4; j++) for (let i = 0; i < r.w - 4; i++) if ((i + j) % 5 === 0) ctx.fillRect(r.x + 2 + i, r.y + 2 + j, 1, 1);
    padlock(ctx, r.x + r.w / 2, r.y + r.h / 2, sel ? "#8a8392" : "#4a4552");
  } else if (item) {
    frame(ctx, r.x, r.y, r.w, r.h, sel ? "#2a2230" : "#1c1722", sel ? selEdge(t) : "#6a5634", sel ? "#e8d8a8" : "#a88a4c");
    ctx.drawImage(itemIcon(item).a, r.x + (r.w - 16) / 2, r.y + (r.h - 16) / 2);
  } else {
    frame(ctx, r.x, r.y, r.w, r.h, sel ? "#221d26" : "#100e12", sel ? selEdge(t) : "#2a2630", sel ? "#e8d8a8" : "#3a3540");
    ctx.globalAlpha *= sel ? 0.5 : 0.28;
    ctx.drawImage(slotIcon(kind).a, r.x + (r.w - 16) / 2, r.y + (r.h - 16) / 2);
    ctx.globalAlpha /= sel ? 0.5 : 0.28;
  }
}

function padlock(ctx: CanvasRenderingContext2D, cx: number, cy: number, col: string) {
  ctx.fillStyle = col;
  cx = Math.round(cx); cy = Math.round(cy);
  ctx.fillRect(cx - 2, cy - 4, 1, 3); ctx.fillRect(cx + 2, cy - 4, 1, 3); ctx.fillRect(cx - 1, cy - 5, 3, 1);
  ctx.fillRect(cx - 3, cy - 1, 7, 6);
  ctx.fillStyle = "#0c0b0e"; ctx.fillRect(cx, cy + 1, 1, 2);
}

export class PackUi {
  readonly screen: Screen;
  /** Selected pack slot (used while `slot` is null). */
  cursor = 0;
  /** Selected doll slot, or null when the cursor is in the pack. */
  slot: GearSlot | null = null;
  /** The open menu, and (CORE tab) whether the cursor is on its slot instead of a pack cell. */
  tab: PackTab = "gear";
  feed = false;
  mode: PackMode = "view";
  /** The ritual socket being filled (select mode). */
  socket = -1;
  private fig: ReturnType<typeof makeCanvas> | null = null;
  private readonly spots = new HotSpots();

  constructor(private g: UiHost) {
    this.screen = { id: "inv", opaque: false, t: 0, update: () => this.update(), render: () => this.render() };
  }

  /** New session: the cursor starts on the first slot. */
  reset() { this.cursor = 0; this.slot = null; this.feed = false; this.tab = "gear"; }

  get cap() { return capacity(this.g.world, this.g.pl); }

  open(mode: PackMode, socket = -1) {
    const g = this.g;
    g.screens.push(this.screen);
    this.spots.reset();
    this.mode = mode;
    this.socket = socket;
    if (mode === "select") this.tab = "gear";
    this.feed = this.feed && this.tab === "core";
    if (mode === "select") {
      const i = g.pl.inventory.findIndex((s) => s && isGlyph(s.item));
      this.cursor = Math.max(0, i);
      this.slot = null;
    }
    this.cursor = clamp(this.cursor, 0, this.cap - 1);
    g.sfx.tone(300, 0.08, "triangle", 0.05);
  }

  private cellRect(i: number): Rect {
    const L = packLayout(this.cap);
    return { x: L.gx + (i % L.cols) * L.pitch, y: L.gy + Math.floor(i / L.cols) * L.pitch, w: L.cell, h: L.cell };
  }

  private move(dir: Dir) {
    const cap = this.cap, L = packLayout(cap);
    if (this.feed) {
      if (dir === "right") {
        // Off the slot's right-hand side: into the pack, the cell level with it.
        const from = feedRect();
        const cells = Array.from({ length: cap }, (_, i) => ({ i, r: this.cellRect(i) })).filter((c) => c.i % L.cols === 0);
        const best = cells.reduce((b, c) => (Math.abs(c.r.y - from.y) < Math.abs(b.r.y - from.y) ? c : b), cells[0]);
        this.feed = false; this.cursor = best.i;
      }
      return;
    }
    if (this.slot) {
      const cands = GEAR_SLOT_DEFS.filter((d) => d.id !== this.slot).map((d) => ({ id: d.id, r: dollRect(d.id) }));
      const n = neighbor(dollRect(this.slot), dir, cands);
      if (n) { this.slot = n.id; return; }
      if (dir === "right") {
        // Off the doll's right-hand edge: into the pack, the cell level with the slot.
        const from = dollRect(this.slot);
        const cells = Array.from({ length: cap }, (_, i) => ({ i, r: this.cellRect(i) })).filter((c) => c.i % L.cols === 0);
        const best = cells.reduce((b, c) => (Math.abs(c.r.y - from.y) < Math.abs(b.r.y - from.y) ? c : b), cells[0]);
        this.slot = null; this.cursor = best.i;
      }
      return;
    }
    const c = clamp(this.cursor, 0, cap - 1), col = c % L.cols;
    if (dir === "left" && col === 0 && this.mode === "view" && this.tab === "core") { this.feed = true; return; }
    if (dir === "left" && col === 0 && this.mode === "view") {
      // Off the pack's first column: onto the doll, the slot level with this row.
      // The doll's right-hand edge is what faces the pack: core, left arm, the last rune slot.
      const all = GEAR_SLOT_DEFS.map((d) => ({ id: d.id, r: dollRect(d.id) }));
      const edge = Math.max(...all.map((c) => c.r.x + c.r.w));
      const n = neighbor(this.cellRect(c), "left", all.filter((c) => c.r.x + c.r.w >= edge - 12));
      if (n) this.slot = n.id;
      return;
    }
    if (dir === "left") this.cursor = (c + cap - 1) % cap;
    else if (dir === "right") this.cursor = (c + 1) % cap;
    else if (dir === "up") this.cursor = (c - L.cols + cap) % cap;
    else this.cursor = (c + L.cols) % cap;
  }

  private update() {
    const g = this.g;
    if (g.hit("escape", "i", "tab")) { g.screens.popToBase(); return; }
    if (this.spots.update(g)) return;
    if (this.mode === "view" && g.hit("r")) { this.setTab(this.tab === "gear" ? "core" : "gear"); return; }
    const before = `${this.slot}:${this.cursor}:${this.feed}`;
    if (nav(g, "arrowleft", "a")) this.move("left");
    if (nav(g, "arrowright", "d")) this.move("right");
    if (nav(g, "arrowup", "w")) this.move("up");
    if (nav(g, "arrowdown", "s")) this.move("down");
    if (`${this.slot}:${this.cursor}:${this.feed}` !== before) g.sfx.tone(500, 0.04, "square", 0.02);
    if (this.feed) { if (g.hit("e", "enter", " ")) this.useFeed(); return; }
    if (this.slot) { if (g.hit("e", "enter", " ")) this.useSlot(this.slot); return; }
    if (g.hit("q") && this.mode === "view") { this.drop(); return; }
    if (g.hit("e", "enter", " ")) this.use();
  }

  /** Q: drop one of the selected pack item. */
  private drop() {
    const g = this.g;
    if (!g.pl.inventory[this.cursor]) return;
    const r = dropFromSlot(g.world, g.pl, this.cursor, 1);
    if (r !== "ok") g.sfx.thud();
    g.drainEvents();
  }

  /** Switch menus. The cursor keeps its pack cell; a slot on the other menu is left behind. */
  private setTab(tab: PackTab) {
    if (tab === this.tab || this.mode !== "view") return;
    this.tab = tab; this.slot = null; this.feed = false;
    this.g.sfx.tone(560, 0.05, "square", 0.025);
  }

  /** E on a pack slot in the CORE tab: put it in the slot, if it holds any magic. */
  private feedIn() {
    const g = this.g;
    if (!g.pl.inventory[this.cursor]) return;
    if (feedFromSlot(g.world, g.pl, this.cursor) === "ok") { g.sfx.tone(380, 0.1, "triangle", 0.05); g.sfx.tone(570, 0.14, "triangle", 0.04); } else g.sfx.thud();
    g.drainEvents();
  }

  /** E on the CORE tab's slot: take back what is waiting in it. */
  private useFeed() {
    const g = this.g;
    if (takeFeed(g.world, g.pl) === "ok") g.sfx.tone(300, 0.08, "triangle", 0.04); else g.sfx.tone(180, 0.1, "square", 0.04);
    g.drainEvents();
  }

  /** E on a pack slot: read it, wear it, or (select mode) place it. */
  private use() {
    const g = this.g, slot = g.pl.inventory[this.cursor];
    if (!slot) return;
    if (this.tab === "core" && this.mode === "view") { this.feedIn(); return; }
    const id = slot.item;
    if (this.mode === "select") {
      if (isGlyph(id)) {
        g.screens.popToBase();
        placeGlyph(g.world, g.pl, g.area, this.socket, ITEMS[id].glyph!);
        g.drainEvents();
      } else g.sfx.thud();
    } else if (ITEMS[id].opens) g.read(id);
    else if (ITEMS[id].wear) {
      // Gear: onto the golem; the cursor follows it to the slot it went to.
      const to = targetSlot(g.world, g.pl, id);
      if (wearFromSlot(g.world, g.pl, this.cursor) === "ok") this.slot = to ?? null;
      else g.sfx.thud();
      g.drainEvents();
    } else g.sfx.tone(180, 0.1, "square", 0.04);
  }

  /** The mouse puts the cursor on a pack slot (`i`), a doll slot or the CORE tab's slot. */
  private point(i: number | GearSlot | "feed") {
    const before = `${this.slot}:${this.cursor}:${this.feed}`;
    this.feed = i === "feed";
    if (typeof i === "number") { this.slot = null; this.cursor = i; } else this.slot = i === "feed" ? null : i;
    if (`${this.slot}:${this.cursor}:${this.feed}` !== before) this.g.sfx.tone(500, 0.04, "square", 0.02);
  }

  /** E on a doll slot: take the worn item off (refused, with a message, if it wouldn't all fit); locked and empty slots only say so. */
  private useSlot(slot: GearSlot) {
    const g = this.g;
    if (!slotUsable(g.world, g.pl, slot)) { g.sfx.thud(); return; }
    const worn = wornIn(g.pl, slot);
    if (!worn) { g.sfx.tone(180, 0.1, "square", 0.04); return; }
    if (takeOffGear(g.world, g.pl, slot) === "ok") { this.slot = null; this.cursor = Math.max(0, g.pl.inventory.findIndex((s) => s?.item === worn)); }
    else g.sfx.thud();
    g.drainEvents();
  }

  // ---------------------------------------------------------------- drawing
  private render() {
    const g = this.g, ctx = g.ctx, pl = g.pl, inv = pl.inventory, cap = this.cap;
    const L = packLayout(cap);
    const select = this.mode === "select";
    this.spots.begin();
    shade(ctx, "rgba(0,0,0,0.55)");
    panel(ctx, PX, PY, PW, PH);
    // ---- headers: the two menus (while a ritual socket is being filled there is only the doll)
    const core = this.tab === "core" && !select;
    if (select) label(ctx, "Gear", DX, PY + 6, UI.title, "left", { bold: true });
    else {
      for (const [id, name, tx] of [["gear", "Gear", DX], ["core", "Core", DX + 58]] as const) {
        const on = this.tab === id, w = Math.ceil(labelW(name, { bold: true }));
        label(ctx, name, tx, PY + 6, on ? UI.title : UI.dim, "left", { bold: true });
        if (on) { ctx.fillStyle = id === "core" ? ENERGY_UI.fill : UI.gold; ctx.fillRect(tx, PY + 12, w, 1); }
        this.spots.add(`tab:${id}`, { x: tx - 2, y: PY + 2, w: w + 4, h: 12 }, { click: () => this.setTab(id) });
      }
    }
    const used = inv.slice(0, cap).filter(Boolean).length;
    label(ctx, "Pack", L.gx, PY + 6, UI.title, "left", { bold: true });
    label(ctx, `${used} of ${cap} slots`, Math.min(L.gx + L.gw, PX + PW - 17), PY + 6, used >= cap ? UI.amber : UI.mid, "right");
    if (select) {
      ctx.drawImage(propSprite("pedestal", 0, false)!.a, PX + PW - 34, PY + 2);
      label(ctx, "?", PX + PW - 36, PY + 4, "#a070ff");
    }
    // ---- the paper doll (dimmed while a ritual socket is being filled), or the CORE tab's energy store
    if (core) this.renderCore();
    else {
      ctx.globalAlpha = select ? 0.3 : 1;
      this.renderFigure();
      for (const d of GEAR_SLOT_DEFS) {
        this.renderSlot(d);
        if (select) continue;
        const use = () => { this.point(d.id); this.useSlot(d.id); };
        this.spots.add(`doll:${d.id}`, dollRect(d.id), { click: () => this.point(d.id), double: use, right: use });
      }
      ctx.globalAlpha = 1;
    }
    // ---- the pack grid
    for (let i = 0; i < cap; i++) {
      const r = this.cellRect(i);
      const sel = !this.slot && !this.feed && i === this.cursor;
      const slot = inv[i];
      frame(ctx, r.x, r.y, r.w, r.h, sel ? "#221d26" : slot ? "#17141b" : "#100e12", sel ? selEdge(g.t) : slot ? "#3a3540" : "#2a2630", sel ? "#e8d8a8" : "#4a4552");
      const use = () => { this.point(i); this.use(); };
      this.spots.add(`pack:${i}`, r, { click: () => this.point(i), double: use, right: use });
      if (!slot) continue;
      const ic = itemIcon(slot.item);
      const dim = (select && !isGlyph(slot.item)) || (core && !ITEMS[slot.item].mana);
      ctx.globalAlpha = dim ? (core ? 0.4 : 0.25) : 1;
      const o = Math.floor((L.cell - 16) / 2);
      ctx.drawImage(ic.a, r.x + o, r.y + o);
      ctx.globalAlpha = 1;
      if (slot.n > 1) labelS(ctx, String(slot.n), r.x + L.cell - 2, r.y + L.cell - 7, "#f0e8d0", "right", "#000");
      if (sel) this.ticks(r);
    }
    this.renderDescription();
    closeButton(ctx, this.spots, PX + PW - 13, PY + 4, () => g.screens.popToBase());
    this.spots.glow(ctx, g);
    g.renderNote(PY + PH + 1);
  }

  /**
   * The CORE tab (a placeholder menu): the golem's energy as a meter with the rate it is gaining at, and one slot. A
   * magical item put in the slot is absorbed a unit at a time; the bar under it is the unit being absorbed.
   */
  private renderCore() {
    const g = this.g, ctx = g.ctx, pl = g.pl;
    const mx = DX + METER.x, my = DY + METER.y, mana = manaOf(pl), shown = manaShown(pl);
    frame(ctx, mx, my, METER.w, METER.h, "#0e0c10", "#26222c", "#34303c");
    drawBolt(ctx, mx + 5, my + 4, mana > 0 ? ENERGY_UI.fill : "#3a3540");
    label(ctx, "Energy", mx + 14, my + 4, UI.title, "left", { bold: true });
    // the rate it is changing at, gained less lost: "+0.22/s", or "-0.30/s" while the core is mending faster than it gains
    const net = energyNet(pl);
    label(ctx, rateText(net), mx + 14 + labelW("Energy", { bold: true }) + 4, my + 4, Math.round(net * 100) < 0 ? "#e8947a" : ENERGY_UI.text, "left");
    label(ctx, `${shown} / ${ENERGY.max}`, mx + METER.w - 5, my + 4, mana > 0 ? ENERGY_UI.text : ENERGY_UI.dim, "right");
    const bw = METER.w - 10, fill = Math.round(bw * Math.min(1, mana / ENERGY.max));
    frame(ctx, mx + 4, my + 13, bw + 2, 7, ENERGY_UI.back, ENERGY_UI.edge, "#34303c");
    if (fill) {
      ctx.fillStyle = ENERGY_UI.fill; ctx.fillRect(mx + 5, my + 14, fill, 5);
      ctx.fillStyle = ENERGY_UI.hi; ctx.fillRect(mx + 5, my + 14, fill, 1);
      ctx.fillStyle = ENERGY_UI.lo; ctx.fillRect(mx + 5, my + 18, fill, 1);
    }
    label(ctx, `Gaining ${rateAbs(energyRate(pl))}`, mx + METER.w / 2, my + 23, burnOf(pl) ? ENERGY_UI.text : UI.mid, "center");
    // only while something is draining it (the core mending the golem)
    const drain = energyDrain(pl);
    if (drain > 0) label(ctx, `Losing ${rateAbs(drain)}`, mx + METER.w / 2, my + 31, "#e8947a", "center");
    // the slot
    const r = feedRect(), f = feedOf(pl), burn = burnOf(pl), sel = this.feed;
    if (f) {
      frame(ctx, r.x, r.y, r.w, r.h, sel ? "#2a2230" : "#1c1722", sel ? selEdge(g.t) : "#2a6a74", sel ? "#e8d8a8" : ENERGY_UI.fill);
      ctx.drawImage(itemIcon(f.item).a, r.x + (r.w - 16) / 2, r.y + (r.h - 16) / 2);
      if (f.n > 1) labelS(ctx, String(f.n), r.x + r.w - 2, r.y + r.h - 7, "#f0e8d0", "right", "#000");
    } else {
      frame(ctx, r.x, r.y, r.w, r.h, sel ? "#221d26" : "#100e12", sel ? selEdge(g.t) : "#2a2630", sel ? "#e8d8a8" : "#3a3540");
      drawBolt(ctx, r.x + 7, r.y + 6, sel ? "#6a6372" : "#3a3540");
    }
    if (sel) this.ticks(r);
    label(ctx, "Absorb", r.x + r.w / 2, r.y + r.h + 2, sel ? UI.title : UI.mid, "center", { case: "title" });
    // the unit being absorbed: how far through it the golem is
    const by = r.y + r.h + 12;
    if (burn) {
      const total = ITEMS[burn.item].mana?.secs ?? 1, k = Math.max(0, Math.min(1, 1 - burn.left / total));
      frame(ctx, mx + 23, by, 82, 5, ENERGY_UI.back, ENERGY_UI.edge, "#34303c");
      ctx.fillStyle = ENERGY_UI.fill; ctx.fillRect(mx + 24, by + 1, Math.round(80 * k), 3);
      label(ctx, `Absorbing ${ITEMS[burn.item].name.toLowerCase()}`, mx + METER.w / 2, by + 8, ENERGY_UI.text, "center");
    } else label(ctx, f ? "Waiting for the core" : "Nothing absorbing", mx + METER.w / 2, by + 3, UI.dim, "center");
    // the rest of the menu is still to come
    label(ctx, "More to come", mx + METER.w / 2, DY + 100, "#3a3540", "center");
    this.spots.add("feed", r, { click: () => this.point("feed"), double: () => { this.point("feed"); this.useFeed(); }, right: () => { this.point("feed"); this.useFeed(); } });
  }

  /** The figure in its niche, wearing what the golem wears. */
  private renderFigure() {
    const g = this.g, ctx = g.ctx, pl = g.pl;
    const hasArm = hasFlag(g.world, FLAGS.golemArm);
    frame(ctx, DX + NICHE.x, DY + NICHE.y, NICHE.w, NICHE.h, "#0e0c10", "#26222c", "#34303c");
    // faint links from the slots flanking the figure to its niche
    ctx.fillStyle = "#26222c";
    for (const s of ["back", "core", "armR", "armL"] as GearSlot[]) {
      const r = dollRect(s), left = DOLL[s].x < NICHE.x;
      ctx.fillRect(left ? r.x + r.w : DX + NICHE.x + NICHE.w, r.y + SS / 2, left ? DX + NICHE.x - (r.x + r.w) : r.x - (DX + NICHE.x + NICHE.w), 1);
    }
    this.fig ??= makeCanvas(40, 40);
    this.fig.ctx.clearRect(0, 0, 40, 40);
    const pose: GolemPose = {
      facing: "down", phase: 0, moving: false, hasArm, dormant: 0, eye: 1, core: 0.8 + 0.2 * Math.sin(g.t * 3), raise: 0, reach: 0, t: g.t,
      eyeFixed: hasFlag(g.world, FLAGS.golemEye), back: pl.gear.back, runes: runeMarks(g.world, pl),
    };
    drawGolem(new Pen(this.fig.ctx, false), 20, 34, pose);
    const fx = DX + FEET.x - 40, fy = DY + FEET.y - 68;
    ctx.drawImage(this.fig.c, fx, fy, 80, 80);
    // the broken stub blinks until the iron arm is on (screen-right: the golem's left arm)
    if (!hasArm && Math.sin(g.t * 4) > -0.2) {
      ctx.fillStyle = "#8a4040";
      const ax = fx + (20 + 6) * 2, ay = fy + (34 - 13) * 2;
      for (let i = 0; i < 20; i += 2) { ctx.fillRect(ax + i % 8, ay, 1, 1); ctx.fillRect(ax, ay + i, 1, 1); ctx.fillRect(ax + 8, ay + i, 1, 1); ctx.fillRect(ax + (i % 8), ay + 20, 1, 1); }
    }
    // relics found (the three old treasures), beside the header
    const rel = relicCount(g.world, pl);
    const rx = DX + Math.ceil(labelW("Gear", { bold: true })) + 6;
    for (let i = 0; i < 3; i++) { ctx.fillStyle = i < rel ? "#c9a040" : "#2a2630"; ctx.fillRect(rx + i * 6, PY + 7, 4, 4); }
    label(ctx, "RUNES", DX + FEET.x, DY + 86, UI.dim, "center");
  }

  /** Corner brackets round the selected cell. */
  private ticks(r: Rect) { slotTicks(this.g.ctx, r, this.g.t); }

  /** One doll slot, with its name under it (the rune row is numbered instead). */
  private renderSlot(d: GearSlotDef) {
    const g = this.g, ctx = g.ctx, r = dollRect(d.id);
    const usable = slotUsable(g.world, g.pl, d.id), item = wornIn(g.pl, d.id);
    const sel = this.slot === d.id && this.mode === "view";
    drawGearSlot(ctx, r, g.t, { kind: d.kind, item, usable, sel });
    if (d.kind === "rune" && usable && !item) label(ctx, d.name.slice(-1), r.x + 3, r.y + 3, UI.dim);
    if (d.kind !== "rune") label(ctx, d.name, r.x + r.w / 2, r.y + r.h + 2, sel ? UI.title : usable ? UI.mid : UI.lock, "center", { case: "title" });
    if (sel) this.ticks(r);
  }

  /** The panel under both: what the cursor is on, what it does, and the keys. */
  private renderDescription() {
    const g = this.g, ctx = g.ctx, pl = g.pl, w = g.world;
    const bx = DX, by = PY + PH - 38, bw = PW - 16, bh = 34;
    frame(ctx, bx, by, bw, bh, "#0e0c10", "#2a2630", "#3a3540");
    let icon: HTMLCanvasElement | null = null, ghost = false;
    let name = "", sub = "", subCol: string = UI.dim;
    // `lines` is running text (hand-wrapped for the capitals: it is flowed again), `facts` are lines of their own
    let lines: string[] = [], facts: string[] = [], keys: string[] = [];
    let acts: ((() => void) | undefined)[] = [];
    let linesCol: string = "#b8ac90";
    const other = this.tab === "gear" ? "R CORE" : "R GEAR", swap = () => this.setTab(this.tab === "gear" ? "core" : "gear");
    if (this.feed) {
      const f = feedOf(pl);
      icon = f ? itemIcon(f.item).a : null; ghost = !f;
      name = f ? ITEMS[f.item].name + (f.n > 1 ? ` X${f.n}` : "") : "ABSORB SLOT";
      if (f) {
        sub = "WAITING"; subCol = ENERGY_UI.text; lines = ["THE GOLEM ABSORBS IT A UNIT AT A TIME."]; facts = effectLines(f.item);
        keys = ["E TAKE BACK", other]; acts = [() => this.useFeed(), swap];
      } else {
        sub = "EMPTY"; lines = ["PUT SOMETHING MAGICAL IN IT. THE", "GOLEM ABSORBS IT FOR ENERGY."]; keys = [other]; acts = [swap];
      }
    } else if (this.slot) {
      const d = slotDef(this.slot), usable = slotUsable(w, pl, d.id), item = wornIn(pl, d.id);
      if (!usable) {
        name = d.name; sub = "LOCKED"; subCol = UI.bad; lines = lockedText(w, pl, d); linesCol = UI.mid; ghost = true;
        icon = slotIcon(d.kind).a;
      } else if (item) {
        const def = ITEMS[item];
        icon = itemIcon(item).a; name = def.name; sub = `WORN: ${d.name}`; subCol = UI.gold;
        lines = def.desc ?? []; facts = effectLines(item); keys = ["E TAKE OFF", other];
        const slot = this.slot;
        acts = [() => this.useSlot(slot), swap];
      } else {
        icon = slotIcon(d.kind).a; ghost = true;
        name = d.name; sub = "EMPTY"; lines = d.hint ?? []; keys = this.mode === "view" ? ["WEAR FROM THE PACK", other] : [];
        if (this.mode === "view") acts = [undefined, swap];
      }
    } else {
      const s = pl.inventory[this.cursor];
      if (s) {
        const def = ITEMS[s.item];
        icon = itemIcon(s.item).a; name = def.name + (s.n > 1 ? ` X${s.n}` : "");
        sub = def.tags.join(", ");
        lines = def.desc ?? []; facts = effectLines(s.item);
        if (this.mode === "select") { keys = isGlyph(s.item) ? ["E PLACE"] : []; acts = [() => this.use()]; }
        else if (this.tab === "core") {
          if (def.mana) { keys.push("E ABSORB"); acts.push(() => this.use()); }
          keys.push("Q DROP"); acts.push(() => this.drop());
          keys.push(other); acts.push(swap);
        } else {
          if (def.opens) keys.push("E READ");
          else if (def.wear) keys.push(targetSlot(w, pl, s.item) ? `E WEAR (${slotDef(targetSlot(w, pl, s.item)!).name})` : "NO FREE SLOT YET");
          if (keys.length) acts.push(() => this.use());
          keys.push("Q DROP");
          acts.push(() => this.drop());
          keys.push(other); acts.push(swap);
        }
      } else {
        name = "EMPTY"; sub = `SLOT ${this.cursor + 1}`; ghost = false; lines = [];
        if (this.mode === "view") { keys = [other]; acts = [swap]; }
      }
    }
    // icon box
    frame(ctx, bx + 4, by + 5, 22, 22, "#100e12", "#2a2630", "#3a3540");
    if (icon) { ctx.globalAlpha = ghost ? 0.35 : 1; ctx.drawImage(icon, bx + 7, by + 8); ctx.globalAlpha = 1; }
    describe(ctx, bx + 31, by, bx + bw - 5, { name, sub, subCol, lines, linesCol, facts, keys, acts, spots: this.spots });
  }
}
