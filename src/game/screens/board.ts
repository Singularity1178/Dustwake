// The adventurers' guild's job board (E on it in the guild hall: sim/guild.ts, readBoard). It fills the screen: a cork
// board with a paper to every job, hung in clusters, one over another (content/guild.ts: PINS). A paper says at a glance
// what it is about: what the job is called, what is wanted and how much of it, and what it pays; the rest is small print.
// Picking one brings it up big in the middle with all there is to know about it, and there it can be taken down, or let be.
//
// Taking one down agrees nothing: it is a paper in the golem's hand, to be given to the clerk. Where it hung stays marked,
// and it can be pinned up there again.
//
//   W A S D / arrows   move from paper to paper
//   E / Enter / Space  bring it up; and then take it down (or put it back)
//   Esc                back to the board; and from the board, away
//
// Mouse: a click brings a paper up; the buttons on it do what they say, and a click beside it lets it go back. It is
// drawn on the fixed layer, which always fills the screen, so it is the same board at every UI size. Presentation only:
// every change is sim/guild.ts.
import type { Screen } from "../ui/screens";
import { nav, type UiHost } from "../ui/kit";
import { HotSpots, type SpotRect } from "../ui/spots";
import { flow, hints, label, labelW, occlude, shade, titled, wrapLabel, type Hint } from "../ui/text";
import { drawCoin } from "../ui/coins";
import { itemIcon } from "../art/items";
import { ITEMS } from "../content/items";
import { inCoins } from "../content/money";
import { PINS, type Pin } from "../content/guild";
import { goalWords, payText, questDef, type QuestDef } from "../content/quests";
import { putBack, takeListing, takingRefusal, type GuildOutcome, type Listing } from "../sim/guild";
import { countItem } from "../sim/inventory";
import { BASE_W as W, BASE_H as H } from "../view/zoom";
import { hash2 } from "../util";
import { neighbor } from "./pack";

type Ctx = CanvasRenderingContext2D;

const INK = "#2c2218", FAINT = "#6e604c", RED = "#96362a", GREEN = "#3c6a34";
/** Papers, no two neighbours quite alike: the sheet, its lit edge, its shaded one. */
const SHEETS = [["#f2eee2", "#fffdf6", "#cfc7b2"], ["#eae3cf", "#f8f3e4", "#c6bca0"], ["#f6f3ea", "#ffffff", "#d3ccbb"], ["#e6dcc0", "#f3ecd8", "#bfb392"]] as const;
const TACKS = [["#c23a30", "#f0887a", "#6e1a16"], ["#d2a23a", "#ffe79a", "#7a5614"], ["#3e6cae", "#98bdf0", "#1e3660"], ["#4c8c4a", "#a0d898", "#224a24"]] as const;

/** The paper brought up to be read. */
export const READING: SpotRect = { x: 80, y: 7, w: 160, h: 160 };
/** Seconds a paper takes to come up, or to be taken away. */
const RISE = 0.16, AWAY = 0.28;

const ease = (k: number) => 1 - (1 - Math.max(0, Math.min(1, k))) ** 3;
const mix = (a: SpotRect, b: SpotRect, k: number): SpotRect => ({
  x: Math.round(a.x + (b.x - a.x) * k), y: Math.round(a.y + (b.y - a.y) * k), w: Math.round(a.w + (b.w - a.w) * k), h: Math.round(a.h + (b.h - a.h) * k),
});

