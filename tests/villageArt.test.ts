// The houses, rooms and villages as they are painted (docs/art/villages.md). Mostly not goldens: what has to stay true
// however the art is redrawn. The lit panes lie on painted glass, no house has a hole in it, a room's lamp lights its
// wall to the ceiling, a shore is one smooth line whichever way the ground is baked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SITE_BUILDERS } from "./support/places";
import { newWorld } from "./helpers";
import { ALL_BUILDINGS, VILLAGES } from "../src/game/content/villages";
import { DOOR, ROOM_HANG, UPWIN, WIN, doorPx, roofH, type Building } from "../src/game/content/town";
import { T, TS, TV } from "../src/game/content/tiles";
import { propDef } from "../src/game/content/props";
import { paintHouse, PAD } from "../src/game/art/houses";
import { Raster } from "../src/game/art/raster";
import { isRoomWS, roomPix, wallPix } from "../src/game/art/rooms";
import { waterPix } from "../src/game/art/water";
import { livelyLook, VILLAGE_ART } from "../src/game/art/propsVillage";
import { Area } from "../src/game/world/area";
import { getArea, player } from "../src/game/world/world";
import { computeVis, makeLight } from "../src/game/light";
import { recipeAnchor, siteFor } from "../src/game/sim/build";
import { deserialize, serialize } from "../src/game/world/save";

/** A painted pixel at a point of the house's own footprint: [r, g, b, a]. */
const px = (p: Raster, x: number, y: number) => { const i = ((y + PAD.t) * p.w + x + PAD.l) * 4; return [...p.d.subarray(i, i + 4)]; };
const luma = ([r, g, b]: number[]) => r * 0.3 + g * 0.59 + b * 0.11;
/** The bays with a small window under the eave. (A hauler door stands as tall as both storeys: none over it.) */
const upper = (b: Building) => (b.low || !b.door ? [] : [...Array(b.w).keys()].filter((c) => b.win?.includes(c) || (c === b.door!.col && b.door!.kind !== "hauler")));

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

test("every house: painted once the same way, whole across its front, with ground showing only past its roof", () => {
  assert.equal(new Set(ALL_BUILDINGS.map((b) => b.id)).size, ALL_BUILDINGS.length, "a house is cached by its id");
  for (const b of ALL_BUILDINGS) {
    const p = paintHouse(b), W = b.w * TS, H = b.h * TS, RH = roofH(b);
    assert.equal(p.w, W + PAD.l + PAD.r); assert.equal(p.h, H + PAD.t + PAD.b);
    assert.deepEqual(paintHouse(b).d, p.d, `${b.id} is the same every time`);
    for (let y = RH; y < H; y++) for (let x = 0; x < W; x++) if (px(p, x, y)[3] !== 255) assert.fail(`${b.id}: a hole in its front at ${x},${y}`);
    // the roof is solid but for the corners it is cut away at the back (a gable's taper, a thatched corner's round)
    let bare = 0;
    for (let y = 0; y < RH; y++) for (let x = 0; x < W; x++) if (px(p, x, y)[3] < 255) { bare++; assert.ok(y < 12 || x < 8 || x >= W - 8, `${b.id}: a hole in its roof at ${x},${y}`); }
    assert.ok(bare < W * 10, `${b.id}: more ground than roof behind it`);
  }
});

test("the panes the builder lights lie on painted glass, and a door is where its portal is", () => {
  for (const b of ALL_BUILDINGS) {
    if (b.wall === "tower" || b.wall === "frame" || b.wall === "bays") continue;
    const p = paintHouse(b), top = roofH(b);
    for (const c of b.win ?? []) for (const [i, j] of [[-3, 3], [2, 3], [-3, 6], [2, 6]]) // (one pane in each quarter of the cross: winglow, 8 x 7)
      assert.ok(luma(px(p, c * TS + 8 + i, top + WIN.top + j)) < 90, `${b.id}: dark glass in the window of bay ${c}`);
    for (const c of upper(b)) for (const [i, j] of [[-2, 4], [1, 1], [-2, 5], [1, 5]]) // (and of the small one's, 4 x 5)
      assert.ok(luma(px(p, c * TS + 8 + i, top + UPWIN.top + j)) < 90, `${b.id}: and in the small one over it, bay ${c}`);
    if (!b.door) continue;
    // the leaf, outlined on both sides at the height of the latch
    const d = doorPx(b), half = DOOR[d.kind].w / 2, x = d.x - b.x * TS, y = b.h * TS - 8;
    assert.ok(luma(px(p, x - half - 1, y)) < 40 && luma(px(p, x + half, y)) < 40, `${b.id}: its door stands in its frame`);
  }
});

test("a house's footprint is solid over its own ground, and only the street row passes light", () => {
  for (const v of VILLAGES) {
    const d = SITE_BUILDERS[v.id]();
    for (const h of v.houses) for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) {
      const i = y * d.w + x;
      assert.equal(d.grid[i], y === h.y + h.h - 1 ? T.FRONT : T.WALL, h.id);
      assert.equal(d.tvar[i], TV.HOUSE, h.id);
      assert.ok(d.style[i] > 0, `${h.id}: its ground keeps its style`);
    }
    assert.ok(d.tvar.some((t) => t === TV.VILLAGE_GROUND), `${v.id}: its open ground is blended`);
    for (const p of d.props) assert.ok(propDef(p.kind), p.kind);
  }
});

