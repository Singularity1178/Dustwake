// Golem cores as a modular part (content/power.ts): the tiers, the cores cut from stones out of the deep, and the worker golem taking its core's look (hatch window, back vent, sparks, floor light) from whichever core
// is in it. How the socket itself works is in actorsStorage and rollout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { ACTORS } from "../src/game/content/actors";
import { CRAFT_RECIPES } from "../src/game/content/crafting";
import { ITEMS, ITEM_IDS, type ItemId } from "../src/game/content/items";
import { LODES } from "../src/game/content/geology";
import { POWER_CORES, coreLook } from "../src/game/content/power";
import { QUESTS } from "../src/game/content/quests";
import { ITEM_ART } from "../src/game/art/items";
import { Game } from "../src/game/game";
import { DebugUi } from "../src/game/screens/debug";
import { powered } from "../src/game/sim/actorStats";
import { fillMaterials, grantBuildKit, grantStoryKit, summonItem } from "../src/game/sim/debug";
import { countItem } from "../src/game/sim/inventory";
import { orderCoreSwap } from "../src/game/sim/commands";
import { coreCheck } from "../src/game/sim/power";
import { Pen } from "../src/game/util";
import { drawActor, workerInput } from "../src/game/view/actors";
import { coreRamp, drawWorker, workerPose, DEFAULT_CORE } from "../src/game/workerArt";
import { animPose, initWorkerAnim, stepWorkerAnim } from "../src/game/workerAnim";
import { actorById, player } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import { frame, newWorld } from "./helpers";
import { screenHost } from "./support/screenHost";
import { RCanvas } from "./support/uiSnapshot";
import { fixture, beside } from "./support/workerFixture";

const CORES = Object.keys(POWER_CORES) as ItemId[];
/** Every core but the ruby's: cut from a stone that is mined (content/geology.ts). */
const CUT: ItemId[] = CORES.filter((id) => id !== "ruby_core");
const FACINGS = ["down", "left", "up", "right"] as const;

/** One pass of a worker holding `core`, as pixels. */
function raster(core: ItemId | undefined, facing: (typeof FACINGS)[number], state: "off" | "work", emit: boolean) {
  const c = new RCanvas(32, 32);
  drawWorker(new Pen(c.getContext() as unknown as CanvasRenderingContext2D, emit), 16, 26, workerPose(state, { facing, phase: 0, moving: false, t: 0.3, hasCore: true, gem: coreLook(core) }));
  return c.data;
}
const changed = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
  const out: number[] = [];
  for (let i = 0; i < a.length; i += 4) if ([0, 1, 2, 3].some((k) => a[i + k] !== b[i + k])) out.push(i / 4);
  return out;
};

test("tiers: common stones 1, rare ones 2 (the ruby with them); every core runs a worker, none runs the guardian", () => {
  assert.deepEqual(Object.fromEntries(CORES.map((id) => [id, POWER_CORES[id]!.tier])), {
    ruby_core: 2, quartz_core: 1, garnet_core: 1, amethyst_core: 1, agate_core: 1, sapphire_core: 2, emerald_core: 2, diamond_core: 2,
  });
  assert.deepEqual([ACTORS.worker_golem.power!.tier, ACTORS.guardian.power!.tier], [1, 3]);
  const w = newWorld(), worker = actorById(w, "npc.worker.artificery")!, guardian = actorById(w, "npc.guardian")!;
  for (const id of CORES) {
    assert.deepEqual(coreCheck(worker, id), { accepts: true, sufficient: true }, id);
    assert.deepEqual(coreCheck(guardian, id), { accepts: true, sufficient: false }, id);
  }
});

