// The halls' fallen stone: where it lies, and breaking it up with a pick head (sim/rubble.ts).
// Headless, through stepPlayer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { player, getArea, currentArea, setFlag, type World } from "../src/game/world/world";
import { FLAGS } from "../src/game/content/flags";
import { serialize, deserialize, migrate, SAVE_VERSION } from "../src/game/world/save";
import { buildDungeon, HALL_FALLS } from "../src/game/map";
import { T, TS } from "../src/game/content/tiles";
import { isDeepFall } from "../src/game/sim/rubble";
import { decalBounds } from "../src/game/art/decals";
import { events, newWorld, punchAt } from "./helpers";

const HEAD = "head_pickaxe", FINE = "head_pickaxe_fine";
/** Stand under tile (tx, ty) facing up at it. */
function under(w: World, tx: number, ty: number) {
  const pl = player(w);
  pl.x = tx * TS + 8; pl.y = (ty + 1) * TS + 6; pl.vx = 0; pl.vy = 0; pl.facing = "up";
}
function armed(head: string | null) {
  const w = newWorld(), pl = player(w);
  if (head) pl.gear = { ...pl.gear, armR: head as never };
  return w;
}

test("without a pick head the stone holds, silently", () => {
  const w = armed(null), a = currentArea(w);
  under(w, 56, 35);
  events(w);
  punchAt(w);
  assert.equal(a.tile(56, 35), T.RUBBLE);
  assert.equal(a.tileDmg.size, 0);
  const ev = events(w);
  assert.ok(ev.some((e) => e.t === "withstood"));
  assert.ok(!ev.some((e) => e.t === "message" && /PICK HEAD/.test(e.text)), "no hint text");
});

for (const [head, blows] of [[HEAD, 3], [FINE, 2]] as const) test(`${head}: one tile takes ${blows} slams, and only that tile`, () => {
  const w = armed(head), a = currentArea(w);
  assert.ok(player(w).gear && Object.values(player(w).gear!).includes(head));
  under(w, 56, 35);
  const before = a.grid.slice();
  for (let i = 1; i <= blows; i++) {
    assert.equal(a.tile(56, 35), T.RUBBLE, `still standing before blow ${i}`);
    under(w, 56, 35);
    punchAt(w);
  }
  assert.equal(a.tile(56, 35), T.FLOOR);
  assert.equal([...a.grid].filter((t, i) => t !== before[i]).length, 1, "cell by cell");
  assert.equal(a.tileDmg.size, 0);
});

test("pick heads on both arms stack: a plain and a fine head break a tile in one slam", () => {
  const w = newWorld(), pl = player(w), a = currentArea(w);
  setFlag(w, FLAGS.slotArmLeft);
  pl.gear = { ...pl.gear, armR: HEAD as never, armL: FINE as never };
  under(w, 56, 35);
  punchAt(w);
  assert.equal(a.tile(56, 35), T.FLOOR);
  assert.equal(a.tileDmg.size, 0);
});

test("the three deep falls and the stair's passage never give", () => {
  const w = armed(FINE), a = currentArea(w);
  for (const [tx, ty] of [[21, 5], [49, 3], [69, 46]] as const) {
    assert.ok(isDeepFall(a, tx, ty));
    // (the kitchen's is approached from its west side)
    const pl = player(w);
    if (tx === 69) { pl.x = tx * TS - 6; pl.y = ty * TS + 12; pl.facing = "right"; } else under(w, tx, ty);
    events(w);
    for (let i = 0; i < 4; i++) punchAt(w);
    assert.equal(a.tile(tx, ty), T.RUBBLE);
    assert.ok(events(w).some((e) => e.t === "message" && /TOO DEEP/.test(e.text)), `${tx},${ty} says so`);
  }
  assert.equal(a.tileDmg.size, 0);
  assert.ok(isDeepFall(a, 35, 52));
});

test("damage and a cleared tile survive a save", () => {
  const w = armed(HEAD);
  under(w, 56, 35);
  punchAt(w);
  const half = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(getArea(half, "dungeon").tileDmg.get(35 * 72 + 56), 2);
  for (let i = 0; i < 2; i++) { under(half, 56, 35); punchAt(half); }
  const done = deserialize(JSON.parse(JSON.stringify(serialize(half))));
  assert.equal(getArea(done, "dungeon").tile(56, 35), T.FLOOR);
  assert.equal(getArea(done, "dungeon").tileDmg.size, 0);
});

