// Westwake, the market town west of the surface (data). Pure; no DOM.
//
// What the Treasury Guardian remembers as "a village west of here, above these
// halls" has had a long time to grow. The sanctum was shut and forgotten; its
// service village was not. It took the stone of the sanctum's gate court, the
// only part of it above ground, for its own walls, a road found it, and the
// Aligarch Throne granted it a market. It is an ordinary provincial town, days
// from anywhere that matters: mostly human, built by hand and by hired labour
// golems (the plain kind that haul and lift and are stood in a yard at night;
// nothing here thinks that is not a person).
//
// The town reads in layers, oldest first:
//   - the OLD QUARTER (north-west): the original village. Thatch and daub
//     around the old well, a statue from the gate court hauled home as a keepsake.
//   - the MARKET SQUARE and the HIGH STREET: the charter years. Stone and
//     slate, the Guild's chapter house, the shops that sell what nobody needs.
//     Paved in dressed setts and lit by light runes nobody has to tend:
//     they wake at dusk and sleep at sunrise by themselves (the charter stone's alone never sleeps).
//   - LOW STREET and the lanes behind it (south): where the work is. The
//     smithy, the tavern, the stable, the stone yard and the golem stands.
//     Cobbles giving way to mud; torches, where there is any light at all.
//
// The lighting is the town's map of itself: steady blue-white rune light means
// money (the square, the High Street, the Guild, armoury, jeweller, tailor and
// the houses of the people who own them); flickering orange means everyone
// else. The line between the two runs along the square's south side.
//
// This file is the one place the builder (town.ts, raiseHouse.ts), the painter
// (art/houses) and the rooms (townInteriors.ts, homeInteriors.ts) agree on what
// stands where. A building with a door is as big inside as out, less its walls
// (docs/world/buildings.md).

export const TOWN_ID = "town";
export const TOWN_W = 120, TOWN_H = 88;
export const TOWN_NAME = "WESTWAKE";

/** Height (px) of a building's street front: the two bottom rows of its footprint. */
export const FRONT_H = 32;
/** How many tiles of a house's south wall each kind of door takes. (A hauler door is cut for something much wider than a man.) */
export const DOOR_TILES = { plain: 1, double: 2, hauler: 2 } as const;

/** The foot of a ground-floor window above the street (px): its frame is painted there, and what glows in it by night is set there. */
export const WINDOW_FOOT = 7;

/** The last three are the villages' own: fieldstone (Dale), whole logs (Bracken), tarred weatherboard (Marsh End). */
export type WallKind = "timber" | "stone" | "brick" | "plank" | "daub" | "frame" | "tower" | "bays" | "rubble" | "log" | "lapped";
/** `reed` is Marsh End's thatch (longer, greyer, heavier); `turf` is what Bracken's burners cut for theirs. */
export type RoofKind = "slate" | "tile" | "thatch" | "shingle" | "flat" | "reed" | "turf";
export type DoorKind = keyof typeof DOOR_TILES;
/** How a house is lit after dark: light runes (money), fire (everyone else), or not at all. */
export type LightTier = "rune" | "torch" | "none";

export interface Building {
  id: string;
  /** Tile rect of the footprint. With a door it is a ring of wall, a tile thick, round a room of (w - 2) x (h - 2). */
  x: number; y: number; w: number; h: number;
  wall: WallKind; roof: RoofKind;
  /** "ew": the long slope faces the street (default). "ns": a gable is turned to it. */
  ridge?: "ew" | "ns";
  /**
   * Palette variant: plaster, paint on doors and shutters, the roof's weathering. (This, `dormers`, `low` and `stilts` are for
   * whoever paints the houses for good: the flat stand-ins, art/houses/shell.ts, show none of them.)
   */
  tint: number;
  /** Door column (tiles from x). A hauler door spans this column and the next. */
  door?: { col: number; kind?: DoorKind };
  /** Other doors, a tile each, in the north, east or west wall: how many tiles along it from its north or west end. */
  more?: readonly { side: "n" | "e" | "w"; at: number }[];
  /** Ground-floor window columns, and which of them show a light at night. */
  win?: number[];
  lit?: number[];
  /** Its windows are barred: they hold for as long as its wall does. */
  barred?: boolean;
  /** A stretch of its front that is glass from sill to eave: its first column, and how many it takes. */
  glass?: { col: number; w: number };
  light: LightTier;
  /** Dormer columns on the long slope (the big civic roofs). */
  dormers?: number[];
  /** Chimney column (smokes). */
  chimney?: number;
  /** One storey: the eave comes down to the heads of the windows, and there is no upper row. */
  low?: boolean;
  /** Stands on short piles over wet ground, with boards up to the door. */
  stilts?: boolean;
  /** Prop kind of the hanging sign beside the door. */
  sign?: string;
  /** The id of its room where that is a shop's or a workshop's; a home's is its own (content/homes.ts). */
  interior?: string;
  /** Name shown on arriving inside. */
  name?: string;
}

