// Settings > Display > Graphics: the options are registered under Display's Graphics subsection, the presets hold
// together, and each option reaches the thing it switches (the golem sprite set, the floor bake, the particles, the
// lighting engine), through the host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { createWorld } from "../src/game/world/world";
import { Settings, settingDefs, settingDef, GRAPHICS_GROUPS, GRAPHICS_PRESETS, GRAPHICS_PRESET_KEYS } from "../src/game/ui/settings";
import { gfx, GFX_DEFAULTS } from "../src/game/view/gfx";
import { bakeStyle } from "../src/game/art/tiles";
import { golemStyle } from "../src/game/golemStyle";
import { itemIcon } from "../src/game/art/items";

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
function host() { const g = new Game(canvas(), canvas()); g.resume(createWorld(61)); return g; }
const graphics = () => settingDefs().filter((d) => d.section === "graphics");

test("the graphics options sit in Display's Graphics subsection, on known pages, with sane defaults and ranges", () => {
  const defs = graphics();
  assert.ok(defs.length >= 20, `${defs.length} options`);
  const pages = new Set(GRAPHICS_GROUPS.map((x) => x.id));
  for (const d of defs) {
    assert.equal(d.category, "display", d.id);
    assert.ok(d.group && pages.has(d.group), `${d.id} is on a page`);
    assert.ok(d.help, `${d.id} says what it does`);
    if (d.kind === "slider") assert.ok(d.min! <= (d.def as number) && (d.def as number) <= d.max!, `${d.id} default in range`);
    if (d.kind === "choice") assert.ok(d.options!.some((o) => o.value === d.def), `${d.id} default is an option`);
  }
  // what was already under Display and is not graphics stays General; the two existing display toggles moved in, ids intact
  assert.ok(settingDef("uiScale") && !settingDef("uiScale")!.section);
  assert.ok(!settingDef("perf")!.section);
  assert.equal(settingDef("interp")!.section, "graphics");
  assert.equal(settingDef("timeFx")!.section, "graphics");
  for (const p of pages) assert.ok(defs.some((d) => d.group === p), `page ${p} has options`);
});

test("presets: High is the defaults, every preset names real options and values, and each reads back as itself", () => {
  const s = new Settings(null);
  assert.equal(s.graphicsPreset(), "high");
  for (const p of GRAPHICS_PRESETS) {
    for (const [k, v] of Object.entries(p.values)) {
      const d = settingDef(k)!;
      assert.ok(GRAPHICS_PRESET_KEYS.includes(k), `${p.id}: ${k} is a preset key`);
      if (d.kind === "choice") assert.ok(d.options!.some((o) => o.value === v), `${p.id}: ${k}=${v}`);
    }
    s.applyGraphicsPreset(p.id);
    assert.equal(s.graphicsPreset(), p.id);
  }
  s.applyGraphicsPreset("high");
  s.set("gfxBloom", false);
  assert.equal(s.graphicsPreset(), "custom", "changing one option leaves the presets");
  s.set("gfxBright", 80); s.applyGraphicsPreset("high");
  assert.equal(s.num("gfxBright"), 80, "a preset leaves the strength sliders alone");
  s.set("gfxLight", "classic"); s.set("gfxParticles", 20);
  s.resetGraphics();
  for (const d of graphics()) assert.equal(s.get(d.id), d.def, `${d.id} reset`);
});

test("options that only make sense with Enhanced lighting hide while it is Classic", () => {
  const s = new Settings(null), get = (id: string) => s.get(id);
  for (const id of ["gfxBloom", "gfxBloomAmt", "gfxVignette", "gfxContact", "gfxSun", "gfxWallSh", "gfxLampSh", "gfxShadowAmt"]) assert.ok(settingDef(id)!.show!(get), `${id} shown`);
  s.set("gfxBloom", false);
  assert.ok(!settingDef("gfxBloomAmt")!.show!(get), "bloom strength follows bloom");
  s.set("gfxLight", "classic");
  for (const id of ["gfxBloom", "gfxVignette", "gfxContact", "gfxShadowAmt"]) assert.ok(!settingDef(id)!.show!(get), `${id} hidden`);
  assert.ok(!settingDef("gfxPainted")!.show, "painted shadows are always offered");
});

