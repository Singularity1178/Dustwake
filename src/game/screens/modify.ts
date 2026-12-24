// MODIFY: change what a managed body has equipped. It is a view of the
// management screen (manage.ts owns the panel, the screen stack and the core
// swap), drawn over its whole panel.
//
//   left   your pack, laid out as on the transfer screen
//   right  a picture of the body with its equipment slots round it, as icons:
//          the power core, then whatever its definition lets it wear
//   below  what the cursor is on (its name lives here) and the keys
//
// Its own pack is not shown here: moving items in and out of it is TRANSFER's
// business (screens/transfer.ts).
//
//   W A S D   move the cursor: round your pack, spatially round the slots, and
//             across between them
//   E / Enter on a pack item, equip it (the cursor follows it to its slot); on a
//             filled slot, take it off (the cursor follows it into your pack)
//   C         slot the core in / take it out
//   Esc       back to the buttons     I / Tab   close (manage.ts)
//
// Mouse: click puts the cursor on a slot; double-click or right-click does what
// E does there. The key hints are buttons.
//
// Presentation only. Gear moves through sim/commands.ts (equipActor /
// unequipActor); a core goes through the host's setCore (orderCoreSwap), which
// the golem walks through as a reach before this view comes back.
import { type UiHost, UI, frame, selEdge, describe, nav } from "../ui/kit";
import type { HotSpots } from "../ui/spots";
import { actorDef } from "../content/actors";
import { coreLook } from "../content/power";
import { slotDef, slotsOfKind } from "../content/gear";
import { ITEMS, effectLines, type GearSlot, type ItemId } from "../content/items";
import type { Actor, Slot } from "../world/world";
import { capacity } from "../sim/inventory";
import { actorLabel, powered } from "../sim/actorStats";
import { equipChoices, equipSlots, type EquipSlot, type EquipSlotId } from "../sim/equipment";
import { targetSlot } from "../sim/gear";
import { CORE_TEXT, coreCheck } from "../sim/power";
import { equipActor, unequipActor, TRANSFER_TEXT } from "../sim/commands";
import { itemIcon } from "../art/items";
import { slotIcon } from "../art/slots";
import { BODY_ART, workerPose, workerState } from "../workerArt";
import { DOLL, SS, drawGearSlot, neighbor, slotTicks } from "./pack";
import { gridLayout } from "./transfer";
import { label, labelS, clipLabel } from "../ui/text";
import { makeCanvas, Pen, clamp } from "../util";

type Rect = { x: number; y: number; w: number; h: number };
type Dir = "left" | "right" | "up" | "down";

const PX = 5, PY = 2, PW = 310, PH = 172; // manage.ts's panel
/** Your pack's pane and the body's, side by side as on the transfer screen. */
const PACK_X = 9, BODY_X = 161, PANE_W = 150;
/** The doll's origin (centred in the right pane), niche and (relative to it) the power core's socket: laid out as on the golem's gear screen. */
const NICHE = { x: 32, y: 16, w: 70, h: 64 };
const DX = BODY_X + PANE_W / 2 - (NICHE.x + NICHE.w / 2), DY = PY + 16;
const CORE_AT = { x: 9, y: 0 };
/** The middle of the rune row, relative to the doll origin. */
const RUNE_MID = 67, RUNE_PITCH = 26;

/** What the management screen lends this view. */
export interface ModifyHost {
  target: () => Actor | undefined;
  back: () => void;
  setCore: (item: ItemId | null) => void;
  swapCore: () => void;
}

export class ModifyView {
  /** The equipment slot under the cursor, or null when the cursor is in the pack. */
  slot: EquipSlotId | null = null;
  /** Selected slot of your pack (used while `slot` is null). */
  cursor = 0;
  private fresh = true;
  private fig: ReturnType<typeof makeCanvas> | null = null;

  constructor(private g: UiHost, private spots: HotSpots, private host: ModifyHost) {}

  /** Entered anew: the cursor on the first equipment slot. */
  reset() { this.slot = null; this.cursor = 0; this.fresh = true; }

  /** The body's equipment slots, in order. */
  get slots(): EquipSlot[] { const a = this.host.target(); return a ? equipSlots(this.g.world, a) : []; }

  /** Your pack: the only one this view shows. */
  private pack(): { inv: readonly Slot[]; cap: number } {
    return { inv: this.g.pl.inventory, cap: capacity(this.g.world, this.g.pl) };
  }

