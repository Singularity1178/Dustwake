// The works: what keeps the old halls going. They were planned and built with the rest, in one row across the north,
// away from the rooms people lived in: the mana reserve, the head of the quarry, the stores and the garden with its
// spring, joined by a gallery. And the mana lines, which run in the open through all of the place (docs/world/sanctum.md,
// docs/world/mana.md). Pure data builder (no DOM), and deterministic like map.ts, which calls it.
//
// Tiles here are those of the dungeon's drawing. The halls lie at HALLS_DRAWN_AT on it, so their tile (x, y) is (x, y + 20) here.
//
// Everything added gets an id that begins `w.`, so it can never meet an id of the halls, which are named after the
// halls' own tiles. As there, an id is a thing's identity in every save: move a thing, and pass its old id.
import { mulberry } from "./core/rng";
import { TS, T } from "./content/tiles";
import { propDef } from "./content/props";
import { HF, HW, HALL_WALL_OF } from "./content/halls";
import { PIT_LEFT, WAY } from "./content/quarry";
import type { AreaData, PropDef } from "./map";

type At = readonly [number, number];
/**
 * A mana part, or a piece of one, at a tile, and what is left of it (0..1 of its hit points: content/durability.ts).
 * Under 0.2 it is broken, and dead. The ones that were split but still go a little are at 0.4 and 0.35.
 */
type Worn = readonly [x: number, y: number, left: number];

/** The rooms of the works, west to east, in the drawing's tiles. */
export const WORKS = {
  reserve: { num: 13, name: "MANA RESERVE", x: 4, y: 3, w: 27, h: 16 },
  quarry: { num: 14, name: "QUARRY HEAD", x: 32, y: 12, w: 8, h: 8 },
  stores: { num: 15, name: "STORES", x: 41, y: 4, w: 13, h: 15 },
  garden: { num: 16, name: "FUNGUS GARDEN", x: 56, y: 3, w: 13, h: 16 },
} as const;

/**
 * Where the vault has come down in the works, a tile each. Like the halls' (map.ts: HALL_FALLS) every one can be broken
 * up with a pick. The heads of the two long corridors, the ways up here from the halls, are choked too (map.ts).
 */
export const WORKS_FALLS: readonly At[] = [
  // the reserve: the vault over its north-east side, with the ring of the line and part of the cradle under it
  [20, 4], [21, 4], [22, 4], [20, 5], [21, 5], [22, 5], [23, 5], [19, 6], [20, 6], [21, 6], [22, 6], [23, 6], [24, 6],
  [20, 7], [21, 7], [22, 7], [23, 7], [21, 8], [22, 8], [25, 8], [6, 14], [7, 14],
  // the gallery: shut from wall to wall, and the quarry's door with it. The line under the fall is whole.
  [35, 9], [36, 9], [34, 10], [35, 10], [36, 10], [37, 10], [35, 11], [36, 11], [35, 12],
  // the quarry head: off its own roof
  [32, 18], [32, 19], [33, 19], [39, 16],
  // the stores: a corner of the roof
  [52, 13], [53, 13], [53, 14], [43, 11],
  // the garden: across the beds that dried out
  [66, 12], [67, 12], [65, 13], [66, 13], [67, 13], [66, 14], [67, 14], [68, 13], [64, 8],
];

/**
 * The mana lines, corner to corner. They are laid on floor all the way, through the doors and along the passages,
 * never into stone: the builder throws if one is.
 */
const LINES: readonly (readonly At[])[] = [
  // the ring round the reserve's crystals, and the lines in from it: three to its edge, and one up the middle lane to its heart
  [[13, 5], [22, 5], [22, 6], [23, 6], [23, 14], [22, 14], [22, 15], [12, 15], [12, 14], [11, 14], [11, 6], [12, 6], [12, 5], [13, 5]],
  [[17, 5], [17, 7]], [[17, 15], [17, 11]], [[23, 10], [22, 10]], [[11, 10], [12, 10]],
  // to the gauge
  [[23, 13], [24, 13]],
  // the west line: from the chapel up the corridor, past the workshop, the library and the circle, and in from the south
  [[20, 67], [21, 67], [21, 15]],
  [[16, 59], [16, 60], [21, 60]],
  // (and off it, across the workshop floor, the one that feeds the charger: whole, though the way to the reserve is not)
  [[15, 60], [10, 60], [10, 64]],
  [[17, 44], [17, 45], [21, 45]],
  // (to the circle: the collector in its room, and the line in, up to the edge of its carvings)
  [[19, 31], [19, 29]], [[21, 29], [15, 29]],
  // the way across: on from the library's branch, over the great hall, to the foot of the east line
  [[21, 45], [50, 45], [50, 37]],
  // the east line: from the barracks door up the corridor, through the stores and along the gallery
  [[50, 37], [50, 9], [23, 9]],
  [[67, 30], [66, 30], [66, 36], [53, 36], [53, 37], [50, 37]],
  [[58, 25], [50, 25]],
  [[66, 9], [50, 9]],
];

