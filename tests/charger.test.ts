// The artificery's mana charger and core bench (docs/sim/mana.md): what the charger holds and gains, what a golem can take
// from it and put in it, that the workshop's own collector feeds it while the way to the reserve stays broken, its screen,
// that both can be walked up to, and saves from before either stood there (v54). Cores: tests/crafting.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { MANA } from "../src/game/content/mana";
import { hpShare, isBroken } from "../src/game/content/durability";
import { hurtBuildable, orderRepair } from "../src/game/sim/durability";
import { ENERGY } from "../src/game/content/energy";
import { propReach } from "../src/game/content/props";
import { TS } from "../src/game/content/tiles";
import { chargerState, useCharger } from "../src/game/sim/charger";
import { manaOf } from "../src/game/sim/energy";
import { manaReading, manaWorks, stepMana } from "../src/game/sim/mana";
import { isDeconstructable, propTile } from "../src/game/sim/build";
import { orderCraft } from "../src/game/sim/crafting";
import { addItems, countItem } from "../src/game/sim/inventory";
import { findPath } from "../src/game/sim/navigation";
import { findTarget } from "../src/game/sim/interact";
import { CHARGE_BUTTONS, CHARGE_STEP, ChargerUi } from "../src/game/screens/charger";
import { currentArea, makeActor, player, type World } from "../src/game/world/world";
import { asV60Layout, deserialize, migrate, serialize } from "../src/game/world/save";
import { events, finishWork, frame, frames, giveEnergy, newWorld } from "./helpers";
import { captureText, screenHost } from "./support/screenHost";
import { DX, DY, PX, PY } from "./support/dungeon";

const CHARGER = "w.manacharger_cracked@10,65", BENCH = "w.corebench@12.5,65", COLLECTOR = "w.collector_broken@16,58";
const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const json = <V>(v: V): V => JSON.parse(JSON.stringify(v));
const reload = (w: World) => deserialize(json(serialize(w)));
/** A new game, with the golem standing on the workshop floor before the charger. */
function atCharger(mana = 0) {
  const w = newWorld(), pl = player(w), a = currentArea(w);
  frame(w);
  w.actors = w.actors.filter((b) => b.id === pl.id);
  const p = a.prop(CHARGER)!;
  Object.assign(pl, { x: p.x, y: p.y - 12, vx: 0, vy: 0, facing: "down" });
  giveEnergy(pl, mana);
  events(w);
  return { w, pl, a, p, held: () => chargerState(a, a.prop(CHARGER))!.mana };
}

test("in a new game the damaged charger is full: half of what a whole one does, 200 energy, and nothing about it to save", () => {
  const { w, a, p } = atCharger();
  assert.deepEqual(MANA.manacharger, { draws: 0.4, holds: 400 });
  assert.equal(hpShare(p), 0.5);
  assert.deepEqual(chargerState(a, p), { mana: 200, holds: 200, rate: 0 });
  assert.equal(serialize(w).areas.dungeon.props[CHARGER], undefined);
  assert.equal(chargerState(a, a.prop(BENCH)), null, "a bench is no charger");
  assert.ok(!isDeconstructable(p) && !isDeconstructable(currentArea(w).prop(BENCH)!), "neither can be taken apart");
});

test("the golem takes energy and puts it back: as much as the one has and the other has room for, and none is lost", () => {
  const { w, pl, held } = atCharger(30);
  const sum = () => manaOf(pl) + held(), all = sum();
  assert.equal(useCharger(w, pl, CHARGER, "take", 10), "ok");
  assert.deepEqual([manaOf(pl), held()], [40, 190]);
  assert.equal(useCharger(w, pl, CHARGER, "take"), "ok");
  assert.deepEqual([manaOf(pl), held()], [ENERGY.max, 130], "no more than the core holds");
  assert.equal(useCharger(w, pl, CHARGER, "take"), "coreFull");
  assert.equal(useCharger(w, pl, CHARGER, "give", 25), "ok");
  assert.deepEqual([manaOf(pl), held()], [75, 155]);
  assert.equal(useCharger(w, pl, CHARGER, "give"), "ok");
  assert.deepEqual([manaOf(pl), held()], [30, 200], "no more than the charger holds: the rest stays in the core");
  assert.equal(useCharger(w, pl, CHARGER, "give"), "chargerFull");
  near(sum(), all);
  // emptied by three visits
  for (let i = 0; i < 3; i++) { giveEnergy(pl, 0); useCharger(w, pl, CHARGER, "take"); }
  assert.equal(held(), 0);
  giveEnergy(pl, 0);
  assert.equal(useCharger(w, pl, CHARGER, "take"), "chargerEmpty");
  assert.equal(useCharger(w, pl, CHARGER, "give"), "coreEmpty");
});

