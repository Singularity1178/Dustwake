import { FS, T, TS, TV } from "./content/tiles";
import { type TilePoint, type Village, villageRoad } from "./content/villages";
import { COUNTRY_ORIGIN, SITE_AT } from "./content/places";
import { hash2, mulberry } from "./core/rng";
import { raise } from "./houseRooms";
import type { AreaData, Spot, Trail } from "./map";
import { fbm, vnoise } from "./surface";
import { areaKit } from "./town";
import { DOOR_TILES } from "./content/town";

function villageKit(village: Village) {
  const { width, height, id } = village, kit = areaKit(width, height);
  const paths: Trail[] = [], reserved = new Set<number>();
  const reserve = (east: number, south: number) => {
    if (kit.inb(Math.round(east), Math.round(south))) reserved.add(Math.round(south) * width + Math.round(east));
  };
  const reserveLine = (points: TilePoint[]) => {
    for (let index = 1; index < points.length; index++) {
      const [east, south] = points[index - 1], [endX, endY] = points[index];
      const steps = Math.max(1, Math.ceil(Math.hypot(endX - east, endY - south) * 2));
      for (let step = 0; step <= steps; step++) reserve(east + (endX - east) * step / steps, south + (endY - south) * step / steps);
    }
  };
  const path = (radius: number, ...points: TilePoint[]) => {
    paths.push({ pts: points.map(([east, south]) => ({ x: east * TS + 8, y: south * TS + 9, r: radius })) });
    reserveLine(points);
  };
  const place = (kind: string, ...points: TilePoint[]) => {
    for (const [east, south] of points) {
      reserve(east, south);
      kit.Pt(kind, east, south, { v: Math.floor(hash2(east, south, 45) * 3), ...(kind === "torch_post" ? { lit: true } : {}) });
    }
  };
  const spot = (name: string, kind: Spot["kind"], east: number, south: number, facing: Spot["facing"]) => {
    reserve(east, south);
    kit.spot(name, kind, east * TS + 8, south * TS + 11, facing);
  };
  const work = (trade: string, ...points: TilePoint[]) => points.forEach(([east, south], index) => spot(`work.${trade}.${index}`, "work", east, south, "up"));
  const yard = (east: number, south: number, wide: number, deep: number, style: number = FS.EARTH) => kit.rect(east, south, wide, deep, T.FLOOR, style);
  const patch = (kind: string, east: number, south: number, wide: number, deep: number, variant = 0) => kit.D(kind, east * TS, south * TS, variant, wide * TS, deep * TS);
  const [centre, square] = village.green;
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const wet = fbm(col, row, 819), leaf = vnoise(col, row, 5, 822);
    const style = id === "marshend" ? wet > 0.56 ? FS.MUD : leaf < 0.66 ? FS.MOSS : FS.GRASS
      : id === "bracken" && leaf < 0.3 ? FS.LEAF : id === "bracken" && leaf < 0.46 ? FS.MOSS : wet < 0.29 ? FS.DIRT : FS.GRASS;
    kit.set(col, row, T.FLOOR, style);
  }
  const origin = SITE_AT[id];
  reserveLine(villageRoad(village).map(([east, south]) => [east + COUNTRY_ORIGIN.x - origin.x, south + COUNTRY_ORIGIN.y - origin.y]));
  yard(centre - 3, square - 2, 7, 5, FS.DIRT);
  spot(`idle.cross.${id}`, "idle", centre + 1, square, "left");
  spot(`idle.well.${id}`, "idle", centre - 2, square, id === "marshend" ? "up" : "down");
  // every house with its room in it (raiseHouse.ts), and the ground before its door kept clear
  const built = new Uint8Array(kit.n);
  for (const house of village.houses) {
    if (!raise(kit, id, house)) throw new Error(`no room for "${house.id}"`);
    for (let row = house.y; row < house.y + house.h; row++) for (let col = house.x; col < house.x + house.w; col++) built[row * width + col] = 1;
    const wide = DOOR_TILES[house.door!.kind ?? "plain"], step = house.x + house.door!.col + (wide - 1) / 2, row = house.y + house.h;
    for (let i = 0; i < wide; i++) reserve(house.x + house.door!.col + i, row);
    spot(`wander.${house.id}`, "wander", step, row + 1, "down");
  }
  return { ...kit, width, height, built, paths, reserved, path, place, spot, work, yard, patch };
}

type VillageKit = ReturnType<typeof villageKit>;

