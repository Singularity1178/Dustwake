// The picture behind the main menu: the ground cut open. The country above goes about its hour, the halls below are
// kept by whoever keeps them, and both are the player's own (menuStory.ts reads the newest save): its time of day,
// its workers, its circle, the arm and the eye the golem has mended, and whether it stands above ground or below.
//
// `awake` is the whole of its state. At 1 the halls are as the save has them. At 0 they are as a new game finds them:
// dark, the stair choked, the golem slumped where it fell, the hour the one it wakes at. The menu eases between the two
// as the highlight moves, so choosing what to do already changes the place.
//
// Everything in it is the game's own sprites, on the fixed 320x180 layer. The halls are lit by a light map multiplied
// over them, and what glows is added after. Presentation only: it reads no World.
import { propSprite } from "../art/props";
import { drawGolem, type Facing } from "../golemStyle";
import { drawWorker, workerPose } from "../workerArt";
import { folkSprite, type Outfit } from "../folkArt";
import { drawAnimal } from "../wildlifeArt";
import { circlePixels } from "../circle";
import { START_HOUR, sunLevel, twilight, wrapHour } from "../content/daycycle";
import { gfx } from "../view/gfx";
import { BASE_W as W, BASE_H as H } from "../view/zoom";
import { Pen, clamp, hash2, lerp, makeCanvas, type Sprite } from "../util";
import type { MenuStory } from "./menuStory";

type Ctx = CanvasRenderingContext2D;
type RGB = readonly [number, number, number];

/** The top of the grass, and the halls cut into the rock under it. Each has a strip of floor `FLOOR` deep to stand on. */
const GROUND = 86, FLOOR = 7;
interface Hall { id: "stores" | "circle" | "stair" | "forge" | "mine"; x0: number; x1: number; y0: number; y1: number }
const HALLS: readonly Hall[] = [
  { id: "stores", x0: 114, x1: 174, y0: 95, y1: 132 }, { id: "circle", x0: 182, x1: 250, y0: 95, y1: 132 }, { id: "stair", x0: 258, x1: 312, y0: 95, y1: 132 },
  { id: "forge", x0: 114, x1: 206, y0: 140, y1: 176 }, { id: "mine", x0: 214, x1: 312, y0: 140, y1: 176 },
];
const LADDER_X = 165;
/** The lamps, in the order they catch as the halls wake: outward from the circle. */
const LAMPS = [
  { x: 187, y: 113 }, { x: 245, y: 113 }, { x: 154, y: 113 }, { x: 263, y: 113 }, { x: 120, y: 157 }, { x: 200, y: 157 }, { x: 246, y: 157 },
] as const;
const FORGE = { x: 138, y: 172 };
const CIRCLE = { x: 216, y: 128 };

const smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const mix = (a: RGB, b: RGB, k: number): RGB => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const css = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

/** The way round the clock from `a` to `b` that is shorter: -12..12 hours. */
const hoursTo = (a: number, b: number) => ((b - a + 36) % 24) - 12;

export class MenuScene {
  /** 0 the halls as a new game finds them .. 1 as the save has them. */
  awake = 0;
  /** The hour shown: it runs round to the one wanted, and on slowly by itself. */
  hour = START_HOUR;
  private drift = 0;
  private art: { ground: HTMLCanvasElement; halls: HTMLCanvasElement } | null = null;
  private lit = makeCanvas(W, H - GROUND);
  private low = makeCanvas(W, H - GROUND);
  private glow = makeCanvas(W, H - GROUND);
  private land = makeCanvas(W, GROUND + 6);
  private glows = new Map<string, HTMLCanvasElement>();

  /** Come straight to a state, without easing (the menu has just opened). */
  settle(awake: boolean, story: MenuStory | null) {
    this.awake = awake ? 1 : 0; this.drift = 0;
    this.hour = awake && story ? story.hour : START_HOUR;
  }

  update(dt: number, awake: boolean, story: MenuStory | null) {
    const to = awake ? 1 : 0;
    this.awake = to > this.awake ? Math.min(to, this.awake + dt / 1.1) : Math.max(to, this.awake - dt / 0.8);
    // a day here takes about eight minutes
    this.drift = awake ? this.drift + dt * 0.05 : 0;
    const want = awake && story ? wrapHour(story.hour + this.drift) : START_HOUR;
    this.hour = wrapHour(this.hour + hoursTo(this.hour, want) * (1 - Math.exp(-dt * 3.2)));
  }

