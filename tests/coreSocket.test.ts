// The aether core and the halls' circle: it floats over the socket until the first jump, goes into it as that
// opens, and stays, so the middle is clear to arrive on; the pedestals stand clear of the carvings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { socketPositions } from "../src/game/content/ritual";
import { CORE_SLOT } from "../src/game/content/tasks";
import { RUNE_NODES } from "../src/game/content/runes";
import { RULES } from "../src/game/content/interactions";
import { CR, circlePixels } from "../src/game/circle";
import { beginTask } from "../src/game/sim/tasks";
import { coreSeated } from "../src/game/sim/ritual";
import { boxFree } from "../src/game/sim/collision";
import { currentArea, emit, getArea, player, setFlag, type World } from "../src/game/world/world";
import { serialize, deserialize } from "../src/game/world/save";
import { corePose } from "../src/game/view/coreSocket";
import { events, frame, newWorld } from "./helpers";

function firstJump(w: World, dx: number, dy: number) {
  const pl = player(w), a = currentArea(w), c = a.ritualPos;
  a.ritual!.core = true;
  setFlag(w, RUNE_NODES.dungeon.flag);
  pl.x = c.x + dx; pl.y = c.y + dy;
  beginTask(pl, RULES.rune[RULES.rune.length - 1].task, { kind: "rune", x: c.x, y: c.y, propId: "rune.dungeon" });
  emit(w, { t: "teleport", actor: pl.id, first: true, x: c.x, y: c.y });
}

for (const [name, dx, dy] of [["standing on the middle", 0, 4], ["beside it", -26, 8], ["north of it", 3, -24]] as const) {
  test(`the first jump, ${name}: the golem stands back, the core goes into the socket, the golem takes the middle and goes`, () => {
    const w = newWorld(), pl = player(w), a = currentArea(w), c = a.ritualPos;
    firstJump(w, dx, dy);
    assert.equal(coreSeated(w, a), false);
    events(w);
    let seatedAt = -1, farAtSeat = 0, last = { x: pl.x, y: pl.y }, g = 0;
    while (pl.area === "dungeon" && g++ < 900) {
      frame(w);
      if (pl.area !== "dungeon") break;
      if (seatedAt < 0 && coreSeated(w, a)) { seatedAt = pl.task!.t; farAtSeat = Math.hypot(pl.x - c.x, pl.y - c.y); }
      last = { x: pl.x, y: pl.y };
    }
    assert.ok(Math.abs(seatedAt - CORE_SLOT.seat) < 0.05, `seated on time (${seatedAt})`);
    assert.ok(farAtSeat >= CORE_SLOT.standR - 1, `out of the core's way (${farAtSeat})`);
    assert.deepEqual(last, { x: c.x, y: c.y + RUNE_NODES.dungeon.arrive.dy }, "gone from the middle");
    assert.equal(pl.area, "surface");
    const ev = events(w).map((e) => e.t);
    assert.ok(ev.indexOf("coreStirred") >= 0 && ev.indexOf("coreStirred") < ev.indexOf("coreSeated"));
    assert.equal(ev.filter((t) => t === "coreSeated").length, 1);
    assert.ok(coreSeated(w, a) && coreSeated(deserialize(serialize(w)), getArea(deserialize(serialize(w)), "dungeon")), "it stays there, through a save");
  });
}

test("the core never floats again, and the middle it left is free to stand on", () => {
  const w = newWorld(), d = getArea(w, "dungeon"), c = d.ritualPos, n = RUNE_NODES.dungeon;
  assert.ok(boxFree(d, c.x + n.arrive.dx, c.y + n.arrive.dy));
  const rest = corePose(null, 0, true), gone = corePose(CORE_SLOT.seat, 0, true);
  assert.ok(rest.y < 0 && gone.y > rest.y + 15 && gone.wide < 0.5, "down through the hole");
});

test("the pedestals stand clear of the halls' carvings", () => {
  const d = getArea(newWorld(), "dungeon"), c = d.ritualPos, reach = Math.max(...circlePixels().map((p) => Math.hypot(p.x, p.y)));
  assert.ok(reach <= CR);
  for (const s of socketPositions(c)) {
    // a pedestal with a glyph stone set on it is at most 16 px wide and rises 26 px from its foot
    for (const p of circlePixels()) {
      const x = c.x + p.x, y = c.y + p.y;
      assert.ok(!(Math.abs(x - s.x) <= 8 && y <= s.y + 1 && y >= s.y - 26), `a pedestal covers the carving at ${p.x},${p.y}`);
    }
    assert.ok(boxFree(d, s.x, s.y + 12) || boxFree(d, s.x, s.y - 14), "and can still be walked up to");
  }
});