function bracken(kit: VillageKit) {
  const { path, place, work, yard, patch } = kit;
  path(11, [7, 28], [8, 21], [10, 15], [17, 14.6], [25, 14.6], [33, 15.4], [44, 15.4], [50, 17], [52, 23], [49, 29.4]);
  path(10, [30, 21], [30, 15.4]); path(10, [32, 22], [35, 28], [42, 28.4], [49, 29.4]);
  path(8, [30, 21], [23.4, 26], [22.6, 32], [22.6, 37], [29, 37.4], [36, 37.6], [37, 41], [43, 41.4], [49, 40], [49, 29.4]);
  path(8, [22.6, 37], [21.6, 41], [16, 41.4], [9.6, 40], [8, 34], [7, 28]);
  yard(4, 15, 9, 9); yard(14, 16, 6, 5, FS.DIRT);
  place("burn", [6, 18], [7, 22.6], [11.4, 20]);
  place("scuttle", [9.4, 22], [4, 20.6], [14, 22.4], [26, 25]);
  place("timberstack", [4.6, 15.6], [15.4, 17.4], [19, 16.6]);
  place("stump", [4, 27], [12, 26.4], [36, 16.6], [10, 43]);
  place("wagon", [16, 24.4]); place("woodpile", [10.2, 37], [35.4, 34], [49, 37.4]);
  place("roll_bracken", [18.6, 30]); place("honeybench", [33.6, 18.2], [47, 16.6]);
  place("torch_post", [5, 30], [26, 18.4], [34.4, 25], [36.6, 13], [15, 14], [24.4, 38.6]);
  place("barrel", [18, 20], [19, 20], [37, 11.6], [34.6, 35.6]);
  place("seatlog", [25, 23], [31.6, 25.4]); place("planter", [30, 18], [48.6, 33]); place("well_bracken", [28, 22.5]);
  // the burners' end: a hut to watch the clamps from, wood going in, charcoal coming out
  place("collierhut", [3.8, 25]); place("cordwood", [15, 7.8], [15, 8.4], [35.4, 6.8], [35.4, 8.4]); place("sawbuck", [14.4, 11]);
  place("charsacks", [12.4, 17.4], [9, 24.8]);
  for (const row of [18.6, 21.6, 24.6, 27.2]) for (const col of [49.6, 53]) place("skep", [col, row]);
  for (const row of [19.4, 25.4]) patch("plot", 48, row, 6, 1, 2);
  for (const col of [48, 50, 52, 54]) for (const row of [20.6, 23.4, 28.4]) kit.D("wildflowers", col * TS, row * TS, col % 3);
  place("laundry", [36.4, 31.4], [30, 41]); place("coop", [24.6, 42]);
  work("coaler", [6, 19], [7, 23.6], [11.4, 21], [4.6, 16.6], [15.4, 18.4]);
  work("apiarist", [49.6, 19.6], [53, 22.6], [49.6, 25.6], [53, 28.2], [33.6, 19.2]);
}

function dale(kit: VillageKit) {
  const { path, place, work, yard, patch } = kit;
  path(12, [32, 26], [32, 15.4], [19, 14.6], [7, 14.6]);
  path(10, [32, 15.4], [42, 15.6], [53, 15.6], [61, 15.8]);
  path(15, [15, 29.4], [22, 28.4], [32, 28], [43, 28.4], [56, 29.6], [62, 30]);
  path(8, [15, 14.6], [14.8, 29.4], [14.6, 43], [8, 43.4]);
  path(9, [14.6, 43], [23, 43.4], [32, 43.4], [41, 43.6], [46.6, 44.6], [56, 45.4], [62, 45.4]);
  path(8, [46.6, 44.6], [46.6, 29]); path(8, [50.6, 28.6], [50.6, 15.6]);
  yard(27, 14, 12, 2, FS.DIRT); yard(35, 24, 3, 5); yard(48, 14, 10, 2);
  place("clip", [26, 14], [28, 14], [37, 14], [39, 14], [46, 14.2], [58.6, 14.2], [28.6, 21], [15.4, 41]);
  place("loom", [28.8, 42.2], [42.6, 12.4]); place("meatstall", [39.4, 28.2], [47.6, 28.2]);
  place("roll_dale", [35, 31]); place("wagon", [28.6, 31], [43, 16.6]);
  place("barrel", [26, 27.2], [36.6, 27], [34, 36.4], [33.8, 41]);
  place("torch_post", [29.6, 23], [35.8, 29.6], [30, 33], [33.8, 44.8], [15, 25], [51.6, 26.4], [43.6, 9]);
  place("seatlog", [28, 25.6], [33.6, 18]); place("well_dale", [30, 27.5]);
  // the dyer's: vats by the wall, cloth on the tenters where the sun gets at it
  for (const [east, south, load] of [[37.4, 46.4, 0], [42.4, 46.4, 1], [40, 48.6, 2]]) { kit.Pt("tenter", east, south, { v: load }); for (let col = -1; col <= 2; col++) kit.reserved.add(Math.round(south) * kit.width + Math.floor(east) + col); }
  place("dyevat", [46.8, 34.8], [46.8, 36.2]);
  place("shepherdhut", [4.6, 16.4]);
  place("laundry", [12.4, 8], [14.4, 36]); place("coop", [2, 32]);
  for (const [left, top, right, bottom, hurdles] of [[2, 18, 12, 28, 0], [52, 18, 62, 26, 0], [49, 47, 61, 50, 1]]) {
    // the old folds are drystone; the one by the byre is hurdles, moved when the grass gives out
    const wall = hurdles ? "fence" : "drystone", west = left < 20;
    for (let col = left; col <= right; col++) place(wall, [col, top], [col, bottom]);
    for (let row = top + 1; row < bottom; row++) {
      if (west || row !== top + 2) place(`${wall}_v`, [left, row]);
      if (!west || row !== top + 3) place(`${wall}_v`, [right, row]);
    }
    place("haybale", [left + 1.4, top + 1]); place("trough", [right - 2, bottom - 1]);
    kit.D("straw", (left + 2) * TS, (top + 2) * TS, 0, 52, 30);
  }
  for (const col of [3, 6, 9]) patch("plot", col, 45, 2, 3, col % 3);
  place("haybale", [59.6, 32], [61, 32.2], [62.6, 13], [12.4, 11]);
  work("shepherd", [14.6, 21], [14.4, 24], [51, 20], [54, 48.4], [60, 16.8], [58, 31.2]);
  work("wool", [26, 15], [28, 15], [39, 15], [46, 15.2], [28.8, 43.2], [28.6, 22]);
  work("mutton", [39.4, 29.2], [47.6, 29.2], [43, 29]);
}