const B = (id: string, x: number, y: number, w: number, h: number, wall: WallKind, roof: RoofKind, tint: number, light: LightTier, o: Partial<Building> = {}): Building =>
  ({ id, x, y, w, h, wall, roof, tint, light, ...o });

/** Streets, as the builder lays them (tile rows / columns, inclusive). */
export const STREETS = {
  /** East gate -> market square -> west bar. */
  high: { y0: 41, y1: 43 },
  square: { x0: 42, y0: 38, x1: 62, y1: 48 },
  oldLane: { y0: 15, y1: 16 },
  low: { y0: 62, y1: 64 },
  back: { y0: 78, y1: 80 },
  /**
   * The town wall: a closed ring of the old gate court's stone, two tiles thick
   * (the north and south runs carry a third row, the south face of the wall).
   * `x0..x1` is the east run and `westX0..westX1` the west; the High Street
   * passes through both on rows `gateY0..gateY1`, between a pair of towers
   * each (the east gate and the West Bar). Inside the ring is the town; outside
   * it the ground simply runs to the edge of the map and stops.
   */
  wall: { x0: 112, x1: 113, westX0: 4, westX1: 5, northY0: 2, northY1: 4, southY0: 83, southY1: 85, gateY0: 41, gateY1: 43 },
} as const;

