// The build interface: one overlay screen ("build") with three modes.
//   menu   - browse the catalog: category tabs, a scrolling grid, a detail
//            panel, search, sort, "can build only" filter and favorites.
//   place  - the placement ghost for the chosen recipe (validity from the sim).
//   remove - the deconstruct tool: highlights what can be taken apart and
//            shows the refund before confirming.
// Mouse. Menu: click tabs, the search, sort and filter boxes and the REMOVE box;
// click a plan to look at it, double-click it (or click the status line) to
// place it, right-click it (or click the star line) to favourite it, wheel to
// scroll. Tools: the ghost follows the pointer, click places or takes apart,
// right-click goes back to the menu. The key hints are buttons.
// Presentation only: every rule comes from sim/build.ts and sim/catalog.ts, and
// confirming issues orderBuild / orderDeconstruct (normal task + effect path).
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, drawFitted, clipText, TextField, nav, tabStep, hintButtons, closeButton, type HintButton } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { RECIPES, BUILD_CATEGORIES, BUILD_REACH, AUTHORED_SALVAGE, categoryName, placeRule, type Recipe, type Cost } from "../content/build";
import { ITEM_NAMES } from "../content/items";
import { propDef } from "../content/props";
import { TS } from "../content/tiles";
import { FLAGS } from "../content/flags";
import { catalogEntries, queryCatalog, entryReason, SORT_KEYS, SORT_NAMES, TAB_ALL, TAB_FAV, type CatalogEntry, type SortKey } from "../sim/catalog";
import {
  placement, siteFor, suggestTile, recipeAnchor, footprint, canBuild, actorTile, frontTile, BLOCK_TEXT,
  deconTargetAt, deconstructCheck, deconMessage, isDeconstructable, propTile, salvageOf, DECON_TEXT,
} from "../sim/build";
import { orderBuild, orderDeconstruct } from "../sim/commands";
import { propSprite } from "../art/props";
import { label, labelW, clipLabel, flow, hints, titled, shade, occlude, inFrame, edge as screenEdge } from "../ui/text";
import { BASE_W, BASE_H } from "../view/zoom";
import { hasFlag } from "../world/world";
import type { PropInst } from "../world/area";
import { clamp } from "../util";

type Mode = "menu" | "place" | "remove";

const TABS: { id: string; name: string }[] = [{ id: TAB_ALL, name: "ALL" }, { id: TAB_FAV, name: "FAV" }, ...BUILD_CATEGORIES];
const COLS = 6, ROWS = 5, CELL = 20, PITCH = 22;
const GX = 14, GY = 52, DX = 152, DY = 52, DW = 154, DH = 108;
const FAV_KEY = "dustwake.buildFavorites";

/** Sprite shown for a recipe (lit variant for lit props). */
export function recipeSprite(r: Recipe) {
  const def = propDef(r.prop);
  return propSprite(r.prop, r.v ?? 0, def.alt === "lit" ? !!r.lit : false);
}
const costText = (c: readonly Cost[]) => c.map((k) => `+${k.n} ${ITEM_NAMES[k.item]}`).join(" ");

/** A readable name for any prop: its recipe's name, else its kind. */
function propLabel(p: PropInst) {
  const s = AUTHORED_SALVAGE[p.kind];
  const id = p.recipe ?? (s && "recipe" in s ? s.recipe : undefined) ?? Object.keys(RECIPES).find((k) => RECIPES[k].prop === p.kind && p.dyn);
  return id && RECIPES[id] ? RECIPES[id].name : p.kind.replace(/_/g, " ").toUpperCase();
}

function loadFavs(): string[] {
  try { return JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]"); } catch { return []; }
}

export class BuildUi {
  readonly screen: Screen;
  mode: Mode = "menu";
  tab = 0;
  cursor = 0;
  scroll = 0;
  sort: SortKey = "category";
  affordableOnly = false;
  /** Favorites are a presentation preference (local storage), not world state. */
  favorites = new Set<string>(loadFavs());
  search = new TextField(18);
  /** The recipe being placed; remembered as the last used entry. */
  recipe: string | null = null;
  cur = { tx: 0, ty: 0 };
  /** Return to the same tool after the ordered work finishes. */
  repeat = true;
  /** Tool to reopen once the golem is idle again (set when work is ordered). */
  pending: Mode | null = null;
  private all: CatalogEntry[] = [];
  private list: CatalogEntry[] = [];
  private readonly spots = new HotSpots();
  /** Where the pointer last was (UI px): the ghost follows it only when it moves, so the keys work under a resting mouse. */
  private pointer = { x: NaN, y: NaN };

  constructor(private g: UiHost) {
    this.screen = { id: "build", opaque: false, t: 0, update: () => this.update(), render: () => this.render() };
  }