// ---------------------------------------------------------------- the board and its papers
let cork: HTMLCanvasElement | null = null;
/** The bare board in its frame. Painted once. */
function corkBoard(): HTMLCanvasElement {
  if (cork) return cork;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const p = cv.getContext("2d")!, r = (x: number, y: number, w: number, h: number, c: string) => { p.fillStyle = c; p.fillRect(x, y, w, h); };
  r(0, 0, W, H, "#a87646");
  // crumbs of cork, light and dark, and here and there a bigger one
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const n = hash2(x, y, 71);
    if (n < 0.34) r(x + (n < 0.17 ? 1 : 0), y + (n < 0.08 ? 1 : 0), n < 0.05 ? 2 : 1, 1, n < 0.12 ? "#8a5c34" : n < 0.24 ? "#966640" : "#7c502c");
    else if (n > 0.76) r(x, y + (n > 0.9 ? 1 : 0), n > 0.96 ? 2 : 1, 1, n > 0.92 ? "#cc9c66" : "#ba8854");
  }
  // old pin holes
  for (let i = 0; i < 46; i++) { const x = 12 + Math.floor(hash2(i, 3, 72) * 296), y = 14 + Math.floor(hash2(i, 5, 72) * 150); r(x, y, 1, 1, "#4a2e18"); r(x, y + 1, 1, 1, "#c6955e"); }
  // the frame: four planks, mitred, with the light from above; and the shade it throws on the cork
  const F = 8;
  r(F, F, W - 2 * F, 3, "rgba(30,14,4,0.36)"); r(F, F, 2, H - 2 * F, "rgba(30,14,4,0.26)");
  for (const [x, y, w, h] of [[0, 0, W, F], [0, H - F, W, F], [0, 0, F, H], [W - F, 0, F, H]] as const) {
    const flat = w > h;
    r(x, y, w, h, "#5a3a20");
    for (let i = 0; i < (flat ? w : h); i += 3) { const n = hash2(i, x + y, 73), k = 1 + Math.floor(n * (F - 2)); if (flat) r(x + i, y + k, 6, 1, n < 0.5 ? "#4a2e18" : "#6a4628"); else r(x + k, y + i, 1, 6, n < 0.5 ? "#4a2e18" : "#6a4628"); }
  }
  r(0, 0, W, 1, "#8a6038"); r(0, 0, 1, H, "#7a5430"); r(F - 1, F - 1, W - 2 * F + 2, 1, "#2e1c0e"); r(F - 1, F - 1, 1, H - 2 * F + 2, "#2e1c0e");
  r(F - 1, H - F, W - 2 * F + 2, 1, "#8a6038"); r(W - F, F - 1, 1, H - 2 * F + 2, "#7a5430"); r(0, H - 1, W, 1, "#2e1c0e"); r(W - 1, 0, 1, H, "#2e1c0e");
  for (const [x, y] of [[2, 2], [W - 5, 2], [2, H - 5], [W - 5, H - 5]]) { r(x, y, 3, 3, "#1e1208"); r(x, y, 2, 2, "#b89048"); r(x, y, 1, 1, "#f0d890"); }
  return (cork = cv);
}

/** A sheet of paper at `r`, its edges a little worn: `k` picks which paper and how. It covers whatever is under it, writing and all. */
function sheet(ctx: Ctx, r: SpotRect, k: number, lift = 2) {
  const [face, lit, dark] = SHEETS[k % SHEETS.length];
  ctx.fillStyle = "rgba(34,16,4,0.38)"; ctx.fillRect(r.x + lift, r.y + lift, r.w, r.h);
  occlude(ctx, r.x, r.y, r.w, r.h);
  ctx.fillStyle = face;
  for (let j = 0; j < r.h; j += 4) {
    const a = hash2(j, k, 81) < 0.22 ? 1 : 0, b = hash2(j, k, 82) < 0.26 ? 1 : 0;
    ctx.fillRect(r.x + a, r.y + j, r.w - a - b, Math.min(4, r.h - j));
  }
  ctx.fillStyle = lit; ctx.fillRect(r.x + 1, r.y, r.w - 2, 1); ctx.fillRect(r.x, r.y + 1, 1, r.h - 2);
  ctx.fillStyle = dark; ctx.fillRect(r.x + 1, r.y + r.h - 1, r.w - 2, 1); ctx.fillRect(r.x + r.w - 1, r.y + 1, 1, r.h - 2);
  // one in three has a corner turned up
  if (k % 3 === 1) for (let i = 0; i < 6; i++) { ctx.fillStyle = dark; ctx.fillRect(r.x + r.w - 6 + i, r.y + r.h - 1 - i, 6 - i, 1); ctx.fillStyle = lit; ctx.fillRect(r.x + r.w - 6 + i, r.y + r.h - 1 - i, 1, 1); }
}
function tack(ctx: Ctx, x: number, y: number, k: number) {
  const [c, hi, lo] = TACKS[k % TACKS.length];
  ctx.fillStyle = "rgba(34,16,4,0.4)"; ctx.fillRect(x - 1, y + 2, 5, 3);
  ctx.fillStyle = lo; ctx.fillRect(x - 2, y - 1, 5, 3); ctx.fillRect(x - 1, y - 2, 3, 5);
  ctx.fillStyle = c; ctx.fillRect(x - 1, y - 1, 3, 3); ctx.fillStyle = hi; ctx.fillRect(x - 1, y - 1, 1, 1);
}
/** Writing too small to read, from `y` down to `foot`. */
function smallPrint(ctx: Ctx, r: SpotRect, y: number, foot: number, k: number) {
  ctx.fillStyle = "#57493a";
  for (let j = 0; y + j * 4 < foot; j++) {
    let x = r.x + 5;
    const end = r.x + r.w - 5 - Math.floor(hash2(j, k, 91) * r.w * 0.35);
    for (let i = 0; x < end; i++) { const w = Math.min(end - x, 3 + Math.floor(hash2(i, j + k * 7, 92) * 9)); ctx.fillRect(x, y + j * 4, w, 1); x += w + 2; }
  }
}
/** A sum in its coins from `x` on. Returns where it ends. */
function coins(ctx: Ctx, copper: number, x: number, y: number): number {
  for (const c of inCoins(copper)) { drawCoin(ctx, x, y, c.id); label(ctx, String(c.n), x + 8, y + 1, INK); x += 8 + Math.ceil(labelW(String(c.n))) + 4; }
  return x;
}

