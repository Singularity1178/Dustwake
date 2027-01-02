// The Aligarch Empire in rough (kingdom.ts, content/kingdom.ts): the atlas laid round the land already built. What is
// held here: Westwake's country is where it was, every place marked can be walked to from it, the names can be read, the
// land is closed where it should be, and an overworld this size costs what is used of it. Docs: docs/world/kingdom.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FS, T, TS, isSolidT } from "../src/game/content/tiles";
import { OVERWORLD_H, OVERWORLD_ID, OVERWORLD_W, SITE_AT, STRIP_ORIGIN } from "../src/game/content/places";
import { HOME_LAND, KM, PLOTS, plotRect, toKm, toTile } from "../src/game/content/kingdom";
import { FRONTIER, HIGHWAYS, RIVERS } from "../src/game/content/kingdomMap";
import { kingdomLand, lineLength } from "../src/game/kingdom";
import { buildOverworld } from "../src/game/overworld";
import { composeArea } from "../src/game/world/compose";
import { FONT_GLYPHS, textWidth } from "../src/game/font";
import { SECTOR } from "../src/game/world/area";
import { createWorld, enterArea, getArea, player, type World } from "../src/game/world/world";
import { zoneAt, zoneById, zonesOf } from "../src/game/world/zones";
import { migrateStill } from "./support/preOverworld";
import { SAVE_VERSION, asV45Layout, asV53Layout, deserialize, serialize, wholeGridPast } from "../src/game/world/save";
import { rleEncode } from "../src/game/world/rle";
import { boxFree } from "../src/game/sim/collision";
import { navStats, planPath, reachable } from "../src/game/sim/navigation";
import { gatherSources } from "../src/game/sim/orders";
import { HARVEST } from "../src/game/content/harvest";
import { WAYSIDE } from "../src/game/wayside";
import { discover } from "../src/game/world/discovery";
import { waterPix } from "../src/game/art/water";

const over = (w: World) => getArea(w, OVERWORLD_ID);
const inside = (r: Rect, x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
interface Rect { x: number; y: number; w: number; h: number }
const homeRect: Rect = { x: HOME_LAND.x0, y: HOME_LAND.y0, w: HOME_LAND.x1 - HOME_LAND.x0, h: HOME_LAND.y1 - HOME_LAND.y0 };
/** Tiles between two rects (0 where they touch or overlap). */
const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, b.x - a.x - a.w, a.x - b.x - b.w), Math.max(0, b.y - a.y - a.h, a.y - b.y - b.h));

test("the atlas is pinned at Westwake's crossroads and laid to one scale, and the land already built has not moved", () => {
  assert.deepEqual([STRIP_ORIGIN.x, STRIP_ORIGIN.y], [1858, 1126], "every save since v37 has the strip here");
  assert.deepEqual([OVERWORLD_W, OVERWORLD_H], [3136, 3376]);
  const pin = toTile([560, 340]);
  assert.deepEqual(pin, { x: SITE_AT.throneroad.x + 4, y: STRIP_ORIGIN.y + 34.5 }, "the middle of the Throne Road, the middle of the West Road's rows");
  const back = toKm(toTile([362, 578]).x, toTile([362, 578]).y);
  assert.ok(Math.abs(back[0] - 362) < 1e-9 && Math.abs(back[1] - 578) < 1e-9);
  const east = toTile([660, 340]), south = toTile([560, 440]);
  assert.ok(east.x - pin.x === 100 * KM && south.y - pin.y === 100 * KM, "as far to a kilometre south as east");
});

