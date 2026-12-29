// The wild surface: builder determinism and reachability, the buried entrance
// (walkable, non-solid, readable), the dungeon's rock-choked SURFACE GATE, the
// model of the rune the golem draws there, and the v3 -> v4 save migration.
import { RUINS_AT } from "./support/places";
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas, resetTrace, traceHash } from "./support/fakeCanvas";
installFakeCanvas();
import { buildSurface, RUNE_T, RUNE_ART_R, RUNE_CLEAR_PROPS } from "../src/game/surface";
import { buildDungeon } from "../src/game/map";
import { T, TS } from "../src/game/content/tiles";
import { PROPS, propDef } from "../src/game/content/props";
import { HARVEST } from "../src/game/content/harvest";
import { DUNGEON_TO_SURFACE, GATE_CORRIDOR, GATE_EXIT, SURFACE_GATE, SURFACE_GATE_ZONE, dungeonToSurface } from "../src/game/content/geography";
import { reachable, nearReached, cellFeet, type Box } from "../src/game/sim/reach";
import { propBlocks, boxFree } from "../src/game/sim/collision";
import { getArea, enterArea, player, currentArea, type World } from "../src/game/world/world";
import { Area } from "../src/game/world/area";
import { serialize, deserialize } from "../src/game/world/save";
import { circlePixels } from "../src/game/circle";
import { runeModel, carvingVisible, underPen, obstaclesAt, blockedBy, STROKES, PEN, RUNE_HALF } from "../src/game/runeReveal";
import { SurfaceRuneArt } from "../src/game/surfaceRune";
import { propSprite } from "../src/game/art/props";
import { events, find, frames, newWorld, useOn } from "./helpers";
import { DX, DY, drawn } from "./support/dungeon";

/** The ruins' own map, standalone (a site of the overworld, audited in its own tiles), or the live overworld of a world. */
const surfaceOf = (w?: World) => (w ? getArea(w, "surface") : new Area(buildSurface()));
const boxesOf = (a: Area): Box[] => a.props.filter(propBlocks).map((p) => p.box!);
const reachOf = (a: Area) => reachable(a, boxesOf(a), a.base.start);

// ------------------------------------------------------------------ builder
test("surface builder is deterministic", () => {
  const a = buildSurface(), b = buildSurface();
  assert.deepEqual([...a.grid], [...b.grid]);
  assert.deepEqual([...a.style], [...b.style]);
  assert.deepEqual(JSON.stringify([a.props, a.decals, a.lights, a.loose]), JSON.stringify([b.props, b.decals, b.lights, b.loose]));
  assert.equal(new Set(a.props.map((p) => p.id)).size, a.props.length, "prop ids are unique");
});

test("surface keeps its size, rune, start, ids and closing thicket edge", () => {
  const s = buildSurface();
  assert.equal(s.id, "surface"); assert.equal(s.w, 96); assert.equal(s.h, 72);
  const rune = s.props.find((p) => p.id === "rune.surface")!;
  assert.deepEqual([rune.x, rune.y], [RUNE_T.x * TS + 8, RUNE_T.y * TS + 8]);
  assert.ok(Math.hypot(s.start.x - rune.x, s.start.y - rune.y) < 12, "start beside the rune");
  assert.ok(!s.loose.some((l) => l.item === "basket"), "the basket is crafted, never lying on the surface");
  assert.ok(s.props.some((p) => p.kind === "cart"));
  assert.ok(s.props.filter((p) => p.kind === "tree").length > 60 && s.props.some((p) => p.kind === "rock"), "harvestable trees and rocks");
  for (let x = 0; x < s.w; x++) { assert.equal(s.grid[x], T.THICKET); assert.equal(s.grid[(s.h - 1) * s.w + x], T.THICKET); }
  for (let y = 0; y < s.h; y++) { assert.equal(s.grid[y * s.w], T.THICKET); assert.equal(s.grid[y * s.w + s.w - 1], T.THICKET); }
});

