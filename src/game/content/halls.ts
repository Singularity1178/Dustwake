// The old halls' own vocabulary: the floor and wall styles only the dungeon
// builder lays (map.ts), and the few fixed points their paving is set out from.
// Pure data; no DOM. Pixels in art/halls/.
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
} as const;

export const isHallFS = (s: number) => s >= 40 && s < 60;
export const isHallWS = (s: number) => s >= 60 && s < 80;

/** The wall style that goes with each floor (used for a cracked wall or a door, whose tile carries a floor style). */
export const HALL_WALL_OF: Record<number, number> = {
  [HF.THRONE]: HW.ROYAL, [HF.COURT]: HW.COLONNADE, [HF.SLATE]: HW.ARCANE, [HF.PLANK]: HW.WAINSCOT,
  [HF.WORKS]: HW.FORGE, [HF.CHAPEL]: HW.NICHE, [HF.ROSE]: HW.FRIEZE, [HF.VAULT]: HW.STRONG,
  [HF.SETTS]: HW.PEGRAIL, [HF.BOARDS]: HW.BILLET, [HF.CELL]: HW.DUNGEON, [HF.QUARRY]: HW.SCULLERY,
  [HF.PASSAGE]: HW.ROUGH,
};

/** Fixed points the paving is set out from (area px). The builder places the things they are named for here. */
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
