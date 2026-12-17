// The management rail: a column of icons on the left edge of the play screen and the window one of them opens
// (RimWorld's main tabs, stood on end). Part of the HUD on the high-resolution layer (view/hudHi.ts), like the speed
// bar: the world keeps running, the golem keeps walking, and it takes the mouse only (never the keyboard focus, so
// W / S / E / Enter / Space stay the golem's).
//
// At rest it is narrow and see-through. Under the pointer it turns solid and slides out to name every icon. With a
// window open it stays narrow (it would cover the window) and names just the icon pointed at.
//
// The Zones window is built (view/zoneUi.ts), and Work's two tabs (view/workUi.ts, view/scheduleUi.ts). The rest are placeholders
// (ui/menus.ts): their category tabs switch, nothing else does anything yet.
import type { Game } from "../game";
import { THEME, inside, type Rect } from "../ui/gui";
import { drawText2, textWidth2, CELL_H2 } from "../ui/font2";
import { MENUS, menuDef, ICON_SIZE, type MenuDef, type MenuId, type MenuBody } from "../ui/menus";
import { MONO } from "../ui/monologue";
import { BASE_H } from "./zoom";
import { PAGE_TITLES, ZONE_MENU_H } from "./zoneUi";
import { WORK_HINT } from "./workUi";
import { SCHEDULE_HINT } from "./scheduleUi";

export const RAIL = {
  /** Gap to the screen's left edge, and the rail's width at rest and slid out (logical px of the hi layer). */
  x: 3, w: 22, open: 78,
  /** A button's height, the gap between buttons and the extra room a group's rule takes. */
  row: 17, gap: 1, rule: 3, pad: 2,
  /** Seconds the pointer rests on it before it slides out, stays out after leaving, and the slide takes. */
  delay: 0.08, linger: 0.2, slide: 0.12,
} as const;

/** The left edge of whatever else the HUD puts on that side: just clear of the resting rail. */
export const HUD_LEFT = RAIL.x + RAIL.w + 3;

const HEAD = 16, TABS = 14, FOOT = 13;

export class MenuRail {
  /** The menu whose window is up. */
  current: MenuId | null = null;
  /** 0 at rest .. 1 slid out. */
  k = 0;
  private tabOf = new Map<MenuId, number>();
  private overT = 0;
  private awayT = 0;
  private want = false;

  constructor(private g: Game) {}

  /** A new session: nothing open. */
  reset() { this.current = null; this.tabOf.clear(); this.g.hud?.zones.reset(); this.g.hud?.work.reset(); this.g.hud?.schedule.reset(); this.k = 0; this.overT = 0; this.awayT = 0; this.want = false; }

  open(id: MenuId) {
    // a window puts zone drawing away, and the zone menu starts at its first page
    this.g.hud.zones.stopPaint(false);
    this.g.hud.zones.closed();
    this.g.hud.work.closed();
    this.g.hud.schedule.closed();
    this.current = id;
    this.k = 0; this.want = false;
    // the window takes the inspector's place
    this.g.hud.inspect = null;
  }
  /** Close the window. True if one was up. */
  close(): boolean {
    if (!this.current) return false;
    this.g.hud.zones.closed();
    this.g.hud.work.closed();
    this.g.hud.schedule.closed();
    this.current = null;
    this.overT = 0;
    return true;
  }
  toggle(id: MenuId) {
    if (this.current === id) this.close(); else this.open(id);
    this.g.sfx.tone(this.current ? 520 : 340, 0.05, "triangle", 0.03);
  }
  tab(id: MenuId) { return this.tabOf.get(id) ?? 0; }

  // ------------------------------------------------------------ layout
  /** The rail as it is now. Centred down the left edge, but never up in the corner where the golem's thoughts are typed. */
  rect(): Rect {
    const L = this.g.hiLayout();
    const rules = MENUS.filter((m, i) => i > 0 && m.group !== MENUS[i - 1].group).length;
    const h = RAIL.pad * 2 + MENUS.length * (RAIL.row + RAIL.gap) - RAIL.gap + rules * RAIL.rule;
    const thoughts = Math.ceil(((MONO.y + MONO.maxLines * MONO.pitch + 1) * L.lh) / BASE_H);
    const y = Math.min(L.lh - h - RAIL.x, Math.max(thoughts, Math.round((L.lh - h) / 2)));
    const e = this.k * this.k * (3 - 2 * this.k);
    // (after a cutscene it slides in from off the left edge)
    const away = Math.round((1 - this.g.hudReveal) * (RAIL.x + RAIL.w + 2));
    return { x: RAIL.x - away, y, w: Math.round(RAIL.w + (RAIL.open - RAIL.w) * e), h };
  }

