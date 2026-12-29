// Developer tool (not a test): renders the same scenes under each graphics preset (and a few single options) through
// the real host, and the Settings > Display > Graphics pages, to PNG. For judging that every option does what it says.
//
//   node scripts/gfxPreview.mjs [only]      -> .preview/gfx/<name>.png
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, png, composite } from "./uiSnapshot";
import { installDom } from "./daySnapshot";
import { OVERWORLD_ID, SITE_AT } from "../../src/game/content/places";
import { Game } from "../../src/game/game";
import { createWorld, getArea, player, setFlag, type World } from "../../src/game/world/world";
import { teleportTo } from "../../src/game/sim/debug";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { FLAGS } from "../../src/game/content/flags";
import { TS } from "../../src/game/content/tiles";
import { HI_W, HI_H } from "../../src/game/ui/scale";
import { DX, DY } from "./dungeon";

/* eslint-disable @typescript-eslint/no-explicit-any */
const DT = 1 / 60;
const mk = (w: number, h: number): RCanvas => {
  const c = (globalThis as any).document.createElement("canvas") as RCanvas;
  c.width = w; c.height = h; c.getContext();
  return c;
};

function at(area: string, tx: number, ty: number): { g: Game; w: World; hi: RCanvas } {
  const site = area === "town" ? "westwake" : area === "surface" ? "ruins" : null;
  if (area === "dungeon" && tx >= 0) { tx += DX; ty += DY; }
  if (site) { area = OVERWORLD_ID; tx += SITE_AT[site].x; ty += SITE_AT[site].y; }
  const hi = mk(HI_W, HI_H);
  const g = new Game(mk(320, 180) as unknown as HTMLCanvasElement, mk(320, 180) as unknown as HTMLCanvasElement, hi as unknown as HTMLCanvasElement), w = createWorld(7);
  setFlag(w, FLAGS.golemEye); setFlag(w, FLAGS.golemArm); setFlag(w, FLAGS.tutorialDone);
  const s = tx < 0 ? getArea(w, area).start : { x: tx * TS + 8, y: ty * TS + 8 };
  if (!teleportTo(w, player(w), area, s.x, s.y)) throw new Error(`no room at ${area} ${tx},${ty}`);
  g.resume(w);
  return { g, w, hi };
}

function shot(g: Game): RCanvas {
  (g.canvas as unknown as RCanvas).getContext();
  g.render();
  const wc = g.canvas as unknown as RCanvas;
  const out = mk(wc.width, wc.height);
  (out.getContext() as any).drawImage(wc, 0, 0);
  return out;
}

const SCENES: [string, string, number, number, number][] = [
  ["square_dusk", "town", 47, 33, 18.4],
  ["square_noon", "town", 47, 33, 10.5],
  ["ruins_noon", "surface", 48, 37, 11],
  ["halls", "dungeon", 35, 57, 1],
];
const SETS: [string, Record<string, string | number | boolean>][] = [
  ["high", {}], ["epic", { preset: "epic" }], ["medium", { preset: "medium" }], ["low", { preset: "low" }], ["classic", { preset: "classic" }],
  ["noshadow", { gfxContact: false, gfxSun: false, gfxWallSh: false, gfxLampSh: false }],
  ["strong", { gfxShadowAmt: 150, gfxBloomAmt: 200, gfxBright: 70 }],
  ["noblend", { gfxTownBlend: false }],
];

export function run(dir = ".preview/gfx", only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  for (const [scene, area, tx, ty, hour] of SCENES) for (const [set, opts] of SETS) {
    const name = `${scene}_${set}`;
    if (only && !name.includes(only)) continue;
    const { g, w } = at(area, tx, ty);
    for (const [k, v] of Object.entries(opts)) { if (k === "preset") g.settings.applyGraphicsPreset(String(v)); else g.settings.set(k, v); }
    advanceDayTo(w, hour);
    for (let i = 0; i < 90; i++) g.update(DT);
    writeFileSync(`${dir}/${name}.png`, png(shot(g), 2));
    console.log(`${dir}/${name}.png`);
  }
  // the settings pages
  if (!only || only.includes("menu")) {
    for (const [scale, groups] of [["large", 4], ["compact", 4], ["normal", 1]] as const) {
      const { g, hi } = at("surface", 48, 37);
      g.settings.set("uiScale", scale);
      for (let i = 0; i < 10; i++) g.update(DT);
      g.systemMenu.open(2);
      const sm = g.systemMenu as any;
      sm.cat = 1; sm.sub = 0;
      const page = (name: string) => {
        for (let i = 0; i < 3; i++) { g.update(DT); (g.hiCanvas as any).getContext(); g.render(); }
        const base = mk(320, 180);
        writeFileSync(`${dir}/menu_${scale}_${name}.png`, png(composite(base, hi), 1));
        console.log(`${dir}/menu_${scale}_${name}.png`);
      };
      page("general");
      sm.sub = 1;
      for (let gi = 0; gi < groups; gi++) { sm.gfxGroup = gi; page(`graphics${gi}`); }
      if (scale === "large") { g.settings.set("gfxLight", "classic"); sm.gfxGroup = 0; page("graphics0_classic"); sm.gfxGroup = 1; page("graphics1_classic"); }
    }
  }
}
