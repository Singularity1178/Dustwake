// Player zones: tiles the keeper has painted and named (RimWorld's zones). Pure data (no DOM): what a zone is, how
// to look one up, and how they are saved. Everything that changes them is in sim/zoning.ts.
//
// Not to be confused with world/zones.ts, whose "zones" are the authored places of the overworld (Westwake, the old
// road). Those come with the land; these are the player's own. Nothing in the simulation reads these yet: another
// system is to be built on them, through the lookups here.

/** The labels a new world starts with. The player may remove any of them and add their own. */
export const PRESET_ZONE_TYPES: readonly string[] = ["Storage", "Farm", "Room"];
export const ZONE_NAME_MAX = 24;
export const ZONE_TYPE_MAX = 14;

/** The colours zones are painted in (a new zone takes the one least in use). */
export const ZONE_COLORS: readonly string[] = [
  "#5aa8e8", "#e8b040", "#6ccc60", "#d870c0", "#48ccb8", "#e87850", "#9884e8", "#c8d048", "#e86878", "#a8b8c8",
];

export interface PlayerZone {
  /** Never reused, even after the zone is deleted. */
  id: number;
  name: string;
  /** One of the world's type labels (Zoning.types), or null for none. */
  type: string | null;
  /** The area (World.areas id) its tiles are in. */
  area: string;
  /** Index into ZONE_COLORS. */
  color: number;
  /** Its tiles, as cell keys (cellKey). Never empty, and joined edge to edge. A tile belongs to one zone at most. */
  cells: Set<number>;
}

/** A world's zones (World.zoning). Saved (v25). */
export interface Zoning {
  /** Oldest first. */
  zones: PlayerZone[];
  /** The type labels, in the order they were added. */
  types: string[];
  nextId: number;
  /** The overlay is put away: the zones stay, but are neither drawn nor clickable on the map. */
  hidden: boolean;
}

export const newZoning = (): Zoning => ({ zones: [], types: [...PRESET_ZONE_TYPES], nextId: 1, hidden: false });

/** A tile as one number, whatever the width of its area. */
const ROW = 65536;
export const cellKey = (tx: number, ty: number) => ty * ROW + tx;
export const cellX = (k: number) => k % ROW;
export const cellY = (k: number) => Math.floor(k / ROW);

// ------------------------------------------------------------ lookups
export const zoneWithId = (z: Zoning, id: number | null | undefined): PlayerZone | undefined => (id == null ? undefined : z.zones.find((q) => q.id === id));
export const zonesInArea = (z: Zoning, area: string): PlayerZone[] => z.zones.filter((q) => q.area === area);
export const zonesOfType = (z: Zoning, type: string | null): PlayerZone[] => z.zones.filter((q) => q.type === type);
/** The zone holding a tile, if any. */
export function zoneOnTile(z: Zoning, area: string, tx: number, ty: number): PlayerZone | undefined {
  const k = cellKey(tx, ty);
  return z.zones.find((q) => q.area === area && q.cells.has(k));
}

// ------------------------------------------------------------ saving
export interface ZoneSave {
  id: number; name: string; type: string | null; area: string; color: number;
  /** The tiles as runs along rows, flattened: row, first column, length, and again. Rows and columns ascending. */
  runs: number[];
}
export interface ZoningSave { zones: ZoneSave[]; types: string[]; nextId: number; hidden: boolean }

function toRuns(cells: ReadonlySet<number>): number[] {
  const out: number[] = [];
  let last = NaN;
  for (const k of [...cells].sort((a, b) => a - b)) {
    if (k === last + 1) out[out.length - 1]++;
    else out.push(cellY(k), cellX(k), 1);
    last = k;
  }
  return out;
}
function fromRuns(runs: readonly number[]): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i + 2 < runs.length; i += 3) for (let n = 0; n < runs[i + 2]; n++) out.add(cellKey(runs[i + 1] + n, runs[i]));
  return out;
}

export const zoningToJson = (z: Zoning): ZoningSave => ({
  zones: z.zones.map((q) => ({ id: q.id, name: q.name, type: q.type, area: q.area, color: q.color, runs: toRuns(q.cells) })),
  types: [...z.types], nextId: z.nextId, hidden: z.hidden,
});

export function zoningFromJson(s: ZoningSave | undefined): Zoning {
  if (!s) return newZoning();
  return {
    zones: s.zones.map((q) => ({ id: q.id, name: q.name, type: q.type, area: q.area, color: q.color, cells: fromRuns(q.runs) })),
    types: [...s.types], nextId: s.nextId, hidden: !!s.hidden,
  };
}
