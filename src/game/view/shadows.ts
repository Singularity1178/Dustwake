// The shadow pass (presentation only). Everything that stands in the world now sits IN it: each frame the world
// renderer hands this pass the things it drew (props, tile sprites, actors, the golem) and the pass rasterises, in
// screen space, three soft masks that the lighting compose reads (light.ts: Lighting.compose, `fx`):
//
//   sun   what the sky's direct light cannot reach: each caster's silhouette thrown along the sun's direction (long
//         and raking at morning and evening, short at noon, swinging from west to east through the day; a faint
//         moon shadow by night), and the long shadows of house blocks and town walls. Only outdoors.
//   lamp  what the lamps cannot reach: each caster's silhouette thrown away from EVERY light that reaches it, one
//         shadow a light and no limit on how many. This mask holds light, not just a share (r, g, b: what each shadow
//         keeps off of its own light) and the least share the shadows take even where other light fills them (light.ts:
//         unshadowed), so a pillar between two braziers throws two shadows, a third light adds a third without taking
//         the others away, and each fades out toward the edge of its light. Optionally (Graphics > Soft distant
//         shadows) a shadow is softer and paler the farther its light stands from what throws it.
//   ao    contact shadow: a soft dark ellipse under each caster's footprint, scaled by how tall it is, so nothing
//         floats on the floor. It darkens every light, the sky's and the lamps'.
//
// The sun and contact masks hold "how much is taken away" (0..1) and combine by max, so overlapping shadows never stack
// darker than the darkest of them; so do the shadows of any ONE lamp, while those of different lamps stack (and can
// never take more than all the lamplight). Every cast shadow eases toward its far end
// (`tipFade`), the sun's only a little, so its shape can be read to the tip. A receiver map says what each pixel is (floor, a sprite, a wall's face, a wall's top): cast
// shadows fall on the floor only, never on the sprites themselves (an object is not darkened by its own shadow
// thrown behind it) nor up a wall (a bed against a wall is mostly depth, not height: its shadow up the wall would
// read as a dark wedge), and contact shadow grounds a sprite's foot only lightly and the foot of a wall's face.
//
// Nothing here may switch on or off, or flip, between one frame and the next: a light going level with a caster, a
// second light taking over from the first, a light leaving the caster's sight or the sun handing over to the moon all
// ease (weights, not thresholds), and a caster just off screen still throws its shadow in.
//
// It is all plain loops over typed arrays: no canvas transforms or blend modes, so it is the same picture in every
// browser and in the Node snapshot canvas.
import { TS, T, isWallMassT } from "../content/tiles";
import { makeCanvas, Pen, type Sprite } from "../util";
import { LAMP_OVERRUN, type Light } from "../light";
import { ridgeY, roofH } from "../content/town";
import { ALL_BUILDINGS as BUILDINGS } from "../content/villages";
import { decalsNear } from "../art/decals";
import { houseShape, PAD, type HouseShape } from "../art/houses";
import { overhang } from "../art/houses/roofs";

/** A caster's silhouette: alpha bits, the opaque span of each row, its footprint and its height above the anchor. */
export interface ShadowMask {
  w: number; h: number; ax: number; ay: number;
  a: Uint8Array;
  /** Per row: first and last opaque column (x0 > x1: an empty row). */
  rx0: Int16Array; rx1: Int16Array;
  /** Footprint (columns relative to the anchor) from the rows nearest the ground, and how tall it stands (px above the anchor). */
  fx0: number; fx1: number; top: number;
  /**
   * How many px the lowest solid row stands above the anchor. Sprites are anchored at the bottom of their canvas, and
   * many paint a soft ground shadow into the last rows under the thing itself: the thing stands on its lowest solid
   * row, not on the anchor, so that is where its shadows start (and where its contact shadow sits).
   */
  lift: number;
}

/** A pixel is part of the thing when it is this opaque; the fainter ones are painted shadow and haze, never the thing. */
const SOLID = 200;
/** The most a mask's foot is taken above its anchor (a hanging sprite keeps its shadow on the ground). */
const MAX_LIFT = 4;

/** Receiver kinds (`recv`). */
export const RECV = { floor: 0, sprite: 1, face: 2, top: 3 } as const;

const masks = new WeakMap<object, ShadowMask | null>();

function buildMask(w: number, h: number, ax: number, ay: number, a: Uint8Array): ShadowMask | null {
  const rx0 = new Int16Array(h).fill(32767), rx1 = new Int16Array(h).fill(-1);
  let minRow = h, maxRow = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x]) { if (x < rx0[y]) rx0[y] = x; rx1[y] = x; if (y < minRow) minRow = y; if (y > maxRow) maxRow = y; }
  if (minRow >= h) return null;
  // where it really stands: the line under its lowest solid row (not the anchor, when a painted shadow lies below it)
  const lift = Math.max(0, Math.min(MAX_LIFT, ay - (maxRow + 1))), foot = ay - lift;
  // the footprint: the widest span among the rows at the foot (a few above it, and anything below it)
  let fx0 = 32767, fx1 = -32768;
  for (let y = Math.max(0, foot - 5); y < h; y++) if (rx1[y] >= rx0[y]) { fx0 = Math.min(fx0, rx0[y] - ax); fx1 = Math.max(fx1, rx1[y] - ax); }
  if (fx1 < fx0) {
    // nothing near the ground (a hanging thing): its widest span anywhere, narrowed
    for (let y = 0; y < h; y++) if (rx1[y] >= rx0[y]) { fx0 = Math.min(fx0, rx0[y] - ax); fx1 = Math.max(fx1, rx1[y] - ax); }
    const c = (fx0 + fx1) / 2; fx0 = Math.round(c - 2); fx1 = Math.round(c + 2);
  }
  return { w, h, ax, ay, a, rx0, rx1, fx0, fx1, top: Math.max(1, foot - minRow), lift };
}

/** The silhouette of a sprite (its opaque albedo pixels), read once and kept with the sprite. */
export function spriteMask(s: Sprite): ShadowMask | null {
  const key = s.a as unknown as object;
  if (masks.has(key)) return masks.get(key)!;
  let m: ShadowMask | null = null;
  try {
    const ctx = s.a.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | null;
    const img = ctx?.getImageData(0, 0, s.w, s.h);
    if (img && img.data && img.data.length >= s.w * s.h * 4) {
      const a = new Uint8Array(s.w * s.h);
      for (let i = 0; i < a.length; i++) a[i] = img.data[i * 4 + 3] >= SOLID ? 1 : 0;
      m = buildMask(s.w, s.h, s.ax, s.ay, a);
    }
  } catch { m = null; }
  masks.set(key, m);
  return m;
}

const grounded = new WeakMap<object, Sprite>();
/**
 * The sprite as the lit world draws it: without the ground shadow painted into its albedo. A prop's art carries a
 * soft dark blob under it (and some a patch beside its foot), baked straight south. The shadow pass now does that
 * job itself (a contact shadow under the footprint, cast shadows in the light's own direction), so the baked one
 * would be a second, fixed-direction shadow stuck under every sun and lamp shadow, and it is what made the cast
 * shadows start a few px away from the thing. Only faint pixels at or below the sprite's lowest solid row go (they
 * cannot be part of the thing: where it is solid they would have painted over it), so shading inside the art stays.
 * Cached per sprite; the original (the build menu, inventory icons) is left as it is.
 */
export function groundSprite(s: Sprite): Sprite {
  const key = s.a as unknown as object;
  const hit = grounded.get(key);
  if (hit) return hit;
  let out = s;
  try {
    const ctx = s.a.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | null;
    const img = ctx?.getImageData(0, 0, s.w, s.h);
    if (img && img.data && img.data.length >= s.w * s.h * 4) {
      const d = img.data;
      let last = -1;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (d[(y * s.w + x) * 4 + 3] >= SOLID) last = y;
      let n = 0;
      if (last >= 0) for (let y = last; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        const o = (y * s.w + x) * 4 + 3;
        if (d[o] > 0 && d[o] < SOLID) { d[o] = 0; d[o - 1] = d[o - 2] = d[o - 3] = 0; n++; }
      }
      if (n > 0) {
        const c = makeCanvas(s.w, s.h);
        c.ctx.putImageData(img, 0, 0);
        out = { ...s, a: c.c };
      }
    }
  } catch { out = s; }
  grounded.set(key, out);
  return out;
}

const bodies = new Map<string, ShadowMask>();
/** A standing body of `w` x `h` px (an actor drawn by a painter, not a sprite): a rounded column, a little narrower at the head. */
export function bodyMask(w: number, h: number): ShadowMask {
  const k = `${w}x${h}`;
  let m = bodies.get(k);
  if (m) return m;
  const a = new Uint8Array(w * h), cx = (w - 1) / 2;
  for (let y = 0; y < h; y++) {
    const t = y / Math.max(1, h - 1);
    // a head, shoulders, the body, the legs
    const half = t < 0.22 ? w * 0.28 : t < 0.32 ? w * 0.42 : t < 0.8 ? w * 0.5 : w * 0.4;
    for (let x = 0; x < w; x++) if (Math.abs(x - cx) <= half) a[y * w + x] = 1;
  }
  m = buildMask(w, h, Math.floor(w / 2), h - 1, a)!;
  bodies.set(k, m);
  return m;
}

