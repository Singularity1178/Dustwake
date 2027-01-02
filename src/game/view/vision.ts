// Golem vision (Z): what the golem reads off the things it can see, drawn over the world through its eye.
// Presentation only. The sim owns the mode, what things are marked with and the analysis (sim/analysis.ts:
// visionTargets); this file reads them and draws.
//
// - Switched on, a front runs out from the golem through everything it has a line of sight to (view/sightShape.ts). The
//   ground it can see is clear and lightly read over, and what it cannot is dimmed. Each thing pings in as the front
//   reaches it. The world is still all there to be looked at: this is an analysis laid over it, not a filter.
// - A thing is outlined, by its sprite's own pixels, in the colours of what can be done with it, and carries a badge for
//   each: a window (it opens a screen), a diamond or a tick (a plan to read, or one read), a speech bubble (it gets a
//   remark), a star (it matters). One that is several things at once has all of their colours and all of their badges.
// - Somebody stands in a ring, with a badge of their own, by how they stand towards the golem: an unbroken ring and a
//   heart, a dotted one and a circle, a spiked one and crossed blades. A creature has an outline and no more.
// - Switched off, it all collapses to a line and back into the eye: about a sixth of a second. Nothing ever waits on it.
//
// Outlines are cached per (sprite composite, look); NPCs, whose art is procedural and animated, are traced again each
// frame (there are few).
import { corpseSprite } from "../corpseArt";
import { propLook } from "../content/digging";
import { manaLook } from "./manaLook";
import { VISION_MARKS, SCAN_DURATION, type VisionMark } from "../content/vision";
import { TASK_KINDS } from "../content/tasks";
import { TS } from "../content/tiles";
import { propDef } from "../content/props";
import { markOf, visionTargets, type AnalysisState, type VisionTarget } from "../sim/analysis";
import { areaOf, type Actor, type World } from "../world/world";
import type { Area } from "../world/area";
import { lightReaches, type Light } from "../light";
import { propArt } from "../art/damage";
import { itemIcon, looseIcon } from "../art/items";
import { crackedSprite, doorSprite } from "../art/tiles";
import { T } from "../content/tiles";
import { ITEMS } from "../content/items";
import { drawActor } from "./actors";
import type { NpcFrame } from "../npcAnim";
import { labelS, labelW } from "../ui/text";
import { makeCanvas, hex, clamp, Pen } from "../util";
import { drawGolem, type GolemPose } from "../golem";
import { restSpot } from "./toss";
import { mountFront } from "../content/facing";
import { SightShape, UNSEEN_CSS } from "./sightShape";

// ---------------------------------------------------------------- tuning
/** Seconds for the switch-on sweep to reach the edge of sight. */
const SWEEP = 0.3;
/** Fade in / out of the whole overlay, seconds. Off is the faster of the two: getting out of the way matters most. */
const FADE_IN = 0.12, FADE_OUT = 0.16;
/** Quiet ambient re-scan ping while the mode is held. */
const PULSE_EVERY = 3.6, PULSE_DUR = 1.0;
/** How much colour drains from the world. Little: what is being read has to be seen. (The dimming is sightShape.ts.) */
const DESAT = 0.2;
/** The scanner itself (sweep, sight ring, beam): the golem's eye colour pushed toward white. */
const SCANNER = "#bff4ff";
const PAD = 2;

type RGB = readonly [number, number, number];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const WHITE: RGB = [255, 255, 255];
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const easeOut = (x: number) => 1 - (1 - x) * (1 - x) * (1 - x);
const smooth = (x: number) => x * x * (3 - 2 * x);

interface Palette { c: RGB; light: RGB; deep: RGB }
const palettes = new Map<string, Palette>();
/** The colours of a mark as the settings have it now. */
function paletteOf(m: VisionMark): Palette {
  const col = VISION_MARKS[m].color;
  let p = palettes.get(col);
  if (!p) { const c = hex(col) as RGB; palettes.set(col, p = { c, light: mix(c, WHITE, 0.55), deep: mul(c, 0.5) }); }
  return p;
}
/** Frames of the dashes that run round a thing with a plan still to read, and how many a second. */
const FRAMES = 4, FPS = 7;

/** How a target is outlined: in the colours of its marks, a stretch of each in turn. */
interface Look { marks: readonly VisionMark[]; pending: boolean; body: "thing" | "somebody" | "creature" }
function lookOf(t: VisionTarget): Look {
  if (t.regard) return { marks: [markOf(t)], pending: false, body: t.creature ? "creature" : "somebody" };
  // (that it can be picked up as well goes without saying, next to anything it is good for)
  const marks = t.traits.length > 1 ? t.traits.filter((m) => m !== "use") : t.traits;
  return { marks, pending: t.analysis === "pending", body: "thing" };
}

