// Station screen: an overlay opened when the golem uses a work station (the
// `useStation` effect emits `openStation`; the host pushes this screen). One
// screen serves every station, and what makes it the crafting bench, the
// smelter or the anvil is data (content/crafting.ts: STATIONS): its title, the
// station's own sprite in the header, its accent, the word on its action
// button, what it says while the craft is unknown, and its tabs.
//
//   crafting bench   one list: planks, cut stone, runes, hafted tools
//   core bench       one list: golem cores, each of which takes energy (CARVE)
//   smelter          one list: ore and a wood fire into ingots (SMELT)
//   anvil            four tabs (Q / R, or 1-4): FORGE tool heads, REPAIR rusted
//                    ones, MODIFY (temper) a head or a tool, set or unset RUNES
//
// Recipes are a grid of item icons, so the list stays readable as it grows, with
// a search box (name, product, ingredient or tool) and a "can make" filter above
// it. The panel beside it names the chosen recipe: description, ingredients
// against what the golem has (and the tools it must carry, which are never used
// up), and the action button, which calls orderCraft. That starts a craft task
// and closes the screen so the golem can work at the station; when the work is
// done the host reopens the screen (`pending` / `resume`) with the tab, search,
// selection and focus where they were. Ingredients come from the pack plus
// nearby storage; tools stay carried. Rows come from content/crafting.ts; a row
// that works on a piece (CraftRecipe.work) is listed only while that piece is
// at hand.
//
// Keys: movement keys walk the grid, E (twice) crafts, / or T types a search
// (Enter keeps it, Esc clears it), G toggles "can make", Q / R change tabs.
// Mouse: click a tab or an icon, click the action button (or double-click the
// icon) to make it, wheel over the grid to scroll, click the search box or the
// filter, x or the ESC hint to close.
//
// Until the golem knows the craft (StationDef.requires) the same layout opens
// greyed out: no plans are listed or readable and the button is dead.
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, clipText, TextField, nav, tabStep, hintButtons, closeButton, type HintButton } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { ITEM_NAMES } from "../content/items";
import { STATIONS, isStation, type StationDef, type StationTab } from "../content/crafting";
import { craftList, craftLocked, craftLockedText, craftReason, matchesRecipe, orderCraft, type CraftEntry } from "../sim/crafting";
import { itemIcon } from "../art/items";
import { propSprite } from "../art/props";
import { ENERGY_UI, drawMana } from "../ui/energyIcon";
import { label, clipLabel, wrapLabel, flow, hints, titled, shade, thin } from "../ui/text";
import { clamp } from "../util";

const PX = 8, PY = 3, PW = 304, PH = 168;
/** Top of the body (search box and detail panel), and its bottom edge. */
const TOP = PY + 22, BOTTOM = PY + PH - 12;
// the icon grid
const LX = PX + 8, CELL = 22, PITCH = 24, COLS = 6, GW = COLS * PITCH - 2;
// the search box and the filter toggle share the grid's width (and its scrollbar's)
const SW = 96, FX = LX + SW + 4, FW = GW + 4 - SW - 4;
const DX = LX + GW + 9, DW = PX + PW - 8 - DX;
/** The tab strip's height (and the gap under it), for stations that have tabs. */
const TAB_H = 11, TAB_GAP = 2;

/** The icon a recipe is picked by: what it makes, or for taking apart, what is taken apart. */
const recipeIcon = (e: CraftEntry) => itemIcon(e.recipe.mode === "deconstruct" ? e.recipe.inputs[0].item : e.recipe.output.item).a;

