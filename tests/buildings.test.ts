// Buildings are the same place inside as out (docs/world/buildings.md): a house is a ring of wall a tile thick, on the
// surface itself, round a floor two tiles less each way; its roof shows what is in it only to somebody who is in it, or
// who looks in through a hole, a window or a stretch of glass. What it takes to break one open: tests/breaking.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
import { stage, type Stage } from "./support/stage";
import { OVER } from "./support/places";
import { events, frame, frames } from "./helpers";
import { HOLE_SHOWS, SEE_THROUGH, T, TS, isDoorT, isSolidT } from "../src/game/content/tiles";
import { ALL_BUILDINGS } from "../src/game/content/villages";
import { SHOPS } from "../src/game/content/shops";
import { HOMES } from "../src/game/content/homes";
import { computeVis, makeLight } from "../src/game/light";
import { boxFree } from "../src/game/sim/collision";
import { seenInto } from "../src/game/sim/explore";
import { doorstep, farSide, wayById, wayIn } from "../src/game/sim/doors";
import { assignDuty } from "../src/game/sim/folk";
import { barred, boltDoor } from "../src/game/sim/homes";
import { breakInto } from "../src/game/sim/breaking";
import { seesGolem } from "../src/game/sim/reactions";
import { clearLine, clearReach } from "../src/game/sim/senses";
import { Roofs } from "../src/game/view/roofs";
import { AREAS } from "../src/game/world/areas";
import { Area } from "../src/game/world/area";
import { doorIn, doorMid, doorOut, doorTiles, doorsOf, floorOf, houseById, housesOf, isInner, isRing, ringOf, type House } from "../src/game/world/houses";
import { spotsIn } from "../src/game/world/zones";
import { getArea } from "../src/game/world/world";
import { rleEncode } from "../src/game/world/rle";
import { deserialize, serialize } from "../src/game/world/save";
import { DOOR_WORK } from "../src/game/content/houseWalls";
import { STEP } from "../src/game/content/facing";
import { RECV } from "../src/game/view/shadows";
import { ZONE } from "../src/game/light";

installFakeCanvas();
const area = new Area(AREAS[OVER]()), houses = housesOf(area);
const free = (a: Area, x: number, y: number) => boxFree(a, x, y, [], [10, 6]);
/** The tiles of a house's front that are `what`, with open ground a tile before them and floor behind. */
const fronts = (a: Area, h: House, what: number) => [...Array(h.w - 2).keys()].map((i) => h.x + 1 + i)
  .filter((tx) => a.tile(tx, h.y + h.h - 1) === what && free(a, tx * TS + 8, (h.y + h.h) * TS + 8) && a.tile(tx, h.y + h.h - 2) === T.FLOOR);
/** The first house with such a tile in its front, and `clear` tiles of open ground before it; and the tile. */
function frontOf(a: Area, what: number, clear = 1): { h: House; tx: number; ty: number } {
  for (const h of housesOf(a)) {
    const ty = h.y + h.h - 1, c = fronts(a, h, what).filter((tx) => [...Array(clear).keys()].every((n) => a.tile(tx, ty + 1 + n) === T.FLOOR));
    if (c.length) return { h, tx: c[0], ty };
  }
  throw new Error(`no front with ${what}`);
}
/** No building is built with a glass front, so the tests of glass put one in the jeweller's. */
function glaze(a: Area): void {
  const h = houseById(a, "town_jeweler")!;
  for (let c = 4; c < 11; c++) a.setTile(h.x + c, h.y + h.h - 1, T.GLASS);
}
/** Straight out from a tile of a front, `n` tiles off it. */
const before = (p: { tx: number; ty: number }, n: number) => ({ x: p.tx * TS + 8, y: (p.ty + n) * TS + 8 });