  // ---------------------------------------------------------------- entry points
  private knows() {
    if (hasFlag(this.g.world, FLAGS.knowBuild)) return true;
    this.g.say("YOU DON'T KNOW HOW TO BUILD. PERHAPS A BOOK..."); this.g.sfx.thud();
    return false;
  }
  private show(mode: Mode) {
    if (!this.g.screens.is("build")) { this.spots.reset(); this.g.screens.push(this.screen); }
    this.pending = null;
    if (mode === "menu") this.toMenu(); else if (mode === "place") this.toPlace(); else this.toRemove();
  }
  /** B: the catalog, with the cursor on the last used entry. */
  open() { if (this.knows()) { this.show("menu"); this.g.sfx.tone(360, 0.08, "triangle", 0.05); } }
  /** V: place the last used entry again, straight to the ghost. */
  quickPlace() {
    if (!this.knows()) return;
    if (!this.recipe) { this.open(); return; }
    this.show("place");
  }
  /** The play screen calls this whenever the golem is idle: reopen the tool after ordered work. */
  resumeAfterWork() {
    const m = this.pending;
    this.pending = null;
    if (!m || !this.repeat) return;
    if (m === "place") {
      const ok = this.recipe ? canBuild(this.g.world, this.g.pl, this.recipe) : null;
      if (!ok?.ok) { if (ok) this.g.say(BLOCK_TEXT[ok.reason]); return; }
    }
    this.spots.reset();
    this.g.screens.push(this.screen);
    this.mode = m;
    this.holdPointer();
    this.clampCursor();
  }
  private close() { this.search.active = false; this.g.screens.popToBase(); }

  private toMenu() {
    this.mode = "menu";
    this.search.active = false;
    this.refresh();
    const i = this.recipe ? this.list.findIndex((e) => e.id === this.recipe) : -1;
    if (i >= 0) { this.cursor = i; this.scrollTo(); }
  }
  private toPlace() {
    const g = this.g;
    this.mode = "place";
    this.holdPointer();
    this.cur = suggestTile(g.world, g.pl, g.area, this.recipe!);
    g.sfx.tone(440, 0.06, "triangle", 0.04);
  }
  private toRemove() {
    const g = this.g, t = actorTile(g.pl);
    this.mode = "remove";
    this.holdPointer();
    // Start on the nearest thing that can be taken apart, else in front of the golem.
    let best: PropInst | null = null, bd = Infinity;
    const x = t.tx * TS, y = t.ty * TS, reach = BUILD_REACH * TS;
    for (const p of g.area.propsIn(x - reach, y - reach, x + TS + reach, y + TS + reach + 1)) {
      if (!isDeconstructable(p)) continue;
      const pt = propTile(p), d = Math.max(Math.abs(pt.tx - t.tx), Math.abs(pt.ty - t.ty));
      if (d <= BUILD_REACH && Math.hypot(p.x - g.pl.x, p.y - g.pl.y) < bd) { bd = Math.hypot(p.x - g.pl.x, p.y - g.pl.y); best = p; }
    }
    this.cur = best ? propTile(best) : frontTile(g.pl);
    this.clampCursor();
    g.sfx.tone(300, 0.06, "triangle", 0.04);
  }

  // ---------------------------------------------------------------- catalog
  private refresh() {
    const g = this.g;
    this.all = catalogEntries(g.world, g.pl);
    this.list = queryCatalog(this.all, { tab: TABS[this.tab].id, search: this.search.value, sort: this.sort, affordableOnly: this.affordableOnly, favorites: this.favorites });
    this.cursor = clamp(this.cursor, 0, Math.max(0, this.list.length - 1));
    this.scrollTo();
  }
  private scrollTo() {
    const row = Math.floor(this.cursor / COLS);
    if (row < this.scroll) this.scroll = row;
    if (row >= this.scroll + ROWS) this.scroll = row - ROWS + 1;
    this.scroll = clamp(this.scroll, 0, Math.max(0, Math.ceil(this.list.length / COLS) - ROWS));
  }
  private saveFavs() { try { localStorage.setItem(FAV_KEY, JSON.stringify([...this.favorites])); } catch { /* storage unavailable: favorites last for the session */ } }

  // ---------------------------------------------------------------- update
  private update() {
    if (this.mode === "menu") this.updateMenu();
    else if (this.mode === "place") this.updatePlace();
    else this.updateRemove();
  }

