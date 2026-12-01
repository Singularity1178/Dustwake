// The zone interface (RimWorld's zones): everything on the play screen that shows and changes player zones.
//
//   - the ZONES window on the management rail (view/menuRail.ts): Add / Remove Zone, Configure Zones (the list:
//     search, sort, delete), Configure Types, and hiding the overlay,
//   - drawing mode: the window away, a tip mid screen, left drag creates or grows, right drag trims, Esc returns,
//   - picking a zone with a left click on the map, and the panel bottom left that names it, types it and sizes it.
//
// Part of the high-resolution HUD (view/hudHi.ts), and like the rail it takes the mouse only, except while one of its
// text fields is being typed in: then the keyboard is the field's (Game.updatePlay asks `typing`). The world keeps
// running throughout. It changes zones only through sim/zoning.ts; how they look in the world is view/zoneOverlay.ts.
import type { Game } from "../game";
import type { World } from "../world/world";
import { THEME, inside, type Rect } from "../ui/gui";
import { drawText2, textWidth2, clipText2, fitsFont2, CELL_H2, LINE_H2 } from "../ui/font2";
import { TS } from "../content/tiles";
import { BASE_W, BASE_H } from "./zoom";
import { HUD_LEFT } from "./menuRail";
import type { ZoneView } from "./zoneOverlay";
import { ZONE_COLORS, ZONE_NAME_MAX, ZONE_TYPE_MAX, zoneOnTile, zoneWithId, type PlayerZone } from "../world/playerZones";
import {
  addZoneType, deleteZone, eraseZones, newTypeName, paintZone, planErase, planPaint, removeZoneType, renameZone,
  setZoneType, setZonesHidden, tileBox, zoneable,
} from "../sim/zoning";

/** The pages of the ZONES window. */
export type ZonePage = "main" | "list" | "types";
export type ZoneSort = "name" | "type" | "size" | "newest";
export const ZONE_SORTS: readonly { value: ZoneSort; label: string }[] = [
  { value: "name", label: "Name" }, { value: "type", label: "Type" }, { value: "size", label: "Size" }, { value: "newest", label: "Newest" },
];
export const PAGE_TITLES: Record<ZonePage, string> = { main: "Zones", list: "Configure Zones", types: "Configure Types" };
/** The drawing mode's tip: what is typed on each line, and the key part of it that is picked out. */
export const PAINT_TIP: readonly (readonly [string, string])[] = [
  ["LMB Drag:", "Create / expand zone"], ["RMB Drag:", "Erase / trim zone"], ["Esc:", "Return"],
];

export const ZONE_PANEL = { w: 146, h: 50 } as const;
/** The ZONES window's height on its first page: four buttons at their full height. */
export const ZONE_MENU_H = 132;
const ROW_H = 13;

type FieldId = "name" | "search" | "type";
type Drop = { id: "type" | "sort"; anchor: Rect };
interface Drag { button: 0 | 2; sx: number; sy: number; ex: number; ey: number }

/** 7x7 (or so) pixel icons: "#" ink. */
const ICONS = {
  add: ["#########", "#.......#", "#...#...#", "#...#...#", "#.#####.#", "#...#...#", "#...#...#", "#.......#", "#########"],
  list: [".........", "##.######", "##.######", ".........", "##.######", "##.######", ".........", "##.######", "##.######"],
  tag: ["#####....", "#...##...", "#.#..##..", "#.....##.", "#......##", "##.....#.", ".##...#..", "..##.#...", "...###..."],
  eye: [".........", "...###...", ".##...##.", "#..###..#", "#..###..#", ".##...##.", "...###...", ".........", "........."],
  eyeOff: ["........#", "...###.#.", ".##...##.", "#..###..#", "#..##...#", ".###..##.", ".#.###...", "#........", "........."],
  trash: ["..###..", "#######", ".#.#.#.", ".#.#.#.", ".#.#.#.", ".#.#.#.", ".#####."],
  pencil: [".....##", "....###", "...###.", "..###..", ".###...", "##.....", "#......"],
  back: ["...#...", "..##...", ".######", "#######", ".######", "..##...", "...#..."],
  down: ["#####", ".###.", "..#.."],
} as const;

