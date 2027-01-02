// Mess (docs/sim/mess.md): what lies on the dungeon's floor can be cleaned off it with F, all of it, for good; rooms that
// have been cleaned gather dust, dirt and webs again, by the calendar; F repairs before it cleans, and with nothing to do
// does nothing. And the mushrooms, which are picked and absorbed. On a canvas that holds pixels, for how it looks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installRasterCanvas, type RasterCanvas } from "./support/rasterCanvas";
installRasterCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { drawDecal } from "../src/game/art/decals";
import { bakeRegion } from "../src/game/art/tiles";
import { CLEAN, GATHER, MESSES, MESS_KINDS, MESS_PLACES, messBox, messDef, messOfDecal, type MessPlace } from "../src/game/content/mess";
import { DUNGEON_RECT as R, inDungeon } from "../src/game/content/levels";
import { RULES } from "../src/game/content/interactions";
import { ITEMS } from "../src/game/content/items";
import { T, TS, isSolidT } from "../src/game/content/tiles";
import { Game } from "../src/game/game";
import type { DecalDef, Room } from "../src/game/map";
import { boxFree } from "../src/game/sim/collision";
import { energyRate, feedFromSlot, tickEnergy } from "../src/game/sim/energy";
import { addItems, countItem, roomFor } from "../src/game/sim/inventory";
import { cleanable, isCleaning, messIn, messRooms, spill, startCleaning, tickMess } from "../src/game/sim/mess";
import { repairable } from "../src/game/sim/tend";
import { Pen, makeCanvas } from "../src/game/util";
import { AreaView } from "../src/game/view/areaView";
import { Area } from "../src/game/world/area";
import { AREAS } from "../src/game/world/areas";
import { createWorld, currentArea, getArea, player, type World } from "../src/game/world/world";
import { SAVE_VERSION, deserialize, migrate, serialize } from "../src/game/world/save";
import { events, finishWork, frame, frames, newWorld, propItem, useOn } from "./helpers";

const json = <V>(v: V): V => JSON.parse(JSON.stringify(v));
const reload = (w: World) => deserialize(json(serialize(w)));
const F = { ix: 0, iy: 0, use: false, tend: true };
const WHOLE = [R.x * TS, R.y * TS, (R.x + R.w) * TS - 1, (R.y + R.h) * TS - 1] as const;
const ids = (ms: readonly { id: string }[]) => ms.map((m) => m.id);

/** The golem alone in the dungeon. */
function fresh(seed = 12345) {
  const w = newWorld(seed), pl = player(w), a = currentArea(w);
  w.actors = w.actors.filter((b) => b.id === pl.id);
  frame(w); events(w);
  return { w, pl, a };
}
const room = (a: Area, name: string): Room => { const r = messRooms(a).find((q) => q.name.startsWith(name)); assert.ok(r, name); return r; };
/** Everything in a room cleaned away, as if the golem had been all round it. */
function sweep(w: World, a: Area, r: Room) {
  for (const m of messIn(a, r)) a.mess.clean(m);
  a.mess.setDue(r.num, w.day + GATHER.rest[0]);
}
/** Let days go by, with only the dirt looking on. */
function pass(w: World, days: number, step = 0.05) { for (const end = w.day + days; w.day < end;) { w.day = Math.min(end, w.day + step); tickMess(w); } }
/** Put the golem somewhere on the open floor of a room with nothing round it but what the test puts there. */
function clearing(a: Area, pl: { x: number; y: number }) {
  const r = room(a, "GREAT HALL");
  for (const m of a.mess.in(r.x * TS, r.y * TS, (r.x + r.w) * TS, (r.y + r.h) * TS)) a.mess.clean(m);
  for (let ty = r.y + 3; ty < r.y + r.h - 3; ty++) for (let tx = r.x + 3; tx < r.x + r.w - 3; tx++) {
    const x = tx * TS + 8, y = ty * TS + 11;
    if (!boxFree(a, x, y, [], [70, 70])) continue;
    Object.assign(pl, { x, y, facing: "down", vx: 0, vy: 0 });
    if (!cleanable(a, pl as never).length && !repairable(a, pl as never)) return r;
  }
  throw new Error("no clear floor");
}

