// The mana works (docs/sim/mana.md): the network a base's collectors, lines and crystals make (sim/mana.ts), and that
// every damaged part of the dungeon's can be repaired (sim/durability.ts), and new ones built, with the building the game
// already has. Nothing in play teaches the building yet: the tests grant FLAGS.knowMana, as the debug menu does. Headless,
// through the real E key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas, resetTrace, traceHash } from "./support/fakeCanvas";
installFakeCanvas();
import { COLLECTORS, MANA_LINES, RESERVE_CRYSTALS, worth } from "../src/game/content/mana";
import { BUILD_REACH, RECIPES } from "../src/game/content/build";
import { damageAt, durabilityOf, isBroken, isDamaged } from "../src/game/content/durability";
import { FLAGS } from "../src/game/content/flags";
import { propDef } from "../src/game/content/props";
import { T, TS } from "../src/game/content/tiles";
import { damagedSprite } from "../src/game/art/damage";
import { SANCTUM_PROP_ART } from "../src/game/art/propsSanctum";
import { PROP_ART, propSprite } from "../src/game/art/props";
import { manaLook, planLook } from "../src/game/view/manaLook";
import { manaNet, WAYS } from "../src/game/sim/mana";
import { catalogEntries } from "../src/game/sim/catalog";
import { visionTargets } from "../src/game/sim/analysis";
import { isDeconstructable, placement, propTile, salvageOf } from "../src/game/sim/build";
import { orderBlueprint } from "../src/game/sim/commands";
import { lacking, workReach, workSpot } from "../src/game/sim/construct";
import { addItems } from "../src/game/sim/inventory";
import { hurtBuildable, orderRepair } from "../src/game/sim/durability";
import { findPath, reachable as canReach } from "../src/game/sim/navigation";
import { isDeepFall } from "../src/game/sim/rubble";
import { currentArea, player, setFlag, type World } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import type { Area, PropInst } from "../src/game/world/area";
import { finishWork, frame, newWorld, takeApart } from "./helpers";

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const roundTrip = (w: World) => deserialize(JSON.parse(JSON.stringify(serialize(w))));
/** A golem that knows how mana is led, alone in the dungeon. */
function knowing() {
  const w = newWorld(), pl = player(w);
  frame(w);
  w.actors = w.actors.filter((a) => a.id === pl.id);
  setFlag(w, FLAGS.knowMana);
  return { w, pl, a: currentArea(w) };
}
/** Every fall a pick can clear, cleared, and the two ways that open some other way, open: all of the dungeon can be walked. */
function clear(a: Area) {
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
    const t = a.tile(x, y);
    if ((t === T.RUBBLE && !isDeepFall(a, x, y)) || t === T.CRACKED || t === T.LOCKED) a.setTile(x, y, T.FLOOR);
  }
}
/** Every collector, crystal and line there that is damaged, broken or not. */
const worn = (a: Area) => [COLLECTORS, RESERVE_CRYSTALS, MANA_LINES].flatMap((k) => Object.keys(k)).flatMap((k) => [...a.propsOfKind(k)]).filter(isDamaged);
/** The same thing done at once, for tests about what comes of it. */
const mendAll = (a: Area) => { for (const p of worn(a)) a.setWear(p.id, 0); };
/** Give the golem just what a blueprint still needs, walk it up to it (never through anything) and press E. */
function workOn(w: World, bp: PropInst) {
  const pl = player(w), spot = workSpot(bp), way = findPath(w, pl, { ...spot, range: workReach(bp) }, false);
  assert.ok(way, `${bp.recipe} at ${(bp.x / TS).toFixed(1)},${(bp.y / TS).toFixed(1)}: no way to it`);
  if (way.length) Object.assign(pl, way[way.length - 1]);
  const dx = spot.x - pl.x, dy = spot.y - pl.y;
  pl.vx = pl.vy = 0; pl.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
  for (const c of lacking(bp)) addItems(w, pl, c.item, c.n);
  frame(w, { ix: 0, iy: 0, use: true });
  finishWork(w);
}

