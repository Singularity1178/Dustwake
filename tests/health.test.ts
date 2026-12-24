// Golem health and the placeholder fight with the watch (sim/combat.ts, sim/folk.ts, content/combat.ts), and what
// the real host does when the health runs out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { player, enterArea, getArea, type Actor, type World } from "../src/game/world/world";
import { GOLEM_MAX_HP, GUARD_FIGHT } from "../src/game/content/combat";
import { ENERGY } from "../src/game/content/energy";
import { REACT } from "../src/game/content/reactions";
import { golemHp, golemDead, damageGolem } from "../src/game/sim/combat";
import { isFolk, archetypeOf, folkPresent } from "../src/game/sim/folk";
import { ledgerOf, settlementOf } from "../src/game/sim/renown";
import { serialize, deserialize } from "../src/game/world/save";
import { events, frames, newWorld } from "./helpers";

const watch = (w: World) => w.actors.filter((a) => isFolk(a) && archetypeOf(a).garb === "watch" && folkPresent(a));

/** The golem standing just west of a guard on the street, facing them. */
function besideGuard(w: World): Actor {
  const pl = player(w);
  const town = [...new Set(["surface", pl.area])][0];
  const a0 = getArea(w, town);
  enterArea(w, pl, town, a0.start.x, a0.start.y);
  frames(w, 2);
  const guard = watch(w).find((a) => a.area === town && a.life!.post)!;
  assert.ok(guard, "a sentry is on a gate");
  pl.x = guard.x - 20; pl.y = guard.y; pl.facing = "right";
  frames(w, 2);
  ledgerOf(w, settlementOf(guard)!).resisting = w.day + 1; // (these are about the fight: it has already refused to be arrested, sim/justice.ts)
  events(w);
  return guard;
}
const slam = (w: World) => { frames(w, 1, { ix: 0, iy: 0, use: false, attack: true }); frames(w, 70); };

test("a new golem is at full health, and health only comes back through its core's energy", () => {
  const w = newWorld();
  assert.equal(golemHp(player(w)), GOLEM_MAX_HP);
  damageGolem(w, 30, { x: 0, y: 0 });
  frames(w, 60 * 30);
  // the golem starts with no energy, so all that mends it is the trickle (ENERGY.passive a second, spent as it comes in)
  assert.ok(Math.abs(golemHp(player(w)) - (GOLEM_MAX_HP - 30 + ENERGY.passive * 30)) < 1e-3, String(golemHp(player(w))));
});

test("a slam near a guard aggroes them; they thrust until the golem falls, then go back to their routine", () => {
  const w = newWorld();
  const guard = besideGuard(w);
  frames(w, 120);
  assert.equal(golemHp(player(w)), GOLEM_MAX_HP, "standing near is not an attack");
  slam(w);
  assert.ok(guard.life!.fight, "the guard is aggroed");
  frames(w, 60 * 3);
  assert.ok(golemHp(player(w)) < GOLEM_MAX_HP, "and has landed a blow");
  const seen = events(w).map((e) => e.t);
  assert.ok(seen.includes("guardSwing") && seen.includes("golemHurt"));
  frames(w, 60 * 40);
  assert.equal(golemHp(player(w)), 0);
  assert.ok(golemDead(player(w)));
  assert.ok(!guard.life!.fight);
  const at = { x: player(w).x, y: player(w).y };
  frames(w, 60, { ix: 1, iy: 0, use: false, attack: true });
  assert.deepEqual({ x: player(w).x, y: player(w).y }, at, "a fallen golem ignores input");
  assert.equal(player(w).task, null);
});

test("a lone guard above the golem steps round to one side of it to thrust", () => {
  const w = newWorld();
  const guard = besideGuard(w);
  w.actors = w.actors.filter((actor) => actor === guard || !isFolk(actor));
  slam(w);
  const pl = player(w);
  pl.x = guard.x - 40; frames(w, 90);
  pl.x = guard.x; pl.y = guard.y + 20; // open street, south of the guard
  frames(w, 60 * 2);
  assert.ok(guard.life!.fight);
  assert.ok(Math.abs(guard.y - pl.y) <= 5 && Math.abs(guard.x - pl.x) <= GUARD_FIGHT.reach, `beside it: ${guard.x - pl.x}, ${guard.y - pl.y}`);
  assert.ok(guard.facing === "left" || guard.facing === "right");
});

test("a slam far from every guard aggroes nobody", () => {
  const w = newWorld();
  const guard = besideGuard(w);
  player(w).x = guard.x - REACT.notice - 40;
  slam(w);
  assert.ok(watch(w).every((a) => !a.life!.fight));
});

test("a guard that loses sight of the golem searches, then gives it up", () => {
  const w = newWorld();
  const guard = besideGuard(w);
  slam(w);
  player(w).x = guard.x - 600;
  frames(w, 60 * 2);
  assert.ok(guard.life!.fight, "not given up the moment it is gone");
  for (let i = 0; i < 60 * 80 && guard.life!.fight; i++) frames(w, 1);
  assert.ok(!guard.life!.fight);
});

test("health is saved; a fight goes on after a load; an older save is at full health", () => {
  const w = newWorld();
  const guard = besideGuard(w);
  slam(w);
  frames(w, 60 * 3);
  const hp = golemHp(player(w));
  assert.ok(hp < GOLEM_MAX_HP);
  const back = deserialize(serialize(w));
  assert.equal(golemHp(player(back)), hp);
  assert.deepEqual(back.actors.find((a) => a.id === guard.id)!.life!.fight, JSON.parse(JSON.stringify(guard.life!.fight)));
  frames(back, 60 * 5); assert.ok(golemHp(player(back)) < hp, "and they strike again");
  const old = serialize(newWorld()) as unknown as { version: number };
  old.version = 31;
  assert.equal(golemHp(player(deserialize(old))), GOLEM_MAX_HP);
});

const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
const tick = (g: Game, n = 1) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
const press = (g: Game, key: string) => { g.keyDown(key); tick(g); g.keyUp(key); };

test("host: at 0 health the death plays, then the prompt; nothing is saved over; L loads the save", () => {
  const g = new Game(canvas(), canvas());
  g.resume(newWorld());
  damageGolem(g.world, 40, { x: 0, y: 0 });
  assert.ok(g.saveGame("quick"));
  damageGolem(g.world, 999, { x: 0, y: 0 });
  tick(g, 30);
  assert.ok(g.screens.is("play"), "the animation plays first");
  assert.ok(!g.saveGame("quick"));
  press(g, "i");
  press(g, "escape");
  assert.ok(g.screens.is("play"), "no menus while falling");
  tick(g, 60 * 3);
  assert.ok(g.screens.is("death"));
  tick(g, 60);
  press(g, "l");
  assert.ok(g.screens.is("play"));
  assert.equal(golemHp(g.pl), GOLEM_MAX_HP - 40);
});