  private moveGrid(letters: boolean) {
    const g = this.g, n = this.list.length;
    if (!n) return;
    const L = letters ? ["arrowleft", "a"] : ["arrowleft"], R = letters ? ["arrowright", "d"] : ["arrowright"];
    const U = letters ? ["arrowup", "w"] : ["arrowup"], D = letters ? ["arrowdown", "s"] : ["arrowdown"];
    const c = this.cursor;
    if (nav(g, ...L)) this.cursor = Math.max(0, c - 1);
    if (nav(g, ...R)) this.cursor = Math.min(n - 1, c + 1);
    if (nav(g, ...U) && c - COLS >= 0) this.cursor = c - COLS;
    if (nav(g, ...D)) this.cursor = Math.min(n - 1, c + COLS);
    if (this.cursor !== c) { g.sfx.tone(500, 0.04, "square", 0.02); this.scrollTo(); }
  }

  private updateMenu() {
    const g = this.g, s = this.search;
    this.refresh();
    if (s.active) {
      // Typing mode: letters go to the field; only arrows browse.
      if (s.feed(g.typed)) { this.cursor = 0; this.scroll = 0; this.refresh(); g.sfx.tone(620, 0.02, "square", 0.015); }
      if (this.spots.update(g)) return;
      if (g.hit("enter")) this.endSearch();
      else if (g.hit("escape")) this.clearSearch();
      this.moveGrid(false);
      return;
    }
    if (g.hit("escape", "b", "i", "tab")) { this.close(); return; }
    if (g.hit("/", "t")) { this.startSearch(); return; }
    if (this.spots.update(g)) return;
    let tab = tabStep(g, this.tab, TABS.length);
    for (let i = 0; i < TABS.length; i++) if (g.hit(String(i + 1))) tab = i;
    this.setTab(tab);
    if (g.hit("o")) this.cycleSort();
    if (g.hit("g")) this.toggleFilter();
    if (g.hit("f")) this.toggleFavorite();
    if (g.hit("x")) { this.toRemove(); return; }
    this.moveGrid(true);
    if (g.hit("e", "enter", " ")) this.pick();
  }

  private startSearch() { this.search.active = true; this.g.sfx.tone(520, 0.05, "triangle", 0.04); }
  /** Stop typing and keep the filter. */
  private endSearch() { this.search.active = false; this.g.sfx.tone(420, 0.05, "triangle", 0.04); }
  private clearSearch() { this.search.clear(); this.search.active = false; this.cursor = 0; this.scroll = 0; this.refresh(); }
  private setTab(tab: number) {
    if (tab === this.tab) return;
    this.tab = tab; this.cursor = 0; this.scroll = 0; this.refresh(); this.g.sfx.tone(380, 0.05, "triangle", 0.04);
  }
  private cycleSort() { this.sort = SORT_KEYS[(SORT_KEYS.indexOf(this.sort) + 1) % SORT_KEYS.length]; this.refresh(); this.g.sfx.tone(450, 0.04, "triangle", 0.04); }
  private toggleFilter() { this.affordableOnly = !this.affordableOnly; this.cursor = 0; this.refresh(); this.g.sfx.tone(450, 0.04, "triangle", 0.04); }
  private toggleFavorite() {
    const e = this.list[this.cursor];
    if (!e) return;
    if (this.favorites.has(e.id)) this.favorites.delete(e.id); else this.favorites.add(e.id);
    this.saveFavs(); this.refresh(); this.g.sfx.tone(this.favorites.has(e.id) ? 700 : 350, 0.06, "triangle", 0.04);
  }
  /** E on the chosen plan: on to placement, or say why not. */
  private pick() {
    const g = this.g, sel = this.list[this.cursor];
    if (!sel) { g.sfx.thud(); return; }
    if (sel.status !== "ok") { g.say(entryReason(sel)); g.sfx.thud(); return; }
    this.search.active = false;
    this.recipe = sel.id;
    this.toPlace();
  }
  /** The mouse puts the cursor on a plan. */
  private point(i: number) {
    if (i !== this.cursor) this.g.sfx.tone(500, 0.04, "square", 0.02);
    this.cursor = i;
  }
  /** The wheel scrolls the grid a row, taking the cursor along so it stays in view. */
  private wheelGrid(d: number) {
    const max = Math.max(0, Math.ceil(this.list.length / COLS) - ROWS), next = clamp(this.scroll + d, 0, max);
    if (next === this.scroll) return;
    this.scroll = next;
    const col = this.cursor % COLS, row = clamp(Math.floor(this.cursor / COLS), next, next + ROWS - 1);
    this.cursor = Math.min(this.list.length - 1, row * COLS + col);
  }