test("the dungeon is hidden: no grates, no sinkholes, nothing glows but the rune (the stair's ward glyph is dark until it is dug out)", () => {
  // the wild as it was: the hunters' camp (new content, with a lit campfire) is left out here and checked below
  const s = buildSurface({ camp: false });
  assert.ok(!("grate" in PROPS), "grate kind removed");
  assert.ok(!s.props.some((p) => p.kind === "grate"));
  assert.ok(s.grid.every((t) => t === T.FLOOR || t === T.THICKET), "only open ground and thicket (no PIT / wall / rubble tiles)");
  assert.deepEqual(s.lights.map((l) => l.id), ["runeglow", "wardglow"]);
  const ward = s.lights[1], head = s.props.find((p) => p.id === ward.owner)!;
  assert.equal(head.kind, "buriedgate"); assert.equal(propDef("buriedgate").light!.when, "lit"); assert.ok(!head.lit, "the ward's light is the stair head's, and that is not lit");
  assert.ok(!s.props.some((p) => { const L = propDef(p.kind).light; return L && (L.when === "always" || p.lit); }), "no glowing props");
  // The camp adds one light, the campfire's. Like every prop's light in every builder it names its owner, not an id
  // (the id-less light the full surface lists is this one), and it burns well away from the rune and the stair head.
  const real = buildSurface(), fire = real.props.find((p) => p.id === "camp.fire")!;
  assert.deepEqual(real.lights.filter((l) => l.owner !== fire.id), s.lights, "every other light is as it was");
  const glow = real.lights.filter((l) => l.owner === fire.id);
  assert.equal(glow.length, 1); assert.equal(glow[0].id, undefined); assert.equal(fire.kind, "campfire"); assert.ok(fire.lit);
  assert.deepEqual(real.props.filter((p) => { const L = propDef(p.kind).light; return L && (L.when === "always" || p.lit); }).map((p) => p.id), ["camp.fire"], "the only glowing prop is the campfire");
  for (const id of ["rune.surface", head.id]) { const o = real.props.find((p) => p.id === id)!; assert.ok(Math.hypot(o.x - glow[0].x, o.y - glow[0].y) > glow[0].rad * 2, `the fire's glow is nowhere near ${id}`); }
});

test("the wild has variety: several ground styles, overgrowth and a handful of remains", () => {
  const s = buildSurface();
  const styles = new Set<number>(); for (let i = 0; i < s.grid.length; i++) if (s.grid[i] === T.FLOOR) styles.add(s.style[i]);
  assert.ok(styles.size >= 5, `ground styles: ${[...styles]}`);
  const kinds = new Set(s.props.map((p) => p.kind));
  for (const k of ["bush", "fern", "tallgrass", "sapling", "stump", "log", "boulder", "outcrop"]) assert.ok(kinds.has(k), k);
  const remains = s.props.filter((p) => ["wallstub", "masonry", "stoneslab", "cairn", "standingstone", "statue_toppled"].includes(p.kind));
  assert.ok(remains.length >= 6 && remains.length <= 14, `remains: ${remains.length}`);
  const dk = new Set(s.decals.map((d) => d.kind));
  for (const k of ["hump", "mosspatch", "leaves", "ivy", "shade", "wildflowers", "weeds"]) assert.ok(dk.has(k), k);
});

test("everything meaningful is reachable on foot, with no sealed pockets", () => {
  const a = surfaceOf(), r = reachOf(a);
  const rp = a.prop("rune.surface")!;
  assert.ok(nearReached(a, r, rp.x, rp.y + 4, 0), "rune");
  const cart = a.props.find((p) => p.kind === "cart")!;
  assert.ok(nearReached(a, r, cart.x, cart.y + 8), "cart");
  for (let y = SURFACE_GATE_ZONE.y0; y <= SURFACE_GATE_ZONE.y1; y++) for (let x = SURFACE_GATE_ZONE.x0; x <= SURFACE_GATE_ZONE.x1; x++)
    assert.equal(r[y * a.w + x], 1, `entrance cell ${x},${y}`);
  for (const p of a.props) if (HARVEST[p.kind] || propDef(p.kind).examine) assert.ok(nearReached(a, r, p.x, p.y - 4), `${p.id} can be walked up to`);
  // no sealed pockets: every cell the golem could stand in is connected
  let pockets = 0;
  for (let ty = 0; ty < a.h; ty++) for (let tx = 0; tx < a.w; tx++) {
    const f = cellFeet(tx, ty);
    if (!r[ty * a.w + tx] && boxFree(a, f.x, f.y)) pockets++;
  }
  assert.equal(pockets, 0);
});