// ---------------------------------------------------------------- badges
/** What is over a target: a shape for each mark, so none of them has to be told by its colour. */
const GLYPHS: Record<"relic" | "menu" | "pending" | "done" | "lore" | "friendly" | "neutral" | "hostile", string[]> = {
  relic: ["...#...", "...#...", "..###..", "#######", "..###..", "...#...", "...#..."],
  menu: ["#######", "#######", "#.....#", "#.###.#", "#.....#", "#.##..#", "#######"],
  pending: ["...#...", "..#.#..", ".#...#.", "#..o..#", ".#...#.", "..#.#..", "...#..."],
  done: [".......", "......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."],
  lore: [".#####.", "#.....#", "#.###.#", "#.....#", ".#####.", "..##...", ".#....."],
  friendly: [".......", ".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."],
  neutral: ["..###..", ".#...#.", "#.....#", "#.....#", "#.....#", ".#...#.", "..###.."],
  hostile: ["#.....#", "##...##", ".##.##.", "..###..", ".##.##.", "##...##", "#.....#"],
};
type Glyph = keyof typeof GLYPHS;
const BADGE = 9;
/** The badges of a target, in order, each with the mark it has its colour from. */
function badgesOf(t: VisionTarget): { glyph: Glyph; mark: VisionMark }[] {
  const out: { glyph: Glyph; mark: VisionMark }[] = [];
  if (t.regard && !t.creature) out.push({ glyph: t.regard, mark: t.regard });
  for (const m of t.traits) {
    if (m === "plan") out.push({ glyph: t.analysis === "done" ? "done" : "pending", mark: m });
    else if (m !== "use") out.push({ glyph: m, mark: m });
  }
  return out;
}
/** A glyph's pixels, as one path. `core`: the middle of it instead, which beats while there is a plan to read. */
function glyphPath(ctx: CanvasRenderingContext2D, g: Glyph, x: number, y: number, core = false) {
  const rows = GLYPHS[g], want = core ? "o" : "#";
  for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) if (rows[j][i] === want) ctx.rect(x + i, y + j, 1, 1);
}

// ---------------------------------------------------------------- stamps: a target's art
type Canvas = HTMLCanvasElement;
/** One piece of a target's art at a world position (top-left). */
export interface Stamp { src: Canvas; x: number; y: number }
interface StampSet { list: Stamp[]; dynamic: boolean; sway?: { o: number; cut: number } }

/** What the host knows that the art lookup needs. */
export interface VisionArt {
  t: number;
  npcLook: (a: Actor) => NpcFrame;
  /** Rune circles have no sprite: their carved lines (CircleArt.glow/glowGap, CR px from the centre). */
  circle: { lines: Canvas[]; r: number };
  /** The player golem as last drawn (world px of its feet), outlined so it stays findable under highlights. */
  self?: () => { pose: GolemPose; x: number; y: number } | null;
}

interface ActorBox { w: number; h: number; fx: number; fy: number; scratch?: { sc: ReturnType<typeof makeCanvas>; ec: ReturnType<typeof makeCanvas> } }
/** What is traced of a body: the canvas it is drawn on, and where on that its feet are. A horse, and whoever is up on one, needs a bigger one. */
const ACTOR_BOX: ActorBox = { w: 56, h: 64, fx: 28, fy: 58 }, TALL_BOX: ActorBox = { w: 68, h: 84, fx: 34, fy: 76 };

function stampsFor(t: VisionTarget, w: World, area: Area, art: VisionArt): StampSet | null {
  if (t.source === "prop") {
    const p = area.prop(t.id);
    if (!p) return null;
    const def = propDef(p.kind);
    if (def.rune) return { list: art.circle.lines.map((src) => ({ src, x: p.x - art.circle.r, y: p.y - art.circle.r })), dynamic: false };
    const alt = def.alt === "lit" ? !!p.lit : def.alt === "taken" ? p.taken : p.open;
    const s = propArt(p, manaLook(area, p, 0) ?? propLook(p), alt);
    if (!s) return null;
    const list: Stamp[] = [{ src: s.a, x: Math.round(p.x - s.ax), y: Math.round(p.y - s.ay) }];
    if (p.item && !p.container && !p.taken && ITEMS[p.item].showOnProp !== false) {
      const ic = itemIcon(p.item);
      list.push({ src: ic.a, x: Math.round(p.x + (def.itemDx ?? 0) - ic.ax), y: Math.round(p.y - (p.itemZ ?? 8) - ic.ay) });
    }
    let sway: StampSet["sway"];
    if (def.sway && !alt) {
      // the same wind the renderer applies (game.ts: drawSwaying), so the hologram stays on the leaves
      const wv = Math.sin(art.t * 1.6 + p.x * 0.031 + p.y * 0.017) + 0.4 * Math.sin(art.t * 3.7 + p.x * 0.11);
      sway = { o: Math.round(wv * 0.75), cut: Math.floor(s.h * 0.55) };
    }
    return { list, dynamic: false, sway };
  }
  if (t.source === "loose") {
    const l = area.looseItem(t.id);
    if (!l) return null;
    const ic = looseIcon(l.item), at = restSpot(l);
    return { list: [{ src: ic.a, x: Math.round(at.x - ic.ax), y: Math.round(at.y + 2 - ic.ay) }], dynamic: false };
  }
  if (t.source === "tile") {
    const tx = Math.floor(t.x / TS), ty = Math.floor((t.y - 1) / TS), k = area.tile(tx, ty);
    const s = k === T.LOCKED ? doorSprite() : k === T.CRACKED ? crackedSprite(tx, ty) : null;
    return s ? { list: [{ src: s.a, x: Math.round(t.x - s.ax), y: Math.round(t.y - s.ay) }], dynamic: false } : null;
  }
  if (t.source === "corpse") {
    const c = w.corpses.find((x) => x.id === t.id);
    if (!c) return null;
    const s = corpseSprite(c);
    return { list: [{ src: s.a, x: c.x - s.ax, y: c.y - s.ay }], dynamic: false };
  }
  const a = w.actors.find((x) => x.id === t.id);
  // (no hologram of a body part way through a rune: there is no whole outline to trace)
  if (!a || a.task?.kind === "materialise" || a.task?.effect?.op === "travel") return null;
  // Procedural and animated: trace this frame's drawing.
  const box = a.beast || a.riding ? TALL_BOX : ACTOR_BOX, { sc, ec } = (box.scratch ??= { sc: makeCanvas(box.w, box.h), ec: makeCanvas(box.w, box.h) });
  sc.ctx.clearRect(0, 0, box.w, box.h);
  drawActor(sc.ctx, ec.ctx, w, a, Math.round(a.x) - box.fx, Math.round(a.y) - box.fy, art.t, art.npcLook(a));
  return { list: [{ src: sc.c, x: Math.round(a.x) - box.fx, y: Math.round(a.y) - box.fy }], dynamic: true };
}