test("through the host: the options reach the renderer, the golem, the floor bake and the particles", () => {
  const g = host();
  assert.deepEqual({ ...gfx }, { ...GFX_DEFAULTS }, "defaults change nothing");
  assert.equal(golemStyle(), "redrawn");
  assert.deepEqual({ ...bakeStyle }, { wallShade: "soft", townBlend: true, relief: false });

  g.settings.applyGraphicsPreset("classic");
  assert.equal(gfx.enhanced, false); assert.equal(gfx.steps, 6); assert.equal(gfx.painted, true);
  assert.equal(golemStyle(), "original");
  assert.equal(bakeStyle.wallShade, "classic");
  assert.notEqual(itemIcon("arm"), (g.settings.set("gfxGolem", "redrawn"), itemIcon("arm")), "the iron arm icon follows the golem's sprites");

  g.settings.set("gfxBloom", true); g.settings.set("gfxBloomAmt", 50); g.settings.set("gfxFlicker", 30); g.settings.set("gfxShadowAmt", 150);
  assert.equal(gfx.bloom, 0.5); assert.equal(gfx.flicker, 0.3); assert.equal(gfx.shadowK, 1.5);
  g.settings.set("gfxBloom", false);
  assert.equal(gfx.bloom, 0, "bloom off");

  // the floor's chunks are dropped when how it is baked changes, and only then
  for (let i = 0; i < 3; i++) { g.update(1 / 60); g.render(); }
  assert.ok(g.view.chunkCount > 0);
  g.settings.set("gfxTownBlend", false);
  assert.equal(g.view.chunkCount, 0, "baked again at the next frame");
  assert.equal(bakeStyle.townBlend, false);
  g.render();
  assert.ok(g.view.chunkCount > 0);
  const n = g.view.chunkCount;
  g.settings.set("gfxBright", 90);
  assert.equal(g.view.chunkCount, n, "a lighting option does not touch the bake");

  // particles: none at 0%, all at 100% (drips keep their sound)
  g.settings.set("gfxParticles", 0);
  g.fx.clear(); for (let i = 0; i < 50; i++) g.spawn({ x: 0, y: 0, kind: "dust" });
  assert.equal(g.fx.list.length, 0);
  g.spawn({ x: 0, y: 0, kind: "drip" });
  assert.equal(g.fx.list.length, 1);
  g.settings.set("gfxParticles", 100);
  for (let i = 0; i < 50; i++) g.spawn({ x: 0, y: 0, kind: "dust" });
  assert.equal(g.fx.list.length, 51);

  // every page of the subsection draws, at every UI scale, in either lighting
  g.settings.resetGraphics();
  for (const scale of ["compact", "normal", "large"]) {
    g.settings.set("uiScale", scale);
    g.systemMenu.open(2);
    const sm = g.systemMenu as unknown as { cat: number; sub: number; gfxGroup: number };
    sm.cat = 1; sm.sub = 1;
    for (const light of ["enhanced", "classic"]) {
      g.settings.set("gfxLight", light);
      for (let p = 0; p < GRAPHICS_GROUPS.length; p++) { sm.gfxGroup = p; g.update(1 / 60); g.render(); }
    }
    g.systemMenu.close();
  }
  g.settings.resetGraphics();
});

test("the world renders in every preset (Classic lighting gathers no shadows)", () => {
  const g = host();
  for (const p of GRAPHICS_PRESETS) {
    g.settings.applyGraphicsPreset(p.id);
    for (let i = 0; i < 3; i++) { g.update(1 / 60); g.render(); }
  }
  g.settings.resetGraphics();
});