test("nothing from the wild overlaps the rune circle's footprint", () => {
  const s = buildSurface(), rc = { x: RUNE_T.x * TS + 8, y: RUNE_T.y * TS + 8 };
  for (const p of s.props) if (p.id !== "rune.surface") assert.ok(Math.hypot(p.x - rc.x, p.y - rc.y) >= RUNE_CLEAR_PROPS * TS, p.id);
  for (const d of s.decals) assert.ok(Math.hypot(d.x - rc.x, d.y - rc.y) > RUNE_ART_R + 6, `${d.kind} at ${d.x},${d.y}`);
});

// ------------------------------------------------------------------ entrance
test("one shared offset maps the dungeon's SURFACE STAIR onto the surface", () => {
  const d = buildDungeon();
  const ex = d.exits.find((e) => e.label === "SURFACE STAIR")!;
  assert.deepEqual({ x: ex.x, y: ex.y }, drawn(GATE_EXIT), "schematic exit marker");
  assert.deepEqual(dungeonToSurface(GATE_EXIT.x, GATE_EXIT.y), { x: 48, y: 61 });
  assert.deepEqual(SURFACE_GATE, { x: 48, y: 61 });
  // the corridor's walls (x-1 and x+w) bound the surface entrance zone
  assert.equal(SURFACE_GATE_ZONE.x0, GATE_CORRIDOR.x - 1 + DUNGEON_TO_SURFACE.dx);
  assert.equal(SURFACE_GATE_ZONE.x1, GATE_CORRIDOR.x + GATE_CORRIDOR.w + DUNGEON_TO_SURFACE.dx);
  const s = buildSurface();
  const gate = s.props.find((p) => p.kind === "buriedgate")!;
  assert.deepEqual([Math.floor(gate.x / TS), Math.floor((gate.y - 1) / TS)], [SURFACE_GATE.x, SURFACE_GATE.y]);
});

test("the buried entrance is plain floor with no solid prop on it", () => {
  const a = surfaceOf();
  const z = SURFACE_GATE_ZONE, x0 = z.x0 * TS, x1 = (z.x1 + 1) * TS, y0 = z.y0 * TS, y1 = (z.y1 + 1) * TS;
  for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) assert.equal(a.tile(x, y), T.FLOOR);
  for (const p of a.props) {
    const b = p.box;
    if (b && propBlocks(p)) assert.ok(b[2] <= x0 || b[0] >= x1 || b[3] <= y0 || b[1] >= y1, `${p.id} blocks the entrance`);
  }
  assert.equal(propDef("buriedgate").box, undefined);
  assert.equal(propDef("buriedgate").flat, true);
  assert.equal(propDef("capstone").box, undefined);
});

test("the golem walks straight across the buried gate, and the ground sounds hollow", () => {
  const w = newWorld(), pl = player(w);
  enterArea(w, pl, "surface", RUINS_AT.x + SURFACE_GATE.x * TS + 8, RUINS_AT.y + SURFACE_GATE_ZONE.y0 * TS - 6);
  pl.facing = "down";
  const y0 = pl.y;
  frames(w, 60 * 14, { ix: 0, iy: 1, use: false });
  assert.ok(pl.y > RUINS_AT.y + (SURFACE_GATE.y + 1) * TS, `walked from ${y0} to ${pl.y}`);
  events(w);
  // E on it with no shovel head fitted digs nothing: the golem only learns what it would take
  useOn(w, find(w, (i) => i.kind === "dig" && currentArea(w).prop(i.propId!)!.kind === "buriedgate"));
  assert.ok(events(w).some((e) => e.t === "message" && /HOLLOW/.test(e.text) && /SHOVEL/.test(e.text)));
  assert.equal(currentArea(w).props.find((p) => p.kind === "buriedgate")!.dmg, 0);
});

