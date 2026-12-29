// Mining a wall (sim/mining.ts): what gives, what holds, what comes of it, and that a blow with anything else to hit never
// brings a wall down. Headless, through stepPlayer. docs/sim/mining.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LODES, LODE_IDS, ROCK, lodeAt } from "../src/game/content/geology";
import { HW } from "../src/game/content/halls";
import { UNDER1_ID, UNDER2_ID, inDungeon } from "../src/game/content/levels";
import { OVERWORLD_ID } from "../src/game/content/places";
import { ITEMS, type ItemId } from "../src/game/content/items";
import { T, TS } from "../src/game/content/tiles";
import { MINE_TEXT, isMasonry, mined, rockAt } from "../src/game/sim/mining";
import { teleportTo } from "../src/game/sim/debug";
import { findPath } from "../src/game/sim/navigation";
import { zoneAt } from "../src/game/world/zones";
import { deserialize, serialize } from "../src/game/world/save";
import { getArea, player, type World } from "../src/game/world/world";
import { countItem } from "../src/game/sim/inventory";
import { events, newWorld, onGround, punchAt } from "./helpers";
import { TOWN_AT } from "./support/places";
import { DX, DY, dt, dungeonTiles } from "./support/dungeon";

const HEAD = "head_pickaxe", FINE = "head_pickaxe_fine";
/** A golem alone in a closed cell of plain rock, five tiles by three, a long way from anything: `at` is its middle tile. */
function cell(head: string | null) {
  const w = newWorld(), pl = player(w), at = { x: 900, y: 900 }, a = getArea(w, UNDER2_ID);
  for (let y = at.y - 6; y <= at.y + 6; y++) for (let x = at.x - 7; x <= at.x + 7; x++) {
    const i = y * a.w + x; a.setTile(x, y, Math.abs(x - at.x) < 3 && Math.abs(y - at.y) < 2 ? T.FLOOR : T.WALL); a.tvar[i] = 0; a.style[i] = HW.ROCK;
  }
  assert.ok(teleportTo(w, pl, UNDER2_ID, at.x * TS + 8, at.y * TS + 8));
  pl.gear = { ...pl.gear, armR: head as never, armL: undefined as never };
  return { w, a, at, top: { x: at.x, y: at.y - 2 } };
}
/** One blow at the wall over the tile the golem is put under. */
function strike(w: World, tx: number, ty: number) {
  const pl = player(w);
  pl.x = tx * TS + 8; pl.y = (ty + 1) * TS + 7; pl.vx = pl.vy = 0; pl.facing = "up";
  punchAt(w);
}
/** What there is of an item, on the ground or picked up. */
const have = (w: World, item: ItemId) => onGround(w, item) + countItem(player(w), item);
function dig(w: World, tx: number, ty: number, most = 40) {
  const a = getArea(w, player(w).area);
  let n = 0;
  while (a.tile(tx, ty) === T.WALL && n < most) { strike(w, tx, ty); n++; }
  return n;
}

test("the rock table: every lode has its own mark, harder than plain rock or as hard, and gives a thing that exists", () => {
  assert.equal(new Set(LODE_IDS.map((id) => LODES[id].tv)).size, LODE_IDS.length);
  for (const id of LODE_IDS) {
    const l = LODES[id];
    assert.equal(lodeAt(l.tv), id); assert.ok(l.work >= ROCK.work && ITEMS[l.gives.item] && l.gives.n > 0, id);
  }
  assert.equal(lodeAt(0), undefined); assert.equal(lodeAt(3), undefined, "the looks a plain wall may have are no lode");
});

