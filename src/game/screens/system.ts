// The system menu (Esc on the play screen): a mouse-driven shell on the
// high-resolution layer, with keyboard and gamepad parity through ui/gui.ts.
// Tabs: GAME (resume, quick save, continue, dev tools for generated areas, a
// timing graph), SAVES (every slot as a sortable table: save, load, export,
// import, delete, with confirmations), SETTINGS (the ui/settings.ts registry by
// category), CONTROLS (remap the play screen's keys) and LOG (the notification
// history). The main menu opens it too, for its Load game and Settings pages.
// The world behind it runs, unless Settings > Game > Pause on menu is on
// (Game.stepUnderMenu), and the scene keeps animating either way.
import { mainSaves } from "./menuStory";
import type { Game } from "../game";
import type { Screen } from "../ui/screens";
import { THEME, type Rect } from "../ui/gui";
import { LINE_H2 } from "../ui/font2";
import { SETTING_CATEGORIES, GRAPHICS_GROUPS, GRAPHICS_PRESETS, settingDefs, ACTIONS, keyLabel, type Action, type SettingDef } from "../ui/settings";
import { MANUAL_SLOTS, AUTO, BACKUPS, slotName } from "../world/saveStore";
import { speedLabel } from "../core/clock";
import { clockText } from "../content/daycycle";
import { worldHour } from "../sim/daytime";

const TABS = ["Game", "Saves", "Settings", "Controls", "Log"];
/** Over the main menu there is no game to speak of: Load game is the saves alone, Settings the settings and the keys. */
const MENU_LOAD = [1], MENU_SETTINGS = [2, 3];

