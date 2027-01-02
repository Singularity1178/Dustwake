// The overworld (v21): the surface as one continuous area put together from sites, zones as the way the game refers
// to places in it, navigation that holds up over long distances, and simulation by distance: a settlement nobody is
// near sleeps, and a worker far away walks and works abstractly. Docs: docs/world/overworld.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WILD_SITES, wildSite } from "../src/game/content/wildSites";
import { T, TS, FS, isSolidT } from "../src/game/content/tiles";
import { COUNTRY_H, COUNTRY_ORIGIN, COUNTRY_PAD, COUNTRY_W, OVERWORLD_H, OVERWORLD_ID, OVERWORLD_W, SITE_AT, STRIP_AT, STRIP_H, STRIP_ORIGIN, STRIP_W, ZONE } from "../src/game/content/places";
import { WEST_ROAD } from "../src/game/content/geography";
import { HOME_LAND, PLOTS } from "../src/game/content/kingdom";
import { halts } from "../src/game/wayside";
import { kingdomLand } from "../src/game/kingdom";
import { VILLAGES, villageRoad } from "../src/game/content/villages";
import { HOMES, isHome } from "../src/game/content/homes";
import { actorSpeed } from "../src/game/sim/actorStats";
import { rleEncode } from "../src/game/world/rle";
import { CAMP } from "../src/game/surface";
import { HARVEST } from "../src/game/content/harvest";
import { buildOverworld, buildStrip, INSET_SITES, overworldDef, STRIP, STRIP_SITES } from "../src/game/overworld";
import { finishLand } from "../src/game/wildland";
import { propDef } from "../src/game/content/props";
import { doorIn, doorOut, houseOn } from "../src/game/world/houses";
import { roomOf } from "../src/game/world/rooms";
import { composeArea } from "../src/game/world/compose";
import { WOOD_GAP, openWoodGap } from "../src/game/woodGap";
import { buildSurface } from "../src/game/surface";
import { buildOldRoad } from "../src/game/oldRoad";
import { buildThroneRoad } from "../src/game/throneRoad";
import { Area, SECTOR } from "../src/game/world/area";
import { AREAS } from "../src/game/world/areas";
import { actorById, createWorld, enterArea, getArea, player, setActorFlag, type Actor, type World } from "../src/game/world/world";
import { inZone, spotIn, spotsIn, tendedAt, zoneAt, zoneById, zonesOf } from "../src/game/world/zones";
import { SAVE_VERSION, asV35Layout, asV36Layout, deserialize, migrate, serialize } from "../src/game/world/save";
import { boxFree, nearestFree, propBlocks } from "../src/game/sim/collision";
import { reachable as flood, nearReached, type Box } from "../src/game/sim/reach";
import { findPath, navGrid, navStats, planPath, reachable, LEG } from "../src/game/sim/navigation";
import { enableLod, lodTier } from "../src/game/sim/lod";
import { move, stepPlayer, stepWorld } from "../src/game/sim/step";
import { interactables } from "../src/game/sim/interact";
import { assignJob, gatherOrder, walkOrder } from "../src/game/sim/jobs";
import { gatherSources, jobView, walkOptions } from "../src/game/sim/orders";
import { countItem } from "../src/game/sim/inventory";
import { isFolk, planAt, STALE } from "../src/game/sim/folk";
import { isKeeper } from "../src/game/sim/shops";
import { migrateStill, preOverworld, withoutVillages } from "./support/preOverworld";
import { discover, zoneDiscovered } from "../src/game/world/discovery";

/** At one of the halts by the roads (wayside.ts): what grows there is cleared. */
const byHalt = (x: number, y: number) => halts().some((h) => h.pitches.some((p) => Math.abs(x - p.x) < 190 && Math.abs(y - p.y) < 150));
const isPlot = (zone: string) => PLOTS.some((p) => p.id === zone);
const DT = 0.05, WORKER = "npc.worker.artificery";
const over = (w: World) => getArea(w, OVERWORLD_ID);
/** The halls' worker golem, cored and quick, set down on the overworld. */
function workerAt(w: World, x: number, y: number): Actor {
  const wk = actorById(w, WORKER)!;
  wk.powerCore = "ruby_core"; wk.gear.rune0 = "rune_swift";
  enterArea(w, wk, OVERWORLD_ID, x, y);
  return wk;
}
const run = (w: World, seconds: number, until: () => boolean = () => false) => { for (let t = 0; t < seconds && !until(); t += DT) { stepWorld(w, DT); w.events.length = 0; } };
const roadY = (STRIP_ORIGIN.y + WEST_ROAD.surface.y0 + 1) * TS + 12;

// ------------------------------------------------------------------ the compositor
test("the strip is one area made of sites: each set down whole at its place, a zone each, nothing overlapping", () => {
  // the compositor on its own, in the strip's own coordinates: the finished strip also opens the band between the old road and the ruins (below)
  const o = composeArea(STRIP), wild = buildSurface(), road = buildOldRoad(), cross = buildThroneRoad();
  assert.deepEqual([o.id, o.w, o.h], [OVERWORLD_ID, STRIP_W, STRIP_H]);
  assert.equal(AREAS.town, undefined, "Westwake is not an area");
  assert.deepEqual(zonesOf(o).map((z) => [z.id, z.kind, z.x, z.y, z.w, z.h]), [
    ["throneroad", "road", 120, 0, cross.w, cross.h], ["oldroad", "road", 120 + cross.w, 0, road.w, road.h], ["ruins", "wild", 120 + cross.w + road.w, 0, wild.w, wild.h],
  ]);
  assert.deepEqual(STRIP_SITES.map((s) => s.zone), [ZONE.throneroad, ZONE.oldroad, ZONE.ruins]);
  assert.equal(o.w, 120 + cross.w + road.w + wild.w, "the strip is its sites, side by side, and the meadow the town is set down on");
  // every tile, prop, light, decal and spot of a site is there, moved by the site's origin and by nothing else
  for (const [d, site] of [[wild, "ruins"], [road, "oldroad"], [cross, "throneroad"]] as const) {
    const at = STRIP_AT[site], z = zoneById(o, site)!, pre = z.ids ?? "";
    let tiles = 0;
    for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) if (o.grid[(y + at.y) * o.w + x + at.x] !== d.grid[y * d.w + x]) tiles++;
    assert.ok(tiles <= 3, `${site}: its ground as its builder laid it (but for the seam where the road runs on: ${tiles})`);
    const byId = new Map(o.props.map((p) => [p.id, p]));
    const moved = d.props.filter((p) => { const q = byId.get(pre + p.id); return q && q.x === p.x + at.x * TS && q.y === p.y + at.y * TS && q.kind === p.kind; }).length;
    assert.ok(d.props.length - moved <= 2, `${site}: ${moved} of ${d.props.length} props`);
    assert.equal(spotsIn(o, site).length, (d.spots ?? []).length, `${site}: its standing places, tagged with its zone`);
    assert.deepEqual([z.ox, z.oy], [at.x * TS, at.y * TS]);
  }
  assert.equal(new Set(o.props.map((p) => p.id)).size, o.props.length, "prop ids are unique across sites");
  assert.equal(o.props.length, wild.props.length + road.props.length + cross.props.length);
  assert.equal(o.decals.length, wild.decals.length + road.decals.length + cross.decals.length);
  // the ruins keep the ids every save and rune names
  assert.ok(o.props.some((p) => p.id === "rune.surface") && o.lights.some((l) => l.id === "runeglow"));
  // the same builders give the same overworld
  const again = composeArea(STRIP);
  assert.deepEqual(again.props, o.props); assert.deepEqual(Array.from(again.grid), Array.from(o.grid)); assert.deepEqual(again.zones, o.zones);
});