// ------------------------------------------------------------------ the table
test("what lies on the dungeon's floor is mess; what belongs to the floor is not, nor are its holes and timbers", () => {
  const floor = new Set(["crack", "h_hole", "h_beam", "h_inlay", "dais", "carpet", "h_rug", "h_seal", "h_drain", "h_gutter", "h_cradle", "h_socket", "h_kerb", "h_ruts", "h_tally", "h_grime 6"]);
  const { a } = fresh(), seen = new Set<string>();
  for (const d of a.decals) {
    const k = d.kind === "h_grime" && d.v === 6 ? "h_grime 6" : d.kind;
    if (!messOfDecal(d)) { assert.ok(floor.has(k), `${d.kind} ${d.v} is neither mess nor part of the floor`); seen.add(k); }
    else assert.ok(!floor.has(k), k);
  }
  assert.deepEqual([...floor].filter((k) => !seen.has(k)), []);
  for (const k of MESS_KINDS) assert.ok(messDef(k).work > 0, k);
  assert.ok(MESS_KINDS.every((k) => MESSES[k].cls !== ("enemy" as string)), "nothing makes enemy mess yet");
  for (const [k] of GATHER.what) assert.equal(MESSES[k].cls, "normal", "only normal mess gathers");
});

test("a mess covers what is painted of it, near enough", () => {
  const ds: DecalDef[] = fresh().a.decals.filter((d) => messOfDecal(d)), had = new Map<string, number>();
  for (const kind of ["mess_dust", "mess_dirt"]) for (let v = 0; v < 4; v++) for (const s of [0, 1]) ds.push({ kind, x: 0, y: 0, v, w: 18 + s * 16, h: 11 + s * 8 });
  for (const d0 of ds) {
    const k = `${d0.kind} ${d0.w ?? ""}x${d0.h ?? ""}`, n = had.get(k) ?? 0;
    if (n > 3) continue;
    had.set(k, n + 1);
    const d = { ...d0, x: 128, y: 128 }, { c, ctx } = makeCanvas(256, 256), box = messBox(d);
    drawDecal(new Pen(ctx, false), d);
    const p = (c as unknown as RasterCanvas).pixels();
    let any = false;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) if (p[(y * 256 + x) * 4 + 3] > 40) {
      any = true;
      assert.ok(x >= box[0] - 7 && x < box[2] + 7 && y >= box[1] - 7 && y < box[3] + 7, `${k} is painted at ${x - 128},${y - 128}, out of ${box.map((q) => q - 128)}`);
    }
    assert.ok(any, `${k} is painted`);
  }
});

// ------------------------------------------------------------------ cleaning
test("all of it can be got at and cleaned, once what fell has been cleared", () => {
  const { a, pl } = fresh();
  for (let y = R.y; y < R.y + R.h; y++) for (let x = R.x; x < R.x + R.w; x++) { const t = a.tile(x, y); if (isSolidT(t) && t !== T.WALL && t !== T.PILLAR) a.setTile(x, y, T.FLOOR); }
  const left = new Set(ids(a.mess.in(...WHOLE)));
  assert.ok(left.size > 1000);
  // everywhere the golem can walk to from where it woke, every few px
  const S = 4, key = (x: number, y: number) => x * 100000 + y, start: [number, number] = [Math.round(pl.x / S), Math.round(pl.y / S)], seen = new Set([key(...start)]), walk = [start];
  for (let i = 0; i < walk.length; i++) {
    const [x, y] = walk[i];
    if (!((x + y) % 3)) for (const m of cleanable(a, { ...pl, x: x * S, y: y * S })) left.delete(m.id);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (seen.has(key(nx, ny)) || !inDungeon(a.id, Math.floor((nx * S) / TS), Math.floor((ny * S) / TS)) || !boxFree(a, nx * S, ny * S)) continue;
      seen.add(key(nx, ny)); walk.push([nx, ny]);
    }
  }
  assert.deepEqual([...left], []);
});

