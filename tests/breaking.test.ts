// Breaking into a house (sim/breaking.ts, content/houseWalls.ts) and whoever is after the golem doing the same
// (sim/breach.ts): docs/world/buildings.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { events, frame, frames, punchAt } from "./helpers";
import { chaser, fixed, placeInside, said, shopHouse, stage, until, type Stage } from "./support/stage";
import { OVER } from "./support/places";
import { DOOR_WORK, GLASS_WORK, HOUSE_WALLS, type HouseWallKind } from "../src/game/content/houseWalls";
import { CHARGES, JAIL, JUSTICE } from "../src/game/content/justice";
import { propDef } from "../src/game/content/props";
import { T, TS, isSolidT } from "../src/game/content/tiles";
import { ALL_BUILDINGS } from "../src/game/content/villages";
import { boxFree } from "../src/game/sim/collision";
import { inAt } from "../src/game/sim/doors";
import { breakInto, fabricAt, wallsOf } from "../src/game/sim/breaking";
import { imprison, inCell } from "../src/game/sim/justice";
import { mined } from "../src/game/sim/mining";
import { findPath, navGrid } from "../src/game/sim/navigation";
import { clearLine, clearReach } from "../src/game/sim/senses";
import { deserialize, serialize } from "../src/game/world/save";
import { doorIn, doorOut, doorStands, houseById, houseUnder, housesOf, type House } from "../src/game/world/houses";
import { presenceChanged } from "../src/game/world/presence";
import { roomOf } from "../src/game/world/rooms";
import { getArea, player, type Actor } from "../src/game/world/world";
import type { Area } from "../src/game/world/area";

const surface = (t: Stage) => getArea(t.w, OVER);
const hung = (area: Area, tx: number, ty: number) => area.props.filter((p) => propDef(p.kind).wallMounted && Math.abs(p.x - tx * TS - 8) < 14 && Math.floor((p.y - 1) / TS) === ty);
/** A tile of a house's south wall with open ground before it and behind it: where to stand to break in from the street. */
function wayThrough(area: Area, h: House, what: number = T.WALL): { tx: number; ty: number; x: number; y: number } | null {
  const ty = h.y + h.h - 1, free = (x: number, y: number) => boxFree(area, x, y, [], [10, 6]);
  for (let tx = h.x + 1; tx < h.x + h.w - 1; tx++) {
    if (area.tile(tx, ty) !== what || hung(area, tx, ty).length) continue; // (a torch on the wall would take the blow)
    const x = tx * TS + 8, out = (ty + 1) * TS + 8;
    if (free(x, out) && free(x, out + 8) && free(x, ty * TS - 4)) return { tx, ty, x, y: out };
  }
  return null;
}
/** The golem at the foot of a wall, facing it. */
function standTo(t: Stage, at: { x: number; y: number }) { t.put(at.x, at.y, "up"); frames(t.w, 2); }
const blows = (t: Stage, open: () => boolean, most = 20) => { let n = 0; while (!open() && n < most) { punchAt(t.w); n++; } return n; };

test("walls: every kind a house is built of gives way to bare fists, the poorest first, and is floor from then on", () => {
  const t = stage(), area = surface(t), kinds = new Map<HouseWallKind, { h: House; at: NonNullable<ReturnType<typeof wayThrough>> }>();
  for (const h of housesOf(area)) {
    const kind = ALL_BUILDINGS[h.art].wall as HouseWallKind, at = !kinds.has(kind) && wayThrough(area, h);
    if (at) kinds.set(kind, { h, at });
  }
  assert.ok(kinds.size >= 6, `houses of ${[...kinds.keys()]}`);
  for (const [kind, { h, at }] of kinds) {
    const row = HOUSE_WALLS[kind], open = () => area.tile(at.tx, at.ty) === T.FLOOR, before = area.loose.length;
    assert.deepEqual(wallsOf(h), row);
    standTo(t, at);
    if (row.work > 1) { punchAt(t.w); assert.ok(!open(), `${kind}: not in one`); assert.ok(Math.abs(mined(area, at.tx, at.ty) - 1 / row.work) < 1e-9, `${kind}: cracked so far`); }
    assert.equal(blows(t, open) + (row.work > 1 ? 1 : 0), row.work, `${kind}: blows`);
    assert.equal(area.style[at.ty * area.w + at.tx], h.floor, `${kind}: more of its floor`);
    assert.equal(mined(area, at.tx, at.ty), 0);
    if (row.gives) assert.ok(area.loose.length > before && area.loose.some((l) => l.item === row.gives!.item && Math.hypot(l.x - at.x, l.y - at.y) < 40), `${kind}: gives ${row.gives.item}`);
  }
});

