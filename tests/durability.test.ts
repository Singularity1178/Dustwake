// Hit points of buildables (docs/sim/durability.md): damage and what it comes to (broken, or gone), what a broken thing
// refuses, repairing it by hand, the golem's blows, how it looks (real pixels: tests/support/rasterCanvas.ts), and saves,
// those from when a damaged thing was a kind of its own (v56) too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installRasterCanvas } from "./support/rasterCanvas";
installRasterCanvas();
import { RECIPES } from "../src/game/content/build";
import { PUNCH } from "../src/game/content/combat";
import { BROKEN_UNDER, DURABILITY, REPAIR, damageAt, hpLeft, hpPercent, hpShare, isBroken, isDamaged, maxHpOf } from "../src/game/content/durability";
import { SLAM_RADIUS } from "../src/game/content/tasks";
import { T, TS } from "../src/game/content/tiles";
import { MISSING, PATTERNS, WEAR_STAGES, damagedSprite, missingShare, patternOf, propArt } from "../src/game/art/damage";
import { PROP_ART, propSprite } from "../src/game/art/props";
import { REPAIR_TEXT, hurtBuildable, isRepairing, orderRepair, strokesLeft } from "../src/game/sim/durability";
import { interactables } from "../src/game/sim/interact";
import { orderCraft } from "../src/game/sim/crafting";
import { moveStorageSlot } from "../src/game/sim/commands";
import { addItems, countItem } from "../src/game/sim/inventory";
import { currentArea, player, type World } from "../src/game/world/world";
import { asV60Layout, deserialize, migrate, serialize } from "../src/game/world/save";
import type { PropInst } from "../src/game/world/area";
import type { Sprite } from "../src/game/util";
import { DT, events, finishWork, frame, frames, newWorld, slamDown, useOn, propItem } from "./helpers";
import { PX, PY } from "./support/dungeon";

const json = <V>(v: V): V => JSON.parse(JSON.stringify(v));
const reload = (w: World) => deserialize(json(serialize(w)));
/** The golem alone in the dungeon, with one thing of a kind just east of it. */
function beside(kind: string, dx = 20) {
  const w = newWorld(), pl = player(w), a = currentArea(w);
  frame(w);
  w.actors = w.actors.filter((b) => b.id === pl.id);
  const p = a.addProp(kind, pl.x + dx, pl.y);
  events(w);
  return { w, pl, a, p };
}
const said = (w: World) => events(w).flatMap((e) => (e.t === "message" ? [e.text] : []));

// ------------------------------------------------------------------ the numbers
test("everything that can be built has hit points, and a broken look of its own only where the thing breaks", () => {
  for (const r of Object.values(RECIPES)) assert.ok(maxHpOf(r.prop) > 0, r.prop);
  for (const [k, d] of Object.entries(DURABILITY)) if (d.brokenArt) { assert.equal(d.end, "breaks", k); assert.ok(PROP_ART[d.brokenArt], k); }
  assert.equal(DURABILITY.workbench.end, "breaks"); assert.equal(DURABILITY.chair.end, "destroyed");
});

test("broken is under 20% and not a hair more; what is shown is never kinder than what is so", () => {
  const at = (kind: string, left: number) => ({ kind, dmg: maxHpOf(kind) - left });
  assert.ok(!isBroken(at("workbench", 20)) && isBroken(at("workbench", 19.9)) && isBroken(at("workbench", 0)));
  assert.equal(hpPercent(at("workbench", 19.9)), 19); assert.equal(hpPercent(at("workbench", 99.9)), 99); assert.equal(hpPercent(at("workbench", 20)), 20);
  assert.ok(!isBroken(at("chair", 1)), "a chair is never broken: it is there, or it is not");
  for (const k of Object.keys(DURABILITY)) for (const s of [0, 0.2, 0.35, 1]) assert.ok(Math.abs(hpShare({ kind: k, dmg: damageAt(k, s) }) - s) < 1e-9);
  assert.equal(hpShare({ kind: "statue", dmg: 999 }), 1, "a thing without hit points is always whole");
});

