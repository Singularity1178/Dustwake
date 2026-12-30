// The going (content/terrain.ts, sim/terrain.ts): grass, earth and mud drag a little on every walker, and a way is
// planned to keep to paving, lanes and worn paths where that is not much farther (sim/navigation.ts). All on the real
// overworld: Westwake's streets, gardens and yards, and a village's paths.
import { townStart } from "./support/places";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, getArea, makeActor, player, type Actor, type World } from "../src/game/world/world";
import type { Area } from "../src/game/world/area";
import { presenceChanged } from "../src/game/world/presence";
import { teleportTo } from "../src/game/sim/debug";
import { advanceDayTo } from "../src/game/sim/daytime";
import { assignDuty, isFolk } from "../src/game/sim/folk";
import { enableLod, isAbstract } from "../src/game/sim/lod";
import { stepWorld } from "../src/game/sim/step";
import { findPath, navGrid, planPath, smooth, walkTo } from "../src/game/sim/navigation";
import { groundCost, groundSpeed } from "../src/game/sim/terrain";
import { GROUND, MIN_COST } from "../src/game/content/terrain";
import { OVERWORLD_ID, SITE_AT } from "../src/game/content/places";
import { FS, TS } from "../src/game/content/tiles";
import { frame } from "./helpers";

type P = { x: number; y: number };
const TOWN = SITE_AT.westwake;
/** Tiles of Westwake: the cell there, and the feet of someone standing in it. */
const cell = (a: Area, tx: number, ty: number) => (TOWN.y + ty) * a.w + TOWN.x + tx;
const feet = (tx: number, ty: number): P => ({ x: (TOWN.x + tx) * TS + 8, y: (TOWN.y + ty) * TS + 11 });
const cellOf = (a: Area, p: P) => Math.floor((p.y - 3) / TS) * a.w + Math.floor(p.x / TS);
const onRoad = (a: Area, p: P) => groundCost(a, cellOf(a, p)) <= GROUND.path.cost;
const onTurf = (a: Area, p: P) => groundCost(a, cellOf(a, p)) >= GROUND.turf.cost;

/** The golem in Westwake at noon, with one townsperson of its own choosing and nobody else about. */
function town(seed = 7) {
  const w = createWorld(seed), s = townStart(w), area = getArea(w, OVERWORLD_ID);
  assert.ok(teleportTo(w, player(w), OVERWORLD_ID, s.x, s.y));
  advanceDayTo(w, 12);
  const who = w.actors.find((a) => a.id === "folk.res.1")!;
  w.actors = w.actors.filter((a) => !isFolk(a) || a === who);
  presenceChanged();
  who.area = OVERWORLD_ID;
  return { w, area, who };
}
const spot = (area: Area, id: string): P => {
  const s = area.base.spots!.find((p) => p.id === id && (p as { zone?: string }).zone === "westwake");
  assert.ok(s, id);
  return s;
};

/** The share of the px walked along `pts` (from `from`) that passes `test`. */
function share(area: Area, from: P, pts: P[], test: (a: Area, p: P) => boolean): number {
  let yes = 0, all = 0, cur = from;
  for (const p of pts) {
    const len = Math.hypot(p.x - cur.x, p.y - cur.y), n = Math.max(1, Math.ceil(len));
    for (let i = 0; i < n; i++) {
      if (test(area, { x: cur.x + (p.x - cur.x) * (i + 0.5) / n, y: cur.y + (p.y - cur.y) * (i + 0.5) / n })) yes += len / n;
    }
    all += len; cur = p;
  }
  return yes / all;
}

/**
 * The ground knowing nothing: every shortest way (in steps) from one cell to another over the body's grid, and the
 * fewest of its steps that any of them puts on turf. With `only`, the shortest way that keeps to such cells.
 */
