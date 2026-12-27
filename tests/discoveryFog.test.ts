// The discovery fog: what the golem has seen on screen is remembered, saved, and everything else in the halls is hidden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newWorld } from "./helpers";
import { currentArea, player, type World } from "../src/game/world/world";
import { exploreFrom } from "../src/game/sim/explore";
import { hiddenAt, fogArea, paintFog } from "../src/game/view/discoveryFog";
import { deserialize, serialize } from "../src/game/world/save";
import { TS, T } from "../src/game/content/tiles";

/** Look from the middle of tile (tx, ty) with a screen of 640 x 360 px (the widest zoom) round it. */
function look(w: World, tx: number, ty: number) {
  const x = tx * TS + 8, y = ty * TS + 8;
  exploreFrom(w, currentArea(w), x, y, x - 320, y - 180, x + 320, y + 180);
}
const hidden = (w: World, tx: number, ty: number) => hiddenAt(w, currentArea(w), tx * TS + 8, ty * TS + 8);
/** Is every floor tile of the box in sight's memory, or (all: false) every one hidden? */
function floorIs(w: World, [x0, y0, x1, y1]: number[], shown: boolean) {
  const a = currentArea(w);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (a.tile(x, y) === T.FLOOR) assert.equal(!hidden(w, x, y), shown, `tile ${x},${y}`);
}
const ARTIFICERY = [5, 56, 17, 65], CHAPEL = [21, 67, 30, 73];

test("a new game shows the room the golem wakes in, and not the rooms it has no line to", () => {
  const w = newWorld(), p = player(w);
  look(w, Math.floor(p.x / TS), Math.floor((p.y - 3) / TS));
  floorIs(w, ARTIFICERY, true);
  floorIs(w, CHAPEL, false);
});

test("a room once seen stays seen after the golem has gone elsewhere", () => {
  const w = newWorld();
  look(w, 10, 58);
  look(w, 25, 70);
  look(w, 10, 58);
  floorIs(w, ARTIFICERY, true);
  assert.equal(hidden(w, 25, 70), false);
});

test("sight stops at the edge of the screen", () => {
  const w = newWorld(), x = 10 * TS + 8, y = 58 * TS + 8;
  exploreFrom(w, currentArea(w), x, y, x - 32, y - 32, x + 32, y + 32);
  assert.equal(hidden(w, 10, 58), false);
  assert.equal(hidden(w, 15, 58), true);
});

test("what was seen is saved, and only the halls are ever fogged", () => {
  const w = newWorld();
  look(w, 10, 58);
  const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.deepEqual(back.explored.get("dungeon"), w.explored.get("dungeon"));
  assert.equal(fogArea("dungeon"), true);
  assert.equal(fogArea("surface"), false);
});

test("the soft edge never thins the fog over unseen ground, and stays within a tile of it", () => {
  const cells = 24, data = new Uint8ClampedArray(cells * cells * 4);
  // three tiles square, the left column unseen
  for (const t of [0, 1.7, 42]) {
    paintFog(data, cells, cells, 0, 0, t, (tx) => tx < 1);
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < 8; x++) assert.deepEqual([...data.slice((y * cells + x) * 4, (y * cells + x) * 4 + 4)], [0, 0, 0, 255]);
      for (let x = 16; x < cells; x++) assert.equal(data[(y * cells + x) * 4 + 3], 0);
    }
  }
});
