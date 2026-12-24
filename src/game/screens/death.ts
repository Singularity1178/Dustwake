// The golem has fallen: the prompt to load a save, over the world where it lies. Newest save first; with none to
// load, the only way on is a new game.
import { slotName } from "../world/saveStore";
import { clockText } from "../content/daycycle";
import { THEME } from "../ui/gui";
import type { Screen } from "../ui/screens";
import type { Game } from "../game";

/** Seconds before the prompt takes input, so a slam key still being hit does not choose for the player. */
const ARM = 0.6;

export class DeathUi {
  screen: Screen;
  private slots: ReturnType<Game["store"]["list"]> = [];
  private failed = "";

  constructor(private g: Game) {
    this.screen = { id: "death", opaque: false, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
  }

  open() {
    // the slots themselves, not their backups (loading a slot falls back to those by itself)
    this.slots = this.g.store.list().filter((m) => m.ok && !m.slot.endsWith(".bak") && !/^auto\.\d+$/.test(m.slot));
    this.failed = "";
    // the keyboard starts on the first button, so Enter alone loads the newest save
    this.g.gui.focus = this.slots.length ? `death.${this.slots[0].slot}` : "death.new";
    this.g.screens.push(this.screen);
  }

  private update(dt: number) {
    const g = this.g;
    g.stepDeath(dt);
    g.worldFrame(dt);
    if (this.screen.t > ARM && g.act("load")) this.load();
  }

  private load(slot?: string) {
    if (!this.g.loadGame(slot)) this.failed = "That save could not be loaded.";
  }

  private render() {
    const g = this.g, gui = g.gui, L = g.hiLayout(), ready = this.screen.t > ARM;
    const rows = this.slots.length, w = Math.min(L.lw - 16, 230), h = 79 + Math.max(1, rows) * 17;
    const r = { x: Math.round((L.lw - w) / 2), y: Math.round((L.lh - h) / 2), w, h };
    gui.fill({ x: 0, y: 0, w: L.lw, h: L.lh }, "rgba(20,4,6,0.5)");
    gui.panel(r, "The golem has fallen");
    let y = r.y + 22;
    gui.textIn(this.failed || (rows ? "Load a save to carry on." : "There is no save to load."), r.x + 8, y, w - 16, this.failed ? THEME.bad : THEME.dim);
    y += 14;
    for (const m of this.slots) {
      const when = m.savedAt ? `  -  day ${m.day + 1}, ${clockText(m.hour)}` : "";
      if (gui.button(`death.${m.slot}`, { x: r.x + 8, y, w: w - 16, h: 14 }, `Load ${slotName(m.slot)}${when}`) && ready) this.load(m.slot);
      y += 17;
    }
    if (!rows) y += 17;
    y += 4;
    if (gui.button("death.new", { x: r.x + 8, y, w: w - 16, h: 14 }, "Wake again (new game)") && ready) { g.wakeAgain(); return; }
    if (gui.button("death.menu", { x: r.x + 8, y: y + 17, w: w - 16, h: 14 }, "Main menu") && ready) g.quitToMenu(false);
  }
}
