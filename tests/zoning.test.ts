// Player zones: the rules of painting and trimming (sim/zoning.ts) and the types, and saving them (save v25).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, type World } from "../src/game/world/world";
import { serialize, deserialize, migrate, SAVE_VERSION } from "../src/game/world/save";
import { cellKey, zoneOnTile, newZoning, PRESET_ZONE_TYPES, ZONE_NAME_MAX } from "../src/game/world/playerZones";
import {
  addZoneType, deleteZone, eraseZones, paintZone, planPaint, removeZoneType, renameZone, setZoneType, tileBox, zoneable,
} from "../src/game/sim/zoning";
import { T } from "../src/game/content/tiles";

const A = "dungeon";
/** A world whose first area has a clear floor at (2,2)..(21,13), walled round, to paint on. */
function floor(): World {
  const w = createWorld(7), a = w.areas.get(A)!;
  for (let y = 1; y <= 14; y++) for (let x = 1; x <= 22; x++) a.setTile(x, y, x === 1 || x === 22 || y === 1 || y === 14 ? T.WALL : T.FLOOR);
  return w;
}
const paint = (w: World, x0: number, y0: number, x1: number, y1: number) => paintZone(w, A, x0, y0, tileBox(x0, y0, x1, y1));
const names = (w: World) => w.zoning.zones.map((z) => z.name);

test("a new world has no zones, the three preset types, and the overlay up", () => {
  const z = createWorld(1).zoning;
  assert.deepEqual(z.zones, []);
  assert.deepEqual(z.types, ["Storage", "Farm", "Room"]);
  assert.deepEqual(PRESET_ZONE_TYPES, ["Storage", "Farm", "Room"]);
  assert.equal(z.hidden, false);
});

test("zones are numbered from 1 with the lowest number free; ids are never reused", () => {
  const w = floor();
  const [a] = paint(w, 2, 2, 3, 3), [b] = paint(w, 6, 2, 7, 3), [c] = paint(w, 10, 2, 11, 3);
  assert.deepEqual(names(w), ["Zone 1", "Zone 2", "Zone 3"]);
  assert.equal(a.type, null);
  assert.equal(a.cells.size, 4);
  deleteZone(w, b.id);
  const [d] = paint(w, 6, 6, 7, 7);
  assert.equal(d.name, "Zone 2");
  assert.ok(d.id > c.id);
});

test("walls are left out, and a zoned tile stays with its zone", () => {
  const w = floor();
  const [a] = paint(w, 0, 0, 3, 3);
  assert.equal(a.cells.size, 4, "only the floor of the box");
  assert.ok(!zoneable(w, A, 1, 1));
  const [b] = paint(w, 5, 2, 2, 3);
  assert.equal(b.cells.size, 4, "the box over zone 1 takes only what is free");
  assert.equal(zoneOnTile(w.zoning, A, 3, 3), a);
  assert.deepEqual(paint(w, 0, 0, 1, 1), [], "nothing but wall: no zone");
});

test("a drag that starts on a zone grows it, either way round the box", () => {
  const w = floor();
  const [a] = paint(w, 4, 4, 5, 5);
  assert.deepEqual(paint(w, 5, 5, 8, 6), [a]);
  assert.equal(a.cells.size, 4 + 8 - 1);
  assert.deepEqual(paint(w, 4, 4, 2, 2), [a]);
  assert.equal(w.zoning.zones.length, 1);
  assert.deepEqual(paint(w, 4, 4, 5, 5), [], "nothing new to take");
});

test("a zone is one piece: cut-off ground is its own new zone, and is not taken when growing", () => {
  const w = floor(), a = w.areas.get(A)!;
  for (let y = 2; y <= 13; y++) a.setTile(8, y, T.WALL);
  const made = paint(w, 6, 2, 10, 3);
  assert.deepEqual(made.map((z) => [z.name, z.cells.size]), [["Zone 1", 4], ["Zone 2", 4]]);
  assert.equal(planPaint(w, A, 6, 2, tileBox(6, 2, 10, 4)).parts.length, 1, "only the near side would grow");
  paintZone(w, A, 6, 2, tileBox(6, 2, 10, 4));
  assert.equal(made[0].cells.size, 6);
  assert.equal(made[1].cells.size, 4);
  assert.equal(zoneOnTile(w.zoning, A, 9, 4), undefined);
});

