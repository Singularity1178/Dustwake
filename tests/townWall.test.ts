// Westwake's edge and its wall: the map simply ends (no thicket: the ground
// runs to the last tile and stops), the town wall is a closed ring with a gate
// at each end of the High Street, and the layout audit
// (tests/support/townAudit.ts) finds nothing wrong in the town or its rooms.
// Headless: builders, sim and the recording fake canvas only.
import { OVER, TOWN_AT } from "./support/places";
import { HOME_LAND } from "../src/game/content/kingdom";
import { COUNTRY_H, COUNTRY_ORIGIN, COUNTRY_PAD, COUNTRY_W, SITE_AT, STRIP_ORIGIN } from "../src/game/content/places";
import { WEST_ROAD } from "../src/game/content/geography";
import { SITE_BUILDERS } from "./support/places";
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();

import { Area } from "../src/game/world/area";
import { buildTown } from "../src/game/town";
import { BUILDINGS, STREETS, TOWN_ID, building } from "../src/game/content/town";
import { T, TS, WS, isSolidT } from "../src/game/content/tiles";
import { reachable, type Box } from "../src/game/sim/reach";
import { propBlocks, boxFree } from "../src/game/sim/collision";
import { player, enterArea, getArea } from "../src/game/world/world";
import { saveToStorage, loadFromStorage, serialize, deserialize } from "../src/game/world/save";
import { rampartTopPix } from "../src/game/art/tilesTown";
import { NO_RIM, type Rim } from "../src/game/art/wallTop";
import { AUDIT_AREAS, auditArea } from "./support/townAudit";
import { frame, newWorld } from "./helpers";

const Wl = STREETS.wall;
const onRing = (x: number, y: number) =>
  x >= Wl.westX0 && x <= Wl.x1 && y >= Wl.northY0 && y <= Wl.southY1 && (x <= Wl.westX1 || x >= Wl.x0 || y <= Wl.northY1 || y >= Wl.southY0);
const inGate = (x: number, y: number) => onRing(x, y) && y >= Wl.gateY0 && y <= Wl.gateY1;
const outside = (x: number, y: number) => x < Wl.westX0 || x > Wl.x1 || y < Wl.northY0 || y > Wl.southY1;
const TOWERS = ["gate_n", "gate_s", "bar_n", "bar_s"].map(building);

test("the map just ends: no thicket anywhere, and plain ground runs to all four edges", () => {
  const t = buildTown();
  assert.ok(!t.grid.includes(T.THICKET), "no thicket is left in the town");
  for (let x = 0; x < t.w; x++) { assert.equal(t.grid[x], T.FLOOR, `top edge ${x}`); assert.equal(t.grid[(t.h - 1) * t.w + x], T.FLOOR, `bottom edge ${x}`); }
  for (let y = 0; y < t.h; y++) { assert.equal(t.grid[y * t.w], T.FLOOR, `left edge ${y}`); assert.equal(t.grid[y * t.w + t.w - 1], T.FLOOR, `right edge ${y}`); }
  // the old road still runs out through the east gate to the last column, and the west road out past the bar
  const mid = STREETS.high.y0 + 1;
  for (const x of [0, 1, 2, t.w - 3, t.w - 2, t.w - 1]) assert.equal(t.grid[mid * t.w + x], T.FLOOR, `road at ${x}`);
  // nothing scattered stands on the outermost ring of tiles, where its picture would be cut off
  for (const p of t.props) assert.ok(p.x >= TS && p.x < (t.w - 1) * TS && p.y > TS, `${p.id} keeps off the edge`);
});