// A building is as big as it is, inside and out: `w` x `h` tiles with the walls, so its room is (w - 2) x (h - 2)
// (docs/world/buildings.md). A chimney is over the fire it belongs to: in a home, three columns in from one end
// (homeInteriors.ts puts the hearth at the end the chimney is).
export const BUILDINGS: Building[] = [
  // ---- the old quarter and the north row (fronts on Old Lane)
  B("cot_well_w", 8, 7, 9, 8, "daub", "thatch", 0, "torch", { door: { col: 4 }, win: [2, 7], lit: [7], chimney: 6 }),
  B("cot_well_e", 19, 7, 9, 8, "daub", "thatch", 1, "none", { door: { col: 4 }, win: [1, 6], chimney: 2 }),
  B("cot_old", 37, 7, 9, 8, "timber", "thatch", 2, "torch", { door: { col: 4 }, win: [1, 6], lit: [1] }),
  B("bakery", 48, 6, 12, 9, "timber", "tile", 3, "torch", { door: { col: 6 }, win: [2, 10], lit: [2, 10], chimney: 9, sign: "sign_bakery" }),
  B("house_n", 62, 6, 12, 9, "timber", "tile", 0, "torch", { door: { col: 4 }, win: [2, 9], lit: [9], chimney: 2 }),
  B("townhouse_w", 77, 6, 14, 9, "stone", "slate", 1, "rune", { ridge: "ns", door: { col: 8 }, win: [2, 11], lit: [2, 11] }),
  B("reeve", 94, 5, 16, 10, "stone", "slate", 2, "rune", { door: { col: 7, kind: "double" }, win: [2, 5, 10, 13], lit: [5, 10], sign: "sign_reeve", interior: "town_reeve", name: "THE REEVE'S HALL" }),
  // ---- the lane behind the square, and the gardens at the rich end
  B("house_w1", 9, 18, 12, 9, "timber", "shingle", 1, "torch", { door: { col: 4 }, win: [2, 9], lit: [2], chimney: 2 }),
  B("house_w2", 30, 18, 12, 9, "timber", "tile", 4, "none", { door: { col: 4 }, win: [2, 9] }),
  B("townhouse_h", 77, 18, 14, 9, "timber", "slate", 0, "rune", { door: { col: 5 }, win: [2, 11], lit: [2, 11] }),
  B("townhouse_e", 95, 18, 14, 9, "timber", "slate", 4, "rune", { door: { col: 4 }, win: [2, 11], lit: [11], chimney: 2 }),
  // ---- the bright side: north of the square and the High Street
  B("tailor", 30, 29, 12, 9, "timber", "slate", 5, "rune", { ridge: "ns", door: { col: 6 }, win: [2, 9], lit: [2, 9], sign: "sign_tailor", interior: "town_tailor", name: "THE SILVER NEEDLE" }),
  B("guild", 43, 25, 18, 13, "stone", "slate", 0, "rune", { door: { col: 8, kind: "double" }, win: [2, 5, 12, 15], lit: [2, 5, 12, 15], chimney: 13, sign: "sign_guild", interior: "town_guild", name: "ADVENTURERS' GUILD" }),
  B("jeweler", 62, 29, 12, 9, "stone", "slate", 3, "rune", { ridge: "ns", door: { col: 2 }, sign: "sign_jeweler", interior: "town_jeweler", name: "THE BRIGHT FACET" }),
  B("apothecary", 13, 32, 11, 9, "timber", "tile", 2, "torch", { ridge: "ns", door: { col: 5 }, win: [2, 8], lit: [2, 8], sign: "sign_apothecary", interior: "town_apothecary", name: "THE APOTHECARY" }),
  B("armory", 77, 31, 13, 10, "stone", "slate", 4, "rune", { door: { col: 6 }, win: [2, 10], lit: [2, 10], sign: "sign_armory", interior: "town_armory", name: "THE GILDED BUCKLER" }),
  B("watch", 92, 31, 17, 10, "stone", "slate", 1, "rune", { door: { col: 12 }, win: [2, 6, 15], lit: [15], barred: true, sign: "sign_watch" }),
  // ---- the low side: fronts on Low Street
  B("stable", 7, 52, 14, 10, "plank", "shingle", 0, "none", { door: { col: 6, kind: "hauler" }, more: [{ side: "n", at: 12 }, { side: "w", at: 3 }, { side: "e", at: 3 }], win: [2, 11], sign: "sign_stable", interior: "town_stable", name: "THE STABLE" }),
  B("house_l1", 24, 53, 11, 9, "timber", "shingle", 3, "torch", { door: { col: 6 }, win: [2, 9], lit: [9], chimney: 8 }),
  B("tavern", 36, 50, 18, 12, "timber", "tile", 1, "torch", { door: { col: 8, kind: "double" }, win: [2, 5, 12, 15], lit: [2, 5, 12, 15], chimney: 12, sign: "sign_tavern", interior: "town_tavern", name: "THE SUNKEN CROWN" }),
  B("smithy", 58, 52, 14, 10, "brick", "shingle", 0, "torch", { door: { col: 6 }, win: [2, 10], lit: [2, 10], chimney: 3, sign: "sign_smithy", interior: "town_smithy", name: "THE BLACK ANVIL" }),
  B("house_l3", 76, 53, 11, 9, "timber", "tile", 4, "torch", { door: { col: 6 }, win: [2, 9], lit: [2] }),
  B("house_l2", 88, 54, 9, 8, "daub", "thatch", 2, "none", { door: { col: 4 }, win: [6] }),
  B("cooper", 98, 53, 11, 9, "plank", "shingle", 1, "torch", { door: { col: 5, kind: "double" }, win: [2, 9], lit: [2], sign: "sign_cooper" }),
  // ---- the back lane: cottages, a house going up, the warehouse, the golem stands
  B("cot_s1", 7, 70, 9, 8, "daub", "thatch", 1, "torch", { door: { col: 4 }, win: [2, 7], lit: [7] }),
  B("cot_s2", 20, 70, 9, 8, "daub", "thatch", 0, "none", { door: { col: 4 }, win: [2], chimney: 6 }),
  B("cot_s3", 31, 70, 9, 8, "daub", "shingle", 2, "torch", { door: { col: 4 }, win: [2, 7], lit: [2] }),
  B("cot_s4", 41, 70, 9, 8, "timber", "thatch", 3, "none", { door: { col: 4 }, win: [6] }),
  B("house_l4", 52, 69, 12, 9, "timber", "shingle", 0, "none", { ridge: "ns", door: { col: 7 }, win: [2, 10], chimney: 9 }),
  B("site", 66, 70, 8, 8, "frame", "flat", 0, "none"),
  B("warehouse", 78, 68, 14, 10, "plank", "shingle", 2, "none", { door: { col: 6, kind: "hauler" }, win: [2, 11], sign: "sign_warehouse", interior: "town_warehouse", name: "THE MARKET STORE" }),
  B("stands", 96, 67, 10, 5, "bays", "shingle", 0, "none"),
  // ---- the east gate's two towers (the wall between and beyond them is tiles)
  B("gate_n", 111, 36, 4, 5, "tower", "flat", 0, "rune"),
  B("gate_s", 111, 44, 4, 5, "tower", "flat", 1, "rune"),
  // ---- and the West Bar's: the same gate at the other end of the High Street
  B("bar_n", 3, 36, 4, 5, "tower", "flat", 1, "rune"),
  B("bar_s", 3, 44, 4, 5, "tower", "flat", 0, "rune"),
];

