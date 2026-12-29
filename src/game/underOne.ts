// Underground floor 1: the ground under the whole land, and the dungeon in it (docs/world/levels.md). Pure; no DOM.
//
// It is one map, as wide as the surface and tile for tile under it. The dungeon is drawn on a sheet of its own (map.ts:
// buildDungeon), as every place is, and set down here where it lies, under the ruins. Round it is rock like any other: a wall
// of the dungeon can be dug out through, and a tunnel from anywhere can come in through one. Only the ground the dungeon
// stands in is laid here; the rest is laid as somebody digs toward it (ground.ts).
import { DUNGEON_AT, HALLS_AT } from "./content/geography";
import { DUNGEON_RECT, LEVELS, UNDER1_ID } from "./content/levels";
import { T, TS } from "./content/tiles";
import { blocksIn } from "./core/blocks";
import { makeGround } from "./ground";
import { buildDungeon, type AreaData } from "./map";

export const UNDER1_SEED = 10260;
/** The zone of the floor that is the dungeon (world/zones.ts). */
export const DUNGEON_ZONE = "dungeon";
/** How thick the dungeon's masonry is (tiles): further than this from any room or passage it is the rock it was cut in. */
const MASONRY = 2;

export function buildUnderOne(): AreaData {
  const { w: W, h: H } = LEVELS[UNDER1_ID], n = W * H, d = buildDungeon(), R = DUNGEON_RECT;
  const grid = new Uint8Array(n), style = new Uint8Array(n), tvar = new Uint8Array(n);
  const ground = makeGround({ w: W, h: H, grid, style, tvar }, { seed: UNDER1_SEED });
  for (const b of blocksIn(ground, R.x - 2, R.y - 2, R.x + R.w + 1, R.y + R.h + 1)) ground.lay(b);

  // what was built, and the masonry round it. The rest of the sheet is rock, with whatever is in it
  const built = new Uint8Array(d.w * d.h);
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
    if (d.grid[y * d.w + x] === T.WALL && d.plan[y * d.w + x] === T.WALL) continue;
    for (let j = Math.max(0, y - MASONRY); j <= Math.min(d.h - 1, y + MASONRY); j++) for (let i = Math.max(0, x - MASONRY); i <= Math.min(d.w - 1, x + MASONRY); i++) built[j * d.w + i] = 1;
  }
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
    const i = y * d.w + x, j = (y + R.y) * W + x + R.x;
    if (!built[i]) continue;
    grid[j] = d.grid[i]; style[j] = d.style[i]; tvar[j] = d.tvar[i];
  }

  const ox = DUNGEON_AT.x * TS, oy = DUNGEON_AT.y * TS;
  const px = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x + ox, y: p.y + oy });
  const tiles = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x + DUNGEON_AT.x, y: p.y + DUNGEON_AT.y });
  const start = px(d.start);
  return {
    // (the plan as it was drawn up is the drawing's: screens/schematic.ts. A second grid of all this land would hold nothing else)
    ...d, id: UNDER1_ID, w: W, h: H, grid, plan: grid, style, tvar, ground, start,
    // (the halls' paving is set out from their own corner)
    artAt: { x: HALLS_AT.x, y: HALLS_AT.y },
    rooms: d.rooms.map(tiles), exits: d.exits.map(tiles), deepFalls: d.deepFalls?.map(tiles),
    props: d.props.map(px), decals: d.decals.map(px), lights: d.lights.map(px), loose: d.loose.map(px), drips: d.drips.map(px),
    npcs: d.npcs?.map(px), spots: d.spots?.map(px), ritual: px(d.ritual!),
    portals: d.portals?.map((p) => ({ ...px(p), ...(p.arrive ? { arrive: px(p.arrive) } : {}) })),
    zones: [{
      id: DUNGEON_ZONE, name: "DUNGEON", label: "THE DUNGEON", kind: "wild", wake: "bubble", ids: "",
      x: R.x, y: R.y, w: R.w, h: R.h, ox, oy, anchor: { ...start },
    }],
  };
}