  /** Each menu's button, top to bottom. */
  buttons(): { def: MenuDef; r: Rect }[] {
    const rail = this.rect();
    let y = rail.y + RAIL.pad;
    return MENUS.map((def, i) => {
      if (i > 0 && def.group !== MENUS[i - 1].group) y += RAIL.rule;
      const r = { x: rail.x + RAIL.pad, y, w: rail.w - RAIL.pad * 2, h: RAIL.row };
      y += RAIL.row + RAIL.gap;
      return { def, r };
    });
  }

  /**
   * The open window's place: beside the rail, level with its top. Narrow enough to leave the golem (mid screen) in
   * sight, and ending above the notice and item toast at the foot of the screen. The Work window is the exception in
   * width: its grids take what they need (the schedule's day of boxes more than the priorities; the tabs keep to the
   * narrower of the two, so they don't move under the pointer).
   */
  windowRect(): Rect {
    const L = this.g.hiLayout(), y = this.rect().y;
    const w = this.current === "work"
      ? Math.min((this.tab("work") === 0 ? this.g.hud.work : this.g.hud.schedule).preferredWidth(), L.lw - HUD_LEFT - 3)
      : Math.min(210, Math.round(L.lw / 2) - HUD_LEFT - 42);
    const bottom = Math.floor((L.lh * (BASE_H - 44)) / BASE_H);
    // (the zone menu's first page is just its buttons: no taller than they need)
    const max = this.current === "zones" && this.g.hud.zones.page === "main" ? ZONE_MENU_H : 180;
    return { x: HUD_LEFT, y, w, h: Math.min(max, bottom - y) };
  }

  /** Is the point (logical px) on the rail or its window? */
  covers(x: number, y: number): boolean {
    return inside(this.rect(), x, y) || (this.current !== null && inside(this.windowRect(), x, y));
  }

  // ------------------------------------------------------------ drawing
  /** `blocked`: something else has the pointer (a context menu over it, a selection box being dragged across it). */
  render(blocked = false) {
    const gui = this.g.gui;
    gui.masked(blocked, () => {
      const inp = gui.input;
      if (this.covers(inp.mx, inp.my)) {
        gui.over = true;
        gui.wantsWheel = true; // scrolling over the interface never zooms the world
        // (but on the Work menu's grids the right button is theirs: it steps a number down, or erases an hour)
        if (this.current && inp.rpressed && !this.takesRight(inp.mx, inp.my)) { this.close(); return this.drawRail(); }
      }
      this.slide();
      if (this.current) this.drawWindow(menuDef(this.current));
      this.drawRail();
    });
  }

  /**
   * The rail alone, for the HUD kept in view behind a menu (the pack, a station, the Esc menu): its icons and the one
   * of an open window, but not the window itself, which would lie over the menu. Call it with the pointer taken away
   * (Gui.inert): it only draws, and the rail folds back in if it was slid out.
   */
  renderStatic() {
    this.slide();
    this.drawRail();
  }

  /** Is the point somewhere in the open window where a right-click means something other than "close"? */
  private takesRight(x: number, y: number): boolean {
    return this.current === "work" && inside(this.bodyRect(), x, y);
  }

  /** The open window's body, below its tabs and above its footer. */
  bodyRect(): Rect {
    const r = this.windowRect();
    return { x: r.x + 4, y: r.y + HEAD + TABS + 3, w: r.w - 8, h: r.h - HEAD - TABS - FOOT - 3 };
  }

