// Raising a house on the ground of a town or a village, with the room that is in it (pure; no DOM, no rng).
//
// One building, one rect of tiles: a wall one tile thick all round, and everything inside the wall is floor. So a house
// `w` x `h` holds a room of (w - 2) x (h - 2), and its door, its windows and what stands in it are where they are on the
// map. docs/world/buildings.md has the rules; this is the one place they are laid down:
//
//   - the ring: WALL in the room's own wall style, and its south side, which the street sees, in the house's
//     (content/houseWalls.ts);
//   - the doors: the front one in the south wall, where the building's row puts it (content/town.ts: Building.door), and any
//     others in the other three (`Building.more`; a SIDE_DOOR in an east or a west wall);
//   - the windows: `Building.win` in the south wall, a room's own `window()` in the north; `Building.glass`, a stretch of
//     glass in the south wall. All are tiles that light and sight go through;
//   - the room: `dress` puts everything in it, in room coordinates. What it makes is named after the house
//     (`town_smithy/townanvil@3,3`), so a town may be laid out again without anything in a room changing its name.
import { T, TS, WS } from "./content/tiles";
import { HOUSE_HANG, houseWS } from "./content/houseWalls";
import { hash01 } from "./content/daycycle";
import { DOOR_TILES, SIGNS, WINDOW_FOOT, chimneyPx, type Building } from "./content/town";
import { ALL_BUILDINGS } from "./content/villages";
import type { House, HouseDoor, PropDef, Spot } from "./map";
import type { AreaKit } from "./town";

/** What a room is, before and after anything is put in it. */
export interface RoomSpec {
  /** Floor and wall styles (content/tiles.ts). */
  floor: number; wall: number;
  /** Its light by night. */
  ambient: [number, number, number];
  /** Its lamps and its fire are kept by whoever is in (sim/homes.ts). */
  tended?: boolean;
  dress: (r: Room) => void;
}


/** What a room's `dress` function gets: placement in room coordinates (tile 0,0 is the floor's north-west corner). */
export interface Room {
  k: AreaKit; house: House; building: Building;
  /** The floor: its north-west tile on the map, and its size. */
  rx: number; ry: number; w: number; h: number;
  /** The door's first column in the south wall, and how many it takes. */
  door: number; doorW: number;
  /** A prop standing on tile (cx, cy): centred on it, its foot on the tile's bottom edge. Row -1 is the north wall (wall-mounted things). */
  Q: (kind: string, cx: number, cy: number, o?: Partial<PropDef>) => PropDef;
  /** The same, by its px on the map. */
  P: (kind: string, x: number, y: number, o?: Partial<PropDef>) => PropDef;
  /** A decal at room pixel coordinates (tile * 16). */
  D: (kind: string, cx: number, cy: number, v?: number, w?: number, h?: number) => void;
  /** A standing place for whoever works or drinks here (centre of tile cx, cy), and one by its px on the map. */
  spot: (id: string, kind: Spot["kind"], cx: number, cy: number, facing: Spot["facing"]) => void;
  spotAt: (id: string, kind: Spot["kind"], x: number, y: number, facing: Spot["facing"], on?: { x: number; y: number }) => void;
  /** A stool with the place to sit at it. */
  seat: (id: string, cx: number, cy: number) => void;
  /** A shop counter, with the keeper's place behind it and the customer's in front. */
  counter: (cx: number, cy: number, v: number) => void;
  /** A window in the north wall (0 oak, 1 stone), and the light that falls in through it: the day's by day. */
  window: (cx: number, v?: number) => void;
  /** A fireplace against the north wall, under its chimney breast. */
  hearth: (cx: number) => void;
  /** A tile of wall standing in the room (the end of a partition). */
  wall: (cx: number, cy: number) => void;
}

/** The sky outside, as it comes in by a window or over a sill: the night as authored, daylight by day. */
const SKY: [number, number, number] = [0.5, 0.6, 0.95];

