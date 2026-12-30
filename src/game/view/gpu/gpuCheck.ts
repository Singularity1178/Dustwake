// Developer tool (not player-facing; open the game with ?debug and call window.dustwake.gpuCheck()): light the same
// frame with both lighting engines, the CPU one (light.ts, the reference the snapshot tests hold) and the GPU pass
// (gpuLighting.ts), and say how far apart the two pictures are, and how long each took.
//
// It needs a real WebGL2, so it cannot run in Node with the other tests: scripts/gpuCheck.mjs drives it in a headless
// browser. The scenes are the performance bench's (tests/support/perfSnapshot.ts): Westwake's square at noon, dusk and
// night, its gate in the morning, a room there and a shop's glass front, and the buried halls, each under every graphics
// preset.
//
// The two engines do the same arithmetic, the CPU in 64-bit floats and the GPU in 32-bit, so a pixel whose light sits
// within a hair of the edge of a dithered band can land a band apart. That is the only difference there should be:
// nearly every pixel identical, and the rest one band off.
import type { Game } from "../../game";
import { createWorld, player, setFlag } from "../../world/world";
import { teleportTo } from "../../sim/debug";
import { advanceDayTo } from "../../sim/daytime";
import { FLAGS } from "../../content/flags";
import { TS } from "../../content/tiles";
import { DUNGEON_AT } from "../../content/geography";
import { OVERWORLD_ID, SITE_AT } from "../../content/places";
import { GRAPHICS_PRESETS, GRAPHICS_PRESET_KEYS, type SettingValue } from "../../ui/settings";

/** Name, site, tile x, tile y, hour. */
export const GPU_SCENES: [string, string, number, number, number][] = [
  ["square_noon", "westwake", 52, 43, 12],
  ["square_dusk", "westwake", 52, 43, 18.6],
  ["square_night", "westwake", 52, 43, 23],
  ["gate_morning", "westwake", 104, 43, 8],
  // in a house, with its roof off, and in front of one that is seen into (docs/world/buildings.md)
  ["tavern_night", "westwake", 44, 57, 22],
  ["tavern_noon", "westwake", 44, 57, 12],
  ["glass_dusk", "westwake", 67, 40, 18.6],
  ["halls", "dungeon", 35, 57, 1],
];

export interface GpuCheckOptions {
  /** Only the scenes / presets whose name contains this. */
  scenes?: string; presets?: string;
  /** Frames timed per engine (0: none). */
  frames?: number;
  /** Zoom level (2: the largest view, 640x360). */
  zoom?: number;
  /** Also return the two frames and their difference as PNG data URLs. */
  images?: boolean;
}

export interface GpuCheckRow {
  scene: string; preset: string; w: number; h: number;
  /** The engine that lit the frame when the GPU was asked for ("cpu": there is no usable WebGL2 here). */
  backend: "cpu" | "gpu";
  /** Lighting the frame twice on the CPU gave the same pixels (else the scene itself moves, and the comparison means little). */
  steady: boolean;
  /** Share of pixels (%) that are identical, within 2 and within 8 levels (of 255) on every channel. */
  same: number; within2: number; within8: number;
  /** The largest and the mean difference of a channel. */
  max: number; mean: number;
  /** Milliseconds per world frame (drawing the sprites included), each engine. */
  cpuMs: number; gpuMs: number;
  png?: { cpu: string; gpu: string; diff: string };
}

