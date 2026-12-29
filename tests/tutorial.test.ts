// The tutorial, played headlessly end to end through the sim API. This is the
// regression net for the tutorial's mechanics: requirements, item flow, world
// changes, the puzzle and the teleport.
import { hasItem } from "../src/game/sim/inventory";
import { test } from "node:test";
import assert from "node:assert/strict";
import { player, currentArea, hasFlag, setFlag } from "../src/game/world/world";
import { T, TS } from "../src/game/content/tiles";
import { FLAGS } from "../src/game/content/flags";
import { interactables } from "../src/game/sim/interact";
import { runePower } from "../src/game/sim/ritual";
import { CIRCLE_FEED, events, find, frame, frames, newWorld, propItem, repairAt, useOn, punchAt, ironPunchAt, guardianIt, talkThrough } from "./helpers";
import { countItem } from "../src/game/sim/inventory";
import { PX, PY, dt } from "./support/dungeon";

test("start state matches the authored dungeon", () => {
  const w = newWorld();
  const a = currentArea(w), pl = player(w);
  assert.equal(a.id, "dungeon");
  assert.deepEqual([pl.x, pl.y], [PX + 9 * TS + 8, PY + 58 * TS + 14]);
  assert.equal(a.tile(...dt(51, 25)), T.LOCKED);
  assert.equal(a.tile(...dt(46, 30)), T.CRACKED);
  const kinds = interactables(a).map((i) => i.kind);
  assert.equal(kinds.filter((k) => k === "door").length, 1);
  assert.equal(kinds.filter((k) => k === "cracked").length, 6, "each cracked block is independent");
  assert.deepEqual(kinds.filter((k) => k === "center" || k === "gap").sort(), ["center", "gap"]);
  const door = find(w, (i) => i.kind === "door");
  assert.deepEqual([door.x, door.y, door.r], [PX + 51 * TS - 2, PY + 25 * TS + 10, 18]);
  const crack = find(w, (i) => i.kind === "cracked");
  assert.deepEqual([crack.x, crack.y, crack.r], [PX + 46 * TS + 8, PY + 30 * TS + 8, 22]);
});

test("walking moves the golem, limps, and collides with walls", () => {
  const w = newWorld();
  const pl = player(w);
  const x0 = pl.x;
  frames(w, 60, { ix: 1, iy: 0, use: false });
  assert.ok(pl.x > x0 + 10, "moved right");
  assert.equal(pl.facing, "right");
  assert.ok(events(w).some((e) => e.t === "step"));
  frames(w, 600, { ix: -1, iy: 0, use: false });
  assert.ok(pl.x > PX + 4 * TS && pl.x < PX + 6 * TS, "stopped at the artificery's west wall");
});

