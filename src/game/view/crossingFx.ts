// The host's side of the crossing's surface acts (screens/crossing.ts): it
// reads the staging off the cutscene clock (view/crossingStage.ts), points the
// view at it, and plays what a drawing of light throws off: sparks under the
// pen, the burst where the ground will not take it, the lamps it casts. What it
// draws on the ground and in the air is the renderer's (view/worldRenderer.ts).
// Presentation only: the world is not touched.
import type { Game } from "../game";
import { TS } from "../content/tiles";
import { CROSSING_SITES } from "../content/cutscenes";
import { SITE_AT } from "../content/places";
import { RUNE_NODES } from "../content/runes";
import { SURROUND, carvingVisible, underPen, obstaclesAt, blockedBy, type Obstacle } from "../runeReveal";
import { makeLight, computeVis } from "../light";
import { clamp } from "../util";
import { stageAt, type CrossingStage, type StagePlan, type Spot } from "./crossingStage";

/** One of the places the golem tries: its middle (world px), what stands in the circle, and which carvings that blocks. */
export interface SiteView extends Spot { obstacles: Obstacle[]; /** Per carved pixel: the obstacle in its way, or -1. */ blocked: Int16Array }

/** What each site's growth or stone throws off as the drawing breaks on it, in CROSSING_SITES' order. */
const DEBRIS: readonly (readonly string[])[] = [["#527636", "#6e8e34", "#7a6a3a"], ["#8a8478", "#a09a8c", "#5e5a54"], ["#3e5e2a", "#6a5034", "#527636"]];
/** The lamps the staging moves about (dynamic lights of the area's view). */
const SITE_LIGHT = "crossing.site", WISP_LIGHT = "crossing.wisp";

export class CrossingFx {
  /** The staging this frame, once the world acts have begun. */
  stage: CrossingStage | null = null;
  plan: StagePlan | null = null;
  sites: SiteView[] = [];
  constructor(private g: Game) {}

  /** The cutscene takes the world: remember the player's view, find the ground it will try, leave the new rune undrawn. */
  begin() {
    const g = this.g;
    g.syncView();
    const area = g.area, model = g.runeArt.model;
    const things = [...area.props.filter((p) => !p.taken), ...area.decals.map((d) => ({ kind: d.kind, x: d.x, y: d.y }))];
    this.sites = CROSSING_SITES.map((s) => {
      const x = (SITE_AT.ruins.x + s.tile.x) * TS + 8, y = (SITE_AT.ruins.y + s.tile.y) * TS + 8;
      const obstacles = obstaclesAt(x, y, things);
      return { x, y, obstacles, blocked: blockedBy(model, obstacles) };
    });
    const rune = area.prop(RUNE_NODES.surface.prop) ?? g.pl;
    this.plan = { at: {}, sites: this.sites, clear: { x: rune.x, y: rune.y }, zoom: g.zoomAnim?.to ?? g.zoom };
    this.stage = null;
    g.bodies.forget();
    g.runeAnim = { t: 0, glow: 0, column: 0 };
    g.hideGolem = true;
  }

  /** The golem being given back on the new rune: how far along, or null. */
  arriving(): { k: number; at: Spot } | null {
    const k = this.stage?.golem;
    return k == null || !this.plan ? null : { k, at: this.plan.clear };
  }

  /** Bring the stage to cutscene time `t` (beat times `at`) and play `dt` seconds of its effects. */
  step(t: number, dt: number, at: Record<string, number>) {
    const g = this.g, plan = this.plan;
    if (!plan) return;
    plan.at = at;
    const s = (this.stage = stageAt(t, plan));
    g.zoomAnim = null;
    g.setZoom(s.zoom);
    this.frame();
    g.runeAnim = s.rune;
    g.hideGolem = s.hidden;
    const lk = g.look;
    lk.eye = 1; lk.core = 1; lk.dormant = 0;
    const a = s.attempt, site = a && this.sites[a.site];
    // (the pen on clear ground is lit as it is anywhere else; from the ground's being declared good, the rune lights itself)
    const trying = t < at["clear ground"] && s.rune.t > 0;
    this.light(SITE_LIGHT, site ?? plan.clear, 92, a && a.failed >= 0 ? [1, 0.32, 0.42] : [0.65, 0.45, 1], a ? 0.6 * Math.min(1, a.glow) * (1 - a.scatter) : trying ? 0.6 * s.rune.glow : 0);
    const w = s.wisp;
    this.light(WISP_LIGHT, w ? { x: w.x, y: w.y + 14 } : plan.clear, 60, [0.55, 0.65, 1], w ? 0.6 * w.alpha : 0);
    if (dt > 0) this.effects(s, t, dt, at);
  }

