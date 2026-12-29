// The discovery fog: what the golem has seen on screen is remembered, saved, and everything else in the halls is hidden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newWorld } from "./helpers";
import { currentArea, player, type World } from "../src/game/world/world";
import { exploreFrom } from "../src/game/sim/explore";
import { hiddenAt, fogArea, Sight, CELL, SURE } from "../src/game/view/discoveryFog";
import { deserialize, serialize } from "../src/game/world/save";
import { TS, T } from "../src/game/content/tiles";
import { DX, DY, dpx, dt } from "./support/dungeon";

/** Look from the middle of tile (tx, ty) with a screen of 640 x 360 px (the widest zoom) round it. */
function look(w: World, tx: number, ty: number) {
  const { x, y } = dpx(tx, ty);
  exploreFrom(w, currentArea(w), x, y, x - 320, y - 180, x + 320, y + 180);
}
/** (Tiles here are those of the dungeon's drawing.) */
const hidden = (w: World, tx: number, ty: number) => { const p = dpx(tx, ty); return hiddenAt(w, currentArea(w), p.x, p.y); };
/** Is every floor tile of the box in sight's memory, or (all: false) every one hidden? */
function floorIs(w: World, [x0, y0, x1, y1]: number[], shown: boolean) {
  const a = currentArea(w);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (a.tile(...dt(x, y)) === T.FLOOR) assert.equal(!hidden(w, x, y), shown, `tile ${x},${y}`);
}
const ARTIFICERY = [5, 56, 17, 65], CHAPEL = [21, 67, 30, 73];

test("a new game shows the room the golem wakes in, and not the rooms it has no line to", () => {
  const w = newWorld(), p = player(w);
  look(w, Math.floor(p.x / TS) - DX, Math.floor((p.y - 3) / TS) - DY);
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
  const w = newWorld(), { x, y } = dpx(10, 58);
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
  assert.equal(fogArea("under2"), true, "the floor under the halls is as dark");
  assert.equal(fogArea("surface"), false);
});

/** A little map: "." open and seen, "?" open and unseen, "#" rock. */
function sight(rows: string[]) {
  const flat = rows.join(""), grid = [...flat].map((c) => (c === "#" ? T.WALL : T.FLOOR)), seen = Uint8Array.from(flat, (c) => (c === "." ? 1 : 0));
  const s = new Sight(rows[0].length, rows.length, grid, seen);
  /** How well the px (x, y) of tile (tx, ty) is seen. */
  const at = (tx: number, ty: number, x = 8, y = 8) => s.now[Math.floor((ty * TS + y) / CELL) * s.cw + Math.floor((tx * TS + x) / CELL)];
  return { s, at, grid, seen };
}
const row = (l: number, mid: string, r: number) => "#".repeat(l) + mid + "#".repeat(r);
/** A seen room and an unseen one, `thick` tiles of rock apart, in the middle of a mass of rock. */
const rooms = (thick: number) => Array.from({ length: 20 }, (_, y) => (y < 7 || y > 12 ? row(26 + thick, "", 0) : row(8, "....." + "#".repeat(thick) + "?????", 8)));

test("a seen room is clear to its very walls, whatever lies unseen behind them", () => {
  for (const thick of [1, 2, 4]) {
    const { at } = sight(rooms(thick));
    for (let y = 7; y <= 12; y++) for (let x = 8; x <= 12; x++) assert.ok(at(x, y) > 0.99, `floor ${x},${y}`);
    // the wall's face over the room, and the edge of the rock down its far side, toward the unseen room
    assert.ok(at(10, 6, 8, 2) > 0.99);
    assert.ok(at(13, 9, 2) > 0.9, `coping, ${thick} thick: ${at(13, 9, 2)}`);
  }
});

test("an unseen room is pure black, and leaves no mark in the rock round it", () => {
  for (const thick of [1, 2, 4]) {
    const { at } = sight(rooms(thick)), x0 = 13 + thick;
    for (let y = 7; y <= 12; y++) for (let x = x0; x < x0 + 5; x++) for (const p of [1, 8, 15]) assert.equal(at(x, y, p), 0);
    assert.ok(at(x0 - 1, 9, 14) < 0.01, "the edge of the rock on its side");
    assert.equal(at(x0 + 3, 6), 0); // the face of its wall
  }
});

test("rock shows round a seen room and is lost in the dark further in, with no step on the way", () => {
  const { at } = sight(rooms(4));
  assert.ok(at(6, 9) > 0.5 && at(6, 9) < 1);
  assert.ok(at(1, 9) < 0.02);
  for (let x = 1 * TS; x < 9 * TS; x += CELL) assert.ok(at(0, 9, x + CELL) - at(0, 9, x) < 0.12 && at(0, 9, x + CELL) >= at(0, 9, x) - 1e-6, `at ${x} px`);
});

test("in one room, seen ground fades smoothly to black where the unseen begins", () => {
  const { at } = sight(Array.from({ length: 12 }, () => "........????????"));
  assert.ok(at(5, 6) > 0.99);
  assert.ok(at(8, 6, 1) < 0.15);
  assert.equal(at(9, 6), 0);
  for (let x = 0; x < 15 * TS; x += CELL) assert.ok(at(0, 6, x) - at(0, 6, x + CELL) < 0.3, `at ${x} px`);
});