export function raiseHouse(k: AreaKit, zone: string, id: string, b: Building, spec: RoomSpec): Room {
  const { x, y, w, h } = b, south = y + h - 1, street = houseWS(b.wall);
  if (!b.door) throw new Error(`house "${b.id}" has no door`);
  const doorW = DOOR_TILES[b.door.kind ?? "plain"], door = { x: x + b.door.col, y: south, w: doorW };
  if (w < 3 || h < 3 || b.door.col < 1 || b.door.col + doorW > w - 1) throw new Error(`house "${b.id}": its door does not open into its room`);
  // the ring and the floor
  k.rect(x, y, w, h, T.WALL, spec.wall); k.rect(x, south, w, 1, T.WALL, street);
  k.rect(x + 1, y + 1, w - 2, h - 2, T.FLOOR, spec.floor);
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) k.tvar[j * k.w + i] = 0;
  k.rect(door.x, south, doorW, 1, T.DOOR);
  for (const c of b.win ?? []) k.set(x + c, south, T.WINDOW);
  const more = (b.more ?? []).map((d): HouseDoor => {
    if (d.at < 1 || d.at > (d.side === "n" ? w : h) - 2) throw new Error(`house "${b.id}": a door in its corner`);
    return d.side === "n" ? { x: x + d.at, y, w: 1, side: "n" } : { x: d.side === "w" ? x : x + w - 1, y: y + d.at, w: 1, side: d.side };
  });
  for (const d of more) k.set(d.x, d.y, d.side === "n" ? T.DOOR : T.SIDE_DOOR);
  if (b.glass) k.rect(x + b.glass.col, south, b.glass.w, 1, T.GLASS);
  const house: House = {
    id, zone, building: b.id, ...(b.name ? { name: b.name } : {}), x, y, w, h, door, ...(more.length ? { more } : {}), art: ALL_BUILDINGS.findIndex((q) => q.id === b.id), floor: spec.floor, ambient: spec.ambient, ...(spec.tended ? { tended: true } : {}),
  };
  k.houses.push(house);

  const lights0 = k.lights.length, rx = x + 1, ry = y + 1, X = (c: number) => (rx + c) * TS, Y = (r: number) => (ry + r) * TS;
  const P: Room["P"] = (kind, px, py, o = {}) => k.P(kind, px, py, { id: `${id}/${kind}@${Math.floor(px / TS) - rx},${Math.floor((py - 1) / TS) - ry}`, ...o });
  const spotAt: Room["spotAt"] = (name, kind, px, py, facing, on) => { k.spot(name, kind, px, py, facing); Object.assign(k.spots[k.spots.length - 1], { zone: id }, on ? { on } : {}); };
  const sky = (px: number, py: number, rad: number, int: number) => { k.lights.push({ x: px, y: py, rad, col: SKY, int, flick: 0, sky: true }); };
  const room: Room = {
    k, house, building: b, rx, ry, w: w - 2, h: h - 2, door: b.door.col - 1, doorW, P, spotAt,
    // (what is hung on the wall, row -1, hangs at eye level: over the wainscot, not on the skirting)
    Q: (kind, cx, cy, o = {}) => P(kind, X(cx) + 8, cy === -1 ? Y(0) - HOUSE_HANG : Y(cy) + 16, o),
    D: (kind, cx, cy, v = 0, dw, dh) => k.D(kind, X(cx), Y(cy), v, dw, dh),
    spot: (name, kind, cx, cy, facing) => spotAt(name, kind, X(cx) + 8, Y(cy) + 12, facing),
    seat: (name, cx, cy) => { room.Q("stool", cx, cy); spotAt(`seat.${name}`, "seat", X(cx) + 8, Y(cy) + 24, "up"); },
    counter: (cx, cy, v) => {
      room.Q("counter", cx, cy, { v });
      spotAt("keeper", "keeper", X(cx) + 8, Y(cy), "down");
      spotAt("customer", "customer", X(cx) + 8, Y(cy) + 28, "up");
    },
    window: (cx, v = 0) => {
      const c = Math.round(cx);
      k.set(rx + c, y, T.WINDOW);
      room.Q("roomwindow", c, -1.05, { v });
      sky(X(c) + 8, Y(0) + 14, 60, 0.24);
    },
    hearth: (cx) => { room.Q("chimneybreast", cx, -1.12); room.Q("fireplace", cx, 0.55); },
    wall: (cx, cy) => k.set(rx + cx, ry + cy, T.WALL, spec.wall),
  };
  // on the street: its sign, a lamp by the door (a light rune for those who can, a lantern or a torch for the rest, nothing
  // for the poorest), the windows that show a light, and the smoke of its chimney
  const ground = (south + 1) * TS, mid = (door.x + doorW / 2) * TS, rune = b.light === "rune";
  for (const c of b.lit ?? []) P(rune ? "winglow_rune" : "winglow", (x + c) * TS + 8, ground - WINDOW_FOOT, { v: rune ? 1 : 0 });
  if (b.sign) P(b.sign, mid + doorW * 8 + 10, ground - 8, { v: Math.max(0, SIGNS.findIndex(([s]) => s === b.sign)) });
  if (rune) P("rune_sconce", door.x * TS - 7, ground - 10);
  else if (b.interior) P("lantern", door.x * TS - 8, ground - 10);
  else if (b.light === "torch" && hash01(id, 9) < 0.6) P("torch", door.x * TS - 7, ground - 6, { lit: true });
  const stack = chimneyPx(b);
  if (stack) P("chimney", stack.x, stack.y);
  k.spot(`door.${b.id}`, "door", mid, ground + 10, "up");
  k.D(b.interior ? "doormat" : "wear", mid, ground + (b.interior ? 5 : 7), 0, ...(b.interior ? [] : [28, 16]));
  // the sky leaks a little way in under the door, and by the windows on the street
  sky(mid, south * TS - 4, 40, 0.22);
  for (const c of b.win ?? []) sky((x + c) * TS + 8, south * TS - 8, 48, 0.2);
  if (b.glass) for (let c = 1; c < b.glass.w; c += 3) sky((x + b.glass.col + c) * TS, south * TS - 8, 64, 0.26);
  room.spotAt("door", "door", mid, south * TS - 3, "up");
  spec.dress(room);
  // (a lamp on a wall lights the side it hangs on: its light starts from the ground in front of it, not from inside the wall)
  for (const l of k.lights.slice(lights0)) l.y = l.y >= south * TS ? Math.max(l.y, ground + 2) : Math.max(l.y, ry * TS + 2);
  return room;
}

/** Ambient light of a room by night: runes, or fire. */
export const ROOM_NIGHT = { rich: [0.3, 0.33, 0.4], plain: [0.3, 0.25, 0.22] } as const satisfies Record<string, readonly [number, number, number]>;
/** Is a wall style stone (its windows are set in stone, not oak)? */
export const stoneWall = (ws: number) => ws === WS.STONE || ws === WS.RUBBLE;
