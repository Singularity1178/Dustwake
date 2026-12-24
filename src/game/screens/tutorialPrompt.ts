// The question before a new game's opening: play with the tutorial's tips (ui/tutorial.ts) or without. Every new game
// comes through here: the main menu, and each "Wake again". It is asked in the menu's own place, over its picture.
// Esc goes back to the menu.
import type { Screen } from "../ui/screens";
import type { UiHost } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { hints, label, wrapLabel } from "../ui/text";
import { FLAGS } from "../content/flags";
import { clearFlag, setFlag } from "../world/world";
import { MENU_COL, menuRow } from "./mainMenu";
import { BASE_H as H } from "../view/zoom";

export interface TutorialPromptHost extends UiHost {
  /** The main menu's picture: a frame of its time, and drawing it. */
  stepMenuScene(dt: number): void;
  renderMenuScene(): void;
  toTitle(): void;
  /** The answer is in the world: on with the opening. */
  startIntro(): void;
}

/** Presses this soon are the ones that opened it (or a key mashed on the title), not an answer. */
const SETTLE = 0.25;
const CHOICES = ["WITH TIPS", "NO TIPS"];

export class TutorialPromptUi {
  readonly screen: Screen;
  /** 0: with the tutorial, 1: without. */
  choice = 0;
  private spots = new HotSpots();
  private last = { x: NaN, y: NaN };

  constructor(private g: TutorialPromptHost) {
    this.screen = { id: "tutorialPrompt", opaque: true, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
  }

  open() { this.choice = 0; this.spots.reset(); this.g.screens.set(this.screen); }

  private answer(i: number) {
    const w = this.g.world;
    if (i === 0) setFlag(w, FLAGS.tutorialOn); else clearFlag(w, FLAGS.tutorialOn);
    this.g.sfx.tone(520, 0.08, "triangle", 0.05);
    this.g.startIntro();
  }

  private update(dt: number) {
    const g = this.g;
    g.stepMenuScene(dt);
    if (this.screen.t < SETTLE) return;
    if (this.spots.update(g)) return;
    if (g.hit("escape")) { g.toTitle(); return; }
    if (g.hit("arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d")) { this.choice = 1 - this.choice; g.sfx.tone(500, 0.04, "square", 0.02); }
    if (g.hit("e", "enter", " ")) this.answer(this.choice);
  }

  private render() {
    const g = this.g, ctx = g.fctx, x = MENU_COL.x;
    g.renderMenuScene();
    this.spots.begin();
    label(ctx, "Play with the tutorial?", x, 98, "#f2dc94", "left", { bold: true });
    wrapLabel("Short tips appear as you come across things. They never stop the game.", MENU_COL.w).forEach((l, i) => label(ctx, l, x, 107 + i * 7, "#a89cb0"));
    CHOICES.forEach((text, i) => {
      const y = 134 + i * MENU_COL.row;
      menuRow(ctx, text, y, this.choice === i ? 1 : 0, g.t);
      this.spots.add(`choice:${i}`, { x: x - 6, y: y - 2, w: MENU_COL.w, h: MENU_COL.row }, { click: () => this.answer(i), fixed: true, glow: false });
    });
    const m = g.uiMouse, over = this.spots.over(g);
    if (m && over && (m.bx !== this.last.x || m.by !== this.last.y)) this.choice = Number(over.slice(-1));
    if (m) this.last = { x: m.bx, y: m.by };
    hints(ctx, [["E", "Confirm"], ["Esc", "Back"]], x, H - 11, "#a89cb0");
  }
}
