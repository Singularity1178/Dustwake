// Fireflies keep to a few pockets of soft ground (view/fireflies.ts): sparse, stable, never over stone or road.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TS, T, FS } from "../src/game/content/tiles";
import { createWorld, getArea } from "../src/game/world/world";
import { FIREFLY_CELL, fireflyPocketAt, fireflyPockets } from "../src/game/view/fireflies";
import { OVERWORLD_ID } from "../src/game/content/places";

const area = () => getArea(createWorld(3), OVERWORLD_ID);

test("pockets are sparse: most of the land has none", () => {
  const a = area(), cols = Math.floor((a.w * TS) / FIREFLY_CELL), rows = Math.floor((a.h * TS) / FIREFLY_CELL);
  let n = 0;
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) if (fireflyPocketAt(a, cx, cy)) n++;
  assert.ok(n > 0, "there are some pockets");
  assert.ok(n / (cols * rows) < 0.1, `under one cell in ten holds a pocket (${n} of ${cols * rows})`);
});

test("a pocket is stable and sits on soft, open ground", () => {
  const a = area(), cols = Math.floor((a.w * TS) / FIREFLY_CELL), rows = Math.floor((a.h * TS) / FIREFLY_CELL);
  const soft = new Set<number>([FS.GRASS, FS.MOSS, FS.LEAF, FS.MUD]);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const p = fireflyPocketAt(a, cx, cy), q = fireflyPocketAt(a, cx, cy);
    assert.deepEqual(p, q, "the same place gives the same pocket");
    if (!p) continue;
    const tx = Math.floor(p.x / TS), ty = Math.floor(p.y / TS);
    assert.equal(a.tile(tx, ty), T.FLOOR);
    assert.ok(soft.has(a.style[ty * a.w + tx]));
  }
});

test("a view finds the pockets near it, and a whole screen rarely holds more than a couple", () => {
  const a = area();
  let most = 0, views = 0, crowded = 0;
  for (let x = 0; x + 480 < a.w * TS; x += 240) for (let y = 0; y + 270 < a.h * TS; y += 240) {
    const n = fireflyPockets(a, x, y, x + 480, y + 270).length;
    most = Math.max(most, n); views++;
    if (n > 2) crowded++;
  }
  assert.ok(most <= 6, `at most a few pockets in one view, over a whole empire of them (${most})`);
  assert.ok(crowded < views * 0.05, `more than a couple is rare (${crowded} of ${views} views)`);
});
