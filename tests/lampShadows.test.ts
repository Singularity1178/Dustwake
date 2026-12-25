// The lamps' shadows and the way every cast shadow ends (view/shadows.ts): every light that reaches a thing throws a
// shadow of it, however many there are, and another light coming near takes none of them away; a shadow removes only
// its own light's light, and fades evenly as the thing walks away from it; shadows ease toward their tips but keep their shape to the end; and with Graphics > Soft
// distant shadows a far light's shadow is softer than a near one's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ShadowPass, bodyMask, penumbra, tipFade, SKY_FADE, LAMP_FADE, type Caster } from "../src/game/view/shadows";
import { makeLight, computeVis, Lighting, unshadowed, type Light } from "../src/game/light";
import { Settings, GRAPHICS_PRESETS, settingDef } from "../src/game/ui/settings";
import { applyGfx, gfx } from "../src/game/view/gfx";
import { T, TS } from "../src/game/content/tiles";

const W = 240, H = 200;
const open = { grid: new Uint8Array(32 * 32).fill(T.FLOOR), w: 32, h: 32 };
function lamp(x: number, y: number, rad = 110, col: [number, number, number] = [1, 1, 1]): Light {
  const L = makeLight(x, y, rad, col, 1, 0);
  computeVis(L, open);
  return L;
}
const post = (x: number, y: number, o: Partial<Caster> = {}): Caster => ({ m: bodyMask(6, 24), x, y, depth: 4, ...o });
function run(lights: Light[], casters: Caster[], blur = false) {
  const sp = new ShadowPass();
  sp.begin(W, H);
  for (const c of casters) sp.add(c);
  sp.lamps(lights, () => 1, 0, 0, { blur });
  return sp;
}
const total = (a: Float32Array) => a.reduce((n, v) => n + v, 0);

test("every light throws its own shadow, with no limit, and a new light takes none of the others away", () => {
  // a post with five lamps round it
  const lights = [0, 1, 2, 3, 4].map((i) => {
    const a = (i / 5) * Math.PI * 2;
    return lamp(120 + Math.cos(a) * 55, 100 + Math.sin(a) * 55);
  });
  const all = run(lights, [post(120, 100)]).lamp;
  const sum = new Float32Array(all.length);
  for (const L of lights) {
    const one = run([L], [post(120, 100)]).lamp;
    assert.ok(total(one) > 1, "each lamp casts a shadow");
    for (let i = 0; i < sum.length; i++) sum[i] += one[i];
  }
  let worst = 0;
  for (let i = 0; i < sum.length; i++) worst = Math.max(worst, Math.abs(sum[i] - all[i]));
  assert.ok(worst < 1e-5, `together they are exactly each on its own (off by ${worst})`);
  // the golem's glow walking right up leaves a lamp's shadow as it was
  const far = lamp(60, 100), before = run([far], [post(120, 100)]).lamp;
  for (const x of [200, 160, 140, 130]) {
    const both = run([far, lamp(x, 104)], [post(120, 100)]).lamp;
    for (let i = 0; i < before.length; i++) assert.ok(both[i] >= before[i] - 1e-6, "nothing of the first shadow is lost");
  }
});

test("a lamp's shadow keeps off only that lamp's light, in its colour, and a lamp alone casts just what was thrown", () => {
  const L = lamp(60, 100, 110, [1, 0.5, 0.2]);
  const sp = run([L], [post(100, 100), post(112, 100)]);
  const lit = new Lighting(W, H);
  lit.accumulate([L], 0, 0);
  let some = 0;
  for (let i = 0; i < W * H; i++) {
    const r = sp.lamp[i * 3], g = sp.lamp[i * 3 + 1], b = sp.lamp[i * 3 + 2];
    assert.ok(r <= lit.ar[i] + 1e-6 && g <= lit.ag[i] + 1e-6 && b <= lit.ab[i] + 1e-6, "never more than it gave");
    if (r > 0.01) { some++; assert.ok(Math.abs(g / r - 0.5) < 1e-3 && Math.abs(b / r - 0.2) < 1e-3); }
  }
  assert.ok(some > 10);
});