  /** Point the camera where the staging has it (no easing: the staging is the easing). */
  frame() {
    const g = this.g, f = this.stage?.focus;
    if (!f) return;
    g.cam.x = clamp(f.x - g.vw / 2, 0, Math.max(0, g.area.w * TS - g.vw));
    g.cam.y = clamp(f.y - g.vh / 2, 0, Math.max(0, g.area.h * TS - g.vh));
  }

  private light(id: string, p: Spot, rad: number, col: [number, number, number], int: number) {
    const g = this.g;
    if (int <= 0 && !g.view.lights.has(id)) return;
    const L = g.view.dynamicLight(id, () => makeLight(p.x, p.y, rad, col, 0, 0.05, id));
    L.x = p.x; L.y = p.y; L.r = col[0]; L.g = col[1]; L.b = col[2]; L.int = int;
    if (int > 0 && (Math.abs(L.x - L.vx) > 2 || Math.abs(L.y - L.vy) > 2)) computeVis(L, g.area);
  }

  /** How many of something that happens `perSecond` times a second happen in `dt`. */
  private rolls(perSecond: number, dt: number) {
    const x = perSecond * dt, n = Math.floor(x);
    return n + (Math.random() < x - n ? 1 : 0);
  }

  /** Sparks where the pen is writing: violet on clear ground, red and flung wide where something is in its way. */
  private penSparks(c: Spot, t: number, blocked: Int16Array | null, dt: number) {
    const px = this.g.runeArt.model.pixels, front: number[] = [];
    for (let i = 0; i < px.length; i++) if (underPen(px[i], t)) front.push(i);
    if (!front.length) return;
    for (let n = this.rolls(80, dt); n > 0; n--) {
      const i = front[(Math.random() * front.length) | 0], p = px[i], bad = !!blocked && blocked[i] >= 0;
      this.g.spawn({
        x: c.x + p.x, y: c.y + p.y, z: 1, vx: (Math.random() - 0.5) * (bad ? 56 : 22), vy: (Math.random() - 0.5) * (bad ? 30 : 12),
        vz: 14 + Math.random() * (bad ? 40 : 24), life: 0.3 + Math.random() * 0.4, kind: "spark",
        col: bad ? (Math.random() < 0.5 ? "#ff5a7a" : "#ffb060") : Math.random() < 0.5 ? "#f4eeff" : "#a070ff", emit: true, g: 100,
      });
    }
  }

  private effects(s: CrossingStage, t: number, dt: number, at: Record<string, number>) {
    const g = this.g, clear = this.plan!.clear;
    let hum = 0;
    if (s.attempt && s.attempt.failed < 0) {
      const site = this.sites[s.attempt.site];
      hum = 0.2 + 0.4 * s.attempt.t;
      this.penSparks(site, s.attempt.t, site.blocked, dt);
    }
    // clear ground, before it is known to be: the pen sounds and sparks just as on the other sites
    if (t >= at["open ground"] && t < at["clear ground"] && s.rune.t > 0) {
      hum = 0.2 + 0.4 * s.rune.t;
      this.penSparks(clear, s.rune.t, null, dt);
    }
    // the middle being made
    if (t >= at.inscribe && t < at.summon) {
      const made = clamp((s.rune.t - SURROUND) / (1 - SURROUND), 0, 1);
      hum = 0.55 + 0.45 * made;
      this.penSparks(clear, s.rune.t, null, dt);
      if (s.rune.t < 1) {
        g.shake(0.1, 0.25 + made * 0.7);
        // grit thrown out of the ground as the base fuses
        for (let n = this.rolls(22, dt); n > 0; n--) {
          const a = Math.random() * Math.PI * 2, r = 3 + 10 * made;
          g.spawn({ x: clear.x + Math.cos(a) * r, y: clear.y + Math.sin(a) * r, z: 1, vx: Math.cos(a) * 18, vy: Math.sin(a) * 10, vz: 10 + Math.random() * 16, life: 0.6, kind: "debris", col: Math.random() < 0.5 ? "#5a4630" : "#3e5e2a", g: 90 });
        }
      }
    }
    if (t >= at.summon && t < at.formed) { hum = 0.85; g.shake(0.1, 0.5 + s.rune.column * 1.6); }
    if (t >= at.formed) hum = 0.3 * clamp(1 - (t - at.formed) / 1.8, 0, 1);
    // motes rising off a rune that is alight
    if (s.rune.t >= 1 && t < at["first light"]) for (let n = this.rolls(t < at.formed ? 18 : 8, dt); n > 0; n--) {
      const px = g.runeArt.model.pixels, p = px[(Math.random() * px.length) | 0];
      if (carvingVisible(p, s.rune.t)) g.spawn({ x: clear.x + p.x, y: clear.y + p.y, z: 0, vz: 8 + Math.random() * 14, life: 1.3, kind: "rune", col: Math.random() < 0.6 ? "#a070ff" : "#70d0ff", emit: true, g: -2 });
    }
    g.sfx.setHum(hum);
  }