export const building = (id: string): Building => {
  const b = BUILDINGS.find((x) => x.id === id);
  if (!b) throw new Error(`no building "${id}"`);
  return b;
};

/** Roof geometry shared by the painter and the builder (px, measured from the top of the footprint). */
export const roofH = (b: Building) => b.h * 16 - FRONT_H;
export const ridgeY = (b: Building) => Math.max(5, Math.round(roofH(b) * 0.28));
/** Top-centre of a building's chimney stack (px, absolute), if it has one: over its hearth, a little way down the roof. */
export const chimneyPx = (b: Building): { x: number; y: number } | null =>
  b.chimney === undefined ? null : { x: (b.x + b.chimney) * 16 + 8, y: b.y * 16 - 12 + Math.round((b.h - 1) * 16 * 0.22) };

/** The six establishments that can be entered, in the order the brief lists them. */
export const ESTABLISHMENTS = ["smithy", "armory", "jeweler", "tailor", "tavern", "guild"] as const;
export type Establishment = (typeof ESTABLISHMENTS)[number];
export const interiorId = (e: Establishment) => `town_${e}`;

/**
 * Which of them count as high-end. These are lit by light runes inside and
 * out; the other two burn fire like the rest of the town.
 */
export const HIGH_END: Record<Establishment, boolean> = { smithy: false, armory: true, jeweler: true, tailor: true, tavern: false, guild: true };

/** Hanging signs: what the golem reads when it looks up at one (prop kind -> text). The art variant is the index. */
export const SIGNS: [kind: string, text: string][] = [
  ["sign_smithy", "A BLACK ANVIL ON A HANGING BOARD. THE BLACK ANVIL: HARROW AND SONS, SMITHS."],
  ["sign_armory", "A GILT SHIELD, FRESHLY PAINTED. THE GILDED BUCKLER: ARMS AND HARNESS, FITTED TO ORDER."],
  ["sign_jeweler", "A CUT GEM IN A BRASS RING. THE BRIGHT FACET: STONES SET, WEIGHED AND VALUED."],
  ["sign_tailor", "A NEEDLE AND A LOOP OF SILVER THREAD. THE SILVER NEEDLE: CLOTHIERS."],
  ["sign_tavern", "A CROWN, HALF UNDER A WAVY LINE. THE SUNKEN CROWN. ALE, STEW, BEDS."],
  ["sign_guild", "A SWORD LAID OVER A COMPASS ROSE. ADVENTURERS' GUILD, WESTWAKE CHAPTER. CHARTERED BY THE ALIGARCH THRONE."],
  ["sign_bakery", "A ROUND LOAF. THE OVEN BEHIND THIS WALL IS STILL WARM."],
  ["sign_apothecary", "A MORTAR AND PESTLE. DRIED HERBS HANG IN THE WINDOW."],
  ["sign_reeve", "THE REEVE'S HALL. TOLLS, TITHES AND GRIEVANCES, IN THAT ORDER."],
  ["sign_watch", "THE GATE WATCH. A SLATE BY THE DOOR LISTS WHO CAME IN TODAY, AND WHAT THEY HAULED."],
  ["sign_stable", "A HORSESHOE. STABLING BY THE NIGHT. THE BIG DOOR IS CUT FOR MORE THAN HORSES."],
  ["sign_cooper", "A BARREL HOOP AND A WHEEL. COOPER AND WHEELWRIGHT."],
  ["sign_warehouse", "MARKET STORE. THE DOORS ARE TWICE A MAN'S WIDTH, AND THE SILL IS WORN DOWN IN TWO FLAT TRACKS."],
];