test("the cores of the deep are earned: each is cut from its own stone, every stone is in the rock, and nothing hands one out", () => {
  assert.equal(CUT.length, CORES.length - 1);
  const isOne = (id: string | null | undefined) => CUT.includes(id as ItemId);
  for (const id of CUT) {
    const rows = CRAFT_RECIPES.filter((r) => r.output.item === id), gem = id.replace("_core", "") as ItemId;
    assert.equal(rows.length, 1, id);
    assert.deepEqual([rows[0].station, rows[0].inputs.map((i) => i.item), rows[0].tools], ["cores", [gem], ["chisel"]], id);
    assert.ok(Object.values(LODES).some((l) => l.gives.item === gem), `${gem} can be dug out of the rock`);
  }
  // a rare stone is a whole core on its own; a common one is not, but asks less of the golem
  const row = (id: ItemId) => CRAFT_RECIPES.find((r) => r.output.item === id)!;
  for (const id of CUT) assert.deepEqual([row(id).inputs[0].n, row(id).energy], POWER_CORES[id]!.tier === 2 ? [1, 75] : [2, 40], id);
  for (const r of CRAFT_RECIPES) assert.ok(!r.inputs.some((i) => isOne(i.item)), r.id);
  for (const q of QUESTS) assert.ok(!q.reward.items?.some((r) => isOne(r.item)), q.id);
  const w = newWorld(), saved = JSON.stringify(serialize(w));
  for (const id of CUT) assert.ok(!saved.includes(id), `${id} is nowhere in a new world`);
  const pl = player(w);
  grantStoryKit(w, pl); grantBuildKit(w, pl); fillMaterials(w, pl);
  for (const id of CUT) assert.equal(countItem(pl, id), 0, `${id}: no kit gives it`);
  const w2 = newWorld(), sh = screenHost(w2), ui = new DebugUi(sh.host);
  Object.assign(sh.host, { has: () => false }); ui.toggle();
  for (const id of CUT) {
    assert.ok(ui.select("item", id), `${id} is in the ITEMS tab`); sh.press("e");
    assert.equal(countItem(player(w2), id), 1, id);
  }
});

test("each core goes into the worker, powers it, survives a save, and comes back out; one can replace another", () => {
  for (const id of CORES) {
    const { w, pl, worker } = fixture();
    const swap = (item: ItemId | null) => { beside(w, worker); assert.ok(orderCoreSwap(w, pl, worker.id, item), `${id}: ${item}`); for (let i = 0; i < 90; i++) frame(w); };
    if (worker.powerCore) swap(null);
    summonItem(w, pl, id, 1);
    const had = countItem(pl, id);
    swap(id);
    assert.equal(worker.powerCore, id); assert.ok(powered(worker)); assert.equal(countItem(pl, id), had - 1);
    const back = actorById(deserialize(JSON.parse(JSON.stringify(serialize(w)))), worker.id)!;
    assert.equal(back.powerCore, id); assert.ok(powered(back));
    const other: ItemId = id === "quartz_core" ? "emerald_core" : "quartz_core";
    summonItem(w, pl, other, 1); swap(other);
    assert.equal(worker.powerCore, other); assert.equal(countItem(pl, id), had, "the replaced core is given back");
    swap(null);
    assert.equal(worker.powerCore, null); assert.ok(!powered(worker)); assert.equal(countItem(pl, other), 1);
  }
});

test("the core is its own part: another core changes only the core's pixels, and each core looks different", () => {
  assert.equal(DEFAULT_CORE, POWER_CORES.ruby_core!.look);
  for (const f of FACINGS) for (const state of ["off", "work"] as const) for (const emit of [false, true]) {
    const ruby = raster("ruby_core", f, state, emit);
    assert.deepEqual(changed(raster(undefined, f, state, emit), ruby), [], "no look given: the ruby's");
    const seen = new Set<string>();
    for (const id of CORES) {
      const px = raster(id, f, state, emit), diff = changed(px, ruby);
      seen.add(px.join());
      // unlit cores show in the hatch's window only, so nothing from behind and nothing in the glow pass
      if (id === "ruby_core" || (state === "off" && (emit || f === "up"))) assert.equal(diff.length, 0, `${id} ${f} ${state}`);
      else assert.ok(diff.length > 0 && diff.length <= 6, `${id} ${f} ${state}: ${diff.length} pixels, the window and the vent`);
    }
    if (state === "work") assert.equal(seen.size, CORES.length, `${f}: every core tells apart`);
  }
});

