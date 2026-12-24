// The main menu: Continue, New game, Load game, Settings, over the halls and the country above them (menuScene.ts).
// The highlight does more than mark a row: on New game the halls behind go dark and the golem slumps where a new game
// finds it, on the others they are as the newest save left them. Load game and Settings are the system menu's own
// pages (screens/system.ts), opened over this.
import type { Game } from "../game";
import type { Screen } from "../ui/screens";
import { HotSpots } from "../ui/spots";
import { label, wrapLabel } from "../ui/text";
import { drawText } from "../font";
import { clockText } from "../content/daycycle";
import { LOGO, logoSprite } from "../art/logo";
import { MenuScene } from "./menuScene";
import { mainSaves, readStory, type MenuStory } from "./menuStory";
import { playTimeText } from "./system";
import { BASE_H as H } from "../view/zoom";

export type MenuItem = "continue" | "new" | "load" | "settings";
const ITEMS: readonly { id: MenuItem; name: string }[] = [
  { id: "continue", name: "CONTINUE" }, { id: "new", name: "NEW GAME" }, { id: "load", name: "LOAD GAME" }, { id: "settings", name: "SETTINGS" },
];
/** The column the menu (and the question after New game) is set in, and the first row's top. */
export const MENU_COL = { x: 14, w: 94, y: 97, row: 14 } as const;
/** Presses this soon after it opens are left over from whatever opened it. */
const SETTLE = 0.2;

/** One row of the menu: its name in the carved capitals, the golem's eye beside the one picked. `on`: 0..1, how far it is picked. */
export function menuRow(ctx: CanvasRenderingContext2D, name: string, y: number, on: number, t: number, dead = false) {
  const x = MENU_COL.x + Math.round(on * 7);
  if (on > 0.05) {
    ctx.globalAlpha = on * 0.5; ctx.fillStyle = "#4a3a72"; ctx.fillRect(MENU_COL.x - 6, y - 2, Math.round((MENU_COL.w + 2) * on), 14);
    ctx.globalAlpha = on; ctx.fillStyle = "#a070ff"; ctx.fillRect(MENU_COL.x - 6, y - 2, 1, 14);
    const lid = Math.sin(t * 1.7) > -0.97 ? 1 : 0;
    ctx.fillStyle = "#2a6a7a"; ctx.fillRect(MENU_COL.x - 2, y + 3, 6, 4);
    if (lid) { ctx.fillStyle = "#7fe8ff"; ctx.fillRect(MENU_COL.x - 1, y + 4, 4, 2); ctx.fillStyle = "#e8fcff"; ctx.fillRect(MENU_COL.x + 1, y + 4, 1, 1); }
    ctx.globalAlpha = 1;
  }
  drawText(ctx, name, x + 1, y + 1, "#0c0910", 2);
  drawText(ctx, name, x, y, dead ? "#4c4556" : on > 0.5 ? "#fff0cc" : "#b8aca8", 2);
}

export class MainMenu {
  readonly screen: Screen;
  readonly scene = new MenuScene();
  sel: MenuItem = "new";
  /** What the scene shows of the newest save; null with none to show. */
  story: MenuStory | null = null;
  private saves = 0;
  private spots = new HotSpots();
  private on: Record<MenuItem, number> = { continue: 0, new: 0, load: 0, settings: 0 };
  private last = { x: NaN, y: NaN };
  /** Something to say in place of the row's own line (a save that would not open). */
  private notice = "";
  private seen: unknown = null;