test("what hangs on a wall comes down with it", () => {
  const t = stage(), area = surface(t);
  const up = area.props.find((p) => propDef(p.kind).wallMounted && fabricAt(area, Math.floor(p.x / TS), Math.floor((p.y - 1) / TS))?.what === "wall")!;
  assert.ok(up, "something on a house's wall");
  breakInto(t.w, t.pl, area, { tx: Math.floor(up.x / TS), ty: Math.floor((up.y - 1) / TS) }, 99);
  assert.equal(area.prop(up.id), undefined, `${up.kind} hangs on nothing`);
});

test("a hole is a way in, and something to see and reach through; before it is one, neither", () => {
  const t = stage(), area = surface(t), h = houseById(area, "home_westwake_cot_well_w")!, at = wayThrough(area, h)!;
  const inside = { x: at.x, y: at.ty * TS - 6 };
  standTo(t, at);
  assert.ok(!clearLine(area, at.x, at.y, inside.x, inside.y) && !clearReach(area, at.x, at.y, inside.x, inside.y), "a wall between");
  const round = findPath(t.w, t.pl, { ...inside, range: 6 })!;
  blows(t, () => area.tile(at.tx, at.ty) === T.FLOOR);
  assert.ok(clearLine(area, at.x, at.y, inside.x, inside.y) && clearReach(area, at.x, at.y, inside.x, inside.y), "nothing between");
  const through = findPath(t.w, t.pl, { ...inside, range: 6 })!;
  assert.ok(through.length < round.length, "the shorter way");
  for (let i = 0; i < 120 && roomOf(t.w, t.pl) !== h.id; i++) frame(t.w, { ix: 0, iy: -1, use: false });
  assert.equal(roomOf(t.w, t.pl), h.id, "in by the hole");
  assert.ok(doorStands(area, h), "and its door is as it was");
});

test("a door goes whole, and a window or a glass front in one blow", () => {
  const t = stage(), area = surface(t);
  const cot = houseById(area, "home_westwake_cot_well_w")!, out = doorOut(cot);
  standTo(t, { x: cot.door.x * TS + 8, y: out.y });
  // (a leaf stands open for whoever is at it: it is struck all the same once it is shut)
  assert.equal(fabricAt(area, cot.door.x, cot.door.y)?.what, "door");
  for (let i = 0; i < DOOR_WORK; i++) assert.equal(breakInto(t.w, t.pl, area, { tx: cot.door.x, ty: cot.door.y }, 1)!.opened, i === DOOR_WORK - 1);
  for (let i = 0; i < cot.door.w; i++) assert.equal(area.tile(cot.door.x + i, cot.door.y), T.FLOOR);
  assert.ok(!doorStands(area, cot), "no door any more");
  // (no building is built with a glass front, so one is glazed here)
  const facet = shopHouse(t.w, "jeweler");
  for (let c = 4; c < 11; c++) area.setTile(facet.x + c, facet.y + facet.h - 1, T.GLASS);
  const pane = wayThrough(area, facet, T.GLASS)!;
  assert.ok(pane, "a stretch of glass to stand at");
  standTo(t, pane);
  assert.equal(blows(t, () => area.tile(pane.tx, pane.ty) === T.FLOOR), GLASS_WORK);
  const house = housesOf(area).map((h) => ({ h, at: wayThrough(area, h, T.WINDOW) })).find((q) => q.at)!;
  standTo(t, house.at!);
  assert.equal(blows(t, () => area.tile(house.at!.tx, house.at!.ty) === T.FLOOR), GLASS_WORK);
});