/** One thing that throws shadows this frame (world px; `x`, `y` is where it meets the ground). */
export interface Caster {
  m: ShadowMask; x: number; y: number;
  /** Throws cast shadows (a low flat thing only grounds itself). Default true. */
  cast?: boolean;
  /** How strongly its cast shadows are thrown, 0..1 (a body leaving the ground or going into a rune fades them). Default 1. */
  castK?: number;
  /** The prop or actor it is: a light it holds itself (Light.src) throws no shadow of it. */
  id?: string;
  /** Contact shadow strength multiplier. Default 1. */
  ao?: number;
  /** How deep its footprint is, px (the sprite rows that show its top receding, not its height). Default 4. */
  depth?: number;
  /**
   * Rich contact shadows only (Graphics > Rich contact shadows): how dark the pools under and in front of it are (a
   * table or a stall shades the floor under it more than a crate does; soft foliage less), how wide its base is (its
   * collision box, px), and whether its own light stands on it (a lamp post, a brazier: the base shades the floor
   * right under it).
   */
  under?: number; bw?: number; self?: boolean;
}

/** The sun or moon for this frame: the shadow offset per px of height (`kx`, `ky`) and the strength of the sky light it takes away. */
export interface SkyShadow { kx: number; ky: number; k: number }

/**
 * Where the sun's shadows fall at `hour` (outdoors): swept from long in the west through short at noon to long in
 * the east, always leaning a little south (the sun stands a little north of the scene, so a shadow shows in front of
 * what throws it). `sun`: content/daycycle.ts sunLevel.
 */
function sunShadow(hour: number, k: number): SkyShadow {
  const s = Math.min(1, Math.max(0, (hour - 5.5) / (20.5 - 5.5)));
  const elev = Math.sin(Math.PI * s);
  const reach = 0.22 + 1.25 * (1 - elev) * (1 - elev * 0.3);
  return { kx: -Math.cos(Math.PI * s) * reach, ky: 0.3 + 0.32 * (1 - elev), k };
}

/** The moon's shadow: faint, from the south-west. */
const MOON_DIR = { kx: 0.55, ky: 0.42 };

/**
 * Every sky shadow there is at `hour`: the sun's (as strong as the sun is up) and the moon's (as strong as the sun is
 * down). At dusk and dawn both stand, one fading as the other comes up, so the shadows hand over without a turn of
 * direction at the moment one outweighs the other.
 */
export function skyShadows(hour: number, sun: number): SkyShadow[] {
  const out: SkyShadow[] = [];
  const sunK = 0.52 * sun, moonK = 0.2 * (1 - sun);
  if (sunK > SKY_MIN) out.push(sunShadow(hour, sunK));
  if (moonK > SKY_MIN) out.push({ ...MOON_DIR, k: moonK });
  return out;
}
const SKY_MIN = 0.004;

/** The strongest of the hour's sky shadows (what the compose scales the sun mask by). */
export const skyK = (shs: SkyShadow[]) => shs.reduce((m, x) => Math.max(m, x.k), 0);

/** Scratch of `castOf`: the casters in a light's reach, and their shapes. */
const NEAR: number[] = [], LAID: { sh: Shape; X: number; Y: number; w: number; share: number }[] = [];
const NONE_I = new Int32Array(0), NONE_F = new Float32Array(0);

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How a cast shadow thins: full for `hold` of its length, then down to `end` at the tip (`short`: a throw too short to thin). */
export interface Fade { hold: number; end: number; short: number }
/**
 * The sun's rays are all but parallel, so what they throw keeps its shape and its dark: a tree's shadow has a crown. A
 * lamp is a small thing close by, and its shadow gives way sooner (its light is running out there as well).
 */
export const SKY_FADE: Fade = { hold: 0.5, end: 0.62, short: 0.86 }, LAMP_FADE: Fade = { hold: 0.4, end: 0.34, short: 0.62 };
/**
 * How strong a cast shadow still is `u` of the way from the foot of what throws it (0) to its tip (1), for a throw
 * `len` px long: full for the first part of it, then easing a little (the sky's) or a good deal (a lamp's), and never
 * so far that its end cannot be made out. A short throw (noon, a light close by) has no room to fade.
 */
export function tipFade(u: number, len: number, f: Fade = SKY_FADE): number {
  const end = f.short - (f.short - f.end) * smooth(4, 24, len);
  return 1 - (1 - end) * smooth(f.hold, 1, u);
}
/** `tipFade` tabulated along a throw, for the passes that fill many pixels (the walls, the houses). */
const FADE_STEPS = 64;
function fadeTable(len: number, scale: number): Float32Array {
  const t = new Float32Array(FADE_STEPS + 1);
  for (let i = 0; i <= FADE_STEPS; i++) t[i] = scale * tipFade(i / FADE_STEPS, len);
  return t;
}

/**
 * The least share of all the lamplight a lamp's shadow takes where it falls (light.ts: unshadowed): `LEAST` for a thing
 * well inside its reach, easing to nothing over the last `LEAST_FULL` of the reach as the thing stands farther out
 * (`f`: 1 at the light, 0 at the edge). It goes by where the thing stands, not the shadowed pixel, so the shadow of a
 * thing near the edge is not cut off where the light's circle ends: it runs its length and thins toward its tip.
 * A feeble light takes less, in step with how bright it is (`bright`: its output times its colour's strongest channel,
 * full from `LEAST_BRIGHT` up, which every lamp and flame is): a mushroom's glow beside a brazier casts a faint
 * shadow, and a light going out takes its shadows with it.
 */
const LEAST = 0.76, LEAST_FULL = 0.22, LEAST_BRIGHT = 0.7;
export const leastShare = (f: number, bright = 1) => LEAST * Math.min(1, Math.max(0, f) / LEAST_FULL) * Math.min(1, Math.max(0, bright) / LEAST_BRIGHT);

/** Soft distant shadows: how wide (px, either side) the soft edge of a shadow is, its light `d` px from what throws it. */
export const penumbra = (d: number) => Math.min(MAX_PENUMBRA, Math.max(0, (d - 24) / 34));
const MAX_PENUMBRA = 2.75;

/**
 * Everything one light's shadows take, kept from frame to frame: which pixels (from `x0`, `y0`, area px, packed y * 4096
 * + x), the share of the light's strength kept off each, and the least share they take there. It holds for as long as
 * nothing about the light or about any caster in its reach changes (`k1`, `k2`: a hash of all of it), so a street of
 * lamps standing over a street of stalls is worked out once, not sixty times a second.
 */
interface LampCast { k1: number; k2: number; x: number; y: number; rad: number; ver: number; x0: number; y0: number; x1: number; y1: number; n: number; at: Int32Array; take: Float32Array; least: Float32Array }

/** A lamp shadow's shape, ready to lay down: how much of its light is blocked, per pixel, from the caster's anchor. */
interface Shape { x0: number; y0: number; w: number; h: number; a: Float32Array }
/** The most pixels of lamp shadow shapes kept (a still lamp over a still thing throws the same shape every frame). */
const SHAPE_CACHE = 3_000_000;

export class ShadowPass {
  W = 0; H = 0;
  sun = new Float32Array(0);
  /** The lamps' shadows, four a pixel: the light they keep off (r, g, b, in the units of the lamp sum) and the least share of the lamplight they take. */
  lamp = new Float32Array(0);
  ao = new Float32Array(0);
  recv = new Uint8Array(0);
  /** Any shadow drawn into the mask this frame (the compose skips a mask that is empty). */
  any = { sun: false, lamp: false, ao: false };
  /** What each pixel of the ground layer is, sprites aside: floor, a wall's or a house's face, or the top of either (RECV; `classes`). */
  cls = new Uint8Array(0);
  casters: Caster[] = [];

  begin(W: number, H: number) {
    if (W !== this.W || H !== this.H || this.sun.length !== W * H) {
      this.W = W; this.H = H;
      this.sun = new Float32Array(W * H); this.lamp = new Float32Array(W * H * 4); this.ao = new Float32Array(W * H); this.recv = new Uint8Array(W * H);
      this.cls = new Uint8Array(W * H);
    } else {
      // (a mask nothing was drawn into last frame is still empty)
      if (this.any.sun) this.sun.fill(0);
      if (this.any.lamp) this.lamp.fill(0);
      if (this.any.ao) this.ao.fill(0);
    }
    this.any.sun = this.any.lamp = this.any.ao = false;
    this.wallAny = false;
    this.casters.length = 0;
  }

  add(c: Caster) { this.casters.push(c); }

