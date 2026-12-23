// The dialogue window, drawn (screens/dialogue.ts runs it; ui/dialogueLayout.ts says where everything goes).
//
// A slate panel inlaid with bronze stands at the foot of the screen, the speaker's portrait in a frame of its own at the
// left, their name on a plate behind it. What is said is in the capitals, the world's own voice. Under it is what the
// golem can answer, in the colour of its thoughts and marked with its eye: usually only its silence, three dots.
//
// Everything is on the fixed 320x180 layer (it never scales); only the key caps and the trade beside the name are
// interface text. The panel, its frame and the scenes behind the portraits are painted once and kept.
import { drawTextS, textWidth } from "../font";
import { hash2, hex, lerp, makeCanvas } from "../util";
import { SILENCE, type DialogueOption } from "../content/dialogue";
import { DIALOGUE_BOX as B, OPTIONS_SHOWN, OPTION_COLS, OPTION_X, answerTop } from "./dialogueLayout";
import { PORTRAIT } from "../portraitArt";
import { hints, hintsW, label, labelW, type HintRect } from "./text";
import { BASE_W, BASE_H } from "../view/zoom";
import type { Speaker } from "./speaker";

type Ctx = CanvasRenderingContext2D;

const INK = "#08060b";
const SLATE = { hi: "#5e5668", mid: "#3c3645", lo: "#241f2b" };
const BRONZE = { shine: "#f4dc9c", hi: "#c99c50", mid: "#8e6834", lo: "#543c1e" };
/** The panel's face, top to bottom. */
const FACE = ["#241f2d", "#1d1925", "#17131e", "#121018"];
/** What the golem answers: its thoughts' colour (ui/monologue.ts), lit when it is the one under the cursor. */
const GOLEM = { lit: "#dcfbff", text: "#a6e6ee", dim: "#5f97a2", eye: "#7fe8f4", deep: "#2f8494" };
export const SPEECH = "#e8dcc0";

/** Ordered dither (4x4): is `k` (0..1) over the threshold at this pixel? */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const over = (x: number, y: number, k: number) => k * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5;
const mix = (a: string, b: string, k: number) => { const p = hex(a), q = hex(b); return `#${p.map((v, i) => Math.round(lerp(v, q[i], k)).toString(16).padStart(2, "0")).join("")}`; };

/** Pictures painted once: the panel by its height, the scenes by place and hour. */
const kept = new Map<string, HTMLCanvasElement>();
function once(key: string, w: number, h: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  let c = kept.get(key);
  if (!c) {
    if (kept.size > 80) kept.clear();
    const m = makeCanvas(w, h);
    paint(m.ctx);
    kept.set(key, (c = m.c));
  }
  return c;
}

/** Colours that run into each other down `h` rows, a pixel at a time (runs of one colour drawn as one rect). */
function wash(ctx: Ctx, x: number, y: number, w: number, h: number, stops: readonly string[], grain = 0) {
  const n = stops.length - 1;
  for (let j = 0; j < h; j++) {
    const at = (j / Math.max(1, h - 1)) * n, base = Math.min(n - 1, Math.floor(at)), k = at - base;
    const pick = (i: number) => {
      let c = base + (over(i, j, k) ? 1 : 0);
      if (grain) { const r = hash2(i, j, 77); if (r < grain) c = Math.max(0, c - 1); else if (r > 1 - grain) c = Math.min(n, c + 1); }
      return c;
    };
    for (let i = 0; i < w;) {
      const c = pick(i);
      let run = 1;
      while (i + run < w && pick(i + run) === c) run++;
      ctx.fillStyle = stops[c]; ctx.fillRect(x + i, y + j, run, 1);
      i += run;
    }
  }
}

