// Which room goes in which building (pure): the shops', workshops' and civic rooms by the building's own row
// (townInteriors.ts), everybody else's by who lives there (homeInteriors.ts). `raise` puts a building up on a map being
// built, with its room in it (raiseHouse.ts); the town's and the villages' builders put up everything that has a door
// with this.
import { homeAt, roomBehind } from "./content/homes";
import type { Building } from "./content/town";
import { homeRoom } from "./homeInteriors";
import { raiseHouse, type Room, type RoomSpec } from "./raiseHouse";
import { roomOfBuilding } from "./townInteriors";
import type { AreaKit } from "./town";

/** The room of a building of a zone, or undefined if there is none (a tower, a shed with no walls to speak of). */
export function roomSpecOf(b: Building, zone: string): RoomSpec | undefined {
  const home = homeAt(zone, `door.${b.id}`);
  return roomOfBuilding(b) ?? (home && homeRoom(home));
}

export function raise(k: AreaKit, zone: string, b: Building): Room | null {
  const spec = roomSpecOf(b, zone), id = roomBehind(b, zone);
  return spec && id ? raiseHouse(k, zone, id, b, spec) : null;
}
