// The dungeon's own vocabulary: the floor and wall styles only its builders lay
// (map.ts, works.ts), and the few fixed points the old halls' paving is set out
// from. Pure data; no DOM. Pixels in art/halls/.
//
// Floor styles are 40..59 and wall styles 60..79, clear of the surface and
// town styles in content/tiles.ts, so retexturing the halls can never change
// another area's ground.

/** Floors, one per room (and one for the passages between them). */
export const HF = {
  /** Throne Hall: broad polished slabs with a dark diamond at each meeting of four. */
  THRONE: 40,
  /** Great Hall: cool limestone slabs in running courses. */
  COURT: 41,
  /** Translocation Room: dark slate, laid in rings round the circle. */
  SLATE: 42,
  /** Library: long oak boards, rotted where the water comes through. */
  PLANK: 43,
  /** Artificery: big, heavy workshop flags, worn pale where people stood. */
  WORKS: 44,
  /** Chapel: warm sandstone, with a dark processional way down the middle. */
  CHAPEL: 45,
  /** Vestibule: pale stone set on the diagonal, a rosette round the fountain. */
  ROSE: 46,
  /** Treasury: close-fitted dressed stone bound with iron straps. */
  VAULT: 47,
  /** Armory: small square setts, rust bled into them. */
  SETTS: 48,
  /** Barracks: broad dark boards running north to south. */
  BOARDS: 49,
  /** Gaol: big rounded cobbles that never quite dry. */
  CELL: 50,
  /** Kitchen: red quarry tiles. */
  QUARRY: 51,
  /** The passages: irregular flags, trodden smooth. */
  PASSAGE: 52,
  // ---- the works (works.ts)
  /** Mana reserve: black basalt cut in six-sided blocks, a hair of old light in some of the joints. */
  BASALT: 53,
  /** Stores: big square flags, scraped by whatever was dragged over them. */
  STORE: 54,
  /** Fungus garden: the paths, wet flags with moss in every joint. */
  PATH: 55,
  /** Fungus garden: a planting bed, black compost raked in furrows. What grows here is planted a tile at a time. */
  BED: 56,
  /** Quarry head: the living rock, cut level and dressed with the pick. */
  HEWN: 57,
  /** Bare rock as a pick leaves it: what a mined wall opens onto, and the floor of the workings and caves below (deep.ts). */
  DUG: 58,
} as const;

/** Walls. The style of a WALL tile picks its face and the coping seen from above. */
export const HW = {
  /** Throne Hall: pale ashlar between pilasters, under a gilt course. */
  ROYAL: 60,
  /** Great Hall: tall dressed stone with blind arches. */
  COLONNADE: 61,
  /** Translocation Room: blue slate panels cut with signs. */
  ARCANE: 62,
  /** Library: oak wainscot under old plaster. */
  WAINSCOT: 63,
  /** Artificery: soot-black firebrick. */
  FORGE: 64,
  /** Chapel: sandstone with pointed niches. */
  NICHE: 65,
  /** Vestibule: pale ashlar with a carved frieze. */
  FRIEZE: 66,
  /** Treasury: great blocks banded with iron. */
  STRONG: 67,
  /** Armory: grey stone with a timber peg rail. */
  PEGRAIL: 68,
  /** Barracks: rough stone over upright boarding. */
  BILLET: 69,
  /** Gaol: undressed stone, running wet. */
  DUNGEON: 70,
  /** Kitchen: limewash over a glazed dado. */
  SCULLERY: 71,
  /** The passages, and any wall no room claims: coursed rubble. */
  ROUGH: 72,
  /** Mana reserve, and the gallery out of it: black stone between ribs, a socketed channel along it. */
  RIBBED: 73,
  /** Stores: plain big blocks, tally marks and hooks. */
  LARDER: 74,
  /** Fungus garden: living rock, wet and rooted, over a footing of brick. */
  GROTTO: 75,
  /** Quarry head: a cut face, scored by picks. */
  QUARRIED: 76,
  /** Rock nobody has worked: the ground itself, all of the deep but the old quarry's faces. */
  ROCK: 77,
  /** The same rock where the quarrymen worked it: a cut face, under a broken top (deep.ts; QUARRIED is the one with a coping, in the halls). */
  CUT: 78,
} as const;

export const isHallFS = (s: number) => s >= 40 && s < 60;
export const isHallWS = (s: number) => s >= 60 && s < 80;

/** The wall style that goes with each floor (used for a cracked wall or a door, whose tile carries a floor style). */
export const HALL_WALL_OF: Record<number, number> = {
  [HF.THRONE]: HW.ROYAL, [HF.COURT]: HW.COLONNADE, [HF.SLATE]: HW.ARCANE, [HF.PLANK]: HW.WAINSCOT,
  [HF.WORKS]: HW.FORGE, [HF.CHAPEL]: HW.NICHE, [HF.ROSE]: HW.FRIEZE, [HF.VAULT]: HW.STRONG,
  [HF.SETTS]: HW.PEGRAIL, [HF.BOARDS]: HW.BILLET, [HF.CELL]: HW.DUNGEON, [HF.QUARRY]: HW.SCULLERY,
  [HF.PASSAGE]: HW.ROUGH, [HF.BASALT]: HW.RIBBED, [HF.STORE]: HW.LARDER, [HF.PATH]: HW.GROTTO, [HF.BED]: HW.GROTTO,
  [HF.HEWN]: HW.QUARRIED, [HF.DUG]: HW.ROCK,
};

/** Fixed points the halls' paving is set out from, in the halls' own px (AreaData.artAt). Their builder places the things they are named for here. */
export const HALL_ANCHORS = {
  /** The long axis of the throne hall, the great hall and the vestibule. */
  axisX: 576,
  /** Centre of the translocation circle. */
  circle: { x: 184, y: 152 },
  /** Centre of the vestibule's dry fountain. */
  fountain: { x: 576, y: 744 },
  /** The chapel's axis. */
  chapelX: 400,
} as const;
