// The houses, rooms and villages as they are painted (docs/art/villages.md, docs/world/buildings.md). Mostly not goldens:
// what has to stay true however the art is redrawn. A house's outside covers it and shows its doors and windows where they
// are, a room's lamp lights its walls and nothing past them, a shore is one smooth line whichever way the ground is baked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OVER, SITE_BUILDERS } from "./support/places";
import { newWorld } from "./helpers";
import { ALL_BUILDINGS, VILLAGES } from "../src/game/content/villages";
import { BUILDINGS, DOOR_TILES, roofH } from "../src/game/content/town";
import { HOUSE_HANG, houseWallOf, isHouseWS } from "../src/game/content/houseWalls";
import { T, TS, TV, WS, isWallMassT, wallRises } from "../src/game/content/tiles";
import { propDef } from "../src/game/content/props";
import { paintHouse, PAD } from "../src/game/art/houses";
import { SHELL_FRONT, houseShell, ringPix } from "../src/game/art/houses/shell";
import { bakeRegion } from "../src/game/art/tiles";
import { Raster } from "../src/game/art/raster";
import { isRoomWS } from "../src/game/art/rooms";
import { waterPix } from "../src/game/art/water";
import { livelyLook, VILLAGE_ART } from "../src/game/art/propsVillage";
import { Area } from "../src/game/world/area";
import { getArea } from "../src/game/world/world";
import { computeVis, makeLight } from "../src/game/light";
import { recipeAnchor, siteFor } from "../src/game/sim/build";
import { houseById, isRing } from "../src/game/world/houses";

/** A painted pixel at a point of the house's own footprint: [r, g, b, a]. */
const px = (p: Raster, x: number, y: number) => { const i = ((y + PAD.t) * p.w + x + PAD.l) * 4; return [...p.d.subarray(i, i + 4)]; };

test("a raster pen paints what a canvas pen would: solid over, translucent mixed, nothing outside itself", () => {
  const p = new Raster(4, 4, 1, 1);
  p.r(-5, -5, 20, 20, "#102030");
  assert.deepEqual([...p.d.subarray(0, 4)], [16, 32, 48, 255]);
  p.p(0, 0, "rgba(255,255,255,0.5)");
  const i = (1 * 4 + 1) * 4;
  assert.ok(Math.abs(p.d[i] - 136) <= 1 && p.d[i + 3] === 255, "half white over the solid");
  const q = new Raster(2, 1);
  q.p(0, 0, "rgba(0,0,0,0.4)");
  assert.ok(Math.abs(q.d[3] - 102) <= 1, "a shadow on nothing keeps its own alpha");
  assert.equal(q.d[7], 0);
});

test("a building nobody has a room in is painted once the same way, whole across its front, with ground showing only past its roof", () => {
  assert.equal(new Set(ALL_BUILDINGS.map((b) => b.id)).size, ALL_BUILDINGS.length, "a house is cached by its id");
  const whole = ALL_BUILDINGS.filter((b) => !b.door);
  assert.deepEqual(whole.map((b) => b.id).sort(), ["bar_n", "bar_s", "gate_n", "gate_s", "site", "stands"]);
  for (const b of whole) {
    const p = paintHouse(b), W = b.w * TS, H = b.h * TS, RH = roofH(b);
    assert.equal(p.w, W + PAD.l + PAD.r); assert.equal(p.h, H + PAD.t + PAD.b);
    assert.deepEqual(paintHouse(b).d, p.d, `${b.id} is the same every time`);
    for (let y = RH; y < H; y++) for (let x = 0; x < W; x++) if (px(p, x, y)[3] !== 255) assert.fail(`${b.id}: a hole in its front at ${x},${y}`);
    let bare = 0;
    for (let y = 0; y < RH; y++) for (let x = 0; x < W; x++) if (px(p, x, y)[3] < 255) { bare++; assert.ok(y < 12 || x < 8 || x >= W - 8, `${b.id}: a hole in its roof at ${x},${y}`); }
    assert.ok(bare < W * 10, `${b.id}: more ground than roof behind it`);
  }
});

