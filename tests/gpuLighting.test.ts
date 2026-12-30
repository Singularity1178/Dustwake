// The GPU lighting pass (docs/view/gpu-lighting.md; src/game/view/gpu/). Node has no WebGL, so what a shader draws is
// compared with the CPU engine in a real browser (scripts/gpuCheck.mjs). Here, what does not need a graphics card:
//   - the fallback: with no WebGL2 the CPU engine lights the world whatever the setting says; a context that is lost
//     has the same frame lit on the CPU and takes over again when the browser gives it back; a GL error drops the
//     pass for good. (A scripted stand-in for WebGL2 plays the browser.)
//   - every preset's frame goes through the pass's own code without a throw;
//   - the data the shaders are fed: the lights packed for the light shader add up to what Lighting.accumulate sums
//     (worked through the shader's formula in software), and the ground classes handed to the receiver shader
//     are the ones ShadowPass.receivers reads;
//   - the option: registered, a choice of machine and not of look (no preset sets it);
//   - the shaders are cut from the engine's own constants.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { createWorld, player, setFlag } from "../src/game/world/world";
import { teleportTo } from "../src/game/sim/debug";
import { advanceDayTo } from "../src/game/sim/daytime";
import { FLAGS } from "../src/game/content/flags";
import { OVERWORLD_ID, SITE_AT } from "../src/game/content/places";
import { Settings, settingDef, GRAPHICS_PRESETS, GRAPHICS_PRESET_KEYS } from "../src/game/ui/settings";
import { gfx, GFX_DEFAULTS, applyGfx } from "../src/game/view/gfx";
import { computeVis, makeLight, lightOpts, Lighting, BAYER, BLOOM_KNEE, BLOOM_CAP, type Light } from "../src/game/light";
import { T, TS } from "../src/game/content/tiles";
import { ShadowPass } from "../src/game/view/shadows";
import { VisAtlas, packLights, LIGHT_STRIDE } from "../src/game/view/gpu/gpuLighting";
import * as S from "../src/game/view/gpu/shaders";
import { slow } from "./support/slow";

/* eslint-disable @typescript-eslint/no-explicit-any */
const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");

/** A host standing in Westwake's market square (houses, lamps, stalls, folk: every pass has work), or where a new world starts. */
function host(westwake = false, hour = 12) {
  const g = new Game(canvas(), canvas());
  const w = createWorld(61);
  if (westwake) {
    setFlag(w, FLAGS.golemEye); setFlag(w, FLAGS.golemArm); setFlag(w, FLAGS.tutorialDone);
    assert.ok(teleportTo(w, player(w), OVERWORLD_ID, (52 + SITE_AT.westwake.x) * TS + 8, (43 + SITE_AT.westwake.y) * TS + 8));
  }
  g.resume(w);
  if (westwake) advanceDayTo(w, hour);
  return g;
}
/** One frame of the world; the engine that lit it. */
const frame = (g: Game) => { g.update(1 / 60); g.renderer.renderWorld(); return g.renderer.backend; };

// ---------------------------------------------------------------- a scripted stand-in for WebGL2

interface GlState {
  /** The browser hands out a context. */
  available: boolean;
  lost: boolean; error: number;
  calls: Map<string, number>;
  /** The attributes each context was asked for. */
  attrs: Record<string, unknown>[];
  listeners: Map<string, ((e: unknown) => void)[]>;
}
const gl: GlState = { available: true, lost: false, error: 0, calls: new Map(), attrs: [], listeners: new Map() };
class FakeGL2 {}

