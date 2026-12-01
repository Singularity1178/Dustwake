// The GPU lighting pass (presentation only): the per-pixel work of the lighting and shadow engine, run as WebGL2
// shaders instead of loops over typed arrays. What the CPU engine does for every pixel of every frame, it does here:
//
//   the receiver map      floor / sprite / wall face / wall top                  (ShadowPass.receivers)
//   the lamps             every light's falloff and traced visibility, summed    (Lighting.accumulate)
//   sprites' shade        the building shadow at each sprite's foot, the relief  (ShadowPass.surface)
//   the bloom             the emissive layer quartered, blurred, the wide halo   (Lighting.bloomFrom)
//   the compose           ambient, sky / sun split, the three shadow masks, the  (Lighting.compose, composeFx,
//                         shoulder, the dithered bands, the vignette, the bloom   composeEpic)
//
// What it does NOT do is decide where shadows fall. Throwing each caster's silhouette along the sun and away from the
// lamps, the houses' hulls and the contact pools (ShadowPass.sky, lamps, walls, buildings, contact) is sparse work:
// it costs what the casters cover, not the screen. That stays in ShadowPass, the one implementation both engines
// share, and its three masks are handed over as float textures. So a shadow has the same shape whichever engine
// draws the frame.
//
// The world itself is still drawn with the 2D canvas (the scene and emissive layers); those canvases are uploaded as
// textures, so the frame no longer reads them back (three getImageData calls and one putImageData a frame are gone).
// The lit frame lands on this pass's own canvas and is copied onto the world canvas, where the vision overlay is
// drawn over it as before.
//
// The CPU engine is the fallback and the reference: it is used when there is no WebGL2 (or no float render targets),
// when the context is lost, when anything here throws, and in Node, where the snapshot tests hold it byte for byte.
// docs/view/gpu-lighting.md has the whole account; scripts/gpuCheck.mjs compares the two engines in a real browser.
import { TS, isWallMassT } from "../../content/tiles";
import { AO_BY_RECV, type Light } from "../../light";
import type { BuildingBox } from "../shadows";
import * as S from "./shaders";

type RGB3 = [number, number, number];

/** What the Epic options add to a frame (the CPU engine's EpicFx, less the buffers the shaders work out themselves). */
export interface GpuEpic {
  /** Outdoors: the ambient split into the sky's light and the sun's or moon's. */
  split: { sky: RGB3; dir: RGB3 } | null;
  /** How much of the light the building shadow at a sprite's foot takes. */
  sprK: number;
  /** The direction of the sun or moon across the ground. */
  sunDir: [number, number];
  /** The wide bloom halo. */
  wide: boolean;
  /** Sprites take the building shadow at their foot (`wallSun`: the sun mask as the walls and houses left it). */
  foot: boolean; wallSun: Float32Array | null;
  /** Surface relief, and the houses whose fronts and roofs it shapes. */
  relief: boolean; roofs: readonly BuildingBox[];
}

/** Enhanced lighting: the shadow masks (ShadowPass; `lamp` is four values a pixel, the others one) and their strengths. */
export interface GpuFx {
  /** The area's tiles (the receiver map reads the walls from them). */
  grid: Uint8Array; aw: number; ah: number;
  sun: Float32Array; lamp: Float32Array; ao: Float32Array;
  any: { sun: boolean; lamp: boolean; ao: boolean };
  sunK: number; lampK: number; aoK: number;
  /** Contact shadow by receiver (floor, sprite, face, top); absent: the full compose's. */
  aoBy?: Float32Array;
  bloomK: number; vignette: boolean;
  epic?: GpuEpic | null;
}

/** One frame for the GPU to light. */
export interface GpuFrame {
  W: number; H: number; camX: number; camY: number;
  /** The albedo and emissive layers (the host's 2D canvases). */
  scene: TexImageSource; emit: TexImageSource;
  lights: readonly Light[];
  /** Soft light blocking: a light reads its soft visibility (light.ts: lightOpts.soft). */
  soft: boolean;
  amb: RGB3; steps: number; gain: number;
  /** Absent: the classic compose. */
  fx?: GpuFx | null;
}