// ---------------------------------------------------------------- holograms
interface Holo {
  /** Offset of the hologram's top-left from the first stamp's position. */
  ox: number; oy: number; w: number; h: number; frames: number;
  glow: Canvas; line: Canvas; solid: Canvas;
  /** Silhouette bounds inside the hologram. */
  left: number; top: number; right: number; bottom: number;
  /** Row (hologram px) where the swaying part of a sprite ends. */
  swayCut: number;
}

const canvasIds = new WeakMap<object, number>();
let nextCanvasId = 1;
const idOf = (c: object) => { let n = canvasIds.get(c); if (!n) { n = nextCanvasId++; canvasIds.set(c, n); } return n; };
const holoCache = new Map<string, Holo>();
// Builds are synchronous. Only the finished canvases escape, so traces can share scratch storage.
let traceMask = new Uint8Array(0), traceLum = new Float32Array(0);
let actorImages: { glow: ImageData; line: ImageData; solid: ImageData } | undefined;
let traceCanvas: ReturnType<typeof makeCanvas> | null = null;

function holoKey(set: StampSet, look: Look) {
  const s0 = set.list[0];
  let k = `${look.body}|${look.pending}`;
  for (const m of look.marks) k += `|${m}${VISION_MARKS[m].color}`;
  for (const s of set.list) k += `|${idOf(s.src)}@${s.x - s0.x},${s.y - s0.y}`;
  return k;
}

/** Reusable canvas pair for one dynamic (re-traced each frame) hologram. */
interface DynSlot { glow: ReturnType<typeof makeCanvas>; line: ReturnType<typeof makeCanvas>; solid: ReturnType<typeof makeCanvas> }

function buildHolo(set: StampSet, look: Look, reuse?: DynSlot): Holo | null {
  const s0 = set.list[0];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of set.list) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x + s.src.width); y1 = Math.max(y1, s.y + s.src.height); }
  const w = x1 - x0 + PAD * 2, h = y1 - y0 + PAD * 2;
  if (w <= PAD * 2 || h <= PAD * 2 || w > 400 || h > 400) return null;
  if (!traceCanvas || traceCanvas.c.width < w || traceCanvas.c.height < h) traceCanvas = makeCanvas(Math.max(w, traceCanvas?.c.width ?? 0), Math.max(h, traceCanvas?.c.height ?? 0));
  const tc = traceCanvas.ctx;
  tc.clearRect(0, 0, w, h);
  for (const s of set.list) tc.drawImage(s.src, s.x - x0 + PAD, s.y - y0 + PAD);
  const src = tc.getImageData(0, 0, w, h).data;
  const n = w * h;
  if (traceMask.length < n) { traceMask = new Uint8Array(n); traceLum = new Float32Array(n); }
  const mask = traceMask.fill(0, 0, n), lum = traceLum;
  let lo = 1, hi = 0, left = w, top = h, right = -1, bottom = -1;
  for (let i = 0; i < n; i++) {
    if (src[i * 4 + 3] < 150) continue; // drop soft shadows
    mask[i] = 1;
    const l = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.55 + src[i * 4 + 2] * 0.15) / 255;
    lum[i] = l; if (l < lo) lo = l; if (l > hi) hi = l;
    const x = i % w, y = (i / w) | 0;
    if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
  }
  if (right < 0) return null;
  const span = Math.max(0.08, hi - lo);
  for (let i = 0; i < n; i++) if (mask[i]) lum[i] = (lum[i] - lo) / span;

  const { marks, body } = look, pals = marks.map(paletteOf), P = pals[0], frames = look.pending ? FRAMES : 1;
  // several marks: each has a stretch of the outline on either side of the thing, turn about
  const mx = (left + right) / 2, my = (top + bottom) / 2, squat = (bottom - top + 1) / (right - left + 1), parts = marks.length * 2;
  const partOf = (x: number, y: number) => (marks.length < 2 ? 0 : Math.floor(((Math.atan2(y - my, (x - mx) * squat) / (Math.PI * 2) + 1.125) % 1) * parts) % marks.length);
  const mk = (cw: number, slot?: ReturnType<typeof makeCanvas>) => {
    if (slot && slot.c.width === cw && slot.c.height === h) { slot.ctx.clearRect(0, 0, cw, h); return slot; }
    if (slot) { slot.c.width = cw; slot.c.height = h; slot.ctx.imageSmoothingEnabled = false; return slot; }
    return makeCanvas(cw, h);
  };
  const glowC = mk(w * frames, reuse?.glow), lineC = mk(w * frames, reuse?.line), solidC = mk(w, reuse?.solid);
  let images = reuse ? actorImages : undefined;
  if (!images || images.glow.width !== w * frames || images.solid.width !== w || images.solid.height !== h) {
    images = { glow: glowC.ctx.createImageData(w * frames, h), line: lineC.ctx.createImageData(w * frames, h), solid: solidC.ctx.createImageData(w, h) };
    if (reuse) actorImages = images;
  } else {
    images.glow.data.fill(0); images.line.data.fill(0); images.solid.data.fill(0);
  }
  const { glow: gImg, line: lImg, solid: sImg } = images;
  const G = gImg.data, L = lImg.data, S = sImg.data, rw = w * frames;
  const put = (D: Uint8ClampedArray, x: number, y: number, c: RGB, a = 1) => {
    const o = (y * rw + x) * 4; D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255 * a;
  };
  // PAD leaves a transparent border even around the one-pixel halo.
  for (let y = top - 1; y <= bottom + 1; y++) for (let x = left - 1; x <= right + 1; x++) {
    const i = y * w + x, inside = mask[i] === 1;
    const neighbors = mask[i - 1] + mask[i + 1] + mask[i - w] + mask[i + w];
    const halo = !inside && neighbors > 0;
    const edge = inside && neighbors !== 4;
    const detail = inside && !edge && (Math.abs(lum[i] - lum[i + 1]) > 0.22 || Math.abs(lum[i] - lum[i + w]) > 0.22);
    if (inside) { const o = (y * w + x) * 4; S[o] = P.light[0]; S[o + 1] = P.light[1]; S[o + 2] = P.light[2]; S[o + 3] = 255; }
    if (!inside && !halo) continue;
    if (halo) {
      const k = partOf(x, y), m = marks[k], Q = pals[k];
      for (let f = 0; f < frames; f++) {
        // a plan to read: dashes run along it. One that has been read: still, and sunk back
        if (m === "plan") { if (!look.pending) put(L, f * w + x, y, mix(Q.deep, Q.c, 0.35), 0.8); else if (((x + y + f) & 3) < 2) put(L, f * w + x, y, Q.c); else put(L, f * w + x, y, Q.deep, 0.75); }
        else put(L, f * w + x, y, Q.c, m === "use" ? 0.5 : body === "creature" ? 0.75 : 0.95);
      }
      continue;
    }
    // inside it the thing itself is what there is to see: no more than a breath of colour, and its own edges picked out
    const t = lum[i];
    let c: RGB;
    if (edge) c = marks[0] === "relic" ? mul(P.c, 0.42) : mul(P.c, marks[0] === "use" ? 0.1 : 0.2);
    else if (detail) c = mul(P.c, marks[0] === "use" || body !== "thing" ? 0.12 : 0.26);
    else if (marks[0] === "relic") c = mul(P.c, y % 3 === 0 ? 0.16 + 0.2 * t : 0.06 + 0.1 * t);
    else if (body === "somebody") c = mul(P.c, y % 2 === 0 ? 0.04 + 0.1 * t : 0.01);
    else if (look.pending && x % 3 === 1 && y % 3 === 1) c = mul(pals[marks.indexOf("plan")].c, 0.42);
    else c = mul(P.c, 0.02 + 0.04 * t);
    for (let f = 0; f < frames; f++) put(G, f * w + x, y, c);
  }
  glowC.ctx.putImageData(gImg, 0, 0); lineC.ctx.putImageData(lImg, 0, 0); solidC.ctx.putImageData(sImg, 0, 0);
  const swayCut = set.sway ? s0.y - y0 + PAD + set.sway.cut : 0;
  return { ox: x0 - PAD - s0.x, oy: y0 - PAD - s0.y, w, h, frames, glow: glowC.c, line: lineC.c, solid: solidC.c, left, top, right, bottom, swayCut };
}

