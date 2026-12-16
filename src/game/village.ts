import { FS, T, TS } from "./content/tiles";
import { ALL_BUILDINGS, VILLAGES, type TilePoint, type Village, villageRoad } from "./content/villages";
import { COUNTRY_ORIGIN, SITE_AT } from "./content/places";
import { chimneyPx, doorPx, DOOR, FRONT_H, WIN } from "./content/town";
import { hash2, mulberry } from "./core/rng";
import type { AreaData, Spot, Trail } from "./map";
import { fbm, vnoise } from "./surface";
import { areaKit } from "./town";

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
      : id === "bracken" && leaf < 0.38 ? FS.LEAF : wet < 0.29 ? FS.DIRT : FS.GRASS;
    kit.set(col, row, T.FLOOR, style);
  }
  const origin = SITE_AT[id];
  reserveLine(villageRoad(village).map(([east, south]) => [east + COUNTRY_ORIGIN.x - origin.x, south + COUNTRY_ORIGIN.y - origin.y]));
  yard(centre - 3, square - 2, 7, 5, FS.DIRT);
  spot(`idle.cross.${id}`, "idle", centre + 1, square, "left");
  spot(`idle.well.${id}`, "idle", centre - 2, square, "right");
  for (const house of village.houses) {
    const door = doorPx(house), chimney = chimneyPx(house), front = door.y - FRONT_H;
    kit.rect(house.x, house.y, house.w, house.h, T.WALL, 0);
    kit.rect(house.x, house.y + house.h - 1, house.w, 1, T.FRONT, 0);
    patch("building", house.x, house.y, house.w, house.h, ALL_BUILDINGS.indexOf(house));
    if (chimney) kit.P("chimney", chimney.x, chimney.y + 1);
    for (const window of house.lit ?? []) kit.P("winglow", (house.x + window) * TS + 8, front + WIN.top + 8);
    if (house.w >= 7) kit.P("lantern", door.x - (house.w >= 9 ? 22 : 18), front + 22);
    if (house.interior) {
      const half = DOOR[door.kind].w / 2;
      kit.P(`plaque_${id}`, door.x + half + 8, front + 24, { v: VILLAGES.indexOf(village) });
      kit.D("doormat", door.x, door.y + 5);
      kit.portals.push({ id: `door.${house.id}`, dir: "up", door: true, x: door.x - half + 1, y: door.y + 3, w: half * 2 - 2, h: 9,
        to: { area: house.interior, portal: "door" }, arrive: { x: door.x, y: door.y + 9 }, label: village.name });
    }
    kit.spot(`door.${house.id}`, "door", door.x, door.y + 10, "up");
    const step = (door.x - 8) / TS, row = door.y / TS;
    spot(`wander.${house.id}`, "wander", step, row + 1, "down");
    kit.D("wear", door.x, door.y + 7, 0, 28, 16);
    reserve(step, row);
  }
  return { ...kit, paths, reserved, path, place, spot, work, yard, patch };
}

type VillageKit = ReturnType<typeof villageKit>;

function bracken(kit: VillageKit) {
  const { path, place, work, yard, patch } = kit;
  path(11, [6, 28], [10, 22], [11, 13], [17, 11], [23, 11], [26, 15], [31, 15], [39, 19]);
  path(10, [23, 21], [29, 20], [33, 23], [32, 31], [37, 35]);
  path(8, [26, 15], [23, 21], [21, 25], [22, 32], [17, 35], [11, 34], [7, 29]);
  path(7, [31, 30], [27, 30], [22, 32]);
  yard(4, 14, 6, 9); yard(11, 15, 4, 4, FS.DIRT);
  place("burn", [6, 16], [7, 21], [13, 16]);
  place("scuttle", [9, 19], [4, 18], [13, 18], [20, 24]);
  place("timberstack", [6, 13], [13, 13], [18, 12]);
  place("stump", [5, 23], [9, 15], [15, 11], [11, 32]);
  place("wagon", [15, 25]); place("woodpile", [12, 30], [19, 35], [35, 35]);
  place("roll_bracken", [14, 26]); place("honeybench", [25, 19], [34, 15]);
  place("torch_post", [7, 26], [23, 19], [30, 24], [24, 12], [12, 21]);
  place("barrel", [15, 19], [16, 19], [28, 15], [30, 30]);
  place("seatlog", [18, 23], [24, 23]); place("planter", [22, 19], [39, 34]);
  for (const row of [10, 14, 22, 26]) for (const col of [37, 40, 43]) place("skep", [col, row + (col === 40 ? -0.5 : 0)]);
  for (const row of [8, 12, 20, 24]) patch("plot", 36, row, 8, 1, 2);
  for (const col of [36, 38, 40, 42, 44]) for (const row of [16, 18, 27]) kit.D("wildflowers", col * TS, row * TS, col % 3);
  place("laundry", [24, 28], [33, 33]); place("coop", [9, 34]);
  work("coaler", [6, 17], [7, 22], [13, 17], [6, 14], [13, 14]);
  work("apiarist", [37, 11], [43, 15], [40, 23], [37, 27], [25, 20]);
}