test("trimming takes tiles from every zone in the box, and a zone left with none is gone", () => {
  const w = floor();
  paint(w, 2, 2, 4, 4);
  paint(w, 6, 2, 6, 2);
  assert.equal(eraseZones(w, A, tileBox(4, 2, 6, 2)), 2);
  assert.deepEqual(w.zoning.zones.map((z) => [z.name, z.cells.size]), [["Zone 1", 8]]);
  assert.equal(eraseZones(w, A, tileBox(15, 9, 18, 12)), 0);
});

test("a zone trimmed in two: the larger part keeps the name, the other is a new zone of the same type", () => {
  const w = floor();
  const [a] = paint(w, 2, 2, 9, 3);
  renameZone(w, a.id, "Barn");
  setZoneType(w, a.id, "Farm");
  eraseZones(w, A, tileBox(4, 2, 4, 3));
  assert.equal(w.zoning.zones.length, 2);
  assert.equal(a.name, "Barn");
  assert.equal(a.cells.size, 10);
  const other = w.zoning.zones[1];
  assert.deepEqual([other.name, other.type, other.cells.size], ["Zone 1", "Farm", 4]);
  assert.notEqual(other.color, a.color);
});

test("renaming trims and caps the name; an empty one is refused", () => {
  const w = floor();
  const [a] = paint(w, 2, 2, 2, 2);
  assert.ok(renameZone(w, a.id, "  Wood   pile "));
  assert.equal(a.name, "Wood pile");
  assert.ok(!renameZone(w, a.id, "   "));
  assert.equal(a.name, "Wood pile");
  renameZone(w, a.id, "x".repeat(99));
  assert.equal(a.name.length, ZONE_NAME_MAX);
});

test("types: custom ones are added once; any can be removed, and its zones are left with none", () => {
  const w = floor();
  const [a] = paint(w, 2, 2, 2, 2);
  assert.ok(addZoneType(w, "Barracks"));
  for (const bad of ["barracks", "  ", "None", "storage"]) assert.ok(!addZoneType(w, bad), bad);
  assert.ok(!setZoneType(w, a.id, "Nowhere"));
  assert.ok(setZoneType(w, a.id, "Storage"));
  for (const t of ["Storage", "Farm", "Room"]) assert.ok(removeZoneType(w, t));
  assert.equal(a.type, null);
  assert.deepEqual(w.zoning.types, ["Barracks"]);
});

test("save v25: zones, labels (removed presets stay removed) and the hidden overlay come back exactly", () => {
  const w = floor();
  const [a] = paint(w, 2, 2, 9, 5);
  eraseZones(w, A, tileBox(4, 3, 5, 3));
  paint(w, 14, 8, 18, 12);
  addZoneType(w, "Barracks");
  removeZoneType(w, "Farm");
  setZoneType(w, a.id, "Barracks");
  renameZone(w, a.id, "Bunks");
  w.zoning.hidden = true;
  const save = JSON.parse(JSON.stringify(serialize(w)));
  assert.equal(save.version, SAVE_VERSION);
  assert.equal(SAVE_VERSION, 28);
  const back = deserialize(save);
  assert.deepEqual(back.zoning, w.zoning);
  assert.deepEqual(serialize(back).zoning, save.zoning);
});

test("save v24 -> v25: an older save gets no zones and the preset types", () => {
  const old = JSON.parse(JSON.stringify(serialize(createWorld(3)))) as Record<string, unknown>;
  delete old.zoning;
  old.version = 24;
  const up = migrate(old) as { version: number };
  assert.equal(up.version, 28);
  assert.deepEqual(deserialize(old).zoning, newZoning());
  assert.ok(!deserialize(old).zoning.zones.some((z) => z.cells.has(cellKey(0, 0))));
});
