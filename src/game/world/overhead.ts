// What is over a place underground (pure; no DOM): the room of the halls, or the place on the surface, that stands straight
// above it. Levels are 1:1 (content/levels.ts), so this is only a look at the same tile a floor or two up; it is what lets a
// golem that has tunnelled for an hour know that it is under Westwake.
import { above } from "../content/levels";
import { TS } from "../content/tiles";
import type { Area } from "./area";
import type { World } from "./world";
import { knownAt } from "./discovery";
import { zoneAt } from "./zones";

/** "THE MANA RESERVE", "WESTWAKE"; null under nothing that has a name, or that the golem has never been to. */
export function overhead(w: World, area: Area, x: number, y: number): string | null {
  for (let at = above(area.id, Math.floor(x / TS), Math.floor(y / TS)); at; at = above(at.area, at.tx, at.ty)) {
    const over = w.areas.get(at.area);
    if (!over) continue;
    const { tx, ty } = at, room = over.base.rooms.find((r) => tx >= r.x && ty >= r.y && tx < r.x + r.w && ty < r.y + r.h);
    const px = tx * TS + 8, py = ty * TS + 8, name = room ? `THE ${room.name.replace(/^THE /, "")}` : zoneAt(over, px, py)?.name;
    if (name && knownAt(w, over, px, py)) return name;
  }
  return null;
}