/** Every constant a distinct number, every query a plausible answer, every other call counted and ignored. */
function fakeGl(st: GlState): unknown {
  const consts = new Map<string, number>();
  return new Proxy(Object.create(FakeGL2.prototype), {
    get(_t, key) {
      if (typeof key !== "string") return undefined;
      switch (key) {
        case "NO_ERROR": return 0;
        case "FRAMEBUFFER_COMPLETE": return 36053;
        case "isContextLost": return () => st.lost;
        case "getError": return () => st.error;
        case "checkFramebufferStatus": return () => 36053;
        case "getExtension": return () => ({});
        case "getShaderParameter": case "getProgramParameter": return () => true;
        case "getParameter": return () => "Fake GL";
        case "getUniformLocation": return (_p: unknown, name: string) => ({ name });
      }
      if (/^[A-Z0-9_]+$/.test(key)) { let v = consts.get(key); if (v === undefined) { v = 1000 + consts.size * 64; consts.set(key, v); } return v; }
      if (key.startsWith("create")) return () => ({});
      return () => { st.calls.set(key, (st.calls.get(key) ?? 0) + 1); };
    },
  });
}

let installed = false;
/** Give the browser its WebGL2, once: every test that needs it asks, so each passes whether or not the ones before ran. */
function installFakeWebGL(st: GlState) {
  if (installed) return;
  installed = true;
  (globalThis as any).WebGL2RenderingContext = FakeGL2;
  const doc = (globalThis as any).document, make = doc.createElement;
  doc.createElement = (tag: string) => {
    const c = make(tag), get2d = c.getContext.bind(c);
    let ctx3: unknown = null;
    c.getContext = (type?: string, attrs?: Record<string, unknown>) => {
      if (type !== "webgl2") { const ctx = get2d(); ctx.setTransform ??= () => {}; return ctx; }
      st.attrs.push(attrs ?? {});
      if (!st.available) return null;
      return (ctx3 ??= fakeGl(st));
    };
    c.addEventListener = (name: string, f: (e: unknown) => void) => { st.listeners.set(name, [...(st.listeners.get(name) ?? []), f]); };
    c.removeEventListener = () => {};
    return c;
  };
}
const fire = (name: string) => { for (const f of gl.listeners.get(name) ?? []) f({ preventDefault() {} }); };

// ---------------------------------------------------------------- the fallback

test("Node has no WebGL2: the CPU engine lights the world whatever the Renderer option says", () => {
  assert.equal(typeof (globalThis as any).WebGL2RenderingContext, "undefined");
  const g = host();
  assert.equal(gfx.renderer, "auto");
  assert.equal(frame(g), "cpu");
  g.settings.set("gfxRenderer", "gpu");
  assert.equal(gfx.renderer, "gpu", "the option reaches the renderer");
  assert.equal(frame(g), "cpu", "asked for, but there is none: the CPU engine");
  assert.equal(g.renderer.gpuInfo().gpu, null);
  assert.ok(g.notes.history.some((n) => n.key === "gpu" && n.level === "warn"), "and the player who asked for the GPU is told");
  const said = g.notes.history.length;
  for (let i = 0; i < 3; i++) frame(g);
  assert.equal(g.notes.history.length, said, "told once, not every frame");
  g.settings.set("gfxRenderer", "auto");
});

slow("with a WebGL2 the GPU pass lights every preset's frame, by day and by night, and Auto asks for real hardware only", () => {
  installFakeWebGL(gl);
  for (const hour of [12, 23]) for (const p of GRAPHICS_PRESETS) {
    gl.calls.clear();
    const g = host(true, hour);
    g.settings.applyGraphicsPreset(p.id);
    g.setZoom(2);
    assert.equal(frame(g), "gpu", `${p.id} at ${hour}h`);
    // a smaller view after a larger one: the pass keeps its buffers and draws into their corner
    g.setZoom(1);
    assert.equal(frame(g), "gpu", `${p.id} at ${hour}h, zoomed in`);
    assert.ok((gl.calls.get("drawArrays") ?? 0) >= 2, `${p.id}: the compose ran`);
    assert.ok((gl.calls.get("texSubImage2D") ?? 0) + (gl.calls.get("texImage2D") ?? 0) > 0, `${p.id}: the scene was sent`);
    if (hour === 23) assert.ok((gl.calls.get("drawArraysInstanced") ?? 0) >= 2, `${p.id}: the lamps were drawn`);
    assert.equal(g.renderer.gpuInfo().gpu?.float, "RGBA32F");
  }
  assert.equal(gl.attrs[0].failIfMajorPerformanceCaveat, true, "Auto does not take a software-rendered context");
  assert.equal(gl.attrs[0].alpha, false);
});