export class CraftingUi {
  readonly screen: Screen;
  station = "crafting";
  /** The station prop that was used: the golem works at it, and the craft effect checks it is still there. */
  propId: string | null = null;
  /** A craft was ordered: the host reopens the screen once the work is done (see resume). */
  pending = false;
  /** The open tab (stations with tabs). */
  tab = 0;
  cursor = 0;
  scroll = 0;
  /** Focus: the recipe grid, or the action button. */
  focus: "list" | "button" = "list";
  /** The golem doesn't know the craft: the screen is greyed out and lists nothing. */
  locked = false;
  /** The search box. What is typed filters the open tab (and the counts on the other tabs). */
  readonly search = new TextField(18);
  /** Only list what can be made right now. */
  canMakeOnly = false;
  private list: CraftEntry[] = [];
  /** The recipe under the cursor, so it stays chosen while the list around it changes. */
  private selected: string | null = null;
  private readonly spots = new HotSpots();

  constructor(private g: UiHost) {
    this.screen = { id: "crafting", opaque: false, t: 0, update: () => this.update(), render: () => this.render() };
  }

  /** What this station is (data). An unknown station id reads as the bench. */
  get def(): StationDef { return STATIONS[isStation(this.station) ? this.station : "crafting"]; }
  get tabs(): readonly StationTab[] { return this.def.tabs ?? []; }
  /** The recipes the grid shows now: the open tab, searched and filtered. */
  get entries(): readonly CraftEntry[] { return this.list; }
  /** Top of the search box: under the tab strip if there is one. */
  private get top() { return TOP + (this.tabs.length ? TAB_H + TAB_GAP : 0); }
  /** Rows of icons that fit. */
  private get rows() { return Math.floor((BOTTOM - (this.top + 13) + (PITCH - CELL)) / PITCH); }

  open(station: string, propId: string) {
    this.station = station; this.propId = propId; this.focus = "list";
    this.tab = 0; this.cursor = 0; this.scroll = 0; this.selected = null;
    this.search.clear(); this.search.active = false;
    this.pending = false;
    this.refresh();
    // Open on the first tab that has something to do, so a rusted head brought to the anvil is not a tab away.
    if (!this.locked && this.tabs.length && !this.list.some((e) => e.status === "ok")) {
      const i = this.tabs.findIndex((t) => craftList(this.g.world, this.g.pl, this.station, this.propId, t.id).some((e) => e.status === "ok"));
      if (i > 0) { this.tab = i; this.refresh(); }
    }
    this.spots.reset();
    this.g.screens.push(this.screen);
    this.g.sfx.open();
  }

  /** The ordered work is done: back to the station's plans, tab, search, selection and focus as they were (if it still stands). */
  resume() {
    this.pending = false;
    if (!this.propId || !this.g.area.prop(this.propId)) return;
    this.refresh();
    this.spots.reset();
    this.g.screens.push(this.screen);
  }

  /** A tab's recipes as the search and the filter leave them. */
  private shown(tab: string | undefined) {
    return craftList(this.g.world, this.g.pl, this.station, this.propId, tab)
      .filter((e) => matchesRecipe(e, this.search.value) && (!this.canMakeOnly || e.status === "ok"));
  }

  private refresh() {
    this.locked = craftLocked(this.g.world, this.g.pl, this.station);
    this.tab = clamp(this.tab, 0, Math.max(0, this.tabs.length - 1));
    this.list = this.shown(this.tabs[this.tab]?.id);
    const at = this.list.findIndex((e) => e.recipe.id === this.selected);
    if (at >= 0) this.cursor = at;
    else {
      this.cursor = clamp(this.cursor, 0, Math.max(0, this.list.length - 1));
      // The chosen recipe is gone: never leave the button armed on a different one.
      if (this.selected) this.focus = "list";
    }
    this.selected = this.list[this.cursor]?.recipe.id ?? null;
    this.scrollTo();
    if (!this.list.length) this.focus = "list";
  }

  private scrollTo() {
    const row = Math.floor(this.cursor / COLS), rows = this.rows;
    if (row < this.scroll) this.scroll = row;
    if (row >= this.scroll + rows) this.scroll = row - rows + 1;
    this.scroll = clamp(this.scroll, 0, Math.max(0, Math.ceil(this.list.length / COLS) - rows));
  }