test("the capital and the rest: every plot lies in the Empire, clear of its neighbours and of the land already built, with country between", () => {
  const land = kingdomLand();
  assert.ok(PLOTS.some((p) => p.id === "solmere" && p.kind === "city" && p.trade === "THE CAPITAL"));
  const capital = PLOTS.find((p) => p.id === "solmere")!;
  for (const p of PLOTS) if (p !== capital) assert.ok(p.w * p.h < capital.w * capital.h, `${p.name} is smaller than the capital`);
  let ground = 0, plots = 0;
  for (const v of land.empire) ground += v;
  for (const p of PLOTS) {
    const r = plotRect(p);
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= OVERWORLD_W && r.y + r.h <= OVERWORLD_H, p.name);
    let own = 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) own += land.empire[y * OVERWORLD_W + x];
    assert.ok(own > p.w * p.h * 0.85, `${p.name}: ${Math.round(100 * own / (p.w * p.h))}% of it is the Empire's ground (the rest sea)`);
    plots += p.w * p.h;
    assert.ok(gap(r, homeRect) > 40, `${p.name} is well clear of Westwake's country`);
    for (const q of PLOTS) if (q !== p) assert.ok(gap(r, plotRect(q)) >= 90, `${p.name} and ${q.name}: ${gap(r, plotRect(q)).toFixed(0)} tiles apart`);
  }
  assert.ok(plots < ground * 0.04, `the plots take ${(100 * plots / ground).toFixed(1)}% of the Empire: the rest is free for what is not the Throne's`);
});

test("a plot is an outline broken only by roads and water, a name and a size on dry ground inside it, and a zone", () => {
  const o = buildOverworld(), land = kingdomLand();
  assert.deepEqual(zonesOf(o).slice(-PLOTS.length).map((z) => z.id), PLOTS.map((p) => p.id), "after every zone there was, so none of those changes its place");
  for (const p of PLOTS) {
    const r = plotRect(p), z = zoneById(o, p.id)!;
    assert.deepEqual([z.x, z.y, z.w, z.h, z.kind, z.wake, z.name], [r.x, r.y, r.w, r.h, "wild", "bubble", p.name]);
    assert.equal(zoneAt(o, z.anchor.x, z.anchor.y), z);
    let kerb = 0, gaps = 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const i = y * o.w + x, edge = x === r.x || y === r.y || x === r.x + r.w - 1 || y === r.y + r.h - 1;
      assert.ok(o.grid[i] === T.FLOOR || o.grid[i] === T.WATER, `${p.name}: cleared ground, or water, at ${x},${y}`);
      if (!edge) { if (o.style[i] === FS.SETT) assert.fail(`${p.name}: a kerb inside it at ${x},${y}`); continue; }
      if (o.style[i] === FS.SETT) kerb++; else { gaps++; assert.ok(o.grid[i] === T.WATER || [FS.ROAD, FS.EARTH, FS.WOOD].includes(o.style[i] as never), `${p.name}: a gap at ${x},${y}`); }
    }
    assert.ok(kerb > gaps * 1.5, `${p.name}: ${kerb} tiles of outline, ${gaps} of gap`);
    // its lettering: the name, what it is, its size, and every letter whole and on dry ground inside the outline
    const letters = land.labels.filter((d) => inside(r, Math.floor(d.x / TS), Math.floor(d.y / TS)));
    const said = letters.map((d) => String.fromCharCode(d.v)).join("");
    for (const line of [p.name, p.trade, `${p.w} X ${p.h} TILES`]) assert.ok(said.includes(line.split(" ").join("")), `${p.name}: "${line}" in ${said}`);
    for (const d of letters) {
      const s = d.w!, x1 = Math.floor((d.x + 3 * s) / TS), y1 = Math.floor((d.y + 5 * s) / TS);
      assert.ok(d.kind === "plotletter" && FONT_GLYPHS.has(String.fromCharCode(d.v)));
      for (let y = Math.floor(d.y / TS); y <= y1; y++) for (let x = Math.floor(d.x / TS); x <= x1; x++) assert.ok(inside(r, x, y) && o.grid[y * o.w + x] === T.FLOOR, `${p.name}: a letter in the water at ${x},${y}`);
    }
    const big = Math.max(...letters.map((d) => d.w!));
    assert.ok(textWidth(p.name, big) <= 480, `${p.name} can be read on one screen (${textWidth(p.name, big)} px)`);
  }
});

