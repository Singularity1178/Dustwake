// Walls as something that is built (content/walls.ts), and things turned any of four ways (content/facing.ts): on the floor,
// and on each side of a wall. docs/sim/building.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installRasterCanvas } from "./support/rasterCanvas";
installRasterCanvas();
import { RECIPES, isBlueprint, placeRule, turns } from "../src/game/content/build";
import { SIDES, STEP, mountPoint, mountTile, turned, type Side } from "../src/game/content/facing";
import { HF, HW } from "../src/game/content/halls";
import { HOUSE_WALL_KINDS } from "../src/game/content/houseWalls";
import { PROPS, boxOf } from "../src/game/content/props";
import { T, TS, WS, isSolidT } from "../src/game/content/tiles";
import { WALLS, planOfWall } from "../src/game/content/walls";
import { FLAGS } from "../src/game/content/flags";
import { LODES } from "../src/game/content/geology";
import type { ItemId } from "../src/game/content/items";
import { propSprite } from "../src/game/art/props";
import { recipeSprite } from "../src/game/art/blueprints";
import { fitting, footprint, hungOnTile, oldWallAt, placement, propTile, recipeAnchor, siteFor } from "../src/game/sim/build";
import { cancelBlueprint, workSpots } from "../src/game/sim/construct";
import { orderBlueprint, orderRemove, orderRemoveWall } from "../src/game/sim/commands";
import { catalogEntries } from "../src/game/sim/catalog";
import { boxFree } from "../src/game/sim/collision";
import { hurtBuildable } from "../src/game/sim/durability";
import { addItems, countItem } from "../src/game/sim/inventory";
import { learnAllPlans } from "../src/game/sim/debug";
import { rockAt } from "../src/game/sim/mining";
import { reachable } from "../src/game/sim/navigation";
import { AreaView } from "../src/game/view/areaView";
import { deserialize, serialize } from "../src/game/world/save";
import { createWorld, getArea, player, setFlag, type World } from "../src/game/world/world";
import type { Area } from "../src/game/world/area";
import { autoWorkOrder, assignJob } from "../src/game/sim/jobs";
import { fixture, until, chestProp } from "./support/workerFixture";
import { finishWork, frame, propItem, standAt, takeApart } from "./helpers";
import { PX, PY } from "./support/dungeon";

/** A cleared floor in the great hall of the dungeon, with the golem in it. */
function yard(): { w: World; a: Area; x: number; y: number } {
  const w = createWorld(7), a = getArea(w, "dungeon"), pl = player(w), x = PX / TS + 34, y = PY / TS + 46;
  for (let ty = y - 6; ty <= y + 6; ty++) for (let tx = x - 7; tx <= x + 7; tx++) if (a.tile(tx, ty) !== T.FLOOR) a.setTile(tx, ty, T.FLOOR);
  for (const p of [...a.props]) if (Math.abs(p.x - x * TS) < 9 * TS && Math.abs(p.y - y * TS) < 8 * TS) a.removeProp(p.id);
  w.actors = w.actors.filter((q) => q.id === w.playerId);
  learnAllPlans(w);
  Object.assign(pl, { area: "dungeon", x: x * TS + 8, y: y * TS + 12, vx: 0, vy: 0 });
  pl.inventory.push(...Array.from({ length: 24 }, () => null));
  for (const item of ["stone", "wood", "planks", "cut_stone", "iron_ingot"] as const) addItems(w, pl, item, 40);
  return { w, a, x, y };
}
const roundTrip = (w: World) => deserialize(JSON.parse(JSON.stringify(serialize(w))));
/** Set down a plan and have the golem build it from beside it, then come back to where it was. */
function build(w: World, a: Area, recipe: string, tx: number, ty: number, dir: Side = "s") {
  const pl = player(w), r = orderBlueprint(w, pl, recipe, tx, ty, dir), { x, y } = pl;
  assert.ok(r.ok, `${recipe} at ${tx},${ty}: ${r.ok ? "" : r.reason}`);
  // (from the ground before it, whichever side that is)
  if (placeRule(RECIPES[recipe]) === "wall") Object.assign(pl, { x: (tx + STEP[dir][0]) * TS + 8, y: (ty + STEP[dir][1]) * TS + 11, vx: 0, vy: 0 });
  else standAt(w, propItem(w, r.prop.id));
  frame(w, { ix: 0, iy: 0, use: true }); finishWork(w);
  assert.ok(!a.prop(r.prop.id), `${recipe}: built`);
  const made = a.props.find((p) => p.dyn && p.recipe === recipe && propTile(p).tx === tx && propTile(p).ty === ty && (p.dir ?? "s") === dir);
  assert.ok(made, `${recipe}: it stands there`);
  Object.assign(pl, { x, y, vx: 0, vy: 0 });
  return made;
}