test("the compose: a faint second shadow still shows, and more light from elsewhere never makes a shadow take less", () => {
  assert.equal(unshadowed(0.65, 0, 0.9), 0.65, "no shadow, no change");
  // a lamp alone: its shadow takes what a full shadow takes, however bright or dim the lamp
  for (const lit of [0.02, 0.3, 1, 3]) assert.ok(Math.abs(unshadowed(lit, lit, 0.9) - lit * 0.1) < 1e-9);
  assert.ok(Math.abs(unshadowed(0.5, 9, 0.9) - 0.05) < 1e-9, "never more than there is");
  // a weak lamp (a thirtieth of the light) beside a strong one: its shadow takes far more than it gave
  assert.ok(0.65 - unshadowed(0.65, 0.02, 0.9) > 0.1);
  let prev = 0;
  for (let lit = 0.02; lit < 4; lit += 0.02) {
    const left = unshadowed(lit, 0.15, 0.9), took = lit - left;
    assert.ok(left >= 0 && took >= prev - 1e-9);
    prev = took;
  }
  // the share taken grows with the shadow's own part of the light and never steps
  let was = 0;
  for (let b = 0; b <= 1.0001; b += 0.01) { const took = 1 - unshadowed(1, b, 0.9); assert.ok(took >= was - 1e-9 && took - was < 0.09, `${took - was} at ${b}`); was = took; }
});

test("a thing throws no shadow from the light it holds, nor from one standing in its footprint", () => {
  const held = lamp(120, 80); held.src = "post"; held.gy = 100;
  assert.equal(total(run([held], [post(120, 100, { id: "post" })]).lamp), 0);
  assert.ok(total(run([held], [post(140, 100, { id: "other" })]).lamp) > 0.5, "but its neighbour does");
  assert.equal(total(run([lamp(120, 98)], [post(120, 100)]).lamp), 0);
  // standing just in front of a lamp's post (not holding it) a body still has a shadow of it
  const L = lamp(120, 86); L.gy = 100;
  assert.ok(total(run([L], [post(120, 110, { id: "golem" })]).lamp) > 0.5);
});

test("a shadow leans away from where the lamp stands, not from where its head shines", () => {
  const L = lamp(70, 80); L.gy = 100; // a post west of the thing, its lamp 20 px up
  const sp = run([L], [post(120, 100)]);
  let wy = 0, w = 0;
  for (let y = 0; y < H; y++) for (let x = 135; x < W; x++) { const v = sp.lamp[(y * W + x) * 3]; wy += y * v; w += v; }
  assert.ok(w > 0 && Math.abs(wy / w - 99) < 6, `it runs due east (centre row ${(wy / w).toFixed(1)})`);
});

test("shadows ease toward their tips but can be read to the end: lamps, sun, walls and thin posts alike", () => {
  for (const f of [SKY_FADE, LAMP_FADE]) {
    assert.equal(tipFade(0, 30, f), 1);
    assert.equal(tipFade(f.hold, 30, f), 1, "full for the first part of the throw");
    assert.ok(tipFade(1, 30, f) > 0.25, "a long throw's end still shows");
    assert.ok(tipFade(1, 3, f) > tipFade(1, 30, f), "a short one hardly thins");
    for (let u = 0; u < 1; u += 0.01) { const d = tipFade(u, 30, f) - tipFade(u + 0.01, 30, f); assert.ok(d >= 0 && d < 0.04, "without a step"); }
  }
  assert.ok(tipFade(1, 30, SKY_FADE) > tipFade(1, 30, LAMP_FADE), "the sun's hold longest");
  const sp = new ShadowPass();
  sp.begin(W, H);
  sp.add({ m: bodyMask(6, 30), x: 60, y: 100, depth: 4 });
  sp.sky([{ kx: 1.4, ky: 0.6, k: 0.5 }], 0, 0);
  const column = (buf: Float32Array, x: number) => { let m = 0; for (let y = 0; y < H; y++) m = Math.max(m, buf[y * W + x]); return m; };
  assert.ok(column(sp.sun, 66) > 0.9, "dark at the foot");
  let last = 66;
  while (column(sp.sun, last + 1) > 0) last++;
  const tip = column(sp.sun, last);
  assert.ok(tip > 0.5 && tip < 0.8, `paler at the tip, not gone (${tip})`);
  // a post 1 px wide thrown far sideways is a line, not a row of dots
  sp.begin(W, H);
  sp.add({ m: bodyMask(1, 30), x: 60, y: 100, depth: 0 });
  sp.sky([{ kx: 1.47, ky: 0.62, k: 0.5 }], 0, 0);
  for (let x = 61; x < 90; x++) assert.ok(column(sp.sun, x) > 0, `no gap at ${x}`);
  // a wall block: its shadow fades the farther along the throw it lies
  const grid = new Uint8Array(15 * 13).fill(T.FLOOR);
  grid[4 * 15 + 3] = T.WALL;
  sp.begin(W, H);
  sp.walls(grid, 15, 13, [{ kx: 1.4, ky: 0.6, k: 0.5 }], 0, 0, 30);
  const x0 = 4 * TS, along = [2, 14, 26, 38].map((d) => column(sp.sun, x0 + d));
  assert.ok(along[0] > 0.9 && along[3] < 0.8 && along[3] > 0.5, `${along}`);
  for (let i = 1; i < along.length; i++) assert.ok(along[i] <= along[i - 1], "ever fainter");
});