// ------------------------------------------------------------------ damage
test("a workbench goes from damaged to broken and stays; a chair is gone at nothing", () => {
  const { w, a, p } = beside("workbench");
  assert.equal(hurtBuildable(w, a, p, 80), "held");
  assert.ok(isDamaged(p) && !isBroken(p));
  assert.equal(hurtBuildable(w, a, p, 1), "broke");
  assert.equal(hurtBuildable(w, a, p, 500), "held", "broken already");
  assert.ok(a.prop(p.id)); assert.equal(hpLeft(p), 0);
  assert.deepEqual(events(w).flatMap((e) => (e.t === "buildableHurt" ? [e.result] : [])), ["held", "broke", "held"]);
  const c = a.addProp("chair", p.x, p.y + 32);
  assert.equal(hurtBuildable(w, a, c, 29), "held"); assert.ok(a.prop(c.id));
  assert.equal(hurtBuildable(w, a, c, 1), "destroyed"); assert.equal(a.prop(c.id), undefined);
  assert.equal(hurtBuildable(w, a, c, 1), null, "there is no hurting it now");
  assert.equal(hurtBuildable(w, a, a.addProp("statue", p.x, p.y + 64), 50), null);
});

test("what lay on a table that is destroyed is on the ground; what is in a chest that breaks stays in it, out of reach until it is repaired", () => {
  const { w, pl, a, p } = beside("table");
  p.item = "chisel";
  const lay = a.loose.length;
  assert.equal(hurtBuildable(w, a, p, 60), "destroyed");
  assert.deepEqual(a.loose.slice(lay).map((l) => l.item), ["chisel"]);
  const c = a.addProp("storage_chest", pl.x + 18, pl.y);
  addItems(w, pl, "planks", 5);
  const slot = pl.inventory.findIndex((s) => s?.item === "planks");
  moveStorageSlot(w, pl, c.id, "store", slot, 5);
  assert.equal(countItem(pl, "planks"), 0);
  hurtBuildable(w, a, c, 140);
  const in_ = () => a.prop(c.id)!.inventory!.reduce((n, s) => n + (s?.n ?? 0), 0);
  assert.ok(isBroken(c)); assert.equal(in_(), 5);
  moveStorageSlot(w, pl, c.id, "take", 0, 5);
  assert.equal(countItem(pl, "planks"), 0); assert.equal(in_(), 5);
  a.setWear(c.id, 0);
  moveStorageSlot(w, pl, c.id, "take", 0, 5);
  assert.equal(countItem(pl, "planks"), 5);
});

test("a broken bench makes nothing, and E on it says so; at 20% it works again", () => {
  const { w, pl, a, p } = beside("workbench", 18);
  addItems(w, pl, "wood", 10);
  hurtBuildable(w, a, p, 90);
  assert.equal(interactables(a).find((i) => i.propId === p.id)?.kind, "broken");
  assert.equal(orderCraft(w, pl, "crafting", "planks", p.id), false);
  events(w);
  useOn(w, propItem(w, p.id));
  assert.ok(!events(w).some((e) => e.t === "openStation"));
  a.setWear(p.id, 80);
  assert.notEqual(interactables(a).find((i) => i.propId === p.id)?.kind, "broken");
  assert.ok(orderCraft(w, pl, "crafting", "planks", p.id));
});

// ------------------------------------------------------------------ the golem's blows
test("a punch hurts the one buildable before it and no other; a slam all round it, lines in the floor too", () => {
  const { w, pl, a, p } = beside("chair", 18), behind = a.addProp("chair", pl.x - 18, pl.y), line = a.addProp("conduit", pl.x + 18, pl.y + 8);
  frame(w, { ix: 0, iy: 0, use: false, attack: true, aim: { x: 1, y: 0 } });
  frames(w, Math.ceil(PUNCH.hit / DT) + 2);
  assert.ok(p.dmg > 0); assert.equal(behind.dmg, 0); assert.equal(line.dmg, 0, "nobody punches the floor");
  assert.ok(SLAM_RADIUS > 0);
  slamDown(w);
  assert.ok(line.dmg > 0);
  // and it comes to pieces under enough of them
  for (let i = 0; i < 12 && a.prop(p.id); i++) { frame(w, { ix: 0, iy: 0, use: false, attack: true, aim: { x: 1, y: 0 } }); frames(w, 60); }
  assert.equal(a.prop(p.id), undefined);
});