// ------------------------------------------------------------------ data
test("the parts are ordinary props: each with a row, a sprite, a recipe and hit points, and one that gives less the less is left of it, and nothing broken", () => {
  for (const k of [...Object.keys(COLLECTORS), ...Object.keys(RESERVE_CRYSTALS), ...Object.keys(MANA_LINES)]) {
    assert.ok(propDef(k), k); assert.ok(PROP_ART[k], `${k}: a sprite`);
    assert.ok(Object.values(RECIPES).some((r) => r.prop === k), `${k}: a recipe`);
    assert.ok(PROP_ART[durabilityOf(k)!.brokenArt!], `${k}: a sprite of its own for when it is broken`);
  }
  assert.ok(near(worth({ kind: "collector", dmg: damageAt("collector", 0.4) }), 0.4));
  assert.equal(worth({ kind: "collector", dmg: 0 }), 1);
  assert.equal(worth({ kind: "collector", dmg: damageAt("collector", 0.19) }), 0);
});

// ------------------------------------------------------------------ the network
test("as the game starts nothing reaches the reserve: its lines have parted, and falls lie across them; one collector is sound, and only feeds the charger beside it", () => {
  const a = currentArea(newWorld()), net = manaNet(a);
  assert.equal(net.collectors.length, 8);
  assert.ok(net.collectors.some((c) => c.rate > 0) && net.collectors.some((c) => c.rate === 0), "some still gather a little, some nothing");
  assert.deepEqual(net.collectors.filter((c) => c.rate >= COLLECTORS.collector.rate).map((c) => c.prop.id), ["w.collector_broken@16,58"], "the artificery's alone is sound (tests/charger.test.ts)");
  assert.ok(net.collectors.every((c) => !c.joined));
  assert.equal(net.rate, 0);
  // the crystals: one clump of many, whole, damaged and broken, with a little room left among them
  const stones = [...net.crystals.values()].map((c) => c.prop);
  assert.ok(stones.length >= 15);
  assert.ok(stones.some(isBroken) && stones.some((p) => isDamaged(p) && !isBroken(p)) && stones.some((p) => !isDamaged(p)));
  assert.ok(net.holds > 0 && net.holds < stones.length * RESERVE_CRYSTALS.manacrystal.holds / 2);
  assert.equal(manaNet(a), net, "worked out once while nothing changes");
});

test("every line is laid on floor, from piece to piece and door to door: none runs through stone", () => {
  const a = currentArea(newWorld()), net = manaNet(a);
  assert.ok(net.lines.size > 150);
  for (const { prop, ways } of net.lines.values()) {
    const { tx, ty } = propTile(prop), i = ty * a.w + tx;
    assert.ok(a.base.plan[i] === T.FLOOR || a.base.plan[i] === T.LOCKED, `${prop.id} was laid in stone`);
    assert.ok(([T.FLOOR, T.RUBBLE, T.LOCKED] as number[]).includes(a.tile(tx, ty)), `${prop.id} lies in the open, or under a fall`);
    assert.ok(ways, `${prop.id} joins nothing`);
  }
});

test("clearing the gallery's fall alone brings the first trickle in: a damaged collector in the garden still works, and its line is whole but for the breaks", () => {
  const a = currentArea(newWorld());
  const cracked = manaNet(a).collectors.find((c) => c.prop.id === "w.collector_cracked@58,8")!;
  assert.equal(cracked.joined, false);
  for (let x = 34; x <= 37; x++) for (const y of [9, 10]) if (a.tile(x, y) === T.RUBBLE) a.setTile(x, y, T.FLOOR);
  const net = manaNet(a);
  assert.ok(net.collectors.find((c) => c.prop.id === "w.collector_cracked@58,8")!.joined);
  assert.ok(near(net.rate, 0.4 * COLLECTORS.collector.rate), "as much of it as is left");
  // and it stops again if a piece between them goes
  const piece = [...net.lines.values()].find((l) => !isBroken(l.prop) && propTile(l.prop).tx === 40 && propTile(l.prop).ty === 9)!;
  assert.ok(piece.live && !piece.strong, "a trickle, in what a damaged collector feeds");
  a.removeProp(piece.prop.id);
  assert.equal(manaNet(a).rate, 0);
});

