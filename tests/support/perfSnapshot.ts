// Developer tool (not a test): times the world render through the real host at the largest view (2x zoom, 640x360),
// over Westwake's market square at several hours, under each graphics preset. Node's typed-array maths runs much as a
// browser's does, so the numbers compare presets with each other (the canvas calls of the snapshot canvas do not).
//
//   node scripts/perfBench.mjs [frames] [only]
import { RCanvas } from "./uiSnapshot";
import { installDom } from "./daySnapshot";
import { OVERWORLD_ID, SITE_AT } from "../../src/game/content/places";
import { Game } from "../../src/game/game";
import { createWorld, player, setFlag } from "../../src/game/world/world";
import { teleportTo } from "../../src/game/sim/debug";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { FLAGS } from "../../src/game/content/flags";
import { TS } from "../../src/game/content/tiles";
import { HI_W, HI_H } from "../../src/game/ui/scale";
import { GRAPHICS_PRESETS } from "../../src/game/ui/settings";
import { Lighting } from "../../src/game/light";
import { ShadowPass } from "../../src/game/view/shadows";
import { DX, DY } from "./dungeon";

/** Time spent in the lighting and shadow passes (the typed-array work this tool is for), by method. */
const spent = new Map<string, number>();
let depth = 0;
function instrument(name: string, proto: any) {
  for (const k of Object.getOwnPropertyNames(proto)) {
    const f = proto[k];
    if (k === "constructor" || typeof f !== "function") continue;
    proto[k] = function (this: unknown, ...a: unknown[]) {
      if (depth > 0) return f.apply(this, a);
      depth++;
      const t = performance.now();
      try { return f.apply(this, a); } finally { depth--; spent.set(`${name}.${k}`, (spent.get(`${name}.${k}`) ?? 0) + performance.now() - t); }
    };
  }
}
instrument("light", Lighting.prototype);
instrument("shadow", ShadowPass.prototype);

/* eslint-disable @typescript-eslint/no-explicit-any */
const mk = (w: number, h: number): RCanvas => {
  const c = (globalThis as any).document.createElement("canvas") as RCanvas;
  c.width = w; c.height = h; c.getContext();
  return c;
};

const SCENES: [string, string, number, number, number][] = [
  ["square_noon", "westwake", 52, 43, 12],
  ["square_dusk", "westwake", 52, 43, 18.6],
  ["square_night", "westwake", 52, 43, 23],
  ["gate_morning", "westwake", 104, 43, 8],
  ["halls", "dungeon", 35, 57, 1],
];

export function run(frames = 20, only = "", detail = false) {
  installDom();
  const rows: string[] = [];
  for (const [scene, site, tx0, ty0, hour] of SCENES) {
    if (only && !scene.includes(only)) continue;
    let area = site, tx = tx0, ty = ty0;
    if (site === "dungeon") { tx += DX; ty += DY; }
    if (site === "westwake") { area = OVERWORLD_ID; tx += SITE_AT.westwake.x; ty += SITE_AT.westwake.y; }
    const line: string[] = [scene.padEnd(14)];
    for (const p of GRAPHICS_PRESETS) {
      const g = new Game(mk(320, 180) as unknown as HTMLCanvasElement, mk(320, 180) as unknown as HTMLCanvasElement, mk(HI_W, HI_H) as unknown as HTMLCanvasElement);
      const w = createWorld(7);
      setFlag(w, FLAGS.golemEye); setFlag(w, FLAGS.golemArm); setFlag(w, FLAGS.tutorialDone);
      if (!teleportTo(w, player(w), area, tx * TS + 8, ty * TS + 8)) throw new Error(`no room at ${scene}`);
      g.resume(w);
      g.settings.applyGraphicsPreset(p.id);
      advanceDayTo(w, hour);
      (g as any).setZoom(2);
      for (let i = 0; i < 30; i++) g.update(1 / 60);
      // warm up (the chunks bake, the sprites' masks are read, the lights traced)
      for (let i = 0; i < 4; i++) (g as any).renderer.renderWorld();
      spent.clear();
      for (let i = 0; i < frames; i++) { g.update(1 / 60); (g as any).renderer.renderWorld(); }
      const ms = [...spent.values()].reduce((a, b) => a + b, 0) / frames;
      line.push(`${p.id} ${ms.toFixed(2).padStart(6)}ms`);
      if (detail) console.log("   ", p.id, [...spent].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / frames).toFixed(2)}`).join(", "));
    }
    rows.push(line.join("  "));
    console.log(line.join("  "));
  }
  return rows;
}