  private clampCursor() {
    const t = actorTile(this.g.pl), c = this.cur;
    c.tx = clamp(c.tx, t.tx - BUILD_REACH, t.tx + BUILD_REACH); c.ty = clamp(c.ty, t.ty - BUILD_REACH, t.ty + BUILD_REACH);
  }
  private moveTile() {
    const g = this.g, c = this.cur, ox = c.tx, oy = c.ty;
    if (nav(g, "arrowleft", "a")) c.tx--;
    if (nav(g, "arrowright", "d")) c.tx++;
    if (nav(g, "arrowup", "w")) c.ty--;
    if (nav(g, "arrowdown", "s")) c.ty++;
    this.clampCursor();
    if (c.tx !== ox || c.ty !== oy) g.sfx.tone(500, 0.03, "square", 0.02);
  }
  // ---------------------------------------------------------------- the mouse in the world tools
  /** Remember where the pointer is, so only a move from here takes the ghost. */
  private holdPointer() {
    const m = this.g.uiMouse;
    this.pointer = { x: m?.x ?? NaN, y: m?.y ?? NaN };
  }
  /** The tile under the pointer (null: off the canvas). Taking apart picks what is seen there, tall sprites and all. */
  private tileUnder(): { tx: number; ty: number } | null {
    const g = this.g, m = g.uiMouse;
    if (!m || !Number.isFinite(m.bx) || !Number.isFinite(m.by)) return null;
    const wx = Math.round(g.cam.x) + (m.bx * g.vw) / BASE_W, wy = Math.round(g.cam.y) + (m.by * g.vh) / BASE_H;
    const tile = { tx: Math.floor(wx / TS), ty: Math.floor(wy / TS) };
    if (this.mode !== "remove" || deconTargetAt(g.area, tile.tx, tile.ty)) return tile;
    let best: PropInst | null = null;
    for (const p of g.area.props) {
      if (!isDeconstructable(p) || (best && p.y <= best.y)) continue;
      const b = spriteBounds(p);
      if (wx >= b.x && wx < b.x + b.w && wy >= b.y && wy < b.y + b.h) best = p;
    }
    return best ? propTile(best) : tile;
  }
  /** The ghost follows a moving pointer (not one resting on the top bar). */
  private followPointer() {
    const m = this.g.uiMouse;
    if (!m || (m.x === this.pointer.x && m.y === this.pointer.y)) return;
    this.holdPointer();
    const over = this.spots.over(this.g);
    const t = over === null || over === "world" ? this.tileUnder() : null;
    if (!t) return;
    const ox = this.cur.tx, oy = this.cur.ty;
    this.cur = { ...t };
    this.clampCursor();
    if (this.cur.tx !== ox || this.cur.ty !== oy) this.g.sfx.tone(500, 0.03, "square", 0.02);
  }
  /** A click in the world: build or take apart there, if it is within reach. */
  private clickWorld() {
    const g = this.g, t = this.tileUnder();
    if (!t) return;
    this.cur = { ...t };
    this.clampCursor();
    // never act on the nearest tile in reach when the click was somewhere else
    if (this.cur.tx !== t.tx || this.cur.ty !== t.ty) { g.say(this.mode === "place" ? BLOCK_TEXT.reach : DECON_TEXT.reach); g.sfx.thud(); return; }
    this.confirm();
  }
  private confirm() {
    const g = this.g;
    if (this.mode === "place") {
      if (!this.recipe) return;
      if (orderBuild(g.world, g.pl, this.recipe, this.cur.tx, this.cur.ty)) { this.close(); this.pending = "place"; }
      else g.sfx.thud();
    } else {
      const p = deconTargetAt(g.area, this.cur.tx, this.cur.ty);
      if (p && orderDeconstruct(g.world, g.pl, p.id)) { this.close(); this.pending = "remove"; }
      else { if (!p) g.say(DECON_TEXT.none); g.sfx.thud(); }
    }
    g.drainEvents();
  }
  /** X: from building to taking apart, and back. */
  private swapTool() { if (this.mode === "remove") { if (this.recipe) this.toPlace(); else this.toMenu(); } else this.toRemove(); }
  private toggleRepeat() { this.repeat = !this.repeat; this.g.sfx.tone(this.repeat ? 600 : 400, 0.05, "triangle", 0.04); }

  /** Keys shared by the two world tools. Returns true if the screen changed. */
  private toolKeys(): boolean {
    const g = this.g;
    if (g.hit("escape", "i", "tab")) { this.close(); return true; }
    if (g.hit("b", "q")) { this.toMenu(); return true; }
    if (g.hit("x")) { this.swapTool(); return true; }
    if (g.hit("t")) this.toggleRepeat();
    this.moveTile();
    this.followPointer();
    return this.spots.update(g) !== null;
  }

  private updatePlace() {
    const g = this.g;
    if (!this.recipe) { this.toMenu(); return; }
    if (this.toolKeys()) return;
    if (g.hit("e", "enter", " ")) this.confirm();
  }

  private updateRemove() {
    if (this.toolKeys()) return;
    if (this.g.hit("e", "enter", " ")) this.confirm();
  }