test("with everything cleared and mended, all eight collectors reach the reserve and all of it holds", () => {
  const a = currentArea(newWorld());
  clear(a);
  mendAll(a);
  const net = manaNet(a);
  assert.ok(net.collectors.every((c) => c.joined && c.rate === COLLECTORS.collector.rate), net.collectors.filter((c) => !c.joined).map((c) => c.prop.id).join());
  assert.ok(near(net.rate, 8 * COLLECTORS.collector.rate));
  assert.equal(net.holds, net.crystals.size * RESERVE_CRYSTALS.manacrystal.holds);
  for (const l of net.lines.values()) assert.ok(l.sound && l.live && l.strong && l.toReserve < Infinity, `${l.prop.id} carries mana to the reserve`);
  // it runs downhill: from any piece, the way the mana leaves by leads nearer to the reserve (or, on the charger's branch, to that)
  for (const l of net.lines.values()) for (const way of WAYS) {
    if (!(l.flow & way.bit)) continue;
    const t = propTile(l.prop), next = [...net.lines.values()].find((o) => { const u = propTile(o.prop); return u.tx === t.tx + way.dx && u.ty === t.ty + way.dy; });
    if (next) assert.ok(next.toCharger < Infinity ? next.toCharger < l.toCharger : next.toReserve < l.toReserve, `${l.prop.id} runs back on itself`);
  }
});

test("a fall on a line stops it, and digging the fall out lets it run again", () => {
  const a = currentArea(newWorld());
  clear(a);
  mendAll(a);
  const full = manaNet(a).rate;
  a.setTile(30, 9, T.RUBBLE); // on the gallery's line: the whole of the east side
  const cut = manaNet(a);
  assert.ok(cut.rate > 0 && cut.rate < full, `${cut.rate} of ${full}`);
  a.setTile(30, 9, T.FLOOR);
  assert.ok(near(manaNet(a).rate, full));
});

// ------------------------------------------------------------------ what a golem that knows nothing of it sees
test("until the golem knows how mana is led there is no sign of it in the build menu or in golem vision, and no plan for it can be laid", () => {
  const w = newWorld(), pl = player(w), a = currentArea(w);
  frame(w);
  const ids = Object.keys(RECIPES).filter((id) => RECIPES[id].fixture);
  assert.deepEqual(ids.sort(), ["collector", "conduit", "manacrystal"]);
  assert.ok(!catalogEntries(w, pl).some((e) => ids.includes(e.id)));
  const seen = visionTargets(w, a).filter((t) => [COLLECTORS, RESERVE_CRYSTALS, MANA_LINES].some((k) => a.prop(t.id) && a.prop(t.id)!.kind in k));
  assert.ok(seen.every((t) => t.analysis !== "pending"), "nothing to scan that would teach nothing");
  const o = orderBlueprint(w, pl, "conduit", 9, 16);
  assert.ok(!o.ok && o.reason === "unknown", "no plan for one");
  // told of it, the menu has all three
  setFlag(w, FLAGS.knowMana);
  assert.deepEqual(catalogEntries(w, pl).filter((e) => ids.includes(e.id)).map((e) => e.id).sort(), ids);
});

// ------------------------------------------------------------------ repairing
test("there is a way to every part for a golem that keeps to the tiles, the crystals in the middle of the clump too, as the place is found and when all of it is whole", () => {
  for (const whole of [false, true]) {
    const { w, pl, a } = knowing();
    clear(a);
    if (whole) mendAll(a);
    const parts = [COLLECTORS, RESERVE_CRYSTALS, MANA_LINES].flatMap((k) => Object.keys(k)).flatMap((k) => [...a.propsOfKind(k)]);
    assert.ok(parts.length > 200);
    const cut = parts.filter((p) => !canReach(w, pl, { ...workSpot(p), range: workReach(p) }));
    assert.deepEqual(cut.map((p) => p.id), [], whole ? "all whole" : "as found");
  }
});

test("every damaged part of the dungeon can be walked up to and repaired for nothing, by a golem that knows nothing of mana", () => {
  const w = newWorld(), pl = player(w), a = currentArea(w);
  frame(w);
  w.actors = w.actors.filter((b) => b.id === pl.id);
  clear(a);
  const all = worn(a).map((p) => p.id), pack = JSON.stringify(pl.inventory);
  assert.ok(all.length > 40);
  for (const id of all) {
    const p = a.prop(id)!, spot = workSpot(p), way = findPath(w, pl, { ...spot, range: workReach(p) }, false);
    assert.ok(way, `${id}: no way to it`);
    if (way.length) Object.assign(pl, way[way.length - 1]);
    pl.vx = pl.vy = 0;
    assert.ok(orderRepair(w, pl, id), `${id} can be repaired from there (${BUILD_REACH} tiles)`);
    finishWork(w);
    assert.ok(a.prop(id) === p && !isDamaged(p), `${id} is whole`);
  }
  assert.equal(JSON.stringify(pl.inventory), pack, "and it cost nothing");
  const net = manaNet(a);
  assert.equal(worn(a).length, 0);
  assert.ok(near(net.rate, 8 * COLLECTORS.collector.rate), `the reserve gains ${net.rate} a second`);
  // and it is all there after a save
  const b = currentArea(roundTrip(w)), after = manaNet(b);
  assert.deepEqual([after.rate, after.holds, after.lines.size], [net.rate, net.holds, net.lines.size]);
  assert.deepEqual(serialize(roundTrip(w)).areas, serialize(w).areas);
});