  private slide() {
    const inp = this.g.gui.input, dt = inp.dt;
    if (this.current) { this.k = 0; this.overT = 0; this.want = false; return; }
    if (inside(this.rect(), inp.mx, inp.my)) {
      this.awayT = 0; this.overT += dt;
      if (this.overT >= RAIL.delay) this.want = true;
    } else {
      this.overT = 0; this.awayT += dt;
      if (this.awayT >= RAIL.linger) this.want = false;
    }
    this.k = Math.max(0, Math.min(1, this.k + (this.want ? dt : -dt) / RAIL.slide));
  }

  private drawRail() {
    const gui = this.g.gui, ctx = gui.ctx!, inp = gui.input;
    const rail = this.rect(), hovering = inside(rail, inp.mx, inp.my), solid = hovering || this.k > 0 || this.current !== null;
    // the backdrop alone is faded at rest: the icons stay clear enough to find at a glance
    ctx.globalAlpha = solid ? 0.96 : 0.55;
    gui.fill({ x: rail.x - 1, y: rail.y - 1, w: rail.w + 2, h: rail.h + 2 }, "#060507");
    gui.fill(rail, THEME.panel);
    ctx.globalAlpha = solid ? 1 : 0.7;
    gui.stroke(rail, THEME.edge);
    ctx.globalAlpha = 1;
    let tag: { text: string; r: Rect } | null = null, group = MENUS[0].group, picked: MenuId | null = null;
    for (const { def, r } of this.buttons()) {
      if (def.group !== group) { group = def.group; gui.fill({ x: r.x + 2, y: r.y - 3, w: r.w - 4, h: 1 }, THEME.edge); }
      const s = gui.hit(`menu.${def.id}`, r), on = this.current === def.id;
      if (on || s.hover) {
        gui.fill(r, on ? THEME.accentDim : s.held ? THEME.sel : THEME.panel2);
        gui.stroke(r, on ? THEME.accent : THEME.hi);
      }
      ctx.globalAlpha = solid ? 1 : 0.85;
      this.icon(def, r.x + Math.floor((RAIL.w - RAIL.pad * 2 - ICON_SIZE) / 2), r.y + Math.floor((r.h - ICON_SIZE) / 2));
      ctx.globalAlpha = 1;
      // the name appears once there is room for the whole of it
      const lx = r.x + 21;
      if (this.k > 0 && lx + textWidth2(def.label) <= r.x + r.w - 1) drawText2(ctx, def.label, lx, r.y + Math.round((r.h - CELL_H2) / 2) + 1, s.hover ? THEME.text : "#cfc8b8");
      // (not for the open window's own icon: its title says it, and the tag would lie over the window's first row)
      if (s.hover && this.current && !on) tag = { text: def.label, r };
      if (s.clicked) picked = def.id;
    }
    if (tag) {
      const t = { x: rail.x + rail.w + 3, y: tag.r.y + 2, w: textWidth2(tag.text) + 8, h: 13 };
      gui.fill(t, "#08070a"); gui.stroke(t, THEME.hi);
      gui.text(tag.text, t.x + 4, t.y + 3, THEME.text);
    }
    // (after the loop: opening or closing changes the rail's own width)
    if (picked) this.toggle(picked);
  }

  private icon(def: MenuDef, x: number, y: number) {
    const gui = this.g.gui;
    def.icon.forEach((row, j) => {
      for (let i = 0; i < row.length;) {
        const c = row[i];
        let n = 1;
        while (row[i + n] === c) n++;
        if (c !== ".") gui.fill({ x: x + i, y: y + j, w: n, h: 1 }, c === "+" ? def.shade : def.color);
        i += n;
      }
    });
  }