// ---------------------------------------------------------------- the townsfolk's places
/**
 * Where the people of Westwake go (content/folk.ts reads them by kind and id prefix). Appended to the builder's spots
 * after the ground cover is scattered, so no prop or pixel moved for them; the layout audit checks each is free and
 * can be walked to. Chore and work ids carry their motion (`chore.chop.*` splits wood, `work.haul.*` carries).
 */
type FolkSpot = { id: string; kind: "gather" | "bench" | "wander" | "chore" | "patrol" | "work" | "haul" | "post"; x: number; y: number; facing: "down" | "up" | "left" | "right" };
type Way = FolkSpot["facing"];
/** A place in the street: in tiles, with fractions. */
const at_ = (id: string, kind: FolkSpot["kind"], x: number, y: number, facing: Way = "down"): FolkSpot => ({ id, kind, x: Math.round(x * 16), y: Math.round(y * 16), facing });
/** A place beside something the builder has stood in the street (town.ts: Pt, the same two numbers), so many px from its foot. */
const by_ = (id: string, kind: FolkSpot["kind"], tx: number, ty: number, dx: number, dy: number, facing: Way = "down"): FolkSpot =>
  ({ id, kind, x: Math.round(tx * 16 + 8 + dx), y: Math.round(ty * 16 + 16 + dy), facing });
/** A place before a building: tiles from the left end of its front, and px out from the foot of the wall. */
const front_ = (id: string, kind: FolkSpot["kind"], b: string, x: number, dy: number, facing: Way = "down"): FolkSpot =>
  ({ id, kind, x: Math.round((building(b).x + x) * 16), y: (building(b).y + building(b).h) * 16 + dy, facing });