export class ZoneUi {
  /** The picked zone (clicked on the map or in the list). */
  selected: number | null = null;
  page: ZonePage = "main";
  /** Drawing mode. */
  painting = false;
  sort: ZoneSort = "name";
  search = "";
  newType = "";
  /** The picked row of the types page. */
  typeRow: string | null = null;
  /** The text field being typed in, and the rename's text and zone. */
  field: FieldId | null = null;
  private draft = "";
  private renaming: { id: number; world: World } | null = null;
  private drop: Drop | null = null;
  private drag: Drag | null = null;
  private cursor: { tx: number; ty: number } | null = null;
  /** Where the focused field was drawn this frame, and whether it took the focus this frame. */
  private fieldRect: Rect | null = null;
  private fresh = false;
  /** This press went to closing a drop-down: the world does not take it. */
  swallow = false;
  /** The list's picked row as last scrolled to. */
  private revealed: number | null = null;

  constructor(private g: Game) {}

  /** A new session. */
  reset() {
    this.selected = null; this.page = "main"; this.painting = false; this.sort = "name"; this.search = ""; this.newType = ""; this.typeRow = null;
    this.field = null; this.renaming = null; this.drop = null; this.drag = null; this.cursor = null; this.swallow = false; this.revealed = null;
  }
  /** The golem came into another area: the pick and any drag were of the old one. Drawing mode stays on. */
  areaChanged() { this.blur(); this.selected = null; this.drag = null; this.cursor = null; this.drop = null; }

  get zoning() { return this.g.world.zoning; }
  /** The picked zone (null once it is gone). */
  get zone(): PlayerZone | null { return zoneWithId(this.zoning, this.selected) ?? null; }
  get dragging() { return this.drag !== null; }
  /** Is a text field taking the keyboard? */
  get typing() { return this.field !== null; }

  /** Pick a zone, or none. Its panel takes the bottom left, so a pick puts selected actors and the inspector away. */
  select(id: number | null) {
    if (this.field === "name" && this.renaming?.id !== id) this.blur();
    if (id !== this.selected && this.drop?.id === "type") this.drop = null;
    this.selected = id;
    if (id !== null) { this.g.hud.selection = []; this.g.hud.inspect = null; }
  }

  // ------------------------------------------------------------ the window's pages and drawing mode
  go(page: ZonePage) {
    this.blur();
    // (a search or a half-typed label does not wait for the next visit: the list opens whole)
    if (page !== this.page) { this.search = ""; this.newType = ""; }
    this.page = page; this.drop = null; this.typeRow = null; this.revealed = null;
  }

  /** The window was closed or swapped for another. */
  closed() { this.blur(); this.go("main"); }

  startPaint() {
    this.g.hud.rail.close();
    this.blur();
    this.painting = true; this.drag = null; this.drop = null; this.select(null);
    const hud = this.g.hud;
    hud.selection = []; hud.inspect = null; hud.menu = null;
  }

  /** Leave drawing mode; `back`: to the zone menu it was started from. */
  stopPaint(back: boolean) {
    if (!this.painting) return;
    this.painting = false; this.drag = null; this.cursor = null;
    if (back) this.g.hud.rail.open("zones");
  }

  /** Another screen has come up over the play screen: put away whatever was in hand. */
  leave() {
    this.blur();
    this.drop = null; this.swallow = false;
    this.stopPaint(false);
  }

  /** Esc, before the HUD's own: a drop-down, then drawing mode. True if there was one. */
  dismiss(): boolean {
    if (this.drop) { this.drop = null; return true; }
    if (this.painting) { this.stopPaint(true); this.blip(340); return true; }
    return false;
  }
  /** Esc with the ZONES window up: a page goes back to the menu. True if it did. */
  back(): boolean {
    if (this.page === "main") return false;
    this.go("main"); this.blip(340);
    return true;
  }

  private blip(f = 460) { this.g.sfx.tone(f, 0.04, "triangle", 0.025); }