test("the town, the villages and the west road are set down whole on the finished land, over what was there, and change nothing outside their own ground", () => {
  const land = finishLand(composeArea(overworldDef())), o = buildOverworld(), W = o.w;
  assert.deepEqual(INSET_SITES.map((s) => s.zone), [ZONE.westwake, ...VILLAGES.map((v) => v.id), ZONE.westroad]);
  const inside = (x: number, y: number) => INSET_SITES.some((s) => { const d = s.build(); return x >= s.at.x * TS && y > s.at.y * TS && x < (s.at.x + d.w) * TS && y <= (s.at.y + d.h) * TS; });
  const byId = new Map(o.props.map((p) => [p.id, p]));
  for (const s of INSET_SITES) {
    const d = s.build(), z = zoneById(o, s.zone)!, px = s.at.x * TS, py = s.at.y * TS;
    assert.deepEqual([z.x, z.y, z.w, z.h, z.ox, z.oy], [s.at.x, s.at.y, d.w, d.h, px, py], s.zone);
    for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) if (o.grid[(y + s.at.y) * W + x + s.at.x] !== d.grid[y * d.w + x]) assert.fail(`${s.zone}: its ground at ${x},${y}`);
    for (const p of d.props) { const q = byId.get(s.ids + p.id); assert.ok(q && q.kind === p.kind && q.x === p.x + px && q.y === p.y + py, `${s.zone}: ${p.id}`); }
    assert.equal(o.houses!.filter((h) => h.zone === s.zone).length, d.houses?.length ?? 0, `${s.zone}: its houses`);
    assert.equal(new Set(d.props.map((p) => p.id)).size, d.props.length);
  }
  assert.ok(byId.has([...byId.keys()].find((id) => id.startsWith("westwake/marketcross@"))!), "what is Westwake's carries its zone");
  assert.equal(new Set(o.props.map((p) => p.id)).size, o.props.length, "prop ids are unique across sites");
  // the land outside them is the land as it was laid (the camps are pitched on it after: content/wildSites.ts)
  const camp = (x: number, y: number) => WILD_SITES.some((s) => { const z = zoneById(o, s.id)!; return x >= z.x && y >= z.y && x < z.x + z.w && y < z.y + z.h; });
  let same = 0;
  for (let y = HOME_LAND.y0; y < HOME_LAND.y1; y++) for (let x = HOME_LAND.x0; x < HOME_LAND.x1; x++) {
    if (inside(x * TS + 8, y * TS + 8) || camp(x, y)) continue;
    if (o.grid[y * W + x] !== land.grid[y * W + x]) assert.fail(`changed at ${x},${y}`);
    same++;
  }
  assert.ok(same > 50000);
  let grubbed = 0;
  for (const p of land.props) if (!inside(p.x, p.y) && !camp(Math.floor(p.x / TS), Math.floor((p.y - 1) / TS))) {
    const q = byId.get(p.id), b = propDef(p.kind).box, w = b ? b[0] / 2 : 0, h = b ? b[1] : 0;
    if (inside(p.x - w, p.y) || inside(p.x + w, p.y) || inside(p.x, p.y - h)) continue; // (its foot was in the way)
    if (!q && /^(north|south|west|east)land\/|^wolds\//.test(p.id) && byHalt(p.x, p.y)) { grubbed++; continue; } // (growth, where people stop for the night)
    assert.ok(q && q.x === p.x && q.y === p.y, `${p.id} stands where it stood`);
  }
  assert.ok(grubbed < 260, `${grubbed} bushes and tufts cleared for the halts`);
});

test("the old road and the ruins are one country: no band of thicket between them, and nothing else is changed", () => {
  const base = composeArea(STRIP), o = openWoodGap(composeArea(STRIP)), a = new Area(o);
  // only thicket in the band's columns became ground; every other tile is as the sites laid it
  let opened = 0;
  for (let i = 0; i < o.grid.length; i++) {
    const x = i % o.w;
    if (o.grid[i] === base.grid[i]) { assert.equal(o.style[i], base.style[i]); continue; }
    assert.ok(x >= WOOD_GAP.x0 && x < WOOD_GAP.x1 && isSolidT(base.grid[i]) && !isSolidT(o.grid[i]), `tile ${x},${(i / o.w) | 0}`);
    opened++;
  }
  assert.ok(opened > 300, `${opened} tiles opened`);
  // what stood before still stands, in the same order; what is new is added after it, all in the band
  assert.deepEqual(o.props.slice(0, base.props.length), base.props);
  assert.deepEqual(o.decals.slice(0, base.decals.length), base.decals);
  const added = o.props.slice(base.props.length);
  assert.ok(added.some((p) => p.kind === "tree"), "it has trees of its own");
  assert.ok(added.every((p) => p.x >= (WOOD_GAP.x0 - 1) * TS && p.x < (WOOD_GAP.x1 + 1) * TS));
  assert.equal(new Set(o.props.map((p) => p.id)).size, o.props.length);
  // one can cross well north and well south of the road, without using it
  const boxes: Box[] = a.props.filter(propBlocks).map((p) => p.box as Box);
  const { y0, y1 } = WEST_ROAD.surface;
  for (const [from, to] of [[0, y0 - 2], [y1 + 3, o.h]]) {
    const half = { w: o.w, h: o.h, grid: o.grid.map((t, i) => { const y = (i / o.w) | 0; return y >= from && y < to ? t : T.THICKET; }) };
    let y = (from + to) >> 1;
    while (!nearReached(a, flood(half, boxes, { x: (WOOD_GAP.x0 - 2) * TS + 8, y: y * TS + 12 }), (WOOD_GAP.x0 - 2) * TS + 8, y * TS + 12, 0)) y++;
    const r = flood(half, boxes, { x: (WOOD_GAP.x0 - 2) * TS + 8, y: y * TS + 12 });
    assert.ok(nearReached(a, r, (WOOD_GAP.x1 + 2) * TS + 8, y * TS + 12, 4), `crossing in rows ${from}..${to}`);
  }
  // no pocket in the opened ground: everywhere a body fits there can be walked to
  const r = flood(a, boxes, o.start);
  for (let y = 0; y < o.h; y++) for (let x = WOOD_GAP.x0; x < WOOD_GAP.x1; x++)
    if (boxFree(a, x * TS + 8, y * TS + 12)) assert.ok(r[y * o.w + x], `${x},${y}`);
});

test("nothing is crossed between the ruins and Westwake: no portal, one road, every house and place on foot from the rune", () => {
  const o = buildOverworld(), a = new Area(o);
  assert.deepEqual(o.portals!.map((p) => p.id), ["stair_down"], "the one portal left leads down to the halls");
  assert.ok(o.houses!.length >= Object.keys(HOMES).length + 9, "every house stands on it, rooms and all (world/houses.ts)");
  for (const id of Object.keys(AREAS)) for (const p of AREAS[id]().portals ?? []) if (p.to.area === OVERWORLD_ID) assert.ok(o.portals!.some((q) => q.id === p.to.portal), `${id}.${p.id} comes out at ${p.to.portal}`);
  // the old road: open ground all along the hunters' path
  for (const p of o.trails![0].pts) assert.ok(!isSolidT(o.grid[Math.floor(p.y / TS) * o.w + Math.floor(p.x / TS)]), `path at ${p.x},${p.y}`);
  // on foot from the rune: every zone's arrival place, every door, every standing place of the town and the camp
  const boxes: Box[] = a.props.filter(propBlocks).map((p) => p.box as Box);
  // (the Empire's own places, past the home land: tests/kingdom.test.ts)
  const r = flood(a, boxes, o.start, HOME_LAND);
  for (const z of zonesOf(o)) if (!isPlot(z.id)) assert.ok(nearReached(a, r, z.anchor.x, z.anchor.y), `${z.id}: where one arrives`);
  for (const p of o.portals!) assert.ok(nearReached(a, r, p.x + p.w / 2, p.y + p.h / 2, 2), `${p.id}`);
  for (const h of o.houses!) assert.ok(nearReached(a, r, doorIn(h).x, doorIn(h).y, 2), `${h.id}: in at its door`);
  for (const s of o.spots!) assert.ok(nearReached(a, r, s.x, s.y, 2), `${s.zone}: ${s.id}`);
});

