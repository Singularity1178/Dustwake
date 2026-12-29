// The hole in the north country where the roof of the old quarry's last chamber fell in (content/quarry.ts: SINK), set down on
// the finished overworld as the camps are (goblinCamp.ts). Pure and deterministic; no DOM.
//
// It is where it is because of what is under it: the chamber lies forty tiles north of the ruins and two floors down, and
// this is straight above it, to the pixel. Nobody has marked it, and nothing leads to it. The wood has closed in round it.
import { SINK, SINK_PX, WAY } from "./content/quarry";
import { FS, T, TS } from "./content/tiles";
import { hash2 } from "./core/rng";
import { vnoise } from "./surface";
import type { AreaData } from "./map";

/** Whatever the country grew there went down with it. */
const COUNTRY = /^(northland|southland|westland|eastland|wolds)\//;
const GROWTH = new Set(["shade", "roots", "leaves", "tuft", "flowers", "wildflowers", "mosspatch", "weeds", "puddle"]);
/** The hole's middle, and how far from it the ground was stripped (tiles). */
const MID = { x: SINK_PX.x, y: SINK_PX.y - 34 }, CLEAR = 5.4;

export function openSinkhole(d: AreaData): AreaData {
  const away = (x: number, y: number) => Math.hypot((x - MID.x) / TS, (y - MID.y) / TS / 0.8);
  d.props = d.props.filter((p) => !COUNTRY.test(p.id) || away(p.x, p.y) > CLEAR);
  d.decals = d.decals.filter((c) => !GROWTH.has(c.kind) || away(c.x, c.y) > CLEAR - 0.6);
  const tx = Math.floor(MID.x / TS), ty = Math.floor(MID.y / TS);
  for (let y = ty - 7; y <= ty + 7; y++) for (let x = tx - 8; x <= tx + 8; x++) {
    const i = y * d.w + x, r = away(x * TS + 8, y * TS + 8) + 1.6 * (vnoise(x, y, 3, 733) - 0.5);
    if (r > CLEAR + 0.4) continue;
    d.grid[i] = d.plan[i] = T.FLOOR;
    if (r < CLEAR - 0.6) d.style[i] = r < 4.2 || y > ty + 2 ? FS.EARTH : FS.DIRT;
  }
  d.props.push({ id: SINK.prop, kind: "sinkhole", x: SINK_PX.x, y: SINK_PX.y, v: 0 });
  // stones and turf along the lip
  for (let k = 0; k < 16; k++) {
    const a = -0.25 * Math.PI + (k / 16) * 1.5 * Math.PI + Math.PI * 0.75, r = 3.9 + 0.8 * hash2(k, 3, 735);
    d.decals.push({ kind: ["pebbles", "tuft", "earthspill", "stones"][k % 4], x: Math.round(MID.x + Math.cos(a) * r * TS), y: Math.round(MID.y + Math.sin(a) * r * TS * 0.8), v: k % 3 });
  }
  (d.portals ??= []).push(WAY.sinkDown);
  return d;
}
