import { COUNTRY_ORIGIN, SITE_AT } from "./places";
import { BUILDINGS, type Building, type WallKind, type RoofKind } from "./town";

export type TilePoint = [number, number];
export type VillageId = "bracken" | "dale" | "marshend";
export interface Village {
  id: VillageId; name: string; population: number; produce: string;
  width: number; height: number; green: TilePoint;
  road: TilePoint[]; signs: TilePoint[];
  houses: Building[];
}

/**
 * One village house. Cottages are one storey (`low`), barns and halls are two. Each village builds with what it has:
 * Bracken with whole logs under turf or shingles, Dale with fieldstone and wheat straw, Marsh End with tarred
 * weatherboard on piles, under reed.
 */
function house(id: string, left: number, top: number, width: number, height: number, wall: WallKind, roof: RoofKind, tint: number, gable = false): Building {
  const barn = width >= 9, outside = width >= 7 ? 1 : 0, hearthless = wall === "plank" || wall === "lapped";
  return {
    low: !barn, stilts: wall === "lapped" || undefined,
    id, x: left, y: top, w: width, h: height, wall, roof, tint, ridge: gable ? "ns" : "ew",
    door: { col: Math.floor((width - 1) / 2), kind: barn ? "hauler" : width >= 7 ? "double" : "plain" },
    win: [outside, width - 1 - outside], lit: [width - 1 - outside], light: "torch",
    chimney: hearthless ? undefined : 1,
  };
}

export const VILLAGES: Village[] = [
  {
    id: "bracken", name: "BRACKEN", population: 80, produce: "CHARCOAL AND HONEY",
    width: 48, height: 40, green: [22, 21],
    road: [[172, 43], [181, 42], [192, 32], [202, 27], [212, 27], [225, 16], [230, 7], [243, -1], [251, -16], [263, -25], [270, -27], [278, -27], [285, -34]],
    signs: [[174, 46], [211, 24], [241, -4], [269, -30]],
    houses: [
      house("coaler", 5, 6, 6, 5, "log", "turf", 0), house("cordwood", 14, 4, 9, 6, "plank", "shingle", 1),
      { ...house("bee_house", 28, 8, 7, 6, "timber", "thatch", 3, true), interior: "bracken_honey", name: "THE HONEY HOUSE" },
      house("hollow_oak", 16, 14, 7, 5, "timber", "shingle", 3),
      house("comb", 25, 24, 5, 5, "daub", "thatch", 4), house("hazel", 14, 29, 6, 5, "log", "shingle", 5, true),
      house("wax", 35, 28, 6, 6, "log", "turf", 1),
    ],
  },
  {
    id: "dale", name: "DALE", population: 120, produce: "WOOL AND MUTTON",
    width: 56, height: 44, green: [27, 22],
    road: [[38, 90], [38, 77], [32, 66], [32, 52], [39, 40], [39, 28], [47, 19], [50, 5], [46, -9], [46, -21], [39, -34], [39, -43], [47, -51], [47, -61]],
    signs: [[41, 88], [36, 39], [49, -11], [44, -52]],
    houses: [
      house("fell", 5, 6, 6, 5, "rubble", "thatch", 0), house("lamb", 13, 5, 6, 6, "daub", "thatch", 1),
      { ...house("woolhall", 22, 4, 11, 7, "stone", "slate", 2), interior: "dale_wool", name: "DALE WOOL HALL" },
      house("shearing", 38, 6, 9, 5, "plank", "shingle", 3),
      house("bell", 16, 15, 7, 5, "timber", "tile", 2, true), house("butcher", 33, 14, 7, 6, "rubble", "tile", 0),
      house("croft", 5, 30, 6, 5, "daub", "thatch", 4), house("spinner", 16, 27, 6, 6, "timber", "thatch", 2, true),
      house("dyer", 32, 28, 6, 5, "daub", "shingle", 1), house("byre", 43, 31, 8, 5, "rubble", "thatch", 1),
    ],
  },
  {
    id: "marshend", name: "MARSH END", population: 90, produce: "REEDS, EELS AND THATCH",
    width: 52, height: 42, green: [26, 19],
    road: [[172, 146], [162, 146], [151, 155], [146, 166], [132, 176], [124, 187], [124, 205], [114, 213], [104, 219], [98, 229], [98, 244], [98, 255]],
    signs: [[169, 143], [135, 178], [121, 200], [101, 245]],
    houses: [
      house("reedcut", 6, 6, 7, 5, "lapped", "reed", 1), house("sedge", 16, 5, 6, 6, "daub", "reed", 5, true),
      house("thatch", 31, 4, 9, 6, "lapped", "reed", 2), house("osier", 42, 6, 5, 5, "lapped", "shingle", 1),
      { ...house("eelhouse", 15, 14, 7, 5, "lapped", "reed", 0), interior: "marshend_eels", name: "THE EEL HOUSE" },
      house("ferryman", 34, 16, 6, 5, "lapped", "shingle", 5),
      house("cork", 6, 28, 6, 5, "daub", "reed", 1), house("net", 31, 30, 7, 5, "lapped", "reed", 5, true),
    ],
  },
];

export const ALL_BUILDINGS = [...BUILDINGS, ...VILLAGES.flatMap((village) => village.houses)];

export function villageRoad(village: Village): TilePoint[] {
  const origin = SITE_AT[village.id];
  return [...village.road, [origin.x - COUNTRY_ORIGIN.x + village.green[0], origin.y - COUNTRY_ORIGIN.y + village.green[1]]];
}
