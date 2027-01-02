// Developer tool (not a test): a yard of walls through the real host and the real renderer, to PNG. For judging that every
// wall has one shape (content/tiles.ts: WALL_RISE), and that nothing is lost behind one (view/seeThrough.ts).
//
//   node scripts/wallPreview.mjs [only]      -> .preview/walls/<scene>.png
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, composite, png } from "./uiSnapshot";
import { installDom } from "./daySnapshot";
import { FLAGS } from "../../src/game/content/flags";
import { FS, T, TS, WS } from "../../src/game/content/tiles";
import { HF, HW } from "../../src/game/content/halls";
import { Game } from "../../src/game/game";
import type { AreaData } from "../../src/game/map";
import { SIDES, asDir, mountPoint } from "../../src/game/content/facing";
import { RECIPES } from "../../src/game/content/build";
import { orderBlueprint, orderRemoveWall } from "../../src/game/sim/commands";
import { DUNGEON_AT } from "../../src/game/content/geography";
import { hungOnTile, oldWallAt } from "../../src/game/sim/build";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { learnAllPlans, teleportTo } from "../../src/game/sim/debug";
import { areaKit } from "../../src/game/town";
import { HI_H, HI_W } from "../../src/game/ui/scale";
import { AREAS } from "../../src/game/world/areas";
import { createWorld, getArea, player, setFlag, type World } from "../../src/game/world/world";

/* eslint-disable @typescript-eslint/no-explicit-any */
const mk = (w: number, h: number): RCanvas => {
  const c = (globalThis as any).document.createElement("canvas") as RCanvas;
  c.width = w; c.height = h; c.getContext();
  return c;
};

/** A yard laid out from a picture: `#` wall, `.` floor. `at`: the wall style of a tile. */
export function yard(id: string, rows: string[], at: (x: number, y: number) => number, floor: number = HF.COURT): AreaData {
  const w = rows[0].length, h = rows.length, k = areaKit(w, h);
  k.rect(0, 0, w, h, T.FLOOR, floor);
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === "#") k.set(x, y, T.WALL, at(x, y)); if (c === "%") k.set(x, y, T.CRACKED, floor); }));
  return {
    id, w, h, grid: k.grid, plan: k.grid.slice(), style: k.style, tvar: k.tvar, props: k.props, lights: k.lights, decals: k.decals, spots: k.spots, houses: k.houses,
    start: { x: 2 * TS, y: (h - 2) * TS }, outdoor: true, ambient: [0.3, 0.3, 0.42], rooms: [], loose: [], exits: [], drips: [], portals: [],
  };
}

const SHAPES = [
  "..............................",
  "..............................",
  "..#..#####..#..#####..######..",
  "............#..#...#..######..",
  "..#.........#..#...#..######..",
  "..#..#...#..#..#####..........",
  "..#..#...#..#...........#.....",
  "..#..##.##.........##..###..#.",
  "...................##...#..#..",
  "..............................",
  "##############################",
  "##############################",
  "####........######.....#######",
  "####........%%%%%%.....#######",
  "####...................#######",
  "####........######.....#######",
  "##############################",
  "##############################",
];
/** Every wall there is, a little run of each with a corner in it. */
export const ALL_WALLS: number[] = [...Object.values(HW), ...Object.entries(WS).filter(([k]) => k !== "HOUSE").map(([, v]) => v), ...Array.from({ length: 8 }, (_, i) => WS.HOUSE + i)];
const CELL_W = 5, CELL_H = 5, ACROSS = 9;
const kindsRows = () => Array.from({ length: Math.ceil(ALL_WALLS.length / ACROSS) * CELL_H + 1 }, (_, y) => Array.from({ length: ACROSS * CELL_W + 1 }, (_, x) => {
  const i = Math.floor(y / CELL_H) * ACROSS + Math.floor(x / CELL_W), cx = x % CELL_W, cy = y % CELL_H;
  return i < ALL_WALLS.length && x < ACROSS * CELL_W && ((cy === 1 && cx > 0) || (cx === 1 && cy > 0 && cy < 4) || (cx === 4 && cy === 3)) ? "#" : ".";
}).join(""));

AREAS.wallshapes = () => yard("wallshapes", SHAPES, () => HW.ROUGH);
AREAS.wallkinds = () => yard("wallkinds", kindsRows(), (x, y) => ALL_WALLS[Math.floor(y / CELL_H) * ACROSS + Math.floor(x / CELL_W)] ?? HW.ROUGH, FS.SLAB);

AREAS.wallturned = () => yard("wallturned", Array.from({ length: 20 }, (_, y) => Array.from({ length: 44 }, (_, x) => ((x === 33 && (y === 4 || y === 10)) || (x >= 36 && x <= 38 && y >= 4 && y <= 12 && (y === 4 || y === 12 || x !== 37)) ? "#" : ".")).join("")), () => HW.ROUGH, FS.SLAB);