export const TOWN_FOLK_SPOTS: FolkSpot[] = [
  // the tavern door at dusk: a loose knot of people on Low Street, never in the doorway itself
  front_("gather.1", "gather", "tavern", 4.6, 20, "right"), front_("gather.2", "gather", "tavern", 5.8, 32, "up"), front_("gather.3", "gather", "tavern", 7.2, 36, "up"),
  front_("gather.4", "gather", "tavern", 10.9, 30, "left"), front_("gather.5", "gather", "tavern", 12, 18, "left"), front_("gather.6", "gather", "tavern", 3.6, 12, "right"),
  // benches (sitting on them: the spot is the seat, the sitter faces the street)
  by_("bench.well", "bench", 31.4, 12.5, 0, 8), by_("bench.garden", "bench", 67.6, 22.6, 0, 8), front_("bench.tavern", "bench", "tavern", 13.9, 13),
  // a stroll: corners of the square, the lanes, the gardens
  at_("wander.sq.1", "wander", 44, 40.6), at_("wander.sq.2", "wander", 60.6, 40.6), at_("wander.sq.3", "wander", 60.2, 47.8, "up"), at_("wander.sq.4", "wander", 48.4, 48.4, "up"),
  at_("wander.high.1", "wander", 70, 42.4), at_("wander.high.2", "wander", 86, 42.2), at_("wander.high.3", "wander", 34, 42.2), at_("wander.high.4", "wander", 16, 42.4),
  at_("wander.old.1", "wander", 20.4, 16.4), at_("wander.old.2", "wander", 44, 16.4), at_("wander.old.3", "wander", 68, 16.2),
  at_("wander.low.1", "wander", 30, 63.6), at_("wander.low.2", "wander", 57, 63.8), at_("wander.low.3", "wander", 84, 63.6),
  at_("wander.back.1", "wander", 24, 79.4), at_("wander.back.2", "wander", 50.6, 79.8), at_("wander.ne.1", "wander", 84, 16.8), at_("wander.ne.2", "wander", 92.6, 28.2),
  // household chores, each beside the thing it needs
  by_("chore.chop.1", "chore", 17.5, 13.8, 0, 15), by_("chore.chop.2", "chore", 79.6, 50.4, 24, -6, "left"), by_("chore.chop.3", "chore", 26.6, 67.6, 24, -6, "left"), by_("chore.chop.4", "chore", 73, 53.4, 0, 14),
  by_("chore.hang.1", "chore", 23.4, 20.4, 0, 0), by_("chore.hang.2", "chore", 91.4, 48.6, 0, 0), by_("chore.hang.3", "chore", 25.4, 49.8, 0, 0), by_("chore.hang.4", "chore", 13.2, 67.6, 0, 0),
  by_("chore.feed.1", "chore", 46.5, 13.6, 0, 18, "up"), by_("chore.feed.2", "chore", 103.4, 48, 0, 18, "up"), by_("chore.feed.3", "chore", 47.4, 67.4, 22, -4, "left"),
  by_("chore.draw.1", "chore", 31.5, 10.5, -16, 16, "right"), front_("chore.sweep.1", "chore", "bakery", 4, 20), front_("chore.sweep.2", "chore", "cooper", 2.2, 24), front_("chore.sweep.3", "chore", "cot_s3", 3, 18),
  at_("chore.hoe.1", "chore", 26, 47.6), at_("chore.hoe.2", "chore", 85.8, 47.6), at_("chore.hoe.3", "chore", 9.2, 68.4), at_("chore.hoe.4", "chore", 37.2, 68.4),
  // the stone yard and the building site: carrying and digging
  at_("work.haul.1", "work", 95.2, 71, "up"), at_("work.haul.2", "work", 95, 75), at_("work.haul.3", "work", 105.4, 75, "up"), at_("work.haul.4", "work", 76.4, 71, "up"),
  at_("work.dig.1", "work", 65, 77.4), at_("work.dig.2", "work", 109.6, 69, "left"),
  // the smithy's yard: the apprentices' anvil work
  by_("work.hammer.1", "work", 73.6, 57.2, 0, 11, "up"), front_("work.hammer.3", "work", "cooper", 8.2, 26, "up"),
  // the labour golems' rounds (content/haulers.ts): each beside the pile, cart or door it is for, and facing it
  by_("haul.quarry", "haul", 94, 66.4, 15, 12, "up"), by_("haul.stack", "haul", 92.8, 71, 0, 10, "up"), by_("haul.timber", "haul", 99, 76.4, 0, 10, "up"), by_("haul.crates", "haul", 107.6, 73.4, -15, 0, "right"),
  front_("haul.site.stone", "haul", "site", 10.6, -59, "left"), front_("haul.site.timber", "haul", "site", 10, -7, "left"),
  front_("haul.store", "haul", "warehouse", 7, 11, "up"), front_("haul.grain", "haul", "warehouse", 10.5, 53),
  front_("haul.cooper.in", "haul", "cooper", 7.6, 11, "up"), front_("haul.cooper.out", "haul", "cooper", 3.1, 18, "up"), by_("haul.smithy", "haul", 73, 53.4, 0, 11, "up"),
  front_("haul.tavern", "haul", "tavern", 1.6, 18, "up"), by_("haul.square", "haul", 47.2, 46.6, 0, 10, "up"), by_("haul.square.cart", "haul", 44.8, 47.9, 27, 0, "left"),
  by_("haul.tally", "haul", 95.6, 72, 0, 11, "up"),
  // the guard golems' posts, outside each gate (content/folk.ts: CENSUS)
  at_("watch.golem.e", "post", 116.6, 43.6, "right"), at_("watch.w.golem", "post", 1.8, 43.6, "left"),
  // the watch's rounds
  at_("patrol.watchhouse", "patrol", 106, 42.6), at_("patrol.gate", "patrol", 109.4, 42.4, "right"), at_("patrol.high.e", "patrol", 90, 42.6),
  at_("patrol.square.ne", "patrol", 59, 40.4), at_("patrol.square.nw", "patrol", 46.4, 40.4), at_("patrol.high.w", "patrol", 28, 42.6), at_("patrol.bar", "patrol", 9.4, 42.4, "left"),
  at_("patrol.yard.n", "patrol", 75.4, 50.8), at_("patrol.low.e", "patrol", 97, 63.6), at_("patrol.low.mid", "patrol", 66, 63.8), at_("patrol.tavern", "patrol", 48.6, 64.4),
  at_("patrol.low.w", "patrol", 27, 63.8), at_("patrol.lane.w", "patrol", 22, 52), at_("patrol.lane.n", "patrol", 29, 30.4), at_("patrol.old.w", "patrol", 14, 16.4), at_("patrol.old.e", "patrol", 71, 16.6),
];