function dale(kit: VillageKit) {
  const { path, place, work, yard, patch } = kit;
  path(15, [12, 24], [20, 22], [27, 22], [36, 22], [42, 24], [51, 24]);
  path(12, [27, 22], [27, 12], [19, 13], [8, 12]);
  path(10, [27, 12], [34, 12], [43, 12], [49, 13]);
  path(8, [13, 12], [13, 23], [13, 34], [8, 36]);
  path(9, [13, 34], [23, 35], [27, 34], [35, 34], [41, 37], [47, 37]);
  path(8, [41, 37], [41, 26], [41, 18], [43, 12]);
  yard(23, 11, 9, 3, FS.DIRT); yard(29, 20, 5, 5); yard(39, 11, 7, 3);
  place("clip", [23, 11], [25, 11], [30, 11], [32, 11], [39, 11], [45, 11], [23.5, 19], [16, 33]);
  place("loom", [20, 33], [31, 15]); place("meatstall", [32, 20], [39, 20]);
  place("roll_dale", [30, 27]); place("wagon", [23, 27], [35, 11]);
  place("barrel", [21, 20], [34, 20], [38, 33], [32, 33]);
  place("torch_post", [25, 20], [30, 24], [25, 32], [29, 39], [14, 22], [42, 22], [28, 14]);
  place("seatlog", [24, 24], [29, 17]); place("planter", [17, 20], [5, 35], [15, 11]);
  place("laundry", [12, 7], [21, 36]); place("coop", [8, 28]);
  for (const [left, top, right, bottom] of [[2, 15, 11, 26], [44, 15, 53, 22], [43, 26, 53, 30]]) {
    for (let col = left; col <= right; col++) place("fence", [col, top], [col, bottom]);
    for (let row = top + 1; row < bottom; row++) {
      if (left < 10 || row !== top + 2) place("fence_v", [left, row]);
      if (left > 10 || row !== top + 3) place("fence_v", [right, row]);
    }
    place("haybale", [left + 1, top + 1]); place("trough", [right - 2, bottom - 1]);
    kit.D("straw", (left + 2) * TS, (top + 2) * TS, 0, 52, 30);
  }
  for (const col of [4, 7, 10]) patch("plot", col, 37, 2, 3, col % 3);
  place("haybale", [50, 36], [51, 36], [46, 13], [11, 13], [16, 25]);
  work("shepherd", [12, 18], [12, 21], [43, 17], [43, 28], [46, 14], [49, 36]);
  work("wool", [23, 12], [30, 12], [39, 12], [45, 12], [20, 34], [23, 20]);
  work("mutton", [32, 21], [39, 21], [34, 21]);
}

