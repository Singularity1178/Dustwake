// Test helpers: drive the simulation the way the play screen does, without a browser.
import assert from "node:assert/strict";
import { punchCooldown } from "../src/game/sim/punch";
import { createWorld, player, currentArea, hasFlag, setFlag, type Actor, type World } from "../src/game/world/world";
import { FLAGS } from "../src/game/content/flags";
import { stepPlayer, stepWorld, addPlayTime, type PlayerInput } from "../src/game/sim/step";
import { allInteractables, type Interactable } from "../src/game/sim/interact";
import { currentSegment, playSegment, scriptOf } from "../src/game/sim/dialogue";
import type { Game } from "../src/game/game";
import type { SimEvent } from "../src/game/world/world";
import type { PropInst } from "../src/game/world/area";
import { RECIPES } from "../src/game/content/build";
import { RULES } from "../src/game/content/interactions";
import { orderBlueprint, orderRemove } from "../src/game/sim/commands";
import { beginTask } from "../src/game/sim/tasks";
import { checkRune } from "../src/game/sim/ritual";
import { orderRepair } from "../src/game/sim/durability";
import { findPath } from "../src/game/sim/navigation";
import { workReach, workSpot } from "../src/game/sim/construct";

export const DT = 1 / 60;

/** Choose New game on the main menu (screens/mainMenu.ts), as the player would: the question about the tutorial is next. */
export function pickNewGame(g: Game) {
  assert.ok(g.screens.is("title"), "at the main menu");
  for (let i = 0; i < 20; i++) g.update(DT); // presses are ignored while it settles
  if (g.mainMenu.sel !== "new") { g.keyDown("s"); g.update(DT); g.keyUp("s"); }
  assert.equal(g.mainMenu.sel, "new");
  g.keyDown("e"); g.update(DT); g.keyUp("e");
}

/** Answer the question a new game opens with (screens/tutorialPrompt.ts), as the player would: the opening is next. */
export function answerTutorial(g: Game, enable = true) {
  assert.ok(g.screens.is("tutorialPrompt"), "a new game asks about the tutorial first");
  const press = (key: string) => { g.keyDown(key); g.update(DT); g.keyUp(key); };
  for (let i = 0; i < 20; i++) g.update(DT); // presses are ignored while it settles
  if (!enable) press("s");
  press("e");
  assert.ok(g.screens.is("intro"), "then the opening");
}

/** Fill (or set) a body's energy store (sim/energy.ts), keeping anything waiting in its CORE slot. */
export function giveEnergy(a: Actor, mana = 100) {
  a.energy = { feed: null, burn: null, ...a.energy, mana };
}
const NONE: PlayerInput = { ix: 0, iy: 0, use: false };

/** One play-screen frame: player step, then world step (same order as the host). */
export function frame(w: World, input: PlayerInput = NONE) {
  addPlayTime(w, DT);
  const r = stepPlayer(w, DT, input);
  stepWorld(w, DT);
  return r;
}

export function frames(w: World, n: number, input: PlayerInput = NONE) {
  for (let i = 0; i < n; i++) frame(w, input);
}

/** Drain and return events emitted so far. */
export function events(w: World): SimEvent[] {
  const e = w.events;
  w.events = [];
  return e;
}

export function find(w: World, pred: (it: Interactable) => boolean): Interactable {
  const it = allInteractables(w, currentArea(w)).find(pred);
  if (!it) throw new Error("interactable not found");
  return it;
}

/** Stand just below an interactable, facing up at it (as the player would). */
export function standAt(w: World, it: Interactable) {
  const pl = player(w);
  pl.x = it.x; pl.y = it.y + 9; pl.vx = 0; pl.vy = 0; pl.facing = "up";
}

/** Walk up to `it`, press use, and let the resulting work finish (plus a little slack for scheduled effects). */
export function useOn(w: World, it: Interactable) {
  standAt(w, it);
  const r = frame(w, { ix: 0, iy: 0, use: true });
  let guard = 0;
  while (player(w).task && guard++ < 1000) frame(w);
  frames(w, 30);
  return r;
}