test("a pick opens plain rock tile by tile: what was wall is floor, with its stone lying on it", () => {
  const { w, a, top } = cell(HEAD), before = a.grid.slice(), had = have(w, "stone");
  events(w);
  const blows = dig(w, top.x, top.y), hits = events(w).filter((e) => e.t === "rockHit");
  assert.ok(blows >= 2 && blows <= ROCK.work, `${blows} blows`);
  assert.equal(a.tile(top.x, top.y), T.FLOOR);
  assert.deepEqual(hits.map((e) => e.t === "rockHit" && e.cleared), [...Array(blows - 1).fill(false), true]);
  const changed: number[] = [];
  for (let i = 0; i < before.length; i++) if (before[i] !== a.grid[i]) changed.push(i);
  assert.deepEqual(changed, [top.y * a.w + top.x], "that tile and no other");
  assert.equal(have(w, "stone") - had, ROCK.gives.n);
  // on it goes: the tile behind is the next one
  assert.ok(dig(w, top.x, top.y - 1) > 0); assert.equal(a.tile(top.x, top.y - 1), T.FLOOR);
});

test("a better head is quicker, a lode slower than rock, and a fist gets nowhere", () => {
  const plain = cell(HEAD), fine = cell(FINE), bare = cell(null);
  const p = dig(plain.w, plain.top.x, plain.top.y), f = dig(fine.w, fine.top.x, fine.top.y);
  assert.ok(f < p, `${f} < ${p}`);
  const { w, a, top } = cell(HEAD);
  a.tvar[top.y * a.w + top.x] = LODES.diamond.tv;
  assert.ok(dig(w, top.x, top.y) > p);
  strike(bare.w, bare.top.x, bare.top.y); events(bare.w);
  strike(bare.w, bare.top.x, bare.top.y);
  assert.ok(events(bare.w).some((e) => e.t === "withstood"));
  assert.equal(bare.a.tile(bare.top.x, bare.top.y), T.WALL); assert.equal(bare.a.tileDmg.size, 0);
});

test("each lode gives what it holds", () => {
  for (const id of LODE_IDS) {
    const { w, a, top } = cell(FINE), had = have(w, LODES[id].gives.item);
    a.tvar[top.y * a.w + top.x] = LODES[id].tv;
    events(w); dig(w, top.x, top.y);
    const e = events(w).filter((x) => x.t === "rockHit").pop();
    assert.ok(e?.t === "rockHit" && e.cleared && e.lode === id, id);
    assert.equal(have(w, LODES[id].gives.item) - had, LODES[id].gives.n, id);
  }
});

test("a half-dug wall stays half-dug through a save, and a dug one stays open", () => {
  const { w, a, top } = cell(HEAD);
  dig(w, top.x, top.y); strike(w, top.x + 1, top.y);
  const half = mined(a, top.x + 1, top.y);
  assert.ok(half > 0 && half < 1);
  const b = getArea(deserialize(JSON.parse(JSON.stringify(serialize(w)))), UNDER2_ID);
  assert.equal(b.tile(top.x, top.y), T.FLOOR); assert.equal(b.tile(top.x + 1, top.y), T.WALL);
  assert.equal(mined(b, top.x + 1, top.y), half);
});

test("the rim of the map never gives, and neither does a wall with something hung on it", () => {
  const { w, a, top } = cell(HEAD), pl = player(w);
  for (let y = 1; y < 6; y++) a.setTile(300, y, T.FLOOR);
  events(w); strike(w, 300, 0);
  assert.equal(a.tile(300, 0), T.WALL);
  assert.ok(events(w).some((e) => e.t === "message" && e.text === MINE_TEXT.edge));
  pl.x = top.x * TS + 8; pl.y = (top.y + 1) * TS + 7;
  const p = a.addProp("rune_sconce", top.x * TS + 8, (top.y + 1) * TS, {});
  strike(w, top.x, top.y);
  assert.ok(events(w).some((e) => e.t === "message" && e.text === MINE_TEXT.hung)); assert.equal(mined(a, top.x, top.y), 0);
  a.removeProp(p.id);
  assert.ok(dig(w, top.x, top.y) > 0); assert.equal(a.tile(top.x, top.y), T.FLOOR);
});