test("damage tells at once: a line stops as it breaks, a crystal holds less with every blow, and both come back as they are repaired", () => {
  const { w, a } = knowing();
  clear(a); mendAll(a);
  const full = manaNet(a), line = [...full.lines.values()].find((l) => propTile(l.prop).tx === 30 && propTile(l.prop).ty === 9)!.prop, stone = a.prop("w.manacrystal@15,9.95")!;
  hurtBuildable(w, a, line, 30);
  assert.ok(near(manaNet(a).rate, full.rate), "at 25% it still carries all of it");
  hurtBuildable(w, a, line, 4);
  assert.ok(isBroken(line) && manaNet(a).rate < full.rate, "at 15% it has parted, and the east side is cut off");
  a.setWear(line.id, 0);
  assert.ok(near(manaNet(a).rate, full.rate));
  hurtBuildable(w, a, stone, 40);
  assert.ok(near(manaNet(a).holds, full.holds - 50));
  hurtBuildable(w, a, stone, 40);
  assert.ok(near(manaNet(a).holds, full.holds - 100) && a.prop(stone.id), "it stands there at nothing, and holds nothing");
});

test("the plan of a line is drawn the way the line will run: joined to what is beside it, plans for more of it included", () => {
  const { w, pl, a } = knowing();
  assert.equal(planLook(a, "conduit", 21, 36), 1 | 4, "across a break in a line that runs north and south");
  assert.equal(planLook(a, "conduit", 9, 16), undefined, "alone, it is drawn as the build menu shows it");
  for (const tx of [9, 10]) { const o = orderBlueprint(w, pl, "conduit", tx, 16); assert.ok(o.ok, `a plan at ${tx},16: ${!o.ok && o.reason}`); }
  assert.deepEqual([planLook(a, "conduit", 9, 16), planLook(a, "conduit", 10, 16)], [2, 8], "two plans side by side join each other");
  assert.equal(planLook(a, "collector", 21, 36), undefined, "and only lines turn");
});

// ------------------------------------------------------------------ building new ones
test("a collector built beside a line raises what the reserve gains; one off the line does once a line is led to it; taken apart, it stops", () => {
  const { w, pl, a } = knowing();
  pl.gear.back = "basket";
  clear(a);
  mendAll(a);
  const before = manaNet(a).rate, one = COLLECTORS.collector.rate;
  const set = (recipe: string, tx: number, ty: number) => { const o = orderBlueprint(w, pl, recipe, tx, ty); assert.ok(o.ok, `${recipe} at ${tx},${ty}: ${!o.ok && o.reason}`); workOn(w, o.prop); };
  // in the gallery, by its line, and in the stores by the one that goes south
  set("collector", 39, 10);
  assert.ok(near(manaNet(a).rate, before + one));
  set("collector", 49, 13);
  assert.ok(near(manaNet(a).rate, before + 2 * one));
  // two tiles off it: nothing, until the line is brought to it
  set("collector", 48, 15);
  assert.ok(near(manaNet(a).rate, before + 2 * one), "too far off");
  set("conduit", 49, 15);
  assert.ok(near(manaNet(a).rate, before + 3 * one), "a piece of line between them");
  // what was built can be taken apart again, for all it cost
  const made = a.props.find((p) => p.dyn && p.kind === "collector" && propTile(p).tx === 39)!;
  assert.deepEqual(salvageOf(made), RECIPES.collector.cost);
  takeApart(w, made.id);
  assert.ok(near(manaNet(a).rate, before + 2 * one));
  // what came with the place cannot
  assert.ok(![...manaNet(a).lines.values()].some((l) => !l.prop.dyn && isDeconstructable(l.prop)));
});

