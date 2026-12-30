// Westwake, the market town west of the surface: the road to it, the town, the
// shops and halls that stand in it with their rooms inside them (src/game/world/houses.ts).
// Headless: builders, sim and the recording fake canvas only.
import { inTown } from "./support/places";
import { buildOverworld } from "../src/game/overworld";
import { zoneById } from "../src/game/world/zones";
import { SITE_BUILDERS } from "./support/places";
import { ESTABLISHMENTS as SHOP_IDS, interiorId as shopRoom, type Establishment as ShopId } from "../src/game/content/town";
import { isKeeper, keeperId } from "../src/game/sim/shops";
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { AREAS } from "../src/game/world/areas";
import { doorIn, doorOut, houseById, houseOn, housesOf, isInner, isRing } from "../src/game/world/houses";
import { roomOf } from "../src/game/world/rooms";
import { spotsIn } from "../src/game/world/zones";
import type { AreaData, House } from "../src/game/map";
import { Area } from "../src/game/world/area";
import { buildTown } from "../src/game/town";
import { buildSurface } from "../src/game/surface";
import { buildThroneRoad } from "../src/game/throneRoad";
import { BUILDINGS, ESTABLISHMENTS, HIGH_END, SIGNS, TOWN_H, TOWN_ID, TOWN_W, building, interiorId } from "../src/game/content/town";
import { propDef, propReach } from "../src/game/content/props";
import { HARVEST } from "../src/game/content/harvest";
import { DIALOGUE } from "../src/game/content/dialogue";
import { THOUGHTS } from "../src/game/content/monologue";
import { AREA_NAMES, WEST_ROAD } from "../src/game/content/geography";
import { T, TS, FS, isDoorT, isSolidT } from "../src/game/content/tiles";
import { FONT_GLYPHS } from "../src/game/font";
import { reachable, type Box } from "../src/game/sim/reach";
import { propBlocks, boxFree } from "../src/game/sim/collision";
import { portalArrival, portalById, portalsOf } from "../src/game/sim/portals";
import { createWorld, getArea, player, enterArea, type World } from "../src/game/world/world";
import { CENSUS } from "../src/game/content/folk";
import { isFolk } from "../src/game/sim/folk";
import { actorDef, capable } from "../src/game/content/actors";
import { serialize, deserialize } from "../src/game/world/save";
import { debugPlaces } from "../src/game/sim/debug";
import { TOWN_PROP_ART } from "../src/game/art/propsTown";
import { propSprite } from "../src/game/art/props";
import { bakeRegion } from "../src/game/art/tiles";
import { computeVis, makeLight } from "../src/game/light";
import { makeCanvas } from "../src/game/util";
import { viewSize, ZOOM_STEPS } from "../src/game/view/zoom";
import { events, frame, newWorld } from "./helpers";

import { HAULERS } from "../src/game/content/haulers";
import { isHauler } from "../src/game/sim/haulers";
/** What stands or hangs in a house. */
const propsIn = (d: AreaData, h: House) => d.props.filter((p) => p.x > h.x * TS && p.x < (h.x + h.w) * TS && p.y > h.y * TS && p.y < (h.y + h.h) * TS);
const shopHouse = (d: AreaData, e: ShopId) => d.houses!.find((h) => h.id === interiorId(e))!;
const areaOf = (id: string) => new Area(SITE_BUILDERS[id]());
const boxesOf = (a: Area): Box[] => a.props.filter(propBlocks).map((p) => p.box!);
const reachOf = (a: Area) => reachable(a, boxesOf(a), a.base.start);
/** Can the golem stand somewhere it can walk to, within `rad` px of (x, y)? */
function standNear(a: Area, r: ArrayLike<number>, x: number, y: number, rad: number): boolean {
  for (let dy = -rad; dy <= rad; dy += 2) for (let dx = -rad; dx <= rad; dx += 2) {
    if (dx * dx + dy * dy > rad * rad) continue;
    const px = x + dx, py = y + dy, tx = Math.floor(px / TS), ty = Math.floor((py - 1) / TS);
    if (tx < 0 || ty < 0 || tx >= a.w || ty >= a.h) continue;
    if (r[ty * a.w + tx] && boxFree(a, px, py)) return true;
  }
  return false;
}
/** Hold a direction until `done`, as the play screen would. */
function push(w: World, ix: number, iy: number, done: () => boolean, max = 900): boolean {
  for (let i = 0; i < max && !done(); i++) frame(w, { ix, iy, use: false });
  return done();
}
const lint = (s: string, what: string) => { for (const ch of s) assert.ok(FONT_GLYPHS.has(ch), `${what}: "${ch}" is not in the bitmap font (${s})`); };