  // ---------------------------------------------------------------- render
  private render() {
    this.spots.begin();
    // the menu is a 320x180 screen, centred on the scaled canvas; the two world tools' bars hang from its edges
    if (this.mode === "menu") inFrame(this.g.ctx, () => this.renderMenu());
    else if (this.mode === "place") this.renderPlace();
    else this.renderRemove();
  }

  private renderMenu() {
    const g = this.g, ctx = g.ctx, t = g.t;
    shade(ctx, "rgba(0,0,0,0.55)");
    panel(ctx, 6, 6, 308, 166);
    label(ctx, "Build", 14, 12, UI.title, "left", { bold: true });
    label(ctx, `${this.list.length} of ${this.all.length} plans`, 297, 12, UI.dim, "right");
    // tabs
    let x = GX;
    TABS.forEach((tb, i) => {
      const w = Math.ceil(labelW(tb.name, { case: "title" })) + 9, sel = i === this.tab;
      frame(ctx, x, 22, w, 11, sel ? "#2a2430" : "#100e12", sel ? "#9a8c66" : "#2a2630", sel ? "#e8d8a8" : "#3a3540");
      label(ctx, tb.name, x + 4, 25, sel ? UI.title : UI.mid, "left", { case: "title" });
      this.spots.add(`tab:${i}`, { x, y: 22, w, h: 11 }, { click: () => { this.search.active = false; this.setTab(i); } });
      x += w + 3;
    });
    frame(ctx, 267, 22, 39, 11, "#1a1210", "#5a3a2a", "#7a5a3a");
    hints(ctx, "X REMOVE", 286.5, 25, UI.amber, "center");
    this.spots.add("remove", { x: 267, y: 22, w: 39, h: 11 }, { click: () => { this.search.active = false; this.toRemove(); } });
    // search, sort, filter
    this.search.draw(ctx, GX, 37, 134, t, "/ SEARCH");
    this.spots.add("search", { x: GX, y: 37, w: 134, h: 11 }, { click: () => this.startSearch() });
    if (this.search.value) {
      // a filter in force: a small x to clear it
      frame(ctx, GX + 124, 38, 9, 9, "#1a1210", "#5a3a2a", "#7a5a3a");
      ctx.fillStyle = "#f0b050";
      for (let i = 0; i < 5; i++) { ctx.fillRect(GX + 126 + i, 40 + i, 1, 1); ctx.fillRect(GX + 130 - i, 40 + i, 1, 1); }
      this.spots.add("clear", { x: GX + 123, y: 37, w: 11, h: 11 }, { click: () => this.clearSearch() });
    }
    frame(ctx, 152, 37, 56, 11, "#100e12", "#2a2630", "#3a3540");
    hints(ctx, [["O", `Sort: ${SORT_NAMES[this.sort].toLowerCase()}`]], 156, 40, UI.mid, "left", 50);
    frame(ctx, 212, 37, 94, 11, "#100e12", this.affordableOnly ? "#4a6a40" : "#2a2630", "#3a3540");
    hints(ctx, [["G", ""]], 216, 40, UI.dim);
    ctx.fillStyle = this.affordableOnly ? UI.ok : "#2a2630"; ctx.fillRect(224, 40, 5, 5);
    label(ctx, "CAN BUILD ONLY", 233, 40, this.affordableOnly ? UI.ok : UI.mid);
    this.spots.add("sort", { x: 152, y: 37, w: 56, h: 11 }, { click: () => { this.search.active = false; this.cycleSort(); } });
    this.spots.add("filter", { x: 212, y: 37, w: 94, h: 11 }, { click: () => { this.search.active = false; this.toggleFilter(); } });
    this.spots.add("grid", { x: GX, y: GY, w: COLS * PITCH + 2, h: ROWS * PITCH - 2 }, { wheel: (d) => this.wheelGrid(d) });
    // grid
    for (let i = 0; i < COLS * ROWS; i++) {
      const idx = this.scroll * COLS + i, e = this.list[idx];
      const cx = GX + (i % COLS) * PITCH, cy = GY + Math.floor(i / COLS) * PITCH, sel = idx === this.cursor && !!e;
      frame(ctx, cx, cy, CELL, CELL, sel ? "#221d26" : "#100e12", sel ? selEdge(t) : "#2a2630", sel ? "#e8d8a8" : "#3a3540");
      if (!e) continue;
      const s = recipeSprite(e.recipe);
      if (s) drawFitted(ctx, s, cx + CELL / 2, cy + CELL / 2, CELL - 4, e.status === "unknown" ? 0.18 : 1);
      if (e.status === "unknown") label(ctx, "?", cx + 9, cy + 8, UI.mid);
      if (e.status === "cost") { ctx.fillStyle = "#c04a3a"; ctx.fillRect(cx + CELL - 5, cy + 3, 2, 2); }
      if (this.favorites.has(e.id)) { ctx.fillStyle = UI.gold; ctx.fillRect(cx + 3, cy + 3, 2, 2); }
      this.spots.add(`plan:${idx}`, { x: cx, y: cy, w: CELL, h: CELL }, {
        click: () => { this.search.active = false; this.point(idx); },
        double: () => { this.point(idx); this.pick(); },
        right: () => { this.point(idx); this.toggleFavorite(); },
        wheel: (d) => this.wheelGrid(d),
      });
    }
    if (!this.list.length) label(ctx, "NO MATCHING PLANS", GX + (COLS * PITCH - 2) / 2, GY + 50, UI.dim, "center");
    // scrollbar
    const rowsTotal = Math.ceil(this.list.length / COLS);
    if (rowsTotal > ROWS) {
      const h = ROWS * PITCH - 2, bh = Math.max(6, Math.round(h * ROWS / rowsTotal)), by = GY + Math.round((h - bh) * this.scroll / (rowsTotal - ROWS));
      ctx.fillStyle = "#2a2630"; ctx.fillRect(GX + COLS * PITCH, GY, 2, h);
      ctx.fillStyle = "#8a8392"; ctx.fillRect(GX + COLS * PITCH, by, 2, bh);
    }
    this.renderDetail(this.list[this.cursor]);
    const keys: HintButton[] = this.search.active
      ? [["", "TYPE TO SEARCH"], ["ARROWS", "MOVE"], ["ENTER", "DONE", () => this.endSearch()], ["ESC", "CLEAR", () => this.clearSearch()]]
      : [
        ["E", "SELECT", () => this.pick()], ["Q/R", "TAB"], ["/", "SEARCH", () => this.startSearch()], ["O", "SORT", () => this.cycleSort()],
        ["G", "FILTER", () => this.toggleFilter()], ["F", "FAVORITE", () => this.toggleFavorite()], ["X", "REMOVE", () => this.toRemove()], ["ESC", "CLOSE", () => this.close()],
      ];
    hintButtons(ctx, this.spots, "keys", keys, 160, 164, UI.dim, "center", 300);
    closeButton(ctx, this.spots, 301, 10, () => this.close());
    this.spots.glow(ctx, g);
    g.renderNote(174);
  }