  /** Keep the cursor on something that exists; a fresh view starts on the first slot. */
  private settle() {
    const slots = this.slots;
    if (this.fresh) { this.slot = slots[0]?.id ?? null; this.fresh = false; }
    if (this.slot && !slots.some((s) => s.id === this.slot)) this.slot = slots[0]?.id ?? null;
    this.cursor = clamp(this.cursor, 0, Math.max(0, this.pack().cap - 1));
  }

  /** Where a slot sits on screen: the golem's doll positions, the rune row centred on however many this body has. */
  rect(id: EquipSlotId): Rect {
    let at: { x: number; y: number };
    if (id === "power") at = CORE_AT;
    else if (slotDef(id).kind === "rune") {
      const a = this.host.target(), runes = slotsOfKind("rune").filter((s) => !a || actorDef(a).gearSlots.includes(s));
      at = { x: Math.round(RUNE_MID - SS / 2 + (runes.indexOf(id) - (runes.length - 1) / 2) * RUNE_PITCH), y: DOLL[id].y };
    } else at = DOLL[id];
    return { x: DX + at.x, y: DY + at.y, w: SS, h: SS };
  }

  private cellRect(i: number): Rect {
    const L = gridLayout(this.pack().cap, "pack");
    return { x: L.gx + (i % L.cols) * L.pitch, y: L.gy + Math.floor(i / L.cols) * L.pitch, w: L.cell, h: L.cell };
  }

  move(dir: Dir) {
    this.settle();
    const cap = this.pack().cap, L = gridLayout(cap, "pack"), all = this.slots.map((s) => ({ id: s.id, r: this.rect(s.id) }));
    if (this.slot) {
      const from = this.rect(this.slot);
      const n = neighbor(from, dir, all.filter((c) => c.id !== this.slot));
      if (n) { this.slot = n.id; return; }
      if (dir === "left" && cap) {
        // off the slots into the pack: the end of the row level with the slot
        const ends = Array.from({ length: cap }, (_, i) => ({ i, r: this.cellRect(i) })).filter((c) => c.i % L.cols === L.cols - 1 || c.i === cap - 1);
        const best = ends.reduce((b, c) => (Math.abs(c.r.y - from.y) < Math.abs(b.r.y - from.y) ? c : b), ends[0]);
        this.slot = null; this.cursor = best.i;
      }
      return;
    }
    if (!cap) return;
    const c = clamp(this.cursor, 0, cap - 1);
    if (dir === "right" && (c % L.cols === L.cols - 1 || c === cap - 1)) {
      const edge = Math.min(...all.map((s) => s.r.x));
      const n = neighbor(this.cellRect(c), "right", all.filter((s) => s.r.x <= edge + 12));
      if (n) this.slot = n.id;
      return;
    }
    if (dir === "left") this.cursor = (c + cap - 1) % cap;
    else if (dir === "right") this.cursor = (c + 1) % cap;
    else if (dir === "up") this.cursor = (c - L.cols + cap) % cap;
    else this.cursor = (c + L.cols) % cap;
  }

  /** The mouse puts the cursor on a pack slot (`i`) or an equipment slot. */
  private point(i: number | EquipSlotId) {
    const before = `${this.slot}:${this.cursor}`;
    if (typeof i === "number") { this.slot = null; this.cursor = i; } else this.slot = i;
    if (`${this.slot}:${this.cursor}` !== before) this.g.sfx.tone(500, 0.04, "square", 0.02);
  }

  update() {
    const g = this.g;
    this.settle();
    const before = `${this.slot}:${this.cursor}`;
    if (nav(g, "arrowleft", "a")) this.move("left");
    if (nav(g, "arrowright", "d")) this.move("right");
    if (nav(g, "arrowup", "w")) this.move("up");
    if (nav(g, "arrowdown", "s")) this.move("down");
    if (`${this.slot}:${this.cursor}` !== before) g.sfx.tone(500, 0.04, "square", 0.02);
    if (g.hit("e", "enter", " ")) this.use();
  }

  /** E where the cursor is. */
  use() {
    this.settle();
    if (this.slot) this.useSlot(this.slot); else this.useItem();
  }

  /** The equipment slot the item would go in on this body, if any. */
  private fitFor(item: ItemId): EquipSlotId | undefined {
    const a = this.host.target();
    if (!a) return undefined;
    if (actorDef(a).power && coreCheck(a, item).accepts) return "power";
    return ITEMS[item].wear ? targetSlot(this.g.world, a, item) : undefined;
  }