  // ------------------------------------------------------------ typing
  private focus(f: FieldId) {
    if (this.field === f) return;
    this.blur();
    if (f === "name") {
      const z = this.zone;
      if (!z) return;
      this.draft = z.name; this.renaming = { id: z.id, world: this.g.world };
    }
    this.field = f; this.fresh = true; this.fieldRect = null;
    this.blip(520);
  }
  /** Leave the field. A rename is kept (an empty one is not: the old name stays). */
  blur() {
    // (never into another session's world: a loaded save has its own zones under the same ids)
    const r = this.renaming;
    if (this.field === "name" && r && r.world === this.g.world) renameZone(r.world, r.id, this.draft);
    this.field = null; this.renaming = null;
  }

  /** The keyboard, while a field is focused: what was typed, and Enter / Esc. */
  keys(typed: readonly string[], enter: boolean, esc: boolean) {
    const f = this.field;
    if (!f) return;
    const max = f === "type" ? ZONE_TYPE_MAX : ZONE_NAME_MAX;
    let v = f === "name" ? this.draft : f === "type" ? this.newType : this.search;
    const before = v;
    for (const ch of typed) {
      if (ch === "\b") v = v.slice(0, -1);
      else if (ch.length === 1 && fitsFont2(ch) && v.length < max && !(ch === " " && (!v || v.endsWith(" ")))) v += ch;
    }
    if (v !== before) this.g.sfx.tone(620, 0.02, "square", 0.015);
    if (f === "name") this.draft = v; else if (f === "type") this.newType = v; else this.search = v;
    if (esc) {
      // (a rename given up keeps the old name)
      this.field = null; this.renaming = null;
      this.blip(340);
    } else if (enter) {
      if (f === "type") this.addType(); else { this.blur(); this.blip(); }
    }
  }

  private addType() {
    if (!addZoneType(this.g.world, this.newType)) { this.g.sfx.thud(); return; }
    this.typeRow = this.zoning.types[this.zoning.types.length - 1];
    this.g.gui.reveal("zone.types", this.zoning.types.length - 1, this.typesVisible);
    this.newType = "";
    this.blip(560);
  }

  /** A one-line text field. A click focuses it. */
  private textField(id: FieldId, r: Rect, value: string, placeholder: string) {
    const g = this.g, gui = g.gui, ctx = gui.ctx!, on = this.field === id;
    const s = gui.hit(`zone.field.${id}`, r);
    gui.fill(r, on ? "#08070a" : THEME.bg);
    gui.stroke(r, on ? THEME.focus : s.hover ? THEME.hi : THEME.edge);
    const text = on && id === "name" ? this.draft : value, ty = r.y + Math.round((r.h - CELL_H2) / 2) + 1, room = r.w - 8;
    if (!text && !on) { drawText2(ctx, clipText2(placeholder, room), r.x + 4, ty, THEME.faint); }
    else if (!on) drawText2(ctx, clipText2(text, room), r.x + 4, ty, THEME.text);
    else {
      // the end of a long entry stays in view, where the caret is
      let shown = text;
      while (shown && textWidth2(shown) > room - 3) shown = shown.slice(1);
      drawText2(ctx, shown, r.x + 4, ty, THEME.text);
      const tail = shown.endsWith(" ") ? textWidth2("a a") - textWidth2("aa") : 0;
      if (Math.sin(g.t * 8) > -0.2) gui.fill({ x: r.x + 4 + textWidth2(shown) + tail + 1, y: ty - 1, w: 1, h: CELL_H2 }, THEME.accent);
    }
    if (s.clicked) this.focus(id);
    if (this.field === id) this.fieldRect = r;
  }