test("every wall there is in the game has a plan, known from the first, in the build menu's walls", () => {
  const styles = Object.values(WALLS).map((r) => r.style);
  assert.equal(new Set(styles).size, styles.length, "one row to a style");
  for (const [k, v] of Object.entries(HW)) assert.ok(styles.includes(v), `the halls' ${k}`);
  for (const [k, v] of Object.entries(WS)) if (k !== "HOUSE") assert.ok(styles.includes(v), `the town's ${k}`);
  HOUSE_WALL_KINDS.forEach((k, i) => assert.ok(styles.includes(WS.HOUSE + i), `a house of ${k}`));
  const w = createWorld(3), listed = catalogEntries(w, player(w)).filter((e) => e.recipe.category === "walls");
  assert.equal(listed.length, styles.length);
  for (const e of listed) { assert.notEqual(e.status, "unknown", e.id); assert.ok(e.recipe.wall && recipeSprite(e.recipe), e.id); }
});

test("a wall is built like anything else, and is a wall: it stands in the way, stops sight, and draws its own ground", () => {
  const { w, a, x, y } = yard(), view = new AreaView(a);
  const floor = a.style[y * a.w + x + 2], p = build(w, a, "wall_brick", x + 2, y);
  assert.equal(p.kind, "stonewall");
  assert.equal(a.tile(x + 2, y), T.WALL); assert.equal(a.style[y * a.w + x + 2], RECIPES.wall_brick.wall);
  assert.equal(a.wallAt(x + 2, y), p);
  assert.ok(!boxFree(a, (x + 2) * TS + 8, y * TS + 10));
  assert.ok(view.flush(), "the ground is baked again there");
  // taken down it is what was there before, and all of it comes back
  const pl = player(w), had = countItem(pl, "cut_stone");
  takeApart(w, p.id);
  assert.ok(!a.prop(p.id));
  assert.equal(a.tile(x + 2, y), T.FLOOR); assert.equal(a.style[y * a.w + x + 2], floor); assert.equal(a.wallAt(x + 2, y), undefined);
  assert.equal(countItem(pl, "cut_stone"), had + RECIPES.wall_brick.cost[0].n);
});

test("walls are kept in a save, with the ground under them, and one put up where rock was dug out leaves dug rock", () => {
  const { w, a, x, y } = yard();
  const at = (b: Area, tx: number, ty: number) => [b.tile(tx, ty), b.style[ty * b.w + tx]];
  const under = a.style[(y + 2) * a.w + x];
  build(w, a, "wall_timber", x, y + 2);
  // a wall of the halls, opened, and stopped up again
  let hx = x, hy = y - 7;
  while (a.tile(hx, hy) !== T.WALL) hy--;
  const was = a.style[hy * a.w + hx];
  a.setTile(hx, hy, T.FLOOR);
  a.addProp("stonewall", hx * TS + 8, hy * TS + 14, { recipe: "wall_rough", v: HW.ROUGH });
  const w2 = roundTrip(w), b = getArea(w2, "dungeon");
  assert.deepEqual(at(b, x, y + 2), [T.WALL, RECIPES.wall_timber.wall]); assert.deepEqual(at(b, hx, hy), [T.WALL, HW.ROUGH]);
  assert.deepEqual([kept(w2).tiles, kept(w2).propsAdded], [kept(w).tiles, kept(w).propsAdded], "and saves the same again");
  b.removeProp(b.wallAt(x, y + 2)!.id); b.removeProp(b.wallAt(hx, hy)!.id);
  assert.deepEqual(at(b, x, y + 2), [T.FLOOR, under]); assert.deepEqual(at(b, hx, hy), [T.FLOOR, was], "(a wall's style on open ground is what a pick leaves of it)");
  assert.ok(HF.DUG);
});

test("what lay on the tile, and whoever strayed onto it, is beside the wall when it is up", () => {
  const { w, a, x, y } = yard(), l = a.addLoose("stone", 3, x * TS + 24, y * TS + 10);
  const r = orderBlueprint(w, player(w), "wall_rough", x + 1, y);
  assert.ok(r.ok);
  standAt(w, propItem(w, r.prop.id));
  frame(w, { ix: 0, iy: 0, use: true }); finishWork(w);
  assert.equal(a.tile(x + 1, y), T.WALL);
  assert.ok(!isSolidT(a.tileAtPx(l.x, l.y - 1)) && !l.taken, "the stone is not walled in");
});