test("F: the golem gets down to it, and all that is round it goes, a little at a time, and stays gone", () => {
  const { w, pl, a } = fresh(), r = room(a, "LIBRARY"), page = messIn(a, r).find((m) => m.kind === "pages" && !isSolidT(a.tileAtPx(m.x, m.y + 12)) && boxFree(a, m.x, m.y + 12))!;
  Object.assign(pl, { x: page.x, y: page.y + 12, facing: "down" });
  for (const p of a.props) if (p.dmg) a.setWear(p.id, 0);
  const near = cleanable(a, pl), before = a.mess.in(...WHOLE).length;
  assert.ok(near.length > 2);
  assert.ok(near.every((m) => Math.hypot(Math.max(m.box[0] - pl.x, 0, pl.x - m.box[2]), Math.max(m.box[1] - (pl.y - 3), 0, pl.y - 3 - m.box[3])) <= CLEAN.reach));
  frame(w, F);
  assert.equal(pl.task?.kind, "clean");
  const at = { x: pl.x, y: pl.y };
  let most = 0, n = near.length;
  for (let i = 0; i < 3000 && isCleaning(pl); i++) { frame(w); const now = cleanable(a, pl).length; most = Math.max(most, n - now); n = now; }
  assert.equal(cleanable(a, pl).length, 0);
  assert.deepEqual({ x: pl.x, y: pl.y }, at, "it has not stirred from the spot");
  assert.ok(most < near.length, "not all at one stroke");
  assert.equal(a.mess.in(...WHOLE).length, before - near.length);
  const ev = events(w);
  assert.deepEqual(ev.flatMap((e) => (e.t === "messCleaned" ? [e.kind] : [])).sort(), near.map((m) => m.kind).sort());
  assert.deepEqual(ev.filter((e) => e.t === "message" || e.t === "itemGained"), [], "and it has nothing to say about it");
  // gone for good: saved, loaded, and a year later
  const back = reload(w), b = currentArea(back);
  back.day += 365; for (let i = 0; i < 400; i++) tickMess(back);
  const there = new Set(ids(b.mess.in(...WHOLE)));
  assert.deepEqual(near.filter((m) => m.cls === "ruin" && there.has(m.id)), []);
});

test("walking off or striking leaves the rest; what was done is done", () => {
  for (const stop of [{ ix: 1, iy: 0, use: false }, { ix: 0, iy: 0, use: false, attack: true }]) {
    const { w, pl, a } = fresh(), r = clearing(a, pl);
    for (let i = 0; i < 6; i++) assert.ok(spill(a, "dirt", { kind: "mess_dirt", x: pl.x - 15 + i * 6, y: pl.y + 4 + (i % 2) * 6, v: 0, w: 24, h: 16 }));
    frame(w, F); frames(w, 50);
    const left = cleanable(a, pl).length;
    assert.ok(left > 0 && left < 6, `${left} of 6`);
    frame(w, stop);
    assert.ok(!isCleaning(pl));
    frames(w, 120);
    assert.equal(messIn(a, r).length, left);
  }
});

test("F with nothing to repair and nothing to clean does nothing and says nothing; off the floors that get dirty too", () => {
  const { w, pl, a } = fresh();
  clearing(a, pl);
  const was = json(pl);
  frame(w, F);
  assert.equal(pl.task, null); assert.equal(pl.queue.length, 0);
  assert.deepEqual(events(w), []);
  assert.deepEqual({ ...json(pl), energy: null }, { ...was, energy: null });
  // Westwake's litter is only painted on
  const up = getArea(w, "surface");
  assert.ok(up.decals.some((d) => messOfDecal(d)));
  assert.deepEqual(up.mess.in(0, 0, up.w * TS, up.h * TS), []);
  assert.equal(spill(up, "dirt", { kind: "mess_dirt", x: 800, y: 800, v: 0 }), false);
});

test("F repairs what is damaged close by before it cleans anything, and says nothing of what it cannot reach", () => {
  const { w, pl, a } = fresh(), r = clearing(a, pl), chest = a.addProp("storage_chest", pl.x + 22, pl.y);
  a.setWear(chest.id, 60);
  assert.ok(spill(a, "dust", { kind: "mess_dust", x: pl.x - 8, y: pl.y + 6, v: 0 }));
  frame(w, F);
  assert.equal(pl.task?.kind, "repair"); assert.equal(pl.task?.target?.propId, chest.id);
  finishWork(w);
  assert.equal(chest.dmg, 0); assert.equal(messIn(a, r).length, 1, "the floor is as it was");
  frame(w, F);
  assert.equal(pl.task?.kind, "clean");
  finishWork(w);
  assert.equal(messIn(a, r).length, 0);
  // what is out of reach is nothing to it
  a.setWear(chest.id, 60); pl.x -= 40; events(w);
  frame(w, F);
  assert.equal(pl.task, null); assert.deepEqual(events(w).filter((e) => e.t === "message"), []);
});

