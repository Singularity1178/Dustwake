// Ground laid as it is dug (src/game/ground.ts, world/area.ts: layAround): a level as wide as the land costs what has been
// opened of it, and is the same ground whoever opens it and in whatever order. docs/world/levels.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksIn } from "../src/game/core/blocks";
import { UNDER1_ID, UNDER2_ID } from "../src/game/content/levels";
import { lodeAt } from "../src/game/content/geology";
import { HW } from "../src/game/content/halls";
import { T } from "../src/game/content/tiles";
import { AREAS } from "../src/game/world/areas";
import { Area } from "../src/game/world/area";
import { getArea } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import { newWorld } from "./helpers";

const WIDE = [UNDER1_ID, UNDER2_ID];

test("nothing is laid until somebody digs, and then only the ground round them", () => {
  const a = new Area(AREAS[UNDER1_ID]()), g = a.base.ground!;
  const built = g.laid.size;
  assert.ok(built > 0 && built < 20, `the ground the dungeon stands in, and no more: ${built} blocks`);
  a.setTile(1000, 1000, T.FLOOR);
  assert.ok(g.laid.size - built >= 4 && g.laid.size - built <= 9, `${g.laid.size - built} blocks of ${g.across * g.down}`);
  let lodes = 0;
  for (let y = 960; y < 1040; y++) for (let x = 960; x < 1040; x++) { const i = y * a.w + x; if (x !== 1000 || y !== 1000) assert.equal(a.grid[i], T.WALL); assert.equal(a.style[i], HW.ROCK); if (lodeAt(a.tvar[i])) lodes++; }
  assert.ok(lodes > 60, `${lodes} tiles of it hold something`);
  const n = g.laid.size;
  a.setTile(1001, 1000, T.FLOOR);
  assert.equal(g.laid.size, n, "the next blow lays nothing new");
});

test("the same ground whichever end it is opened from", () => {
  for (const id of WIDE) {
    const a = AREAS[id](), b = AREAS[id](), blocks = blocksIn(a.ground!, 300, 300, 800, 600);
    const put = (d: typeof a, list: number[]) => list.flatMap((k) => d.ground!.lay(k).props.map((p) => p.id)).sort();
    assert.deepEqual(put(a, blocks), put(b, [...blocks].reverse()), id);
    for (let y = 300; y < 600; y++) for (let x = 300; x < 800; x++) { const i = y * a.w + x; if (a.grid[i] !== b.grid[i] || a.tvar[i] !== b.tvar[i] || a.style[i] !== b.style[i]) assert.fail(`${id} ${x},${y}`); }
  }
});

test("a save says which ground was laid and what was dug in it, and nothing else", () => {
  const w = newWorld();
  for (const id of WIDE) { const a = getArea(w, id); a.setTile(700, 500, T.FLOOR); a.setTile(699, 500, T.FLOOR); }
  const s = serialize(w), b = deserialize(JSON.parse(JSON.stringify(s)));
  for (const id of WIDE) {
    assert.equal(s.areas[id].tiles.length, 2, id);
    const a = getArea(w, id), c = getArea(b, id);
    assert.deepEqual([...c.base.ground!.laid].sort(), [...a.base.ground!.laid].sort());
    assert.deepEqual(c.props.map((p) => p.id).sort(), a.props.map((p) => p.id).sort());
    assert.equal(Buffer.compare(Buffer.from(c.grid), Buffer.from(a.grid)), 0);
  }
  assert.deepEqual(serialize(b).areas, s.areas);
});