  private select(i: number) {
    this.cursor = i; this.selected = this.list[i]?.recipe.id ?? null;
    this.scrollTo();
  }

  /** Back to the first match (the search or the filter changed). */
  private rewind() {
    this.cursor = 0; this.scroll = 0; this.selected = null; this.focus = "list";
    this.refresh();
  }

  private startSearch() {
    if (this.locked) return;
    this.search.active = true; this.focus = "list";
    this.g.sfx.tone(520, 0.05, "triangle", 0.04);
  }
  /** Stop typing and keep the filter. */
  private endSearch() { this.search.active = false; this.g.sfx.tone(420, 0.05, "triangle", 0.04); }
  private clearSearch() { this.search.clear(); this.search.active = false; this.rewind(); }
  private toggleCanMake() {
    this.search.active = false; this.canMakeOnly = !this.canMakeOnly; this.rewind();
    this.g.sfx.tone(450, 0.04, "triangle", 0.04);
  }

  private setTab(i: number) {
    const n = this.tabs.length;
    if (!n) return;
    const next = ((i % n) + n) % n;
    if (next === this.tab) return;
    this.tab = next;
    this.g.sfx.tone(560, 0.05, "square", 0.025);
    this.rewind();
  }

  /** The word on the action button for a row: its own, else its tab's, else the station's. */
  private verb(e?: CraftEntry) { return e?.recipe.verb ?? this.tabs[this.tab]?.verb ?? this.def.verb; }

  /** Walk the grid. WASD only while not typing. */
  private moveGrid(letters: boolean) {
    const g = this.g, n = this.list.length;
    const keys = (arrow: string, letter: string) => (letters ? [arrow, letter] : [arrow]);
    const c = this.cursor;
    let next = c, moved = false;
    if (nav(g, ...keys("arrowleft", "a"))) { next = Math.max(0, next - 1); moved = true; }
    if (nav(g, ...keys("arrowright", "d"))) { next = Math.min(n - 1, next + 1); moved = true; }
    if (nav(g, ...keys("arrowup", "w"))) { if (next >= COLS) next -= COLS; moved = true; }
    if (nav(g, ...keys("arrowdown", "s"))) { next = Math.min(n - 1, next + COLS); moved = true; }
    if (!moved || !n) return;
    this.focus = "list";
    if (next !== c) { this.select(next); g.sfx.tone(500, 0.04, "square", 0.02); }
  }

  private update() {
    const g = this.g, s = this.search;
    this.refresh();
    if (s.active) {
      // Typing: letters go to the field, so none of them is a command; only the arrows browse.
      if (s.feed(g.typed)) { this.rewind(); g.sfx.tone(620, 0.02, "square", 0.015); }
      if (this.spots.update(g)) { if (g.screens.is("crafting")) this.refresh(); return; }
      if (g.hit("enter")) this.endSearch();
      else if (g.hit("escape")) this.clearSearch();
      else this.moveGrid(false);
      return;
    }
    if (g.hit("escape", "i", "tab", "b")) { g.screens.popToBase(); return; }
    if (this.spots.update(g)) { if (g.screens.is("crafting")) this.refresh(); return; }
    if (this.locked) {
      // Nothing to choose. Using it again just says why it is dark.
      if (g.hit("e", "enter", " ")) this.refuseLocked();
      return;
    }
    if (g.hit("/", "t")) { this.startSearch(); return; }
    if (g.hit("g")) this.toggleCanMake();
    if (this.tabs.length) {
      this.setTab(tabStep(g, this.tab, this.tabs.length));
      this.tabs.forEach((_, i) => { if (g.hit(String(i + 1))) this.setTab(i); });
    }
    this.moveGrid(true);
    if (g.hit("e", "enter", " ")) {
      if (this.list[this.cursor] && this.focus === "list") { this.focus = "button"; g.sfx.tone(420, 0.05, "triangle", 0.04); return; }
      this.craft();
    }
  }