test("what stands behind an unbroken wall is not hit; the wall is", () => {
  const t = stage(), area = surface(t), h = houseById(area, "home_westwake_cot_well_w")!, at = wayThrough(area, h)!;
  const crate = area.addProp("crate", at.x, at.ty * TS - 1), someone = t.addAt("resident", OVER, at.x - 12, at.ty * TS - 3, "down"), hp = someone.hp;
  standTo(t, at);
  punchAt(t.w);
  assert.equal(area.prop(crate.id)?.dmg ?? 0, 0, "the crate has not been touched");
  assert.equal(someone.hp, hp, "nor whoever stands there");
  assert.ok(mined(area, at.tx, at.ty) > 0, "the wall has");
});

test("Westwake's own wall and its towers are nobody's house, and take no harm", () => {
  const t = stage(), area = surface(t);
  let seen = 0;
  for (let ty = t.pl.y / TS - 60 | 0; ty < t.pl.y / TS + 60; ty++) for (let tx = t.pl.x / TS - 110 | 0; tx < t.pl.x / TS + 40; tx++) {
    if (area.tile(tx, ty) !== T.WALL || houseUnder(area, tx * TS + 8, ty * TS + 8)) continue;
    seen++;
    assert.equal(fabricAt(area, tx, ty), null, `${tx},${ty}`);
  }
  assert.ok(seen > 200, `${seen} tiles of town wall`);
});

test("half a wall's worth of blows keeps through a save, and so does a hole", () => {
  const t = stage(), area = surface(t), h = houseById(area, "home_westwake_cot_well_w")!, at = wayThrough(area, h)!, ty = h.y + h.h - 1;
  breakInto(t.w, t.pl, area, at, 2);
  const win = [...Array(h.w).keys()].map((i) => h.x + i).find((tx) => area.tile(tx, ty) === T.WINDOW)!;
  breakInto(t.w, t.pl, area, { tx: win, ty }, 9);
  const w2 = deserialize(serialize(t.w)), a2 = getArea(w2, OVER);
  assert.equal(mined(a2, at.tx, at.ty), mined(area, at.tx, at.ty));
  assert.equal(a2.tile(win, ty), T.FLOOR);
  assert.equal(a2.style[ty * a2.w + win], h.floor);
});

test("whoever sees it done takes it for housebreaking", () => {
  assert.equal(CHARGES.wreck, "HOUSEBREAKING");
  fixed("watch", "wreck", ["warn"], () => {
    const t = stage(), area = surface(t), h = shopHouse(t.w, "armory"), at = wayThrough(area, h)!;
    const g = t.addAt("watch", OVER, at.x + 70, at.y + 12, "left");
    standTo(t, at);
    events(t.w);
    punchAt(t.w);
    assert.equal(g.reaction?.stimulus, "wreck");
    assert.ok(said(t.w).some((e) => e.folk === g.id && /WALL|HOUSE/.test(e.line)), "and says what of");
  });
});

// ---------------------------------------------------------------- whoever is after it
/** The golem in a shop with a chest across its door on the inside, so that nobody can come in by it. */
function shutIn(t: Stage, shop: string): House {
  const h = placeInside(t, shop), area = surface(t), door = doorIn(h);
  for (let i = -1; i <= h.door.w; i++) area.addProp("crate", (h.door.x + i) * TS + 8, h.door.y * TS - 1);
  const from = doorOut(h);
  assert.equal(findPath(t.w, { ...t.pl, x: from.x, y: from.y + 8 } as Actor, { x: door.x, y: door.y - 24, range: 4 }, false), null, "no way in");
  return h;
}

test("a guard with the golem shut in a house and no way to it goes through the wall; nobody else does", () => {
  const t = stage(), h = shutIn(t, "armory"), area = surface(t), out = doorOut(h);
  t.put(doorIn(h).x, doorIn(h).y - 40, "up");
  const g = chaser(t, 0, 0), who = t.addAt("resident", OVER, out.x + 30, out.y + 20, "left");
  Object.assign(g, { x: out.x + 10, y: out.y + 14 });
  Object.assign(g.life!.fight!, { door: `in:${h.id}`, unseen: 0.5 });
  const whole = [...Array(h.w * h.h).keys()].filter((i) => isSolidT(area.tile(h.x + (i % h.w), h.y + Math.floor(i / h.w)))).length;
  events(t.w);
  const hits: string[] = [];
  assert.ok(until(t, 60, () => { for (const e of events(t.w)) if (e.t === "houseHit") hits.push(e.actor); return roomOf(t.w, g) === h.id; }), `in at last: ${JSON.stringify(g.breach)} after ${hits.length} blows`);
  assert.ok(hits.length > 0 && hits.every((id) => id === g.id), "by the guard's own hand");
  assert.ok([...Array(h.w * h.h).keys()].filter((i) => isSolidT(area.tile(h.x + (i % h.w), h.y + Math.floor(i / h.w)))).length < whole);
  assert.ok(!who.breach);
});

