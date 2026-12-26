// What the crossing's search draws in the world (view/crossingStage.ts says
// what, view/crossingFx.ts holds it): the rune being tried on each site, broken
// where something stands in the circle; the golem's pattern riding between them;
// and the ring that sounds out the ground it settles on. Presentation only.
import type { Game } from "../game";
import type { Sprite } from "../util";
import { makeCanvas, hash2, clamp } from "../util";
import { propSprite } from "../art/props";
import { propLook } from "../content/digging";
import { manaLook } from "./manaLook";
import { carvingVisible, underPen } from "../runeReveal";
import { MOTE_COLOURS } from "./runeTransit";

const MOTES = MOTE_COLOURS.map((c) => `rgb(${c[0]},${c[1]},${c[2]})`);
/** Motes in the golem's pattern as it rides between sites. */
const WISP = 90;
/** A blocked stroke shows red while the pen is on it, this far behind it (drawing progress). */
const SNAG = 0.07;

/** When carved pixel `i` lifts off a failed drawing (0..0.6 of the scatter); its flight takes the other 0.4. */
const lifts = (i: number) => hash2(i, 3, 733) * 0.6;

/** The attempt's carvings on the ground, under everything that stands: what it managed to write. */
export function drawAttemptGround(g: Game, camX: number, camY: number) {
  const a = g.crossingFx.stage?.attempt;
  if (!a) return;
  const site = g.crossingFx.sites[a.site], px = g.runeArt.model.pixels, sc = g.scene.ctx, ec = g.emit.ctx;
  const glow = clamp(a.glow, 0, 1), over = clamp(a.glow - 1, 0, 1);
  for (let i = 0; i < px.length; i++) {
    const p = px[i];
    if (!carvingVisible(p, a.t) || site.blocked[i] >= 0 || (a.scatter > 0 && a.scatter >= lifts(i))) continue;
    const x = Math.round(site.x + p.x - camX), y = Math.round(site.y + p.y - camY);
    if (x < 0 || y < 0 || x >= g.vw || y >= g.vh) continue;
    sc.fillStyle = "#140d12"; sc.fillRect(x, y, 1, 1);
    const front = underPen(p, a.t) && a.failed < 0;
    ec.globalAlpha = front ? 1 : glow; ec.fillStyle = front || over > 0.1 ? "#f4eeff" : "#a070ff"; ec.fillRect(x, y, 1, 1);
  }
  ec.globalAlpha = 1;
}

const outlines = new WeakMap<Sprite, HTMLCanvasElement>();
/** A one-pixel rim round a sprite, in the colour of a refusal. */
function outline(s: Sprite): HTMLCanvasElement {
  let c = outlines.get(s);
  if (!c) {
    const made = makeCanvas(s.w + 2, s.h + 2), x = made.ctx;
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) x.drawImage(s.a, dx, dy);
    x.globalCompositeOperation = "source-in"; x.fillStyle = "#ff4a6a"; x.fillRect(0, 0, s.w + 2, s.h + 2);
    x.globalCompositeOperation = "destination-out"; x.drawImage(s.a, 1, 1);
    x.globalCompositeOperation = "source-over";
    outlines.set(s, (c = made.c));
  }
  return c;
}