// ---------------------------------------------------------------- the pure parts (no GL: tested in Node)

/** Where a light's visibility grid sits in the atlas, and which trace of it was sent. */
interface Slot { gen: number; x: number; y: number; n: number; ver: number; vis: Float32Array | null }

/**
 * The atlas of the lights' traced visibility grids: one float texture, each light's `n` x `n` grid in a slot of its
 * own on a shelf. A grid is sent again only when its light is traced again (`ver`) or switches between its hard and
 * soft grid. When the atlas fills (the lights of a long walk), it is emptied and the lights in view are sent afresh.
 */
export class VisAtlas {
  gen = 1;
  private x = 0; private y = 0; private rowH = 0;
  private slots = new WeakMap<object, Slot>();
  constructor(readonly size: number) {}

  /** Empty the atlas: every slot is forgotten (a light is placed and sent again when it is next lit). */
  reset() { this.x = 0; this.y = 0; this.rowH = 0; this.gen++; }

  /**
   * The slot of `L`'s grid `vis`, sent through `upload` if the atlas does not hold this trace of it. Null: the atlas
   * is full (reset it and place the frame's lights again).
   */
  place(L: Light, vis: Float32Array, upload: (x: number, y: number, n: number, data: Float32Array) => void): { x: number; y: number } | null {
    const n = L.n, ver = (L as { ver?: number }).ver ?? 0;
    let s = this.slots.get(L);
    if (!s || s.gen !== this.gen || s.n !== n) {
      const at = this.alloc(n);
      if (!at) return null;
      s = { gen: this.gen, x: at.x, y: at.y, n, ver: -1, vis: null };
      this.slots.set(L, s);
    }
    if (s.ver !== ver || s.vis !== vis) { upload(s.x, s.y, n, vis); s.ver = ver; s.vis = vis; }
    return s;
  }

  private alloc(n: number): { x: number; y: number } | null {
    if (n > this.size) return null;
    if (this.x + n > this.size) { this.x = 0; this.y += this.rowH; this.rowH = 0; }
    if (this.y + n > this.size) return null;
    const at = { x: this.x, y: this.y };
    this.x += n;
    if (n > this.rowH) this.rowH = n;
    return at;
  }
}

/** Floats per light instance (see VS_LIGHT). */
export const LIGHT_STRIDE = 12;

/**
 * The lights that add to this view, packed for the light shader (LIGHT_STRIDE floats each), in the order given: the
 * same lights, culled by the same tests, as Lighting.accumulate sums. `slot(L, vis)` says where the light's grid is
 * in the atlas (null: full). Returns how many were packed, or -1 if the atlas filled.
 */
export function packLights(lights: readonly Light[], camX: number, camY: number, W: number, H: number, soft: boolean,
  slot: (L: Light, vis: Float32Array) => { x: number; y: number } | null, out: Float32Array): number {
  let n = 0;
  for (const L of lights) {
    const k = L.cur * (L.glow ?? 1) * (L.day ?? 1);
    if (!L.on || L.cur <= 0.01 || k <= 0.004) continue;
    const rad = L.rad;
    const x0 = Math.max(0, Math.floor(L.x - rad - camX)), x1 = Math.min(W - 1, Math.ceil(L.x + rad - camX));
    const y0 = Math.max(0, Math.floor(L.y - rad - camY)), y1 = Math.min(H - 1, Math.ceil(L.y + rad - camY));
    if (x0 > x1 || y0 > y1) continue;
    // (a light never traced has no grid: it adds nothing on the CPU either)
    if (L.n < 2 || L.vis.length < L.n * L.n) continue;
    const vis = soft && L.svis && L.svis.length === L.vis.length ? L.svis : L.vis;
    const at = slot(L, vis);
    if (!at) return -1;
    if ((n + 1) * LIGHT_STRIDE > out.length) return n;
    const o = n * LIGHT_STRIDE, lr = L.r * k, lg = L.g * k, lb = L.b * k;
    out[o] = L.x; out[o + 1] = L.y; out[o + 2] = rad; out[o + 3] = L.n;
    out[o + 4] = lr; out[o + 5] = lg; out[o + 6] = lb; out[o + 7] = lr + lg + lb;
    out[o + 8] = L.ox; out[o + 9] = L.oy; out[o + 10] = at.x; out[o + 11] = at.y;
    n++;
  }
  return n;
}