test("with the door to be had, that is the way in", () => {
  const t = stage(), h = placeInside(t, "armory"), out = doorOut(h);
  t.put(doorIn(h).x, doorIn(h).y - 40, "up");
  const g = chaser(t, 0, 0);
  Object.assign(g, { x: out.x + 10, y: out.y + 14 });
  Object.assign(g.life!.fight!, { door: `in:${h.id}`, unseen: 0.5 });
  events(t.w);
  const hits: string[] = [];
  assert.ok(until(t, 20, () => { for (const e of events(t.w)) if (e.t === "houseHit") hits.push(e.actor); return roomOf(t.w, g) === h.id; }));
  assert.deepEqual(hits, []);
});

test("several of them: one at the wall, the rest standing by, and all in by the one hole", () => {
  const t = stage(), h = shutIn(t, "armory"), out = doorOut(h);
  t.put(doorIn(h).x, doorIn(h).y - 40, "up");
  t.pl.hp = 1e6;
  const gs = [0, 1, 2].map((i) => { const g = chaser(t, 0, 0); Object.assign(g, { x: out.x + 10 + i * 14, y: out.y + 14 }); Object.assign(g.life!.fight!, { door: `in:${h.id}`, unseen: 0.5 }); return g; });
  const tiles = new Set<string>(), free = navGrid(surface(t), gs[0]).free;
  assert.ok(until(t, 70, () => {
    for (const e of events(t.w)) if (e.t === "houseHit") tiles.add(`${e.tx},${e.ty}`);
    for (const g of gs) assert.ok(free(g.x, g.y) || houseUnder(surface(t), g.x, g.y) === h, "nobody in a wall");
    return gs.filter((g) => roomOf(t.w, g) === h.id).length >= 2;
  }), "in after it");
  assert.equal(tiles.size, 1, `one hole: ${[...tiles]}`);
  assert.equal(player(t.w).id, t.pl.id);
});

test("a skeleton with its quarry walled in claws its way to it", () => {
  const t = stage(), h = shutIn(t, "tailor"), bones = t.w.actors.find((a) => a.skeleton) ?? (getArea(t.w, "dungeon"), t.w.actors.find((a) => a.skeleton)!);
  const out = doorOut(h), at = inAt(h, (x, y) => boxFree(surface(t), x, y, [], [10, 6]));
  t.pl.hp = 1e6;
  t.put(at.x, at.y, "down");
  Object.assign(bones, { area: OVER, x: out.x, y: out.y + 6, facing: "up" });
  presenceChanged();
  Object.assign(bones.skeleton!, { state: "chase", target: t.pl.id, seen: { x: t.pl.x, y: t.pl.y }, lost: 0, t: 0, dur: 0, swing: -1, cool: 0 });
  const hits: string[] = [];
  assert.ok(until(t, 90, () => { for (const e of events(t.w)) if (e.t === "houseHit") hits.push(e.actor); return roomOf(t.w, bones) === h.id; }), `${hits.length} blows, ${bones.skeleton!.state}`);
  assert.ok(hits.length && hits.every((id) => id === bones.id), "by its own hands");
});