  /**
   * GPU lighting (view/gpu/gpuLighting.ts): the sun mask as the walls and houses left it, before the casters throw
   * theirs. On the CPU, `surface(foot)` reads the mask at that moment; the GPU's surface pass runs later, in a shader,
   * so the moment is kept here (one copy of the mask) and uploaded beside the finished one.
   */
  wallSun = new Float32Array(0);
  /** Whether `wallSun` holds any shadow (none: sprites take no building shadow, as `surface` leaves `spr` at zero). */
  wallAny = false;
  keepWalls() {
    this.wallAny = this.any.sun;
    if (!this.wallAny) return;
    if (this.wallSun.length !== this.sun.length) this.wallSun = new Float32Array(this.sun.length);
    this.wallSun.set(this.sun);
  }

  /**
   * What each pixel of the ground layer is (`cls`): the walls' faces and tops from the tile grid, and the houses from
   * their own paintings, not their tiles. An eave hanging over the lane is roof (the lane's shadows run under it, not
   * over it), and the ground showing behind a sloping roof's far corners is ground (shadows run on across it, where
   * they used to stop dead along the footprint's edge). Both engines read this one map.
   */
  classes(grid: Uint8Array, aw: number, ah: number, camX: number, camY: number, houses: readonly BuildingBox[] = []) {
    const { W, H, cls } = this;
    cls.fill(0);
    const tx0 = Math.max(0, Math.floor(camX / TS)), tx1 = Math.min(aw - 1, Math.floor((camX + W - 1) / TS));
    const ty0 = Math.max(0, Math.floor(camY / TS)), ty1 = Math.min(ah - 1, Math.floor((camY + H - 1) / TS));
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const t = grid[ty * aw + tx];
      if (!isWallMassT(t)) continue;
      const face = ty + 1 < ah && !isWallMassT(grid[(ty + 1) * aw + tx]);
      const v = face ? RECV.face : RECV.top;
      const x0 = Math.max(0, tx * TS - camX), x1 = Math.min(W, tx * TS + TS - camX), y0 = Math.max(0, ty * TS - camY), y1 = Math.min(H, ty * TS + TS - camY);
      for (let y = y0; y < y1; y++) cls.fill(v, y * W + x0, y * W + x1);
    }
    for (const b of houses) {
      const s = b.shape;
      if (!s) continue;
      const X0 = b.x - PAD.l - camX, Y0 = b.y - PAD.t - camY, xa = Math.max(0, -X0), xb = Math.min(s.w, W - X0);
      if (xa >= xb) continue;
      // (across the footprint the painting has the whole say; past it, only where something is painted)
      const fa = Math.min(xb, Math.max(xa, PAD.l)), fb = Math.max(fa, Math.min(xb, PAD.l + b.w));
      for (let y = Math.max(0, -Y0), ye = Math.min(s.h, H - Y0); y < ye; y++) {
        const row = (Y0 + y) * W + X0, src = y * s.w, inside = y >= PAD.t && y < PAD.t + b.h;
        if (inside) cls.set(s.cls.subarray(src + fa, src + fb), row + fa);
        for (let x = xa; x < xb; x++) {
          if (inside && x >= fa && x < fb) x = fb; // (done above)
          if (x >= xb) break;
          const v = s.cls[src + x];
          if (v) cls[row + x] = v;
        }
      }
    }
  }

  /** The receiver map: `classes`, and over it the pixels the frame's sprites covered (where the scene changed after the ground went down). */
  receivers(before: Uint8ClampedArray, after: Uint8ClampedArray, grid: Uint8Array, aw: number, ah: number, camX: number, camY: number, houses: readonly BuildingBox[] = []) {
    const { recv } = this;
    this.classes(grid, aw, ah, camX, camY, houses);
    recv.set(this.cls);
    // (compared a pixel at a time as one 32-bit word where the buffers allow it)
    const n = recv.length;
    if (before.byteOffset % 4 === 0 && after.byteOffset % 4 === 0 && before.length >= n * 4 && after.length >= n * 4) {
      const b32 = new Uint32Array(before.buffer, before.byteOffset, n), a32 = new Uint32Array(after.buffer, after.byteOffset, n);
      for (let i = 0; i < n; i++) if (b32[i] !== a32[i]) recv[i] = RECV.sprite;
    } else for (let i = 0, o = 0; i < n; i++, o += 4) {
      if (before[o] !== after[o] || before[o + 1] !== after[o + 1] || before[o + 2] !== after[o + 2]) recv[i] = RECV.sprite;
    }
  }

  /**
   * Throw silhouette `m` standing at (bx, by) of the `W` x `H` buffer `buf` along (kx, ky) px per px of height, at
   * strength `k`, thinning toward the tip (`tipFade`).
   *
   * In this view a sprite's rows are partly height and partly depth: a thing with a footprint `depth` px deep shows
   * its front rising from the ground for `top - depth` px, then its top receding behind that. So a row `hs` px above
   * the foot stands at z = min(hs, Hh) and lies (hs - z) px back, and its shadow falls at that ground point moved z
   * times (kx, ky). A bed (deep, low) throws a short shadow; a pillar (shallow, tall) a long one. Each row fills
   * the rows between its own and the next's landing, and a throw that steps sideways more than a px a row doubles
   * each pixel along it, so a long throw has no gaps (a thin post's shadow is a line, not a row of dots).
   *
   * The foot is the mask's lowest solid row (`m.lift` above the anchor), and the footprint is swept along with the
   * front: the shadow of what stands `depth` px deep covers that depth wherever the front lands. So a shadow thrown
   * level (ky 0) is a band as thick as the thing is deep, not a hairline, and it grows from there as the light rises
   * or sinks (ky of either sign) without a jump: nothing in the throw depends on the sign of ky.
   */
  private throwMask(buf: Float32Array, W: number, H: number, m: ShadowMask, bx: number, by0: number, kx: number, ky: number, k: number, depth: number, fade: Fade) {
    const by = by0 - m.lift, foot = m.ay - m.lift;
    const Hh = throwHeight(m, depth);
    const inv = 1 / Hh, len = Hh * Math.hypot(kx, ky);
    const sweep = footSweep(depth);
    const step = Math.abs(kx) > 1 ? (kx > 0 ? 1 : -1) : 0;
    const land = (hs: number) => { const z = hs < Hh ? hs : Hh; return by - (hs - z) + z * ky; };
    for (let v = 0; v < m.h; v++) {
      const r0 = m.rx0[v], r1 = m.rx1[v];
      if (r1 < r0) continue;
      const hs = foot - v;
      if (hs < 0.5) continue;
      const z = hs < Hh ? hs : Hh;
      const ya = land(hs - 0.5), yb = land(hs + 0.5);
      let ys = Math.round(Math.min(ya, yb)), ye = Math.round(Math.max(ya, yb)) - 1;
      if (ye < ys) ye = ys;
      // the front rows carry the footprint's depth with them (the top's rows already lie back by theirs)
      if (hs <= Hh) ys -= sweep;
      if (ye < 0 || ys >= H) continue;
      if (ys < 0) ys = 0;
      if (ye > H - 1) ye = H - 1;
      const val = k * tipFade(z * inv, len, fade);
      const off = Math.round(bx - m.ax + z * kx), mrow = v * m.w;
      const ext = hs < Hh ? step : 0;
      const xa = Math.max(r0, -off - 1), xb = Math.min(r1, W - off);
      if (xa > xb) continue;
      for (let Y = ys; Y <= ye; Y++) {
        const row = Y * W;
        for (let u = xa; u <= xb; u++) {
          if (!m.a[mrow + u]) continue;
          const X = off + u;
          if (X >= 0 && X < W && buf[row + X] < val) buf[row + X] = val;
          if (ext !== 0) { const X2 = X + ext; if (X2 >= 0 && X2 < W && buf[row + X2] < val) buf[row + X2] = val; }
        }
      }
    }
  }

  /** A soft contact shadow: an ellipse at (cx, cy), radii rx, ry, strength k. */
  private blob(cx: number, cy: number, rx: number, ry: number, k: number) {
    const { W, H, ao } = this;
    const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(W - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(H - 1, Math.ceil(cy + ry));
    const irx = 1 / rx, iry = 1 / ry;
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - cy) * iry, dy2 = dy * dy;
      if (dy2 >= 1) continue;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - cx) * irx, d2 = dx * dx + dy2;
        if (d2 >= 1) continue;
        const f = 1 - d2, val = k * f * Math.sqrt(f);
        const i = y * W + x;
        if (ao[i] < val) ao[i] = val;
      }
    }
  }

  /** Contact shadows under every caster (`rich`: the pools, the crease at the foot and the self-lit bases as well). */
  contact(camX: number, camY: number, strength: number, rich = false) {
    if (rich) this.richContact(camX, camY, strength);
    for (const c of this.casters) {
      const m = c.m, tall = Math.min(1, Math.max(0, (m.top - 2) / 14));
      const k = strength * (c.ao ?? 1) * (0.35 + 0.65 * tall);
      if (k <= 0.01) continue;
      // the ellipse covers the front of its footprint (a deep thing's shade reaches a little further back under it)
      const fw = m.fx1 - m.fx0 + 1, rx = fw / 2 + 2, dp = Math.min(8, c.depth ?? 4);
      const ry = Math.max(2.2, Math.min(6, rx * 0.42), dp / 2 + 1.5);
      this.blob(c.x - camX + (m.fx0 + m.fx1 + 1) / 2, c.y - camY - m.lift - 0.5 - dp * 0.35, rx, ry, k);
      this.any.ao = true;
    }
  }

  /**
   * A softer, wider pool (its edge eases out instead of the blob's quick fall), for the rich contact shadows: `k`
   * may exceed 1 a little in the middle (it is clamped), so a pool reads as a floor in shade, not a ring.
   */
  private pool(cx: number, cy: number, rx: number, ry: number, k: number) {
    if (k <= 0.01 || rx <= 0.5 || ry <= 0.5) return;
    const { W, H, ao } = this;
    const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(W - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(H - 1, Math.ceil(cy + ry));
    const irx = 1 / rx, iry = 1 / ry;
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - cy) * iry, dy2 = dy * dy;
      if (dy2 >= 1) continue;
      const row = y * W;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - cx) * irx, d2 = dx * dx + dy2;
        if (d2 >= 1) continue;
        const t = 1 - d2;
        let val = k * t * (0.55 + 0.45 * t);
        if (val > 1) val = 1;
        if (ao[row + x] < val) ao[row + x] = val;
      }
    }
  }

  /**
   * Rich contact shadows (the Epic preset): every caster stands in two pools of shade, one under its footprint and
   * one just in front of its base, deeper under what has an open underside (tables, stalls, benches, trees); a lamp
   * or a brazier lit on its own post shades the floor right under its base; and the pixels where it meets the floor
   * get a crease of their own (footCrease: cached with the silhouette, so a frame only copies it).
   */
  private richContact(camX: number, camY: number, strength: number) {
    for (const c of this.casters) {
      const m = c.m, fade = c.ao ?? 1, k = strength * fade;
      if (k <= 0.02) continue;
      const fw = m.fx1 - m.fx0 + 1, bw = Math.max(6, Math.min(48, c.bw ?? fw)), bd = Math.max(4, Math.min(10, c.depth ?? Math.round(bw * 0.42)));
      const under = (c.under ?? 0.54) * RICH_POOL;
      const cx = c.x - camX + (m.fx0 + m.fx1 + 1) / 2, cy = c.y - camY - m.lift;
      this.pool(cx, cy - bd * 0.34, bw * 0.62 + 4.4, bd * 0.68 + 3.4, under * 1.15 * k);
      this.pool(cx + 0.4, cy + 0.8, bw * 0.58 + 4.4, Math.max(4.4, bd * 0.44 + 3), under * 1.1 * k);
      if (c.self) this.pool(cx, cy + 0.5, bw * 0.58 + 3.6, Math.max(4.5, bd * 0.58 + 2.8), 0.82 * RICH_POOL * k);
      if (fade > 0.7) {
        const fc = footCrease(m);
        if (fc) this.stamp(fc, Math.round(c.x - camX), Math.round(c.y - camY), k);
      }
      this.any.ao = true;
    }
  }

  /** Lay a cached stamp into the contact mask (max), its origin at the caster's anchor (screen px). */
  private stamp(st: Stamp, sx: number, sy: number, k: number) {
    const { W, H, ao } = this;
    const X0 = sx + st.x0, Y0 = sy + st.y0;
    const ya = Math.max(0, -Y0), yb = Math.min(st.h, H - Y0), xa = Math.max(0, -X0), xb = Math.min(st.w, W - X0);
    for (let y = ya; y < yb; y++) {
      const row = (Y0 + y) * W + X0, srow = y * st.w;
      for (let x = xa; x < xb; x++) {
        const v = st.a[srow + x] * k;
        if (v > ao[row + x]) ao[row + x] = v;
      }
    }
  }

  /**
   * The sky's shadows of every caster: each of the hour's shadows (the sun's, the moon's, both at twilight), as
   * strong in the mask as it is against the strongest of them. The compose scales the mask by that strongest (`skyK`).
   */
  sky(shs: SkyShadow[], camX: number, camY: number) {
    const kMax = skyK(shs);
    if (kMax <= SKY_MIN) return;
    for (const sh of shs) {
      const val = sh.k / kMax;
      for (const c of this.casters) {
        const castK = c.castK ?? 1;
        if (c.cast === false || castK <= 0) continue;
        this.throwMask(this.sun, this.W, this.H, c.m, Math.round(c.x - camX), Math.round(c.y - camY), sh.kx, sh.ky, val * castK, c.depth ?? 4, SKY_FADE);
        this.any.sun = true;
      }
    }
  }

  /**
   * How much of light `L` reaches the point (x, y), 0..1: its traced visibility, blended between the tiles the way the
   * light itself is (light.ts: falloffMap), so a caster walking out of a light's sight fades out of it.
   */
  private lightSees(L: Light, x: number, y: number, soft: boolean): number {
    if (L.n <= 0) return 0;
    const n = L.n, gx = x / TS - 0.5 - L.ox, gy = y / TS - 0.5 - L.oy, gx0 = Math.floor(gx), gy0 = Math.floor(gy);
    if (gx0 < 0 || gy0 < 0 || gx0 >= n - 1 || gy0 >= n - 1) return 0;
    const fx = gx - gx0, fy = gy - gy0, v = soft && L.svis && L.svis.length === L.vis.length ? L.svis : L.vis, i = gy0 * n + gx0;
    const t = (v[i] + (v[i + 1] - v[i]) * fx) * (1 - fy) + (v[i + n] + (v[i + n + 1] - v[i + n]) * fx) * fy;
    return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  }

  /** Scratch for one lamp at a time, over the box its shadows can reach: how much of it each pixel is blocked from, the least share its shadows take there, and which pixels hold any. */
  private occ = new Float32Array(0);
  private least = new Float32Array(0);
  private touched = new Int32Array(0);
  private casts = new WeakMap<Light, LampCast>();
  private maskIds = new WeakMap<ShadowMask, number>();
  private maskSeq = 0;
  /** Per caster this frame: a hash of all that shapes its shadows. */
  private sigs = new Int32Array(0);
  /** Instrumentation for perf checks and tests: how many lights' shadows were worked out afresh, ever. */
  lampsCast = 0;

  /**
   * The lamps' shadows: every caster throws a shadow away from every light that reaches it, however many there are.
   * One light at a time, the shadows it throws are laid into a scratch mask (max: two things in the way block it no
   * more than one), and then each blocked pixel has that share of what the light gave it (its falloff, as the lamp sum
   * works it out) added to `lamp`, and the least share of everything it takes laid over what the lamps
   * before it left. So no light's shadow depends on any other light: walking the golem's
   * glow up to a lamp adds shadows and takes none away, and a shadow fades out exactly as its light does.
   *
   * What a light's shadows are depends on where it and the things round it stand, not on how brightly it burns, so
   * they are kept (`LampCast`) until one of those moves; a flicker, the hour and the camera only scale and shift them.
   *
   * `soft`: the lights are read through their soft light blocking (lightOpts.soft). `blur`: Graphics > Soft distant
   * shadows (`penumbra`). `strength(L)`: the light's current output, as the lamp sum scales it.
   *
   * Nothing switches: a shadow eases in as its light reaches its caster, with the trace as the walls hide the light,
   * and out where the light stands in the caster's own footprint (a candle on a table, whose shadow has no direction).
   * A light the caster holds (`Light.src`: a lamp post's lamp, a brazier's fire, the golem's own eye) throws none.
   */
  lamps(lights: readonly Light[], strength: (L: Light) => number, camX: number, camY: number, o: { soft?: boolean; blur?: boolean } = {}) {
    const { W, H, lamp, casters } = this, soft = !!o.soft, blur = !!o.blur;
    if (this.sigs.length < casters.length) this.sigs = new Int32Array(casters.length * 2);
    for (let i = 0; i < casters.length; i++) {
      const c = casters[i];
      let id = this.maskIds.get(c.m);
      if (id === undefined) this.maskIds.set(c.m, (id = ++this.maskSeq));
      let h = Math.imul(id, 0x9e3779b1) ^ Math.round(c.x * 16);
      h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) ^ Math.round(c.y * 16);
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) ^ (Math.round((c.castK ?? 1) * 4096) * 64 + Math.round(c.depth ?? 4));
      this.sigs[i] = Math.imul(h ^ (h >>> 16), 0x27d4eb2f);
    }
    for (const L of lights) {
      const s = strength(L);
      if (!L.on || L.cur <= 0.01 || s <= 0.004) continue;
      const out = L.rad + LAMP_OVERRUN;
      if (L.x + out <= camX || L.x - out >= camX + W || L.y + out <= camY || L.y - out >= camY + H) continue;
      const k = this.castOf(L, soft, blur);
      if (!k.n) continue;
      const lr = L.r * s, lg = L.g * s, lb = L.b * s, bright = Math.min(1, Math.max(0, s * Math.max(L.r, L.g, L.b)) / LEAST_BRIGHT);
      const { at, take, least, n } = k, ox = k.x0 - camX, oy = k.y0 - camY;
      if (ox + k.x1 < 0 || oy + k.y1 < 0 || ox >= W || oy >= H) continue;
      const whole = ox >= 0 && oy >= 0 && ox + k.x1 < W && oy + k.y1 < H;
      this.any.lamp = true;
      for (let t = 0; t < n; t++) {
        const p = at[t], x = (p & 4095) + ox, y = (p >> 12) + oy;
        if (!whole && (x < 0 || y < 0 || x >= W || y >= H)) continue;
        const j = (y * W + x) * 4, f = take[t];
        lamp[j] += f * lr; lamp[j + 1] += f * lg; lamp[j + 2] += f * lb;
        lamp[j + 3] += (1 - lamp[j + 3]) * least[t] * bright;
      }
    }
  }

  /** The shadows light `L` throws of the frame's casters, for a strength of 1: the kept ones, or worked out now if anything in its reach has changed. */
  private castOf(L: Light, soft: boolean, blur: boolean): LampCast {
    const { casters, sigs } = this, rad = L.rad, rad2 = rad * rad, gy = L.gy ?? L.y, ver = (L as { ver?: number }).ver ?? 0;
    // (which casters it reaches, and all that shapes their shadows)
    const near = NEAR;
    let nn = 0, k1 = (soft ? 1 : 0) + (blur ? 2 : 0) + Math.round(gy * 16) * 4, k2 = 0x1234567;
    for (let i = 0; i < casters.length; i++) {
      const c = casters[i], rx = c.x - L.x, ry = c.y - L.y;
      if (rx * rx + ry * ry >= rad2 || c.cast === false || (c.castK ?? 1) <= 0 || (L.src !== undefined && c.id === L.src)) continue;
      near[nn++] = i;
      k1 = Math.imul(k1 ^ sigs[i], 0x01000193) ^ (k1 >>> 17);
      k2 = Math.imul(k2 + sigs[i], 0x5bd1e995) ^ (k2 >>> 13);
    }
    const old = this.casts.get(L);
    if (old && old.k1 === k1 && old.k2 === k2 && old.x === L.x && old.y === L.y && old.rad === rad && old.ver === ver) return old;
    this.lampsCast++;
    // the shapes, and the box they cover
    const laid = LAID;
    laid.length = 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let q = 0; q < nn; q++) {
      const c = casters[near[q]], castK = c.castK ?? 1, rx = c.x - L.x, ry = c.y - L.y;
      // (too faint to see at the caster: eased away before the light's edge)
      const f = 1 - Math.sqrt(rx * rx + ry * ry) / rad, reach = smooth(0.004, 0.03, f * f);
      if (reach <= 0) continue;
      // the light inside the thing's own footprint (or all but): no side to throw a shadow to
      const m = c.m, depth = c.depth ?? 4;
      const ox = Math.max(c.x + m.fx0 - L.x, 0, L.x - (c.x + m.fx1 + 1));
      const oy = Math.max(c.y - depth - gy, 0, gy - c.y);
      let w = castK * reach * smooth(0, 5, Math.hypot(ox, oy));
      if (w <= 0.004) continue;
      // a light the walls hide from it
      w *= this.lightSees(L, c.x, c.y - 2, soft);
      if (w <= 0.004) continue;
      const dx = c.x - L.x, dy = c.y - gy, d = Math.hypot(dx, dy), inv = 1 / Math.max(1, d);
      // a light near throws a short shadow; farther off, a longer one (not too long: much of a sprite's height in
      // this view is the depth of what it shows, not how tall it stands). A light level with it throws a shadow
      // along the ground, which has the thing's depth (throwMask): the slope is simply the light's, of either sign,
      // so it passes through level without a jump
      const len = Math.min(1.3, Math.max(0.3, d / 44));
      let pen = 0;
      if (blur) { pen = penumbra(d); w *= 1 - 0.08 * smooth(30, 120, d); }
      const sh = this.shape(m, dx * inv * len, dy * inv * len * 0.85, depth, pen);
      const X = Math.round(c.x) + sh.x0, Y = Math.round(c.y) + sh.y0;
      laid.push({ sh, X, Y, w, share: leastShare(f) });
      if (X < x0) x0 = X; if (Y < y0) y0 = Y; if (X + sh.w > x1) x1 = X + sh.w; if (Y + sh.h > y1) y1 = Y + sh.h;
    }
    const out: LampCast = { k1, k2, x: L.x, y: L.y, rad, ver, x0, y0, x1: 0, y1: 0, n: 0, at: NONE_I, take: NONE_F, least: NONE_F };
    this.casts.set(L, out);
    if (!laid.length) return out;
    const bw = x1 - x0, bh = y1 - y0;
    if (this.occ.length < bw * bh) { this.occ = new Float32Array(bw * bh); this.least = new Float32Array(bw * bh); this.touched = new Int32Array(bw * bh); }
    const { occ, least, touched } = this;
    // lay them down (max)
    let n = 0;
    for (const { sh, X, Y, w, share } of laid) for (let y = 0; y < sh.h; y++) {
      const row = (Y - y0 + y) * bw + X - x0, srow = y * sh.w;
      for (let x = 0; x < sh.w; x++) {
        const v = sh.a[srow + x] * w;
        if (v <= 0) continue;
        const i = row + x, l = v * share;
        if (occ[i] === 0) { touched[n++] = i; occ[i] = v; least[i] = l; }
        else { if (v > occ[i]) occ[i] = v; if (l > least[i]) least[i] = l; }
      }
    }
    // what the light gives those pixels, as much of it as they are blocked from
    const at = new Int32Array(n), take = new Float32Array(n), lst = new Float32Array(n), edge = rad - 6;
    let kept = 0;
    for (let t = 0; t < n; t++) {
      const i = touched[t], v = occ[i], l = least[i];
      occ[i] = 0;
      const by = (i / bw) | 0, bx = i - by * bw, px = x0 + bx, py = y0 + by, dx = px - L.x, dy = py - L.y, d = Math.sqrt(dx * dx + dy * dy);
      // (the least share only where no wall hides the light; past the light's circle, as just inside it)
      const pull = d > edge ? edge / d : 1, sees = this.lightSees(L, px, py, soft), there = pull === 1 ? sees : this.lightSees(L, L.x + dx * pull, L.y + dy * pull, soft);
      const fall = d < rad ? 1 - d / rad : 0, f = fall * fall * sees * v, share = l * there;
      if (f <= 1e-5 && share <= 1e-5) continue;
      at[kept] = by * 4096 + bx; take[kept] = f; lst[kept] = share; kept++;
    }
    out.x1 = bw - 1; out.y1 = bh - 1; out.n = kept;
    out.at = at; out.take = take; out.least = lst;
    return out;
  }

  private shapes = new WeakMap<ShadowMask, Map<number, Shape>>();
  private shapeCells = 0;
  /**
   * The shape of silhouette `m`'s shadow thrown along (kx, ky), `blur` px soft, kept for as long as it is asked for
   * (a still lamp over a still thing: every frame). The throw is taken to 1/64 px per px and the softness to a quarter
   * px, steps too small to see, so a moving light reuses shapes too.
   */
  private shape(m: ShadowMask, kx: number, ky: number, depth: number, blur: number): Shape {
    const qx = Math.round(kx * 64), qy = Math.round(ky * 64), qb = Math.round(blur * 4), qd = Math.max(0, Math.min(63, Math.round(depth)));
    const key = (((qx + 128) * 256 + (qy + 128)) * 64 + qd) * 32 + qb;
    let by = this.shapes.get(m);
    const hit = by?.get(key);
    if (hit) return hit;
    kx = qx / 64; ky = qy / 64; blur = qb / 4;
    const Hh = throwHeight(m, qd), foot = m.ay - m.lift, sweep = footSweep(qd), pad = Math.ceil(blur) + 2;
    // the box the throw can reach, from the caster's anchor
    const ends = [0, Hh, foot + 0.5].map((hs) => { const z = Math.min(hs, Hh); return -m.lift - (hs - z) + z * ky; });
    const x0 = Math.floor(-m.ax + Math.min(0, Hh * kx)) - pad, x1 = Math.ceil(-m.ax + m.w + Math.max(0, Hh * kx)) + pad;
    const y0 = Math.floor(Math.min(...ends)) - sweep - pad, y1 = Math.ceil(Math.max(...ends)) + pad + 1;
    const w = x1 - x0, h = y1 - y0;
    const a = new Float32Array(w * h);
    this.throwMask(a, w, h, m, -x0, -y0, kx, ky, 1, qd, LAMP_FADE);
    if (blur > 0) this.soften(a, w, h, blur, (m.fx0 + m.fx1 + 1) / 2 - x0, -m.lift - y0, kx, ky, Hh);
    const out = { x0, y0, w, h, a };
    if (this.shapeCells > SHAPE_CACHE) { this.shapes = new WeakMap(); this.shapeCells = 0; by = undefined; }
    if (!by) { by = new Map(); this.shapes.set(m, by); }
    by.set(key, out);
    this.shapeCells += w * h;
    return out;
  }

  private sat = new Float64Array(0);
  /**
   * Soften a shape in place, as a light with some size to it does: a box blur whose reach grows from a third of
   * `blur` px at the foot (`fx`, `fy`), where a shadow is sharpest, to all of it at the tip. Each pixel reads its box
   * from a table of running sums, so the cost is the shape's area whatever the reach; a part of a px of reach blends
   * the boxes either side of it, so the softness changes without a step.
   */
  private soften(a: Float32Array, w: number, h: number, blur: number, fx: number, fy: number, kx: number, ky: number, Hh: number) {
    const sw = w + 1, cells = sw * (h + 1);
    if (this.sat.length < cells) this.sat = new Float64Array(cells * 2);
    const sat = this.sat;
    sat.fill(0, 0, sw);
    for (let y = 0; y < h; y++) {
      let run = 0;
      sat[(y + 1) * sw] = 0;
      for (let x = 0; x < w; x++) { run += a[y * w + x]; sat[(y + 1) * sw + x + 1] = sat[y * sw + x + 1] + run; }
    }
    const box = (x: number, y: number, r: number) => {
      const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1), ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1), side = 2 * r + 1;
      return (sat[yb * sw + xb] - sat[ya * sw + xb] - sat[yb * sw + xa] + sat[ya * sw + xa]) / (side * side);
    };
    const along = 1 / ((kx * kx + ky * ky) * Hh || 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = Math.min(1, Math.max(0, ((x + 0.5 - fx) * kx + (y + 0.5 - fy) * ky) * along));
      const r = blur * (0.35 + 0.65 * u), r0 = Math.floor(r), t = r - r0;
      let v = box(x, y, r0);
      if (t > 0) v += (box(x, y, r0 + 1) - v) * t;
      a[y * w + x] = v > 1 ? 1 : v > 1e-4 ? v : 0;
    }
  }

  /**
   * The sky's shadow of wall mass (house blocks, the town wall, a ruin's walls, the thicket's edge) on the ground
   * beside it, outdoors: each block of `height` px swept along the sun's offset. Per wall tile, row by row, the swept
   * square is one span (so a long shadow costs its area, not its length times the tile).
   */
  walls(grid: Uint8Array, aw: number, ah: number, shs: SkyShadow[], camX: number, camY: number, height: number, skip?: readonly BuildingBox[]) {
    const kMax = skyK(shs);
    if (kMax <= SKY_MIN) return;
    for (const sh of shs) this.wallsOf(grid, aw, ah, sh, sh.k / kMax, camX, camY, height, skip);
  }

  private wallsOf(grid: Uint8Array, aw: number, ah: number, sh: SkyShadow, scale: number, camX: number, camY: number, height: number, skip?: readonly BuildingBox[]) {
    const { W, H, sun } = this, kx = sh.kx, ky = sh.ky;
    const reachX = Math.ceil(Math.abs(kx) * height / TS) + 1, reachY = Math.ceil(Math.abs(ky) * height / TS) + 1;
    const tx0 = Math.max(0, Math.floor(camX / TS) - reachX), tx1 = Math.min(aw - 1, Math.floor((camX + W) / TS) + reachX);
    const ty0 = Math.max(0, Math.floor(camY / TS) - reachY), ty1 = Math.min(ah - 1, Math.floor((camY + H) / TS) + 1);
    const sx = kx > 0.002 ? 1 : kx < -0.002 ? -1 : 0, sy = ky > 0 ? 1 : -1;
    const mass = (x: number, y: number) => x >= 0 && y >= 0 && x < aw && y < ah && (isWallMassT(grid[y * aw + x]) || grid[y * aw + x] === T.THICKET);
    const reach = Math.hypot(kx, ky);
    const tall = fadeTable(height * reach, scale), low = fadeTable(height * 0.7 * reach, scale);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (!mass(tx, ty)) continue;
      // only the blocks on the side the shadow leaves from throw anything the others would not cover
      if (mass(tx, ty + sy) && (sx === 0 || (mass(tx + sx, ty) && mass(tx + sx, ty + sy)))) continue;
      // (a house throws its own shadow: buildings())
      if (skip && skip.length && inBuilding(skip, tx, ty)) continue;
      const thicket = grid[ty * aw + tx] === T.THICKET;
      const hgt = thicket ? height * 0.7 : height, fade = thicket ? low : tall, toStep = FADE_STEPS / hgt;
      const x0 = tx * TS - camX, y0 = ty * TS - camY, x1 = x0 + TS, y1 = y0 + TS;
      const yS = Math.max(0, Math.floor(Math.min(y0, y0 + ky * hgt))), yE = Math.min(H - 1, Math.ceil(Math.max(y1, y1 + ky * hgt)));
      for (let Y = yS; Y <= yE; Y++) {
        const yc = Y + 0.5;
        // the heights t (0..hgt) whose shifted square covers this row
        let tA = (yc - y1) / ky, tB = (yc - y0) / ky;
        if (tA > tB) { const s = tA; tA = tB; tB = s; }
        tA = Math.max(0, tA); tB = Math.min(hgt, tB);
        if (tA > tB) continue;
        const xa = Math.max(0, Math.floor(x0 + Math.min(kx * tA, kx * tB))), xb = Math.min(W - 1, Math.ceil(x1 + Math.max(kx * tA, kx * tB)) - 1);
        if (xa > xb) continue;
        // (how far along the throw a pixel lies: the least height whose shifted square covers it)
        const row = Y * W, edge = sx > 0 ? x1 : x0, per = sx === 0 ? 0 : 1 / kx;
        for (let X = xa; X <= xb; X++) {
          let t = (X + 0.5 - edge) * per;
          t = t < tA ? tA : t > tB ? tB : t;
          const val = fade[(t * toStep + 0.5) | 0];
          if (sun[row + X] < val) sun[row + X] = val;
        }
        this.any.sun = true;
      }
    }
  }

  // ---------------------------------------------------------------- the Epic preset's passes

  /** Surface normals of the frame's sprites, wall faces and roofs (x, y; -127..127), for Graphics > Surface relief. */
  nx = new Int8Array(0);
  ny = new Int8Array(0);
  /** The sky shadow each sprite pixel stands in: the wall and building shadow on the ground at its foot (0..1). */
  spr = new Float32Array(0);
  private colA = new Int32Array(0);

  /**
   * The shadows of houses. Traced (Graphics > Traced roof shadows): each house is its front, a box `eave` px tall,
   * and its roof, a prism rising from the eaves to the ridge (east-west, north-south or flat). Otherwise (`block`) it is
   * one box that many px tall. The shadow of a convex solid thrown along parallel rays is the convex hull of its corners
   * thrown, so each part is one convex polygon filled a span per row: the cost is the shadow's area, with no ray marched
   * per pixel. A house stands where it is painted: where a sloping roof's far corners fall short of the footprint
   * (`back`), the ground behind is not under it, and not in its shade.
   */
  buildings(boxes: readonly BuildingBox[], shs: SkyShadow[], camX: number, camY: number, block = 0) {
    const kMax = skyK(shs);
    if (kMax <= SKY_MIN) return;
    for (const sh of shs) for (const b of boxes) if (b.cast) this.houseShadow(b, sh.kx, sh.ky, sh.k / kMax, camX, camY, block);
  }

  private houseShadow(b: BuildingBox, kx: number, ky: number, scale: number, camX: number, camY: number, block: number) {
    const x0 = b.x - camX, x1 = x0 + b.w, y0 = b.y - camY, yF = y0 + b.rh, y1 = y0 + b.h, xm = (x0 + x1) / 2, yB = y0 + (b.back ?? 0);
    const P = HULL_PTS; let n = 0;
    const put = (x: number, y: number, z: number) => { P[n++] = x + kx * z; P[n++] = y + ky * z; };
    if (block > 0) {
      for (const z of [0, block]) { put(x0, yB, z); put(x1, yB, z); put(x0, y1, z); put(x1, y1, z); if (yB > y0) put(xm, y0, z); }
      this.fillHull(P, n, block, kx, ky, scale, x0, x1, y0, y1);
      return;
    }
    const tall = (b.eave + b.peak) / 2;
    // the front: a box as tall as the eaves
    put(x0, yF, 0); put(x1, yF, 0); put(x0, y1, 0); put(x1, y1, 0);
    put(x0, yF, b.eave); put(x1, yF, b.eave); put(x0, y1, b.eave); put(x1, y1, b.eave);
    this.fillHull(P, n, tall, kx, ky, scale, x0, x1, y0, y1);
    // the roof: its eaves, and the ridge where the slopes meet
    n = 0;
    put(x0, yB, 0); put(x1, yB, 0); put(x0, yF, 0); put(x1, yF, 0);
    put(x0, yB, b.eave); put(x1, yB, b.eave); put(x0, yF, b.eave); put(x1, yF, b.eave);
    if (!b.flat) {
      if (b.ns) { put(xm, y0, b.peak); put(xm, yF, b.peak); }
      else { put(x0, y0 + b.ridge, b.peak); put(x1, y0 + b.ridge, b.peak); }
    }
    this.fillHull(P, n, tall, kx, ky, scale, x0, x1, y0, y1);
  }

  /**
   * Fill the convex hull of `n / 2` points into the sun mask (max). It thins along the throw: a pixel's strength goes
   * by how far it lies from the house's footprint (`x0`..`y1`) along the shadow, against the height the house stands (`tall`).
   */
  private fillHull(P: Float64Array, n: number, tall: number, kx: number, ky: number, scale: number, x0: number, x1: number, y0: number, y1: number) {
    const { W, H, sun } = this;
    const m = convexHull(P, n);
    if (m < 3) return;
    let ymin = Infinity, ymax = -Infinity;
    for (let i = 0; i < m; i++) { const y = HULL_OUT[i * 2 + 1]; if (y < ymin) ymin = y; if (y > ymax) ymax = y; }
    const Y0 = Math.max(0, Math.ceil(ymin - 0.5)), Y1 = Math.min(H - 1, Math.floor(ymax - 0.5));
    if (Y0 > Y1) return;
    const fade = fadeTable(tall * Math.hypot(kx, ky), scale), toStep = FADE_STEPS / tall;
    const px = kx > 0.002 || kx < -0.002 ? 1 / kx : 0, py = ky > 0.002 || ky < -0.002 ? 1 / ky : 0;
    const ex = kx >= 0 ? x1 : x0, ey = ky >= 0 ? y1 : y0;
    for (let Y = Y0; Y <= Y1; Y++) {
      const yc = Y + 0.5;
      let xl = Infinity, xr = -Infinity;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        const ax = HULL_OUT[i * 2], ay = HULL_OUT[i * 2 + 1], bx = HULL_OUT[j * 2], by = HULL_OUT[j * 2 + 1];
        if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) {
          const x = ax + ((yc - ay) / (by - ay)) * (bx - ax);
          if (x < xl) xl = x; if (x > xr) xr = x;
        }
      }
      if (xl > xr) continue;
      const XA = Math.max(0, Math.ceil(xl - 0.5)), XB = Math.min(W - 1, Math.floor(xr - 0.5));
      if (XA > XB) continue;
      const row = Y * W, ty = Math.max(0, (yc - ey) * py);
      for (let X = XA; X <= XB; X++) {
        let t = (X + 0.5 - ex) * px;
        if (t < ty) t = ty;
        const val = fade[t >= tall ? FADE_STEPS : (t * toStep + 0.5) | 0];
        if (sun[row + X] < val) sun[row + X] = val;
      }
      this.any.sun = true;
    }
  }

  /**
   * One screen-space pass over the receiver map for what the Epic options read. Nothing is stamped per sprite, so it
   * holds for everything the frame drew, props, people, loose items and the golem alike, and sprites are never
   * mistaken for floor (what put shadows over objects and townsfolk in the old overhaul).
   *
   * `foot`: each sprite pixel takes the sky shadow that lies on the ground under the bottom of its own column of
   * sprite (call it after the walls and houses threw theirs, before the casters do). So the golem or a townsperson
   * walking into a house's shadow goes into the shade with it, top to toe, and nothing is ever darkened by its own
   * shadow or by the small shadow of something standing behind it.
   *
   * `relief`: surface normals. A sprite's are its own silhouette's bevel (rounded across each run of a row, the top
   * edge facing up, the lower body facing the viewer); a wall's face looks south and its top up; a house's front
   * looks south and its roof slopes toward its eaves (`roofs`: the houses in view).
   */
  surface(foot: boolean, relief: boolean, roofs: readonly BuildingBox[], camX: number, camY: number) {
    const { W, H, recv, sun } = this, n = W * H;
    if (foot) {
      if (this.spr.length !== n) this.spr = new Float32Array(n);
      const spr = this.spr;
      if (!this.any.sun) spr.fill(0);
      else {
        // bottom-up: a run of sprite pixels in a column takes the shadow on the ground just under its lowest pixel
        // (every pixel is written, so nothing needs clearing first)
        if (this.colA.length < W) this.colA = new Int32Array(W);
        const below = this.colA;
        below.fill(-1, 0, W);
        for (let y = H - 1; y >= 0; y--) {
          const row = y * W, g = Math.min(H - 1, y + 2) * W;
          for (let x = 0; x < W; x++) {
            const i = row + x;
            if (recv[i] !== RECV.sprite) { below[x] = -1; spr[i] = 0; continue; }
            if (below[x] < 0) below[x] = g + x;
            spr[i] = sun[below[x]];
          }
        }
      }
    }
    if (!relief) return;
    if (this.nx.length !== n) { this.nx = new Int8Array(n); this.ny = new Int8Array(n); }
    const nx = this.nx, ny = this.ny;
    if (this.colA.length < W) this.colA = new Int32Array(W);
    const top = this.colA;
    top.fill(0, 0, W);
    for (let y = 0; y < H; y++) {
      const row = y * W;
      let x = 0;
      while (x < W) {
        const r = recv[row + x];
        // (every pixel is written, so nothing needs clearing first)
        if (r === RECV.floor) { nx[row + x] = 0; ny[row + x] = 0; top[x] = 0; x++; continue; }
        if (r === RECV.face) { nx[row + x] = 0; ny[row + x] = 74; top[x] = 0; x++; continue; }
        if (r === RECV.top) { nx[row + x] = 0; ny[row + x] = -36; top[x] = 0; x++; continue; }
        // a run of sprite pixels along the row: rounded across it
        const a = x;
        while (x < W && recv[row + x] === RECV.sprite) x++;
        const b = x - 1, rw = b - a + 1, mid = (a + b) * 0.5, inv = rw > 1 ? 0.74 / Math.max(1.2, rw * 0.5) : 0;
        for (let u = a; u <= b; u++) {
          const i = row + u, d = top[u]++;
          let vx = (u - mid) * inv;
          vx = vx < -0.82 ? -0.82 : vx > 0.82 ? 0.82 : vx;
          // the top edge catches the light from above; lower down it faces the viewer more and more
          const vy = d === 0 ? -0.68 : d === 1 ? -0.36 : Math.min(0.42, -0.22 + Math.min(1, d / 22) * 0.64);
          nx[i] = (vx * 127) | 0; ny[i] = (vy * 127) | 0;
        }
      }
    }
    // the houses: their fronts face the street, their roofs slope away from the ridge
    for (const b of roofs) {
      const bx = b.x - camX, by = b.y - camY;
      // (out to the ends of its eaves)
      const ov = b.ov ?? 0, X0 = Math.max(0, Math.floor(bx - ov)), X1 = Math.min(W, Math.ceil(bx + b.w + ov)), Y0 = Math.max(0, Math.floor(by)), Y1 = Math.min(H, Math.ceil(by + b.h));
      for (let Y = Y0; Y < Y1; Y++) {
        const ly = Y - by, row = Y * W, front = ly >= b.rh;
        for (let X = X0; X < X1; X++) {
          const i = row + X;
          if (recv[i] === RECV.sprite || recv[i] === RECV.floor) continue;
          const lx = X - bx;
          if (front) { ny[i] = 76; nx[i] = lx < 3 ? -42 : lx >= b.w - 3 ? 42 : 0; }
          else if (b.flat) { nx[i] = 0; ny[i] = -24; }
          else if (b.ns) { nx[i] = lx < b.w / 2 ? -58 : 58; ny[i] = 18; }
          else { nx[i] = 0; ny[i] = ly < b.ridge ? -56 : 46; }
        }
      }
    }
  }
}

