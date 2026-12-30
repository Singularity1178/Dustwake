import { COUNTRY_ORIGIN, SITE_AT } from "./places";
import { BUILDINGS, type Building, type DoorKind, type WallKind, type RoofKind } from "./town";

export type TilePoint = [number, number];
export type VillageId = "bracken" | "dale" | "marshend";
export interface Village {
  id: VillageId; name: string; population: number; produce: string;
  width: number; height: number; green: TilePoint;
  road: TilePoint[]; signs: TilePoint[];
  houses: Building[];
}

/**
 * One village house, as big outside as its room and its walls (docs/world/buildings.md): a cottage of one room, a house
 * of two, or a barn with a home at one end. Each village builds with what it has: Bracken with whole logs under turf or
 * shingles, Dale with fieldstone and wheat straw, Marsh End with tarred weatherboard, under reed.
 */
type Shape = "cottage" | "house" | "barn";
const SHAPES: Record<Shape, { w: number; h: number; door: number; kind: DoorKind; win: [number, number]; hearth: number }> = {
  cottage: { w: 9, h: 8, door: 4, kind: "plain", win: [2, 7], hearth: 6 },
  house: { w: 11, h: 9, door: 6, kind: "plain", win: [2, 9], hearth: 8 },
  barn: { w: 17, h: 10, door: 7, kind: "hauler", win: [2, 14], hearth: 9 },
};
/** `o.turned`: laid out the other way round, its hearth at the west end. `o.gable`: its gable to the street. */
function house(id: string, x: number, y: number, shape: Shape, wall: WallKind, roof: RoofKind, tint: number, o: { gable?: boolean; turned?: boolean } = {}): Building {
  const s = SHAPES[shape], cols = s.kind === "hauler" ? 2 : 1, hearthless = wall === "plank" || wall === "lapped" || shape === "barn", flip = (c: number, n = 1) => (o.turned ? s.w - c - n : c);
  const win = s.win.map((c) => flip(c)).sort((a, b) => a - b);
  return {
    id, x, y, w: s.w, h: s.h, wall, roof, tint, ridge: o.gable ? "ns" : "ew", light: "torch",
    door: { col: flip(s.door, cols), kind: s.kind }, win, lit: [flip(s.win[1])], ...(hearthless ? {} : { chimney: flip(s.hearth) }),
  };
}
/** A place the whole village works in: its door is a double one, and its name is on a board beside it. */
const hall = (village: VillageId, id: string, x: number, y: number, w: number, h: number, wall: WallKind, roof: RoofKind, tint: number, interior: string, name: string): Building => {
  const col = (w >> 1) - 1;
  return { id, x, y, w, h, wall, roof, tint, ridge: "ew", light: "torch", door: { col, kind: "double" }, win: [2, w - 3], lit: [2, w - 3], sign: `plaque_${village}`, interior, name };
};

export const VILLAGES: Village[] = [
  {
    id: "bracken", name: "BRACKEN", population: 80, produce: "CHARCOAL AND HONEY",
    width: 56, height: 48, green: [30, 21],
    road: [[172, 43], [181, 42], [192, 32], [202, 27], [212, 27], [225, 16], [230, 7], [243, -1], [251, -16], [263, -25], [270, -27], [278, -27], [285, -34]],
    signs: [[174, 46], [211, 24], [241, -4], [269, -30]],
    houses: [
      house("coaler", 5, 5, "cottage", "log", "turf", 0), house("cordwood", 17, 3, "barn", "plank", "shingle", 1),
      hall("bracken", "bee_house", 38, 5, 13, 9, "timber", "thatch", 3, "bracken_honey", "THE HONEY HOUSE"),
      house("hollow_oak", 36, 18, "house", "timber", "shingle", 3),
      house("comb", 25, 28, "cottage", "daub", "thatch", 4, { turned: true }), house("hazel", 12, 32, "cottage", "log", "shingle", 5, { gable: true }),
      house("wax", 39, 32, "cottage", "log", "turf", 1),
    ],
  },
  {
    id: "dale", name: "DALE", population: 120, produce: "WOOL AND MUTTON",
    width: 66, height: 52, green: [32, 26],
    road: [[38, 90], [38, 77], [32, 66], [32, 52], [39, 40], [39, 28], [47, 19], [50, 5], [46, -9], [46, -21], [39, -34], [39, -43], [47, -51], [47, -61]],
    signs: [[41, 85], [36, 39], [49, -11], [44, -52]],
    houses: [
      house("fell", 3, 5, "cottage", "rubble", "thatch", 0), house("lamb", 14, 5, "cottage", "daub", "thatch", 1, { turned: true }),
      hall("dale", "woolhall", 25, 3, 16, 11, "stone", "slate", 2, "dale_wool", "DALE WOOL HALL"),
      house("shearing", 45, 4, "barn", "plank", "shingle", 3),
      house("bell", 16, 18, "house", "timber", "tile", 2, { gable: true }), house("butcher", 38, 18, "house", "rubble", "tile", 0, { turned: true }),
      house("croft", 4, 34, "cottage", "daub", "thatch", 4), house("spinner", 17, 33, "house", "timber", "thatch", 2, { gable: true, turned: true }),
      house("dyer", 35, 33, "house", "daub", "shingle", 1), house("byre", 48, 34, "barn", "rubble", "thatch", 1),
    ],
  },
  {
    id: "marshend", name: "MARSH END", population: 90, produce: "REEDS, EELS AND THATCH",
    width: 60, height: 50, green: [30, 23],
    road: [[172, 146], [162, 146], [151, 155], [146, 166], [132, 176], [124, 187], [124, 205], [114, 213], [104, 219], [98, 229], [98, 244], [98, 255]],
    signs: [[169, 143], [135, 178], [121, 200], [101, 245]],
    houses: [
      house("reedcut", 4, 6, "house", "lapped", "reed", 1), house("sedge", 17, 6, "cottage", "daub", "reed", 5, { gable: true }),
      house("thatch", 34, 4, "barn", "lapped", "reed", 2), house("osier", 48, 17, "cottage", "lapped", "shingle", 1),
      hall("marshend", "eelhouse", 12, 17, 14, 9, "lapped", "reed", 0, "marshend_eels", "THE EEL HOUSE"),
      house("ferryman", 35, 17, "house", "lapped", "shingle", 5),
      house("cork", 5, 37, "cottage", "daub", "reed", 1), house("net", 40, 38, "house", "lapped", "reed", 5, { gable: true }),
    ],
  },
];

export const ALL_BUILDINGS = [...BUILDINGS, ...VILLAGES.flatMap((village) => village.houses)];

export function villageRoad(village: Village): TilePoint[] {
  const origin = SITE_AT[village.id];
  return [...village.road, [origin.x - COUNTRY_ORIGIN.x + village.green[0], origin.y - COUNTRY_ORIGIN.y + village.green[1]]];
}
