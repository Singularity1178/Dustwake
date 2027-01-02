// The works (src/game/works.ts): the row of rooms across the north that keeps the base going. That the halls are one floor,
// how the works are shut off as it is found and come open, that the quarry is a planned part of them, and that the old
// halls below are as they always were; and saves from before, whose halls lay at the top of the map (save v54).
// What the mana parts do is tests/manaWorks.test.ts. docs/world/sanctum.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDungeon, buildHalls, HALLS_H, HALLS_W } from "../src/game/map";
import { WORKS, WORKS_FALLS } from "../src/game/works";
import { AREAS } from "../src/game/world/areas";
import { GATE_EXIT, HALLS_DRAWN_AT as HALLS_AT, fromHalls } from "../src/game/content/geography";
import { UNDER2_ID } from "../src/game/content/levels";
import { OVERWORLD_ID } from "../src/game/content/places";
import { HF } from "../src/game/content/halls";
import { isDamaged } from "../src/game/content/durability";
import { propDef } from "../src/game/content/props";
import { T, TS } from "../src/game/content/tiles";
import { asV53Layout, deserialize, migrate, serialize } from "../src/game/world/save";
import { migrateStill } from "./support/preOverworld";
import { getArea, player, type World } from "../src/game/world/world";
import { siteFor } from "../src/game/sim/build";
import { isDeepFall } from "../src/game/sim/rubble";
import { spawnLoose } from "../src/game/sim/inventory";
import { leaveBody } from "../src/game/sim/corpses";
import { manaWorks } from "../src/game/sim/mana";
import { paintZone, tileBox } from "../src/game/sim/zoning";
import { kindName } from "../src/game/view/buildUi";
import { events, frame, newWorld } from "./helpers";
import { DX, DY, PX, PY, dpx, drawn, dt } from "./support/dungeon";

const d = buildDungeon();
const collectors = (a: Parameters<typeof manaWorks>[0]) => [...manaWorks(a).parts.values()].filter((p) => p.prop.kind === "collector").length;
const ROOMS = Object.values(WORKS);
const inside = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
/** Every tile of fallen stone that a pick can clear. */
const FALLS: [number, number][] = [];
for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) if (d.grid[y * d.w + x] === T.RUBBLE && !d.deepFalls!.some((r) => inside(r, x, y))) FALLS.push([x, y]);
/** The ground that can be walked from the foot of the stair with these falls cleared (what stands on it is the audit's business). */
function walk(cleared: (x: number, y: number) => boolean) {
  const g = d.grid.slice(), seen = new Set([Math.floor(d.start.y / TS) * d.w + Math.floor(d.start.x / TS)]), todo = [...seen];
  for (const [x, y] of FALLS) if (cleared(x, y)) g[y * d.w + x] = T.FLOOR;
  while (todo.length) { const i = todo.pop()!; for (const j of [i - 1, i + 1, i - d.w, i + d.w]) if (!seen.has(j) && g[j] === T.FLOOR) { seen.add(j); todo.push(j); } }
  const at = (r: { x: number; y: number; w: number; h: number }) => { let n = 0; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (seen.has(y * d.w + x)) n++; return n; };
  return { seen, rooms: ROOMS.filter((r) => at(r) > 0).map((r) => r.name) };
}

test("the halls are one floor: sixteen rooms on one map, the works across the north of the halls, and the ways out are the stair and the quarry", () => {
  assert.deepEqual(d.rooms.map((r) => r.num).sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i + 1));
  for (const r of d.rooms) {
    assert.ok(r.x > 0 && r.y > 0 && r.x + r.w < d.w && r.y + r.h <= d.h, r.name);
    assert.equal(r.num > 12, r.y + r.h <= HALLS_AT.y, `${r.name}: the works lie north of the halls`);
    for (const o of d.rooms) assert.ok(o === r || o.x >= r.x + r.w || r.x >= o.x + o.w || o.y >= r.y + r.h || r.y >= o.y + o.h, `${r.name} and ${o.name} lie apart`);
  }
  assert.deepEqual(d.exits.map((e) => e.label), ["SURFACE STAIR", "QUARRY"]);
  assert.deepEqual(d.portals!.map((p) => [p.id, p.to.area]), [["stair_up", OVERWORLD_ID], ["pit", UNDER2_ID]], "one up, one down");
});

