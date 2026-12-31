// The dungeon, as an area definition: a base that was built to keep itself, all of it on one floor
// (docs/world/sanctum.md). Pure data builder (no DOM): the same seed always yields the same layout. Runtime state
// lives in world/area.ts.
//
// Two builders make it. `buildHalls` (here) lays out the twelve old rooms the game begins in, in tiles of their own.
// works.ts adds the works that feed the place (the mana reserve, the quarry's head, the stores, the garden with its
// spring) and lays the mana lines through all of it. `buildDungeon` puts them on one map.
import type { Side } from "./content/facing";
import { mulberry } from "./core/rng";
import { TS, T, FS } from "./content/tiles";
import type { ItemId } from "./content/items";
import type { Slot } from "./content/inventory";
import { propDef } from "./content/props";
import { HF, HW, HALL_WALL_OF } from "./content/halls";
import { GATE_CORRIDOR, GATE_EXIT, GATE_HALL, GATE_PASSAGE, GATE_STAIR, HALLS_AT, HALLS_DRAWN_AT, STAIR_CHEEK, STAIR_CHEEK_TOP, ENTRANCES } from "./content/geography";
import { addWorks } from "./works";

export { TS, T, FS, isSolidT, isOpaqueT } from "./content/tiles";
export type { ItemId } from "./content/items";

/** The dungeon's dimensions. Only its builders use them; everything else reads area.w / area.h. */
export const MW = 72;
export const MH = 76;
/** The old halls' own dimensions: what `buildHalls` lays out, set down on the dungeon's drawing at HALLS_DRAWN_AT (content/geography.ts). */
export const HALLS_W = 72;
export const HALLS_H = 56;
export const DUNGEON_SEED = 1337;

export interface PropDef {
  /** Stable identity, used by saves and lights. Defaults to kind@tx,ty. */
  id: string;
  kind: string;
  x: number;
  y: number;
  v: number;
  lit?: boolean;
  item?: ItemId;
  itemZ?: number;
  container?: boolean;
  /** Starts open (e.g. a chest looted long ago). Uses the prop's alternate "open" sprite. */
  open?: boolean;
  /** Which way it is turned, or for what hangs on a wall, which side of the wall it hangs on (content/facing.ts). Absent: south, toward the viewer. */
  dir?: Side;
  /** A name the player gave it (storage chests). Absent: it goes by its default label, e.g. "DUNGEON CHEST 2" (sim/orders.ts: propName). */
  name?: string;
  /** Built props: the recipe that built it. */
  recipe?: string;
  /**
   * Built props: what it cost when it was built, which is what taking it apart
   * gives back, so a later rebalance of the recipe never changes the refund of a
   * prop that already stands (saves migrated from before this field get it too).
   */
  refund?: { item: ItemId; n: number }[];
  /** A blueprint (content/build.ts: BLUEPRINT_KIND; `recipe` says of what): the materials put into it so far. Absent: none yet. */
  placed?: { item: ItemId; n: number }[];
  /** The share of its hit points (0..1) a buildable has when the game begins (content/durability.ts). Absent: it is whole. Read once: from then on the damage is its own (`PropInst.dmg`). */
  startHp?: number;
  /** The mana in a thing that keeps some (content/mana.ts: holds). Absent: none. */
  mana?: number;
  /** Marked in the build menu to be taken apart, by whoever gets to it (sim/build.ts: condemned). */
  decon?: boolean;
  /** Optional authored storage contents. Runtime copies these into its own slots. */
  inventory?: Slot[];
}
export interface DecalDef { kind: string; x: number; y: number; v: number; w?: number; h?: number }
export interface LightDef {
  x: number; y: number; rad: number; col: [number, number, number]; int: number; flick: number; id?: string;
  /** Prop that emits this light; the light follows that prop's state. */
  owner?: string;
  /** Sky light reaching in (a roof crack, a doorway): moonlight by night, a sunbeam by day (content/daycycle.ts: skyLight). */
  sky?: boolean;
}
export interface Room { num: number; name: string; x: number; y: number; w: number; h: number }
export interface LooseItem { id: string; item: ItemId; x: number; y: number; /** Stack size (default 1). */ n?: number }
/** An NPC placed by an area builder. Becomes an Actor (kind "npc") the first time the area is instantiated. */
export interface NpcSpawn { id: string; npc: string; x: number; y: number; facing?: "down" | "up" | "left" | "right" }
/** A way out, as the schematic marks it. `down`: a shaft in the middle of a floor. */
export interface Exit { x: number; y: number; label: string; dir: "n" | "s" | "e" | "w" | "down" }
/**
 * A walk-through connection to another area: a road running off the map, a
 * shop door, the way back out (sim/portals.ts). An actor whose feet are inside
 * the box (px) and who pushes `dir` comes out of portal `to.portal` in area
 * `to.area`. Pairs are declared on both sides.
 */
export interface Portal {
  id: string;
  x: number; y: number; w: number; h: number;
  dir: "up" | "down" | "left" | "right";
  to: { area: string; portal: string };
  /** Where someone coming out of this portal stands (px). Default: the middle of the box. They face away from `dir`. */
  arrive?: { x: number; y: number };
  /** A door (latch sound) rather than open road. */
  door?: boolean;
  /** A world flag that must be set before anyone can pass (an entrance that has to be opened first: content/geography.ts). */
  flag?: string;
  /** Things that have to be standing, and not broken, for anyone to pass: the ladder it is climbed by (content/durability.ts), at both its ends. */
  needs?: readonly { area: string; prop: string }[];
  /** Shown as a note when someone arrives through this portal: the name of the place they are now in. */
  label?: string;
}
/**
 * A named standing place, laid out with the area and checked by the tests
 * (free, reachable), for the systems that come later: where a shopkeeper
 * stands behind the counter, where a customer faces them, a tavern seat, a
 * market pitch, a street corner people idle on. Nothing reads these yet.
 */
export interface Spot {
  id: string;
  kind: "keeper" | "customer" | "seat" | "stall" | "idle" | "work" | "door"
    // the townsfolk's places (content/folk.ts): where people meet, sit, stroll, do chores, walk their rounds; the forest camp
    | "gather" | "bench" | "wander" | "chore" | "patrol" | "camp" | "bed" | "hunt" | "forage"
    // a sentry's post at a gate (content/folk.ts: WATCH)
    | "post"
    // inside the shops (content/shops.ts): a place at the shelves, a place in the queue, the keeper's shelves behind the counter
    | "browse" | "queue" | "tidy"
    // the labour golems' loading and unloading places (content/haulers.ts)
    | "haul";
  x: number; y: number;
  facing: "down" | "up" | "left" | "right";
  /** The zone this place belongs to, in an area made of sites (world/compose.ts), or the house it is inside (`House.id`). Spot ids are unique within a zone. */
  zone?: string;
  /**
   * Where the body goes once it has got here: into the bed, onto the chair (homeInteriors.ts). It is inside the thing's
   * own footprint, so nobody walks to it: they walk to the place beside it and get in (sim/folk.ts: takePlace).
   */
  on?: { x: number; y: number };
}

/**
 * A named region of an area (world/zones.ts): Westwake, the old road, the ruins. What orders, routines and the
 * simulation's level of detail mean by "a place" inside one large continuous area.
 */
export interface Zone {
  id: string;
  /** What the game calls it ("WESTWAKE"). */
  name: string;
  /** A settlement is lived in; wild and road are country. */
  kind: "settlement" | "wild" | "road";
  /** Tile rect. */
  x: number; y: number; w: number; h: number;
  /** Origin (px) of the coordinates the zone was authored in: authored + origin = the area's. */
  ox: number; oy: number;
  /** Where someone sent "to <zone>" arrives (px, the area's coordinates). */
  anchor: { x: number; y: number };
  /** Simulation (sim/lod.ts): "whole" wakes all of it when the player nears any part (a town); "bubble" only what is near. */
  wake: "whole" | "bubble";
  /** People keep the lights here (as AreaData.tended, for this ground only). */
  tended?: boolean;
  /** Shown when the player walks in. */
  label?: string;
  /** The prefix the zone's props, portals and loose items carry in the area ("" for none). */
  ids?: string;
}

