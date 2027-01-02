// The roads of the Empire as one network, and what stands beside them for whoever travels them (src/game/world/roads.ts,
// src/game/wayside.ts). Who travels them is tests/travel.test.ts. Docs: docs/sim/travel.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLOTS, plotRect } from "../src/game/content/kingdom";
import { HARVEST } from "../src/game/content/harvest";
import { OVERWORLD_ID } from "../src/game/content/places";
import { STAYS, TRIPS } from "../src/game/content/travel";
import { FS, TS } from "../src/game/content/tiles";
import { VILLAGES } from "../src/game/content/villages";
import { boxFree } from "../src/game/sim/collision";
import { WAYSIDE, halts } from "../src/game/wayside";
import { ABROAD, WESTWAKE_ENDS, along, endOf, nearestAlong, roadNet, routeOf } from "../src/game/world/roads";
import { createWorld, getArea } from "../src/game/world/world";

/** Everywhere a journey can begin or end. */
const PLACES = [...PLOTS.map((p) => p.id), ...VILLAGES.map((v) => v.id), ...Object.values(ABROAD), ...Object.values(WESTWAKE_ENDS)];
const ground = getArea(createWorld(3), OVERWORLD_ID);
/** Where a journey to `place` stops. */
const stop = (place: string) => roadNet().nodes.get(roadNet().nodes.has(endOf(place)) ? endOf(place) : place)!;

test("every place can be got to from every other by road, and it is as far back as it was there", () => {
  for (const a of PLACES) for (const b of PLACES) {
    if (a === b) continue;
    const r = routeOf(a, b).rail, p = stop(a), q = stop(b), first = r.pts[0], last = r.pts[r.pts.length - 1];
    assert.ok(Math.hypot(first.x - p.x, first.y - p.y) < 1 && Math.hypot(last.x - q.x, last.y - q.y) < 1, `${a} to ${b} begins at the one and ends at the other`);
    assert.ok(r.len > Math.hypot(p.x - q.x, p.y - q.y) - 1);
    const back = routeOf(b, a).rail.len;
    assert.ok(Math.abs(back - r.len) < 60 + r.len * 0.01, `${a} to ${b}: ${Math.round(r.len)} px there, ${Math.round(back)} back`);
  }
});

/** The last of the way to a wayhouse is in under the front of it, which is solid to everybody else (px). */
const IN = 46;
test("a wagon can be driven all the way: the middle of every road anybody takes is clear, over the bridges and through the gates", () => {
  const ways = new Map<string, [string, string]>();
  for (const t of TRIPS) t.path.slice(1).forEach((s, i) => ways.set(`${t.path[i].at}>${s.at}`, [t.path[i].at, s.at]));
  const seen = new Set<number>(), shut: string[] = [];
  for (const [id, [a, b]] of ways) {
    const r = routeOf(a, b).rail, from = roadNet().ends.has(a) ? IN : 0, to = r.len - (roadNet().ends.has(b) ? IN : 0);
    for (let u = from; u < to; u += 6) {
      const p = along(r, u), k = Math.round(p.x / 4) * 100003 + Math.round(p.y / 4);
      if (seen.has(k)) continue;
      seen.add(k);
      if (!boxFree(ground, p.x, p.y, [], [14, 6])) { shut.push(`${id} at ${Math.round(p.x / TS)},${Math.round(p.y / TS)}`); break; }
    }
  }
  assert.deepEqual(shut, []);
});

test("a journey to a place that is not built yet ends at a wayhouse on its plot, or a gatehouse across the road: each with a clear way in", () => {
  const { ends } = roadNet();
  assert.deepEqual([...ends.keys()].sort(), [...PLOTS.map((p) => p.id), ...Object.values(ABROAD)].sort(), "one for each, and none where there are streets to come to");
  for (const place of Object.keys(STAYS)) assert.ok(!ends.has(place), `${place} is built: whoever goes there is seen there`);
  for (const e of ends.values()) {
    const p = ground.prop(`${WAYSIDE}${e.place}`)!, plot = PLOTS.find((q) => q.id === e.place);
    assert.ok(p && p.x === e.x && p.y === e.y, e.place);
    assert.equal(p.kind, e.kind === "house" ? "wayhouse" : "roadgate");
    if (plot) { const r = plotRect(plot), x = e.x / TS, y = e.y / TS; assert.ok(x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h, `${e.place}'s stands on its own ground`); }
    // up to the mouth in the open, and then in, until the front of it hides them
    const way = roadNet().edges.find((q) => q.b === endOf(e.place))!.rail;
    for (let u = 0; u < way.len - IN; u += 4) { const q = along(way, u); assert.ok(boxFree(ground, q.x, q.y, [], [14, 6]), `${e.place}: ${Math.round(way.len - u)} px short of it`); }
  }
});