test("it is refused from across the room, to a body with no store of its own, and once the charger is gone", () => {
  const { w, pl, a, held } = atCharger(10);
  const hand = makeActor("hand", "worker_golem", a.id, pl.x, pl.y);
  w.actors.push(hand);
  assert.equal(useCharger(w, hand, CHARGER, "take"), "noCore");
  pl.y -= 5 * TS;
  assert.equal(useCharger(w, pl, CHARGER, "take"), "gone");
  assert.deepEqual([manaOf(pl), held()], [10, 200]);
  a.removeProp(CHARGER);
  assert.equal(useCharger(w, pl, CHARGER, "take"), "gone");
});

test("it draws 0.2 a second off its line until it is full, whether or not anybody is there, and a save keeps what is in it", () => {
  const { w, pl, a, held } = atCharger();
  useCharger(w, pl, CHARGER, "take");
  const s = chargerState(a, a.prop(CHARGER))!;
  assert.equal(s.mana, 100); near(s.rate, 0.2);
  const t = w.time;
  frames(w, 600);
  near(held(), 100 + 0.2 * (w.time - t));
  assert.ok(w.time - t > 9.9);
  const w2 = reload(w), b = currentArea(w2), again = () => chargerState(b, b.prop(CHARGER))!;
  near(again().mana, held());
  assert.deepEqual(serialize(w2).areas, serialize(w).areas);
  stepMana(b, 100);
  near(again().mana, held() + 20);
  stepMana(b, 10000);
  assert.deepEqual(again(), { mana: 200, holds: 200, rate: 0 });
});

test("the artificery's collector is on the line to the charger, and makes more than it can draw; the way from there to the rest is broken", () => {
  const a = currentArea(newWorld()), works = manaWorks(a), c = works.parts.get(COLLECTOR)!, ch = works.parts.get(CHARGER)!;
  assert.equal(c.makes, 0.5);
  assert.deepEqual([c.net!.makers, c.net!.users, c.net!.stores], [[c], [ch], []], "the two of them, and nothing else");
  assert.ok(c.makes >= MANA.manacharger.draws!, "one collector keeps up with a whole charger");
  assert.ok(isBroken(a.prop("w.conduit_broken@18,60")!));
  // follow the light from the tee under the collector: it ends at the charger
  const at = (x: number, y: number) => [...manaWorks(a).lines.values()].find((l) => { const t = propTile(l.prop); return t.tx === x + DX && t.ty === y + DY; })!;
  let x = 16, y = 60;
  for (let i = 0; i < 20 && !(x === 10 && y === 65); i++) {
    const l = at(x, y);
    assert.ok(l?.live && l.net === c.net && l.net!.strong, `${x},${y}`);
    if (x > 10) { assert.ok(l.flow & 8, `${x},${y} runs west`); x--; } else { assert.equal(l.flow, 4, `${x},${y} runs south`); y++; }
  }
  assert.deepEqual([x, y], [10, 65]);
  assert.ok(!at(19, 60).live, "nothing past the break");
  // with the break mended it is all one line with the corridor's
  a.setWear("w.conduit_broken@18,60", 0);
  assert.ok(at(19, 60).live && at(19, 60).net === manaWorks(a).parts.get(CHARGER)!.net);
});

