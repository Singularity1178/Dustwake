// The world's levels (data): which areas are floors of it, how deep each lies, and how their tiles line up.
//
// THE RULE IS 1:1. A tile lies exactly under the tile above it: one step on one level is one step on every other. So a
// tunnel dug a hundred tiles west comes up a hundred tiles west, and what is under a place is really under it. Every level
// says where its own (0, 0) lies in WORLD TILES, which are the surface's own tiles, and everything that joins two levels
// goes by the few functions here. Nobody writes an offset by hand. docs/world/levels.md.
//
// Only areas with a row are levels. A room behind a door is not one: it is under a roof, not under the ground.
import { DUNGEON_TO_SURFACE } from "./geography";
import { OVERWORLD_H, OVERWORLD_ID, OVERWORLD_W, SITE_AT } from "./places";
import { TS } from "./tiles";

/** Underground floor 2: the ground under the whole land (deep.ts). */
export const UNDER2_ID = "under2";

export interface Level {
  /** Floors below the open air: 0 the surface, 1 the dungeon, 2 the deep. */
  depth: number;
  /** The world tile its own (0, 0) lies at, and its size in tiles. */
  x: number; y: number; w: number; h: number;
}

/** The dungeon's map, in tiles (map.ts: MW, MH. A test holds the two together). */
const HALLS = { w: 72, h: 76 } as const;

export const LEVELS: Readonly<Record<string, Level>> = {
  [OVERWORLD_ID]: { depth: 0, x: 0, y: 0, w: OVERWORLD_W, h: OVERWORLD_H },
  dungeon: { depth: 1, x: SITE_AT.ruins.x + DUNGEON_TO_SURFACE.dx, y: SITE_AT.ruins.y + DUNGEON_TO_SURFACE.dy, ...HALLS },
  // as wide as the land, tile for tile, so that there is ground under every place there is or will be
  [UNDER2_ID]: { depth: 2, x: 0, y: 0, w: OVERWORLD_W, h: OVERWORLD_H },
};

export const levelOf = (area: string): Level | undefined => LEVELS[area];
/** Is there rock over this area's head, that can be dug into? */
export const isUnderground = (area: string) => (LEVELS[area]?.depth ?? 0) > 0;

/** A tile of a level, in world tiles. */
export const toWorld = (area: string, tx: number, ty: number) => { const l = LEVELS[area]; return { x: tx + l.x, y: ty + l.y }; };
/** A world tile, in a level's own tiles. Null: that level's map does not reach there. */
export function fromWorld(area: string, wx: number, wy: number): { tx: number; ty: number } | null {
  const l = LEVELS[area], tx = wx - l.x, ty = wy - l.y;
  return tx >= 0 && ty >= 0 && tx < l.w && ty < l.h ? { tx, ty } : null;
}
/** The dungeon's tiles in the deep's: for whatever is laid out down there by what stands over it. */
export const underHalls = (x: number, y: number) => ({ x: x + LEVELS.dungeon.x, y: y + LEVELS.dungeon.y });

export interface LevelTile { area: string; tx: number; ty: number }
const BY_DEPTH = Object.entries(LEVELS).sort((a, b) => a[1].depth - b[1].depth);

/**
 * The tile straight above (or below) one, on the nearest level whose map reaches there. Where a level between them has no
 * map (floor 1 anywhere but at the halls), it is solid rock, and a shaft goes on through it.
 */
function next(area: string, tx: number, ty: number, dir: 1 | -1): LevelTile | null {
  const from = LEVELS[area];
  if (!from) return null;
  const { x, y } = toWorld(area, tx, ty), order = dir > 0 ? BY_DEPTH : [...BY_DEPTH].reverse();
  for (const [id, l] of order) {
    if ((l.depth - from.depth) * dir <= 0) continue;
    const at = fromWorld(id, x, y);
    if (at) return { area: id, ...at };
  }
  return null;
}
export const above = (area: string, tx: number, ty: number) => next(area, tx, ty, -1);
export const below = (area: string, tx: number, ty: number) => next(area, tx, ty, 1);

/** A px point of one level, in another's px (the same place, that many floors up or down). */
export function pxOn(from: string, to: string, x: number, y: number) {
  const a = LEVELS[from], b = LEVELS[to];
  return { x: x + (a.x - b.x) * TS, y: y + (a.y - b.y) * TS };
}
