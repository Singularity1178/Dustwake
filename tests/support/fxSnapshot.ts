// Developer tool (not a test): renders a handful of places through the real host (a Game on a pixel canvas) to
// PNG, for judging the look of the lighting and shadow passes: Westwake round the clock, the wild, and the halls.
//
//   node scripts/fxPreview.mjs [prefix]      -> .preview/fx/<prefix><name>.png
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { installDom } from "./daySnapshot";
import { OVERWORLD_ID, SITE_AT } from "../../src/game/content/places";
import { Game } from "../../src/game/game";
import { createWorld, getArea, player, setFlag, type World } from "../../src/game/world/world";
import { teleportTo } from "../../src/game/sim/debug";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { FLAGS } from "../../src/game/content/flags";
import { TS } from "../../src/game/content/tiles";
import { DX, DY } from "./dungeon";

/* eslint-disable @typescript-eslint/no-explicit-any */
const DT = 1 / 60;
const mk = (w: number, h: number): RCanvas => {
  const c = (globalThis as any).document.createElement("canvas") as RCanvas;
  c.width = w; c.height = h; c.getContext();
  return c;
};

function at(area: string, tx: number, ty: number, wide: boolean): { g: Game; w: World } {
  const site = area === "town" ? "westwake" : area === "surface" ? "ruins" : null;
  if (area === "dungeon" && tx >= 0) { tx += DX; ty += DY; }
  if (site) { area = OVERWORLD_ID; tx += SITE_AT[site].x; ty += SITE_AT[site].y; }
  const g = new Game(mk(320, 180) as unknown as HTMLCanvasElement, mk(320, 180) as unknown as HTMLCanvasElement), w = createWorld(7);
  if (wide) setFlag(w, FLAGS.golemEye);
  setFlag(w, FLAGS.golemArm);
  if (area !== "dungeon") setFlag(w, FLAGS.tutorialDone);
  const s = tx < 0 ? getArea(w, area).start : { x: tx * TS + 8, y: ty * TS + 8 };
  if (!teleportTo(w, player(w), area, s.x, s.y)) throw new Error(`no room at ${area} ${tx},${ty}`);
  g.resume(w);
  return { g, w };
}

function shot(g: Game): RCanvas {
  (g.canvas as unknown as RCanvas).getContext();
  g.render();
  const wc = g.canvas as unknown as RCanvas;
  const out = mk(wc.width, wc.height);
  (out.getContext() as any).drawImage(wc, 0, 0);
  return out;
}

const SHOTS: [string, string, number, number, boolean, number][] = [
  ["town_square_noon", "town", 47, 33, true, 12],
  ["town_square_morning", "town", 47, 33, true, 8],
  ["town_square_dusk", "town", 47, 33, true, 18.4],
  ["town_square_night", "town", 47, 33, true, 1],
  ["town_low_noon", "town", 44, 46, true, 15],
  ["town_low_night", "town", 44, 46, true, 23],
  ["surface_noon", "surface", 48, 37, true, 11],
  ["surface_night", "surface", 48, 37, true, 1],
  ["dungeon_greathall", "dungeon", 35, 57, false, 1],
  ["dungeon_library", "dungeon", 10, 48, false, 1],
  ["dungeon_start", "dungeon", 9, 58, false, 1],
  ["dungeon_throne", "dungeon", 34, 29, false, 12],
  ["dungeon_barracks", "dungeon", 59, 37, false, 1],
  ["tavern_night", "town_tavern", -1, -1, false, 22],
];

export function run(dir = ".preview/fx", prefix = "", only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  for (const [name, area, tx, ty, wide, hour] of SHOTS) {
    if (only && !name.includes(only)) continue;
    const { g, w } = at(area, tx, ty, wide);
    advanceDayTo(w, hour);
    for (let i = 0; i < 90; i++) g.update(DT);
    const t0 = Date.now();
    const c = shot(g);
    writeFileSync(`${dir}/${prefix}${name}.png`, png(c, 2));
    console.log(`${dir}/${prefix}${name}.png ${c.width}x${c.height} (${Date.now() - t0} ms)`);
  }
}
