// The mana works (docs/sim/mana.md): the network a base's collectors, lines and crystals make (sim/mana.ts), and that
// every broken part of the dungeon's can be mended, and new ones built, with the building the game already has. Nothing
// in play teaches it yet: the tests grant FLAGS.knowMana, as the debug menu does. Headless, through the real E key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas, resetTrace, traceHash } from "./support/fakeCanvas";
installFakeCanvas();
import { COLLECTORS, MANA_LINES, RESERVE_CRYSTALS } from "../src/game/content/mana";
import { RECIPES, isBlueprint } from "../src/game/content/build";
import { FLAGS } from "../src/game/content/flags";
import { propDef } from "../src/game/content/props";
import { T, TS } from "../src/game/content/tiles";
import { SANCTUM_PROP_ART } from "../src/game/art/propsSanctum";
import { PROP_ART, propSprite } from "../src/game/art/props";
import { manaLook, planLook } from "../src/game/view/manaLook";
import { manaNet, WAYS } from "../src/game/sim/mana";
import { catalogEntries } from "../src/game/sim/catalog";
import { visionTargets } from "../src/game/sim/analysis";
import { isDeconstructable, placement, propTile, salvageOf } from "../src/game/sim/build";
import { orderBlueprint, orderRemove } from "../src/game/sim/commands";
import { lacking, workReach, workSpot } from "../src/game/sim/construct";
import { addItems, countItem, spawnLoose } from "../src/game/sim/inventory";
import { assignJob, autoWorkOrder } from "../src/game/sim/jobs";
import { stepWorld } from "../src/game/sim/step";
import { findTarget } from "../src/game/sim/interact";
import { findPath, reachable as canReach } from "../src/game/sim/navigation";
import { nearReached, reachable, type Box } from "../src/game/sim/reach";
import { propBlocks } from "../src/game/sim/collision";
import { isDeepFall } from "../src/game/sim/rubble";
import { currentArea, makeActor, player, setFlag, type World } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import type { Area, PropInst } from "../src/game/world/area";
import { events, finishWork, frame, newWorld, takeApart } from "./helpers";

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
/** What mends each kind of broken thing. */
const MENDER: Record<string, string> = Object.fromEntries(Object.entries(RECIPES).flatMap(([id, r]) => Object.keys(r.mends ?? {}).map((k) => [k, id])));
const broken = (a: Area) => Object.keys(MENDER).flatMap((k) => [...a.propsOfKind(k)]);
/** Lay the blueprint that mends `p`. */
function planOver(w: World, p: PropInst): PropInst {
  const t = propTile(p), o = orderBlueprint(w, player(w), MENDER[p.kind], t.tx, t.ty);
  if (!o.ok) throw new Error(`${p.id}: ${o.reason}`);
  return o.prop;
}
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
/** The same thing done at once, for tests about what comes of it. */
function mendAtOnce(a: Area, p: PropInst) { a.removeProp(p.id); a.addProp(RECIPES[MENDER[p.kind]].prop, p.x, p.y); }

// ------------------------------------------------------------------ data
test("the parts are ordinary props: each with a row, a sprite, and a recipe for every sound one, which mends the broken ones", () => {
  for (const k of [...Object.keys(COLLECTORS), ...Object.keys(RESERVE_CRYSTALS), ...Object.keys(MANA_LINES)]) {
    assert.ok(propDef(k), k); assert.ok(PROP_ART[k], `${k}: a sprite`);
  }
  assert.deepEqual(Object.keys(MENDER).sort(), ["collector_broken", "collector_cracked", "conduit_broken", "manacrystal_broken", "manacrystal_cracked"]);
  // a mended part does more than the one it was made from, and a part that is broken does nothing at all
  for (const [k, id] of Object.entries(MENDER)) {
    const sound = RECIPES[id].prop, worth = (x: string) => COLLECTORS[x]?.rate ?? RESERVE_CRYSTALS[x]?.holds ?? (MANA_LINES[x].whole ? 1 : 0);
    assert.ok(worth(sound) > worth(k), k);
    assert.equal(worth(k) === 0, k.endsWith("_broken"), k);
  }
  for (const [id, r] of Object.entries(RECIPES)) for (const [k, good] of Object.entries(r.mends ?? {})) {
    for (const g of good) {
      const c = r.cost.find((x) => x.item === g.item);
      assert.ok(c && g.n <= c.n, `${id} over ${k}: what is still good is part of the cost`);
      assert.notEqual(g.item, "iron_ingot", `${id} over ${k}: iron comes from the surface, never out of a ruin`);
    }
    assert.ok(r.cost.some((c) => (good.find((g) => g.item === c.item)?.n ?? 0) < c.n), `${id} over ${k}: something has to be brought`);
  }
});