// ---------------------------------------------------------------- helpers of the throw

/** How much of silhouette `m`'s height is height (the rest is its top seen receding, `depth` px deep). */
const throwHeight = (m: ShadowMask, depth: number) => Math.max(2, m.top - Math.max(0, Math.min(depth, m.top - 2)));
/** How far back (px) the front rows of a throw are swept, for a thing `depth` px deep. */
const footSweep = (depth: number) => Math.round(Math.min(8, Math.max(0, depth)) * 0.7);

// ---------------------------------------------------------------- helpers of the Epic preset's passes

/** How much deeper the rich contact pools are than the old overhaul's (the compose scales the mask by `aoK`, 0.5..0.7). */
const RICH_POOL = 1.35;

/** A small precomputed patch of contact shadow, its origin relative to a caster's anchor. */
export interface Stamp { x0: number; y0: number; w: number; h: number; a: Float32Array }

const creases = new WeakMap<ShadowMask, Stamp | null>();
/**
 * The crease where a silhouette meets the floor: a little soft ellipse round every solid pixel of its lowest rows
 * (chair and table legs, a brazier's tripod, a barrel's rim, boots). Worked out once per silhouette.
 */
export function footCrease(m: ShadowMask): Stamp | null {
  if (creases.has(m)) return creases.get(m)!;
  const foot = m.ay - m.lift, ya = Math.max(0, foot - 4), yb = Math.min(m.h - 1, foot + 1);
  const x0 = -m.ax - 3, y0 = ya - m.ay - 1, w = m.w + 6, h = yb - ya + 1 + 4;
  const a = new Float32Array(w * h);
  let any = false;
  for (let y = ya; y <= yb; y++) for (let x = 0; x < m.w; x++) {
    if (!m.a[y * m.w + x]) continue;
    any = true;
    for (let oy = -1; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) {
      const d2 = ox * ox * 0.42 + oy * oy * 0.7;
      if (d2 > 5.2) continue;
      const v = 0.78 * (1 - d2 / 5.5), sx = x + ox + 3, sy = y - ya + oy + 1;
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      if (v > a[sy * w + sx]) a[sy * w + sx] = v;
    }
  }
  const st = any ? { x0, y0, w, h, a } : null;
  creases.set(m, st);
  return st;
}