test("zones: which place a point is in, a zone's own places, where lamps are kept, all without walking a list", () => {
  const o = buildOverworld();
  const town = zoneById(o, "westwake")!, ruins = zoneById(o, "ruins")!, road = zoneById(o, "oldroad")!;
  assert.equal(zoneAt(o, town.anchor.x, town.anchor.y), town); assert.equal(zoneAt(o, o.start.x, o.start.y), ruins);
  assert.equal(zoneAt(o, road.anchor.x, road.anchor.y), road);
  assert.equal(zoneAt(o, (town.x + 40) * TS, (town.y - 2) * TS)?.id, "northland", "the meadow north of the town is the country's");
  assert.equal(zoneAt(o, -5, 20), null); assert.equal(zoneAt(o, o.w * TS + 5, 20), null);
  // every tile of the home land agrees with the zones' rects (the index is exact, also where a cell straddles a border),
  // and so does every tile about the edge of a plot of the Empire, and a sample of the rest of the map
  const agree = (x: number, y: number) => {
    const want = zonesOf(o).find((z) => x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) ?? null, got = zoneAt(o, x * TS + 8, y * TS + 8);
    if (got !== want) assert.fail(`${x},${y}: ${got?.id} for ${want?.id}`);
  };
  for (let y = HOME_LAND.y0 - 6; y < HOME_LAND.y1 + 6; y++) for (let x = HOME_LAND.x0 - 6; x < HOME_LAND.x1 + 6; x++) agree(x, y);
  for (const z of zonesOf(o).filter((q) => isPlot(q.id))) for (let y = z.y - 6; y < z.y + z.h + 6; y++) for (let x = z.x - 6; x < z.x + z.w + 6; x++)
    if (Math.min(x - z.x, y - z.y, z.x + z.w - 1 - x, z.y + z.h - 1 - y) < 6) agree(x, y);
  for (let y = 0; y < o.h; y += 13) for (let x = 0; x < o.w; x += 13) agree(x, y);
  // spot ids are a zone's own
  const door = spotIn(o, "door.tavern", "westwake")!, bed = spotIn(o, "bed.1", "ruins")!;
  assert.ok(door && inZone(town, door.x, door.y) && bed && inZone(ruins, bed.x, bed.y));
  assert.equal(spotIn(o, "door.tavern", "ruins"), undefined); assert.equal(spotIn(o, "door.tavern"), door, "unqualified: the first of that id");
  assert.ok(spotsIn(o, "westwake").every((s) => s.zone === "westwake" && inZone(town, s.x, s.y)));
  assert.equal(spotsIn(o, "oldroad").length, 0);
  assert.ok(tendedAt(o, door.x, door.y) && !tendedAt(o, o.start.x, o.start.y) && !tendedAt(o, road.anchor.x, road.anchor.y));
  for (const zone of zonesOf(o)) assert.equal(zone.wake, zone.kind === "settlement" || zone.id === "ruins" || wildSite(zone.id) ? "whole" : "bubble");
  assert.deepEqual(zonesOf(o).map((z) => z.name), ["WESTWAKE", "BRACKEN", "DALE", "MARSH END", "THE WEST ROAD", "THE THRONE ROAD", "THE OLD ROAD", "THE RUINS", ...WILD_SITES.map((s) => s.name), "THE NORTH COUNTRY", "THE SOUTH COUNTRY", "THE WOLD DOWNS", "THE EAST WOOD", "THE HIGH WOLDS", "WESTWAKE BROOK", ...PLOTS.map((p) => p.name)]);
});

// ------------------------------------------------------------------ the old road
test("the old road is the hunters' path: from the Throne Road to their camp, walkable all the way, nothing standing in it", () => {
  const o = buildOverworld(), a = new Area(o), path = o.trails![0].pts, from = path[0], to = path[path.length - 1];
  // it leaves the paving of the main road and ends at the fire
  const cross = zoneById(o, "throneroad")!, ruins = zoneById(o, "ruins")!;
  assert.ok(inZone(cross, from.x, from.y));
  assert.equal(o.style[Math.floor(from.y / TS) * o.w + Math.floor(from.x / TS)], FS.ROAD, "it starts on the Throne Road");
  assert.ok(Math.hypot(to.x - ruins.ox - CAMP.x, to.y - ruins.oy - CAMP.y) < 3 * TS, "it ends at the camp's fire");
  // one unbroken line that never turns back west, and the golem fits at every point of it
  for (let i = 0; i < path.length; i++) {
    if (i) assert.ok(Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) < 10 && path[i].x >= path[i - 1].x, `point ${i}`);
    assert.ok(boxFree(a, path[i].x, path[i].y + 2), `blocked at ${path[i].x},${path[i].y}`);
  }
  // "go to the old road" arrives on it
  const z = zoneById(o, "oldroad")!;
  assert.ok(path.some((p) => Math.hypot(p.x - z.anchor.x, p.y - z.anchor.y) < TS));
  // only plants and loose rock were trodden out: the camp, the remains and the iron are all there
  const before = openWoodGap(composeArea(STRIP)), ids = new Set(o.props.map((p) => p.id));
  const gone = before.props.filter((p) => !ids.has(p.id));
  assert.ok(gone.every((p) => ["tree", "bush", "sapling", "stump", "log", "rock", "boulder", "fern", "tallgrass"].includes(p.kind)), gone.map((p) => p.id).join());
});

test("where the straight track ran, the land is whole again: no worn ground, no ruts, and things grow there", () => {
  const o = buildOverworld(), y0 = STRIP_ORIGIN.y + WEST_ROAD.surface.y0, y1 = STRIP_ORIGIN.y + WEST_ROAD.surface.y1, x0 = SITE_AT.oldroad.x, x1 = SITE_AT.ruins.x + 8;
  assert.ok(!o.decals.some((d) => d.kind === "ruts" && d.x >= x0 * TS && d.x < x1 * TS && d.y >= y0 * TS && d.y < (y1 + 1) * TS), "no ruts");
  // the three rows are no barer of grass than the rows above and below them
  const grassy = (from: number, to: number) => {
    let n = 0, all = 0;
    for (let y = from; y <= to; y++) for (let x = x0; x < x1; x++) { all++; const s = o.style[y * o.w + x]; if (s !== FS.EARTH && s !== FS.DIRT) n++; }
    return n / all;
  };
  assert.ok(grassy(y0, y1) > grassy(y0 - 4, y1 + 4) - 0.1, `${grassy(y0, y1)}`);
  const planted = o.props.filter((p) => p.id.includes("heal."));
  assert.ok(planted.some((p) => p.kind === "tree"));
  // and none of it seals anything in
  const a = new Area(o), r = flood(a, a.props.filter(propBlocks).map((p) => p.box as Box), o.start, HOME_LAND);
  for (let y = y0 - 2; y <= y1 + 2; y++) for (let x = x0; x < x1; x++)
    if (boxFree(a, x * TS + 8, y * TS + 12)) assert.ok(r[y * o.w + x], `${x},${y}`);
});

