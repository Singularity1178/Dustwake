// A shop's counter: what the keeper sells, and what they would give for what the golem has (sim/trade.ts;
// content/wares.ts). It is opened from the keeper's window, by the answer *BROWSE WARES* (content/dialogue.ts).
//
// Two tabs, laid out the same. At the left the list, with what one of each costs or would bring; beside it all there is to
// know about one of them, which is the one picked, or, with none picked, the one the mouse is over. Along the bottom is the
// deal: the price of one, how many, and what that comes to. At the right, clear of the panel, are the two purses; above
// them go the slips the golem writes its orders on (ui/papers.ts), and above those what it has got (ui/gains.ts).
//
//   W S / up, down      choose (held, it runs on)
//   A D / left, right   fewer, more; F: as many as can be had
//   E / Enter / Space   buy, or sell
//   Q / R               the other tab
//   Esc / I / Tab       leave
//
// Mouse: a click picks, a second click lets go again; the wheel runs the list, or the amount. Presentation only: every
// change is sim/trade.ts.
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, nav, tabStep, hintButtons, closeButton, type HintButton } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { label, labelW, clipLabel, flow, shade } from "../ui/text";
import { PURSE_W, drawPurse, drawSum } from "../ui/coins";
import { ENERGY_UI, drawMana } from "../ui/energyIcon";
import { PaperPile, drawPapers } from "../ui/papers";
import { ITEMS, type ItemId } from "../content/items";
import { itemKind, itemStats } from "../content/itemStats";
import { SHOPS } from "../content/shops";
import { WARES, askFor, inTheirLine, offerFor } from "../content/wares";
import { BUILDINGS, type Establishment } from "../content/town";
import { buy, buyRefusal, dealRefusal, mostToBuy, mostToSell, sell, sellRefusal, tillOf } from "../sim/trade";
import { coinsOf } from "../sim/money";
import { capacity, roomFor } from "../sim/inventory";
import { countItem } from "../sim/inventoryOps";
import { actorById, type Actor } from "../world/world";
import { itemIcon } from "../art/items";

const PX = 4, PY = 2, PW = 238, PH = 175;
const LX = PX + 7, LY = PY + 31, LW = 112, ROW = 17, SHOWN = 6;
const DX = LX + LW + 6, DW = PX + PW - 7 - DX, DH = ROW * SHOWN + 2;
const BX = LX, BY = LY + DH + 3, BW = PW - 14, BH = 24;
/** The right-hand column, which the panel leaves free, and the middle of the pile of slips in it. */
const SIDE = { x: PX + PW + 5, w: 320 - PX - PW - 8 } as const, PAPERS = { x: SIDE.x + SIDE.w / 2, y: 100 } as const;
const PURSES = { y: 129, h: 48 } as const;
/** The widest the words of a thing just got may be and stay clear of the panel, with the interface at its largest (ui/gains.ts). */
export const SHOP_GAINS_W = SIDE.w - 28;
/** The most that is bought in one go. */
export const MOST = 99;

export type ShopTab = "buy" | "sell";
export const SHOP_TABS: readonly { id: ShopTab; name: string; accent: string }[] = [{ id: "buy", name: "BUY", accent: "#c9a040" }, { id: "sell", name: "SELL", accent: "#6aa06a" }];

/** A line of the list. `id`: which (its place on the shelves, or the slot of the pack it is in). */
export interface ShopRow { id: number; item: ItemId; /** How many the golem has of it there. */ n: number; /** What one costs, or brings. 0: they will not have it. */ each: number }

export const shopName = (shop: Establishment) => BUILDINGS.find((b) => b.id === shop)?.name ?? SHOPS[shop].keeper.title;

export class ShopUi {
  readonly screen: Screen;
  keeperId: string | null = null;
  tab: ShopTab = "buy";
  /** The row picked (ShopRow.id), and the one under the mouse. */
  sel: number | null = null;
  hover: number | null = null;
  /** How many. */
  n = 1;
  readonly papers = new PaperPile();
  /** The first row in view, and where the keys go on from when nothing is picked. */
  private top = 0;
  private last = 0;
  private readonly spots = new HotSpots();