export class BoardUi {
  readonly screen: Screen;
  /** The paper the cursor is on (a listing's id). */
  at: string | null = null;
  /** The one brought up to be read, and for how long it has been. */
  reading: { id: string; t: number } | null = null;
  /** One that has just been taken down, on its way out of the picture. */
  private away: { l: Listing; t: number } | null = null;
  /** What came of the last thing done. */
  private word: { text: string; t: number } | null = null;
  private readonly spots = new HotSpots();
  private pointer = { x: NaN, y: NaN };

  constructor(private g: UiHost) {
    this.screen = { id: "board", opaque: true, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
  }

  /** New session: nothing remembered. */
  reset() { this.at = null; this.reading = null; this.away = null; this.word = null; }

  open() {
    this.reset();
    // (the cursor starts on the one that lies on top of all: it brings a paper up over its neighbours)
    this.at = this.papers().pop()?.l.id ?? null;
    this.spots.reset();
    this.g.screens.push(this.screen);
    this.rustle(0.05);
  }

  /** Every paper there is to see to, those in hand where they hung, in the order they lie on the board. */
  papers(): { l: Listing; held: boolean; pin: Pin; def: QuestDef }[] {
    const G = this.g.world.guild;
    return [...G.board.map((l) => ({ l, held: false })), ...G.held.map((l) => ({ l, held: true }))]
      .flatMap((p) => { const def = questDef(p.l.quest), pin = PINS[p.l.pin]; return def && pin ? [{ ...p, def, pin }] : []; })
      .sort((a, b) => a.l.pin - b.l.pin);
  }
  private find(id: string | null | undefined) { return this.papers().find((p) => p.l.id === id); }

  private rustle(vol = 0.06) { this.g.sfx.noise(0.15, vol, "bandpass", 2200, 1, 0, 600); }

  // ---------------------------------------------------------------- doing
  bringUp(id: string) { this.at = id; this.reading = { id, t: 0 }; this.word = null; this.rustle(); }
  letBe() { this.reading = null; this.rustle(0.04); }
  leave() { this.g.screens.popToBase(); }

  /** Take down the paper being read; or, if it is one of those in hand, pin it up again. */
  act() {
    const g = this.g, p = this.find(this.reading?.id);
    if (!p) return;
    const r: GuildOutcome = p.held ? putBack(g.world, g.pl, p.l.id) : takeListing(g.world, g.pl, p.l.id);
    g.drainEvents();
    this.word = { text: r.text, t: 0 };
    if (!r.ok) { g.sfx.thud(); return; }
    this.reading = null;
    if (!p.held) this.away = { l: p.l, t: 0 };
    this.rustle(0.08); g.sfx.tone(p.held ? 340 : 520, 0.08, "triangle", 0.05);
  }

  private update(dt: number) {
    const g = this.g;
    if (this.word && (this.word.t += dt) > 4) this.word = null;
    if (this.away && (this.away.t += dt) > AWAY) this.away = null;
    if (this.reading) {
      this.reading.t += dt;
      if (!this.find(this.reading.id)) { this.reading = null; return; }
      if (g.hit("escape", "q", "backspace")) { this.letBe(); return; }
      if (g.hit("tab", "i")) { this.leave(); return; }
      if (this.spots.update(g)) return;
      if (g.hit("e", "enter", " ")) this.act();
      return;
    }
    if (g.hit("escape", "tab", "i")) { this.leave(); return; }
    if (this.spots.update(g)) return;
    for (const [dir, ...keys] of [["left", "arrowleft", "a"], ["right", "arrowright", "d"], ["up", "arrowup", "w"], ["down", "arrowdown", "s"]] as const) if (nav(g, ...keys)) this.move(dir);
    if (g.hit("e", "enter", " ") && this.at) this.bringUp(this.at);
    // the pointer takes the cursor along, but only when it moves
    const m = g.uiMouse;
    if (!m || (m.bx === this.pointer.x && m.by === this.pointer.y)) return;
    this.pointer = { x: m.bx, y: m.by };
    const over = this.spots.over(g);
    if (over?.startsWith("paper:")) this.point(over.slice(6));
  }

  private point(id: string) { if (id !== this.at) { this.at = id; this.g.sfx.tone(500, 0.04, "square", 0.015); } }
  move(dir: "left" | "right" | "up" | "down") {
    const all = this.papers(), from = this.find(this.at);
    if (!from) { if (all.length) this.point(all[0].l.id); return; }
    const to = neighbor(from.pin, dir, all.filter((p) => p.l.id !== from.l.id).map((p) => ({ id: p.l.id, r: p.pin })));
    if (to) this.point(to.id);
  }

  // ---------------------------------------------------------------- drawing
  private render() {
    const g = this.g, ctx = g.fctx, all = this.papers(), up = this.find(this.reading?.id);
    this.spots.begin();
    occlude(ctx, 0, 0, W, H);
    ctx.drawImage(corkBoard(), 0, 0);
    // those in hand have left their mark on the board; the rest hang over them, the one under the cursor on top
    for (const p of all) if (p.held) this.gap(p.pin, p.l, p.l.id === this.at && !up);
    const hung = all.filter((p) => !p.held && p.l.id !== up?.l.id).sort((a, b) => Number(a.l.id === this.at && !up) - Number(b.l.id === this.at && !up));
    for (const p of hung) this.paper(p.pin, p.def, p.l, p.l.id === this.at && !up);
    if (!all.length) label(ctx, "Nothing left. New jobs go up every morning.", W / 2, 84, INK, "center", { case: "raw" });
    if (this.away) this.takenAway(this.away);
    if (up) this.big(up);
    else this.keys([["WASD", "Look about"], ["E", "Read"], ["Esc", "Leave"]], { Read: () => { if (this.at) this.bringUp(this.at); }, Leave: () => this.leave() });
    this.said();
  }

  /** The keys, on the frame at the bottom right, clear of the paper that hangs over the edge. */
  private keys(list: Hint[], acts: Record<string, () => void>) {
    for (const r of hints(this.g.fctx, list, W - 12, H - 9, "#d8c8a0", "right", 116)) {
      const act = acts[list[r.i][1]];
      if (act) this.spots.add(`key:${r.i}`, r, { click: act, fixed: true, glow: false });
    }
  }

  /** What a paper says at a glance, drawn in the part of it that nothing hangs over. Returns the height it took. */
  private glance(def: QuestDef, x: number, y: number, w: number): number {
    const ctx = this.g.fctx, title = wrapLabel(def.name, w, { case: "title", bold: true });
    let ty = y;
    for (const l of title) { label(ctx, l, x, ty, INK, "left", { case: "raw", bold: true }); ty += 7; }
    let cx = x;
    for (const goal of def.goals) {
      const m = goalWords(goal).mark(goal), n = m.n && m.n > 1 ? `x${m.n}` : "", mw = 16 + (n ? 1 + Math.ceil(labelW(n, { case: "raw", bold: true })) : 0);
      if (cx > x && cx + mw > x + w) { cx = x; ty += 16; }
      ctx.drawImage(itemIcon(m.item).a, cx, ty);
      if (n) label(ctx, n, cx + 17, ty + 7, INK, "left", { case: "raw", bold: true });
      cx += mw + 3;
    }
    coins(ctx, def.reward.coins, x, ty + 17);
    return ty + 25 - y;
  }

  private paper(pin: Pin, def: QuestDef, l: Listing, sel: boolean) {
    const ctx = this.g.fctx, r = { x: pin.x, y: pin.y - (sel ? 1 : 0), w: pin.w, h: pin.h }, k = l.pin;
    if (sel) { ctx.fillStyle = Math.sin(this.g.t * 6) > 0 ? "#ffd870" : "#e0b048"; ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2); }
    sheet(ctx, r, k, sel ? 3 : 2);
    const x = r.x + 5 + pin.in[0], w = r.w - 8 - pin.in[0] - pin.in[1];
    const used = this.glance(def, x, r.y + 9, w);
    smallPrint(ctx, r, r.y + 11 + used, Math.min(r.y + r.h - 4, H), k);
    tack(ctx, r.x + (r.w >> 1), r.y + 3, k);
    this.spots.add(`paper:${l.id}`, r, { click: () => this.bringUp(l.id), fixed: true, glow: false });
  }

