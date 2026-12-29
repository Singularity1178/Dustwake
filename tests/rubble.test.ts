// The dungeon's fallen stone: where it lies, and breaking it up with a pick head (sim/rubble.ts).
// Headless, through stepPlayer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { player, getArea, currentArea, setFlag, type World } from "../src/game/world/world";
import { FLAGS } from "../src/game/content/flags";
import { asV53Layout, serialize, deserialize, migrate, SAVE_VERSION } from "../src/game/world/save";
import { buildDungeon, HALL_FALLS } from "../src/game/map";
import { WORKS_FALLS } from "../src/game/works";
import { GATE_PASSAGE, fromHalls } from "../src/game/content/geography";
import { T, TS } from "../src/game/content/tiles";
import { isDeepFall } from "../src/game/sim/rubble";
import { decalBounds } from "../src/game/art/decals";
import { events, newWorld, punchAt } from "./helpers";
import { DX, DY, PX, PY, changedTiles, dpx, drawn, dt } from "./support/dungeon";

const HEAD = "head_pickaxe", FINE = "head_pickaxe_fine";
/** Stand under tile (tx, ty) of the dungeon's drawing, facing up at it. */
function under(w: World, tx: number, ty: number) {
  const pl = player(w);
  pl.x = PX + tx * TS + 8; pl.y = PY + (ty + 1) * TS + 6; pl.vx = 0; pl.vy = 0; pl.facing = "up";
}
function armed(head: string | null) {
  const w = newWorld(), pl = player(w);
  if (head) pl.gear = { ...pl.gear, armR: head as never };
  return w;
}

test("without a pick head the stone holds, silently", () => {
  const w = armed(null), a = currentArea(w);
  under(w, 56, 55);
  events(w);
  punchAt(w);
  assert.equal(a.tile(...dt(56, 55)), T.RUBBLE);
  assert.equal(a.tileDmg.size, 0);
  const ev = events(w);
  assert.ok(ev.some((e) => e.t === "withstood"));
  assert.ok(!ev.some((e) => e.t === "message" && /PICK HEAD/.test(e.text)), "no hint text");
});

for (const [head, blows] of [[HEAD, 3], [FINE, 2]] as const) test(`${head}: one tile takes ${blows} slams, and only that tile`, () => {
  const w = armed(head), a = currentArea(w);
  assert.ok(player(w).gear && Object.values(player(w).gear!).includes(head));
  under(w, 56, 55);
  const before = a.grid.slice();
  for (let i = 1; i <= blows; i++) {
    assert.equal(a.tile(...dt(56, 55)), T.RUBBLE, `still standing before blow ${i}`);
    under(w, 56, 55);
    punchAt(w);
  }
  assert.equal(a.tile(...dt(56, 55)), T.FLOOR);
  assert.equal(changedTiles(a, before).length, 1, "cell by cell");
  assert.equal(a.tileDmg.size, 0);
});

test("pick heads on both arms stack: a plain and a fine head break a tile in one slam", () => {
  const w = newWorld(), pl = player(w), a = currentArea(w);
  setFlag(w, FLAGS.slotArmLeft);
  pl.gear = { ...pl.gear, armR: HEAD as never, armL: FINE as never };
  under(w, 56, 55);
  punchAt(w);
  assert.equal(a.tile(...dt(56, 55)), T.FLOOR);
  assert.equal(a.tileDmg.size, 0);
});

test("the falls at the ends of the halls, which shut off the works and the scullery, give like any other", () => {
  const w = armed(FINE), a = currentArea(w);
  for (const [tx, ty] of [[21, 25], [49, 23], [69, 66]] as const) {
    assert.ok(!isDeepFall(a, ...dt(tx, ty)));
    for (let i = 0; i < 2; i++) {
      assert.equal(a.tile(...dt(tx, ty)), T.RUBBLE);
      // (the kitchen's is approached from its west side)
      const pl = player(w);
      if (tx === 69) { pl.x = PX + tx * TS - 6; pl.y = PY + ty * TS + 12; pl.vx = 0; pl.vy = 0; pl.facing = "right"; } else under(w, tx, ty);
      punchAt(w);
    }
    assert.equal(a.tile(...dt(tx, ty)), T.FLOOR, `${tx},${ty} is cleared`);
  }
});

test("the surface stair's passage never gives: it is dug out from above, and it is the only fall that is not for the pick", () => {
  const w = armed(FINE), a = currentArea(w), P = GATE_PASSAGE, pl = player(w), tx = P.x + 1;
  assert.deepEqual(a.base.deepFalls, [{ ...P }]);
  pl.x = tx * TS + 8; pl.y = P.y * TS - 2; pl.vx = 0; pl.vy = 0; pl.facing = "down";
  events(w);
  for (let i = 0; i < 4; i++) { pl.facing = "down"; punchAt(w); }
  assert.equal(a.tile(tx, P.y), T.RUBBLE);
  assert.ok(events(w).some((e) => e.t === "message" && /TOO DEEP/.test(e.text)), "and says so");
  assert.equal(a.tileDmg.size, 0);
});