  constructor(private g: UiHost) {
    this.screen = { id: "shop", opaque: false, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
  }

  /** New session: nothing remembered. */
  reset() { this.keeperId = null; this.papers.clear(); this.show("buy"); }

  get keeper(): Actor | undefined { return this.keeperId ? actorById(this.g.world, this.keeperId) : undefined; }
  private shop(a: Actor) { return a.keeper!.shop as Establishment; }

  open(keeper: string) {
    this.keeperId = keeper;
    if (!this.keeper?.keeper) { this.keeperId = null; return; }
    this.papers.clear(); this.show("buy");
    this.spots.reset();
    this.g.screens.push(this.screen);
    this.g.sfx.open();
  }
  private show(t: ShopTab) { this.tab = t; this.sel = this.hover = null; this.n = 1; this.top = this.last = 0; }
  private close() { this.papers.clear(); this.g.screens.popToBase(); }

  /** What is on the list: the shelves, or the pack. */
  rows(): ShopRow[] {
    const a = this.keeper, g = this.g;
    if (!a) return [];
    const shop = this.shop(a);
    if (this.tab === "buy") return WARES[shop].sells.map((item, id) => ({ id, item, n: countItem(g.pl, item), each: askFor(item) }));
    return g.pl.inventory.slice(0, capacity(g.world, g.pl)).flatMap((s, id) => (s ? [{ id, item: s.item, n: s.n, each: offerFor(shop, s.item) }] : []));
  }
  /** The one being looked at: what is picked, or what the mouse is over. */
  shown(rows = this.rows()): ShopRow | undefined { return rows.find((r) => r.id === (this.sel ?? this.hover)); }

  /** As many as could be dealt in now, at least one (to see what it would cost). */
  private most(r: ShopRow): number { return Math.max(1, Math.min(MOST, this.tab === "buy" ? mostToBuy(this.g.world, this.g.pl, r.item) : mostToSell(this.g.world, this.g.pl, this.keeper!, r.id))); }
  /** The most that can be asked for: buying, what there is room for (the price may still be more than it has); selling, what it has. */
  private limit(r: ShopRow): number { return Math.max(1, Math.min(MOST, this.tab === "buy" ? roomFor(this.g.world, this.g.pl, r.item) : r.n)); }

  private tick() { this.g.sfx.tone(500, 0.04, "square", 0.02); }
  private pick(id: number | null) {
    if (id === this.sel) return;
    this.sel = id; this.n = 1;
    const rows = this.rows(), i = rows.findIndex((r) => r.id === id);
    if (i >= 0) this.reveal(i);
    this.tick();
  }
  private reveal(i: number) { this.last = i; this.top = Math.min(i, Math.max(i - SHOWN + 1, this.top)); }
  private move(d: 1 | -1) {
    const rows = this.rows();
    if (!rows.length) return;
    const i = this.sel === null ? this.last : Math.max(0, Math.min(rows.length - 1, rows.findIndex((r) => r.id === this.sel) + d));
    this.pick(rows[Math.min(i, rows.length - 1)].id);
  }
  /** Change how many. It is for one that is picked. */
  amount(to: (r: ShopRow) => number) {
    const r = this.sel === null ? undefined : this.shown();
    if (!r) return;
    const n = Math.max(1, Math.min(this.limit(r), to(r)));
    if (n !== this.n) { this.n = n; this.tick(); }
  }
  private turn(t: ShopTab) { if (t !== this.tab) { this.show(t); this.g.sfx.tone(440, 0.05, "square", 0.02); } }

  /** Why there is no deal as it stands. Null: there is. */
  refusal(r: ShopRow): string | null {
    const g = this.g, a = this.keeper!;
    return this.tab === "buy" ? buyRefusal(g.world, g.pl, a, r.item, this.n) : sellRefusal(g.world, g.pl, a, r.id, this.n);
  }

  /** Buy, or sell, what is picked. With nothing picked it picks. */
  deal() {
    const g = this.g, rows = this.rows();
    if (this.sel === null) { this.move(1); return; }
    const r = this.shown(rows), a = this.keeper;
    if (!r || !a) return;
    const d = this.tab === "buy" ? buy(g.world, g.pl, a.id, r.item, this.n) : sell(g.world, g.pl, a.id, r.id, this.n);
    if (!d.ok) { g.sfx.thud(); return; }
    if (this.tab === "buy") { this.papers.push(r.item, this.n); g.sfx.scribble(); }
    else g.sfx.coins();
    g.drainEvents();
    if (this.tab === "buy") return;
    // what is left of it is still picked, or another the same; if that was the last of it nothing is, so that pressing on does not sell the next thing
    const now = this.rows(), left = now.find((x) => x.id === r.id) ?? now.find((x) => x.item === r.item);
    if (left) { this.sel = left.id; this.n = Math.min(this.n, left.n); this.reveal(now.indexOf(left)); }
    else { this.sel = null; this.n = 1; this.last = Math.min(this.last, Math.max(0, rows.length - 2)); this.top = Math.max(0, Math.min(this.top, rows.length - 1 - SHOWN)); }
  }

  private scroll(d: 1 | -1) { this.top = Math.max(0, Math.min(this.rows().length - SHOWN, this.top + d)); }

  private update(dt: number) {
    const g = this.g;
    this.papers.update(dt);
    if (g.hit("escape", "i", "tab")) { this.close(); return; }
    const gone = dealRefusal(g.world, g.pl, this.keeper);
    if (gone) { g.say(gone); this.close(); return; }
    if (this.spots.update(g)) return;
    const at = SHOP_TABS.findIndex((t) => t.id === this.tab), to = tabStep(g, at, SHOP_TABS.length);
    if (to !== at) { this.turn(SHOP_TABS[to].id); return; }
    if (nav(g, "arrowup", "w")) this.move(-1);
    if (nav(g, "arrowdown", "s")) this.move(1);
    if (nav(g, "arrowleft", "a")) this.amount(() => this.n - 1);
    if (nav(g, "arrowright", "d")) this.amount(() => this.n + 1);
    if (g.hit("f")) this.amount((r) => this.most(r));
    if (g.hit("e", "enter", " ")) this.deal();
  }

  // ---------------------------------------------------------------- drawing
  private render() {
    const g = this.g, ctx = g.ctx, a = this.keeper;
    const over = this.spots.over(g);
    this.hover = over?.startsWith("row:") ? Number(over.slice(4)) : null;
    this.spots.begin();
    shade(ctx, "rgba(0,0,0,0.55)");
    panel(ctx, PX, PY, PW, PH);
    if (!a?.keeper) return;
    const shop = this.shop(a), K = SHOPS[shop].keeper, rows = this.rows(), shown = this.shown(rows), close = () => this.close();
    const name = shopName(shop);
    label(ctx, name, PX + 8, PY + 6, UI.title, "left", { case: "title", bold: true });
    const nx = PX + 8 + labelW(name, { case: "title", bold: true }) + 6;
    label(ctx, clipLabel(`${a.keeper.name}, ${K.title}`, PX + PW - 18 - nx, { case: "title" }), nx, PY + 6, UI.dim, "left", { case: "raw" });
    closeButton(ctx, this.spots, PX + PW - 13, PY + 4, close);
    this.tabs();
    this.list(rows);
    this.details(shop, rows, shown);
    this.bar(shown);
    // ---- the keys, or what is in the way
    const why = this.sel !== null && shown ? this.refusal(shown) : null, ky = PY + PH - 9;
    if (why) label(ctx, why, BX + 2, ky, UI.bad);
    const keys: HintButton[] = [["E", this.tab === "buy" ? "BUY" : "SELL", () => this.deal()], ["A/D", "HOW MANY"], ["F", "MOST", () => this.amount((r) => this.most(r))], ["ESC", "LEAVE", close]];
    if (why) hintButtons(ctx, this.spots, "key", keys.slice(3), BX + BW - 2, ky, UI.dim, "right");
    else hintButtons(ctx, this.spots, "key", keys, BX + 2, ky, UI.dim, "left", BW - 4);
    this.purses(a);
    drawPapers(ctx, this.papers, PAPERS.x, PAPERS.y);
    this.spots.glow(ctx, g);
    g.renderNote(PY + PH + 1);
  }

  private tabs() {
    const ctx = this.g.ctx, y = PY + 15, x = PX + 2, w = PW - 4;
    ctx.fillStyle = "#0e0c10"; ctx.fillRect(x, y, w, 12);
    ctx.fillStyle = "#3a3540"; ctx.fillRect(x, y + 12, w, 1);
    let tx = x + 4;
    for (const t of SHOP_TABS) {
      const on = t.id === this.tab, tw = Math.ceil(labelW(t.name, { case: "title", bold: true })) + 22;
      if (on) {
        ctx.fillStyle = "#4e4856"; ctx.fillRect(tx, y, tw, 13);
        ctx.fillStyle = "#141117"; ctx.fillRect(tx + 1, y + 1, tw - 2, 12);
        ctx.fillStyle = t.accent; ctx.fillRect(tx + 1, y + 1, tw - 2, 1);
      }
      label(ctx, t.name, tx + tw / 2, y + 4, on ? UI.title : UI.mid, "center", { case: "title", bold: true });
      this.spots.add(`tab:${t.id}`, { x: tx, y, w: tw, h: 12 }, { click: () => this.turn(t.id) });
      tx += tw + 2;
    }
    hintButtons(ctx, this.spots, "turn", [["Q/R", this.tab === "buy" ? "SELL INSTEAD" : "BUY INSTEAD", () => this.turn(this.tab === "buy" ? "sell" : "buy")]], x + w - 5, y + 4, UI.dim, "right");
  }

  private list(rows: ShopRow[]) {
    const g = this.g, ctx = g.ctx, more = rows.length > SHOWN, w = LW - (more ? 5 : 0);
    this.top = Math.max(0, Math.min(this.top, rows.length - SHOWN));
    const wheel = { wheel: (d: 1 | -1) => this.scroll(d), glow: false };
    frame(ctx, LX, LY, LW, DH, "#100e12", "#2a2630", "#3a3540");
    this.spots.add("list", { x: LX, y: LY, w: LW, h: DH }, wheel);
    if (!rows.length) { label(ctx, "NOTHING IN THE PACK", LX + LW / 2, LY + DH / 2 - 3, UI.dim, "center"); return; }
    rows.slice(this.top, this.top + SHOWN).forEach((r, i) => {
      const y = LY + 1 + i * ROW, sel = r.id === this.sel, lit = !sel && this.sel === null && r.id === this.hover, can = r.each > 0;
      if (sel) { ctx.fillStyle = selEdge(g.t); ctx.fillRect(LX + 1, y, w - 2, ROW); ctx.fillStyle = "#2a2430"; ctx.fillRect(LX + 2, y + 1, w - 4, ROW - 2); }
      else if (lit) { ctx.fillStyle = "#1e1a24"; ctx.fillRect(LX + 2, y + 1, w - 4, ROW - 2); }
      else if (i) { ctx.fillStyle = "#1c1920"; ctx.fillRect(LX + 21, y, w - 25, 1); }
      if (!can) ctx.globalAlpha = 0.45;
      ctx.drawImage(itemIcon(r.item).a, LX + 3, y);
      ctx.globalAlpha = 1;
      const have = this.tab === "sell" && r.n > 1 ? ` X${r.n}` : "";
      label(ctx, clipLabel(ITEMS[r.item].name + have, w - 28, { case: "title" }), LX + 23, y + 3, !can ? UI.dim : sel ? UI.title : UI.text, "left", { case: "raw" });
      if (can) drawSum(ctx, r.each, LX + 23, y + 9, this.tab === "buy" && coinsOf(g.pl) < r.each ? UI.bad : UI.mid);
      else label(ctx, "NOT FOR SALE HERE", LX + 23, y + 10, UI.lock);
      this.spots.add(`row:${r.id}`, { x: LX + 1, y, w: w - 2, h: ROW }, { click: () => this.pick(sel ? null : r.id), right: () => this.pick(null), ...wheel, glow: true });
    });
    if (more) {
      const h = Math.max(8, Math.round(((DH - 4) * SHOWN) / rows.length)), y = LY + 2 + Math.round(((DH - 4 - h) * this.top) / (rows.length - SHOWN));
      ctx.fillStyle = "#1c1920"; ctx.fillRect(LX + LW - 5, LY + 2, 3, DH - 4);
      ctx.fillStyle = "#6a6372"; ctx.fillRect(LX + LW - 5, y, 3, h);
    }
  }

  /** All there is to know about it: what it is, what it does in figures, and a few words. */
  private details(shop: Establishment, rows: ShopRow[], r?: ShopRow) {
    const ctx = this.g.ctx, x = DX + 5, right = DX + DW - 5;
    frame(ctx, DX, LY, DW, DH, "#0e0c10", "#2a2630", "#3a3540");
    if (!r) {
      const text = flow(rows.length ? ["PICK SOMETHING, OR POINT AT IT, TO SEE MORE OF IT."] : ["THERE IS NOTHING TO SELL."], DW - 20);
      text.forEach((l, i) => label(ctx, l, DX + DW / 2, LY + DH / 2 - 3 - text.length * 3 + i * 7, UI.dim, "center", { case: "raw" }));
      return;
    }
    const d = ITEMS[r.item];
    frame(ctx, x, LY + 5, 36, 36, "#17141b", "#2a2630", "#3a3540");
    ctx.drawImage(itemIcon(r.item).a, 0, 0, 16, 16, x + 2, LY + 7, 32, 32);
    const tx = x + 40, tw = right - tx, title = flow([d.name], tw, 2, { case: "title", bold: true });
    title.forEach((l, i) => label(ctx, l, tx, LY + 7 + i * 7, UI.title, "left", { case: "raw", bold: true }));
    let y = LY + 8 + title.length * 7;
    flow([itemKind(r.item)], tw, 1).forEach((l) => { label(ctx, l, tx, y, UI.mid, "left", { case: "raw" }); y += 7; });
    label(ctx, r.n ? `YOU HAVE ${r.n}` : "YOU HAVE NONE", tx, y, r.n ? UI.gold : UI.dim);
    // the figures
    y = LY + 46;
    const stats = itemStats(r.item);
    if (this.tab === "sell" && r.each) stats.unshift({ name: "THEY PAY", value: inTheirLine(shop, r.item) ? "HALF PRICE" : "QUARTER PRICE" });
    ctx.fillStyle = "#2a2630"; ctx.fillRect(x, y - 2, right - x, 1);
    for (const s of stats.slice(0, 5)) {
      label(ctx, s.name, x, y + 1, UI.mid);
      let vx = right;
      if (s.tone === "mana") { drawMana(ctx, right - 5, y, ENERGY_UI.fill); vx -= 8; }
      label(ctx, s.value, vx, y + 1, s.tone === "boon" ? UI.ok : s.tone === "mana" ? ENERGY_UI.text : UI.text, "right");
      y += 7;
    }
    ctx.fillStyle = "#2a2630"; ctx.fillRect(x, y + 1, right - x, 1);
    y += 4;
    flow(d.desc ?? [], right - x, Math.max(0, Math.floor((LY + DH - 3 - y) / 6))).forEach((l, i) => label(ctx, l, x, y + i * 6, "#b8ac90", "left", { case: "raw" }));
  }

  /** The deal along the bottom: what one is, how many, what that comes to, and the button. */
  private bar(r?: ShopRow) {
    const g = this.g, ctx = g.ctx, picked = this.sel !== null && !!r, n = picked ? this.n : 1, buying = this.tab === "buy";
    frame(ctx, BX, BY, BW, BH, "#17141b", "#2a2630", "#3a3540");
    const head = (t: string, x: number, align: "left" | "center" = "left") => label(ctx, t, x, BY + 4, UI.dim, align);
    head(buying ? "PRICE OF ONE" : "FOR ONE", BX + 6);
    head("HOW MANY", BX + 92, "center");
    head(buying ? "IN ALL" : "YOU GET", BX + 130);
    if (!r) { for (const x of [BX + 6, BX + 130]) label(ctx, "-", x, BY + 14, UI.lock); }
    else if (!r.each) { for (const x of [BX + 6, BX + 130]) label(ctx, "NOTHING", x, BY + 14, UI.lock); }
    else {
      const total = r.each * n, short = buying ? coinsOf(g.pl) < total : tillOf(g.world, this.keeper!) < total;
      drawSum(ctx, r.each, BX + 6, BY + 13);
      drawSum(ctx, total, BX + 130, BY + 13, short ? UI.bad : UI.title);
    }
    // ---- fewer, how many, more
    const mid = BX + 92, y = BY + 11, max = picked ? this.limit(r!) : 1;
    frame(ctx, mid - 10, y, 20, 10, "#0e0c10", "#2a2630", "#3a3540");
    label(ctx, String(n), mid, y + 3, picked ? UI.title : UI.dim, "center");
    for (const d of [-1, 1] as const) {
      const bx = d < 0 ? mid - 22 : mid + 12, can = picked && (d < 0 ? n > 1 : n < max);
      frame(ctx, bx, y, 10, 10, can ? "#2a2430" : "#17141b", can ? "#4e4856" : "#2a2630", can ? "#6a6372" : "#3a3540");
      ctx.fillStyle = can ? UI.title : UI.lock;
      for (let i = 0; i < 3; i++) ctx.fillRect(bx + (d < 0 ? 3 + i : 6 - i), y + 5 - i - 1, 1, i * 2 + 2);
      if (picked) this.spots.add(d < 0 ? "fewer" : "more", { x: bx - 1, y: y - 1, w: 12, h: 12 }, { click: () => this.amount(() => this.n + d), glow: can });
    }
    if (picked) this.spots.add("amount", { x: mid - 10, y, w: 20, h: 10 }, { wheel: (d) => this.amount(() => this.n - d), glow: false });
    // ---- the button
    const can = picked && !this.refusal(r!), bw = 38, bx = BX + BW - bw - 5, by = BY + 4, bh = BH - 9;
    frame(ctx, bx, by, bw, bh, can ? (buying ? "#3a2c14" : "#1c3020") : "#17141b", can ? (buying ? "#8a6a2a" : "#4a8050") : "#2a2630", can ? (buying ? "#c9a040" : "#7ab080") : "#3a3540");
    label(ctx, buying ? "BUY" : "SELL", bx + bw / 2, by + 5, can ? UI.title : UI.lock, "center", { case: "title", bold: true });
    if (picked) this.spots.add("deal", { x: bx, y: by, w: bw, h: bh }, { click: () => this.deal(), glow: can });
  }

  /** What each of the two has: the golem, and the keeper's till. */
  private purses(a: Actor) {
    const ctx = this.g.ctx, { x, w } = SIDE, { y, h } = PURSES, px = x + Math.floor((w - PURSE_W) / 2);
    panel(ctx, x, y, w, h);
    label(ctx, "YOUR COIN", px, y + 5, UI.mid);
    drawPurse(ctx, px, y + 11, coinsOf(this.g.pl));
    label(ctx, "IN THE TILL", px, y + 27, UI.mid);
    drawPurse(ctx, px, y + 33, tillOf(this.g.world, a));
  }
}
