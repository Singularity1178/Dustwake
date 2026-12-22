// Cards drawn on the UI layer: the title screen, and the two the crossing
// uses (screens/crossing.ts): the link, the golem's pattern between runes
// finding the far one gone, and the chapter card laid over the living world at
// its end. Pure drawing from the state passed in.

import { relicCount } from "../sim/discovery";
import type { World, Actor } from "../world/world";
import { drawText, drawTextS } from "../font";
import { label, labelS, hints, type HintRect } from "../ui/text";
import { BASE_W as W, BASE_H as H } from "../view/zoom";
import { hash2, clamp } from "../util";
import { circlePixels } from "../circle";
import type { Body } from "../view/runeTransit";

/** What the cards read of a particle (screen-space motes and embers). */
export interface CardMote { x: number; y: number; life: number; col: string }

/** The title card's ground: the dark, the embers, the name and the eye. `t` is the presentation clock. */
export function renderTitleBack(ctx: CanvasRenderingContext2D, t: number, particles: readonly CardMote[]) {
  ctx.fillStyle = "#060508"; ctx.fillRect(0, 0, W, H);
  // dithered vignette glow
  for (let y = 0; y < H; y += 1) for (let x = (y & 1); x < W; x += 2) {
    const d = Math.hypot((x - W / 2) / W, (y - 70) / H);
    if (hash2(x, y, 1) > d * 2.2) { ctx.fillStyle = "#120e16"; ctx.fillRect(x, y, 1, 1); }
  }
  for (const p of particles) { ctx.fillStyle = p.col; ctx.globalAlpha = clamp(p.life, 0, 1); ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
  ctx.globalAlpha = 1;
  const ty = 46;
  drawText(ctx, "DUSTWAKE", W / 2 + 2, ty + 2, "#000", 5, "center");
  drawText(ctx, "DUSTWAKE", W / 2, ty, "#4b4552", 5, "center");
  drawText(ctx, "DUSTWAKE", W / 2, ty - 1, "#8a8392", 5, "center");
  ctx.fillStyle = "#4b4552";
  for (let i = 0; i < 40; i++) { const x = W / 2 - 78 + ((hash2(i, 3, 3) * 156) | 0), y = ty - 1 + ((hash2(i, 4, 3) * 25) | 0); ctx.fillRect(x, y, 1, 1); }
  // eye
  const blink = Math.sin(t * 1.7) > -0.95;
  if (blink) { ctx.fillStyle = "#7fe8ff"; ctx.fillRect(W / 2 - 3, ty + 34, 6, 1); ctx.fillStyle = "#2a6a7a"; ctx.fillRect(W / 2 - 5, ty + 34, 2, 1); ctx.fillRect(W / 2 + 3, ty + 34, 2, 1); }
}

/** Title card: its ground, the controls and the prompt. */
export function renderTitle(ctx: CanvasRenderingContext2D, t: number, particles: readonly CardMote[]) {
  renderTitleBack(ctx, t, particles);
  const key = (x: number, y: number, s: string, w = 9) => {
    ctx.fillStyle = "#08070a"; ctx.fillRect(x - 1, y - 1, w + 2, 11);
    ctx.fillStyle = "#3a3540"; ctx.fillRect(x, y, w, 9);
    ctx.fillStyle = "#4e4856"; ctx.fillRect(x, y, w, 1);
    ctx.fillStyle = "#1a171e"; ctx.fillRect(x, y + 8, w, 1);
    drawText(ctx, s, x + w / 2, y + 2, "#c8c0b0", 1, "center");
  };
  const cy = 112;
  key(90, cy, "W"); key(80, cy + 11, "A"); key(90, cy + 11, "S"); key(100, cy + 11, "D");
  label(ctx, "Move", 95, cy + 25, "#8a8392", "center");
  key(150, cy + 11, "E");
  label(ctx, "Use", 155, cy + 25, "#8a8392", "center");
  key(200, cy + 11, "I"); key(212, cy + 11, "TAB", 17);
  label(ctx, "Pack", 213, cy + 25, "#8a8392", "center");
  if (Math.sin(t * 3) > -0.3) label(ctx, "Press any key", W / 2, 164, "#a8a0b0", "center");
}

/** What the card between runes needs of the crossing's clock and of the golem (screens/crossing.ts). */
export interface LinkView {
  /** Seconds since the cutscene began. */
  et: number;
  /** The two times the pattern reaches the far rune, when it gathers to look elsewhere, and when the card cuts to the world. */
  strikeAt: number; againAt: number; searchAt: number; endAt: number;
  /** The white of the jump clears over this long. */
  whiteOut: number;
  /** The golem's pixels: what its pattern remembers being. */
  body: Body;
  hasArm: boolean;
  /** How bright full-screen flashes may be, 0..1 (the player's flashes setting). */
  flash: number;
}

/** The card's layout: the circle left behind, the one it is bound for, where the pattern gathers; circles seen at a slant. */
export const LINK = { src: { x: 72, y: 122 }, dst: { x: 242, y: 66 }, gather: { x: 160, y: 112 }, sx: 0.84, sy: 0.38, motes: 220, merge: 0.38 } as const;

/** Fraction of the far rune's carvings that outlived the years. */
export const FAR_SURVIVE = 0.22;
let linkArt: { x: number; y: number; survives: boolean; sweep: number }[] | null = null;
/** The far rune: the same circle, worn away in long stretches (noise along its lines, cut at a fixed share). */
export function farRune() {
  if (linkArt) return linkArt;
  const px = circlePixels();
  const wear = px.map((p) => {
    const a = Math.atan2(p.y, p.x) + Math.PI, r = Math.hypot(p.x, p.y);
    return Math.sin(a * 5 + Math.sin(r * 0.21) * 2) + Math.sin(a * 11 + r * 0.33) * 0.6 + hash2(p.x >> 2, p.y >> 2, 301) * 1.4;
  });
  const cut = wear.slice().sort((a, b) => a - b)[Math.floor(wear.length * (1 - FAR_SURVIVE))];
  return (linkArt = px.map((p, i) => ({ x: p.x, y: p.y, survives: wear[i] > cut, sweep: Math.abs(Math.atan2(p.x, -p.y)) / Math.PI })));
}

const ease = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/** Where mote `i` of the pattern comes off the circle left behind (card px): one of its carvings, anywhere on it. */
export function linkSource(i: number) {
  const px = farRune(), p = px[Math.floor(hash2(i, 10, 64) * px.length)];
  return { x: LINK.src.x + p.x * LINK.sx, y: LINK.src.y + p.y * LINK.sy };
}

/** How far along the link (0 the circle left behind .. 1 the far rune) the head of the pattern is. */
export function linkHead(v: Pick<LinkView, "et" | "strikeAt" | "againAt">): number {
  const { et, strikeAt, againAt } = v;
  if (et < strikeAt) return Math.pow(clamp((et - 0.35) / (strikeAt - 0.35), 0, 1), 1.5);
  // thrown back, then driven at it again
  const back = 0.62, turn = strikeAt + 0.4;
  if (et < turn) return 1 - (1 - back) * ease((et - strikeAt) / 0.4);
  if (et < againAt) return back + (1 - back) * Math.pow(clamp((et - turn) / (againAt - turn), 0, 1), 1.6);
  return 1;
}

/**
 * Between runes: nothing but the dark, the circle the golem left (whole, lit), the one it is bound for (worn to
 * fragments), and the golem's pattern strung out between them. It strikes twice; the far rune tries to take hold,
 * cannot, and falls to dust. The pattern draws together, holds the golem's shape a moment, and goes to look for
 * ground. `t` is the presentation clock.
 */
export function renderLink(ctx: CanvasRenderingContext2D, t: number, v: LinkView) {
  const L = LINK, { et, strikeAt, againAt, searchAt, endAt } = v;
  ctx.fillStyle = "#06040b"; ctx.fillRect(0, 0, W, H);
  const dot = (x: number, y: number, col: string, a: number, w = 1, h = 1) => {
    if (a <= 0) return;
    ctx.globalAlpha = Math.min(1, a); ctx.fillStyle = col; ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
  // motes of the between: slow, far, drifting toward the far side
  for (let i = 0; i < 90; i++) {
    const sp = 2 + hash2(i, 1, 61) * 9;
    const x = (hash2(i, 2, 61) * W + t * sp) % W, y = (((hash2(i, 3, 61) * H - t * sp * 0.4) % H) + H) % H;
    dot(x, y, i % 5 ? "#3a2c66" : "#4a7a9a", 0.35 + 0.4 * hash2(i, 4, 61));
  }
  const strikes = [strikeAt, againAt];
  const since = et >= againAt ? et - againAt : et - strikeAt; // seconds since the latest strike (negative: none yet)
  const jolt = since >= 0 && since < 0.35 ? Math.round(Math.sin(t * 95) * 2 * (1 - since / 0.35)) : 0;
  const leaving = ease((et - againAt - 0.5) / 0.7); // the two circles sink from view once it gives up
  // ---- the circle left behind: whole, steady, fading as the golem lets go of it
  const px = farRune();
  const srcA = (0.55 + 0.25 * Math.sin(t * 5)) * (1 - leaving);
  for (const p of px) dot(L.src.x + p.x * L.sx, L.src.y + p.y * L.sy, "#a070ff", srcA);
  // ---- the far rune: what is left of it, and what it should be, barely there
  for (let i = 0; i < px.length; i++) {
    const p = px[i], x = L.dst.x + jolt + p.x * L.sx, y = L.dst.y + p.y * L.sy, h = hash2(p.x, p.y, 62);
    if (!p.survives) {
      if ((p.x + p.y) & 1) dot(x, y, "#241c3c", 0.9 * (1 - ease((et - againAt) / 0.5)));
      // as the pattern strikes it tries to relight from the top, and what it tries to light is not there
      for (const s of strikes) {
        const k = (et - s) / 0.42, reach = s === strikeAt ? 0.55 : 0.34;
        if (k >= 0 && k < 1 && p.sweep < reach * Math.min(1, k * 2) && h < 0.5 && Math.sin(t * 53 + i) > -0.2) dot(x, y, k < 0.45 ? "#c8b0ff" : "#ff5a7a", 1 - k);
      }
      continue;
    }
    // what survived comes loose: some at the first blow, the rest at the second, and falls away as dust
    const goes = (h < 0.4 ? strikeAt + 0.05 : againAt + 0.05) + hash2(p.x, p.y, 63) * 0.75;
    const f = et - goes;
    if (f < 0) {
      const flick = 0.6 + 0.35 * Math.sin(t * 7 + p.x * 0.3 + p.y * 0.5);
      dot(x, y, since >= 0 && since < 0.2 ? "#ffffff" : "#8f6ad8", flick);
    } else if (f < 0.9) dot(x + Math.sin(f * 7 + i) * 2 * f, y + 38 * f * f, "#6a5a90", 0.8 * (1 - f / 0.9));
  }
  // ---- the pattern
  const body = v.body.pixels, G = L.gather;
  const bez = (u: number) => {
    const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
    return { x: a * L.src.x + b * 138 + c * (L.dst.x - 8), y: a * (L.src.y - 5) + b * 24 + c * (L.dst.y + 3) };
  };
  const head = linkHead(v);
  const pull = ease((et - againAt - 0.3) / (searchAt - againAt - 0.1)); // off the link, into a knot
  if (pull < 1 && et > 0.3) {
    for (let i = 0; i < L.motes; i++) {
      const lag = (i / L.motes) * 0.6, u = head - lag, from = linkSource(i);
      if (u <= 0) {
        // not yet away: its carving kindles where it lies, all round the circle
        const near = et < strikeAt ? clamp(1 + u / 0.25, 0, 1) : 0;
        if (near > 0) dot(from.x, from.y, mote(i), near * (0.6 + 0.4 * Math.sin(t * 13 + i)));
        continue;
      }
      // it lifts off its own place on the circle and is drawn into the stream (all of it has joined by the first blow)
      const apart = 1 - ease((et < strikeAt ? u : 1 - lag) / L.merge);
      const p = bez(u), wide = 1.5 + 6 * lag, ph = t * 9 + i * 2.4, start = bez(0);
      let x = p.x + Math.cos(ph) * wide * hash2(i, 5, 64) * (1 - apart) + (from.x - start.x) * apart;
      let y = p.y + Math.sin(ph * 1.3) * wide * hash2(i, 6, 64) * (1 - apart) + (from.y - start.y) * apart - Math.sin(Math.PI * apart) * 12 * hash2(i, 11, 64);
      // a blow throws the leading motes off in a spray
      if (since >= 0 && since < 0.5 && lag < 0.2) {
        const ang = hash2(i, 7, 64) * 6.283, d = 30 * since * (1 - lag * 4);
        x += Math.cos(ang) * d; y += Math.sin(ang) * d * 0.7;
      }
      const kx = G.x + Math.cos(i * 2.4 + t * 6) * (6 + 12 * hash2(i, 8, 64)), ky = G.y - 8 + Math.sin(i * 2.4 + t * 6) * (4 + 9 * hash2(i, 9, 64));
      x += (kx - x) * pull; y += (ky - y) * pull;
      const hot = since >= 0 && since < 0.3 && lag < 0.25;
      const col = hot ? "#ff7a90" : i < 12 ? "#ffffff" : mote(i);
      dot(x, y, col, Math.max(0.95 - lag * 0.9, 0.9 * apart), i < 8 ? 2 : 1, i < 8 ? 2 : 1);
    }
  }
  // ---- gathered: for a moment the motes remember a shape, then streak away upward to look for ground
  if (pull > 0.35) {
    const form = ease((et - searchAt + 0.25) / 0.55), rise = Math.pow(clamp((et - (endAt - 0.5)) / 0.5, 0, 1), 2.2);
    for (let i = 0; i < body.length; i++) {
      const p = body[i], h = hash2(i, 1, 65);
      const ang = h * 6.283 + t * (3 + 4 * hash2(i, 2, 65)), rad = 5 + 20 * hash2(i, 3, 65);
      const kx = G.x + Math.cos(ang) * rad, ky = G.y - 8 + Math.sin(ang) * rad * 0.65;
      const bx = G.x + p.x * 2, by = G.y + 12 + p.y * 2;
      const x = kx + (bx - kx) * form + Math.sin(t * 11 + i) * (1 - form);
      const y = ky + (by - ky) * form - rise * (150 + 120 * h);
      const s = form > 0.8 ? 2 : 1;
      dot(x, y, p.glow ? "#ffffff" : mote(i), Math.min(1, (pull - 0.35) * 2) * (0.4 + 0.5 * hash2(i, 4, 65) + 0.3 * form), rise > 0.05 ? 1 : s, rise > 0.05 ? 2 + Math.round(rise * 22) : s);
    }
  }
  ctx.globalAlpha = 1;
  // ---- the fault, the white of the jump clearing, the white of the cut
  for (const s of strikes) if (et >= s && et < s + 0.4) { ctx.fillStyle = `rgba(255,70,110,${0.2 * (1 - (et - s) / 0.4) * v.flash})`; ctx.fillRect(0, 0, W, H); }
  if (et < v.whiteOut) { ctx.fillStyle = `rgba(235,240,255,${(1 - et / v.whiteOut) * v.flash})`; ctx.fillRect(0, 0, W, H); }
  if (et > endAt - 0.18) { ctx.fillStyle = `rgba(235,240,255,${clamp((et - (endAt - 0.18)) / 0.16, 0, 1) * v.flash})`; ctx.fillRect(0, 0, W, H); }
}

const mote = (i: number) => ["#c0a0ff", "#80e0ff", "#e8e0ff", "#a070ff"][i % 4];

/**
 * The chapter card, laid over the living world as the crossing ends: the title,
 * the run so far, and how to go on. `ct` is seconds since it appeared; keys are
 * taken from `promptAfter` (screens/crossing.ts).
 */
export function renderChapter(ctx: CanvasRenderingContext2D, t: number, ct: number, promptAfter: number, world: World, pl: Actor, steady = false): HintRect[] {
  ctx.globalAlpha = clamp(ct / 1.4, 0, 1);
  drawTextS(ctx, "DUSTWAKE", W / 2, 112, "#f0e0c8", 3, "center", "#2a1a2a");
  if (ct > 0.9) {
    ctx.globalAlpha = clamp(ct - 0.9, 0, 1);
    const s = Math.floor(world.playTime);
    const mm = String(Math.floor(s / 60)).padStart(2, "0"), ss = String(s % 60).padStart(2, "0");
    labelS(ctx, `Time ${mm}:${ss}`, W / 2, 136, "#d8c8b0", "center", "#2a1a2a");
    labelS(ctx, `Relics ${relicCount(world, pl)} of 3`, W / 2, 144, "#d8c8b0", "center", "#2a1a2a");
  }
  ctx.globalAlpha = 1;
  if (ct > promptAfter && (steady || Math.sin(t * 3) > -0.3)) return hints(ctx, [["Any key", "Walk on"], ["R", "Wake again"]], W / 2, H - 9, "#c8b8a0", "center");
  return [];
}