test("cast shadows fade with castK (a body leaving the ground) instead of switching off", () => {
  const L = lamp(60, 100);
  const full = total(run([L], [post(110, 100)]).lamp), half = total(run([L], [post(110, 100, { castK: 0.5 })]).lamp);
  assert.ok(Math.abs(half / full - 0.5) < 0.01, `${half / full}`);
  assert.equal(total(run([L], [post(110, 100, { castK: 0 })]).lamp), 0);
});

test("soft distant shadows: crisp near the light, wider and paler far from it", () => {
  assert.equal(penumbra(10), 0);
  assert.ok(penumbra(50) > 0 && penumbra(100) > penumbra(50));
  // near: the same shadow either way
  const near = lamp(104, 100);
  assert.deepEqual(run([near], [post(120, 100)], true).lamp, run([near], [post(120, 100)], false).lamp);
  // far: spread over more pixels, and never darker than the crisp one's darkest
  const far = lamp(30, 100, 150);
  const hard = run([far], [post(120, 100)]).lamp, soft = run([far], [post(120, 100)], true).lamp;
  const count = (a: Float32Array) => a.reduce((n, v) => n + (v > 1e-4 ? 1 : 0), 0);
  const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, v), 0);
  assert.ok(count(soft) > count(hard) * 1.2, `${count(soft)} vs ${count(hard)}`);
  assert.ok(peak(soft) < peak(hard));
});

test("a kept shadow shape is the same as a fresh one", () => {
  const L = lamp(60, 90);
  const sp = new ShadowPass();
  const frame = () => { sp.begin(W, H); sp.add(post(110, 100)); sp.lamps([L], () => 1, 0, 0, { blur: true }); return sp.lamp.slice(); };
  const a = frame(), b = frame();
  assert.deepEqual(a, b);
  assert.deepEqual(a, run([L], [post(110, 100)], true).lamp);
});

test("Soft distant shadows: a graphics option, off by default, on in Epic, gone without lamp shadows", () => {
  assert.equal(settingDef("gfxSoftSh")!.def, false);
  assert.equal(GRAPHICS_PRESETS.find((p) => p.id === "epic")!.values.gfxSoftSh, true);
  const s = new Settings(null);
  applyGfx(s); assert.equal(gfx.softShadows, false);
  s.applyGraphicsPreset("epic"); applyGfx(s); assert.equal(gfx.softShadows, true);
  assert.equal(s.graphicsPreset(), "epic");
  s.set("gfxLampSh", false); applyGfx(s); assert.equal(gfx.softShadows, false);
  s.resetGraphics(); applyGfx(s);
});

test("a shadow ends where its light does: nothing past the light's reach, nothing from a light out of the view", () => {
  const L = lamp(100, 100, 96), c = post(170, 100);
  const sp = run([L], [c]);
  let some = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (sp.lamp[(y * W + x) * 3] > 0) { some++; assert.ok(Math.hypot(x - L.x, y - L.y) < L.rad, `a shadow at ${x}, ${y}, where the lamp gives no light`); }
  assert.ok(some > 10);
  const out = new ShadowPass(), camX = 198;
  assert.ok(L.x + L.rad < camX, "the light is out of the view");
  out.begin(W, H);
  out.add(c);
  out.lamps([L], () => 1, camX, 0);
  assert.equal(out.any.lamp, false);
  assert.equal(out.lampsCast, 0, "and costs nothing");
});

/** How dark the golem's shadow is (%, the darkest patch of it) `d` px from a lamp of reach `rad`, carrying its own glow, on ground with a little light of its own. */
function darkness(rad: number, d: number, glow: Light | null) {
  const w = 420, h = 160, L = makeLight(60, 66, rad, [1, 0.6, 0.3], 0.95, 0), x = 60 + d, y = 82, amb = 0.05;
  L.gy = 80; computeVis(L, open);
  const lights = [L];
  if (glow) { glow.x = x; glow.y = y - 6; glow.gy = y; glow.src = "golem"; computeVis(glow, open); lights.push(glow); }
  const sp = new ShadowPass(), lit = new Lighting(w, h);
  sp.begin(w, h);
  sp.add({ m: bodyMask(14, 22), x, y, depth: 5, id: "golem" });
  sp.lamps(lights, (q) => q.cur, 0, 0);
  lit.accumulate(lights, 0, 0);
  const v: number[] = [];
  for (let i = 0; i < w * h; i++) if (sp.lamp[i * 3] > 0) v.push(100 * (1 - (amb + unshadowed(lit.ar[i], sp.lamp[i * 3], 0.9)) / (amb + lit.ar[i])));
  v.sort((a, b) => b - a);
  return v.slice(0, 60).reduce((a, b) => a + b, 0) / 60;
}