test("full tutorial playthrough", () => {
  const w = newWorld(99);
  const pl = player(w), area = currentArea(w), r = area.ritual!;

  // Without the arm the slam (Space) lands but the cracked wall holds; E only shudders it, with a hint.
  punchAt(w, find(w, (i) => i.kind === "cracked"));
  assert.ok(events(w).some((e) => e.t === "withstood"));
  assert.equal(area.tile(...dt(46, 30)), T.CRACKED);
  useOn(w, find(w, (i) => i.kind === "cracked"));
  const pushed = events(w);
  assert.ok(pushed.some((e) => e.t === "cue" && e.cue === "push"));
  assert.ok(pushed.some((e) => e.t === "message" && /LEFT CLICK/.test(e.text)));
  assert.equal(area.tile(...dt(46, 30)), T.CRACKED);

  // Arm: taken from the rack and attached, not stored.
  useOn(w, propItem(w, "limbrack@65.5,3"));
  assert.ok(hasFlag(w, FLAGS.golemArm));
  assert.ok(!hasItem(pl, "arm"));
  let ev = events(w);
  assert.ok(ev.some((e) => e.t === "itemGained" && e.item === "arm" && !e.stored));
  assert.ok(ev.some((e) => e.t === "equipped"));

  // E still does not break it; a punch from the iron arm does: one block opens and leaves debris.
  useOn(w, find(w, (i) => i.kind === "cracked"));
  assert.equal(area.tile(...dt(46, 30)), T.CRACKED);
  const decals0 = area.decals.length, rev0 = area.revision;
  ironPunchAt(w, find(w, (i) => i.kind === "cracked"));
  assert.equal(area.tile(...dt(46, 30)), T.FLOOR);
  assert.equal(area.tile(...dt(46, 31)), T.CRACKED);
  assert.equal(area.decals.length, decals0 + 5);
  assert.ok(area.revision > rev0);
  assert.equal(interactables(area).filter((i) => i.kind === "cracked").length, 5);

  // Door needs the key; the key is in a skeleton (container -> delayed grant).
  useOn(w, find(w, (i) => i.kind === "door"));
  assert.ok(events(w).some((e) => e.t === "cue" && e.cue === "clank"));
  useOn(w, propItem(w, "skeleton@66,32"));
  assert.ok(hasItem(pl, "key"));
  useOn(w, find(w, (i) => i.kind === "door"));
  assert.equal(area.tile(...dt(51, 25)), T.FLOOR);
  assert.ok(!hasItem(pl, "key"), "key consumed");
  assert.equal(area.decals[area.decals.length - 1].kind, "door_open");

  // The treasury was looted long ago: its chest is open and empty. The core
  // comes from the Treasury Guardian, who wakes, mends the eye and hands it over.
  assert.ok(!interactables(area).some((i) => i.propId === "chest@57,4"));
  assert.deepEqual(talkThrough(w, guardianIt(w)), ["intro", "repair", "core", "farewell"]);
  assert.ok(hasFlag(w, FLAGS.golemEye));
  assert.equal(countItem(pl, "core"), 1);

  // Collect everything else.
  useOn(w, propItem(w, "workbench@13.5,37"));
  useOn(w, propItem(w, "maptable@39.5,5"));
  useOn(w, find(w, (i) => i.looseId === "crown"));
  useOn(w, find(w, (i) => i.looseId === "coin"));
  useOn(w, propItem(w, "longtable@59.5,47"));
  for (const id of ["core", "chisel", "schematic", "crown", "coin", "goblet"] as const)
    assert.ok(hasItem(pl, id), id);

  // Carving needs the schematic to have been read (the UI sets this flag on opening it).
  useOn(w, find(w, (i) => i.kind === "gap"));
  assert.equal(r.carved, false);
  setFlag(w, FLAGS.knowSchematic);
  useOn(w, find(w, (i) => i.kind === "gap"));
  assert.equal(r.carved, true);
  events(w);
  useOn(w, find(w, (i) => i.kind === "center"));
  assert.equal(r.core, true);
  assert.ok(!hasItem(pl, "core"));
  assert.ok(events(w).some((e) => e.t === "runeTried"), "it takes the core, and still does not work");

  // It wants mana: a damaged collector in its own room gives it a tenth of what it draws. Each repair shows, and the last lights it.
  assert.equal(r.active, false);
  let power = runePower(area);
  assert.ok(Math.abs(power - 0.2 / 2.1) < 1e-9);
  for (const id of CIRCLE_FEED) {
    assert.equal(r.active, false);
    repairAt(w, id);
    assert.ok(runePower(area) >= power, id);
    power = runePower(area);
  }
  frame(w);
  assert.equal(power, 1);
  assert.equal(r.active, true);
  assert.ok(events(w).some((e) => e.t === "runeActivated"));

  // Teleport only after the circle has charged for 3s and the golem stands on it.
  const c = area.ritualPos;
  pl.x = c.x; pl.y = c.y + 2;
  frame(w);
  assert.ok(!events(w).some((e) => e.t === "teleport"), "not yet charged");
  frames(w, 200);
  assert.ok(events(w).some((e) => e.t === "teleport"));
  assert.ok(w.playTime > 0);
});