function holoFor(set: StampSet, look: Look, slot: () => DynSlot): Holo | null {
  if (set.dynamic) return buildHolo(set, look, slot());
  const key = holoKey(set, look);
  let h = holoCache.get(key);
  if (h === undefined) {
    if (holoCache.size >= 600) holoCache.delete(holoCache.keys().next().value!);
    h = buildHolo(set, look) ?? undefined;
    if (h) holoCache.set(key, h);
  }
  return h ?? null;
}

// ---------------------------------------------------------------- the view
interface Track {
  /** 0..1 visibility (in sight and swept). */
  seen: number;
  /** Seconds since it pinged in; since its analysis completed. */
  ping: number; lock: number;
  pinged: boolean;
  state?: AnalysisState;
  target: VisionTarget;
  holo: Holo | null; hx: number; hy: number;
  sway?: StampSet["sway"];
  dyn?: DynSlot;
  visited: boolean;
}

export type VisionCue =
  | { t: "on" } | { t: "off" }
  | { t: "ping"; mark: VisionMark; pending: boolean; n: number }
  | { t: "lock"; target: VisionTarget; x: number; y: number; w: number; h: number };

export class VisionView {
  /** Presence 0..1 of the whole overlay. */
  k = 0;
  on = false;
  /** Seconds since the last switch-on (drives the sweep and the ambient pulse). */
  sinceOn = 99;
  sinceOff = 99;
  ringR = 0;
  R = 108;
  /** Light centre (world px), refreshed each update. */
  cx = 0; cy = 0;
  /** The ground it can see from there. */
  readonly sight = new SightShape();
  tracks = new Map<string, Track>();
  focusId: string | null = null;
  focusT = 0;
  counts = { pending: 0, done: 0 };
  private pings = 0;
  private art: VisionArt | null = null;
  private selfTrace: { image: ImageData; src: ReturnType<typeof makeCanvas>; out: ReturnType<typeof makeCanvas> } | null = null;

  /** Snap to a mode without transitions or cues (a freshly loaded world). */
  reset(on: boolean) {
    this.on = on; this.k = on ? 1 : 0; this.sinceOn = 99; this.sinceOff = 99; // already settled: no sweep, no cues
    this.tracks.clear(); this.focusId = null;
  }

