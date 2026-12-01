// The shadow pass (view/shadows.ts): a lamp's shadow turns smoothly as a light passes level with the thing that
// throws it (it used to flip from behind to in front), a shadow starts at the thing's real foot rather than at the
// bottom of its canvas (where a painted ground shadow lies), and the sun and the moon hand over without a turn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ShadowPass, bodyMask, spriteMask, skyShadows, skyK } from "../src/game/view/shadows";
import { makeLight, computeVis, type Light } from "../src/game/light";
import { T } from "../src/game/content/tiles";
import type { Sprite } from "../src/game/util";

/** A fake sprite: `rows` of text ("#" solid, "+" a faint painted shadow, "." empty), anchored at its bottom. */
function sprite(rows: string[], ax: number): Sprite {
  const h = rows.length, w = rows[0].length, data = new Uint8ClampedArray(w * h * 4);
  rows.forEach((r, y) => [...r].forEach((c, x) => { data[(y * w + x) * 4 + 3] = c === "#" ? 255 : c === "+" ? 82 : 0; }));
  const a = { getContext: () => ({ getImageData: () => ({ data }) }) } as unknown as HTMLCanvasElement;
  return { a, e: a, w, h, ax, ay: h };
}

/** `L` traced over an open floor (an untraced light lights nothing, so it casts nothing). */
function lamp(x: number, y: number, rad: number): Light {
  const L = makeLight(x, y, rad, [1, 1, 1], 1, 0);
  computeVis(L, { grid: new Uint8Array(32 * 32).fill(T.FLOOR), w: 32, h: 32 });
  return L;
}

test("a light passing level with a thing moves its shadow a little at a time, never in a jump", () => {
  const W = 200, H = 200, sp = new ShadowPass(), m = bodyMask(10, 24);
  let prev: Float32Array | null = null, worst = 0, sum = 0, n = 0;
  for (let i = 0; i <= 160; i++) {
    const L = lamp(60, 40 + i * 0.5, 120);
    sp.begin(W, H);
    sp.add({ m, x: 100, y: 110, depth: 5 });
    sp.lamps([L], () => 1, 0, 0);
    const cur = sp.lamp.slice();
    if (prev) { let d = 0; for (let k = 0; k < cur.length; k++) d += Math.abs(cur[k] - prev[k]); worst = Math.max(worst, d); sum += d; n++; }
    prev = cur;
  }
  // (it was ~150 at the crossing, against ~0.2 for an ordinary half-pixel step)
  assert.ok(worst < 30, `worst step ${worst.toFixed(1)}`);
  assert.ok(sum / n > 0, "the shadow does move");
});

test("a shadow thrown level has the thing's depth, not a hairline", () => {
  const sp = new ShadowPass();
  sp.begin(120, 80);
  sp.add({ m: bodyMask(8, 20), x: 40, y: 60, depth: 6 });
  sp.lamps([lamp(10, 60, 100)], () => 1, 0, 0); // a light level with its foot: the shadow runs east
  let rows = 0;
  for (let y = 0; y < 80; y++) { let any = false; for (let x = 46; x < 56; x++) if (sp.lamp[(y * 120 + x) * 4 + 3] > 0.05) any = true; if (any) rows++; }
  assert.ok(rows >= 3, `rows thick: ${rows}`);
});

test("a thing stands on its lowest solid row: its mask is lifted over the painted ground shadow under it", () => {
  const s = sprite(["..##..", "..##..", "..##..", "+####+", "++++++", "++++++"], 3);
  const m = spriteMask(s)!;
  assert.equal(m.lift, 2, "two rows of painted shadow below the foot");
  assert.equal(m.top, 4, "it stands 4 rows tall from its foot");
  // the faint pixels are not part of the silhouette
  assert.equal(m.a[4 * m.w + 1], 0);
  assert.equal(m.a[3 * m.w + 0], 0);
  // and its shadow starts at the foot: with the sun due south of it (kx 0, ky 1) nothing lands above the foot line
  const sp = new ShadowPass();
  sp.begin(40, 40);
  sp.add({ m, x: 20, y: 30, depth: 2 });
  sp.sky([{ kx: 1, ky: 0.5, k: 0.5 }], 0, 0);
  let top = 99;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (sp.sun[y * 40 + x] > 0) top = Math.min(top, y);
  assert.ok(top >= 30 - 2 - 1 - 4, `shadow reaches up to ${top}`);
  let low = -1;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (sp.sun[y * 40 + x] > 0) low = Math.max(low, y);
  assert.ok(low <= 30 + 4 + 2, `and down to ${low}`);
});

test("the sun and the moon hand over without a turn: both stand through the twilight, each as strong as its light", () => {
  let prevK = -1, prevCount = -1;
  for (let h = 4.5; h <= 6.5; h += 0.02) {
    const sun = Math.min(1, Math.max(0, (h - 5) / 1.5)); // a dawn
    const all = skyShadows(h, sun), k = skyK(all);
    if (prevK >= 0) assert.ok(Math.abs(k - prevK) < 0.03, `strength jumps at ${h.toFixed(2)}: ${prevK} -> ${k}`);
    // a shadow never appears at more than a sliver of the strongest
    if (prevCount >= 0 && all.length > prevCount) assert.ok(Math.min(...all.map((s) => s.k)) / k < 0.1, "a new shadow comes in faint");
    prevK = k; prevCount = all.length;
  }
  assert.equal(skyShadows(2, 0).length, 1, "night: the moon alone");
  assert.equal(skyShadows(12, 1).length, 1, "noon: the sun alone");
});