  private refuseLocked() {
    const g = this.g;
    orderCraft(g.world, g.pl, this.station, ""); g.sfx.thud(); g.drainEvents();
  }

  /** Order the chosen plan. */
  private craft() {
    const g = this.g, e = this.list[this.cursor];
    if (!e) { g.sfx.thud(); return; }
    if (orderCraft(g.world, g.pl, this.station, e.recipe.id, this.propId)) {
      // The golem works at the station with the world running; the host reopens this screen after.
      this.pending = true;
      g.screens.popToBase();
    } else g.sfx.thud();
    g.drainEvents();
  }

  /** The mouse puts the cursor on a recipe. */
  private point(i: number) {
    if (i !== this.cursor) this.g.sfx.tone(500, 0.04, "square", 0.02);
    this.search.active = false; this.focus = "list";
    this.select(i);
  }

  /** The wheel scrolls the grid a row, taking the cursor along so it stays in view. */
  private wheelGrid(d: number) {
    const rows = this.rows, max = Math.max(0, Math.ceil(this.list.length / COLS) - rows), next = clamp(this.scroll + d, 0, max);
    if (next === this.scroll) return;
    this.scroll = next;
    const col = this.cursor % COLS, row = clamp(Math.floor(this.cursor / COLS), next, next + rows - 1);
    this.focus = "list";
    this.select(Math.min(this.list.length - 1, row * COLS + col));
  }

  // ---------------------------------------------------------------- render
  private render() {
    const g = this.g, ctx = g.ctx, t = g.t;
    this.refresh();
    const locked = this.locked, def = this.def, e = locked ? undefined : this.list[this.cursor];
    this.spots.begin();
    shade(ctx, "rgba(0,0,0,0.55)");
    panel(ctx, PX, PY, PW, PH);
    const art = propSprite(def.prop, 0, false);
    if (art) { ctx.globalAlpha = locked ? 0.4 : 1; ctx.drawImage(art.a, PX + 8, PY + 3, 16, 15); ctx.globalAlpha = 1; }
    label(ctx, def.name, PX + 28, PY + 8, locked ? UI.mid : def.accent, "left", { case: "title", bold: true });
    label(ctx, "PACK + NEARBY STORAGE", PX + PW - 17, PY + 8, UI.dim, "right");
    // the station's colour under the header: steady for the bench and the anvil, breathing like a fire for the smelter
    ctx.globalAlpha = locked ? 0.12 : this.station === "smelting" ? 0.4 + 0.2 * Math.sin(t * 5) : 0.3;
    ctx.fillStyle = def.accent; ctx.fillRect(PX + 8, PY + 19, PW - 16, 1);
    ctx.globalAlpha = 1;
    this.renderTabs();
    this.renderSearch();
    this.renderGrid();
    this.renderDetail(e);
    if (locked) {
      // Grey the whole station over, then say why on top of it.
      ctx.fillStyle = "rgba(34,32,40,0.5)"; ctx.fillRect(PX + 2, PY + 2, PW - 4, PH - 4);
      thin(ctx, PX + 2, PY + 2, PW - 4, PH - 4, 0.5);
      const why = flow([craftLockedText(this.station)], DW - 12, 3);
      why.forEach((l, i) => label(ctx, l, DX + DW / 2, this.top + 40 + i * 8, UI.mid, "center", { case: "raw" }));
      flow([def.lockedHint ?? ""], DW - 12, 3).forEach((l, i) => label(ctx, l, DX + DW / 2, this.top + 44 + (why.length + i) * 8, UI.dim, "center", { case: "raw" }));
    }
    const close = () => g.screens.popToBase();
    const esc: HintButton = ["ESC", "CLOSE", close];
    const keys: HintButton[] = locked ? [esc]
      : this.search.active ? [["", "TYPE TO SEARCH"], ["ARROWS", "MOVE"], ["ENTER", "DONE", () => this.endSearch()], ["ESC", "CLEAR", () => this.clearSearch()]]
      : [
        ["WASD", "CHOOSE"], ["E", this.verb(e), () => { this.focus = "button"; this.craft(); }], ["/", "SEARCH", () => this.startSearch()],
        ["G", "FILTER", () => this.toggleCanMake()], ...(this.tabs.length ? [["Q/R", "TAB"] as HintButton] : []), esc,
      ];
    hintButtons(ctx, this.spots, "keys", keys, 160, PY + PH - 9, UI.dim, "center", PW - 16);
    closeButton(ctx, this.spots, PX + PW - 13, PY + 5, close);
    this.spots.glow(ctx, g);
    g.renderNote(PY + PH + 4);
  }

