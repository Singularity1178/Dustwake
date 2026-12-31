// Developer tool (not a test): a street of houses on a lawn, through the real host and the real renderer, to PNG. For
// judging what is seen of a house and how it is lit (docs/world/buildings.md) without the rest of the town in the way.
//
//   node scripts/housePreview.mjs [only]      -> .preview/houses/<scene>_<preset>.png
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { installDom } from "./daySnapshot";
import { FLAGS } from "../../src/game/content/flags";
import { FS, T, TS } from "../../src/game/content/tiles";
import { BUILDINGS, building, type Building } from "../../src/game/content/town";
import { VILLAGES } from "../../src/game/content/villages";
import { ZONE } from "../../src/game/content/places";
import { Game } from "../../src/game/game";
import { raise } from "../../src/game/houseRooms";
import type { AreaData } from "../../src/game/map";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { teleportTo } from "../../src/game/sim/debug";
import { areaKit } from "../../src/game/town";
import { HI_H, HI_W } from "../../src/game/ui/scale";
import { AREAS } from "../../src/game/world/areas";
import { doorTiles, doorsOf, houseById, type House } from "../../src/game/world/houses";
import { createWorld, getArea, player, setFlag, type World } from "../../src/game/world/world";

/* eslint-disable @typescript-eslint/no-explicit-any */
const mk = (w: number, h: number): RCanvas => {
  const c = (globalThis as any).document.createElement("canvas") as RCanvas;
  c.width = w; c.height = h; c.getContext();
  return c;
};

/** A lawn with these buildings on it: [building, zone, x, y]. */
export function lot(id: string, w: number, h: number, rows: [Building, string, number, number][]): AreaData {
  const k = areaKit(w, h);
  k.rect(0, 0, w, h, T.FLOOR, FS.GRASS);
  for (const [b, zone, x, y] of rows) raise(k, zone, { ...b, x, y });
  return {
    id, w, h, grid: k.grid, plan: k.grid.slice(), style: k.style, tvar: k.tvar, props: k.props, lights: k.lights, decals: k.decals, spots: k.spots, houses: k.houses,
    start: { x: 8 * TS, y: (h - 4) * TS }, outdoor: true, ambient: [0.3, 0.3, 0.42], rooms: [], loose: [], exits: [], drips: [], portals: [],
  };
}
export const LOT = "testlot";
/** Every building with a room, in rows: what the layout audit looks over. */
export function everyHouse(): AreaData {
  const rows: [Building, string, number, number][] = [];
  let x = 3, y = 4, low = 0;
  for (const [b, zone] of [...BUILDINGS.map((b) => [b, ZONE.westwake] as const), ...VILLAGES.flatMap((v) => v.houses.map((b) => [b, v.id as string] as const))]) {
    if (!b.door) continue;
    if (x + b.w > 97) { x = 3; y += low + 4; low = 0; }
    rows.push([b, zone, x, y]); x += b.w + 3; low = Math.max(low, b.h);
  }
  return lot("everyhouse", 100, y + low + 5, rows);
}
AREAS[LOT] = () => lot(LOT, 84, 46, [[building("smithy"), ZONE.westwake, 6, 8], [building("jeweler"), ZONE.westwake, 24, 9], [building("cot_well_w"), ZONE.westwake, 40, 10], [building("house_w1"), ZONE.westwake, 53, 9], [building("townhouse_w"), ZONE.westwake, 67, 9], [{ ...building("house_n"), more: [{ side: "n", at: 5 }, { side: "w", at: 4 }, { side: "e", at: 4 }] }, ZONE.westwake, 8, 28]]);