  private renderDetail(e: CatalogEntry | undefined) {
    const ctx = this.g.ctx;
    frame(ctx, DX, DY, DW, DH, "#0e0c10");
    if (!e) { label(ctx, "NOTHING SELECTED", DX + DW / 2, DY + 50, UI.dim, "center"); return; }
    const r = e.recipe, locked = e.status === "unknown";
    frame(ctx, DX + 4, DY + 4, 36, 36, "#100e12", "#2a2630", "#3a3540");
    const s = recipeSprite(r);
    if (s) drawFitted(ctx, s, DX + 22, DY + 22, 32, locked ? 0.2 : 1);
    if (locked) label(ctx, "?", DX + 21, DY + 20, UI.mid);
    const tx = DX + 44;
    label(ctx, clipLabel(r.name, DW - 48, { case: "title", bold: true }), tx, DY + 6, locked ? UI.mid : UI.title, "left", { case: "raw", bold: true });
    label(ctx, categoryName(r.category), tx, DY + 14, UI.mid);
    label(ctx, placeRule(r) === "wall" ? "HANGS ON A WALL" : "STANDS ON FLOOR", tx, DY + 22, UI.dim);
    const fav = this.favorites.has(e.id);
    label(ctx, fav ? "* Favorite" : "+ Favorite", tx, DY + 30, fav ? UI.gold : UI.dim);
    this.spots.add("favorite", { x: tx - 1, y: DY + 29, w: 46, h: 8 }, { click: () => this.toggleFavorite() });
    flow(r.desc, DW - 8, 3).forEach((l, i) => label(ctx, l, DX + 4, DY + 44 + i * 8, locked ? UI.lock : "#b8ac90", "left", { case: "raw" }));
    ctx.fillStyle = "#2a2630"; ctx.fillRect(DX + 4, DY + 69, DW - 8, 1);
    label(ctx, "COST", DX + 4, DY + 73, UI.dim);
    label(ctx, "CARRIED", DX + DW - 4, DY + 73, UI.dim, "right");
    e.lines.slice(0, 3).forEach((l, i) => {
      const y = DY + 81 + i * 7, enough = l.have >= l.need;
      label(ctx, clipText(`${l.need} ${titled(ITEM_NAMES[l.item])}`, DW - 30), DX + 4, y, locked ? UI.lock : UI.text);
      label(ctx, String(l.have), DX + DW - 4, y, locked ? UI.lock : enough ? UI.ok : UI.bad, "right");
    });
    const status = e.status === "ok" ? "READY - E TO PLACE" : entryReason(e);
    label(ctx, clipText(status, DW - 8), DX + 4, DY + DH - 8, e.status === "ok" ? UI.ok : e.status === "cost" ? UI.bad : UI.mid);
    this.spots.add("place", { x: DX + 2, y: DY + DH - 10, w: DW - 4, h: 9 }, { click: () => this.pick() });
  }