test("halts: all along the highways, beside the road and never on it, and whoever stops has somewhere to sit, lie and tie a horse", () => {
  const all = halts(), net = roadNet();
  assert.ok(all.length > 90, `${all.length} halts`);
  let pitches = 0, tents = 0;
  for (const h of all) for (const p of h.pitches) {
    pitches++; tents += p.tents.length;
    const e = net.edges.find((q) => q.id === p.edge)!, off = (q: { x: number; y: number }) => nearestAlong(e.rail, q, p.u - 300, p.u + 300).d, at = `${p.id}: `;
    assert.ok(ground.prop(p.fire)?.kind === "haltfire" && !ground.prop(p.fire)!.lit, `${at}a cold fire`);
    assert.ok(off(p) > 90, `${at}the fire is clear of the road`);
    assert.ok(p.seats.length >= 4 && p.beds.length >= 3, `${at}${p.seats.length} seats, ${p.beds.length} beds`);
    for (const q of p.beds) assert.ok(boxFree(ground, q.x, q.y, [], [8, 4]), `${at}a bed at ${q.x},${q.y}`);
    for (const q of p.seats.slice(2)) assert.ok(boxFree(ground, q.x, q.y, [], [8, 4]), `${at}a seat at ${q.x},${q.y}`);
    for (const q of p.ties) assert.ok(boxFree(ground, q.x, q.y, [], [10, 5]), `${at}a tie at ${q.x},${q.y}`);
    for (const q of [...p.tents, ...p.ties]) assert.ok(off(q) > 60, `${at}off the road`);
    for (const q of p.tents) assert.ok(boxFree(ground, q.x, q.y, [], [20, 6]), `${at}a tent at ${q.x},${q.y}`);
  }
  assert.ok(pitches > 200 && tents > pitches * 2, `${pitches} pitches, ${tents} places for a tent`);
  // and no stretch of highway is further from one than can be gone between noon and nightfall
  for (const a of PLACES) for (const b of ["solmere", "westwake"]) {
    if (a === b) continue;
    const r = routeOf(a, b), on = all.filter((h) => r.edges.some((e) => e.edge.id === h.edge)).map((h) => nearestAlong(r.rail, along(net.edges.find((e) => e.id === h.edge)!.rail, h.u))).filter((n) => n.d < 24).map((n) => n.u).sort((x, y) => x - y);
    const gaps = [0, ...on, r.rail.len].map((u, i, l) => (i ? u - l[i - 1] : 0));
    assert.ok(Math.max(...gaps) < 6200, `${a} to ${b}: ${Math.round(Math.max(...gaps))} px without one`);
  }
});

test("nothing of the wayside is a source of anything, and it is all named for what it is", () => {
  const way = ground.props.filter((p) => p.id.startsWith(WAYSIDE)), ids = new Set(ground.props.map((p) => p.id));
  assert.equal(ids.size, ground.props.length, "no two props share an id");
  assert.ok(way.length > 1000);
  for (const p of way) assert.ok(!(p.kind in HARVEST), `${p.id}: a ${p.kind} out there would be work the golem could be sent to`);
  // and nobody has to drive round any of it: a wagon is about as wide as half the road
  for (const p of way) if (p.box && p.kind !== "roadgate") for (const e of roadNet().edges) assert.ok(e.b === endOf(p.id.slice(WAYSIDE.length)) || nearestAlong(e.rail, { x: p.x, y: p.y - 3 }).d >= 34, `${p.id} stands in ${e.id}`);
  for (const h of halts().slice(0, 40)) for (const p of h.pitches) {
    const style = ground.style[Math.floor(p.y / TS) * ground.w + Math.floor(p.x / TS)];
    assert.ok(style === FS.EARTH || style === FS.DIRT, `${p.id} is bare ground (${style})`);
  }
});