function at(x: number, y: number, hour: number, preset: string): { g: Game; w: World } {
  const g = new Game(mk(320, 180) as unknown as HTMLCanvasElement, mk(320, 180) as unknown as HTMLCanvasElement, mk(HI_W, HI_H) as unknown as HTMLCanvasElement), w = createWorld(7);
  setFlag(w, FLAGS.golemEye); setFlag(w, FLAGS.golemArm); setFlag(w, FLAGS.tutorialDone);
  teleportTo(w, player(w), LOT, x, y);
  Object.assign(player(w), { x, y });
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

const SMITHY = "town_smithy", JEWELER = "town_jeweler", COTTAGE = "home_westwake_cot_well_w", FOUR = "home_westwake_house_n";
const px = (h: House, cx: number, cy: number) => ({ x: (h.x + 1 + cx) * TS + 8, y: (h.y + 1 + cy) * TS + 12 });
/** [name, hour, house, where in its room the golem stands (tiles), what is done to the place first, frames to run at the end] */
type Scene = [string, number, string, number, number, ((g: Game, w: World, h: House) => void)?, number?];
const SCENES: Scene[] = [
  ["closed_noon", 12, SMITHY, 11, 10], ["closed_night", 23, SMITHY, 11, 10],
  ["inside_noon", 12, SMITHY, 6, 4], ["inside_night", 23, SMITHY, 6, 4],
  ["glass_noon", 12, JEWELER, 6, 9], ["glass_night", 23, JEWELER, 6, 9], ["glass_inside", 12, JEWELER, 3, 4],
  ["window_night", 23, COTTAGE, 1, 7], ["window_noon", 12, COTTAGE, 1, 7], ["cottage_inside", 20, COTTAGE, 3, 3.6],
  ["breach_noon", 12, SMITHY, 14, 4, (_, w, h) => getArea(w, LOT).setTile(h.x + h.w - 1, h.y + 4, T.FLOOR)],
  ["breach_night", 23, SMITHY, 14, 4, (_, w, h) => getArea(w, LOT).setTile(h.x + h.w - 1, h.y + 4, T.FLOOR)],
  ["breach_front", 12, SMITHY, 9, 10, (_, w, h) => { getArea(w, LOT).setTile(h.x + 9, h.y + h.h - 1, T.FLOOR); getArea(w, LOT).setTile(h.x + 10, h.y + h.h - 1, T.FLOOR); }],
  ["dooropen_night", 23, SMITHY, 5, 9, (_, w, h) => getArea(w, LOT).setDoor(h.door.x, h.door.y, true)],
  ["fade_noon", 12, SMITHY, 6, 10, (_, w, h) => { const at = px(h, 6, 4); Object.assign(player(w), at); }, 8],
  // the one with a door in every wall
  ["doors_noon", 12, FOUR, 4.5, 9.5], ["doors_night", 23, FOUR, 4.5, 9.5], ["doors_inside", 12, FOUR, 5, 4], ["doors_north", 12, FOUR, 6, -3], ["doors_side", 12, FOUR, -4, 3],
  ["doors_open", 12, FOUR, 4.5, 9.5, (_, w, h) => { const a = getArea(w, LOT); for (const d of doorsOf(h)) for (const [x, y] of doorTiles(h, d)) a.setDoor(x, y, true); }],
  ["doors_peek", 12, FOUR, -2.2, 3, (_, w, h) => { const a = getArea(w, LOT), d = h.more![1]; a.setDoor(d.x, d.y, true); a.openDoors.set(d.y * a.w + d.x, w.time); }, 20],
  ["doors_peeknight", 22, FOUR, -2.2, 3, (_, w, h) => { const a = getArea(w, LOT), d = h.more![1]; a.setDoor(d.x, d.y, true); a.openDoors.set(d.y * a.w + d.x, w.time); }, 20],
  // looked into by the west door, then gone into: what the peek had cleared is to stay clear
  ...[2, 8, 16, 30, 60].map((n): Scene => [`enter_${String(n).padStart(2, "0")}`, 12, FOUR, -2.2, 3, (g, w, h) => {
    const a = getArea(w, LOT), d = h.more![1], hold = () => { a.setDoor(d.x, d.y, true); a.openDoors.set(d.y * a.w + d.x, w.time); };
    hold(); for (let i = 0; i < 90; i++) { hold(); g.update(1 / 60); }
    Object.assign(player(w), px(h, 0, 3));
  }, n]),
  ["doors_roofs", 12, FOUR, 4.5, 9.5, (g) => { g.debugRoofs = true; }],
  ["house_two", 20, "home_westwake_house_w1", 6, 4], ["townhouse", 20, "home_westwake_townhouse_w", 7, 4],
];

export function run(dir = ".preview/houses", only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  const presets = only.includes(":") ? only.split(":")[1].split(",") : ["high"], pick = only.split(":")[0];
  for (const [name, hour, id, cx, cy, act, last] of SCENES) for (const preset of presets) {
    if (pick && !pick.split(",").some((p) => name.includes(p))) continue;
    const h = houseById(AREAS[LOT](), id)!, p = px(h, cx, cy), { g, w } = at(p.x, p.y, hour, preset);
    if (act && !last) act(g, w, houseById(getArea(w, LOT), id)!);
    for (let i = 0; i < 60; i++) g.update(1 / 60);
    if (act && last) { act(g, w, houseById(getArea(w, LOT), id)!); for (let i = 0; i < last; i++) g.update(1 / 60); }
    writeFileSync(`${dir}/${name}_${preset}.png`, png(shot(g), 2));
    console.log(`${dir}/${name}_${preset}.png`);
  }
}