/** How many lights `packLights` would pack (to size its buffer). */
export const lightCapacity = (lights: readonly Light[]) => lights.length * LIGHT_STRIDE;

/**
 * The wall tiles of a window of the tile grid, as the receiver map reads them: 0 not wall mass, 2 a wall's face (the
 * tile below it is open), 3 a wall's top. `out` is `tw` x `th`, its first tile (tx0, ty0); tiles outside the area are 0.
 */
export function tileClasses(grid: Uint8Array, aw: number, ah: number, tx0: number, ty0: number, tw: number, th: number, out: Uint8Array) {
  for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
    const tx = tx0 + i, ty = ty0 + j;
    let v = 0;
    if (tx >= 0 && ty >= 0 && tx < aw && ty < ah && isWallMassT(grid[ty * aw + tx])) v = ty + 1 < ah && !isWallMassT(grid[(ty + 1) * aw + tx]) ? 2 : 3;
    out[j * tw + i] = v;
  }
}

// ---------------------------------------------------------------- the GL side

/** The texture unit each texture lives on (bound once; a pass's samplers point at the units it reads). */
const U = {
  scene: 0, emit: 1, ground: 2, recv: 3, light: 4, dir: 5, sun: 6, lamp: 7, ao: 8, surf: 9, bloom: 10, vis: 11,
  tiles: 12, wallSun: 13, blurSrc: 14, blurBase: 15, bloomA: 16, bloomB: 17, bloomC: 18,
} as const;

/** The side of the visibility atlas (texels): room for some five hundred of the largest lights. */
const ATLAS = 1024;
/** View sizes are rounded up to this for the buffers, so an eased zoom re-makes them a few times, not every frame. */
const GROW = 64;

interface Prog { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null }
interface CanvasTex { t: WebGLTexture; w: number; h: number }

export interface GpuInfo { renderer: string; float: "RGBA32F" | "RGBA16F"; software: boolean }

export class GpuLighting {
  /** The context is lost for now (the browser may give it back): the host lights on the CPU meanwhile. */
  lost = false;
  /** Something here failed for good: the host drops this pass and lights on the CPU. */
  broken = false;
  info: GpuInfo = { renderer: "", float: "RGBA16F", software: false };

  private floatFmt = 0; private floatType = 0;
  private capW = 0; private capH = 0;
  private W = 0; private H = 0;
  private atlas = new VisAtlas(ATLAS);
  private inst = new Float32Array(LIGHT_STRIDE * 64);
  private roofBuf = new Float32Array(8 * 16);
  private tilesBuf = new Uint8Array(0);
  /** Frames left on which GL's error flag is read (the first few after the buffers are made: it is not free). */
  private checks = 3;

  private tex!: Record<"recv" | "light" | "dir" | "surf" | "sun" | "lamp" | "ao" | "wallSun" | "bloomA" | "bloomB" | "bloomC" | "tiles" | "vis", WebGLTexture>;
  private cv!: Record<"scene" | "emit" | "ground", CanvasTex>;
  private fb!: Record<"recv" | "light" | "lightDir" | "surf" | "bloomA" | "bloomB" | "bloomC", WebGLFramebuffer>;
  private pr!: Record<"recv" | "light" | "lightDir" | "surf" | "roof" | "down" | "blur" | "fold" | "compose", Prog>;
  private vaoFull!: WebGLVertexArrayObject; private vaoLight!: WebGLVertexArrayObject; private vaoRoof!: WebGLVertexArrayObject;
  private bufLight!: WebGLBuffer; private bufRoof!: WebGLBuffer;

  private constructor(readonly canvas: HTMLCanvasElement, private gl: WebGL2RenderingContext) {
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
  }