  private renderTabs() {
    const ctx = this.g.ctx, tabs = this.tabs;
    if (!tabs.length) return;
    const tw = Math.floor((PW - 16) / tabs.length);
    tabs.forEach((tb, i) => {
      const x = PX + 8 + i * tw, on = i === this.tab && !this.locked;
      // while searching or filtering, a tab with nothing to show goes quiet
      const n = this.locked ? 0 : this.shown(tb.id).length;
      frame(ctx, x, TOP, tw - 2, TAB_H, on ? "#221d26" : "#0e0c10", on ? this.def.accent : "#2a2630", on ? "#3a3540" : "#1c1a20");
      hints(ctx, [[String(i + 1), tb.name]], x + (tw - 2) / 2, TOP + 3, on ? UI.title : n ? UI.text : UI.dim, "center", tw - 6, { alpha: on || n ? 1 : 0.5 });
      if (!this.locked) this.spots.add(`tab:${i}`, { x, y: TOP, w: tw - 2, h: TAB_H }, { click: () => { this.search.active = false; this.setTab(i); } });
    });
  }

  private renderSearch() {
    const ctx = this.g.ctx, y = this.top, on = this.canMakeOnly && !this.locked;
    this.search.draw(ctx, LX, y, SW, this.g.t, "/ SEARCH");
    if (!this.locked) this.spots.add("search", { x: LX, y, w: SW, h: 11 }, { click: () => this.startSearch() });
    if (this.search.value) {
      // a search in force: a small x to clear it
      const x = LX + SW - 10;
      frame(ctx, x, y + 1, 9, 9, "#1a1210", "#5a3a2a", "#7a5a3a");
      ctx.fillStyle = "#f0b050";
      for (let i = 0; i < 5; i++) { ctx.fillRect(x + 2 + i, y + 3 + i, 1, 1); ctx.fillRect(x + 6 - i, y + 3 + i, 1, 1); }
      this.spots.add("clear", { x: x - 1, y, w: 11, h: 11 }, { click: () => this.clearSearch() });
    }
    frame(ctx, FX, y, FW, 11, "#100e12", on ? "#4a6a40" : "#2a2630", "#3a3540");
    ctx.fillStyle = on ? UI.ok : "#2a2630"; ctx.fillRect(FX + 3, y + 3, 5, 5);
    label(ctx, "CAN MAKE", FX + 11, y + 3, on ? UI.ok : UI.mid);
    if (!this.locked) this.spots.add("filter", { x: FX, y, w: FW, h: 11 }, { click: () => this.toggleCanMake() });
  }

