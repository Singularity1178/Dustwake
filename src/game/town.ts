// Westwake, the market town west of the surface, as an area definition. Pure,
// deterministic builder (no DOM): fixed seed, stable prop ids (kind@tx,ty).
// What stands where comes from content/town.ts (the building table and the
// street grid); this file lays the ground, stamps the buildings, and dresses
// the place. See content/town.ts for the town's story and how to read it.
//
// Conventions kept from the dungeon and the surface:
//   - every building front faces south (the view looks north and down), so
//     every door opens onto the street along its south side;
//   - a building is walls one tile thick with a room inside them, all of it on
//     this map (raiseHouse.ts; docs/world/buildings.md). What has no door has no
//     inside: solid tiles under one baked "building" decal;
//   - anything that glows or stands up is a prop; lights belong to props.
//
// The edge of the map is just where the tiles end: no hedge, no thicket. The
// town wall (content/town.ts: STREETS.wall) is a closed ring round the town,
// open only at the two gates the High Street passes through.
//
// Laid out for what comes later (nothing uses it yet): streets are at least
// two tiles wide and never dead-end without a reason, every door has a free
// doorstep, every market stall has a pitch behind it and a place to stand in
// front, and `spots` names those standing places (map.ts: Spot).
import { TOWN_FOLK_SPOTS } from "./content/town";
import { mulberry } from "./core/rng";
import { TS, T, FS, WS, TV } from "./content/tiles";
import { propDef } from "./content/props";
import { BUILDINGS, DOOR_TILES, STREETS, TOWN_H, TOWN_ID, TOWN_NAME, TOWN_W, type Building } from "./content/town";
import { ZONE } from "./content/places";
import { raise } from "./houseRooms";
import { vnoise } from "./surface";
import type { AreaData, DecalDef, House, LightDef, LooseItem, Portal, PropDef, Room, Spot } from "./map";

const TOWN_SEED = 4177;
/** The town's night: the same sky as the surface's. The sun takes it from here (content/daycycle.ts). */
export const TOWN_AMBIENT: [number, number, number] = [0.3, 0.3, 0.42];

/** Shared scaffolding for the town's builders (the streets here, the rooms in townInteriors.ts). */
export function areaKit(w: number, h: number) {
  const n = w * h;
  const grid = new Uint8Array(n).fill(T.WALL), style = new Uint8Array(n), tvar = new Uint8Array(n);
  const props: PropDef[] = [], lights: LightDef[] = [], decals: DecalDef[] = [], loose: LooseItem[] = [], portals: Portal[] = [], spots: Spot[] = [], houses: House[] = [];
  const ids = new Set<string>();
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const set = (x: number, y: number, t: number, s?: number) => {
    if (!inb(x, y)) return;
    grid[y * w + x] = t;
    if (s !== undefined) style[y * w + x] = s;
  };
  const rect = (x: number, y: number, rw: number, rh: number, t: number, s?: number) => {
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) set(i, j, t, s);
  };
  /** A house's footprint: solid, its bottom row the street-level storey. The ground it was built on keeps its style (TV.HOUSE). */
  const house = (x: number, y: number, hw: number, hh: number) => {
    rect(x, y, hw, hh, T.WALL); rect(x, y + hh - 1, hw, 1, T.FRONT);
    for (let j = y; j < y + hh; j++) for (let i = x; i < x + hw; i++) if (inb(i, j)) tvar[j * w + i] = TV.HOUSE;
  };
  /** A prop at a pixel position (x its centre, y its foot). Registers the light its kind gives off. */
  const P = (kind: string, px: number, py: number, o: Partial<PropDef> = {}) => {
    const tx = Math.floor(px / TS), ty = Math.floor((py - 1) / TS);
    const base = o.id ?? `${kind}@${tx},${ty}`;
    let id = base;
    for (let k = 2; ids.has(id); k++) id = `${base}#${k}`;
    ids.add(id);
    const p: PropDef = { kind, x: Math.round(px), y: Math.round(py), v: 0, ...o, id };
    props.push(p);
    const L = propDef(kind).light;
    if (L && (L.when === "always" || p.lit)) lights.push({ x: p.x + L.dx, y: p.y + L.dy, rad: L.rad, col: L.col, int: L.int, flick: L.flick, owner: id });
    return p;
  };
  /** The same at a tile (fractions allowed): centred on it, standing on its bottom edge, as the dungeon builder does. */
  const Pt = (kind: string, tx: number, ty: number, o: Partial<PropDef> = {}) => P(kind, tx * TS + 8, ty * TS + 16, o);
  const D = (kind: string, x: number, y: number, v = 0, dw?: number, dh?: number) => { decals.push({ kind, x: Math.round(x), y: Math.round(y), v, w: dw, h: dh }); };
  const spot = (id: string, kind: Spot["kind"], x: number, y: number, facing: Spot["facing"]) => { spots.push({ id, kind, x: Math.round(x), y: Math.round(y), facing }); };
  return { n, w, h, grid, style, tvar, props, lights, decals, loose, portals, spots, houses, inb, set, rect, house, P, Pt, D, spot };
}