test("the town wall is a closed ring of rampart, open only where the High Street passes through it", () => {
  const t = buildTown(), I = (x: number, y: number) => y * t.w + x;
  const tower = (x: number, y: number) => TOWERS.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
  assert.ok(Wl.westX0 > 0 && Wl.northY0 > 0 && Wl.x1 < t.w - 1 && Wl.southY1 < t.h - 1, "there is ground outside every side of the wall");
  let gates = 0;
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
    if (!onRing(x, y)) continue;
    if (inGate(x, y)) { gates++; assert.equal(t.grid[I(x, y)], T.FLOOR, `the gate is open at ${x},${y}`); continue; }
    assert.ok(isSolidT(t.grid[I(x, y)]), `the wall is solid at ${x},${y}`);
    assert.ok(tower(x, y) || (t.grid[I(x, y)] === T.WALL && t.style[I(x, y)] === WS.RAMPART), `${x},${y} is rampart or a gate tower`);
  }
  assert.equal(gates, 2 * (Wl.gateY1 - Wl.gateY0 + 1) * 2, "two gates, each the width of the street and the depth of the wall");
  // every building stands inside it (the towers stand astride it)
  for (const b of BUILDINGS) if (!TOWERS.includes(b)) assert.ok(b.x > Wl.westX1 && b.x + b.w <= Wl.x0 && b.y > Wl.northY1 && b.y + b.h <= Wl.southY0, `${b.id} is inside the wall`);
  // tile by tile, with the gates shut, nothing inside connects to anything outside
  const seen = new Uint8Array(t.w * t.h), q = [I(47, 30)];
  seen[q[0]] = 1;
  while (q.length) {
    const k = q.pop()!, x = k % t.w, y = (k / t.w) | 0;
    assert.ok(!outside(x, y), `the wall leaks: ${x},${y} is outside it`);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= t.w || ny >= t.h || seen[I(nx, ny)] || isSolidT(t.grid[I(nx, ny)]) || inGate(nx, ny)) continue;
      seen[I(nx, ny)] = 1; q.push(I(nx, ny));
    }
  }
});

test("both gates stand open: nothing bars the West Bar, and the road runs through it", () => {
  const a = new Area(SITE_BUILDERS[TOWN_ID]());
  assert.ok(!a.props.some((p) => p.kind === "tollbar"), "no toll bar");
  const boxes: Box[] = a.props.filter(propBlocks).map((p) => p.box!);
  const shut = (x0: number, x1: number): Box => [x0 * TS, Wl.gateY0 * TS, (x1 + 1) * TS, (Wl.gateY1 + 1) * TS];
  const row = (Wl.gateY0 + 1) * a.w;
  // with the east gate blocked, the country west of the wall is still reached, through the Bar
  assert.ok(reachable(a, [...boxes, shut(Wl.x0, Wl.x1)], a.base.start)[row + Wl.westX0 - 2], "out by the West Bar");
  // and with both blocked the wall is closed: there is no third way out
  const closed = reachable(a, [...boxes, shut(Wl.x0, Wl.x1), shut(Wl.westX0, Wl.westX1)], a.base.start);
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) if (outside(x, y)) assert.equal(closed[y * a.w + x], 0, `${x},${y} is outside the wall`);
});

test("past all three village turnings the Throne's roads run on into the Empire; everywhere else the country's edge is thicket", () => {
  const w = newWorld(), pl = player(w), o = getArea(w, OVER), W = o.w * TS;
  const walk = (ix: number, iy: number, n = 1500) => { for (let i = 0; i < n; i++) frame(w, { ix, iy, use: false }); };
  const laneT = SITE_AT.throneroad.x + 3, lane = laneT * TS + 8, ROWS = o.w;
  const open = (x: number, y: number) => !isSolidT(o.base.grid[y * ROWS + x]);
  // the last open tile of the lane to the north and the south of the country
  let top = COUNTRY_ORIGIN.y; while (open(laneT, top - 1)) top--;
  let bottom = COUNTRY_ORIGIN.y + COUNTRY_H - 1; while (open(laneT, bottom + 1)) bottom++;
  assert.ok(top < COUNTRY_ORIGIN.y - 25 && bottom > COUNTRY_ORIGIN.y + COUNTRY_H + 25, "both ends of the Throne Road reach the new countryside");
  assert.ok(top < HOME_LAND.y0 && bottom > HOME_LAND.y1, "and go on through the thicket that closes it");
  // north up the Throne Road, out of the home land
  enterArea(w, pl, OVER, lane, (HOME_LAND.y0 + 25) * TS);
  walk(0, -1);
  assert.equal(pl.area, OVER);
  assert.ok(pl.y < HOME_LAND.y0 * TS, `out by the north (${(pl.y / TS).toFixed(1)}, the home land begins at ${HOME_LAND.y0})`);
  // south down it
  pl.x = lane; pl.y = (HOME_LAND.y1 - 25) * TS; pl.vx = pl.vy = 0;
  walk(0, 1);
  assert.equal(pl.area, OVER);
  assert.ok(pl.y > HOME_LAND.y1 * TS, `out by the south (${(pl.y / TS).toFixed(1)}, the home land ends at ${HOME_LAND.y1})`);
  // the west road beyond the Bar runs on across the country, past the turn for Dale and out of it
  const rowY = STRIP_ORIGIN.y + WEST_ROAD.surface.y0 + 1;
  pl.x = (HOME_LAND.x0 + 25) * TS; pl.y = rowY * TS + 12; pl.vx = pl.vy = 0;
  walk(-1, 0, 1500);
  assert.equal(pl.area, OVER);
  assert.ok(pl.x < HOME_LAND.x0 * TS, `out by the west (${(pl.x / TS).toFixed(1)}, the home land begins at ${HOME_LAND.x0})`);
  // elsewhere the country's edge is thicket: pushing into it from open ground west of the ruins stops short of it
  const edge = (COUNTRY_ORIGIN.x + COUNTRY_W) * TS;
  pl.x = edge - (COUNTRY_PAD.e + 30) * TS; pl.y = (STRIP_ORIGIN.y + 20) * TS; pl.vx = pl.vy = 0;
  walk(1, 0, 900);
  assert.equal(pl.area, OVER);
  assert.ok(pl.x < edge - 8, `the thicket holds the country's east edge (${pl.x.toFixed(1)} of ${edge})`);
  void W; void COUNTRY_H;
});