test("a house with a room: its outside covers it whole, and shows a door, a window and glass where those tiles are", () => {
  const surface = SITE_BUILDERS[OVER](), at = (x: number, y: number) => surface.grid[y * surface.w + x];
  assert.equal(surface.houses!.length, ALL_BUILDINGS.length - 6);
  for (const h of surface.houses!) {
    const b = ALL_BUILDINGS[h.art], s = houseShell(b), dot = (x: number, y: number) => { const i = (y * s.w + x) * 4; return [...s.d.subarray(i, i + 3)].join(); };
    assert.equal(b.id, h.building); assert.deepEqual([b.w, b.h], [h.w, h.h]);
    assert.equal(s.w, h.w * TS); assert.equal(s.h, h.h * TS + SHELL_FRONT - TS); assert.equal(s.front, s.h - SHELL_FRONT);
    for (let i = 3; i < s.d.length; i += 4) if (s.d[i] !== 255) assert.fail(`${b.id}: a hole at ${i}`);
    // (across the middle of each tile of the front, half way up its wall)
    const south = h.y + h.h - 1, look = [...Array(h.w).keys()].map((c) => dot(c * TS + 6, s.h - 13)), by = new Map<number, Set<string>>();
    for (let c = 1; c < h.w - 1; c++) { const t = at(h.x + c, south); if (!by.has(t)) by.set(t, new Set()); by.get(t)!.add(look[c]); }
    assert.ok(by.has(T.DOOR) && by.has(T.WALL), `${h.id} has a wall and a door`);
    const seen = [...by].flatMap(([t, set]) => [...set].map((c) => [c, t] as const));
    for (const [c, t] of seen) for (const [c2, t2] of seen) if (c === c2) assert.equal(t, t2, `${h.id}: ${t} and ${t2} look the same from the street`);
    const doors = [...Array(h.w).keys()].filter((c) => at(h.x + c, south) === T.DOOR);
    assert.deepEqual(doors, [...Array(DOOR_TILES[b.door!.kind ?? "plain"]).keys()].map((i) => b.door!.col + i), h.id);
    assert.deepEqual([...Array(h.w).keys()].filter((c) => at(h.x + c, south) === T.WINDOW), [...(b.win ?? [])].sort((p, q) => p - q), `${h.id}: its windows`);
    // what glows in it by night hangs in a window, not on bare wall
    for (const p of surface.props) if (p.id!.includes(`/${h.id}/winglow`)) assert.ok([T.WINDOW, T.GLASS].includes(at(Math.floor(p.x / TS), Math.floor((p.y - 1) / TS)) as never), p.id!);
  }
  assert.equal(BUILDINGS.filter((b) => b.glass).length, 0, "nobody has a front of glass");
});

test("a house's walls: one tile all round, in the room's material but for the street side, which is the building's own", () => {
  for (const v of VILLAGES) {
    const d = SITE_BUILDERS[v.id]();
    for (const h of d.houses!) for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) {
      const i = y * d.w + x, st = d.style[i], b = v.houses.find((q) => q.id === h.building)!;
      if (!isRing(h, x, y)) continue;
      assert.notEqual(d.grid[i], T.FLOOR, h.id);
      if (y === h.y + h.h - 1) { assert.ok(isHouseWS(st)); assert.equal(houseWallOf(st), houseWallOf(d.style[(h.y + h.h - 1) * d.w + h.x])); assert.ok(b); }
      else assert.ok(isRoomWS(st), `${h.id}: ${x},${y}`);
    }
    assert.ok(d.tvar.some((t) => t === TV.VILLAGE_GROUND), `${v.id}: its open ground is blended`);
    for (const p of d.props) assert.ok(propDef(p.kind), p.kind);
  }
});

test("one door for every wall: the same picture in a wall of any style, and a side door is seen edge on, in the gap between two ends of wall", () => {
  const grid = new Uint8Array(7 * 7).fill(T.FLOOR), style = new Uint8Array(7 * 7), W = 7 * TS;
  for (let i = 1; i < 6; i++) for (const [x, y, st] of [[i, 1, WS.PLASTER], [1, i, WS.PLASTER], [5, i, WS.PLASTER], [i, 5, WS.HOUSE]]) { grid[y * 7 + x] = T.WALL; style[y * 7 + x] = st; }
  grid[1 * 7 + 3] = grid[5 * 7 + 3] = T.DOOR; grid[3 * 7 + 1] = grid[3 * 7 + 5] = T.SIDE_DOOR;
  const bake = () => { let out: Uint8ClampedArray = new Uint8ClampedArray(0); const ctx = { createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: { width: number; data: Uint8ClampedArray }) => { if (img.width === W) out = img.data; }, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, fillRect() {}, fillStyle: "" };
    bakeRegion(ctx as never, { w: 7, h: 7, grid, style, tvar: new Uint8Array(49), decals: [] } as never, 0, 0, 6, 6); return out; };
  const tile = (d: Uint8ClampedArray, tx: number, ty: number, rows = TS) => { const o: number[] = []; for (let y = 0; y < rows; y++) o.push(...d.subarray(((ty * TS + y) * W + tx * TS) * 4, ((ty * TS + y) * W + tx * TS + TS) * 4)); return o; };
  const shut = bake();
  assert.deepEqual(tile(shut, 3, 1), tile(shut, 3, 5), "the back door is the front door");
  assert.deepEqual(tile(shut, 1, 3), tile(shut, 5, 3), "and the west one the east one");
  const leaf = (d: Uint8ClampedArray) => [...Array(TS).keys()].map((x) => { const i = ((3 * TS - 4) * W + TS + x) * 4; return d[i]; });
  for (const [x, y, t] of [[3, 1, T.DOORWAY], [3, 5, T.DOORWAY], [1, 3, T.SIDE_DOORWAY], [5, 3, T.SIDE_DOORWAY]]) grid[y * 7 + x] = t;
  const open = bake(), was = leaf(shut), now = leaf(open);
  assert.deepEqual([...Array(TS).keys()].filter((x) => was[x] !== now[x]).filter((x) => x < 4 || x > 11), [], "the leaf is thin, and down the middle of the wall");
  assert.ok(was[7] !== now[7], "and gone when it is open");
  assert.deepEqual(tile(open, 3, 1), tile(open, 3, 5));
});