  /** Advance animation and (re)build holograms as targets come into sight. Returns presentation cues (sound, particles) for the host. */
  update(dt: number, w: World, pl: Actor, light: Light, focusId: string | null, art: VisionArt): VisionCue[] {
    const cues: VisionCue[] = [];
    this.art = art;
    const on = pl.mode === "scan";
    if (on !== this.on) {
      this.on = on;
      if (on) { this.sinceOn = 0; this.pings = 0; for (const tr of this.tracks.values()) tr.pinged = false; cues.push({ t: "on" }); }
      else { this.sinceOff = 0; cues.push({ t: "off" }); }
    }
    this.sinceOn += dt; this.sinceOff += dt;
    this.k = clamp(this.k + (on ? dt / FADE_IN : -dt / FADE_OUT), 0, 1);
    this.R = light.rad; this.cx = pl.x; this.cy = pl.y - 6;
    this.ringR = on ? this.R * easeOut(Math.min(1, this.sinceOn / SWEEP)) : this.R * smooth(this.k);
    if (focusId !== this.focusId) { this.focusId = focusId; this.focusT = 0; } else this.focusT += dt;
    this.counts.pending = 0; this.counts.done = 0;
    if (this.k <= 0 && !on) { this.tracks.clear(); return cues; }
    // The readout counts kinds of thing, not copies: five wall torches in sight are one kind.
    const pendingKinds = new Set<string>(), doneKinds = new Set<string>();

    const area = areaOf(w, pl);
    this.sight.trace(area, this.cx, this.cy, this.R);
    for (const tr of this.tracks.values()) tr.visited = false;
    const sweeping = this.sinceOn < SWEEP + 0.05;
    // Range is measured at (target.x, target.y - 4), not the feet.
    for (const t of visionTargets(w, area, { x: this.cx, y: this.cy + 4, radius: this.R, tracked: this.tracks })) {
      const dx = t.x - this.cx, dy = t.y - 4 - this.cy, d = Math.hypot(dx, dy);
      const tp = t.source === "prop" ? area.prop(t.id) : undefined, wall = !!tp && !!propDef(tp.kind).wallMounted;
      // (what hangs on another side of a wall than the south is lit where the floor before it is)
      const at = wall && tp.dir ? mountFront(tp) : t, inSight = d <= this.R && inLineOfSight(light, area, at.x, at.y, wall && !tp.dir);
      let tr = this.tracks.get(t.id);
      if (!tr && !inSight) continue;
      if (!tr) { tr = { seen: 0, ping: 99, lock: 99, pinged: false, state: t.analysis, target: t, holo: null, hx: 0, hy: 0, visited: true }; this.tracks.set(t.id, tr); }
      tr.visited = true; tr.target = t;
      tr.ping += dt; tr.lock += dt;
      if (on && inSight && d <= this.ringR) {
        if (!tr.pinged) {
          tr.pinged = true; tr.ping = 0;
          if (sweeping) cues.push({ t: "ping", mark: markOf(t), pending: t.analysis === "pending", n: this.pings++ });
        }
        tr.seen = Math.min(1, tr.seen + dt * 10);
      } else tr.seen = Math.max(0, tr.seen - dt * (on ? 5 : 0));
      if (tr.state === "pending" && t.analysis === "done") tr.lock = 0;
      const locked = tr.state === "pending" && t.analysis === "done";
      tr.state = t.analysis;
      // art and hologram (cached unless dynamic)
      if (tr.seen > 0 || tr.lock < 1) {
        const set = stampsFor(t, w, area, art);
        if (set) {
          const trk = tr;
          tr.holo = holoFor(set, lookOf(t), () => (trk.dyn ??= { glow: makeCanvas(1, 1), line: makeCanvas(1, 1), solid: makeCanvas(1, 1) }));
          tr.hx = set.list[0].x + (tr.holo?.ox ?? 0); tr.hy = set.list[0].y + (tr.holo?.oy ?? 0); tr.sway = set.sway;
        } else tr.holo = null;
      }
      if (locked) {
        const h = tr.holo;
        cues.push({ t: "lock", target: t, x: h ? tr.hx + h.left : t.x - 6, y: h ? tr.hy + h.top : t.y - t.height, w: h ? h.right - h.left + 1 : 12, h: h ? h.bottom - h.top + 1 : t.height });
      }
      if (tr.seen > 0.5) { if (t.analysis === "pending") pendingKinds.add(t.kind); else if (t.analysis === "done") doneKinds.add(t.kind); }
    }
    this.counts.pending = pendingKinds.size; this.counts.done = doneKinds.size;
    for (const [id, tr] of this.tracks) if (!tr.visited || (tr.seen <= 0 && tr.lock > 1 && !on)) this.tracks.delete(id);
    return cues;
  }