test("not through a wall, nor what lies under a fall of stone", () => {
  const { pl, a } = fresh(), r = clearing(a, pl), tx = Math.floor(pl.x / TS), ty = Math.floor(pl.y / TS);
  const put = (dx: number) => spill(a, "dust", { kind: "mess_dust", x: (tx + dx) * TS + 8, y: ty * TS + 8, v: 0, w: 12, h: 8 });
  assert.ok(put(1));
  assert.equal(cleanable(a, pl).length, 1);
  a.setTile(tx + 1, ty, T.RUBBLE);
  assert.equal(cleanable(a, pl).length, 0, "buried");
  assert.equal(messIn(a, r).length, 0);
  assert.equal(put(1), false, "nothing lands on it");
  a.setTile(tx + 1, ty, T.FLOOR);
  assert.equal(cleanable(a, pl).length, 1, "and there it is again");
});

// ------------------------------------------------------------------ gathering
test("a ruin nobody has touched is no dirtier in a year; a room that was cleaned gathers again, after a rest, and only so much", () => {
  const { w, a } = fresh(), before = a.mess.in(...WHOLE).length;
  pass(w, 365, 1);
  assert.equal(a.mess.in(...WHOLE).length, before); assert.equal(a.mess.next, Infinity);
  const r = room(a, "GREAT HALL");
  let floor = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (a.tile(x, y) === T.FLOOR) floor++;
  sweep(w, a, r);
  const day0 = w.day;
  pass(w, GATHER.rest[0] - 0.1);
  assert.equal(messIn(a, r).length, 0, "it keeps for a while");
  while (!messIn(a, r).length && w.day < day0 + 20) pass(w, 0.05);
  assert.ok(w.day < day0 + GATHER.rest[1] + GATHER.days[1], "then it begins");
  pass(w, 3);
  const some = messIn(a, r).length;
  assert.ok(some >= 2 && some < 15, `${some} after three days`);
  pass(w, 200, 0.5);
  const all = messIn(a, r);
  assert.equal(all.length, Math.floor(floor / GATHER.tiles), "as dirty as it gets");
  assert.ok(all.every((m) => m.cls === "normal"));
  assert.deepEqual([...new Set(all.map((m) => m.kind))].sort(), ["dirt", "dust", "web"]);
  assert.equal(a.mess.in(...WHOLE).length, before - (messIn(new Area(AREAS.dungeon()), r).length - all.length), "and nowhere else has changed");
});

test("cleaning a little of a room puts the dust off, and what gathered can be cleaned with F", () => {
  const { w, pl, a } = fresh(), r = clearing(a, pl);
  a.mess.setDue(r.num, w.day + 0.01);
  assert.ok(spill(a, "dust", { kind: "mess_dust", x: pl.x, y: pl.y + 4, v: 1 }));
  assert.ok(startCleaning(w, pl)); finishWork(w);
  assert.ok(a.mess.due.get(r.num)! >= w.day + GATHER.rest[0] - 0.1);
  pass(w, 60, 0.25);
  for (const m of messIn(a, r)) {
    // stand beside it, wherever there is room
    const spot = [[0, 10], [0, -6], [14, 4], [-14, 4], [12, 12], [-12, 12], [0, 20], [20, 4], [-20, 4]].map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).find((p) => boxFree(a, p.x, p.y));
    assert.ok(spot, `${m.id}: somewhere to stand`);
    assert.ok(ids(cleanable(a, { ...pl, ...spot! })).includes(m.id), m.id);
    assert.ok(!isSolidT(a.tileAtPx(m.x, m.y)));
  }
});

test("the same world gathers the same dirt, however the days go by in it, and it draws nothing from the world's own rng", () => {
  const run = (step: number) => {
    const { w, a } = fresh(), r = room(a, "GREAT HALL"), rng = w.rng.state;
    sweep(w, a, r);
    pass(w, 12, step);
    for (let i = 0; i < 20; i++) tickMess(w);
    assert.equal(w.rng.state, rng);
    return messIn(a, r).map((m) => m.id).sort();
  };
  const slow = run(0.05);
  assert.ok(slow.length > 5);
  assert.deepEqual(run(0.05), slow); assert.deepEqual(run(0.9), slow); assert.deepEqual(run(12), slow, "slept through");
});

test("a place that is not a ruin gathers from its first day", () => {
  const place = MESS_PLACES[0] as MessPlace;
  place.settled = false;
  try {
    const { w, a } = fresh(), r = room(a, "GREAT HALL");
    for (const m of messIn(a, r)) a.mess.clean(m);
    assert.equal(a.mess.due.size, messRooms(a).length);
    pass(w, 4);
    assert.ok(messIn(a, r).length >= 2);
  } finally { place.settled = true; }
});

