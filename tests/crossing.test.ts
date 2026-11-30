// The crossing's search (view/crossingStage.ts against the real overworld): the
// sites it tries are really obstructed and the one it settles on really clear,
// none of it shows Westwake, and the staging runs through without a jump.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { CROSSING, CROSSING_SITES } from "../src/game/content/cutscenes";
import { SITE_AT } from "../src/game/content/places";
import { TS } from "../src/game/content/tiles";
import { RUNE_NODES } from "../src/game/content/runes";
import { circlePixels } from "../src/game/circle";
import { runeModel, obstaclesAt, blockedBy, carvingVisible, RUNE_HALF, STROKES, SURROUND } from "../src/game/runeReveal";
import { stageAt, FRAME_DY, type StagePlan } from "../src/game/view/crossingStage";
import { viewSize, ZOOM_DEFAULT } from "../src/game/view/zoom";
import { timeline } from "../src/game/ui/cutscene";
import { getArea } from "../src/game/world/world";
import { newWorld } from "./helpers";

const model = runeModel(circlePixels());
const area = getArea(newWorld(), "surface");
const things = [...area.props, ...area.decals];
const rune = area.prop(RUNE_NODES.surface.prop)!;
const sites = CROSSING_SITES.map((s) => ({ x: (SITE_AT.ruins.x + s.tile.x) * TS + 8, y: (SITE_AT.ruins.y + s.tile.y) * TS + 8 }));
const at = Object.fromEntries(timeline(CROSSING).map((b) => [b.label, b.at]));
const plan = (zoom = ZOOM_DEFAULT): StagePlan => ({ at, sites, clear: { x: rune.x, y: rune.y }, zoom });

test("each place the golem tries is obstructed where its pen gets to; the ground it settles on is clear", () => {
  CROSSING_SITES.forEach((s, i) => {
    const blocked = blockedBy(model, obstaclesAt(sites[i].x, sites[i].y, things));
    const total = blocked.filter((k) => k >= 0).length;
    const reached = model.pixels.filter((p, j) => blocked[j] >= 0 && carvingVisible(p, s.reach)).length;
    assert.ok(total > model.pixels.length * 0.08, `${s.fail}: ${total} of ${model.pixels.length} carvings are in something's way`);
    assert.ok(reached > 60, `${s.fail}: the pen has run into it by the time it gives up (${reached})`);
  });
  const clear = blockedBy(model, obstaclesAt(rune.x, rune.y, things));
  assert.equal(clear.filter((k) => k >= 0).length, 0);
});

test("the search stays in the ruins' wild: no view of it reaches Westwake, and the sites are well apart", () => {
  const west = (SITE_AT.oldroad.x) * TS; // everything of the town lies west of the old road
  for (let t = at.surface; t <= at.chapter; t += 1 / 30) {
    const s = stageAt(t, plan()), w = viewSize(s.zoom).w;
    assert.ok(s.focus.x - w / 2 > west, `the view at ${t.toFixed(2)}`);
  }
  for (let i = 0; i < sites.length; i++) for (const other of [...sites.slice(i + 1), rune]) assert.ok(Math.hypot(sites[i].x - other.x, sites[i].y - other.y) > RUNE_HALF * 2, "no two circles overlap");
});

test("the middle is the last thing written, on every drawing: no failed try gets near it", () => {
  assert.ok(Object.entries(STROKES).every(([name, [from]]) => name === "core" || from < SURROUND));
  assert.ok(STROKES.core[0] >= SURROUND && Object.entries(STROKES).every(([name, [, to]]) => name === "core" || to <= SURROUND));
  const middle = model.pixels.filter((p) => p.stroke === "core");
  assert.ok(middle.length > 0);
  for (const s of CROSSING_SITES) assert.ok(middle.every((p) => !carvingVisible(p, s.reach)), s.fail);
  assert.ok(middle.every((p) => !carvingVisible(p, SURROUND)) && middle.every((p) => carvingVisible(p, 1)));
});

test("the staging: every site in turn, then the rune written, the golem given back, and the player's view returned", () => {
  const dt = 1 / 60, tried: number[] = [];
  let prev = stageAt(at.surface, plan()), rt = 0, gk = 0;
  for (let t = at.surface + dt; t <= at.chapter; t += dt) {
    const s = stageAt(t, plan());
    assert.ok(Math.hypot(s.focus.x - prev.focus.x, s.focus.y - prev.focus.y) < 24, `the view never jumps (${t.toFixed(2)})`);
    assert.ok(Math.abs(s.zoom - prev.zoom) < 0.03, `nor the zoom (${t.toFixed(2)})`);
    if (s.attempt && tried[tried.length - 1] !== s.attempt.site) tried.push(s.attempt.site);
    if (t < at["open ground"]) assert.ok(s.rune.t === 0 && s.hidden && s.golem === null);
    else assert.equal(s.attempt, null);
    if (t < at.inscribe) assert.ok(s.rune.t <= SURROUND, "the middle waits until the ground has been declared good");
    if (t >= at["clear ground"] && t < at.inscribe) assert.equal(s.rune.t, SURROUND, "everything round it is already written");
    assert.ok(s.rune.t >= rt, "the new rune is only ever added to");
    rt = s.rune.t;
    if (t < at.summon) assert.ok(s.hidden, "unseen until the rune gives it back");
    if (s.golem !== null) { assert.ok(!s.hidden && s.golem >= gk && t < at.formed); gk = s.golem; assert.equal(s.rune.t, 1, "on a finished rune"); }
    if (t >= at.formed) assert.ok(!s.hidden && s.golem === null);
    prev = s;
  }
  assert.deepEqual(tried, [0, 1, 2]);
  assert.ok(rt === 1 && gk > 0.98);
  for (const zoom of [1, ZOOM_DEFAULT, 2]) {
    const end = stageAt(at["first light"] + 1, plan(zoom));
    assert.equal(end.zoom, zoom);
    assert.deepEqual(end.focus, { x: rune.x, y: rune.y + FRAME_DY }, "framed as play will frame it");
  }
});