test("damage and a cleared tile survive a save", () => {
  const w = armed(HEAD);
  under(w, 56, 55);
  punchAt(w);
  const half = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(getArea(half, "dungeon").tileDmg.get((55 + DY) * getArea(half, "dungeon").w + 56 + DX), 2);
  for (let i = 0; i < 2; i++) { under(half, 56, 55); punchAt(half); }
  const done = deserialize(JSON.parse(JSON.stringify(serialize(half))));
  assert.equal(getArea(done, "dungeon").tile(...dt(56, 55)), T.FLOOR);
  assert.equal(getArea(done, "dungeon").tileDmg.size, 0);
});

test("a v26 save keeps the tile open where a body already stands under the new rock", () => {
  const w = newWorld(), pl = player(w);
  getArea(w, "dungeon").setTile(...dt(35, 47), T.FLOOR);
  Object.assign(pl, dpx(35, 47, 8, 12));
  const old = { ...asV53Layout(JSON.parse(JSON.stringify(serialize(w)))), version: 26 };
  old.areas.dungeon.tiles = [];
  const up = deserialize(migrate(old));
  assert.equal(getArea(up, "dungeon").tile(...dt(35, 47)), T.FLOOR);
  assert.equal(getArea(up, "dungeon").tile(...dt(36, 47)), T.RUBBLE);
});

test("a v27 save standing where the halls' new desk is steps clear of it, in the same room", () => {
  const w = newWorld(), pl = player(w);
  const L = PY + 20 * TS; // (the halls lie this much further down the map since v54)
  pl.area = "dungeon"; pl.x = PX + 284; pl.y = L + 100; // inside the translocation room's new desk (270..298 x 94..104 in the halls)
  const old = { ...asV53Layout(JSON.parse(JSON.stringify(serialize(w)))), version: 27 };
  const up = deserialize(migrate(old)), me = up.actors.find((a) => a.id === up.playerId)!;
  const inDesk = me.x + 5 > PX + 270 && me.x - 5 < PX + 298 && me.y > L + 94 && me.y - 5 < L + 104;
  assert.ok(!inDesk, `${me.x},${me.y}`);
  assert.ok(me.x - 5 >= PX + 48 && me.x + 5 <= PX + 320 && me.y - 5 >= L + 48 && me.y <= L + 256, "still in the room");
  assert.equal((migrate(old) as { version: number }).version, SAVE_VERSION);
});

/** Tiles walkable from the start, treating solid prop footprints' own tiles as open (the audit checks those). */
function reach(grid: Uint8Array, w: number, from: number) {
  const seen = new Set([from]), q = [from];
  while (q.length) { const i = q.pop()!; for (const j of [i - 1, i + 1, i - w, i + w]) if (!seen.has(j) && grid[j] === T.FLOOR) { seen.add(j); q.push(j); } }
  return seen;
}

/** Every fall set down by hand, in the dungeon's tiles: the halls' own, given in theirs, and the works'. */
const FALLS: (readonly [number, number])[] = [...HALL_FALLS.map(([x, y]) => { const t = drawn(fromHalls(x, y)); return [t.x, t.y] as const; }), ...WORKS_FALLS];

test("no loose fall in the halls cuts anything off: all the ground reachable without them still is", () => {
  const d = buildDungeon(), start = Math.floor(d.start.y / TS) * d.w + Math.floor(d.start.x / TS);
  const bare = d.grid.slice();
  for (const [x, y] of FALLS.slice(0, HALL_FALLS.length)) { assert.equal(d.grid[y * d.w + x], T.RUBBLE); bare[y * d.w + x] = T.FLOOR; }
  const open = reach(bare, d.w, start), now = reach(d.grid, d.w, start);
  const lost = [...open].filter((i) => !now.has(i) && d.grid[i] === T.FLOOR);
  assert.deepEqual(lost.map((i) => [i % d.w, Math.floor(i / d.w)]), []);
});

test("no fall lies on a prop, a loose item or a person", () => {
  const d = buildDungeon();
  const on = (x: number, y: number) => d.grid[Math.floor(y / TS) * d.w + Math.floor(x / TS)] === T.RUBBLE;
  for (const [x, y] of FALLS.filter(([, y]) => y !== drawn(GATE_PASSAGE).y - 1)) {
    for (const p of [...d.loose, ...(d.npcs ?? [])]) assert.ok(Math.floor(p.x / TS) !== x || Math.floor((p.y - 1) / TS) !== y, `${p.id} under ${x},${y}`);
    // (a mana line lies flat in the floor, and may well have a fall on top of it)
    for (const p of d.props) if (p.kind !== "rockpile" && !p.kind.startsWith("conduit")) assert.ok(Math.floor(p.x / TS) !== x || Math.floor((p.y - 1) / TS) !== y, `${p.id} under ${x},${y}`);
  }
  assert.ok(on(35 * TS + 8, 37 * TS));
});

test("the throne runner is one carpet, indexed over its whole length, under the fall between the halls", () => {
  const d = buildDungeon(), runs = d.decals.filter((c) => c.kind === "carpet");
  assert.equal(runs.length, 1);
  const c = runs[0], i = d.decals.indexOf(c), b = decalBounds(d.decals);
  assert.deepEqual([c.y, c.y + c.h!], [25 * TS, 61 * TS]);
  assert.equal(b[i * 4 + 3], 61 * TS, "baked chunks near its south end still draw it");
});