test("the old halls are set down as they were: their own ground, rooms and things, each under its old id, twenty rows further down", () => {
  const h = buildHalls(), changed: string[] = [];
  for (let y = 0; y < HALLS_H; y++) for (let x = 0; x < HALLS_W; x++) {
    const t = d.grid[(y + HALLS_AT.y) * d.w + x + HALLS_AT.x];
    if (t !== h.grid[y * HALLS_W + x]) changed.push(`${x},${y}`);
  }
  assert.deepEqual(changed, ["21,0", "22,0", "49,0", "50,0"], "but for the heads of the two long corridors, which go on north now");
  const now = new Map(d.props.map((p) => [p.id, p]));
  for (const p of h.props) assert.deepEqual([now.get(p.id)?.kind, now.get(p.id)?.x, now.get(p.id)?.y], [p.kind, p.x + HALLS_AT.x * TS, p.y + HALLS_AT.y * TS], p.id);
  const was = new Set(h.props.map((p) => p.id));
  for (const p of d.props) assert.ok(was.has(p.id) || p.id!.startsWith("w."), `${p.id}: what the works brought is told apart by its id`);
  assert.equal(new Set(d.props.map((p) => p.id)).size, d.props.length);
});

test("as the place is found nobody can get to the works; each long corridor opens one side of them, and the fall in the gallery the other and the quarry", () => {
  assert.deepEqual(walk(() => false).rooms, []);
  const west = (x: number, y: number) => x <= 24 && y >= 19 && y <= 26, east = (x: number, y: number) => x >= 48 && x <= 51 && y >= 19 && y <= 26;
  const gallery = (x: number, y: number) => x >= 31 && x <= 40 && y >= 9 && y <= 12;
  assert.deepEqual(walk(west).rooms, ["MANA RESERVE"]);
  assert.deepEqual(walk(east).rooms, ["STORES", "FUNGUS GARDEN"]);
  assert.deepEqual(walk((x, y) => east(x, y) || gallery(x, y)).rooms, ["MANA RESERVE", "QUARRY HEAD", "STORES", "FUNGUS GARDEN"]);
  // and none of it is out of a pick's reach, nor is any ground left over once it is all cleared
  const w = newWorld(), a = getArea(w, "dungeon"), all = walk(() => true).seen;
  for (const [x, y] of WORKS_FALLS) assert.ok(d.grid[y * d.w + x] === T.RUBBLE && !isDeepFall(a, ...dt(x, y)), `${x},${y}`);
  for (let y = 0; y < HALLS_AT.y; y++) for (let x = 0; x < d.w; x++) if (d.grid[y * d.w + x] === T.FLOOR) assert.ok(all.has(y * d.w + x), `${x},${y} cannot be got to`);
});

test("the quarry is a planned part of the works: its one door is on the gallery between the reserve and the stores, far from the stair and nowhere near the gaol", () => {
  const Q = WORKS.quarry, pit = d.props.find((p) => p.kind === "quarrypit")!, exit = d.exits.find((e) => e.label === "QUARRY")!;
  assert.ok(inside(Q, Math.floor(pit.x / TS), Math.floor((pit.y - 1) / TS)) && inside(Q, exit.x, exit.y) && exit.dir === "down");
  // every way in or out of the room, as it was built
  const doors: string[] = [];
  for (let y = Q.y; y < Q.y + Q.h; y++) for (let x = Q.x; x < Q.x + Q.w; x++) for (const [i, j] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
    if (!inside(Q, i, j) && d.plan[j * d.w + i] === T.FLOOR) doors.push(`${i},${j}`);
  }
  assert.deepEqual(doors, ["35,11", "36,11"]);
  assert.ok(WORKS.reserve.x + WORKS.reserve.w <= Q.x && Q.x + Q.w <= WORKS.stores.x, "between the reserve and the stores");
  assert.ok(drawn(GATE_EXIT).y - (Q.y + Q.h) > 50, "at the other end of the place from the stair");
  const gaol = d.rooms.find((r) => r.name === "GAOL")!;
  assert.ok(gaol.y - (Q.y + Q.h) > 20);
  // the way in is broken as it is found, and what lies below is the floor under this one (tests/quarry.test.ts)
  assert.ok((pit.startHp ?? 1) < 0.2 && AREAS[UNDER2_ID]);
});

