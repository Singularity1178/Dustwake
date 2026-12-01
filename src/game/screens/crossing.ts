// The crossing: the first jump through the rune network, from the halls to the
// surface. One timeline (content/cutscenes.ts: CROSSING) in five acts:
//
//   link         a card (screens/cards.ts: renderLink). Between runes: the
//                golem's pattern runs out to the rune it is bound for, which
//                has eroded to nothing and cannot take hold of it.
//   search       the world, with no one in it. The nearest ground is tried: a
//                rune half drawn in long grass, among boulders, between trees,
//                and broken each time by what is there. The fourth try starts
//                no differently, and nothing breaks it.
//   inscribe     everything round its middle written, the ground is declared
//                good, and the middle is made last.
//   arrival      the new rune gives the golem back, mote by mote.
//   first light  the golem looks about, the clock runs on to morning (the real
//                calendar clock: the dawn it sees is the day the player then
//                plays in), and a chapter card shows the run so far.
//
// Before all this the golem comes apart into the circle in the halls: that is
// the ordinary rune effect (the host's `tele` screen, view/runeTransit.ts),
// which hands over to start() once the sim has travelled. The world acts are
// staged by view/crossingStage.ts, applied by the host.
//
// Esc skips at any point, and the world ends up the same either way: the same
// hour, the same lines thought. The player is never stepped, so input does
// nothing until control. R at the chapter card wakes the golem again.
import type { Screen } from "../ui/screens";
import { HotSpots } from "../ui/spots";
import type { Facing } from "../golem";
import { CROSSING, type CrossingScript } from "../content/cutscenes";
import { FIRST_MORNING_HOUR } from "../content/daycycle";
import { FLAGS } from "../content/flags";
import { beatsCrossed, timeline } from "../ui/cutscene";
import { playerThinks } from "../sim/monologue";
import { advanceDayUpTo, worldHour } from "../sim/daytime";
import { hasFlag } from "../world/world";
import type { Body } from "../view/runeTransit";
import { renderChapter, renderLink } from "./cards";
import type { CutsceneHost } from "./intro";

/** What the crossing drives in the host beyond the opening's needs. */
export interface CrossingHost extends CutsceneHost {
  /** Which way the golem is drawn facing during a cutscene (null: as the sim says). Presentation only. */
  gaze: Facing | null;
  /** The cutscene takes the world: remember the player's view, hide the golem, leave the ground bare of its new rune. */
  stageBegin(): void;
  /** The surface acts at cutscene time `t` (beat times `at`): view, drawing, light, sparks (view/crossingStage.ts). */
  stageStep(t: number, dt: number, at: Record<string, number>): void;
  /** Over the staged world: the cuts and flashes. */
  stageOverlay(t: number, at: Record<string, number>): void;
  /** A drawing gives out on ground that will not take it. */
  stageFault(): void;
  /** The cutscene lets go (played or skipped): the rune follows its flag, the golem stands on it, the player's view is back. */
  stageEnd(): void;
  /** The golem is whole again: dust off the new rune, its eye catching. */
  formedFx(): void;
  /** The golem's own pixels, for the card between runes. */
  golemBody(): Body;
  /** First light from the east, 0..1 (0 puts it out). */
  sunrise(level: number): void;
  /** How bright full-screen flashes may be, 0..1 (the player's flashes setting). */
  readonly flashK: number;
  /** Letterbox and thoughts alone, over a picture the cutscene drew itself. */
  renderCinema(): void;
  clearParticles(): void;
  anyKey(): boolean;
  /** A fresh world and the opening again. */
  wakeAgain(): void;
  /** The mouse clicked the "Esc Skip" hint this frame. */
  skipClicked?(): boolean;
}

const smooth = (x: number) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

/** Cue table: what each `cues` name in the script does. */
export const CROSSING_CUES: Record<string, (g: CrossingHost) => void> = {
  /** The pattern sets out between the runes. */
  link: (g) => g.sfx.link(),
  /** It reaches the far rune, which cannot take hold of it. */
  strike: (g) => g.sfx.stall(),
  /** The pattern draws itself together to look for somewhere else. */
  gather: (g) => g.sfx.gather(),
  /** The pen starts on a new site. */
  attempt: (g) => g.sfx.attempt(),
  fault: (g) => g.stageFault(),
  probe: (g) => g.sfx.probe(),
  inscribe: (g) => { g.sfx.tone(110, 2.0, "sine", 0.05, 220); g.sfx.chirp(); },
  summon: (g) => g.sfx.reform(2.6),
  formed: (g) => g.formedFx(),
  faceLeft: (g) => { g.gaze = "left"; },
  faceRight: (g) => { g.gaze = "right"; },
  faceDown: (g) => { g.gaze = "down"; },
  faceUp: (g) => { g.gaze = "up"; },
  dawn: (g) => g.sfx.dawn(),
  chapter: (g) => g.sfx.insight(),
};

export type CrossingAct = "link" | "search" | "inscribe" | "arrival" | "firstLight";

export class CrossingCutscene {
  readonly screen: Screen;
  /** Beat start times by label. */
  readonly at: Record<string, number>;
  /** The hour the time-lapse set out from (-1: not begun). */
  private lapseFrom = -1;
  /** The golem as it was when it left, for the card. */
  private body: Body | null = null;
  /** The chapter card's hints, for the mouse. */
  private readonly spots = new HotSpots();