  /** Where one that is in the golem's hand hung: the cork is darker there, and its tack still in. */
  private gap(pin: Pin, l: Listing, sel: boolean) {
    const ctx = this.g.fctx;
    ctx.fillStyle = sel ? "rgba(255,216,112,0.3)" : "rgba(52,26,8,0.26)"; ctx.fillRect(pin.x, pin.y, pin.w, pin.h);
    const k = l.pin, x = pin.x + (pin.w >> 1), [face, , dark] = SHEETS[k % SHEETS.length];
    ctx.fillStyle = face; ctx.fillRect(x - 4, pin.y, 9, 5); ctx.fillRect(x - 2, pin.y + 5, 5, 1); ctx.fillStyle = dark; ctx.fillRect(x - 4, pin.y + 5, 2, 1); ctx.fillRect(x + 3, pin.y + 5, 2, 1);
    tack(ctx, x, pin.y + 3, k);
    label(ctx, "In hand", pin.x + pin.in[0] + (pin.w - pin.in[0] - pin.in[1]) / 2, pin.y + 22, "#3e2410", "center", { case: "raw" });
    this.spots.add(`paper:${l.id}`, pin, { click: () => this.bringUp(l.id), fixed: true, glow: false });
  }

  /** Off the board, and down out of sight. */
  private takenAway({ l, t }: { l: Listing; t: number }) {
    const k = t / AWAY, r = { ...READING, y: READING.y + Math.round(k * k * (H + 10)) };
    sheet(this.g.fctx, r, l.pin, 3);
    smallPrint(this.g.fctx, r, r.y + 20, Math.min(r.y + r.h - 6, H), l.pin);
  }

