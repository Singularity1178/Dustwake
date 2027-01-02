// What the golem has just come by, at the top right of the screen: a small row for each kind of thing, with its picture
// and how many. Everything it gets is shown here and nowhere else: picked up, made, taken out of a chest or off a body,
// bought, given. More of the same while its row is still up is counted into it, so a handful of stone is one row.
//
// The list is a plain model (push, update); `drawGains` puts it on the scaled UI canvas, over whatever screen is open.
// The notification feed (view/hudHi.ts) starts below it.
import { ITEM_NAMES, type ItemId } from "../content/items";
import { inCoins, moneyText, type CoinId } from "../content/money";
import { itemIcon } from "../art/items";
import { drawCoin } from "./coins";
import { edge, flow, label, labelW, occlude } from "./text";

export interface Gain {
  /** What tells one row from another: an item's id, or money in or out. */
  key: string;
  item?: ItemId;
  /** Money, in copper (less than nothing: it was paid). */
  n: number;
  /** Seconds since it last grew, and since it first came up. */
  t: number; age: number;
  /** Where it is, in rows from the top, on its way to its place. */
  at: number;
}

/** Seconds a row stays after it last grew, and how long it takes to come and to go. */
export const GAIN_TTL = 3;
const COME = 0.14, GO = 0.4;
/** Most rows at once: the oldest makes way. */
export const GAIN_MAX = 6;
/** A row's height and the step from one to the next, in UI px. */
export const GAIN_H = 20, GAIN_STEP = 22;

export class GainFeed {
  rows: Gain[] = [];

  private add(key: string, n: number, item?: ItemId) {
    if (!n) return;
    const same = this.rows.find((r) => r.key === key && r.t < GAIN_TTL - GO);
    if (same) { same.n += n; same.t = 0; return; }
    this.rows.push({ key, item, n, t: 0, age: 0, at: this.rows.length });
    if (this.rows.length > GAIN_MAX) this.rows.splice(0, this.rows.length - GAIN_MAX);
  }
  item(id: ItemId, n = 1) { this.add(id, n, id); }
  /** Money come by (or, less than nothing, handed over). */
  coins(copper: number) { this.add(copper < 0 ? "paid" : "got", copper); }

  update(dt: number) {
    for (const r of this.rows) { r.t += dt; r.age += dt; }
    this.rows = this.rows.filter((r) => r.t < GAIN_TTL);
    // a row moves up as those above it go
    this.rows.forEach((r, i) => { r.at += (i - r.at) * (1 - Math.exp(-dt * 16)); });
  }
  clear() { this.rows = []; }

  /** How far down the rows reach from where they start, in UI px. */
  get height() { return this.rows.length ? Math.ceil((Math.max(...this.rows.map((r) => r.at)) + 1) * GAIN_STEP) : 0; }
}

/** What a row says: the thing's name, and how many if it is more than one; or the sum. */
export function gainText(r: Gain): string {
  if (!r.item) return `${r.n < 0 ? "PAID" : "GOT"} ${moneyText(Math.abs(r.n))}`;
  return ITEM_NAMES[r.item] + (r.n > 1 ? ` X${r.n}` : "");
}
const metal = (n: number): CoinId => inCoins(Math.abs(n))[0]?.id ?? "copper";

/** Draw the rows from `top` down, against the right-hand edge of the screen. `room`: the widest their words may be; longer ones go on two lines. */
export function drawGains(ctx: CanvasRenderingContext2D, feed: GainFeed, top: number, room = 130) {
  const e = edge(), was = ctx.globalAlpha;
  for (const r of feed.rows) {
    const come = Math.min(1, r.age / COME), a = Math.min(come, Math.min(1, (GAIN_TTL - r.t) / GO)), o = { case: r.item ? "title" : "sentence" } as const;
    const lines = flow([gainText(r)], room, 2, o), w = Math.ceil(Math.max(...lines.map((l) => labelW(l, { case: "raw" })))) + 27;
    const x = Math.round(e.r - 3 - w + (1 - come) * 14), y = Math.round(top + r.at * GAIN_STEP), h = GAIN_H;
    ctx.globalAlpha = Math.max(0, a);
    occlude(ctx, x, y, w, h);
    ctx.fillStyle = "#0c0a0e"; ctx.fillRect(x, y, w, h);
    // (its edge is bright as it comes, and again each time there is more of it)
    ctx.fillStyle = r.t < 0.12 ? "#c8b88a" : "#3a3540";
    ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
    if (r.item) ctx.drawImage(itemIcon(r.item).a, x + 3, y + 2); else drawCoin(ctx, x + 8, y + 7, metal(r.n));
    lines.forEach((l, i) => label(ctx, l, x + 22, y + (lines.length > 1 ? 4 + i * 7 : 8), r.item ? "#d8d0b8" : r.n < 0 ? "#b8ac90" : "#e8d8b0", "left", { case: "raw" }));
  }
  ctx.globalAlpha = was;
}