/** Everything of the search that is in the air: drawn over the scene's standing things. */
export function drawCrossingAir(g: Game, camX: number, camY: number) {
  const s = g.crossingFx.stage, plan = g.crossingFx.plan;
  if (!s || !plan) return;
  const sc = g.scene.ctx, ec = g.emit.ctx, px = g.runeArt.model.pixels, t = g.t;
  const dot = (x: number, y: number, col: string, alpha: number, size = 1, solid = true) => {
    const dx = Math.round(x - camX), dy = Math.round(y - camY);
    if (alpha <= 0 || dx < -2 || dy < -2 || dx >= g.vw || dy >= g.vh) return;
    if (solid) { sc.globalAlpha = Math.min(1, alpha); sc.fillStyle = col; sc.fillRect(dx, dy, size, size); }
    ec.globalAlpha = Math.min(1, alpha); ec.fillStyle = col; ec.fillRect(dx, dy, size, size);
  };
  const a = s.attempt, w = s.wisp;
  if (a) {
    const site = g.crossingFx.sites[a.site];
    // where the lines would run, and cannot: red as the pen reaches them, and all of them at once when it gives
    const flicker = a.failed < 0 ? 0.85 : (Math.sin(a.failed * 46) > -0.4 ? 1 : 0.35) * (1 - clamp(a.scatter / 0.8, 0, 1));
    const hit = new Set<number>();
    for (let i = 0; i < px.length; i++) {
      const k = site.blocked[i], p = px[i];
      if (k < 0 || !carvingVisible(p, a.t)) continue;
      hit.add(k);
      if (a.failed >= 0 || p.key > a.t - SNAG) dot(site.x + p.x, site.y + p.y, "#ff4a6a", flicker * 0.9);
    }
    // what stands in the way is picked out
    if (a.failed >= 0) for (const k of hit) {
      const id = site.obstacles[k].prop, p = id ? g.area.prop(id) : undefined, art = p && propSprite(p.kind, manaLook(g.area, p, 0) ?? propLook(p), false);
      if (!p || !art) continue;
      const x = Math.round(p.x - art.ax - camX) - 1, y = Math.round(p.y - art.ay - camY) - 1;
      sc.globalAlpha = flicker * 0.8; ec.globalAlpha = flicker * 0.8;
      sc.drawImage(outline(art), x, y); ec.drawImage(outline(art), x, y);
    }
    // what was written lifts off the ground and goes back into the pattern
    if (a.scatter > 0 && w) for (let i = 0; i < px.length; i += 3) {
      const p = px[i], u = (a.scatter - lifts(i)) / 0.4;
      if (u <= 0 || u >= 1 || !carvingVisible(p, a.t) || site.blocked[i] >= 0) continue;
      const e = u * u, swirl = Math.sin(Math.PI * u) * 7, ang = hash2(i, 5, 733) * 6.283 + u * 7;
      const x = site.x + p.x + (w.x - site.x - p.x) * e + Math.cos(ang) * swirl, y = site.y + p.y + (w.y - site.y - p.y) * e + Math.sin(ang) * swirl * 0.6;
      dot(x, y, MOTES[i % MOTES.length], 1 - u * 0.4);
    }
  }
  // the ring that sounds out the ground
  if (s.probe >= 0) for (const [lag, bright] of [[0, 1], [0.16, 0.55], [0.32, 0.3]]) {
    const k = clamp((s.probe - lag) / (1 - lag), 0, 1);
    if (k <= 0) continue;
    const r = 6 + 58 * (1 - (1 - k) * (1 - k)), n = Math.ceil(r * 3.4);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      dot(plan.clear.x + Math.cos(ang) * r, plan.clear.y + Math.sin(ang) * r, "#80e0ff", bright * (1 - k * 0.65), 1, false);
    }
  }
  // the pattern itself: a knot of motes, trailing behind it as it flies
  if (w && w.alpha > 0) for (let i = 0; i < WISP; i++) {
    const h1 = hash2(i, 1, 739), h2 = hash2(i, 2, 739), h3 = hash2(i, 3, 739);
    const ang = h1 * 6.283 + t * (2.5 + 4.5 * h2) * (i & 1 ? 1 : -1), r = w.spread * (0.15 + 0.95 * h3), trail = 0.2 * hash2(i, 4, 739);
    const x = w.x + Math.cos(ang) * r - w.vx * trail, y = w.y + Math.sin(ang) * r * 0.65 - w.vy * trail;
    dot(x, y, i < 12 ? "#ffffff" : MOTES[i % MOTES.length], w.alpha * (1 - trail * 2.4), i < 8 ? 2 : 1);
  }
  sc.globalAlpha = 1; ec.globalAlpha = 1;
}