// ---------------------------------------------------------------- the panel
function panel(h: number): HTMLCanvasElement {
  const w = B.w;
  return once(`panel|${h}`, w, h, (ctx) => {
    const r = (x: number, y: number, rw: number, rh: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, rw, rh); };
    // an outline with its corners off, the slate rim lit from the upper left, a groove, and the bronze let into it
    r(2, 0, w - 4, h, INK); r(1, 1, w - 2, h - 2, INK); r(0, 2, w, h - 4, INK);
    r(2, 1, w - 4, h - 2, SLATE.mid); r(1, 2, w - 2, h - 4, SLATE.mid);
    r(2, 1, w - 4, 1, SLATE.hi); r(1, 2, 1, h - 4, SLATE.hi);
    r(2, h - 2, w - 4, 1, SLATE.lo); r(w - 2, 2, 1, h - 4, SLATE.lo);
    r(3, 3, w - 6, h - 6, INK);
    r(4, 4, w - 8, h - 8, BRONZE.mid); r(4, 4, w - 8, 1, BRONZE.hi); r(4, 4, 1, h - 8, BRONZE.hi); r(4, h - 5, w - 8, 1, BRONZE.lo); r(w - 5, 4, 1, h - 8, BRONZE.lo);
    wash(ctx, 5, 5, w - 10, h - 10, FACE, 0.012);
    // the face lies below the rim: a shadow along its top and left
    ctx.globalAlpha = 0.5; r(5, 5, w - 10, 1, INK); r(5, 5, 1, h - 10, INK); ctx.globalAlpha = 0.22; r(5, 6, w - 10, 1, INK); r(6, 6, 1, h - 11, INK); ctx.globalAlpha = 1;
    // corner plates, each with a stud
    for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [w - 1, 0, -1, 1], [0, h - 1, 1, -1], [w - 1, h - 1, -1, -1]] as const) {
      /** A rect `a`, `b` px in from the corner, along its own axes. */
      const at = (a: number, b: number, rw: number, rh: number, c: string) => r(sx > 0 ? cx + a : cx - a - rw + 1, sy > 0 ? cy + b : cy - b - rh + 1, rw, rh, c);
      at(1, 1, 13, 5, INK); at(1, 1, 5, 13, INK); at(1, 1, 8, 8, INK);
      at(2, 2, 11, 3, BRONZE.mid); at(2, 2, 3, 11, BRONZE.mid); at(2, 2, 6, 6, BRONZE.mid);
      // light on whatever faces up and left, shade on the rest
      at(2, 2, 11, 1, sy > 0 ? BRONZE.hi : BRONZE.lo); at(2, 2, 1, 11, sx > 0 ? BRONZE.hi : BRONZE.lo);
      at(8, 4, 5, 1, sy > 0 ? BRONZE.lo : BRONZE.hi); at(4, 8, 1, 5, sx > 0 ? BRONZE.lo : BRONZE.hi);
      at(4, 4, 3, 3, INK);
      const px = sx > 0 ? cx + 4 : cx - 6, py = sy > 0 ? cy + 4 : cy - 6;
      r(px, py, 3, 3, BRONZE.hi); r(px, py, 2, 2, BRONZE.shine); r(px + 2, py + 2, 1, 1, BRONZE.lo);
    }
  });
}

/** The world falls into shade towards the foot of the screen, so the window reads over a bright street as well as a dark hall. */
function veil(ctx: Ctx, top: number, k: number) {
  const from = top - 30, was = ctx.globalAlpha;
  ctx.fillStyle = "#06040a";
  for (let y = from; y < BASE_H; y += 3) { ctx.globalAlpha = was * k * 0.62 * Math.min(1, ((y - from) / 46) ** 1.4); ctx.fillRect(0, y, BASE_W, 3); }
  ctx.globalAlpha = was;
}

// ---------------------------------------------------------------- the portrait
export type Scene = "town" | "wild" | "room" | "halls";
/** The sky through the day: hour, top, horizon. */
const SKY: readonly [number, string, string][] = [
  [0, "#0d1226", "#1d2644"], [4.6, "#141a36", "#30345a"], [6, "#40406a", "#c07e5c"], [7.6, "#4c7492", "#c4b088"], [12, "#46789c", "#94b8b8"],
  [17, "#48708c", "#b8ae84"], [19, "#493a62", "#cc7448"], [20.6, "#1f2246", "#5c3c5a"], [22, "#0d1226", "#1d2644"], [24, "#0d1226", "#1d2644"],
];