test("save v24: a body saved where a new tree stands is set down beside it, and what the player built there stays", () => {
  const w = createWorld(5), a = over(w);
  const tree = a.props.find((p) => p.id.includes("heal.tree"))!;
  const raw = asV35Layout(JSON.parse(JSON.stringify(serialize(w))));
  raw.version = 23;
  const pl = raw.actors.find((x: any) => x.id === raw.playerId);
  Object.assign(pl, { area: OVERWORLD_ID, x: tree.x - STRIP_ORIGIN.x * TS, y: tree.y - 1 - STRIP_ORIGIN.y * TS });
  const loaded = deserialize(raw), g = player(loaded);
  assert.ok(boxFree(getArea(loaded, OVERWORLD_ID), g.x, g.y), `set down on open ground (${g.x},${g.y})`);
  assert.ok(Math.hypot(g.x - tree.x, g.y - tree.y) <= 40, "a step aside");
  // built where the tree now grows: the tree goes, the chest stays
  a.removeProp(tree.id);
  const chest = a.addProp("storage_chest", tree.x, tree.y);
  const built = asV35Layout(JSON.parse(JSON.stringify(serialize(w))));
  built.version = 23;
  built.areas[OVERWORLD_ID].propsRemoved = []; // (a v23 save knew nothing of the tree)
  const b = getArea(deserialize(built), OVERWORLD_ID);
  assert.ok(b.prop(chest.id) && !b.prop(tree.id));
});

// ------------------------------------------------------------------ performance: collision and navigation
test("collision asks only what stands near: the bucketed answer is the brute-force answer, everywhere", () => {
  const w = createWorld(3), a = over(w);
  const brute = (x: number, y: number) => {
    const x0 = x - 5, x1 = x + 5, y0 = y - 5, y1 = y;
    for (let ty = Math.floor(y0 / TS); ty <= Math.floor((y1 - 0.01) / TS); ty++) for (let tx = Math.floor(x0 / TS); tx <= Math.floor((x1 - 0.01) / TS); tx++)
      if (tx < 0 || ty < 0 || tx >= a.w || ty >= a.h || isSolidT(a.grid[ty * a.w + tx])) return false;
    return !a.props.some((p) => propBlocks(p) && x1 > p.box![0] && x0 < p.box![2] && y1 > p.box![1] && y0 < p.box![3]);
  };
  let s = 12345, free = 0;
  const rnd = () => (s = (s * 1103515245 + 12345) >>> 0) / 4294967296;
  for (let i = 0; i < 6000; i++) {
    const x = (COUNTRY_ORIGIN.x + rnd() * COUNTRY_W) * TS, y = (COUNTRY_ORIGIN.y + rnd() * COUNTRY_H) * TS, f = boxFree(a, x, y);
    assert.equal(f, brute(x, y), `${x.toFixed(1)},${y.toFixed(1)}`);
    if (f) free++;
  }
  assert.ok(free > 1500 && free < 5500, `a real mix of free and blocked (${free})`);
  // and it follows the world: fell a tree and its ground frees; build on it and it blocks again
  const tree = a.props.find((p) => p.kind === "tree" && !p.taken && HARVEST.tree?.clearBox)!;
  if (tree) {
    assert.ok(!boxFree(a, tree.x, tree.y - 1));
    a.setPropState(tree.id, { taken: true }); assert.ok(boxFree(a, tree.x, tree.y - 1));
    const post = a.addProp("torch_post", tree.x, tree.y, { lit: true }); assert.ok(!boxFree(a, tree.x, tree.y - 1));
    a.removeProp(post.id); assert.ok(boxFree(a, tree.x, tree.y - 1));
  }
});

test("a layout change costs the sectors it touches: the navigation grid is kept and stays right", () => {
  const w = createWorld(3), a = over(w), pl = player(w);
  enterArea(w, pl, OVERWORLD_ID, a.start.x, a.start.y);
  const grid = navGrid(a, pl);
  // work the whole area out once (a path across it), then change one thing
  assert.ok(findPath(w, pl, { ...zoneById(a, "westwake")!.anchor, range: 1 }, false));
  const before = Array.from(a.sectorRev), known = navStats(a, pl).regionsKnown;
  assert.equal(a.sectorRev.length, Math.ceil(a.w / SECTOR) * Math.ceil(a.h / SECTOR));
  const tree = a.props.find((p) => p.kind === "tree" && inZone(zoneById(a, "oldroad")!, p.x, p.y))!;
  const cell = Math.floor((tree.y - 3) / TS) * a.w + Math.floor(tree.x / TS);
  assert.ok(!grid.stand(cell), "a tree stands there");
  a.removeProp(tree.id);
  const touched = before.filter((v, i) => a.sectorRev[i] !== v).length;
  assert.ok(touched >= 1 && touched <= 4, `only the sectors round the tree (${touched} of ${before.length})`);
  assert.equal(navGrid(a, pl), grid, "the same grid");
  assert.ok(grid.stand(cell), "and it knows the tree is gone");
  assert.ok(navStats(a, pl).regionsKnown <= known, "nothing else was worked out again");
  assert.ok(findPath(w, pl, { x: tree.x, y: tree.y - 2, range: 1 }, false), "and a path leads onto the freed ground");
});

test("long ways are planned coarse first: a corridor of regions, the fine search inside it, in legs", () => {
  const w = createWorld(3), a = over(w), pl = player(w), town = zoneById(a, "westwake")!, ruins = zoneById(a, "ruins")!;
  // from the cart in the east of the ruins to the old well in the west of the town: most of the overworld's width
  const from = nearestFree(a, ruins.ox + 73 * TS + 8, ruins.oy + 36 * TS + 12)!, well = spotIn(a, "idle.well", "westwake")!;
  enterArea(w, pl, OVERWORLD_ID, from.x, from.y);
  const goal = { x: well.x, y: well.y, range: 1 };
  // the whole way exists, and is long
  const whole = findPath(w, pl, goal, false)!;
  assert.ok(whole && whole.length > 180, `cart to well: ${whole?.length} cells`);
  const full = navStats(a, pl);
  assert.ok(full.regions < 80, `the corridor search looked at ${full.regions} regions`);
  assert.ok(full.tiles < a.w * a.h * 0.4, `the fine search stayed in the corridor (${full.tiles} of ${a.w * a.h} cells)`);
  // a walker asks only for the next leg: a few regions' worth, however far the goal
  const leg = planPath(w, pl, goal, false)!;
  assert.ok(leg.partial && leg.path.length < whole.length * 0.8, `a leg of ${leg.path.length} cells`);
  // (the leg's own regions and, beside each, the two sectors off to its sides where a road runs through them)
  assert.ok(navStats(a, pl).tiles <= 3 * (LEG + 1) * SECTOR * SECTOR, "bounded by the leg, not by the map");
  // legs join up: walking them in turn gets there, by about the same length as the whole way
  const at = { x: pl.x, y: pl.y };
  let cells = 0, legs = 0;
  for (; legs < 60; legs++) {
    const p = planPath(w, pl, goal, false)!;
    assert.ok(p && p.path.length, `leg ${legs}`);
    cells += p.path.length;
    const end = p.path[p.path.length - 1]; pl.x = end.x; pl.y = end.y;
    if (!p.partial) break;
  }
  assert.ok(Math.hypot(pl.x - goal.x, pl.y - goal.y) <= TS, "the last leg ends there");
  assert.ok(legs >= 1 && cells < whole.length * 1.5, `${legs + 1} legs, ${cells} cells`);
  pl.x = at.x; pl.y = at.y;
  // somewhere that cannot be reached is refused on the region graph, without a tile search: inside the town's wall, a sealed room's worth of thicket
  const t0 = navStats(a, pl).tiles;
  assert.equal(reachable(w, pl, { x: town.ox + 4 * TS + 8, y: town.oy + 10 * TS + 8, range: 1 }), false, "inside the wall's masonry");
  assert.equal(reachable(w, pl, { x: a.w * TS - 8, y: 8, range: 1 }), false, "in the thicket at the world's edge");
  assert.equal(reachable(w, pl, goal), true);
  assert.equal(navStats(a, pl).tiles, t0, "no tile search was run to find that out");
  assert.equal(findPath(w, pl, { x: a.w * TS - 8, y: 8, range: 1 }), null);
});