test("twenty years on, each room of the works has its damage: crystals broken, shelves down and looted bare, beds dried out", () => {
  const w = newWorld(), a = getArea(w, "dungeon");
  const things = (r: (typeof ROOMS)[number]) => a.props.filter((p) => inside(r, Math.floor(p.x / TS) - DX, Math.floor((p.y - 1) / TS) - DY));
  for (const r of ROOMS) assert.ok(WORKS_FALLS.some(([x, y]) => inside(r, x, y) || (r === WORKS.quarry && x >= 35 && x <= 36 && y === 11)), `${r.name}: part of the vault is down`);
  const reserve = things(WORKS.reserve).filter((p) => p.kind === "manacrystal");
  assert.ok(reserve.length >= 15 && reserve.filter(isDamaged).length > reserve.length / 2);
  assert.ok(things(WORKS.stores).filter((p) => p.kind === "storerack_fallen").length >= 3);
  // looted: nothing in any of them holds a thing or can be opened for one, and what lies about is scrap
  for (const r of ROOMS) for (const p of things(r)) assert.ok(!p.item && !p.container && !p.inventory?.some(Boolean) && !propDef(p.kind).storage, `${p.id} holds something`);
  assert.deepEqual(a.loose.filter((l) => l.y < PY + HALLS_AT.y * TS).map((l) => l.item).sort(), ["cut_stone", "planks"]);
  const beds = things(WORKS.garden);
  assert.ok(beds.some((p) => p.kind === "bigcap") && beds.filter((p) => p.kind === "fungushusk").length >= 5, "half the garden is overgrown, and half is dead");
});

test("what stands in the works has a name fit to be shown under the pointer, not the id of its kind", () => {
  const kinds = new Set(d.props.filter((p) => p.id.startsWith("w.")).map((p) => p.kind));
  for (const k of kinds) if (k.includes("_") || /^(mana|conduit|garden|fungus|quarry|bigcap)/.test(k)) assert.ok(propDef(k).title, `${k} has no title (content/props.ts)`);
  assert.equal(kindName("manacrystal"), "RESERVE CRYSTAL");
  assert.equal(kindName("shelf_fallen"), "FALLEN SHELF", "others have theirs in content/propNames.ts");
  assert.equal(kindName("goblin_fire"), "GOBLIN FIRE", "and the rest go by their kinds");
});

test("the garden's beds are ground of their own, tile by tile, that something can be set on: so that later they can be planted", () => {
  const w = newWorld(), a = getArea(w, "dungeon"), G = WORKS.garden, beds: [number, number][] = [];
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) if (d.style[y * d.w + x] === HF.BED) beds.push([x, y]);
  assert.equal(beds.length, 64);
  for (const [x, y] of beds) { assert.ok(inside(G, x, y)); assert.ok(d.grid[y * d.w + x] === T.FLOOR || WORKS_FALLS.some(([i, j]) => i === x && j === y), `${x},${y}`); }
  const free = beds.filter(([x, y]) => siteFor(w, a, "chair", ...dt(x, y)).ok);
  assert.ok(free.length > 20, `${free.length} of them stand empty`);
});

// ------------------------------------------------------------------ v54
const json = <V>(v: V): V => JSON.parse(JSON.stringify(v));
/** A save of today, written as the last version wrote it: the halls at the top of a map 56 rows high. */
const before = (w: World) => asV53Layout(json(serialize(w)));

