// The halls' circle runs on mana (sim/ritual.ts, docs/sim/runes.md): it lights with its core in, its gap carved and all the
// mana it draws, and goes out when it runs short; the golem thinks what it is short of; it glows steadily, brighter the
// more it gets, and beats and throws motes only once that is enough. And saves from when it took four glyphs (v57).
import { test } from "node:test";
import assert from "node:assert/strict";
import { RUNE_NODES } from "../src/game/content/runes";
import { ITEM_IDS } from "../src/game/content/items";
import { addItems, countItem } from "../src/game/sim/inventory";
import { runePower, runePowered } from "../src/game/sim/ritual";
import { reactToEvents } from "../src/game/sim/monologue";
import { THOUGHTS } from "../src/game/content/monologue";
import { circleLight, circleLines, circleMotes } from "../src/game/view/circleGlow";
import { currentArea, hasFlag, player, type World } from "../src/game/world/world";
import { asV60Layout, deserialize, migrate, serialize } from "../src/game/world/save";
import { CIRCLE_FEED, events, feedCircle, find, frame, frames, lightCircle, newWorld, starveCircle, useOn } from "./helpers";

const FLAG = RUNE_NODES.dungeon.flag, json = <V>(v: V): V => JSON.parse(JSON.stringify(v));
/** What the golem thinks as it uses the middle of the circle (E), once whatever it was thinking has passed. */
function thinks(w: World): string[] {
  frames(w, 200);
  events(w);
  useOn(w, find(w, (i) => i.kind === "center" || (i.kind === "rune" && i.propId === RUNE_NODES.dungeon.prop)));
  reactToEvents(w);
  return events(w).flatMap((e) => (e.t === "thought" && e.line.startsWith("rune.") ? [THOUGHTS[e.line].text] : []));
}

test("E on the circle: the golem thinks what it is short of, mana, core or both, as often as it is asked", () => {
  const w = newWorld(), pl = player(w), a = currentArea(w);
  assert.deepEqual(thinks(w), ["NOT ENOUGH MANA, MISSING CORE."]);
  assert.deepEqual(thinks(w), ["NOT ENOUGH MANA, MISSING CORE."], "and again");
  feedCircle(w);
  assert.deepEqual(thinks(w), ["MISSING CORE."]);
  a.setWear(CIRCLE_FEED[1], 60);
  addItems(w, pl, "core", 1);
  assert.deepEqual(thinks(w), ["NOT ENOUGH MANA."], "as the core goes in");
  assert.ok(a.ritual!.core && countItem(pl, "core") === 0);
  assert.deepEqual(thinks(w), ["NOT ENOUGH MANA."]);
  assert.ok(!a.ritual!.active);
  // it is only heard: the sputter other runes refuse with throws sparks, and nothing comes off this one until it has its mana
  frames(w, 200); events(w);
  useOn(w, find(w, (i) => i.kind === "rune" && i.propId === RUNE_NODES.dungeon.prop));
  assert.deepEqual(events(w).flatMap((e) => (e.t === "cue" ? [e.cue] : [])), ["dud"]);
});

test("it lights with the last thing it needs, whichever that is, and goes out and comes back with the mana", () => {
  for (const last of ["mana", "core", "carved"] as const) {
    const w = newWorld(), a = currentArea(w);
    if (last !== "mana") feedCircle(w);
    a.updateRitual({ core: last !== "core", carved: last !== "carved" });
    frames(w, 10);
    assert.ok(!a.ritual!.active && !hasFlag(w, FLAG), last);
    events(w);
    if (last === "mana") feedCircle(w); else a.updateRitual({ [last]: true });
    frames(w, 10);
    assert.ok(a.ritual!.active && hasFlag(w, FLAG) && a.ritual!.actT > 0, last);
    assert.equal(events(w).filter((e) => e.t === "runeActivated").length, 1);
  }
  const w = newWorld(), a = currentArea(w);
  lightCircle(w);
  events(w);
  starveCircle(w);
  assert.ok(!hasFlag(w, FLAG) && a.ritual!.actT === 0 && events(w).some((e) => e.t === "runeDeactivated"));
  assert.ok(Math.abs(runePower(a) - 2 / 2.1) < 1e-9);
  feedCircle(w); frame(w);
  assert.ok(a.ritual!.active && runePowered(a));
});