test("a built wall is broken down by blows and no pick mines it; what hangs on it comes down with it", () => {
  const { w, a, x, y } = yard(), p = build(w, a, "wall_plank", x + 1, y);
  assert.equal(rockAt(a, x + 1, y), null, "it is no rock, though it stands underground");
  const lamp = build(w, a, "wall_torch", x + 1, y, "e"), plan = orderBlueprint(w, player(w), "wall_banner", x + 1, y, "w");
  assert.ok(plan.ok);
  a.setPlaced(plan.prop.id, [{ item: "planks", n: 1 }]);
  assert.equal(hurtBuildable(w, a, p, 40), "held"); assert.equal(a.tile(x + 1, y), T.WALL);
  assert.equal(hurtBuildable(w, a, p, 400), "destroyed");
  assert.equal(a.tile(x + 1, y), T.FLOOR);
  assert.ok(!a.prop(lamp.id) && !a.prop(plan.prop.id));
  assert.ok(a.loose.some((l) => !l.taken && l.item === "planks" && Math.hypot(l.x - x * TS - 8, l.y - y * TS) < 40), "and what had gone into the plan is on the ground");
});

test("a thing hangs on any side of a wall that floor lies against, one to a side", () => {
  const { w, a, x, y } = yard(), pl = player(w);
  build(w, a, "wall_rough", x, y - 2); build(w, a, "wall_rough", x + 1, y - 2);
  const [wx, wy] = [x, y - 2];
  assert.deepEqual(SIDES.map((d) => siteFor(w, a, "wall_torch", wx, wy, d).ok), [true, true, true, false], "but for the side another wall is on");
  assert.deepEqual(siteFor(w, a, "wall_torch", wx, wy, "e"), { ok: false, reason: "wallFace" });
  for (const d of ["s", "w", "n"] as const) {
    const p = build(w, a, "wall_torch", wx, wy, d);
    assert.deepEqual(propTile(p), { tx: wx, ty: wy }); assert.equal(p.dir ?? "s", d);
    assert.deepEqual({ x: p.x, y: p.y }, mountPoint(wx, wy, d)); assert.deepEqual(mountTile(p), { tx: wx, ty: wy });
    assert.deepEqual(placement(w, pl, a, "wall_torch", wx, wy, d), { ok: false, reason: "occupied" });
  }
  // the plan in hand goes to a side that will take it, whichever way it was turned last
  assert.equal(fitting(w, a, "wall_torch", wx + 1, wy, "w"), "s"); assert.equal(fitting(w, a, "wall_torch", wx + 1, wy, "e"), "e");
  // each lights its own side
  const view = new AreaView(a), lights = a.props.filter((p) => p.dyn && p.kind === "torch").map((p) => view.lights.get("prop:" + p.id)!);
  assert.equal(lights.length, 3);
  for (const L of lights) assert.equal(a.tileAtPx(L.x, L.y), T.FLOOR, "its light starts from open ground");
  assert.deepEqual(new Set(lights.map((L) => `${Math.floor(L.x / TS) - wx},${Math.floor(L.y / TS) - wy}`)), new Set(["0,1", "-1,0", "0,-1"]));
  const b = getArea(roundTrip(w), "dungeon");
  assert.deepEqual(b.props.filter((p) => p.dyn && p.kind === "torch").map((p) => p.dir ?? "s").sort(), ["n", "s", "w"], "and it is all kept in a save");
});

