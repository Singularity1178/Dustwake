// The mana works (docs/sim/mana.md): the network a base's collectors, lines and crystals make (sim/mana.ts), and that
// every damaged part of the dungeon's can be repaired (sim/durability.ts), and new ones built, with the building the game
// already has. Nothing in play teaches the building yet: the tests grant FLAGS.knowMana, as the debug menu does. Headless,
// through the real E key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas, resetTrace, traceHash } from "./support/fakeCanvas";
installFakeCanvas();
import { MANA, isManaLine, isStore, kindsThat, worth } from "../src/game/content/mana";
import { BUILD_REACH, RECIPES } from "../src/game/content/build";
import { damageAt, durabilityOf, isBroken, isDamaged } from "../src/game/content/durability";
import { FLAGS } from "../src/game/content/flags";
import { propDef } from "../src/game/content/props";
import { T, TS } from "../src/game/content/tiles";
import { damagedSprite } from "../src/game/art/damage";
import { SANCTUM_PROP_ART } from "../src/game/art/propsSanctum";
import { PROP_ART, propSprite } from "../src/game/art/props";
import { manaLook, planLook } from "../src/game/view/manaLook";
import { flowOf, manaReading, manaShare, manaWorks, stepMana, WAYS, type ManaPart } from "../src/game/sim/mana";
import { manaLines } from "../src/game/view/manaText";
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
import { CIRCLE_FEED, finishWork, frame, newWorld, takeApart } from "./helpers";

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
/** What makes, keeps or carries mana for others: each has a recipe. (The charger, the circle and the gauge came with the place.) */
const KINDS = kindsThat((r) => r.makes || r.carries || (r.holds && !r.draws));
/** Every collector, crystal and line there that is damaged, broken or not. */
const worn = (a: Area) => KINDS.flatMap((k) => [...a.propsOfKind(k)]).filter(isDamaged);
const RUNE = "rune.dungeon", CHARGER = "w.manacharger_cracked@10,65", ONE = MANA.collector.makes!, WHOLE = MANA.manacrystal.holds!;
const collectors = (a: Area) => [...manaWorks(a).parts.values()].filter((p) => p.prop.kind === "collector");
const crystals = (a: Area) => [...manaWorks(a).parts.values()].filter((p) => isStore(p.prop.kind));
/** The network the reserve is on. */
const reserve = (a: Area) => crystals(a)[0].net!;
const lineAt = (a: Area, tx: number, ty: number) => [...manaWorks(a).lines.values()].find((l) => { const t = propTile(l.prop); return t.tx === tx && t.ty === ty; })!;
const total = (list: ManaPart[], of: "makes" | "draws" | "holds") => list.reduce((n, p) => n + p[of], 0);
const stored = (a: Area) => crystals(a).reduce((n, c) => n + (c.prop.mana ?? 0), 0);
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
  for (const k of KINDS) {
    assert.ok(propDef(k), k); assert.ok(PROP_ART[k], `${k}: a sprite`);
    assert.ok(Object.values(RECIPES).some((r) => r.prop === k), `${k}: a recipe`);
    assert.ok(PROP_ART[durabilityOf(k)!.brokenArt!], `${k}: a sprite of its own for when it is broken`);
  }
  assert.ok(near(worth({ kind: "collector", dmg: damageAt("collector", 0.4) }), 0.4));
  assert.equal(worth({ kind: "collector", dmg: 0 }), 1);
  assert.equal(worth({ kind: "collector", dmg: damageAt("collector", 0.19) }), 0);
});

