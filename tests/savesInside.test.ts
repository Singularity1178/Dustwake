// v62: a save from when every room was a map of its own (world/legacy/roomsInside.ts, world/resettle.ts). The four fixtures
// were written by v61 itself; the rest are those, with more put in them. docs/world/saves.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { frames } from "./helpers";
import { OVER } from "./support/places";
import { CENSUS } from "../src/game/content/folk";
import { JAIL } from "../src/game/content/justice";
import { isSolidT, T, TS } from "../src/game/content/tiles";
import { RECIPES } from "../src/game/content/build";
import { boxFree } from "../src/game/sim/collision";
import { hourOf } from "../src/game/content/daycycle";
import { advanceDayTo } from "../src/game/sim/daytime";
import { inCell } from "../src/game/sim/justice";
import { below } from "../src/game/content/levels";
import { shaftId } from "../src/game/sim/shafts";
import { AREAS } from "../src/game/world/areas";
import { doorIn, houseById, houseUnder, isInner, type House } from "../src/game/world/houses";
import { V61_ROOM_IDS, movedBy, placedNow, remade } from "../src/game/world/legacy/roomsInside";
import { V61_HOUSES, V61_ROOMS, V61_SITES } from "../src/game/world/legacy/v61";
import { V62_HOUSES } from "../src/game/world/legacy/v62";
import { cellX, cellY } from "../src/game/world/playerZones";
import { roomOf } from "../src/game/world/rooms";
import { asV35Layout, asV45Layout, asV53Layout, deserialize, migrate, serialize } from "../src/game/world/save";
import { spotsIn } from "../src/game/world/zones";
import { getArea, player, type World } from "../src/game/world/world";
import type { Area } from "../src/game/world/area";

type Json = any;
const SCENES = ["tavern", "home", "cell", "grid"] as const;
const text = Object.fromEntries(SCENES.map((n) => [n, readFileSync(`tests/fixtures/v61-${n}.json`, "utf8")]));
const raw = (n: (typeof SCENES)[number]): Json => JSON.parse(text[n]);
const load = (s: Json): World => deserialize(JSON.parse(JSON.stringify(s)));
const ground = (w: World) => getArea(w, OVER);
const tile = (p: { x: number; y: number }) => [Math.floor(p.x / TS), Math.floor((p.y - 0.01) / TS)] as const;