test("every road is whole: open from end to end, boards wherever it crosses water, and rivers unbroken but for bridges", () => {
  const land = kingdomLand(), at = (x: number, y: number) => Math.floor(y) * OVERWORLD_W + Math.floor(x);
  assert.deepEqual(land.roads.map((r) => r.id), HIGHWAYS.map((r) => r.id));
  let bridges = 0;
  for (const road of land.roads) for (let i = 1; i < road.line.length; i++) {
    const a = road.line[i - 1], b = road.line[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
    for (let k = 0; k <= n; k++) {
      const j = at(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n);
      assert.ok(land.grid[j] === T.FLOOR && ([FS.ROAD, FS.EARTH, FS.WOOD] as number[]).includes(land.style[j]), `${road.name} at ${j % OVERWORLD_W},${Math.floor(j / OVERWORLD_W)}`);
      if (land.style[j] === FS.WOOD) bridges++;
    }
  }
  assert.ok(bridges > 100, "roads cross rivers");
  for (const r of RIVERS) for (const p of r.line) { // (at the atlas's own points, give or take the bend a river makes there)
    const c = toTile(p);
    if (c.x < 4 || c.y < 4 || c.x > OVERWORLD_W - 4 || c.y > OVERWORLD_H - 4) continue;
    let wet = false;
    for (let y = -7; y <= 7 && !wet; y++) for (let x = -7; x <= 7 && !wet; x++) { const j = at(c.x + x, c.y + y); wet = land.grid[j] === T.WATER || land.style[j] === FS.WOOD; }
    assert.ok(wet, `${r.name} at ${p}`);
  }
});

test("on foot from Westwake to every place in the Empire, and how long it takes", (context) => {
  const w = createWorld(3), a = over(w), pl = player(w), from = zoneById(a, "westwake")!.anchor;
  for (const p of PLOTS) {
    const z = zoneById(a, p.id)!, goal = { ...z.anchor, range: 1 };
    assert.ok(boxFree(a, goal.x, goal.y), `${p.name}: open ground where one arrives`);
    enterArea(w, pl, OVERWORLD_ID, from.x, from.y);
    let cells = 0, legs = 0;
    for (; legs < 80; legs++) {
      const plan = planPath(w, pl, goal, false);
      assert.ok(plan?.path.length, `${p.name}: leg ${legs}`);
      cells += plan.path.length;
      const end = plan.path[plan.path.length - 1]; pl.x = end.x; pl.y = end.y;
      if (!plan.partial) break;
    }
    assert.ok(Math.hypot(pl.x - goal.x, pl.y - goal.y) <= TS, `${p.name}: got there`);
    context.diagnostic(`${p.name}: ${cells} tiles, ${(cells / 3.75 / 60).toFixed(1)} minutes' walk`);
    if (p.id === "elmsford") assert.ok(cells < 900, "the nearest town is a few minutes off");
    if (p.id === "solmere") assert.ok(cells > 1800 && cells < 4500, "the capital is a journey, not a day");
  }
});

test("the kingdom's roads are about as long as the atlas has them", () => {
  const land = kingdomLand();
  for (const road of HIGHWAYS) {
    const atlas = lineLength(road.line.map(toTile)), here = lineLength(land.roads.find((r) => r.id === road.id)!.line);
    assert.ok(here > atlas * 0.85 && here < atlas * 1.05 + 160, `${road.id}: ${here.toFixed(0)} tiles for ${atlas.toFixed(0)}`);
  }
});

test("the world is closed: other realms are thicket, the roads stop just past the frontier, and no open ground meets the edge of the map", () => {
  const o = buildOverworld(), land = kingdomLand();
  for (let x = 0; x < o.w; x++) for (const y of [0, o.h - 1]) if (!isSolidT(o.grid[y * o.w + x])) assert.fail(`open at ${x},${y}`);
  for (let y = 0; y < o.h; y++) for (const x of [0, o.w - 1]) if (!isSolidT(o.grid[y * o.w + x])) assert.fail(`open at ${x},${y}`);
  // open ground outside the Empire and the home land is a road's end and its shoulders, or a plot's
  let beyond = 0;
  for (let i = 0; i < land.grid.length; i++) if (land.grid[i] === T.FLOOR && !land.empire[i] && !inside(homeRect, i % o.w, Math.floor(i / o.w))) beyond++;
  assert.ok(beyond > 0 && beyond < 3000, `${beyond} open tiles past the frontier`);
  const far = Math.max(...FRONTIER.map((p) => toTile(p).x));
  assert.ok(far < o.w - 40, "the whole frontier is on the map, with room past it");
  // nothing grows out there to be sent for: gathering offers the places it always did
  const w = createWorld(3), a = over(w), pl = player(w);
  for (const z of zonesOf(a)) discover(w, OVERWORLD_ID, z.id);
  assert.ok(gatherSources(w, pl, "wood").every((s) => s.area !== OVERWORLD_ID || (s.zone && !PLOTS.some((p) => p.id === s.zone))));
  // and all there is out there is the wayside's, for whoever is on the roads (wayside.ts; tests/roads.test.ts)
  const out = a.props.filter((p) => !inside(homeRect, Math.floor(p.x / TS), Math.floor((p.y - 1) / TS)));
  assert.ok(out.length > 500 && out.every((p) => p.id.startsWith(WAYSIDE) && !(p.kind in HARVEST)), "nothing out there but halts and wayhouses, and nothing of them to be gathered");
});

test("the ground is the same every time it is asked for, and the compositor copies it", () => {
  const land = kingdomLand();
  assert.equal(kingdomLand(), land);
  const at = land.grid[5000 * 100 + 7], o = buildOverworld();
  o.grid.fill(T.WALL); o.style.fill(0);
  const again = buildOverworld();
  assert.equal(land.grid[5000 * 100 + 7], at);
  assert.equal(zonesOf(again).length, zonesOf(o).length);
  assert.ok(again.grid.some((t) => t === T.FLOOR), "building it anew does not see what was done to the last");
  assert.throws(() => composeArea({ id: "x", w: 4, h: 4, sites: [], start: "s", ground: { grid: new Uint8Array(9), style: new Uint8Array(9) } }), /ground of "x"/);
});

// ------------------------------------------------------------------ what a big land costs
test("navigation keeps only the ground it has looked at, and knows a goal that is shut in without searching the Empire for it", () => {
  const w = createWorld(3), a = over(w), pl = player(w), road = kingdomLand().roads.find((r) => r.id === "west")!.line;
  const sectors = Math.ceil(a.w / SECTOR) * Math.ceil(a.h / SECTOR), on = road[8];
  enterArea(w, pl, OVERWORLD_ID, on.x * TS, on.y * TS + 4);
  assert.ok(planPath(w, pl, { x: road[12].x * TS, y: road[12].y * TS + 3, range: 8 }, false));
  assert.ok(navStats(a, pl).pages < sectors * 0.02, `${navStats(a, pl).pages} of ${sectors} sectors`);
  // a yard walled in, out in open country
  const cx = Math.floor(on.x), cy = Math.floor(on.y) + 60;
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) a.setTile(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) === 4 ? T.WALL : T.FLOOR);
  enterArea(w, pl, OVERWORLD_ID, zoneById(a, "solmere")!.anchor.x, zoneById(a, "solmere")!.anchor.y);
  assert.equal(reachable(w, pl, { x: cx * TS + 8, y: cy * TS + 11, range: 1 }), false);
  assert.ok(navStats(a, pl).regions < 400, `${navStats(a, pl).regions} regions looked at`);
  a.setTile(cx + 4, cy, T.FLOOR);
  assert.equal(reachable(w, pl, { x: cx * TS + 8, y: cy * TS + 11, range: 1 }), true, "with its gate open it can be reached");
});

