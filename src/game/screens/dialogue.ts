// The dialogue window: where anybody the golem comes up to (E) has their say. A
// non-opaque screen: the world pauses beneath it (no stepWorld) while
// presentation keeps animating (host.animate). Two kinds of talk go through it:
//
//  - a SCRIPT's segments (`open`: the Treasury Guardian). Every state change is a
//    sim command (dialogueBeat / finishSegment); this screen only holds a page
//    cursor, so progress lives in flags and Esc can leave anywhere.
//  - a REMARK (`say`: townsfolk, shopkeepers): pages that belong to no script and
//    change nothing, gone when it is over.
//
// Authored pages are plain paragraphs: they are wrapped to the window's real
// width and split over as many screens as needed (ui/dialogueLayout.ts); the
// cursor walks those screens, and beats and answers ride on the first / last
// screen of the page that declared them. Once a page has been said the golem
// answers it: what there is to pick from is the sim's (sim/dialogue.ts:
// pageOptions). It cannot speak, so that is "..." unless the page says otherwise,
// and nothing at all while the speaker has more to say. ui/dialogueBox.ts draws it.
//
// Keys: E / Enter / Space finish the typing, go on, or give the answer under the
// cursor; W / S or the arrows move it (a held key too), 1-9 answer straight away;
// Esc leaves. Mouse: a click does what E does, on an answer it gives that one; a
// click on "Esc Leave" leaves.
import type { Screen } from "../ui/screens";
import { nav, type UiHost } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { DIALOGUE, END, LEAVE, type DialogueOption, type DialoguePage, type DialogueSegment } from "../content/dialogue";
import type { FolkMood } from "../content/talk";
import { barredBy, dialogueBeat, finishSegment, isAwake, pageAfter, pageOptions, segmentPages } from "../sim/dialogue";
import { actorById } from "../world/world";
import { houseAt } from "../world/houses";
import { tendedAt } from "../world/zones";
import { worldHour } from "../sim/daytime";
import { DIALOGUE_BOX as BOX, DIALOGUE_LINES, layoutDialogue, windowH, type DialogueScreenPage } from "../ui/dialogueLayout";
import { drawWindow, type Scene } from "../ui/dialogueBox";
import { speakerOf, type Speaker } from "../ui/speaker";
import { blinks, portraitOf, type Face } from "../portraitArt";
import { BASE_W, BASE_H } from "../view/zoom";

/** Seconds a beat holds the page before its text starts typing (presentation timing only). */
const BEAT_HOLD: Record<string, number> = { wake: 1.4, pause: 1.2, repairEye: 1.6, giveCore: 0.5 };
/** Characters typed a second, and how long the speaker rests on a mark before going on. */
const CPS = 42, REST: Record<string, number> = { ".": 0.16, "?": 0.16, "!": 0.16, ",": 0.07 };
/** Seconds the window takes to come up, and to grow for a page with more answers. */
const APPEAR = 0.16, GROW = 0.14;
/** An answer cannot be given in the first moment it is up, so a press meant to hurry the text does not give one. */
const ARMED = 0.12;

const ease = (k: number) => 1 - (1 - Math.max(0, Math.min(1, k))) ** 3;
const length = (p: DialogueScreenPage) => p.lines.reduce((n, l) => n + l.length, 0);

interface Talk {
  /** Who is speaking (an actor id). */
  npc: string;
  /** The segment being played. A remark has one of its own, that the sim knows nothing of (`script` is false). */
  seg: DialogueSegment;
  script: boolean;
  mood: FolkMood;
  who: Speaker;
  /** The pages as authored, those whose requirement is met, and the screens they make. */
  authored: DialoguePage[];
  pages: DialogueScreenPage[];
  page: number;
  /** Characters typed, seconds left before typing starts, seconds left resting on a full stop, how loud the voice is. */
  chars: number; hold: number; rest: number; voice: number;
  /** Seconds this page has been up, and seconds since all of it was said. */
  age: number; ready: number;
  /** The answer under the cursor. */
  sel: number;
  /** The window's height as this page came up (it grows from there). */
  from: number;
}

export class DialogueUi {
  readonly screen: Screen;
  /** The open dialogue (presentation cursor only; progress lives in flags). */
  dlg: Talk | null = null;
  /** Say how golem vision is used when the dialogue closes (set by the host after the eye repair). */
  visionHint = false;
  private readonly spots = new HotSpots();
  /** Where the pointer last was: it takes the cursor along only when it moves. */
  private pointer = { x: NaN, y: NaN };