/** A house as the shadow pass sees it (area px): the rect of its decal, its roof's depth and ridge, how tall it stands. */
export interface BuildingBox {
  x: number; y: number; w: number; h: number;
  /** Roof depth (px from the top of the rect to the top of the front), and the ridge's row (px from the top). */
  rh: number; ridge: number;
  ns: boolean; flat: boolean;
  /** Eave and ridge heights, px. */
  eave: number; peak: number;
  /** Throws a shadow (a timber frame going up does not). */
  cast: boolean;
  /** How far its roof hangs out past the footprint at the sides (px), and how far short of the footprint's top edge its far corners fall. */
  ov?: number; back?: number;
  /** What of its painting is house (art/houses). Absent: the tiles say. */
  shape?: HouseShape;
  /** Its footprint in tiles (walls() leaves these to buildings()). */
  tx0: number; ty0: number; tx1: number; ty1: number;
}

/** The houses whose decals reach the box (area px). */
export function buildingBoxes(decals: Parameters<typeof decalsNear>[0], x0: number, y0: number, x1: number, y1: number): BuildingBox[] {
  const out: BuildingBox[] = [];
  for (const di of decalsNear(decals, x0, y0, x1, y1)) {
    const dc = decals[di] as { kind: string; x: number; y: number; v?: number; w?: number; h?: number };
    if (dc.kind !== "building") continue;
    const b = BUILDINGS[dc.v ?? 0];
    const w = dc.w ?? (b ? b.w * TS : 0), h = dc.h ?? (b ? b.h * TS : 0);
    if (w <= 0 || h <= 0) continue;
    const rh = b ? roofH(b) : Math.max(16, h - 32), tower = b?.wall === "tower", shape = b && houseShape(b), ns = b?.ridge === "ns";
    out.push({
      x: dc.x, y: dc.y, w, h, rh, ridge: b ? ridgeY(b) : rh >> 1, ns, flat: b?.roof === "flat",
      eave: tower ? 44 : 28, peak: tower ? 48 : b?.roof === "flat" ? 28 : 42, cast: b?.wall !== "frame",
      ov: b && b.roof !== "flat" ? overhang(b) : 0, back: ns && shape ? shape.back[0] : 0, shape,
      tx0: Math.floor(dc.x / TS), ty0: Math.floor(dc.y / TS), tx1: Math.floor((dc.x + w - 1) / TS), ty1: Math.floor((dc.y + h - 1) / TS),
    });
  }
  return out;
}