// ------------------------------------------------------------------ simulation by distance
test("a settlement nobody is near sleeps: its people cost nothing, and are where the hour says when someone comes", () => {
  const w = createWorld(7), a = over(w), pl = player(w), town = zoneById(a, "westwake")!;
  enableLod(w);
  enterArea(w, pl, OVERWORLD_ID, a.start.x, a.start.y);
  const folk = w.actors.filter((x) => isFolk(x) && x.person!.zone === "westwake");
  assert.equal(folk.length, 43, "thirty-seven, and six who keep the shops");
  run(w, 3);
  assert.deepEqual([...w.lod!.awake], ["ruins"], "at the rune only the ruins are awake");
  assert.ok(folk.every((x) => lodTier(w, x, pl) === "far"), "Westwake's people are far: abstract");
  assert.ok(folk.every((x) => w.time - x.life!.seen > STALE), "none of them was stepped");
  assert.ok(w.lod!.counts.far >= folk.length);
  const was = folk.map((x) => [x.x, x.y]);
  run(w, 5);
  assert.deepEqual(folk.map((x) => [x.x, x.y]), was, "nobody moved: nothing was simulated");
  // the camp, in the ruins with the golem, is lived step by step
  const camp = w.actors.filter((x) => isFolk(x) && x.person!.zone === "ruins");
  assert.ok(camp.length === 3 && camp.every((x) => lodTier(w, x, pl) !== "far" && w.time - x.life!.seen < 1));
  // walk up the road: the town wakes whole while still well out of sight, and everyone is set down by the hour
  enterArea(w, pl, OVERWORLD_ID, town.ox + town.w * TS + 600, roadY);
  run(w, DT);
  assert.ok(w.lod!.awake.has("westwake"), "awake as soon as the bubble touches it");
  assert.ok(folk.every((x) => x.area !== OVERWORLD_ID || lodTier(w, x, pl) !== "far"), "the whole town, also its far side");
  // (the keeper of a shop that is open is at its counter, where sim/shops.ts has them)
  const placed = (x: Actor) => (isKeeper(x) ? planAt(w, x).act === "keep" : x.life!.plan === planAt(w, x).key);
  assert.ok(folk.every((x) => w.time - x.life!.seen < 1e-6 && placed(x)), "set down where the hour says, on the first tick");
  run(w, 4);
  assert.ok(folk.some((x, i) => x.x !== was[i][0] || x.y !== was[i][1]), "and they go about their day");
});

test("a worker far away still does the job: it walks abstractly and works by the clock, and stands on real ground", () => {
  const order = (lod: boolean) => {
    const w = createWorld(9), a = over(w), road = zoneById(a, "oldroad")!;
    if (lod) enableLod(w);
    // the golem stays down in the halls; the worker is on the old road, a whole area away
    const wk = workerAt(w, road.anchor.x, road.anchor.y);
    // (orders name the places the golem has been, world/discovery.ts: it has never been up, so nothing up here is on
    // offer; then it has been to the ruins and along the road, and gone back down)
    assert.deepEqual(gatherSources(w, wk, "wood"), []);
    discover(w, OVERWORLD_ID, "ruins"); discover(w, OVERWORLD_ID, "oldroad");
    const src = gatherSources(w, wk, "wood");
    assert.deepEqual(src.map((s) => [s.area, s.zone, s.label]), [[OVERWORLD_ID, "oldroad", "THE OLD ROAD"], [OVERWORLD_ID, "ruins", "THE RUINS"]], "the surface is offered place by place");
    assert.ok(assignJob(w, wk, gatherOrder("wood", OVERWORLD_ID, null, 6, false, "oldroad")));
    assert.deepEqual(jobView(w, wk)!.lines, ["FROM THE OLD ROAD", "TO INVENTORY"]);
    const steps = { n: 0 };
    run(w, 600, () => { steps.n++; return wk.job?.status !== "running"; });
    return { w, a, wk, road, t: w.time };
  };
  const far = order(true), near = order(false);
  for (const [name, r] of [["abstract", far], ["stepped", near]] as const) {
    assert.equal(r.wk.job?.status, "done", `${name}: ${JSON.stringify(r.wk.job)}`);
    assert.ok(countItem(r.wk, "wood") >= 6, `${name}: carries what it was sent for`);
    assert.ok(inZone(r.road, r.wk.x, r.wk.y), `${name}: it kept to the place it was sent to`);
    assert.ok(navGrid(r.a, r.wk).free(r.wk.x, r.wk.y), `${name}: standing on free ground`);
  }
  assert.equal(lodTier(far.w, far.wk, player(far.w)), "far");
  assert.ok(far.t < near.t * 1.6 + 5, `far away it takes about as long as it would in sight (${far.t.toFixed(1)} s against ${near.t.toFixed(1)} s)`);
  // the trees it felled are felled, in the world, for whoever comes by later
  assert.ok(far.a.props.some((p) => p.kind === "tree" && p.dmg > 0 && inZone(far.road, p.x, p.y)) || far.a.props.some((p) => p.taken && inZone(far.road, p.x, p.y)));
});

test("sent across the overworld with nobody watching, a worker gets there; when the golem turns up it is simply there", () => {
  const w = createWorld(11), a = over(w), pl = player(w), town = zoneById(a, "westwake")!;
  enableLod(w);
  const wk = workerAt(w, a.start.x + 24, a.start.y + 30);
  // the golem has walked the road to Westwake before, and is back down in the halls (tests/discovery.test.ts holds what is offered before that)
  for (const z of ["ruins", "oldroad", "westwake"]) discover(w, OVERWORLD_ID, z);
  const opts = walkOptions(w, wk).filter((o) => o.area === OVERWORLD_ID).map((o) => o.label);
  for (const l of ["SURFACE START", "WESTWAKE START", "THE OLD ROAD START"]) assert.ok(opts.includes(l), `${l} in ${opts}`);
  const spot = walkOptions(w, wk).find((o) => o.label === "WESTWAKE START")!;
  assert.ok(assignJob(w, wk, walkOrder(spot.area, spot.x, spot.y)));
  assert.equal(jobView(w, wk)!.title, "GO TO WESTWAKE");
  const d0 = Math.hypot(wk.x - spot.x, wk.y - spot.y);
  w.events.length = 0;
  let portals = 0, moved = 0, last = { x: wk.x, y: wk.y };
  for (let t = 0; t < 900 && wk.job?.status === "running"; t += DT) {
    stepWorld(w, DT);
    portals += w.events.filter((e) => e.t === "portal" || e.t === "areaEntered").length; w.events.length = 0;
    moved += Math.hypot(wk.x - last.x, wk.y - last.y); last = { x: wk.x, y: wk.y };
  }
  assert.equal(wk.job?.status, "done", JSON.stringify(wk.job));
  assert.ok(Math.hypot(wk.x - spot.x, wk.y - spot.y) < 3 && wk.area === OVERWORLD_ID && inZone(town, wk.x, wk.y));
  assert.equal(portals, 0, "one area: nothing to cross");
  assert.ok(d0 > 1500 && moved > d0 && moved < d0 * 1.8, `it walked the road (${moved.toFixed(0)} px for ${d0.toFixed(0)} as the crow flies), it was not set down there`);
  // the golem comes up out of the halls beside it: it is where it stopped, on real ground, and takes its next order in sight
  enterArea(w, pl, OVERWORLD_ID, wk.x + 40, wk.y + 4);
  run(w, 0.5);
  assert.equal(lodTier(w, wk, pl), "active");
  assert.ok(navGrid(a, wk).free(wk.x, wk.y));
  const door = spotIn(a, "door.smithy", "westwake")!;
  assert.ok(assignJob(w, wk, walkOrder(OVERWORLD_ID, door.x, door.y + 6)));
  run(w, 240, () => wk.job?.status !== "running");
  assert.equal(wk.job?.status, "done", JSON.stringify(wk.job));
});