export type AreaKit = ReturnType<typeof areaKit>;

export function buildTown(): AreaData {
  const W = TOWN_W, H = TOWN_H, k = areaKit(W, H);
  const { grid, style, tvar, props, P, Pt, D, spot } = k;
  const rng = mulberry(TOWN_SEED);
  const I = (x: number, y: number) => y * W + x;
  const S = STREETS, hs = S.high, sq = S.square, Wl = S.wall;
  /** Streets, yards, doorsteps and houses: nothing is scattered on these. */
  const keep = new Uint8Array(k.n);
  const pave = (x0: number, y0: number, x1: number, y1: number, s: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { grid[I(x, y)] = T.FLOOR; style[I(x, y)] = s; keep[I(x, y)] = 1; }
  };
  const B = Object.fromEntries(BUILDINGS.map((b) => [b.id, b])) as Record<string, Building>;
  /** The tile row in front of a building. */
  const below = (b: Building) => b.y + b.h;

  // ---- the land: meadow, inside the wall and out. No hedge and no thicket: beyond the wall the ground
  // simply runs to the edge of the map and stops there (out of bounds is solid: sim/collision.ts).
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = I(x, y), pn = vnoise(x, y, 4, 311);
    grid[i] = T.FLOOR;
    style[i] = pn > 0.8 ? FS.DIRT : pn < 0.14 ? FS.MOSS : FS.GRASS;
  }

  // ---- streets. Setts where the light runes are; cobbles where the town is older; earth where nobody pays.
  pave(Wl.westX0, hs.y0, Wl.x1, hs.y1, FS.SETT);                 // the West Bar -> the square -> the east gate
  // ...and out of the gates onto the Throne's roads: a metalled road, between verges of bare earth (roadKit.ts). The east spur
  // runs to the edge of this map, where the Throne Road crosses it (throneRoad.ts); the old track is no part of this.
  pave(Wl.x1 + 1, hs.y0 - 1, W - 1, hs.y0 - 1, FS.DIRT); pave(Wl.x1 + 1, hs.y1 + 1, W - 1, hs.y1 + 1, FS.DIRT);
  pave(0, hs.y0 - 1, Wl.westX0 - 1, hs.y0 - 1, FS.DIRT); pave(0, hs.y1 + 1, Wl.westX0 - 1, hs.y1 + 1, FS.DIRT);
  pave(Wl.x1 + 1, hs.y0, W - 1, hs.y1, FS.ROAD);
  pave(0, hs.y0, Wl.westX0 - 1, hs.y1, FS.ROAD);                  // the west road beyond the Bar: four days to anywhere larger
  pave(sq.x0, sq.y0, sq.x1, sq.y1, FS.SETT); pave(sq.x0 + 1, sq.y0 + 1, sq.x1 - 1, sq.y1 - 1, FS.WEAVE);
  pave(30, 38, 41, 40, FS.SETT); pave(63, 38, 75, 40, FS.SETT);  // the corners by the tailor and the jeweller
  pave(74, 17, 75, 40, FS.SETT);                                 // Lamp Street
  pave(7, S.oldLane.y0, 73, S.oldLane.y1, FS.COBBLE); pave(74, S.oldLane.y0, 110, S.oldLane.y1, FS.SETT); // Old Lane, repaved where the money lives
  pave(28, 17, 29, 40, FS.COBBLE);                               // Well Lane
  pave(42, 17, 42, 37, FS.DIRT); pave(61, 17, 61, 37, FS.DIRT);  // the alleys either side of the Guild
  pave(7, 27, 41, 28, FS.DIRT); pave(76, 27, 110, 28, FS.COBBLE); // the lanes behind the High Street
  pave(54, 49, 56, 61, FS.COBBLE);                               // Crown Passage: the way down from the square
  pave(7, S.low.y0, 111, S.low.y1, FS.COBBLE); pave(7, S.low.y0, 20, S.low.y1, FS.MUD); pave(21, S.low.y0, 24, S.low.y1, FS.DIRT); pave(104, S.low.y0, 111, S.low.y1, FS.DIRT);
  pave(21, 44, 22, 61, FS.COBBLE); pave(17, 65, 18, 77, FS.DIRT); // the west lane
  pave(75, 65, 76, 77, FS.DIRT);                                 // down to the back lane
  pave(7, S.back.y0, 111, S.back.y1, FS.DIRT);                   // the back lane
  pave(109, 44, 111, 77, FS.DIRT);                               // the haul road, inside the wall
  pave(72, 52, 75, 61, FS.EARTH);                                // the smith's yard
  pave(74, 44, 75, 51, FS.DIRT);                                 // and the way to it from the High Street, across from Lamp Street
  pave(92, 65, 108, 77, FS.EARTH);                               // the stone yard and the golem stands
  pave(8, 46, 19, 51, FS.EARTH);                                 // the stable's paddock
  pave(29, 9, 34, 12, FS.DIRT);                                  // trodden ground round the old well
  for (const [x0, y0, x1, y1] of [[8, 63, 10, 63], [14, 62, 17, 63], [9, 79, 15, 79], [40, 78, 44, 79], [94, 79, 99, 80]]) pave(x0, y0, x1, y1, FS.MUD);

  // ---- the town wall: a closed ring, open only where the High Street passes through it (the two gates)
  for (let y = Wl.northY0; y <= Wl.southY1; y++) for (let x = Wl.westX0; x <= Wl.x1; x++) {
    const ring = x <= Wl.westX1 || x >= Wl.x0 || y <= Wl.northY1 || y >= Wl.southY0;
    if (ring && (y < Wl.gateY0 || y > Wl.gateY1)) k.set(x, y, T.WALL, WS.RAMPART);
  }

  // ---- what has no inside: the four towers, the shed the golems stand under, the house going up. Solid, and painted whole.
  BUILDINGS.forEach((b, i) => { if (!b.door) { k.house(b.x, b.y, b.w, b.h); D("building", b.x * TS, b.y * TS, i, b.w * TS, b.h * TS); } });
  // all the open ground is baked as one blended surface: turf into earth, pavings frayed into their verges
  for (let i = 0; i < k.n; i++) if (grid[i] === T.FLOOR) tvar[i] = TV.TOWN_GROUND;
  // ---- and what has: walls, a door, and the room behind it (raiseHouse.ts)
  for (const b of BUILDINGS) if (b.door) {
    if (!raise(k, ZONE.westwake, b)) throw new Error(`no room for "${b.id}"`);
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) keep[I(x, y)] = 1;
    for (let i = 0; i < DOOR_TILES[b.door.kind ?? "plain"]; i++) keep[I(b.x + b.door.col + i, below(b))] = 1;
  }

  // ---- street light. Light runes along the paved streets and round the square...
  for (const [x, y] of [
    [12, 44], [18, 44], [25, 44], [32, 44], [39, 44], [67, 44], [73, 44], [80, 44], [88, 44], [96, 44], [104, 44], [107, 44], // the High Street's south verge
    [42.4, 38], [61.6, 38], [42.4, 47], [61.6, 47], [46, 38.2], [58, 38.2],                                        // the square
    [76, 20], [76, 30], [72, 40], [81, 17], [89, 17], [97, 17], [105, 17], [110, 39],                   // Lamp Street, the rich end of Old Lane, the gate
  ]) Pt("rune_lamp", x, y);
  // ...and fire everywhere else, where there is any light at all
  for (const [x, y] of [
    [13, 17], [26, 17], [47, 17], [60, 17], [34.6, 12], [8, 29], [26, 29], [23, 47], [16, 65], [29.4, 65], [40.2, 65], [50.6, 65], [64, 65], [77.6, 65], [91, 65],
    [23, 81], [46, 81], [64, 81], [92, 81], [57, 50], [72.4, 50.6],
  ]) Pt("torch_post", x, y, { lit: true });
  Pt("brazier", 115, 40.4, { lit: true });     // the watch fire outside the gate
  Pt("brazier", 95.4, 76.6, { lit: true });    // and the yard's, where the day's hauling is counted

  // ---- the east gate: towers, the gate court's stones in their walls, the road out
  const gn = B.gate_n, gateFoot = below(gn) * TS;
  P("rune_sconce", (gn.x + 2) * TS, gateFoot - 10); P("keepstone", gn.x * TS + 11, gateFoot - 5); P("keepstone", (gn.x + 3) * TS + 6, gateFoot - 17, { v: 1 });
  P("banner", (gn.x + 1) * TS, gateFoot - 12, { v: 1 }); P("banner", (gn.x + 3) * TS, gateFoot - 12, { v: 1 });
  Pt("milestone", 115.5, 44.2); Pt("towntree", 116.4, 39.2, { v: 1 }); Pt("bush", 115.2, 44.6, { v: 2 }); Pt("bush", 117, 44.5, { v: 0 });
  k.portals.push({
    // (the box reaches the last column: the road runs to the edge of the map now, and so does the way out)
    id: "east_road", x: (W - 2) * TS - 2, y: hs.y0 * TS, w: 2 * TS + 2, h: (hs.y1 - hs.y0 + 1) * TS, dir: "right",
    to: { area: "surface", portal: "west_road" }, arrive: { x: (W - 4) * TS + 8, y: hs.y0 * TS + 28 }, label: `${TOWN_NAME}, MARKET TOWN`,
  });
  // ...and the West Bar, where the road goes on to places that matter more: the same gate at the other end of
  // the street, standing open and kept by the watch (content/folk.ts: WATCH).
  const wn = B.bar_n, barFoot = below(wn) * TS;
  P("rune_sconce", (wn.x + 2) * TS, barFoot - 10); P("banner", (wn.x + 1) * TS, barFoot - 12, { v: 1 }); P("banner", (wn.x + 3) * TS, barFoot - 12, { v: 1 });
  Pt("rune_lamp", 9, 40);

  // ---- the market square: the charter stone, the pitches, the board. Everything here is so far from the square's corner.
  {
    const Sq = (kind: string, x: number, y: number, o?: Partial<PropDef>) => Pt(kind, sq.x0 + x, sq.y0 + y, o);
    Sq("marketcross", 10, 5.3);
    const stalls: [number, number, number][] = [[3.2, 8.2, 0], [7, 8.2, 3], [13, 8.2, 1], [16.8, 8.2, 2], [3.2, 4.4, 2], [16.8, 4.4, 0]];
    stalls.forEach(([x, y, v], i) => {
      const s = Sq("stall", x, y, { v });
      spot(`stall.${i}.keeper`, "stall", s.x, s.y - 12, "down"); spot(`stall.${i}.customer`, "customer", s.x, s.y + 9, "up");
      D("straw", s.x + 4, s.y + 6, 0, 26);
    });
    Sq("noticeboard", 15.5, 9.9);
    for (const [kind, x, y, v] of [
      ["crate", 5.2, 8.6, 0], ["crate", 5.2, 7.9, 1], ["barrel", 14.9, 7.9, 0], ["sack", 9, 8.7, 0], ["barrel", 1.2, 4.6, 1], ["crate", 18.6, 4.7, 0], ["sack", 11.2, 8.7, 0],
      ["planter", 2.2, 0.5, 0], ["planter", 5.4, 0.5, 1], ["planter", 14.2, 0.5, 3], ["planter", 17.6, 0.5, 2], ["wagon", 2.8, 9.9, 0],
      // the Throne's colours before the Guild
      ["bannerpole", 7, 0.5, 0], ["bannerpole", 12, 0.5, 0],
    ] as [string, number, number, number][]) Sq(kind, x, y, { v });
    for (const [id, x, y, f] of [["cross.n", 10.5, 3.4, "down"], ["cross.e", 13.2, 5.6, "left"], ["cross.w", 7.8, 5.6, "right"], ["cross.s", 10.5, 7.4, "up"], ["board", 16, 9.6, "down"], ["guildsteps", 8.8, 0.9, "down"]] as const)
      spot(`idle.${id}`, "idle", (sq.x0 + x) * TS, (sq.y0 + y) * TS, f);
    D("wear", (sq.x0 + 10.5) * TS, (sq.y0 + 5.5) * TS, 0, 120, 70); D("wear", (sq.x0 + 10) * TS, (sq.y0 + 1) * TS, 0, 60, 26);
  }
  // ...and before the Reeve's Hall, and inside the gate
  for (const [x, y, v] of [[99.4, 15.3, 0], [103.6, 15.3, 0], [109.6, 44.4, 1]]) Pt("bannerpole", x, y, { v });

  // ---- the old quarter: the well the village grew round, a statue from the gate court set up as a keepsake
  Pt("well", 31.5, 10.5); Pt("keepstatue", 34.6, 8.4, { v: 1 }); Pt("towntree", 29.4, 8.6, { v: 0 }); Pt("bench", 31.4, 12.5);
  for (let i = 0; i < 7; i++) D("wildflowers", 34.4 * TS + rng() * 22, 9 * TS + rng() * 10, i % 4);
  D("wear", 32 * TS, 11.4 * TS, 0, 70, 34);
  spot("idle.well", "idle", 30.6 * TS, 11.8 * TS, "right"); spot("idle.statue", "idle", 35 * TS, 10 * TS, "up");
  Pt("woodpile", 17.5, 13.8); Pt("barrel", 28.2, 14.4, { v: 1 }); Pt("coop", 46.5, 13.6);

  // ---- gardens, yards and fences
  const fenceRow = (x0: number, x1: number, y: number, v: number, gaps: number[] = []) => { for (let x = x0; x <= x1; x++) if (!gaps.includes(x)) Pt("fence", x, y, { v }); };
  const fenceCol = (x: number, y0: number, y1: number, v: number) => { for (let y = y0; y <= y1; y++) Pt("fence_v", x, y, { v }); };
  const flowers = (n: number, x: number, y: number, w: number, h: number) => { for (let i = 0; i < n; i++) D(i % 3 ? "wildflowers" : "flowers", (x + rng() * w) * TS, (y + rng() * h) * TS, (rng() * 4) | 0); };
  // the walled garden off Lamp Street, and the green behind the Guild
  fenceRow(62, 73, 18, 0, [67, 68]);
  for (const [kind, x, y, v] of [
    ["towntree", 64, 21.6, 2], ["towntree", 71.4, 22.6, 0], ["planter", 66.4, 21, 1], ["planter", 69.6, 21, 0], ["bench", 67.6, 22.6], ["planter", 63.4, 26.2, 2], ["planter", 72, 26.2, 3], ["bush", 65.2, 25.8, 1], ["bush", 70.4, 25.6, 3],
    ["towntree", 46.2, 21.4, 1], ["towntree", 57, 20.8, 2], ["planter", 51.6, 19.4, 2], ["bush", 48.8, 22.4, 0], ["bush", 54.6, 22, 2],
    // the strip between the lane and the backs of the armoury and the watch house
    ["planter", 80, 29.4, 2], ["planter", 86.4, 29.4, 0], ["bush", 83.2, 29.5, 1], ["planter", 96, 29.4, 1], ["bush", 100.4, 29.5, 2], ["planter", 105, 29.4, 3], ["towntree", 91, 24, 1], ["bush", 92.8, 22.4, 1],
    // beside the houses on the back of the High Street's north side
    ["towntree", 23.4, 23.8, 0], ["bush", 25.8, 20.2, 2], ["towntree", 9.6, 34.6, 1], ["bush", 11, 38.4, 0], ["barrel", 26, 37.9, 1],
  ] as [string, number, number, number?][]) Pt(kind, x, y, { v: v ?? 0 });
  flowers(26, 63, 19.4, 10, 7); flowers(20, 44, 18, 16, 5); flowers(14, 77, 29.2, 30, 1.4);
  Pt("laundry", 23.4, 20.4);
  // yards behind the High Street's south side: beans, washing, hens
  fenceRow(24, 35, 45, 1, [30]); fenceRow(77, 107, 45, 1, [82, 93, 102]);
  D("plot", 24 * TS + 4, 46 * TS + 4, 2, 56, 30); D("plot", 29 * TS, 49 * TS, 0, 56, 30); D("plot", 78 * TS, 46 * TS + 4, 0, 44, 30); D("plot", 84 * TS, 46 * TS + 6, 1, 60, 30); D("plot", 98 * TS, 46 * TS + 4, 1, 40, 26);
  Pt("laundry", 91.4, 48.6); Pt("coop", 103.4, 48); Pt("woodpile", 79.6, 50.4); Pt("towntree", 88.6, 50, { v: 2 }); Pt("towntree", 106.4, 50, { v: 0 }); Pt("laundry", 25.4, 49.8); Pt("towntree", 34.2, 48.4, { v: 1 }); Pt("barrel", 23.6, 51.6);
  // the stable's paddock and its front
  fenceRow(7, 20, 45, 1, [13]); fenceCol(20, 46, 51, 1); fenceCol(7, 46, 51, 1);
  Pt("haybale", 9, 49.6, { v: 1 }); Pt("haybale", 10.4, 50.1); Pt("trough", 17.2, 47.3); Pt("wagon", 14.8, 50, { v: 3 }); D("straw", 12 * TS, 49 * TS, 0, 60);
  Pt("hitchpost", 9.4, 62.2); Pt("hitchpost", 18.8, 62.2); D("straw", 14.5 * TS, 62.6 * TS, 0, 40); D("planks", 7 * TS, 63 * TS + 9, 0, 14 * TS, 9);
  // the cottage gardens along the back
  for (const [x, gap] of [[7, 11], [20, 24], [31, 35], [41, 45], [52, 57]]) fenceRow(x, x + (x === 52 ? 11 : 8), 66, 1, [gap]);
  D("plot", 7 * TS + 4, 67 * TS + 2, 0, 60, 34); D("plot", 20 * TS + 4, 67 * TS + 6, 2, 52, 30); D("plot", 35 * TS + 4, 67 * TS + 4, 1, 64, 34); D("plot", 41 * TS + 4, 67 * TS + 6, 0, 56, 30); D("plot", 52 * TS + 8, 67 * TS, 1, 60, 24);
  Pt("laundry", 13.2, 67.6); Pt("woodpile", 26.6, 67.6); Pt("laundry", 32.2, 67.4); Pt("coop", 47.4, 67.4); Pt("barrel", 50.4, 77.4); Pt("towntree", 60, 67.6, { v: 0 });

  // ---- the low side at work
  // the tavern's front, and the smith's yard beside the forge wall
  const tav = B.tavern, tf = below(tav);
  Pt("barrel", tav.x + 0.6, tf - 0.58); Pt("barrel", tav.x + 1.5, tf - 0.56, { v: 1 }); Pt("bench", tav.x + 13.4, tf - 0.7); Pt("crate", tav.x + 16.6, tf - 0.5);
  Pt("woodpile", 73, 53.4); Pt("coalbin", 74.8, 53.3); Pt("townanvil", 73.6, 57.2); Pt("quench", 74.9, 58.6); Pt("grindstone", 72.4, 59.2); Pt("ingots", 72.4, 56);
  D("stain", 73.6 * TS, 56.4 * TS, 2, 50, 40); D("scorch", 73.6 * TS, 56.6 * TS, 0);
  spot("work.smithyard", "work", 74.1 * TS, 58.9 * TS, "up");
  const coop = B.cooper, cf = below(coop);
  Pt("wagon", coop.x - 0.6, cf + 1.9, { v: 1 }); Pt("barrel", coop.x + 2.6, cf - 0.58); Pt("barrel", coop.x + 9.2, cf - 0.56, { v: 1 });
  // the stone yard: cut stone and timber waiting on things that can lift them, a hoist, the stands
  fenceRow(92, 94, 65, 1); fenceRow(98, 108, 65, 1);
  for (const [kind, x, y, v] of [
    ["stonestack", 92.8, 68, 0], ["stonestack", 92.8, 71, 1], ["stonestack", 92.8, 74, 1], ["timberstack", 99, 76.4], ["timberstack", 102.4, 76.4], ["crane", 106.2, 76],
    ["wagon", 94, 66.4, 2], ["yokerack", 107.4, 71.4], ["tallyboard", 95.6, 72], ["crate", 107.6, 73.4, 1],
  ] as [string, number, number, number?][]) Pt(kind, x, y, { v: v ?? 0 });
  spot("work.hoist", "work", 106.7 * TS, 77.6 * TS, "up");
  // the golem stands: a slab before each of the shed's first three bays (art/houses: four bays, 40 px each), and the golem
  // on it with its feet in the two hollows worn there. The ids are the slabs' first ones, whatever tile they are on now.
  for (let i = 0; i < 3; i++) {
    const x = B.stands.x * TS + 20 + i * 40, y = (below(B.stands) + 2.2) * TS;
    P("golempad", x, y, { v: i, id: `golempad@${74 + i * 3},56` });
    spot(`stand.${i + 1}`, "work", x, y - 4, "down");
  }
  // a house going up at the end of the lane; the market store with its wide doors
  const site = B.site, sf = below(site), ware = B.warehouse, wf = below(ware);
  Pt("scaffold", site.x + 3.5, sf - 0.1); Pt("woodpile", site.x + 8.1, sf - 1.4); Pt("stonestack", site.x + 8.6, sf - 4.6, { v: 1 }); D("straw", (site.x + 9.4) * TS, (sf + 0.4) * TS, 0, 24);
  Pt("crate", ware.x + 1.2, wf - 0.5); Pt("crate", ware.x + 3.2, wf - 0.5, { v: 1 }); Pt("barrel", ware.x + 12.8, wf - 0.56); Pt("sack", ware.x + 9.8, wf - 0.5); Pt("wagon", ware.x + 10, wf + 3.4, { v: 0 });
  // tracks: cart ruts on the through road, and the broad flat prints of the things that do the hauling
  D("ruts", 64 * TS, 42 * TS + 8, 2, 54 * TS); D("ruts", 109 * TS + 8, 44 * TS, 1, 34 * TS); D("ruts", 20 * TS, 79 * TS + 8, 0, 88 * TS);
  D("golemtrack", 110 * TS, 42 * TS + 12, 2, 8 * TS); D("golemtrack", 109 * TS + 2, 44 * TS, 1, 34 * TS); D("golemtrack", 78 * TS, 79 * TS + 2, 0, 31 * TS);
  D("golemtrack", 95 * TS + 8, 62 * TS, 3, 3 * TS); D("golemtrack", 95 * TS + 8, 65 * TS, 1, 7 * TS); D("golemtrack", 85 * TS, 78 * TS, 1, 20); D("golemtrack", 97 * TS, 74 * TS + 6, 0, 12 * TS); D("golemtrack", 70 * TS, 79 * TS + 4, 0, 14 * TS);
  for (const [x, y] of [[66, 42], [80, 42], [98, 42], [38, 42], [25, 42], [55, 51], [55, 58]]) D("wear", x * TS + rng() * 16, y * TS + 8, 0, 50 + rng() * 30, 18);
  for (const [x, y] of [[70, 41], [92, 43], [33, 41], [49, 48]]) D("drain", x * TS + 8, y * TS + 8);
  for (const [x, y, w] of [[9, 63, 30], [15, 62, 24], [42, 79, 34], [95, 80, 30], [109, 70, 22], [17, 72, 20], [11, 79, 40]]) D("puddle", x * TS, y * TS + 4, (rng() * 2) | 0, w, 8 + rng() * 6);
  // the gate watch, and the corners people stand on
  spot("watch.n", "post", (Wl.x0 - 0.6) * TS, (hs.y0 + 0.5) * TS, "down"); spot("watch.s", "post", (Wl.x0 - 0.6) * TS, (hs.y1 + 0.9) * TS, "up");
  spot("watch.w.n", "post", 7.5 * TS, (hs.y0 + 0.5) * TS, "down"); spot("watch.w.s", "post", 7.5 * TS, (hs.y1 + 0.9) * TS, "up");
  spot("idle.crown", "idle", (tav.x + 11.4) * TS, (tf + 0.6) * TS, "up"); spot("idle.lamp", "idle", 74.8 * TS, 39 * TS, "down"); spot("idle.lowwest", "idle", 22.6 * TS, 63.4 * TS, "right");

  // ---- trees and shade (by hand: each one is somebody's)
  for (const [x, y, v] of [[6.8, 30.4, 2], [46.6, 8, 1], [60.6, 8.4, 0], [75.2, 8.2, 2], [92, 8.6, 1], [6.4, 68, 2], [28, 81.6, 1], [70, 81.8, 0], [110.4, 81.6, 2], [110.4, 20, 1], [110.4, 34, 0], [76, 24.6, 2]] as const)
    Pt("towntree", x, y, { v });
  for (const p of props) if (p.kind === "towntree") { D("shade", p.x + 6, p.y - 12, 0, 48); D("roots", p.x - 4, p.y - 4, 0); }

  // ---- ground cover. Tiles under a hand-placed prop are left alone.
  const busy = new Uint8Array(k.n);
  for (const p of props) {
    const b = propDef(p.kind).box ?? [12, 6];
    for (let y = Math.floor((p.y - b[1] - 6) / TS); y <= Math.floor((p.y + 5) / TS); y++) for (let x = Math.floor((p.x - b[0] / 2 - 6) / TS); x <= Math.floor((p.x + b[0] / 2 + 5) / TS); x++) if (k.inb(x, y)) busy[I(x, y)] = 1;
  }
  for (const s of k.spots) busy[I(Math.floor(s.x / TS), Math.floor((s.y - 1) / TS))] = 1;
  const isGround = (s: number) => s === FS.GRASS || s === FS.MOSS || s === FS.DIRT || s === FS.EARTH || s === FS.MUD;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = I(x, y);
    if (grid[i] !== T.FLOOR || tvar[i] !== TV.TOWN_GROUND) continue; // (indoors is no ground)
    const s = style[i], bx = x * TS, by = y * TS, r = rng();
    if (s === FS.GRASS || s === FS.MOSS) {
      if (r < 0.36) D("tuft", bx + 3 + rng() * 10, by + 6 + rng() * 9);
      else if (r < 0.42) D("flowers", bx + 8, by + 8, (rng() * 4) | 0);
      if (keep[i] || busy[i]) continue;
      // solid things keep clear of streets, of each other and of walls (their boxes must not reach into one)
      const q = rng(), free = [1, -1, W, -W].every((d) => grid[i + d] !== T.FLOOR || (!keep[i + d] && !busy[i + d])) && grid[i - 1] === T.FLOOR && grid[i + 1] === T.FLOOR
        && (grid[i - W] === T.FLOOR || grid[i + W] === T.FLOOR); // (nor in a lane a tile wide, which it would stop up)
      // the map just ends: nothing stands on its outermost ring, and nothing tall where its crown would run off the top
      const low = y >= 1 && x >= 1 && x <= W - 2, tall = low && y >= 3;
      const fringe = x < 9 || x > 110 || y < 6 || y > 81;
      // ...and nothing solid in the narrow strips outside the north and south walls, which it would cut into pockets
      if (free && (y < Wl.northY0 || y > Wl.southY1)) { if (low && q < 0.23) Pt(q < 0.2 ? "tallgrass" : "fern", x + (rng() - 0.5) * 0.5, y - rng() * 0.3, { v: (rng() * 3) | 0 }); continue; }
      if (free && tall && q < (fringe ? 0.07 : 0.012)) { Pt("towntree", x + (rng() - 0.5) * 0.4, y - rng() * 0.3, { v: (rng() * 3) | 0 }); busy[i] = 1; }
      else if (free && low && q < (fringe ? 0.16 : 0.05)) { Pt("bush", x + (rng() - 0.5) * 0.4, y - rng() * 0.3, { v: (rng() * 4) | 0 }); busy[i] = 1; }
      else if (low && q < 0.2) Pt("tallgrass", x + (rng() - 0.5) * 0.5, y - rng() * 0.3, { v: (rng() * 3) | 0 });
      else if (low && q < 0.23) Pt("fern", x + (rng() - 0.5) * 0.5, y - rng() * 0.3, { v: (rng() * 3) | 0 });
    } else if (isGround(s)) {
      if (r < 0.08) D("pebbles", bx + 8 + (rng() - 0.5) * 6, by + 8 + (rng() - 0.5) * 6);
      else if (r < 0.16 && s !== FS.MUD) D("tuft", bx + 3 + rng() * 10, by + 6 + rng() * 9);
    } else {
      // paving: grass creeping in wherever it meets bare ground, moss in the joints of the old cobbles
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = I(x + dx, y + dy);
        if (grid[j] !== T.FLOOR || !isGround(style[j]) || rng() > 0.6) continue;
        const ex = bx + 8 + dx * 7 + (dx ? 0 : (rng() - 0.5) * 12), ey = by + 9 + dy * 7 + (dy ? 0 : (rng() - 0.5) * 10);
        D(rng() < 0.2 ? "weeds" : "tuft", ex, ey);
      }
      if (s === FS.COBBLE && r < 0.05) D("mosspatch", bx + 8, by + 8, 1, 8 + rng() * 8);
    }
  }

  const rooms: Room[] = [
    { num: 1, name: "EAST GATE", x: 108, y: 40, w: 4, h: 5 }, { num: 2, name: "MARKET SQUARE", x: sq.x0, y: sq.y0, w: sq.x1 - sq.x0 + 1, h: sq.y1 - sq.y0 + 1 },
    { num: 3, name: "OLD QUARTER", x: 28, y: 8, w: 9, h: 6 }, { num: 4, name: "HIGH STREET", x: 76, y: hs.y0, w: 30, h: 3 },
    { num: 5, name: "LOW STREET", x: 36, y: S.low.y0, w: 34, h: 3 }, { num: 6, name: "STONE YARD", x: 92, y: 66, w: 17, h: 11 },
    { num: 7, name: "BACK LANE", x: 24, y: S.back.y0, w: 40, h: 3 }, { num: 8, name: "WEST BAR", x: 6, y: hs.y0, w: 4, h: 3 },
  ];
  // Ground decals first, buildings last: a house stands on the shade, moss, straw and wear around it, not under them.
  const decals = [...k.decals.filter((d) => d.kind !== "building"), ...k.decals.filter((d) => d.kind === "building")];
  return {
    id: TOWN_ID, w: W, h: H, grid, plan: grid.slice(), style, tvar: k.tvar, rooms, props, decals, lights: k.lights, loose: k.loose,
    start: { x: 109 * TS + 8, y: hs.y0 * TS + 28 }, exits: [{ x: W - 1, y: hs.y0 + 1, label: "THE OLD ROAD", dir: "e" }], drips: [],
    outdoor: true, tended: true, ambient: TOWN_AMBIENT, portals: k.portals, spots: [...k.spots, ...TOWN_FOLK_SPOTS], houses: k.houses,
  };
}
