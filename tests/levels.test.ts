// The world's levels (content/levels.ts): every floor of it lies tile for tile under the one above, whoever asks and however
// they get there. docs/world/levels.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVELS, UNDER1_ID, UNDER2_ID, above, below, fromWorld, isUnderground, levelOf, pxOn, toWorld, underHalls } from "../src/game/content/levels";
import { OVERWORLD_ID } from "../src/game/content/places";
import { T, TS } from "../src/game/content/tiles";
import { AREAS } from "../src/game/world/areas";
import { getArea, player, setFlag } from "../src/game/world/world";
import { FLAGS } from "../src/game/content/flags";
import { overhead } from "../src/game/world/overhead";
import { discover } from "../src/game/world/discovery";
import { teleportTo } from "../src/game/sim/debug";
import { events, frames, newWorld } from "./helpers";

const IDS = Object.keys(LEVELS);
const maps = Object.fromEntries(IDS.map((id) => [id, AREAS[id]()]));

test("three floors, each map the size its row says: the surface, floor 1 (the dungeon, and rock wherever it is not), and floor 2 under all of it", () => {
  assert.deepEqual(IDS.map((id) => LEVELS[id].depth), [0, 1, 1, 2]);
  for (const id of IDS) assert.deepEqual([maps[id].w, maps[id].h], [LEVELS[id].w, LEVELS[id].h], id);
  for (const id of [UNDER1_ID, UNDER2_ID]) assert.deepEqual([LEVELS[id].w, LEVELS[id].h], [LEVELS[OVERWORLD_ID].w, LEVELS[OVERWORLD_ID].h], "ground under every place there is");
  assert.deepEqual(IDS.filter(isUnderground), ["dungeon", UNDER1_ID, UNDER2_ID]);
  assert.equal(levelOf("bakery"), undefined, "a room behind a door is under a roof, not under the ground");
});

test("one to one: a step on one level is a step on every other, and up is the way back from down", () => {
  for (const id of IDS) for (const [x, y] of [[3, 4], [40, 50], [71, 60]]) {
    const at = toWorld(id, x, y), on = toWorld(id, x + 7, y - 2);
    assert.deepEqual([on.x - at.x, on.y - at.y], [7, -2], id);
    assert.deepEqual(fromWorld(id, at.x, at.y), { tx: x, ty: y });
  }
  const under = below("dungeon", 35, 17)!;
  assert.deepEqual(under, { area: UNDER2_ID, tx: underHalls(35, 17).x, ty: underHalls(35, 17).y });
  assert.deepEqual(above(under.area, under.tx, under.ty), { area: "dungeon", tx: 35, ty: 17 }, "the halls are in between, so they come first");
  // one floor at a time, everywhere: at the halls floor 1 is the halls, and anywhere else it is rock
  const { x: hx, y: hy, w: hw, h: hh } = LEVELS.dungeon;
  for (const [x, y] of [[500, 600], [hx - 1, hy], [hx, hy], [hx + 30, hy + 30], [hx + hw - 1, hy + hh - 1], [hx + hw, hy + 5], [3, 3]]) {
    const inside = x >= hx && y >= hy && x < hx + hw && y < hy + hh, one = inside ? { area: "dungeon", tx: x - hx, ty: y - hy } : { area: UNDER1_ID, tx: x, ty: y };
    assert.deepEqual(below(OVERWORLD_ID, x, y), one, `down from ${x},${y}`); assert.deepEqual(above(UNDER2_ID, x, y), one, `up to ${x},${y}`);
    assert.deepEqual(below(one.area, one.tx, one.ty), { area: UNDER2_ID, tx: x, ty: y }); assert.deepEqual(above(one.area, one.tx, one.ty), { area: OVERWORLD_ID, tx: x, ty: y });
  }
  assert.equal(above(OVERWORLD_ID, 500, 600), null); assert.equal(below(UNDER2_ID, 500, 600), null);
  assert.deepEqual(pxOn(OVERWORLD_ID, UNDER2_ID, 123, 456), { x: 123, y: 456 }, "surface and deep share their corner");
});

test("no two levels are joined askew: a way up or down comes out on the very tile it went in at", () => {
  let n = 0;
  for (const id of IDS) for (const p of maps[id].portals ?? []) {
    const to = maps[p.to.area];
    if (!to || !levelOf(p.to.area) || p.id.startsWith("stair") || p.to.portal.startsWith("stair") || p.flag) continue;
    const out = to.portals!.find((q) => q.id === p.to.portal)!;
    assert.ok(out, `${id}/${p.id} comes out somewhere`);
    assert.deepEqual(pxOn(id, p.to.area, p.x, p.y), { x: out.x, y: out.y }, `${id}/${p.id}`);
    n++;
  }
  assert.equal(n, 2, "the pit, from both ends");
});

test("underground, a golem is told what it has come to be under: rooms of the halls, and places it has been", () => {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm);
  const deep = getArea(w, UNDER2_ID), name = (x: number, y: number) => { const u = underHalls(x, y); return overhead(w, deep, u.x * TS + 8, u.y * TS + 8); };
  const room = maps.dungeon.rooms[0], mid = [Math.floor(room.x + room.w / 2), Math.floor(room.y + room.h / 2)];
  assert.equal(name(mid[0], mid[1]), `THE ${room.name}`);
  // Westwake is only a name down here to somebody who has seen it
  const town = maps[OVERWORLD_ID].zones!.find((z) => z.id === "westwake")!, tx = Math.floor(town.x + town.w / 2), ty = Math.floor(town.y + town.h / 2);
  getArea(w, OVERWORLD_ID);
  const over = () => overhead(w, deep, tx * TS + 8, ty * TS + 8);
  assert.equal(over(), null); discover(w, OVERWORLD_ID, "westwake");
  const said = over(); assert.equal(said, "THE MARKET SQUARE", "a place in the town by its own name");
  const edge = overhead(w, deep, (town.x + 2) * TS + 8, (town.y + 2) * TS + 8); assert.equal(edge, town.name, "and the rest of it by the town's");
  // and it is said once, on coming under it
  for (let y = ty - 3; y <= ty + 3; y++) for (let x = tx - 3; x <= tx + 3; x++) deep.setTile(x, y, T.FLOOR);
  const pit = underHalls(35, 19);
  assert.ok(teleportTo(w, pl, UNDER2_ID, pit.x * TS + 8, pit.y * TS + 8)); frames(w, 3); events(w);
  pl.x = tx * TS + 8; pl.y = ty * TS + 8; frames(w, 30);
  assert.deepEqual(events(w).filter((e) => e.t === "cameUnder"), [{ t: "cameUnder", actor: pl.id, name: "THE MARKET SQUARE" }]);
});