test("what can be turned stands four ways, on the ground it takes up that way, with a picture for each", () => {
  const can = Object.keys(RECIPES).filter((id) => RECIPES[id].turns);
  assert.deepEqual(can.sort(), ["anvil", "barricade", "chair", "craftbench", "smelter", "storage_chest", "table"]);
  assert.ok(turns(RECIPES.wall_torch) && turns(RECIPES.wall_banner) && !turns(RECIPES.torch_post) && !turns(RECIPES.wall_rough));
  assert.deepEqual([turned("s"), turned("w"), turned("n"), turned("e")], ["w", "n", "e", "s"]);
  for (const id of can) {
    const r = RECIPES[id], side = propSprite(r.prop, 0, false, "e"), west = propSprite(r.prop, 0, false, "w"), front = propSprite(r.prop, 0, false);
    assert.ok(side && west && front && side !== front && west !== side, `${id}: from the side`);
    assert.deepEqual([west.w, west.h, west.ax], [side.w, side.h, side.w - side.ax], `${id}: west is east in a mirror`);
  }
  // a table end on takes the tile it is set on and the one behind it, and no more than one across
  const { w, a, x, y } = yard();
  assert.deepEqual(boxOf("table", "e"), PROPS.table.turned);
  const f = footprint(RECIPES.table, x, y, "e");
  assert.deepEqual([f[0], f[2], f[3]], [x * TS, (x + 1) * TS, (y + 1) * TS]); assert.ok(f[1] < y * TS && f[1] >= (y - 1) * TS);
  a.setTile(x + 1, y, T.WALL);
  assert.equal(siteFor(w, a, "table", x, y).ok, false, "no room for it across"); assert.equal(siteFor(w, a, "table", x, y, "e").ok, true, "but there is end on");
  const p = build(w, a, "table", x, y, "e");
  assert.deepEqual([p.box![2] - p.box![0], p.box![3] - p.box![1]], PROPS.table.turned);
  assert.deepEqual(getArea(roundTrip(w), "dungeon").prop(p.id)!.box, p.box);
  assert.deepEqual(recipeAnchor("table", x, y, a, "e"), recipeAnchor("table", x, y, a));
});

test("a bench turned end on is still worked at from beside it", () => {
  const { w, a, x, y } = yard(), p = build(w, a, "craftbench", x, y, "w"), pl = player(w);
  Object.assign(pl, { x: (x - 1) * TS + 8, y: y * TS + 4 });
  let opened = false;
  for (let i = 0; i < 120 && !opened; i++) { frame(w, { ix: 0, iy: 0, use: i === 0 }); opened = w.events.some((e) => e.t === "openStation" && e.prop === p.id); }
  assert.ok(opened);
});

test("a wall can be taken down from whichever side of it there is a way to", () => {
  const { w, a, x, y } = yard(), p = build(w, a, "wall_rough", x + 3, y);
  // shut in on three sides
  a.setTile(x + 4, y, T.WALL); a.setTile(x + 3, y - 1, T.WALL); a.setTile(x + 3, y + 1, T.WALL);
  assert.deepEqual(workSpots(a, p).map((s) => [Math.floor(s.x / TS) - x, Math.floor(s.y / TS) - y]), [[2, 0]]);
  assert.ok(reachable(w, player(w), { ...workSpots(a, p)[0], range: 20 }));
});

test("walls go neither inside somebody's house nor over anything, and a plan called off is only a plan", () => {
  const { w, a, x, y } = yard(), pl = player(w), s = getArea(w, "surface"), h = s.houses![0];
  assert.deepEqual(siteFor(w, s, "wall_rough", h.x + 1, h.y + 1), { ok: false, reason: "house" });
  assert.deepEqual(siteFor(w, a, "wall_rough", x, y - 40).ok, false);
  a.addProp("chair", (x + 2) * TS + 8, y * TS + 14);
  assert.deepEqual(siteFor(w, a, "wall_rough", x + 2, y), { ok: false, reason: "occupied" });
  const r = orderBlueprint(w, pl, "wall_rough", x - 2, y);
  assert.ok(r.ok && isBlueprint(r.prop));
  assert.equal(a.tile(x - 2, y), T.FLOOR);
  assert.ok(cancelBlueprint(w, pl, a, r.prop.id)); assert.equal(a.tile(x - 2, y), T.FLOOR);
});

test("a worker on Constructing builds a run of wall from the stores and takes one down again, and is never in it itself", () => {
  const { w, pl, worker } = fixture(), a = getArea(w, worker.area), store = chestProp(w), full = store.inventory!.slice();
  full[full.findIndex((s) => !s)] = { item: "stone", n: 20 };
  getArea(w, "debug_workshop").setInventory(store.id, full);
  // a run of three beside it, where there is room for one
  const at = { tx: Math.floor(worker.x / TS), ty: Math.floor((worker.y - 3) / TS) };
  let row: number[] | null = null, y = 0;
  for (let dy = -4; dy <= 4 && !row; dy++) for (let dx = -5; dx <= 5 && !row; dx++) {
    const xs = [0, 1, 2].map((i) => at.tx + dx + i);
    if (Math.abs(dy) > 1 && xs.every((x) => siteFor(w, a, "wall_rough", x, at.ty + dy).ok && [-1, 1].every((d) => a.tile(x, at.ty + dy + d) === T.FLOOR))) { row = xs; y = at.ty + dy; }
  }
  assert.ok(row, "room for a wall in the yard");
  assert.equal(pl.area, a.id);
  for (const x of row) assert.ok(orderBlueprint(w, pl, "wall_rough", x, y).ok);
  assert.ok(assignJob(w, worker, autoWorkOrder(w.work.lists[0].id)));
  until(w, () => row!.every((x) => a.wallAt(x, y)), 20000);
  assert.ok(boxFree(a, worker.x, worker.y), "it stands clear of what it built");
  const p = a.wallAt(row[1], y)!;
  assert.equal(orderRemove(w, pl, p.id).did, "marked");
  until(w, () => !a.prop(p.id), 20000);
  assert.equal(a.tile(row[1], y), T.FLOOR); assert.ok(a.wallAt(row[0], y) && a.wallAt(row[2], y));
});