test("walking away from a lamp, a shadow fades a little with every step and is never gone all at once", () => {
  for (const rad of [104, 118, 168]) for (const glow of [makeLight(0, 0, 108, [1, 0.78, 0.5], 1, 0), null]) {
    const at: number[] = [], what = `reach ${rad}, ${glow ? "with" : "without"} its own glow`;
    for (let d = 14; d <= rad + 4; d += 2) at.push(darkness(rad, d, glow));
    assert.ok(at[0] > 55, `${what}: a strong shadow beside the lamp (${at[0].toFixed(0)}%)`);
    assert.ok(at[at.length - 1] < 1, `${what}: none where its light ends (${at[at.length - 1].toFixed(1)}%)`);
    // (with the glow, 2 px used to take 16 points of it at the end of the lamp's reach)
    if (glow) for (let i = 1; i < at.length; i++) assert.ok(at[i - 1] - at[i] < 4, `${what}: ${at[i - 1].toFixed(1)}% to ${at[i].toFixed(1)}% in 2 px at ${14 + i * 2}`);
    if (glow) assert.ok(at[Math.floor(at.length / 2)] < at[0] * 0.93, `${what}: it is already fading half way`);
  }
});

test("a feeble light's shadow takes little of the brighter lamps' light, and fades out with it", () => {
  // a lamp dying down beside one that burns on (0.5 of light where the shadow falls)
  const L = lamp(60, 100);
  let prev = Infinity;
  for (const s of [1, 0.6, 0.4, 0.2, 0.05, 0.005]) {
    const sp = new ShadowPass();
    sp.begin(W, H);
    sp.add(post(100, 100));
    sp.lamps([L], () => s, 0, 0);
    let most = 0;
    for (let i = 0; i < sp.lamp.length; i += 3) most = Math.max(most, sp.lamp[i]);
    const lit = 0.5 + most, took = 1 - unshadowed(lit, most, 0.9) / lit;
    assert.ok(took < prev, `weaker light, weaker shadow (${took} at ${s})`);
    prev = took;
  }
  assert.ok(prev < 0.05, `all but out, and so is its shadow (${prev})`);
});

/** Whether two masks agree (counted, not diffed: a failing deepEqual of a whole mask takes minutes to print). */
const off = (a: Float32Array, b: Float32Array) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-6) n++; return n; };

test("a light's shadows are kept while nothing near it moves, whatever it flickers and wherever the camera goes, and are the same as fresh ones", () => {
  const L = lamp(60, 100), far = lamp(700, 100), sp = new ShadowPass();
  const golem = post(100, 110, { id: "golem" });
  const frame = (s: number, cam = 0) => { sp.begin(W, H); sp.add(post(110, 100)); sp.add(golem); sp.lamps([L, far], () => s, cam, 0, { blur: true }); return sp.lamp.slice(); };
  const fresh = (s: number, cam = 0) => { const f = new ShadowPass(); f.begin(W, H); f.add(post(110, 100)); f.add(golem); f.lamps([L, far], () => s, cam, 0, { blur: true }); return f.lamp; };
  assert.equal(off(frame(1), fresh(1)), 0);
  const n = sp.lampsCast;
  for (const [s, cam] of [[0.8, 0], [0.3, 0], [1, 37], [0.9, -20]]) assert.equal(off(frame(s, cam), fresh(s, cam)), 0, `strength ${s}, camera ${cam}`);
  assert.equal(sp.lampsCast, n, "nothing moved: nothing worked out again");
  golem.x += 1;
  assert.equal(off(frame(1), fresh(1)), 0, "a step: its shadow follows");
  assert.equal(sp.lampsCast, n + 1, "and only the light it stands in was worked out again");
  golem.castK = 0.5;
  assert.equal(off(frame(1), fresh(1)), 0, "leaving the ground");
  const was = frame(1);
  const walled = { grid: open.grid.slice(), w: 32, h: 32 };
  walled.grid[6 * 32 + 5] = T.WALL; walled.grid[5 * 32 + 5] = T.WALL;
  computeVis(L, walled);
  assert.ok(off(frame(1), was) > 0, "a wall going up between: the light is traced again, and so are its shadows");
  assert.equal(off(frame(1), fresh(1)), 0);
});
