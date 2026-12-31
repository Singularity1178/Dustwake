// Tile vocabulary. Pure data + predicates; no DOM.

export const TS = 16;

export const T = {
  WALL: 0, FLOOR: 1, RUBBLE: 2, CRACKED: 3, LOCKED: 4, PILLAR: 5, BARS: 6,
  /** Surface: impassable undergrowth at the edge of the world. */
  THICKET: 7,
  // 8 was PIT (surface sinkholes into the dungeon); retired, the dungeon is hidden now.
  /**
   * Town: the street-level storey of a building front. Solid like a wall, but it
   * does not block light, so a lamp in the street lights the whole of a
   * two-storey front (the wall mass behind it still stops the light).
   */
  FRONT: 9,
  WATER: 10,
  // ---- a house (docs/world/buildings.md): the ring of wall round its floor is made of WALL and these
  /** A door, shut: anyone walks through it (sim/doors.ts opens it for them), and it stops sight and light. */
  DOOR: 11,
  /** The same door, standing open: clear. Never saved: an open door is a shut one in a save. */
  DOORWAY: 12,
  /** A window: solid, and clear. Whoever is close to it sees through it, from either side. */
  WINDOW: 13,
  /** A stretch of glass wall: solid, and clear from much further off. */
  GLASS: 14,
  /**
   * A door in a wall that runs north and south, shut and open: what DOOR and DOORWAY are in one that runs across. It is a
   * tile of its own because it is seen edge on: the wall stops either side of it, and the leaf stands in the gap.
   */
  SIDE_DOOR: 15,
  SIDE_DOORWAY: 16,
} as const;

/** Floor styles (background art). */
export const FS = {
  FLAG: 0, MARBLE: 1, BRICK: 2, WOOD: 3, COBBLE: 4,
  /** Surface ground styles (7 was RUIN, old masonry; retired). */
  GRASS: 5, DIRT: 6,
  /** Soft cushion moss (damp ground, buried stone). */
  MOSS: 8,
  /** Fallen leaves under the trees. */
  LEAF: 9,
  /** Wet mud in damp hollows. */
  MUD: 10,
  /** Bare, packed earth (heaped soil over the buried halls; spilled earth below ground). */
  EARTH: 11,
  // ---- the market town (pixels in art/tilesTown.ts)
  /** Dressed stone setts: the lit, well-kept streets and the market square's border. */
  SETT: 12,
  /** Basket-weave brick paving: the market square. */
  WEAVE: 13,
  /** Broad, waxed floorboards (the tavern, the tailor). */
  BOARD: 14,
  /** Pale glazed tiles with dark insets (the high-end shops). */
  TILE: 15,
  /** A flight of stone steps climbing to the south (the stair from the halls up to the surface). */
  STAIR: 16,
  /**
   * A metalled country road: small, old, dust-grey cobbles with earth in the joints, the Throne's roads outside the
   * town. A ground style on purpose (it bakes with soft, noise-warped borders against grass and earth, as a worn
   * road does) where FS.COBBLE, the dungeon's and the town lanes' paving, has a hard edge.
   */
  ROAD: 17,
  // ---- indoors (art/tilesTown.ts)
  /** Big dressed flags, swept and worn smooth: the Guild, the armoury, the Wool Hall. */
  SLAB: 18,
  /** Hard dark pavers under a dust of ash: the smithy. */
  PAVER: 19,
  /** Broad bog-oak planks over water, that never quite dry: the Eel House. */
  FENBOARD: 20,
} as const;

/** Tile variants (`tvar`). A pillar tile uses 1 for a broken one. */
export const TV = {
  /** Open ground of the market town: baked as one blended surface of turf, soil and paving (art/townGround.ts). */
  TOWN_GROUND: 2,
  /** Open ground of a village: blended like the town's, with its worn lanes laid over it. */
  VILLAGE_GROUND: 3,
  /**
   * A wall tile under a house. Its painting covers nearly all of it; round the corners of a thatched or gabled roof
   * the ground it was built on shows (the tile keeps that ground's style), in the shade of the eaves.
   */
  HOUSE: 4,
  // (5 was TALL, a house's north wall drawn higher than other walls; retired: walls have one height)
} as const;

/**
 * Wall styles: the `style` of a WALL tile picks what its face (and, for the
 * rampart, its top) is built of. Anything below 20 is the dungeon's masonry.
 */
export const WS = {
  /** Limewashed plaster over a timber wainscot. */
  PLASTER: 20,
  /** Warm dressed ashlar. */
  STONE: 21,
  /** Dark oak panelling. */
  PANEL: 22,
  /** Soot-stained brick. */
  BRICK: 23,
  /** The town wall, outdoors: a mossy ashlar face and a paved wall-walk on top. */
  RAMPART: 24,
  /** Whole logs, moss between them (Bracken). */
  LOGS: 25,
  /** Tarred weatherboard with a tide mark (Marsh End). */
  TARRED: 26,
  /** Limewashed fieldstone (Dale). */
  RUBBLE: 27,
  /**
   * The street side of a house's walls: `HOUSE` + the place of its kind in HOUSE_WALLS (content/houseWalls.ts). Eight
   * of them (32..39); the halls' begin at 40. Flat placeholder colours (art/houses/shell.ts).
   */
  HOUSE: 32,
} as const;

/** Natural ground styles: they bake with organic, noise-warped borders between each other. */
export const isGroundFS = (s: number) => s === FS.GRASS || s === FS.DIRT || s === FS.MOSS || s === FS.LEAF || s === FS.MUD || s === FS.EARTH || s === FS.ROAD;