// ---------------------------------------------------------------- the walls that were there before the golem
/** Tiles of the halls' own walls with open floor before them: `n` in a row, seen from the south, with nothing hung on them (or, `hung`, one with). */
function hallWall(a: Area, n = 1, hung = false): { tx: number; ty: number } {
  for (let ty = PY / TS + 3; ty < PY / TS + 60; ty++) for (let tx = PX / TS + 3; tx < PX / TS + 70; tx++) {
    const run = Array.from({ length: n }, (_, i) => tx + i);
    if (run.every((x) => a.tile(x, ty) === T.WALL && planOfWall(a.style[ty * a.w + x]) && a.tile(x, ty + 1) === T.FLOOR && boxFree(a, x * TS + 8, (ty + 1) * TS + 11) && !!hungOnTile(a, x, ty).length === hung)) return { tx, ty };
  }
  throw new Error("no such wall");
}
const kept = (w: World) => (serialize(w) as unknown as { areas: Record<string, { tiles: unknown; propsAdded: unknown }> }).areas.dungeon;

test("the halls' own walls can be taken apart once the tutorial is over, for what they would cost, and a save keeps it", () => {
  const { w, a } = yard(), pl = player(w), { tx, ty } = hallWall(a), i = ty * a.w + tx, style = a.style[i], recipe = planOfWall(style)!;
  assert.equal(orderRemoveWall(w, pl, tx, ty), null, "not while the tutorial is on");
  setFlag(w, FLAGS.tutorialDone);
  assert.deepEqual(orderRemoveWall(w, pl, tx, ty), { did: "marked" });
  const p = a.wallAt(tx, ty)!;
  assert.ok(p.decon && a.isOldWall(p)); assert.deepEqual([p.kind, p.recipe], [RECIPES[recipe].prop, recipe]);
  assert.deepEqual([a.tile(tx, ty), a.style[i]], [T.WALL, style], "and it looks as it did");
  assert.deepEqual(siteFor(w, a, "wall_torch", tx, ty), { ok: false, reason: "going" }, "nothing more is hung on it");
  // the mark is kept in a save, and still knows it for one of the halls' own
  const w1 = roundTrip(w), a1 = getArea(w1, "dungeon"), p1 = a1.wallAt(tx, ty)!;
  assert.ok(p1.decon && a1.isOldWall(p1));
  assert.deepEqual([kept(w1).tiles, kept(w1).propsAdded], [kept(w).tiles, kept(w).propsAdded]);
  // (what the pack has no room for is on the ground)
  const pl1 = player(w1), cost = RECIPES[recipe].cost, have = (item: ItemId) => countItem(pl1, item) + a1.loose.reduce((n, l) => n + (l.item === item && !l.taken ? l.n ?? 1 : 0), 0), had = cost.map((c) => have(c.item));
  Object.assign(pl1, { x: tx * TS + 8, y: (ty + 1) * TS + 11 });
  frame(w1, { ix: 0, iy: 0, use: true }); finishWork(w1);
  assert.equal(a1.tile(tx, ty), T.FLOOR);
  cost.forEach((c, k) => assert.equal(have(c.item), had[k] + c.n));
  const w2 = roundTrip(w1), a2 = getArea(w2, "dungeon");
  assert.equal(a2.tile(tx, ty), T.FLOOR); assert.equal(a2.wallAt(tx, ty), undefined);
  assert.equal(orderRemoveWall(w2, player(w2), tx, ty), null, "floor is no wall");
  // and one built in its place is the golem's, whatever stood there first
  const again = build(w2, a2, "wall_rough", tx, ty), a3 = getArea(roundTrip(w2), "dungeon");
  assert.ok(!a2.isOldWall(again) && !a3.isOldWall(a3.wallAt(tx, ty)!));
});

