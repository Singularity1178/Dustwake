// The shape of a wall (content/tiles.ts: WALL_RISE): one for every wall there is, 16 px wide and 24 tall, however it stands
// and whatever it is built of; that the light, the fog and a chunk's edge all know of it; and that nothing is lost behind one
// (view/seeThrough.ts). docs/view/rendering.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installRasterCanvas, type RasterCanvas } from "./support/rasterCanvas";
installRasterCanvas();
import { FS, T, TS, TV, WALL_RISE, wallRises } from "../src/game/content/tiles";
import { HF, HW } from "../src/game/content/halls";
import { WALLS } from "../src/game/content/walls";
import { bakeRegion } from "../src/game/art/tiles";
import { wallSprite } from "../src/game/art/wallSprite";
import { makeCanvas } from "../src/game/util";
import { Sight, CELL } from "../src/game/view/discoveryFog";
import { AreaView } from "../src/game/view/areaView";
import { SeeThrough, VEIL } from "../src/game/view/seeThrough";
import { RECV, ShadowPass } from "../src/game/view/shadows";
import { Area } from "../src/game/world/area";
import type { AreaData } from "../src/game/map";

const map = (rows: string[], wall: number = HW.ROUGH, floor: number = HF.DUG) => {
  const flat = [...rows.join("")];
  return { w: rows[0].length, h: rows.length, grid: Uint8Array.from(flat, (c) => (c === "#" ? T.WALL : c === "t" ? T.THICKET : c === "%" ? T.CRACKED : T.FLOOR)), style: Uint8Array.from(flat, (c) => (c === "#" ? wall : floor)), tvar: new Uint8Array(flat.length), decals: [] };
};
const risen = (rows: string[]) => { const m = map(rows); return rows.map((r, y) => [...r].map((_, x) => (wallRises(m, x, y) ? "^" : ".")).join("")); };
const pixels = (m: ReturnType<typeof map>, cut = m.h, tops = true) => {
  const { c, ctx } = makeCanvas(m.w * TS, m.h * TS);
  if (cut < m.h) bakeRegion(ctx, m, 0, cut, m.w - 1, m.h - 1);
  bakeRegion(ctx, m, 0, 0, m.w - 1, cut - 1, 0, 0, tops);
  return (c as unknown as RasterCanvas).pixels();
};
/** A map's ground with every wall of it taken away: what of the bake is not this is wall. */
const bare = (rows: string[]) => pixels(map(rows.map((r) => r.replace(/[#%]/g, "."))));

test("a wall rises over the ground behind it, and it is no matter what else there is of it", () => {
  assert.deepEqual(risen([".......", ".......", ".###.#.", "...#...", "......."]), [".......", ".......", ".^^^.^.", ".......", "......."]);
  assert.deepEqual(risen(["....", ".##.", ".##.", "...."]), ["....", ".^^.", "....", "...."], "two deep as one deep");
  assert.deepEqual(risen(["####", "....", "####", "####"]), ["....", "....", "^^^^", "...."], "and the near side of a room cut in rock");
  assert.deepEqual(risen([".....", ".###.", ".#.#.", ".#.#.", ".###.", "....."]), [".....", ".^^^.", ".....", ".....", "..^..", "....."]);
  assert.deepEqual(risen(["ttt", "###", "..."]), ["...", "...", "..."], "but there is no ground behind one that stands against the thicket");
  const m = map(["...", ".#.", "..."]);
  m.tvar[4] = TV.HOUSE;
  assert.ok(!wallRises(m, 1, 1), "nor does a building painted whole");
});

test("every wall in the game is as tall as every other: alone, in a run, at a corner, two deep, or a side of solid rock", () => {
  // a pillar, a run, a corner, a block and a mass that runs off the map: under each, one column of tiles to look at
  const rows = ["...............", "...............", ".#..###.###.##.", ".......###..##.", "........#......", "...............", "###############", "###############"];
  const cols: [number, number, string][] = [[1, 2, "a pillar"], [5, 2, "a run"], [9, 2, "a corner"], [12, 2, "a block"], [3, 6, "the edge of a mass"]];
  const looks = [...Object.values(WALLS).map((w) => w.style)];
  const none = bare(rows), W = rows[0].length * TS;
  for (const style of looks) {
    const px = pixels(map(rows, style)), same = (x: number, y: number) => [0, 1, 2].every((k) => px[(y * W + x) * 4 + k] === none[(y * W + x) * 4 + k]);
    for (const [tx, ty, what] of cols) {
      let top = ty * TS;
      // (up from the tile's edge for as long as most of a row is wall)
      const wallRow = (y: number) => [...Array(TS).keys()].filter((i) => !same(tx * TS + i, y)).length > TS / 2;
      while (wallRow(top - 1)) top--;
      assert.equal(ty * TS - top, WALL_RISE, `style ${style}, ${what}: it stands ${ty * TS - top} px over the ground behind`);
    }
  }
  assert.equal(TS + WALL_RISE, TS * 1.5, "one tile wide and one and a half tall");
});

test("a wall keeps its height, its face and its place when the ones beside it go", () => {
  const face = (rows: string[], x: number, y: number) => { const px = pixels(map(rows)), W = rows[0].length * TS, out: number[] = []; for (let j = 4; j < 14; j++) for (let i = 5; i < 11; i++) out.push(px[((y * TS + j) * W + x * TS + i) * 4]); return out; };
  const run = [".....", ".....", ".###.", "....."], one = [".....", ".....", "..#..", "....."], deep = ["#####", "#####", "#####", "....."];
  assert.deepEqual(face(run, 2, 2), face(one, 2, 2), "alone");
  assert.deepEqual(face(run, 2, 2), face(deep, 2, 2), "with rock behind it");
});

test("a wall built in play covers what lay on the ground there, which is back when it goes; what hangs on an old wall stays", () => {
  const rows = [".....", ".....", ".....", "#####", "....."], W = 5 * TS;
  // (moss over the whole of tile (2, 2) and out past it, and some on the old wall's face)
  const moss = [{ kind: "mosspatch", x: 40, y: 40, v: 0, w: 40 }], hung = [{ kind: "mosspatch", x: 40, y: 56, v: 0, w: 12 }];
  const look = (decals: typeof moss, act: (a: Area) => void = () => {}) => {
    const a = new Area({ ...map(rows), decals, props: [], loose: [], lights: [], rooms: [], exits: [], drips: [], portals: [] } as unknown as AreaData), { c, ctx } = makeCanvas(W, W);
    act(a); bakeRegion(ctx, a, 0, 0, 4, 4);
    return (c as unknown as RasterCanvas).pixels();
  };
  const tile = (px: Uint8ClampedArray, tx: number, ty: number) => Array.from({ length: TS }, (_, y) => [...px.subarray(((ty * TS + y) * W + tx * TS) * 4, ((ty * TS + y) * W + (tx + 1) * TS) * 4)]);
  const build = (a: Area) => a.addProp("stonewall", 2 * TS + 8, 2 * TS + 14, { v: HW.ROUGH, refund: [{ item: "stone", n: 1 }] });
  assert.notDeepEqual(tile(look(moss), 2, 2), tile(look([]), 2, 2), "moss on the open floor shows");
  assert.deepEqual(tile(look(moss, build), 2, 2), tile(look([], build), 2, 2), "and none of it on a wall built there");
  assert.notDeepEqual(tile(look(moss, build), 1, 2), tile(look([], build), 1, 2), "but it still does beside the wall");
  assert.deepEqual(look(moss, (a) => a.removeProp(build(a).id)), look(moss), "the wall gone, it is as it was");
  const mark = (a: Area) => a.addProp("stonewall", 2 * TS + 8, 3 * TS + 14, { v: HW.ROUGH });
  assert.notDeepEqual(tile(look(hung), 2, 3), tile(look([]), 2, 3), "on an old wall it shows");
  assert.deepEqual(tile(look(hung, mark), 2, 3), tile(look(hung), 2, 3), "marked to come down or not");
});

test("its top covers the ground behind and nothing past it, the same whatever is baked with it", () => {
  const rows = [".....", ".....", ".###.", "....."], none = bare(rows), whole = pixels(map(rows));
  const same = (a: Uint8ClampedArray, x: number, y: number) => [0, 1, 2].every((k) => a[(y * 5 * TS + x) * 4 + k] === none[(y * 5 * TS + x) * 4 + k]);
  let covered = 0;
  for (let y = 0; y < 2 * TS; y++) for (let x = 0; x < 5 * TS; x++) {
    const under = x >= TS && x < 4 * TS && y >= 2 * TS - WALL_RISE;
    if (!under) assert.ok(same(whole, x, y), `ground at ${x},${y}`); else if (!same(whole, x, y)) covered++;
  }
  assert.ok(covered > 3 * TS * WALL_RISE * 0.95);
  assert.deepEqual(pixels(map(rows), 2), whole, "a chunk's edge along the foot of the top");
  const without = pixels(map(rows), 4, false);
  for (let y = TS; y < 2 * TS; y++) for (let x = TS; x < 4 * TS; x++) assert.ok(same(without, x, y), "and without its top, the ground behind is all there");
});

test("a plan of a wall is a picture of the wall itself", () => {
  for (const { style } of Object.values(WALLS)) {
    const s = wallSprite(style), m = map(["...", "...", ".#.", "...", "..."], style, FS.FLAG), px = pixels(m), a = (s.a as unknown as RasterCanvas).pixels();
    assert.deepEqual([s.w, s.h, s.ax, s.ay], [TS, TS + WALL_RISE, 8, TS + WALL_RISE - 2]);
    for (let y = 0; y < s.h; y++) for (let x = 0; x < TS; x++) assert.equal(a[(y * TS + x) * 4], px[((2 * TS - WALL_RISE + y) * 3 * TS + TS + x) * 4], `style ${style} at ${x},${y}`);
  }
});

test("the fog takes the top for rock: seen from the front, it shows, though what is behind it is unseen", () => {
  const m = map(["########", "#......#", "#......#", "########", "#......#", "#......#", "########"]);
  const seen = Uint8Array.from(m.grid, (t, i) => (t === T.FLOOR && i >= 4 * m.w ? 1 : 0)), s = new Sight(m.w, m.h, m.grid, seen);
  const at = (y: number) => s.now[Math.floor(y / CELL) * s.cw + Math.floor((3 * TS + 8) / CELL)];
  assert.ok(at(3 * TS - 2) > 0.8, `the top by its face: ${at(3 * TS - 2)}`);
  assert.equal(at(2 * TS + 1), 0, "the ground behind");
});

// ---------------------------------------------------------------- nothing is lost behind a wall
const ROOM = ["############", "#..........#", "#..........#", "#..........#", "############", "............", "............"];
const area = () => {
  const m = map(ROOM);
  return new Area({ id: "room", ...m, plan: m.grid.slice(), props: [], lights: [], spots: [], start: { x: 40, y: 40 }, rooms: [], loose: [], exits: [], drips: [], portals: [] } as unknown as AreaData);
};
const W = 12 * TS, H = 7 * TS, RED = [250, 20, 20];
/** The room as it is drawn (after a second with a building tool in hand, `tool`), with a red thing standing against its south wall (and one lying there, `flat`). */
function frame(tool = false, flat = false) {
  const a = area(), view = new AreaView(a), sc = makeCanvas(W, H), ec = makeCanvas(W, H), see = new SeeThrough();
  view.prepare(0, 0, W, H);
  for (let i = 0; i <= 60; i++) see.update(a, tool, i / 60, () => false, 0, 0, W, H);
  view.draw(sc.ctx, 0, 0, W, H);
  see.ground(view, sc.ctx, 0, 0);
  sc.ctx.fillStyle = "rgba(0,0,255,0.5)"; sc.ctx.fillRect(TS, TS, TS, 3 * TS); // (a zone's wash)
  see.stand(view, sc.ctx, ec.ctx, 0, 0);
  if (flat) { sc.ctx.fillStyle = `rgb(${RED.join()})`; sc.ctx.fillRect(8 * TS, 4 * TS - 12, 8, 12); }
  see.lay(sc.ctx, ec.ctx);
  const ground = (sc.c as unknown as RasterCanvas).pixels().slice();
  sc.ctx.fillStyle = `rgb(${RED.join()})`; sc.ctx.fillRect(6 * TS, 4 * TS - 12, 8, 12);
  for (const v of see.veil(sc.ctx, ec.ctx)) v.f();
  const px = (sc.c as unknown as RasterCanvas).pixels(), at = (d: Uint8ClampedArray, x: number, y: number) => [0, 1, 2].map((k) => d[(y * W + x) * 4 + k]);
  return { see, a, view, ground, at: (x: number, y: number) => at(px, x, y), was: (x: number, y: number) => at(ground, x, y) };
}
const TOP = 4 * TS - 4, near = (a: number[], b: number[], by: number) => a.every((v, i) => Math.abs(v - b[i]) <= by);

/** The room with nothing over it, and its floor without the walls' tops. */
const plain = pixels(map(ROOM)), under = pixels(map(ROOM), 7, false), of = (d: Uint8ClampedArray, x: number, y: number) => [0, 1, 2].map((k) => d[(y * W + x) * 4 + k]);

test("whatever is behind a wall shows through its top, standing or lying, and the wall is solid where nothing is", () => {
  const f = frame(false, true);
  assert.equal(f.see.faded, 0);
  for (const x of [6 * TS + 3, 8 * TS + 3]) { const seen = f.at(x, TOP); assert.ok(seen[0] - seen[1] > 90, `red through the wall: ${seen}`); }
  assert.deepEqual(f.at(6 * TS + 3, 4 * TS - 11), RED, "what stands above its top is not touched");
  for (let x = TS; x < 11 * TS; x++) {
    if ((x >= 6 * TS && x < 6 * TS + 8) || (x >= 8 * TS && x < 8 * TS + 8)) continue;
    for (let y = 4 * TS - WALL_RISE; y < 4 * TS; y++) assert.ok(near(f.at(x, y), of(plain, x, y), 2), `solid at ${x},${y}, with a zone's colour behind it or not`);
  }
  assert.ok(VEIL < 0.5, "more of the thing than of the wall");
});

test("with a building tool in hand every top thins and the floor shows up to the wall; put away, they stand again", () => {
  const f = frame(true), far = (a: number[], b: number[]) => a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0);
  assert.equal(f.see.faded, 1);
  let toFloor = 0, toWall = 0;
  for (let x = 2 * TS; x < 11 * TS; x += 3) { if (x >= 6 * TS && x < 6 * TS + 8) continue; toFloor += far(f.at(x, TOP), of(under, x, TOP)); toWall += far(f.at(x, TOP), of(plain, x, TOP)); }
  assert.ok(toFloor < toWall * 0.6, `${toFloor} from the floor, ${toWall} from the wall`);
  assert.ok(f.at(6 * TS + 3, TOP)[0] > 150, `whoever is there is plain to see: ${f.at(6 * TS + 3, TOP)}`);
  for (let i = 61; i < 140; i++) f.see.update(f.a, false, i / 60, () => false, 0, 0, W, H);
  assert.equal(f.see.faded, 0);
});

test("a faded top takes the light a wall's top does, so the side walls cut no notch of shadow into it", () => {
  const a = area(), sh = new ShadowPass();
  sh.begin(W, H); sh.classes(a.grid, a.w, a.h, 0, 0);
  for (let x = TS; x < 11 * TS; x++) for (let y = 4 * TS - WALL_RISE; y < 4 * TS; y++) assert.equal(sh.cls[y * W + x], RECV.top);
});