test("rooms: a two-tile wall in one material, lit from the floor to the ceiling, inside a closed shell", () => {
  for (const id of ["town_smithy", "town_armory", "town_jeweler", "town_tailor", "town_tavern", "town_guild", "bracken_honey", "dale_wool", "marshend_eels"]) {
    const d = SITE_BUILDERS[id](), r = d.rooms[0], at = (x: number, y: number) => y * d.w + x;
    const st = d.style[at(r.x, r.y - 1)];
    assert.ok(isRoomWS(st), id);
    for (let x = r.x; x < r.x + r.w; x++) {
      assert.equal(d.grid[at(x, r.y - 1)], T.FRONT); assert.equal(d.grid[at(x, r.y - 2)], T.WALL); assert.equal(d.style[at(x, r.y - 2)], st);
      assert.deepEqual(roomPix(d, x, r.y - 2, 5, 9), wallPix(st, x * TS + 5, 9), `${id}: the upper tile is the top of the same wall`);
    }
    // the shell runs all the way round, broken only by the way out
    let gaps = 0;
    for (let x = r.x - 1; x <= r.x + r.w; x++) for (const y of [r.y - 3, r.y + r.h]) if (d.grid[at(x, y)] !== T.WALL) gaps++; else assert.ok(roomPix(d, x, y, 8, 8), `${id}: ${x},${y}`);
    for (let y = r.y - 3; y <= r.y + r.h; y++) for (const x of [r.x - 1, r.x + r.w]) assert.equal(d.grid[at(x, y)], T.WALL, `${id}: ${x},${y}`);
    assert.ok(gaps === 1 || gaps === 2, `${id}: one door`);
    // a lamp by the wall lights both of its tiles, and nothing beyond them
    const L = makeLight((r.x + 3) * TS + 8, r.y * TS + 6, 90, [1, 1, 1], 1, 0), a = new Area(d);
    computeVis(L, a);
    const vis = (x: number, y: number) => L.vis[(y - L.oy) * L.n + (x - L.ox)];
    assert.ok(vis(r.x + 3, r.y - 1) > 0 && vis(r.x + 3, r.y - 2) > 0, `${id}: lit to the ceiling`);
    assert.equal(vis(r.x + 3, r.y - 3), 0, `${id}: and no further`);
  }
});

test("the player's own torch goes up in a room at the height of the room's fittings, and never over one", () => {
  const w = newWorld(), a = getArea(w, "town_smithy"), r = a.rooms[0], y = r.y - 1;
  void player(w);
  const free = [...Array(r.w).keys()].map((i) => r.x + i).filter((x) => siteFor(w, a, "wall_torch", x, y).ok);
  assert.ok(free.length > 2, "there is bare wall to build on");
  assert.equal(siteFor(w, a, "wall_torch", free[0], y - 1).ok, false, "not on the upper tile");
  const lamp = a.props.find((p) => p.kind === "torch")!;
  assert.equal(recipeAnchor("wall_torch", 0, y, a).y, lamp.y, "level with the smith's own");
  assert.equal(recipeAnchor("wall_torch", 0, y, a).y, y * TS + 16 - ROOM_HANG);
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

test("a save from before v42: what was built stays, nobody is left inside new scenery, wall fittings go up", () => {
  const w = newWorld(), surface = getArea(w, "surface"), room = getArea(w, "town_tavern");
  const at = (kind: string) => surface.props.find((p) => !p.dyn && p.id.startsWith(`bracken/${kind}@`))!;
  const hut = at("collierhut"), stack = at("cordwood");
  const chest = surface.addProp("storage_chest", hut.x, hut.y);
  const pl = player(w); pl.area = "surface"; pl.x = stack.x; pl.y = stack.y - 2;
  const drop = surface.addLoose("wood", 1, stack.x, stack.y - 2);
  const torch = room.addProp("torch", (room.rooms[0].x + 12) * TS + 8, room.rooms[0].y * TS, { recipe: "wall_torch", lit: true });
  const old = { ...serialize(w), version: 41 };
  const n = deserialize(old), s = getArea(n, "surface");
  assert.ok(s.prop(chest.id) && !s.prop(hut.id), "the chest stays and the hut gives way");
  const inside = (o: { x: number; y: number }) => o.x > stack.x - 17 && o.x < stack.x + 17 && o.y > stack.y - 8 && o.y - 5 < stack.y;
  assert.ok(s.prop(stack.id) && !inside(player(n)), "a body steps out of the wood pile");
  assert.ok(!inside(s.looseItem(drop.id)!), "and a dropped stack is set beside it");
  assert.equal(getArea(n, "town_tavern").prop(torch.id)!.y, torch.y - ROOM_HANG);
  // loading what that wrote changes nothing more
  assert.deepEqual(serialize(deserialize(serialize(n))), serialize(n));
});
