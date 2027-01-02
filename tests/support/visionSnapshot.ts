// Developer tool (not a test): golem vision through the real host and the real renderer, with the interface over it, to PNG.
// For judging what it is for: that the shape on the ground is what the golem sees, that the world under it is still there to
// be looked at, that what each thing is can be told at a glance, and that the card says what it should.
//
//   node scripts/visionPreview.mjs [scene,scene]      -> .preview/vision/<scene>.png
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, composite, png } from "./uiSnapshot";
import { installDom } from "./daySnapshot";
import { standAt } from "./places";
import { OVERWORLD_ID } from "../../src/game/content/places";
import { FLAGS } from "../../src/game/content/flags";
import { TS } from "../../src/game/content/tiles";
import { Game } from "../../src/game/game";
import { ARTIFICERY_WORKER } from "../../src/game/map";
import { visionTargets } from "../../src/game/sim/analysis";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { learnAllPlans, teleportTo } from "../../src/game/sim/debug";
import { maxHpOf } from "../../src/game/content/durability";
import { HI_H, HI_W } from "../../src/game/ui/scale";
import { createWorld, currentArea, getArea, player, setFlag, type World } from "../../src/game/world/world";

/* eslint-disable @typescript-eslint/no-explicit-any */
const mk = (w: number, h: number): RCanvas => {
  const c = (globalThis as any).document.createElement("canvas") as RCanvas;
  c.width = w; c.height = h; c.getContext();
  return c;
};
const OVER = OVERWORLD_ID;
const step = (g: Game, n = 1) => { for (let i = 0; i < n; i++) { g.update(1 / 60); if (i % 10 === 0) { (g.canvas as unknown as RCanvas).getContext(); g.render(); } } };

export interface Scene {
  /**
   * Where the golem stands (tests/support/places.ts), or beside what: the first thing in an area of that kind, and how many
   * tiles off it. At what hour, and how far the view is zoomed.
   */
  at: [string, number, number] | [string, string, number, number]; hour?: number; zoom?: number;
  act?: (w: World) => void;
  /** What the pointer is on: the nearest thing of this kind (sim/analysis.ts: VisionTarget.kind), or a tile from the golem's. */
  point?: string | [number, number];
  /** Seconds since Z: 1.5 unless a moment of the sweep is wanted. */
  after?: number;
}
export function picture(s: Scene): RCanvas {
  const g = new Game(mk(320, 180) as any, mk(320, 180) as any, mk(HI_W, HI_H) as any), w = createWorld(7), pl = player(w);
  for (const f of [FLAGS.golemEye, FLAGS.golemArm, FLAGS.tutorialDone]) setFlag(w, f);
  const [place, what] = s.at;
  advanceDayTo(w, s.hour ?? 12);
  let to;
  if (typeof what === "number") to = standAt(w, place, what, s.at[2] as number);
  else {
    const a = getArea(w, place), t = a.props.find((p) => p.kind === what) ?? w.actors.find((b) => b.area === place && (b.npc ?? b.definition) === what);
    if (!t) throw new Error(`no ${what}: ${[...new Set(w.actors.filter((b) => b.area === place).map((b) => b.npc ?? b.definition))].join(" ")}`);
    to = { area: place, x: t.x + s.at[2] * TS, y: t.y + (s.at[3] as number) * TS };
  }
  if (!teleportTo(w, pl, to.area, to.x, to.y)) throw new Error(`no room at ${s.at}`);
  s.act?.(w);
  g.resume(w);
  g.setZoom(s.zoom ?? 1.5);
  step(g, 60);
  g.keyDown("z"); step(g, 1); g.keyUp("z"); step(g, Math.round((s.after ?? 1.5) * 60));
  if (s.point) {
    const c = g.renderer.lastView, t = typeof s.point === "string" ? visionTargets(w, currentArea(w)).filter((v) => v.kind.startsWith(s.point as string)).sort((a, b) => Math.hypot(a.x - pl.x, a.y - pl.y) - Math.hypot(b.x - pl.x, b.y - pl.y))[0] : { x: pl.x + s.point[0] * TS, y: pl.y + s.point[1] * TS, height: 0 };
    if (!t) console.log("nothing to point at:", s.point, [...new Set(visionTargets(w, currentArea(w)).map((v) => v.kind))].join(" "));
    else { g.pointerMove(((t.x - c.x) * 320) / g.vw, ((t.y - Math.min(6, t.height / 2) - c.y) * 180) / g.vh); step(g, 20); }
  }
  (g.canvas as unknown as RCanvas).getContext(); g.render();
  // (the UI layer of 320x180 under the fine one: the golem's bars, and the readout of what is still to be read)
  const hi = g.hiCanvas as unknown as RCanvas, ui = mk(hi.width, hi.height);
  (ui.getContext() as any).drawImage(g.uiCanvas, 0, 0, hi.width, hi.height);
  return composite(composite(g.canvas as unknown as RCanvas, ui), hi);
}

const WX = ARTIFICERY_WORKER.x / TS, WY = ARTIFICERY_WORKER.y / TS;
const ruined = (kind: string, share: number) => (w: World) => { for (const p of currentArea(w).props) if (p.kind === kind) p.dmg = maxHpOf(kind) * (1 - share); };
export const SCENES: Record<string, Scene> = {
  worker: { at: ["dungeon", Math.floor(WX) + 2, Math.floor(WY)], point: "actor:worker_golem" },
  bench: { at: ["dungeon", Math.floor(WX) + 2, Math.floor(WY)], point: "prop:workbench", act: (w) => { learnAllPlans(w); ruined("workbench", 0.1)(w); } },
  wall: { at: ["dungeon", Math.floor(WX) + 2, Math.floor(WY)], point: [0, -2] },
  guardian: { at: ["dungeon", "guardian", 0, 3], point: "actor:guardian" },
  collector: { at: ["dungeon", "collector", -2, 1], point: "prop:collector" },
  crystal: { at: ["dungeon", "manacrystal", -2, 2], zoom: 2, point: "prop:manacrystal" },
  charger: { at: ["dungeon", "manacharger", -2, 2], point: "prop:manacharger" },
  circle: { at: ["dungeon", "runesite", 0, 2], zoom: 2, point: "prop:runesite" },
  skeleton: { at: ["dungeon", "skeleton", 2, 2], point: "actor:skeleton", after: 0.5 },
  town: { at: ["town", 52, 47], zoom: 2, point: "actor:" },
  sweep: { at: ["town", 52, 47], zoom: 2, after: 0.17 },
  street: { at: ["town", 44, 63], zoom: 2, hour: 20, point: "actor:" },
  camp: { at: [OVER, "goblin", 4, 3], point: "actor:goblin", after: 0.35 },
  animal: { at: [OVER, "wolf", 2, 2], point: "actor:wolf", after: 0.5 },
  ruins: { at: ["surface", 22, 13], zoom: 1.5, hour: 10 },
};

export function run(dir = ".preview/vision", only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  for (const [name, s] of Object.entries(SCENES)) {
    if (only && !only.split(",").includes(name)) continue;
    try { writeFileSync(`${dir}/${name}.png`, png(picture(s), 1)); console.log(`${dir}/${name}.png`); } catch (e) { console.log(`${name}: ${e}`); }
  }
}