test("short of mana it glows steadily, brighter with every bit more, and nothing rises off it; with enough it beats and throws motes", () => {
  const dark = { active: false, actT: 0 }, times = Array.from({ length: 40 }, (_, i) => i * 0.13);
  const spread = (f: (t: number) => number) => { const v = times.map(f); return Math.max(...v) - Math.min(...v); };
  let last = [-1, -1];
  for (const k of [0, 0.2, 0.5, 0.8, 0.99]) {
    assert.equal(spread((t) => circleLines(k, dark, t).level) + spread((t) => circleLines(k, dark, t).over) + spread((t) => circleLight(k, dark, t).beat), 0, `steady at ${k}`);
    assert.equal(circleMotes(k, dark), 0);
    const now = [circleLines(k, dark, 0).level, circleLight(k, dark, 0).int];
    assert.ok(now[0] > last[0] && now[1] > last[1], `brighter at ${k}`);
    last = now;
  }
  for (const lit of [dark, { active: true, actT: 5 }]) {
    assert.ok(spread((t) => circleLines(1, lit, t).level) > 0.3 && spread((t) => circleLight(1, lit, t).beat) > 0.1, "it beats");
    assert.ok(circleMotes(1, lit) > 0);
    assert.ok(circleLight(1, lit, 0).int >= last[1]);
  }
  // lit, it is what it always was
  assert.deepEqual(circleLight(1, { active: true, actT: 5 }, 0), { rad: 270, int: 1.45, beat: 0.85 });
  assert.equal(circleMotes(1, { active: true, actT: 5 }), 30);
});

// ------------------------------------------------------------------ saves
/** What v57 kept of a circle: four sockets, and which glyph went in which. */
const old = (r: object, sockets: number[]) => ({ solution: [2, 0, 3, 1], sockets, wrong: [false, false, false, false], ...r });

test("save v57: the glyphs are gone from packs, chests, the ground, corpses and from what anybody was about to do; nothing else is", () => {
  assert.ok(!ITEM_IDS.some((id) => id.startsWith("glyph")));
  const w = newWorld(), pl = player(w);
  addItems(w, pl, "wood", 3); addItems(w, pl, "key", 1);
  const s = asV60Layout(json(serialize(w))), d = s.areas.dungeon, me = s.actors.find((a: any) => a.id === s.playerId);
  s.version = 57;
  me.inventory[4] = { item: "glyph2", n: 1 };
  me.task = { kind: "reach", t: 0, dur: 1, effect: { op: "takeGlyph" }, target: { kind: "socket", x: 0, y: 0, socket: 1 } };
  me.queue = [{ kind: "reach", t: 0, dur: 1, effect: { op: "checkRune" } }];
  s.scheduled = [{ at: s.time + 1, actor: me.id, area: "dungeon", effect: { op: "grantItem", item: "glyph0", n: 1 } }];
  s.corpses = [{ id: "c", area: "dungeon", inventory: [{ item: "glyph1", n: 1 }, { item: "coin", n: 1 }] }];
  d.looseAdded.push({ id: "drop0", item: "glyph3", x: 90, y: 900 }, { id: "drop1", item: "coin", x: 95, y: 900 });
  d.propsAdded.push({ id: "chest", kind: "storage_chest", x: 100, y: 950, v: 0, inventory: [{ item: "glyph1", n: 1 }, { item: "stone", n: 4 }] });
  Object.assign(d.props, { ped0: { item: "glyph0" }, "altar@26,48": { taken: true, item: null }, "hearth@60.5,43": { open: true, taken: true }, "footlocker@63,21": { open: true, taken: true } });
  d.ritual = old({ core: true, carved: false, active: false, actT: 0 }, [2, -1, -1, -1]);
  const m = migrate(s) as any, up = m.areas.dungeon;
  assert.ok(!/glyph\d|takeGlyph|checkRune|ped0/.test(JSON.stringify(m)));
  const pack = m.actors.find((a: any) => a.id === m.playerId);
  assert.deepEqual([pack.inventory[0], pack.inventory[1], pack.inventory[4], pack.task, pack.queue], [{ item: "wood", n: 3 }, { item: "key", n: 1 }, null, null, []]);
  assert.deepEqual(m.corpses[0].inventory, [null, { item: "coin", n: 1 }]);
  assert.deepEqual(up.looseAdded.map((l: any) => l.id), ["drop1"]);
  assert.deepEqual(up.propsAdded[0].inventory, [null, { item: "stone", n: 4 }]);
  assert.deepEqual(up.ritual, { core: true, carved: false, active: false, actT: 0 });
  assert.deepEqual(up.props, { "footlocker@63,21": { open: true } });
  m.corpses = [];
  const back = deserialize(m);
  assert.deepEqual(serialize(deserialize(serialize(back))), serialize(back));
});