// ------------------------------------------------------------------ saves and the picture
test("saved and loaded: what is cleaned, what has come, how far a stroke has got, and when the next is due", () => {
  assert.equal(SAVE_VERSION, 65);
  const { w, pl, a } = fresh();
  assert.equal(serialize(w).areas.dungeon.mess, undefined, "a floor nobody has touched is nothing to save");
  const r = clearing(a, pl);
  sweep(w, a, r); pass(w, 9);
  a.addDecal({ kind: "debris", x: pl.x + 6, y: pl.y + 6, v: 0 }); a.addDecal({ kind: "debris", x: pl.x - 12, y: pl.y + 2, v: 1 });
  a.mess.clean(cleanable(a, pl).find((m) => m.kind === "grit")!);
  assert.ok(spill(a, "dirt", { kind: "mess_dirt", x: pl.x + 2, y: pl.y + 9, v: 2, w: 24, h: 16 }));
  frame(w, F); frames(w, 15);
  const same = (b: World) => {
    const q = currentArea(b);
    assert.deepEqual(ids(q.mess.in(...WHOLE)), ids(a.mess.in(...WHOLE))); assert.deepEqual([...q.mess.due], [...a.mess.due]);
    assert.deepEqual(json(player(b).task), json(pl.task)); assert.deepEqual(json(serialize(b).areas), json(serialize(w).areas));
  };
  const back = reload(w);
  same(back);
  for (const q of [w, back]) { finishWork(q); pass(q, 20); }
  same(back);
});

test("a save from before (v63) loads with the floor as it was strewn", () => {
  const w = newWorld(), old = json(serialize(w)) as unknown as { version: number };
  old.version = 63;
  assert.equal((migrate(json(old)) as { version: number }).version, 65);
  const a = currentArea(deserialize(json(old) as never));
  assert.equal(a.mess.in(...WHOLE).length, currentArea(w).mess.in(...WHOLE).length);
});

test("a cleaned floor is painted as if it had never been there, and what gathers is painted over it, in the view too", () => {
  const { a } = fresh(), r = room(a, "LIBRARY"), rect = [r.x - 1, r.y - 1, r.x + r.w, r.y + r.h] as const, W = (r.w + 2) * TS, H = (r.h + 2) * TS;
  const bake = (m: Parameters<typeof bakeRegion>[1]) => { const c = makeCanvas(W, H); bakeRegion(c.ctx, m, ...rect, rect[0] * TS, rect[1] * TS); return Buffer.from((c.c as unknown as RasterCanvas).pixels().slice().buffer); };
  // (the view that has been looking on all along, against one that has only just come: it paints what has changed)
  const look = (v: AreaView) => { const c = makeCanvas(W, H); v.flush(); v.prepare(rect[0] * TS, rect[1] * TS, W, H); v.draw(c.ctx, rect[0] * TS, rect[1] * TS, W, H); return Buffer.from((c.c as unknown as RasterCanvas).pixels().slice().buffer); };
  const view = new AreaView(a), kept = () => look(view).equals(look(new AreaView(a)));
  const was = bake(a);
  assert.ok(kept());
  for (const m of messIn(a, r)) a.mess.clean(m);
  const bare = new Area(AREAS.dungeon());
  (bare as { decals: DecalDef[] }).decals = a.decals.filter((_, i) => !a.mess.swept.has(i));
  const clean = bake(a);
  assert.ok(!clean.equals(was)); assert.ok(clean.equals(bake(bare)), "as if it had never lain there"); assert.ok(kept(), "the view has kept up");
  const t = { x: (r.x + 4) * TS, y: (r.y + 5) * TS };
  assert.ok(spill(a, "dust", { kind: "mess_dust", ...t, v: 0 })); assert.ok(spill(a, "dirt", { kind: "mess_dirt", x: t.x + 20, y: t.y, v: 1 }));
  const dusty = bake(a);
  assert.ok(!dusty.equals(clean)); assert.ok(kept());
});