/**
 * Where a line has parted, with twenty years of nobody to see to it: under the fall on the ring, where a slab split or
 * something heavy came down on it, and here and there along the corridors, where the glowing caps have come up right
 * beside the break to get at what leaks. (Beside it, never on it, where it would be in the way of whoever repairs it.) All of these are broken.
 *
 * The reserve is cut off from all of it: each of the four lines in to its crystals has parted, outside of where it comes
 * up to them. So what is left in them cannot run the circle, or anything else, until one of the four is repaired
 * (docs/sim/mana.md; tests/manaWorks.test.ts). Keep it so when moving one.
 *
 * The works to the north, the reserve and the garden's collectors with them, are parted from both long corridors as
 * well, so the circle runs on the collectors of the halls: the two sides of them are joined across the great hall.
 */
export const PARTED: readonly Worn[] = [
  [20, 5, 0.05], [21, 5, 0.05], [22, 5, 0.05], [22, 6, 0.05], [23, 6, 0.05], [23, 7, 0.05], [11, 9, 0.15], [12, 14, 0.1],
  [17, 7, 0.1], [17, 14, 0.1], [22, 10, 0.1], [12, 10, 0.15],
  [21, 36, 0.15], [21, 41, 0.1], [21, 49, 0.15], [21, 50, 0.1], [21, 57, 0.15], [21, 63, 0.1], [18, 60, 0.15], [19, 45, 0.1],
  [50, 30, 0.15], [50, 34, 0.1], [62, 36, 0.15], [56, 36, 0.1], [57, 36, 0.15], [66, 33, 0.1],
  [62, 9, 0.15], [64, 9, 0.1],
  // (the works to the north, off from both corridors: west under the reserve, east by the stores)
  [21, 20, 0.1], [50, 20, 0.15],
  // (and on the gallery, just west of its fall)
  [34, 9, 0.1],
];

/**
 * How battered a mana part is was once its kind, and a save knows each one that was damaged by the name it had then:
 * `w.collector_cracked@59,25`. So the damaged ones keep those names, whatever state they are in now, and so does the
 * artificery's collector, which was broken when the works were first laid out and is whole. (So a share moved across 0.2
 * or 1 is a new name: put the old one in WAS.)
 */
const WAS: Record<string, string> = {
  "collector@16,58": "collector_broken",
  // (the lines in to the reserve's crystals, whole until the day they were what cut it off)
  "conduit@17,14": "conduit", "conduit@22,10": "conduit", "conduit@12,10": "conduit",
  // (and the two that part the works from the corridors)
  "conduit@21,17": "conduit", "conduit@50,13": "conduit",
  // (the breaks as they are now, each just beyond a fall)
  "conduit@21,20": "conduit", "conduit@50,20": "conduit", "conduit@34,9": "conduit",
};
const oldName = (kind: string, x: number, y: number, left: number) => `w.${WAS[`${kind}@${x},${y}`] ?? (left < 0.2 ? `${kind}_broken` : left < 1 ? `${kind}_cracked` : kind)}@${x},${y}`;

/** Collectors stand where there is more mana about than usual: by things made with magic, and things that grow by it. */
const COLLECTORS_AT: readonly Worn[] = [
  [59, 25, 0.4], // the treasury
  [19, 32, 0.4], // the translocation room
  [58, 8, 0.4], [66, 8, 0.05], // the garden, and the side of it that dried out
  [16, 58, 1], // the artificery: the one that still works as it should
  [17, 43, 0.1], // the library
  [68, 30, 0.15], // the armory
  [19, 67, 0.1], // the chapel
];