  /** The two world tools' key line, as buttons. */
  private toolHints(verb: string, other: string): HintButton[] {
    return [
      ["E", verb, () => this.confirm()], ["ARROWS", "MOVE"], ["T", `REPEAT: ${this.repeat ? "ON" : "OFF"}`, () => this.toggleRepeat()],
      ["B", "MENU", () => this.toMenu()], ["X", other, () => this.swapTool()], ["ESC", "DONE", () => this.close()],
    ];
  }

  /** Top bar for the two world tools (and the spots under them: the world takes the click wherever the bar is not). */
  private bar(l1: string, l2: string, l2col: string, l3: readonly HintButton[]) {
    const ctx = this.g.ctx;
    const e = screenEdge();
    this.spots.add("world", { x: e.l, y: e.t, w: e.r - e.l, h: e.b - e.t }, { click: () => this.clickWorld(), right: () => this.toMenu(), glow: false });
    this.spots.add("bar", { x: e.l, y: e.t, w: e.r - e.l, h: 30 }, { glow: false });
    occlude(ctx, e.l, e.t, e.r - e.l, 30);
    ctx.fillStyle = "rgba(8,7,10,0.85)"; ctx.fillRect(e.l, e.t, e.r - e.l, 30);
    label(ctx, clipLabel(l1, 312, { bold: true }), e.cx, e.t + 3, UI.title, "center", { case: "raw", bold: true });
    label(ctx, clipText(l2, 312), e.cx, e.t + 12, l2col, "center");
    hintButtons(ctx, this.spots, "tool", l3, e.cx, e.t + 21, UI.dim, "center", 312);
    this.spots.glow(ctx, this.g);
  }
  private reachOutline(col: string) {
    const g = this.g, ctx = g.wctx, t = actorTile(g.pl);
    const camX = Math.round(g.cam.x), camY = Math.round(g.cam.y);
    const x = (t.tx - BUILD_REACH) * TS - camX, y = (t.ty - BUILD_REACH) * TS - camY, s = (BUILD_REACH * 2 + 1) * TS;
    ctx.fillStyle = col;
    for (let i = 0; i < s; i += 4) { ctx.fillRect(x + i, y, 2, 1); ctx.fillRect(x + i, y + s - 1, 2, 1); ctx.fillRect(x, y + i, 1, 2); ctx.fillRect(x + s - 1, y + i, 1, 2); }
  }
  private box(x0: number, y0: number, w: number, h: number, fill: string, edge: string) {
    const ctx = this.g.wctx;
    ctx.fillStyle = fill; ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = edge; ctx.fillRect(x0, y0, w, 1); ctx.fillRect(x0, y0 + h - 1, w, 1); ctx.fillRect(x0, y0, 1, h); ctx.fillRect(x0 + w - 1, y0, 1, h);
  }

  private renderPlace() {
    const g = this.g, id = this.recipe!, r = RECIPES[id], c = this.cur, ctx = g.wctx;
    const ok = placement(g.world, g.pl, g.area, id, c.tx, c.ty);
    const camX = Math.round(g.cam.x), camY = Math.round(g.cam.y);
    const pulse = 0.25 + 0.12 * Math.sin(g.t * 6);
    const fill = ok.ok ? `rgba(90,220,120,${pulse})` : `rgba(230,70,70,${pulse})`, edge = ok.ok ? "#7ae08a" : "#e05a5a";
    this.reachOutline("rgba(216,207,168,0.35)");
    if (placeRule(r) === "wall") {
      // Every wall face in reach that could take it, so the rule reads at a glance.
      const t = actorTile(g.pl);
      ctx.fillStyle = "rgba(122,224,138,0.55)";
      for (let ty = t.ty - BUILD_REACH; ty <= t.ty + BUILD_REACH; ty++)
        for (let tx = t.tx - BUILD_REACH; tx <= t.tx + BUILD_REACH; tx++)
          if ((tx !== c.tx || ty !== c.ty) && siteFor(g.world, g.area, id, tx, ty).ok) ctx.fillRect(tx * TS - camX + 3, ty * TS - camY + TS - 2, TS - 6, 2);
      // The face it would hang on: the wall tile, with an arrow showing it faces the floor below.
      const x = c.tx * TS - camX, y = c.ty * TS - camY;
      this.box(x, y, TS, TS, fill, edge);
      ctx.fillStyle = edge; ctx.fillRect(x + 2, y + TS - 2, TS - 4, 2);
      ctx.fillRect(x + 7, y + TS + 1, 2, 2); ctx.fillRect(x + 6, y + TS + 3, 4, 1); ctx.fillRect(x + 7, y + TS + 4, 2, 1);
    } else {
      const fp = footprint(r, c.tx, c.ty);
      this.box(Math.round(fp[0] - camX), Math.round(fp[1] - camY), Math.round(fp[2] - fp[0]), Math.round(fp[3] - fp[1]), fill, edge);
    }
    const s = recipeSprite(r);
    if (s) { const a = recipeAnchor(id, c.tx, c.ty, g.area); ctx.globalAlpha = ok.ok ? 0.65 : 0.4; ctx.drawImage(s.a, Math.round(a.x - s.ax - camX), Math.round(a.y - s.ay - camY)); ctx.globalAlpha = 1; }
    const cost = r.cost.map((k) => `${k.n} ${ITEM_NAMES[k.item]} (${countOf(g, k.item)})`).join("  ");
    this.bar(`BUILD ${r.name}: ${cost}`, ok.ok ? (placeRule(r) === "wall" ? "READY - HANGS ON THIS WALL FACE" : "READY") : BLOCK_TEXT[ok.reason], ok.ok ? UI.ok : UI.bad,
      this.toolHints("PLACE", "REMOVE"));
    g.renderNote(screenEdge().b - 10);
  }

