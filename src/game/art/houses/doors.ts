// The door: one design, for every door of every house, seen from the two ways a wall can run. A pixel at a time, baked with
// the ground (art/tiles.ts). Presentation only.
//
//   across the map (the front door, and one in a north wall)
//       the leaf fills the wall's face between two posts, and the wall's own top runs on over it as the lintel. It is the
//       same picture from the street and from the room.
//   up and down it (a side wall)
//       the leaf is seen edge on: the wall stops, shows its end, and the door stands in the gap as a thin upright slab, half
//       way through the thickness of the wall, with a handle on either side.
//
// The same planks, iron and brass in both. Open, the leaf is out of the way and the sill is there to be walked over.
import { TS } from "../../content/tiles";

type C3 = [number, number, number];

const POST: C3 = [92, 64, 40], POST_IN: C3 = [48, 33, 23], POST_OUT: C3 = [40, 28, 20];
const PLANK: C3 = [124, 84, 50], PLANK_LIT: C3 = [148, 104, 64], SEAM: C3 = [74, 49, 30], SHADE: C3 = [58, 39, 26];
const IRON: C3 = [52, 48, 52], IRON_LIT: C3 = [84, 80, 84], BRASS: C3 = [206, 164, 82], BRASS_LOW: C3 = [128, 94, 44];
const SILL: C3 = [98, 84, 66], SILL_LINE: C3 = [70, 59, 46], GAP: C3 = [30, 24, 22];

/**
 * A door in a wall that runs across the map: pixel (lx, ly) of its face. `joinL`, `joinR`: the next tile that way is a leaf of
 * the same door, so there is no post between them.
 */
export function doorFacePix(open: boolean, lx: number, ly: number, joinL: boolean, joinR: boolean): C3 {
  const l = joinL ? TS : lx, r = joinR ? TS : TS - 1 - lx, post = Math.min(l, r);
  if (post === 0) return POST_OUT;
  if (post === 1) return POST;
  if (open) {
    // the leaves folded back against the posts, and the sill
    if (post === 2) return ly < 2 ? SHADE : PLANK;
    if (post === 3) return POST_IN;
    return ly === 0 ? SILL_LINE : ly === TS - 1 ? SILL_LINE : (ly & 3) === 3 ? SILL_LINE : SILL;
  }
  if (ly === 0) return POST_OUT;
  if (post === 2 || ly === 1) return POST_IN;
  if (ly === TS - 1) return GAP;
  // (two leaves meet in the middle)
  if ((joinL && lx === 0) || (joinR && lx === TS - 1)) return GAP;
  // the handle: on the side the leaf opens
  const hx = joinL ? 2 : 11;
  if ((lx === hx || lx === hx + 1) && (ly === 8 || ly === 9)) return ly === 8 ? BRASS : BRASS_LOW;
  if (ly === 4 || ly === 12) return lx % 5 === 0 ? IRON_LIT : IRON;
  const u = (lx + 1) % 4;
  return u === 0 ? SEAM : ly === 2 ? SHADE : u === 1 ? PLANK_LIT : PLANK;
}

/** How far above its own tile the top of a side door's leaf reaches (px): just short of the top of the wall's end behind it. */
const LEAF_UP = 13;
/**
 * The leaf of a shut side door, at pixel (lx, y) of its tile: `y` runs from -LEAF_UP, over the end of the wall behind, down to the
 * foot of the leaf (the top of the wall in front hides the last of it). Null: the leaf is not there.
 */
export function sideLeafPix(lx: number, y: number): C3 | null {
  if (y < -LEAF_UP || y >= TS) return null;
  // (a handle to each side of it, half way along)
  if ((lx === 4 || lx === 11) && (y === -4 || y === -3)) return y === -4 ? BRASS : BRASS_LOW;
  if ((lx === 5 || lx === 10) && (y === -4 || y === -3)) return IRON;
  if (lx < 6 || lx > 9) return null;
  if (y === -LEAF_UP || lx === 6 || lx === 9) return POST_OUT;
  // its upper edge, going away from the viewer, and then its near end
  if (y < 3) return y === -LEAF_UP + 3 || y === -1 ? IRON : lx === 7 ? PLANK_LIT : PLANK;
  return y === 3 ? POST_OUT : y === 5 ? IRON : lx === 7 ? PLANK : SHADE;
}
/** The sill of a door in a side wall: boards laid the way one walks over them. */
export function sideSillPix(lx: number, ly: number): C3 {
  if (lx === 0 || lx === TS - 1) return SILL_LINE;
  return (ly & 3) === 3 ? SILL_LINE : SILL;
}