/** Let the golem finish what it is at, with everything it has queued (a blueprint is a task for every unit). */
export function finishWork(w: World, limit = 2000) {
  const pl = player(w);
  for (let i = 0; i < limit && (pl.task || pl.queue.length); i++) frame(w);
}

/**
 * Build `recipe` on a tile as play does: its blueprint is set down, and E beside it puts in all it needs from the
 * golem's pack. The golem ends up where it stood before. Returns what was built.
 */
export function build(w: World, recipe: string, tx: number, ty: number): PropInst {
  const pl = player(w), { x, y, facing } = pl, area = currentArea(w), placed = orderBlueprint(w, pl, recipe, tx, ty);
  if (!placed.ok) throw new Error(`${recipe} at ${tx},${ty}: ${placed.reason}`);
  standAt(w, propItem(w, placed.prop.id));
  frame(w, { ix: 0, iy: 0, use: true });
  finishWork(w);
  Object.assign(pl, { x, y, facing, vx: 0, vy: 0 });
  const made = area.props.find((p) => p.kind === RECIPES[recipe].prop && p.x === placed.prop.x && p.y === placed.prop.y);
  if (!made) throw new Error(`${recipe} at ${tx},${ty} was not finished`);
  return made;
}

/** Start taking a prop apart, as E on a marked one does, from wherever the golem stands. */
export function dismantle(w: World, propId: string) {
  const p = currentArea(w).prop(propId)!;
  beginTask(player(w), RULES.dismantle[0].task, { kind: "dismantle", x: p.x, y: p.y, propId });
}
/** Mark a prop with the Remove tool, walk up and take it apart with E. */
export function takeApart(w: World, propId: string) {
  assert.deepEqual(orderRemove(w, player(w), propId), { did: "marked" }, propId);
  standAt(w, propItem(w, propId));
  frame(w, { ix: 0, iy: 0, use: true });
  finishWork(w);
}

/**
 * The punch's pace before the attack was slowed to ATTACK_SPEED. Tests that stage a scene around a blow (a villager's
 * look, a guard's warning) are timed to the world carrying on for this long after it, so `punchAt` still waits it out.
 */
const OLD_PUNCH = { beat: 0.3, hit: 0.09, chain: 0.45 };

/**
 * Throw one punch the way the golem faces, optionally after standing at `it`, let the blow land, then let the world run
 * on for what the whole chain used to take before the attack was slowed (so a test's clock after it is unchanged), and
 * end the swing there: the next punch opens a fresh chain.
 */
export function punchAt(w: World, it?: Interactable) {
  if (it) standAt(w, it);
  const r = frame(w, { ix: 0, iy: 0, use: false, attack: true });
  let guard = 0;
  while (player(w).punch && !player(w).punch!.fired && guard++ < 1000) frame(w);
  const arm = hasFlag(w, FLAGS.golemArm);
  frames(w, Math.round((OLD_PUNCH.beat * (arm ? 1 : 2) + OLD_PUNCH.chain - OLD_PUNCH.hit) / DT));
  delete player(w).punch;
  frames(w, 5);
  return r;
}

/** Start a punch thrown by the iron arm: the golem is mid-chain after a stone-arm punch, so the click opens the second arm's. */
export function startIronPunch(w: World) {
  const pl = player(w);
  pl.punch = { t: punchCooldown(pl), arm: 0, ax: 0, ay: 0, fired: true };
  const r = frame(w, { ix: 0, iy: 0, use: false, attack: true });
  assert.equal(pl.punch?.arm, 1, "the iron arm's punch");
  return r;
}

/** `punchAt`, but thrown by the iron arm (the second punch of the chain). */
export function ironPunchAt(w: World, it?: Interactable) {
  if (it) standAt(w, it);
  const r = startIronPunch(w);
  let guard = 0;
  while (player(w).punch && !player(w).punch!.fired && guard++ < 1000) frame(w);
  frames(w, Math.round((OLD_PUNCH.beat + OLD_PUNCH.chain - OLD_PUNCH.hit) / DT));
  delete player(w).punch;
  frames(w, 5);
  return r;
}

/**
 * Repairs that give the halls' circle all the mana it draws (works.ts): five whole collectors, the artificery's sound
 * one among them, and the breaks between them and the circle. The collectors in its own room, the library and the
 * chapel to the west, and the armory's across the great hall to the east.
 */