test("open water is drawn as it would be if every pixel asked how far the shore is", () => {
  // a pond, and the same water with land far off: the middle of both, where the quick way is taken, against a map that never takes it
  const W = 24, H = 24, grid = new Uint8Array(W * H).fill(T.WATER), style = new Uint8Array(W * H).fill(FS.MUD);
  for (let x = 0; x < W; x++) grid[x] = T.FLOOR;
  const m = { w: W, h: H, grid, style }, tex = (): [number, number, number] => [90, 80, 60];
  // (tile row 4 is the first the quick way is open to: rows 3 and 4 must run on into each other)
  const row = (y: number) => Array.from({ length: 160 }, (_, i) => waterPix(m, tex, 100 + i, y).reduce((s, v) => s + v, 0)).reduce((s, v) => s + v, 0) / 160;
  assert.ok(Math.abs(row(4 * TS - 1) - row(4 * TS)) < 12, `no seam between them (${row(4 * TS - 1).toFixed(1)}, ${row(4 * TS).toFixed(1)})`);
  assert.ok(row(12 * TS) < 200, "deep water is dark");
});

// ------------------------------------------------------------------ saves
test("save v46: the wider land moves nothing; what is saved by tile index is re-indexed, and the round trip is exact", () => {
  assert.equal(SAVE_VERSION, 64);
  const w = createWorld(9), a = over(w), pl = player(w);
  enterArea(w, pl, OVERWORLD_ID, a.start.x + 40, a.start.y + 24);
  a.addProp("torch_post", pl.x + 30, pl.y + 10, { lit: true });
  const tx = STRIP_ORIGIN.x + 60, ty = STRIP_ORIGIN.y + 60;
  a.setTile(tx, ty, T.RUBBLE); a.damageTile(tx, ty, 2);
  const now = JSON.parse(JSON.stringify(serialize(w))), old = asV45Layout(now);
  assert.equal(old.version, 45);
  assert.deepEqual(old.areas[OVERWORLD_ID].tiles, [[ty * 2575 + tx, T.RUBBLE]]); assert.deepEqual(old.areas[OVERWORLD_ID].tileDmg, [[ty * 2575 + tx, 2]]);
  assert.deepEqual(old.actors, asV53Layout(now).actors, "nobody has moved (but whoever is down in the halls, which v54 moved)"); assert.deepEqual(old.areas[OVERWORLD_ID].propsAdded, now.areas[OVERWORLD_ID].propsAdded);
  assert.deepEqual(migrateStill(old), now);
  const back = over(deserialize(migrateStill(old)));
  assert.equal(back.tile(tx, ty), T.RUBBLE); assert.equal(back.tileDmg.get(ty * back.w + tx), 2);
});

