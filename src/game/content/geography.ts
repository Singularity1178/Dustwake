// How the areas sit on top of each other (data). The surface is laid over the
// buried dungeon with a fixed tile offset: dungeon tile (x, y) lies under
// surface tile (x + dx, y + dy). Both builders read this one constant, so the
// surface's buried entrance and the dungeon's choked SURFACE GATE corridor
// always agree. Pure; no DOM.
import type { StripSiteId } from "./places";

/** Dungeon tile -> surface tile offset. */
export const DUNGEON_TO_SURFACE = { dx: 12, dy: 6 } as const;

export const dungeonToSurface = (x: number, y: number) => ({ x: x + DUNGEON_TO_SURFACE.dx, y: y + DUNGEON_TO_SURFACE.dy });
export const surfaceToDungeon = (x: number, y: number) => ({ x: x - DUNGEON_TO_SURFACE.dx, y: y - DUNGEON_TO_SURFACE.dy });

/**
 * The way up to the surface, in dungeon tiles: the south corridor out of the
 * Vestibule (choked with rock until it is dug out from above) and the exit tile
 * marked on the schematic. It was first called the surface gate, and the names
 * keep that; it is a stair (GATE_STAIR below).
 */
export const GATE_CORRIDOR = { x: 34, y: 50, w: 4, h: 5 } as const;
export const GATE_EXIT = { x: 36, y: 55 } as const;

/**
 * The whole way up, in dungeon tiles: the corridor plus the exit row. This is
 * what the fall filled (earth and fallen vault, to the roof) and what digging
 * the stair out from above clears.
 */
export const GATE_PASSAGE = { x: GATE_CORRIDOR.x, y: GATE_CORRIDOR.y, w: GATE_CORRIDOR.w, h: GATE_CORRIDOR.h + 1 } as const;
/** Its north end: a short flagged hall from the Vestibule to the foot of the stair, earth still trodden along it. */
export const GATE_HALL = { x: GATE_PASSAGE.x, y: GATE_PASSAGE.y, w: GATE_PASSAGE.w, h: 2 } as const;
/**
 * The stair itself: the rest of the passage. The halls are the first cellar
 * floor; this flight climbs south to the surface, from the hall's end to the
 * exit row, between two cheek walls that end in a newel post each.
 */
export const GATE_STAIR = { x: GATE_PASSAGE.x, y: GATE_HALL.y + GATE_HALL.h, w: GATE_PASSAGE.w, h: GATE_PASSAGE.h - GATE_HALL.h } as const;
/**
 * Is dungeon tile (x, y) part of the fall that buries the stair: the passage, and the two tiles it spilled onto
 * at its mouth? Rubble there is drawn as rock bedded in earth (art/fall.ts), not as the halls' other rubble.
 */
export function inGateFall(x: number, y: number) {
  const P = GATE_PASSAGE;
  if (x >= P.x && x < P.x + P.w && y >= P.y && y < P.y + P.h) return true;
  return y === P.y - 1 && (x === P.x || x === P.x + P.w - 1);
}

/**
 * The stair's stonework that stands in the way (px from the passage's west or
 * east wall, and from the flight's north edge): a newel post at the foot of
 * each cheek wall, then the cheek itself up the side of the flight. The
 * builder places them and art/stairs.ts draws the flight to the same numbers.
 *
 * A post's footprint is `w` wide and `d - 1` deep. Its feet stand `d - lift` px
 * south of the flight's north edge: `lift` raises it off the flight (it first
 * stood `d` px down, so the base of the sprite clipped into the lowest step).
 * `lift: d` puts the feet exactly on that edge, in the hall, and the cheek
 * wall's footprint then begins there too, so post and wall meet with no gap.
 */
export const STAIR_CHEEK = { post: { w: 12, d: 7, lift: 7 }, wall: { w: 8 } } as const;
/** Where the cheek wall's footprint begins, in px south of the flight's north edge (where the post's feet stand). */
export const STAIR_CHEEK_TOP = STAIR_CHEEK.post.d - STAIR_CHEEK.post.lift;

