// Ladders anybody can build between the world's levels (sim/shafts.ts): built from either end, straight up and down, walked
// like any stair, shut while broken, gone when taken apart, and kept in a save. docs/world/levels.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { UNDER1_ID, UNDER2_ID, below, inDungeon, underHalls } from "../src/game/content/levels";
import { OVERWORLD_ID } from "../src/game/content/places";
import { DURABILITY, isBroken } from "../src/game/content/durability";
import { T, TS } from "../src/game/content/tiles";
import { firstHops, meansOf } from "../src/game/sim/routes";
import { portalOpen, portalsOf } from "../src/game/sim/portals";
import { siteFor } from "../src/game/sim/build";
import { SHAFTS, shaftId } from "../src/game/sim/shafts";
import { grantBuildKit, teleportTo } from "../src/game/sim/debug";
import { getArea, player, setFlag, type World } from "../src/game/world/world";
import { asV60Layout, deserialize, migrate, serialize } from "../src/game/world/save";
import { FLAGS } from "../src/game/content/flags";
import { rockHolds } from "../src/game/sim/mining";
import { build, events, finishWork, frame, frames, newWorld, propItem, standAt, takeApart } from "./helpers";
import { TOWN_AT } from "./support/places";
import { floorOf, houseById } from "../src/game/world/houses";
import { roomOf } from "../src/game/world/rooms";
import { DX, DY, dt } from "./support/dungeon";

/** The middle of the halls. */
const HALL = dt(36, 48);
/** A golem with a builder's kit, standing on a tile of an area. */
function kit(area: string, tx: number, ty: number) {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm); grantBuildKit(w, pl);
  const a = getArea(w, area);
  assert.ok(teleportTo(w, pl, area, tx * TS + 8, ty * TS + 8));
  return { w, pl, a };
}
const climb = (w: World, id: string) => { standAt(w, propItem(w, id)); frame(w, { ix: 0, iy: 0, use: true }); finishWork(w); };
const reload = (w: World) => deserialize(JSON.parse(JSON.stringify(serialize(w))));
/** A free floor tile of an area near a tile where a recipe may go. */
function site(w: World, area: string, recipe: string, cx: number, cy: number) {
  const a = getArea(w, area);
  for (let r = 0; r < 30; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) === r && siteFor(w, a, recipe, x, y).ok) return { x, y };
  throw new Error(`nowhere for ${recipe}`);
}

test("a ladder down from the halls comes out on the tile straight under, through whatever rock is there, and goes both ways", () => {
  const { w, pl, a } = kit("dungeon", ...HALL), s = site(w, "dungeon", "shaft_down", ...HALL), u = s;
  const made = build(w, "shaft_down", s.x, s.y);
  assert.equal(made.id, shaftId("down", s.x, s.y));
  const deep = getArea(w, UNDER2_ID), foot = deep.prop(shaftId("up", u.x, u.y))!;
  assert.ok(foot, "the other end stands under it"); assert.equal(foot.kind, "shaftup");
  assert.deepEqual([deep.tile(u.x, u.y), deep.tile(u.x, u.y + 1)], [T.FLOOR, T.FLOOR], "dug out, with room to step off");
  climb(w, made.id);
  assert.equal(pl.area, UNDER2_ID); assert.deepEqual([Math.floor(pl.x / TS), Math.floor(pl.y / TS)], [u.x, u.y + 1]);
  climb(w, foot.id);
  assert.equal(pl.area, "dungeon"); assert.deepEqual([Math.floor(pl.x / TS), Math.floor(pl.y / TS)], [s.x, s.y + 1]);
  assert.ok(portalsOf(a).some((p) => p.id === made.id));
});