test("a v26 save keeps the tile open where a body already stands under the new rock", () => {
  const w = newWorld(), pl = player(w);
  getArea(w, "dungeon").setTile(35, 27, T.FLOOR);
  pl.x = 35 * TS + 8; pl.y = 27 * TS + 12;
  const old = JSON.parse(JSON.stringify({ ...serialize(w), version: 26 }));
  old.areas.dungeon.tiles = [];
  const up = deserialize(migrate(old));
  assert.equal(getArea(up, "dungeon").tile(35, 27), T.FLOOR);
  assert.equal(getArea(up, "dungeon").tile(36, 27), T.RUBBLE);
});

test("a v27 save standing where the halls' new desk is steps clear of it, in the same room", () => {
  const w = newWorld(), pl = player(w);
  pl.area = "dungeon"; pl.x = 284; pl.y = 100; // inside the translocation room's new desk (270..298 x 94..104)
  const old = JSON.parse(JSON.stringify({ ...serialize(w), version: 27 }));
  const up = deserialize(migrate(old)), me = up.actors.find((a) => a.id === up.playerId)!;
  const inDesk = me.x + 5 > 270 && me.x - 5 < 298 && me.y > 94 && me.y - 5 < 104;
  assert.ok(!inDesk, `${me.x},${me.y}`);
  assert.ok(me.x - 5 >= 48 && me.x + 5 <= 320 && me.y - 5 >= 48 && me.y <= 256, "still in the room");
  assert.equal((migrate(old) as { version: number }).version, SAVE_VERSION);
});

/** Tiles walkable from the start, treating solid prop footprints' own tiles as open (the audit checks those). */
function reach(grid: Uint8Array, w: number, from: number) {
  const seen = new Set([from]), q = [from];
  while (q.length) { const i = q.pop()!; for (const j of [i - 1, i + 1, i - w, i + w]) if (!seen.has(j) && grid[j] === T.FLOOR) { seen.add(j); q.push(j); } }
  return seen;
}

test("no moved fall cuts anything off: all the ground reachable without them still is", () => {
  const d = buildDungeon(), start = Math.floor(d.start.y / TS) * d.w + Math.floor(d.start.x / TS);
  const bare = d.grid.slice();
  for (const [x, y] of HALL_FALLS) bare[y * d.w + x] = T.FLOOR;
  const open = reach(bare, d.w, start), now = reach(d.grid, d.w, start);
  const lost = [...open].filter((i) => !now.has(i) && d.grid[i] === T.FLOOR);
  assert.deepEqual(lost.map((i) => [i % d.w, Math.floor(i / d.w)]), []);
});

test("no fall lies on a prop, a loose item or a person", () => {
  const d = buildDungeon();
  const on = (x: number, y: number) => d.grid[Math.floor(y / TS) * d.w + Math.floor(x / TS)] === T.RUBBLE;
  for (const [x, y] of HALL_FALLS.filter(([, y]) => y !== 49)) {
    for (const p of [...d.loose, ...(d.npcs ?? [])]) assert.ok(Math.floor(p.x / TS) !== x || Math.floor((p.y - 1) / TS) !== y, `${p.id} under ${x},${y}`);
    for (const p of d.props) if (p.kind !== "rockpile") assert.ok(Math.floor(p.x / TS) !== x || Math.floor((p.y - 1) / TS) !== y, `${p.id} under ${x},${y}`);
  }
  assert.ok(on(35 * TS + 8, 17 * TS));
});

test("the throne runner is one carpet, indexed over its whole length, under the fall between the halls", () => {
  const d = buildDungeon(), runs = d.decals.filter((c) => c.kind === "carpet");
  assert.equal(runs.length, 1);
  const c = runs[0], i = d.decals.indexOf(c), b = decalBounds(d.decals);
  assert.deepEqual([c.y, c.y + c.h!], [5 * TS, 41 * TS]);
  assert.equal(b[i * 4 + 3], 41 * TS, "baked chunks near its south end still draw it");
});