test("Renderer: CPU never asks for a context", () => {
  installFakeWebGL(gl);
  const g = host();
  g.settings.set("gfxRenderer", "cpu");
  const asked = gl.attrs.length;
  for (let i = 0; i < 3; i++) assert.equal(frame(g), "cpu");
  assert.equal(gl.attrs.length, asked);
  g.settings.set("gfxRenderer", "auto");
  assert.equal(frame(g), "gpu", "and Auto takes the GPU again");
});

test("a lost context: the same frame is lit on the CPU, and the GPU takes over again when the browser gives it back", () => {
  installFakeWebGL(gl);
  gl.listeners.clear();
  const g = host(true, 23);
  assert.equal(frame(g), "gpu");
  gl.lost = true;
  assert.equal(frame(g), "cpu", "found lost in the middle of a frame: that frame still gets lit");
  fire("webglcontextlost");
  assert.equal(frame(g), "cpu");
  assert.equal(g.renderer.gpuInfo().gpu?.float, "RGBA32F", "the pass is kept for when the context comes back");
  gl.lost = false;
  fire("webglcontextrestored");
  assert.equal(frame(g), "gpu");
});

test("a GL error drops the pass for good; asking for the GPU outright tries once more, with software allowed", () => {
  installFakeWebGL(gl);
  const g = host(true, 23);
  gl.error = 0x502;
  assert.equal(frame(g), "cpu", "the frame that raised the error is lit on the CPU");
  gl.error = 0;
  const asked = gl.attrs.length;
  for (let i = 0; i < 3; i++) assert.equal(frame(g), "cpu");
  assert.equal(gl.attrs.length, asked, "Auto does not keep trying");
  g.settings.set("gfxRenderer", "gpu");
  assert.equal(frame(g), "gpu");
  assert.equal(gl.attrs[gl.attrs.length - 1].failIfMajorPerformanceCaveat, false);
  // a browser that refuses: the CPU engine, and no more asking
  const h = host();
  gl.available = false;
  assert.equal(frame(h), "cpu");
  const n = gl.attrs.length;
  assert.equal(frame(h), "cpu");
  assert.equal(gl.attrs.length, n);
  gl.available = true;
  g.settings.set("gfxRenderer", "auto");
});

// ---------------------------------------------------------------- the option

test("the Renderer option: on the Lighting page, Auto by default, and no preset sets it", () => {
  const d = settingDef("gfxRenderer")!;
  assert.ok(d, "registered");
  assert.equal(d.section, "graphics"); assert.equal(d.group, "light"); assert.equal(d.def, "auto");
  assert.deepEqual(d.options!.map((o) => o.value), ["auto", "gpu", "cpu"]);
  assert.ok(!GRAPHICS_PRESET_KEYS.includes("gfxRenderer"), "which engine draws is the machine's business, not a look's");
  assert.equal(GFX_DEFAULTS.renderer, "auto");
  const s = new Settings(null);
  s.set("gfxRenderer", "cpu");
  for (const p of GRAPHICS_PRESETS) {
    s.applyGraphicsPreset(p.id);
    assert.equal(s.str("gfxRenderer"), "cpu", `${p.id} leaves it`);
    assert.equal(s.graphicsPreset(), p.id, `${p.id} still reads as itself`);
  }
  applyGfx(s);
  assert.equal(gfx.renderer, "cpu");
  s.resetGraphics();
  applyGfx(s);
  assert.equal(gfx.renderer, "auto");
});

// ---------------------------------------------------------------- the data the shaders are fed

const area = (w: number, h: number) => ({ grid: new Uint8Array(w * h).fill(T.FLOOR), w, h, tvar: new Uint8Array(w * h) });

