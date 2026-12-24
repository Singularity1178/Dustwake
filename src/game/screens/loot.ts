// Going through a dead body (E on it: content/interactions.ts, sim/corpses.ts). It is laid out as the golem's own menu is
// (screens/pack.ts): the body in its niche with the slots of its kind around it, what it carried at the right, and what
// the cursor is on described below. Which slots there are, and what an empty one says, is its body plan
// (content/corpses.ts); the figure is the body as it lies in the world (corpseArt.ts), so it is seen undressing.
//
// Things only come off a body: there is no putting anything on it.
//
//   W A S D / arrows   move the cursor, over the slots and the pockets alike
//   E / Enter / Space  take what is under it (the whole stack)
//   G                  take the money (or click the purse, by the head)
//   R                  take everything there is room for
//   Esc / I / Tab      leave it
//
// Mouse: click puts the cursor on a slot, double-click or right-click takes. Presentation only: every change is
// sim/corpses.ts.
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, describe, nav, hintButtons, closeButton, type HintButton } from "../ui/kit";
import { HotSpots, type SpotRect } from "../ui/spots";
import { label, labelS, clipLabel, labelW, shade } from "../ui/text";
import { PURSE_H, PURSE_W, drawPurse } from "../ui/coins";
import { ITEMS, effectLines } from "../content/items";
import { BODY_PLANS, emptyText, type BodySlot } from "../content/corpses";
import { slotDef } from "../content/gear";
import { corpseById, lootRefusal, onBody, takeAll, takeCoins, takeFromBody, type Corpse, type LootOutcome } from "../sim/corpses";
import { coinsOf } from "../sim/money";
import { capacity } from "../sim/inventory";
import { itemIcon } from "../art/items";
import { slotIcon } from "../art/slots";
import { corpseSprite } from "../corpseArt";
import { DOLL, SS, drawGearSlot, neighbor, packLayout, slotTicks } from "./pack";

const PX = 5, PY = 2, PW = 310, PH = 172;
const DX = PX + 8, DY = PY + 16;
/** The niche is wider than the golem's: a body is longer than it is high. The slots beside it stand further out. */
const NICHE = { x: 25, y: 22, w: 84, h: 56 }, SPREAD = 8;
/** The sprite px shown in the niche (drawn at twice the size): round the body, and the spear past its head. */
const VIEW = { w: 40, h: 26 };

/** The rect, in screen px, of a slot of a body: where the golem's menu has the like. */
export function bodySlotRect(s: BodySlot): SpotRect {
  const d = DOLL[s === "power" ? "core" : s === "rune0" ? "legs" : s];
  return { x: DX + d.x + (d.x < 40 ? -SPREAD : d.x > 90 ? SPREAD : 0), y: DY + d.y, w: SS, h: SS };
}
const slotName = (s: BodySlot) => (s === "power" ? "CORE" : s === "rune0" ? "RUNE" : slotDef(s).name);
const slotKind = (s: BodySlot) => (s === "power" ? "core" as const : slotDef(s).kind);

/** What the cursor is on: a slot of the body, or one of its pockets by number. */
export type LootCursor = BodySlot | number;

export class LootUi {
  readonly screen: Screen;
  corpseId: string | null = null;
  at: LootCursor = 0;
  private readonly spots = new HotSpots();

  constructor(private g: UiHost) {
    this.screen = { id: "loot", opaque: false, t: 0, update: () => this.update(), render: () => this.render() };
  }

  get corpse(): Corpse | undefined { return this.corpseId ? corpseById(this.g.world, this.corpseId) : undefined; }

  /** New session: nothing remembered. */
  reset() { this.corpseId = null; this.at = 0; }

  open(id: string) {
    const c = corpseById(this.g.world, id);
    if (!c) return;
    this.corpseId = id;
    // the cursor starts on the first thing there is to take
    const slots = BODY_PLANS[c.plan].slots, pocket = c.inventory.findIndex(Boolean);
    this.at = slots.find((s) => onBody(c, s)) ?? (pocket >= 0 ? pocket : slots[0]);
    this.spots.reset();
    this.g.screens.push(this.screen);
    this.g.sfx.open();
  }

  private pocketRect(i: number, n: number): SpotRect {
    const L = packLayout(n);
    return { x: L.gx + (i % L.cols) * L.pitch, y: L.gy + Math.floor(i / L.cols) * L.pitch, w: L.cell, h: L.cell };
  }
  private rectOf(c: Corpse, at: LootCursor) { return typeof at === "number" ? this.pocketRect(at, c.inventory.length) : bodySlotRect(at); }

