// The Epic preset (Settings > Display > Graphics > Detail): the preset holds together and leaves High as it was, soft
// light blocking dims without changing what the golem's scan can see by its glow, the exact actor silhouettes are
// cached by pose, houses throw their traced shadow away from the sun, and a sprite takes only the shadow on the ground
// at its foot (never its own, never a small caster's: what darkened objects and townsfolk in the old overhaul).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { createWorld } from "../src/game/world/world";
import { advanceDayTo } from "../src/game/sim/daytime";
import { Settings, GRAPHICS_PRESETS, settingDef } from "../src/game/ui/settings";
import { gfx } from "../src/game/view/gfx";
import { bakeStyle } from "../src/game/art/tiles";
import { computeVis, lightReaches, makeLight, lightOpts, Lighting } from "../src/game/light";
import { T, TS } from "../src/game/content/tiles";
import { ShadowPass, paintedMask, buildingBoxes, RECV, type BuildingBox } from "../src/game/view/shadows";
import { houseShape, PAD } from "../src/game/art/houses";
import { BUILDINGS, building } from "../src/game/content/town";
import type { Pen } from "../src/game/util";

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");

test("Epic: every detail option on, High still the defaults, and each reads back as itself", () => {
  const s = new Settings(null);
  assert.equal(s.graphicsPreset(), "high");
  const epic = GRAPHICS_PRESETS.find((p) => p.id === "epic")!;
  assert.ok(epic, "an Epic preset");
  for (const id of ["gfxContactRich", "gfxRoofSh", "gfxActorSh", "gfxSoftBlock", "gfxRelief", "gfxSkySplit", "gfxBloomWide", "gfxDoorLight"]) {
    assert.equal(settingDef(id)!.def, false, `${id} is off by default (High)`);
    assert.equal(epic.values[id], true, `${id} is on in Epic`);
    assert.equal(settingDef(id)!.group, "detail");
  }
  s.applyGraphicsPreset("epic");
  assert.equal(s.graphicsPreset(), "epic");
  assert.equal(s.str("gfxSteps"), "18");
  assert.equal(s.str("gfxWallShade"), "deep");
  s.set("gfxRelief", false);
  assert.equal(s.graphicsPreset(), "custom");
});

test("through the host: Epic reaches the renderer, the bake and the light trace, and back", () => {
  const g = new Game(canvas(), canvas());
  g.resume(createWorld(61));
  g.settings.applyGraphicsPreset("epic");
  assert.equal(gfx.steps, 18);
  assert.ok(gfx.richContact && gfx.roofShadows && gfx.actorShadows && gfx.softBlock && gfx.relief && gfx.skySplit && gfx.bloomWide && gfx.doorLight);
  assert.equal(lightOpts.soft, true);
  assert.deepEqual({ ...bakeStyle }, { wallShade: "deep", townBlend: true, relief: true });
  for (let i = 0; i < 3; i++) { g.update(1 / 60); g.render(); }
  // classic lighting turns off everything that belongs to the enhanced pass, the soft trace with it
  g.settings.set("gfxLight", "classic");
  assert.equal(lightOpts.soft, false);
  assert.equal(bakeStyle.relief, false);
  g.render();
  g.settings.resetGraphics();
  assert.equal(lightOpts.soft, false);
});

function hall(w: number, h: number) {
  const grid = new Uint8Array(w * h).fill(T.FLOOR);
  return { grid, w, h, tvar: new Uint8Array(w * h) };
}