test("from open country it is one floor at a time: the surface, the dungeon's floor, the quarry's, and the same back up", () => {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm); grantBuildKit(w, pl);
  const s = site(w, OVERWORLD_ID, "shaft_down", 1500, 1500);
  assert.ok(teleportTo(w, pl, OVERWORLD_ID, s.x * TS + 8, (s.y + 1) * TS + 8));
  const here = () => [pl.area, Math.floor(pl.x / TS), Math.floor(pl.y / TS)];
  climb(w, build(w, "shaft_down", s.x, s.y).id);
  assert.deepEqual(here(), [UNDER1_ID, s.x, s.y + 1], "no dungeon there, and still its floor");
  assert.ok(!w.areas.has(UNDER2_ID), "the quarry's floor was not touched");
  // room to set another beside it, and on down
  const mid = getArea(w, UNDER1_ID);
  for (const y of [s.y, s.y + 1]) for (let x = s.x + 1; x <= s.x + 3; x++) mid.setTile(x, y, T.FLOOR);
  const second = build(w, "shaft_down", s.x + 2, s.y);
  climb(w, second.id);
  assert.deepEqual(here(), [UNDER2_ID, s.x + 2, s.y + 1]);
  // up from down there: a ladder of its own, into rock nobody has opened, and that is floor 1 again
  const deep = getArea(w, UNDER2_ID);
  for (const y of [s.y, s.y + 1]) for (let x = s.x + 3; x <= s.x + 7; x++) deep.setTile(x, y, T.FLOOR);
  climb(w, build(w, "shaft_up", s.x + 6, s.y).id);
  assert.deepEqual(here(), [UNDER1_ID, s.x + 6, s.y + 1]);
  climb(w, shaftId("up", s.x, s.y));
  assert.deepEqual(here(), [OVERWORLD_ID, s.x, s.y + 1]);
  assert.equal(firstHops(w, meansOf(pl), UNDER2_ID, OVERWORLD_ID).length > 0, true, "a road like any other to whoever plans one");
});

test("a push held through a ladder does not take the golem straight back: it is let go first", () => {
  const { w, pl } = kit("dungeon", ...HALL), s = site(w, "dungeon", "shaft_down", ...HALL);
  const made = build(w, "shaft_down", s.x, s.y);
  standAt(w, propItem(w, made.id));
  const up = { ix: 0, iy: -1, use: false };
  frames(w, 60, up);
  assert.equal(pl.area, UNDER2_ID, "gone down, and stayed down");
  frame(w, { ix: 0, iy: 0, use: false });
  frames(w, 60, up);
  assert.equal(pl.area, "dungeon", "let go and pushed again, it climbs back and stays");
});

test("over the dungeon a ladder from the surface comes out in the dungeon, on the same floor as one anywhere else", () => {
  const w = newWorld(), s = site(w, OVERWORLD_ID, "shaft_down", ...dt(36, 60));
  assert.deepEqual(below(OVERWORLD_ID, s.x, s.y), { area: UNDER1_ID, tx: s.x, ty: s.y }); assert.ok(inDungeon(UNDER1_ID, s.x, s.y));
  const mid = getArea(w, UNDER1_ID);
  for (const x of [DX - 1, DX, DX + 1]) assert.equal(rockHolds(mid, x, DY + 10), null, "and its edge is rock like any other");
});

test("a save from before v60: a ladder that went two floors is led through floor 1, and both ends of it still work", () => {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm); grantBuildKit(w, pl);
  const top = getArea(w, OVERWORLD_ID), deep = getArea(w, UNDER2_ID), s = site(w, OVERWORLD_ID, "shaft_down", 1500, 1500), at = { x: s.x * TS + 8, y: s.y * TS + 14 };
  top.addProp("shaftdown", at.x, at.y, { recipe: "shaft_down" }, shaftId("down", s.x, s.y));
  for (const y of [s.y, s.y + 1]) deep.setTile(s.x, y, T.FLOOR);
  deep.addProp("shaftup", at.x, at.y, { recipe: "shaft_up" }, shaftId("up", s.x, s.y));
  assert.ok(teleportTo(w, pl, UNDER2_ID, at.x, at.y + 10));
  const raw = asV60Layout(JSON.parse(JSON.stringify(serialize(w)))); raw.version = 59;
  const b = deserialize(raw), p = player(b), foot = getArea(b, UNDER2_ID).propsOfKind("shaftup");
  assert.equal(foot.length, 1);
  climb(b, foot[0].id); assert.equal(p.area, UNDER1_ID);
  climb(b, shaftId("up", s.x, s.y)); assert.equal(p.area, OVERWORLD_ID);
  climb(b, shaftId("down", s.x, s.y)); assert.equal(p.area, UNDER1_ID);
  climb(b, getArea(b, UNDER1_ID).propsOfKind("shaftdown")[0].id); assert.equal(p.area, UNDER2_ID);
});