test("rooms: the wall is painted in one material, and a lamp lights it from the floor up, and nothing past it", () => {
  const d = SITE_BUILDERS.town(), a = new Area(d), at = (x: number, y: number) => y * d.w + x;
  for (const h of d.houses!) {
    const st = d.style[at(h.x + 1, h.y)];
    assert.ok(isRoomWS(st), h.id);
    let plain = 0;
    for (let x = h.x + 1; x < h.x + h.w - 1; x++) {
      if (d.grid[at(x, h.y)] !== T.WALL || d.grid[at(x, h.y + 1)] !== T.FLOOR) continue;
      assert.equal(d.style[at(x, h.y)], st);
      // (or it backs onto another wall, and the two are one)
      assert.ok(wallRises(d, x, h.y) || isWallMassT(d.grid[at(x, h.y - 1)]), `${h.id}: as tall as any wall`);
      plain++;
      const L = makeLight(x * TS + 8, (h.y + 1) * TS + 6, 90, [1, 1, 1], 1, 0);
      computeVis(L, a);
      const vis = (tx: number, ty: number) => L.vis[(ty - L.oy) * L.n + (tx - L.ox)];
      assert.ok(vis(x, h.y) > 0, `${h.id}: the wall over the lamp is lit`);
      // (but by a window, which lets it out)
      if ([-4, -3, -2, -1, 1, 2, 3, 4].every((k) => d.grid[at(x + k, h.y)] !== T.WINDOW)) assert.equal(vis(x, h.y - 1), 0, `${h.id}: and nothing behind it`);
    }
    assert.ok(plain > 0, h.id);
  }
  // from the street the wall is the building's own, whatever the room's is
  const smithy = d.houses!.find((h) => h.id === "town_smithy")!, street = d.style[at(smithy.x, smithy.y + smithy.h - 1)];
  assert.ok(isHouseWS(street)); assert.equal(ringPix(T.WALL, street, 0, 5, 5).length, 3);
});

test("the player's own torch goes up in a room at the height of the room's fittings, and never over one", () => {
  const w = newWorld(), a = getArea(w, OVER), h = houseById(a, "town_smithy")!, y = h.y;
  const free = [...Array(h.w - 2).keys()].map((i) => h.x + 1 + i).filter((x) => siteFor(w, a, "wall_torch", x, y).ok);
  assert.ok(free.length > 2, "there is bare wall to build on");
  assert.equal(siteFor(w, a, "wall_torch", free[0], y - 1).ok, false, "not over the roof");
  const lamp = a.props.find((p) => p.kind === "torch" && p.id.includes("/town_smithy/torch@6,-1"))!;
  assert.equal(recipeAnchor("wall_torch", free[0], y, a).y, lamp.y, "level with the smith's own");
  assert.equal(recipeAnchor("wall_torch", free[0], y, a).y, y * TS + 16 - HOUSE_HANG);
  const held = siteFor(w, a, "wall_torch", Math.floor(lamp.x / TS), y);
  assert.ok(!held.ok && held.reason === "occupied", "one thing to a stretch of wall");
});

test("a shore is a smooth line: banks inside water tiles, open water in the middle, the same pixels wherever the bake begins", () => {
  const w = 9, h = 9, grid = new Uint8Array(w * h).fill(T.FLOOR), style = new Uint8Array(w * h).fill(5), tex = () => [100, 0, 0] as [number, number, number];
  for (let y = 2; y < 7; y++) for (let x = 2; x < 7; x++) grid[y * w + x] = T.WATER;
  const m = { w, h, grid, style };
  const mid = waterPix(m, tex, 4 * TS + 8, 4 * TS + 8);
  assert.ok(mid[2] > mid[0], "blue-green in the middle");
  let bank = 0;
  for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) if (waterPix(m, tex, 2 * TS + i, 2 * TS + j)[1] === 0) bank++;
  assert.ok(bank > 12 && bank < TS * TS, "the pool's corner is rounded off in earth");
  assert.deepEqual(waterPix(m, tex, 4 * TS + 8, 4 * TS + 8), mid);
});

test("only scenery moves on its own: a heron keeps the way it faces, everything else keeps the variant it was given", () => {
  const seen = new Set<number>();
  for (let t = 0; t < 400; t += 3) { const v = livelyLook("heron", 2, 740, 480, t)!; assert.equal(v & 2, 2); seen.add(v); }
  assert.deepEqual([...seen].sort(), [2, 3], "it stands, and now and then it stoops");
  for (const kind of Object.keys(VILLAGE_ART)) if (kind !== "heron") assert.equal(livelyLook(kind, 1, 5, 5, 9), null);
});