  /** The paper being read, in the middle, with everything on it. */
  private big({ l, held, pin, def }: { l: Listing; held: boolean; pin: Pin; def: QuestDef }) {
    const g = this.g, ctx = g.fctx, k = ease(this.reading!.t / RISE), r = mix(pin, READING, k);
    shade(ctx, `rgba(20,10,4,${(0.5 * k).toFixed(2)})`);
    // (a click beside it lets it go back up)
    this.spots.add("beside", { x: 0, y: 0, w: W, h: H }, { click: () => this.letBe(), fixed: true, glow: false });
    sheet(ctx, r, l.pin, 4);
    tack(ctx, r.x + (r.w >> 1), r.y + 4, l.pin);
    if (k < 1) { smallPrint(ctx, r, r.y + 14, r.y + r.h - 6, l.pin); return; }
    this.spots.add("sheet", r, { fixed: true });
    const x = r.x + 10, w = r.w - 20, right = r.x + r.w - 10, why = held ? null : takingRefusal(g.world);
    const rule = (y: number) => { ctx.fillStyle = "#b8ab90"; ctx.fillRect(x, y, w, 1); };
    label(ctx, goalWords(def.goals[0]).label, x, r.y + 9, RED, "left", { case: "title" });
    if (held) label(ctx, "In hand", right, r.y + 9, FAINT, "right", { case: "raw" });
    label(ctx, def.name, r.x + r.w / 2, r.y + 19, INK, "center", { case: "title", bold: true });
    label(ctx, `Wanted by: ${titled(def.client)}`, r.x + r.w / 2, r.y + 27, FAINT, "center", { case: "raw" });
    rule(r.y + 36);
    let y = r.y + 41;
    for (const line of flow([def.desc], w, 5)) { label(ctx, line, x, y, INK, "left", { case: "raw" }); y += 7; }
    // what is wanted, and how much of it the golem has on it
    y = r.y + 78;
    label(ctx, "The job", x, y, RED, "left", { case: "raw", bold: true });
    def.goals.forEach((goal, i) => {
      const words = goalWords(goal), m = words.mark(goal), gy = y + 7 + i * 17;
      ctx.drawImage(itemIcon(m.item).a, x, gy);
      label(ctx, words.ask(goal), x + 20, gy + 6, INK);
      if (m.n === undefined) return; // (nothing to be carried in: it is something to be done)
      const n = countItem(g.pl, m.item), enough = n >= m.n;
      label(ctx, `You have ${n}`, right, gy + 6, enough ? GREEN : FAINT, "right", { case: "raw" });
    });
    y += 7 + def.goals.length * 17 + 2;
    label(ctx, "Pays", x, y, RED, "left", { case: "raw", bold: true });
    label(ctx, payText({ ...def.reward, items: undefined }), right, y, FAINT, "right");
    let cx = coins(ctx, def.reward.coins, x + 24, y - 1);
    for (const it of def.reward.items ?? []) { label(ctx, `${it.n > 1 ? `${it.n} ` : ""}${ITEMS[it.item].name}`, cx, y, INK); cx += 40; }
    rule(r.y + r.h - 31);
    label(ctx, held ? "Give it to the guild clerk to have it accepted." : why ? "Members only. The guild clerk signs people up." : "Accepted and handed in at the guild clerk's desk.", r.x + r.w / 2, r.y + r.h - 27, why ? RED : FAINT, "center", { case: "raw" });
    const act = () => this.act(), back = () => this.letBe();
    this.button("take", { x: r.x + 14, y: r.y + r.h - 18, w: 62, h: 12 }, held ? "Pin it back up" : "Accept", !why, act);
    this.button("back", { x: r.x + r.w - 76, y: r.y + r.h - 18, w: 62, h: 12 }, "Back", true, back, true);
    this.keys([["E", held ? "Pin it up" : "Accept"], ["Esc", "Back"]], { "Pin it up": act, Accept: act, Back: back });
  }

