import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTORS } from "../src/game/content/actors";
import { Game } from "../src/game/game";
import { initNpcAnim, type NpcFrame } from "../src/game/npcAnim";
import { talkTo } from "../src/game/sim/dialogue";
import { countItem } from "../src/game/sim/inventory";
import { actorSilhouette, drawActor } from "../src/game/view/actors";
import { actorById } from "../src/game/world/world";
import { deserialize, serialize } from "../src/game/world/save";
import { DT, GUARDIAN, guardianIt, newWorld, standAt } from "./helpers";
import { installFakeCanvas } from "./support/fakeCanvas";
import { RCanvas } from "./support/uiSnapshot";

test("the Guardian stays seated and in one piece, with the same coverage in both passes and the exact shadow", () => {
  const world = newWorld(), guardian = actorById(world, GUARDIAN)!;
  function paint(look: NpcFrame, t = 0) {
    const mask = actorSilhouette(world, guardian, t, look)!;
    const { w, h, ax, ay } = mask;
    const albedo = new RCanvas(w, h), emit = new RCanvas(w, h);
    const ctx = (c: RCanvas) => c.getContext() as unknown as CanvasRenderingContext2D;
    drawActor(ctx(albedo), ctx(emit), world, guardian, guardian.x - ax, guardian.y - ay, t, look);
    assert.ok(mask.top <= ACTORS.guardian.body.height);
    assert.equal(mask.lift, 0);
    let lit = 0, lowestLight = -ay;
    for (let i = 0; i < mask.a.length; i++) {
      const j = 4 * i;
      assert.equal(albedo.data[j + 3], 255 * mask.a[i]);
      assert.equal(emit.data[j + 3], albedo.data[j + 3]);
      if (emit.data[j] || emit.data[j + 1] || emit.data[j + 2]) { lit++; lowestLight = Math.floor(i / w) - ay; }
    }
    // Flood from one boot, counting diagonal neighbours too (single-pixel wires).
    const left = mask.a.slice(), start = left.lastIndexOf(1), queue = [start];
    assert.ok(start >= 0);
    left[start] = 0;
    for (const i of queue) {
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const n = i + y * w + x;
        if (left[n]) { left[n] = 0; queue.push(n); }
      }
    }
    assert.ok(!left.includes(1), `detached part: ${JSON.stringify(look)}`);
    return { pixels: albedo.data, lit, height: mask.top, lowestLight };
  }
  const off = initNpcAnim(false), up = initNpcAnim(true);
  const asleep = paint(off), awake = paint(up);
  assert.equal(asleep.lit, 0);
  assert.deepEqual(asleep, paint(off, 7.2), "the statue is absolutely still");
  assert.ok(awake.height > asleep.height && awake.lit > 0);
  assert.ok(paint({ ...up, reach: 1 }).lit > awake.lit, "mending fingers light");
  for (const targetTop of [-18, -14, -9]) {
    const fingers = paint({ ...up, reach: 1, targetTop });
    assert.equal(fingers.lowestLight, targetTop, "mending tips stay above the foreground head");
  }
  const offered = { ...up, offer: 1 };
  assert.ok(paint({ ...offered, holding: true }).lit > paint(offered).lit, "the gem leaves the palm");
  for (let i = 0; i <= 16; i++) {
    const k = i / 16;
    paint({ ...up, awake: k }, i);
    paint({ ...up, offer: k, holding: true }, i);
    paint({ ...up, salute: k, bow: k / 2 }, i);
    for (const gaze of [-1, 1]) paint({ ...up, gaze, reach: k }, i);
  }
});

test("the live dialogue drives the Guardian through held beats, an interrupted gift and the last salute", () => {
  installFakeCanvas();
  const game = new Game(document.createElement("canvas"), document.createElement("canvas"));
  const world = newWorld(7);
  standAt(world, guardianIt(world));
  game.resume(world);
  const look = () => game.npcLook(actorById(game.world, GUARDIAN)!);
  const tick = (frames: number) => { for (let i = 0; i < frames; i++) game.update(DT); };
  const press = (key: string) => { game.keyDown(key); tick(1); game.keyUp(key); tick(1); };
  const talk = () => { talkTo(game.world, game.pl, GUARDIAN); game.drainEvents(); };
  function advanceTo(cue: string) {
    for (let i = 0; i < 60; i++) {
      const d = game.dialogueUi.dlg!;
      const p = d.pages[d.page];
      if (p.gesture === cue || p.beat === cue) return;
      if (d.hold > 0) tick(Math.ceil(d.hold / DT) + 1);
      press("e");
    }
    assert.fail(`missed ${cue}`);
  }

  talk(); tick(6);
  assert.ok(look().eye > 0 && look().awake === 0, "the eye sputters before the body moves");
  tick(96);
  assert.ok(look().awake === 1 && look().voice > 0);
  advanceTo("listen"); tick(40);
  assert.ok(look().bow > 0 && look().voice === 0, "wait for the maintainer's answer");
  advanceTo("mend"); tick(44);
  assert.ok(look().reach > 0 && look().reach < 1);
  advanceTo("repairEye"); tick(33);
  assert.equal(look().reach, 1, "hold still through the chime");
  advanceTo("offer"); tick(54);
  assert.ok(look().holding && look().offer === 1 && look().reach === 0);
  press("escape"); tick(50);
  assert.equal(countItem(game.pl, "core"), 0);
  game.resume(deserialize(serialize(game.world)));
  assert.ok(look().awake === 1 && !look().holding && look().offer === 0);
  talk(); tick(70); advanceTo("giveCore");
  assert.ok(!look().holding && look().offer > 0, "empty palm before the arm lowers");
  assert.equal(countItem(game.pl, "core"), 1);
  advanceTo("salute"); tick(90);
  assert.equal(look().salute, 1);
  press("e"); tick(8);
  assert.ok(look().eye < 1 && look().salute === 1, "the visor dims first");
  tick(80);
  assert.equal(game.dialogueUi.dlg, null);
  assert.deepEqual([look().awake, look().eye, look().salute, look().bow], [0, 0, 0, 0]);
});