// ------------------------------------------------------------------ lore and the way there
test("the Guardian's village is where it said: a road leaves the surface westward and ends at Westwake", () => {
  const core = DIALOGUE.guardian.segments.find((s) => s.id === "core")!;
  assert.ok(core.pages.some((p) => /VILLAGE WEST OF HERE/.test(p.text)), "the guardian still points west");
  const s = buildSurface(), road = s.portals!.find((p) => p.id === WEST_ROAD.portal)!;
  assert.deepEqual(road.to, { area: TOWN_ID, portal: "east_road" });
  assert.equal(road.dir, "left");
  assert.ok(s.exits.some((e) => e.dir === "w" && e.label === "WESTWAKE"));
  for (let y = WEST_ROAD.surface.y0; y <= WEST_ROAD.surface.y1; y++) { assert.equal(s.grid[y * s.w], T.THICKET, "the edge column stays closed"); assert.equal(s.grid[y * s.w + 1], T.FLOOR, "the road reaches it"); }
  // the waymark stands on the stone road's north-west corner, not out on the dirt track
  const cross = buildThroneRoad(), mark = cross.props.find((p) => p.kind === "waymark")!;
  assert.ok(mark, "a waymark stands at the crossing");
  assert.ok(!s.props.some((p) => p.kind === "waymark"), "and none on the track");
  const mx = Math.floor(mark.x / TS), my = Math.floor((mark.y - 1) / TS), at = (x: number, y: number) => cross.style[y * cross.w + x];
  assert.notEqual(at(mx, my), FS.ROAD, "beside the paving, not on it");
  assert.equal(at(mx + 1, my), FS.ROAD, "the north road is on one side");
  assert.equal(at(mx, my + 1), FS.ROAD, "the west road is on the other");
  const wild = buildSurface({ westRoad: false });
  assert.ok(!wild.portals!.some((p) => p.id === WEST_ROAD.portal), "(the stair head's own portal is not a road: tests/entrance.test.ts)"); assert.equal(wild.exits.length, 0);
  assert.equal(wild.grid[WEST_ROAD.surface.y0 * wild.w + 1], T.THICKET, "without the road the wild is as it was");
  // Westwake is a zone of the overworld now (world/zones.ts), named there; the road no longer ends at a map edge
  assert.equal(zoneById(buildOverworld(), "westwake")!.name, "WESTWAKE");
  assert.ok(!buildOverworld().portals!.some((p) => p.id === WEST_ROAD.portal || p.id.endsWith("east_road")), "no portal between the ruins and the town");
});

// ------------------------------------------------------------------ builders
test("the town and what is in its houses: deterministic, unique ids, big enough for the widest zoom, registered and named", () => {
  const a = buildTown(), b = buildTown();
  assert.deepEqual([...a.grid], [...b.grid]); assert.deepEqual([...a.style], [...b.style]);
  assert.equal(JSON.stringify([a.props, a.decals, a.lights, a.portals, a.spots]), JSON.stringify([b.props, b.decals, b.lights, b.portals, b.spots]));
  assert.equal(a.w, TOWN_W); assert.equal(a.h, TOWN_H);
  const big = viewSize(Math.max(...ZOOM_STEPS));
  assert.equal(a.id, TOWN_ID);
  assert.equal(new Set(a.props.map((p) => p.id)).size, a.props.length, "prop ids unique");
  assert.ok(a.w * TS >= big.w && a.h * TS >= big.h, "fills the 2x view");
  assert.ok(zoneById(buildOverworld(), "westwake")!.name);
  for (const e of ESTABLISHMENTS) assert.ok(AREA_NAMES[interiorId(e)] && shopHouse(a, e).name, `${e} has a name`);
});