// ------------------------------------------------------------------ saves
test("save v21: a save from before the overworld loads with Westwake folded into the surface, everything where that ground now lies", () => {
  assert.equal(SAVE_VERSION, 65);
  const w = createWorld(21), a = over(w), pl = player(w), town = zoneById(a, "westwake")!, ruins = zoneById(a, "ruins")!;
  enterArea(w, pl, OVERWORLD_ID, town.anchor.x, town.anchor.y);
  // (it came up at the ruins and walked the road, as anyone standing in Westwake has: what a save from before v22 is taken to know)
  discover(w, OVERWORLD_ID, "ruins"); discover(w, OVERWORLD_ID, "oldroad");
  // things only play makes, on both old maps: a stack dropped and a torch built in the ruins, a stack dropped in the square
  // (with the id a town-made stack carries after the migration), a worker sent to gather in the ruins and store in the halls
  a.addLoose("wood", 3, ruins.ox + 600, ruins.oy + 500);
  a.addProp("torch_post", ruins.ox + 640, ruins.oy + 500, { lit: true });
  a.addLoose("stone", 2, town.ox + 47 * TS, town.oy + 34 * TS, "westwake/drop90");
  const well = a.props.find((p) => p.kind === "well")!, wellWas = well.id.slice("westwake/".length);
  assert.ok(well.id.startsWith("westwake/"));
  a.setPropState(well.id, { dmg: 1 });
  const wk = workerAt(w, ruins.ox + 700, ruins.oy + 420);
  assert.ok(assignJob(w, wk, gatherOrder("wood", OVERWORLD_ID, null, 3, false, "ruins")));
  run(w, 6);
  const now = JSON.parse(JSON.stringify(withoutVillages(w)));
  // the same world as v20 held it
  const old = preOverworld(now);
  assert.equal(old.version, 20);
  assert.ok(["dungeon", "surface", "town"].every((k) => k in old.areas), `the town an area again (${Object.keys(old.areas)})`);
  const oldPl = old.actors.find((x: Actor) => x.id === pl.id), oldWk = old.actors.find((x: Actor) => x.id === WORKER);
  assert.deepEqual([oldPl.area, oldPl.x, oldPl.y], ["town", pl.x - (STRIP_ORIGIN.x + 24) * TS, pl.y - (STRIP_ORIGIN.y + 3) * TS], "the golem was in the town area, in the town's own coordinates");
  assert.deepEqual([oldWk.area, oldWk.x, oldWk.job.args.fromArea, oldWk.job.args.fromZone], ["surface", wk.x - ruins.ox, "surface", undefined]);
  assert.ok(old.flags.includes("census.town") && old.flags.includes("census.surface") && !old.flags.includes("census.westwake"));
  assert.ok(old.actors.filter((x: Actor) => x.area === "town" && x.kind === "folk").length > 5);
  assert.deepEqual(old.areas.town.looseAdded.map((l: { id: string }) => l.id), ["drop90"]); assert.deepEqual(old.areas.town.props[wellWas], { dmg: 1 }, "under the id the town's own map gave it");
  // migrating it gives today's save back, exactly; loading it gives today's world
  const up = migrateStill(old) as typeof now;
  assert.deepEqual(up, now);
  const back = deserialize(up);
  assert.deepEqual(withoutVillages(back), withoutVillages(w));
  for (const village of VILLAGES) assert.equal(back.actors.filter((actor) => actor.person?.zone === village.id && actor.person.archetype !== "guard_golem").length, village.houses.length + 1);
  assert.equal(back.areas.has("town"), false);
  assert.equal(over(back).prop(well.id)!.dmg, 1);
  // and it plays on: the worker finishes the order it was given before the world was rearranged
  const wk2 = actorById(back, WORKER)!;
  run(back, 300, () => wk2.job?.status !== "running");
  assert.equal(wk2.job?.status, "done", JSON.stringify(wk2.job));
  assert.ok(countItem(wk2, "wood") >= 3);
  // an older save runs the whole chain
  assert.equal((migrate({ ...old, version: 19 }) as { version: number }).version, 65);
});

// ------------------------------------------------------------------ the country round the strip (v36)
test("the overworld is the strip set into country: the strip as it was, shifted, and nothing of it lost", () => {
  const o = buildOverworld(), strip = buildStrip(), { x: ox, y: oy } = STRIP_ORIGIN;
  assert.deepEqual([o.w, o.h], [OVERWORLD_W, OVERWORLD_H]);
  assert.deepEqual([COUNTRY_W, COUNTRY_H], [STRIP_W + COUNTRY_PAD.w + COUNTRY_PAD.e, STRIP_H + COUNTRY_PAD.n + COUNTRY_PAD.s]);
  assert.deepEqual([OVERWORLD_W, OVERWORLD_H], [COUNTRY_W + 1810 + 958, COUNTRY_H + 1070 + 2122]);
  // every prop, decal, light and spot of the strip is there, moved by the origin and by nothing else
  const byId = new Map(o.props.map((p) => [p.id, p]));
  for (const p of strip.props) {
    const q = byId.get(p.id);
    assert.ok(q && q.kind === p.kind && q.x === p.x + ox * TS && q.y === p.y + oy * TS, `${p.id}`);
  }
  assert.equal(new Set(o.props.map((p) => p.id)).size, o.props.length, "prop ids are unique");
  const own = new Set<string>(STRIP_SITES.map((s) => s.zone));
  assert.equal(o.spots!.filter((spot) => spot.zone && own.has(spot.zone)).length, strip.spots!.length);
  // (but for the tufts and the leaves where people stop for the night: wayside.ts)
  const kept = strip.decals.filter((d) => !byHalt(d.x + ox * TS, d.y + oy * TS)), marks = o.decals.filter((d) => !byHalt(d.x, d.y));
  assert.ok(kept.length > strip.decals.length * 0.95, `${strip.decals.length - kept.length} of ${strip.decals.length} lie at a halt`);
  assert.deepEqual(marks.slice(0, kept.length).map((d) => [d.kind, d.x - ox * TS, d.y - oy * TS]), kept.map((d) => [d.kind, d.x, d.y]));
  assert.deepEqual(o.trails![0].pts.map((p) => [p.x - ox * TS, p.y - oy * TS, p.r]), strip.trails![0].pts.map((p) => [p.x, p.y, p.r]), "the hunters' path");
  // the strip's ground is its own, but where its closing thicket was opened (north, south and east rims only), and west
  // of the Throne Road, where the town is set down on it
  let opened = 0;
  for (let y = 0; y < STRIP_H; y++) for (let x = STRIP_AT.throneroad.x; x < STRIP_W; x++) {
    const a = strip.grid[y * STRIP_W + x], b = o.grid[(y + oy) * o.w + x + ox];
    if (a === b) continue;
    assert.ok(a === T.THICKET && b === T.FLOOR && (y <= 10 || y >= STRIP_H - 11 || x >= STRIP_W - 11), `${x},${y}`);
    opened++;
  }
  assert.ok(opened > 200, `${opened} tiles of rim opened`);
  // its zones lie where the strip's sites did, shifted; the country's four bands are zones of their own, tiling what the strip does not cover
  for (const z of zonesOf(strip)) {
    const q = zoneById(o, z.id)!;
    assert.deepEqual([q.x, q.y, q.w, q.h, q.ox, q.oy], [z.x + ox, z.y + oy, z.w, z.h, z.ox + ox * TS, z.oy + oy * TS], z.id);
    assert.deepEqual(q.anchor, { x: z.anchor.x + ox * TS, y: z.anchor.y + oy * TS });
  }
  const covered = new Uint8Array(o.w * o.h), cx = COUNTRY_ORIGIN.x, cy = COUNTRY_ORIGIN.y;
  for (const z of ["northland", "southland", "westland", "eastland"]) {
    const q = zoneById(o, z)!;
    assert.deepEqual([q.x, q.y], [SITE_AT[z as keyof typeof SITE_AT].x, SITE_AT[z as keyof typeof SITE_AT].y]);
    for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) { assert.ok(!covered[y * o.w + x], `${z} overlaps at ${x},${y}`); covered[y * o.w + x] = 1; }
  }
  for (let y = oy; y < oy + STRIP_H; y++) for (let x = ox; x < ox + STRIP_W; x++) { assert.ok(!covered[y * o.w + x], "the country does not lie on the strip"); covered[y * o.w + x] = 1; }
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const inside = x >= cx && x < cx + COUNTRY_W && y >= cy && y < cy + COUNTRY_H;
    if (covered[y * o.w + x] !== (inside ? 1 : 0)) assert.fail(`${x},${y}: the strip and the four bands cover the country, and only it`);
  }
  assert.deepEqual(o.start, { x: strip.start.x + ox * TS, y: strip.start.y + oy * TS });
});