  constructor(private g: UiHost) {
    this.screen = { id: "dialogue", opaque: false, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
  }

  /** New session: nothing open. */
  reset() { this.dlg = null; this.visionHint = false; }

  /** Play a script's segment, and those that follow on from it. */
  open(npc: string, script: string, segment: string) {
    const seg = DIALOGUE[script]?.segments.find((s) => s.id === segment);
    if (seg) this.begin(npc, seg, true, script === "arrest" ? "stern" : "puzzled");
  }

  /** Somebody says something that is no part of a script (its beats would do nothing). `mood`: the look on their face. */
  say(npc: string, pages: DialoguePage[], mood: FolkMood = "puzzled") {
    if (pages.length) this.begin(npc, { id: "remark", done: "", pages }, false, mood);
  }

  private begin(npc: string, seg: DialogueSegment, script: boolean, mood: FolkMood) {
    const g = this.g;
    this.dlg = { npc, seg, script, mood, who: speakerOf(actorById(g.world, npc)), authored: [], pages: [], page: 0, chars: 0, hold: 0, rest: 0, voice: 0, age: 0, ready: 0, sel: 0, from: BOX.h };
    this.spots.reset();
    g.screens.push(this.screen);
    if (!script) g.sfx.tone(300 * this.dlg.who.voice.pitch, 0.07, "triangle", 0.025, 380 * this.dlg.who.voice.pitch);
    this.startSegment(seg);
    if (this.dlg) this.dlg.from = this.fullH(); // it comes up at its size
  }

  private startSegment(seg: DialogueSegment) {
    const d = this.dlg!;
    d.seg = seg;
    d.authored = segmentPages(this.g.world, this.g.pl, seg, this.speaker());
    d.pages = layoutDialogue(d.authored);
    if (!d.pages.length) { this.advanceSegment(); return; }
    this.startPage(0);
  }

  private startPage(i: number) {
    const d = this.dlg!, from = d.pages[d.page] ? this.height() : BOX.h, p = d.pages[i];
    Object.assign(d, { page: i, chars: 0, hold: 0, rest: 0, voice: 0, age: 0, ready: 0, sel: 0, from });
    if (p.beat) {
      this.beat(p.beat);
      d.hold = BEAT_HOLD[p.beat] ?? 0;
    }
  }

  /** `arg`: what the answer was about, where there were several alike to give (content/dialogue.ts: `each`). */
  private beat(beat: string, arg?: string) {
    const g = this.g, d = this.dlg!;
    if (!d.script) return;
    dialogueBeat(g.world, g.pl, d.npc, d.seg.id, beat, arg);
    g.drainEvents();
    if (this.dlg !== d) return; // (the window made way for something else: a shop's counter)
    // (what is said may turn on it: the words are filled in again, unless it changed which pages there are)
    const now = segmentPages(g.world, g.pl, d.seg, this.speaker());
    if (now.length === d.authored.length) { d.authored = now; d.pages = layoutDialogue(now); }
  }

  private advanceSegment() {
    const g = this.g, d = this.dlg!;
    if (!d.script) { this.close(); return; }
    const next = finishSegment(g.world, g.pl, d.npc, d.seg.id);
    g.drainEvents();
    if (next && this.dlg) this.startSegment(next);
    else this.close();
  }

  close() {
    this.dlg = null;
    if (this.g.screens.is("dialogue")) this.g.screens.popToBase();
    if (this.visionHint) { this.visionHint = false; this.g.say("(Z FOR GOLEM VISION)"); }
  }

  private speaker() { return actorById(this.g.world, this.dlg!.npc); }
  /** Why each answer cannot be given, if it cannot. */
  private barred(options: readonly DialogueOption[]) { return options.map((o) => barredBy(this.g.world, this.g.pl, this.speaker(), o)); }

  /** What the golem can answer this page with (to be picked once all of it is said). Empty: it only goes on. */
  get options(): DialogueOption[] {
    const d = this.dlg, p = d?.pages[d.page];
    return d && p?.last ? pageOptions(this.g.world, this.g.pl, d.authored, p.source, this.speaker()) : [];
  }

  /** Done with this screen: the rest of the page, or wherever the page (or the answer given to it) leads. */
  private goOn(answer?: DialogueOption) {
    const d = this.dlg!, p = d.pages[d.page];
    if (answer?.beat) this.beat(answer.beat, answer.arg);
    if (p.then && this.dlg === d) this.beat(p.then);
    if (this.dlg !== d) return;
    const to = p.last ? pageAfter(d.authored, p.source, answer) : null;
    if (to === LEAVE) this.close();
    else if (to === END) this.advanceSegment();
    else this.startPage(to === null ? d.page + 1 : d.pages.findIndex((s) => s.source === to));
  }

  private pick(i: number) {
    const o = this.options[i];
    if (!o) return;
    if (this.barred([o])[0]) { this.g.sfx.tone(98, 0.08, "sine", 0.04, 82); return; } // (it tries, and nothing comes)
    this.g.sfx.tone(196, 0.09, "sine", 0.05, 147); // the golem's answer: a low hum of its core
    this.goOn(o);
  }

  private move(step: number, wrap: boolean) {
    const d = this.dlg!, no = this.barred(this.options), n = no.length, turn = (i: number) => (wrap ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
    let to = turn(d.sel + step);
    // (past what cannot be answered, to the next that can)
    for (let k = 0; k < n && no[to]; k++) to = turn(to + Math.sign(step));
    if (to === d.sel || no[to]) return;
    d.sel = to;
    this.g.sfx.tone(520, 0.03, "triangle", 0.02);
  }

  private update(dt: number) {
    const g = this.g;
    g.animate(dt);
    const d = this.dlg;
    if (!d) { g.screens.popToBase(); return; }
    // The speaker's resonator follows actual blips, not the text skipped with E.
    d.voice = Math.max(0, d.voice - dt * 7);
    d.age += dt;
    // Esc leaves; progress is in flags, so the next talk resumes at the first unfinished segment.
    if (g.hit("escape")) { this.close(); return; }
    // (a click during a held beat does nothing, like E; leaving always works)
    const acted = this.spots.update(g);
    // (a wheel step names the answer it was over, to move the cursor: that is not a click on it)
    const clicked = g.uiMouse?.wheel ? null : acted;
    if (clicked === "leave") return;
    if (d.hold > 0) { d.hold -= dt; return; }
    const total = length(d.pages[d.page]), options = this.options;
    if (d.chars < total) this.type(d, dt, total);
    else {
      if (!d.ready) d.sel = Math.max(0, this.barred(options).findIndex((no) => !no));
      d.ready += dt;
      if (options.length > 1) this.choose(d, options.length);
    }
    const chosen = clicked?.startsWith("option:") ? Number(clicked.slice(7)) : -1;
    const go = clicked === "next" || chosen >= 0 || g.hit("e", "enter", " ");
    // (the press that began the talk is not an answer to it)
    if (this.screen.t <= 0.15) return;
    if (d.chars < total) { if (go) d.chars = total; return; }
    if (!options.length) { if (go) { this.goOn(); g.sfx.tone(240, 0.04, "triangle", 0.02); } return; }
    if (d.ready < ARMED) return;
    const digit = options.length > 1 ? options.findIndex((_, i) => i < 9 && g.hit(String(i + 1))) : -1;
    if (digit >= 0) this.pick(digit);
    else if (chosen >= 0) this.pick(chosen);
    // a click beside the answers gives one only if there is no choice to be made
    else if (go && (clicked !== "next" || options.length === 1)) this.pick(d.sel);
  }

  /** The next of the words, each speaker at their own pitch, with a rest at the end of a sentence. */
  private type(d: Talk, dt: number, total: number) {
    if ((d.rest -= dt) > 0) return;
    const before = Math.floor(d.chars), said = d.pages[d.page].lines.join("");
    let to = Math.min(total, d.chars + dt * CPS);
    // stop on a mark that something follows (so the dots of a "..." fall one by one)
    for (let i = before; i < Math.floor(to); i++) if (REST[said[i]] && i + 1 < total) { to = i + 1; d.rest = REST[said[i]]; break; }
    d.chars = to;
    for (let i = before; i < Math.floor(to); i++) if (said[i] !== " " && i % 2 === 0) { this.g.sfx.blip(d.who.voice.pitch, d.who.voice.wave); d.voice = 1; break; }
  }

  /** Move among the answers: a fresh press wraps round, a held key stops at the ends; the pointer takes the cursor along. */
  private choose(d: Talk, n: number) {
    const g = this.g, step = nav(g, "arrowdown", "s") ? 1 : nav(g, "arrowup", "w") ? -1 : 0;
    if (d.sel >= n) d.sel = n - 1;
    if (step) this.move(step, g.hit("arrowdown", "s", "arrowup", "w"));
    const m = g.uiMouse;
    if (!m || (m.bx === this.pointer.x && m.by === this.pointer.y)) return;
    this.pointer = { x: m.bx, y: m.by };
    const over = this.spots.over(g);
    if (over?.startsWith("option:")) this.move(Number(over.slice(7)) - d.sel, false);
  }

  // ---------------------------------------------------------------- presentation
  /** The window's height for the page in it, and as it is now, on its way there. */
  private fullH() { const d = this.dlg!; return windowH(d.pages[d.page]?.lines.length ?? 0, this.options.length); }
  private height() { const d = this.dlg!, to = this.fullH(); return Math.round(d.from + (to - d.from) * ease(d.age / GROW)); }

  /**
   * What the camera has to keep in view above the window: the lower of the two of them (their feet, world px) and the
   * window's top edge (fixed-layer px). Null when nobody is being talked to. (Somebody well away is not looked for.)
   */
  framing(): { feet: number; top: number } | null {
    const d = this.dlg, a = d && actorById(this.g.world, d.npc), y = this.g.pl.y;
    return a ? { feet: Math.abs(a.y - y) < 64 ? Math.max(a.y, y) : y, top: BOX.foot - this.fullH() } : null;
  }

  /** The look on the speaker's face: the mouth follows the letters, a few of them a second. */
  private face(d: Talk): Face {
    const p = d.pages[d.page], said = p.lines.join(""), at = Math.floor(d.chars), typing = d.hold <= 0 && at > 0 && at < said.length && d.rest <= 0;
    const ch = typing ? said[at - (at % 4)] : ".";
    // the Guardian: its visor catches as it wakes, and burns brighter on the beat of its words
    const awake = this.speaker()?.kind === "npc" ? d.script && isAwake(this.g.world, d.npc) : true, waking = p.beat === "wake" && d.hold > 0;
    return {
      mood: d.authored[p.source]?.mood ?? d.mood, mouth: "AO".includes(ch) ? 2 : /[A-Z]/.test(ch) && !"MBP".includes(ch) ? 1 : 0, blink: blinks(d.npc, this.g.t),
      light: !awake || (waking && (d.hold > 1 || (d.hold > 0.6 && Math.floor(d.hold * 12) % 2 === 0))) ? 0 : typing && Math.floor(at / 5) % 2 === 0 ? 2 : 1,
      bow: p.gesture === "bow" || p.gesture === "salute",
    };
  }

  /** What is behind them in the portrait: where they are standing. */
  private scene(): Scene {
    const { area, world } = this.g, a = actorById(world, this.dlg!.npc);
    if (!area.base.outdoor) return "halls";
    return a && houseAt(area, a.x, a.y) ? "room" : a && tendedAt(area, a.x, a.y) ? "town" : "wild";
  }

  private render() {
    const g = this.g, d = this.dlg;
    if (!d) return;
    const ctx = g.fctx, p = d.pages[d.page], options = this.options, shown = ease(this.screen.t / APPEAR);
    const h = this.height(), top = BOX.foot - h + Math.round((1 - shown) * 12), said = d.hold <= 0 && d.chars >= length(p);
    if (d.sel >= options.length) d.sel = Math.max(0, options.length - 1);
    const at = drawWindow(ctx, {
      speaker: d.who, name: p.speaker, art: portraitOf(actorById(g.world, d.npc)!, this.face(d)), scene: this.scene(), hour: worldHour(g.world),
      h, top, shown, lines: p.lines, chars: d.chars,
      // (all there is to a remark: in the middle of the room there is for it. A script's lines start where the last did)
      textY: BOX.textY + (!d.script && d.pages.length === 1 && options.length < 2 ? (DIALOGUE_LINES - p.lines.length) * (BOX.lineH >> 1) : 0),
      answers: said ? { options, barred: this.barred(options), sel: d.sel, t: d.ready } : null,
      // (a remark's one answer already ends it)
      leave: d.script || options.length > 1, t: g.t,
    });
    this.spots.begin();
    this.spots.add("next", { x: 0, y: 0, w: BASE_W, h: BASE_H }, { click: () => {}, fixed: true, glow: false });
    for (const o of at.options) this.spots.add(`option:${o.i}`, o, { click: () => {}, fixed: true, glow: false, wheel: (w) => this.move(w, false) });
    for (const r of at.leave) this.spots.add("leave", r, { click: () => this.close(), fixed: true });
    this.spots.glow(ctx, g);
    g.renderNote(g.fromFixedY(top - 42));
  }
}