// ------------------------------------------------------------------ the network
test("as the game starts nothing reaches the reserve and nothing comes out of it: its lines have parted, and falls lie across them; one collector is sound, and only feeds the charger beside it", () => {
  const a = currentArea(newWorld()), works = manaWorks(a), all = collectors(a), stones = crystals(a), net = reserve(a);
  assert.equal(all.length, 8);
  assert.ok(all.some((c) => c.makes > 0) && all.some((c) => c.makes === 0), "some still gather a little, some nothing");
  assert.deepEqual(all.filter((c) => c.makes >= ONE).map((c) => c.prop.id), ["w.collector_broken@16,58"], "the artificery's alone is sound (tests/charger.test.ts)");
  assert.deepEqual([net.makers, net.users, net.made], [[], [], 0], "nothing but a bit of line comes up to it");
  // the crystals: one clump of many, whole, damaged and broken, with a little room left among them and some mana
  assert.ok(stones.length >= 15 && stones.every((c) => c.net === net));
  assert.ok(stones.some((c) => isBroken(c.prop)) && stones.some((c) => isDamaged(c.prop) && !isBroken(c.prop)) && stones.some((c) => !isDamaged(c.prop)));
  assert.ok(near(total(stones, "holds"), 1700) && stored(a) === 744);
  assert.ok(stones.every((c) => (c.prop.mana ?? 0) <= c.holds));
  assert.equal(manaWorks(a), works, "worked out once while nothing changes");
  stepMana(a, 10000);
  assert.equal(stored(a), 744, "and it keeps what is in it");
});

test("the reserve stays cut off from the circle with every fall cleared and every collector repaired, until one of the four lines in to it is", () => {
  const a = currentArea(newWorld());
  clear(a);
  const ways: [number, number][] = [[17, 7], [17, 14], [22, 10], [12, 10]];
  for (const p of worn(a)) { const t = propTile(p); if (!ways.some(([x, y]) => t.tx === x && t.ty === y)) a.setWear(p.id, 0); }
  const rune = () => manaWorks(a).parts.get(RUNE)!.net!;
  assert.equal(rune().makers.length, 8, "all of the rest is one works");
  assert.deepEqual([rune().stores, reserve(a).makers], [[], []]);
  for (const [x, y] of ways) {
    const piece = lineAt(a, x, y).prop;
    a.setWear(piece.id, 0);
    assert.equal(rune(), reserve(a), `${x},${y} joins them`);
    a.setWear(piece.id, 36);
    assert.notEqual(rune(), reserve(a));
  }
});

test("the works to the north, the reserve and the garden's collectors, are parted from both long corridors: the circle runs on the six in the halls", () => {
  const a = currentArea(newWorld()), top = ["w.conduit@21,17", "w.conduit@50,13"];
  clear(a);
  for (const p of worn(a)) if (!top.includes(p.id)) a.setWear(p.id, 0);
  const rune = () => manaWorks(a).parts.get(RUNE)!.net!, north = () => lineAt(a, 23, 10).net!;
  assert.deepEqual(rune().makers.map((m) => propTile(m.prop).ty > 21), [true, true, true, true, true, true]);
  assert.deepEqual(north().makers.map((m) => m.prop.id).sort(), ["w.collector_broken@66,8", "w.collector_cracked@58,8"]);
  assert.ok(north() !== rune() && reserve(a) === north(), "the reserve feeds the north, and nothing else");
  for (const id of top) {
    assert.ok(isBroken(a.prop(id)!), id);
    a.setWear(id, 0);
    assert.equal(rune(), north(), `${id} joins them`);
    a.setWear(id, 36);
  }
});