/** What is behind a speaker: the sky of the hour over roofs or trees, a lit room, or the dark of the halls. */
function scene(kind: Scene, hour: number): HTMLCanvasElement {
  const { w, h } = PORTRAIT, sky = kind === "town" || kind === "wild", at = sky ? Math.round(hour * 3) / 3 : 0;
  return once(`${kind}|${at}`, w, h, (ctx) => {
    const r = (x: number, y: number, rw: number, rh: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, rw, rh); };
    if (kind === "halls") {
      wash(ctx, 0, 0, w, h, ["#0d0c14", "#171620", "#20222c", "#1c2c34"]);
      for (let j = 0, row = 0; j < h; j += 9, row++) { r(0, j, w, 1, "#0a0910"); for (let i = row & 1 ? 6 : 15; i < w; i += 18) { r(i, j, 1, 9, "#0a0910"); r(i + 1, j + 1, 1, 7, "#262733"); } }
      return;
    }
    if (kind === "room") {
      wash(ctx, 0, 0, w, h, ["#241a18", "#3a281e", "#543823", "#6b4527"]);
      for (const x of [3, 34]) { r(x, 0, 5, h, "#2a1c15"); r(x, 0, 1, h, "#4a3322"); }
      r(0, 9, w, 4, "#2a1c15"); r(0, 9, w, 1, "#5a3e28");
      for (const [x, y, c] of [[11, 4, "#5a6a5a"], [16, 5, "#8a5a34"], [22, 3, "#6a4a5a"], [28, 5, "#7a6a3a"]] as const) { r(x, y, 3, 9 - y, c); r(x, y, 1, 9 - y, mix(c, "#ffe0a0", 0.3)); }
      return;
    }
    const k = SKY.findIndex(([t], i) => at >= t && at <= (SKY[i + 1]?.[0] ?? 24)), a = SKY[Math.max(0, k)], b = SKY[Math.min(SKY.length - 1, k + 1)], f = b[0] > a[0] ? (at - a[0]) / (b[0] - a[0]) : 0;
    const top = mix(a[1], b[1], f), low = mix(a[2], b[2], f), night = at < 5.4 || at > 20.4;
    wash(ctx, 0, 0, w, h, [top, mix(top, low, 0.45), low, low]);
    if (night) for (let i = 0; i < 16; i++) r(Math.floor(hash2(i, 3, 5) * w), Math.floor(hash2(i, 9, 5) * 24), 1, 1, i % 3 ? "#6a78a8" : "#c8d4f0");
    const far = mix(low, "#1c2030", 0.5), near = mix(low, "#14121c", 0.76);
    if (kind === "town") {
      /** A gabled house: its middle, half width, eaves and ridge. */
      const house = (m: number, half: number, eaves: number, ridge: number, c: string) => {
        for (let y = ridge; y < eaves; y++) { const n = Math.round(((y - ridge + 1) / (eaves - ridge)) * (half + 2)); r(m - n, y, n * 2 + 1, 1, c); }
        r(m - half, eaves, half * 2 + 1, h - eaves, c);
      };
      house(6, 7, 27, 17, far); house(27, 6, 30, 21, far); house(38, 6, 26, 15, far);
      house(-1, 7, 38, 27, near); house(15, 5, 40, 32, near); house(41, 8, 37, 25, near); r(36, 22, 3, 8, near);
      for (const [x, y] of [[3, 42], [38, 41], [15, 43]] as const) r(x, y, 2, 3, night || at > 18.6 ? "#e8b050" : mix(near, "#0a0810", 0.5));
    } else {
      /** A fir: its middle, its tip, and how broad it gets. */
      const fir = (m: number, tip: number, broad: number, c: string) => { for (let y = tip; y < h; y++) { const n = Math.min(broad, Math.floor(((y - tip) % 7) / 1.6) + Math.floor((y - tip) / 7) * 1.5); r(Math.round(m - n), y, Math.round(n) * 2 + 1, 1, c); } };
      for (const [m, tip] of [[9, 20], [18, 25], [29, 22], [37, 17]] as const) fir(m, tip, 6, far);
      for (const [m, tip] of [[1, 24], [40, 28], [33, 36], [12, 37]] as const) fir(m, tip, 8, near);
    }
  });
}