test("a discovery eases in, nearest first, and settles; what was known is there at once", () => {
  const { s, at, grid, seen } = sight(Array.from({ length: 12 }, () => "........????????????????????????"));
  const all = seen.slice().fill(1), step = () => s.update(grid, all, 1 / 60, 7 * TS, 6 * TS);
  let last = at(16, 6), most = 0;
  for (let i = 0; i < 20; i++) { step(); most = Math.max(most, at(16, 6) - last); last = at(16, 6); }
  assert.ok(most < 0.06, `largest step in a frame: ${most}`);
  assert.ok(last > 0.05 && last < 0.9, `a third of a second in: ${last}`);
  assert.ok(at(11, 6) > at(28, 6));
  for (let i = 0; i < 400; i++) step();
  assert.equal(at(28, 6), 1);
  assert.deepEqual(s.to, sight(Array.from({ length: 12 }, () => ".".repeat(32))).s.to, "worked out piecemeal, it comes to the same");
  assert.equal(step(), null, "a still fog is not redrawn");
});

test("painted a change at a time, the picture is the one painted whole, with a value for every pixel", () => {
  const { s, grid, seen } = sight(rooms(2)), W = s.cw * CELL, H = s.ch * CELL;
  const a = new Uint8ClampedArray(W * H * 4), b = new Uint8ClampedArray(W * H * 4), whole = { x0: 0, y0: 0, x1: s.cw, y1: s.ch };
  s.paint(a, whole);
  const all = seen.slice().fill(1);
  for (let i = 0; i < 400; i++) { const box = s.update(grid, all, 1 / 60, 10 * TS, 9 * TS); if (box) s.paint(a, box); }
  new Sight(s.w, s.h, grid, all).paint(b, whole);
  assert.deepEqual(a, b);
  // (across a fade, neighbouring pixels differ: there are no blocks)
  let same = 0;
  for (let x = 4 * TS; x < 6 * TS; x++) if (a[(9 * TS * W + x) * 4 + 3] === a[(9 * TS * W + x + 1) * 4 + 3]) same++;
  assert.ok(same < 6, `${same} pairs alike`);
});

/** A stretch of caves, half of it seen, and a window of it cut out: the deep is far too wide to be worked out whole. */
function caves(w: number, h: number) {
  const grid = new Uint8Array(w * h), seen = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    grid[y * w + x] = Math.sin(x * 0.55) + Math.cos(y * 0.6 + x * 0.13) > 0.1 ? T.FLOOR : T.WALL;
    seen[y * w + x] = Math.sin(x * 0.21 + y * 0.17) > 0 ? 1 : 0;
  }
  const cut = (g: Uint8Array, x0: number, y0: number, cw: number, ch: number) => { const out = new Uint8Array(cw * ch); for (let y = 0; y < ch; y++) out.set(g.subarray((y + y0) * w + x0, (y + y0) * w + x0 + cw), y * cw); return out; };
  return { grid, seen, cut };
}

test("a window of a wide level shows what the whole would, everywhere but near its own edges", () => {
  const w = 72, h = 64, { grid, seen, cut } = caves(w, h), whole = new Sight(w, h, grid, seen), P = TS / CELL;
  const x0 = 8, y0 = 6, cw = 50, ch = 48, part = new Sight(cw, ch, cut(grid, x0, y0, cw, ch), cut(seen, x0, y0, cw, ch));
  let most = 0, n = 0;
  for (let y = SURE * P; y < part.ch - SURE * P; y++) for (let x = SURE * P; x < part.cw - SURE * P; x++) { n++; most = Math.max(most, Math.abs(part.now[y * part.cw + x] - whole.now[(y + y0 * P) * whole.cw + x + x0 * P])); }
  assert.ok(n > 4000); assert.ok(most < 0.01, `it is ${most} out at worst`);
});

test("the next window goes on from where the last had got to: what was easing in goes on easing, with no jump and no end missed", () => {
  const w = 90, h = 50, { grid, seen, cut } = caves(w, h), all = seen.slice().fill(1), P = TS / CELL, cw = 60;
  const a = new Sight(cw, h, cut(grid, 0, 0, cw, h), cut(seen, 0, 0, cw, h));
  for (let i = 0; i < 14; i++) a.update(cut(grid, 0, 0, cw, h), cut(all, 0, 0, cw, h), 1 / 60, 25 * TS, 25 * TS);
  const b = new Sight(cw, h, cut(grid, 20, 0, cw, h), cut(all, 20, 0, cw, h)), at = (s: Sight, x: number, y: number) => s.now[y * s.cw + x];
  b.takeOver(a, -20 * P, 0, SURE * P);
  let moving = 0;
  for (let y = SURE * P; y < b.ch - SURE * P; y++) for (let x = 0; x < (40 - SURE) * P; x++) if (x + 20 * P >= SURE * P) { assert.equal(at(b, x, y), at(a, x + 20 * P, y)); if (at(b, x, y) > 0.02 && at(b, x, y) < 0.98) moving++; }
  assert.ok(moving > 100, "some of it was half way");
  for (let i = 0; i < 500; i++) b.update(cut(grid, 20, 0, cw, h), cut(all, 20, 0, cw, h), 1 / 60, 10 * TS, 25 * TS);
  const done = new Sight(cw, h, cut(grid, 20, 0, cw, h), cut(all, 20, 0, cw, h));
  let most = 0;
  for (let y = SURE * P; y < b.ch - SURE * P; y++) for (let x = SURE * P; x < b.cw - SURE * P; x++) most = Math.max(most, Math.abs(at(b, x, y) - at(done, x, y)));
  assert.ok(most < 0.02, `it comes to what is there: ${most}`);
});
