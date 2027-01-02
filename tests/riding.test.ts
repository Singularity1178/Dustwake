// Riding and driving (src/game/sim/riding.ts, src/game/content/mounts.ts): whoever is on something is an actor of their own
// with a sprite of their own, and the thing knows nothing of it. So anybody can be put on anything that has a seat. Docs:
// docs/sim/riding.md. Who does it, and where they are going, is tests/travel.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { actorDef } from "../src/game/content/actors";
import { ARCHETYPES } from "../src/game/content/folk";
import { SEATS } from "../src/game/content/mounts";
import { OVERWORLD_ID } from "../src/game/content/places";
import type { Facing } from "../src/game/golem";
import { beastPose, beastSprite, strideOf } from "../src/game/beastArt";
import { rigPose, rigSprite } from "../src/game/rigArt";
import { FolkGrid, paintFolk } from "../src/game/folkArt";
import { bodied } from "../src/game/sim/bodies";
import { boxFree } from "../src/game/sim/collision";
import { makeFolk, type FolkPose } from "../src/game/sim/folk";
import { carry, dismount, liftOf, mount, mountOf, seatOf, stepUp } from "../src/game/sim/riding";
import { BEAST_KIND, RIG_KIND } from "../src/game/sim/travel";
import { riderLift } from "../src/game/view/actors";
import { createWorld, enterArea, getArea, makeActor, player, type Actor, type World } from "../src/game/world/world";
import { presenceChanged } from "../src/game/world/presence";
import { frames } from "./helpers";

const FACINGS: Facing[] = ["right", "down", "left", "up"];
/** Open ground by the Throne Road, out of everybody's way. */
const AT = { x: 1990 * 16, y: 1190 * 16 };
function field(): World { const w = createWorld(5); enterArea(w, player(w), OVERWORLD_ID, AT.x - 140, AT.y); return w; }
const folk = (w: World, archetype: string, id = `t.${archetype}`): Actor => { const a = makeFolk(w, { id, area: OVERWORLD_ID, archetype, home: "" }); a.x = AT.x + 60; a.y = AT.y + 20; w.actors.push(a); presenceChanged(); return a; };
function thing(w: World, kind: string, facing: Facing, id = `t.${kind}`): Actor {
  const m = makeActor(id, kind, OVERWORLD_ID, AT.x, AT.y);
  if (["wagon", "cart", "carriage", "handcart", "tent"].includes(kind)) { m.kind = RIG_KIND; m.rig = { what: kind as never, look: 0, full: 2, load: "sacks", turn: 0 }; }
  else { m.kind = BEAST_KIND; m.beast = { kind: kind as never, coat: 1, cloth: 0, tack: kind === "horse" || kind === "mule" ? "saddle" : "halter", state: "stand", side: facing === "left" ? "left" : "right", speed: 0 }; }
  m.facing = facing; w.actors.push(m); presenceChanged();
  return m;
}
const pictureOf = (m: Actor, t = 3) => (m.beast ? beastSprite(beastPose(m, t)) : rigSprite(rigPose(m)));

test("anybody can be put on anything with a seat, whichever way it faces: they are where it is, in the seat, and it looks as it did", () => {
  const w = field();
  for (const kind of Object.keys(SEATS)) for (const facing of FACINGS) for (const archetype of ["resident", "watch", "elder", "shepherd", "adventurer", "minstrel"]) {
    const m = thing(w, kind, facing), a = folk(w, archetype), seat = SEATS[kind], name = `${archetype} on a ${kind} facing ${facing}`, was = pictureOf(m), before = JSON.stringify(m);
    assert.equal(mount(a, m), true, name);
    assert.equal(a.riding, m.id); assert.equal(mountOf(w, a), m); assert.equal(seatOf(m), seat);
    assert.equal(a.x - m.x, facing === "right" ? seat.ahead : facing === "left" ? -seat.ahead : 0, name);
    assert.ok(Math.abs(a.y - m.y) < 0.5, name); assert.equal(a.y < m.y, facing === seat.hides, `${name}: which of them is drawn over the other`);
    assert.equal(a.facing, facing); assert.equal(a.life!.pose, seat.pose); assert.equal(liftOf(w, a), seat.up);
    assert.ok(riderLift(w, a, 3) >= seat.up && riderLift(w, a, 3) <= seat.up + 4, name);
    // the thing itself: not a word about them in it, and not a pixel
    assert.equal(JSON.stringify(m), before, `${name}: nothing on the mount knows`);
    assert.equal(pictureOf(m), was, `${name}: the same picture`);
    // it goes, and they go with it
    m.x += 30; m.vx = 40; m.moving = true; m.facing = "left"; carry(a, m);
    assert.ok(a.x === m.x - seat.ahead && a.moving && a.vx === 40 && a.facing === "left");
    dismount(w, a, { x: m.x, y: m.y + 40 });
    assert.equal(a.riding, undefined); assert.equal(a.life!.pose, "stand"); assert.equal(liftOf(w, a), 0); assert.equal(riderLift(w, a, 3), 0);
    assert.ok(Math.hypot(a.x - m.x, a.y - m.y) < 26 && boxFree(getArea(w, OVERWORLD_ID), a.x, a.y, [], [8, 4]), `${name}: down beside it`);
    w.actors = w.actors.filter((q) => q !== a && q !== m); presenceChanged();
  }
});