test("the mark taken off one of the halls' walls leaves the wall as it was, for a pick to mine", () => {
  const { w, a } = yard(), pl = player(w), { tx, ty } = hallWall(a), rock = rockAt(a, tx, ty), saved = () => [kept(w).tiles, kept(w).propsAdded], before = saved();
  setFlag(w, FLAGS.tutorialDone);
  orderRemoveWall(w, pl, tx, ty);
  assert.equal(rockAt(a, tx, ty), null);
  assert.deepEqual(orderRemove(w, pl, a.wallAt(tx, ty)!.id), { did: "unmarked" });
  assert.equal(a.wallAt(tx, ty), undefined); assert.equal(a.tile(tx, ty), T.WALL); assert.deepEqual(rockAt(a, tx, ty), rock);
  assert.deepEqual(saved(), before, "a save has nothing of it");
  // one that has been struck meanwhile keeps its wear
  orderRemoveWall(w, pl, tx, ty);
  const p = a.wallAt(tx, ty)!;
  hurtBuildable(w, a, p, 40); orderRemove(w, pl, p.id);
  assert.ok(a.wallAt(tx, ty) === p && !p.decon && p.dmg === 40);
});

test("a wall of the halls waits for what hangs on it; rock, ore, the rim and houses' walls are not taken apart", () => {
  const { w, a } = yard(), pl = player(w), hung = hallWall(a, 1, true);
  setFlag(w, FLAGS.tutorialDone);
  assert.equal(orderRemoveWall(w, pl, hung.tx, hung.ty)?.did, "refused"); assert.equal(a.wallAt(hung.tx, hung.ty), undefined);
  for (const q of hungOnTile(a, hung.tx, hung.ty)) a.removeProp(q.id);
  assert.equal(orderRemoveWall(w, pl, hung.tx, hung.ty)?.did, "marked");
  const { tx, ty } = hallWall(a), i = ty * a.w + tx, style = a.style[i];
  for (const s of [HW.ROCK, HW.CUT]) { a.style[i] = s; assert.equal(oldWallAt(w, a, tx, ty), null, "bare rock is mined"); }
  a.style[i] = style; a.tvar[i] = Object.values(LODES)[0].tv;
  assert.equal(oldWallAt(w, a, tx, ty), null, "and so is ore");
  a.tvar[i] = 0;
  assert.ok(oldWallAt(w, a, tx, ty));
  for (let y = 0; y < a.h; y++) for (const x of [0, 1, a.w - 2, a.w - 1]) assert.equal(oldWallAt(w, a, x, y), null);
  const s = getArea(w, "surface"), h = s.houses![0];
  assert.equal(s.tile(h.x, h.y + 1), T.WALL); assert.equal(oldWallAt(w, s, h.x, h.y + 1), null);
});

test("every wall of the halls that shows can be marked, and worked at from the side that is open", () => {
  const { w, a } = yard();
  setFlag(w, FLAGS.tutorialDone);
  const sides = new Set<string>();
  let n = 0;
  for (let ty = 2; ty < a.h - 2; ty++) for (let tx = 2; tx < a.w - 2; tx++) {
    if (!oldWallAt(w, a, tx, ty)) continue;
    n++;
    const open = SIDES.filter((d) => !isSolidT(a.tile(tx + STEP[d][0], ty + STEP[d][1])));
    // (one of each way round, by hand)
    const d = open[0], at = { x: (tx + STEP[d][0]) * TS + 8, y: (ty + STEP[d][1]) * TS + 11 };
    if (open.length !== 1 || sides.has(d) || hungOnTile(a, tx, ty).length || !boxFree(a, at.x, at.y)) continue;
    const near = a.props.filter((p) => Math.hypot(p.x - at.x, p.y - at.y) < 60 && !p.dyn);
    if (near.length) continue;
    sides.add(d);
    const pl = player(w);
    assert.equal(orderRemoveWall(w, pl, tx, ty)?.did, "marked");
    Object.assign(pl, { ...at, task: null, facing: ({ s: "up", n: "down", e: "left", w: "right" } as const)[d] });
    frame(w, { ix: 0, iy: 0, use: true }); finishWork(w);
    assert.equal(a.tile(tx, ty), T.FLOOR, `from the ${d}`);
  }
  assert.ok(n > 300, `${n} tiles of wall`);
  assert.deepEqual([...sides].sort(), ["e", "n", "s", "w"]);
});