function inBuilding(bs: readonly BuildingBox[], tx: number, ty: number): boolean {
  for (const b of bs) if (tx >= b.tx0 && tx <= b.tx1 && ty >= b.ty0 && ty <= b.ty1) return true;
  return false;
}

const HULL_PTS = new Float64Array(32);
const HULL_OUT = new Float64Array(40);
const HULL_IDX: number[] = [];
/** Monotone chain over `n / 2` points of `P` into HULL_OUT (counter-clockwise); returns the corner count. */
function convexHull(P: Float64Array, n: number): number {
  const k = n >> 1;
  HULL_IDX.length = 0;
  for (let i = 0; i < k; i++) HULL_IDX.push(i);
  HULL_IDX.sort((a, b) => P[a * 2] - P[b * 2] || P[a * 2 + 1] - P[b * 2 + 1]);
  const cross = (o: number, a: number, b: number) => (P[a * 2] - P[o * 2]) * (P[b * 2 + 1] - P[o * 2 + 1]) - (P[a * 2 + 1] - P[o * 2 + 1]) * (P[b * 2] - P[o * 2]);
  const hull: number[] = [];
  for (const i of HULL_IDX) { while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], i) <= 0) hull.pop(); hull.push(i); }
  const lower = hull.length + 1;
  for (let j = HULL_IDX.length - 2; j >= 0; j--) { const i = HULL_IDX[j]; while (hull.length >= lower && cross(hull[hull.length - 2], hull[hull.length - 1], i) <= 0) hull.pop(); hull.push(i); }
  hull.pop();
  for (let j = 0; j < hull.length; j++) { HULL_OUT[j * 2] = P[hull[j] * 2]; HULL_OUT[j * 2 + 1] = P[hull[j] * 2 + 1]; }
  return hull.length;
}