  /** Why E on the pack item would do nothing, or null if it would equip it. */
  private itemRefusal(item: ItemId): string | null {
    const a = this.host.target(), to = this.fitFor(item);
    if (!a || !to) return TRANSFER_TEXT.noWear;
    if (to === "power" && a.powerCore === item) return "IT HAS ONE IN ALREADY";
    return null;
  }

  private useItem() {
    const g = this.g, a = this.host.target(), s = this.pack().inv[this.cursor];
    if (!a || !s) return;
    const why = this.itemRefusal(s.item);
    if (why) { g.say(why); g.sfx.thud(); return; }
    const to = this.fitFor(s.item)!;
    if (to === "power") { this.slot = "power"; this.host.setCore(s.item); return; }
    const ok = equipActor(g.world, g.pl, a.id, this.cursor).ok;
    if (ok) { this.slot = to; g.sfx.tone(520, 0.05, "triangle", 0.04); } else g.sfx.thud();
    g.drainEvents();
  }

  private useSlot(id: EquipSlotId) {
    const g = this.g, a = this.host.target(), slot = this.slots.find((s) => s.id === id);
    if (!a || !slot) return;
    if (slot.locked) { g.say(slot.locked[0].replace(/\.$/, "")); g.sfx.thud(); return; }
    if (!slot.item) {
      if (!equipChoices(g.world, g.pl, a, id).length) g.say(id === "power" ? CORE_TEXT.noCore : "NOTHING YOU CARRY FITS HERE");
      g.sfx.tone(180, 0.1, "square", 0.04);
      return;
    }
    if (id === "power") { this.host.setCore(null); return; }
    // what comes off comes to you: put the cursor on it in your pack
    const worn = slot.item;
    if (unequipActor(g.world, g.pl, a.id, id).ok) {
      this.slot = null; this.cursor = Math.max(0, g.pl.inventory.findIndex((x) => x?.item === worn));
      g.sfx.tone(520, 0.05, "triangle", 0.04);
    } else g.sfx.thud();
    g.drainEvents();
  }

  // ---------------------------------------------------------------- drawing
  render(a: Actor) {
    const g = this.g, ctx = g.ctx;
    this.settle();
    const { inv, cap } = this.pack(), used = inv.slice(0, cap).filter(Boolean).length;
    label(ctx, "PACK", PACK_X + 2, PY + 6, this.slot ? UI.mid : UI.title, "left", { case: "raw", bold: !this.slot });
    label(ctx, `${used}/${cap}`, PACK_X + PANE_W - 2, PY + 6, used >= cap ? UI.amber : UI.dim, "right");
    label(ctx, clipLabel(actorLabel(a), PANE_W - 20, { case: "title", bold: !!this.slot }), BODY_X + 2, PY + 6, this.slot ? UI.title : UI.mid, "left", { case: "raw", bold: !!this.slot });
    this.renderFigure(a);
    for (const s of this.slots) {
      const r = this.rect(s.id), sel = this.slot === s.id;
      drawGearSlot(ctx, r, g.t, { kind: s.kind, item: s.item, usable: !s.locked, sel });
      if (sel) slotTicks(ctx, r, g.t);
      const use = () => { this.point(s.id); this.useSlot(s.id); };
      this.spots.add(`doll:${s.id}`, r, { click: () => this.point(s.id), double: use, right: use });
    }
    for (let i = 0; i < cap; i++) {
      const r = this.cellRect(i), s = inv[i] ?? null, sel = !this.slot && i === this.cursor;
      frame(ctx, r.x, r.y, r.w, r.h, sel ? "#221d26" : s ? "#17141b" : "#100e12", sel ? selEdge(g.t) : s ? "#3a3540" : "#2a2630", sel ? "#e8d8a8" : "#4a4552");
      const use = () => { this.point(i); this.useItem(); };
      this.spots.add(`pack:${i}`, r, { click: () => this.point(i), double: use, right: use });
      if (s) {
        // what this body can't equip is faded back
        ctx.globalAlpha = this.fitFor(s.item) ? 1 : 0.35;
        const o = Math.floor((r.w - 16) / 2);
        ctx.drawImage(itemIcon(s.item).a, r.x + o, r.y + o);
        ctx.globalAlpha = 1;
        if (s.n > 1) labelS(ctx, String(s.n), r.x + r.w - 2, r.y + r.h - 7, "#f0e8d0", "right", "#000");
      }
      if (sel) slotTicks(ctx, r, g.t);
    }
    this.renderDescription(a);
  }