test("buildings: inside the map, never overlapping; one with a door is a ring of wall round a floor two tiles less each way", () => {
  const t = buildTown(), tile = (x: number, y: number) => t.grid[y * t.w + x];
  BUILDINGS.forEach((b, i) => {
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= t.w && b.y + b.h <= t.h, b.id);
    for (const c of BUILDINGS.slice(i + 1)) assert.ok(b.x + b.w <= c.x || c.x + c.w <= b.x || b.y + b.h <= c.y || c.y + c.h <= b.y, `${b.id} overlaps ${c.id}`);
    const h = t.houses!.find((q) => q.building === b.id);
    assert.equal(!!h, !!b.door, `${b.id}: a house if it has a door`);
    let floor = 0, parted = 0;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
      if (!h) { assert.ok(isSolidT(tile(x, y)), `${b.id} is solid`); continue; }
      // (a room may be parted by a wall of its own, on what would be its floor)
      if (isInner(h, x, y)) { floor++; assert.ok(tile(x, y) === T.FLOOR || tile(x, y) === T.WALL, `${b.id}: floor at ${x},${y}`); if (tile(x, y) === T.WALL) parted++; }
      else assert.ok(isRing(h, x, y) && (isSolidT(tile(x, y)) || isDoorT(tile(x, y))), `${b.id}: wall at ${x},${y}`);
    }
    if (h) { assert.deepEqual([h.x, h.y, h.w, h.h], [b.x, b.y, b.w, b.h], b.id); assert.equal(floor, (b.w - 2) * (b.h - 2), `${b.id}: as big inside as out, less its walls`); assert.ok(parted <= floor / 6, `${b.id}: ${parted} tiles of its floor are wall`); }
  });
  for (const e of ESTABLISHMENTS) { assert.equal(building(e).interior, interiorId(e)); assert.ok(shopHouse(t, e), `${e} can be entered`); assert.ok(!AREAS[interiorId(e)], `${e} is no map of its own`); }
  // a lamp in the street lights the front, and what is behind it stays dark
  const b = building("armory"), area = new Area(t), d = doorOut(shopHouse(t, "armory")!), tx = Math.floor(d.x / TS);
  const L = makeLight(d.x, d.y + 20, 110, [1, 1, 1], 1, 0);
  computeVis(L, area);
  const vis = (x: number, y: number) => L.vis[(y - L.oy) * L.n + (x - L.ox)];
  assert.ok(vis(tx, b.y + b.h - 1) > 0, "the front is lit");
  assert.equal(vis(tx, b.y + b.h - 3), 0, "the room is not");
});

// ------------------------------------------------------------------ ways
test("the ways off the surface let out onto free ground, and no house's door is one of them", () => {
  const a = areaOf("surface"), r = reachOf(a);
  for (const p of portalsOf(a)) {
    const q = portalById(areaOf(p.to.area), p.to.portal);
    assert.deepEqual(q?.to, { area: "surface", portal: p.id }, `${p.id} is paired`);
    const at = portalArrival(p);
    assert.ok(boxFree(a, at.x, at.y), `${p.id}: arrival is free`);
    assert.ok(standNear(a, r, at.x, at.y, 0), `${p.id}: arrival can be walked from`);
    assert.ok(!/door/.test(p.id), p.id);
  }
});