// ------------------------------------------------------------------ repair
test("repairing costs nothing, goes on until the thing is whole, and tells when it can be used again", () => {
  const { w, pl, a, p } = beside("forge");
  hurtBuildable(w, a, p, 200);
  const pack = JSON.stringify(pl.inventory), n = strokesLeft(p);
  assert.equal(n, Math.round(1 / REPAIR.share));
  events(w);
  assert.ok(orderRepair(w, pl, p.id));
  assert.ok(isRepairing(pl));
  finishWork(w);
  assert.equal(p.dmg, 0); assert.equal(JSON.stringify(pl.inventory), pack);
  const strokes = events(w).filter((e) => e.t === "buildableRepaired") as { works: boolean; done: boolean }[];
  assert.equal(strokes.length, n);
  assert.deepEqual(strokes.map((e) => e.works).indexOf(true), Math.round(BROKEN_UNDER / REPAIR.share) - 1, "the stroke that brings it to 20%");
  assert.deepEqual(strokes.map((e) => e.done), strokes.map((_, i) => i === n - 1));
  assert.ok(!orderRepair(w, pl, p.id)); assert.deepEqual(said(w), [REPAIR_TEXT.whole]);
});

test("walking off leaves it as far as it has got; from across the room, or under a fall, it cannot be begun", () => {
  const { w, pl, a, p } = beside("workbench");
  hurtBuildable(w, a, p, 100);
  assert.ok(orderRepair(w, pl, p.id));
  frames(w, Math.ceil((REPAIR.dur * 3.5) / DT));
  const got = p.dmg;
  assert.ok(got < 100 && got > 0);
  frames(w, 10, { ix: -1, iy: 0, use: false });
  assert.ok(!isRepairing(pl)); assert.equal(p.dmg, got);
  events(w);
  const far = { x: pl.x, y: pl.y };
  pl.x = p.x - 5 * TS;
  assert.ok(!orderRepair(w, pl, p.id)); assert.deepEqual(said(w), [REPAIR_TEXT.far]);
  Object.assign(pl, far);
  a.setTile(Math.floor(p.x / TS), Math.floor((p.y - 1) / TS), T.RUBBLE);
  assert.ok(!orderRepair(w, pl, p.id)); assert.deepEqual(said(w), [REPAIR_TEXT.buried]);
});

// ------------------------------------------------------------------ how it looks
const solid = (s: Sprite) => { const d = s.a.getContext("2d")!.getImageData(0, 0, s.w, s.h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] >= 200) n++; return n; };
const light = (s: Sprite) => { const d = s.e.getContext("2d")!.getImageData(0, 0, s.w, s.h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] + d[i + 1] + d[i + 2]) n++; return n; };

test("less is missing than is lost, more the more is lost; a thing that breaks looks sound until it does, and then plainly is not", () => {
  for (const k of Object.keys(DURABILITY)) {
    let last = -1;
    for (let i = 100; i >= 0; i--) {
      const m = missingShare(k, i / 100);
      assert.ok(m >= last && m <= Math.max(0, 1 - i / 100), `${k} at ${i}%`);
      last = m;
    }
  }
  assert.ok(Math.abs(missingShare("chair", 0.3) - 0.7 * MISSING.GONE) < 1e-9 && missingShare("chair", 0.3) < 0.35, "70% lost, not a third missing");
  assert.ok(missingShare("workbench", 0.2) <= 0.2 && missingShare("workbench", 0.19) - missingShare("workbench", 0.2) > 0.12, "the step to broken");
});