test("what has no seat is not ridden, and what somebody was on being gone they are on their own feet", () => {
  const w = field(), a = folk(w, "resident");
  for (const kind of ["cow", "ox", "ewe", "handcart", "tent"]) { const m = thing(w, kind, "right", `no.${kind}`); assert.equal(mount(a, m), false, kind); assert.equal(a.riding, undefined, kind); assert.deepEqual(stepUp(m), { x: m.x, y: m.y }); }
  const horse = thing(w, "horse", "right");
  mount(a, horse);
  w.actors = w.actors.filter((q) => q !== horse); presenceChanged();
  assert.equal(mountOf(w, a), undefined); assert.equal(liftOf(w, a), 0); assert.equal(riderLift(w, a, 2), 0);
  dismount(w, a); assert.equal(a.riding, undefined);
});

test("every trade and every outfit there is can sit a horse and hold the reins, from all four sides", () => {
  const w = field(), seen = new Set<string>();
  for (const [id, arch] of Object.entries(ARCHETYPES)) {
    if (arch.construct || arch.garb === undefined || id.startsWith("goblin")) continue; // (a painter of their own: docs/sim/riding.md)
    const look = folk(w, id).person!.look;
    const picture = (pose: FolkPose, facing: Facing) => { const g = new FolkGrid(); paintFolk(g, arch.garb, look, arch.age, { facing, head: null, pose, frame: 0, carry: false, lantern: false, pole: false, blink: false }); return g.finish().runs(); };
    for (const pose of ["ride", "rein"] as const) for (const facing of FACINGS) {
      const sat = JSON.stringify(picture(pose, facing));
      assert.ok(sat.length > 400, `${id} ${pose} ${facing}: somebody is there`);
      assert.notEqual(sat, JSON.stringify(picture("stand", facing)), `${id} ${pose} ${facing}: and is not standing in the stirrups`);
      seen.add(`${arch.garb}/${arch.age}`);
    }
  }
  assert.ok(seen.size > 20, `${seen.size} outfits`);
});

test("a rider goes up and down with the stride: at a walk a little, at a stand not at all", () => {
  const w = field(), m = thing(w, "horse", "right"), a = folk(w, "resident");
  mount(a, m);
  const still = new Set(Array.from({ length: 40 }, (_, k) => riderLift(w, a, k * 0.13)));
  assert.deepEqual([...still], [SEATS.horse.up]);
  for (const [speed, act] of [[18, "walk"], [36, "trot"], [72, "run"]] as const) {
    m.moving = true; m.beast!.speed = speed;
    const lifts = new Set<number>();
    for (let k = 0; k < 60; k++) { m.phase = k * 0.3; assert.equal(beastPose(m, 0).act, act); lifts.add(riderLift(w, a, 0)); assert.equal(riderLift(w, a, 0), SEATS.horse.up + strideOf(beastPose(m, 0))); }
    assert.ok(lifts.size === 2 && Math.max(...lifts) <= SEATS.horse.up + 1, `${act}: ${[...lifts]}`);
  }
});

test("there is one body to walk into and it is the horse's: it is not pushed about, and a golem goes round it", () => {
  const w = field(), m = thing(w, "horse", "right"), a = folk(w, "resident"), pl = player(w);
  mount(a, m);
  assert.ok(bodied(m) && !bodied(a));
  enterArea(w, pl, OVERWORLD_ID, m.x - 60, m.y);
  const at = { x: m.x, y: m.y };
  let nearest = Infinity;
  for (let k = 0; k < 150; k++) { frames(w, 1, { ix: 1, iy: 0, use: false }); nearest = Math.min(nearest, Math.hypot(pl.x - m.x, pl.y - m.y)); carry(a, m); }
  assert.deepEqual({ x: m.x, y: m.y }, at, "the horse has not stirred");
  assert.ok(nearest > 5, `the golem came ${nearest.toFixed(1)} px from the middle of it`);
  for (const kind of Object.keys(SEATS)) assert.ok(actorDef({ definition: kind } as Actor).body.height > 0, kind);
});