function marshend(kit: VillageKit) {
  const { path, place, work, yard, patch } = kit;
  for (let row = 0; row < 42; row++) for (let col = 0; col < 52; col++) {
    const inlet = Math.abs(row - 25 - Math.sin(col / 4)) < 2.3 && col > 2 && col < 49;
    const basin = Math.hypot((col - 22) / 9, (row - 30) / 7) < 1 || Math.hypot((col - 44) / 5, (row - 26) / 10) < 1;
    const pool = Math.hypot((col - 8) / 5, (row - 19) / 4) < 1;
    if (inlet || basin || pool) kit.set(col, row, T.WATER, FS.MUD);
  }
  path(11, [7, 13], [17, 12], [26, 13], [34, 12], [44, 13], [46, 16]);
  path(9, [13, 12], [13, 19], [17, 21], [26, 19], [31, 21], [38, 22]);
  path(8, [10, 30], [13, 30], [13, 35], [18, 38], [30, 38], [34, 36], [41, 37]);
  const deck = (east: number, south: number, wide: number, deep: number) => {
    yard(east, south, wide, deep, FS.WOOD);
    patch("planks", east, south, wide, deep);
  };
  deck(12, 20, 3, 12); deck(13, 20, 21, 3); deck(30, 22, 3, 8); deck(24, 23, 4, 8);
  deck(21, 29, 10, 2); deck(34, 21, 11, 2); deck(25, 4, 3, 6);
  for (const col of [12, 14, 30, 32]) for (const row of [23, 28]) place("mooring", [col, row]);
  place("mooring", [21, 30], [29, 30], [44, 22], [24, 26], [27, 26]);
  place("punt", [20, 27], [41, 25], [26, 32]);
  place("eelpot", [15, 20], [16.5, 20], [24.25, 28], [28, 29], [43, 21], [11, 23], [36, 35]);
  place("smokehouse", [20, 20], [39, 36]); place("roll_marshend", [29, 17]);
  place("torch_post", [24, 11], [28, 21], [15, 22], [33, 22], [23, 30], [40, 15]);
  place("barrel", [22, 20], [29, 11], [35, 21], [12, 33]);
  place("reedshock", [7, 11], [12, 11], [30, 10], [32, 10], [38, 10], [40, 10], [30, 16], [32, 16], [7, 34], [9, 34]);
  place("wagon", [20, 11]); place("laundry", [15, 9], [40, 34]);
  for (let row = 1; row < 41; row++) for (let col = 1; col < 51; col++) {
    const index = row * 52 + col;
    if (kit.grid[index] !== T.WATER || hash2(col, row, 917) > 0.7) continue;
    if ([1, -1, 52, -52].some((delta) => kit.grid[index + delta] === T.FLOOR && kit.style[index + delta] !== FS.WOOD)) place("bulrush", [col, row]);
  }
  for (const col of [4, 6, 8, 10]) place("bulrush", [col, 15], [col + 1, 14], [col, 16]);
  work("eeler", [15, 21], [20, 21], [25, 29], [43, 22], [36, 36]);
  work("reed", [7, 12], [12, 12], [32, 11], [38, 11], [30, 17], [7, 35]);
}

export function buildVillage(village: Village): AreaData {
  const { id, width, height, green } = village, kit = villageKit(village);
  ({ bracken, dale, marshend })[id](kit);
  const rng = mulberry(781 + width);
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const index = row * width + col;
    if (kit.grid[index] !== T.FLOOR || kit.style[index] === FS.WOOD || kit.style[index] === FS.DIRT || kit.style[index] === FS.EARTH) continue;
    if (kit.reserved.has(index)) continue;
    const edge = Math.min(row, col, height - 1 - row, width - 1 - col);
    const roll = rng(), forest = id === "bracken";
    if (edge < 4 && roll < (forest ? 0.29 : 0.07) && ![index - 1, index - width, index + 1, index + width].some((near) => kit.grid[near] !== T.FLOOR || kit.reserved.has(near))) {
      kit.place(roll < (forest ? 0.2 : 0.04) ? "tree" : "bush", [col, row]);
      kit.D("shade", col * TS + 9, row * TS + 5, 0, 40);
    } else if (roll < 0.2) kit.D(forest ? "leaves" : id === "dale" ? "wildflowers" : "weeds", col * TS + 8, row * TS + 10, col % 3);
    else if (roll < 0.36) kit.D("tuft", col * TS + 4 + rng() * 8, row * TS + 6 + rng() * 8);
  }
  return {
    id, w: width, h: height, grid: kit.grid, plan: kit.grid.slice(), style: kit.style, tvar: kit.tvar,
    props: kit.props, lights: kit.lights, decals: kit.decals, spots: kit.spots, trails: kit.paths, portals: kit.portals,
    start: { x: green[0] * TS + 8, y: green[1] * TS + 9 }, outdoor: true, tended: true,
    rooms: [], loose: [], exits: [], drips: [],
  };
}