test("the visibility atlas: a slot per light, sent again only when the light is traced again, emptied when full", () => {
  const a = area(24, 16), at = new VisAtlas(64);
  const sent: [number, number, number][] = [];
  const up = (x: number, y: number, n: number) => { sent.push([x, y, n]); };
  const L1 = makeLight(100, 100, 40, [1, 1, 1], 1, 0), L2 = makeLight(200, 100, 40, [1, 1, 1], 1, 0);
  computeVis(L1, a); computeVis(L2, a);
  const n = L1.n;
  const s1 = at.place(L1, up)!, s2 = at.place(L2, up)!;
  assert.deepEqual([s1.x, s1.y], [0, 0]);
  assert.deepEqual([s2.x, s2.y], [n, 0], "side by side on the shelf");
  assert.equal(sent.length, 2);
  at.place(L1, up);
  assert.equal(sent.length, 2, "the same trace is not sent twice");
  computeVis(L1, a);
  const again = at.place(L1, up)!;
  assert.equal(sent.length, 3, "traced again: sent again");
  assert.deepEqual([again.x, again.y], [0, 0], "into the same slot");
  // traced with soft blocking, it is another grid: sent in its place
  lightOpts.soft = true; computeVis(L1, a); lightOpts.soft = false;
  at.place(L1, up);
  at.place(L1, up);
  assert.equal(sent.length, 4);
  // fill it: 64 texels a side holds few grids of this size
  const many: Light[] = [];
  let full = false;
  for (let i = 0; i < 64 && !full; i++) { const L = makeLight(100, 100, 40, [1, 1, 1], 1, 0); computeVis(L, a); many.push(L); full = at.place(L, up) === null; }
  assert.ok(full, "it fills");
  at.reset();
  const before = sent.length, fresh = at.place(L2, up)!;
  assert.deepEqual([fresh.x, fresh.y], [0, 0], "emptied: the next light starts the first shelf");
  assert.equal(sent.length, before + 1, "and is sent afresh, though this trace was sent before");
  const big = Object.assign(makeLight(0, 0, 40, [1, 1, 1], 1, 0), { n: 65, vis: new Float32Array(65 * 65) });
  assert.equal(at.place(big, up), null, "a grid larger than the atlas has no place");
});

/** The light shader's arithmetic (shaders.ts: fsLight), for every pixel of every packed light, reading the atlas as the shader does. */
function shade(inst: Float32Array, count: number, atlas: Float32Array, size: number, camX: number, camY: number, W: number, H: number): Float32Array {
  const out = new Float32Array(W * H * 3);
  for (let k = 0; k < count; k++) {
    const o = k * LIGHT_STRIDE, lx = inst[o], ly = inst[o + 1], rad = inst[o + 2], n = inst[o + 3], ox = inst[o + 8], oy = inst[o + 9], ax = inst[o + 10], ay = inst[o + 11];
    const x0 = Math.max(0, Math.floor(lx - rad - camX)), x1 = Math.min(W, Math.ceil(lx + rad - camX) + 1);
    const y0 = Math.max(0, Math.floor(ly - rad - camY)), y1 = Math.min(H, Math.ceil(ly + rad - camY) + 1);
    const vis = (gx: number, gy: number) => atlas[(ay + gy) * size + ax + gx];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const wx = x + camX, wy = y + camY, dx = wx - lx, dy = wy - ly, d2 = dx * dx + dy * dy;
      if (d2 >= rad * rad) continue;
      if (wx >= inst[o + 12] && wy >= inst[o + 13] && wx < inst[o + 14] && wy < inst[o + 15]) continue;
      const gx = wx / TS - 0.5 - ox, gy = wy / TS - 0.5 - oy, gx0 = Math.floor(gx), gy0 = Math.floor(gy);
      if (gx0 < 0 || gy0 < 0 || gx0 >= n - 1 || gy0 >= n - 1) continue;
      const fx = gx - gx0, fy = gy - gy0, a0 = vis(gx0, gy0), a1 = vis(gx0 + 1, gy0), b0 = vis(gx0, gy0 + 1), b1 = vis(gx0 + 1, gy0 + 1);
      let v = (a0 + (a1 - a0) * fx) * (1 - fy) + (b0 + (b1 - b0) * fx) * fy;
      if (v <= 0.001) continue;
      v = v * v * (3 - 2 * v);
      let f = 1 - Math.sqrt(d2) / rad; f = f * f * v;
      const i = (y * W + x) * 3;
      out[i] += inst[o + 4] * f; out[i + 1] += inst[o + 5] * f; out[i + 2] += inst[o + 6] * f;
    }
  }
  return out;
}