// ---------------------------------------------------------------- exact silhouettes of painted actors

const ACT_W = 64, ACT_H = 64, ACT_OX = 32, ACT_OY = 52;
const NOOP_CTX = { fillStyle: "", fillRect() {} } as unknown as CanvasRenderingContext2D;

/**
 * A pen that paints nothing: it hashes the rectangles a painter lays down (position and size, not colour), and keeps
 * them, so a pose seen before costs only the painter's own calls. Faint shadow colours (rgba black) are left out:
 * they are painted shadow, not the body.
 */
class MaskPen extends Pen {
  h1 = 0; h2 = 0; n = 0;
  rects = new Int16Array(4 * 256);
  constructor() { super(NOOP_CTX, false); }
  reset() { this.h1 = 0x811c9dc5; this.h2 = 0x01000193; this.n = 0; this.flip = false; }
  r(x: number, y: number, w: number, h: number, c: string) {
    if (w <= 0 || h <= 0) return;
    if (c.charCodeAt(0) === 114 /* r */ && (c.startsWith("rgba(0,0,0,") || c.startsWith("rgba(10,8,") || c.startsWith("rgba(8,6,"))) return;
    this.add(Math.round(this.X(x, w)), Math.round(this.oy + y), w, h);
  }
  g(x: number, y: number, w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    this.add(Math.round(this.X(x, w)), Math.round(this.oy + y), w, h);
  }
  private add(x: number, y: number, w: number, h: number) {
    for (const v of [x, y, w, h]) {
      this.h1 = Math.imul(this.h1 ^ (v & 0xffff), 16777619);
      this.h2 = Math.imul(this.h2 ^ ((v + 7919) & 0xffff), 2246822519) ^ (this.h2 >>> 13);
    }
    if (this.n * 4 + 4 > this.rects.length) { const r = new Int16Array(this.rects.length * 2); r.set(this.rects); this.rects = r; }
    const o = this.n * 4; this.rects[o] = x; this.rects[o + 1] = y; this.rects[o + 2] = w; this.rects[o + 3] = h; this.n++;
  }
  key() { return (this.h1 >>> 0) * 2097152 + ((this.h2 >>> 0) & 0x1fffff); }
}

