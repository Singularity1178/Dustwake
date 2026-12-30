// The top of a one-tile wall (content/tiles.ts: wallRises), which stands over the ground behind it: which walls have one,
// that it is the ground's own bake whatever chunk it falls in, that digging re-bakes it, and that the light, the fog and
// what lies on the ground all know of it. docs/view/rendering.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installRasterCanvas, type RasterCanvas } from "./support/rasterCanvas";
installRasterCanvas();
import { T, TS, WS, WALL_RISE, wallRises } from "../src/game/content/tiles";
import { HF, HW } from "../src/game/content/halls";
import { roomPix, wallPix } from "../src/game/art/rooms";
import { bakeRegion } from "../src/game/art/tiles";
import { makeCanvas } from "../src/game/util";
import { Sight, CELL } from "../src/game/view/discoveryFog";
import { restSpot } from "../src/game/view/toss";

const map = (rows: string[]) => {
  const flat = [...rows.join("")];
  return { w: rows[0].length, h: rows.length, grid: Uint8Array.from(flat, (c) => (c === "#" ? T.WALL : c === "t" ? T.THICKET : T.FLOOR)), style: Uint8Array.from(flat, (c) => (c === "#" ? HW.ROUGH : HF.DUG)), decals: [] };
};
const risen = (rows: string[]) => { const m = map(rows); return rows.map((r, y) => [...r].map((_, x) => (wallRises(m, x, y) ? "^" : ".")).join("")); };
const pixels = (m: ReturnType<typeof map>, cut = m.h) => {
  const { c, ctx } = makeCanvas(m.w * TS, m.h * TS);
  if (cut < m.h) bakeRegion(ctx, m, 0, cut, m.w - 1, m.h - 1);
  bakeRegion(ctx, m, 0, 0, m.w - 1, cut - 1);
  return (c as unknown as RasterCanvas).pixels();
};

test("a wall one tile deep rises, and one that has a tile behind it for its top does not", () => {
  assert.deepEqual(risen([".......", ".......", ".###.#.", "...#...", "......."]), [".......", ".......", ".^^^.^.", ".......", "......."]);
  assert.deepEqual(risen(["....", ".##.", ".##.", "...."]), ["....", "....", "....", "...."]);
  assert.deepEqual(risen(["####", "....", "####", "####"]), ["....", "....", "....", "...."], "nor the near side of a room cut in rock");
  assert.deepEqual(risen(["ttt", "###", "..."]), ["...", "...", "..."]);
});

test("a room of thin walls rises at its corners too, and not where its sides run on", () => {
  assert.deepEqual(risen([".....", ".###.", ".#.#.", ".#.#.", ".###.", "....."]), [".....", ".^^^.", ".....", ".....", "..^..", "....."]);
});

test("its top covers the ground behind and nothing past it, the same whatever is baked with it", () => {
  const rows = [".....", ".....", ".###.", "....."], bare = pixels(map(rows.map((r) => r.replace(/#/g, ".")))), whole = pixels(map(rows));
  const same = (x: number, y: number) => [0, 1, 2].every((k) => whole[(y * 5 * TS + x) * 4 + k] === bare[(y * 5 * TS + x) * 4 + k]);
  let covered = 0;
  for (let y = 0; y < 2 * TS; y++) for (let x = 0; x < 5 * TS; x++) {
    const under = x >= TS && x < 4 * TS && y >= 2 * TS - WALL_RISE;
    if (!under) assert.ok(same(x, y), `ground at ${x},${y}`); else if (!same(x, y)) covered++;
  }
  assert.ok(covered > 3 * TS * WALL_RISE * 0.95);
  assert.deepEqual(pixels(map(rows), 2), whole, "a chunk's edge along the foot of the top");
});

test("the fog takes the top for rock: seen from the front, it shows, though what is behind it is unseen", () => {
  const m = map(["########", "#......#", "#......#", "########", "#......#", "#......#", "########"].map((r, y) => (y === 3 ? "########" : r)));
  const seen = Uint8Array.from(m.grid, (t, i) => (t === T.FLOOR && i >= 4 * m.w ? 1 : 0)), s = new Sight(m.w, m.h, m.grid, seen);
  const at = (y: number) => s.now[Math.floor(y / CELL) * s.cw + Math.floor((3 * TS + 8) / CELL)];
  assert.ok(at(3 * TS - 2) > 0.8, `the top by its face: ${at(3 * TS - 2)}`);
  assert.equal(at(2 * TS + 1), 0, "the ground behind");
});

test("what lies behind a one-tile wall is drawn where it can be seen", () => {
  const m = map(["...", "...", "###", "..."]), l = { id: "a", item: "stone", x: 24, y: 26, taken: false } as never;
  assert.ok(restSpot(l, m).y + 2 <= 2 * TS - WALL_RISE);
  assert.deepEqual(restSpot(l, map(["...", "...", "...", "..."])), { x: 24, y: 26 });
});

test("indoors too, a wall one tile deep has a face, and a lone one a top", () => {
  const m = map([".....", ".....", ".#.#.", "...#.", "....."]);
  m.style = m.style.map((s, i) => (m.grid[i] === T.WALL ? WS.PLASTER : s));
  assert.deepEqual(roomPix(m, 1, 2, 6, 9), wallPix(WS.PLASTER, TS + 6, TS + 9), "a lone wall");
  assert.deepEqual(roomPix(m, 3, 3, 6, 9), wallPix(WS.PLASTER, 3 * TS + 6, TS + 9), "the end of a partition");
  assert.notDeepEqual(roomPix(m, 3, 2, 6, 9), wallPix(WS.PLASTER, 3 * TS + 6, TS + 9), "and the rest of it is seen from above");
  assert.ok(wallRises(m, 1, 2) && !wallRises(m, 3, 2));
});
