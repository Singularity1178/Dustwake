// Which way a thing is turned (data). Pure; no DOM.
//
// Four ways, for whatever is built: something on the floor faces that way, and something on a wall hangs on that side of it.
// South, toward the viewer, is how everything the map's builders place stands, and is never written down (`PropDef.dir`
// absent), so a save from before things could be turned needs nothing.
import { TS } from "./tiles";

export type Side = "s" | "w" | "n" | "e";
/** In the order the turn key goes round: clockwise, as one looks down on it. */
export const SIDES: readonly Side[] = ["s", "w", "n", "e"];
export const STEP: Readonly<Record<Side, readonly [number, number]>> = { s: [0, 1], w: [-1, 0], n: [0, -1], e: [1, 0] };
export const turned = (d: Side): Side => SIDES[(SIDES.indexOf(d) + 1) % SIDES.length];
/** As a prop keeps it: nothing for south. */
export const asDir = (d: Side): { dir?: Side } => (d === "s" ? {} : { dir: d });
export const SIDE_NAME: Readonly<Record<Side, string>> = { s: "south", w: "west", n: "north", e: "east" };

/** Where something that hangs on side `d` of the wall tile (tx, ty) is anchored: at the foot of that side of it. */
export function mountPoint(tx: number, ty: number, d: Side): { x: number; y: number } {
  const x = tx * TS, y = ty * TS;
  return d === "s" ? { x: x + 8, y: y + TS } : d === "n" ? { x: x + 8, y } : { x: d === "e" ? x + TS : x, y: y + 14 };
}
/** The wall tile something hangs on, from its anchor: the other way round from `mountPoint`. */
export function mountTile(p: { x: number; y: number; dir?: Side }): { tx: number; ty: number } {
  const d = p.dir ?? "s";
  return { tx: Math.floor((d === "e" ? p.x - 1 : d === "w" ? p.x + 1 : p.x) / TS), ty: Math.floor((d === "n" ? p.y + 1 : p.y - 1) / TS) };
}
/** Where on the ground one stands to get at something that hangs on a wall: the tile it hangs over. */
export function mountFront(p: { x: number; y: number; dir?: Side }): { x: number; y: number } {
  const d = p.dir ?? "s", { tx, ty } = mountTile(p);
  return d === "s" ? { x: p.x, y: (ty + 1) * TS + 4 } : { x: (tx + STEP[d][0]) * TS + 8, y: (ty + STEP[d][1]) * TS + 11 };
}