// ------------------------------------------------------------------ what goes round
test("a new kind of thing is on the works by its row alone: a maker feeds its line, a user takes its share, a tank fills and keeps, a store gives back", () => {
  const a = currentArea(newWorld()), y = 57, at = (x: number) => ({ x: x * TS + 8, y: y * TS + 14 });
  // (on the plan, over whatever is there: only the tiles count here)
  const put = (kind: string, x: number) => a.addProp(kind, at(x).x, at(x).y);
  for (let x = 40; x <= 47; x++) a.setTile(x, y, T.FLOOR);
  Object.assign(MANA, { t_mill: { makes: 2 }, t_lamp: { draws: 3 }, t_jar: { holds: 30 }, t_flask: { draws: 1, holds: 5 } });
  try {
    for (let x = 41; x <= 46; x++) put("conduit", x);
    const mill = put("t_mill", 40), lamp = put("t_lamp", 47);
    assert.equal(manaWorks(a).parts.get(mill.id)!.net, manaWorks(a).parts.get(lamp.id)!.net);
    assert.ok(near(manaShare(a, lamp.id), 2 / 3), "two of the three it draws");
    const lamp2 = a.addProp("t_lamp", at(44).x, at(44).y - TS);
    assert.ok(near(manaShare(a, lamp.id), 1 / 3) && near(manaShare(a, lamp2.id), 1 / 3), "everybody short alike");
    a.removeProp(lamp2.id); a.removeProp(lamp.id);
    const jar = put("t_jar", 47), flask = a.addProp("t_flask", at(42).x, at(42).y - TS);
    stepMana(a, 1);
    assert.ok(near(flask.mana!, 1) && near(jar.mana!, 1), "what the flask leaves over goes into the jar");
    // all at once comes to the same as a little at a time
    stepMana(a, 1000);
    assert.deepEqual([flask.mana, jar.mana], [5, 30], "full, both");
    const big = a.addProp("t_lamp", at(45).x, at(45).y - TS);
    assert.equal(manaShare(a, big.id), 1, "the jar makes up what is short");
    for (let i = 0; i < 600; i++) stepMana(a, 1 / 60);
    assert.ok(Math.abs(jar.mana! - 20) < 1e-6 && flask.mana === 5, "one a second, and the flask's is its own");
    stepMana(a, 1000);
    assert.equal(jar.mana, undefined, "until it is empty");
    assert.ok(near(manaShare(a, big.id), 2 / 3) && flask.mana === 5);
    // what is in them is saved, and inspecting any of them says what it does
    assert.deepEqual(manaLines(a, big.id), ["Draws: 3 mana/s (gets 2)", "Line: 2/s made, 3/s wanted", "Line stores: 0 / 30 (0/s)"]);
    assert.deepEqual(manaLines(a, mill.id)[0], "Makes: 2 mana/s");
  } finally { for (const k of ["t_mill", "t_lamp", "t_jar", "t_flask"]) delete MANA[k]; }
});

test("an hour at once comes to what an hour of ticks does", () => {
  const go = (ticks: number) => {
    const a = currentArea(newWorld());
    clear(a); mendAll(a);
    a.setMana(CHARGER, 3);
    for (const c of collectors(a).slice(0, 6)) a.setWear(c.prop.id, 60); // (two are left: the circle draws all they make, and the charger more)
    for (let i = 0; i < ticks; i++) stepMana(a, 3600 / ticks);
    return [stored(a), a.prop(CHARGER)!.mana ?? 0];
  };
  const [one, many] = [go(1), go(3600)];
  one.forEach((v, i) => assert.ok(Math.abs(v - many[i]) < 1e-3, `${one} and ${many}`));
});

// ------------------------------------------------------------------ the circle
test("the circle draws what five whole collectors make, less a charger's share: it starts on a trickle, gains with every repair that reaches it, and lights with the fifth", () => {
  const a = currentArea(newWorld());
  assert.ok(near(MANA.runesite.draws!, 5 * ONE - MANA.manacharger.draws!));
  const shares = [manaShare(a, RUNE)];
  for (const id of CIRCLE_FEED) { a.setWear(id, 0); shares.push(manaShare(a, RUNE)); }
  assert.ok(near(shares[0], 0.4 * ONE / MANA.runesite.draws!));
  assert.ok(shares.every((s, i) => !i || s >= shares[i - 1]) && shares.at(-2)! < 1 && shares.at(-1) === 1, shares.join());
  assert.equal(collectors(a).filter((c) => c.net === manaWorks(a).parts.get(RUNE)!.net).filter((c) => c.makes).length, 5);
});