  private drawWindow(def: MenuDef) {
    const gui = this.g.gui, r = this.windowRect();
    gui.panel(r);
    // title bar: the menu's icon and name, and the close button
    const zones = def.id === "zones" ? this.g.hud.zones : null;
    gui.fill({ x: r.x + 1, y: r.y + 2, w: r.w - 2, h: HEAD - 2 }, THEME.panel2);
    // a page inside a menu has a way back where the menu's icon is
    if (zones && zones.page !== "main") zones.backButton({ x: r.x + 4, y: r.y + 4, w: 13, h: 11 });
    else this.icon(def, r.x + 5, r.y + 4);
    gui.text(zones ? PAGE_TITLES[zones.page] : def.label, r.x + 20, r.y + 6, THEME.accent);
    if (gui.button("menu.close", { x: r.x + r.w - 15, y: r.y + 4, w: 11, h: 11 }, "x", { tip: "Close (Esc)", noFocus: true })) {
      this.close(); this.g.sfx.tone(340, 0.05, "triangle", 0.03);
      return;
    }
    if (zones) return zones.drawWindow(r);
    // category tabs
    const at = this.tab(def.id);
    const tw = ((def.id === "work" ? Math.min(r.w, this.g.hud.work.preferredWidth()) : r.w) - 8) / def.tabs.length;
    def.tabs.forEach((t, i) => {
      const tr = { x: Math.round(r.x + 4 + i * tw), y: r.y + HEAD + 2, w: Math.round(tw) - 2, h: TABS - 2 };
      const s = gui.hit(`menu.${def.id}.tab${i}`, tr), sel = i === at;
      gui.fill(tr, sel ? THEME.panel2 : s.hover ? THEME.row : THEME.bg);
      gui.fill({ x: tr.x, y: tr.y + tr.h - 2, w: tr.w, h: 2 }, sel ? THEME.accent : THEME.edge);
      gui.textIn(t.label, tr.x + 1, tr.y + 2, tr.w - 2, sel ? THEME.accent : s.hover ? THEME.text : THEME.dim, "center");
      if (s.clicked) { this.tabOf.set(def.id, i); this.g.sfx.tone(460, 0.04, "triangle", 0.025); }
    });
    const body = this.bodyRect(), shape = def.tabs[this.tab(def.id)].body;
    if (shape.kind === "priorities") {
      this.g.hud.work.draw(body);
      gui.textIn(WORK_HINT, r.x + 4, r.y + r.h - 10, r.w - 8, THEME.dim, "center");
      return;
    }
    if (shape.kind === "schedule") {
      this.g.hud.schedule.draw(body);
      gui.textIn(SCHEDULE_HINT, r.x + 4, r.y + r.h - 10, r.w - 8, THEME.dim, "center");
      return;
    }
    gui.fill(body, THEME.bg); gui.stroke(body, THEME.edge);
    this.placeholder(shape, { x: body.x + 3, y: body.y + 3, w: body.w - 6, h: body.h - 6 });
    gui.text("Placeholder - not working yet", r.x + r.w / 2, r.y + r.h - 10, THEME.dim, "center");
  }