test("in the dungeon, the SURFACE GATE corridor is solid rock and can't be entered", () => {
  const w = newWorld(), d = getArea(w, "dungeon");
  const C = GATE_CORRIDOR;
  for (let y = C.y; y < C.y + C.h; y++) for (let x = C.x; x < C.x + C.w; x++) assert.notEqual(d.tile(x, y), T.FLOOR, `${x},${y}`);
  assert.ok(d.props.filter((p) => p.kind === "rockpile").length >= 8, "heaped rock piles");
  assert.ok(d.decals.some((dc) => dc.kind === "earthspill") && d.decals.some((dc) => dc.kind === "rootfall"));
  const r = reachable(d, boxesOf(d), d.base.start);
  // Nothing from the corridor's first row down (walls included) is reachable.
  // Row C.y - 1 is the Vestibule's own bottom floor row: the builder heaps
  // rubble on its outer tiles but leaves the corridor mouth open, so the golem
  // can walk up to the rock face (pinned below), just not into the corridor.
  for (let y = C.y; y < d.h; y++) for (let x = C.x - 1; x <= C.x + C.w; x++) assert.equal(r[y * d.w + x], 0, `reached ${x},${y}`);
  for (const x of [C.x - 1, C.x, C.x + C.w - 1, C.x + C.w]) assert.equal(d.tile(x, C.y - 1), T.RUBBLE, `rubble at ${x},${C.y - 1}`);
  assert.equal(r[(C.y - 1) * d.w + C.x + 1], 1, "the corridor mouth in the Vestibule is reachable");
  // the Vestibule itself is still walkable
  assert.equal(r[(46 + DY) * d.w + 33 + DX], 1);
});

// ------------------------------------------------------------------ rune
const model = runeModel(circlePixels());
const visibleSet = (t: number) => new Set(model.pixels.flatMap((p, i) => (carvingVisible(p, t) ? [i] : [])));

test("before it is drawn there is no rune at all; drawn, it is the whole circle, and the same every time", () => {
  assert.equal(visibleSet(0).size, 0);
  assert.equal(visibleSet(1).size, model.pixels.length);
  assert.ok(model.pixels.every((p) => p.key > 0 && p.key < 1));
  assert.deepEqual(model, runeModel(circlePixels()), "deterministic");
});

test("the pen only ever adds, writing outward round the middle and making the middle last, and what it has just written is under it", () => {
  let prev = visibleSet(0);
  for (let k = 1; k <= 50; k++) {
    const t = k / 50, cur = visibleSet(t);
    for (const i of prev) assert.ok(cur.has(i), `carving ${i} vanished at ${t}`);
    for (const p of model.pixels) if (underPen(p, t)) assert.ok(carvingVisible(p, t) && t - p.key < PEN);
    prev = cur;
  }
  for (const p of model.pixels) {
    const [from, to] = STROKES[p.stroke];
    assert.ok(p.key >= from - 1e-9 && p.key <= to + 1e-9, p.stroke);
    assert.ok(!underPen(p, 0) && !underPen(p, 1));
  }
  // the further out a stroke lies, the later it starts; the middle, the base a traveller stands on, comes after them all
  const order = ["ring", "spoke", "middle", "outer", "glyph", "core"] as const;
  for (let i = 1; i < order.length; i++) assert.ok(STROKES[order[i]][0] > STROKES[order[i - 1]][0], order[i]);
});

test("what stands in a circle blocks the carvings under it, and nothing else", () => {
  const things = [{ kind: "boulder", x: 1030, y: 1004, id: "b" }, { kind: "coin", x: 1000, y: 1000 }, { kind: "tree", x: 1000 + RUNE_HALF + 40, y: 1000 }];
  const obstacles = obstaclesAt(1000, 1000, things);
  assert.deepEqual(obstacles.map((o) => o.prop), ["b"], "only what has a footprint, and reaches the circle");
  const blocked = blockedBy(model, obstacles), [o] = obstacles;
  assert.ok(blocked.some((k) => k === 0) && blocked.some((k) => k < 0));
  model.pixels.forEach((p, i) => assert.equal(blocked[i] === 0, ((p.x - o.x) / o.rx) ** 2 + ((p.y - o.y) / o.ry) ** 2 <= 1));
  assert.ok(blockedBy(model, []).every((k) => k < 0));
});