  private renderGrid() {
    const ctx = this.g.ctx, t = this.g.t, rows = this.rows, gy = this.top + 13, gh = rows * PITCH - 2;
    const locked = this.locked;
    if (!locked) this.spots.add("grid", { x: LX, y: gy, w: GW, h: gh }, { wheel: (d) => this.wheelGrid(d) });
    for (let i = 0; i < COLS * rows; i++) {
      const idx = this.scroll * COLS + i, e = locked ? undefined : this.list[idx];
      const x = LX + (i % COLS) * PITCH, y = gy + Math.floor(i / COLS) * PITCH, sel = !!e && idx === this.cursor;
      const ok = e?.status === "ok";
      // slots with something in them are lighter than empty ones, so dark iron still reads
      frame(ctx, x, y, CELL, CELL, sel ? "#4a4256" : ok ? "#2c3a2e" : e ? "#2e2a36" : "#0e0c10",
        sel ? (this.focus === "list" ? selEdge(t) : "#7a6e54") : ok ? "#4a6a40" : e ? "#46404e" : "#1c1a20",
        sel ? "#e8d8a8" : ok ? "#5e8452" : e ? "#58505f" : "#242128");
      if (!e) continue;
      const unknown = e.status === "unknown";
      ctx.globalAlpha = unknown ? 0.18 : ok ? 1 : 0.8;
      ctx.drawImage(recipeIcon(e), x + 3, y + 3);
      ctx.globalAlpha = 1;
      if (unknown) label(ctx, "?", x + CELL / 2, y + 9, UI.mid, "center");
      else {
        // can't be made right now: a red pip (as in the build menu)
        if (!ok) { ctx.fillStyle = "#e0604a"; ctx.fillRect(x + CELL - 5, y + 3, 2, 2); }
        // taking apart: an amber minus; a batch: how many it makes
        if (e.recipe.mode === "deconstruct") { ctx.fillStyle = UI.amber; ctx.fillRect(x + 3, y + 4, 5, 1); }
        else if (e.recipe.output.n > 1) label(ctx, String(e.recipe.output.n), x + CELL - 3, y + 14, UI.title, "right", { case: "raw", bold: true });
      }
      this.spots.add(`cell:${idx}`, { x, y, w: CELL, h: CELL }, {
        click: () => this.point(idx), double: () => { this.point(idx); this.focus = "button"; this.craft(); }, wheel: (d) => this.wheelGrid(d),
      });
    }
    const total = Math.ceil(this.list.length / COLS);
    if (!locked && total > rows) {
      const bh = Math.max(6, Math.round(gh * rows / total)), by = gy + Math.round((gh - bh) * this.scroll / (total - rows));
      ctx.fillStyle = "#2a2630"; ctx.fillRect(LX + GW + 2, gy, 2, gh);
      ctx.fillStyle = "#8a8392"; ctx.fillRect(LX + GW + 2, by, 2, bh);
    }
  }