  /** The empty shape of a menu's contents: headings where they are known, blank bars where its data will go. */
  private placeholder(b: MenuBody, r: Rect) {
    const gui = this.g.gui;
    const blank = (x: number, y: number, w: number, h = 3) => gui.fill({ x, y, w, h }, THEME.track);
    const box = (q: Rect, c: string = THEME.row) => { gui.fill(q, c); gui.stroke(q, THEME.edge); };
    /** How many rows of `h` fit from `top`. */
    const rows = (top: number, h: number) => Math.max(0, Math.floor((r.y + r.h - top) / h));
    // blank bars of uneven length, the same every frame
    const len = (i: number, max: number) => Math.round(max * [0.8, 0.55, 0.7, 0.45, 0.65, 0.9, 0.5][i % 7]);
    switch (b.kind) {
      case "tiles": {
        const cols = Math.max(1, Math.floor((r.w + 3) / 31)), cw = (r.w + 3) / cols, n = Math.max(1, rows(r.y, 34));
        const ch = Math.floor((r.h + 3) / n);
        for (let j = 0; j < n; j++) for (let i = 0; i < cols; i++) {
          const q = { x: Math.round(r.x + i * cw), y: r.y + j * ch, w: Math.round(cw) - 3, h: ch - 3 };
          box(q);
          gui.fill({ x: q.x + Math.round(q.w / 2) - 6, y: q.y + Math.round(q.h / 2) - 9, w: 12, h: 12 }, THEME.track);
          blank(q.x + 4, q.y + q.h - 6, q.w - 8);
        }
        break;
      }
      case "table": {
        gui.fill({ x: r.x, y: r.y, w: r.w, h: 11 }, THEME.panel2);
        let x = r.x;
        const at = b.cols.map(([name, share]) => {
          const c = { x: Math.round(x), w: Math.round(r.w * share) };
          gui.textIn(name, c.x + 3, r.y + 2, c.w - 4, THEME.dim);
          x += r.w * share;
          return c;
        });
        for (let j = 0, y = r.y + 12; j < rows(r.y + 12, 11); j++, y += 11) {
          gui.fill({ x: r.x, y, w: r.w, h: 10 }, j % 2 ? THEME.rowAlt : THEME.row);
          at.forEach((c, i) => blank(c.x + 3, y + 4, len(i + j * 2, c.w - 8)));
        }
        break;
      }
      case "tree": {
        const detail = 20, area = r.h - detail - 3, nw = Math.floor((r.w - 24) / 3), nh = 13;
        const node = (c: number, v: number) => ({ x: r.x + c * (nw + 12), y: Math.round(r.y + v * (area - nh)), w: nw, h: nh });
        const nodes = [node(0, 0.5), node(1, 0.1), node(1, 0.9), node(2, 0), node(2, 0.5), node(2, 1)];
        for (const [from, to] of [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5]]) {
          const p = nodes[from], q = nodes[to], x0 = p.x + p.w, y0 = p.y + 6, y1 = q.y + 6;
          gui.fill({ x: x0, y: y0, w: 6, h: 1 }, THEME.hi);
          gui.fill({ x: x0 + 6, y: Math.min(y0, y1), w: 1, h: Math.abs(y1 - y0) + 1 }, THEME.hi);
          gui.fill({ x: x0 + 6, y: y1, w: q.x - x0 - 6, h: 1 }, THEME.hi);
        }
        nodes.forEach((q, i) => { box(q); blank(q.x + 4, q.y + 5, len(i, q.w - 8)); });
        const d = { x: r.x, y: r.y + r.h - detail, w: r.w, h: detail };
        box(d, THEME.panel);
        blank(d.x + 4, d.y + 5, len(0, d.w * 0.6)); blank(d.x + 4, d.y + 12, len(5, d.w * 0.8));
        break;
      }
      case "split": {
        const lw = Math.round(r.w * 0.42);
        for (let j = 0, y = r.y; j < rows(r.y, 15); j++, y += 15) {
          box({ x: r.x, y, w: lw, h: 14 });
          gui.fill({ x: r.x + 3, y: y + 3, w: 8, h: 8 }, THEME.track);
          blank(r.x + 15, y + 6, len(j, lw - 20));
        }
        const d = { x: r.x + lw + 3, y: r.y, w: r.w - lw - 3, h: r.h };
        box(d, THEME.panel);
        box({ x: d.x + 4, y: d.y + 4, w: 20, h: 20 });
        blank(d.x + 28, d.y + 8, d.w - 36); blank(d.x + 28, d.y + 16, len(3, d.w - 36));
        for (let j = 0, y = d.y + 30; y + 4 < d.y + d.h; j++, y += 9) blank(d.x + 4, y, len(j, d.w - 8));
        break;
      }
      case "meters": {
        for (let j = 0, y = r.y; j < rows(r.y, 21); j++, y += 21) {
          box({ x: r.x, y, w: r.w, h: 19 });
          box({ x: r.x + 3, y: y + 3, w: 13, h: 13 }, THEME.track);
          blank(r.x + 20, y + 8, len(j, r.w * 0.35));
          // a standing meter, empty, with its middle (neutral) marked
          const m = { x: r.x + Math.round(r.w * 0.55), y: y + 7, w: Math.round(r.w * 0.45) - 5, h: 5 };
          box(m, THEME.bg);
          gui.fill({ x: m.x + Math.round(m.w / 2), y: m.y - 2, w: 1, h: m.h + 4 }, THEME.hi);
        }
        break;
      }
      case "feed": {
        for (let j = 0, y = r.y; j < rows(r.y, 12); j++, y += 12) {
          gui.fill({ x: r.x, y, w: r.w, h: 11 }, j % 2 ? THEME.rowAlt : THEME.row);
          gui.fill({ x: r.x, y, w: 2, h: 11 }, THEME.edge);
          blank(r.x + 6, y + 4, 18);
          blank(r.x + 30, y + 4, len(j, r.w - 36));
        }
        break;
      }
    }
  }
}
