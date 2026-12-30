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
} as const;

/** Natural ground styles: they bake with organic, noise-warped borders between each other. */
export const isGroundFS = (s: number) => s === FS.GRASS || s === FS.DIRT || s === FS.MOSS || s === FS.LEAF || s === FS.MUD || s === FS.EARTH || s === FS.ROAD;

export const isSolidT = (t: number) => t !== T.FLOOR;
export const isOpaqueT = (t: number) =>
  t === T.WALL || t === T.RUBBLE || t === T.CRACKED || t === T.LOCKED || t === T.PILLAR || t === T.THICKET;
/**
 * Tiles that read as wall mass when baking the background (rims, faces, AO).
 * A cracked wall is still wall until it is broken: it is as thick as the wall
 * it stands in, the wall above it shows no face, and the floor beside it is
 * shaded as beside any wall.
 */
export const isWallMassT = (t: number) => t === T.WALL || t === T.LOCKED || t === T.FRONT || t === T.CRACKED;

/** How far the top of a one-tile wall stands up over the ground behind it (px). Whole cells of the discovery fog (4 px). */
export const WALL_RISE = 12;
/**
 * Does the wall tile (tx, ty) show its top over the tile north of it? A wall is a solid thing: a face, and a top seen
 * from above. Where it is two tiles deep the back one is the top. Where it is one deep its whole tile is the face, so
 * the top stands up behind it, over the ground there. The corner where such a wall turns south rises with it.
 * What draws it, sorts it, lights it and fogs it all ask this. It changes nothing in the sim: the tile behind is free.
 */
export function wallRises(m: { w: number; h: number; grid: ArrayLike<number> }, tx: number, ty: number): boolean {
  const { w, h, grid } = m;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? T.WALL : grid[y * w + x]);
  const stands = (x: number) => x >= 0 && x < w && ty > 0 && ty < h && (at(x, ty) === T.WALL || at(x, ty) === T.CRACKED) && !isWallMassT(at(x, ty - 1)) && at(x, ty - 1) !== T.THICKET;
  const thin = (x: number) => stands(x) && !isWallMassT(at(x, ty + 1));
  if (!stands(tx)) return false;
  return thin(tx) || (!isWallMassT(at(tx - 1, ty + 1)) && !isWallMassT(at(tx + 1, ty + 1)) && (thin(tx - 1) || thin(tx + 1)));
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