test("save v46: a surface saved as a whole grid keeps the player's edits and nothing else", () => {
  const w = createWorld(9), o = over(w).base, old = asV45Layout(JSON.parse(JSON.stringify(serialize(w))));
  // the surface as v45 had it: the home land, thicket all round, and the West Road shut at the country's edge
  const W = 2575, H = 2326, grid = new Uint8Array(W * H).fill(T.THICKET);
  for (let y = HOME_LAND.y0; y < HOME_LAND.y1; y++) for (let x = HOME_LAND.x0 + 6; x < HOME_LAND.x1; x++) grid[y * W + x] = o.grid[y * o.w + x];
  const edits: [number, number][] = [[STRIP_ORIGIN.x + 60, STRIP_ORIGIN.y + 60], [STRIP_ORIGIN.x + 61, STRIP_ORIGIN.y + 60]];
  for (const [x, y] of edits) grid[y * W + x] = T.WALL;
  Object.assign(old.areas[OVERWORLD_ID], { tiles: [], gridRle: rleEncode(grid) });
  const up: any = migrateStill(old);
  assert.equal(up.areas[OVERWORLD_ID].gridRle, undefined);
  assert.deepEqual(up.areas[OVERWORLD_ID].tiles, edits.map(([x, y]) => [y * OVERWORLD_W + x, T.WALL]));
  const back = over(deserialize(up));
  assert.ok(!isSolidT(back.tile(HOME_LAND.x0 + 2, STRIP_ORIGIN.y + 34)), "and the West Road is open");
});

test("a few thousand edits on the overworld are saved as a list, not as the whole Empire", () => {
  assert.equal(wholeGridPast(72 * 60), 384); assert.ok(wholeGridPast(OVERWORLD_W * OVERWORLD_H) > 5000);
  const w = createWorld(3), a = over(w);
  for (let i = 0; i < 2000; i++) a.setTile(HOME_LAND.x0 + 40 + (i % 100), HOME_LAND.y0 + 20 + Math.floor(i / 100), T.WALL);
  assert.equal(serialize(w).areas[OVERWORLD_ID].gridRle, undefined);
});