test("the lights packed for the light shader add up to what Lighting.accumulate sums, hard and soft", () => {
  const a = area(24, 16);
  for (let y = 3; y < 9; y++) a.grid[y * a.w + 9] = T.WALL;
  a.grid[6 * a.w + 5] = T.PILLAR; a.grid[10 * a.w + 12] = T.RUBBLE;
  const lit = makeLight(100.5, 90.25, 80, [1, 0.8, 0.5], 1, 0);
  const tinted = Object.assign(makeLight(190, 70, 60, [0.3, 0.6, 1], 0.9, 0), { glow: 1.5, day: 0.5 });
  const off = Object.assign(makeLight(120, 100, 60, [1, 1, 1], 1, 0), { on: false });
  const faint = Object.assign(makeLight(120, 100, 60, [1, 1, 1], 1, 0), { cur: 0.005 });
  const away = makeLight(900, 100, 60, [1, 1, 1], 1, 0);
  const untraced = makeLight(130, 80, 60, [1, 1, 1], 1, 0);
  // (one under a shut roof: what of it would fall in there is left out, by both)
  const roofed = Object.assign(makeLight(150, 60, 50, [1, 1, 1], 1, 0), { cover: [128, 32, 176, 72] as const });
  const lights = [lit, off, tinted, faint, away, untraced, roofed];
  const camX = 16, camY = 8, W = 200, H = 120;
  for (const soft of [false, true]) {
    lightOpts.soft = soft;
    for (const L of lights) if (L !== untraced) computeVis(L, a);
    const size = 128, atlas = new Float32Array(size * size), at = new VisAtlas(size);
    const up = (x: number, y: number, n: number, data: Float32Array) => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) atlas[(y + j) * size + x + i] = data[j * n + i]; };
    const inst = new Float32Array(lights.length * LIGHT_STRIDE);
    const count = packLights(lights, camX, camY, W, H, (L) => at.place(L, up), inst);
    assert.equal(count, 3, "only the lights that add to the view: not the one that is off, too faint, out of view or never traced");
    assert.equal(inst[0], Math.fround(lit.x)); assert.equal(inst[LIGHT_STRIDE], tinted.x);
    assert.ok(Math.abs(inst[LIGHT_STRIDE + 4] - 0.3 * 0.9 * 1.5 * 0.5) < 1e-6, "its colour times its strength, its glow and the hour");
    assert.ok(Math.abs(inst[LIGHT_STRIDE + 7] - (0.3 + 0.6 + 1) * 0.9 * 1.5 * 0.5) < 1e-6);
    if (soft) assert.ok(lit.vis.some((v) => v > 0 && v < 1), "the soft grid is the one that dims behind the pillar");
    const cpu = new Lighting(W, H);
    cpu.accumulate(lights, camX, camY);
    const gpu = shade(inst, count, atlas, size, camX, camY, W, H);
    let worst = 0, sum = 0;
    for (let i = 0; i < W * H; i++) {
      worst = Math.max(worst, Math.abs(cpu.ar[i] - gpu[i * 3]), Math.abs(cpu.ag[i] - gpu[i * 3 + 1]), Math.abs(cpu.ab[i] - gpu[i * 3 + 2]));
      sum += cpu.ar[i];
    }
    assert.ok(sum > 100, "there is light to compare");
    const alone = new Lighting(W, H);
    alone.accumulate([roofed], camX, camY);
    const at2 = (x: number, y: number) => alone.ar[(y - camY) * W + x - camX];
    assert.deepEqual([at2(128, 60), at2(150, 32), at2(175, 71)], [0, 0, 0], "nothing under the roof");
    assert.ok(at2(127, 60) > 0 && at2(176, 60) > 0 && at2(150, 72) > 0 && at2(150, 31) > 0, "and all of it on every side");
    assert.ok(worst < 1e-5, `${soft ? "soft" : "hard"}: the same light at every pixel (worst ${worst})`);
  }
  lightOpts.soft = false;
  // an atlas with no room says so, so the pass can empty it and place the frame's lights again
  assert.equal(packLights(lights, camX, camY, W, H, () => null, new Float32Array(lights.length * LIGHT_STRIDE)), -1);
});