function shortest(w: World, who: Actor, from: P, to: P, only: (k: number) => boolean = () => true) {
  const area = getArea(w, who.area), grid = navGrid(area, who), start = cellOf(area, from), end = cellOf(area, to);
  const far = new Map([[start, 0]]), turf = new Map([[start, 0]]);
  let front = [start];
  for (let d = 1; front.length && !far.has(end); d++) {
    assert.ok(d < 200, "no way");
    const next: number[] = [];
    for (const k of front) for (const [bit, dk] of [[1, 1], [2, area.w], [4, -1], [8, -area.w]]) {
      const n = k + dk;
      if (!(grid.edges(k) & bit) || !only(n)) continue;
      const t = turf.get(k)! + (groundCost(area, n) >= GROUND.turf.cost ? 1 : 0);
      if (!far.has(n)) { far.set(n, d); turf.set(n, t); next.push(n); }
      else if (far.get(n) === d && t < turf.get(n)!) turf.set(n, t);
    }
    front = next;
  }
  return { steps: far.get(end)!, turf: turf.get(end)! };
}

test("paving is full pace, earth a little under it, grass under that; no step costs less than paving", () => {
  const { area } = town();
  const at = (tx: number, ty: number) => groundSpeed(area, feet(tx, ty).x, feet(tx, ty).y);
  // Old Lane's setts, the dirt back lane, a garden's grass
  assert.equal(area.style[cell(area, 74, 15)], FS.SETT);
  assert.equal(at(74, 15), 1);
  assert.equal(area.style[cell(area, 85, 78)], FS.DIRT);
  assert.equal(at(85, 78), GROUND.earth.speed);
  assert.equal(area.style[cell(area, 80, 45)], FS.GRASS);
  assert.equal(at(80, 45), GROUND.turf.speed);
  const order = [GROUND.paved, GROUND.path, GROUND.earth, GROUND.turf, GROUND.litter, GROUND.mud];
  for (let i = 1; i < order.length; i++) {
    assert.ok(order[i].speed <= order[i - 1].speed && order[i].cost > order[i - 1].cost);
    assert.ok(order[i].speed >= 0.8 && order[i].cost >= MIN_COST);
  }
  // off the map is nothing's business
  assert.equal(groundSpeed(area, -40, -40), 1);
});

test("an earth lane is taken for a way, a bare patch of earth for what it is; a village's worn path is a way over the grass", () => {
  const { area } = town();
  // the back lane and the alley beside the Guild are long strips of the same dirt that lies in patches in the grass
  for (const [tx, ty] of [[85, 78], [42, 27]]) assert.equal(groundCost(area, cell(area, tx, ty)), GROUND.path.cost, `lane ${tx},${ty}`);
  assert.equal(area.style[cell(area, 31, 14)], FS.DIRT);
  assert.equal(groundCost(area, cell(area, 31, 14)), GROUND.earth.cost, "a patch");
  // a worn path (map.ts: Trail) is painted over whatever is there
  let found = 0;
  for (const t of area.trails ?? []) for (const p of t.pts) {
    const k = Math.floor((p.y - 3) / TS) * area.w + Math.floor(p.x / TS);
    if (area.style[k] !== FS.GRASS) continue;
    assert.equal(groundCost(area, k), GROUND.path.cost);
    assert.equal(groundSpeed(area, p.x, p.y), GROUND.path.speed);
    found++;
  }
  assert.ok(found > 10, `${found} points of path over grass`);
});

test("a townsperson takes the street where the shortest way is mostly grass", () => {
  const { w, area, who } = town();
  for (const [a, b] of [["door.cot_well_e", "door.apothecary"], ["door.house_l2", "wander.sq.3"], ["door.reeve", "door.house_l3"]]) {
    const from = spot(area, a), to = spot(area, b);
    Object.assign(who, { x: from.x, y: from.y });
    const blind = shortest(w, who, from, to);
    assert.ok(blind.turf > blind.steps * 0.55, `${a} to ${b}: every shortest way is mostly grass (${blind.turf} of ${blind.steps})`);
    const path = findPath(w, who, { x: to.x, y: to.y, range: 2 }, false)!;
    assert.ok(path, `${a} to ${b}`);
    const road = share(area, from, path, onRoad);
    assert.ok(road > 0.9, `${a} to ${b}: ${(road * 100) | 0}% on the street`);
    assert.ok(path.length - 1 <= blind.steps * 1.25, `${a} to ${b}: a little farther (${path.length - 1} steps for ${blind.steps})`);
  }
});