  // ------------------------------------------------------------ small pieces
  private icon(name: keyof typeof ICONS, x: number, y: number, color: string) {
    ICONS[name].forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "#") this.g.gui.fill({ x: x + i, y: y + j, w: 1, h: 1 }, color); });
  }

  private iconButton(id: string, r: Rect, name: keyof typeof ICONS, color: string, hot: string = THEME.text): boolean {
    const gui = this.g.gui, s = gui.hit(id, r), w = ICONS[name][0].length, h = ICONS[name].length;
    gui.fill(r, s.held ? THEME.sel : s.hover ? THEME.panel2 : THEME.row);
    gui.stroke(r, s.hover ? hot : THEME.edge);
    this.icon(name, r.x + Math.floor((r.w - w) / 2), r.y + Math.floor((r.h - h) / 2), s.hover ? hot : color);
    return s.clicked;
  }

  private swatch(z: PlayerZone, x: number, y: number) {
    this.g.gui.fill({ x, y, w: 7, h: 7 }, "#060507");
    this.g.gui.fill({ x: x + 1, y: y + 1, w: 5, h: 5 }, ZONE_COLORS[z.color % ZONE_COLORS.length]);
  }

  /** A button that opens a drop-down. */
  private dropButton(id: Drop["id"], r: Rect, label: string, color: string = THEME.text) {
    const gui = this.g.gui, s = gui.hit(`zone.drop.${id}`, r), open = this.drop?.id === id;
    gui.fill(r, open || s.held ? THEME.sel : s.hover ? THEME.panel2 : THEME.row);
    gui.stroke(r, open ? THEME.accent : s.hover ? THEME.hi : THEME.edge);
    gui.textIn(label, r.x + 4, r.y + Math.round((r.h - CELL_H2) / 2) + 1, r.w - 15, color);
    this.icon("down", r.x + r.w - 9, r.y + Math.round(r.h / 2) - 1, s.hover || open ? THEME.text : THEME.dim);
    if (s.clicked) { this.blur(); this.drop = open ? null : { id, anchor: r }; this.blip(); }
    else if (open) this.drop!.anchor = r;
  }

  // ------------------------------------------------------------ the window (drawn inside the rail's frame)
  /** The title bar's way back from a page. */
  backButton(r: Rect) { if (this.iconButton("zone.back", r, "back", THEME.dim)) this.back(); }

  /** The window's body, below its title bar. */
  drawWindow(r: Rect) {
    const body = { x: r.x + 4, y: r.y + 18, w: r.w - 8, h: r.h - 22 };
    if (this.page === "main") this.mainPage(body);
    else if (this.page === "list") this.listPage(body);
    else this.typesPage(body);
  }

  /** The main page's buttons, top to bottom (their rects in `body`). */
  mainButtons(body: Rect): { id: "paint" | "list" | "types" | "hide"; label: string; icon: keyof typeof ICONS; r: Rect }[] {
    const hidden = this.zoning.hidden;
    const rows = [
      { id: "paint", label: "Add / Remove Zone", icon: "add" },
      { id: "list", label: "Configure Zones", icon: "list" },
      { id: "types", label: "Configure Types", icon: "tag" },
      { id: "hide", label: hidden ? "Show Zones" : "Hide Zones", icon: hidden ? "eyeOff" : "eye" },
    ] as const;
    // the overlay's switch stands a little apart, under a rule
    const split = 5, h = Math.min(24, Math.floor((body.h - split - 3 * (rows.length - 1)) / rows.length));
    return rows.map((b, i) => ({ ...b, r: { x: body.x, y: body.y + i * (h + 3) + (b.id === "hide" ? split : 0), w: body.w, h } }));
  }

  private mainPage(body: Rect) {
    const gui = this.g.gui;
    for (const b of this.mainButtons(body)) {
      const s = gui.hit(`zone.main.${b.id}`, b.r), off = b.id === "hide" && this.zoning.hidden;
      if (b.id === "hide") gui.fill({ x: b.r.x + 2, y: b.r.y - 4, w: b.r.w - 4, h: 1 }, THEME.edge);
      gui.fill(b.r, s.held ? THEME.sel : s.hover ? THEME.panel2 : THEME.row);
      gui.stroke(b.r, s.hover ? THEME.accent : THEME.edge);
      this.icon(b.icon, b.r.x + 8, b.r.y + Math.floor((b.r.h - 9) / 2), off ? THEME.dim : "#8ccf84");
      gui.textIn(b.label, b.r.x + 24, b.r.y + Math.round((b.r.h - CELL_H2) / 2) + 1, b.r.w - 28, s.hover ? THEME.text : "#cfc8b8");
      if (!s.clicked) continue;
      this.blip(520);
      if (b.id === "paint") this.startPaint();
      else if (b.id === "hide") {
        setZonesHidden(this.g.world, !this.zoning.hidden);
        if (this.zoning.hidden) this.select(null);
      } else this.go(b.id);
      return;
    }
  }

  /** The zones as the list shows them: those the search finds (by name or type), in the chosen order. */
  listed(): PlayerZone[] {
    const q = this.search.trim().toLowerCase();
    const byName = (a: PlayerZone, b: PlayerZone) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) || a.id - b.id;
    // (zones with no type come after those with one)
    const byType = (a: PlayerZone, b: PlayerZone) => Number(a.type === null) - Number(b.type === null) || (a.type ?? "").localeCompare(b.type ?? "") || byName(a, b);
    const order: Record<ZoneSort, (a: PlayerZone, b: PlayerZone) => number> = {
      name: byName, type: byType, size: (a, b) => b.cells.size - a.cells.size || byName(a, b), newest: (a, b) => b.id - a.id,
    };
    return this.zoning.zones.filter((z) => !q || z.name.toLowerCase().includes(q) || (z.type ?? "none").toLowerCase().includes(q)).sort(order[this.sort]);
  }

  /** The list page's parts. */
  listLayout(body: Rect) {
    const sortW = 76;
    return {
      search: { x: body.x, y: body.y, w: body.w - sortW - 3, h: 13 },
      sort: { x: body.x + body.w - sortW, y: body.y, w: sortW, h: 13 },
      list: { x: body.x, y: body.y + 16, w: body.w, h: body.h - 16 },
    };
  }

  /** The name column of a list row, and where the delete button goes on the picked one. */
  rowLayout(row: Rect, name: string) {
    const nameX = row.x + 12, sizeR = row.x + row.w - 3, typeR = sizeR - 24;
    // (the type column takes what the longest label needs, up to a bit over a third of the row)
    const typeW = Math.min(Math.round(row.w * 0.36), Math.max(24, ...this.zoning.types.map((t) => textWidth2(t) + 2)));
    const room = typeR - typeW - 4 - nameX, text = clipText2(name, room - 14);
    return { nameX, room, typeX: typeR - typeW, typeW, sizeR, del: { x: nameX + textWidth2(text) + 4, y: row.y + 1, w: 11, h: row.h - 2 } };
  }

  private listPage(body: Rect) {
    const gui = this.g.gui, L = this.listLayout(body);
    this.textField("search", L.search, this.search, "Search...");
    this.dropButton("sort", L.sort, `Sort: ${ZONE_SORTS.find((s) => s.value === this.sort)!.label}`);
    const zones = this.listed(), sel = zones.findIndex((z) => z.id === this.selected);
    const visible = Math.max(1, Math.floor(L.list.h / ROW_H));
    if (this.selected !== this.revealed) { this.revealed = this.selected; if (sel >= 0) gui.reveal("zone.list", sel, visible); }
    let doomed: number | null = null;
    const res = gui.list("zone.list", L.list, zones.length, ROW_H, sel, (i, row, picked) => {
      const z = zones[i], c = this.rowLayout(row, z.name), ty = row.y + 3;
      this.swatch(z, row.x + 3, row.y + 3);
      gui.textIn(z.name, c.nameX, ty, picked ? c.room - 14 : c.room, picked ? THEME.text : "#cfc8b8");
      gui.textIn(z.type ?? "None", c.typeX, ty, c.typeW, z.type ? THEME.dim : THEME.faint);
      gui.text(`${z.cells.size}`, c.sizeR, ty, THEME.dim, "right");
      if (picked && this.iconButton("zone.delete", c.del, "trash", THEME.bad, "#ffb0a0")) doomed = z.id;
    }, { noFocus: true });
    if (!zones.length) gui.text(this.zoning.zones.length ? "No matches" : "No zones", L.list.x + L.list.w / 2, L.list.y + 8, THEME.faint, "center");
    if (doomed !== null) {
      if (this.renaming?.id === doomed) { this.field = null; this.renaming = null; }
      deleteZone(this.g.world, doomed);
      this.select(null);
      this.g.sfx.tone(300, 0.06, "triangle", 0.035);
    } else if (res.clicked >= 0) { this.select(zones[res.clicked].id); this.revealed = this.selected; this.blip(); }
  }

  /** The types page's parts. */
  typesLayout(body: Rect) {
    const addW = 30;
    return {
      list: { x: body.x, y: body.y, w: body.w, h: body.h - 16 },
      field: { x: body.x, y: body.y + body.h - 13, w: body.w - addW - 3, h: 13 },
      add: { x: body.x + body.w - addW, y: body.y + body.h - 13, w: addW, h: 13 },
    };
  }
  private typesVisible = 1;

  private typesPage(body: Rect) {
    const gui = this.g.gui, L = this.typesLayout(body), types = this.zoning.types;
    this.typesVisible = Math.max(1, Math.floor(L.list.h / ROW_H));
    const sel = this.typeRow === null ? -1 : types.indexOf(this.typeRow);
    let doomed: string | null = null;
    const res = gui.list("zone.types", L.list, types.length, ROW_H, sel, (i, row, picked) => {
      const t = types[i];
      gui.textIn(t, row.x + 5, row.y + 3, row.w - 20, picked ? THEME.text : "#cfc8b8");
      const del = { x: row.x + 5 + textWidth2(clipText2(t, row.w - 20)) + 4, y: row.y + 1, w: 11, h: row.h - 2 };
      if (picked && this.iconButton("zone.type.delete", del, "trash", THEME.bad, "#ffb0a0")) doomed = t;
    }, { noFocus: true });
    if (!types.length) gui.text("No types", L.list.x + L.list.w / 2, L.list.y + 8, THEME.faint, "center");
    if (doomed !== null) {
      removeZoneType(this.g.world, doomed);
      this.typeRow = null;
      this.g.sfx.tone(300, 0.06, "triangle", 0.035);
    } else if (res.clicked >= 0) { this.typeRow = types[res.clicked]; this.blip(); }
    this.textField("type", L.field, this.newType, "New type...");
    if (gui.button("zone.type.add", L.add, "Add", { disabled: !newTypeName(this.g.world, this.newType), noFocus: true })) this.addType();
  }

  // ------------------------------------------------------------ the picked zone's panel, bottom left
  /** Where the panel is, while it is up. */
  panelRect(): Rect | null {
    if (this.painting || !this.zone) return null;
    const L = this.g.hiLayout();
    return { x: HUD_LEFT, y: L.lh - ZONE_PANEL.h - 3, w: ZONE_PANEL.w, h: ZONE_PANEL.h };
  }
  panelLayout(r: Rect) {
    return {
      name: { x: r.x + 14, y: r.y + 3, w: r.w - 43, h: 13 },
      rename: { x: r.x + r.w - 27, y: r.y + 4, w: 11, h: 11 },
      close: { x: r.x + r.w - 14, y: r.y + 4, w: 11, h: 11 },
      type: { x: r.x + 30, y: r.y + 19, w: r.w - 34, h: 13 },
      sizeY: r.y + 36,
    };
  }

  drawPanel() {
    const r = this.panelRect(), z = this.zone;
    if (!r || !z) return;
    const gui = this.g.gui, L = this.panelLayout(r);
    gui.panel(r);
    this.swatch(z, r.x + 4, r.y + 6);
    // the name is its own rename field: plain text until it, or the pencil, is clicked
    if (this.field === "name") this.textField("name", L.name, z.name, "");
    else {
      const s = gui.hit("zone.panel.name", L.name);
      if (s.hover) { gui.fill(L.name, THEME.panel2); gui.stroke(L.name, THEME.hi); }
      gui.textIn(z.name, L.name.x + 4, L.name.y + 3, L.name.w - 8, THEME.accent);
      if (s.clicked) this.focus("name");
    }
    if (this.iconButton("zone.panel.rename", L.rename, "pencil", THEME.dim)) { if (this.field === "name") this.blur(); else this.focus("name"); }
    if (gui.button("zone.panel.close", L.close, "x", { noFocus: true })) { this.select(null); this.blip(340); return; }
    gui.text("Type", r.x + 6, L.type.y + 3, THEME.dim);
    this.dropButton("type", L.type, z.type ?? "None", z.type ? THEME.text : THEME.dim);
    gui.text("Size", r.x + 6, L.sizeY, THEME.dim);
    gui.text(`${z.cells.size} ${z.cells.size === 1 ? "cell" : "cells"}`, L.type.x + 4, L.sizeY, THEME.text);
  }

  // ------------------------------------------------------------ the drop-down
  private options(id: Drop["id"]): { value: string | null; label: string }[] {
    return id === "sort" ? ZONE_SORTS.map((s) => ({ value: s.value, label: s.label })) : [{ value: null, label: "None" }, ...this.zoning.types.map((t) => ({ value: t, label: t }))];
  }
  /** Where the open drop-down's rows are: under its button, or over it where there is no room below. */
  dropRect(): Rect | null {
    const d = this.drop;
    if (!d) return null;
    const L = this.g.hiLayout(), rows = Math.min(7, this.options(d.id).length), h = rows * ROW_H + 2, a = d.anchor;
    const below = a.y + a.h + 1;
    return { x: a.x, y: below + h <= L.lh - 2 ? below : a.y - h - 1, w: a.w, h };
  }
  covers(x: number, y: number): boolean { const r = this.dropRect(); return !!r && inside(r, x, y); }

  drawDrop() {
    const gui = this.g.gui, inp = gui.input;
    // a drop-down goes with the thing it hangs from
    if (this.drop?.id === "type" && !this.panelRect()) this.drop = null;
    if (this.drop?.id === "sort" && !(this.g.hud.rail.current === "zones" && this.page === "list")) this.drop = null;
    const d = this.drop, r = this.dropRect();
    if (!d || !r) return;
    // a press anywhere else puts it away, and goes no further (its own button closes it on release)
    if ((inp.pressed || inp.rpressed) && !inside(r, inp.mx, inp.my) && !inside(d.anchor, inp.mx, inp.my)) { this.drop = null; this.swallow = true; return; }
    gui.panel(r);
    const options = this.options(d.id), current = d.id === "sort" ? this.sort : this.zone?.type ?? null;
    const sel = options.findIndex((o) => o.value === current);
    const res = gui.list(`zone.options.${d.id}`, r, options.length, ROW_H, sel, (i, row, picked) => {
      gui.textIn(options[i].label, row.x + 4, row.y + 3, row.w - 8, picked ? THEME.accent : options[i].value === null ? THEME.dim : THEME.text);
    }, { noFocus: true });
    if (res.clicked < 0) return;
    const v = options[res.clicked].value;
    if (d.id === "sort") this.sort = v as ZoneSort;
    else if (this.selected !== null) setZoneType(this.g.world, this.selected, v);
    this.revealed = null;
    this.drop = null;
    this.blip(560);
  }

  /** After everything is drawn: a field that went away, or a press outside it, leaves it. */
  endFrame() {
    const inp = this.g.gui.input;
    if (this.field && !this.fresh && (!this.fieldRect || ((inp.pressed || inp.rpressed) && !inside(this.fieldRect, inp.mx, inp.my)))) this.blur();
    this.fresh = false; this.fieldRect = null;
    if (!inp.down && !inp.pressed) this.swallow = false;
  }

  // ------------------------------------------------------------ the map
  /** The tile under a point on the base layer (the host's mouse), as the world was last drawn. */
  tileAt(bx: number, by: number): { tx: number; ty: number } {
    const g = this.g, cam = g.renderer.lastView;
    return { tx: Math.floor((cam.x + (bx * g.vw) / BASE_W) / TS), ty: Math.floor((cam.y + (by * g.vh) / BASE_H) / TS) };
  }
  /** The zone a click on that point picks: none while the overlay is hidden. */
  pickAt(bx: number, by: number): PlayerZone | null {
    if (this.zoning.hidden) return null;
    const t = this.tileAt(bx, by);
    return zoneOnTile(this.zoning, this.g.area.id, t.tx, t.ty) ?? null;
  }

  /** Drawing mode's mouse, once a frame: a left drag creates or grows, a right drag trims. */
  paintPointer() {
    const g = this.g, gui = g.gui, m = g.mouse;
    const on = Number.isFinite(m.x);
    // (the release of a drag may come from outside the picture: it ends at the nearest tile)
    const at = on ? this.tileAt(Math.max(0, Math.min(BASE_W - 0.01, m.x)), Math.max(0, Math.min(BASE_H - 0.01, m.y))) : null;
    const overUi = gui.pointerOver;
    this.cursor = on && !overUi && !this.drag && zoneable(g.world, g.area.id, at!.tx, at!.ty) ? at : null;
    const button = m.pressed ? 0 : m.rpressed ? 2 : null;
    if (button !== null) {
      // the other button, mid drag, calls the drag off
      if (this.drag && this.drag.button !== button) { this.drag = null; this.blip(300); return; }
      if (at && !overUi && !this.swallow) this.drag = { button, sx: at.tx, sy: at.ty, ex: at.tx, ey: at.ty };
    }
    const d = this.drag;
    if (!d) return;
    if (at) { d.ex = at.tx; d.ey = at.ty; }
    if (!(d.button === 0 ? m.released : !m.rdown)) return;
    this.drag = null;
    const box = tileBox(d.sx, d.sy, d.ex, d.ey);
    if (d.button === 0) { if (paintZone(g.world, g.area.id, d.sx, d.sy, box).length) this.blip(560); }
    else if (eraseZones(g.world, g.area.id, box)) this.blip(300);
  }

  /** Is the overlay up? Drawing mode shows it whether or not it is hidden. Never over a cutscene. */
  get showing() { return this.g.screens.has("play") && (this.painting || !this.zoning.hidden); }
  /** The zone to draw outlined. */
  get outlined() { return this.painting ? null : this.selected; }

  /** What the world layer is to show over the lit frame (view/zoneOverlay.ts). */
  view(): ZoneView {
    const g = this.g, play = g.screens.has("play");
    let drag: ZoneView["drag"] = null;
    const d = this.drag;
    if (play && d) {
      const box = tileBox(d.sx, d.sy, d.ex, d.ey), area = g.area.id;
      if (d.button === 2) drag = { box, cells: [planErase(g.world, area, box)], color: "#ff4a3a", erase: true };
      else {
        const plan = planPaint(g.world, area, d.sx, d.sy, box);
        // new ground shows in the colour it is likely to get; growing, in the zone's own
        const color = plan.target ? ZONE_COLORS[plan.target.color % ZONE_COLORS.length] : "#e8f0e0";
        drag = { box, cells: plan.parts, color, erase: false };
      }
    }
    return { show: this.showing, picked: this.outlined, drag, cursor: play && this.painting ? this.cursor : null };
  }

  /** Drawing mode's tip, mid screen, and the size of the drag by the pointer. The mouse goes through both. */
  drawPaintHud() {
    if (!this.painting) return;
    const g = this.g, gui = g.gui, ctx = gui.ctx!, L = g.hiLayout(), inp = gui.input;
    const r = this.tipRect();
    // see-through while it is in the way of the work
    ctx.globalAlpha = this.drag ? 0.25 : inside(r, inp.mx, inp.my) ? 0.4 : 0.94;
    gui.fill({ x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 }, "#060507");
    gui.fill(r, THEME.panel);
    gui.stroke(r, THEME.hi);
    const keyW = Math.max(...PAINT_TIP.map(([k]) => textWidth2(k)));
    PAINT_TIP.forEach(([k, what], i) => {
      const y = r.y + 6 + i * (LINE_H2 + 1);
      drawText2(ctx, k, r.x + 8, y, THEME.accent);
      drawText2(ctx, what, r.x + 8 + (k === "Esc:" ? textWidth2(k) : keyW) + 5, y, THEME.text);
    });
    ctx.globalAlpha = 1;
    const d = this.drag;
    if (d && Number.isFinite(inp.mx)) {
      const text = `${Math.abs(d.ex - d.sx) + 1} x ${Math.abs(d.ey - d.sy) + 1}`, w = textWidth2(text) + 8;
      const t = { x: Math.min(inp.mx + 10, L.lw - w - 2), y: Math.min(inp.my + 10, L.lh - 15), w, h: 13 };
      gui.fill(t, "#08070a"); gui.stroke(t, d.button === 2 ? THEME.bad : THEME.hi);
      gui.text(text, t.x + 4, t.y + 3, THEME.text);
    }
  }
  tipRect(): Rect {
    const L = this.g.hiLayout(), keyW = Math.max(...PAINT_TIP.map(([k]) => textWidth2(k)));
    const w = Math.max(...PAINT_TIP.map(([, what]) => keyW + 5 + textWidth2(what))) + 16, h = PAINT_TIP.length * (LINE_H2 + 1) + 9;
    return { x: Math.round((L.lw - w) / 2), y: Math.round((L.lh - h) / 2), w, h };
  }
}