test("the ground classes handed to the receiver shader are what ShadowPass.receivers starts from", () => {
  const a = area(20, 14);
  for (let x = 2; x < 12; x++) { a.grid[2 * a.w + x] = T.WALL; a.grid[3 * a.w + x] = T.WALL; }
  a.grid[7 * a.w + 6] = T.FRONT; a.grid[8 * a.w + 6] = T.LOCKED; a.grid[13 * a.w + 3] = T.WALL; a.grid[12 * a.w + 16] = T.WALL; a.grid[9 * a.w + 15] = T.PILLAR;
  const W = 160, H = 96;
  for (const [camX, camY] of [[0, 0], [37, 21], [-5, -9], [a.w * TS - W + 11, a.h * TS - H + 7]]) {
    const sh = new ShadowPass();
    sh.begin(W, H);
    const same = new Uint8ClampedArray(W * H * 4);
    sh.receivers(same, same, a.grid, a.w, a.h, camX, camY);
    const read = sh.recv.slice();
    sh.classes(a.grid, a.w, a.h, camX, camY);
    assert.ok(sh.cls.every((v, i) => v === read[i]), `at camera ${camX},${camY}`);
    const seen = read.reduce((n, v) => n + (v ? 1 : 0), 0);
    assert.ok(seen > 0, `walls in view at ${camX},${camY}`);
  }
});

test("the sun mask as the walls left it is kept for the GPU's surface pass, apart from the finished one", () => {
  const sh = new ShadowPass();
  sh.begin(64, 48);
  sh.keepWalls();
  assert.equal(sh.wallAny, false, "no wall shadow: nothing kept (sprites take none)");
  sh.sun[100] = 0.7; sh.any.sun = true;
  sh.keepWalls();
  sh.sun[100] = 1; sh.sun[200] = 0.4;
  assert.equal(sh.wallAny, true);
  assert.ok(Math.abs(sh.wallSun[100] - 0.7) < 1e-6 && sh.wallSun[200] === 0, "what was thrown after is not in it");
  sh.begin(64, 48);
  assert.equal(sh.wallAny, false, "a new frame starts without");
});

test("the shaders are GLSL ES 3.00 and are cut from the engine's own constants", () => {
  const all = [S.VS_FULL, S.FS_RECV, S.VS_LIGHT, S.fsLight(false), S.fsLight(true), S.FS_SURF, S.VS_ROOF, S.FS_ROOF, S.FS_BLOOM_DOWN, S.fsBlur(false), S.fsBlur(true), S.FS_COMPOSE];
  for (const src of all) assert.ok(src.startsWith("#version 300 es\n"), "the version line comes first");
  for (const v of BAYER) assert.ok(S.FS_COMPOSE.includes(String(v)), `the dither matrix (${v})`);
  assert.ok(S.FS_COMPOSE.includes(`vec3(${BLOOM_CAP}.0)`), "the bloom's cap");
  assert.ok(S.FS_BLOOM_DOWN.includes(`mx > ${BLOOM_KNEE}.0`), "the bloom's knee");
  assert.ok(S.fsLight(false).includes(`/ ${TS}.0`), "the tile size");
  assert.ok(S.fsLight(true).includes("oDir") && !S.fsLight(false).includes("oDir"), "the lamps' direction only where relief asks for it");
  assert.ok(S.fsBlur(true).includes("uBase") && !S.fsBlur(false).includes("uBase"), "the fold reads the tight halo; the plain blur must not (it may be drawing into it)");
  assert.ok(S.FS_BLOOM_DOWN.includes("uCam") && S.FS_BLOOM_DOWN.includes("j < 4") && S.FS_BLOOM_DOWN.includes("i < 4"), "bloom samples all 16 pixels of each world-aligned 4x4 cell");
  assert.ok(S.FS_COMPOSE.includes("uCam"), "compose world-locks dither and bloom lookup");
});