function at(area: string, x: number, y: number, hour: number, preset: string): { g: Game; w: World } {
  const g = new Game(mk(320, 180) as unknown as HTMLCanvasElement, mk(320, 180) as unknown as HTMLCanvasElement, mk(HI_W, HI_H) as unknown as HTMLCanvasElement), w = createWorld(7);
  setFlag(w, FLAGS.golemEye); setFlag(w, FLAGS.golemArm); setFlag(w, FLAGS.tutorialDone);
  teleportTo(w, player(w), area, x * TS + 8, y * TS + 12);
  Object.assign(player(w), { x: x * TS + 8, y: y * TS + 12 });
  g.resume(w);
  g.settings.applyGraphicsPreset(preset);
  advanceDayTo(w, hour);
  return { g, w };
}
function shot(g: Game): RCanvas {
  (g.canvas as unknown as RCanvas).getContext();
  g.render();
  const wc = g.canvas as unknown as RCanvas, out = mk(wc.width, wc.height);
  (out.getContext() as any).drawImage(wc, 0, 0);
  return out;
}

/** [name, area, golem's tile x, y, hour, what is put there first, zoom, with the interface over it] */
type Scene = [string, string, number, number, number, ((g: Game, w: World) => void)?, number?, boolean?];
const row = (area: string, y: number, kinds: [string, number][]) => (_: Game, w: World) => { for (const [k, x] of kinds) getArea(w, area).addProp(k, x * TS + 8, y * TS + 15, k === "chest" || k === "barrel" ? {} : { lit: true }); };
/** Everything that can be turned, each of the four ways, and what hangs on walls on each side of some. */
const TURNABLE = ["chair", "table", "workbench", "forge", "anvil", "storage_chest", "barricade"];
const turnedYard = (_: Game, w: World) => {
  const a = getArea(w, "wallturned");
  TURNABLE.forEach((k, i) => SIDES.forEach((d, j) => a.addProp(k, (4 + i * 4) * TS + 8, (4 + j * 4) * TS + 14, asDir(d))));
  for (const [tx, ty] of [[33, 4], [33, 10]]) for (const d of SIDES) { const at = mountPoint(tx, ty, d); a.addProp(ty === 4 ? "torch" : "banner", at.x, at.y, { ...asDir(d), lit: true, v: 3 }); }
  for (const [x, y, d] of [[38, 6, "e"], [36, 8, "w"], [37, 4, "n"], [37, 4, "s"], [37, 12, "n"], [37, 12, "s"]] as const) { const at = mountPoint(x, y, d); a.addProp("torch", at.x, at.y, { ...asDir(d), lit: true }); }
};
/** Walls going up: plans, some of them part built, joined to walls that stand. */
const building = (_: Game, w: World) => {
  const a = getArea(w, "wallturned"), pl = player(w), kinds = ["wall_rough", "wall_timber", "wall_brick", "wall_royal"];
  kinds.forEach((k, i) => { for (let x = 0; x < 6; x++) { const r = orderBlueprint(w, pl, k, 4 + x, 5 + i * 4); if (!r.ok) throw new Error(r.reason); if (x < 2) a.setPlaced(r.prop.id, RECIPES[k].cost.map((c) => ({ ...c }))); else if (x === 2) a.setPlaced(r.prop.id, [{ item: RECIPES[k].cost[0].item, n: 1 }]); } });
  kinds.forEach((k, i) => { for (let y = 0; y < 3; y++) a.addProp(RECIPES[k].prop, 13 * TS + 8 + i * 48, (5 + y) * TS + 14, { recipe: k, v: RECIPES[k].v, refund: RECIPES[k].cost }); });
  kinds.forEach((k, i) => { for (let x = 0; x < 2; x++) a.addProp(RECIPES[k].prop, (13 + i * 3 + x) * TS + 8, 9 * TS + 14, { recipe: k, v: RECIPES[k].v, refund: RECIPES[k].cost }); });
};
const step = (g: Game, n = 1) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.render(); } };
/** The build menu open at `tab`, plan `recipe` taken up, and the pointer taken to a tile (and dragged on to another, held down). */
const menu = (tab: string, recipe: string, from: [number, number], to?: [number, number], shift = false, turnedBy = 0) => (g: Game) => {
  const px = (t: [number, number]): [number, number] => { const c = g.renderer.lastView; return [((t[0] * TS + 8 - c.x) * 320) / g.vw, ((t[1] * TS + 10 - c.y) * 180) / g.vh]; };
  learnAllPlans(g.world);
  step(g, 30);
  g.hud.rail.open("build"); g.hud.build.tab = tab; step(g, 30); g.hud.build.pick(recipe);
  g.pointerMove(...px(from)); step(g, 3);
  for (let i = 0; i < turnedBy; i++) { g.keyDown("r"); step(g); g.keyUp("r"); step(g); }
  if (!to) return;
  if (shift) g.keyDown("shift");
  g.pointerDown(0, ...px(from)); step(g, 2); g.pointerMove(...px(to)); step(g, 3);
};
/** Remove, drawn along the halls' own north wall behind the golem: what is marked, and one of them taken out. */
const halls = (g: Game, w: World) => {
  const a = g.area, pl = player(w), px = Math.floor(pl.x / TS), py = Math.floor(pl.y / TS);
  let at: [number, number] | null = null;
  for (let r = 1; r < 12 && !at; r++) for (let dx = -r; dx <= r && !at; dx++) if ([0, 1, 2, 3, 4].every((i) => oldWallAt(w, a, px + dx + i, py - r) && !hungOnTile(a, px + dx + i, py - r).length)) at = [px + dx, py - r];
  if (!at) throw new Error("no wall of the halls near by");
  const [x, y] = at;
  orderRemoveWall(w, pl, x + 2, y); a.removeProp(a.wallAt(x + 2, y)!.id);
  orderRemoveWall(w, pl, x, y); orderRemoveWall(w, pl, x + 1, y);
  step(g, 30); g.hud.rail.open("build"); step(g, 30); g.hud.build.toggleRemove(); step(g, 30);
  const c = g.renderer.lastView; g.pointerMove((((x + 4) * TS + 8 - c.x) * 320) / g.vw, ((y * TS + 8 - c.y) * 180) / g.vh); step(g, 3);
};
const SOUTH: [string, number][] = [["chest", 5], ["chair", 6], ["torch_post", 7], ["brazier", 9]];
/** Litter on the floor, and the same again with a wall built over it. */
const littered = (_: Game, w: World) => {
  const a = getArea(w, "wallturned");
  ["h_page", "h_books", "mosspatch", "weeds", "debris", "tuft", "bones"].forEach((kind, i) => { for (const y of [6, 10]) a.addDecal({ kind, x: (5 + i * 2) * TS + 5, y: y * TS + 8, v: 0, w: 14 }); });
  for (let i = 0; i < 7; i++) a.addProp(RECIPES.wall_rough.prop, (5 + i * 2) * TS + 8, 10 * TS + 14, { recipe: "wall_rough", v: RECIPES.wall_rough.v, refund: RECIPES.wall_rough.cost });
};
const SCENES: Scene[] = [
  ["littered", "wallturned", 11, 8, 12, littered, 1.5],
  ["shapes", "wallshapes", 10, 4.4, 12], ["shapes_behind", "wallshapes", 7, 1.2, 12, row("wallshapes", 1, [["chest", 9], ["chair", 16], ["torch_post", 23]])],
  ["room", "wallshapes", 9, 14, 12, row("wallshapes", 15, SOUTH)], ["room_south", "wallshapes", 8, 15.2, 12, row("wallshapes", 15, SOUTH)], ["room_outside", "wallshapes", 8, 9.1, 12, row("wallshapes", 15, SOUTH)],
  ["turned_a", "wallturned", 13, 11, 12, turnedYard, 1.5], ["turned_b", "wallturned", 34, 8, 12, turnedYard], ["turned_night", "wallturned", 34, 8, 1, turnedYard],
  ["room_tool", "wallshapes", 8, 13, 12, (g, w) => { row("wallshapes", 15, SOUTH)(g, w); step(g, 30); g.hud.rail.open("build"); step(g, 30); g.hud.build.toggleRemove(); }],
  ["halls_remove", "dungeon", DUNGEON_AT.x + 12, DUNGEON_AT.y + 26, 12, halls, undefined, true],
  ["building", "wallturned", 11, 11, 12, building],
  ["menu_run", "wallturned", 13, 11, 12, menu("walls", "wall_rough", [14, 8], [21, 8]), 1.5, true], ["menu_room", "wallturned", 13, 13, 12, menu("walls", "wall_timber", [14, 8], [21, 12], true), 1.5, true],
  ["menu_torch", "wallturned", 30, 11, 12, menu("light", "wall_torch", [36, 8]), 1.5, true], ["menu_table", "wallturned", 13, 11, 12, menu("furniture", "table", [17, 9], undefined, false, 1), 1.5, true],
  ["kinds_a", "wallkinds", 11, 5.6, 12, undefined, 2], ["kinds_b", "wallkinds", 34, 5.6, 12, undefined, 2], ["kinds_c", "wallkinds", 11, 15.6, 12, undefined, 2], ["kinds_d", "wallkinds", 34, 15.6, 12, undefined, 2],
];

export function run(dir = ".preview/walls", only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  for (const [name, area, x, y, hour, act, zoom, ui] of SCENES) {
    if (only && !only.split(",").some((p) => name.includes(p))) continue;
    const { g, w } = at(area, x, y, hour, "high");
    if (ui) {
      act?.(g, w);
      const base = shot(g), hi = (g as any).hiCanvas as RCanvas;
      writeFileSync(`${dir}/${name}.png`, png(composite(base, hi), 1));
      console.log(`${dir}/${name}.png`);
      continue;
    }
    act?.(g, w);
    if (zoom) g.setZoom(zoom);
    for (let i = 0; i < 60; i++) { g.update(1 / 60); if (i % 6 === 0) g.render(); }
    writeFileSync(`${dir}/${name}.png`, png(shot(g), zoom ? 2 : 3));
    console.log(`${dir}/${name}.png`);
  }
}