  /** Draw over the lit world (view-sized world canvas, world px). */
  draw(ctx: CanvasRenderingContext2D, pl: Actor, camX: number, camY: number, W: number, H: number, t: number, eye: { x: number; y: number; w: number; show: boolean } | null) {
    if (this.k <= 0.001) return;
    const e = smooth(this.k);
    const { sight } = this, cx = Math.round(sight.x - camX), cy = Math.round(sight.y - camY);
    ctx.save();
    // 1. the world loses a little of its colour, and what is out of sight is dimmed
    ctx.globalCompositeOperation = "saturation";
    ctx.globalAlpha = DESAT * e; ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = e;
    ctx.fillStyle = UNSEEN_CSS;
    if (this.ringR < 3) ctx.fillRect(0, 0, W, H);
    else {
      const m = sight.picture(this.ringR), s = m.width, x0 = cx - sight.R, y0 = cy - sight.R, y1 = Math.max(0, y0), yh = Math.min(H, y0 + s) - y1;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(m, x0, y0);
      if (y0 > 0) ctx.fillRect(0, 0, W, y0);
      if (y0 + s < H) ctx.fillRect(0, y0 + s, W, H - y0 - s);
      if (x0 > 0) ctx.fillRect(0, y1, x0, yh);
      if (x0 + s < W) ctx.fillRect(x0 + s, y1, W - x0 - s, yh);
    }
    // 2. the scanner: the front running out through what is in sight, then a quiet broken line where the sight gives out
    ctx.fillStyle = SCANNER;
    const sweepK = this.sinceOn / SWEEP;
    const line = (r: number, a: number, step = 1, dash = 0, gap = 0, phase = 0, rim = false) => { if (a <= 0) return; ctx.globalAlpha = a; ctx.beginPath(); sight.arc(ctx, cx, cy, r, step, dash, gap, phase, rim); ctx.fill(); };
    if (this.on && sweepK < 1.25) {
      const fade = 1 - clamp((sweepK - 0.75) / 0.5, 0, 1);
      line(this.ringR, 0.9 * fade); line(this.ringR - 2, 0.35 * fade, 2); line(this.ringR - 5, 0.15 * fade, 3);
    }
    if (!this.on) line(this.ringR, 0.6 * e); // collapsing back into the eye
    else {
      line(sight.R - 1, 0.26 * clamp((sweepK - 0.8) / 0.6, 0, 1) * e, 1, 3, 6, t * 6, true);
      // a soft re-scan now and then, so the mode reads as live
      const since = this.sinceOn - SWEEP - 0.6, pk = since > 0 ? (since % PULSE_EVERY) / PULSE_DUR : 1;
      if (pk < 1) line(sight.R * easeOut(pk), 0.2 * (1 - pk) * e, 2);
    }
    // 3. outlines, and the rings people stand in
    const pulseR = this.on && this.sinceOn > SWEEP + 0.6 ? (((this.sinceOn - SWEEP - 0.6) % PULSE_EVERY) / PULSE_DUR) : 2;
    const list = [...this.tracks.values()].filter((tr) => tr.holo && (tr.seen > 0 || tr.lock < 0.6)).sort((a, b) => a.target.y - b.target.y);
    const squash = this.on ? 1 : smooth(this.k);
    for (const tr of list) if (tr.target.regard && !tr.target.creature) this.drawRing(ctx, tr, camX, camY, t, e * squash);
    for (const tr of list) this.drawHolo(ctx, tr, camX, camY, t, e, squash, pulseR);
    const self = this.art?.self?.();
    if (self) this.drawSelf(ctx, self, camX, camY, e);
    // 4. scan in progress: a beam reads the target top to bottom, data streams back to the eye
    const task = pl.task;
    if (task?.kind === "scan" && task.target?.propId) {
      const tr = this.tracks.get(task.target.propId);
      if (tr?.holo && eye) this.drawScanning(ctx, tr, camX, camY, t, e, Math.min(1, task.t / TASK_KINDS.scan.fire(task.dur || SCAN_DURATION)), eye);
    }
    // 5. badges, and the lock-on reticle round what E would act on
    for (const tr of list) this.drawBadges(ctx, tr, camX, camY, t, e * squash);
    const ft = this.focusId ? this.tracks.get(this.focusId) : undefined;
    if (ft?.holo && ft.seen > 0) this.drawFocus(ctx, ft, camX, camY, t, e * ft.seen * squash);
    // 6. the eye: a bright glint on switching on, then it burns scanner-bright while the mode holds
    if (eye) {
      const ex = Math.round(eye.x - camX), ey = Math.round(eye.y - camY);
      ctx.globalCompositeOperation = "lighter";
      const g = this.on ? clamp(1 - this.sinceOn / 0.22, 0, 1) : 0;
      if (g > 0) {
        ctx.globalAlpha = g; ctx.fillStyle = SCANNER;
        const len = 1 + Math.round(4 * g);
        ctx.fillRect(ex - len, ey, len * 2 + 2, 1); ctx.fillRect(ex, ey - len, 2, len * 2 + 1);
      }
      if (eye.show) { ctx.globalAlpha = 0.85 * e; ctx.fillStyle = "#7fe8ff"; ctx.fillRect(ex - (eye.w / 2 - 1), ey, eye.w, 1); }
    }
    ctx.restore();
  }

  private drawHolo(ctx: CanvasRenderingContext2D, tr: Track, camX: number, camY: number, t: number, e: number, squash: number, pulseR: number) {
    const h = tr.holo!, pending = tr.state === "pending", somebody = !!tr.target.regard && !tr.target.creature;
    const x = Math.round(tr.hx - camX), y = Math.round(tr.hy - camY);
    if (x > ctx.canvas.width + 4 || y > ctx.canvas.height + 4 || x + h.w < -4 || y + h.h < -4) return;
    const focus = tr.target.id === this.focusId ? 1 : 0;
    // scanner falloff: full strength near the golem, gentler toward the edge of sight
    const dr = Math.hypot(tr.target.x - this.cx, tr.target.y - 4 - this.cy) / this.R;
    const fall = focus ? 1 : 1 - 0.45 * Math.pow(clamp((dr - 0.45) / 0.55, 0, 1), 1.5);
    // x-ray courtesy: something standing in front of the golem fades so the golem stays readable
    const px = this.cx, py = this.cy + 6;
    const front = tr.target.y > py && tr.hx + h.left <= px + 6 && tr.hx + h.right >= px - 6 && tr.hy + h.top <= py && tr.hy + h.bottom >= py - 24;
    const a = tr.seen * e * fall * (front ? 0.35 : 1), seed = hashId(tr.target.id);
    const frame = h.frames > 1 ? Math.floor(t * FPS + seed * 7) % h.frames : 0;
    // the ambient pulse brightens what it passes over
    const d = Math.hypot(tr.target.x - this.cx, tr.target.y - this.cy) / this.R;
    const pulse = pulseR <= 1 ? Math.max(0, 1 - Math.abs(d - pulseR) * 8) : 0;
    const breathe = pending ? 0.85 + 0.15 * Math.sin(t * 4 + seed * 6) : 1;
    const glowA = clamp(0.8 * breathe + focus * 0.3 + pulse * 0.35, 0, 1) * a, lineA = clamp(0.9 + focus * 0.1, 0, 1) * a;
    const dh = squash < 1 ? Math.max(1, Math.round(h.h * squash)) : h.h, dy = y + ((h.h - dh) >> 1);
    const sway = squash >= 1 && tr.sway?.o ? tr.sway.o : 0;
    const blit = (src: Canvas, sx: number) => {
      if (sway) {
        const cut = clamp(h.swayCut, 0, h.h);
        ctx.drawImage(src, sx, 0, h.w, cut, x + sway, y, h.w, cut);
        ctx.drawImage(src, sx, cut, h.w, h.h - cut, x, y + cut, h.w, h.h - cut);
      } else ctx.drawImage(src, sx, 0, h.w, h.h, x, dy, h.w, dh);
    };
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = glowA; blit(h.glow, frame * h.w);
    // somebody is read from the top down, over and over: a thin line runs down through them
    if (somebody && squash >= 1) {
      const k = ((t + seed * 2.4) % 2.4) / 1.4;
      if (k < 1) { const ry = h.top + Math.floor(k * (h.bottom - h.top + 1)); ctx.globalAlpha = 0.28 * a; ctx.drawImage(h.solid, 0, ry, h.w, 1, x, y + ry, h.w, 1); }
    }
    if (tr.ping < 0.3) { const p = 1 - tr.ping / 0.3; ctx.globalAlpha = p * p * 0.6 * e; blit(h.solid, 0); }
    if (tr.lock < 0.5) { const p = 1 - tr.lock / 0.5; ctx.globalAlpha = p * p * e; blit(h.solid, 0); }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = lineA; blit(h.line, frame * h.w);
    if (tr.lock < 0.5) {
      // the outline echoes outward as the reading locks in
      const p = tr.lock / 0.5, o = 1 + Math.floor(p * 5);
      ctx.globalAlpha = (1 - p) * 0.7 * e;
      for (const [ox, oy] of [[o, 0], [-o, 0], [0, o], [0, -o]]) ctx.drawImage(h.line, 0, 0, h.w, h.h, x + ox, y + oy, h.w, h.h);
    }
  }

