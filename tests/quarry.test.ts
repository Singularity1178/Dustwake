// The old quarry (src/game/deep.ts, content/quarry.ts): what is under what, that all of it can be got to, what is to be had
// there, the way in, and that somebody who has never been told anything can go down, fill a pack and come out.
// docs/world/quarry.md. (The levels themselves are tests/levels, the blow is tests/mining.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEEP_SEED, QUARRY_FALLS, QUARRY_RECT, buildDeep } from "../src/game/deep";
import { LODES, LODE_IDS, lodeAt, type LodeId } from "../src/game/content/geology";
import { UNDER2_ID, underHalls } from "../src/game/content/levels";
import { blocksIn } from "../src/game/core/blocks";
import { PIT } from "../src/game/content/quarry";
import { hpLeft, isBroken } from "../src/game/content/durability";
import { propDef } from "../src/game/content/props";
import { T, TS } from "../src/game/content/tiles";
import { currentArea, getArea, player, setFlag, type World } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import { FLAGS } from "../src/game/content/flags";
import { CLUSTER, PARTED, WORKS } from "../src/game/works";
import { portalBy, portalOpen } from "../src/game/sim/portals";
import { isDeepFall } from "../src/game/sim/rubble";
import { countItem } from "../src/game/sim/inventory";
import { teleportTo } from "../src/game/sim/debug";
import { events, finishWork, frame, newWorld, propItem, punchAt, repairAt, standAt } from "./helpers";

const d = buildDeep(), O = underHalls(0, 0), Q = QUARRY_RECT;
const at = (x: number, y: number) => (y + O.y) * d.w + x + O.x;
const quarryTiles = () => { const out: [number, number][] = []; for (let y = Q.y; y < Q.y + Q.h; y++) for (let x = Q.x; x < Q.x + Q.w; x++) out.push([x, y]); return out; };
const FALLEN = new Set(QUARRY_FALLS.map(([x, y]) => at(x, y)));
/** The ground that can be walked from the foot of the ladder, with these falls cleared. */
function walk(cleared: (x: number, y: number) => boolean) {
  const first = at(Math.floor(PIT.at.x / TS), Math.floor(PIT.at.y / TS) + 1), seen = new Set([first]), todo = [first];
  const open = new Set(QUARRY_FALLS.filter(([x, y]) => cleared(x, y)).map(([x, y]) => at(x, y)));
  while (todo.length) { const i = todo.pop()!; for (const j of [i - 1, i + 1, i - d.w, i + d.w]) if (!seen.has(j) && (d.grid[j] === T.FLOOR || open.has(j))) { seen.add(j); todo.push(j); } }
  return seen;
}
/** Come down the pit as a player does: mend it, then go down it. */
function down(w: World) {
  const pl = player(w);
  // (in the quarry's head already: getting there is the works' business, tests/works.test.ts)
  setFlag(w, FLAGS.golemArm); assert.ok(teleportTo(w, pl, "dungeon", (36 + O.x) * TS, (19 + O.y) * TS));
  repairAt(w, PIT.prop); events(w);
  standAt(w, propItem(w, PIT.prop));
  frame(w, { ix: 0, iy: 0, use: true }); finishWork(w);
  assert.equal(pl.area, UNDER2_ID);
}

test("the builder is pure: the same ground every time, and nobody's additions reach the next caller", () => {
  const a = buildDeep(), n = a.props.length;
  a.props.push({ id: "x", kind: "rock", x: 0, y: 0, v: 0 });
  assert.equal(buildDeep().props.length, n);
  assert.equal(new Set(d.props.map((p) => p.id)).size, d.props.length, "every thing has an id of its own");
  assert.ok(DEEP_SEED > 0);
});

test("everything of the quarry can be walked to once the falls are cleared, and a good part of it without", () => {
  const all = walk(() => true), first = walk(() => false), floor = quarryTiles().filter(([x, y]) => d.grid[at(x, y)] === T.FLOOR);
  assert.ok(floor.length > 900, `${floor.length} tiles of it`);
  assert.deepEqual(floor.filter(([x, y]) => !all.has(at(x, y))), []);
  const share = floor.filter(([x, y]) => first.has(at(x, y))).length / floor.length;
  assert.ok(share > 0.4 && share < 0.85, `${share.toFixed(2)} of it is open as it is found`);
  for (const i of FALLEN) assert.equal(d.grid[i], T.RUBBLE);
  const w = newWorld(), a = getArea(w, UNDER2_ID);
  for (const [x, y] of QUARRY_FALLS) assert.ok(!isDeepFall(a, x + O.x, y + O.y), "a pick clears every one");
});