  /** The drawing gives out: a burst along what was written over the obstruction, and whatever stands there shaken. */
  fault() {
    const g = this.g, a = this.stage?.attempt;
    if (!a) return;
    const site = this.sites[a.site], px = g.runeArt.model.pixels;
    const hits = px.filter((p, i) => site.blocked[i] >= 0 && carvingVisible(p, a.t));
    for (let n = 0; n < Math.min(46, hits.length); n++) {
      const p = hits[(Math.random() * hits.length) | 0];
      g.spawn({ x: site.x + p.x, y: site.y + p.y, z: 2, vx: (Math.random() - 0.5) * 70, vy: (Math.random() - 0.5) * 40, vz: 24 + Math.random() * 44, life: 0.35 + Math.random() * 0.45, kind: "spark", col: Math.random() < 0.6 ? "#ff5a7a" : "#ffc0c8", emit: true, g: 120 });
    }
    const cols = DEBRIS[a.site] ?? DEBRIS[0];
    for (let n = 0; n < 44 && site.obstacles.length; n++) {
      const o = site.obstacles[(Math.random() * site.obstacles.length) | 0];
      g.spawn({ x: site.x + o.x + (Math.random() - 0.5) * o.rx * 2, y: site.y + o.y + o.ry * 0.5, z: 2 + Math.random() * 12, vx: (Math.random() - 0.5) * 44, vy: (Math.random() - 0.5) * 16, vz: 10 + Math.random() * 30, life: 0.5 + Math.random() * 0.6, kind: "debris", col: cols[(Math.random() * cols.length) | 0], g: 90 });
    }
    g.shake(0.35, 2.2);
    g.sfx.fizzle();
  }

  /** The golem is whole: a ring of dust off the new rune, a last burst of its light, the eye catching. */
  formed() {
    const g = this.g, pl = g.pl;
    g.sfx.thud(); g.sfx.activate(); g.shake(0.45, 2.4);
    g.boostEye(1.4);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, v = 18 + Math.random() * 34;
      g.spawn({ x: pl.x + Math.cos(a) * 5, y: pl.y + Math.sin(a) * 3, z: 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, vz: 5 + Math.random() * 12, life: 0.7 + Math.random() * 0.6, kind: "dust", col: Math.random() < 0.5 ? "#8a8478" : "#a09a8c", g: 20 });
    }
    for (let i = 0; i < 44; i++) {
      const a = Math.random() * Math.PI * 2, v = 36 + Math.random() * 60;
      g.spawn({ x: pl.x, y: pl.y, z: 6 + Math.random() * 18, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, vz: 10 + Math.random() * 34, life: 0.5 + Math.random() * 0.6, kind: "spark", col: Math.random() < 0.5 ? "#e8e0ff" : "#80e0ff", emit: true, g: 70 });
    }
    if (!g.hasArm) g.sparkBurst(6);
  }

  /** The white of the cuts: out of the card between runes, and the moment the golem is whole. */
  overlay(t: number, at: Record<string, number>) {
    const g = this.g, ctx = g.fctx;
    const cut = 1 - (t - at.surface) / 0.4, whole = 0.4 * (1 - (t - at.formed) / 0.55);
    const a = Math.max(t >= at.surface && cut > 0 ? cut : 0, t >= at.formed && whole > 0 ? whole : 0);
    if (a > 0) { ctx.fillStyle = `rgba(235,240,255,${a * g.flashK})`; ctx.fillRect(0, 0, g.fixedCanvas.width, g.fixedCanvas.height); }
  }

  /** Let go (played or skipped): the rune follows its flag, the golem stands on it, the player has their own view back. */
  end() {
    const g = this.g, plan = this.plan;
    this.light(SITE_LIGHT, { x: 0, y: 0 }, 92, [0, 0, 0], 0);
    this.light(WISP_LIGHT, { x: 0, y: 0 }, 60, [0, 0, 0], 0);
    this.reset();
    g.runeAnim = null; g.hideGolem = false;
    const lk = g.look;
    lk.eye = 1; lk.core = 1; lk.dormant = 0;
    g.sfx.setHum(0);
    if (!plan) return;
    g.zoomAnim = null;
    g.setZoom(plan.zoom);
    g.syncView();
    const pl = g.pl, area = g.area;
    g.cam.centre(pl.x, pl.y, area.w * TS, area.h * TS, g.vw, g.vh);
  }

  /** Nothing staged (a new or loaded world). */
  reset() { this.stage = null; this.plan = null; this.sites = []; this.g.bodies?.forget(); }
}