test("walking: from the hunters' camp down the old road into Westwake with nothing crossed, in and out of all six doors", () => {
  const w = newWorld(), pl = player(w);
  const over = getArea(w, "surface"), town = zoneById(over, "westwake")!;
  // the path, walked backwards from the camp to the Throne Road, then straight on in at the East Gate
  const way = [...over.base.trails![0].pts].reverse().filter((_, i) => i % 3 === 0);
  way.push({ ...way[way.length - 1], x: over.base.trails![0].pts[0].x, y: over.base.trails![0].pts[0].y + 2 }, { x: town.anchor.x, y: town.anchor.y, r: 0 });
  enterArea(w, pl, "surface", way[0].x, way[0].y);
  for (let i = 0; i < 5; i++) frame(w);
  events(w);
  const seen: string[] = [];
  for (let i = 0, k = 0; i < 14000 && !(pl.x < town.anchor.x + 30); i++) {
    while (k + 1 < way.length && Math.hypot(way[k].x - pl.x, way[k].y - pl.y) < 8) k++;
    const dx = way[k].x - pl.x, dy = way[k].y - pl.y, step = (d: number) => (Math.abs(d) > 2 ? Math.sign(d) : 0);
    frame(w, { ix: step(dx), iy: step(dy), use: false });
    for (const e of events(w)) { if (e.t === "portal" || e.t === "areaEntered") seen.push(e.t); else if (e.t === "zoneEntered") seen.push(`${e.zone}${e.walked ? "" : "!"}`); }
  }
  // (the last stretch is due west, in through the gate)
  for (let i = 0; i < 900 && !(pl.x < town.anchor.x + 30); i++) frame(w, { ix: -1, iy: 0, use: false });
  assert.ok(pl.x < town.anchor.x + 30, `west along the whole road and in through the East Gate (stopped at ${pl.x.toFixed(0)}, ${pl.y.toFixed(0)})`);
  assert.equal(pl.area, "surface", "one area all the way");
  assert.equal(pl.facing, "left");
  assert.deepEqual(seen, ["oldroad", "throneroad", "westwake"], "no portal and no area change: only each place's name as its edge is walked across");
  assert.ok(w.monologue.said.includes("town.arrive"), "the golem notes that the village became a town");
  for (const e of ESTABLISHMENTS) {
    const h = houseById(over, interiorId(e))!, door = doorOut(h);
    pl.x = door.x; pl.y = door.y; pl.vx = pl.vy = 0; w.events = [];
    let jump = 0, was = { x: pl.x, y: pl.y };
    const smooth = () => { jump = Math.max(jump, Math.hypot(pl.x - was.x, pl.y - was.y)); was = { x: pl.x, y: pl.y }; };
    assert.ok(push(w, 0, -1, () => { smooth(); return roomOf(w, pl) === interiorId(e); }, 240), `${e}: pushing on the door goes in`);
    assert.ok(w.events.some((ev) => ev.t === "roomEntered" && ev.room === interiorId(e)) && w.events.some((ev) => ev.t === "door" && ev.open), `${e}: the door opened, and it is told where it is`);
    assert.ok(push(w, 0, 1, () => { smooth(); return pl.y > door.y - 1; }, 600), `${e}: walking back down goes out`);
    assert.equal(roomOf(w, pl), "surface", e);
    assert.ok(jump < 4 && pl.area === "surface", `${e}: on its own feet all the way (${jump.toFixed(1)} px)`);
    assert.ok(!w.events.some((ev) => ev.t === "portal"), e);
    push(w, 0, 1, () => false, 60);
    assert.equal(over.openDoors.size, 0, `${e}: and the door falls to behind it`);
  }
  assert.equal(w.monologue.said.filter((s) => s === "town.arrive").length, 1);
});

test("a save made inside a shop loads back inside it, and the door still works", () => {
  const w = newWorld(), pl = player(w), at = doorIn(houseById(getArea(w, "surface"), "town_tavern")!);
  enterArea(w, pl, "surface", at.x, at.y);
  const w2 = deserialize(JSON.parse(JSON.stringify(serialize(w)))), p2 = player(w2);
  assert.equal(roomOf(w2, p2), "town_tavern");
  assert.ok(push(w2, 0, 1, () => roomOf(w2, p2) === "surface", 600));
  assert.ok(debugPlaces(w2).some((d) => d.group === "WESTWAKE"), "the debug teleport lists the town");
});