test("what is above gathers below: crystal under the reserve's, mana in the rock under every break in the lines", () => {
  const spurs = d.props.filter((p) => p.kind === "crystalspur").map((p) => ({ x: p.x / TS - O.x, y: p.y / TS - O.y }));
  assert.ok(spurs.length >= 6);
  for (const s of spurs) assert.ok(CLUSTER.some(([x, y]) => Math.hypot(x - s.x, y - s.y) < 5) || (s.x > WORKS.reserve.x - 2 && s.x < WORKS.reserve.x + WORKS.reserve.w + 2), `a spur at ${s.x},${s.y} has crystal over it`);
  let fed = 0;
  for (const [x, y] of PARTED) {
    let near = false;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (lodeAt(d.tvar[at(x + i, y + j)]) === "mana") near = true;
    if (near) fed++;
  }
  assert.ok(fed > PARTED.length * 0.7, `${fed} of ${PARTED.length} breaks have mana in the rock under them`);
});

test("stone, ore, crystal and gems: all of it is in the quarry's own walls or on its floor, the common more than the rare", () => {
  const faces: Partial<Record<LodeId, number>> = {}, all: Partial<Record<LodeId, number>> = {};
  for (const [x, y] of quarryTiles()) {
    const i = at(x, y), l = d.grid[i] === T.WALL ? lodeAt(d.tvar[i]) : undefined;
    if (!l) continue;
    all[l] = (all[l] ?? 0) + 1;
    if ([i - 1, i + 1, i - d.w, i + d.w].some((j) => d.grid[j] !== T.WALL)) faces[l] = (faces[l] ?? 0) + 1;
  }
  for (const id of LODE_IDS) assert.ok(all[id], `${id} is in the quarry`);
  for (const id of ["iron", "mana", "quartz", "agate", "garnet", "amethyst"] as LodeId[]) assert.ok(faces[id], `${id} shows in a wall`);
  assert.ok(all.iron! > all.sapphire! * 2 && all.iron! > all.diamond! * 2);
  assert.ok(LODES.diamond.work > LODES.iron.work);
});

test("no veins only here: the same stones lie all through the ground, and hollows nobody has seen", () => {
  const n: Partial<Record<LodeId, number>> = {};
  let ground = 0, open = 0;
  // (none of it is there until somebody comes near: tests/ground.test.ts)
  const d = buildDeep();
  assert.ok(!d.ground!.laid.has(blocksIn(d.ground!, 300, 300, 300, 300)[0]));
  for (const b of blocksIn(d.ground!, 200, 200, 700, 700)) d.ground!.lay(b);
  for (let y = 200; y < 700; y++) for (let x = 200; x < 700; x++) { const i = y * d.w + x; if (d.grid[i] !== T.WALL) { open++; continue; } ground++; const l = lodeAt(d.tvar[i]); if (l) n[l] = (n[l] ?? 0) + 1; }
  // (all but mana, which is only where it has soaked down from a line or a crystal)
  for (const id of LODE_IDS) assert.equal(!!n[id], id !== "mana", id);
  const share = Object.values(n).reduce((s, k) => s + k!, 0) / ground;
  assert.ok(share > 0.02 && share < 0.2, `${(share * 100).toFixed(1)}% of the rock holds something`);
  assert.ok(open > 100, "hollows");
});

test("everything in it stands on open ground, and nothing in it is a live flame after twenty years", () => {
  const wrong: string[] = [];
  for (const p of d.props) {
    const i = Math.floor((p.y - 1) / TS) * d.w + Math.floor(p.x / TS), hung = propDef(p.kind).wallMounted;
    if (hung ? d.grid[i] !== T.WALL : d.grid[i] === T.WALL) wrong.push(`${p.id} (${p.kind})`);
    assert.ok(!p.lit, `${p.id} burns`);
  }
  assert.deepEqual(wrong, []);
});