/** What is still in a crystal of the reserve (of 250): a whole one has kept a good part of it, one that split has bled nearly all, a broken one is empty. */
const LEFT_IN = { whole: 150, split: 18 } as const;
/**
 * The crystals of the reserve on their cradle, back to front. They stand close, but every one can be walked up to, by the
 * player's golem and by a labour golem that keeps to the tiles, whatever state the rest are in: the back two rows from
 * the north, and the middle one by three lanes in from the south, between the crystals of the front two rows. Mind the
 * lanes when moving one (tests/manaWorks.test.ts tries them all).
 */
export const CLUSTER: readonly Worn[] = [
  [14.95, 8, 0.1], [17, 7.9, 0.35], [18.9, 7.95, 0.05],
  [13.9, 8.9, 0.35], [16.05, 8.9, 1], [18, 8.85, 1], [20, 8.9, 0.35],
  [13, 10, 0.15], [15, 9.95, 1], [17.05, 10, 1], [19, 9.95, 0.35], [20.95, 10, 0.05],
  [14.05, 11, 0.35], [16, 10.95, 0.35], [17.95, 11, 0.15], [20, 10.95, 0.35],
  [16.1, 12, 0.35], [18.05, 12, 0.1],
];

export function addWorks(d: AreaData, seed: number): AreaData {
  const { w: W, h: H, grid, plan, style, tvar, rooms, props, decals, lights, loose, drips, exits } = d;
  const G = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? grid[y * W + x] : T.WALL);
  /** Every tile cut out of the rock here. */
  const cut = new Set<number>();
  const carve = (x: number, y: number, w: number, h: number, s: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { grid[j * W + i] = T.FLOOR; style[j * W + i] = s; cut.add(j * W + i); }
  };
  const fill = (at: readonly At[]) => { for (const [x, y] of at) { grid[y * W + x] = T.WALL; style[y * W + x] = HW.ROUGH; cut.delete(y * W + x); } };

  // ---- Rooms
  const R = WORKS;
  for (const [r, s] of [[R.reserve, HF.BASALT], [R.stores, HF.STORE], [R.garden, HF.PATH], [R.quarry, HF.HEWN]] as const) {
    carve(r.x, r.y, r.w, r.h, s);
    rooms.push({ num: r.num, name: r.name, x: r.x, y: r.y, w: r.w, h: r.h });
  }
  // the reserve's corners are cut back in steps, round the ring; the garden keeps the shape of the rock it was cut in
  {
    const { x, y, w, h } = R.reserve, corner: At[] = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3 - j; i++) corner.push([x + i, y + j], [x + w - 1 - i, y + j], [x + i, y + h - 1 - j], [x + w - 1 - i, y + h - 1 - j]);
    fill(corner);
  }
  fill([[56, 3], [57, 3], [56, 4], [68, 3], [67, 3], [68, 18], [67, 18], [56, 18]]);
  // ---- Ways between them: the heads of the two long corridors, the gallery, and off it the quarry's door and the garden's
  carve(21, 19, 2, 2, HF.PASSAGE);
  carve(49, 19, 2, 2, HF.PASSAGE);
  carve(31, 9, 10, 2, HF.BASALT);
  carve(54, 9, 2, 2, HF.STORE);
  carve(35, 11, 2, 1, HF.HEWN);
  // ---- The beds. A bed is floor of its own kind, so that one day what is planted can go by the tile.
  const BEDS = [[57, 5, 4, 3], [64, 5, 4, 3], [57, 12, 4, 5], [64, 12, 4, 5]] as const;
  for (const [x, y, w, h] of BEDS) carve(x, y, w, h, HF.BED);
  // ---- Pillars round the ring, one broken where the vault came down
  for (const [x, y] of [[8, 7], [26, 7], [8, 16], [26, 16]]) { grid[y * W + x] = T.PILLAR; cut.delete(y * W + x); }
  tvar[7 * W + 26] = 1;

  // ---- Masonry, as in the halls: a wall is built like the room it shows its face to. Only rock that was nobody's.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (grid[y * W + x] !== T.WALL || style[y * W + x] !== HW.ROUGH) continue;
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1], [-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      if (!cut.has((y + dy) * W + x + dx)) continue;
      const found = HALL_WALL_OF[style[(y + dy) * W + x + dx]];
      if (found !== undefined) { style[y * W + x] = found; break; }
    }
  }
  // (what was built: the plan the schematic draws, and what lies under a fall)
  for (const i of cut) plan[i] = T.FLOOR;
  for (const [x, y] of [[8, 7], [26, 7], [8, 16], [26, 16]]) plan[y * W + x] = T.PILLAR;

  for (const [x, y] of WORKS_FALLS) grid[y * W + x] = T.RUBBLE;

  // ---- Props and decals: the halls' own short hands (map.ts)
  const ids = new Set(props.map((p) => p.id));
  const px = (tx: number) => Math.round(tx * TS + 8), py = (ty: number) => Math.round(ty * TS + 16);
  const P = (kind: string, tx: number, ty: number, o: Partial<PropDef> = {}) => {
    const id = o.id ?? `w.${kind}@${tx},${ty}`;
    if (ids.has(id)) throw new Error(`two things in the works are called "${id}"`);
    ids.add(id);
    const p: PropDef = { kind, x: px(tx), y: py(ty), v: 0, ...o, id };
    props.push(p);
    const L = propDef(kind).light;
    if (L && (L.when === "always" || p.lit)) lights.push({ x: p.x + L.dx, y: p.y + L.dy, rad: L.rad, col: L.col, int: L.int, flick: L.flick, owner: id });
  };
  /** A mana part with so much of it left. */
  const M = (kind: string, x: number, y: number, left: number, o: Partial<PropDef> = {}) => P(kind, x, y, { ...o, id: oldName(kind, x, y, left), ...(left < 1 ? { startHp: left } : {}) });
  const D = (kind: string, x: number, y: number, v = 0, w?: number, h?: number) => decals.push({ kind, x: Math.round(x), y: Math.round(y), v, w, h });
  const F = (kind: string, tx: number, ty: number, v = 0, w?: number, h?: number) => D(kind, tx * TS, ty * TS, v, w, h);
  const FF = (kind: string, at: readonly (readonly [number, number, number?])[]) => { for (const [x, y, v] of at) F(kind, x, y, v ?? 0); };
  // h_grime tints
  const DAMP = 0, ALGAE = 2, RUST = 3, DUST = 4, WORN = 6, FLOUR = 8;

  // ---- The mana lines, a flat piece to a tile
  {
    const parted = new Map(PARTED.map(([x, y, left]) => [y * W + x, left])), laid = new Set<number>();
    for (const line of LINES) for (let k = 1; k < line.length; k++) {
      const [x0, y0] = line[k - 1], [x1, y1] = line[k], sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
      for (let x = x0, y = y0; ; x += sx, y += sy) {
        const i = y * W + x;
        if (!laid.has(i)) {
          laid.add(i);
          if (plan[i] !== T.FLOOR && plan[i] !== T.LOCKED) throw new Error(`a mana line runs into stone at ${x},${y}`);
          M("conduit", x, y, parted.get(i) ?? 1, { y: y * TS + 14 }); // (where one that is built stands)
        }
        if (x === x1 && y === y1) break;
      }
    }
  }
  for (const [x, y, left] of COLLECTORS_AT) M("collector", x, y, left);
  for (const [x, y, left] of CLUSTER) M("manacrystal", x, y, left, left === 1 ? { mana: LEFT_IN.whole } : left < 0.2 ? {} : { mana: LEFT_IN.split });

  // ---- In the artificery, against its south wall: the bench golem cores were cut at, and the charger that filled them
  // as they were cut. The charger stands at the end of a line, and took a blow when the vault shook: it holds half of
  // what it did, and is full.
  M("manacharger", 10, 65, 0.5, { mana: 200 });
  P("corebench", 12.5, 65);

  // ---- Mana reserve. A ring of the line round one great clump of crystals, each a store of its own, on a cradle of cut
  // stone. Nobody came here but to mend something, or to lead a new line out: a hoist to set crystals with, blocks to
  // seat them on, a gauge by the way in. The vault has come down across the north-east side.
  F("h_cradle", 12.3, 7.2, 0, 166, 104);
  FF("h_socket", [[13.5, 12.4], [21.4, 12.3], [21.6, 9.0], [13.1, 8.6]]);
  F("h_rubble", 21.4, 6.7, 0, 96, 66); F("h_rubble", 24.6, 8.4, 1, 54, 30); F("h_rubble", 7, 14.4, 1, 46, 26);
  F("h_block", 24.9, 7.0, 1); F("h_block", 18.9, 5.0, 2); F("h_block", 25.4, 9.9, 3); F("h_block", 5.9, 13.0, 2);
  F("h_beam", 24.1, 9.4, 1, 48, 6);
  FF("h_shards", [[14.2, 13.4, 4], [21.0, 11.5, 4], [18.6, 13.4, 4], [22.8, 9.4, 4], [12.4, 11.2, 4], [15.6, 7.4, 4]]);
  FF("crack", [[10.2, 10.4], [19.2, 14.3, 1], [15.0, 6.3, 2], [27.6, 12.4, 3]]);
  F("h_grime", 21.9, 17.0, WORN, 40, 60); F("h_grime", 27.8, 10.0, WORN, 90, 26);
  F("h_grime", 6.4, 9.2, DUST, 44, 60); F("h_grime", 15.0, 17.4, DUST, 90, 26); F("h_grime", 28.6, 14.4, DUST, 40, 50);
  F("h_drag", 7.9, 12.6, 1, 44);
  FF("h_page", [[25.9, 14.6, 1], [24.4, 15.2, 0], [6.9, 17.1, 2]]);
  F("bones", 27.4, 13.4, 1);
  P("managauge", 25, 13);
  P("crane", 8.5, 12);
  P("stonestack", 6, 9.5);
  P("table", 7.5, 17, { v: 1, startHp: 0.65 });
  P("crate", 9.6, 17); P("crate", 5.9, 16, { v: 1 });
  P("torch", 15, 2); P("torch", 24, 2, { startHp: 0.4 }); P("torch", 11, 2);

  // ---- The gallery: only the line, and the fall.
  F("h_grime", 33.0, 10.2, WORN, 50, 20); F("h_grime", 39.0, 10.2, WORN, 50, 20);
  FF("h_page", [[38.4, 10.5, 0]]);

  // ---- Stores. By the east corridor, so what came down the stair and what the garden grew had one short way to go,
  // and dry, because nothing runs under it. Whoever came first after the end took all that could be carried: racks
  // pulled over, crates split, sacks slit to see what was in them. What nobody wanted is still here.
  for (const [x, y, v] of [[42.5, 4, 0], [45.5, 4, 1], [51.5, 4, 2], [43.5, 7, 1], [45.5, 13, 0], [42.5, 13, 2], [42.5, 17, 1], [52, 16.2, 0]] as const) P("storerack", x, y, { v });
  P("storerack_fallen", 48.2, 5.1); P("storerack_fallen", 47, 7.4, { v: 1 }); P("storerack_fallen", 45.8, 16.4);
  for (const [x, y] of [[52.6, 7.4], [48, 12.2], [52.4, 11.6], [47.4, 18]]) P("crate", x, y, { v: 1 });
  for (const [x, y] of [[53, 6], [51.6, 18], [41, 10.5], [53, 17]]) P("barrel", x, y, { v: 1 });
  P("barrel", 53, 18); P("crate", 41, 15); P("pot", 41, 5.6, { v: 1 });
  for (const [x, y] of [[44.6, 11.4], [51.6, 7.8], [41.4, 8.2]]) P("sack_burst", x, y);
  F("h_clean", 48.4, 4.2, 0, 30, 12); F("h_clean", 44.4, 17.6, 0, 26, 12); F("h_clean", 51.2, 14.4, 0, 24, 12);
  F("h_drag", 46.2, 9.9, 1, 52); F("h_drag", 48.2, 14.6, 2, 40); F("h_drag", 51.2, 10.4, 0, 36);
  F("h_grime", 44.9, 11.7, FLOUR, 34, 18); F("h_grime", 51.8, 8.1, FLOUR, 26, 14);
  F("h_grime", 49.9, 15.0, WORN, 28, 110); F("h_grime", 46.5, 10.4, WORN, 120, 22);
  F("h_grime", 42.2, 15.6, DUST, 44, 40);
  FF("h_shards", [[42.3, 6.2, 0], [47.6, 9.0, 3], [52.8, 9.6, 1], [44.2, 14.8, 0], [51.4, 17.0, 2]]);
  FF("h_straw", [[46.8, 11.4, 0], [52.4, 12.4, 0]]);
  FF("h_page", [[48.9, 10.9, 1], [43.0, 9.8, 2]]);
  F("h_beam", 51.2, 13.2, 2, 40, 6); F("h_rubble", 52.9, 13.9, 0, 40, 30);
  FF("crack", [[44.0, 8.4], [49.2, 12.9, 1]]);
  P("torch", 47, 3); P("torch", 43, 3);
  // left behind: too heavy, or worth nothing to a man with a sack
  loose.push({ id: "w.planks", item: "planks", x: 44 * TS + 6, y: 10 * TS + 12, n: 4 }, { id: "w.cut_stone", item: "cut_stone", x: 48 * TS + 10, y: 16 * TS + 10, n: 3 });

  // ---- Fungus garden. Water rises at its head and is drawn there, clean, before it runs down between the beds. The
  // channel has silted up below the crossing: the west beds stand in water and have run wild, the east ones dried out.
  P("gardenspring", 62, 4);
  // (it goes under the crossing, by a grate at either side)
  F("h_gutter", 62.2, 5.05, 1, 10, 56); F("h_gutter", 62.2, 11.4, 2, 10, 116); F("h_drain", 62.5, 8.75); F("h_drain", 62.5, 11.2);
  for (const [x, y, w, h] of BEDS) F("h_kerb", x, y, 0, w * TS, h * TS);
  F("h_grime", 57.4, 9.9, ALGAE, 60, 34); F("h_grime", 58.6, 14.6, DAMP, 76, 84); F("h_grime", 56.6, 13.4, ALGAE, 30, 90);
  F("puddle", 56.3, 9.95, 0, 40, 16); F("puddle", 57.6, 14.3, 1, 44, 24); F("puddle", 59.6, 16.9, 0, 40, 14); F("puddle", 57.4, 6.4, 1, 30, 14);
  F("h_grime", 66.3, 10.3, DUST, 60, 22); F("h_grime", 66.0, 6.4, DUST, 64, 40); F("h_grime", 65.0, 15.6, DUST, 40, 36);
  F("h_rubble", 66.9, 13.4, 1, 66, 56); F("h_block", 64.6, 11.1, 1); F("h_beam", 63.9, 11.5, 2, 44, 6);
  FF("crack", [[65.4, 6.0, 1], [66.6, 7.0], [64.8, 14.9, 2]]);
  FF("rootfall", [[59.2, 3.1, 0], [65.1, 3.1, 1]]);
  FF("h_sprout", [[61.4, 11.6], [63.5, 9.9, 1], [60.9, 8.4], [56.4, 11.4, 1]]);
  for (const [x, y] of [[57, 5], [59, 5], [60, 7], [58, 12], [60, 13], [57, 14], [59, 16], [58, 17], [61, 14], [56, 12]]) P("mushrooms", x, y);
  for (const [x, y, v] of [[58, 6, 0], [60, 12, 1], [58, 14, 1], [57, 16, 0], [60, 15, 0]] as const) P("bigcap", x, y, { v });
  for (const [x, y, v] of [[64, 5, 0], [66, 5, 1], [65, 6, 1], [67, 7, 0], [64, 7, 0], [64, 14, 1], [65, 15, 0], [64, 16, 0], [66, 16, 1]] as const) P("fungushusk", x, y, { v });
  P("bucket", 60.3, 4.2); P("barrel", 65, 4); P("crate", 66, 4, { v: 1 });
  drips.push({ x: 57 * TS + 10, y: 6 * TS + 8 }, { x: 59 * TS + 4, y: 15 * TS + 2 }, { x: 56 * TS + 12, y: 10 * TS });

  // ---- Head of the quarry, sunk with the first room: the place was built of its own stone, and is mended with it. It has a
  // door of its own on the gallery, a few steps from the stores: blocks came up on a hoist over the shaft and were rolled
  // straight there (the ruts are worn into the floor), and the dust got no nearer to where people ate and slept than that.
  // What it goes down to is the floor below, straight under here (deep.ts). Nobody goes down it as it is: the hoist rope has
  // rotted through and the ladder wants rungs. Mended, it is a way like any other.
  P("quarrypit", 35.5, 17, { startHp: PIT_LEFT });
  (d.portals ??= []).push(WAY.pitDown);
  F("h_ruts", 35.35, 12.0, 0, 21, 44); F("h_ruts", 36.1, 9.95, 0, 78, 15);
  P("stonestack", 33, 13); P("stonestack", 33, 14.1); P("cart", 38.3, 13.2); P("rockpile", 39, 18, { v: 1 }); P("rockpile", 33.4, 18, { v: 2 });
  P("toolboard", 33, 11); P("torch", 34, 11); P("torch", 37, 11, { startHp: 0.5 });
  F("h_grime", 35.9, 14.6, DUST, 100, 56); F("h_grime", 33.6, 16.8, DUST, 40, 50); F("h_grime", 38.6, 16.6, DUST, 36, 50);
  FF("stones", [[33.6, 16.2, 1], [38.4, 15.0, 0], [38.0, 18.6, 2], [34.0, 12.8, 3]]);
  F("h_chain", 37.4, 14.6, 0); F("h_rubble", 33.0, 18.6, 0, 40, 34); F("h_beam", 36.4, 18.9, 0, 40, 6);
  exits.push({ x: 36, y: 17, label: "QUARRY", dir: "down" });

  // ---- Off the kitchen, behind its fall: where the pots were washed
  F("h_drain", 70.1, 67.0); F("h_grime", 70.0, 67.0, DAMP, 34, 26); F("h_grime", 70.4, 66.6, RUST, 18, 12);

  // ---- Litter over the new floors, as in the halls: grit by the falls, webs in the corners, splits and moss
  {
    const r = mulberry(seed ^ 0x3a91), walked = [...cut].sort((a, b) => a - b);
    for (const i of walked) {
      const x = i % W, y = (i / W) | 0;
      if (G(x, y) !== T.FLOOR || style[i] === HF.BED) continue;
      const bx = x * TS, by = y * TS, k = r();
      if ([G(x - 1, y), G(x + 1, y), G(x, y - 1), G(x, y + 1)].some((n) => n === T.RUBBLE)) for (let j = 0; j < 2; j++) D("debris", bx + r() * 10, by + r() * 10, (r() * 4) | 0);
      if (k < 0.018) D("crack", bx + 2 + r() * 8, by + 2 + r() * 6, (r() * 4) | 0);
      else if (k < 0.06) D("debris", bx + r() * 10, by + r() * 10, (r() * 4) | 0);
      const wall = (dx: number, dy: number) => G(x + dx, y + dy) === T.WALL;
      if (wall(0, -1) && wall(-1, 0) && r() < 0.7) D("cobweb", bx, by, 0);
      if (wall(0, -1) && wall(1, 0) && r() < 0.7) D("cobweb", bx, by, 1);
      if ((wall(-1, 0) || wall(1, 0) || wall(0, -1)) && r() < (style[i] === HF.PATH ? 0.3 : 0.05)) D("moss", bx + 3 + r() * 6, by + 3 + r() * 6, (r() * 3) | 0);
    }
  }
  // ---- Under the falls: split flags and grit, for when they are cleared. The three at the ends of the halls as well,
  // which the halls' own pass leaves to this one.
  {
    const r = mulberry(seed ^ 0x77c3), under: At[] = [...WORKS_FALLS];
    for (const [x0, y0, w, h] of [[21, 21, 2, 5], [49, 21, 2, 3], [69, 66, 2, 2]]) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) under.push([x, y]);
    for (const [x, y] of under) {
      if (r() < 0.5) D("crack", x * TS + 1 + r() * 6, y * TS + 2 + r() * 6, (r() * 4) | 0);
      for (let i = 0, n = 1 + ((r() * 2) | 0); i < n; i++) D("debris", x * TS + r() * 9, y * TS + r() * 9, (r() * 4) | 0);
      const wall = (i: number, j: number) => G(x + i, y + j) === T.WALL;
      const left = wall(-1, 0) ? 0 : 5, right = wall(1, 0) ? 0 : 5, up = wall(0, -1) ? 0 : 4, down = wall(0, 1) ? 0 : 4;
      D("h_rubble", x * TS + 8 + (right - left) / 2, y * TS + 8 + (down - up) / 2, 0, 12 + left + right, 10 + up + down);
    }
  }
  return d;
}