function marshend(kit: VillageKit) {
  const { path, place, work, yard, patch, width, height, built } = kit;
  const I = (col: number, row: number) => row * width + col;
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const inlet = Math.abs(row - 31 - Math.sin(col / 4)) < 2.6 && col > 2 && col < width - 3;
    const basin = Math.hypot((col - 26) / 9.4, (row - 37) / 7) < 1 || Math.hypot((col - 54) / 5, (row - 35) / 8) < 1;
    const pool = Math.hypot((col - 6) / 4.6, (row - 23) / 4.4) < 1;
    // (the water laps round a house, it does not run under it)
    if ((inlet || basin || pool) && !built[I(col, row)]) kit.set(col, row, T.WATER, FS.MUD);
  }
  path(11, [9, 16], [20, 15.6], [30, 15.4], [42, 15.2], [52, 15.4]);
  path(9, [30, 8], [30, 15.4], [30, 23], [30, 26]);
  path(8, [15, 36], [15.4, 45.6], [9, 46.2]); path(8, [15.4, 45.6], [24, 46.4], [33, 47], [46, 47.8]); path(8, [37, 37.4], [37.6, 42], [37.4, 47.2]);
  const decks: [number, number, number, number][] = [];
  const deck = (east: number, south: number, wide: number, deep: number) => { yard(east, south, wide, deep, FS.WOOD); decks.push([east, south, wide, deep]); };
  deck(14, 26, 34, 3); deck(14, 29, 3, 7); deck(36, 29, 3, 8); deck(28, 29, 4, 8);
  deck(25, 35, 10, 2); deck(48, 26, 9, 2); deck(29, 4, 3, 6);
  // what the decks stand on, wherever their south or east edge is over water; then the boards
  const at = (col: number, row: number) => kit.grid[I(col, row)], over = (col: number, row: number) => at(col, row) === T.FLOOR && !built[I(col, row)] && kit.style[I(col, row)] === FS.WOOD;
  for (let row = 0; row < height - 1; row++) for (let col = 0, from = -1; col <= width; col++) {
    const edge = col < width && over(col, row) && at(col, row + 1) === T.WATER;
    if (edge && from < 0) from = col; else if (!edge && from >= 0) { kit.D("piles", from * TS, (row + 1) * TS, 0, (col - from) * TS); from = -1; }
  }
  for (let row = 0; row < height; row++) for (let col = 0; col < width - 1; col++) if (over(col, row) && at(col + 1, row) === T.WATER) kit.D("piles", (col + 1) * TS, row * TS, 1, 4, TS);
  for (const [east, south, wide, deep] of decks) patch("planks", east, south, wide, deep);
  for (const col of [14, 16, 36, 38]) for (const row of [30, 34]) place("mooring", [col, row]);
  place("mooring", [25, 36], [34, 36], [56, 27], [28, 31], [31, 31]);
  for (const [east, south, load] of [[21.6, 32.6, 1], [51.6, 31, 2], [30, 39, 0], [22.6, 40.4, 0]]) { kit.reserved.add(I(Math.round(east), Math.round(south))); kit.Pt("punt", east, south, { v: load }); }
  place("fogbell", [28.4, 21.4]); place("netrack", [27, 10], [30, 48]); place("eeltank", [33.2, 24.6]);
  place("willow", [2, 16.6], [57.6, 14], [56, 46], [20, 48.4], [32.8, 18.8]);
  kit.Pt("heron", 7.4, 22.6, { v: 0 }); kit.Pt("heron", 56, 38.4, { v: 2 }); kit.Pt("heron", 23, 42, { v: 0 });
  place("eelpot", [22, 26], [23.4, 26], [28.1, 33.6], [28.1, 32.2], [47, 27], [17.6, 41], [38.8, 44.6]);
  place("smokehouse", [53.6, 13], [53.6, 47]); place("roll_marshend", [33, 21]);
  place("torch_post", [26.6, 16.6], [33.6, 26], [19, 28], [40, 28], [27, 34.6], [46.6, 16.2]);
  place("barrel", [24.6, 26], [33, 13.6], [44.6, 26], [14.4, 41]);
  place("reedshock", [5, 15], [13.4, 15], [35, 14], [37, 14], [46, 14], [48, 14], [4, 45], [12.4, 45], [27, 13], [26, 13.4]);
  place("wagon", [23.4, 16]); place("laundry", [15.6, 9], [17.4, 43.6]);
  for (let row = 1; row < height - 1; row++) for (let col = 1; col < width - 1; col++) {
    const index = I(col, row);
    if (kit.grid[index] !== T.WATER || hash2(col, row, 917) > 0.7) continue;
    if ([1, -1, width, -width].some((delta) => kit.grid[index + delta] === T.FLOOR && !built[index + delta] && kit.style[index + delta] !== FS.WOOD)) place("bulrush", [col, row]);
  }
  for (const col of [3, 5, 7, 9]) place("bulrush", [col, 18], [col + 1, 17], [col, 19]);
  // lilies on the quiet water, clear of the boards and the banks
  for (let row = 2; row < height - 2; row++) for (let col = 2; col < width - 2; col++)
    if (hash2(col, row, 918) < 0.085 && [0, 1, -1, width, -width, width + 1, -width - 1].every((delta) => kit.grid[I(col, row) + delta] === T.WATER)) kit.D("lilies", col * TS + 8, row * TS + 8, col % 3);
  work("eeler", [22, 27], [24, 27.4], [29.4, 35], [47, 28], [51, 47.8]);
  work("reed", [5, 16], [13.4, 16], [37, 15], [46, 15], [27, 14.2], [4, 46]);
}