test("the country opens into the village lands, with no stranded ground or abandoned tracks to old settlements", () => {
  const data = buildOverworld(), area = new Area(data);
  const reached = flood(area, area.props.filter(propBlocks).map((prop) => prop.box as Box), data.start, HOME_LAND);
  assert.ok(!data.props.some((prop) => prop.kind.startsWith("stub_") || prop.id.startsWith("far/")));
  const { x: west, y: north } = COUNTRY_ORIGIN;
  // past the home land the ground is the kingdom's as it was laid: no site has spilled onto it
  const land = kingdomLand();
  for (let row = 0; row < data.h; row++) for (let col = 0; col < data.w; col++) {
    if (row >= HOME_LAND.y0 && row < HOME_LAND.y1 && col >= HOME_LAND.x0 && col < HOME_LAND.x1) { col = HOME_LAND.x1 - 1; continue; }
    if (data.grid[row * data.w + col] !== land.grid[row * data.w + col]) assert.fail(`stray ground at ${col},${row}`);
  }
  // within it, the only ways out are the three roads
  const ways = new Set<string>();
  for (let col = HOME_LAND.x0; col < HOME_LAND.x1; col++) for (const [row, side] of [[HOME_LAND.y0, "north"], [HOME_LAND.y1 - 1, "south"]] as const)
    if (!isSolidT(data.grid[row * data.w + col])) { ways.add(side); assert.ok(Math.abs(col - SITE_AT.throneroad.x - 4) < 8, `the ${side} edge stands open at ${col}`); }
  for (let row = HOME_LAND.y0; row < HOME_LAND.y1; row++) for (const [col, side] of [[HOME_LAND.x0, "west"], [HOME_LAND.x1 - 1, "east"]] as const)
    if (!isSolidT(data.grid[row * data.w + col]) && !isSolidT(data.grid[row * data.w + col + (side === "west" ? -1 : 1)])) { ways.add(side); assert.ok(Math.abs(row - STRIP_ORIGIN.y - WEST_ROAD.surface.y0 - 1) < 8, `the ${side} edge stands open at ${row}`); }
  assert.deepEqual([...ways].sort(), ["north", "south", "west"]);
  // (indoors, a corner behind a counter or between a bed and the wall is nobody's to stand in: a few tiles, no more)
  const nooks = new Map<string, number>();
  let open = 0, outer = 0;
  for (let row = HOME_LAND.y0; row < HOME_LAND.y1; row++) for (let col = HOME_LAND.x0; col < HOME_LAND.x1; col++) {
    const index = row * data.w + col;
    if (isSolidT(data.grid[index])) continue;
    const stripX = col - STRIP_ORIGIN.x, stripY = row - STRIP_ORIGIN.y;
    const house = houseOn(area, col, row);
    if (house) { if (!reached[index] && boxFree(area, col * TS + 8, row * TS + 11)) nooks.set(house.id, (nooks.get(house.id) ?? 0) + 1); continue; }
    if (stripX >= 0 && stripX < STRIP_W - 11 && stripY >= 0 && stripY < STRIP_H && (stripX < STRIP_AT.oldroad.x || stripY > 10 && stripY < STRIP_H - 11)) continue;
    if (!boxFree(area, col * TS + 8, row * TS + 11)) continue;
    if (row < north || row >= north + COUNTRY_H) outer++; else open++;
    assert.ok(reached[index], `cut off at ${col - west},${row - north}`);
  }
  for (const [id, n] of nooks) assert.ok(n <= 3, `${id}: ${n} tiles of floor nobody can get to`);
  assert.ok(open > 25000 && outer > 24000, `${open} + ${outer} free tiles`);
  for (const village of VILLAGES) {
    const zone = zoneById(area, village.id)!;
    assert.ok(zone.tended && zone.kind === "settlement");
    assert.equal(spotsIn(area, zone.id).filter((spot) => spot.id.startsWith("door.")).length, village.houses.length);
    for (const spot of spotsIn(area, zone.id)) {
      assert.ok(boxFree(area, spot.x, spot.y) && nearReached(area, reached, spot.x, spot.y, 0), `${zone.id}: ${spot.id}`);
    }
  }
});

test("village workshops admit the golem, have staff and a working bench, and lead home after saving", () => {
  for (const village of VILLAGES) {
    const world = createWorld(47), golem = player(world), area = over(world);
    const shop = area.base.houses!.find((h) => h.zone === village.id && !isHome(h.id))!, step = doorOut(shop);
    assert.ok(shop && !zoneDiscovered(world, area.id, village.id));
    world.day = 9.5 / 24;
    enableLod(world);
    enterArea(world, golem, area.id, step.x, step.y);
    stepWorld(world, 1 / 60);
    assert.ok(zoneDiscovered(world, area.id, village.id));
    const outside = world.actors.filter((actor) => actor.person?.zone === village.id && actor.person.archetype !== "guard_golem");
    assert.equal(outside.length, village.houses.length + 1, "one to a house, and one in its workshop");
    for (const person of outside) {
      assert.equal(planAt(world, person).act, "work", person.id);
      assert.ok(person.life!.spot?.startsWith(`work.${person.person!.archetype}.`), `${person.id}: ${person.life!.spot}`);
      assert.ok(boxFree(area, person.x, person.y), person.id);
    }
    for (let frame = 0; frame < 90 && roomOf(world, golem) !== shop.id; frame++) { stepPlayer(world, 1 / 60, { ix: 0, iy: -1, use: false }); stepWorld(world, 1 / 60); }
    assert.equal(roomOf(world, golem), shop.id);
    assert.ok(interactables(area).some((target) => target.kind === "station" && houseOn(area, Math.floor(target.x / TS), Math.floor((target.y - 1) / TS))?.id === shop.id));
    assert.ok(world.actors.some((actor) => roomOf(world, actor) === shop.id && actor.life?.act === "work"));
    const back = deserialize(serialize(world)), visitor = player(back);
    for (let frame = 0; frame < 90 && roomOf(back, visitor) === shop.id; frame++) { stepPlayer(back, 1 / 60, { ix: 0, iy: 1, use: false }); stepWorld(back, 1 / 60); }
    assert.equal(roomOf(back, visitor), area.id);
    assert.equal(zoneAt(over(back), visitor.x, visitor.y)?.id, village.id);
    assert.equal(back.actors.filter((actor) => actor.person?.zone === village.id && actor.person.archetype !== "guard_golem").length, outside.length);
    assert.equal(back.actors.filter((actor) => actor.animal?.species === "sheep").length, 10);
  }
});