// ------------------------------------------------------------------ laid out for later
test("every standing place is free and can be walked to; every sign and landmark can be read", () => {
  const t = areaOf(TOWN_ID), r = reachOf(t), spots = t.base.spots!.filter((s) => !s.zone);
  assert.ok(spots.length > 0, "standing places in the street");
  for (const [id, list] of [["town", spots], ...housesOf(t).map((h) => [h.id, spotsIn(t, h.id)] as const)] as const) {
    assert.equal(new Set(list.map((s) => s.id)).size, list.length, `${id}: spot ids unique`);
    for (const s of list) {
      assert.ok(boxFree(t, s.x, s.y), `${id}: spot ${s.id} is free`);
      assert.ok(standNear(t, r, s.x, s.y, 8), `${id}: spot ${s.id} can be walked to`);
    }
  }
  for (const p of t.props) if (propDef(p.kind).examine) assert.ok(standNear(t, r, p.x, p.y + 2, propReach(p.kind) + 4), `${p.id} can be walked up to`);
  for (const e of ESTABLISHMENTS) {
    const kinds = spotsIn(t, interiorId(e)).map((s) => s.kind);
    assert.ok(kinds.includes("keeper") && kinds.includes("customer") && kinds.includes("door"), `${e}: a keeper, a customer and the door`);
  }
  for (const b of BUILDINGS) if (b.door) assert.ok(spots.some((s) => s.id === `door.${b.id}`), `${b.id} has a doorstep`);
  assert.ok(spots.filter((s) => s.kind === "stall").length >= 6, "a pitch behind every market stall");
  assert.ok(spotsIn(t, "town_tavern").filter((s) => s.kind === "seat").length >= 10, "the tavern seats a crowd");
});

// ------------------------------------------------------------------ light
test("light is the town's map of itself: runes for the bright side, fire for everyone else", () => {
  const RUNE = ["rune_lamp", "rune_sconce", "runestand", "winglow_rune", "marketcross"], FIRE = ["torch", "torch_post", "lantern", "candlestand", "brazier", "smithforge"];
  for (const k of RUNE) assert.equal(propDef(k).light!.flick, 0, `${k}: rune light is perfectly steady`);
  for (const k of ["lantern", "candlestand", "fireplace", "smithforge", "winglow", "torch"]) assert.ok(propDef(k).light!.flick > 0, `${k}: fire flickers`);
  const t = buildTown(), near = (kind: string, x: number, y: number) => t.props.some((p) => p.kind === kind && Math.abs(p.x - x) < 34 && Math.abs(p.y - y) < 40);
  for (const e of ESTABLISHMENTS) {
    const kinds = propsIn(t, shopHouse(t, e)).map((p) => p.kind);
    const runes = kinds.filter((k) => RUNE.includes(k)).length, fires = kinds.filter((k) => FIRE.includes(k)).length;
    if (HIGH_END[e]) { assert.ok(runes >= 3, `${e} is lit by runes`); assert.equal(fires, 0, `${e} burns no torches`); }
    else { assert.equal(runes, 0, `${e} has no light runes`); assert.ok(fires >= 3, `${e} is lit by fire`); }
  }
  for (const e of ESTABLISHMENTS) { const d = doorOut(shopHouse(t, e)!); assert.ok(near(HIGH_END[e] ? "rune_sconce" : "lantern", d.x, d.y), `${e}: the right lamp by the door`); }
  for (const p of t.props) {
    if (p.kind === "rune_lamp") {
      assert.ok(p.y <= 48 * TS, `${p.id}: no light rune south of the square`);
      const tx = Math.floor(p.x / TS), ty = Math.floor((p.y - 1) / TS);
      let paved = false;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const s = t.style[(ty + dy) * t.w + tx + dx]; if (t.grid[(ty + dy) * t.w + tx + dx] === T.FLOOR && (s === FS.SETT || s === FS.WEAVE)) paved = true; }
      assert.ok(paved, `${p.id} stands by dressed paving`);
    }
    if (p.kind === "torch_post") assert.ok(!(p.y > 37 * TS && p.y < 45 * TS && p.x > 43 * TS), `${p.id}: no torches on the square or the High Street`);
  }
  assert.ok(t.props.filter((p) => p.kind === "rune_lamp").length >= 20 && t.props.filter((p) => p.kind === "torch_post" && p.lit).length >= 10);
});