test("rune layers smoke-render at 0, 0.5 and 1 through the fake canvas, ends cached", () => {
  const art = new SurfaceRuneArt(circlePixels());
  for (const t of [0, 0.5, 1]) { const l = art.layers(t); assert.ok(l.scene && l.emit); }
  assert.equal(art.layers(0), art.layers(0));
  assert.equal(art.layers(1), art.layers(1));
  resetTrace(); art.layers(0); art.layers(1);
  assert.equal(traceHash(), "811c9dc5", "cached ends issue no draw calls");
  resetTrace(); art.layers(0.25); const h = traceHash(); art.layers(0.25);
  assert.equal(traceHash(), h, "same progress is not re-rasterised");
});

test("new surface and gate sprites all render (additive art)", () => {
  const kinds = ["buriedgate", "bush", "fern", "tallgrass", "sapling", "stump", "log", "boulder", "outcrop", "wallstub", "masonry",
    "stoneslab", "cairn", "standingstone", "statue_toppled", "capstone", "rockpile"];
  for (const k of kinds) for (let v = 0; v < 4; v++) for (const alt of [false, true]) assert.ok(propSprite(k, v, alt), `${k} v${v}`);
  for (const v of [2, 3]) assert.ok(propSprite("rock", v, false), "mossy rock");
});

// ------------------------------------------------------------------ saves
test("a v3 save's stale surface diff is discarded; the player's things survive", () => {
  const w = newWorld(), pl = player(w);
  getArea(w, "surface");
  const s: any = serialize(w);
  enterArea(w, pl, "surface", 30 * TS, 40 * TS);
  const v3 = {
    ...JSON.parse(JSON.stringify(s)), version: 3,
    actors: s.actors.map((a: any) => ({ ...a, area: "surface", x: 30 * TS, y: 40 * TS, task: { kind: "reach", t: 0, dur: 1, effect: { op: "cue", cue: "scrape" }, area: "surface" } })),
    scheduled: [...s.scheduled, { at: 99, actor: pl.id, area: "surface", effect: { op: "regrow", prop: "tree@31,40" } }],
  };
  v3.areas.surface = {
    tiles: [[40 * 96 + 30, T.RUBBLE]], props: { "tree@31,40": { dmg: 2 }, "grate@44,34": { taken: true } },
    looseTaken: ["basket"], looseAdded: [{ id: "drop0", item: "coin", x: 30 * TS, y: 41 * TS }], looseSeq: 1,
    propsAdded: [{ id: "torch_post#b0", kind: "torch_post", x: 30 * TS, y: 42 * TS, v: 0, lit: true }], propSeq: 1, decalsAdded: [{ kind: "debris", x: 1, y: 1, v: 0 }], ritual: null,
  };
  const w2 = deserialize(v3), a = getArea(w2, "surface"), p2 = player(w2);
  assert.deepEqual([...a.grid], [...a.base.grid], "old tile edits dropped");
  assert.equal(a.decals.length, a.base.decals.length);
  assert.equal(a.looseItem("basket"), undefined, "the old pickup id is simply ignored: there is no basket on the ground, taken or not");
  const onGround = a.loose.filter((l) => !l.taken && l.dyn).map((l) => `${l.item}x${l.n ?? 1}`).sort();
  assert.deepEqual(onGround, ["coinx1", "stonex1", "woodx2"], "dropped coin kept, torch refunded");
  const rp = a.prop("rune.surface")!;
  assert.ok(Math.hypot(p2.x - rp.x, p2.y - rp.y) < 12 && boxFree(a, p2.x, p2.y) && !p2.task, "player moved to the rune");
  assert.ok(!w2.scheduled.some((e) => e.area === "surface"));
  assert.ok(nearReached(a, reachOf(a), a.loose.find((l) => l.item === "coin")!.x, a.loose.find((l) => l.item === "coin")!.y), "refunds reachable");
  // and it round-trips at the current version
  assert.deepEqual(serialize(deserialize(JSON.parse(JSON.stringify(serialize(w2))))), serialize(w2));
});