test("with the charger's line joined on and the charger empty, any five whole collectors of the six in the halls still light the circle, and four do not, with no fall cleared", () => {
  const HALLS = ["w.collector_cracked@19,32", "w.collector_broken@17,43", "w.collector_broken@16,58", "w.collector_broken@19,67", "w.collector_cracked@59,25", "w.collector_broken@68,30"];
  for (const out of HALLS) {
    const a = currentArea(newWorld());
    for (const p of worn(a)) if (propTile(p).ty > 21) a.setWear(p.id, 0);
    a.setWear(CHARGER, 0); a.setMana(CHARGER, 0);
    a.setWear(out, 60);
    const net = manaWorks(a).parts.get(RUNE)!.net!;
    assert.equal(net, manaWorks(a).parts.get(CHARGER)!.net, "one works");
    assert.ok(near(flowOf(net).made, 5 * ONE) && near(flowOf(net).wanted, 2.5));
    assert.equal(manaShare(a, RUNE), 1, `without ${out}`);
    a.setWear(HALLS.find((id) => id !== out)!, 60);
    a.setMana(CHARGER, 400); // (full, it wants nothing: four are short of the circle's own draw)
    assert.ok(manaShare(a, RUNE) < 1, `without ${out} and one more`);
  }
});

test("a full charger on the circle's line gives none of its mana back to it", () => {
  const a = currentArea(newWorld());
  for (const p of worn(a)) if (isManaLine(p.kind) && propTile(p).tx <= 21 && propTile(p).ty > 21) a.setWear(p.id, 0);
  for (const id of ["w.collector_cracked@19,32", "w.collector_broken@16,58"]) a.setWear(id, 60);
  a.setMana(CHARGER, 200);
  assert.equal(manaWorks(a).parts.get(RUNE)!.net, manaWorks(a).parts.get(CHARGER)!.net);
  stepMana(a, 60);
  assert.deepEqual([manaShare(a, RUNE), a.prop(CHARGER)!.mana], [0, 200]);
});

test("every line is laid on floor, from piece to piece and door to door: none runs through stone", () => {
  const a = currentArea(newWorld()), net = manaWorks(a);
  assert.ok(net.lines.size > 150);
  for (const { prop, ways } of net.lines.values()) {
    const { tx, ty } = propTile(prop), i = ty * a.w + tx;
    assert.ok(a.base.plan[i] === T.FLOOR || a.base.plan[i] === T.LOCKED, `${prop.id} was laid in stone`);
    assert.ok(([T.FLOOR, T.RUBBLE, T.LOCKED] as number[]).includes(a.tile(tx, ty)), `${prop.id} lies in the open, or under a fall`);
    assert.ok(ways, `${prop.id} joins nothing`);
  }
});

test("clearing the gallery's fall alone brings a trickle to the ring round the reserve: a damaged collector in the garden still works, and its line is whole but for the breaks", () => {
  const a = currentArea(newWorld()), garden = () => collectors(a).find((c) => c.prop.id === "w.collector_cracked@58,8")!;
  const ring = () => lineAt(a, 23, 10);
  assert.ok(!ring().live && garden().net !== ring().net);
  for (let x = 34; x <= 37; x++) for (const y of [9, 10]) if (a.tile(x, y) === T.RUBBLE) a.setTile(x, y, T.FLOOR);
  assert.ok(ring().live && garden().net === ring().net);
  assert.ok(near(ring().net!.made, 0.4 * ONE), "as much of it as is left");
  assert.notEqual(reserve(a), ring().net, "and the reserve is still cut off");
  // and it stops again if a piece between them goes
  const piece = lineAt(a, 40, 9);
  assert.ok(!isBroken(piece.prop) && piece.live && !piece.net!.strong, "a trickle, in what a damaged collector feeds");
  a.removeProp(piece.prop.id);
  assert.ok(!ring().live);
});

