// The hit effect (view/hitFx.ts): the real host shows it on whoever takes damage, and lets it run out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { player, enterArea, getArea } from "../src/game/world/world";
import { damageGolem, hpOf } from "../src/game/sim/combat";
import { isFolk, folkPresent } from "../src/game/sim/folk";
import { HIT, hitFrom, hitShift } from "../src/game/view/hitFx";
import { frames, newWorld } from "./helpers";

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
const tick = (g: Game, n = 1) => { for (let i = 0; i < n; i++) g.update(1 / 60); };

test("the knock is away from the blow, along the longer axis, and ends before the flash does", () => {
  assert.deepEqual(hitFrom({ x: 10, y: 0 }, { x: 0, y: 3 }), { t: 0, dx: 1, dy: 0 });
  assert.deepEqual(hitFrom({ x: 0, y: -10 }, { x: 2, y: 0 }), { t: 0, dx: 0, dy: -1 });
  assert.deepEqual(hitShift({ t: 0, dx: 1, dy: 0 }), { x: 2, y: 0 });
  assert.deepEqual(hitShift({ t: HIT.jolt, dx: 1, dy: 0 }), { x: 0, y: 0 });
  assert.ok(HIT.jolt < HIT.dur);
});

test("host: the golem shows a hit when hurt, and it runs out", () => {
  const g = new Game(canvas(), canvas());
  g.resume(newWorld());
  damageGolem(g.world, 10, { x: 0, y: 0 });
  tick(g);
  assert.ok(g.hits.has(g.pl.id));
  g.render();
  tick(g, Math.ceil(HIT.dur * 60) + 1);
  assert.equal(g.hits.size, 0);
});

test("host: a townsperson struck by a slam shows a hit", () => {
  const w = newWorld(), area = getArea(w, "surface"), pl = player(w);
  enterArea(w, pl, "surface", area.start.x, area.start.y);
  frames(w, 2);
  const a = w.actors.find((x) => isFolk(x) && folkPresent(x) && x.area === "surface")!;
  const g = new Game(canvas(), canvas());
  g.resume(w);
  pl.x = a.x - 16; pl.y = a.y; pl.facing = "right";
  const full = hpOf(w, a);
  g.keyDown(" "); tick(g); g.keyUp(" ");
  for (let i = 0; i < 90 && !g.hits.has(a.id); i++) tick(g);
  assert.ok(hpOf(w, a) < full, "the slam landed");
  assert.ok(g.hits.has(a.id));
  g.render();
});