// (a little more than meant can go: scraps left hanging in the air go too)
test("the pixels really go: about the share meant, for every kind, the light with them, and never one that comes back as it gets worse", () => {
  for (const [k, d] of Object.entries(DURABILITY)) {
    const whole = propSprite(k, 0, false)!, all = solid(whole);
    assert.equal(damagedSprite(k, 0, false, 1), whole, k);
    for (let pat = 0; pat < PATTERNS; pat++) {
      let last = all;
      for (let i = WEAR_STAGES - 1; i >= 1; i--) {
        const left = i / WEAR_STAGES, s = damagedSprite(k, 0, false, left, pat)!, broken = d.end === "breaks" && left < BROKEN_UNDER;
        if (broken && d.brokenArt) { assert.equal(s, propSprite(d.brokenArt, 0, false), k); continue; }
        const n = solid(s), missing = 1 - n / all;
        assert.ok(n <= last, `${k} at ${left}`); last = n;
        assert.ok(missing >= missingShare(k, left) - 0.02 && missing <= missingShare(k, left) + 0.08, `${k} at ${left}: ${missing.toFixed(2)} missing, ${missingShare(k, left).toFixed(2)} meant`);
        if (broken) assert.equal(light(s), 0, `${k}: broken, it is dark`);
        assert.equal(damagedSprite(k, 0, false, left, pat), s, "made once");
      }
    }
  }
});

test("a prop is drawn as it is: whole, damaged its own way, broken", () => {
  const { a, p } = beside("chair");
  assert.equal(propArt(p, 0, false), propSprite("chair", 0, false));
  a.setWear(p.id, 15);
  assert.equal(propArt(p, 0, false), damagedSprite("chair", 0, false, 0.5, patternOf(p.id)));
  assert.ok(new Set(["a1", "a2", "a3", "a4", "a5", "a6"].map(patternOf)).size > 1);
});

// ------------------------------------------------------------------ the dungeon and saves
test("the dungeon stands as twenty years have left it: some of it damaged, some broken, and none of that is in a new save", () => {
  const w = newWorld(), a = currentArea(w), bad = a.props.filter(isDamaged);
  for (const k of ["workbench", "banner", "brazier", "torch", "table", "chair", "collector", "manacrystal", "conduit", "manacharger"]) assert.ok(bad.some((p) => p.kind === k), k);
  assert.ok(!isBroken(a.prop("workbench@13.5,37")!), "the only workbench works");
  for (const p of a.props) assert.ok(!(p.kind in DURABILITY) || hpLeft(p) > 0, p.id);
  assert.equal(Object.keys(serialize(w).areas.dungeon.props).length, 0);
});

test("damage and repairs are kept in a save, of what was built and of what was always there", () => {
  const { w, a, p } = beside("forge");
  hurtBuildable(w, a, p, 50);
  const bench = a.prop("workbench@13.5,37")!, banner = a.props.find((q) => q.kind === "banner" && isDamaged(q))!;
  a.setWear(bench.id, 0); hurtBuildable(w, a, banner, 1);
  const b = currentArea(reload(w));
  const same = (q: PropInst) => assert.equal(b.prop(q.id)!.dmg, q.dmg, q.id);
  same(p); same(bench); same(banner);
  assert.deepEqual(serialize(reload(w)).areas, serialize(w).areas);
});

test("save v56: what was a cracked or broken kind is the one kind, damaged; a mend half laid is the damaged thing again, and what was brought to it lies beside it", () => {
  const w = newWorld(), a = currentArea(w), pl = player(w), s = asV60Layout(json(serialize(w)));
  s.version = 56;
  const d = s.areas.dungeon, x = pl.x - PX + 32, y = pl.y - PY, c = a.prop("w.collector_broken@17,43")!;
  d.propsRemoved = [...(d.propsRemoved ?? []), "w.collector_broken@17,43"];
  d.propsAdded = [
    { id: "p1", kind: "collector_cracked", x, y, v: 0 },
    { id: "p2", kind: "blueprint", recipe: "collector", over: "collector_broken", x: c.x - PX, y: c.y - PY, v: 0, placed: [{ item: "cut_stone", n: 2 }, { item: "slime_gel", n: 2 }] },
  ];
  const b = currentArea(deserialize(migrate(s)));
  assert.deepEqual([b.prop("p1")!.kind, hpPercent(b.prop("p1")!)], ["collector", 40]);
  assert.equal(b.prop("p2")!.kind, "collector"); assert.ok(isBroken(b.prop("p2")!));
  assert.deepEqual(b.loose.filter((l) => l.dyn).map((l) => [l.item, l.n ?? 1]), [["slime_gel", 2]]);
});
