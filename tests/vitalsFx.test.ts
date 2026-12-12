// The look of mending and of energy gained and lost (view/vitalsFx.ts): what it takes each change to be, and that the
// real host starts it from the sim alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { damageGolem } from "../src/game/sim/combat";
import { VitalsFx } from "../src/game/view/vitalsFx";
import { newWorld } from "./helpers";

const DT = 1 / 30;
const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
const kinds = (v: VitalsFx) => v.pulses.map((p) => p.kind);

test("the first frame of a world shows nothing", () => {
  const v = new VitalsFx();
  v.update(DT, 40, 80);
  assert.deepEqual(v.pulses, []);
  assert.equal(v.healing + v.gaining + v.draining, 0);
});

test("mending reads as health gained and energy lost, a pulse for each whole point", () => {
  const v = new VitalsFx(), seen: string[] = [];
  for (let i = 0; i <= 30; i++) { v.update(DT, 50 + i / 30, 20 - i / 30); seen.push(...kinds(v)); }
  assert.deepEqual(seen.sort(), ["heal", "loss"]);
  assert.ok(v.healing > 0 && v.draining > 0);
  assert.equal(v.gaining, 0);
});

test("absorbing while mending shows both, though the store only falls", () => {
  const v = new VitalsFx();
  v.update(DT, 50, 20);
  v.update(DT, 50 + 1 / 30, 20 - 0.5 / 30);
  assert.ok(v.gaining > 0 && v.draining > 0 && v.healing > 0);
});

test("a rune's cost is one lump spend, and a stream that stops runs out", () => {
  const v = new VitalsFx();
  v.update(DT, 100, 60);
  v.update(DT, 100, 35);
  assert.deepEqual(v.pulses, [{ kind: "spend", n: 25 }]);
  for (let i = 0; i < 90; i++) v.update(DT, 100, 35);
  assert.equal(v.bits.length, 0);
});

test("the bare trickle starts no stream, and a fallen golem shows nothing", () => {
  const v = new VitalsFx();
  v.update(DT, 100, 0);
  v.update(DT, 100, 0.02 * DT);
  assert.equal(v.gaining, 0);
  v.update(DT, 0, 10);
  assert.equal(v.bits.length + v.pulses.length, 0);
});

test("host: a hurt golem with energy shows the mending, on the body and the bar", () => {
  const g = new Game(canvas(), canvas()), w = newWorld();
  g.resume(w);
  g.pl.energy = { mana: 50, feed: null, burn: null };
  damageGolem(w, 20, { x: 0, y: 0 });
  const numbers = new Set<string>();
  for (let i = 0; i < 150; i++) { g.update(1 / 60); for (const f of g.healthBar.floaters) numbers.add(f.text); }
  assert.ok(g.vitals.healing > 0 && g.vitals.draining > 0);
  assert.deepEqual([...numbers].sort(), ["+1", "-1"]);
  g.render();
});