  constructor(private g: CrossingHost, readonly script: CrossingScript = CROSSING) {
    this.screen = { id: "crossing", opaque: true, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
    this.at = Object.fromEntries(timeline(script).map((b) => [b.label, b.at]));
    for (const need of ["strike", "strike again", "search", "surface", "overgrown", "stony ground", "stone", "the wood", "timber", "open ground", "clear ground", "inscribe", "summon", "formed", "look right", "first light", "chapter"])
      if (!(need in this.at)) throw new Error(`crossing script: no "${need}" beat`);
  }

  /** Which act is playing at screen time `t`. */
  actAt(t: number): CrossingAct {
    const A = this.at;
    return t < A.surface ? "link" : t < A["clear ground"] ? "search" : t < A.summon ? "inscribe" : t < A["first light"] ? "arrival" : "firstLight";
  }

  /** Begin (the host's rune effect has finished and the sim has travelled: the golem is on the surface, unseen). */
  start() {
    const g = this.g;
    g.screens.set(this.screen);
    g.monologue.pinned = true; // the golem's account stays up until control
    g.letterbox(true);
    g.gaze = null;
    this.lapseFrom = -1;
    this.body = g.golemBody();
    this.spots.reset();
    // the world waits in its before state under the card: no rune up here yet, nobody anywhere
    g.stageBegin();
  }

  private update(dt: number) {
    const g = this.g, c = this.script, A = this.at, t = this.screen.t, t0 = t - dt;
    if (t > 0.2 && (g.hit("escape") || (t < A.chapter && g.skipClicked?.()))) { this.finish(true); return; }
    if (t >= A.chapter + c.promptAfter) {
      // a click walks on, as any key does, except on "Wake again"
      const wake = this.spots.update(g) === "wake";
      if (wake || g.hit("r")) { g.stageEnd(); g.wakeAgain(); return; }
      if (g.anyKey() && !(g.hit("click") && this.spots.over(g) === "wake")) { this.finish(false); return; }
    }
    for (const b of beatsCrossed(c, t0, t)) {
      if (b.label === "surface") g.clearParticles();
      if (b.think) playerThinks(g.world, b.think);
      // (the stage is brought to the beat before its cues play on it)
      if (t >= A.surface) g.stageStep(t, 0, A);
      for (const cue of b.cues ?? []) CROSSING_CUES[cue]?.(g);
      if (b.control) { this.finish(false); return; }
    }
    if (t < A.surface) {
      // link: a card. The world holds still behind it; only the golem's thoughts run.
      g.drainEvents();
      g.animate(dt);
      return;
    }
    g.stageStep(t, dt, A);
    if (t >= A["first light"]) {
      // the calendar clock runs on to morning while the golem watches (never back: sim/daytime.ts)
      if (this.lapseFrom < 0) this.lapseFrom = worldHour(g.world);
      const k = smooth((t - A["first light"]) / c.lapse);
      advanceDayUpTo(g.world, this.lapseFrom + (FIRST_MORNING_HOUR - this.lapseFrom) * k);
      g.sunrise(Math.sin(Math.PI * Math.min(1, (t - A["first light"]) / (c.lapse + 3))));
    }
    g.worldFrame(dt);
  }

  /** Esc: end the crossing now, as if it had played. */
  skip() { this.finish(true); }

  /**
   * Hand over control. Played out or skipped, the world is left the same: the
   * new rune drawn with the golem standing on it, the clock at the first
   * morning, every line of the crossing thought (a skipped line is recorded
   * as said, only never shown).
   */
  private finish(skipped: boolean) {
    const g = this.g, t = this.screen.t;
    if (skipped) {
      for (const b of timeline(this.script)) if (b.at > t && b.think) playerThinks(g.world, b.think);
      g.drainEvents();
      g.monologue.reset();
      g.clearParticles();
    }
    g.stageEnd();
    g.sunrise(0);
    g.gaze = null;
    advanceDayUpTo(g.world, FIRST_MORNING_HOUR);
    g.worldFrame(0);
    g.letterbox(false);
    g.monologue.release();
    g.sfx.online();
    g.startPlay();
    g.say("THE SURFACE. THE WILD HAS SWALLOWED ALL TRACE OF THE HALLS.");
  }

  private render() {
    const g = this.g, c = this.script, A = this.at, t = this.screen.t;
    if (t < A.surface) {
      renderLink(g.fctx, g.t, {
        et: t, strikeAt: A.strike, againAt: A["strike again"], searchAt: A.search, endAt: A.surface, whiteOut: c.whiteOut,
        body: this.body ?? g.golemBody(), hasArm: hasFlag(g.world, FLAGS.golemArm), flash: g.flashK,
      });
      g.renderCinema();
    } else {
      g.renderScene();
      g.stageOverlay(t, A);
      if (t >= A.chapter) {
        // (the prompt blinks; it stays lit under the mouse, and its rects are kept while it is dark)
        const keys = renderChapter(g.fctx, g.t, t - A.chapter, c.promptAfter, g.world, g.pl, this.spots.over(g) !== null);
        if (keys.length) {
          this.spots.begin();
          for (const r of keys) this.spots.add(r.i === 1 ? "wake" : "walk", r, { click: () => {}, fixed: true });
        }
        this.spots.glow(g.fctx, g);
      }
    }
    if (t < A.chapter) g.renderSkipHint(t);
  }
}