test("both early golem bodies can walk the signed lanes from Westwake to each green without runes", (context) => {
  const world = createWorld(19), golem = player(world), area = over(world);
  for (const village of VILLAGES) for (const repaired of [true, false]) {
    const dale = village.id === "dale";
    const way = [[dale ? 76 : 161, 90], ...(dale ? [] : [[172, 90]]), ...villageRoad(village)].map(([col, row]) => ({
      x: (COUNTRY_ORIGIN.x + col) * TS + 8, y: (COUNTRY_ORIGIN.y + row) * TS + 9,
    }));
    enterArea(world, golem, area.id, way[0].x, way[0].y);
    golem.phase = golem.vx = golem.vy = 0;
    setActorFlag(golem, "golem.arm", repaired);
    const speed = actorSpeed(world, golem);
    assert.equal(speed, repaired ? 60 : 48);
    let frames = 0;
    for (const target of way.slice(1)) {
      while (Math.hypot(target.x - golem.x, target.y - golem.y) > 5) {
        if (++frames > 90 * 60) assert.fail(`${village.id}: stopped at ${golem.x / TS - COUNTRY_ORIGIN.x},${golem.y / TS - COUNTRY_ORIGIN.y}`);
        const dx = target.x - golem.x, dy = target.y - golem.y;
        move(world, area, golem, 1 / 60, Math.abs(dx) < 0.41 * Math.abs(dy) ? 0 : Math.sign(dx), Math.abs(dy) < 0.41 * Math.abs(dx) ? 0 : Math.sign(dy), speed);
      }
    }
    context.diagnostic(`${village.name} ${repaired ? "repaired" : "damaged"}: ${(frames / 60).toFixed(1)} s`);
    assert.ok(frames >= 45 * 60 && frames < 90 * 60);
    assert.equal(zoneAt(area, golem.x, golem.y)?.id, village.id);
    assert.ok(Math.hypot(golem.x - zoneById(area, village.id)!.anchor.x, golem.y - zoneById(area, village.id)!.anchor.y) < 6);
  }
});

test("save v36: what was saved by position on the surface moves with the ground, and the whole round trip is exact", () => {
  const w = createWorld(9), a = over(w), pl = player(w);
  enterArea(w, pl, OVERWORLD_ID, a.start.x + 40, a.start.y + 24);
  a.addProp("torch_post", pl.x + 30, pl.y + 10, { lit: true });
  a.addLoose("wood", 3, pl.x - 20, pl.y + 12);
  const now = JSON.parse(JSON.stringify(serialize(w)));
  const old = asV35Layout(now);
  assert.equal(old.version, 35);
  const op = old.actors.find((x: any) => x.id === old.playerId);
  assert.deepEqual([op.x, op.y], [pl.x - STRIP_ORIGIN.x * TS, pl.y - STRIP_ORIGIN.y * TS], "the player stands where the strip had them");
  assert.deepEqual(old.areas[OVERWORLD_ID].propsAdded.map((p: any) => [p.x, p.y]), now.areas[OVERWORLD_ID].propsAdded.map((p: any) => [p.x - STRIP_ORIGIN.x * TS, p.y - STRIP_ORIGIN.y * TS]));
  assert.deepEqual(migrateStill(old), now, "migrating it brings back the save it was made from");
  // a hand-made v35 save: a tile edit by index, a worker walking, an order's target, a zone of the player's, a whole grid of edits
  const hand = JSON.parse(JSON.stringify(old));
  hand.version = 35;
  hand.areas[OVERWORLD_ID].tiles = [[5 * STRIP_W + 7, T.FLOOR]];
  hand.areas[OVERWORLD_ID].tileDmg = [[5 * STRIP_W + 7, 2]];
  hand.zoning = { zones: [{ id: 1, name: "Z", type: null, area: OVERWORLD_ID, color: 0, runs: [3, 10, 4] }, { id: 2, name: "H", type: null, area: "dungeon", color: 0, runs: [3, 10, 4] }], types: [], nextId: 3, hidden: false };
  const m: any = migrateStill(hand), { x: ox, y: oy } = STRIP_ORIGIN;
  assert.deepEqual(m.areas[OVERWORLD_ID].tiles, [[(5 + oy) * OVERWORLD_W + 7 + ox, T.FLOOR]]);
  assert.deepEqual(m.areas[OVERWORLD_ID].tileDmg, [[(5 + oy) * OVERWORLD_W + 7 + ox, 2]]);
  assert.deepEqual(m.zoning.zones.map((z: any) => z.runs), [[3 + oy, 10 + ox, 4], [3 + 20 + 1112, 10 + 2046, 4]], "the surface's zones move with its ground, and the dungeon's down with the halls (v54) and out to where they lie (v61)");
  // a save that held its whole grid (many edits) keeps exactly the tiles that differed from the strip, at their new places
  const grid = buildStrip().grid.slice();
  grid[9 * STRIP_W + 11] = grid[9 * STRIP_W + 11] === T.FLOOR ? T.WALL : T.FLOOR;
  const big = JSON.parse(JSON.stringify(old));
  big.version = 35; big.areas[OVERWORLD_ID].tiles = []; big.areas[OVERWORLD_ID].gridRle = rleEncode(grid);
  const mb: any = migrateStill(big);
  assert.equal(mb.areas[OVERWORLD_ID].gridRle, undefined);
  assert.deepEqual(mb.areas[OVERWORLD_ID].tiles, [[(9 + oy) * OVERWORLD_W + 11 + ox, grid[9 * STRIP_W + 11]]]);
  const back = getArea(deserialize(mb), OVERWORLD_ID);
  assert.equal(back.grid[(9 + oy) * OVERWORLD_W + 11 + ox], grid[9 * STRIP_W + 11]);
  assert.equal(SAVE_VERSION, 65);
});

test("save v37: far ground is set round the country; what was saved by position moves with it, and the round trip is exact", () => {
  const w = createWorld(9), a = over(w), pl = player(w);
  enterArea(w, pl, OVERWORLD_ID, a.start.x + 40, a.start.y + 24);
  a.addProp("torch_post", pl.x + 30, pl.y + 10, { lit: true });
  const now = JSON.parse(JSON.stringify(serialize(w)));
  const old = asV36Layout(now);
  assert.equal(old.version, 36);
  const { x: fx, y: fy } = COUNTRY_ORIGIN;
  const op = old.actors.find((x: any) => x.id === old.playerId);
  assert.deepEqual([op.x, op.y], [pl.x - fx * TS, pl.y - fy * TS], "the player stands where the country had them");
  assert.deepEqual(migrateStill(old), now, "migrating it brings back the save it was made from");
  // a tile edit by index, in the country's own 368-wide grid
  const hand = JSON.parse(JSON.stringify(old));
  hand.areas[OVERWORLD_ID].tiles = [[100 * COUNTRY_W + 70, T.FLOOR]];
  const m: any = migrateStill(hand);
  assert.deepEqual(m.areas[OVERWORLD_ID].tiles, [[(100 + fy) * OVERWORLD_W + 70 + fx, T.FLOOR]]);
  // and the surface's world is the size the atlas needs
  assert.deepEqual([OVERWORLD_W, OVERWORLD_H], [3136, 3376]);
});
