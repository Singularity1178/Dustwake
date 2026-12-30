// Rooms, for the tests: a shop, a hall or a home is a house on the surface (src/game/world/houses.ts), named by its id.
import assert from "node:assert/strict";
import type { House } from "../../src/game/map";
import { teleportTo } from "../../src/game/sim/debug";
import { doorIn, houseById } from "../../src/game/world/houses";
import { roomOf } from "../../src/game/world/rooms";
import { getArea, player, type Actor, type World } from "../../src/game/world/world";
import { spotIn, spotsIn } from "../../src/game/world/zones";
import { OVER } from "./places";

export const houseOf = (w: World, room: string): House => { const h = houseById(getArea(w, OVER), room); assert.ok(h, `a house ${room}`); return h; };
/** The places inside a house, and one of them by its id. */
export const roomSpots = (w: World, room: string) => spotsIn(getArea(w, OVER), room);
export const roomSpot = (w: World, room: string, id: string) => spotIn(getArea(w, OVER), id, room);
/** Is this person in that house? */
export const isIn = (w: World, a: Actor, room: string) => roomOf(w, a) === room;
/** Stand the golem inside a house, just clear of its door. */
export function goInto(w: World, room: string) {
  const d = doorIn(houseOf(w, room));
  assert.ok(teleportTo(w, player(w), OVER, d.x - 20, d.y - 14) || teleportTo(w, player(w), OVER, d.x, d.y - 8), `room for the golem in ${room}`);
  assert.ok(isIn(w, player(w), room), `in ${room}`);
}
/** The props standing in a house. */
export function roomProps(w: World, room: string) {
  const h = houseOf(w, room);
  return getArea(w, OVER).propsIn(h.x * 16, h.y * 16, (h.x + h.w) * 16, (h.y + h.h) * 16);
}