function png(data: Uint8ClampedArray, w: number, h: number): string {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!, img = ctx.createImageData(w, h);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

export function gpuCheck(g: Game, o: GpuCheckOptions = {}): GpuCheckRow[] {
  const rows: GpuCheckRow[] = [];
  const R = g.renderer, frames = o.frames ?? 20, zoom = o.zoom ?? 2;
  const kept = new Map<string, SettingValue>(GRAPHICS_PRESET_KEYS.map((k) => [k, g.settings.get(k)]));
  const grab = () => new Uint8ClampedArray(g.wctx.getImageData(0, 0, g.vw, g.vh).data);
  try {
    R.bare = true;
    for (const [scene, site, tx0, ty0, hour] of GPU_SCENES) {
      if (o.scenes && !scene.includes(o.scenes)) continue;
      let area = site, tx = tx0, ty = ty0;
      if (site === "dungeon") { tx += DUNGEON_AT.x; ty += DUNGEON_AT.y; }
      if (site === "westwake") { area = OVERWORLD_ID; tx += SITE_AT.westwake.x; ty += SITE_AT.westwake.y; }
      for (const p of GRAPHICS_PRESETS) {
        if (o.presets && !p.id.includes(o.presets)) continue;
        const w = createWorld(7);
        setFlag(w, FLAGS.golemEye); setFlag(w, FLAGS.golemArm); setFlag(w, FLAGS.tutorialDone);
        if (!teleportTo(w, player(w), area, tx * TS + 8, ty * TS + 8)) throw new Error(`no room at ${scene}`);
        g.resume(w);
        g.settings.applyGraphicsPreset(p.id);
        advanceDayTo(w, hour);
        g.setZoom(zoom);
        for (let i = 0; i < 30; i++) g.update(1 / 60);
        // warm up (the chunks bake, the sprites' masks are read, the lights traced), then the same frame three times
        R.force = "cpu";
        for (let i = 0; i < 4; i++) R.renderWorld();
        const a = grab();
        R.renderWorld();
        const a2 = grab();
        R.force = "gpu";
        R.renderWorld();
        const b = grab(), backend = R.backend, W = g.vw, H = g.vh, n = W * H;
        let same = 0, w2 = 0, w8 = 0, max = 0, sum = 0, steady = true;
        const d = o.images ? new Uint8ClampedArray(n * 4) : null;
        for (let i = 0; i < n; i++) {
          const k = i * 4;
          const dr = Math.abs(a[k] - b[k]), dg = Math.abs(a[k + 1] - b[k + 1]), db = Math.abs(a[k + 2] - b[k + 2]), m = Math.max(dr, dg, db);
          if (a[k] !== a2[k] || a[k + 1] !== a2[k + 1] || a[k + 2] !== a2[k + 2]) steady = false;
          if (m === 0) same++;
          if (m <= 2) w2++;
          if (m <= 8) w8++;
          if (m > max) max = m;
          sum += dr + dg + db;
          // (the difference, sixteen times over, so that one level shows)
          if (d) { d[k] = dr * 16; d[k + 1] = dg * 16; d[k + 2] = db * 16; d[k + 3] = 255; }
        }
        let cpuMs = 0, gpuMs = 0;
        if (frames > 0) {
          R.force = "cpu";
          let t = performance.now();
          for (let i = 0; i < frames; i++) R.renderWorld();
          cpuMs = (performance.now() - t) / frames;
          R.force = "gpu";
          R.renderWorld(); R.gpuFinish();
          t = performance.now();
          for (let i = 0; i < frames; i++) R.renderWorld();
          R.gpuFinish();
          gpuMs = (performance.now() - t) / frames;
        }
        const pct = (v: number) => Math.round((v / n) * 1e5) / 1e3;
        rows.push({
          scene, preset: p.id, w: W, h: H, backend, steady, same: pct(same), within2: pct(w2), within8: pct(w8), max, mean: Math.round((sum / (n * 3)) * 1e4) / 1e4,
          cpuMs: Math.round(cpuMs * 100) / 100, gpuMs: Math.round(gpuMs * 100) / 100,
          png: d ? { cpu: png(a, W, H), gpu: png(b, W, H), diff: png(d, W, H) } : undefined,
        });
      }
    }
  } finally {
    R.force = null; R.bare = false;
    for (const [k, v] of kept) g.settings.set(k, v);
  }
  return rows;
}