test("a way round by the street that is a silly detour is not taken", () => {
  const { w, area, who } = town();
  const from = feet(28, 63), to = feet(28, 78); // (between two cottages of the back lane, from its street to the yards)
  Object.assign(who, from);
  const blind = shortest(w, who, from, to);
  const paved = shortest(w, who, from, to, (k) => groundCost(area, k) <= GROUND.path.cost);
  assert.ok(paved.steps > blind.steps * 2.5, `by the streets it is ${paved.steps} steps for ${blind.steps}`);
  const path = findPath(w, who, { x: to.x, y: to.y, range: 2 }, false)!;
  assert.ok(path.length - 1 <= blind.steps + 1, `${path.length - 1} steps`);
  assert.ok(share(area, from, path, onTurf) > 0.6, "straight over the grass");
});

test("straightening a path does not cut its corners back over the grass", () => {
  const { w, area, who } = town();
  const from = spot(area, "door.house_l2"), to = spot(area, "wander.sq.3"), grid = navGrid(area, who);
  Object.assign(who, { x: from.x, y: from.y });
  const path = planPath(w, who, { x: to.x, y: to.y, range: 2 }, false)!.path;
  const pulled = smooth(from, path, grid.free);
  assert.ok(pulled.length < path.length / 2, `still straightened (${pulled.length} of ${path.length} points)`);
  assert.ok(share(area, from, pulled, onRoad) >= share(area, from, path, onRoad) - 0.02, "and no more of it on grass");
  // (by clearance alone, which is all a `free` that names no area can give, it would be)
  const blind = smooth(from, path, (x, y) => grid.free(x, y));
  assert.ok(share(area, from, pulled, onTurf) < share(area, from, blind, onTurf), "the corners it would have cut");
});

test("sent across the town, a townsperson is on the street all the way there", () => {
  const { w, area, who } = town();
  const from = spot(area, "door.reeve"), to = spot(area, "door.house_l3");
  Object.assign(who, { x: from.x, y: from.y });
  assignDuty(who, { act: "post", area: OVERWORLD_ID, x: to.x, y: to.y, facing: "down", until: w.day + 2 });
  Object.assign(who.life!, { plan: "duty", act: "post", state: "walk", goal: { x: to.x, y: to.y, facing: "down" }, spot: null, path: [], dawdled: true, seen: w.time });
  let steps = 0, road = 0;
  for (let i = 0; i < 120 * 20 && Math.hypot(who.x - to.x, who.y - to.y) > 3; i++) {
    stepWorld(w, 0.05); w.events = [];
    who.life!.dawdled = true;
    steps++; if (onRoad(area, who)) road++;
  }
  assert.ok(Math.hypot(who.x - to.x, who.y - to.y) <= 3, "got there");
  assert.ok(road > steps * 0.9, `${road} of ${steps} steps on the street`);
});

test("the golem is slower on grass than on paving, and not under noclip", () => {
  const walked = (tx: number, ty: number, noclip = false) => {
    const w = createWorld(7), pl = player(w), at = feet(tx, ty);
    getArea(w, OVERWORLD_ID);
    w.actors = w.actors.filter((a) => !isFolk(a));
    presenceChanged();
    assert.ok(teleportTo(w, pl, OVERWORLD_ID, at.x, at.y));
    Object.assign(pl, { x: at.x, y: at.y, vx: 0, vy: 0, phase: 0 });
    for (let i = 0; i < 90; i++) frame(w, { ix: 1, iy: 0, use: false, noclip });
    assert.ok(Math.abs(pl.y - at.y) < 1, "straight along");
    return pl.x - at.x;
  };
  const sett = walked(57, 16), grass = walked(9, 17);
  assert.ok(Math.abs(grass / sett - GROUND.turf.speed) < 0.01, `${grass.toFixed(1)} px on grass, ${sett.toFixed(1)} on setts`);
  assert.ok(Math.abs(walked(9, 17, true) - walked(57, 16, true)) < 1e-6);
});