/**
 * Entrances: a way between two areas that has to be opened first (dug out). One
 * world flag says it is open; both portals read it, and opening clears the
 * lower end (sim/digging.ts: openEntrance). `above` is the dig site's prop,
 * `below` what the fall filled.
 */
export interface EntranceDef {
  flag: string;
  above: { area: string; portal: string };
  below: { area: string; portal: string; /** Tiles (rect) that become open floor. */ clear: { x: number; y: number; w: number; h: number }; /** Prop kinds standing in that rect that go with the fall. */ removes: readonly string[]; /** A prop lit once the way is open (daylight down the stair). */ lights?: string };
}
export const ENTRANCES: Record<string, EntranceDef> = {
  surface_stair: {
    flag: "entrance.surface_stair.open",
    above: { area: "surface", portal: "stair_down" },
    below: { area: "dungeon", portal: "stair_up", clear: GATE_PASSAGE, removes: ["rockpile", "stairfall"], lights: "stairlight" },
  },
};

/** The same entrance in surface tiles (where the arch lies buried). */
export const SURFACE_GATE = dungeonToSurface(GATE_EXIT.x, GATE_EXIT.y);
/** Surface footprint of the buried corridor (tiles), including its walls (x-1 .. x+w). */
export const SURFACE_GATE_CORRIDOR = { ...dungeonToSurface(GATE_CORRIDOR.x, GATE_CORRIDOR.y), w: GATE_CORRIDOR.w, h: GATE_CORRIDOR.h };
/**
 * The entrance zone on the surface: the corridor plus its two buried side walls
 * and the arch at its mouth. Everything in it must stay walkable (tested).
 */
export const SURFACE_GATE_ZONE = {
  x0: SURFACE_GATE_CORRIDOR.x - 1, x1: SURFACE_GATE_CORRIDOR.x + SURFACE_GATE_CORRIDOR.w,
  y0: SURFACE_GATE_CORRIDOR.y - 1, y1: SURFACE_GATE.y + 1,
} as const;

/** What the order screens call an area (bitmap font text). Areas without a row read as their id, uppercased. */
export const AREA_NAMES: Record<string, string> = {
  dungeon: "DUNGEON", surface: "SURFACE",
  // The rooms behind Westwake's doors (content/town.ts). Westwake itself is a zone of the surface (world/zones.ts) and is named there.
  town_smithy: "BLACK ANVIL", town_armory: "GILDED BUCKLER", town_jeweler: "BRIGHT FACET",
  town_tailor: "SILVER NEEDLE", town_tavern: "SUNKEN CROWN", town_guild: "GUILD HALL",
};

/**
 * The way west. These rows (tiles) are the High Street's: the Throne's roads run
 * on them, the East Gate lets out onto them, and the wild opens west on them.
 * (The old road no longer follows them past the Throne Road: HUNTERS_TRAIL.)
 */
export const WEST_ROAD = { surface: { y0: 33, y1: 35 }, portal: "west_road" } as const;

/**
 * The old road as it is walked: a desire path the hunters have worn from the Throne Road, opposite the East Gate, to
 * their camp in the north-west wood. Waypoints in each site's own tiles, in order from the road to the camp
 * (huntersTrail.ts bends a smooth line through them, so the first and last are its two ends). It weaves between what
 * grows there; whatever small thing still stands in the line is trodden out.
 */
export const HUNTERS_TRAIL: readonly { site: StripSiteId; x: number; y: number }[] = [
  { site: "throneroad", x: 5.8, y: 34.2 },
  { site: "oldroad", x: 2.5, y: 33.4 }, { site: "oldroad", x: 7, y: 30.6 }, { site: "oldroad", x: 12, y: 29.4 },
  { site: "oldroad", x: 18, y: 26.2 }, { site: "oldroad", x: 24, y: 25.6 }, { site: "oldroad", x: 31, y: 22.1 },
  { site: "oldroad", x: 38, y: 20.6 }, { site: "oldroad", x: 44, y: 18 },
  { site: "ruins", x: 2, y: 17.9 }, { site: "ruins", x: 8, y: 15.6 }, { site: "ruins", x: 13, y: 15.2 },
  { site: "ruins", x: 17, y: 13.5 }, { site: "ruins", x: 19.6, y: 13.4 }, { site: "ruins", x: 21.4, y: 12.7 },
];
/** The ground trodden bare round the camp's fire, where the path ends (ruins' own tiles). */
export const CAMP_WEAR: readonly { site: StripSiteId; x: number; y: number }[] = [
  { site: "ruins", x: 21.4, y: 12.7 }, { site: "ruins", x: 22.2, y: 11.8 }, { site: "ruins", x: 23.8, y: 11.7 },
];

