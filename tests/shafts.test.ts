// Ladders anybody can build between the world's levels (sim/shafts.ts): built from either end, straight up and down, walked
// like any stair, shut while broken, gone when taken apart, and kept in a save. docs/world/levels.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { UNDER2_ID, below, underHalls } from "../src/game/content/levels";
import { OVERWORLD_ID } from "../src/game/content/places";
import { DURABILITY, isBroken } from "../src/game/content/durability";
import { T, TS } from "../src/game/content/tiles";
import { firstHops, meansOf } from "../src/game/sim/routes";
import { portalOpen, portalsOf } from "../src/game/sim/portals";
import { siteFor } from "../src/game/sim/build";
import { SHAFTS, shaftId } from "../src/game/sim/shafts";
import { grantBuildKit, teleportTo } from "../src/game/sim/debug";
import { getArea, player, setFlag, type World } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import { FLAGS } from "../src/game/content/flags";
import { build, events, finishWork, frame, frames, newWorld, propItem, standAt, takeApart } from "./helpers";
import { TOWN_AT } from "./support/places";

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
  const { w, pl, a } = kit("dungeon", 36, 48), s = site(w, "dungeon", "shaft_down", 36, 48), u = underHalls(s.x, s.y);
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

test("a ladder up from the deep comes out under the sky where that is what is over it: the world, not a door back", () => {
  const w = newWorld(), pl = player(w);
  setFlag(w, FLAGS.golemArm); grantBuildKit(w, pl);
  const deep = getArea(w, UNDER2_ID), top = getArea(w, OVERWORLD_ID);
  // tunnel out to somewhere in the open country, far from any room of the halls
  const want = site(w, OVERWORLD_ID, "shaft_down", 1500, 1500);
  for (let y = want.y - 1; y <= want.y + 2; y++) for (let x = want.x - 1; x <= want.x + 1; x++) deep.setTile(x, y, T.FLOOR);
  assert.ok(teleportTo(w, pl, UNDER2_ID, want.x * TS + 8, (want.y + 2) * TS + 8));
  const made = build(w, "shaft_up", want.x, want.y);
  assert.ok(top.prop(shaftId("down", want.x, want.y)));
  climb(w, made.id);
  assert.equal(pl.area, OVERWORLD_ID);
  assert.deepEqual([Math.floor(pl.x / TS), Math.floor(pl.y / TS)], [want.x, want.y + 1]);
  // and the way is a road like any other to whoever plans one
  assert.ok(firstHops(w, meansOf(pl), UNDER2_ID, OVERWORLD_ID).length > 0);
});

test("where one cannot go: up into a wall or under somebody's house, down from the lowest floor, or with no room to step off", () => {
  const { w, a } = kit("dungeon", 36, 48), deep = getArea(w, UNDER2_ID);
  const reason = (area: string, recipe: string, x: number, y: number) => { const r = siteFor(w, getArea(w, area), recipe, x, y); return r.ok ? "ok" : r.reason; };
  // under solid rock of the halls: up would come out inside a wall
  let wall: [number, number] | null = null;
  for (let y = 30; y < 60 && !wall; y++) for (let x = 5; x < 65 && !wall; x++) if (a.tile(x, y) === T.WALL && a.tile(x, y + 1) === T.WALL) wall = [x, y];
  const u = underHalls(...wall!);
  for (let y = u.y - 1; y <= u.y + 2; y++) for (let x = u.x - 1; x <= u.x + 1; x++) deep.setTile(x, y, T.FLOOR);
  assert.equal(reason(UNDER2_ID, "shaft_up", u.x, u.y), "noAbove");
  assert.equal(reason(UNDER2_ID, "shaft_down", u.x, u.y), "noBelow");
  // under a house of Westwake
  const top = getArea(w, OVERWORLD_ID), x0 = TOWN_AT.x / TS, y0 = TOWN_AT.y / TS;
  let house: [number, number] | null = null;
  for (let y = y0; y < y0 + 60 && !house; y++) for (let x = x0; x < x0 + 90 && !house; x++) if (top.tile(x, y) === T.WALL) house = [x, y];
  for (let y = house![1] - 1; y <= house![1] + 2; y++) for (let x = house![0] - 1; x <= house![0] + 1; x++) deep.setTile(x, y, T.FLOOR);
  assert.equal(reason(UNDER2_ID, "shaft_up", ...house!), "noAbove");
  // a wall in front of it
  const s = site(w, "dungeon", "shaft_down", 36, 48);
  a.setTile(s.x, s.y + 1, T.WALL);
  assert.equal(reason("dungeon", "shaft_down", s.x, s.y), "noStep");
});

test("either end broken shuts it, and repaired it opens; taken apart, both ends are gone and no way is left", () => {
  const { w, a } = kit("dungeon", 36, 48), s = site(w, "dungeon", "shaft_down", 36, 48), u = underHalls(s.x, s.y), made = build(w, "shaft_down", s.x, s.y);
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
  const { w, pl } = kit("dungeon", 36, 48), s = site(w, "dungeon", "shaft_down", 36, 48), made = build(w, "shaft_down", s.x, s.y);
  climb(w, made.id); frames(w, 10);
  const b = reload(w), p2 = player(b), u = below("dungeon", s.x, s.y)!;
  assert.equal(p2.area, pl.area);
  climb(b, shaftId("up", u.tx, u.ty));
  assert.equal(p2.area, "dungeon");
  assert.deepEqual(serialize(reload(b)).areas, serialize(b).areas);
  assert.deepEqual(Object.values(SHAFTS).sort(), ["down", "up"]);
  events(b);
});