  /** A button inked on the paper: filled for the thing to do, an outline for the way out, faint if it cannot be. */
  private button(id: string, r: SpotRect, text: string, on: boolean, act: () => void, plain = false) {
    const ctx = this.g.fctx;
    ctx.fillStyle = on ? (plain ? "#7a6a50" : "#4a2c14") : "#c2b79e"; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = plain ? "#ece4d0" : on ? "#8a4a24" : "#d8cfb8"; ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    if (on && !plain) { ctx.fillStyle = "#b06a38"; ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, 1); }
    label(ctx, text, r.x + r.w / 2, r.y + 4, plain ? INK : on ? "#fff2d8" : "#988c74", "center", { case: "raw", bold: true });
    this.spots.add(id, r, { click: act, fixed: true, glow: false });
    const over = this.spots.over(this.g) === id;
    if (over && on) { ctx.fillStyle = "#e0b048"; ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, 1); ctx.fillRect(r.x - 1, r.y + r.h, r.w + 2, 1); ctx.fillRect(r.x - 1, r.y, 1, r.h); ctx.fillRect(r.x + r.w, r.y, 1, r.h); }
  }

  /** What came of it, on a dark strip across the foot of the board (the reading paper stands above it). */
  private said() {
    if (!this.word || this.reading) return;
    const ctx = this.g.fctx, w = Math.ceil(labelW(this.word.text)) + 14, x = Math.round((W - w) / 2), y = 152;
    occlude(ctx, x, y, w, 13);
    ctx.fillStyle = "#1a100a"; ctx.fillRect(x, y, w, 13); ctx.fillStyle = "#c9a040"; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + 12, w, 1);
    label(ctx, this.word.text, W / 2, y + 4, "#f0e2bc", "center");
  }
}