  move(dir: "left" | "right" | "up" | "down") {
    const c = this.corpse;
    if (!c) return;
    const all: LootCursor[] = [...BODY_PLANS[c.plan].slots, ...c.inventory.keys()];
    const n = neighbor(this.rectOf(c, this.at), dir, all.filter((id) => id !== this.at).map((id) => ({ id, r: this.rectOf(c, id) })));
    if (n) this.at = n.id;
  }

  private done(r: LootOutcome) {
    const g = this.g;
    if (r.ok) g.sfx.tone(520, 0.05, "triangle", 0.04); else g.sfx.thud();
    g.drainEvents();
  }
  take() { if (this.corpseId) this.done(takeFromBody(this.g.world, this.g.pl, this.corpseId, this.at)); }
  coins() { if (this.corpseId) this.done(takeCoins(this.g.world, this.g.pl, this.corpseId)); }
  all() { if (this.corpseId) this.done(takeAll(this.g.world, this.g.pl, this.corpseId)); }

  private point(at: LootCursor) {
    if (at !== this.at) this.g.sfx.tone(500, 0.04, "square", 0.02);
    this.at = at;
  }

  private update() {
    const g = this.g, c = this.corpse;
    if (g.hit("escape", "i", "tab")) { g.screens.popToBase(); return; }
    const gone = lootRefusal(g.pl, c);
    if (gone) { g.say(gone); g.screens.popToBase(); return; }
    if (this.spots.update(g)) return;
    const before = this.at;
    if (nav(g, "arrowleft", "a")) this.move("left");
    if (nav(g, "arrowright", "d")) this.move("right");
    if (nav(g, "arrowup", "w")) this.move("up");
    if (nav(g, "arrowdown", "s")) this.move("down");
    if (this.at !== before) g.sfx.tone(500, 0.04, "square", 0.02);
    if (g.hit("e", "enter", " ")) this.take();
    else if (g.hit("g")) this.coins();
    else if (g.hit("r")) this.all();
  }

  // ---------------------------------------------------------------- drawing
  private render() {
    const g = this.g, ctx = g.ctx, c = this.corpse;
    this.spots.begin();
    shade(ctx, "rgba(0,0,0,0.55)");
    panel(ctx, PX, PY, PW, PH);
    if (!c) return;
    const close = () => g.screens.popToBase(), L = packLayout(c.inventory.length);
    // ---- whose body it is, and how much room the golem has
    const name = clipLabel(c.name, 120, { case: "title", bold: true });
    label(ctx, name, DX, PY + 6, UI.title, "left", { case: "raw", bold: true });
    if (c.title && c.title !== c.name) label(ctx, c.title, DX + labelW(name, { case: "raw", bold: true }) + 6, PY + 6, UI.dim, "left", { case: "title" });
    const cap = capacity(g.world, g.pl), used = g.pl.inventory.slice(0, cap).filter(Boolean).length;
    label(ctx, `Your pack ${used}/${cap}`, PX + PW - 17, PY + 6, used >= cap ? UI.amber : UI.mid, "right");
    // ---- the body, and what is on it
    this.figure(c);
    for (const s of BODY_PLANS[c.plan].slots) {
      const r = bodySlotRect(s), sel = this.at === s, use = () => { this.point(s); this.take(); };
      drawGearSlot(ctx, r, g.t, { kind: slotKind(s), item: onBody(c, s), usable: true, sel });
      label(ctx, slotName(s), r.x + r.w / 2, r.y + r.h + 2, sel ? UI.title : UI.mid, "center", { case: "title" });
      if (sel) slotTicks(ctx, r, g.t);
      this.spots.add(`body:${s}`, r, { click: () => this.point(s), double: use, right: use });
    }
    // its purse, by the head: a click takes what is in it
    drawPurse(ctx, DX, DY + 1, c.coins);
    if (c.coins) this.spots.add("purse", { x: DX - 2, y: DY - 1, w: PURSE_W, h: PURSE_H + 2 }, { click: () => this.coins() });
    // ---- what it carried
    c.inventory.forEach((s, i) => {
      const r = this.pocketRect(i, c.inventory.length), sel = this.at === i, use = () => { this.point(i); this.take(); };
      frame(ctx, r.x, r.y, r.w, r.h, sel ? "#221d26" : s ? "#17141b" : "#100e12", sel ? selEdge(g.t) : s ? "#3a3540" : "#2a2630", sel ? "#e8d8a8" : "#4a4552");
      if (s) {
        const o = Math.floor((L.cell - 16) / 2);
        ctx.drawImage(itemIcon(s.item).a, r.x + o, r.y + o);
        if (s.n > 1) labelS(ctx, String(s.n), r.x + L.cell - 2, r.y + L.cell - 7, "#f0e8d0", "right", "#000");
      }
      if (sel) slotTicks(ctx, r, g.t);
      this.spots.add(`pocket:${i}`, r, { click: () => this.point(i), double: use, right: use });
    });
    const ky = L.gy + L.gh + 8;
    const keys: (HintButton | null)[] = [["E", "TAKE", () => this.take()], c.coins ? ["G", "TAKE COINS", () => this.coins()] : null, ["R", "TAKE EVERYTHING", () => this.all()], ["ESC", "LEAVE IT", close]];
    keys.filter((k): k is HintButton => !!k).forEach((k, i) => hintButtons(ctx, this.spots, `key${i}`, [k], L.gx + 1, ky + i * 8, i ? UI.dim : UI.mid));
    // the golem's own purse, across from the keys
    label(ctx, "Yours", L.gx + L.gw - PURSE_W, ky, UI.dim);
    drawPurse(ctx, L.gx + L.gw - PURSE_W, ky + 8, coinsOf(g.pl));
    this.description(c);
    closeButton(ctx, this.spots, PX + PW - 13, PY + 4, close);
    this.spots.glow(ctx, g);
    g.renderNote(PY + PH + 1);
  }