test("soft light blocking: a pillar dims the light behind it, where without it the pillar stops it", () => {
  const a = hall(16, 9);
  a.grid[4 * 16 + 6] = T.PILLAR;
  const L = makeLight(4 * TS + 8, 4 * TS + 8, 96, [1, 1, 1], 1, 0);
  lightOpts.soft = false;
  computeVis(L, a);
  const hard = Float32Array.from(L.vis);
  lightOpts.soft = true;
  computeVis(L, a);
  lightOpts.soft = false;
  const at = (tx: number, ty: number) => (ty - L.oy) * L.n + (tx - L.ox);
  assert.ok(hard[at(8, 4)] < 0.05, `hard: the pillar blocks (${hard[at(8, 4)]})`);
  const behind = L.vis[at(8, 4)];
  assert.ok(behind > 0.05 && behind < 0.4, `soft: dimmed, not dark (${behind})`);
  assert.equal(L.vis[at(4, 7)], 1, "the open floor is fully lit");
  // a wall still stops it dead
  a.grid[4 * 16 + 6] = T.WALL;
  lightOpts.soft = true; computeVis(L, a); lightOpts.soft = false;
  assert.ok(L.vis[at(8, 4)] < 0.05);
  // (what the golem's scan can see by its glow is a rule of play: the option does not change it)
  a.grid[4 * 16 + 6] = T.PILLAR;
  for (const soft of [false, true]) { lightOpts.soft = soft; assert.equal(lightReaches(L, a, 8, 4), false); assert.equal(lightReaches(L, a, 6, 4), true); }
  lightOpts.soft = false;
});

test("the lamps' direction is gathered only when asked, and points at the light", () => {
  const a = hall(16, 9);
  const L = makeLight(8 * TS, 4 * TS, 64, [1, 1, 1], 1, 0);
  computeVis(L, a);
  const lit = new Lighting(16 * TS, 9 * TS);
  lit.accumulate([L], 0, 0);
  assert.equal(lit.dX.length, 0, "no direction buffers without relief");
  const r0 = Float32Array.from(lit.ar);
  lit.accumulate([L], 0, 0, true);
  assert.deepEqual(Array.from(lit.ar), Array.from(r0), "the light itself is the same");
  const i = 4 * TS * lit.W + 8 * TS - 30;
  assert.ok(lit.dX[i] > 0, "west of the light, it comes from the east");
});

test("exact actor silhouettes: one mask per pose, painted shadow left out", () => {
  const body = (lean: number) => (p: Pen, x: number, y: number) => { p.ox = x; p.oy = y; p.r(-4 + lean, -20, 8, 20, "#888"); p.r(-6, -1, 12, 2, "rgba(0,0,0,0.4)"); };
  const a = paintedMask(body(0)), b = paintedMask(body(0)), c = paintedMask(body(2));
  assert.ok(a && c);
  assert.equal(a, b, "the same pose is cached");
  assert.notEqual(a, c, "another pose is another mask");
  assert.equal(a!.fx1 - a!.fx0 + 1, 8, "the faint blob under it is not part of the body");
  assert.ok(a!.top >= 19);
});

test("houses throw their traced shadow away from the sun, and sprites take only the shadow at their foot", () => {
  const W = 200, H = 160, sh = new ShadowPass();
  sh.begin(W, H);
  const box: BuildingBox = { x: 40, y: 20, w: 48, h: 64, rh: 32, ridge: 9, ns: false, flat: false, eave: 28, peak: 42, cast: true, tx0: 2, ty0: 1, tx1: 5, ty1: 5 };
  // a low evening sun in the west: shadows fall east and a little south
  sh.buildings([box], [{ kx: 1.2, ky: 0.4, k: 0.5 }], 0, 0);
  assert.ok(sh.sun[60 * W + 110] > 0.5, "east of the house: shadow");
  assert.equal(sh.sun[60 * W + 20], 0, "west of it: none");
  assert.ok(sh.sun[60 * W + 110] > sh.sun[95 * W + 150] || sh.sun[95 * W + 150] === 0, "fainter toward its far end");
  // a sprite standing in that shadow (a column of sprite pixels) takes it top to toe; one in the open takes none,
  // even where a caster's shadow is later thrown across it
  for (let y = 20; y < 84; y++) sh.recv.fill(y < 52 ? RECV.top : RECV.face, y * W + 40, y * W + 88); // (the house itself: ShadowPass.classes)
  for (let y = 40; y < 60; y++) { sh.recv[y * W + 110] = RECV.sprite; sh.recv[y * W + 20] = RECV.sprite; }
  sh.surface(true, true, [box], 0, 0);
  assert.ok(sh.spr[42 * W + 110] > 0.5 && sh.spr[59 * W + 110] > 0.5, "in the house's shade");
  assert.equal(sh.spr[45 * W + 20], 0, "in the sun");
  assert.ok(sh.ny[40 * W + 110] < 0, "its top edge faces up");
  assert.ok(sh.ny[25 * W + 60] < 0 && sh.ny[45 * W + 60] > 0, "the roof slopes away from its ridge");
});