test("it runs on what its line gives it: cut off it gains nothing and keeps what it has; damaged, the collector gives less", () => {
  const { w, pl, a, held } = atCharger();
  useCharger(w, pl, CHARGER, "take");
  a.setWear(COLLECTOR, 60 * 0.7); // (30% of it left: 0.15 a second, for a charger that wants 0.2)
  near(chargerState(a, a.prop(CHARGER))!.rate, 0.15);
  a.setWear(COLLECTOR, 0);
  const piece = [...manaWorks(a).lines.values()].find((l) => propTile(l.prop).tx === 10 + DX && propTile(l.prop).ty === 62 + DY)!.prop, max = 40;
  a.setWear(piece.id, max);
  assert.ok(isBroken(piece));
  assert.equal(chargerState(a, a.prop(CHARGER))!.rate, 0);
  frames(w, 120);
  assert.equal(held(), 100);
  assert.equal(manaReading(a, CHARGER)!.net!.made, 0, "the bit of line it still has leads nowhere");
  a.setWear(piece.id, 0);
  frames(w, 60);
  assert.ok(held() > 100.19);
});

test("both can be walked up to from where the game starts, and E uses each", () => {
  for (const [id, event] of [[CHARGER, "openCharger"], [BENCH, "openStation"]] as const) {
    const w = newWorld(), pl = player(w), a = currentArea(w), p = a.prop(id)!;
    frame(w);
    const way = findPath(w, pl, { x: p.x, y: p.y, range: propReach(p.kind) + 2 }, false);
    assert.ok(way?.length, `${id}: a way to it`);
    Object.assign(pl, way![way!.length - 1]);
    const dx = p.x - pl.x, dy = p.y - pl.y;
    pl.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
    assert.equal(findTarget(a, pl)?.propId, id);
    events(w);
    frame(w, { ix: 0, iy: 0, use: true });
    finishWork(w);
    const e = events(w).find((x) => x.t === event) as { prop?: string; station?: string } | undefined;
    assert.ok(e, `${id}: ${event}`);
    assert.equal(e!.prop, id);
  }
});

test("a golem core is cut with what the charger gives", () => {
  const { w, pl, a } = atCharger();
  addItems(w, pl, "chisel", 1); addItems(w, pl, "large_ruby", 1);
  const bench = a.prop(BENCH)!, stand = () => Object.assign(pl, { x: bench.x, y: bench.y - 14, facing: "down" });
  stand();
  assert.equal(orderCraft(w, pl, "cores", "ruby_core", BENCH), false, "not without energy");
  Object.assign(pl, { x: a.prop(CHARGER)!.x, y: a.prop(CHARGER)!.y - 12 });
  assert.equal(useCharger(w, pl, CHARGER, "take"), "ok");
  stand();
  assert.ok(orderCraft(w, pl, "cores", "ruby_core", BENCH));
  finishWork(w);
  assert.deepEqual([countItem(pl, "ruby_core"), countItem(pl, "large_ruby"), countItem(pl, "chisel")], [1, 0, 1]);
  near(manaOf(pl), 25, 0.2);
});

test("the screen shows both stores, and its buttons move energy between them", () => {
  const { w, pl, held } = atCharger();
  const h = screenHost(w), ui = new ChargerUi(h.host as never);
  ui.open(CHARGER);
  const words = () => captureText(() => ui.screen.render()).map((b) => b.text);
  assert.ok(words().includes("MANA CHARGER"));
  assert.ok(words().includes("200 / 200") && words().includes(`0 / ${ENERGY.max}`), words().join("|"));
  const press = (text: string) => ui.press(CHARGE_BUTTONS.findIndex((b) => b.text === text));
  assert.ok(press(`Take ${CHARGE_STEP}`)); assert.deepEqual([manaOf(pl), held()], [10, 190]);
  assert.ok(press("Fill my core")); assert.deepEqual([manaOf(pl), held()], [100, 100]);
  assert.ok(!press("Fill my core"), "nothing moves, and it says why");
  assert.ok(press(`Deposit ${CHARGE_STEP}`)); assert.deepEqual([manaOf(pl), held()], [90, 110]);
  assert.ok(press("Deposit all")); assert.deepEqual([manaOf(pl), held()], [0, 200]);
  assert.ok(words().includes("200 / 200"));
});