/** Every item somebody could have counted on finding again: on people, in what was built, on the ground. */
function owned(s: Json): Record<string, number> {
  const n: Record<string, number> = {}, add = (q: Json) => { if (q) n[q.item] = (n[q.item] ?? 0) + (q.n ?? 1); };
  for (const a of s.actors) if (a.id === s.playerId || a.id.startsWith("worker")) (a.inventory ?? []).forEach(add);
  for (const d of Object.values<Json>(s.areas)) {
    for (const p of d.propsAdded ?? []) if (!/^shaft/.test(p.kind)) { (p.inventory ?? []).forEach(add); n[`built ${p.kind}`] = (n[`built ${p.kind}`] ?? 0) + 1; }
    for (const st of Object.values<Json>(d.props ?? {})) (st.inventory ?? []).forEach(add);
    (d.looseAdded ?? []).forEach(add);
  }
  return n;
}
/** All the floor of a house that can be walked to from its door, 4 px apart. */
function walked(area: Area, h: House): (p: { x: number; y: number }) => boolean {
  const at = doorIn(h), seen = new Set<string>(), todo = [[0, 0]];
  while (todo.length) {
    const [i, j] = todo.pop()!, k = `${i},${j}`, x = at.x + i * 4, y = at.y + j * 4;
    if (seen.has(k) || !boxFree(area, x, y) || houseUnder(area, x, y) !== h) continue;
    seen.add(k); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  return (p) => { for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (seen.has(`${Math.round((p.x - at.x) / 4) + i},${Math.round((p.y - at.y) / 4) + j}`)) return true; return false; };
}

test("v61 saves load: the rooms are on the surface, nothing is lost, and what is saved again stays as it is", () => {
  for (const n of SCENES) {
    const old = raw(n), w = load(old), area = ground(w), now = serialize(w);
    assert.equal(now.version, 63);
    for (const id of w.areas.keys()) assert.ok(!V61_ROOM_IDS.has(id) && AREAS[id], `${n}: ${id} is still an area`);
    assert.deepEqual(owned(now), owned(old), `${n}: what it owns`);
    const s = JSON.stringify(now);
    assert.ok(!/"resettle"/.test(s));
    assert.equal(JSON.stringify(serialize(deserialize(JSON.parse(s)))), s, `${n}: the same again`);
    for (const a of w.actors) {
      assert.ok(w.areas.has(a.area), `${n}: ${a.id} in ${a.area}`);
      if (a.area === OVER) assert.ok(!isSolidT(area.tile(...tile(a))), `${n}: ${a.id} in a wall at ${tile(a)}`);
    }
    // everybody is still about, but for those who died; and the halls' own people are the villages' now
    const dead = new Set(old.corpses.map((c: Json) => c.id)), here = new Set(w.actors.map((a) => a.id));
    assert.equal(here.size, w.actors.length, `${n}: nobody twice`);
    for (const r of CENSUS) assert.equal(here.has(r.id), !dead.has(r.id), `${n}: ${r.id}`);
    for (const a of old.actors) assert.ok(here.has(a.id), `${n}: ${a.id} is gone`);
    assert.ok(![...w.flags].some((f) => /^census\.(dale_wool|bracken_honey|marshend_eels)$/.test(f)));
    frames(w, 60);
  }
});

test("v61 saves: the golem is where it was, in the same room, and can walk out of it", () => {
  for (const [n, room] of [["tavern", "town_tavern"], ["home", "home_westwake_house_n"]] as const) {
    const w = load(raw(n)), pl = player(w), h = houseById(ground(w), room)!;
    assert.equal(roomOf(w, pl), room);
    assert.ok(boxFree(ground(w), pl.x, pl.y) && walked(ground(w), h)(pl), n);
  }
  const w = load(raw("grid")), pl = player(w);
  assert.equal(roomOf(w, pl), OVER); // on the west road, and so is the road
  const site = ground(w).base.zones!.find((z) => z.id === "westroad")!, [tx, ty] = tile(pl);
  assert.ok(tx >= site.x && tx < site.x + site.w && ty >= site.y && ty < site.y + site.h);
});

test("v61 saves: what was built and left in a room is in that room, and in the street in the street", () => {
  for (const n of ["tavern", "grid"] as const) {
    const w = load(raw(n)), area = ground(w), prop = (id: string) => { const p = area.prop(id); assert.ok(p, `${n}: ${id}`); return p; };
    const inside = (room: string, p: { x: number; y: number }) => { const h = houseById(area, room)!; assert.equal(houseUnder(area, p.x, p.y), h); return h; };
    const chest = prop("town_guild/storage_chest#b0");
    assert.equal(chest.name, "KEEPSAKES"); inside("town_guild", chest);
    assert.deepEqual(chest.inventory!.filter(Boolean), [{ item: "stone", n: 12 }, { item: "planks", n: 3 }]);
    const torch = prop("town_guild/torch#b1"), g = houseById(area, "town_guild")!;
    assert.equal(torch.lit, true); assert.equal(Math.floor((torch.y - 1) / TS), g.y); assert.ok(torch.x > g.x * TS + TS && torch.x < (g.x + g.w - 1) * TS);
    assert.equal(prop("torch_post#b2").lit, true);
    for (const id of ["storage_chest#b0", "storage_chest#b1", "torch_post#b2"]) { const p = prop(id); assert.equal(houseUnder(area, p.x, p.y), null, id); assert.ok(!isSolidT(area.tile(...tile(p)))); }
    for (const [room, item, k] of [["town_tavern", "stone", 5], ["home_westwake_cot_old", "planks", 2], ["dale_wool", "stone", 3]] as const) {
      const l = area.looseItem(`${room}/drop0`)!;
      assert.equal(l.item, item); assert.equal(l.n, k);
      assert.ok(walked(area, inside(room, l))(l), `${n}: ${room}: it can be got at`);
    }
    for (const c of w.corpses) assert.ok(walked(area, inside("home_westwake_cot_old", c))(c));
    // the zones it painted are whole, one in the square and one in the Guild
    const [square, corner] = w.zoning.zones;
    assert.equal(square.cells.size, 15); assert.equal(corner.cells.size, 6); assert.equal(corner.area, OVER);
    for (const k of corner.cells) assert.ok(isInner(g, cellX(k), cellY(k)) && !isSolidT(area.tile(cellX(k), cellY(k))));
    for (const k of square.cells) assert.equal(houseUnder(area, cellX(k) * TS + 8, cellY(k) * TS + 8), null);
    // the rooms that have been in are known; a home never is
    assert.ok(w.discovered.get(OVER)!.has("town_guild") && w.discovered.get(OVER)!.has("dale_wool"));
    assert.ok(![...w.discovered.get(OVER)!].some((id) => id.startsWith("home_")));
  }
});

test("v61 saves: workers go on with what they were told, over the ground as it is now", () => {
  const w = load(raw("tavern")), [walker, hauler] = ["worker.fix.1", "worker.fix.2"].map((id) => w.actors.find((a) => a.id === id)!);
  assert.equal(roomOf(w, walker), "town_smithy"); assert.equal(roomOf(w, hauler), "town_guild");
  const store = (hauler.job!.args as Json).storage;
  assert.deepEqual(store, { area: OVER, prop: "town_guild/storage_chest#b0" }); assert.equal(ground(w).prop(store.prop)!.inventory![0]!.n, 12);
  const to = walker.job!.args as Json;
  assert.equal(houseUnder(ground(w), to.x, to.y), null);
  for (let i = 0; i < 60 * 60 && walker.job?.status === "running"; i++) frames(w, 1);
  assert.ok(Math.hypot(walker.x - to.x, walker.y - to.y) < 24, `the walker got to ${walker.x / TS},${walker.y / TS}`);
  assert.equal(hauler.job!.status, "running"); assert.equal(hauler.job!.reason, null);
  assert.equal(roomOf(w, hauler), OVER);
});

test("v61 saves: a prisoner is in the cell still, for as long, with somebody minding it", () => {
  const old = raw("cell"), w = load(old), C = w.custody!;
  assert.equal(C.area, OVER); assert.equal(C.until, old.custody.until); assert.equal(C.zone, "westwake"); assert.equal(C.free, false);
  assert.ok(inCell(w)); assert.equal(roomOf(w, player(w)), JAIL.room);
  frames(w, 60);
  const jailer = w.actors.find((a) => a.id === C.jailer)!;
  assert.ok(jailer && roomOf(w, jailer) === JAIL.room);
  advanceDayTo(w, (hourOf(C.until) + 0.2) % 24); frames(w, 120);
  assert.ok(!w.custody || w.custody.free, "and is let go when it is up");
});

test("v61 saves: ground dug up far from the town is dug up still, tile for tile, and nothing else is", () => {
  const w = load(raw("grid")), area = ground(w), base = AREAS[OVER]().grid;
  let n = 0;
  for (let i = 0; i < base.length; i++) if (area.grid[i] !== base[i]) { n++; assert.equal(area.grid[i], T.RUBBLE); }
  assert.equal(n, 11_000);
});

test("v61 saves: something built and left in every room, wherever in it, is in that room, and nobody is shut in", () => {
  const bare = ground(load(raw("home")));
  for (const [fx, fy] of [[0.1, 0.1], [0.5, 0.5], [0.95, 0.95], [0.5, 0.95]]) {
    const s = raw("home");
    for (const [id, , , x, y, w, h] of V61_ROOMS) {
      const px = (x + Math.floor(fx * w)) * TS + 8, py = (y + Math.floor(fy * h)) * TS + 12;
      s.areas[id] = {
        tiles: [], props: {}, looseTaken: [], looseAdded: [{ id: "drop0", item: "stone", n: 1, x: px, y: py }], looseSeq: 1, propSeq: 2, propsRemoved: [], decalsAdded: [], ritual: null,
        propsAdded: [
          { id: "storage_chest#b0", kind: "storage_chest", recipe: "storage_chest", refund: RECIPES.storage_chest.cost, x: px, y: py, inventory: [{ item: "stone", n: 1 }] },
          { id: "torch#b1", kind: "torch", recipe: "wall_torch", lit: true, x: px, y: y * TS - 10 },
        ],
      };
    }
    const w = load(s), area = ground(w), out: string[] = [];
    for (const [id] of V61_ROOMS) {
      const h = houseById(area, id)!, chest = area.prop(`${id}/storage_chest#b0`)!, torch = area.prop(`${id}/torch#b1`)!, drop = area.looseItem(`${id}/drop0`)!;
      assert.ok(chest && torch && drop, `${id}: all there`);
      const free = walked(area, h);
      if (houseUnder(area, chest.x, chest.y) !== h) out.push(id);
      else assert.ok(free({ x: chest.x, y: chest.y + 6 }) || free({ x: chest.x - 14, y: chest.y }) || free({ x: chest.x + 14, y: chest.y }) || free({ x: chest.x, y: chest.y - 14 }), `${id}: the chest can be got at`);
      assert.equal(Math.floor((torch.y - 1) / TS), h.y, `${id}: the torch is on its wall`);
      assert.ok(free(drop), `${id}: and what lay there`);
      // (and the floor is not cut in two: whoever sleeps or works there still gets to it)
      const spots = spotsIn(area, id).filter((q) => boxFree(area, q.x, q.y));
      const plain = walked(bare, h);
      for (const q of spots) if (plain(q)) assert.ok(free(q), `${id}: ${q.id} is shut off`);
    }
    assert.ok(out.length <= 2, `no room for a chest in ${out}`);
  }
});

test("v61 saves: what was in the builder's own chests there is on the floor where they stood", () => {
  const s = raw("tavern");
  s.areas.town_smithy.props["crate@30,12"] = { inventory: [{ item: "stone", n: 6 }, null, { item: "wood", n: 2 }] };
  s.areas.surface.props["westwake/barrel@20,40"] = { inventory: [{ item: "planks", n: 9 }] };
  const w = load(s), area = ground(w), found = (item: string, n: number) => area.loose.filter((l) => l.dyn && l.item === item && l.n === n);
  assert.equal(houseUnder(area, found("stone", 6)[0].x, found("stone", 6)[0].y)?.id, "town_smithy");
  assert.equal(found("wood", 2).length, 1); assert.equal(found("planks", 9).length, 1);
  assert.equal(area.prop("westwake/barrel@20,40")?.inventory ?? null, null);
});

test("v61 saves: a ladder that came up in the old streets comes up there still, or beside what stands there now", () => {
  // three of them: on the High Street, where a house has a wall now, and in the middle of somebody's floor
  const base = AREAS[OVER]() as Json, house = base.houses.find((h: House) => h.id === "town_bakery" || h.building === "bakery") as House;
  for (const [tx, ty] of [[1905, 1160], [house.x, house.y + 3], [house.x + 4, house.y + 4]]) {
    const s = raw("home"), x = tx * TS + 8, y = ty * TS + 14, far = below(OVER, tx, ty)!;
    const added = (kind: string, id: string) => ({ id, kind, x, y, recipe: kind === "shaftdown" ? "shaft_down" : "shaft_up" });
    s.areas.surface.propsAdded.push(added("shaftdown", shaftId("down", tx, ty)));
    s.areas[far.area] = {
      tiles: [], props: {}, looseTaken: [], looseAdded: [], looseSeq: 0, propsAdded: [{ ...added("shaftup", shaftId("up", far.tx, far.ty)), x: far.tx * TS + 8, y: far.ty * TS + 14 }], propSeq: 0, propsRemoved: [], decalsAdded: [], ritual: null,
    };
    const w = load(s), area = ground(w), top = area.propsOfKind("shaftdown").filter((p) => p.dyn), foot = getArea(w, far.area).propsOfKind("shaftup").filter((p) => p.dyn);
    assert.equal(top.length, 1); assert.equal(foot.length, 1);
    const [ux, uy] = tile(top[0]), at = below(OVER, ux, uy)!;
    assert.deepEqual(tile(foot[0]), [at.tx, at.ty], "one over the other");
    assert.ok(!isSolidT(area.tile(ux, uy)) && !isSolidT(area.tile(ux, uy + 1)));
    assert.ok(Math.hypot(ux - tx, uy - ty) < 8);
  }
});

test("where things go: a room's floor onto the house's floor, a doorstep onto the same doorstep, the rest of the land not at all", () => {
  const area = AREAS[OVER]();
  // the frozen tables are the houses as they stand
  for (const h of area.houses!) {
    const r = V62_HOUSES.find((q) => q[0] === h.zone && q[1] === h.building);
    assert.deepEqual(r?.slice(2), [h.x, h.y, h.w, h.h, h.door.x - h.x, h.door.w], h.id);
  }
  for (const [id, , , x, y, w, h] of V61_ROOMS) {
    const home = area.houses!.find((q) => q.id === id)!;
    for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) {
      const p = placedNow(id, tx * TS + 8, ty * TS + 12), [nx, ny] = tile(p);
      assert.ok(isInner(home, nx, ny), `${id} ${tx},${ty} -> ${nx},${ny}`);
    }
  }
  for (const [zone, building, x, y, , h, door] of V61_HOUSES) {
    if (door < 0) continue;
    const n = V62_HOUSES.find((q) => q[0] === zone && q[1] === building)!;
    if (n[6] < 0 || (zone === "westwake" && y + h >= 1156 && y + h <= 1166 && x >= 1910 && x <= 1940)) continue; // (round the square things go by the square)
    if (y + h >= 1159 && y + h <= 1161) continue; // (or by the street)
    const col = Math.floor(x + door), [dx, dy] = movedBy(col, y + h);
    assert.equal(y + h + dy, n[3] + n[5], `${zone}/${building}: on its doorstep`);
    assert.ok(col + dx >= n[2] + n[6] - 1 && col + dx <= n[2] + n[6] + n[7], `${zone}/${building}: before its door`);
  }
  for (const [x, y, w, h] of Object.values(V61_SITES)) for (const [tx, ty] of [[x, y], [x + w - 1, y + h - 1]]) assert.ok(remade(tx, ty));
  for (const [tx, ty] of [[2000, 1160], [1500, 1500], [2100, 1160], [1800, 1160]]) assert.deepEqual(movedBy(tx, ty), [0, 0]);
});

test("a save with nothing in the rooms, and one that never saw the surface, load too", () => {
  const s = raw("home");
  for (const a of s.actors) if (a.area !== "dungeon") Object.assign(a, { area: OVER });
  s.areas = { dungeon: s.areas.dungeon };
  const m = migrate(s) as Json;
  assert.equal(m.version, 63);
  load(s);
});

test("an older save still goes the whole way: v61's own, put back into the layouts before it, comes out as v61's does", () => {
  for (const [name, back] of [["v35", asV35Layout], ["v45", asV45Layout], ["v53", asV53Layout]] as const) {
    const s = raw("tavern"), old = back(s);
    assert.ok(old.version < 61, name);
    const a = migrate(old) as Json, b = migrate(s) as Json;
    assert.deepEqual(a.resettle, b.resettle, `${name}: what waits to be put down`);
    assert.deepEqual(a.actors, b.actors, `${name}: where everybody is`);
    assert.deepEqual(owned(serialize(deserialize(old))), owned(s), name);
  }
});