test("save v60: the dungeon and the rock round it were two maps; what was done in each is on the one floor, where it was", () => {
  const w = newWorld(), pl = player(w), a = getArea(w, UNDER1_ID), [hx, hy] = dt(35, 47), out = { x: 1500, y: 1500 };
  setFlag(w, FLAGS.golemArm); getArea(w, OVERWORLD_ID); getArea(w, UNDER2_ID);
  a.setTile(hx, hy, T.FLOOR);
  const chest = a.addProp("chest", hx * TS + 8, hy * TS + 14);
  const old = asV60Layout(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(old.version, 60);
  assert.deepEqual(old.areas.dungeon.tiles, [[47 * 72 + 35, T.FLOOR]]);
  // out in the rock, in its own map of then: a hole dug, a chest in it, and the golem
  const i = out.y * a.w + out.x;
  old.areas.under1 = { tiles: [[i, T.FLOOR], [i + a.w, T.FLOOR]], props: {}, looseTaken: [], looseAdded: [], looseSeq: 0, propsAdded: [{ ...old.areas.dungeon.propsAdded[0], x: out.x * TS + 8, y: out.y * TS + 14 }], propSeq: 1, propsRemoved: [], decalsAdded: [], ritual: null, laid: [23 * Math.ceil(a.w / 64) + 23] };
  const me = old.actors.find((b: { id: string }) => b.id === old.playerId);
  Object.assign(me, { area: "under1", x: out.x * TS + 8, y: (out.y + 1) * TS + 12 });
  const b = deserialize(migrate(old)), c = getArea(b, UNDER1_ID), p = player(b);
  assert.ok(!b.areas.has("under1"));
  assert.deepEqual([p.area, p.x, p.y], [UNDER1_ID, out.x * TS + 8, (out.y + 1) * TS + 12]);
  assert.deepEqual([c.tile(hx, hy), c.tile(out.x, out.y), c.tile(out.x, out.y + 1)], [T.FLOOR, T.FLOOR, T.FLOOR]);
  assert.deepEqual([c.prop(chest.id)!.x, c.prop(`under1/${chest.id}`)!.x], [chest.x, out.x * TS + 8]);
  assert.deepEqual(serialize(reload(b)).areas, serialize(b).areas);
  assert.equal(pl.area, UNDER1_ID);
});

test("a save from before v60: somebody in the quarry's fallen chamber, which is rock now, is set down in the drift", () => {
  const w = newWorld(), u = underHalls(70, -29);
  setFlag(w, FLAGS.golemArm); getArea(w, UNDER2_ID);
  const raw = asV60Layout(JSON.parse(JSON.stringify(serialize(w)))), me = raw.actors.find((a: { id: string }) => a.id === raw.playerId);
  raw.version = 59; me.area = UNDER2_ID; me.x = u.x * TS + 8; me.y = u.y * TS + 12;
  const b = deserialize(raw), p = player(b);
  assert.equal(getArea(b, UNDER2_ID).tileAtPx(p.x, p.y - 1), T.FLOOR);
});

test("where one cannot go: up under the wall of a house, down from the lowest floor, or with no room to step off", () => {
  const { w, a } = kit("dungeon", ...HALL), deep = getArea(w, UNDER2_ID);
  const reason = (area: string, recipe: string, x: number, y: number) => { const r = siteFor(w, getArea(w, area), recipe, x, y); return r.ok ? "ok" : r.reason; };
  // under solid rock of the halls: up comes out in it, dug through as down is
  let wall: [number, number] | null = null;
  for (let y = DY + 30; y < DY + 60 && !wall; y++) for (let x = DX + 5; x < DX + 65 && !wall; x++) if (a.tile(x, y) === T.WALL && a.tile(x, y + 1) === T.WALL) wall = [x, y];
  const u = { x: wall![0], y: wall![1] };
  for (let y = u.y - 1; y <= u.y + 2; y++) for (let x = u.x - 1; x <= u.x + 1; x++) deep.setTile(x, y, T.FLOOR);
  assert.equal(reason(UNDER2_ID, "shaft_up", u.x, u.y), "ok");
  assert.equal(reason(UNDER2_ID, "shaft_down", u.x, u.y), "noBelow");
  // under a wall of a house of Westwake
  const top = getArea(w, OVERWORLD_ID), mid = getArea(w, UNDER1_ID), x0 = TOWN_AT.x / TS, y0 = TOWN_AT.y / TS;
  let house: [number, number] | null = null;
  for (let y = y0; y < y0 + 60 && !house; y++) for (let x = x0; x < x0 + 90 && !house; x++) if (top.tile(x, y) === T.WALL) house = [x, y];
  for (let y = house![1] - 1; y <= house![1] + 2; y++) for (let x = house![0] - 1; x <= house![0] + 1; x++) mid.setTile(x, y, T.FLOOR);
  assert.equal(reason(UNDER1_ID, "shaft_up", ...house!), "noAbove");
  // a wall in front of it
  const s = site(w, "dungeon", "shaft_down", ...HALL);
  a.setTile(s.x, s.y + 1, T.WALL);
  assert.equal(reason("dungeon", "shaft_down", s.x, s.y), "noStep");
});

test("up through the floor of a house: the golem comes out in the room, and goes down again the same way", () => {
  const { w, pl } = kit(UNDER1_ID, ...HALL), top = getArea(w, OVERWORLD_ID), mid = getArea(w, UNDER1_ID);
  const h = houseById(top, "home_westwake_cot_old")!, f = floorOf(h);
  let spot: { x: number; y: number } | null = null;
  for (let y = f.y; y < f.y + f.h - 1 && !spot; y++) for (let x = f.x; x < f.x + f.w && !spot; x++) {
    for (let j = 0; j < 3; j++) mid.setTile(x, y + j, T.FLOOR);
    if (siteFor(w, mid, "shaft_up", x, y).ok) spot = { x, y };
  }
  assert.ok(spot, "somewhere in the room it can come up");
  assert.ok(teleportTo(w, pl, UNDER1_ID, spot!.x * TS + 8, (spot!.y + 2) * TS + 8));
  const made = build(w, "shaft_up", spot!.x, spot!.y);
  climb(w, made.id);
  assert.equal(pl.area, OVERWORLD_ID);
  assert.equal(roomOf(w, pl), h.id, "in the house, with every wall of it whole");
  climb(w, shaftId("down", spot!.x, spot!.y));
  assert.equal(pl.area, UNDER1_ID);
  const back = reload(w);
  assert.ok(getArea(back, OVERWORLD_ID).prop(shaftId("down", spot!.x, spot!.y)), "kept in a save");
});

test("either end broken shuts it, and repaired it opens; taken apart, both ends are gone and no way is left", () => {
  const { w, a } = kit("dungeon", ...HALL), s = site(w, "dungeon", "shaft_down", ...HALL), u = s, made = build(w, "shaft_down", s.x, s.y);
  const deep = getArea(w, UNDER2_ID), foot = shaftId("up", u.x, u.y), open = () => portalOpen(w, portalsOf(a).find((p) => p.id === made.id)!);
  for (const [area, id] of [[a, made.id], [deep, foot]] as const) {
    assert.ok(open());
    area.setWear(id, DURABILITY[area.prop(id)!.kind].hp);
    assert.ok(isBroken(area.prop(id)!) && !open(), id);
    area.setWear(id, 0);
  }
  assert.ok(open());
  takeApart(w, made.id);
  assert.equal(a.prop(made.id), undefined); assert.equal(deep.prop(foot), undefined);
  assert.ok(!portalsOf(a).some((p) => p.id.startsWith("shaft")) && !portalsOf(deep).some((p) => p.id.startsWith("shaft")));
  assert.equal(deep.tile(u.x, u.y), T.FLOOR, "the hole that was dug is still a hole");
});

test("a save keeps both ends and the way between them", () => {
  const { w, pl } = kit("dungeon", ...HALL), s = site(w, "dungeon", "shaft_down", ...HALL), made = build(w, "shaft_down", s.x, s.y);
  climb(w, made.id); frames(w, 10);
  const b = reload(w), p2 = player(b), u = below("dungeon", s.x, s.y)!;
  assert.equal(p2.area, pl.area);
  climb(b, shaftId("up", u.tx, u.ty));
  assert.equal(p2.area, "dungeon");
  assert.deepEqual(serialize(reload(b)).areas, serialize(b).areas);
  assert.deepEqual(Object.values(SHAFTS).sort(), ["down", "up"]);
  events(b);
});