test("save v53: the halls and all that was done in them move twenty rows down the longer map, and the round trip is exact", () => {
  const w = newWorld(), pl = player(w), a = getArea(w, "dungeon");
  frame(w);
  const fall = fromHalls(56, 35);
  a.setTile(fall.x, fall.y, T.FLOOR);
  a.damageTile(fall.x, fall.y + 1, 2);
  spawnLoose(a, "planks", 3, PX + 33 * TS + 8, PY + 50 * TS + 11);
  const built = a.addProp("chest", PX + 35 * TS + 8, PY + 52 * TS + 14);
  a.addDecal?.({ kind: "scorch", x: PX + 500, y: PY + 1000 } as never);
  const slime = w.actors.find((b) => b.definition === "rock_slime")!;
  leaveBody(w, slime);
  paintZone(w, "dungeon", ...dt(33, 50), tileBox(...dt(33, 50), ...dt(36, 52)));
  Object.assign(pl, dpx(36, 71, 8, 11));
  events(w);

  const now = json(serialize(w)), old = before(w);
  // as it was: every place twenty rows up, on the map of 56 rows
  assert.equal(old.version, 53);
  const me = old.actors.find((b: any) => b.id === pl.id);
  assert.deepEqual([me.x, me.y], [36 * TS + 8, 51 * TS + 11]);
  const was = old.areas.dungeon;
  assert.deepEqual(was.tiles, [[35 * 72 + 56, T.FLOOR]]);
  assert.deepEqual(was.tileDmg, [[36 * 72 + 56, 2]]);
  assert.deepEqual([was.looseAdded[0].x, was.looseAdded[0].y], [33 * TS + 8, 30 * TS + 11]);
  assert.deepEqual([was.propsAdded[0].id, was.propsAdded[0].y], [built.id, 32 * TS + 14]);
  assert.equal(old.corpses[0].y, now.corpses[0].y - PY - 20 * TS);
  assert.deepEqual(old.zoning.zones[0].runs.slice(0, 2), [30, 33]);
  // and as it is now
  const { version: _v, ...rest } = migrateStill(old) as any, { version: _w, ...today } = now;
  assert.deepEqual(rest, today);
  const up = deserialize(migrate(before(w))), b = getArea(up, "dungeon");
  assert.equal(b.tile(fall.x, fall.y), T.FLOOR);
  assert.equal(b.prop(built.id)?.y, PY + 52 * TS + 14);
  // with the works there to be found, as in a new game
  assert.equal(collectors(b), 8);
  assert.equal(b.tile(...dt(21, 20)), a.tile(...dt(21, 20)));
});

test("save v53: a body where a collector stands now is set down beside it in the same room; one anywhere else is only moved with the halls", () => {
  const w = newWorld(), pl = player(w), at = getArea(w, "dungeon").prop("w.collector_cracked@19,32")!, box = at.box!;
  Object.assign(pl, { x: at.x, y: at.y - 1 });
  const up = deserialize(migrate(before(w))), me = player(up);
  assert.ok(me.x + 5 <= box[0] || me.x - 5 >= box[2] || me.y <= box[1] || me.y - 5 >= box[3], `${me.x},${me.y} is clear of it`);
  assert.ok(Math.hypot(me.x - at.x, me.y - at.y) <= 40);
  const room = d.rooms.find((r) => r.num === 3)!;
  assert.ok(inside(room, Math.floor(me.x / TS) - DX, Math.floor((me.y - 1) / TS) - DY), "and still in the translocation room");
  Object.assign(pl, { x: at.x - 60, y: at.y });
  const on = player(deserialize(migrate(before(w))));
  assert.deepEqual([on.x, on.y], [at.x - 60, at.y]);
});

test("save v53: what the player built stays where it is, and a collector that would stand in it is left out", () => {
  const w = newWorld(), a = getArea(w, "dungeon"), at = a.prop("w.collector_broken@16,58")!, x = at.x, y = at.y;
  a.removeProp(at.id);
  const mine = a.addProp("chest", x, y);
  const s = before(w);
  s.areas.dungeon.propsRemoved = s.areas.dungeon.propsRemoved.filter((id: string) => !id.startsWith("w.")); // (nothing of the works was known then)
  const b = getArea(deserialize(migrate(s)), "dungeon");
  assert.deepEqual([b.prop(mine.id)?.x, b.prop(mine.id)?.y], [x, y]);
  assert.equal(b.prop(at.id), undefined);
  assert.equal(collectors(b), 7, "the other seven are there");
});
