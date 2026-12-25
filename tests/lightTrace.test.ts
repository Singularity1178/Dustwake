// The trace of a light through the walls (light.ts: computeVis): how much of each tile it lights, not whether its middle
// is lit, so the edge of a carried light slides over the floor as it passes a pillar or a doorway; a wall is lit on the
// side that faces the light, and so is the corner where two lit walls meet; nothing shines through; and what the
// golem's scan sees by its glow (lightReaches) stays a plain yes or no.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeVis, followLight, lightReaches, makeLight, lightOpts, Lighting, type Light } from "../src/game/light";
import { T, TS } from "../src/game/content/tiles";

/** A map from rows of text: "#" wall, "o" pillar, "." floor. */
function map(rows: string[]) {
  const w = rows[0].length, h = rows.length, grid = new Uint8Array(w * h);
  rows.forEach((r, y) => [...r].forEach((c, x) => { grid[y * w + x] = c === "#" ? T.WALL : c === "o" ? T.PILLAR : T.FLOOR; }));
  return { grid, w, h, tvar: new Uint8Array(w * h) };
}
const at = (L: Light, tx: number, ty: number) => L.vis[(ty - L.oy) * L.n + tx - L.ox];
const glow = (x: number, y: number, rad = 108) => makeLight(x, y, rad, [1, 1, 1], 1, 0);
const mid = (t: number) => t * TS + 8;

const ROOM = map([
  "################",
  "#..............#",
  "#..............#",
  "#......o.......#",
  "#..............#",
  "#..............#",
  "#######.########",
  "#..............#",
  "#..............#",
  "################",
]);

test("open floor in reach is fully lit, and off the map there is nothing", () => {
  const open = map(Array(20).fill(".".repeat(20)));
  const F = glow(mid(3), mid(3));
  computeVis(F, open);
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) assert.equal(at(F, x, y), 1);
  assert.equal(at(F, -1, 3), 0);
  // with a pillar about, the floor it does not stand in front of is as bright
  const L = glow(mid(3), mid(3));
  computeVis(L, ROOM);
  for (const [x, y] of [[1, 1], [3, 3], [5, 3], [3, 5], [7, 1]]) assert.ok(at(L, x, y) > 0.99, `${x}, ${y}: ${at(L, x, y)}`);
});

test("walls stop the light: dark behind a pillar and in the next room, but for what comes through the door", () => {
  const L = glow(mid(5), mid(3));
  computeVis(L, ROOM);
  assert.ok(at(L, 9, 3) < 0.05, `behind the pillar (${at(L, 9, 3)})`);
  assert.equal(at(L, 2, 8), 0, "the next room");
  assert.ok(at(L, 8, 7) > 0.05, "the light through its door");
  assert.equal(at(L, 5, 7), 0, "behind the wall");
});

test("a wall is lit on the side that faces the light, whatever the angle, the corner with it, and not the one behind", () => {
  const L = glow(mid(3), mid(2));
  computeVis(L, ROOM);
  for (let x = 1; x < 7; x++) assert.ok(at(L, x, 0) > 0.95, `the north wall at ${x}: ${at(L, x, 0)}`);
  for (let y = 1; y < 5; y++) assert.ok(at(L, 0, y) > 0.95, `the west wall at ${y}: ${at(L, 0, y)}`);
  assert.ok(at(L, 0, 0) > 0.95, "the inner corner");
  const thick = map(["......", "......", "######", "######", "......"]), M = glow(mid(2), mid(0));
  computeVis(M, thick);
  assert.ok(at(M, 2, 2) > 0.95);
  assert.equal(at(M, 2, 3), 0, "the wall behind the wall");
  assert.equal(at(M, 2, 4), 0);
});

test("a light set in a wall shines out of it, and one hard up against a wall does not leak through", () => {
  const L = glow(mid(4), 10, 80);
  computeVis(L, ROOM);
  assert.ok(at(L, 4, 1) > 0.95 && at(L, 4, 3) > 0.95);
  const M = glow(mid(4), 6 * TS - 1, 80);
  computeVis(M, ROOM);
  for (let x = 2; x < 6; x++) assert.equal(at(M, x, 7), 0, `through the wall at ${x}`);
});

test("a carried light slides past a pillar and a doorway: no tile goes on or off between two steps", () => {
  // (one ray to each tile's middle turned whole tiles from 0 to 1 in a single px)
  for (const [what, y] of [["the pillar", mid(4)], ["the doorway and along the wall", mid(5)]] as const) {
    const L = glow(mid(2), y);
    let was: Map<number, number> | null = null, worst = 0;
    for (let x = mid(2); x <= mid(12); x++) {
      L.x = x;
      computeVis(L, ROOM);
      const now = new Map<number, number>();
      for (let ty = 0; ty < 10; ty++) for (let tx = 0; tx < 16; tx++) if (Math.hypot(mid(tx) - L.x, mid(ty) - L.y) < 90) now.set(ty * 16 + tx, at(L, tx, ty));
      if (was) for (const [k, v] of now) { const o = was.get(k); if (o !== undefined) worst = Math.max(worst, Math.abs(v - o)); }
      was = now;
    }
    assert.ok(worst < 0.25, `past ${what}: a tile changed by ${worst.toFixed(2)} in one px`);
  }
});

test("followLight keeps up with a light px by px, and traces nothing while it stands", () => {
  const L = glow(mid(3), mid(3));
  followLight(L, ROOM);
  assert.ok(L.n > 0);
  const v = L.ver;
  followLight(L, ROOM); L.x += 0.4; followLight(L, ROOM);
  assert.equal(L.ver, v, "it has not moved");
  L.x += 0.4; followLight(L, ROOM);
  assert.equal(L.ver, v + 1);
  const M = glow(L.x, L.y);
  computeVis(M, ROOM);
  assert.deepEqual(L.vis, M.vis, "the trace is of where it is now");
});

test("the scan's line of sight is yes or no, with or without soft blocking", () => {
  const L = glow(mid(5), mid(3));
  for (const soft of [false, true]) {
    lightOpts.soft = soft;
    assert.equal(lightReaches(L, ROOM, 3, 3), true);
    assert.equal(lightReaches(L, ROOM, 7, 3), true, "the pillar itself is seen");
    assert.equal(lightReaches(L, ROOM, 9, 3), false, "what is behind it is not");
    assert.equal(lightReaches(L, ROOM, 5, 0), true, "a wall that faces it");
    assert.equal(lightReaches(L, ROOM, 5, 7), false, "past the wall");
    assert.equal(lightReaches(L, ROOM, 14, 3), false, "out of its reach");
    assert.equal(lightReaches(L, ROOM, -1, 3), false);
  }
  lightOpts.soft = false;
});

test("a light that is out, or has never been traced, lights nothing", () => {
  const lit = new Lighting(64, 64), L = glow(32, 32, 40);
  lit.accumulate([L], 0, 0);
  assert.equal(lit.ar.reduce((a, b) => a + b, 0), 0, "never traced");
  computeVis(L, ROOM);
  lit.accumulate([L], 0, 0);
  assert.ok(lit.ar.reduce((a, b) => a + b, 0) > 10);
  L.on = false;
  lit.accumulate([L], 0, 0);
  assert.equal(lit.ar.reduce((a, b) => a + b, 0), 0, "out");
});