  /**
   * A GPU lighting pass, or null where there cannot be one (no WebGL2, no float render targets, a shader that does
   * not compile, or Node). `allowSoftware`: take a software-rendered context too (the browser's fallback when there
   * is no usable graphics driver); without it, such a machine keeps the CPU engine, which is usually the faster there.
   */
  static create(allowSoftware: boolean): GpuLighting | null {
    if (typeof WebGL2RenderingContext === "undefined" || typeof document === "undefined") return null;
    let g: GpuLighting | null = null;
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2", {
        alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false,
        powerPreference: "high-performance", failIfMajorPerformanceCaveat: !allowSoftware,
      });
      if (!(gl instanceof WebGL2RenderingContext)) return null;
      g = new GpuLighting(canvas, gl);
      g.init();
      return g;
    } catch (e) {
      console.warn("[dustwake] GPU lighting is not available here; the CPU engine lights the world.", e);
      g?.dispose();
      return null;
    }
  }

  private onLost = (e: Event) => { e.preventDefault(); this.lost = true; };
  private onRestored = () => {
    try { this.init(); this.lost = false; } catch (e) { this.fail(e); }
  };

  private fail(e: unknown) {
    if (!this.broken) console.warn("[dustwake] GPU lighting failed; the CPU engine lights the world from here.", e);
    this.broken = true;
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.broken = true;
    try { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* already gone */ }
  }

  /** Wait for the GPU to finish what it was sent (timing only: a frame never needs it). */
  finish() { if (!this.lost && !this.broken) this.gl.finish(); }

  // ---- setup

  /** Everything a context needs, from nothing (a new context, or one the browser gave back). */
  private init() {
    const gl = this.gl;
    // light sums and the bloom need float render targets: 32-bit where they can be blended, else 16-bit
    const cbf = gl.getExtension("EXT_color_buffer_float"), half = gl.getExtension("EXT_color_buffer_half_float"), fblend = gl.getExtension("EXT_float_blend");
    const tries: [number, number, "RGBA32F" | "RGBA16F"][] = [];
    if (cbf && fblend) tries.push([gl.RGBA32F, gl.FLOAT, "RGBA32F"]);
    if (cbf || half) tries.push([gl.RGBA16F, gl.HALF_FLOAT, "RGBA16F"]);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DITHER); gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    this.floatFmt = 0;
    for (const [fmt, type, name] of tries) {
      if (!this.renderable(fmt, type)) continue;
      this.floatFmt = fmt; this.floatType = type; this.info.float = name;
      break;
    }
    if (!this.floatFmt) throw new Error("no float render target");
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    this.info.renderer = String((dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "");
    this.info.software = /swiftshader|llvmpipe|software|basic render/i.test(this.info.renderer);

    const P = (vs: string, fs: string, samplers: Record<string, number>) => this.program(vs, fs, samplers);
    this.pr = {
      recv: P(S.VS_FULL, S.FS_RECV, { uGround: U.ground, uScene: U.scene, uTiles: U.tiles }),
      light: P(S.VS_LIGHT, S.fsLight(false), { uVis: U.vis }),
      lightDir: P(S.VS_LIGHT, S.fsLight(true), { uVis: U.vis }),
      surf: P(S.VS_FULL, S.FS_SURF, { uRecv: U.recv, uWallSun: U.wallSun }),
      roof: P(S.VS_ROOF, S.FS_ROOF, { uRecv: U.recv }),
      down: P(S.VS_FULL, S.FS_BLOOM_DOWN, { uEmit: U.emit }),
      blur: P(S.VS_FULL, S.fsBlur(false), { uSrc: U.blurSrc }),
      fold: P(S.VS_FULL, S.fsBlur(true), { uSrc: U.blurSrc, uBase: U.blurBase }),
      compose: P(S.VS_FULL, S.FS_COMPOSE, { uScene: U.scene, uEmit: U.emit, uLight: U.light, uDir: U.dir, uRecv: U.recv, uSun: U.sun, uLamp: U.lamp, uAo: U.ao, uSurf: U.surf, uBloom: U.bloom }),
    };

    // geometry: one triangle over the target; a unit quad drawn once per light and per house
    const buf = (data: Float32Array | null) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
    this.vaoFull = gl.createVertexArray()!;
    gl.bindVertexArray(this.vaoFull);
    buf(new Float32Array([-1, -1, 3, -1, -1, 3]));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const quad = buf(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
    const instanced = (per: number, attrs: number): [WebGLVertexArrayObject, WebGLBuffer] => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const b = buf(null);
      for (let a = 0; a < attrs; a++) {
        gl.enableVertexAttribArray(1 + a);
        gl.vertexAttribPointer(1 + a, 4, gl.FLOAT, false, per * 4, a * 16);
        gl.vertexAttribDivisor(1 + a, 1);
      }
      return [vao, b];
    };
    [this.vaoLight, this.bufLight] = instanced(LIGHT_STRIDE, 3);
    [this.vaoRoof, this.bufRoof] = instanced(8, 2);
    gl.bindVertexArray(null);

    const names = ["recv", "light", "dir", "surf", "sun", "lamp", "ao", "wallSun", "bloomA", "bloomB", "bloomC", "tiles", "vis"] as const;
    this.tex = Object.fromEntries(names.map((n) => [n, this.texture(U[n])])) as typeof this.tex;
    this.cv = { scene: { t: this.texture(U.scene), w: 0, h: 0 }, emit: { t: this.texture(U.emit), w: 0, h: 0 }, ground: { t: this.texture(U.ground), w: 0, h: 0 } };
    gl.activeTexture(gl.TEXTURE0 + U.vis);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, ATLAS, ATLAS, 0, gl.RED, gl.FLOAT, null);
    this.atlas.reset();

    const fbo = (...t: WebGLTexture[]) => {
      const f = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      t.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0));
      gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      return f;
    };
    const T = this.tex;
    this.fb = { recv: fbo(T.recv), light: fbo(T.light), lightDir: fbo(T.light, T.dir), surf: fbo(T.surf), bloomA: fbo(T.bloomA), bloomB: fbo(T.bloomB), bloomC: fbo(T.bloomC) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.capW = 0; this.capH = 0;
  }

  /** Can a texture of this float format be drawn into? */
  private renderable(fmt: number, type: number): boolean {
    const gl = this.gl, t = gl.createTexture(), f = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0 + 31);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt, 4, 4, 0, gl.RGBA, type, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(f); gl.deleteTexture(t);
    return ok;
  }

  /** A texture bound to its unit for good: read a pixel at a time, never filtered, never wrapped. */
  private texture(unit: number): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private program(vs: string, fs: string, samplers: Record<string, number>): Prog {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(s)}\n${src}`);
      return s;
    };
    const p = gl.createProgram()!, a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`program: ${gl.getProgramInfoLog(p)}`);
    gl.deleteShader(a); gl.deleteShader(b);
    const locs = new Map<string, WebGLUniformLocation | null>();
    const u = (name: string) => { let l = locs.get(name); if (l === undefined) { l = gl.getUniformLocation(p, name); locs.set(name, l); } return l; };
    gl.useProgram(p);
    for (const [name, unit] of Object.entries(samplers)) gl.uniform1i(u(name), unit);
    return { p, u };
  }

  /** Buffers for a `W` x `H` view: they only ever grow (the passes draw into, and read, the corner in use). */
  private ensure(W: number, H: number) {
    if (W <= this.capW && H <= this.capH) return;
    const gl = this.gl;
    const cw = Math.max(this.capW, Math.ceil(W / GROW) * GROW), ch = Math.max(this.capH, Math.ceil(H / GROW) * GROW);
    this.canvas.width = cw; this.canvas.height = ch;
    const alloc = (unit: number, internal: number, w: number, h: number, format: number, type: number) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
    };
    alloc(U.recv, gl.R8, cw, ch, gl.RED, gl.UNSIGNED_BYTE);
    for (const u of [U.light, U.dir, U.surf]) alloc(u, this.floatFmt, cw, ch, gl.RGBA, this.floatType);
    for (const u of [U.sun, U.ao, U.wallSun]) alloc(u, gl.R32F, cw, ch, gl.RED, gl.FLOAT);
    alloc(U.lamp, gl.RGBA32F, cw, ch, gl.RGBA, gl.FLOAT);
    const bcapW = Math.max(2, ((cw + 2) >> 2) + 1), bcapH = Math.max(2, ((ch + 2) >> 2) + 1);
    for (const u of [U.bloomA, U.bloomB, U.bloomC]) alloc(u, this.floatFmt, bcapW, bcapH, gl.RGBA, this.floatType);
    alloc(U.tiles, gl.R8, Math.ceil(cw / TS) + 1, Math.ceil(ch / TS) + 1, gl.RED, gl.UNSIGNED_BYTE);
    for (const f of Object.values(this.fb)) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error("framebuffer incomplete");
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.capW = cw; this.capH = ch;
    this.checks = 3;
  }

  /** Send one of the host's canvases as a texture (its storage is re-made only when the canvas changes size). */
  private upload(c: CanvasTex, unit: number, src: TexImageSource) {
    const gl = this.gl, w = (src as { width: number }).width, h = (src as { height: number }).height;
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (c.w !== w || c.h !== h) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src); c.w = w; c.h = h; }
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }

  private mask(unit: number, W: number, H: number, data: Float32Array, format: number = this.gl.RED) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, format, gl.FLOAT, data, 0);
  }

  // ---- the frame

  /**
   * Keep the scene as it is now: the ground, before anything stands on it. The receiver map tells floor from sprite
   * by what changed since (the CPU engine reads the canvas back for this; here it is a copy on the GPU).
   */
  keepGround(scene: TexImageSource): boolean {
    if (this.broken || this.lost) return false;
    try { this.upload(this.cv.ground, U.ground, scene); return true; } catch (e) { this.fail(e); return false; }
  }

  /** Light the frame onto this pass's canvas. False: it could not (the host lights this frame on the CPU). */
  render(f: GpuFrame): boolean {
    const gl = this.gl;
    if (this.broken || this.lost) return false;
    // (found lost before the browser's event says so: the host must not send this pass the frame again)
    if (gl.isContextLost()) { this.lost = true; return false; }
    try {
      this.draw(f);
      if (this.checks > 0) {
        this.checks--;
        const err = gl.getError();
        if (err !== gl.NO_ERROR && err !== gl.CONTEXT_LOST_WEBGL) throw new Error(`GL error 0x${err.toString(16)}`);
      }
    } catch (e) { this.fail(e); return false; }
    if (gl.isContextLost()) { this.lost = true; return false; }
    return true;
  }

  /** Copy the lit frame onto the world canvas (all of it, whatever the context's state was left as). */
  blit(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "copy";
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.canvas, 0, this.canvas.height - this.H, this.W, this.H, 0, 0, this.W, this.H);
    ctx.restore();
  }

  private full(p: Prog, target: WebGLFramebuffer | null, w: number, h: number) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p.p);
    gl.bindVertexArray(this.vaoFull);
  }

  private draw(f: GpuFrame) {
    const gl = this.gl, { W, H, camX, camY } = f, fx = f.fx ?? null, epic = fx?.epic ?? null;
    this.ensure(W, H);
    this.W = W; this.H = H;
    this.upload(this.cv.scene, U.scene, f.scene);
    this.upload(this.cv.emit, U.emit, f.emit);

    // ---- the lamps: every light's quad, added into the light sum
    if (this.inst.length < lightCapacity(f.lights)) this.inst = new Float32Array(lightCapacity(f.lights) * 2);
    const send = (x: number, y: number, n: number, data: Float32Array) => {
      gl.activeTexture(gl.TEXTURE0 + U.vis);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, n, n, gl.RED, gl.FLOAT, data, 0);
    };
    const slot = (L: Light, vis: Float32Array) => this.atlas.place(L, vis, send);
    let count = packLights(f.lights, camX, camY, W, H, f.soft, slot, this.inst);
    if (count < 0) { this.atlas.reset(); count = packLights(f.lights, camX, camY, W, H, f.soft, slot, this.inst); }
    if (count < 0) throw new Error("the lights in view do not fit the visibility atlas");
    const dir = !!epic?.relief, pl = dir ? this.pr.lightDir : this.pr.light;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dir ? this.fb.lightDir : this.fb.light);
    gl.viewport(0, 0, W, H);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (count > 0) {
      gl.useProgram(pl.p);
      gl.uniform2f(pl.u("uCam"), camX, camY);
      gl.uniform2f(pl.u("uView"), W, H);
      gl.bindVertexArray(this.vaoLight);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufLight);
      gl.bufferData(gl.ARRAY_BUFFER, this.inst, gl.DYNAMIC_DRAW, 0, count * LIGHT_STRIDE);
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.disable(gl.BLEND);
    }

    let bw = 0, bh = 0, bloom = false;
    if (fx) {
      // ---- the receiver map
      const tw = Math.ceil(W / TS) + 1, th = Math.ceil(H / TS) + 1, tx0 = Math.floor(camX / TS), ty0 = Math.floor(camY / TS);
      if (this.tilesBuf.length !== tw * th) this.tilesBuf = new Uint8Array(tw * th);
      tileClasses(fx.grid, fx.aw, fx.ah, tx0, ty0, tw, th, this.tilesBuf);
      gl.activeTexture(gl.TEXTURE0 + U.tiles);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, tw, th, gl.RED, gl.UNSIGNED_BYTE, this.tilesBuf, 0);
      const pr = this.pr.recv;
      this.full(pr, this.fb.recv, W, H);
      gl.uniform2i(pr.u("uCam"), camX, camY);
      gl.uniform2i(pr.u("uTileOrg"), tx0, ty0);
      gl.uniform2i(pr.u("uTileSize"), tw, th);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // ---- the shadow masks (ShadowPass rasterised them; only those that hold a shadow are sent)
      if (fx.any.sun) this.mask(U.sun, W, H, fx.sun);
      if (fx.any.lamp) this.mask(U.lamp, W, H, fx.lamp, gl.RGBA);
      if (fx.any.ao) this.mask(U.ao, W, H, fx.ao);

      // ---- the sprites' building shadow and the relief
      const foot = !!epic && epic.foot && !!epic.wallSun && fx.any.sun, relief = !!epic?.relief;
      if (foot || relief) {
        if (foot) this.mask(U.wallSun, W, H, epic!.wallSun!);
        const ps = this.pr.surf;
        this.full(ps, this.fb.surf, W, H);
        gl.uniform2i(ps.u("uSize"), W, H);
        gl.uniform1i(ps.u("uFoot"), foot ? 1 : 0);
        gl.uniform1i(ps.u("uRelief"), relief ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const roofs = relief ? epic!.roofs : [];
        if (roofs.length) {
          if (this.roofBuf.length < roofs.length * 8) this.roofBuf = new Float32Array(roofs.length * 16);
          const rb = this.roofBuf;
          roofs.forEach((b, i) => {
            const o = i * 8;
            rb[o] = b.x - camX; rb[o + 1] = b.y - camY; rb[o + 2] = b.w; rb[o + 3] = b.h;
            rb[o + 4] = b.rh; rb[o + 5] = b.ridge; rb[o + 6] = b.ns ? 1 : 0; rb[o + 7] = b.flat ? 1 : 0;
          });
          const pf = this.pr.roof;
          gl.useProgram(pf.p);
          gl.uniform2f(pf.u("uView"), W, H);
          gl.bindVertexArray(this.vaoRoof);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.bufRoof);
          gl.bufferData(gl.ARRAY_BUFFER, rb, gl.DYNAMIC_DRAW, 0, roofs.length * 8);
          // (the normal only: the shade the pass above wrote into the first channel stays)
          gl.colorMask(false, true, true, false);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, roofs.length);
          gl.colorMask(true, true, true, true);
        }
      }

      // ---- the bloom: quartered, blurred, and (wide) blurred twice more and laid into the tight halo
      if (fx.bloomK > 0) {
        bloom = true;
        bw = Math.max(2, ((W + 2) >> 2) + 1); bh = Math.max(2, ((H + 2) >> 2) + 1);
        const pd = this.pr.down;
        this.full(pd, this.fb.bloomA, bw, bh);
        gl.uniform2i(pd.u("uSize"), W, H);
        gl.uniform2i(pd.u("uCam"), camX, camY);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const T = this.tex, F = this.fb;
        const blur = (src: WebGLTexture, dst: WebGLFramebuffer, dx: number, dy: number, k: number, base?: WebGLTexture) => {
          const p = base ? this.pr.fold : this.pr.blur;
          this.full(p, dst, bw, bh);
          gl.activeTexture(gl.TEXTURE0 + U.blurSrc); gl.bindTexture(gl.TEXTURE_2D, src);
          if (base) { gl.activeTexture(gl.TEXTURE0 + U.blurBase); gl.bindTexture(gl.TEXTURE_2D, base); }
          gl.uniform2i(p.u("uBSize"), bw, bh);
          gl.uniform2i(p.u("uStep"), dx, dy);
          gl.uniform1f(p.u("uK"), k);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        // (the first pass also averages the 16 samples of each 4x4 cell: 1 / (5 * 4 * 4))
        blur(T.bloomA, F.bloomB, 1, 0, 1 / 80);
        blur(T.bloomB, F.bloomA, 0, 1, 1 / 5);
        let out = T.bloomA;
        if (epic?.wide) {
          blur(T.bloomA, F.bloomB, 1, 0, 1 / 5);
          blur(T.bloomB, F.bloomC, 0, 1, 1 / 5);
          blur(T.bloomC, F.bloomB, 1, 0, 1 / 5);
          blur(T.bloomB, F.bloomC, 0, 1, 1 / 5, T.bloomA);
          out = T.bloomC;
          // (the fold's inputs let go, so neither is bound where a later pass draws into it)
          gl.activeTexture(gl.TEXTURE0 + U.blurBase); gl.bindTexture(gl.TEXTURE_2D, null);
        }
        gl.activeTexture(gl.TEXTURE0 + U.blurSrc); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0 + U.bloom); gl.bindTexture(gl.TEXTURE_2D, out);
      }
    }

    // ---- the compose, onto the canvas
    const pc = this.pr.compose, u = pc.u;
    this.full(pc, null, W, H);
    gl.uniform2i(u("uSize"), W, H);
    gl.uniform2i(u("uBSize"), bw, bh);
    gl.uniform2i(u("uCam"), camX, camY);
    gl.uniform1i(u("uFlip"), 1);
    gl.uniform1i(u("uMode"), fx ? 1 : 0);
    gl.uniform3f(u("uAmb"), f.amb[0], f.amb[1], f.amb[2]);
    gl.uniform1f(u("uSteps"), f.steps);
    gl.uniform1f(u("uGain"), f.gain);
    if (fx) {
      const hasSun = fx.any.sun, split = epic?.split ?? null, aoBy = fx.aoBy ?? AO_BY_RECV;
      gl.uniform1i(u("uHasSun"), hasSun ? 1 : 0);
      gl.uniform1i(u("uHasLamp"), fx.any.lamp ? 1 : 0);
      gl.uniform1i(u("uHasAo"), fx.any.ao ? 1 : 0);
      gl.uniform1i(u("uHasSpr"), epic && epic.foot && epic.wallSun && hasSun ? 1 : 0);
      gl.uniform1i(u("uHasNorm"), epic?.relief ? 1 : 0);
      gl.uniform1i(u("uHasBloom"), bloom ? 1 : 0);
      gl.uniform1i(u("uVignette"), fx.vignette ? 1 : 0);
      gl.uniform1i(u("uSplit"), split ? 1 : 0);
      gl.uniform1f(u("uSunK"), fx.sunK);
      gl.uniform1f(u("uLampK"), fx.lampK);
      gl.uniform1f(u("uAoK"), fx.aoK);
      gl.uniform1f(u("uSprK"), epic?.sprK ?? 0);
      gl.uniform1f(u("uBloomK"), fx.bloomK);
      gl.uniform4f(u("uAoBy"), aoBy[0], aoBy[1], aoBy[2], aoBy[3]);
      gl.uniform2f(u("uSunDir"), epic?.sunDir[0] ?? 0, epic?.sunDir[1] ?? 0);
      if (split) { gl.uniform3f(u("uSky"), split.sky[0], split.sky[1], split.sky[2]); gl.uniform3f(u("uDirect"), split.dir[0], split.dir[1], split.dir[2]); }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