test("with everything cleared and mended all of it is one works: eight collectors run the circle and the charger, and the rest goes into the reserve", () => {
  const a = currentArea(newWorld());
  clear(a);
  mendAll(a);
  const works = manaWorks(a), net = reserve(a), f = flowOf(net);
  assert.ok(works.nets.length === 1 && net.makers.length === 8 && net.stores.length === crystals(a).length);
  assert.deepEqual(net.users.map((u) => u.prop.id).sort(), [RUNE, CHARGER].sort());
  assert.ok(near(f.made, 8 * ONE) && f.holds === net.stores.length * WHOLE);
  for (const l of works.lines.values()) assert.ok(l.sound && l.live && l.net === net && net.strong, `${l.prop.id} carries mana`);
  // (the charger is full, for what is left of it)
  assert.ok(near(f.wanted, 2.1) && near(f.gain, 1.9), `the reserve gains ${f.gain} a second`);
  stepMana(a, 100);
  assert.ok(Math.abs(stored(a) - 744 - 190) < 1e-6);
  // it runs one way: following the flow from any piece never comes back to it
  for (const l of works.lines.values()) assert.ok(l.flow && !(l.flow & ~l.ways), `${l.prop.id} sends it on`);
  const next = new Map([...works.lines.values()].map((l) => {
    const t = propTile(l.prop);
    return [l, WAYS.filter((w) => l.flow & w.bit).map((w) => lineAt(a, t.tx + w.dx, t.ty + w.dy)).filter(Boolean)] as const;
  }));
  const state = new Map<object, number>();
  const visit = (l: Parameters<typeof next.get>[0]): void => { state.set(l, 1); for (const n of next.get(l)!) { assert.notEqual(state.get(n), 1, `${n.prop.id} runs back on itself`); if (!state.has(n)) visit(n); } state.set(l, 2); };
  for (const l of works.lines.values()) if (!state.has(l)) visit(l);
});

test("a fall on a line stops it, and digging the fall out lets it run again", () => {
  const a = currentArea(newWorld());
  clear(a);
  mendAll(a);
  const full = reserve(a).made;
  a.setTile(30, 9, T.RUBBLE); // on the gallery's line: all of it is a loop now, so the other way round still carries
  assert.ok(near(reserve(a).made, full));
  a.setTile(30, 9, T.FLOOR);
  a.setWear("w.conduit@50,13", 36); // without that way, the gallery is the only one to the garden
  a.setTile(30, 9, T.RUBBLE);
  const cut = reserve(a).made;
  assert.ok(cut > 0 && cut < full, `${cut} of ${full}`);
  a.setTile(30, 9, T.FLOOR);
  assert.ok(near(reserve(a).made, full));
});

// ------------------------------------------------------------------ what a golem that knows nothing of it sees
test("until the golem knows how mana is led there is no sign of it in the build menu or in golem vision, and no plan for it can be laid", () => {
  const w = newWorld(), pl = player(w), a = currentArea(w);
  frame(w);
  const ids = Object.keys(RECIPES).filter((id) => RECIPES[id].fixture);
  assert.deepEqual(ids.sort(), ["collector", "conduit", "manacrystal"]);
  assert.ok(!catalogEntries(w, pl).some((e) => ids.includes(e.id)));
  const seen = visionTargets(w, a).filter((t) => KINDS.includes(a.prop(t.id)?.kind ?? ""));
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
    const parts = KINDS.flatMap((k) => [...a.propsOfKind(k)]);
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
  assert.equal(worn(a).length, 0);
  assert.ok(near(reserve(a).made, 8 * ONE));
  // and it is all there after a save, what is in the crystals too
  const b = currentArea(roundTrip(w));
  assert.deepEqual([flowOf(reserve(b)), stored(b), manaWorks(b).lines.size], [flowOf(reserve(a)), stored(a), manaWorks(a).lines.size]);
  assert.deepEqual(serialize(roundTrip(w)).areas, serialize(w).areas);
});