test("the pit is found broken, and shut; mended, it is a way down and up on one tile, for good", () => {
  const w = newWorld(), pl = player(w), dg = currentArea(w), pit = dg.prop(PIT.prop)!;
  assert.ok(isBroken(pit) && hpLeft(pit) > 0);
  const way = portalBy(dg, PIT.prop)!;
  assert.ok(way && !portalOpen(w, way), "nobody goes down it");
  assert.equal(propItem(w, PIT.prop).kind, "broken");
  down(w);
  assert.equal(countItem(pl, "wood"), 0, "it cost nothing");
  const ev = events(w), said = ev.filter((e) => e.t === "portal");
  assert.equal(said.length, 1);
  const p = getArea(w, UNDER2_ID).prop(PIT.ladder)!, u = underHalls(0, 0);
  assert.deepEqual([p.x - u.x * TS, p.y - u.y * TS], [PIT.at.x, PIT.at.y], "straight under it");
  assert.ok(Math.hypot(pl.x - p.x, pl.y - p.y) < 24);
  // back up by walking on into it, and open again after a save
  const w2 = deserialize(JSON.parse(JSON.stringify(serialize(w)))), p2 = player(w2), where = (): string => p2.area;
  assert.equal(where(), UNDER2_ID);
  p2.x = p.x; p2.y = p.y + 10;
  for (let i = 0; i < 90 && where() !== "dungeon"; i++) frame(w2, { ix: 0, iy: -1, use: false });
  assert.equal(where(), "dungeon");
  assert.ok(Math.hypot(p2.x - O.x * TS - PIT.at.x, p2.y - O.y * TS - PIT.at.y) < 24);
});

test("the quarry is all rock and workings: no woods, no daylight, and no way out of it but its ladder", () => {
  assert.deepEqual(d.portals!.map((p) => p.id), ["pit"]);
  assert.ok(!d.lights.some((l) => l.sky), "no sky gets in");
  const green = new Set(["bush", "fern", "youngtree", "tree", "log", "boulder"]), grown = new Set(["leaves", "earthspill", "mosspatch", "tuft"]);
  assert.deepEqual(d.props.filter((p) => green.has(p.kind)).map((p) => p.id), []);
  assert.deepEqual(d.decals.filter((c) => grown.has(c.kind)), []);
  for (let y = -37; y < -28; y++) for (let x = 56; x < 80; x++) assert.equal(d.grid[at(x, y)], T.WALL, `${x},${y} is rock`);
  assert.equal(d.grid[at(61, -27)], T.FLOOR, "the long drift is still there"); assert.equal(d.grid[at(66, -27)], T.WALL, "and stops");
});

test("go in, get stuff, come out: a new golem with a pick mends the pit, digs, and climbs back with a pack of stone and ore", () => {
  const w = newWorld(), pl = player(w);
  pl.gear = { ...pl.gear, armR: "head_pickaxe" as never };
  down(w);
  const a = currentArea(w), u = underHalls(0, 0);
  // the nearest iron that shows, and the ground in front of it
  let best: [number, number] | null = null;
  const reach = walk(() => false);
  for (const [x, y] of quarryTiles()) {
    const i = at(x, y);
    if (d.grid[i] === T.WALL && lodeAt(d.tvar[i]) === "iron" && reach.has(i + d.w) && (!best || Math.hypot(x - 36, y - 18) < Math.hypot(best[0] - 36, best[1] - 18))) best = [x, y];
  }
  assert.ok(best, "iron can be got at with every fall still standing");
  const [tx, ty] = [best![0] + u.x, best![1] + u.y];
  for (let n = 0; n < 40 && a.tile(tx, ty) === T.WALL; n++) { pl.x = tx * TS + 8; pl.y = (ty + 1) * TS + 7; pl.vx = pl.vy = 0; pl.facing = "up"; punchAt(w); }
  assert.equal(a.tile(tx, ty), T.FLOOR);
  for (let i = 0; i < 240; i++) { pl.x = tx * TS + 8; pl.y = ty * TS + 12; frame(w, { ix: 0, iy: 0, use: i % 20 === 0 }); }
  assert.ok(countItem(pl, LODES.iron.gives.item) > 0, "the ore is in the pack");
  standAt(w, propItem(w, PIT.ladder)); frame(w, { ix: 0, iy: 0, use: true }); finishWork(w);
  assert.equal(pl.area, "dungeon");
  assert.ok(countItem(pl, LODES.iron.gives.item) > 0);
});

test("a new save holds nothing of the deep: it is as large as the land, and only what is changed in it is kept", () => {
  const w = newWorld();
  setFlag(w, FLAGS.golemArm);
  assert.ok(!(UNDER2_ID in serialize(w).areas), "nobody has been there");
  assert.ok(teleportTo(w, player(w), UNDER2_ID, d.start.x, d.start.y));
  const s = JSON.stringify(serialize(w).areas[UNDER2_ID]);
  assert.ok(s.length < 4000, `${s.length} bytes for having stood in it`);
});