/** Can nobody stand on it? (A door is walked through, open or shut.) */
export const isSolidT = (t: number) => t !== T.FLOOR && !isDoorT(t);
export const isOpaqueT = (t: number) =>
  t === T.WALL || t === T.RUBBLE || t === T.CRACKED || t === T.LOCKED || t === T.PILLAR || t === T.THICKET || t === T.DOOR || t === T.SIDE_DOOR;
export const isDoorT = (t: number) => t === T.DOOR || t === T.DOORWAY || isSideDoorT(t);
export const isSideDoorT = (t: number) => t === T.SIDE_DOOR || t === T.SIDE_DOORWAY;
/** Is it a door that stands open? */
export const isOpenDoorT = (t: number) => t === T.DOORWAY || t === T.SIDE_DOORWAY;
/** The same door, open or shut. */
export const swungDoor = (t: number, open: boolean) => (isSideDoorT(t) ? (open ? T.SIDE_DOORWAY : T.SIDE_DOOR) : open ? T.DOORWAY : T.DOOR);
/** What a house's ring may have in it besides plain wall: a door or a pane. */
export const isOpeningT = (t: number) => t >= T.DOOR && t <= T.SIDE_DOORWAY;
/**
 * What can be seen through, and from how near (tiles) the golem has to be for what is behind it to be shown: a window has
 * to be stepped up to, or every room in a street would flicker into view as it walked by, and so has a door that stands open. Sight and light go through all of
 * them from anywhere (`isOpaqueT`), bodies, blows and thrown things through none (`isSolidT`, sim/senses.ts: clearReach).
 * Another such thing (a grille, a shop's hatch) is a tile and a row here.
 */
export const SEE_THROUGH: Partial<Record<number, number>> = { [T.WINDOW]: 3, [T.GLASS]: 10, [T.DOORWAY]: 3, [T.SIDE_DOORWAY]: 3 };
/** How far off (tiles) a hole broken in a wall shows what is behind it. */
export const HOLE_SHOWS = 10;
/**
 * Tiles that read as wall mass when baking the background (rims, faces, AO).
 * A cracked wall is still wall until it is broken: it is as thick as the wall
 * it stands in, the wall above it shows no face, and the floor beside it is
 * shaded as beside any wall.
 */
export const isWallMassT = (t: number) => t === T.WALL || t === T.LOCKED || t === T.FRONT || t === T.CRACKED || (t >= T.DOOR && t <= T.GLASS);
/** Tiles that stand to a wall's height, and so have a top: a shut door and a window have their lintel. An open door is a gap. */
const stands = (t: number) => t === T.WALL || t === T.CRACKED || t === T.DOOR || t === T.WINDOW || t === T.GLASS;

/**
 * THE SHAPE OF A WALL. There is one, for every wall there is, of whatever it is built and however it stands: alone, in a
 * run, at a corner, or as the side of a room cut out of solid rock. A tile of it is 16 px wide and 24 px tall (1 x 1.5):
 *
 *   its face   the whole of its tile (16 px), wherever the tile south of it is open;
 *   its top    what is seen of it from above. It lies WALL_RISE px higher on the map than the tiles it is the top of, so
 *              along the north side of any wall it stands that far over the ground behind it.
 *
 * Nothing about the wall behind, in front or beside changes either number, so taking a wall away never changes the height
 * of the ones left (tests/wallRise.test.ts). How the top is painted is art/wallTop.ts. Whole cells of the discovery fog (4 px).
 */
export const WALL_RISE = 8;
/**
 * Does the top of the wall tile (tx, ty) stand over the tile north of it? Yes, if that tile is open ground. What draws
 * walls, sorts them, lights them, fogs them and lets things behind them show through (view/seeThrough.ts) all ask this.
 * It changes nothing in the sim: the tile behind is free.
 */
export function wallRises(m: { w: number; h: number; grid: ArrayLike<number>; tvar?: ArrayLike<number> }, tx: number, ty: number): boolean {
  const { w, h, grid } = m;
  if (tx < 0 || tx >= w || ty <= 0 || ty >= h) return false;
  const i = ty * w + tx, behind = grid[i - w];
  // (a building painted whole, with no room in it, is no wall: its picture has a height of its own)
  return stands(grid[i]) && !isWallMassT(behind) && behind !== T.THICKET && m.tvar?.[i] !== TV.HOUSE;
}

/**
 * Tiles the golem can interact with. Interaction anchors are offsets from the
 * tile's top-left pixel. The sim derives interactables from the grid using this
 * table, so placing a LOCKED or CRACKED tile anywhere makes it interactive.
 */
export interface TileInteractDef {
  kind: "door" | "cracked";
  dx: number;
  dy: number;
  r: number;
  /** Multi-tile features anchor once, on the top tile of a vertical run. */
  anchorTopOfRun?: boolean;
  /** Decal left behind when the tile is opened/cleared. */
  openDecal?: { kind: string; dx: number; dy: number };
  /** Debris decals scattered when broken (relative to the anchor tile, in tiles / px). */
  breakDebris?: { count: number; dxTiles: number; dyTiles: number; w: number; h: number };
}

export const TILE_INTERACT: Partial<Record<number, TileInteractDef>> = {
  [T.LOCKED]: { kind: "door", dx: -2, dy: 10, r: 18, openDecal: { kind: "door_open", dx: 11, dy: -12 } },
  [T.CRACKED]: {
    kind: "cracked", dx: 8, dy: 8, r: 22,
    breakDebris: { count: 5, dxTiles: 0, dyTiles: 0, w: 13, h: 13 },
  },
};