/** Static definition of an area. Builders must be deterministic. */
/**
 * A line of ground worn bare by feet (a desire path). Drawn into the floor pixel by pixel over whatever lies there
 * (art/trail.ts), so it runs at any angle and fades into the land instead of following tile edges. Looks only: it
 * changes no tile, blocks nothing and is not saved.
 */
export interface Trail {
  /** Points along the line in px, close together, each with the half width (px) of the bare earth there. */
  pts: { x: number; y: number; r: number }[];
}

/** A door of a house: its first tile, how many it takes, and which wall it is in (one in a side wall takes one). */
export interface HouseDoor { x: number; y: number; w: number; side: Side }

/**
 * A building that can be walked into (docs/world/buildings.md): a ring of wall one tile thick, and floor inside it, on the
 * area's own ground. As big inside as it is outside, less its walls.
 */
export interface House {
  /** What the room inside is known by: a shop's, a home's, a discovery's (content/town.ts: interiorId; content/homes.ts). */
  id: string;
  /** The zone it stands in, and its row in that zone's table of buildings. */
  zone: string; building: string;
  /** Shown on walking in. */
  name?: string;
  /** Its footprint in tiles, walls and all. */
  x: number; y: number; w: number; h: number;
  /** Its front door: the first tile, in the south wall, and how many wide. */
  door: { x: number; y: number; w: number };
  /** Any others, in whichever wall. */
  more?: HouseDoor[];
  /** Its place in ALL_BUILDINGS (content/villages.ts): how the outside is painted (art/houses/shell.ts). */
  art: number;
  /** The floor (FS) that shows where a wall has been broken out. */
  floor: number;
  /** Its light with no lamp lit and no day outside. */
  ambient: [number, number, number];
  /** Somebody keeps its lamps and its fire (content/daycycle.ts). */
  tended?: boolean;
}

/** The ground of a level too wide to be laid whole, which is opened up a block at a time (ground.ts, core/blocks.ts). */
export interface Ground {
  /** Blocks across and down. */
  across: number; down: number;
  laid: Set<number>;
  /** Lay one block into the level's own grids, once. What stands in it is for the caller to set down (world/area.ts: layBlock). */
  lay(block: number): { props: PropDef[]; lights: LightDef[] };
}
export interface AreaData {
  id: string;
  w: number;
  h: number;
  grid: Uint8Array;
  plan: Uint8Array;
  style: Uint8Array;
  tvar: Uint8Array;
  /** The grids hold only the blocks laid so far, and plain rock everywhere else (docs/world/levels.md). Absent: all of it is there. */
  ground?: Ground;
  rooms: Room[];
  props: PropDef[];
  decals: DecalDef[];
  /** Paths worn into the ground. */
  trails?: Trail[];
  lights: LightDef[];
  loose: LooseItem[];
  /** Translocation circle centre, if the area has one. */
  ritual?: { x: number; y: number };
  /** Open sky: no cave rumble/drips; `ambient` light instead of the dungeon's darkness. */
  outdoor?: boolean;
  /** People live here and keep the lights: props with a `habit` (content/props.ts) are lit and put out with the day. */
  tended?: boolean;
  /** The area's light with no sun in it: its night under the open sky (content/daycycle.ts adds the day), or simply its light underground. */
  ambient?: [number, number, number];
  /** Roads and doorways into other areas (sim/portals.ts). */
  portals?: Portal[];
  /** Standing places for future shopkeepers and townsfolk (data only). */
  spots?: Spot[];
  /** The buildings on it that can be walked into (world/houses.ts). The spots inside one carry its id as their zone. */
  houses?: House[];
  /** Named regions (world/zones.ts). An area composed of sites has one per site. */
  zones?: Zone[];
  /**
   * The tile the background art counts from, the area's own (0, 0) if absent. The halls' paving is set out from fixed
   * points in the halls' own tiles (content/halls.ts: HALL_ANCHORS) and its stone is cut from noise, so the dungeon,
   * which has the halls further down its map, says where they begin. Looks only: nothing in the sim reads it.
   */
  artAt?: { x: number; y: number };
  /**
   * Tile rects of falls that run too deep for a pick (sim/rubble.ts) and are cleared some other way (the surface
   * stair, dug out from above). Every other T.RUBBLE tile can be broken up.
   */
  deepFalls?: { x: number; y: number; w: number; h: number }[];
  /** NPCs that live here (spawned as actors on first visit; saved as actors afterwards). */
  npcs?: NpcSpawn[];
  start: { x: number; y: number };
  exits: Exit[];
  drips: { x: number; y: number }[];
}
/** Hall tiles to px in the dungeon. */
const HX = HALLS_AT.x * TS, HY = HALLS_AT.y * TS;
/** The dormant worker golem's spawn row, in the dungeon's px (stable id). */
export const ARTIFICERY_WORKER = { id: "npc.worker.artificery", npc: "worker_golem", x: HX + 7 * TS + 13, y: HY + 37 * TS + 14 } as const;

/**
 * Where time has brought the vault down inside the halls, a hall tile each (clearable with a pick). Roofs fail where
 * they are least held up or most worn: under the throne hall's open roof, beside broken pillars, over the middle
 * of wide rooms and where water seeps. So the stone lies in heaps with a stray piece or two off them, not swept
 * into corners. None closes the only way to anything.
 */
export const HALL_FALLS: readonly (readonly [number, number])[] = [
  // throne hall: under the hole in the roof; by the broken pillar; spill from the fall across its door
  [30, 11], [31, 11], [31, 12], [32, 9], [40, 9], [41, 9], [41, 10], [33, 15], [38, 15],
  // great hall: spill at its north door; mid-span; by its two broken pillars
  [34, 20], [37, 20], [35, 27], [36, 27], [36, 28], [34, 29], [39, 29], [32, 34], [32, 35],
  // library: mid-room between the stacks, and where the water comes through
  [9, 24], [10, 24], [10, 25], [12, 24], [7, 28],
  // armory, barracks, gaol (under its drip), chapel, kitchen
  [64, 7], [65, 7],
  [55, 18], [56, 18], [56, 19], [65, 19],
  [56, 34], [57, 34], [56, 35],
  [22, 50], [22, 51],
  [63, 46], [64, 46], [64, 47],
  // already where they were: a wall shed into each long corridor, and the toe of the stair's fall in the Vestibule
  [22, 30], [49, 30], [33, 49], [38, 49],
];

/** The dungeon as it was drawn, on a sheet of its own (MW x MH): the old halls, and the works to the north. underOne.ts sets it in the world. */
export function buildDungeon(): AreaData {
  return addWorks(setDown(buildHalls(), MW, MH, HALLS_DRAWN_AT), DUNGEON_SEED);
}

/** `d` on a wider map of solid rock, its own (0, 0) at tile `at`: everything it made moves with it, and keeps its id. */
function setDown(d: AreaData, w: number, h: number, at: { x: number; y: number }): AreaData {
  const ox = at.x * TS, oy = at.y * TS;
  const lay = (a: Uint8Array, fill: number) => {
    const out = new Uint8Array(w * h).fill(fill);
    for (let y = 0; y < d.h; y++) out.set(a.subarray(y * d.w, (y + 1) * d.w), (y + at.y) * w + at.x);
    return out;
  };
  const px = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x + ox, y: p.y + oy });
  const tiles = <R extends { x: number; y: number }>(r: R): R => ({ ...r, x: r.x + at.x, y: r.y + at.y });
  return {
    ...d, w, h, artAt: { ...at },
    grid: lay(d.grid, T.WALL), plan: lay(d.plan, T.WALL), style: lay(d.style, HW.ROUGH), tvar: lay(d.tvar, 0),
    rooms: d.rooms.map(tiles), exits: d.exits.map(tiles), deepFalls: d.deepFalls?.map(tiles),
    props: d.props.map(px), decals: d.decals.map(px), lights: d.lights.map(px), loose: d.loose.map(px), drips: d.drips.map(px),
    npcs: d.npcs?.map(px), spots: d.spots?.map(px), start: px(d.start), ...(d.ritual ? { ritual: px(d.ritual) } : {}),
    portals: d.portals?.map((p) => ({ ...px(p), ...(p.arrive ? { arrive: px(p.arrive) } : {}) })),
  };
}