test("a house is where it is painted: eaves are roof, and the ground behind a sloping roof's corners takes shadows but not the house's own", () => {
  const b = building("stands"), painted = houseShape(b), W = 260, H = 220, cam = { x: b.x * TS - 60, y: b.y * TS - 50 };
  // (no building is painted with its ridge running away from the street since houses became flat stand-ins, but the next
  // painter may do it again: the far corners of this one's roof are cut away as that painting had them)
  const mid = (b.w * TS) / 2, fall = (x: number) => Math.min(10, Math.round((10 * Math.abs(x - mid)) / mid));
  const s = { ...painted, cls: painted.cls.slice(), back: painted.back.map((y, x) => Math.max(y, fall(x))) };
  for (let x = 0; x < s.w; x++) for (let y = 0; y < PAD.t + fall(x - PAD.l); y++) s.cls[y * s.w + x] = 0;
  const w = BUILDINGS.reduce((n, x) => Math.max(n, x.x + x.w), 0) + 8, h = 90, grid = new Uint8Array(w * h).fill(T.FLOOR);
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) grid[y * w + x] = T.FRONT;
  const decals = [{ kind: "building", x: b.x * TS, y: b.y * TS, v: BUILDINGS.indexOf(b), w: b.w * TS, h: b.h * TS }] as unknown as Parameters<typeof buildingBoxes>[0];
  const boxes = buildingBoxes(decals, 0, 0, w * TS, h * TS);
  assert.equal(boxes.length, 1);
  assert.equal(boxes[0].shape, painted, "its painting says what of it is house");
  Object.assign(boxes[0], { ns: true, back: s.back[0], shape: s });
  const sh = new ShadowPass();
  sh.begin(W, H);
  sh.classes(grid, w, h, cam.x, cam.y, boxes);
  const at = (lx: number, ly: number) => (ly + 50) * W + lx + 60, bw = b.w * TS, bh = b.h * TS;
  for (const x of [0, bw - 1]) {
    assert.equal(sh.cls[at(x, 0)], RECV.floor, "the far corner of the footprint is ground");
    assert.equal(sh.cls[at(x, s.back[x])], RECV.top, "and the roof begins where it is painted");
  }
  assert.equal(sh.cls[at(-2, 40)], RECV.top, "the eave past the footprint is roof");
  assert.equal(sh.cls[at(-PAD.l, 40)], RECV.floor);
  assert.equal(sh.cls[at(bw / 2, bh - 2)], RECV.face, "the front");
  // cut by the view's edge on any side, it is the same map, shifted
  for (const [dx, dy] of [[100, 0], [157, 0], [160, 0], [-200, 0], [-196, 0], [0, 90], [0, 163], [90, -160]]) {
    const cut = new ShadowPass();
    cut.begin(W, H);
    cut.classes(grid, w, h, cam.x + dx, cam.y + dy, boxes);
    for (let y = Math.max(0, -dy); y < Math.min(H, H - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(W, W - dx); x++)
      if (cut.cls[y * W + x] !== sh.cls[(y + dy) * W + x + dx]) assert.fail(`pixel ${x},${y} with the camera ${dx},${dy} off`);
  }
  // traced or as a block, morning, noon or evening, its own shadow leaves the ground behind it in the light
  for (const block of [0, 30]) for (const kx of [-1, 0, 1]) {
    sh.begin(W, H);
    sh.buildings(boxes, [{ kx, ky: 0.35, k: 0.5 }], cam.x, cam.y, block);
    assert.equal(sh.sun[at(1, 0)], 0); assert.equal(sh.sun[at(bw - 2, 0)], 0);
    assert.ok(sh.sun[at(bw / 2, bh + 4)] > 0.5, "and falls in front of it");
  }
});

test("the world renders under Epic indoors, underground and outdoors at every hour mark", () => {
  const g = new Game(canvas(), canvas());
  g.resume(createWorld(61));
  g.settings.applyGraphicsPreset("epic");
  for (const hour of [1, 6, 12, 19]) {
    advanceDayTo(g.world, hour);
    for (let i = 0; i < 2; i++) { g.update(1 / 60); g.render(); }
  }
  g.settings.resetGraphics();
});
