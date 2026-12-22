// The question before a new game's opening: play with the tutorial's tips (ui/tutorial.ts) or without. Every new game
// comes through here: the title, and each "Wake again". Esc goes back to the title.
import type { Screen } from "../ui/screens";
import type { UiHost } from "../ui/kit";
import { UI } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { hints, label } from "../ui/text";
import { FLAGS } from "../content/flags";
import { clearFlag, setFlag } from "../world/world";
import { renderTitleBack, type CardMote } from "./cards";
import { BASE_W as W, BASE_H as H } from "../view/zoom";

export interface TutorialPromptHost extends UiHost {
  readonly particles: readonly CardMote[];
  titleEmbers(dt: number): void;
  toTitle(): void;
  /** The answer is in the world: on with the opening. */
  startIntro(): void;
}

/** Presses this soon are the ones that opened it (or a key mashed on the title), not an answer. */
const SETTLE = 0.25;
const CHOICES = ["Enable tutorial", "Skip tutorial"];

export class TutorialPromptUi {
  readonly screen: Screen;
  /** 0: with the tutorial, 1: without. */
  choice = 0;
  private spots = new HotSpots();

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
    g.titleEmbers(dt);
    if (this.screen.t < SETTLE) return;
    if (this.spots.update(g)) return;
    if (g.hit("escape")) { g.toTitle(); return; }
    if (g.hit("arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d")) { this.choice = 1 - this.choice; g.sfx.tone(500, 0.04, "square", 0.02); }
    if (g.hit("e", "enter", " ")) this.answer(this.choice);
  }

  private render() {
    const g = this.g, ctx = g.fctx;
    renderTitleBack(ctx, g.t, g.particles);
    this.spots.begin();
    label(ctx, "Play with the tutorial?", W / 2, 96, UI.title, "center", { bold: true });
    label(ctx, "Short tips appear as you come across things. They never stop the game.", W / 2, 107, UI.mid, "center");
    CHOICES.forEach((text, i) => {
      const on = this.choice === i, r = { x: W / 2 - 45, y: 120 + i * 17, w: 90, h: 14 };
      ctx.fillStyle = on ? "#e8d8a8" : "#3a3540"; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = on ? "#2a2230" : "#100e12"; ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
      label(ctx, text, W / 2, r.y + 5, on ? UI.title : UI.mid, "center");
      this.spots.add(`choice:${i}`, r, { click: () => this.answer(i), fixed: true });
    });
    hints(ctx, [["W/S", "Choose"], ["E", "Confirm"], ["Esc", "Back"]], W / 2, H - 14, UI.mid, "center");
    this.spots.glow(ctx, g);
  }
}