test("layout audit: nothing in the town or its rooms stands in a wall, in something else, on a doorstep or out of reach", () => {
  for (const id of AUDIT_AREAS) assert.deepEqual(auditArea(id).map((f) => `[${f.check}] ${f.msg}`), [], id);
});

test("houses are painted over the ground decals round them, and the wall-walk has a parapet wherever it drops away", () => {
  const t = buildTown(), first = t.decals.findIndex((d) => d.kind === "building");
  assert.ok(first > 0, "ground decals come first");
  assert.ok(t.decals.slice(first).every((d) => d.kind === "building"), "then every building, last");
  assert.equal(t.decals.length - first, BUILDINGS.filter((b) => !b.door).length, "those with a room in them are walls and a floor, not a picture on the ground");
  // (`q`: how far the pixel is from each side that drops away, art/wallTop.ts)
  const px = (lx: number, ly: number, q: Partial<Rim> = {}) => rampartTopPix(3, 3, lx, ly, { ...NO_RIM, ...q }).join();
  const cases: [Rim["side"], number, number, (x: number, y: number) => Partial<Rim>][] = [["l", 1, 8, (x) => ({ l: x, d: x })], ["r", 14, 8, (x) => ({ r: 15 - x, d: 15 - x })], ["u", 8, 1, (_, y) => ({ u: y, d: y })], ["d", 8, 14, (_, y) => ({ dn: 15 - y, d: 15 - y })]];
  for (const [side, lx, ly, q] of cases) {
    assert.notEqual(px(lx, ly, { ...q(lx, ly), side }), px(lx, ly), `open side ${side}: a parapet at ${lx},${ly}`);
    assert.equal(px(8, 8, { ...q(8, 8), side }), px(8, 8), `open side ${side}: the middle of the walk is still paving`);
  }
  // an inner corner has a post
  assert.notEqual(px(1, 1, { d: 1, corner: true }), px(1, 1));
});

test("a save from before the wall: a golem saved where masonry now stands is set down on free ground beside it", () => {
  const roundTrip = (x: number, y: number) => {
    const w = newWorld(), pl = player(w);
    enterArea(w, pl, OVER, x, y);
    pl.x = x; pl.y = y; pl.vx = pl.vy = 0;
    const kept = new Map<string, string>(), storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
    saveToStorage(w, storage);
    const back = loadFromStorage(storage)!;
    // (deserialize alone stays the exact inverse of serialize: the guard is on the way in from storage)
    assert.deepEqual(serialize(deserialize(serialize(w))), serialize(w));
    return { p: player(back), a: getArea(back, OVER) };
  };
  // inside the north wall, inside the West Bar's tower, inside the south wall (all open meadow, once)
  for (const [x0, y0] of [[40 * TS + 8, Wl.northY0 * TS + 20], [4 * TS + 8, 27 * TS], [60 * TS + 8, Wl.southY0 * TS + 24]]) {
    const x = x0 + TOWN_AT.x, y = y0 + TOWN_AT.y; // (the town's own coordinates, set down on the overworld)
    const { p, a } = roundTrip(x, y);
    assert.equal(p.area, OVER);
    assert.ok(boxFree(a, p.x, p.y), `(${x}, ${y}) loads onto free ground`);
    assert.ok(Math.hypot(p.x - x, p.y - y) <= 80, `(${x}, ${y}) loads close to where it was saved`);
  }
  // somewhere sensible is left exactly as it was saved
  const sx = (COUNTRY_ORIGIN.x + 47) * TS + 8, sy = (COUNTRY_ORIGIN.y + 34) * TS + 8, { p } = roundTrip(sx, sy);
  assert.deepEqual([p.x, p.y], [sx, sy]);
});