test("a townsperson is slower on grass than on paving by the same share", () => {
  const walked = (tx: number, ty: number) => {
    const { w, who } = town();
    const from = feet(tx, ty), to = feet(tx + 7, ty);
    Object.assign(who, from);
    assignDuty(who, { act: "post", area: OVERWORLD_ID, x: to.x, y: to.y, facing: "right", until: w.day + 2 });
    Object.assign(who.life!, { plan: "duty", act: "post", state: "walk", goal: { x: to.x, y: to.y, facing: "right" }, spot: null, path: [], dawdled: true, seen: w.time });
    // (a few steps only, all of them on the tile it starts on: from the garden the way soon leads off to the lane)
    let px = 0;
    for (let i = 0; i < 10; i++) {
      const x = who.x, y = who.y;
      stepWorld(w, 1 / 60); w.events = []; who.life!.dawdled = true;
      px += Math.hypot(who.x - x, who.y - y);
    }
    return px;
  };
  const sett = walked(57, 16), grass = walked(9, 17);
  assert.ok(sett > 2 && Math.abs(grass / sett - GROUND.turf.speed) < 0.01, `${grass.toFixed(1)} px on grass, ${sett.toFixed(1)} on setts`);
});

test("a worker's walk drags the same, and far off takes as long as in view", () => {
  const took = (tx: number, ty: number, far: boolean, ticks = 0) => {
    const { w, area } = town();
    const from = feet(tx, ty), to = feet(tx + 7, ty);
    const a = makeActor("walker", player(w).definition, OVERWORLD_ID, from.x, from.y);
    a.job = { kind: "walk", nav: null } as unknown as Actor["job"];
    w.actors.push(a);
    presenceChanged();
    if (far) {
      enableLod(w);
      assert.ok(teleportTo(w, player(w), OVERWORLD_ID, area.start.x, area.start.y));
    }
    assert.equal(isAbstract(w, a), far);
    const dt = far ? 0.5 : 1 / 60;
    const goal = { area: OVERWORLD_ID, x: to.x, y: to.y, range: 1 };
    // (with `ticks`: the px covered in that many steps)
    if (ticks) {
      for (let i = 0; i < ticks; i++) walkTo(w, a, goal, dt);
      return Math.hypot(a.x - from.x, a.y - from.y);
    }
    let t = 0;
    while (walkTo(w, a, goal, dt) !== "arrived") assert.ok((t += dt) < 20);
    return t;
  };
  for (const [tx, ty] of [[57, 16], [9, 17]]) assert.ok(Math.abs(took(tx, ty, true) - took(tx, ty, false)) <= 0.5, `${tx},${ty}`);
  assert.ok(Math.abs(took(9, 17, false, 4) / took(57, 16, false, 4) - GROUND.turf.speed) < 0.01, "slower over the grass");
});

test("the same world plans the same ways, cold or warm", () => {
  const plan = () => {
    const { w, area, who } = town(11);
    const out: P[][] = [];
    for (const [a, b] of [["door.cot_s2", "patrol.bar"], ["door.cot_s1", "wander.high.4"], ["patrol.square.nw", "door.cot_s3"]]) {
      const from = spot(area, a), to = spot(area, b), goal = { x: to.x, y: to.y, range: 2 };
      Object.assign(who, { x: from.x, y: from.y });
      const cold = planPath(w, who, goal, false)!.path;
      assert.deepEqual(planPath(w, who, goal, false)!.path, cold);
      out.push(cold, smooth(from, cold, navGrid(area, who).free));
    }
    return out;
  };
  assert.deepEqual(plan(), plan());
});