test("only the ground can be mined: the halls' walls are rock and harder for being dressed, a house's or a town's are neither", () => {
  const w = newWorld(), dg = getArea(w, "dungeon"), top = getArea(w, OVERWORLD_ID);
  let dressed = 0, walls = 0;
  for (const { x, y } of dungeonTiles()) if (dg.tile(x, y) === T.WALL) {
    const r = rockAt(dg, x, y)!; walls++;
    if (isMasonry(dg.style[y * dg.w + x])) { dressed++; assert.equal(r.work, ROCK.masonry); }
  }
  assert.ok(dressed > walls / 4, "most of what faces a room was laid by hand");
  const x0 = TOWN_AT.x / TS, y0 = TOWN_AT.y / TS;
  for (let y = y0; y < y0 + 60; y++) for (let x = x0; x < x0 + 90; x++) assert.equal(rockAt(top, x, y), null);
});

test("the dungeon is part of its floor: out through a wall of it, on through the rock, and back in through another, on foot all the way", () => {
  const w = newWorld(), pl = player(w), a = getArea(w, UNDER1_ID), start = { x: pl.x, y: pl.y };
  w.actors = [pl];
  pl.gear = { ...pl.gear, armR: FINE as never, armL: undefined as never };
  /** Dig from where the golem is to a tile, along a row or a column, walking into each one as it opens. */
  const tunnel = (dx: number, dy: number, tx: number, ty: number) => {
    let x = Math.floor(pl.x / TS), y = Math.floor((pl.y - 1) / TS), dug = 0;
    while (x !== tx || y !== ty) {
      x += dx; y += dy;
      for (let n = 0; a.tile(x, y) === T.WALL; n++) {
        assert.ok(n < 40, `${x - DX},${y - DY} does not give`);
        pl.vx = pl.vy = 0; pl.facing = dx < 0 ? "left" : dx > 0 ? "right" : dy < 0 ? "up" : "down";
        punchAt(w);
        if (a.tile(x, y) !== T.WALL) dug++;
      }
      assert.equal(a.tile(x, y), T.FLOOR, `${x - DX},${y - DY}`);
      Object.assign(pl, { x: x * TS + 8, y: y * TS + 12 });
    }
    return dug;
  };
  // out of the artificery, where the golem wakes, by its west wall, and off the ground the dungeon stands on
  const [wx, wy] = dt(5, 60);
  assert.equal(a.tile(wx, wy), T.FLOOR);
  Object.assign(pl, { x: wx * TS + 8, y: wy * TS + 12 });
  assert.ok(tunnel(-1, 0, DX - 6, wy) >= 10);
  assert.ok(!inDungeon(UNDER1_ID, Math.floor(pl.x / TS), wy)); assert.equal(zoneAt(a, pl.x, pl.y), null);
  assert.equal(pl.area, UNDER1_ID, "it never left the floor");
  // round by the south, and up into the chapel through its south wall
  tunnel(0, 1, DX - 6, DY + 80); tunnel(1, 0, DX + 25, DY + 80); tunnel(0, -1, DX + 25, DY + 73);
  assert.equal(zoneAt(a, pl.x, pl.y)?.id, "dungeon");
  // a way like any other: from out in the rock to the bench the golem woke on, for whoever walks
  Object.assign(pl, { x: (DX - 6) * TS + 8, y: (DY + 70) * TS + 12 });
  assert.ok(findPath(w, pl, { ...start, range: 12 }, false)?.length);
  const b = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(Buffer.compare(Buffer.from(getArea(b, UNDER1_ID).grid), Buffer.from(a.grid)), 0, "and it is all there after a save");
});

test("a wall is the last thing a blow counts for: a rock in the way takes it, and the wall behind is not touched", () => {
  const { w, a, top } = cell(HEAD);
  a.addProp("rock", top.x * TS + 8, (top.y + 1) * TS + 6, {});
  const pl = player(w);
  pl.x = top.x * TS + 8; pl.y = (top.y + 2) * TS + 6; pl.facing = "up"; pl.vx = pl.vy = 0;
  events(w); punchAt(w);
  assert.ok(!events(w).some((e) => e.t === "rockHit"), "the rock took it"); assert.equal(a.tileDmg.size, 0);
});