  /** The body as it lies, at twice its size, on the ground of its niche. */
  private figure(c: Corpse) {
    const ctx = this.g.ctx, x = DX + NICHE.x, y = DY + NICHE.y, s = corpseSprite(c);
    frame(ctx, x, y, NICHE.w, NICHE.h, "#0e0c10", "#26222c", "#34303c");
    ctx.fillStyle = "#17141b"; ctx.fillRect(x + 6, y + 16, NICHE.w - 12, 28); ctx.fillRect(x + 12, y + 13, NICHE.w - 24, 34);
    // (a spear reaches past the head: the view shifts to take it in)
    const shift = c.gear.armR === "watch_spear" ? 6 * c.head : 0;
    ctx.drawImage(s.a, s.ax - VIEW.w / 2 + shift, s.ay - VIEW.h / 2 - 4, VIEW.w, VIEW.h, x + 2, y + 2, VIEW.w * 2, VIEW.h * 2);
  }

  private description(c: Corpse) {
    const ctx = this.g.ctx, bx = DX, by = PY + PH - 38, bw = PW - 16, bh = 34, at = this.at, slot = typeof at === "number" ? null : at;
    frame(ctx, bx, by, bw, bh, "#0e0c10", "#2a2630", "#3a3540");
    frame(ctx, bx + 4, by + 5, 22, 22, "#100e12", "#2a2630", "#3a3540");
    const s = slot ? (onBody(c, slot) ? { item: onBody(c, slot)!, n: 1 } : null) : c.inventory[at as number];
    if (!s) {
      if (slot) { ctx.globalAlpha = 0.35; ctx.drawImage(slotIcon(slotKind(slot)).a, bx + 7, by + 8); ctx.globalAlpha = 1; }
      describe(ctx, bx + 31, by, bx + bw - 5, slot ? { name: slotName(slot), sub: "EMPTY", lines: emptyText(c.plan, slot), linesCol: UI.mid } : { name: "EMPTY", sub: `SLOT ${(at as number) + 1}` });
      return;
    }
    const def = ITEMS[s.item];
    ctx.drawImage(itemIcon(s.item).a, bx + 7, by + 8);
    describe(ctx, bx + 31, by, bx + bw - 5, {
      name: def.name + (s.n > 1 ? ` X${s.n}` : ""), sub: slot ? `WORN: ${slotName(slot)}` : def.tags.join(", "), subCol: slot ? UI.gold : UI.dim,
      lines: def.desc ?? [], facts: effectLines(s.item), keys: ["E TAKE"], acts: [() => this.take()], spots: this.spots,
    });
  }
}