// ------------------------------------------------------------------ scope
test("lived in, and every shop kept, but nothing for sale yet: the census's townsfolk and the six shopkeepers are the only people (the labour golems aside), and nothing can be bought, stored, crafted, taken or cut down", () => {
  for (const id of [TOWN_ID]) {
    const d = SITE_BUILDERS[id]();
    assert.equal((d.npcs ?? []).length, 0, `${id}: the builder places nobody (no shopkeeper, golem or special NPC); townsfolk come from the census`);
    assert.equal(d.loose.length, 0, `${id}: nothing to pick up`);
    assert.equal(d.ritual, undefined);
    for (const p of d.props) {
      const def = propDef(p.kind);
      // (what stands in the rooms is theirs to use: benches, barrels and beds. In the streets nothing has a use yet.)
      if (!houseOn(d, Math.floor(p.x / TS), Math.floor((p.y - 1) / TS))) assert.ok(!def.station && !def.storage && !def.rune, `${id}: ${p.id} has no function`);
      assert.ok(!HARVEST[p.kind] || p.kind === "towntree", `${id}: ${p.id} is not harvestable (bar the town's trees, which are timber)`);
      assert.ok(!p.item && !p.container, `${id}: ${p.id} holds nothing`);
    }
  }
  // who does live here: exactly the census's Westwake rows, all townsfolk (sim/folk.ts), none of them a
  // shopkeeper or anyone with a dialogue script or a pack (talking to one is a line in a bubble, not a shop)
  const w = createWorld(7);
  getArea(w, "surface");
  const here = w.actors.filter((a) => inTown(a));
  const rows = CENSUS.filter((r) => r.zone === "westwake");
  assert.ok(rows.length >= 10, "people live in Westwake");
  // (v19) and one keeper behind each of the six counters (sim/shops.ts), each in their own shop's room: placeholders
  // with a line to say, not yet a shop (no pack, no dialogue script, nothing made)
  const keepers = SHOP_IDS.map((e) => keeperId(e));
  assert.deepEqual(here.map((a) => a.id).sort(), [...rows.map((r) => r.id), ...keepers, ...HAULERS.map((r) => r.id)].sort(), "everyone in Westwake is a census row, the keeper of one of its six shops or a labour golem, and all of them are there");
  for (const a of here) {
    if (isKeeper(a)) assert.equal(roomOf(w, a), shopRoom(a.keeper!.shop as ShopId), `${a.id} keeps to their own shop`);
    else assert.ok(isFolk(a) || isHauler(a), `${a.id} is a townsperson or a labour golem`);
    assert.equal(a.npc, undefined, `${a.id}: no dialogue script`);
    assert.ok(!capable(a, "worker") && !capable(a, "craft") && !actorDef(a).power, `${a.id}: takes no orders or cores, makes nothing`);
    assert.equal(actorDef(a).inventory.slots, 0, `${a.id}: carries nothing to sell or store`);
  }
});

// ------------------------------------------------------------------ text and art
test("every line of the town's text fits the bitmap font", () => {
  for (const [kind, text] of SIGNS) { lint(text, kind); assert.equal(propDef(kind).examine, text); }
  const d = buildTown();
  lint(zoneById(buildOverworld(), "westwake")!.name, TOWN_ID);
  for (const e of ESTABLISHMENTS) lint(AREA_NAMES[interiorId(e)], e);
  for (const h of d.houses!) if (h.name) lint(h.name, h.id);
  for (const p of d.props) { const t = propDef(p.kind).examine; if (t) lint(t, p.kind); }
  for (const p of buildSurface().props) { const t = propDef(p.kind).examine; if (t) lint(t, p.kind); }
  lint(THOUGHTS["town.arrive"].text, "town.arrive");
});

test("town art: every sprite draws and fits the renderer's culling margin; the town and its rooms bake", () => {
  for (const k of Object.keys(TOWN_PROP_ART)) for (let v = 0; v < 4; v++) for (const alt of [false, true]) {
    const s = propSprite(k, v, alt);
    assert.ok(s, `${k} v${v}`);
    assert.ok(s!.w <= 96 && s!.h <= 60, `${k}: ${s!.w}x${s!.h} stays inside the cull margin`);
  }
  const d = buildTown(), c = makeCanvas(d.w * TS, d.h * TS);
  for (const p of d.props) assert.ok(propSprite(p.kind, p.v, false), `${p.kind} has art`);
  bakeRegion(c.ctx, d, 0, 0, d.w - 1, d.h - 1);
});