/** 3725 s -> "1h 02m". */
export const playTimeText = (s: number) => `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
const kb = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
const when = (ms: number) => { if (!ms) return "-"; const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

export class SystemMenu {
  screen: Screen;
  tab = 0;
  private cat = 0;
  /** Display's subsection (0 General, 1 Graphics) and the page of Graphics. */
  private sub = 0;
  private gfxGroup = 0;
  private slotSel = 0;
  private actSel = -1;
  private logSel = -1;
  private confirm: { title: string; lines: string[]; buttons: string[]; run: (i: number) => void } | null = null;
  /** The action whose key is being remapped (the next key pressed binds it). */
  capturing: Action | null = null;
  status = "";

  constructor(private g: Game) {
    this.screen = { id: "system", opaque: false, t: 0, update: () => this.update(), render: () => this.render() };
  }

  open(tab?: number) {
    const g = this.g;
    if (!g.screens.has("system")) { g.screens.push(this.screen); g.sfx.tone(480, 0.06, "triangle", 0.03); }
    if (tab !== undefined) this.tab = tab;
    if (this.fromMenu) this.slotSel = Math.max(0, this.slots().indexOf(mainSaves(g.store)[0]?.slot ?? ""));
  }
  /** The rows of the Saves page: the manual slots, the autosave and its copies, then anything else that is stored. */
  private slots(): string[] {
    const slots: string[] = [...MANUAL_SLOTS, AUTO, ...Array.from({ length: BACKUPS }, (_, i) => `${AUTO}.${i + 1}`)];
    for (const m of this.g.store.list()) if (!slots.includes(m.slot)) slots.push(m.slot);
    return slots;
  }
  /** Opened from the main menu, not over a game. */
  private get fromMenu() { return !this.g.screens.has("play"); }
  close() {
    this.capturing = null; this.confirm = null;
    if (this.g.screens.is("system")) { this.g.screens.pop(); this.g.sfx.tone(360, 0.06, "triangle", 0.03); }
  }

  private update() {
    const g = this.g;
    // (the world behind the menu is stepped, or just animated, by the host: Game.stepUnderMenu)
    if (this.capturing) {
      for (const k of g.pressed) {
        if (k === "click") continue;
        if (k !== "escape") { g.settings.bind(this.capturing, k); this.status = `${ACTIONS.find((a) => a.id === this.capturing)?.label}: ${keyLabel(k)}`; }
        this.capturing = null;
        g.uiPressed.clear();
        g.stopRepeat(); // the key just bound must not go on to repeat into the widgets
        break;
      }
      return;
    }
    if (g.hit("escape") && !this.confirm && !g.gui.modal) this.close();
  }

  private render() {
    const g = this.g, gui = g.gui, L = g.hiLayout();
    const pw = Math.min(L.lw - 16, 440), ph = Math.min(L.lh - 16, 300);
    const r = { x: Math.round((L.lw - pw) / 2), y: Math.round((L.lh - ph) / 2), w: pw, h: ph };
    gui.fill({ x: 0, y: 0, w: L.lw, h: L.lh }, "rgba(4,3,6,0.45)");
    const pages = !this.fromMenu ? TABS.map((_, i) => i) : this.tab === 1 ? MENU_LOAD : MENU_SETTINGS;
    if (!pages.includes(this.tab)) this.tab = pages[0];
    gui.panel(r, !this.fromMenu ? "Dustwake" : this.tab === 1 ? "Load game" : "Settings");
    if (gui.button("sys.close", { x: r.x + r.w - 68, y: r.y + 3, w: 64, h: 12 }, "Close (Esc)", { noFocus: true })) this.close();
    if (pages.length > 1) this.tab = pages[gui.tabs("sys.tabs", { x: r.x + 4, y: r.y + 18, w: r.w - 8, h: 14 }, pages.map((i) => TABS[i]), pages.indexOf(this.tab), !this.capturing)];
    const top = pages.length > 1 ? 38 : 21, body = { x: r.x + 6, y: r.y + top, w: r.w - 12, h: r.h - top - 6 };
    if (this.tab === 0) this.gameTab(body);
    else if (this.tab === 1) this.savesTab(body);
    else if (this.tab === 2) this.settingsTab(body);
    else if (this.tab === 3) this.controlsTab(body);
    else this.logTab(body);
    if (this.confirm) {
      const c = this.confirm, i = gui.modalBox("sys.confirm", c.title, c.lines, c.buttons);
      if (i >= 0) { this.confirm = null; c.run(i); }
    }
    if (this.capturing) {
      const label = ACTIONS.find((a) => a.id === this.capturing)?.label ?? this.capturing;
      if (gui.modalBox("sys.capture", "Remap key", [`Press a key for "${label}".`, "Esc cancels."], ["Cancel"]) === 0) this.capturing = null;
    }
  }

  private ask(title: string, lines: string[], buttons: string[], run: (i: number) => void) { this.confirm = { title, lines, buttons, run }; }

  // ------------------------------------------------------------ GAME
  private gameTab(b: Rect) {
    const g = this.g, gui = g.gui, w = g.world, col = Math.round(b.w * 0.42);
    let y = b.y;
    const btn = (id: string, label: string, run: () => void, o: { tip?: string; disabled?: boolean } = {}) => { if (gui.button(id, { x: b.x, y, w: col, h: 14 }, label, o)) run(); y += 17; };
    btn("sys.resume", "Resume", () => this.close());
    btn("sys.quick", "Quick save", () => { if (g.saveGame("quick")) this.status = "Saved to the quick slot."; }, { tip: "The quick slot (K on the play screen)." });
    btn("sys.continue", "Continue (latest save)", () => this.ask("Load the latest save?", ["Progress since your last save will be lost."], ["Load", "Cancel"], (i) => { if (i === 0 && g.loadGame()) this.close(); }), { disabled: !g.store.list().length });
    btn("sys.title", "Wake again (new game)", () => this.ask("Start again?", ["A fresh world, from the opening. Unsaved progress is lost."], ["Start again", "Cancel"], (i) => { if (i === 0) { this.close(); g.wakeAgain(); } }));
    btn("sys.menu", "Main menu", () => this.ask("Leave for the main menu?", ["Saving first keeps this game as the autosave, which Continue goes on with."], ["Save and leave", "Leave", "Cancel"], (i) => {
      if (i !== 0 && i !== 1) return;
      this.close();
      if (!g.quitToMenu(i === 0)) { this.open(0); this.status = "It would not save, so nothing was left."; }
    }), { tip: "Back to the main menu, with or without saving." });
    y += 6;
    gui.text("Generated areas (dev)", b.x, y, THEME.accent); y += 13;
    const spec = w.specs.get(g.area.id);
    btn("sys.floor", "Create test floor here", () => { g.devCreateFloor("floor"); this.close(); }, { tip: "Make a generated floor (world/areaSpec.ts) linked under this spot, and go down into it. Its way up is the stair nook north of where you arrive." });
    btn("sys.cave", "Create cave here", () => { g.devCreateFloor("cave"); this.close(); }, { tip: "The same with the cave builder (cellular automaton)." });
    btn("sys.leave", "Leave this generated area", () => { g.devLeaveFloor(); this.close(); }, { disabled: !spec?.link, tip: "Back to the spot it hangs off (walking up its stair does the same)." });
    // the right column: where and when, the speed, and a timing graph
    const x = b.x + col + 12, cw = b.w - col - 12;
    let ty = b.y;
    const line = (s: string, c: string = THEME.text) => { gui.textIn(s, x, ty, cw, c); ty += LINE_H2; };
    line(`Area: ${spec?.label ?? g.area.id}`);
    line(`Day ${Math.floor(w.day) + 1}, ${clockText(worldHour(w))}   Played ${playTimeText(w.playTime)}`, THEME.dim);
    line(`Speed: ${speedLabel(g.speed)} (paused while this menu is open)`, THEME.dim);
    line(`Actors: ${w.actors.length}   Areas loaded: ${w.areas.size}   Generated: ${w.specs.size}`, THEME.dim);
    line(`LOD: ${w.lod ? `on (a${w.lod.counts.active} n${w.lod.counts.near} f${w.lod.counts.far})` : "off"}`, THEME.dim);
    ty += 4;
    gui.graph({ x, y: ty, w: cw, h: 44 }, g.perf.history, { min: 0, budget: 4, label: "sim ms / frame", unit: "ms" });
    ty += 48;
    gui.graph({ x, y: ty, w: cw, h: 34 }, g.perf.tickHistory, { min: 0, label: "ticks / frame", color: THEME.ok });
    if (this.status) gui.textIn(this.status, b.x, b.y + b.h - 10, b.w, THEME.ok);
  }

  // ------------------------------------------------------------ SAVES
  private savesTab(b: Rect) {
    const g = this.g, gui = g.gui, st = g.store;
    const slots = this.slots();
    const info = new Map(st.list().map((m) => [m.slot, m]));
    const rows = slots.map((s) => {
      const m = info.get(s);
      if (!m) return [slotName(s), "empty", "", "", "", ""];
      if (!m.ok) return [slotName(s), "DAMAGED", m.reason ?? "", "", "", kb(m.size)];
      return [slotName(s), m.area, `Day ${m.day + 1} ${clockText(m.hour)}`, playTimeText(m.playTime), when(m.savedAt), kb(m.size)];
    });
    const th = b.h - 40;
    const res = gui.table("sys.slots", { x: b.x, y: b.y, w: b.w, h: th }, [{ label: "Slot", w: 30 }, { label: "Area", w: 18 }, { label: "In game", w: 22 }, { label: "Played", w: 14 }, { label: "Saved", w: 18 }, { label: "Size", w: 12, align: "right" }], rows, this.slotSel, {
      color: (i) => (rows[i][1] === "DAMAGED" ? THEME.bad : rows[i][1] === "empty" ? THEME.faint : undefined),
    });
    this.slotSel = Math.max(0, res.sel);
    const slot = slots[this.slotSel] ?? "quick", manual = (MANUAL_SLOTS as readonly string[]).includes(slot), filled = st.has(slot);
    if (res.activated >= 0 && filled) this.load(slot);
    // (from the main menu there is nothing to save: the other four take the row)
    const n = this.fromMenu ? 4 : 5, bw = Math.floor((b.w - (n - 1) * 4) / n), y = b.y + th + 6, at = (i: number) => b.x + (bw + 4) * (i - (5 - n));
    if (!this.fromMenu && gui.button("sys.s.save", { x: b.x, y, w: bw, h: 14 }, "Save here", { disabled: !manual, tip: manual ? "Save the world into this slot (the copy it replaces is kept as a backup)." : "Autosaves are written by the game." })) {
      const doIt = () => { if (g.saveGame(slot)) this.status = `Saved to ${slotName(slot)}.`; };
      if (filled) this.ask("Overwrite?", [`${slotName(slot)} already holds a save. Its old copy is kept as a backup.`], ["Overwrite", "Cancel"], (i) => { if (i === 0) doIt(); });
      else doIt();
    }
    if (gui.button("sys.s.load", { x: at(1), y, w: bw, h: 14 }, "Load", { disabled: !filled })) this.load(slot);
    if (gui.button("sys.s.export", { x: at(2), y, w: bw, h: 14 }, "Export file", { disabled: !filled, tip: "Download this slot as a .json file." })) this.status = g.exportSlot(slot) ? `Exported ${slotName(slot)}.` : "Nothing to export.";
    if (gui.button("sys.s.import", { x: at(3), y, w: bw, h: 14 }, "Import file", { disabled: !manual, tip: "Read a .json save file into this slot (it is checked first)." })) { g.importToSlot(slot); this.status = "Choose a file..."; }
    if (gui.button("sys.s.delete", { x: at(4), y, w: bw, h: 14 }, "Delete", { disabled: !filled })) {
      this.ask("Delete?", [`Delete ${slotName(slot)}? This cannot be undone.`], ["Delete", "Cancel"], (i) => { if (i === 0) { st.delete(slot); this.status = `Deleted ${slotName(slot)}.`; } });
    }
    const msg = st.lastError ? `Store: ${st.lastError}` : this.status;
    if (msg) gui.textIn(msg, b.x, y + 18, b.w, st.lastError ? THEME.bad : THEME.ok);
  }

  private load(slot: string) {
    if (this.fromMenu) { this.close(); this.g.openSave(slot); return; }
    this.ask("Load this save?", [`Load ${slotName(slot)}? Progress since your last save will be lost.`], ["Load", "Cancel"], (i) => { if (i === 0 && this.g.loadGame(slot)) this.close(); });
  }

  // ------------------------------------------------------------ SETTINGS
  private settingsTab(b: Rect) {
    const g = this.g, gui = g.gui, s = g.settings;
    this.cat = gui.tabs("sys.cat", { x: b.x, y: b.y, w: b.w, h: 13 }, SETTING_CATEGORIES.map((c) => c.label), this.cat, false);
    const cat = SETTING_CATEGORIES[this.cat].id;
    let y = b.y + 19;
    // one option, as the widget its kind asks for (`r`: where, when not the next full-width row)
    const row = (d: SettingDef, r: Rect = { x: b.x, y, w: b.w, h: 14 }) => {
      if (d.kind === "slider") s.set(d.id, gui.slider(`set.${d.id}`, r, d.label, s.num(d.id), d.min ?? 0, d.max ?? 100, d.step ?? 1, (v) => `${Math.round(v)}${d.unit ?? (d.max === 100 ? "%" : "")}`, d.help));
      else if (d.kind === "toggle") s.set(d.id, gui.toggle(`set.${d.id}`, r, d.label, s.bool(d.id), d.help));
      else s.set(d.id, gui.choice(`set.${d.id}`, r, d.label, d.options ?? [], s.str(d.id), d.help));
      y = r.y + 17;
    };
    const defs = settingDefs().filter((x) => x.category === cat);
    if (cat === "display") {
      // Display has a subsection for the graphics; what is not graphics (the UI scale, the performance readout) is General
      this.sub = gui.tabs("sys.sub", { x: b.x, y, w: b.w, h: 13 }, ["General", "Graphics"], this.sub, false);
      y += 17;
      if (this.sub === 0) for (const d of defs.filter((x) => !x.section)) row(d);
      else this.graphicsPage(b, defs.filter((x) => x.section === "graphics"), () => y, (v) => { y = v; }, row);
    } else for (const d of defs) row(d);
    if (cat === "access") {
      const p = gui.palette;
      [["Alert", p.alert], ["Warning", p.warn], ["Info", p.info], ["Selection", p.select]].forEach(([n, c], i) => {
        const x = b.x + i * 70;
        gui.fill({ x, y: y + 2, w: 8, h: 8 }, c); gui.text(n, x + 11, y + 2, THEME.dim);
      });
      y += 14;
    }
    if (gui.button("sys.set.reset", { x: b.x, y: b.y + b.h - 16, w: 120, h: 14 }, "Reset all to defaults")) {
      this.ask("Reset settings?", ["Every setting and key goes back to its default."], ["Reset", "Cancel"], (i) => { if (i === 0) g.settings.resetAll(); });
    }
  }

  /** Display > Graphics: a preset, then the options a page at a time (lighting, shadows, world art, effects). */
  private graphicsPage(b: Rect, defs: SettingDef[], getY: () => number, setY: (y: number) => void, row: (d: SettingDef, r?: Rect) => void) {
    const g = this.g, gui = g.gui, s = g.settings;
    let y = getY();
    const cur = s.graphicsPreset();
    const rw = b.w - 58;
    const presets = [...GRAPHICS_PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: "custom", label: "Custom" }];
    const tip = `Sets the options below in one go. ${GRAPHICS_PRESETS.map((p) => `${p.label}: ${p.help}`).join(" ")} Custom is what you get by changing an option yourself.`;
    const pick = gui.choice("set.gfxPreset", { x: b.x, y, w: rw, h: 14 }, "Preset", presets, cur, tip);
    if (pick !== cur && pick !== "custom") s.applyGraphicsPreset(pick);
    if (gui.button("sys.gfx.reset", { x: b.x + rw + 4, y, w: b.w - rw - 4, h: 14 }, "Reset", { tip: "Put every graphics option, sliders included, back to its default." })) s.resetGraphics();
    y += 17;
    this.gfxGroup = gui.tabs("sys.gfx.group", { x: b.x, y, w: b.w, h: 13 }, GRAPHICS_GROUPS.map((x) => x.label), this.gfxGroup, false);
    y += 17;
    setY(y);
    const grp = GRAPHICS_GROUPS[this.gfxGroup];
    const shown = defs.filter((d) => d.group === grp.id && (!d.show || d.show((id) => s.get(id))));
    // (a page of toggles too long to stand above the reset button, as Detail is at the Large UI scale, goes in two columns)
    if (y + shown.length * 17 > b.y + b.h - 16 && shown.every((d) => d.kind === "toggle")) {
      const per = Math.ceil(shown.length / 2), w = Math.floor((b.w - 6) / 2);
      shown.forEach((d, i) => row(d, { x: i < per ? b.x : b.x + w + 6, y: y + (i % per) * 17, w, h: 14 }));
      setY(y + per * 17);
    } else for (const d of shown) row(d);
    const note = grp.note?.((id) => s.get(id));
    if (note) gui.textIn(note, b.x + 3, getY() + 2, b.w - 6, THEME.dim);
  }

  // ------------------------------------------------------------ CONTROLS
  private controlsTab(b: Rect) {
    const g = this.g, gui = g.gui;
    const rows = ACTIONS.map((a) => [a.label, g.settings.keys(a.id).map(keyLabel).join("  /  ")]);
    const res = gui.table("sys.keys", { x: b.x, y: b.y, w: b.w, h: b.h - 44 }, [{ label: "Action", w: 40 }, { label: "Keys (click or Enter to remap)", w: 60 }], rows, this.actSel);
    this.actSel = res.sel;
    if (res.clicked >= 0 || res.activated >= 0) this.capturing = ACTIONS[res.activated >= 0 ? res.activated : res.clicked].id;
    if (gui.button("sys.keys.reset", { x: b.x, y: b.y + b.h - 40, w: 110, h: 14 }, "Reset keys")) g.settings.resetKeys();
    gui.para("Gamepad: stick or D-pad moves, A uses, B backs out, Y opens the pack, LB / RB switch tabs, LT / RT change speed, Start opens this menu. Left click punches. Menus also take the mouse.", { x: b.x, y: b.y + b.h - 22, w: b.w, h: 24 });
    if (this.status) gui.textIn(this.status, b.x + 120, b.y + b.h - 37, b.w - 120, THEME.ok);
  }

  // ------------------------------------------------------------ LOG
  private logTab(b: Rect) {
    const g = this.g, gui = g.gui, h = g.notes.history;
    if (!h.length) { gui.text("Nothing has happened yet.", b.x, b.y, THEME.dim); return; }
    const res = gui.list("sys.log", { x: b.x, y: b.y, w: b.w, h: b.h }, h.length, 12, this.logSel, (i, row) => {
      const n = h[i], c = n.level === "alert" ? gui.palette.alert : n.level === "warn" ? gui.palette.warn : gui.palette.info;
      gui.fill({ x: row.x + 2, y: row.y + 2, w: 3, h: row.h - 4 }, c);
      gui.textIn(n.count > 1 ? `${n.text} (x${n.count})` : n.text, row.x + 9, row.y + 2, row.w - 12);
    });
    this.logSel = res.sel;
  }
}