// ------------------------------------------------------------------ the network
test("as the game starts nothing reaches the reserve: its lines have parted, and falls lie across them; one collector is sound, and only feeds the charger beside it", () => {
  const a = currentArea(newWorld()), net = manaNet(a);
  assert.equal(net.collectors.length, 8);
  assert.ok(net.collectors.some((c) => c.rate > 0) && net.collectors.some((c) => c.rate === 0), "some still gather a little, some nothing");
  assert.deepEqual(net.collectors.filter((c) => c.rate >= COLLECTORS.collector.rate).map((c) => c.prop.id), ["w.collector_broken@16,58"], "the artificery's alone is sound (tests/charger.test.ts)");
  assert.ok(net.collectors.every((c) => !c.joined));
  assert.equal(net.rate, 0);
  // the crystals: one clump of many, in all three states, with a little room left among them
  const kinds = [...net.crystals.values()].map((c) => c.prop.kind);
  assert.ok(kinds.length >= 15);
  for (const k of Object.keys(RESERVE_CRYSTALS)) assert.ok(kinds.includes(k), k);
  assert.ok(net.holds > 0 && net.holds < kinds.length * RESERVE_CRYSTALS.manacrystal.holds / 2);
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

test("clearing the gallery's fall alone brings the first trickle in: a cracked collector in the garden still works, and its line is whole but for the breaks", () => {
  const a = currentArea(newWorld());
  const cracked = manaNet(a).collectors.find((c) => c.prop.id === "w.collector_cracked@58,8")!;
  assert.equal(cracked.joined, false);
  for (let x = 34; x <= 37; x++) for (const y of [9, 10]) if (a.tile(x, y) === T.RUBBLE) a.setTile(x, y, T.FLOOR);
  const net = manaNet(a);
  assert.ok(net.collectors.find((c) => c.prop.id === "w.collector_cracked@58,8")!.joined);
  assert.ok(near(net.rate, COLLECTORS.collector_cracked.rate));
  // and it stops again if a piece between them goes
  const piece = [...net.lines.values()].find((l) => l.prop.kind === "conduit" && propTile(l.prop).tx === 40 && propTile(l.prop).ty === 9)!;
  assert.ok(piece.live && !piece.strong, "a trickle, in what a cracked collector feeds");
  a.removeProp(piece.prop.id);
  assert.equal(manaNet(a).rate, 0);
});

test("with everything cleared and mended, all eight collectors reach the reserve and all of it holds", () => {
  const a = currentArea(newWorld());
  clear(a);
  for (const p of broken(a)) mendAtOnce(a, p);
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
  for (const p of broken(a)) mendAtOnce(a, p);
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
  for (const p of broken(a)) { const t = propTile(p); assert.deepEqual(placement(w, pl, a, MENDER[p.kind], t.tx, t.ty), { ok: false, reason: "unknown" }); }
  // told of it, the menu has all three
  setFlag(w, FLAGS.knowMana);
  assert.deepEqual(catalogEntries(w, pl).filter((e) => ids.includes(e.id)).map((e) => e.id).sort(), ids);
});

// ------------------------------------------------------------------ mending
test("there is a way to every part for a golem that keeps to the tiles, the crystals in the middle of the clump too, as the place is found and when all of it is whole", () => {
  for (const whole of [false, true]) {
    const { w, pl, a } = knowing();
    clear(a);
    if (whole) for (const p of broken(a)) mendAtOnce(a, p);
    const parts = [COLLECTORS, RESERVE_CRYSTALS, MANA_LINES].flatMap((k) => Object.keys(k)).flatMap((k) => [...a.propsOfKind(k)]);
    assert.ok(parts.length > 200);
    const cut = parts.filter((p) => !canReach(w, pl, { ...workSpot(p), range: workReach(p) }));
    assert.deepEqual(cut.map((p) => p.id), [], whole ? "all whole" : "as found");
  }
});

test("every broken part of the dungeon can be walked up to and mended with E, for less than a new one costs", () => {
  const { w, pl, a } = knowing();
  pl.gear.back = "basket";
  clear(a);
  const all = broken(a).map((p) => p.id);
  assert.ok(all.length > 40);
  for (const id of all) {
    const p = a.prop(id)!, { kind, x, y } = p, recipe = MENDER[kind], r = RECIPES[recipe], good = r.mends![kind];
    const bp = planOver(w, p);
    assert.equal(a.prop(id), undefined, `${id}: the blueprint stands in its place`);
    assert.deepEqual([bp.x, bp.y, bp.over], [x, y, kind]);
    assert.deepEqual(lacking(bp), r.cost.map((c) => ({ item: c.item, n: c.n - (good.find((g) => g.item === c.item)?.n ?? 0) })).filter((c) => c.n > 0), `${id}: only what is not still good`);
    workOn(w, bp);
    const made = a.props.find((q) => q.kind === r.prop && q.x === x && q.y === y);
    assert.ok(made?.dyn, `${id} is mended`);
    for (const c of r.cost) assert.equal(countItem(pl, c.item), 0, `${id}: all of it went in`);
  }
  const net = manaNet(a);
  assert.equal(broken(a).length, 0);
  assert.ok(near(net.rate, 8 * COLLECTORS.collector.rate), `the reserve gains ${net.rate} a second`);
  // and it is all there after a save
  const b = currentArea(roundTrip(w)), after = manaNet(b);
  assert.deepEqual([after.rate, after.holds, after.lines.size], [net.rate, net.holds, net.lines.size]);
  assert.deepEqual(serialize(roundTrip(w)).areas, serialize(w).areas);
});

test("E works on a plan in reach before it reads out what is only there to be looked at", () => {
  const { w, pl, a } = knowing();
  clear(a);
  const at = (tx: number, ty: number) => a.props.find((p) => RESERVE_CRYSTALS[p.kind] && propTile(p).tx === tx && propTile(p).ty === ty)!;
  const by = at(19, 8), bp = planOver(w, at(20, 9));
  assert.equal(by.kind, "manacrystal_broken");
  Object.assign(pl, { x: 20 * TS + 8, y: 8 * TS + 11, facing: "down" });
  assert.ok(Math.hypot(by.x - pl.x, by.y - pl.y) < Math.hypot(bp.x - pl.x, bp.y - pl.y), "the broken one next to it is the nearer");
  assert.equal(findTarget(a, pl)?.propId, bp.id);
  orderRemove(w, pl, bp.id);
  assert.equal(findTarget(a, pl)?.kind, "examine", "with no plan there, it is looked at as before");
});

test("a mend called off puts the broken part back just where it was, and gives back what was brought and no more, in reach", () => {
  const { w, pl, a } = knowing();
  clear(a);
  for (const id of broken(a).map((p) => p.id)) {
    const p = a.prop(id)!, { kind, x, y } = p, r = RECIPES[MENDER[kind]], good = r.mends![kind], bp = planOver(w, p);
    // half done: one of everything it lacks has gone in
    const put = lacking(bp).map((c) => ({ item: c.item, n: 1 }));
    a.setPlaced(bp.id, r.cost.map((c) => ({ item: c.item, n: (good.find((g) => g.item === c.item)?.n ?? 0) + (put.some((q) => q.item === c.item) ? 1 : 0) })).filter((c) => c.n > 0));
    const lay = new Set(a.loose.map((l) => l.id));
    assert.deepEqual(orderRemove(w, pl, bp.id), { did: "cancelled" });
    const back = a.props.find((q) => q.kind === kind && q.x === x && q.y === y)!;
    assert.ok(back && !a.prop(bp.id), `${id}: the broken part is back`);
    assert.equal(salvageOf(back), null, `${id}: and is no more to be taken apart than it was`); assert.ok(!isDeconstructable(back));
    const out = a.loose.filter((l) => !lay.has(l.id));
    assert.deepEqual(out.map((l) => ({ item: l.item, n: l.n ?? 1 })), put, `${id}: what was brought, and nothing of what was still good`);
    const boxes = a.props.filter(propBlocks).map((q) => q.box!) as Box[], reach = reachable(a, boxes, a.base.start);
    for (const l of out) { assert.ok(nearReached(a, reach, l.x, l.y), `${id}: its ${l.item} fell where nobody can get it (${(l.x / TS).toFixed(1)},${(l.y / TS).toFixed(1)})`); l.taken = true; }
    // and it can be begun again
    const again = planOver(w, back);
    assert.equal(again.over, kind);
    orderRemove(w, pl, again.id);
    events(w);
  }
});

test("a labour golem on Auto-Work mends them too: it fetches what is wanted from the floor, and gets to a crystal in the middle of the clump", () => {
  const { w, pl, a } = knowing();
  clear(a);
  const line = planOver(w, a.prop("w.conduit_broken@21,41")!);
  const crystal = planOver(w, a.props.find((p) => p.kind === "manacrystal_cracked" && propTile(p).tx === 19 && propTile(p).ty === 10)!);
  assert.deepEqual([lacking(line), lacking(crystal)], [[{ item: "iron_ingot", n: 1 }], [{ item: "slime_gel", n: 3 }]]);
  // what they want lies about in the corridor, some way off
  spawnLoose(a, "iron_ingot", 1, 21 * TS + 8, 48 * TS + 11);
  spawnLoose(a, "slime_gel", 3, 22 * TS + 8, 36 * TS + 11);
  const hand = makeActor("hand", "worker_golem", a.id, 22 * TS + 8, 44 * TS + 11);
  hand.powerCore = "ruby_core";
  w.actors.push(hand);
  Object.assign(pl, { x: 12 * TS, y: 60 * TS });
  assert.ok(assignJob(w, hand, autoWorkOrder(w.work.lists[0].id)));
  const done = () => !a.prop(line.id) && !a.prop(crystal.id);
  for (let t = 0; t < 240 && !done(); t += 0.05) stepWorld(w, 0.05);
  assert.ok(done(), `line ${a.prop(line.id) ? "not " : ""}mended, crystal ${a.prop(crystal.id) ? "not " : ""}mended`);
  const at = (kind: string, tx: number, ty: number) => a.props.some((p) => p.dyn && p.kind === kind && propTile(p).tx === tx && propTile(p).ty === ty);
  assert.ok(at("conduit", 21, 41) && at("manacrystal", 19, 10));
});

test("the plan of a line is drawn the way the line will run: joined to what is beside it, plans for more of it included", () => {
  const { w, pl, a } = knowing();
  assert.equal(planLook(a, "conduit", 21, 36), 1 | 4, "across a break in a line that runs north and south");
  assert.equal(planLook(a, "conduit", 9, 16), undefined, "alone, it is drawn as the build menu shows it");
  for (const tx of [9, 10]) { const o = orderBlueprint(w, pl, "conduit", tx, 16); assert.ok(o.ok, `a plan at ${tx},16: ${!o.ok && o.reason}`); }
  assert.deepEqual([planLook(a, "conduit", 9, 16), planLook(a, "conduit", 10, 16)], [2, 8], "two plans side by side join each other");
  assert.equal(planLook(a, "collector", 21, 36), undefined, "and only lines turn");
});

test("a mend half done is saved as it stands, and called off after loading it still puts the broken part back", () => {
  const { w, a } = knowing();
  clear(a);
  const old = a.prop("w.collector_broken@17,43")!, at = [old.x, old.y], bp = planOver(w, old);
  a.setPlaced(bp.id, [{ item: "cut_stone", n: 2 }, { item: "slime_gel", n: 1 }]);
  const w2 = roundTrip(w), b = currentArea(w2), bp2 = b.props.find((p) => isBlueprint(p))!;
  assert.deepEqual([bp2.over, bp2.placed, bp2.recipe], ["collector_broken", [{ item: "cut_stone", n: 2 }, { item: "slime_gel", n: 1 }], "collector"]);
  assert.equal(b.prop("w.collector_broken@17,43"), undefined);
  orderRemove(w2, player(w2), bp2.id);
  assert.deepEqual(b.props.filter((p) => p.kind === "collector_broken" && p.x === at[0] && p.y === at[1]).length, 1);
  assert.deepEqual(b.loose.filter((l) => l.dyn).map((l) => [l.item, l.n ?? 1]), [["slime_gel", 1]]);
});

// ------------------------------------------------------------------ building new ones
test("a collector built beside a line raises what the reserve gains; one off the line does once a line is led to it; taken apart, it stops", () => {
  const { w, pl, a } = knowing();
  pl.gear.back = "basket";
  clear(a);
  for (const p of broken(a)) mendAtOnce(a, p);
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
  for (const p of broken(a)) mendAtOnce(a, p);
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
const GOLDEN = "3c7e5cc9";
test("the works' sprites are pixel-identical", () => {
  const kinds = Object.keys(SANCTUM_PROP_ART);
  for (const k of kinds) assert.ok(propDef(k), k);
  resetTrace();
  for (const k of kinds) for (const v of [0, 1, 2, 3, 4, 5]) propSprite(k, v, false);
  // (a line has a sprite for each way it can run: the straights, a corner, a tee and a cross, dark, faint and bright)
  for (const ways of [5, 10, 3, 14, 15]) for (const more of [0, 16, 16 | 32, 16 | 2048, 16 | 2048 | 64]) propSprite("conduit", ways | more, false);
  for (const v of [5, 10, 5 | (1 << 4), 10 | (8 << 4)]) propSprite("conduit_broken", v, false);
  assert.equal(traceHash(), GOLDEN);
});