/** The portrait in its frame, at the window's top edge `top`. */
function portrait(ctx: Ctx, top: number, art: HTMLCanvasElement | null, kind: Scene, hour: number, accent: string) {
  const P = B.portrait, x = B.x + P.x, y = top + P.y, w = P.w, h = P.h, r = (rx: number, ry: number, rw: number, rh: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(rx, ry, rw, rh); };
  const ix = x + P.rim, iy = y + P.rim;
  r(x + 1, y, w - 2, h, INK); r(x, y + 1, w, h - 2, INK);
  r(x + 1, y + 1, w - 2, h - 2, BRONZE.mid);
  r(x + 1, y + 1, w - 2, 1, BRONZE.shine); r(x + 1, y + 1, 1, h - 2, BRONZE.hi); r(x + 1, y + h - 2, w - 2, 1, BRONZE.lo); r(x + w - 2, y + 1, 1, h - 2, BRONZE.lo);
  r(ix - 1, iy - 1, PORTRAIT.w + 2, PORTRAIT.h + 2, INK);
  ctx.drawImage(scene(kind, hour), ix, iy);
  if (art) ctx.drawImage(art, ix, iy);
  // the frame's shadow on the picture
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * 0.42; r(ix, iy, PORTRAIT.w, 1, INK); r(ix, iy + 1, 1, PORTRAIT.h - 1, INK);
  ctx.globalAlpha = was * 0.18; r(ix, iy + 1, PORTRAIT.w, 1, INK); r(ix + 1, iy + 2, 1, PORTRAIT.h - 2, INK);
  ctx.globalAlpha = was;
  // a stone of the speaker's own colour, set in the foot of the frame
  const gx = x + (w >> 1), gy = y + h - 2;
  r(gx - 4, gy - 2, 8, 4, INK); r(gx - 3, gy - 3, 6, 6, INK);
  r(gx - 3, gy - 1, 6, 2, accent); r(gx - 2, gy - 2, 4, 4, accent); r(gx - 2, gy - 1, 1, 1, mix(accent, "#ffffff", 0.6)); r(gx - 1, gy - 2, 2, 1, mix(accent, "#ffffff", 0.35)); r(gx - 1, gy + 1, 3, 1, mix(accent, "#000000", 0.4));
}

/** The name on its plate, tucked behind the portrait, pointed at its far end. */
function plate(ctx: Ctx, top: number, name: string, trade: string | undefined, accent: string) {
  if (!name) return;
  const x = B.x + B.plate.x, y = top + B.plate.y, h = B.plate.h, tx = B.x + B.textX, nw = textWidth(name);
  const what = trade ? { x: tx + nw + 7, w: Math.ceil(labelW(trade)) } : null;
  const end = (what ? what.x + what.w : tx + nw) + 6, r = (rx: number, ry: number, rw: number, rh: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(rx, ry, rw, rh); };
  const deep = mix(accent, "#0c0910", 0.78), fill = mix(accent, "#120e18", 0.66);
  for (let j = 0; j < h; j++) {
    const n = Math.min(j, h - 1 - j); // the point
    r(x, y + j, end - x + n + 1, 1, INK);
    if (j && j < h - 1) r(x, y + j, end - x + n, 1, j === 1 ? BRONZE.hi : j === h - 2 ? BRONZE.lo : j < 5 ? fill : deep);
  }
  r(end + (h >> 1) - 2, y + (h >> 1) - 1, 2, 2, BRONZE.shine);
  drawTextS(ctx, name, tx, y + 4, "#f8e6b4", 1, "left", INK);
  if (what) { r(what.x - 4, y + 5, 1, 2, mix(accent, "#ffe8b8", 0.4)); label(ctx, trade!, what.x, y + 4, mix(accent, "#f0dcae", 0.72)); }
}