  private renderRemove() {
    const g = this.g, ctx = g.wctx, c = this.cur;
    const camX = Math.round(g.cam.x), camY = Math.round(g.cam.y);
    this.reachOutline("rgba(240,176,80,0.35)");
    const target = deconTargetAt(g.area, c.tx, c.ty);
    const chk = deconstructCheck(g.world, g.pl, g.area, target?.id);
    // Corner brackets on everything in view that can be taken apart.
    const blink = 0.55 + 0.35 * Math.sin(g.t * 5);
    for (const p of g.area.propsIn(camX - 32, camY - 16, camX + g.vw + 32, camY + g.vh + 48)) {
      if (!isDeconstructable(p)) continue;
      const b = spriteBounds(p);
      ctx.globalAlpha = p === target ? 1 : blink * 0.7;
      brackets(ctx, b.x - camX - 1, b.y - camY - 1, b.w + 2, b.h + 2, p === target && chk.ok ? "#ffd070" : "#f0a040");
      ctx.globalAlpha = 1;
    }
    const x = c.tx * TS - camX, y = c.ty * TS - camY;
    const pulse = 0.2 + 0.1 * Math.sin(g.t * 6);
    this.box(x, y, TS, TS, chk.ok ? `rgba(240,170,60,${pulse})` : `rgba(230,70,70,${pulse * 0.8})`, chk.ok ? "#f0b050" : target ? "#e05a5a" : "#8a8392");
    if (target && !chk.ok) { const b = spriteBounds(target); this.box(b.x - camX - 1, b.y - camY - 1, b.w + 2, b.h + 2, "rgba(230,70,70,0.15)", "#e05a5a"); }
    const hints = this.toolHints("TAKE APART", "BUILD");
    if (chk.ok) this.bar(`TAKE APART ${propLabel(chk.prop)}`, `REFUND ${costText(chk.refund)}`, UI.ok, hints);
    else if (target && chk.reason === "reach") this.bar(`TAKE APART ${propLabel(target)}`, `${DECON_TEXT.reach} - REFUND ${costText(salvageOf(target) ?? [])}`, UI.bad, hints);
    else this.bar(target ? propLabel(target) : "TAKE APART", chk.ok ? DECON_TEXT.none : deconMessage(chk), target ? UI.bad : UI.mid, hints);
    g.renderNote(screenEdge().b - 10);
  }
}

const countOf = (g: UiHost, item: Cost["item"]) => g.pl.inventory.reduce((s, x) => s + (x?.item === item ? x.n : 0), 0);

/** World-space bounds of a prop's current sprite (or its tile if it has none). */
function spriteBounds(p: PropInst) {
  const def = propDef(p.kind);
  const alt = def.alt === "lit" ? !!p.lit : def.alt === "taken" ? p.taken : p.open;
  const s = propSprite(p.kind, p.v, alt);
  if (!s) { const t = propTile(p); return { x: t.tx * TS, y: t.ty * TS, w: TS, h: TS }; }
  return { x: Math.round(p.x - s.ax), y: Math.round(p.y - s.ay), w: s.a.width, h: s.a.height };
}

function brackets(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) {
  ctx.fillStyle = col;
  const k = 3;
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w - 1, y, -1, 1], [x, y + h - 1, 1, -1], [x + w - 1, y + h - 1, -1, -1]]) {
    ctx.fillRect(sx > 0 ? cx : cx - k + 1, cy, k, 1);
    ctx.fillRect(cx, sy > 0 ? cy : cy - k + 1, 1, k);
  }
}