export function buildVillage(village: Village): AreaData {
  const { id, width, height, green } = village, kit = villageKit(village);
  ({ bracken, dale, marshend })[id](kit);
  const rng = mulberry(781 + width);
  const indoors = (index: number) => !!kit.built[index];
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const index = row * width + col;
    if (kit.grid[index] !== T.FLOOR || kit.style[index] === FS.WOOD || kit.style[index] === FS.DIRT || kit.style[index] === FS.EARTH) continue;
    if (kit.reserved.has(index) || indoors(index)) continue;
    const edge = Math.min(row, col, height - 1 - row, width - 1 - col);
    const roll = rng(), forest = id === "bracken";
    if (edge < 4 && roll < (forest ? 0.29 : 0.07) && ![index - 1, index - width, index + 1, index + width].some((near) => kit.grid[near] !== T.FLOOR || kit.reserved.has(near))) {
      kit.place(roll < (forest ? 0.2 : 0.04) ? "tree" : "bush", [col, row]);
      kit.D("shade", col * TS + 9, row * TS + 5, 0, 40);
    } else if (forest && edge < 14 && roll > 0.93) kit.place("undergrowth", [col, row]);
    else if (roll < 0.2) kit.D(forest ? "leaves" : id === "dale" ? "wildflowers" : "weeds", col * TS + 8, row * TS + 10, col % 3);
    else if (roll < 0.36) kit.D("tuft", col * TS + 4 + rng() * 8, row * TS + 6 + rng() * 8);
  }
  for (let index = 0; index < kit.n; index++) if (kit.grid[index] === T.FLOOR && !indoors(index) && kit.style[index] !== FS.WOOD) kit.tvar[index] = TV.VILLAGE_GROUND;
  return {
    id, w: width, h: height, grid: kit.grid, plan: kit.grid.slice(), style: kit.style, tvar: kit.tvar,
    props: kit.props, lights: kit.lights, decals: kit.decals, spots: kit.spots, trails: kit.paths, portals: kit.portals, houses: kit.houses,
    start: { x: green[0] * TS + 8, y: green[1] * TS + 9 }, outdoor: true, tended: true,
    rooms: [], loose: [], exits: [], drips: [],
  };
}