// ---------------------------------------------------------------- what the golem can answer
/** Its eye: the mark of the answer under the cursor. */
function eye(ctx: Ctx, x: number, y: number, t: number) {
  const k = 0.5 + 0.5 * Math.sin(t * 4);
  ctx.fillStyle = GOLEM.deep; ctx.fillRect(x + 1, y, 3, 5); ctx.fillRect(x, y + 1, 5, 3);
  ctx.fillStyle = GOLEM.eye; ctx.fillRect(x + 1, y + 1, 3, 3); ctx.fillStyle = k > 0.3 ? "#ffffff" : GOLEM.lit; ctx.fillRect(x + 2, y + 2, 1, 1);
  ctx.fillStyle = k > 0.75 ? GOLEM.eye : GOLEM.deep; ctx.fillRect(x + 2, y, 1, 1); ctx.fillRect(x + 2, y + 4, 1, 1);
}
/** Silence: three dots, swelling one after another while they are the answer under the cursor. */
const DOTS = { w: 13 };
function dots(ctx: Ctx, x: number, y: number, t: number, lit: boolean, col: string) {
  for (let i = 0; i < 3; i++) {
    const up = lit && Math.sin(t * 4.2 - i * 0.9) > 0.55 ? 1 : 0;
    ctx.fillStyle = INK; ctx.fillRect(x + i * 5 + 1, y + 3 - up, 2, 2);
    ctx.fillStyle = up ? "#ffffff" : col; ctx.fillRect(x + i * 5, y + 2 - up, 2, 2);
  }
}

export interface Answers {
  options: readonly DialogueOption[];
  /** Why each of them cannot be given, if it cannot: it is drawn gray, with that beside it. */
  barred: readonly (string | null)[];
  sel: number;
  /** Seconds since they could be picked: they come up one after another. */
  t: number;
}
/** The first of the answers in view, with `sel` among them. */
export const firstShown = (n: number, sel: number) => Math.max(0, Math.min(n - OPTIONS_SHOWN, sel - (OPTIONS_SHOWN >> 1)));

export interface WindowView {
  speaker: Speaker;
  /** The name to show if it is not the speaker's own. */
  name?: string;
  art: HTMLCanvasElement | null;
  scene: Scene;
  hour: number;
  /** The window's height now, its top edge, and how far it has come up (0..1). */
  h: number; top: number; shown: number;
  lines: readonly string[];
  /** The first line's top, from the window's. */
  textY: number;
  /** Characters typed so far. */
  chars: number;
  /** All of it said: the answers, or (with none) the way on. Null while there is more to come. */
  answers: Answers | null;
  /** "Esc Leave" is worth saying. */
  leave: boolean;
  t: number;
}
export interface WindowSpots { options: { i: number; x: number; y: number; w: number; h: number }[]; leave: HintRect[] }

/** An answer that cannot be given, and the reason beside it. */
const BARRED = "#57505f", BARRED_WHY = "#7a4a48";