test("one colour is enough for a core's look; the ruby's hand-picked colours are used as given", () => {
  const r = coreRamp(POWER_CORES.ruby_core!.look);
  assert.deepEqual([r.c, r.hot, r.unlit, r.dark, r.light], [[255, 36, 66], [255, 160, 170], "#640f26", "#3a0c16", [1, 0.38, 0.34]]);
  const plain = coreRamp({ color: "#0080ff" });
  assert.deepEqual([plain.c, plain.hot, plain.unlit], [[0, 128, 255], [153, 204, 255], "#003366"]);
  assert.ok(plain.light.every((v) => v >= 0.3 && v <= 1)); assert.equal(plain.sparks.length, 3);
  assert.throws(() => coreRamp({ color: "blue" }), /#rgb/);
  for (const id of CUT) assert.deepEqual(Object.keys(POWER_CORES[id]!.look), ["color"], `${id}: a flat colour and nothing else`);
});

test("the icons of the cut cores: each its own stone in the ruby core's collar, and lit in the dark", () => {
  const icon = (id: ItemId, emit: boolean) => { const c = new RCanvas(16, 16); ITEM_ART[id](new Pen(c.getContext() as unknown as CanvasRenderingContext2D, emit)); return c.data; };
  const ruby = icon("ruby_core", false);
  const seen = new Set<string>([ruby.join()]);
  for (const id of CUT) {
    const px = icon(id, false), diff = changed(px, ruby);
    assert.ok(diff.length > 20, `${id}: the stone is its own`);
    assert.ok([0, 15, 240, 255].every((i) => px[i * 4 + 3] === ruby[i * 4 + 3]), `${id}: the same outline`);
    assert.ok(icon(id, true).some((v, i) => i % 4 !== 3 && v > 0), `${id}: something of it glows`);
    seen.add(px.join());
    assert.ok(ITEM_IDS.includes(id) && ITEMS[id].tags.includes("power"));
  }
});

test("a core taken out dies in its own colour, and the next one in lights in its own", () => {
  const green = POWER_CORES.emerald_core!.look, blue = POWER_CORES.sapphire_core!.look;
  const m = { facing: "down" as const, phase: 0, moving: false, t: 0 };
  const a = initWorkerAnim({ powered: true, active: true, moving: false, hasCore: true, gem: green });
  for (let i = 0; i < 12; i++) stepWorkerAnim(a, 1 / 60, { powered: false, active: false, moving: false, hasCore: false });
  const dying = animPose(a, { ...m, hasCore: false });
  assert.equal(a.mode, "shutdown"); assert.ok(dying.core > 0.05); assert.equal(dying.gem, green);
  stepWorkerAnim(a, 1 / 60, { powered: true, active: false, moving: false, hasCore: true, gem: blue });
  assert.equal(animPose(a, { ...m, hasCore: true }).gem, blue);
});

test("in the game the worker is drawn with the look of the core it holds, and lights the floor in its colour", () => {
  const w = newWorld(), worker = actorById(w, "npc.worker.artificery")!;
  const drawn = (core: ItemId) => {
    worker.powerCore = core;
    assert.equal(workerInput(worker).gem, POWER_CORES[core]!.look);
    const sc = new RCanvas(56, 64), ec = new RCanvas(56, 64);
    drawActor(sc.getContext() as unknown as CanvasRenderingContext2D, ec.getContext() as unknown as CanvasRenderingContext2D, w, worker, Math.round(worker.x) - 28, Math.round(worker.y) - 58, 0.3, { awake: 0, eye: 0, flare: 0, reach: 0 });
    return ec.data;
  };
  assert.ok(changed(drawn("ruby_core"), drawn("emerald_core")).length > 0);

  const f = fixture(), canvas = () => document.createElement("canvas"), g = new Game(canvas(), canvas());
  g.resume(f.w);
  const light = () => { g.updateWorkerLook(f.worker, 1 / 60); const l = g.view.dynamicLight("npc:" + f.worker.id, () => { throw new Error("no light"); }); return [l.r, l.g, l.b]; };
  for (const id of CORES) {
    f.worker.powerCore = id;
    assert.deepEqual(light(), coreRamp(POWER_CORES[id]!.look).light, id);
  }
  const last = light(); f.worker.powerCore = null;
  assert.deepEqual(light(), last, "taken out: the light fades in the colour it had");
});