  /** The panel beside the grid: the chosen recipe by name, what it needs, and the button. */
  private renderDetail(e: CraftEntry | undefined) {
    const g = this.g, ctx = g.ctx, t = g.t, y = this.top, h = BOTTOM - y, locked = this.locked;
    frame(ctx, DX, y, DW, h, "#0e0c10");
    if (locked) {
      // The button is drawn dead, so the layout is the same.
      frame(ctx, DX + 4, y + h - 15, DW - 8, 12, "#16131a", "#2a2630", "#3a3540");
      label(ctx, this.verb(), DX + DW / 2, y + h - 11, UI.dim, "center", { bold: true });
      this.spots.add("make", { x: DX + 4, y: y + h - 15, w: DW - 8, h: 12 }, { click: () => this.refuseLocked() });
      return;
    }
    if (!e) {
      const filtered = !!this.search.value || this.canMakeOnly;
      const lines = filtered ? ["NO MATCHES."] : this.tabs[this.tab]?.empty ?? ["NO PLANS."];
      flow(lines, DW - 12, 4).forEach((l, i) => label(ctx, l, DX + DW / 2, y + 40 + i * 9, i ? UI.dim : UI.mid, "center", { case: "raw" }));
      return;
    }
    const r = e.recipe, unknown = e.status === "unknown", name = (id: keyof typeof ITEM_NAMES) => titled(ITEM_NAMES[id]);
    // the icon, twice its size, and the name beside it
    frame(ctx, DX + 4, y + 4, 36, 36, "#100e12", "#2a2630", "#3a3540");
    ctx.globalAlpha = unknown ? 0.18 : 1;
    ctx.drawImage(recipeIcon(e), DX + 6, y + 6, 32, 32);
    ctx.globalAlpha = 1;
    const tx = DX + 44, tw = DW - 47;
    const title = unknown ? ["???"] : wrapLabel(titled(r.name), tw - 8, { case: "raw" });
    if (title.length > 2) title.splice(1, title.length, title.slice(1).join(" "));
    title.forEach((l, i) => label(ctx, clipLabel(l, tw, { case: "raw", bold: true }), tx, y + 7 + i * 8, unknown ? UI.mid : UI.title, "left", { case: "raw", bold: true }));
    const my = y + 9 + title.length * 8;
    if (!unknown) {
      label(ctx, clipText(`Makes ${r.output.n} ${name(r.output.item)}`, tw), tx, my, UI.mid);
      const also = (r.also ?? []).map((x) => `${x.n} ${name(x.item)}`).join(", ");
      if (also) label(ctx, clipText(`and ${also}`, tw), tx, my + 7, UI.mid);
      flow(r.desc, DW - 8, 3).forEach((l, i) => label(ctx, l, DX + 4, y + 44 + i * 7, "#b8ac90", "left", { case: "raw" }));
    }
    ctx.fillStyle = "#2a2630"; ctx.fillRect(DX + 4, y + 66, DW - 8, 1);
    // one row each: the materials against what is at hand, then the tools (carried, never used up)
    // (the last row is energy, if the recipe takes some from the golem's core: a drop of mana for its icon)
    type Need = { item?: Parameters<typeof itemIcon>[0]; text: string; state: string; ok: boolean };
    const need: Need[] = unknown ? [] : [
      ...e.lines.map((l) => ({ item: l.item, text: `${l.need} ${name(l.item)}`, state: `have ${l.have}`, ok: l.have >= l.need })),
      ...e.tools.map((tl) => ({ item: tl.item, text: name(tl.item), state: tl.have ? "carried" : "missing", ok: tl.have })),
      ...(e.energy ? [{ text: `${e.energy.need} Energy`, state: `have ${Math.floor(e.energy.have)}`, ok: e.energy.have + 1e-9 >= e.energy.need }] : []),
    ];
    const by = y + h - 15, pitch = Math.min(16, Math.floor((by - (y + 68)) / Math.max(1, need.length)));
    need.forEach((n, i) => {
      const ry = y + 68 + i * pitch;
      if (n.item) ctx.drawImage(itemIcon(n.item).a, DX + 4, ry + Math.floor((pitch - 16) / 2));
      else drawMana(ctx, DX + 9, ry + Math.floor((pitch - 7) / 2), n.ok ? ENERGY_UI.fill : ENERGY_UI.dim);
      const ty = ry + Math.floor((pitch - 5) / 2);
      label(ctx, clipText(n.text, DW - 56), DX + 23, ty, UI.text);
      label(ctx, n.state, DX + DW - 4, ty, n.ok ? UI.ok : UI.bad, "right");
    });
    // the action button, which says why when it can't
    const can = e.status === "ok", foc = this.focus === "button";
    frame(ctx, DX + 4, by, DW - 8, 12, can ? (foc ? "#2c4226" : "#1e2a1c") : "#16131a", foc ? selEdge(t) : can ? "#4a6a40" : "#2a2630", foc ? "#e8d8a8" : "#3a3540");
    label(ctx, clipText(can ? this.verb(e) : craftReason(e), DW - 12), DX + DW / 2, by + 4, can ? UI.ok : UI.bad, "center", { bold: can });
    this.spots.add("make", { x: DX + 4, y: by, w: DW - 8, h: 12 }, { click: () => { this.search.active = false; this.focus = "button"; this.craft(); } });
  }
}