  /** A thin scanner-coloured outline round the golem itself, re-traced from this frame's pose. */
  private drawSelf(ctx: CanvasRenderingContext2D, self: { pose: GolemPose; x: number; y: number }, camX: number, camY: number, e: number) {
    const S = 48, FX = 24, FY = 42;
    if (!this.selfTrace) {
      const out = makeCanvas(S, S);
      this.selfTrace = { src: makeCanvas(S, S), out, image: out.ctx.createImageData(S, S) };
    }
    const { src, out, image: img } = this.selfTrace;
    src.ctx.clearRect(0, 0, S, S);
    drawGolem(new Pen(src.ctx, false), FX, FY, self.pose);
    const d = src.ctx.getImageData(0, 0, S, S).data, o = img.data.fill(0), c = hex(SCANNER);
    const ins = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S && d[(y * S + x) * 4 + 3] >= 150;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (ins(x, y) || !(ins(x - 1, y) || ins(x + 1, y) || ins(x, y - 1) || ins(x, y + 1))) continue;
      const i = (y * S + x) * 4; o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; o[i + 3] = 255;
    }
    out.ctx.putImageData(img, 0, 0);
    ctx.globalAlpha = 0.35 * e;
    ctx.drawImage(out.c, Math.round(self.x - camX) - FX, Math.round(self.y - camY) - FY);
  }

  private drawScanning(ctx: CanvasRenderingContext2D, tr: Track, camX: number, camY: number, t: number, e: number, k: number, eye: { x: number; y: number }) {
    const h = tr.holo!, P = paletteOf("plan");
    const x = Math.round(tr.hx - camX), y = Math.round(tr.hy - camY);
    const H = h.bottom - h.top + 1, ly = h.top + Math.min(H, Math.floor(H * k));
    ctx.globalCompositeOperation = "lighter";
    // what has been read so far glows solid behind the beam
    if (ly > h.top) { ctx.globalAlpha = 0.42 * e; ctx.drawImage(h.solid, 0, h.top, h.w, ly - h.top, x, y + h.top, h.w, ly - h.top); }
    ctx.globalAlpha = 0.95 * e; ctx.fillStyle = SCANNER;
    ctx.fillRect(x + h.left - 3, y + ly, h.right - h.left + 7, 1);
    ctx.globalAlpha = 0.35 * e; ctx.fillRect(x + h.left - 1, y + ly - 1, h.right - h.left + 3, 1);
    // data streaming home along a dotted line to the eye
    const sx = x + ((h.left + h.right) >> 1), sy = y + ly, ex = Math.round(eye.x - camX), ey = Math.round(eye.y - camY);
    const len = Math.hypot(ex - sx, ey - sy);
    if (len > 6) {
      ctx.fillStyle = css(P.light); ctx.beginPath();
      const ph = (t * 30) % 4;
      for (let s = ph; s < len - 2; s += 4) ctx.rect(Math.round(sx + (ex - sx) * s / len), Math.round(sy + (ey - sy) * s / len), 1, 1);
      ctx.globalAlpha = 0.55 * e; ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  /** The ring somebody stands in. Behind their feet it is left out, so it lies on the ground round them. */
  private drawRing(ctx: CanvasRenderingContext2D, tr: Track, camX: number, camY: number, t: number, e: number) {
    const h = tr.holo!, side = tr.target.regard!, seed = hashId(tr.target.id), beat = 0.5 + 0.5 * Math.sin(t * (side === "hostile" ? 7 : 2.4) + seed * 6);
    const rx = clamp((h.right - h.left) / 2 + 3, 8, 20), ry = rx * 0.4, cx = Math.round(tr.target.x - camX), cy = Math.round(tr.target.y - camY) - 1;
    const n = Math.ceil(Math.PI * 2 * rx), a = tr.seen * e;
    ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = css(paletteOf(side).c); ctx.beginPath();
    const dot = (k: number, r: number) => { const c = Math.cos(k), s = Math.sin(k); if (s >= -0.12 || Math.abs(c) * rx > rx - 3) ctx.rect(Math.round(cx + c * rx * r), Math.round(cy + s * ry * r), 1, 1); };
    for (let i = 0; i < n; i++) if (side !== "neutral" || i % 4 < 2) dot((i / n) * Math.PI * 2, 1);
    // spikes, turning
    if (side === "hostile") for (let i = 0; i < 6; i++) for (let r = 1.12; r < 1.45; r += 0.1) dot((i / 6) * Math.PI * 2 + t * 0.9, r);
    ctx.globalAlpha = a * (side === "hostile" ? 0.65 + 0.35 * beat : 0.8); ctx.fill();
    // one of the golem's own: a second ring opens out of the first, and is gone
    if (side === "friendly") { const k = (t * 0.45 + seed) % 1; ctx.beginPath(); for (let i = 0; i < n; i++) dot((i / n) * Math.PI * 2, 1 + k * 0.45); ctx.globalAlpha = a * 0.45 * (1 - k); ctx.fill(); }
  }

  /** What can be done with it, one badge each, in a row over its head. */
  private drawBadges(ctx: CanvasRenderingContext2D, tr: Track, camX: number, camY: number, t: number, e: number) {
    if (!tr.holo) return;
    const list = badgesOf(tr.target), h = tr.holo, a = tr.seen * e;
    if (!list.length || a <= 0) return;
    const seed = hashId(tr.target.id), w = list.length * (BADGE + 1) - 1, bob = tr.state === "pending" ? Math.round(Math.sin(t * 3 + seed * 6)) : 0;
    let x = Math.round(tr.hx - camX + (h.left + h.right) / 2 - w / 2);
    const y = Math.round(tr.hy - camY + h.top) - BADGE - 1;
    for (const { glyph, mark } of list) {
      const P = paletteOf(mark), by = y + (glyph === "pending" ? bob : 0), flash = glyph === "done" && tr.lock < 0.5;
      ctx.globalAlpha = a * 0.6; ctx.fillStyle = "#05080d"; ctx.fillRect(x + 1, by, BADGE - 2, BADGE); ctx.fillRect(x, by + 1, BADGE, BADGE - 2); // a dark key, so it reads on anything
      ctx.beginPath(); glyphPath(ctx, glyph, x + 1, by + 1);
      ctx.globalAlpha = a * (glyph === "done" && !flash ? 0.75 : 1); ctx.fillStyle = flash ? "#ffffff" : css(glyph === "pending" ? P.light : P.c); ctx.fill();
      if (glyph === "pending") { ctx.beginPath(); glyphPath(ctx, glyph, x + 1, by + 1, true); ctx.globalAlpha = a * (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 5 + seed * 6))); ctx.fillStyle = "#ffffff"; ctx.fill(); }
      x += BADGE + 1;
    }
  }

  private drawFocus(ctx: CanvasRenderingContext2D, tr: Track, camX: number, camY: number, t: number, a: number) {
    const h = tr.holo!, P = paletteOf(markOf(tr.target));
    const k = easeOut(Math.min(1, this.focusT / 0.16)), o = Math.round((1 - k) * 6) + 2 + (Math.sin(t * 6) > 0.6 ? 1 : 0);
    const x0 = Math.round(tr.hx - camX) + h.left - o, y0 = Math.round(tr.hy - camY) + h.top - o;
    const x1 = Math.round(tr.hx - camX) + h.right + o, y1 = Math.round(tr.hy - camY) + h.bottom + o;
    ctx.globalAlpha = a * k; ctx.fillStyle = css(tr.state === "done" ? P.c : P.light);
    const L = 3;
    ctx.fillRect(x0, y0, L, 1); ctx.fillRect(x0, y0, 1, L);
    ctx.fillRect(x1 - L + 1, y0, L, 1); ctx.fillRect(x1, y0, 1, L);
    ctx.fillRect(x0, y1, L, 1); ctx.fillRect(x0, y1 - L + 1, 1, L);
    ctx.fillRect(x1 - L + 1, y1, L, 1); ctx.fillRect(x1, y1 - L + 1, 1, L);
  }

  /** A compact readout on the UI layer: kinds of thing with plans still to read, and kinds already read, within sight. */
  drawHud(ctx: CanvasRenderingContext2D, W: number) {
    const e = smooth(this.k);
    if (e <= 0.01 || (!this.counts.pending && !this.counts.done)) return;
    ctx.save();
    ctx.globalAlpha = e;
    const P = paletteOf("plan"), y = 6;
    let x = W - 6;
    const item = (n: number, glyph: Glyph, col: string) => {
      const s = String(n);
      labelS(ctx, s, x, y + 1, col, "right", "#000");
      x -= Math.ceil(labelW(s)) + 10;
      ctx.fillStyle = col; ctx.beginPath(); glyphPath(ctx, glyph, x, y); ctx.fill();
      x -= 5;
    };
    if (this.counts.done) item(this.counts.done, "done", css(mix(P.c, P.deep, 0.4)));
    if (this.counts.pending) item(this.counts.pending, "pending", css(P.light));
    ctx.restore();
  }
}

/**
 * Line of sight from the golem's light to the target's tile or the one above
 * it (light.ts: lightReaches). Wall-mounted props sit on an opaque wall tile,
 * so the floor in front of the wall counts for them.
 */
function inLineOfSight(L: Light, area: Area, x: number, y: number, wallMounted = false) {
  if (!L.n) return false;
  const tx = Math.floor(x / TS), [a, b] = wallMounted ? [y - 1, y + TS / 2] : [y - 1, y - 1 - TS];
  return lightReaches(L, area, tx, Math.floor(a / TS)) || lightReaches(L, area, tx, Math.floor(b / TS));
}

function hashId(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
}