/** Draw it all. Returns where the answers and "Esc Leave" landed (fixed-layer px), for the mouse. */
export function drawWindow(ctx: Ctx, v: WindowView): WindowSpots {
  const was = ctx.globalAlpha, top = v.top, x0 = B.x + B.textX, right = x0 + B.textW, out: WindowSpots = { options: [], leave: [] };
  const hintR = right - 5; // (clear of the corner plate)
  veil(ctx, top, v.shown);
  ctx.globalAlpha = was * v.shown;
  ctx.drawImage(panel(v.h), B.x, top);
  plate(ctx, top, v.name ?? v.speaker.name, v.name ? undefined : v.speaker.trade, v.speaker.accent);
  portrait(ctx, top, v.art, v.scene, v.hour, v.speaker.accent);

  // what is said, as far as it has been
  let left = Math.floor(v.chars);
  v.lines.forEach((line, i) => {
    const n = Math.max(0, Math.min(line.length, left));
    left -= line.length;
    if (n > 0) drawTextS(ctx, line.slice(0, n), x0, top + v.textY + i * B.lineH, SPEECH, 1, "left", "#000");
  });

  const foot = top + answerTop(v.h, 0, 1), A = v.answers;
  let clear = x0; // how far along the bottom row is taken
  if (A?.options.length) {
    const n = A.options.length, rows = Math.min(n, OPTIONS_SHOWN), first = firstShown(n, A.sel), many = n > 1;
    // a rule between what is said and what can be said to it
    const ry = top + answerTop(v.h, 0, rows) - 2, alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * Math.min(1, A.t * 8);
    for (let x = x0; x < right; x += 3) { ctx.fillStyle = x > right - 60 ? "#2a2430" : "#4a4050"; ctx.fillRect(x, ry, 1, 1); }
    for (let row = 0; row < rows; row++) {
      const i = first + row, o = A.options[i], y = top + answerTop(v.h, row, rows), no = A.barred[i] ?? null, on = i === A.sel && !no, k = Math.max(0, Math.min(1, A.t * 9 - row * 0.7));
      if (k <= 0) continue;
      ctx.globalAlpha = alpha * k;
      const slide = Math.round((1 - k) * 4), x = x0 - slide, tx = x + (many ? OPTION_X.many : OPTION_X.one), silent = o.text === SILENCE.text;
      const text = o.text.length > OPTION_COLS ? `${o.text.slice(0, OPTION_COLS - 1)}.` : o.text, tw = silent ? DOTS.w : textWidth(text);
      if (on) {
        // a light behind it, going out to the right
        const bw = Math.max(76, tx - x + tw + 40), step = 4;
        ctx.fillStyle = GOLEM.deep;
        for (let bx = 0; bx < bw; bx += step) { ctx.globalAlpha = alpha * k * 0.42 * (1 - bx / bw) ** 1.3; ctx.fillRect(x - 4 + bx, y, step, B.answerH - 1); }
        ctx.globalAlpha = alpha * k;
        ctx.fillStyle = GOLEM.eye; ctx.fillRect(x - 5, y, 1, B.answerH - 1);
        eye(ctx, x, y + 2, v.t);
      }
      if (many) hints(ctx, [[String(i + 1), ""]], x + 9, y + 2, GOLEM.text, "left", Infinity, on ? { cap: "#1f4a54", rim: "#3a8492", lip: "#0c2026", key: GOLEM.lit } : { key: no ? BARRED : GOLEM.dim, cap: "#201c26", rim: "#322c3a" });
      const col = no ? BARRED : on ? GOLEM.lit : many ? GOLEM.dim : GOLEM.text;
      if (silent) dots(ctx, tx, y + 2, v.t, on, col); else drawTextS(ctx, text, tx, y + 2, col, 1, "left", INK);
      let end = tx + tw;
      if (no) { drawTextS(ctx, `(${no})`, end + 8, y + 2, BARRED_WHY, 1, "left", INK); end += 8 + textWidth(`(${no})`); }
      if (on) { const e = hints(ctx, [["E", ""]], end + 6, y + 2, GOLEM.text, "left"); end += e.length ? 6 + e[0].w : 6; }
      out.options.push({ i, x: x0 - 6, y, w: Math.max(80, end - x0 + 12), h: B.answerH });
      if (row === rows - 1) clear = end + 8;
    }
    // more of them than are in view
    ctx.globalAlpha = alpha; ctx.fillStyle = GOLEM.text;
    const arrow = (y: number, d: number) => { for (let j = 0; j < 3; j++) ctx.fillRect(right - 6 - j, y + d * j, 1 + j * 2, 1); };
    if (first > 0) arrow(top + answerTop(v.h, 0, rows) + 2, 1);
    if (first + rows < n) arrow(foot + 6, -1);
  } else if (A) {
    // nothing to pick: the way on, and a nudge towards it
    const bob = Math.sin(v.t * 5) > 0 ? 1 : 0;
    for (let j = 0; j < 3; j++) { ctx.fillStyle = INK; ctx.fillRect(hintR - 4 + j, foot + 4 + bob + j, 5 - j * 2, 1); }
    for (let j = 0; j < 3; j++) { ctx.fillStyle = j ? BRONZE.hi : BRONZE.shine; ctx.fillRect(hintR - 5 + j, foot + 3 + bob + j, 5 - j * 2, 1); }
    hints(ctx, [["E", "Next"]], hintR - 9, foot + 2, "#a89c86", "right");
  }
  if (v.leave) {
    // (beside "E Next", which keeps its place whether it is up yet or not)
    const lx = A?.options.length ? hintR : hintR - 9 - Math.ceil(hintsW([["E", "Next"]])) - 7;
    if (lx - hintsW([["Esc", "Leave"]]) > clear) out.leave = hints(ctx, [["Esc", "Leave"]], lx, foot + 2, "#7a7282", "right", Infinity, { alpha: 0.75 });
  }
  ctx.globalAlpha = was;
  return out;
}