test("lines are laid in a row by dragging, never on stone, and a new crystal joins the clump it stands by", () => {
  const { w, pl, a } = knowing();
  clear(a);
  assert.ok(RECIPES.conduit.row, "a drag lays them (screens/build.ts)");
  assert.deepEqual(placement(w, pl, a, "conduit", 3, 10), { ok: false, reason: "solid" });
  const net = manaNet(a), n = net.crystals.size;
  a.addProp("manacrystal", 21 * TS + 8, 12 * TS + 14); // on the cradle, in an empty socket
  const more = manaNet(a), c = [...more.crystals.values()].find((x) => x.prop.dyn)!;
  assert.equal(more.crystals.size, n + 1);
  assert.ok(c.joined && c.near > 0, "in the clump");
  assert.equal(more.holds, net.holds + RESERVE_CRYSTALS.manacrystal.holds);
  a.addProp("manacrystal", 60 * TS + 8, 60 * TS + 14); // off on its own, with no line to it
  assert.equal(manaNet(a).holds, more.holds, "one that no line comes to holds nothing for the reserve");
});

// ------------------------------------------------------------------ how it looks
test("a line finds its own shape, and shows what runs in it; a crystal stands taller the deeper it is in the clump", () => {
  const a = currentArea(newWorld());
  clear(a);
  const dark = a.prop("w.conduit@17,44")!;
  const look = (p: PropInst, t = 0) => manaLook(a, p, t)!;
  assert.ok(!(look(dark) & 16), "nothing in it while the collector it comes from is dead");
  mendAll(a);
  const lit = a.prop(dark.id)!;
  assert.ok(look(lit) & 16 && look(lit) & 2048, "bright once it is not");
  assert.ok(new Set([0, 0.2, 0.4, 0.6].map((t) => look(lit, t))).size === 4, "and it runs");
  assert.equal(look(lit) & 15, manaNet(a).lines.get(lit.id)!.ways);
  // the clump: small at the edge, tall in the middle, leaning out to either side
  const stones = [...manaNet(a).crystals.values()].map((c) => c.prop), mid = stones.reduce((n, p) => n + p.x, 0) / stones.length;
  const off = (size: number) => { const d = stones.filter((p) => look(p) >> 1 === size).map((p) => Math.abs(p.x - mid)); assert.ok(d.length >= 3, `${d.length} of size ${size}`); return d.reduce((n, x) => n + x, 0) / d.length; };
  assert.ok(off(2) < off(1) && off(1) < off(0), [2, 1, 0].map(off).join());
  assert.ok(stones.every((p) => (look(p) & 1) === (p.x < mid ? 0 : 1)));
  assert.equal(manaLook(a, a.props.find((p) => p.kind === "torch")!, 0), null, "nothing else is touched");
});

// Everything the works brought, drawn as it is (a trace of the drawing calls: tests/support/fakeCanvas.ts). Change a sprite
// on purpose, look at it, and set the new hash.
const GOLDEN = "ee991165";
test("the works' sprites are pixel-identical", () => {
  const kinds = Object.keys(SANCTUM_PROP_ART);
  for (const k of kinds) assert.ok(propSprite(k, 0, false), k);
  resetTrace();
  for (const k of kinds) for (const v of [0, 1, 2, 3, 4, 5]) propSprite(k, v, false);
  // (a line has a sprite for each way it can run: the straights, a corner, a tee and a cross, dark, faint and bright)
  for (const ways of [5, 10, 3, 14, 15]) for (const more of [0, 16, 16 | 32, 16 | 2048, 16 | 2048 | 64]) propSprite("conduit", ways | more, false);
  for (const v of [5, 10, 5 | (1 << 4), 10 | (8 << 4)]) propSprite("conduit_broken", v, false);
  assert.equal(traceHash(), GOLDEN);
});

test("damaged, a part is its own sprite with pieces out of it; only broken does it have one drawn for it", () => {
  for (const k of ["collector", "manacrystal", "conduit"]) {
    assert.equal(damagedSprite(k, 5, false, 0.1), propSprite(durabilityOf(k)!.brokenArt!, 5, false), k);
    assert.notEqual(damagedSprite(k, 5, false, 0.2), propSprite(durabilityOf(k)!.brokenArt!, 5, false), k);
    assert.equal(damagedSprite(k, 5, false, 1), propSprite(k, 5, false), k);
  }
});