/**
 * The twelve old rooms, in tiles of their own (72 by 56). The land above took its shape from these (surface.ts), and
 * prop ids, the paving and the litter's rng all go by these tiles, so nothing here moves when the map around them does.
 */
export function buildHalls(seed = DUNGEON_SEED): AreaData {
  const MW = HALLS_W, MH = HALLS_H;
  // the way up to the surface, which geography.ts gives in world tiles
  const own = <R extends { x: number; y: number }>(r: R) => ({ ...r, x: r.x - HALLS_AT.x, y: r.y - HALLS_AT.y });
  const CORRIDOR = own(GATE_CORRIDOR), EXIT = own(GATE_EXIT), PASSAGE = own(GATE_PASSAGE), HALL = own(GATE_HALL), STAIR = own(GATE_STAIR);
  const rng = mulberry(seed);
  const grid = new Uint8Array(MW * MH);
  const style = new Uint8Array(MW * MH);
  const tvar = new Uint8Array(MW * MH);
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < MW && y < MH;
  const set = (x: number, y: number, t: number, s?: number) => {
    if (!inb(x, y)) return;
    grid[y * MW + x] = t;
    if (s !== undefined) style[y * MW + x] = s;
  };
  const rect = (x: number, y: number, w: number, h: number, t: number, s?: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, t, s);
  };
  const rooms: Room[] = [];
  const room = (num: number, name: string, x: number, y: number, w: number, h: number, s: number) => {
    rect(x, y, w, h, T.FLOOR, s);
    rooms.push({ num, name, x, y, w, h });
  };

  // ---- Rooms ----
  room(1, "THRONE HALL", 26, 2, 20, 14, HF.THRONE);
  room(2, "GREAT HALL", 29, 20, 14, 21, HF.COURT);
  room(3, "TRANSLOC. RM", 3, 3, 17, 13, HF.SLATE);
  room(4, "LIBRARY", 3, 20, 15, 11, HF.PLANK);
  room(5, "ARTIFICERY", 4, 36, 13, 10, HF.WORKS);
  room(6, "CHAPEL", 19, 47, 10, 7, HF.CHAPEL);
  room(7, "VESTIBULE", 31, 44, 10, 6, HF.ROSE);
  room(8, "TREASURY", 52, 3, 8, 6, HF.VAULT);
  room(9, "ARMORY", 62, 3, 7, 8, HF.SETTS);
  room(10, "BARRACKS", 53, 13, 16, 11, HF.BOARDS);
  room(11, "GAOL", 53, 28, 16, 12, HF.CELL);
  room(12, "KITCHEN", 53, 43, 16, 8, HF.QUARRY);

  // ---- Corridors ----
  const B = HF.PASSAGE;
  rect(21, 1, 2, 46, T.FLOOR, B);
  rect(20, 9, 1, 2, T.FLOOR, B);
  rect(18, 25, 3, 1, T.FLOOR, B);
  rect(17, 40, 4, 1, T.FLOOR, B);
  rect(23, 24, 6, 2, T.FLOOR, B);
  rect(23, 36, 6, 2, T.FLOOR, B);
  rect(49, 1, 2, 48, T.FLOOR, B);
  rect(43, 24, 6, 2, T.FLOOR, B);
  rect(43, 36, 6, 2, T.FLOOR, B);
  rect(46, 10, 3, 2, T.FLOOR, B);
  rect(51, 17, 2, 2, T.FLOOR, B);
  rect(65, 11, 2, 2, T.FLOOR, HF.SETTS);
  rect(51, 33, 2, 2, T.FLOOR, B);
  rect(51, 46, 2, 2, T.FLOOR, B);
  rect(35, 41, 2, 3, T.FLOOR, HF.ROSE);
  // The way up to the surface (content/geography.ts), and the only one. A short flagged hall leaves the Vestibule to
  // the south, and from its end the stair climbs south to the buried stair head above.
  // As built it is open: hall, then steps all the way.
  rect(HALL.x, HALL.y, HALL.w, HALL.h, T.FLOOR, FS.FLAG);
  rect(STAIR.x, STAIR.y, STAIR.w, STAIR.h, T.FLOOR, FS.STAIR);
  rect(29, 48, 2, 1, T.FLOOR, HF.CHAPEL);
  rect(34, 16, 4, 4, T.FLOOR, HF.COURT);
  rect(69, 46, 2, 2, T.FLOOR, HF.PASSAGE);
  set(51, 5, T.LOCKED, HF.VAULT);

  // ---- Pillars ----
  for (const y of [22, 26, 30, 34, 38]) for (const x of [31, 40]) set(x, y, T.PILLAR);
  // The throne hall's colonnade stands a pillar every fourth row, like the great hall's. A pillar is drawn
  // three tiles tall, so any closer (they used to stand every third) and each base sits on the capital of
  // the pillar in front of it: one unbroken stack instead of a row of columns.
  for (const y of [5, 9, 13]) for (const x of [29, 42]) set(x, y, T.PILLAR);
  for (const [x, y] of [[40, 30], [31, 34], [42, 9], [29, 13]]) tvar[y * MW + x] = 1;

  // ---- Gaol cells ----
  for (let y = 28; y <= 39; y++) set(62, y, T.WALL);
  for (let x = 63; x <= 68; x++) { set(x, 31, T.WALL); set(x, 35, T.WALL); }
  set(62, 29, T.BARS);
  set(62, 37, T.BARS);
  set(62, 33, T.FLOOR, HF.CELL);

  // ---- Masonry: every wall is built like the room it shows its face to (else the room it flanks)
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (grid[y * MW + x] !== T.WALL) continue;
    let ws: number = HW.ROUGH;
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1], [-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inb(nx, ny) || grid[ny * MW + nx] === T.WALL) continue;
      const found = HALL_WALL_OF[style[ny * MW + nx]];
      if (found !== undefined) { ws = found; break; }
    }
    style[y * MW + x] = ws;
  }

  const plan = grid.slice();

  // ---- Damage: collapses ----
  const R = T.RUBBLE;
  // The heads of the two long corridors, where they lead on to the works, and the scullery off the kitchen. A pick
  // opens them like any other fall (works.ts lays the grit under these three: see the foot of this builder).
  const ends = [{ x: 21, y: 1, w: 2, h: 5 }, { x: 49, y: 1, w: 2, h: 3 }, { x: 69, y: 46, w: 2, h: 2 }];
  for (const f of ends) rect(f.x, f.y, f.w, f.h, R);
  // The structure's weak points that gave way across a passage: between the throne and great halls, and the
  // corridor east of the great hall. A pick opens them.
  rect(34, 16, 4, 4, R);
  rect(44, 36, 3, 2, R);
  // the way up to the surface: the vault came down into it, and hall and stair are choked with rock and earth
  // from the Vestibule's wall to the top (the flags and the steps are still there under the fall: digging it out
  // from above clears them)
  rect(PASSAGE.x, PASSAGE.y, PASSAGE.w, PASSAGE.h, R);
  for (const [x, y] of HALL_FALLS) set(x, y, R);
  // Seed the fracture first; extend it after the seeded litter pass so the rest of the halls stay identical.
  rect(47, 10, 1, 2, T.CRACKED);

  // ---- Props ----
  const props: PropDef[] = [];
  const lights: LightDef[] = [];
  const decals: DecalDef[] = [];
  const loose: LooseItem[] = [];
  const drips: { x: number; y: number }[] = [];
  const px = (tx: number) => tx * TS + 8;
  const py = (ty: number) => ty * TS + 16;
  const ids = new Set<string>();
  const P = (kind: string, tx: number, ty: number, o: Partial<PropDef> = {}) => {
    let id = o.id ?? `${kind}@${tx},${ty}`;
    for (let n = 2; ids.has(id); n++) id = `${kind}@${tx},${ty}#${n}`;
    ids.add(id);
    const p: PropDef = { kind, x: px(tx), y: py(ty), v: 0, ...o, id };
    props.push(p);
    const L = propDef(kind).light;
    if (L && (L.when === "always" || p.lit)) lights.push({ x: p.x + L.dx, y: p.y + L.dy, rad: L.rad, col: L.col, int: L.int, flick: L.flick, owner: id });
    return p;
  };
  const D = (kind: string, x: number, y: number, v = 0, w?: number, h?: number) => decals.push({ kind, x, y, v, w, h });
  /** A decal placed in tiles: the top left of what it covers, or its middle for the scattered kinds (art/halls/decals.ts). */
  const F = (kind: string, tx: number, ty: number, v = 0, w?: number, h?: number) => D(kind, Math.round(tx * TS), Math.round(ty * TS), v, w, h);
  /** Several of one scattered thing. */
  const FF = (kind: string, at: readonly (readonly [number, number, number?])[]) => { for (const [x, y, v] of at) F(kind, x, y, v ?? 0); };
  // h_grime tints
  const DAMP = 0, SOOT = 1, ALGAE = 2, RUST = 3, DUST = 4, STAIN = 5, WORN = 6, GREASE = 7, FLOUR = 8;

  // Throne hall. Where the house made its last stand: the crown lies where its wearer fell, below the dais. The roof
  // has broken open over the west side, and twenty years of rain and light have grown a green patch under the hole.
  F("h_inlay", 26.6, 2.75, 0, 300, 204);
  F("dais", 33, 2, 0, 6 * TS, 3 * TS);
  // one runner from the dais to the great hall's south end: it lies unbroken under the fall between the two halls
  D("carpet", 35 * TS, 5 * TS, 0, 2 * TS, 36 * TS);
  F("h_grime", 33.7, 6.7, STAIN, 30, 18);
  F("bones", 33.6, 7.3, 0);
  F("weapon", 34.0, 6.0, 0);
  FF("h_arrow", [[37.5, 7.4, 1], [38.2, 6.8, 2], [37.0, 13.4, 4], [34.0, 12.6, 2]]);
  F("h_grime", 31.2, 10.3, ALGAE, 70, 50);
  F("h_grime", 31.0, 9.6, DAMP, 44, 30);
  F("puddle", 30.2, 9.5, 0, 26, 11);
  F("h_beam", 27.9, 10.6, 1, 62, 6);
  F("h_rubble", 31.4, 10.4, 1, 56, 34);
  FF("h_sprout", [[30.3, 9.3, 1], [32.3, 10.3], [31.0, 12.7], [29.7, 11.5, 1], [32.6, 8.7]]);
  FF("leaves", [[31.6, 9.2], [32.4, 11.7], [29.6, 9.8], [30.8, 13.2]]);
  // the two broken columns: their drums and capitals where they rolled
  F("h_rubble", 41.6, 10.2, 0, 46, 26); F("h_block", 41.3, 11.2, 1); F("h_block", 43.7, 10.8, 2);
  F("h_rubble", 30.3, 13.9, 0, 36, 20); F("h_block", 31.0, 14.1, 1);
  F("h_rubble", 27.7, 8.6, 0, 42, 18);
  F("h_banner", 26.9, 4.3, 0);
  F("h_ash", 33.5, 12.6); F("h_ash", 38.5, 12.6);
  FF("crack", [[28.2, 6.0], [40.6, 7.6, 1], [37.9, 10.4, 2], [43.8, 13.6, 1]]);
  F("h_web", 26, 2, 0, 30, 22); F("h_web", 44.1, 2, 1, 30, 22);
  // Seated squarely on the dais top platform (nosing lies at y=58..62; keep original prop ids)
  P("throne", 35.5, 2.42, { id: "throne@35.5,3" });
  P("maptable", 40.0, 5.25, { id: "maptable@39.5,5", item: "schematic", itemZ: 12 });
  P("statue", 31.6, 3.0, { id: "statue@32,3" });
  P("statue", 39.4, 3.0, { id: "statue@39,3", v: 1 });
  P("statue_fallen", 27.25, 8.2, { id: "statue_fallen@27.5,8" });
  // (the banners hang on the pilasters either side of the dais; the west one keeps its old id)
  // (all of them the whole banner, `v` 3, with so much of it left: how torn it hangs is its damage)
  P("banner", 28, 1, { id: "banner@27,1", v: 3, startHp: 0.7 });
  P("banner", 31, 1, { v: 3, startHp: 0.5 });
  P("banner", 40, 1, { v: 3, startHp: 0.6 });
  P("banner", 43, 1, { v: 3, startHp: 0.35 });
  P("brazier", 33, 12, { startHp: 0.6 });
  P("brazier", 38, 12, { v: 1, startHp: 0.85 });
  loose.push({ id: "crown", item: "crown", x: 33 * TS + 2, y: 6 * TS + 4 });
  // the sky through the broken roof: moonlight as authored, a sunbeam by day (`sky`)
  lights.push({ x: 31 * TS, y: 10 * TS, rad: 84, col: [0.55, 0.68, 1], int: 1.0, flick: 0.02, id: "moon", sky: true });

  // Great hall. The way in to the throne: a grey inlay marks the nave between the columns, hangings flank the north
  // door, and the fight for it is still on the floor.
  F("h_inlay", 32.25, 20.4, 1, 120, 324);
  FF("h_arrow", [[34.0, 37.2, 3], [37.6, 38.5, 5], [33.2, 29.2, 1], [39.0, 24.6, 4]]);
  F("weapon", 37.9, 36.7, 1); F("weapon", 33.4, 25.6, 0);
  F("bones", 32.5, 39.4, 1); F("bones", 38.9, 21.9, 2); F("bones", 33.0, 36.2, 0);
  F("h_grime", 33.3, 36.6, STAIN, 20, 12); F("h_grime", 36.9, 39.4, STAIN, 24, 12);
  F("h_banner", 40.2, 36.7, 0);
  F("h_rubble", 40.1, 31.4, 0, 42, 26); F("h_block", 39.0, 31.7, 1); F("h_block", 41.0, 29.6, 3);
  F("h_rubble", 32.2, 35.1, 0, 42, 26); F("h_block", 32.8, 35.7, 1); F("h_block", 30.2, 36.4, 2);
  F("h_rubble", 36.5, 31.3, 0, 52, 20);
  F("h_grime", 29.7, 25.0, DAMP, 26, 52); F("h_grime", 42.4, 36.4, ALGAE, 22, 44);
  F("puddle", 29.2, 24.9, 1, 22, 10);
  for (const [x, y] of [[33.5, 23.7], [38.5, 39.7]] as const) F("h_grime", x, y, SOOT, 26, 12);
  F("h_ash", 38.5, 23.7); F("h_ash", 33.5, 39.7);
  FF("crack", [[30.0, 27.6], [38.4, 27.4, 1], [33.2, 33.0, 2], [41.2, 39.0, 1], [37.6, 21.6, 3]]);
  F("rootfall", 41.8, 20, 1);
  // (the four statues stand two pixels clear of the side walls: at the tile's centre their plinths were in the
  // masonry. Their ids are the ones they have always had.)
  P("statue", 29.125, 28, { id: "statue@29,28" });
  P("statue", 29.125, 32, { id: "statue@29,32", v: 1 });
  P("statue", 41.875, 28, { id: "statue@42,28" });
  P("statue", 41.875, 32, { id: "statue@42,32" });
  P("brazier", 33, 23, { lit: true });
  P("brazier", 38, 23, { startHp: 0.7 });
  P("brazier", 33, 39, { startHp: 0.45 });
  P("brazier", 38, 39, { lit: true });
  P("banner", 30.5, 19, { id: "banner@30,19", v: 3, startHp: 0.55 });
  P("banner", 32.5, 19, { v: 3, startHp: 0.75 });
  P("banner", 38.5, 19, { v: 3, startHp: 0.45 });
  P("banner", 40.5, 19, { id: "banner@41,19", v: 3, startHp: 0.3 });
  P("statue_fallen", 36, 31);

  // Vestibule. The entrance from above: a rose in the paving round a fountain that ran dry, and everything the fall
  // on the stair carried down with it.
  F("h_inlay", 31.5, 44.45, 1, 144, 84);
  F("h_grime", 36.2, 46.6, ALGAE, 30, 16);
  F("h_sprout", 34.5, 46.7); F("h_sprout", 36.9, 45.9, 1);
  F("h_rubble", 38.7, 45.6, 0, 38, 18);
  FF("leaves", [[34.1, 48.3], [37.9, 48.6], [36.6, 47.5], [32.3, 48.9], [39.4, 49.2]]);
  F("h_arrow", 33.1, 46.9, 2); F("weapon", 33.1, 47.9, 1); F("bones", 39.2, 47.4, 2);
  FF("crack", [[32.0, 46.4], [38.2, 47.0, 1]]);
  F("h_grime", 35.5, 49.0, DUST, 100, 34);
  P("fountain", 35.5, 46);
  P("statue", 32, 45);
  P("statue_fallen", 38.5, 45, { v: 1 });
  P("torch", 33, 43, { lit: true });
  P("torch", 38, 43);

  // Chapel. One axis: the hanging on the wall, the altar under it on its step, the seal of the house before it and the
  // pews facing. (The altar used to stand a tile and a half to the east of its pews, against the side door, and the
  // banner a tile and a half to the west. Both keep the ids they had, which saves and the tests know them by.)
  F("h_inlay", 22.55, 47.05, 2, 78, 36);
  F("h_seal", 25, 49.5, 0, 22);
  FF("h_wax", [[23.1, 48.9], [26.9, 48.9], [20.5, 49.8]]);
  F("h_banner", 26.3, 52.3, 0);
  F("h_beam", 20.3, 50.3, 1, 40, 6);
  F("h_books", 26.6, 50.9); F("h_books", 22.7, 52.9);
  F("bones", 27.3, 50.3, 1);
  F("h_grime", 20.0, 53.2, DAMP, 34, 18);
  F("rootfall", 20.2, 47, 0);
  FF("crack", [[26.4, 52.2, 1], [20.6, 48.2]]);
  P("altar", 24.5, 48, { id: "altar@26,48" });
  lights.push({ x: 24.5 * TS + 8, y: 48 * TS + 8, rad: 58, col: [1, 0.7, 0.4], int: 0.6, flick: 0.15 });
  P("pew", 24.5, 50);
  P("pew", 24.5, 52);
  P("statue", 19.5, 52, { v: 1 });
  P("statue", 27.375, 52);
  P("banner", 24.5, 46, { id: "banner@23,46", v: 3, startHp: 0.65 });
  P("candles", 20, 49);
  P("candles", 22.6, 48.1);
  P("candles", 26.4, 48.1, { v: 1 });

  // Artificery (start). The workshop where tools, runes and golems were made, in stations round the walls: the
  // smelter with its coal and quench in the north-west, the casting stand and bench along the north, the slip vat and
  // rune-cutter's table in the south, stores in the south-east. A coal shovel's head lies rusted through by the bin.
  F("h_grime", 6.0, 38.7, SOOT, 62, 30);
  F("h_ash", 7.4, 38.5); F("h_ash", 4.8, 39.3);
  F("h_grime", 6.7, 40.7, GREASE, 40, 22);
  F("h_drain", 5.9, 41.6);
  F("h_chain", 8.2, 36.9);
  F("h_grime", 4.9, 44.1, DUST, 46, 30);
  FF("h_shards", [[5.7, 44.5, 3], [4.8, 43.3, 3], [11.2, 43.9, 1], [14.6, 41.9, 1]]);
  FF("h_page", [[12.5, 38.2, 0], [14.6, 38.6, 1], [13.4, 39.3, 2], [8.25, 44.4, 1], [11.9, 36.8, 0]]);
  F("h_wax", 8.9, 45.4);
  F("chalk", 6.25, 44.15, 1); F("chalk", 9.4, 44.5, 2);
  F("h_straw", 15.1, 44.3, 1, 30, 20);
  F("h_drag", 12.4, 44.9, 1, 34);
  F("h_grime", 10.0, 39.8, WORN, 80, 36);
  FF("crack", [[10.4, 42.0], [15.0, 39.4, 1]]);
  P("cradle", 9, 37);
  P("forge", 5.5, 37);
  lights.push({ x: 5.5 * TS + 8, y: 37 * TS + 8, rad: 46, col: [1, 0.42, 0.18], int: 0.6, flick: 0.3 });
  P("workbench", 13.5, 37, { item: "chisel", itemZ: 12, startHp: 0.75 });
  P("anvil", 6, 40);
  P("slab", 12.5, 43);
  P("parts", 15, 41);
  P("barrel", 15, 45);
  P("crate", 16, 44);
  P("crate", 16, 45, { v: 1 });
  P("bookshelf", 16, 36, { v: 1 });
  P("coalbin", 4, 37);
  P("quench", 4.5, 40);
  P("toolboard", 11.5, 35);
  P("runetable", 7.5, 45);
  P("clayvat", 4.25, 45);
  P("husk", 4.5, 42);
  loose.push({ id: "rusted_shovel", item: "head_shovel_rusted", x: 4 * TS + 14, y: 38 * TS + 12 });

  // Library. Stacks either side of a middle aisle and a reading corner at its foot. Water has come through the west
  // vault for years: the boards there are black and holed, the shelves have gone over, and their books lie swollen.
  F("h_rug", 9.3, 27.7, 0, 72, 44);
  F("h_hole", 3.2, 26.0, 0, 22, 18);
  F("h_hole", 7.4, 29.7, 0, 24, 15);
  F("h_hole", 15.2, 26.6, 0, 26, 16);
  F("h_grime", 4.6, 28.2, ALGAE, 56, 64);
  F("h_grime", 7.8, 29.9, DAMP, 40, 22);
  // Kept clear of the rotted floor holes at 3.2,26.0 and 7.4,29.7 so water pools on intact planks
  F("puddle", 4.35, 27.45, 0, 34, 14);
  F("puddle", 5.6, 29.38, 1, 22, 10);
  drips.push({ x: 5 * TS + 4, y: 28 * TS }, { x: 6 * TS + 4, y: 29 * TS + 10 });
  FF("h_books", [[8.5, 23.9], [8.2, 21.7], [15.7, 24.3], [14.2, 27.7], [7.4, 28.5], [10.4, 23.6], [3.9, 22.0], [16.8, 28.4], [4.6, 24.7], [12.6, 21.4]]);
  FF("h_page", [[9.6, 22.2, 0], [13.2, 24.8, 2], [10.9, 30.1, 1], [12.9, 28.6, 0], [6.4, 24.4, 1]]);
  FF("books", [[8.6, 25.6, 1], [9.2, 21.2, 2], [16.2, 29.6, 3], [13.4, 29.9, 0]]);
  F("h_beam", 9.0, 24.7, 3, 40, 6);
  F("h_web", 3, 20.6, 0, 34, 26); F("h_web", 15.9, 21, 1, 34, 26);
  F("h_grime", 14.6, 25.3, WORN, 66, 18);
  for (const x of [5, 6, 7, 9, 10, 11, 13, 14, 15, 16, 17]) P("bookshelf", x, 20, { v: x % 2 ? 0 : 2 });
  for (const x of [5, 6, 7, 11, 12, 13, 14]) P("shelfrow", x, 23, { v: x % 3 });
  for (const x of [5, 6, 11, 12, 14]) P("shelfrow", x, 26, { v: (x + 1) % 3 });
  P("shelf_fallen", 8, 27);
  P("shelf_fallen", 15.25, 27.85, { id: "shelf_fallen@15.25,27.25" });
  P("table", 11, 29, { v: 1, startHp: 0.7 });
  P("chair", 9.7, 29, { startHp: 0.5 });
  P("chair_fallen", 12.5, 29.2);
  F("h_wax", 14.3, 29.4);
  P("candles", 13.8, 28.6, { id: "candles@13.7,28.6", v: 1 });
  P("lectern", 5, 29);
  P("mushrooms", 3, 30);
  P("mushrooms", 3, 24);

  // Translocation room. A study built round its circle: dark slate laid in rings, signs cut in the walls, the
  // scholar's desk and rune books in the north-east. Whatever the last attempt was, it burned the floor east of the
  // circle and nobody swept up after.
  const ritual = { x: 11 * TS + 8, y: 9 * TS + 8 };
  F("h_inlay", 3.5, 3.6, 3, 256, 190);
  F("h_grime", 15.1, 11.5, SOOT, 44, 30);
  F("h_ash", 15.3, 11.7);
  FF("crack", [[14.4, 10.9, 1], [15.9, 12.3, 0], [6.6, 11.0, 2], [8.0, 4.4]]);
  FF("chalk", [[7.2, 5.4, 0], [14.6, 5.0, 1], [6.4, 9.2, 2], [16.2, 9.8, 0], [8.4, 13.4, 1], [13.8, 13.8, 2], [5.2, 12.2, 0]]);
  FF("h_page", [[16.2, 7.2, 0], [17.6, 7.6, 1], [15.4, 6.4, 2], [17.1, 12.4, 1], [18.6, 13.0, 0]]);
  F("h_books", 18.4, 7.4); F("h_books", 4.4, 11.8);
  FF("h_wax", [[6.5, 6.8], [6.5, 13.8], [16.5, 13.8]]);
  F("bones", 15.6, 14.8, 1);
  F("rootfall", 4.1, 3, 0);
  F("h_web", 3, 3, 0, 30, 22);
  P("torch", 7, 2, { lit: true });
  P("torch", 15, 2, { startHp: 0.7 });
  P("bookshelf", 17, 3, { v: 2 });
  P("bookshelf", 18, 3, { v: 0 });
  P("table", 17.25, 5.5, { v: 1 });
  P("chair", 17.4, 6.5);
  P("lectern", 4, 10);
  P("candles", 6, 6);
  P("candles", 16, 13, { v: 1 });
  P("candles", 6, 13);
  P("skeleton", 18, 14, { v: 1 });
  lights.push({ x: ritual.x, y: ritual.y, rad: 165, col: [0.6, 0.38, 1], int: 0.52, flick: 0.06, id: "circle" });

  // Treasury: looted long ago, in a hurry. Pale squares show where the coffers stood, scrapes and dropped coin run to
  // the door. The aether core, the last thing it held, is with its guardian (an NPC actor, spawned from `npcs` below).
  F("h_clean", 58.1, 3.35, 0, 22, 12);
  F("h_clean", 58.1, 5.1, 0, 22, 12);
  F("h_clean", 56.3, 7.9, 0, 24, 12);
  F("h_clean", 52.3, 3.35, 0, 20, 11);
  F("h_drag", 53.0, 5.9, 0, 44);
  F("h_drag", 55.8, 6.4, 2, 36);
  FF("coins", [[52.2, 5.4, 1], [52.8, 5.7], [53.5, 6.1, 1], [54.2, 6.6], [57.3, 4.8, 1], [57.9, 5.0], [56.6, 5.5], [56.9, 7.2, 1], [59.2, 6.4], [53.1, 4.2, 2], [58.4, 8.4, 1]]);
  F("h_shards", 58.4, 8.3, 1); F("h_shards", 52.9, 7.9, 3);
  F("h_web", 58.25, 3, 1, 28, 20);
  P("chest", 57, 4, { open: true });
  P("chest", 54, 4, { v: 2 });
  P("chest", 58.25, 7, { open: true });
  P("pot", 59, 8);
  P("pot", 52, 8, { v: 1 });
  loose.push({ id: "coin", item: "coin", x: 55 * TS + 8, y: 7 * TS + 8 });

  // Armory: it held racks of blades, rows of harness and the wardens' staves. Time took most of it: a second rack
  // stands all but empty, the pegs on the wall hold one sword, the staff rack one dead staff, a bare stand waits in
  // the corner, and what fell has rusted into a heap. One old axe head is still worth mending.
  F("h_grime", 67.3, 4.9, RUST, 32, 18);
  F("h_grime", 66.8, 8.2, RUST, 34, 20);
  F("h_grime", 63.2, 3.9, RUST, 34, 14);
  F("h_clean", 63.9, 9.4, 0, 28, 9);
  F("h_straw", 62.9, 8.3, 1, 24, 16);
  F("h_beam", 62.3, 7.8, 0, 34, 5);
  F("weapon", 65.1, 8.4, 1); F("weapon", 63.55, 9.1, 2); F("weapon", 65.6, 5.4, 0); F("weapon", 64.2, 4.8, 2);
  F("h_arrow", 65.4, 9.3, 4); F("h_arrow", 65.0, 9.7, 5); F("h_arrow", 63.6, 5.9, 0);
  F("h_chain", 66.3, 9.6, 1);
  lights.push({ x: 63 * TS, y: 9 * TS, rad: 40, col: [0.55, 0.65, 0.95], int: 0.4, flick: 0.02 });
  P("limbrack", 65.5, 3, { item: "arm", itemZ: 10 });
  P("weaponrack", 63, 3);
  P("armorstand", 63, 7);
  P("armorstand", 67.5, 6, { v: 1 });
  P("wallhooks", 67.75, 2, { v: 1 });
  P("weaponrack", 67.25, 4.25, { v: 1 });
  P("staffrack", 62.75, 5.5);
  P("armorstand", 62.5, 9.5, { v: 2 });
  P("armorpile", 66.75, 8);
  loose.push({ id: "rusted_axe", item: "head_axe_rusted", x: 64 * TS + 10, y: 6 * TS + 8 });

  // Barracks: two rows of cots with their lockers, a table where the watch sat between shifts, a brazier and the
  // stores at the east end. Roof timbers have come down across it, and the straw is out of the mattresses.
  FF("h_straw", [[57.9, 15.2, 0], [64.2, 15.1, 0], [55.1, 22.2, 0], [61.1, 22.1, 0]]);
  F("h_beam", 53.6, 16.9, 1, 60, 6);
  F("h_beam", 63.3, 19.7, 2, 42, 6);
  F("h_rubble", 55.8, 19.0, 1, 54, 34); F("h_rubble", 65.5, 19.6, 1, 28, 20);
  F("h_grime", 60.9, 19.4, GREASE, 40, 20);
  FF("h_shards", [[59.4, 19.7, 3], [61.9, 17.3, 2], [67.4, 21.3, 0]]);
  F("h_banner", 66.9, 15.2, 1);
  F("weapon", 66.2, 21.6, 0); F("weapon", 53.5, 14.9, 1);
  F("h_ash", 67.75, 18.7);
  F("h_grime", 60.2, 17.6, WORN, 88, 20);
  F("bones", 55.2, 20.8, 2);
  F("h_web", 53, 13, 0, 30, 22); F("h_web", 67.2, 13, 1, 30, 22); F("h_web", 53, 22.4, 0, 22, 16);
  FF("crack", [[58.8, 16.2], [66.4, 17.2, 1]]);
  for (const x of [54, 57, 60, 63, 68]) P("bed", x, 14, { v: x % 2 });
  // the south row lies head to the south wall (bed v bit 1), so its footlockers stand at the foot like the north row's
  for (const x of [54, 57, 60, 63]) P("bed", x, 23, { v: 2 + ((x + 1) % 2) });
  P("footlocker", 54, 15, { container: true });
  P("footlocker", 60, 15, { container: true });
  P("footlocker", 57, 21, { container: true });
  P("footlocker", 63, 21, { container: true });
  P("table", 60.5, 18, { startHp: 0.6 });
  P("chair", 58.6, 18, { startHp: 0.7 });
  P("chair_fallen", 62.15, 18.2, { id: "chair_fallen@62.5,19" });
  P("brazier", 67.25, 18, { startHp: 0.75 });
  P("barrel", 68, 23);
  P("crate", 66.9, 23, { v: 1 });
  P("torch", 57, 12, { lit: true });
  P("torch", 62, 12);

  // Gaol: a guard room, and three cells behind bars with a gutter run along their fronts. Wet, green, and the last
  // prisoners never left.
  F("h_gutter", 61.1, 28.4, 0, 6, 178);
  F("h_drain", 61.3, 39.55);
  for (const [x, y] of [[64.3, 29.4], [67.2, 29.7], [64.1, 33.5], [67.4, 32.8], [64.0, 38.2], [66.9, 37.5]] as const) F("h_straw", x, y, 1, 34, 20);
  F("h_tally", 63.4, 27.3, 1); F("h_tally", 66.6, 31.3, 0); F("h_tally", 63.5, 35.3, 2);
  F("h_chain", 66.4, 29.3, 1); F("h_chain", 63.4, 33.9, 0); F("h_chain", 66.4, 38.9, 1);
  F("h_grime", 53.4, 34.0, ALGAE, 20, 66);
  F("h_grime", 55.5, 36.4, DAMP, 56, 28);
  F("h_grime", 68.6, 38.6, ALGAE, 24, 40);
  F("h_grime", 65.2, 33.6, STAIN, 22, 12);
  F("puddle", 55, 36, 0, 34, 14);
  F("puddle", 66.8, 38.9, 1, 22, 10);
  drips.push({ x: 56 * TS, y: 36 * TS + 6 });
  FF("bones", [[65.7, 29.5, 1], [64.8, 37.6, 2], [67.8, 33.6, 0], [58.2, 38.6, 2]]);
  F("h_wax", 56.9, 31.0);
  F("h_shards", 54.8, 31.4, 3);
  F("bars_broken", 62, 33);
  P("skeleton", 65, 28, { v: 2 });
  P("skeleton", 66, 32, { container: true, item: "key" });
  P("skeleton", 64, 36, { v: 2 });
  P("mushrooms", 67, 39);
  P("table", 56, 30, { startHp: 0.45 });
  P("chair", 57.6, 30.6, { startHp: 0.4 });
  P("chains", 55, 27);
  P("chains", 59, 27);
  P("torch", 57, 27, { lit: true });
  P("barrel", 53, 39);
  P("bucket", 60.2, 38.4, { id: "bucket@60,38" });
  P("brazier", 58, 35, { startHp: 0.5 });

  // Kitchen: the great hearth in the north wall, a cutting table and crock shelves beside it, the long table in the
  // middle of the floor and stores along the south. Sacks have burst and crockery is trodden into the tiles.
  F("h_grime", 61.0, 44.0, SOOT, 46, 20);
  F("h_ash", 61.0, 44.05);
  FF("h_shards", [[57.2, 44.6, 0], [64.6, 44.7, 1], [55.4, 47.9, 0], [62.7, 49.3, 2], [58.4, 49.9, 0], [66.4, 44.3, 0]]);
  F("h_grime", 54.2, 50.2, FLOUR, 30, 14); F("h_grime", 65.6, 50.4, FLOUR, 24, 12);
  F("h_grime", 59.8, 47.6, GREASE, 72, 24);
  F("h_drain", 55.6, 45.5);
  F("h_straw", 67.1, 50.0, 1, 34, 18);
  F("h_beam", 61.8, 45.3, 3, 46, 6);
  F("h_rubble", 64.2, 46.8, 1, 46, 30);
  F("bones", 66.2, 45.4, 2);
  FF("crack", [[56.4, 49.0, 1], [66.8, 47.6]]);
  P("hearth", 60.5, 43);
  lights.push({ x: 60.5 * TS + 8, y: 43 * TS + 10, rad: 52, col: [1, 0.48, 0.22], int: 0.5, flick: 0.25 });
  P("longtable", 59.5, 47, { item: "goblet", itemZ: 9 });
  P("bench", 59.5, 45.65, { id: "bench@59.5,45" });
  P("bench", 59.5, 47.78, { id: "bench@59.5,48" });
  P("barrel", 53, 43);
  P("barrel", 54, 43, { v: 1 });
  P("crate", 67, 49);
  P("crate", 68, 50, { v: 1 });
  P("sack", 66, 50);
  P("sack", 53, 50);
  P("pot", 56, 43);
  P("table", 63, 43.5, { startHp: 0.8 });
  P("bookshelf", 65, 43, { v: 3 });
  P("bookshelf", 66, 43, { v: 3 });

  // Corridors: trodden pale down the middle, drains, damp where the water comes in, and what was dropped on the way out.
  for (const x of [22, 50]) for (let y = 8; y <= 44; y += 4) F("h_grime", x, y, WORN, 16, 62);
  for (const y of [25, 37]) for (const x of [25.5, 46]) F("h_grime", x, y, WORN, 70, 16);
  FF("h_drain", [[22.5, 18.5], [50.0, 30.5], [50.0, 45.5], [22.5, 40.5]]);
  F("puddle", 21, 20, 1, 28, 12);
  drips.push({ x: 21 * TS + 10, y: 20 * TS + 6 });
  F("puddle", 49.25, 38, 0, 26, 16);
  drips.push({ x: 49 * TS + 16, y: 38 * TS + 8 });
  F("h_grime", 21.8, 20.4, ALGAE, 30, 30); F("h_grime", 50.1, 38.4, ALGAE, 30, 30); F("h_grime", 22.4, 6.6, DUST, 26, 20);
  F("bones", 21.5, 33.4, 2); F("bones", 50.3, 20.7, 0);
  F("h_arrow", 25.6, 24.9, 0); F("h_arrow", 45.2, 37.2, 3); F("h_arrow", 50.6, 12.8, 1);
  F("h_banner", 23.6, 36.1, 1);
  F("h_books", 19.4, 25.5);
  F("h_shards", 50.4, 46.2, 0);
  for (const [x, y] of [[21, 15], [22, 33], [50, 9], [49, 27], [50, 42], [22, 44]]) P("mushrooms", x, y);
  P("torch", 26, 23, { lit: true });
  P("torch", 46, 23);
  P("torch", 25, 35, { startHp: 0.6 });

  // ---- Procedural litter: grit by the falls, webs in the corners, splits and moss. One rng, in reading order.
  const G = (x: number, y: number) => (inb(x, y) ? grid[y * MW + x] : T.WALL);
  for (let y = 1; y < MH - 1; y++)
    for (let x = 1; x < MW - 1; x++) {
      if (G(x, y) !== T.FLOOR) continue;
      const bx = x * TS, by = y * TS;
      const r = rng();
      const nearRubble = [G(x - 1, y), G(x + 1, y), G(x, y - 1), G(x, y + 1)].some((n) => n === T.RUBBLE || n === T.CRACKED);
      if (nearRubble) for (let k = 0; k < 2; k++) D("debris", bx + rng() * 10, by + rng() * 10, (rng() * 4) | 0);
      if (r < 0.018) D("crack", bx + 2 + rng() * 8, by + 2 + rng() * 6, (rng() * 4) | 0);
      else if (r < 0.065) D("debris", bx + rng() * 10, by + rng() * 10, (rng() * 4) | 0);
      if (G(x, y - 1) === T.WALL && G(x - 1, y) === T.WALL && rng() < 0.7) D("cobweb", bx, by, 0);
      if (G(x, y - 1) === T.WALL && G(x + 1, y) === T.WALL && rng() < 0.7) D("cobweb", bx, by, 1);
      const wallN = G(x - 1, y) === T.WALL || G(x + 1, y) === T.WALL || G(x, y - 1) === T.WALL;
      if (wallN && rng() < 0.07) D("moss", bx + 3 + rng() * 6, by + 3 + rng() * 6, (rng() * 3) | 0);
    }

  // Fill the entire thickness between throne hall and passage. Keep the passage floor style for each breach.
  rect(46, 10, 3, 2, T.CRACKED);
  // The grit formerly flanking the seam now lies at the two exposed edges.
  for (const d of decals) {
    if (d.kind !== "debris" || d.y < 10 * TS || d.y >= 12 * TS) continue;
    const x = Math.floor(d.x / TS);
    if (x === 46 || x === 48) d.x += (x - 47) * TS;
  }

  // The circle as a node of the rune network (content/runes.ts). No sprite, no collision.
  props.push({ id: "rune.dungeon", kind: "runesite", x: ritual.x, y: ritual.y, v: 0 });

  // ---- The choked SURFACE STAIR (added after the procedural pass, with its
  // own rng, so nothing else in the dungeon changes). Hall and flight are
  // heaped with boulders and fallen vault; rubble and spilled earth reach a
  // few tiles into the Vestibule; roots force their way through the broken
  // roof. No step shows from the Vestibule: where the hall opens into it there
  // is only the earth that poured in, and the toe of the fall lying on it
  // (`stairfall`, which says what lies behind). The earth stays when the
  // stair is dug out, trodden along the hall to the foot of the flight, so
  // the Vestibule's floor, the dirt and the first step are met in that order.
  // The flight stands between two cheek walls that end in a newel post each
  // (`stairpost`, `staircheek`: content/geography.ts STAIR_CHEEK). No night
  // air comes through: the daylight down the stair (`stairlight`) only burns
  // once it is dug out.
  {
    const gr = mulberry(seed ^ 0x6a7e);
    const C = CORRIDOR;
    for (const x of [C.x, C.x + C.w - 1]) set(x, C.y - 1, R, FS.EARTH);
    const cx = (C.x + C.w / 2) * TS, top = C.y * TS;
    D("earthspill", cx, top - 10, 0, 76, 44);
    D("earthspill", cx - 20, top - 30, 1, 34, 20);
    D("earthspill", cx + 18, top - 26, 2, 30, 18);
    for (let i = 0; i < 16; i++) D("stones", cx + (gr() - 0.5) * 120, top - 6 - gr() * 52, (gr() * 4) | 0);
    for (let i = 0; i < 10; i++) D("debris", cx + (gr() - 0.5) * 100, top - 4 - gr() * 44, (gr() * 4) | 0);
    // (roots trail up to 22 px down from where they are placed: every one starts high enough to stay on the
    // Vestibule's floor or the gate's rubble, and none runs out across the top of the south wall)
    for (const [x, y, v] of [[C.x - 1.6, C.y - 1.5, 0], [C.x - 0.4, C.y - 1.45, 1], [C.x + C.w + 0.3, C.y - 1.5, 1], [C.x + C.w - 0.8, C.y - 1.2, 0], [C.x + 1.4, C.y - 2.2, 1]] as const)
      D("rootfall", x * TS, y * TS, v);
    for (let i = 0; i < 5; i++) D("roots", cx + (gr() - 0.5) * 70, top - 18 - gr() * 20, 0);
    const piles: [number, number, number][] = [
      [C.x + 0.3, C.y, 0], [C.x + 2.6, C.y + 0.2, 1], [C.x + 1.5, C.y + 1, 2], [C.x + 0.2, C.y + 2, 1], [C.x + 3, C.y + 2.4, 0],
      [C.x + 1.6, C.y + 3.2, 2], [C.x + 0.5, C.y + 4, 0], [C.x + 2.8, C.y + 4.2, 1], [C.x - 0.5, C.y - 1.9, 1], [C.x + C.w - 0.1, C.y - 1.8, 2],
    ];
    for (const [x, y, v] of piles) P("rockpile", x, y, { v });
    for (const [id, kind, y] of [["stairfall", "stairfall", top + 2], ["stairlight", "stairlight", top + 3 * TS]] as const) {
      ids.add(id);
      props.push({ id, kind, x: cx, y, v: 0 });
    }
    // earth where the hall opens (the stair's foot used to be drawn out here; it is dirt now) and along the hall,
    // thinning toward the flight, with the last crumbs of it on the first step
    D("earthspill", cx - 4, top - 13, 3, 50, 30);
    D("earthspill", cx + 2, top + 7, 4, 58, 24);
    D("earthspill", cx - 11, top + 22, 5, 24, 12);
    D("earthspill", cx + 14, top + HALL.h * TS - 2, 6, 14, 8);
    for (const [x, y, v] of [[cx - 17, top + 9, 1], [cx + 15, top + 21, 2], [cx + 4, top + 5, 0], [cx - 12, top + HALL.h * TS - 9, 3]] as const) D("stones", x, y, v);
    // the stair's stonework: a newel post at the foot of each cheek wall (the east one broken off short), standing
    // in the hall with its feet on the flight's north edge, not down on the first step, and the cheek walls'
    // footprints up both sides of the flight from there
    const S = STAIR, K = STAIR_CHEEK, sy = S.y * TS;
    for (const [side, x0, dir, v] of [["w", S.x * TS, 1, 0], ["e", (S.x + S.w) * TS, -1, 1]] as const) {
      ids.add("stairpost." + side); ids.add("staircheek." + side);
      props.push({ id: "stairpost." + side, kind: "stairpost", x: x0 + (dir * K.post.w) / 2, y: sy + STAIR_CHEEK_TOP, v });
      props.push({ id: "staircheek." + side, kind: "staircheek", x: x0 + (dir * K.wall.w) / 2, y: (S.y + S.h) * TS, v });
    }
    // the sky down the open stair (moonlight, or the sun by day): owned by `stairlight`, so dark until that is lit
    lights.push({ x: cx, y: top + 4 * TS, rad: 120, col: [0.55, 0.68, 1], int: 0.9, flick: 0.02, id: "gateleak", owner: "stairlight", sky: true });
  }

  // ---- What lies under a fall that can be broken up (own rng, appended: nothing above moves): split flags and
  // grit, so cleared ground reads as ground the roof landed on. Hidden by the rock until then.
  // (Not under the three at the ends of the halls: they could not be cleared when this rng was first drawn from.)
  {
    const fr = mulberry(seed ^ 0x5b1e);
    const deep = (x: number, y: number) => ends.some((f) => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      if (grid[y * MW + x] !== R || deep(x, y) || (x >= PASSAGE.x && x < PASSAGE.x + PASSAGE.w && y >= PASSAGE.y)) continue;
      if (fr() < 0.55) D("crack", x * TS + 1 + fr() * 6, y * TS + 2 + fr() * 6, (fr() * 4) | 0);
      for (let i = 0, n = 1 + ((fr() * 2) | 0); i < n; i++) D("debris", x * TS + fr() * 9, y * TS + fr() * 9, (fr() * 4) | 0);
      // an apron of grit round the heap, drawn in from any wall beside it so it never runs up the masonry
      const wallAt = (i: number, j: number) => grid[(y + j) * MW + x + i] === T.WALL;
      const left = wallAt(-1, 0) ? 0 : 5, right = wallAt(1, 0) ? 0 : 5, up = wallAt(0, -1) ? 0 : 4, down = wallAt(0, 1) ? 0 : 4;
      D("h_rubble", x * TS + 8 + (right - left) / 2, y * TS + 8 + (down - up) / 2, 0, 12 + left + right, 10 + up + down);
    }
  }

  // ---- NPCs (no rng, no props: nothing above changes). The Treasury Guardian
  // slumps against the treasury's north wall between the two looted chests,
  // facing the door; its body box (content/npcs.ts) keeps rows 5-8 and the
  // doorway at 51,5 clear. A dormant worker golem (no NPCS row, so no dialogue:
  // its `npc` names its actor definition) is parked in the artificery's alcove
  // between the forge and the cradle, against the north wall, facing the room.
  // Its 8x4 box leaves row 38 (start, cradle, forge, workbench) and the exit
  // corridor at 17,40 open (tests/rollout.test.ts checks the routes).
  const npcs: NpcSpawn[] = [
    { id: "npc.guardian", npc: "guardian", x: 55.5 * TS + 8, y: 4 * TS + 10, facing: "down" },
    { id: ARTIFICERY_WORKER.id, npc: ARTIFICERY_WORKER.npc, x: ARTIFICERY_WORKER.x - HX, y: ARTIFICERY_WORKER.y - HY, facing: "down" },
  ];

  return {
    id: "dungeon", w: MW, h: MH,
    // (the surface stair's passage is dug out from above, never picked from below)
    deepFalls: [{ ...PASSAGE }],
    grid, plan, style, tvar, rooms, props, decals, lights, loose, ritual, drips, npcs,
    // The stair's upper end: walk south off the top of the flight and you come out of the stair head on the surface
    // (and back). Shut until the stair is dug out. The spot (in the Vestibule, where the hall to the stair opens)
    // is for whoever finds the way in later.
    portals: [{
      id: ENTRANCES.surface_stair.below.portal, x: STAIR.x * TS + 2, y: (STAIR.y + STAIR.h) * TS - 10, w: STAIR.w * TS - 4, h: 10, dir: "down",
      to: { area: ENTRANCES.surface_stair.above.area, portal: ENTRANCES.surface_stair.above.portal },
      arrive: { x: (STAIR.x + STAIR.w / 2) * TS, y: (STAIR.y + STAIR.h) * TS - 14 },
      flag: ENTRANCES.surface_stair.flag, label: "THE HALLS",
    }],
    spots: [{ id: "stairfoot", kind: "door", x: (PASSAGE.x + PASSAGE.w / 2) * TS, y: PASSAGE.y * TS - 4, facing: "up" }],
    start: { x: 9 * TS + 8, y: 38 * TS + 14 },
    exits: [{ x: EXIT.x, y: EXIT.y, label: "SURFACE STAIR", dir: "s" }],
  };
}