const maskPen = new MaskPen();
const poseMasks = new Map<number, ShadowMask | null>();
/**
 * The exact silhouette of a painted body in its pose this frame (the golem, the guardian and the other NPCs, worker
 * golems, shopkeepers). `paint(p, x, y)` is the painter called as the renderer calls it. Cached by the hash of what
 * it paints, so a pose is rasterised once; the cache is bounded.
 */
export function paintedMask(paint: (p: Pen, x: number, y: number) => void): ShadowMask | null {
  const p = maskPen;
  p.reset();
  paint(p, ACT_OX, ACT_OY);
  if (!p.n) return null;
  const k = p.key();
  const hit = poseMasks.get(k);
  if (hit !== undefined) return hit;
  const a = new Uint8Array(ACT_W * ACT_H);
  for (let r = 0; r < p.n; r++) {
    const o = r * 4, x0 = Math.max(0, p.rects[o]), y0 = Math.max(0, p.rects[o + 1]);
    const x1 = Math.min(ACT_W, p.rects[o] + p.rects[o + 2]), y1 = Math.min(ACT_H, p.rects[o + 1] + p.rects[o + 3]);
    for (let y = y0; y < y1; y++) a.fill(1, y * ACT_W + x0, y * ACT_W + Math.max(x0, x1));
  }
  const m = buildMask(ACT_W, ACT_H, ACT_OX, ACT_OY, a);
  if (poseMasks.size > 2048) poseMasks.clear();
  poseMasks.set(k, m);
  return m;
}