test("damage tells at once: a line stops as it breaks, a crystal holds less with every blow and spills what no longer fits, and a repair makes room and no more", () => {
  const { w, a } = knowing();
  clear(a); mendAll(a);
  a.setWear("w.conduit@21,17", 36); // (one way round the loop, so that one piece can cut it)
  const full = flowOf(reserve(a)), line = lineAt(a, 30, 9).prop, stone = a.prop("w.manacrystal@15,9.95")!;
  hurtBuildable(w, a, line, 30);
  assert.ok(near(reserve(a).made, full.made), "at 25% it still carries all of it");
  hurtBuildable(w, a, line, 4);
  assert.ok(isBroken(line) && reserve(a).made < full.made, "at 15% it has parted, and the east side is cut off");
  a.setWear(line.id, 0);
  assert.ok(near(reserve(a).made, full.made));
  a.setMana(stone.id, 200);
  hurtBuildable(w, a, stone, 40);
  assert.ok(near(flowOf(reserve(a)).holds, full.holds - WHOLE / 2) && stone.mana === WHOLE / 2);
  hurtBuildable(w, a, stone, 40);
  assert.ok(near(flowOf(reserve(a)).holds, full.holds - WHOLE) && a.prop(stone.id) && !stone.mana, "it stands there at nothing, and holds nothing");
  a.setWear(stone.id, 0);
  assert.ok(near(flowOf(reserve(a)).holds, full.holds) && !stone.mana);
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
test("a collector built beside a line raises what the works make; one off the line does once a line is led to it; taken apart, it stops", () => {
  const { w, pl, a } = knowing();
  pl.gear.back = "basket";
  clear(a);
  mendAll(a);
  const made = () => reserve(a).made, before = made(), one = ONE;
  const set = (recipe: string, tx: number, ty: number) => { const o = orderBlueprint(w, pl, recipe, tx, ty); assert.ok(o.ok, `${recipe} at ${tx},${ty}: ${!o.ok && o.reason}`); workOn(w, o.prop); };
  // in the gallery, by its line, and in the stores by the one that goes south
  set("collector", 39, 10);
  assert.ok(near(made(), before + one));
  set("collector", 49, 13);
  assert.ok(near(made(), before + 2 * one));
  // two tiles off it: nothing, until the line is brought to it
  set("collector", 48, 15);
  assert.ok(near(made(), before + 2 * one), "too far off");
  set("conduit", 49, 15);
  assert.ok(near(made(), before + 3 * one), "a piece of line between them");
  // what was built can be taken apart again, for all it cost
  const mine = a.props.find((p) => p.dyn && p.kind === "collector" && propTile(p).tx === 39)!;
  assert.deepEqual(salvageOf(mine), RECIPES.collector.cost);
  takeApart(w, mine.id);
  assert.ok(near(made(), before + 2 * one));
  // what came with the place cannot
  assert.ok(![...manaWorks(a).lines.values()].some((l) => !l.prop.dyn && isDeconstructable(l.prop)));
});

test("lines are laid in a row by dragging, never on stone, and a new crystal joins the clump it stands by", () => {
  const { w, pl, a } = knowing();
  clear(a);
  assert.ok(RECIPES.conduit.row, "a drag lays them (screens/build.ts)");
  assert.deepEqual(placement(w, pl, a, "conduit", 3, 10), { ok: false, reason: "solid" });
  const n = crystals(a).length, holds = total(reserve(a).stores, "holds");
  a.addProp("manacrystal", 21 * TS + 8, 12 * TS + 14); // on the cradle, in an empty socket
  const c = crystals(a).find((x) => x.prop.dyn)!;
  assert.equal(crystals(a).length, n + 1);
  assert.ok(c.net === reserve(a) && c.near > 0, "in the clump");
  assert.ok(near(total(reserve(a).stores, "holds"), holds + WHOLE));
  const lone = a.addProp("manacrystal", 60 * TS + 8, 60 * TS + 14); // off on its own, with no line to it
  assert.equal(manaReading(a, lone.id)!.net, null);
  assert.equal(reserve(a).stores.length, n + 1, "one that no line comes to is no part of the reserve");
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
  assert.equal(look(lit) & 15, manaWorks(a).lines.get(lit.id)!.ways);
  // the clump: small at the edge, tall in the middle, leaning out to either side
  const stones = crystals(a).map((c) => c.prop), mid = stones.reduce((n, p) => n + p.x, 0) / stones.length;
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

test("a line under a fall still shows its light, though nothing passes", () => {
  const a = currentArea(newWorld());
  clear(a);
  mendAll(a);
  const l = [...manaWorks(a).lines.values()].find((n) => n.live && n.ways === (1 | 4))!;
  const { tx, ty } = propTile(l.prop);
  a.setTile(tx, ty, T.RUBBLE);
  const buried = manaWorks(a).lines.get(l.prop.id)!;
  assert.equal(buried.live, false, "it passes nothing");
  assert.ok(manaLook(a, l.prop, 0)! & 16, "and is drawn lit");
});
