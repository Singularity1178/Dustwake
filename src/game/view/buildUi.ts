// The build interface (RimWorld's architect menu). Everything on the play screen that gives building orders:
//
//   - the BUILD window on the management rail (view/menuRail.ts): the plans by category, with search, sort, the "can
//     build only" filter and favorites, the picked plan's needs, and the Remove tool,
//   - the tool in hand. A click on a plan takes it up; then every click on the map sets a blueprint down there, any
//     distance off. Remove calls blueprints off and marks things to be taken apart. A right-click or Esc puts it away,
//   - a card with everything about the plan under the pointer, and over the blueprint the golem is at, what it lacks.
//
// Part of the high-resolution HUD (view/hudHi.ts): the world runs on, the golem keeps walking and working, and it takes
// the mouse only, except while the search field is being typed in (Game.updatePlay asks `typing`). What it shows on the
// map is view/buildOverlay.ts. It changes the world only through sim/commands.ts: orderBlueprint, orderRemove and orderRemoveWall.
import type { Game } from "../game";
import { THEME, inside, type Rect } from "../ui/gui";
import { drawText2, drawText2B, textWidth2, clipText2, wrapText2, fitsFont2, CELL_H2, LINE_H2 } from "../ui/font2";
import { sentence, titled } from "../ui/text";
import { keyLabel } from "../ui/settings";
import { BUILD_CATEGORIES, RECIPES, categoryName, isBlueprint, placeRule, planOf, turns, type Cost, type Recipe } from "../content/build";
import { turned, type Side } from "../content/facing";
import { TS, WALL_RISE } from "../content/tiles";
import { ITEM_NAMES } from "../content/items";
import { PROPS } from "../content/props";
import { PROP_NAMES } from "../content/propNames";
import type { PropInst } from "../world/area";
import { SORT_KEYS, SORT_NAMES, TAB_ALL, TAB_FAV, catalogEntries, entryReason, queryCatalog, type CatalogEntry, type SortKey } from "../sim/catalog";
import { BLOCK_TEXT, DECON_TEXT, deconMessage, deconTargetAt, fitting, hungOnTile, isRemovable, oldWallAt, placement, removeCheck, siteFor } from "../sim/build";
import { putIn, unitsCarried } from "../sim/construct";
import { countItem } from "../sim/inventory";
import { orderBlueprint, orderRemove, orderRemoveWall } from "../sim/commands";
import { recipeSprite } from "../art/blueprints";
import { itemIcon } from "../art/items";
import type { Sprite } from "../util";
import { BASE_W, BASE_H } from "./zoom";
import { scrollBar } from "./listKit";
import { spriteBounds } from "./buildOverlay";

/** What the pointer does on the map. */
export type BuildTool = { kind: "place"; recipe: string } | { kind: "remove" };
/** A tile of the map. */
interface Spot { tx: number; ty: number }

const TABS: readonly { id: string; name: string }[] = [
  { id: TAB_ALL, name: "All" }, { id: TAB_FAV, name: "Favorites" }, ...BUILD_CATEGORIES.map((c) => ({ id: c.id, name: sentence(c.name) })),
];
/** Logical px of the hi layer: the column of categories, a plan's cell and its pitch, the picked plan's strip, the card. */
const COL = 50, CELL = 20, PITCH = 21, INFO_H = 34, BAR = 5, CARD_W = 152;
const SEARCH_MAX = 18;
const FAV_KEY = "dustwake.buildFavorites";

const STAR = ["....#....", "....#....", "...###...", "#########", ".#######.", "..#####..", "..#####..", ".###.###.", ".#.....#."];
const CROSS = ["#.....#", "##...##", ".##.##.", "..###..", ".##.##.", "##...##", "#.....#"];
const CHECK = ["......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."];

export interface BuildLayout {
  tabs: { id: string; name: string; r: Rect }[];
  remove: Rect; repeat: Rect; search: Rect; clear: Rect; sort: Rect; filter: Rect;
  grid: Rect; cols: number; rows: number; bar: Rect;
  info: Rect; star: Rect;
}

function loadFavorites(): string[] {
  try { return JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]"); } catch { return []; }
}

export class BuildUi {
  tab = TAB_ALL;
  sort: SortKey = "category";
  affordableOnly = false;
  /** A presentation preference (local storage), not world state. */
  favorites = new Set<string>(loadFavorites());
  search = "";
  /** The search field has the keyboard. */
  typing = false;
  /** Keep the plan in hand after placing it. */
  repeat = true;
  tool: BuildTool | null = null;
  /** The plan last picked (its needs are shown while the pointer is on no other). Remembered between visits. */
  picked: string | null = null;
  /** First row of plans shown. */
  scroll = 0;
  /** The plan under the pointer, its cell, and how long it has been there. */
  private hover: { id: string; cell: Rect; t: number } | null = null;
  private fieldRect: Rect | null = null;
  private fresh = false;
  /** A row being laid (Recipe.row): the tile the pointer was last taken over with the button held. */
  private laying: Spot | null = null;
  /** A run of wall being dragged out: where it was begun, and where the pointer has got to. Nothing is set down until it is let go. */
  private run: { from: Spot; to: Spot } | null = null;
  /** The Remove tool held down: the tile it was last taken over. */
  private sweep: Spot | null = null;
  /** Which way what is placed is turned (content/facing.ts). Kept from one plan to the next. */
  way: Side = "s";