test("the cell: its wall is no quieter than its door, is mended with it, and a hole in it is a way out like any other", () => {
  const t = stage(), guards = [0, 1, 2].map((i) => t.add("watch", 300 + i * 30, 0, "left"));
  imprison(t.w, "westwake", 1); frames(t.w, 5);
  assert.ok(inCell(t.w));
  const area = getArea(t.w, JAIL.area), h = houseById(area, JAIL.room)!, jailer = guards.find((g) => g.id === t.w.custody!.jailer)!, before = t.w.custody!.until;
  const top = (h.y + 1) * TS, x = [...Array(12).keys()].map((i) => t.pl.x + (i % 2 ? 1 : -1) * 4 * i).find((q) => boxFree(area, q, top + 6, []) && !hung(area, Math.floor(q / TS), h.y).length)!;
  const at = { tx: Math.floor(x / TS), ty: h.y };
  t.put(x, top + 6, "up");
  events(t.w);
  const lines: string[] = [];
  let most = 0;
  for (let i = 0; i < JUSTICE.tolerate + 2 && t.w.custody!.added === 0; i++) { punchAt(t.w); most = Math.max(most, mined(area, at.tx, at.ty)); lines.push(...said(t.w).filter((e) => e.folk === jailer.id).map((e) => e.line)); }
  until(t, 8, () => t.w.custody!.added > 0);
  assert.ok(most > 0 && most < 1, `cracked ${most}`);
  assert.ok(lines.length > 0, "told to stop it");
  assert.ok(t.w.custody!.until > before, "hours added");
  assert.equal(mined(area, at.tx, at.ty), 0, "and the wall is made good");
  assert.ok(inCell(t.w));
  breakInto(t.w, t.pl, area, at, 99);
  assert.ok(inCell(t.w), "a hole is not an escape until it is used");
  t.put(x, at.ty * TS - 4, "up"); frames(t.w, 3);
  assert.ok(!t.w.custody, "gone");
  assert.equal(t.w.renown.westwake.record.escapes, 1);
  // the hole is bricked up by the next time it is brought in
  const style = area.style[at.ty * area.w + at.tx + 1];
  imprison(t.w, "westwake", 1); frames(t.w, 2);
  assert.equal(area.tile(at.tx, at.ty), T.WALL);
  assert.equal(area.style[at.ty * area.w + at.tx], style, "and looks like the rest of it");
  assert.ok(inCell(t.w));
});

test("the cell: its barred window holds as long as the wall, and a hole it does not use is mended by the jailer, with what hung there", () => {
  const t = stage(), guards = [0, 1, 2].map((i) => t.add("watch", 300 + i * 30, 0, "left"));
  imprison(t.w, "westwake", 1); frames(t.w, 5);
  const area = getArea(t.w, JAIL.area), h = houseById(area, JAIL.room)!;
  const tx = [...Array(h.w).keys()].map((i) => h.x + i).find((x) => area.tile(x, h.y) === T.WINDOW && Math.abs(x * TS + 8 - t.pl.x) < 48)!, at = { tx, ty: h.y };
  assert.ok(tx, "a window in the cell");
  assert.equal(fabricAt(area, tx, h.y)!.work, wallsOf(h).work);
  const panes = () => area.props.filter((p) => p.kind === "roomwindow" && Math.floor(p.x / TS) === tx && Math.floor((p.y - 1) / TS) === h.y).map((p) => p.id);
  const pane = panes(), style = area.style[h.y * area.w + tx];
  assert.equal(pane.length, 1);
  t.put(tx * TS + 8, (h.y + 1) * TS + 6, "up");
  breakInto(t.w, t.pl, area, at, wallsOf(h).work - 1);
  assert.equal(area.tile(tx, h.y), T.WINDOW, "still there");
  punchAt(t.w);
  assert.equal(area.tile(tx, h.y), T.FLOOR);
  assert.deepEqual(panes(), []);
  assert.ok(inCell(t.w) && guards.some((g) => g.id === t.w.custody!.jailer));
  // (something of its own put in the gap is no way to keep it open)
  const drop = area.addLoose("wood", 2, tx * TS + 8, h.y * TS + 9);
  t.put(tx * TS + 8, (h.y + 1) * TS + 10, "down");
  until(t, 10, () => t.w.custody!.added > 0);
  assert.equal(area.tile(tx, h.y), T.WINDOW, "bricked up again");
  assert.equal(area.style[h.y * area.w + tx], style);
  assert.deepEqual(panes(), pane, "with its window");
  assert.ok(drop.taken || !(Math.floor(drop.x / TS) === tx && Math.floor(drop.y / TS) === h.y), "nothing is left in the wall");
  assert.ok(inCell(t.w));
  const back = deserialize(serialize(t.w)), a2 = getArea(back, JAIL.area);
  assert.deepEqual([a2.tile(tx, h.y), a2.style[h.y * a2.w + tx], a2.props.some((p) => p.id === pane[0])], [T.WINDOW, style, true], "and is so in a save");
});