test("inside and out are one size: a whole ring of wall a tile thick, and a floor two tiles less each way", () => {
  assert.ok(houses.length > 50);
  for (const h of houses) {
    const b = ALL_BUILDINGS[h.art], f = floorOf(h);
    assert.deepEqual([h.w, h.h], [b.w, b.h], `${h.id} is as big as its building`);
    assert.deepEqual([f.w, f.h], [b.w - 2, b.h - 2]);
    const doors = new Map(doorsOf(h).flatMap((d) => [...doorTiles(h, d)].map(([x, y]) => [`${x},${y}`, d.side === "e" || d.side === "w" ? T.SIDE_DOOR : T.DOOR] as const)));
    assert.ok(doors.size > 0 && [...doorTiles(h)].every(([x, y]) => y === h.y + h.h - 1 && x > h.x && x < h.x + h.w - 1), `${h.id}: its front door is in its south wall, and not in a corner`);
    for (const [x, y] of ringOf(h)) {
      const t = area.tile(x, y);
      if (doors.has(`${x},${y}`)) assert.equal(t, doors.get(`${x},${y}`), `${h.id}: its door`);
      else assert.ok(t === T.WALL || t === T.WINDOW || t === T.GLASS, `${h.id}: a gap in its wall at ${x},${y} (${t})`);
    }
    let floor = 0;
    for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) {
      const t = area.tile(x, y);
      assert.ok(isInner(h, x, y) && !isRing(h, x, y));
      assert.ok(t === T.FLOOR || t === T.WALL, `${h.id}: ${t} in the middle of the room`);
      if (t === T.FLOOR) floor++;
    }
    assert.ok(floor >= f.w * f.h * 0.9, `${h.id}: ${floor} of ${f.w * f.h} tiles are floor`);
  }
  // no two share a wall
  for (let i = 0; i < houses.length; i++) for (let j = i + 1; j < houses.length; j++) {
    const p = houses[i], q = houses[j];
    assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${p.id} and ${q.id} overlap`);
  }
});

test("a house is part of the surface: no room is a map of its own, and no door is a way to one", () => {
  const ids = new Set(houses.map((h) => h.id));
  for (const id of Object.keys(AREAS)) assert.ok(!ids.has(id) && !/^(town_|home_)/.test(id), `${id} is a map`);
  for (const make of Object.values(AREAS)) for (const p of make().portals ?? []) assert.ok(AREAS[p.to.area], `${p.id} leads to ${p.to.area}`);
  // every shop and every home there is stands somewhere on it
  for (const id of [...Object.keys(SHOPS).map((e) => `town_${e}`), ...Object.keys(HOMES)]) assert.ok(ids.has(id), `${id} has a house`);
});

test("the door leads in, and to every place somebody stands, sits or sleeps in there", () => {
  for (const h of houses) {
    const out = doorOut(h), inn = doorIn(h);
    assert.ok(free(area, out.x, out.y), `${h.id}: its doorstep`); assert.ok(free(area, inn.x, inn.y), `${h.id}: just inside`);
    // (a flood over the floor by quarter tiles, from inside the door)
    const step = 4, seen = new Set<string>(), stack: [number, number][] = [[Math.round(inn.x / step), Math.round(inn.y / step)]];
    while (stack.length) {
      const [x, y] = stack.pop()!, k = `${x},${y}`;
      if (seen.has(k) || x * step < (h.x + 1) * TS || x * step > (h.x + h.w - 1) * TS || y * step < (h.y + 1) * TS || y * step > (h.y + h.h - 1) * TS || !free(area, x * step, y * step)) continue;
      seen.add(k); stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    const spots = spotsIn(area, h.id);
    for (const s of spots) {
      let near = false;
      for (const k of seen) { const [x, y] = k.split(",").map(Number); if (Math.hypot(x * step - s.x, y * step - s.y) < 26) { near = true; break; } }
      assert.ok(near, `${h.id}: ${s.id} can be got to`);
    }
  }
});

test("seeing in: a window from close to, glass and a hole from well off, an open door from close to, a wall or a shut door never", () => {
  const { w } = stage(), a = getArea(w, OVER);
  glaze(a);
  assert.equal(SEE_THROUGH[T.WINDOW], 3); assert.equal(SEE_THROUGH[T.GLASS], 10); assert.equal(HOLE_SHOWS, 10);
  const sees = (p: { h: House; tx: number; ty: number }, n: number) => { const at = before(p, n), s = seenInto(a, p.h, at.x, at.y - 4); return s ? s.reduce((q, v) => q + v, 0) : 0; };
  const win = frontOf(a, T.WINDOW), glass = frontOf(a, T.GLASS);
  assert.ok(sees(win, 1) > 3, "at the window"); assert.ok(sees(win, 2) > 0); assert.equal(sees(win, 5), 0, "not from over the street");
  assert.ok(sees(glass, 1) > sees(win, 1), "a front of glass shows more than a window does");
  assert.ok(sees(glass, 6) > 0, "and from the street"); assert.equal(sees(glass, 12), 0, "but not from anywhere");
  // it is a line of sight, not the whole room: what is seen lies on the floor, and never past a wall
  const at = before(win, 1), seen = seenInto(a, win.h, at.x, at.y - 4)!;
  for (let i = 0; i < seen.length; i++) if (seen[i]) assert.ok(isInner(win.h, win.h.x + (i % win.h.w), win.h.y + Math.floor(i / win.h.w)));
  // a house with its windows walled up: nothing at its wall, something at its door while it is open, and through a hole what lies behind it
  const { h: blank, tx } = frontOf(a, T.WALL, 12);
  for (const [x, y] of ringOf(blank)) if (SEE_THROUGH[a.tile(x, y)]) a.setTile(x, y, T.WALL);
  const wall = { h: blank, tx, ty: blank.y + blank.h - 1 }, door = { h: blank, tx: blank.door.x, ty: blank.door.y };
  assert.equal(sees(wall, 1), 0, "a wall is a wall");
  assert.equal(sees(door, 1), 0, "a shut door shows nothing");
  for (const [x, y] of doorTiles(blank)) a.setDoor(x, y, true);
  assert.ok(sees(door, 1) > 3, "an open one does"); assert.equal(sees(door, 5), 0, "not from over the street");
  for (const [x, y] of doorTiles(blank)) a.setDoor(x, y, false);
  a.setTile(wall.tx, wall.ty, T.FLOOR);
  assert.ok(sees(wall, 1) > 3, "a hole does"); assert.ok(sees(wall, 6) > 0, "from the street too"); assert.equal(sees(wall, 12), 0, "not from anywhere");
});

test("sight and light go through a pane both ways; nobody, and nobody's hand, does", () => {
  const { w } = stage(), a = getArea(w, OVER);
  glaze(a);
  for (const [what, open] of [[T.WINDOW, true], [T.GLASS, true], [T.WALL, false]] as const) {
    const p = frontOf(a, what), out = before(p, 1), inn = before(p, -1);
    assert.ok(isSolidT(what), "it stops whoever walks at it");
    assert.equal(clearLine(a, out.x, out.y, inn.x, inn.y), open); assert.equal(clearLine(a, inn.x, inn.y, out.x, out.y), open);
    assert.equal(clearReach(a, out.x, out.y, inn.x, inn.y), false, "no blow, hand or word goes through it");
    const L = makeLight(inn.x, inn.y, 90, [1, 1, 1], 1, 0);
    computeVis(L, a);
    assert.equal(L.vis[(p.ty + 1 - L.oy) * L.n + (p.tx - L.ox)] > 0, open, "a lamp indoors, on the street outside it");
  }
  const { h } = frontOf(a, T.WALL), door = doorOut(h), inn = doorIn(h);
  assert.ok(isDoorT(a.tile(h.door.x, h.door.y))); assert.equal(clearLine(a, door.x, door.y, inn.x, inn.y), false, "a shut door");
  for (const [x, y] of doorTiles(h)) a.setDoor(x, y, true);
  assert.ok(clearLine(a, door.x, door.y, inn.x, inn.y) && clearReach(a, door.x, door.y, inn.x, inn.y), "an open one");
});

test("somebody indoors sees the golem at their window, and not through their wall", () => {
  const t = stage(), a = getArea(t.w, OVER), p = frontOf(a, T.WINDOW), inn = before(p, -1);
  const who = t.addAt("labourer", OVER, inn.x, inn.y, "down");
  const at = before(p, 1);
  t.put(at.x, at.y, "up");
  assert.ok(seesGolem(t.w, who), "at the window");
  const blind = [...Array(p.h.w - 2).keys()].map((i) => p.h.x + 1 + i).find((x) => a.tile(x, p.ty) === T.WALL)!;
  who.x = blind * TS + 8; t.put(blind * TS + 8, at.y, "up");
  if (Math.abs(blind - p.tx) > 1) assert.ok(!seesGolem(t.w, who), "at the wall");
});

const settle = (r: Roofs, a: Area, t: Stage) => { for (let i = 0; i < 40; i++) r.update(a, t.pl.x, t.pl.y, 1 / 60); };

test("a roof is off while the golem is under it, and on again when it goes; everybody else's stays on", () => {
  const t = stage(), a = getArea(t.w, OVER), r = new Roofs(), h = houseById(a, "town_tavern")!, other = houseById(a, "town_smithy")!;
  const inn = doorIn(h), out = doorOut(h), bar = { x: (h.x + 4) * TS + 8, y: (h.y + 4) * TS + 8 }, forge = { x: (other.x + 4) * TS + 8, y: (other.y + 4) * TS + 8 };
  t.put(out.x, out.y + 40); settle(r, a, t);
  assert.ok(r.shut(h) && r.covers(a, bar.x, bar.y) && r.hides(a, bar.x, bar.y), "from the street, nothing of what is in there");
  assert.equal(r.covers(a, out.x, out.y), false, "the street itself is not under it");
  t.put(inn.x, inn.y);
  r.update(a, t.pl.x, t.pl.y, 1 / 60);
  assert.ok(r.covers(a, bar.x, bar.y), "it goes by degrees, not at a stroke");
  settle(r, a, t);
  assert.equal(r.inside?.id, h.id); assert.ok(!r.covers(a, bar.x, bar.y) && !r.shut(h));
  assert.ok(r.covers(a, forge.x, forge.y) && r.shut(other), "the smithy's is no business of the tavern's");
  t.put(out.x, out.y + 40); settle(r, a, t);
  assert.ok(r.shut(h) && r.covers(a, bar.x, bar.y));
});

test("a roof is cut away over just what is seen through an opening", () => {
  const t = stage(), a = getArea(t.w, OVER), r = new Roofs(), p = frontOf(a, T.WINDOW), at = before(p, 1);
  t.put(at.x, at.y); frames(t.w, 1); t.put(at.x, at.y); settle(r, a, t);
  const seen = seenInto(a, p.h, at.x, at.y - 4)!, f = floorOf(p.h);
  let shown = 0, hid = 0;
  for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) {
    const v = !!seen[(y - p.h.y) * p.h.w + x - p.h.x];
    assert.equal(r.covers(a, x * TS + 8, y * TS + 8), !v, `${x},${y}`);
    if (v) shown++; else hid++;
  }
  assert.ok(shown > 3 && hid > 3, `${shown} tiles seen, ${hid} still under the roof`);
  assert.equal(r.shut(p.h), false);
  const off = before(p, 6);
  t.put(off.x, off.y); settle(r, a, t);
  assert.ok(r.shut(p.h), "it closes behind whoever walks on");
});

test("a lamp under a shut roof is left out of the frame, but for what of it shines out by a window; with the roof off it is all there", () => {
  const t = stage(), a = getArea(t.w, OVER), r = new Roofs(), h = houseById(a, "town_guild")!, f = floorOf(h);
  const mid = { x: (f.x + f.w / 2) * TS, y: (f.y + f.h / 2) * TS };
  const small = makeLight(mid.x, mid.y, 40, [1, 1, 1], 1, 0), south = [...Array(h.w).keys()].map((i) => h.x + i).find((x) => a.tile(x, h.y + h.h - 1) === T.WINDOW)!;
  const near = makeLight(south * TS + 8, (h.y + h.h - 2) * TS, 90, [1, 1, 1], 1, 0), sign = makeLight(south * TS + 8, (h.y + h.h) * TS - 4, 60, [1, 1, 1], 1, 0);
  for (const L of [small, near, sign]) computeVis(L, a);
  const out = doorOut(h);
  t.put(out.x, out.y + 60, "up"); settle(r, a, t);
  assert.ok(r.shut(h));
  assert.equal(r.shows(a, small), false, "all of it is under the roof");
  assert.equal(r.shows(a, near), true, "this one is seen in the street");
  assert.deepEqual(near.cover, [h.x * TS, h.y * TS, (h.x + h.w) * TS, (h.y + h.h - 1) * TS], "and not on the roof");
  assert.ok(r.shows(a, sign) && !sign.cover, "what hangs on the front is out of doors");
  const inn = doorIn(h);
  t.put(inn.x, inn.y - 20, "up"); settle(r, a, t);
  assert.ok(r.shows(a, small) && r.shows(a, near) && !small.cover && !near.cover, "inside, there is no roof over them");
});

// ---- doors in the other walls
const STABLE = "town_stable";
test("a door may be in any wall: the stable has one in each, and each opens for whoever goes through it and shuts behind them", () => {
  const t = stage(), a = getArea(t.w, OVER), h = houseById(a, STABLE)!;
  assert.deepEqual(doorsOf(h).map((d) => d.side).sort(), ["e", "n", "s", "w"]);
  for (const d of doorsOf(h)) {
    const out = doorOut(h, d), inn = doorIn(h, d), [dx, dy] = STEP[d.side], shut = d.side === "e" || d.side === "w" ? T.SIDE_DOOR : T.DOOR;
    assert.ok(free(a, out.x, out.y) && free(a, inn.x, inn.y), `${d.side}: room on both sides of it`);
    t.put(out.x, out.y); frames(t.w, 2); events(t.w);
    assert.equal(a.tile(d.x, d.y), shut); assert.equal(clearLine(a, out.x, out.y, inn.x, inn.y), false, `${d.side}: shut, it is a wall to the eye`);
    let opened = false;
    for (let i = 0; i < 90 && !(t.pl.x === inn.x && t.pl.y === inn.y) && !isInner(h, Math.floor(t.pl.x / TS), Math.floor((t.pl.y - 0.01) / TS)); i++) { frame(t.w, { ix: -dx, iy: -dy } as never); opened ||= a.tile(d.x, d.y) === (shut === T.DOOR ? T.DOORWAY : T.SIDE_DOORWAY); }
    assert.ok(opened, `${d.side}: it opened`);
    const said = events(t.w);
    assert.ok(said.some((e) => e.t === "roomEntered" && e.room === STABLE), `${d.side}: and led in`);
    assert.ok(said.some((e) => e.t === "door" && e.open && Math.abs(e.x - doorMid(h, d).x) < 1), `${d.side}: and was heard`);
    t.put((h.x + 7) * TS, (h.y + 5) * TS); frames(t.w, 50);
    assert.equal(a.tile(d.x, d.y), shut, `${d.side}: it falls shut`);
  }
});

test("somebody going about their business comes in by the door that is nearest to them", () => {
  for (const side of ["e", "s"] as const) {
    const t = stage(), a = getArea(t.w, OVER), h = houseById(a, STABLE)!, d = doorsOf(h).find((q) => q.side === side)!, out = doorOut(h, d), to = { x: (h.x + 9) * TS + 8, y: (h.y + 5) * TS + 12 };
    const from = side === "e" ? { x: out.x + 24, y: out.y } : { x: out.x, y: out.y + 24 };
    t.put(out.x + 200, out.y + 100);
    const who = t.addAt("labourer", OVER, from.x, from.y, "left");
    assignDuty(who, { act: "post", area: OVER, ...to, facing: "down", until: t.w.day + 5 });
    Object.assign(who.life!, { state: "walk", goal: { ...to, facing: "down" }, path: [], wait: 0 });
    const by: string[] = [];
    for (let i = 0; i < 900 && !(Math.hypot(who.x - to.x, who.y - to.y) < 12); i++) { frame(t.w); const on = doorsOf(h).find((q) => Math.floor(who.x / TS) >= q.x && Math.floor(who.x / TS) < q.x + q.w && Math.floor((who.y - 0.01) / TS) === q.y); if (on && by.at(-1) !== on.side) by.push(on.side); }
    assert.deepEqual(by, [side], `from the ${side}: at ${who.x},${who.y}`);
  }
});

test("a way through any door is known by its id, from both sides", () => {
  const { w } = stage(), a = getArea(w, OVER), h = houseById(a, STABLE)!;
  assert.equal(wayIn(h).id, `in:${STABLE}`, "the front door's is the house's own");
  assert.equal(new Set(doorsOf(h).map((d) => wayIn(h, d).id)).size, 4);
  for (const d of doorsOf(h)) {
    const way = wayIn(h, d), back = wayById(a, way.id)!, other = farSide(w, back)!;
    assert.deepEqual(back, way); assert.deepEqual(doorstep(back), doorOut(h, d)); assert.deepEqual(doorstep(wayById(a, other.id)!), doorIn(h, d));
    assert.equal(other.to, OVER); assert.deepEqual(farSide(w, other), way);
  }
});

test("a bolt holds every door of a home, a blow breaks only the one it falls on, and an open door is shut in a save", () => {
  const { w, pl, put } = stage(), a = getArea(w, OVER), h = houseById(a, "home_westwake_house_n")!, side = { x: h.x, y: h.y + 5, w: 1, side: "w" as const };
  h.more = [side];
  try {
    a.setTile(side.x, side.y, T.SIDE_DOOR);
    const out = doorOut(h, side);
    put(out.x, out.y);
    boltDoor(w, h.id, 1000);
    assert.ok(barred(w, a, h) && barred(w, a, h, side));
    frames(w, 40, { ix: 1, iy: 0 } as never);
    assert.equal(a.tile(side.x, side.y), T.SIDE_DOOR, "leaning on it does not open it"); assert.ok(pl.x < h.x * TS, "nor does the golem get through");
    a.setDoor(side.x, side.y, true); a.setDoor(h.door.x, h.door.y, true);
    const kept = getArea(deserialize(JSON.parse(JSON.stringify(serialize(w)))), OVER);
    assert.equal(kept.tile(h.door.x, h.door.y), T.DOOR, "saved shut");
    const whole = JSON.parse(JSON.stringify(serialize(w)));
    whole.areas[OVER].tiles = []; whole.areas[OVER].gridRle = rleEncode(a.grid);
    assert.equal(getArea(deserialize(whole), OVER).tile(h.door.x, h.door.y), T.DOOR, "and so in a save that holds the whole map");
    for (let i = 0; i < DOOR_WORK; i++) breakInto(w, pl, a, { tx: side.x, ty: side.y }, 1);
    assert.equal(a.tile(side.x, side.y), T.FLOOR); assert.ok(isDoorT(a.tile(h.door.x, h.door.y)), "the front door is as it was");
    assert.ok(barred(w, a, h) && !barred(w, a, h, side), "a door that is broken down bars nobody");
  } finally { delete h.more; }
});

test("from outside a house is its walls, and dark within; the roofs are there for the debug menu, over all of it", () => {
  const t = stage(), a = getArea(t.w, OVER), r = new Roofs(), h = houseById(a, STABLE)!, W = (h.w + 4) * TS, H = (h.h + 4) * TS, cx = (h.x - 2) * TS, cy = (h.y - 2) * TS;
  const zoneAt = (px: number, py: number) => { const cls = new Uint8Array(W * H), z = r.zones(a, cx, cy, W, H, cls)!, i = (py - cy) * W + px - cx; return [z.zone[i] & 3, cls[i]]; };
  const look = () => { settle(r, a, t); r.prepare(a, cx, cy, W, H); };
  const floor = [(h.x + 4) * TS + 8, (h.y + 5) * TS + 8] as const, west = [h.x * TS + 8, (h.y + 6) * TS] as const, front = [(h.x + 4) * TS, (h.y + h.h) * TS - 3] as const, face = [(h.x + 4) * TS + 8, h.y * TS + 8] as const;
  t.put((h.x + 7) * TS, (h.y + h.h) * TS + 90); look();
  assert.deepEqual(zoneAt(...floor), [ZONE.roof, RECV.top], "the floor is covered");
  assert.deepEqual([zoneAt(...west), zoneAt(...front)], [[0, 0], [0, 0]], "nothing lies over the walls");
  assert.equal(zoneAt(...face)[0], ZONE.roof, "and no lamp lights the inside of the north one");
  assert.ok(r.hides(a, floor[0], floor[1]) && !r.hides(a, west[0], west[1], true), "who is in there is not seen, and who is in its side door is");
  r.shown = true; look();
  for (const at of [floor, west, face]) assert.deepEqual(zoneAt(...at), [ZONE.roof, RECV.top], "the roof is over all of it");
  assert.equal(zoneAt(...front)[1], RECV.face);
  r.shown = false; t.put(floor[0], floor[1]); look();
  assert.equal(zoneAt(...floor)[0], ZONE.room); assert.equal(zoneAt(...face)[0], ZONE.room); assert.equal(zoneAt(...west)[0], 0, "the walls are as they were");
});