  /** The body in its niche, with faint links to the slots beside it. */
  private renderFigure(a: Actor) {
    const g = this.g, ctx = g.ctx;
    frame(ctx, DX + NICHE.x, DY + NICHE.y, NICHE.w, NICHE.h, "#0e0c10", "#26222c", "#34303c");
    ctx.fillStyle = "#26222c";
    for (const s of this.slots) {
      if (s.id === "power" || !(["back", "core", "armR", "armL"] as GearSlot[]).includes(s.id)) continue;
      const r = this.rect(s.id), left = r.x < DX + NICHE.x;
      ctx.fillRect(left ? r.x + r.w : DX + NICHE.x + NICHE.w, r.y + SS / 2, left ? DX + NICHE.x - (r.x + r.w) : r.x - (DX + NICHE.x + NICHE.w), 1);
    }
    const art = BODY_ART[actorDef(a).art.key];
    if (!art) return;
    this.fig ??= makeCanvas(21, 22);
    this.fig.ctx.clearRect(0, 0, 21, 22);
    const on = powered(a), busy = on && (!!a.task || a.job?.status === "running");
    art(new Pen(this.fig.ctx, false), 10, 20, workerPose(workerState(on, busy), { facing: "down", phase: 0, moving: false, t: g.t, hasCore: !!a.powerCore, gem: coreLook(a.powerCore), colors: actorDef(a).art.colors }));
    ctx.drawImage(this.fig.c, DX + NICHE.x + (NICHE.w - 42) / 2, DY + NICHE.y + (NICHE.h - 44) / 2, 42, 44);
  }

  private renderDescription(a: Actor) {
    const g = this.g, ctx = g.ctx;
    const bx = PX + 4, by = PY + PH - 38, bw = PW - 8, bh = 34;
    frame(ctx, bx, by, bw, bh, "#0e0c10", "#2a2630", "#3a3540");
    let icon: HTMLCanvasElement | null = null, ghost = false;
    let name = "", sub = "", subCol: string = UI.dim, linesCol: string = "#b8ac90";
    let lines: readonly string[] = [], facts: string[] = [];
    let main: string | null = null;
    if (this.slot) {
      const s = this.slots.find((x) => x.id === this.slot)!;
      const what = s.id === "power" ? "CORE" : s.name;
      if (s.locked) {
        name = what; sub = "LOCKED"; subCol = UI.bad; lines = s.locked; linesCol = UI.mid; icon = slotIcon(s.kind).a; ghost = true;
      } else if (s.item) {
        icon = itemIcon(s.item).a; name = ITEMS[s.item].name; sub = `IN: ${what}`; subCol = UI.gold;
        lines = ITEMS[s.item].desc ?? []; facts = effectLines(s.item);
        main = s.id === "power" ? "E TAKE OUT" : "E TAKE OFF";
      } else {
        icon = slotIcon(s.kind).a; ghost = true; name = what; sub = "EMPTY";
        lines = equipChoices(g.world, g.pl, a, s.id).length ? ["EQUIP IT FROM YOUR PACK."]
          : s.id === "power" ? [`${CORE_TEXT.noCore}.`] : ["NOTHING YOU CARRY FITS HERE."];
      }
    } else {
      const s = this.pack().inv[this.cursor];
      if (s) {
        icon = itemIcon(s.item).a; name = ITEMS[s.item].name + (s.n > 1 ? ` X${s.n}` : ""); sub = ITEMS[s.item].tags.join(", ");
        lines = ITEMS[s.item].desc ?? []; facts = effectLines(s.item);
        const why = this.fitFor(s.item) ? this.itemRefusal(s.item) : null;
        if (why) { lines = [`${why}.`]; linesCol = UI.mid; facts = []; }
        else if (this.fitFor(s.item)) main = "E EQUIP";
      } else { name = "EMPTY"; sub = `PACK SLOT ${this.cursor + 1}`; }
    }
    frame(ctx, bx + 4, by + 5, 22, 22, "#100e12", "#2a2630", "#3a3540");
    if (icon) { ctx.globalAlpha = ghost ? 0.35 : 1; ctx.drawImage(icon, bx + 7, by + 8); ctx.globalAlpha = 1; }
    const keys = [...(main ? [main] : []), "ESC BACK"];
    const acts = [...(main ? [() => this.use()] : []), () => this.host.back()];
    describe(ctx, bx + 31, by, bx + bw - 5, { name, sub, subCol, lines, linesCol, facts, keys, acts, spots: this.spots });
  }
}