/**
 * The Throne's roads, which are not the old road. Westwake is a rich market town of an empire that makes golems, and
 * the empire's carriers reach it by metalled road (cobbles with earth shoulders, kept up by the same labour golems
 * that haul on it). They meet the town at its two gates and keep their distance from the ruins, whose rune nobody
 * has found in all the years the carts have rolled:
 *
 *   - WEST: out of the West Bar, straight away west (a site of its own: `westroad`, `WEST_PAD` tiles wide);
 *   - EAST: out of the East Gate a short spur runs to the Throne Road, which crosses it north and south (the site
 *     `throneroad`, `CROSS_W` tiles wide, `CROSS_LANE` its paved columns). The hunters' old path is not part of
 *     this: it leaves the Throne Road's east verge and goes north-east to their camp (HUNTERS_TRAIL).
 *
 * The Throne's roads leave at the High Street's rows (WEST_ROAD.surface), so that all of them meet end to end.
 */
export const WEST_PAD = 24;
export const CROSS_W = 8;
export const CROSS_LANE = { x0: 2, x1: 5 } as const;

/**
 * The scale between places (not inside a town): 108 tiles to the km (a tile is about 9.3 m on the overworld, against
 * about 1.35 m inside a building, so the overworld is compressed about 6.9 times). A 10 km ring round Westwake is
 * 1,080 tiles; a day's walk between post houses (21 to 22 km) is about 2,300 tiles; at 3.5 tiles a second the golem
 * covers a kilometre in about half a minute.
 */
export const TILES_PER_KM = 108;
/** Westwake's middle, in the strip's own tiles (the town site's (24, 3) plus half its 96 x 68). */
export const WESTWAKE_MID = { x: 72, y: 37 } as const;

/**
 * Villages the atlas puts round Westwake (docs/world/aligarch-region.md), each marked by a PLACEHOLDER: a stone in a
 * bare clearing at the end of a track (wildland.ts: `carveFar`), nothing else. `km` is the atlas's own offset from
 * Westwake (east, south; Atlas sheet III). Where they lie is that, at `TILES_PER_KM`, from Westwake's middle: these
 * are not nudged. To move one, change its `km`. Population and trade are the atlas's. None of this is in the game yet.
 */
export interface StubVillage {
  id: string; name: string; pop: number; trade: string; km: { dx: number; dy: number };
  /** Strip-local tile: may be negative (outside the strip). */
  sx: number; sy: number;
}
const village = (id: string, name: string, pop: number, trade: string, dx: number, dy: number): StubVillage =>
  ({ id, name, pop, trade, km: { dx, dy }, sx: Math.round(WESTWAKE_MID.x + dx * TILES_PER_KM), sy: Math.round(WESTWAKE_MID.y + dy * TILES_PER_KM) });
export const STUB_VILLAGES: readonly StubVillage[] = [
  village("dale", "DALE", 120, "WOOL AND MUTTON", -3.6, -9.0),
  village("hale", "HALE", 140, "OATS AND FLAX", 3.4, -10.4),
  village("greaves", "GREAVES", 110, "SHEEP FOLDS", -16.5, -9.5),
  village("wick", "WICK", 210, "GREENS AND GEESE", -3.4, 5.6),
  village("marshend", "MARSH END", 90, "REEDS, EELS AND THATCH", -1.2, 10.4),
  village("farrow", "FARROW", 150, "PIGS AND BEANS", 5.6, 8.2),
  village("thatchers", "THATCHER'S CROSS", 150, "WHEAT", -17.5, 9.0),
];