test("save v57: a circle that was lit stays lit, on five collectors and their lines that are whole now; one that was not has it all to do", () => {
  const w = newWorld(), a = currentArea(w);
  const s = asV60Layout(json(serialize(w)));
  s.version = 57; s.flags.push(FLAG);
  s.areas.dungeon.props["w.conduit@21,33"] = { dmg: 40 }; // (a piece broken since)
  s.areas.dungeon.ritual = old({ core: true, seated: true, carved: true, active: true, actT: 9 }, [2, 0, 3, 1]);
  const up = deserialize(s), b = currentArea(up);
  frames(up, 30);
  assert.ok(b.ritual!.active && b.ritual!.seated && hasFlag(up, FLAG) && b.ritual!.actT > 9, "it never went out");
  assert.ok(!events(up).some((e) => e.t === "runeActivated" || e.t === "runeDeactivated"));
  s.flags.pop();
  s.areas.dungeon.ritual.active = false;
  const dark = currentArea(deserialize(s));
  assert.ok(Math.abs(runePower(dark) - 0) < 1e-9 || runePower(dark) < 0.21);
  assert.equal(dark.prop(CIRCLE_FEED[1])!.dmg, a.prop(CIRCLE_FEED[1])!.dmg);
});

test("save v58: a circle lit on two collectors stays lit, though it draws what five make now; a dark one is left as it was", () => {
  const w = newWorld(), a = currentArea(w);
  const s = asV60Layout(json(serialize(w)));
  s.version = 58; s.flags.push(FLAG);
  for (const id of ["w.collector_cracked@19,32", "w.collector_broken@17,43", "w.conduit_broken@19,45", "w.conduit_broken@21,41", "w.conduit_broken@21,36"]) s.areas.dungeon.props[id] = { dmg: 0 };
  s.areas.dungeon.props["w.conduit@21,33"] = { dmg: 40 }; // (a piece broken since)
  s.areas.dungeon.ritual = { core: true, carved: true, active: true, actT: 9 };
  const up = deserialize(s), b = currentArea(up);
  frames(up, 30);
  assert.ok(b.ritual!.active && hasFlag(up, FLAG) && runePowered(b));
  assert.ok(!events(up).some((e) => e.t === "runeActivated" || e.t === "runeDeactivated"));
  s.flags.pop();
  s.areas.dungeon.ritual.active = false;
  assert.equal(currentArea(deserialize(s)).prop(CIRCLE_FEED[2])!.dmg, a.prop(CIRCLE_FEED[2])!.dmg);
});