  /** `at`: where the pointer is (fixed-layer px, NaN off the canvas): whoever it is near looks round at it. */
  render(ctx: Ctx, t: number, story: MenuStory | null, at: { x: number; y: number }) {
    this.sky(ctx, t);
    this.above(ctx, t, story, at);
    this.below(ctx, t, story, at);
  }

  // ---------------------------------------------------------------- the sky and what is far off
  private sky(ctx: Ctx, t: number) {
    const h = this.hour, sun = sunLevel(h), tw = twilight(h), dawn = h < 12;
    const top = mix(mix([11, 13, 34], [74, 134, 188], sun), dawn ? [92, 84, 140] : [84, 58, 116], tw * 0.8);
    const foot = mix(mix([34, 36, 74], [186, 218, 214], sun), dawn ? [246, 178, 140] : [244, 142, 84], tw * 0.9);
    for (let y = 0; y < GROUND; y += 3) {
      ctx.fillStyle = css(mix(top, foot, Math.pow(y / GROUND, 1.3)));
      ctx.fillRect(0, y, W, 3);
    }
    if (sun < 1) for (let i = 0; i < 64; i++) {
      const a = (1 - sun) * (0.35 + 0.65 * hash2(i, 3, 90)) * (0.75 + 0.25 * Math.sin(t * (1 + hash2(i, 4, 90) * 2) + i));
      ctx.globalAlpha = a * (1 - tw * 0.6); ctx.fillStyle = i % 6 ? "#c8d4f0" : "#fff2d0";
      ctx.fillRect(Math.floor(hash2(i, 1, 90) * W), Math.floor(hash2(i, 2, 90) * 66), 1, 1);
    }
    ctx.globalAlpha = 1;
    // the sun by day and the moon by night, each on its own arc over the town
    const arc = (k: number) => ({ x: Math.round(lerp(190, 318, k)), y: Math.round(66 - Math.sin(k * Math.PI) * 48) });
    const disc = (x: number, y: number, r: number, c: string) => { ctx.fillStyle = c; for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r + r * 0.6 - dy * dy)); ctx.fillRect(x - w, y + dy, w * 2 + 1, 1); } };
    if (h > 5 && h < 21) {
      const p = arc((h - 5) / 16);
      this.shine(ctx, p.x, p.y, 40, [255, 214, 140], 0.5);
      disc(p.x, p.y, 6, "#ffe9a8"); disc(p.x, p.y, 4, "#fff8dc");
    } else {
      const p = arc(((h + 3) % 24) / 8);
      this.shine(ctx, p.x, p.y, 34, [150, 170, 230], 0.45);
      disc(p.x, p.y, 5, "#dfe6f6"); ctx.fillStyle = "#b8c4de"; ctx.fillRect(p.x - 2, p.y - 1, 2, 2); ctx.fillRect(p.x + 1, p.y + 2, 2, 1); ctx.fillRect(p.x + 1, p.y - 3, 1, 1);
    }
    const cloud = css(mix(mix([44, 46, 84], [240, 246, 244], sun), dawn ? [250, 190, 170] : [236, 150, 120], tw * 0.8));
    for (let i = 0; i < 5; i++) {
      const w = 26 + hash2(i, 1, 91) * 26, x = ((hash2(i, 2, 91) * 420 + t * (1.2 + i * 0.35)) % (W + 80)) - 60, y = 6 + i * 9;
      ctx.globalAlpha = 0.55; ctx.fillStyle = cloud;
      ctx.fillRect(Math.round(x), y, Math.round(w), 2); ctx.fillRect(Math.round(x + w * 0.2), y - 2, Math.round(w * 0.5), 2); ctx.fillRect(Math.round(x + w * 0.12), y + 2, Math.round(w * 0.6), 1);
    }
    ctx.globalAlpha = 1;
    // two lines of hills, and the town on the nearer
    const hill = (base: number, amp: number, seed: number, c: string) => {
      ctx.fillStyle = c;
      for (let x = 0; x < W; x += 2) { const y = Math.round(base - amp * (Math.sin(x * 0.019 + seed) * 0.6 + Math.sin(x * 0.047 + seed * 2.3) * 0.3 + Math.sin(x * 0.11 + seed) * 0.1)); ctx.fillRect(x, y, 2, GROUND - y); }
    };
    const far = mix(mix([30, 32, 66], [128, 164, 168], sun), [150, 100, 120], tw * 0.5), near = mix(mix([19, 23, 44], [84, 122, 92], sun), [92, 66, 82], tw * 0.5);
    hill(66, 9, 1.2, css(far));
    hill(75, 5, 4.4, css(near));
    this.town(ctx, t, near, sun, tw);
  }

  /** Westwake, a long way off: its wall, its roofs, the bell tower. Its windows come on as the light goes. */
  private town(ctx: Ctx, t: number, near: RGB, sun: number, tw: number) {
    const wall = css(mix(mix(near, [14, 15, 30], 0.35), [150, 138, 124], sun * 0.55)), roof = css(mix(mix(near, [10, 10, 22], 0.5), [146, 84, 62], sun * 0.6)), slate = css(mix(mix(near, [10, 10, 24], 0.5), [84, 88, 116], sun * 0.6));
    const x0 = 226, y0 = 78;
    ctx.fillStyle = roof;
    const houses: [number, number, number][] = [[8, 9, 5], [18, 11, 7], [30, 10, 6], [52, 12, 8], [64, 10, 6], [74, 9, 5]];
    for (const [x, w, h] of houses) for (let i = 0; i < h; i++) { const k = Math.max(0, 3 - i); ctx.fillStyle = i < 3 ? roof : wall; ctx.fillRect(x0 + x + k, y0 - 4 - h + i, w - k * 2, 1); }
    ctx.fillStyle = wall; ctx.fillRect(x0 + 42, y0 - 24, 7, 22); // the bell tower
    ctx.fillStyle = slate; for (let i = 0; i < 6; i++) ctx.fillRect(x0 + 45 - (i >> 1) - 1, y0 - 30 + i, 2 + (i >> 1) * 2, 1);
    ctx.fillStyle = wall; ctx.fillRect(x0, y0 - 4, 88, 6);
    for (let x = 0; x < 88; x += 4) ctx.fillRect(x0 + x, y0 - 6, 2, 2);
    for (const x of [-2, 24, 58, 84]) { ctx.fillRect(x0 + x, y0 - 9, 6, 11); ctx.fillRect(x0 + x, y0 - 11, 2, 2); ctx.fillRect(x0 + x + 4, y0 - 11, 2, 2); }
    const late = 1 - sun;
    if (late > 0.05) houses.forEach(([x, w, h], i) => {
      for (let k = 0; k < 2; k++) {
        const own = hash2(i, k, 92);
        if (own > 0.85 || late < 0.2 + own * 0.6) continue;
        ctx.fillStyle = hash2(i, k, 93) > 0.8 ? "#8fd0ff" : "#ffc060"; ctx.globalAlpha = 0.8 + 0.2 * Math.sin(t * 3 + i * 5 + k);
        ctx.fillRect(x0 + x + 2 + k * (w - 6), y0 - 8 + (h > 6 ? 0 : 1), 2, 2);
      }
    });
    ctx.globalAlpha = 1;
    if (late > 0.4) { ctx.fillStyle = "#ffd070"; ctx.fillRect(x0 + 45, y0 - 21, 1, 2); this.shine(ctx, x0 + 44, y0 - 6, 34, [255, 170, 80], 0.32 * late); }
    // smoke over the roofs, thick at supper
    ctx.fillStyle = css(mix([70, 70, 96], [206, 206, 206], sun));
    for (const x of [12, 35, 57]) for (let i = 0; i < 6; i++) { const k = (t * 0.12 + i / 6 + x * 0.1) % 1; ctx.globalAlpha = (1 - k) * (0.3 + tw * 0.25); ctx.fillRect(Math.round(x0 + x + k * 7 + Math.sin(k * 6 + x) * 1.5), Math.round(y0 - 13 - k * 14), 1 + (k > 0.5 ? 1 : 0), 1); }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- above ground
  private above(ctx: Ctx, t: number, story: MenuStory | null, at: { x: number; y: number }) {
    const art = this.paint(), g = this.land.ctx, h = this.hour, sun = sunLevel(h), tw = twilight(h);
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.clearRect(0, 0, W, GROUND + 6);
    const put = (kind: string, x: number, y: number, v = 0) => stamp(g, propSprite(kind, v, false), x, y);
    put("bush", 104, 87, 1); put("tree", 198, 88, 1); put("tree", 222, 87, 2);
    put("standingstone", 246, 88); put("wallstub", 296, 88);
    g.drawImage(art.ground, 0, 0);
    put("waymark", 176, 89); put("fern", 58, 88); put("fern", 236, 90);
    this.passers(g, t, at, sun);
    if (story?.above && this.awake > 0.02) this.golem(new Pen(g, false), 266, 89, t, story, at, 1);
    // the hour falls on all of it at once: a dark blue by night, amber at either end of the day
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = "#0c1030"; g.globalAlpha = 0.66 * (1 - sun) * (1 - tw * 0.45); g.fillRect(0, 0, W, GROUND + 6);
    g.fillStyle = "#e07840"; g.globalAlpha = 0.24 * tw; g.fillRect(0, 0, W, GROUND + 6);
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    ctx.drawImage(this.land.c, 0, 0);
    if (this.lantern && sun < 0.6) this.shine(ctx, this.lantern, GROUND - 6, 26, [255, 190, 100], 0.55 * (1 - sun));
    // fireflies in the last of the light
    if (sun < 0.8) for (let i = 0; i < 9; i++) {
      const a = Math.sin(t * (0.9 + hash2(i, 5, 94)) + i * 2.1);
      if (a < 0.2) continue;
      ctx.globalAlpha = a * (1 - sun); ctx.fillStyle = "#d8f080";
      ctx.fillRect(Math.round(20 + hash2(i, 1, 94) * 290 + Math.sin(t * 0.5 + i) * 8), Math.round(68 + hash2(i, 2, 94) * 16 + Math.sin(t * 0.8 + i * 3) * 3), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  /** Where the watch's lantern is, if somebody is carrying one past. */
  private lantern = 0;
  /** Whoever is on the road: people by day, the watch by night, sheep at the grass. The pointer near them makes them stop and wave. */
  private passers(g: Ctx, t: number, at: { x: number; y: number }, sun: number) {
    this.lantern = 0;
    const night = sun < 0.35;
    if (!night) for (const [x, off, flip] of [[132, 0, false], [147, 2.4, true]] as const) {
      const frame = Math.floor((t + off) * 4) % 16;
      drawAnimal(new Pen(g, false), x, 89, { species: "sheep", act: (t + off) % 9 < 6 ? "graze" : "stand", view: "side", flip, frame, z: 0, lead: false });
    }
    const walkers: { garb: Outfit; speed: number; off: number; look: number; when: boolean }[] = [
      { garb: "labourer", speed: 9, off: 40, look: 2, when: !night }, { garb: "adventurer", speed: 13, off: 190, look: 5, when: !night }, { garb: "watch", speed: 8, off: 120, look: 3, when: night },
    ];
    for (const w of walkers) {
      if (!w.when) continue;
      // there and back along the road, from the left edge to the old wall
      const span = 262, k = (t * w.speed + w.off) % (span * 2), back = k > span, x = Math.round(back ? span * 2 - k : k) - 6;
      const near = Math.abs(at.x - x) < 14 && at.y > 56 && at.y < 96, pose = near ? "wave" : "walk";
      const s = folkSprite(w.garb, "adult", { skin: w.look % 5, hair: w.look % 6, style: w.look % 3, beard: w.look % 2, build: 1, tall: 1, cloth: w.look, trim: w.look % 3, hat: w.look % 3, acc: w.look % 4, fem: w.look % 2 }, {
        facing: near ? "down" : back ? "left" : "right", head: null, pose, frame: Math.floor(near ? (t * 4) % 4 : (Math.abs(x) * 0.45) % 8), carry: w.garb === "labourer" && !near, lantern: night, pole: false, blink: t % 4 < 0.12,
      });
      stamp(g, s, x, 90);
      if (night) this.lantern = x + (back ? -5 : 5);
    }
  }

  // ---------------------------------------------------------------- the halls
  private below(ctx: Ctx, t: number, story: MenuStory | null, at: { x: number; y: number }) {
    const art = this.paint(), k = this.awake, L = this.low.ctx, E = this.glow.ctx, sun = sunLevel(this.hour);
    const wobble = (i: number) => 1 - 0.16 * gfx.flicker * (0.5 + 0.5 * (Math.sin(t * 9 + i * 7) * 0.5 + Math.sin(t * 23.7 + i * 3) * 0.3 + Math.sin(t * 3.3 + i) * 0.2));
    L.globalCompositeOperation = "source-over"; L.globalAlpha = 1;
    L.drawImage(art.halls, 0, 0);
    E.globalCompositeOperation = "source-over"; E.globalAlpha = 1;
    E.fillStyle = "#000"; E.fillRect(0, 0, W, H - GROUND);
    // both layers are drawn in screen coordinates
    L.save(); L.translate(0, -GROUND); E.save(); E.translate(0, -GROUND);
    const pens = [new Pen(L, false), new Pen(E, true)];
    const put = (kind: string, x: number, y: number, a = 1, v = 0) => {
      if (a <= 0) return;
      const s = propSprite(kind, v, false);
      if (!s) return;
      L.globalAlpha = E.globalAlpha = a; stamp(L, s, x, y); E.drawImage(s.e, x - s.ax, y - s.ay); L.globalAlpha = E.globalAlpha = 1;
    };
    const lit = LAMPS.map((_, i) => smooth((k * 1.25 - i * 0.11) / 0.3));
    put("banner", 200, 112); put("banner", 232, 112);
    LAMPS.forEach((l) => put("torch", l.x, l.y + 8));
    put("bookshelf", 124, 129); put("storage_chest", 142, 130); put("barrel", 156, 130);
    put("workbench", 186, 173); put("ironore", 298, 174); put("mushrooms", 224, 173); put("cart", 246, 174);
    // the forge has no fire in it until somebody keeps one
    { const s = propSprite("forge", 0, false); if (s) { stamp(L, s, FORGE.x, FORGE.y); E.globalAlpha = lit[4]; E.drawImage(s.e, FORGE.x - s.ax, FORGE.y - s.ay); E.globalAlpha = 1; if (lit[4] < 1) { L.globalAlpha = 0.7 * (1 - lit[4]); L.fillStyle = "#14101a"; L.fillRect(FORGE.x - 9, FORGE.y - 20, 18, 10); L.globalAlpha = 1; } } }
    put("anvil", 162, 174);
    // what an age of neglect left lying: cleared away as the place is taken in hand
    put("rockpile", 279, 131, 1 - smooth(k * 2)); put("rock", 180, 175, 1 - smooth(k * 2 - 0.4)); put("rock", 120, 131, 1 - smooth(k * 2 - 0.7), 1);

    // the circle: carved in the floor either way, lit if the save has it lit
    const ring = story?.circle ? smooth(k * 1.6 - 0.3) : 0, pulse = 0.78 + 0.22 * Math.sin(t * 2.1);
    for (const p of circlePixels()) {
      const x = Math.round(CIRCLE.x + p.x * 0.48), y = Math.round(CIRCLE.y + p.y * 0.075);
      L.fillStyle = "#1a1420"; L.fillRect(x, y, 1, 1);
      if (ring > 0) { E.globalAlpha = ring * pulse; E.fillStyle = "#a070ff"; E.fillRect(x, y, 1, 1); }
    }
    E.globalAlpha = 1;
    if (ring > 0) for (let i = 0; i < 26; i++) {
      const u = (t * (0.22 + 0.2 * hash2(i, 1, 95)) + hash2(i, 2, 95)) % 1, a = hash2(i, 3, 95) * 6.283;
      E.globalAlpha = ring * (1 - u) * 0.9; E.fillStyle = i % 3 ? "#a070ff" : "#80e0ff";
      E.fillRect(Math.round(CIRCLE.x + Math.cos(a) * 28), Math.round(CIRCLE.y + Math.sin(a) * 4 - u * 28), 1, 1);
    }
    E.globalAlpha = 1;

    // the workers the save has, each at its own work
    const hands = story ? Math.min(3, story.workers) : 0, lights: { x: number; y: number; r: number; c: RGB; a: number }[] = [];
    const worker = (x: number, y: number, facing: Facing, m: { swing?: number; chop?: boolean; dip?: number; moving?: boolean; phase?: number; reach?: number }, body: string | undefined) => {
      const on = smooth(k * 2 - 0.9), pose = workerPose("work", { facing, phase: m.phase ?? 0, moving: !!m.moving, t, hasCore: true, swing: m.swing, reach: m.reach, colors: body ? { body } : undefined });
      pose.rise = pose.neck = pose.arms = on; pose.core = on; pose.eye = on; pose.chop = m.chop; pose.dip = m.dip ?? 0;
      if (on < 1) { pose.moving = false; pose.swing = 0; pose.reach = 0; }
      for (const p of pens) drawWorker(p, x, y, pose);
      lights.push({ x, y: y - 9, r: 22, c: [255, 120, 90], a: 0.4 * on });
    };
    const blow = (off: number, rate: number) => { const u = (t * rate + off) % 1; return u < 0.55 ? { swing: smooth(u / 0.55), hit: false } : u < 0.65 ? { swing: 1 - 2 * ((u - 0.55) / 0.1), chop: true, hit: false } : { swing: -1 + (u - 0.65) / 0.35, dip: u < 0.8 ? 1 : 0, hit: u < 0.72 }; };
    if (hands > 0) {
      const b = blow(0, 0.7);
      worker(175, 175, "left", b, undefined);
      if (b.hit && k > 0.95) this.sparks(E, t, 163, 160, "#ffd070");
    }
    if (hands > 1) {
      const b = blow(0.4, 0.55);
      worker(283, 176, "right", b, "#7c8a5e");
      if (b.hit && k > 0.95) this.sparks(E, t, 291, 166, "#c8d4e8");
    }
    if (hands > 2) {
      // up and down the top row with a load, from the stores to the stair's foot
      const span = 118, u = (t * 9) % (span * 2), back = u > span, x = 142 + (back ? span * 2 - u : u);
      worker(Math.round(x), 131, back ? "left" : "right", { moving: true, phase: x * 0.32, swing: back ? 0 : 1 }, "#5f7f96");
      if (!back && k > 0.95) stamp(L, propSprite("crate", 0, false), Math.round(x), 111);
    }

    // the golem: slumped on the circle, or up and about it (or above ground, with the halls left to the workers)
    const gone = story?.above ? smooth(k * 3) : 0, golemX = CIRCLE.x;
    if (gone < 1) { L.globalAlpha = E.globalAlpha = 1 - gone; for (const p of pens) this.golem(p, golemX, 131, t, story, at, k); L.globalAlpha = E.globalAlpha = 1; }
    lights.push({ x: golemX, y: 118, r: 36, c: [130, 215, 255], a: (0.26 + 0.3 * k + (k < 0.5 ? 0.08 * Math.sin(t * 1.7) : 0)) * (1 - gone) });

    // flames
    LAMPS.forEach((l, i) => {
      if (lit[i] <= 0.02) return;
      const h = 2 + Math.round((2 + Math.sin(t * 11 + i * 4) + Math.sin(t * 17 + i)) * 0.6 * lit[i]);
      E.fillStyle = "#ff8a2a"; E.fillRect(l.x - 1, l.y - 7 - h, 3, h + 1);
      E.fillStyle = "#ffd878"; E.fillRect(l.x, l.y - 6 - h + (h > 3 ? 1 : 0), 1, h);
    });
    if (lit[4] > 0.5) for (let i = 0; i < 7 * gfx.particles; i++) { const u = (t * (0.5 + 0.3 * hash2(i, 1, 96)) + i / 7) % 1; E.globalAlpha = 1 - u; E.fillStyle = i % 2 ? "#ffb040" : "#ff6a1a"; E.fillRect(Math.round(FORGE.x - 6 + hash2(i, 2, 96) * 12 + Math.sin(u * 5 + i) * 2), Math.round(FORGE.y - 16 - u * 14), 1, 1); }
    E.globalAlpha = 1;
    L.restore(); E.restore();

    // the light map
    const M = this.lit.ctx;
    M.globalCompositeOperation = "source-over"; M.globalAlpha = 1;
    M.fillStyle = css(mix([44, 40, 62], [92, 84, 104], k)); M.fillRect(0, 0, W, H - GROUND);
    const add = (x: number, y: number, r: number, c: RGB, a: number) => this.shine(M, x, y - GROUND, r, c, a);
    LAMPS.forEach((l, i) => add(l.x, l.y - 6, 46, [255, 176, 100], 0.95 * lit[i] * wobble(i)));
    add(FORGE.x, FORGE.y - 14, 52, [255, 130, 60], lit[4] * wobble(20));
    add(CIRCLE.x, CIRCLE.y - 6, 50, [170, 120, 255], 0.95 * ring * pulse);
    add(224, 168, 24, [90, 240, 205], 0.5);
    // the sky down the stair, and through the crack over the circle
    const day: RGB = mix([110, 130, 210], [255, 232, 176], sun);
    add(300, 98, 40, day, (0.35 + 0.5 * sun) * (0.3 + 0.7 * k));
    for (let i = 0; i < 4; i++) add(CIRCLE.x + 8 - i * 3, 97 + i * 9, 15 + i * 2, day, 0.5 - 0.15 * k);
    for (const l of lights) add(l.x, l.y, l.r, l.c, l.a);
    L.globalCompositeOperation = "multiply"; L.drawImage(this.lit.c, 0, 0);
    L.globalCompositeOperation = "lighter"; L.drawImage(this.glow.c, 0, 0);
    // a breath of haze round each flame and the circle
    LAMPS.forEach((l, i) => this.shine(L, l.x, l.y - 8 - GROUND, 13, [255, 150, 60], 0.35 * lit[i] * wobble(i)));
    this.shine(L, FORGE.x, FORGE.y - 14 - GROUND, 18, [255, 110, 40], 0.35 * lit[4]);
    this.shine(L, CIRCLE.x, CIRCLE.y - 6 - GROUND, 34, [120, 70, 230], 0.3 * ring * pulse);
    L.globalCompositeOperation = "source-over";
    ctx.drawImage(this.low.c, 0, GROUND);
    // the turf's lip stays in front of the cut
    ctx.drawImage(this.land.c, 0, GROUND, W, 6, 0, GROUND, W, 6);
  }

  private sparks(E: Ctx, t: number, x: number, y: number, c: string) {
    if (gfx.particles <= 0) return;
    E.fillStyle = c;
    for (let i = 0; i < 6; i++) { const a = hash2(i, Math.floor(t * 8), 97) * 3.14, d = 2 + hash2(i, Math.floor(t * 14), 98) * 7; E.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y - Math.sin(a) * d), 1, 1); }
  }

  /** The golem, as whole as the save has it. Awake, it looks to where the pointer is. */
  private golem(p: Pen, x: number, y: number, t: number, story: MenuStory | null, at: { x: number; y: number }, k: number) {
    const up = smooth(k * 1.6 - 0.2), gutter = Math.sin(t * 1.3) > 0.72 && Math.sin(t * 31) > 0 ? 0.6 : 0.12;
    const facing: Facing = up < 1 || !Number.isFinite(at.x) || Math.abs(at.x - x) < 26 ? "down" : at.x < x ? "left" : "right";
    drawGolem(p, x, y, {
      facing, phase: 0, moving: false, hasArm: !!story?.arm && k > 0.5, dormant: 1 - up, eye: up > 0.1 ? 1 : gutter, core: Math.max(0.22 + 0.12 * Math.sin(t * 1.7), up), raise: 0, reach: 0, t, eyeFixed: !!story?.eye && k > 0.5,
    });
  }

  // ---------------------------------------------------------------- what is painted once
  private paint() {
    if (this.art) return this.art;
    const ground = makeCanvas(W, GROUND + 6), g = ground.ctx;
    const GRASS = ["#3f6a34", "#4d7c3a", "#5d8e42", "#345a30"];
    for (let x = 0; x < W; x++) {
      const lip = 3 + Math.floor(hash2(x >> 1, 2, 80) * 3);
      for (let y = -1; y < lip; y++) { if (y < 0 && hash2(x, 1, 80) < 0.55) continue; g.fillStyle = GRASS[Math.min(3, Math.floor(hash2(x, y, 81) * 3) + (y === lip - 1 ? 1 : 0))]; g.fillRect(x, GROUND + y, 1, 1); }
    }
    const halls = makeCanvas(W, H - GROUND), h = halls.ctx, dot = (x: number, y: number, c: string, w = 1, d = 1) => { h.fillStyle = c; h.fillRect(x, y - GROUND, w, d); };
    // the rock, darkening away from the halls (the menu is set over that part of it)
    for (let y = GROUND; y < H; y++) for (let x = 0; x < W; x++) {
      const soil = y < GROUND + 5 + hash2(x >> 2, 3, 82) * 3, n = hash2(x >> 1, y >> 1, 83), quiet = x < 106 ? 1 : 0;
      dot(x, y, soil ? (n > 0.6 ? "#6a4c34" : "#573d2c") : quiet ? (n > 0.9 ? "#2b2434" : "#251f2d") : n > 0.86 ? "#4a4252" : n < 0.1 ? "#2a2431" : "#383141");
    }
    for (let i = 0; i < 26; i++) { const x = 106 + Math.floor(hash2(i, 1, 84) * 210), y = 94 + Math.floor(hash2(i, 2, 84) * 84), w = 3 + Math.floor(hash2(i, 3, 84) * 4); dot(x, y, "#5a5064", w, 2); dot(x, y, "#6e6478", w - 1, 1); }
    for (let i = 0; i < 12; i++) { let x = Math.floor(hash2(i, 5, 84) * W); for (let y = GROUND + 4; y < GROUND + 7 + hash2(i, 6, 84) * 7; y++) { dot(x, y, "#7a5a3c"); if (hash2(x, y, 85) > 0.6) x += hash2(y, i, 86) > 0.5 ? 1 : -1; } }
    for (const r of HALLS) {
      const cave = r.id === "mine";
      dot(r.x0 - 2, r.y0 - 2, "#120e18", r.x1 - r.x0 + 4, r.y1 - r.y0 + 4);
      for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
        const floor = y >= r.y1 - FLOOR;
        if (floor) { const seam = y === r.y1 - FLOOR || (x + ((y - r.y1) >> 2) * 5) % 13 === 0; dot(x, y, y === r.y1 - FLOOR ? "#8c8494" : cave ? (hash2(x >> 1, y, 87) > 0.6 ? "#6a5a54" : "#5c4e4a") : seam ? "#5e5868" : hash2(x, y, 87) > 0.85 ? "#847c8e" : "#766e80"); continue; }
        if (cave) { const top = 3 + Math.floor(4 * hash2(x >> 2, 1, 88)) + (hash2(x >> 1, 2, 88) > 0.8 ? 2 : 0); const n = hash2(x >> 1, y >> 1, 89); dot(x, y, y - r.y0 < top ? "#2a2431" : n > 0.8 ? "#5e5058" : n < 0.15 ? "#40363f" : "#4c4149"); continue; }
        const row = Math.floor((y - r.y0) / 5), bx = (x + (row % 2) * 5) % 10, mortar = (y - r.y0) % 5 === 4 || bx === 9, n = hash2(Math.floor((x + (row % 2) * 5) / 10), row + r.x0, 99);
        dot(x, y, mortar ? "#373042" : (y - r.y0) % 5 === 0 ? "#665d72" : n > 0.75 ? "#5c5368" : n < 0.2 ? "#494155" : "#524a5e");
      }
      // corners keep their dark
      for (let i = 0; i < 4; i++) { h.globalAlpha = 0.22; dot(r.x0, r.y0 + i, "#0a0810", r.x1 - r.x0); dot(r.x0 + i, r.y0, "#0a0810", 1, r.y1 - r.y0 - FLOOR); dot(r.x1 - 1 - i, r.y0, "#0a0810", 1, r.y1 - r.y0 - FLOOR); h.globalAlpha = 1; }
    }
    // the ways between them: doorways along each row, a ladder down
    for (const [x, y1] of [[172, 132], [248, 132], [204, 176]] as const) {
      dot(x, y1 - 28, "#8c8494", 12, 22); dot(x + 1, y1 - 27, "#2c2634", 10, 20);
      dot(x, y1 - FLOOR, "#766e80", 12, FLOOR); dot(x, y1 - FLOOR, "#8c8494", 12);
    }
    dot(LADDER_X - 4, 126, "#120e18", 9, 15);
    for (const x of [LADDER_X - 4, LADDER_X + 3]) dot(x, 118, "#8a6238", 2, 52);
    for (let y = 121; y < 169; y += 4) dot(LADDER_X - 3, y, "#a87c48", 7);
    // the stair up to the day
    for (let i = 0; i < 9; i++) { const x = 276 + i * 4, y = 121 - i * 4; dot(x, y, "#a49cac", 36 - i * 4, 1); dot(x, y + 1, "#6c6476", 36 - i * 4, 3); }
    for (let y = GROUND; y < 96; y++) { dot(294, y, "#1c1824", 18); dot(292, y, "#8c8494", 2); dot(312, y, "#8c8494", 2); }
    for (let i = 0; i < 2; i++) { dot(304 + i * 4, 91 - i * 4 + 2, "#a49cac", 8 - i * 4); }
    // and the mouth of it, open in the turf
    g.clearRect(294, GROUND - 1, 18, 7);
    return (this.art = { ground: ground.c, halls: halls.c });
  }

  /** Add a round glow, in steps like the game's own light. */
  private shine(ctx: Ctx, x: number, y: number, r: number, c: RGB, a: number) {
    if (a <= 0.01) return;
    const key = `${r}|${Math.round(c[0] / 8)},${Math.round(c[1] / 8)},${Math.round(c[2] / 8)}`;
    let s = this.glows.get(key);
    if (!s) {
      const m = makeCanvas(r * 2, r * 2), img = m.ctx.createImageData(r * 2, r * 2);
      for (let j = 0; j < r * 2; j++) for (let i = 0; i < r * 2; i++) {
        const d = Math.hypot(i + 0.5 - r, j + 0.5 - r) / r, v = Math.pow(Math.max(0, 1 - d), 1.4), q = Math.floor(v * 12 + (((i + j) & 1) ? 0.5 : 0)) / 12, o = (j * r * 2 + i) * 4;
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = Math.min(255, q * 255);
      }
      m.ctx.putImageData(img, 0, 0);
      if (this.glows.size > 160) this.glows.clear();
      this.glows.set(key, (s = m.c));
    }
    const op = ctx.globalCompositeOperation, was = ctx.globalAlpha;
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = clamp(a, 0, 1);
    ctx.drawImage(s, Math.round(x - r), Math.round(y - r));
    ctx.globalCompositeOperation = op; ctx.globalAlpha = was;
  }
}

const stamp = (ctx: Ctx, s: Sprite | null, x: number, y: number) => { if (s) ctx.drawImage(s.a, x - s.ax, y - s.ay); };
