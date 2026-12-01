// What the keeper can do to player zones (world/playerZones.ts): paint them, trim them, name them, label them. Pure
// (no DOM). The interface (view/zoneUi.ts) changes zones only through these.
//
// The rules are RimWorld's:
//   - a drag that starts on open ground makes a new zone; one that starts on a zone grows that zone,
//   - walls and other solid tiles are left out, and a tile already zoned stays with its zone,
//   - a zone is always one piece (joined edge to edge): ground cut off by a wall or another zone is a zone of its
//     own when new, is not taken when growing, and a zone trimmed in two becomes two zones,
//   - a zone with no tiles left is gone,
//   - a new zone is "Zone N", with the lowest N no zone is called.
import { isSolidT } from "../content/tiles";
import {
  ZONE_COLORS, ZONE_NAME_MAX, ZONE_TYPE_MAX, cellKey, cellX, cellY, zoneOnTile, zoneWithId,
  type PlayerZone,
} from "../world/playerZones";
import type { World } from "../world/world";

/** A box of tiles, corners included, in any order. */
export interface TileBox { x0: number; y0: number; x1: number; y1: number }
export const tileBox = (ax: number, ay: number, bx: number, by: number): TileBox => ({ x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) });

/** May a tile be zoned at all? Inside the area, and not solid. */
export function zoneable(w: World, area: string, tx: number, ty: number): boolean {
  const a = w.areas.get(area);
  return !!a && tx >= 0 && ty >= 0 && tx < a.w && ty < a.h && !isSolidT(a.tile(tx, ty));
}

/** The pieces of a set of tiles that are joined edge to edge: largest first, ties by the topmost, leftmost tile. */
function pieces(cells: ReadonlySet<number>): Set<number>[] {
  const left = new Set([...cells].sort((a, b) => a - b)), out: Set<number>[] = [];
  for (const start of left) {
    const piece = new Set([start]), todo = [start];
    left.delete(start);
    while (todo.length) {
      const k = todo.pop()!, x = cellX(k), y = cellY(k);
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0) continue;
        const n = cellKey(nx, ny);
        if (left.delete(n)) { piece.add(n); todo.push(n); }
      }
    }
    out.push(piece);
  }
  // (a stable sort: pieces were found in order of their first tile)
  return out.sort((a, b) => b.size - a.size);
}

const first = (cells: ReadonlySet<number>): number => cells.values().next().value!;

function eachTile(w: World, area: string, box: TileBox, f: (tx: number, ty: number) => void) {
  const a = w.areas.get(area);
  if (!a) return;
  for (let ty = Math.max(0, box.y0); ty <= Math.min(a.h - 1, box.y1); ty++)
    for (let tx = Math.max(0, box.x0); tx <= Math.min(a.w - 1, box.x1); tx++) f(tx, ty);
}

// ------------------------------------------------------------ painting
export interface PaintPlan {
  /** The zone being grown, or null: the drag makes new ones. */
  target: PlayerZone | null;
  /** The tiles it would take: one set when growing, one per separate piece when new. */
  parts: Set<number>[];
}

/** What a drag from tile (sx, sy) over `box` would do. Changes nothing (the drag's preview is drawn from it). */
export function planPaint(w: World, area: string, sx: number, sy: number, box: TileBox): PaintPlan {
  const target = zoneOnTile(w.zoning, area, sx, sy) ?? null;
  const taken = new Set<number>();
  for (const z of w.zoning.zones) if (z.area === area) for (const k of z.cells) taken.add(k);
  const free = new Set<number>();
  eachTile(w, area, box, (tx, ty) => { const k = cellKey(tx, ty); if (!taken.has(k) && zoneable(w, area, tx, ty)) free.add(k); });
  // (new pieces are numbered from the top: a piece's first tile is its topmost, leftmost)
  if (!target) return { target, parts: pieces(free).sort((a, b) => first(a) - first(b)) };
  // growing: only what ends up joined to the zone
  const grown = pieces(new Set([...target.cells, ...free])).find((p) => p.has(first(target.cells)))!;
  const add = new Set([...free].filter((k) => grown.has(k)));
  return { target, parts: add.size ? [add] : [] };
}