test("repaired, the charger holds and draws twice as much, with no energy given away; broken, it is of no use, and what it had no room for is lost", () => {
  const { w, pl, a, p, held } = atCharger();
  assert.ok(orderRepair(w, pl, CHARGER));
  finishWork(w);
  const now = chargerState(a, p)!;
  assert.equal(now.holds, 400);
  assert.ok(now.mana >= 200 && now.mana < 202, `${now.mana}: only what it drew meanwhile`);
  near(now.rate, 0.4);
  hurtBuildable(w, a, p, 75);
  assert.equal(chargerState(a, p)!.holds, 200); near(held(), 200);
  hurtBuildable(w, a, p, 60);
  assert.ok(isBroken(p));
  assert.equal(held(), 0);
  giveEnergy(pl, 50);
  assert.notEqual(useCharger(w, pl, CHARGER, "give"), "ok");
  assert.equal(manaOf(pl), 50);
  const b = currentArea(reload(w));
  assert.equal(chargerState(b, b.prop(CHARGER))!.mana, 0, "and a save makes no difference");
});

// ------------------------------------------------------------------ saves
/** A save of today as v54 wrote it: neither thing was there to be known of, and the collector stood broken. */
const v54 = (w: World) => ({ ...asV60Layout(json(serialize(w))), version: 54 }) as any;

test("save v54: the charger is there and full; a golem standing where it or the bench now is steps aside, within the room", () => {
  for (const id of [CHARGER, BENCH]) {
    const w = newWorld(), pl = player(w), box = currentArea(w).prop(id)!.box!;
    Object.assign(pl, { x: (box[0] + box[2]) / 2, y: box[3] - 2 });
    const up = deserialize(migrate(v54(w))), me = player(up);
    assert.ok(me.x + 5 <= box[0] || me.x - 5 >= box[2] || me.y <= box[1] || me.y - 5 >= box[3], `${me.x},${me.y} is clear of ${id}`);
    assert.ok(me.x > PX + 64 && me.x < PX + 272 && me.y > PY + 896 && me.y <= PY + 1056, "in the workshop still");
    assert.equal(chargerState(currentArea(up), currentArea(up).prop(CHARGER))!.mana, 200);
  }
  const w = newWorld(), pl = player(w), at = [pl.x, pl.y];
  const me = player(deserialize(migrate(v54(w))));
  assert.deepEqual([me.x, me.y], at, "anybody else stays where they were");
});

test("save v54: what the player built there stays and the new thing is left out; a collector already mended stays the player's own", () => {
  const w = newWorld(), a = currentArea(w), spot = a.prop(BENCH)!, x = spot.x, y = spot.y;
  a.removeProp(BENCH);
  const mine = a.addProp("chest", x, y);
  const c = a.prop(COLLECTOR)!, cx = c.x, cy = c.y;
  a.removeProp(COLLECTOR);
  const own = a.addProp("collector", cx, cy);
  const s = v54(w);
  s.areas.dungeon.propsRemoved = s.areas.dungeon.propsRemoved.filter((id: string) => id !== BENCH); // (not known of then)
  const b = currentArea(deserialize(migrate(s)));
  assert.ok(b.prop(mine.id)); assert.equal(b.prop(BENCH), undefined);
  assert.ok(b.prop(CHARGER), "the charger is in nobody's way");
  assert.ok(b.prop(own.id)); assert.equal(b.prop(COLLECTOR), undefined, "there is one collector there, not two");
});

test("save v57: a charger that had been used has in it what it had gained by then; one that had not is full for what is left of it", () => {
  const s = (over: object) => { const w = newWorld(); w.time = 100; const o = asV60Layout(json(serialize(w))); o.version = 57; o.areas.dungeon.props[CHARGER] = over; const up = deserialize(migrate(o)), a = currentArea(up); return chargerState(a, a.prop(CHARGER))!; };
  near(s({ charge: { mana: 50, at: 60 } }).mana, 50 + 0.2 * 40);
  near(s({ charge: { mana: 190, at: 0 } }).mana, 200);
  near(s({ dmg: 0 }).mana, 400);
  near(s({ dmg: 0, charge: { mana: 10, at: 90 } }).mana, 14);
  assert.equal(s({ dmg: 140 }).mana, 0, "broken");
});