  constructor(private g: Game) {}

  // ------------------------------------------------------------ session
  /** A new session: nothing in hand. (What the player likes to see stays: the favorites, the sort, the last plan.) */
  reset() { this.closed(); this.search = ""; this.scroll = 0; }
  /** The window was closed or swapped for another. */
  closed() { this.tool = null; this.laying = this.run = this.sweep = null; this.typing = false; this.hover = null; }
  /** Another screen has come up over the play screen: what is in hand stays there for when it goes. */
  leave() { this.typing = false; this.hover = null; }
  /** Esc, before the HUD's own: put away what is in hand. True if there was anything. */
  dismiss(): boolean { return this.putAway(); }

  private blip(f = 460) { this.g.sfx.tone(f, 0.04, "triangle", 0.025); }

  // ------------------------------------------------------------ the tool in hand
  /** Take up a plan (or put it away, if it is the one in hand). A locked one is only looked at, and says why. */
  pick(id: string) {
    this.picked = id;
    if (this.tool?.kind === "place" && this.tool.recipe === id) { this.putAway(); return; }
    const e = catalogEntries(this.g.world, this.g.pl).find((x) => x.id === id);
    if (!e) { this.tool = null; return; }
    if (e.status === "unknown") { this.tool = null; this.refuse(entryReason(e)); return; }
    this.tool = { kind: "place", recipe: id };
    this.blip(560);
  }
  /** Take up the Remove tool, or put it away. */
  toggleRemove() {
    if (this.tool?.kind === "remove") { this.putAway(); return; }
    this.tool = { kind: "remove" };
    this.blip(400);
  }
  /** The turn key: a quarter turn of what is in hand, if it has sides to it. */
  turn() {
    const r = this.tool?.kind === "place" ? RECIPES[this.tool.recipe] : undefined;
    if (!r || !turns(r)) return;
    const at = this.pointed();
    this.way = turned(at ? this.wayAt(at) : this.way);
    // (on a wall it goes round the sides that will take it)
    if (at && placeRule(r) === "wall") for (let i = 0; i < 3 && !siteFor(this.g.world, this.g.area, this.recipe!, at.tx, at.ty, this.way).ok; i++) this.way = turned(this.way);
    this.blip(500);
  }
  private get recipe() { return this.tool?.kind === "place" ? this.tool.recipe : null; }
  /** The way the plan in hand goes on this tile. */
  wayAt(at: Spot): Side { return this.recipe ? fitting(this.g.world, this.g.area, this.recipe, at.tx, at.ty, this.way) : "s"; }
  /** The tiles of the run being dragged out: a straight line, along whichever way the pointer has gone further; with Shift, the four walls of a room. */
  stretch(): Spot[] {
    if (!this.run) return [];
    const { from: a, to: b } = this.run, dx = Math.abs(b.tx - a.tx), dy = Math.abs(b.ty - a.ty), out: Spot[] = [];
    if (this.g.held("sprint")) {
      const x0 = Math.min(a.tx, b.tx), x1 = Math.max(a.tx, b.tx), y0 = Math.min(a.ty, b.ty), y1 = Math.max(a.ty, b.ty);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tx === x0 || tx === x1 || ty === y0 || ty === y1) out.push({ tx, ty });
      return out;
    }
    const n = Math.max(dx, dy), sx = dx >= dy ? Math.sign(b.tx - a.tx) : 0, sy = dx >= dy ? 0 : Math.sign(b.ty - a.ty);
    for (let i = 0; i <= n; i++) out.push({ tx: a.tx + sx * i, ty: a.ty + sy * i });
    return out;
  }
  /** Let go of a run: a blueprint on every tile of it that will take one. */
  private setRun(recipe: string) {
    const g = this.g, tiles = this.stretch();
    this.run = null;
    let laid = 0, why: string | null = null;
    for (const t of tiles) { const r = orderBlueprint(g.world, g.pl, recipe, t.tx, t.ty); if (r.ok) laid++; else why ??= BLOCK_TEXT[r.reason]; }
    if (!laid && why) this.refuse(why); else if (laid && !this.repeat) this.putAway();
    g.drainEvents();
  }

  putAway(): boolean {
    if (!this.tool) return false;
    // (a run half dragged out is let go of first, and the plan stays in hand)
    if (this.run) { this.run = null; this.blip(340); return true; }
    this.tool = null;
    this.blip(340);
    return true;
  }
  private refuse(text: string) { this.g.say(text); this.g.sfx.thud(); }

  /**
   * The tile the tool points at: the one under the pointer, unless that is over the interface. `drawn`: the interface has
   * been drawn this frame, so where the pointer is now is what counts, not where it was (a tap has no hover before it).
   */
  pointed(drawn = false): { tx: number; ty: number } | null {
    const g = this.g, m = g.mouse, over = drawn ? g.gui.over || g.gui.modal !== null : g.gui.pointerOver;
    if (!this.tool || !g.screens.is("play") || !Number.isFinite(m.x) || !Number.isFinite(m.y) || over || g.hud.menu) return null;
    return g.hud.zones.tileAt(m.x, m.y);
  }
  /** What the Remove tool points at: what stands in that tile, else what is seen there (a tall thing covers the tiles behind it). */
  target(at = this.pointed()): PropInst | null {
    const g = this.g;
    if (!at) return null;
    const hit = deconTargetAt(g.area, at.tx, at.ty);
    if (hit && isRemovable(hit)) return hit;
    const cam = g.renderer.lastView, x = cam.x + (g.mouse.x * g.vw) / BASE_W, y = cam.y + (g.mouse.y * g.vh) / BASE_H;
    let best: PropInst | null = null;
    for (const p of g.area.propsIn(x - 48, y - 16, x + 48, y + 80)) {
      if (!isRemovable(p) || (best && p.y <= best.y)) continue;
      if (inside(spriteBounds(p), x, y)) best = p;
    }
    return best ?? hit;
  }

  /** Where nothing else is pointed at: the tile of the halls' own wall that is, by its face or by its top (which stands over the tile behind it). */
  oldWall(at = this.pointed()): Spot | null {
    const g = this.g;
    if (!at) return null;
    if (oldWallAt(g.world, g.area, at.tx, at.ty)) return at;
    const low = (g.renderer.lastView.y + (g.mouse.y * g.vh) / BASE_H) % TS >= TS - WALL_RISE;
    return low && oldWallAt(g.world, g.area, at.tx, at.ty + 1) ? { tx: at.tx, ty: at.ty + 1 } : null;
  }

  /** The mouse on the map while a tool is in hand, once a frame: the left button uses it, the right puts it away. */
  pointer() {
    const g = this.g, inp = g.gui.input;
    if (!inp.down) this.laying = null;
    if (inp.rpressed && !g.gui.over) { this.putAway(); return; }
    const at = this.pointed(true), tool = this.tool;
    if (this.run && tool?.kind === "place") {
      if (at) this.run.to = at;
      if (!inp.down) this.setRun(tool.recipe);
      return;
    }
    if (!inp.down) this.sweep = null;
    if (!at || !tool || g.hud.zones.swallow) return;
    if (tool.kind === "remove" && this.sweep && !inp.pressed) {
      // (held down, it marks what it is taken over, a tile at a time, and takes no mark away)
      const from = this.sweep, n = Math.max(Math.abs(at.tx - from.tx), Math.abs(at.ty - from.ty));
      for (let i = 1; i <= n; i++) {
        const tx = Math.round(from.tx + ((at.tx - from.tx) * i) / n), ty = Math.round(from.ty + ((at.ty - from.ty) * i) / n), p = deconTargetAt(g.area, tx, ty);
        if (!p) orderRemoveWall(g.world, g.pl, tx, ty);
        else if (!p.decon && isRemovable(p) && (isBlueprint(p) || removeCheck(g.area, p).ok)) orderRemove(g.world, g.pl, p.id);
      }
      this.sweep = at;
      if (n) g.drainEvents();
      return;
    }
    if (tool.kind === "place" && this.laying && !inp.pressed) {
      // (every tile between, however fast the pointer went; those it does not fit are passed over)
      const from = this.laying, n = Math.max(Math.abs(at.tx - from.tx), Math.abs(at.ty - from.ty));
      for (let i = 1; i <= n; i++) orderBlueprint(g.world, g.pl, tool.recipe, Math.round(from.tx + ((at.tx - from.tx) * i) / n), Math.round(from.ty + ((at.ty - from.ty) * i) / n), this.way);
      this.laying = at;
      if (n) g.drainEvents();
      return;
    }
    if (!inp.pressed) return;
    if (tool.kind === "place") {
      if (RECIPES[tool.recipe]?.wall !== undefined) { this.run = { from: at, to: at }; return; }
      const r = orderBlueprint(g.world, g.pl, tool.recipe, at.tx, at.ty, this.wayAt(at));
      if (!r.ok) this.refuse(BLOCK_TEXT[r.reason]);
      else if (!this.repeat) this.putAway();
      if (this.repeat && RECIPES[tool.recipe]?.row) this.laying = at;
    } else {
      const p = this.target(at), old = p ? null : this.oldWall(at);
      const r = (old && orderRemoveWall(g.world, g.pl, old.tx, old.ty)) ?? orderRemove(g.world, g.pl, p?.id);
      if (r.did === "marked" || r.did === "cancelled") this.sweep = old ?? at;
      if (r.did === "refused") this.refuse(r.text);
      else if (r.did === "marked") g.sfx.tone(300, 0.08, "square", 0.03, 220);
      else if (r.did === "unmarked") g.sfx.tone(380, 0.07, "triangle", 0.04);
    }
    // (heard and seen at once, whether or not the world is running)
    g.drainEvents();
  }

  // ------------------------------------------------------------ typing
  private startSearch() { this.typing = true; this.fresh = true; this.blip(520); }
  /** The keyboard, while the search field has it: what was typed, and Enter / Esc (which empties it first). */
  keys(typed: readonly string[], enter: boolean, esc: boolean) {
    let v = this.search;
    for (const ch of typed) {
      if (ch === "\b") v = v.slice(0, -1);
      else if (ch.length === 1 && fitsFont2(ch) && v.length < SEARCH_MAX && !(ch === " " && (!v || v.endsWith(" ")))) v += ch;
    }
    if (v !== this.search) { this.search = v; this.scroll = 0; this.g.sfx.tone(620, 0.02, "square", 0.015); }
    if (esc) { this.search = ""; this.typing = false; this.blip(340); }
    else if (enter) { this.typing = false; this.blip(); }
  }

  // ------------------------------------------------------------ the window (drawn inside the rail's frame)
  /** Where everything is, in the window `r`. */
  layout(r: Rect): BuildLayout {
    const top = r.y + 19, bottom = r.y + r.h - 4, cx = r.x + 4, x = cx + COL + 4, w = r.x + r.w - 4 - x;
    const info = { x, y: bottom - INFO_H, w, h: INFO_H }, gy = top + 29, rows = Math.max(1, Math.floor((info.y - 2 - gy + (PITCH - CELL)) / PITCH));
    const cols = Math.max(1, Math.floor((w - BAR - 1 + (PITCH - CELL)) / PITCH)), sortW = 50;
    return {
      tabs: TABS.map((t, i) => ({ ...t, r: { x: cx, y: top + i * 12, w: COL, h: 11 } })),
      remove: { x: cx, y: bottom - 27, w: COL, h: 13 }, repeat: { x: cx, y: bottom - 12, w: COL, h: 12 },
      search: { x, y: top, w, h: 13 }, clear: { x: x + w - 12, y: top + 1, w: 11, h: 11 },
      sort: { x, y: top + 15, w: sortW, h: 12 }, filter: { x: x + sortW + 2, y: top + 15, w: w - sortW - 2, h: 12 },
      grid: { x, y: gy, w: cols * PITCH - (PITCH - CELL), h: rows * PITCH - (PITCH - CELL) }, cols, rows,
      bar: { x: x + w - BAR + 1, y: gy, w: BAR - 1, h: rows * PITCH - (PITCH - CELL) },
      info, star: { x: x + w - 13, y: info.y + 2, w: 11, h: 11 },
    };
  }
  /** The cell of the `i`th plan shown. */
  cell(L: BuildLayout, i: number): Rect { return { x: L.grid.x + (i % L.cols) * PITCH, y: L.grid.y + Math.floor(i / L.cols) * PITCH, w: CELL, h: CELL }; }
  /** The plans in the order they are shown, by the tab, the search, the sort and the filter. */
  listed(): CatalogEntry[] {
    return queryCatalog(catalogEntries(this.g.world, this.g.pl), { tab: this.tab, search: this.search, sort: this.sort, affordableOnly: this.affordableOnly, favorites: this.favorites });
  }

  /** Is the point over the plans, where a right-click is a plan's (favorite) and not the window's? */
  takesRight(r: Rect, x: number, y: number): boolean { return inside(this.layout(r).grid, x, y); }

  drawWindow(r: Rect) {
    const g = this.g, gui = g.gui, inp = gui.input, L = this.layout(r);
    const all = catalogEntries(g.world, g.pl), list = this.listed(), byId = new Map(all.map((e) => [e.id, e]));
    gui.text(`${list.length} of ${all.length}`, r.x + r.w - 20, r.y + 6, THEME.dim, "right");

    for (const t of L.tabs) {
      const s = gui.hit(`build.tab.${t.id}`, t.r), on = this.tab === t.id;
      gui.fill(t.r, on ? THEME.accentDim : s.hover ? THEME.panel2 : THEME.row);
      if (on) gui.fill({ x: t.r.x, y: t.r.y, w: 2, h: t.r.h }, THEME.accent);
      gui.textIn(t.name, t.r.x + 6, t.r.y + 2, t.r.w - 8, on ? THEME.text : s.hover ? THEME.text : "#b8b0a8");
      if (s.clicked) { this.tab = t.id; this.scroll = 0; this.blip(); }
    }
    this.drawTools(L);
    this.drawFilters(L);

    // ---- the plans
    const total = Math.ceil(list.length / L.cols), most = Math.max(0, total - L.rows);
    if (inp.wheel && inside({ ...L.grid, w: L.grid.w + BAR + 2 }, inp.mx, inp.my)) this.scroll += Math.sign(inp.wheel);
    this.scroll = Math.max(0, Math.min(most, this.scroll));
    let over: string | null = null, picked: string | null = null;
    for (let i = 0; i < L.cols * L.rows; i++) {
      const e = list[this.scroll * L.cols + i], c = this.cell(L, i);
      if (!e) { gui.fill(c, THEME.rowAlt); continue; }
      const s = gui.hit(`build.plan.${e.id}`, c), held = this.tool?.kind === "place" && this.tool.recipe === e.id;
      if (s.hover) { over = e.id; this.hover = { id: e.id, cell: c, t: this.hover?.id === e.id ? this.hover.t + inp.dt : 0 }; }
      gui.fill(c, held ? THEME.accentDim : s.hover ? THEME.sel : THEME.row);
      gui.stroke(c, held ? THEME.accent : e.id === this.picked ? THEME.hi : s.hover ? THEME.hi : THEME.edge);
      const art = recipeSprite(e.recipe), locked = e.status === "unknown";
      if (art) this.sprite(art, c.x + CELL / 2, c.y + CELL / 2, CELL - 3, locked ? 0.2 : 1);
      if (locked) gui.text("?", c.x + CELL / 2, c.y + 6, THEME.dim, "center");
      // (a red corner: not all of its materials are carried)
      if (e.status === "cost") gui.fill({ x: c.x + CELL - 4, y: c.y + 2, w: 2, h: 2 }, "#d05a48");
      if (this.favorites.has(e.id)) gui.fill({ x: c.x + 2, y: c.y + 2, w: 2, h: 2 }, "#e8c050");
      if (s.clicked) picked = e.id;
      else if (s.hover && inp.rpressed) this.toggleFavorite(e.id);
    }
    if (!over) this.hover = null;
    if (!list.length) gui.text(this.tab === TAB_FAV && !this.search ? "Right-click a plan to add it" : "No matching plans", L.grid.x + L.grid.w / 2, L.grid.y + Math.round(L.grid.h / 2) - 4, THEME.dim, "center");
    if (total > L.rows) this.scroll = scrollBar(g, "build.bar", L.bar, this.scroll, total, L.rows);

    this.drawInfo(L, byId.get(over ?? this.picked ?? "") ?? null, over !== null);
    if (picked) this.pick(picked);
  }

  /** The two at the foot of the categories: the Remove tool, and whether a plan stays in hand. */
  private drawTools(L: BuildLayout) {
    const gui = this.g.gui, rm = this.tool?.kind === "remove";
    const s = gui.hit("build.remove", L.remove, "Call off blueprints, and mark things to be taken apart for what they cost");
    gui.fill(L.remove, rm ? "#6a3420" : s.hover ? "#33201a" : THEME.row);
    gui.stroke(L.remove, rm ? "#f0a040" : s.hover ? "#a8683a" : THEME.edge);
    this.pixels(CROSS, L.remove.x + 5, L.remove.y + 3, "#f0a040");
    gui.text("Remove", L.remove.x + 16, L.remove.y + 3, rm ? "#ffd9a0" : "#f0b060");
    if (s.clicked) this.toggleRemove();
    if (this.check("build.repeat", L.repeat, "Repeat", this.repeat, "Keep the plan in hand after placing it")) { this.repeat = !this.repeat; this.blip(this.repeat ? 560 : 400); }
  }

  private drawFilters(L: BuildLayout) {
    const gui = this.g.gui;
    this.drawSearch(L);
    if (gui.button("build.sort", L.sort, `Sort: ${SORT_NAMES[this.sort].toLowerCase()}`, { tip: "By type, name or cost", noFocus: true })) {
      this.sort = SORT_KEYS[(SORT_KEYS.indexOf(this.sort) + 1) % SORT_KEYS.length];
      this.blip();
    }
    if (this.check("build.filter", L.filter, "Can build only", this.affordableOnly, "Only what you carry all the materials for")) { this.affordableOnly = !this.affordableOnly; this.scroll = 0; this.blip(this.affordableOnly ? 560 : 400); }
  }

  /** A checkbox. Returns whether it was clicked. (The kit's own toggle joins the keyboard's focus order, which is the golem's here.) */
  private check(id: string, r: Rect, label: string, on: boolean, tip: string): boolean {
    const gui = this.g.gui, s = gui.hit(id, r, tip), b = { x: r.x + 2, y: r.y + Math.round((r.h - 9) / 2), w: 9, h: 9 };
    if (s.hover) gui.fill(r, THEME.row);
    gui.fill(b, THEME.track); gui.stroke(b, on ? "#5a8a50" : s.hover ? THEME.hi : THEME.edge);
    if (on) this.pixels(CHECK, b.x + 1, b.y + 1, THEME.ok);
    gui.textIn(label, r.x + 14, r.y + Math.round((r.h - CELL_H2) / 2) + 1, r.w - 15, on || s.hover ? THEME.text : "#b8b0a8");
    return s.clicked;
  }

  private drawSearch(L: BuildLayout) {
    const g = this.g, gui = g.gui, ctx = gui.ctx!, r = L.search, s = gui.hit("build.search", r), ty = r.y + 3, room = r.w - 20;
    gui.fill(r, this.typing ? "#08070a" : THEME.bg);
    gui.stroke(r, this.typing ? THEME.focus : s.hover ? THEME.hi : THEME.edge);
    let shown = this.search;
    while (shown && textWidth2(shown) > room) shown = shown.slice(1);
    if (shown || this.typing) drawText2(ctx, shown, r.x + 4, ty, THEME.text);
    else drawText2(ctx, "Search plans, materials", r.x + 4, ty, THEME.faint);
    if (this.typing && Math.sin(g.t * 8) > -0.2) gui.fill({ x: r.x + 5 + textWidth2(shown) + (shown.endsWith(" ") ? 3 : 0), y: ty - 1, w: 1, h: CELL_H2 }, THEME.accent);
    if (this.search && gui.button("build.clear", L.clear, "x", { tip: "Clear the search", noFocus: true })) { this.search = ""; this.scroll = 0; this.blip(340); }
    else if (s.clicked && !this.typing) this.startSearch();
    this.fieldRect = r;
  }

  /** The strip at the foot: the plan under the pointer, else the one picked, else what to do. */
  private drawInfo(L: BuildLayout, e: CatalogEntry | null, looking: boolean) {
    const g = this.g, gui = g.gui, ctx = gui.ctx!, r = L.info, x = r.x + 4, w = r.w - 8;
    gui.fill(r, THEME.bg); gui.stroke(r, THEME.edge);
    const say = (text: string, color: string = THEME.dim) => wrapText2(text, w).slice(0, 3).forEach((l, i) => drawText2(ctx, l, x, r.y + 3 + i * 10, color));
    if (this.tool?.kind === "remove" && !looking) return say("Click a thing to mark it. E beside it, or a worker on Constructing, takes it apart.", "#f0b060");
    if (!e) return say("Pick a plan, then click wherever on the map it should stand.");
    const held = this.tool?.kind === "place" && this.tool.recipe === e.id, fav = this.favorites.has(e.id), locked = e.status === "unknown";
    drawText2B(ctx, clipText2(titled(e.recipe.name), w - 26), x, r.y + 3, locked ? THEME.dim : THEME.accent);
    const s = gui.hit("build.favorite", L.star, fav ? "Take it off the favorites" : "Add it to the favorites");
    this.pixels(STAR, L.star.x + 1, L.star.y + 1, fav ? "#e8c050" : s.hover ? THEME.dim : THEME.edge);
    if (s.clicked) this.toggleFavorite(e.id);
    if (locked) { wrapText2(sentence(entryReason(e)), w).slice(0, 2).forEach((l, i) => drawText2(ctx, l, x, r.y + 13 + i * 10, THEME.dim)); return; }
    let cx = x;
    for (const l of e.lines) {
      const text = `${l.need}`, enough = l.have >= l.need;
      this.sprite(itemIcon(l.item), cx + 5, r.y + 17, 10);
      gui.text(text, cx + 12, r.y + 13, enough ? THEME.ok : "#e0a080");
      cx += 16 + textWidth2(text);
    }
    if (held) drawText2(ctx, clipText2(this.how(e.recipe), w), x, r.y + 24, THEME.text);
    else drawText2(ctx, clipText2(e.status === "ok" ? "You carry all it needs" : sentence(entryReason(e)), w), x, r.y + 24, THEME.dim);
  }

  /** What to do with the plan in hand, in a line. */
  private how(r: Recipe): string {
    const key = keyLabel(this.g.settings.keys("turn")[0] ?? "");
    if (r.wall !== undefined) return `Drag out a run. ${keyLabel(this.g.settings.keys("sprint")[0] ?? "")}: a room`;
    if (placeRule(r) === "wall") return `Click a wall. ${key}: another side`;
    return `${r.row ? "Click, or drag out a row" : "Click the ground"}${turns(r) ? `. ${key}: turn it` : ""}`;
  }

  toggleFavorite(id: string) {
    if (this.favorites.has(id)) this.favorites.delete(id); else this.favorites.add(id);
    try { localStorage.setItem(FAV_KEY, JSON.stringify([...this.favorites])); } catch { /* storage unavailable: they last for the session */ }
    this.blip(this.favorites.has(id) ? 700 : 350);
  }

  /** After everything is drawn: a press outside the search field, or the field gone, ends the typing. */
  endFrame() {
    const inp = this.g.gui.input;
    if (this.typing && !this.fresh && (!this.fieldRect || ((inp.pressed || inp.rpressed) && !inside(this.fieldRect, inp.mx, inp.my)))) this.typing = false;
    this.fresh = false; this.fieldRect = null;
  }

  // ------------------------------------------------------------ over the window and the map
  /** The card beside the window: all there is to know about the plan under the pointer. */
  drawCard(win: Rect) {
    const h = this.hover, e = h && h.t > 0.12 ? catalogEntries(this.g.world, this.g.pl).find((x) => x.id === h.id) : undefined;
    if (!h || !e) return;
    const g = this.g, gui = g.gui, ctx = gui.ctx!, r = e.recipe, screen = g.hiLayout(), locked = e.status === "unknown";
    const desc = wrapText2(sentence(r.desc.join(" ")), CARD_W - 12);
    const why = wrapText2(locked ? sentence(entryReason(e)) : e.status === "ok" ? "You carry all it needs." : `${sentence(entryReason(e))}. A blueprint can go down all the same.`, CARD_W - 12);
    const height = 46 + desc.length * LINE_H2 + 5 + 11 + e.lines.length * 11 + 4 + why.length * LINE_H2 + 4;
    const x = win.x + win.w + 4 + CARD_W <= screen.lw - 2 ? win.x + win.w + 4 : win.x - CARD_W - 4;
    const c = { x: Math.max(2, x), y: Math.max(3, Math.min(screen.lh - height - 3, h.cell.y - 8)), w: CARD_W, h: height };
    gui.fill({ x: c.x - 1, y: c.y - 1, w: c.w + 2, h: c.h + 2 }, "#060507"); gui.fill(c, THEME.panel); gui.stroke(c, THEME.hi);
    const box = { x: c.x + 5, y: c.y + 5, w: 38, h: 38 }, tx = box.x + box.w + 6, tw = c.x + c.w - 5 - tx;
    gui.fill(box, THEME.bg); gui.stroke(box, THEME.edge);
    const art = recipeSprite(r);
    if (art) this.sprite(art, box.x + 19, box.y + 19, 34, locked ? 0.25 : 1);
    drawText2B(ctx, clipText2(titled(r.name), tw - 12), tx, c.y + 6, THEME.accent);
    gui.text(sentence(categoryName(r.category)), tx, c.y + 18, THEME.dim);
    gui.text(r.wall !== undefined ? "A tile of wall" : placeRule(r) === "wall" ? "Hangs on a wall" : "Stands on the floor", tx, c.y + 29, THEME.dim);
    let y = c.y + 48;
    for (const l of desc) { gui.text(l, c.x + 6, y, "#cfc4a8"); y += LINE_H2; }
    gui.fill({ x: c.x + 5, y: y + 1, w: c.w - 10, h: 1 }, THEME.edge); y += 5;
    gui.text("Needs", c.x + 6, y, THEME.dim); gui.text("You carry", c.x + c.w - 6, y, THEME.dim, "right"); y += 11;
    for (const l of e.lines) {
      this.sprite(itemIcon(l.item), c.x + 11, y + 4, 10);
      gui.text(`${l.need} ${sentence(ITEM_NAMES[l.item])}`, c.x + 20, y, THEME.text);
      gui.text(`${l.have}`, c.x + c.w - 6, y, l.have >= l.need ? THEME.ok : THEME.bad, "right"); y += 11;
    }
    y += 2;
    for (const l of why) { gui.text(l, c.x + 6, y, locked ? THEME.dim : e.status === "ok" ? THEME.ok : "#e0a080"); y += LINE_H2; }
  }

  /** By the pointer, while a tool is in hand: why the plan does not fit there, or what Remove would do. */
  drawPointerTag() {
    const g = this.g, inp = g.gui.input, at = this.pointed(true), tool = this.tool;
    if (!at || !tool) return;
    if (tool.kind === "place") {
      const run = this.run ? this.stretch() : [], r = RECIPES[tool.recipe];
      if (run.length > 1 && r) {
        const n = run.filter((t) => siteFor(g.world, g.area, tool.recipe, t.tx, t.ty).ok).length;
        this.tag([[`${n} ${n === 1 ? "tile" : "tiles"}: ${r.cost.map((c) => `${c.n * n} ${sentence(ITEM_NAMES[c.item]).toLowerCase()}`).join(", ")}`, n ? THEME.text : "#ff9a88"]], inp.mx, inp.my);
        return;
      }
      const ok = placement(g.world, g.pl, g.area, tool.recipe, at.tx, at.ty, this.wayAt(at));
      if (!ok.ok) this.tag([[sentence(BLOCK_TEXT[ok.reason]), "#ff9a88"]], inp.mx, inp.my);
      return;
    }
    const p = this.target(at);
    if (!p) {
      const o = this.oldWall(at), r = o && RECIPES[oldWallAt(g.world, g.area, o.tx, o.ty)!];
      if (r) this.tag([[titled(r.name), THEME.text], hungOnTile(g.area, o.tx, o.ty).length ? [sentence(DECON_TEXT.hung), "#ff9a88"] : [gives(r.cost), "#ffc070"]], inp.mx, inp.my);
      return;
    }
    const name = titled(propName(p)), chk = removeCheck(g.area, p);
    const lines: [string, string][] = isBlueprint(p) ? [[`${name} blueprint`, THEME.text], ["Call it off", "#ffc070"]]
      : p.decon ? [[name, THEME.text], ["Marked. Click to leave it be", "#ffc070"]]
      : chk.ok ? [[name, THEME.text], [gives(chk.refund), "#ffc070"]]
      : [[name, THEME.text], [sentence(chk.reason === "none" ? DECON_TEXT.none : deconMessage(chk)), "#ff9a88"]];
    this.tag(lines, inp.mx, inp.my);
  }
  private tag(lines: readonly [string, string][], x: number, y: number) {
    const gui = this.g.gui, L = this.g.hiLayout(), w = Math.max(...lines.map(([l]) => textWidth2(l))) + 8, h = lines.length * LINE_H2 + 4;
    const r = { x: x + 12 + w > L.lw - 2 ? x - w - 6 : x + 12, y: y + 12 + h > L.lh - 2 ? y - h - 4 : y + 12, w, h };
    gui.fill(r, "#08070a"); gui.stroke(r, THEME.hi);
    lines.forEach(([l, c], i) => gui.text(l, r.x + 4, r.y + 3 + i * LINE_H2, c));
  }

  /** Over the blueprint the golem is at, or at work on: what it is, how much of each material is in, and what E does. */
  drawSiteTag() {
    const g = this.g, gui = g.gui, ctx = gui.ctx!, busy = g.pl.task?.kind === "construct";
    const id = busy ? g.pl.task!.target?.propId : g.target?.kind === "blueprint" ? g.target.propId : undefined;
    const p = id ? g.area.prop(id) : undefined, r = p && planOf(p);
    if (!p || !r) return;
    const L = g.hiLayout(), b = spriteBounds(p), at = g.cam.toLayer(p.x, Math.min(b.y, p.y - 18), g.vw, g.vh, L.lw, L.lh);
    const rows = r.cost.map((c) => { const n = putIn(p, c), text = `${n}/${c.n}`; return { c, text, w: 13 + textWidth2(text), done: n >= c.n, held: countItem(g.pl, c.item) > 0 }; });
    const name = titled(r.name), hint = busy ? "" : unitsCarried(g.pl, p) ? `${keyLabel(g.keysFor("interact")[0] ?? "e")}: put in what you carry` : "You carry none of what it needs";
    const w = Math.max(textWidth2(name), textWidth2(hint), rows.reduce((n, x) => n + x.w + 6, -6)) + 10, h = hint ? 38 : 27;
    const q = { x: Math.round(Math.max(2, Math.min(L.lw - w - 2, at.x - w / 2))), y: Math.round(Math.max(2, at.y - h - 12)), w, h };
    ctx.globalAlpha = 0.9; gui.fill(q, "#0a0c14"); ctx.globalAlpha = 1; gui.stroke(q, "#3e5c8c");
    gui.text(name, q.x + w / 2, q.y + 3, "#a8ccf4", "center");
    let x = q.x + (w - (rows.reduce((n, y) => n + y.w + 6, -6))) / 2;
    for (const o of rows) {
      this.sprite(itemIcon(o.c.item), x + 5, q.y + 19, 10, o.done ? 0.6 : 1);
      gui.text(o.text, x + 12, q.y + 15, o.done ? THEME.ok : o.held ? THEME.text : "#e0a080");
      x += o.w + 6;
    }
    if (hint) gui.text(hint, q.x + w / 2, q.y + 26, THEME.dim, "center");
  }

  // ------------------------------------------------------------ small pieces
  private pixels(rows: readonly string[], x: number, y: number, color: string) {
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "#") this.g.gui.fill({ x: x + i, y: y + j, w: 1, h: 1 }, color); });
  }
  /** A sprite centred on (cx, cy), as large as fits `box` with every one of its pixels a whole number of the canvas's. */
  private sprite(s: Sprite, cx: number, cy: number, box: number, alpha = 1) {
    const ctx = this.g.gui.ctx!, k = this.g.hiLayout().k, n = Math.max(1, Math.floor((box * k) / Math.max(s.w, s.h))), w = (s.w * n) / k, h = (s.h * n) / k;
    ctx.globalAlpha = alpha;
    ctx.drawImage(s.a, Math.round((cx - w / 2) * k) / k, Math.round((cy - h / 2) * k) / k, w, h);
    ctx.globalAlpha = 1;
  }
}

/** What Remove gets for it: "Take apart: +4 planks, 1 stone". */
const gives = (cost: readonly Cost[]) => `Take apart: +${cost.map((c) => `${c.n} ${sentence(ITEM_NAMES[c.item]).toLowerCase()}`).join(", ")}`;

/** What a prop is called: its plan's name, else its kind's. */
export function propName(p: Pick<PropInst, "kind" | "recipe">): string {
  const id = p.recipe ?? Object.keys(RECIPES).find((k) => RECIPES[k].prop === p.kind);
  return (id && RECIPES[id]?.name) || kindName(p.kind);
}
/** What a kind of prop is called: the name it has been given, else its id in words. */
export const kindName = (kind: string) => PROPS[kind]?.title ?? PROP_NAMES[kind] ?? kind.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toUpperCase();