test("1-px emissive strokes (runes, pedestal glyphs) and dithered light gradients do not flicker when the camera moves", () => {
  const W = 96, H = 96, a = area(20, 20);
  const L = makeLight(96, 96, 80, [0.6, 0.38, 1], 1.2, 0);
  computeVis(L, a);
  const lit = new Lighting(W, H);
  const zeros = new Float32Array(W * H), recv = new Uint8Array(W * H);
  // world-space 1-px emissives: a ring/cross and a diagonal checkerboard (like the Tide glyph)
  const emissiveAt = (wx: number, wy: number): [number, number, number] | null => {
    if (wy === 96 && wx >= 84 && wx <= 108) return [160, 112, 255];
    if (wx === 96 && wy >= 84 && wy <= 108) return [160, 112, 255];
    if (wx >= 112 && wx <= 118 && wy >= 92 && wy <= 98 && ((wx + wy) & 1) === 0) return [90, 176, 255];
    return null;
  };
  const renderAt = (camX: number, camY: number, mode: "classic" | "fx" | "epic") => {
    const sc = new Uint8ClampedArray(W * H * 4), em = new Uint8ClampedArray(W * H * 4), out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      sc[o] = 90; sc[o + 1] = 84; sc[o + 2] = 96; sc[o + 3] = 255;
      const e = emissiveAt(x + camX, y + camY);
      if (e) { em[o] = e[0]; em[o + 1] = e[1]; em[o + 2] = e[2]; em[o + 3] = 255; }
    }
    lit.accumulate([L], camX, camY);
    if (mode === "classic") lit.compose(sc, em, out, [0.05, 0.045, 0.065], 10, 1, undefined, camX, camY);
    else lit.compose(sc, em, out, [0.05, 0.045, 0.065], 10, 1, {
      sun: zeros, lamp: zeros, ao: zeros, recv, any: { sun: false, lamp: false, ao: false },
      sunK: 0, lampK: 0, aoK: 0, bloomK: 2.4, vignette: false,
      epic: mode === "epic" ? { sprK: 0, sunDir: [0, 0], wide: true } : null,
    }, camX, camY);
    return out;
  };
  for (const mode of ["classic", "fx", "epic"] as const) {
    const cx0 = 48, cy0 = 48;
    const base = renderAt(cx0, cy0, mode);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [2, 3], [-1, -2]]) {
      const shifted = renderAt(cx0 + dx, cy0 + dy, mode);
      let worst = 0;
      for (let wy = 72; wy <= 122; wy++) for (let wx = 72; wx <= 126; wx++) {
        const ia = ((wy - cy0) * W + (wx - cx0)) * 4;
        const ib = ((wy - (cy0 + dy)) * W + (wx - (cx0 + dx))) * 4;
        worst = Math.max(worst, Math.abs(base[ia] - shifted[ib]), Math.abs(base[ia + 1] - shifted[ib + 1]), Math.abs(base[ia + 2] - shifted[ib + 2]));
      }
      assert.equal(worst, 0, `${mode} shift (${dx},${dy}): world pixels stay identical (worst ${worst})`);
    }
  }
});