  constructor(private g: Game) {
    this.screen = { id: "title", opaque: true, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
  }

  /** Go to the menu. It starts on Continue if there is a game to go on with. */
  open(notice = "") {
    this.g.screens.set(this.screen);
    this.notice = notice;
    this.spots.reset();
    this.refresh();
    this.sel = this.story ? "continue" : "new";
    this.scene.settle(this.sel !== "new", this.story);
  }

  /** Read the saves again (the store has just opened, or one was loaded, imported or deleted). */
  refresh() {
    this.story = readStory(this.g.store);
    this.saves = mainSaves(this.g.store).length;
    this.seen = this.stamp();
    if (!this.usable(this.sel)) this.sel = "new";
  }
  private stamp() { return `${this.g.store.revision}`; }

  usable(id: MenuItem) { return id === "continue" ? !!this.story : id === "load" ? this.g.store.any() : true; }

  private pick(id: MenuItem) {
    if (id === this.sel || !this.usable(id)) return;
    this.sel = id; this.notice = "";
    this.g.sfx.tone(id === "new" ? 330 : 500, 0.05, "triangle", 0.03);
  }

  choose(id: MenuItem) {
    const g = this.g;
    if (!this.usable(id)) return;
    this.sel = id; this.notice = "";
    g.sfx.init();
    g.sfx.tone(560, 0.09, "triangle", 0.05);
    if (id === "continue") g.openSave();
    else if (id === "new") g.tutorialPrompt.open();
    else g.systemMenu.open(id === "load" ? 1 : 2);
  }

  /** The scene behind, also under the question a new game asks. */
  stepScene(dt: number) { this.scene.update(dt, this.sel !== "new" && !!this.story && !this.g.screens.is("tutorialPrompt"), this.story); }

  private update(dt: number) {
    const g = this.g;
    if (g.store && this.seen !== this.stamp()) this.refresh();
    this.stepScene(dt);
    for (const it of ITEMS) this.on[it.id] += ((this.sel === it.id ? 1 : 0) - this.on[it.id]) * (1 - Math.exp(-dt * 16));
    if (this.screen.t < SETTLE) return;
    // the pointer picks a row as it comes onto it; lying still it leaves the keys alone
    const m = g.uiMouse, moved = m.bx !== this.last.x || m.by !== this.last.y;
    this.last = { x: m.bx, y: m.by };
    const over = this.spots.over(g) as MenuItem | null;
    if (moved && over) this.pick(over);
    if (this.spots.update(g)) return;
    const rows = ITEMS.filter((it) => this.usable(it.id)), i = rows.findIndex((it) => it.id === this.sel), n = rows.length;
    if (g.navHit("arrowup", "w")) this.pick(rows[(i - 1 + n) % n].id);
    if (g.navHit("arrowdown", "s")) this.pick(rows[(i + 1) % n].id);
    if (g.act("load") && this.usable("continue")) { this.choose("continue"); return; }
    if (g.hit("e", "enter", " ")) this.choose(this.sel);
  }

  /** The line under the menu: what the row picked would do. */
  private about(): string[] {
    const s = this.story;
    if (this.notice) return [this.notice];
    if (this.sel === "continue" && s) return [`Day ${s.meta.day + 1}, ${clockText(s.meta.hour)}. ${s.place}.`, `${s.workers ? `${s.workers} worker${s.workers === 1 ? "" : "s"}. ` : ""}Played ${playTimeText(s.meta.playTime)}.`];
    if (this.sel === "new") return ["A golem wakes in the dark, with one arm and no orders."];
    if (this.sel === "load") return [`${this.saves} saved game${this.saves === 1 ? "" : "s"}.`];
    return ["Sound, display, controls and more."];
  }

  /** The scene and the name over it. */
  renderBack() {
    const g = this.g, ctx = g.fctx, t = g.t, m = g.uiMouse;
    this.scene.render(ctx, t, this.story, { x: m.bx, y: m.by });
    const s = logoSprite(), x = MENU_COL.x - 1, y = 14;
    ctx.drawImage(s.a, x - s.ax, y - s.ay);
    if (Math.sin(t * 0.9) > -0.985) {
      const wake = 0.55 + 0.45 * this.scene.awake;
      ctx.globalAlpha = wake; ctx.fillStyle = "#7fe8ff"; ctx.fillRect(x + LOGO.eye.x, y + LOGO.eye.y - 2, 2, 2);
      ctx.fillStyle = "#e8fcff"; ctx.fillRect(x + LOGO.eye.x, y + LOGO.eye.y - 2, 1, 1); ctx.globalAlpha = 1;
    }
  }

  private render() {
    const g = this.g, ctx = g.fctx;
    this.renderBack();
    // (with the system menu open over it only the picture stays)
    if (!g.screens.is("title")) return;
    this.spots.begin();
    ITEMS.forEach((it, i) => {
      const y = MENU_COL.y + i * MENU_COL.row, ok = this.usable(it.id);
      menuRow(ctx, it.name, y, ok ? this.on[it.id] : 0, g.t, !ok);
      if (ok) this.spots.add(it.id, { x: MENU_COL.x - 6, y: y - 2, w: MENU_COL.w, h: MENU_COL.row }, { click: () => this.choose(it.id), fixed: true, glow: false });
    });
    let y = MENU_COL.y + ITEMS.length * MENU_COL.row + 5;
    for (const line of this.about()) for (const l of wrapLabel(line, MENU_COL.w)) if (y < H - 6) { label(ctx, l, MENU_COL.x, y, this.notice ? "#f0a088" : "#a89cb0"); y += 7; }
  }
}