function nextName(w: World): string {
  const used = new Set(w.zoning.zones.map((z) => z.name));
  let n = 1;
  while (used.has(`Zone ${n}`)) n++;
  return `Zone ${n}`;
}
function leastUsedColor(w: World): number {
  const uses = ZONE_COLORS.map((_, i) => w.zoning.zones.filter((z) => z.color === i).length);
  return uses.indexOf(Math.min(...uses));
}
function makeZone(w: World, area: string, cells: Set<number>, type: string | null): PlayerZone {
  const z: PlayerZone = { id: w.zoning.nextId++, name: nextName(w), type, area, color: leastUsedColor(w), cells };
  w.zoning.zones.push(z);
  return z;
}

/** Do the drag: grow the zone it started on, or make new ones. Returns the zones that gained tiles. */
export function paintZone(w: World, area: string, sx: number, sy: number, box: TileBox): PlayerZone[] {
  const { target, parts } = planPaint(w, area, sx, sy, box);
  if (!target) return parts.map((cells) => makeZone(w, area, cells, null));
  if (!parts.length) return [];
  for (const k of parts[0]) target.cells.add(k);
  return [target];
}

// ------------------------------------------------------------ trimming
/** The zoned tiles a drag over `box` would clear. */
export function planErase(w: World, area: string, box: TileBox): Set<number> {
  const out = new Set<number>();
  eachTile(w, area, box, (tx, ty) => { if (zoneOnTile(w.zoning, area, tx, ty)) out.add(cellKey(tx, ty)); });
  return out;
}

/** Take the tiles in `box` out of whatever zones hold them. Returns how many tiles were cleared. */
export function eraseZones(w: World, area: string, box: TileBox): number {
  const gone = planErase(w, area, box);
  if (!gone.size) return 0;
  for (const z of [...w.zoning.zones]) {
    if (z.area !== area) continue;
    const kept = new Set([...z.cells].filter((k) => !gone.has(k)));
    if (kept.size === z.cells.size) continue;
    if (!kept.size) { deleteZone(w, z.id); continue; }
    // cut in two: the largest piece stays this zone, the others become zones of the same type
    const [main, ...rest] = pieces(kept);
    z.cells = main;
    for (const cells of rest) makeZone(w, area, cells, z.type);
  }
  return gone.size;
}

// ------------------------------------------------------------ one zone
export function deleteZone(w: World, id: number): boolean {
  const i = w.zoning.zones.findIndex((z) => z.id === id);
  if (i < 0) return false;
  w.zoning.zones.splice(i, 1);
  return true;
}

const tidy = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max).trim();

/** False (and nothing changes) for an empty name. Names need not be unique. */
export function renameZone(w: World, id: number, name: string): boolean {
  const z = zoneWithId(w.zoning, id), n = tidy(name, ZONE_NAME_MAX);
  if (!z || !n) return false;
  z.name = n;
  return true;
}

export function setZoneType(w: World, id: number, type: string | null): boolean {
  const z = zoneWithId(w.zoning, id);
  if (!z || (type !== null && !w.zoning.types.includes(type))) return false;
  z.type = type;
  return true;
}

// ------------------------------------------------------------ types
/** The label as it would be added, or null: empty, "None" (what a zone without one reads), or already there. */
export function newTypeName(w: World, name: string): string | null {
  const n = tidy(name, ZONE_TYPE_MAX), low = n.toLowerCase();
  return !n || low === "none" || w.zoning.types.some((t) => t.toLowerCase() === low) ? null : n;
}

export function addZoneType(w: World, name: string): boolean {
  const n = newTypeName(w, name);
  if (!n) return false;
  w.zoning.types.push(n);
  return true;
}

/** Remove a label, preset or not. Zones that had it are left with none. */
export function removeZoneType(w: World, name: string): boolean {
  const i = w.zoning.types.indexOf(name);
  if (i < 0) return false;
  w.zoning.types.splice(i, 1);
  for (const z of w.zoning.zones) if (z.type === name) z.type = null;
  return true;
}

export function setZonesHidden(w: World, hidden: boolean) { w.zoning.hidden = hidden; }