export const CIRCLE_FEED = [
  "w.collector_cracked@19,32", "w.collector_broken@17,43", "w.collector_broken@19,67", "w.collector_broken@68,30",
  "w.conduit_broken@19,45", "w.conduit_broken@21,41", "w.conduit_broken@21,36", // the library
  "w.conduit_broken@21,49", "w.conduit_broken@21,50", "w.conduit_broken@21,57", "w.conduit_broken@21,63", // the chapel
  "w.conduit_broken@18,60", // the artificery
  "w.conduit_broken@66,33", "w.conduit_broken@62,36", "w.conduit_broken@57,36", "w.conduit_broken@56,36", // the armory
] as const;
/** Stand clear beside a damaged thing and repair it, as right-click > Repair does. */
export function repairAt(w: World, propId: string) {
  const pl = player(w), a = currentArea(w), p = a.prop(propId)!, way = findPath(w, pl, { ...workSpot(p), range: workReach(p) }, false);
  assert.ok(way, `${propId}: no way to it`);
  if (way.length) Object.assign(pl, way[way.length - 1]);
  pl.vx = pl.vy = 0;
  assert.ok(orderRepair(w, pl, propId), `${propId} can be repaired`);
  finishWork(w);
}
/** All of that repaired at once. */
export function feedCircle(w: World) { for (const id of CIRCLE_FEED) w.areas.get("dungeon")!.setWear(id, 0); }
/** The circle finished and lit, for tests about what comes after: fed, its core in, its gap carved, and charged. */
export function lightCircle(w: World) {
  const dg = w.areas.get("dungeon")!;
  feedCircle(w);
  dg.updateRitual({ core: true, carved: true });
  checkRune(w, dg);
  assert.ok(dg.ritual!.active, "the circle is lit");
  dg.updateRitual({ actT: 5 });
}
/** The library's collector broken again: the circle has less than it draws, and goes out. */
export function starveCircle(w: World) {
  const dg = w.areas.get("dungeon")!;
  dg.setWear(CIRCLE_FEED[1], 60);
  checkRune(w, dg);
  assert.ok(!dg.ritual!.active, "the circle is dark");
}

export const propItem = (w: World, propId: string) => find(w, (i) => i.propId === propId);
export const newWorld = (seed = 12345) => createWorld(seed);

export const GUARDIAN = "npc.guardian";
export const guardianIt = (w: World) => find(w, (i) => i.kind === "npc" && i.actorId === GUARDIAN);

/**
 * Talk to an NPC through the normal interaction path, then play every segment
 * the dialogue offers in order, exactly as the dialogue screen would. Returns
 * the ids of the segments played.
 */
export function talkThrough(w: World, it: Interactable): string[] {
  events(w);
  useOn(w, it);
  const ev = events(w).find((e) => e.t === "dialogue");
  if (!ev || ev.t !== "dialogue") return [];
  const pl = player(w), played: string[] = [];
  let seg = scriptOf(w, ev.npc)!.segments.find((s) => s.id === ev.segment) ?? null;
  while (seg) { played.push(seg.id); seg = playSegment(w, pl, ev.npc, seg); }
  return played;
}
export { currentSegment };

/** Units of `item` lying loose in an area. */
export const onGround = (w: World, item: string, area = currentArea(w).id) =>
  (w.areas.get(area)?.loose ?? []).reduce((n, l) => n + (!l.taken && l.item === item ? l.n ?? 1 : 0), 0);

/** Slam the ground the way the golem faces (it is given its iron arm), see the blow land, and let it get up again. */
export function slamDown(w: World) {
  const pl = player(w);
  if (!hasFlag(w, FLAGS.golemArm)) setFlag(w, FLAGS.golemArm);
  frame(w, { ix: 0, iy: 0, use: false, slam: true });
  assert.equal(pl.task?.kind, "slam");
  for (let i = 0; i < 300 && pl.task && !pl.task.fired; i++) frame(w);
  // (as after `punchAt`: a scene staged round the blow goes on from here)
  pl.task = null;
  frames(w, 36);
}