// ------------------------------------------------------------------ the key
test("in play: F while walking stops to clean and is not called off by the key still held; another direction is", () => {
  const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
  const g = new Game(canvas(), canvas());
  g.resume(createWorld(61));
  const w = g.world, pl = player(w), a = currentArea(w), tick = (n = 1) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
  w.actors = w.actors.filter((b) => b.id === pl.id);
  const r = clearing(a, pl), { x, y } = pl;
  const litter = () => { for (let i = 0; i < 5; i++) spill(a, "dirt", { kind: "mess_dirt", x: pl.x - 12 + i * 6, y: pl.y + 4, v: 0, w: 24, h: 16 }); };
  tick(5);
  // nothing there: it walks on without a hitch
  g.keyDown("d"); tick(6); g.keyDown("f"); tick(); g.keyUp("f");
  const x0 = pl.x; tick(3);
  assert.ok(pl.x > x0 && !pl.task);
  litter();
  g.keyDown("f"); tick(); g.keyUp("f"); tick();
  assert.ok(isCleaning(pl));
  const x1 = pl.x;
  for (let i = 0; i < 60; i++) { tick(); assert.ok(g.renderer.playerPose().scrub !== undefined, `down at the floor, ${i} ticks in`); }
  assert.ok(isCleaning(pl)); assert.equal(pl.x, x1, "D is still down, and it stays");
  g.render();
  g.keyDown("s"); tick(3);
  assert.ok(!isCleaning(pl), "S is another matter");
  g.keyUp("s"); g.keyUp("d"); tick(20);
  // and let go of, the key can be pressed again to leave
  Object.assign(pl, { x, y }); litter();
  g.keyDown("d"); g.keyDown("f"); tick(2); g.keyUp("f"); g.keyUp("d"); tick(5);
  assert.ok(isCleaning(pl));
  g.keyDown("d"); tick(2); g.keyUp("d");
  assert.ok(!isCleaning(pl));
  Object.assign(pl, { x, y });
  g.keyDown("f"); tick(); g.keyUp("f"); tick(900);
  assert.ok(!pl.task && cleanable(a, pl).length === 0);
  assert.ok(messIn(a, r).length < 10);
});

// ------------------------------------------------------------------ mushrooms
test("a mushroom is picked with E and absorbed for a little energy; its light goes with it", () => {
  const { w, pl, a } = fresh(), caps = a.propsOfKind("mushrooms")[0], great = a.propsOfKind("bigcap")[0];
  const lit = () => [...new AreaView(a).lights.values()].some((l) => Math.abs(l.x - caps.x) < 2 && Math.abs(l.y - caps.y) < 8);
  assert.ok(lit());
  useOn(w, propItem(w, caps.id));
  assert.equal(countItem(pl, "mushroom"), 2); assert.equal(a.prop(caps.id), undefined); assert.ok(!lit());
  useOn(w, propItem(w, great.id));
  assert.equal(countItem(pl, "mushroom"), 6);
  assert.equal(currentArea(reload(w)).prop(caps.id), undefined, "picked for good");
  const { rate, secs } = ITEMS.mushroom.mana!, slot = pl.inventory.findIndex((s) => s?.item === "mushroom"), idle = energyRate(pl);
  assert.equal(feedFromSlot(w, pl, slot), "ok");
  tickEnergy(pl, 0.1);
  assert.ok(Math.abs(energyRate(pl) - idle - rate) < 1e-9);
  const was = pl.energy!.mana;
  for (let t = 0; t < secs * 6 + 1; t += 0.5) tickEnergy(pl, 0.5);
  assert.ok(pl.energy!.mana - was >= rate * secs * 6 * 0.95, "all six of them");
  assert.ok(rate * secs < ITEMS.slime_gel.mana!.rate * ITEMS.slime_gel.mana!.secs / 2, "a little");
});

test("with no room in the pack a mushroom is left growing; the dead ones are mess", () => {
  const { w, pl, a } = fresh(), caps = a.propsOfKind("mushrooms")[0];
  while (roomFor(w, pl, "mushroom")) addItems(w, pl, "cut_stone", 20);
  useOn(w, propItem(w, caps.id));
  assert.ok(a.prop(caps.id)); assert.ok(events(w).some((e) => e.t === "packFull"));
  const dead = a.propsOfKind("fungushusk")[0];
  assert.ok(ids(a.mess.in(dead.x - 4, dead.y - 6, dead.x + 4, dead.y)).includes(dead.id));
  a.mess.clean(a.mess.in(dead.x - 4, dead.y - 6, dead.x + 4, dead.y).find((m) => m.id === dead.id)!);
  assert.equal(a.prop(dead.id), undefined);
  // a skeleton with something on it is not swept up with it
  const key = a.props.find((p) => p.kind === "skeleton" && p.item)!;
  const here = () => ids(a.mess.in(key.x - 4, key.y - 6, key.x + 4, key.y)).includes(key.id);
  assert.ok(!here());
  a.setPropState(key.id, { open: true, item: null });
  assert.ok(here());
  assert.ok(RULES.pick);
});
