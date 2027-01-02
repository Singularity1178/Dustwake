// Shared actor drawing, by the ActorDef's art key: NPC_ART (guardian-shaped
// poses, npcArt.ts), BODY_ART (bodies with power and work, workerArt.ts: the
// worker golem), the golem painter, and the test-only human fixture. Every
// path draws an albedo and an emissive pass, here and when golem vision
// retraces actors each frame into its scratch canvas (view/vision.ts).
import { actorDef } from "../content/actors";
import { coreLook } from "../content/power";
import { drawGolem, type GolemPose } from "../golem";
import { NPC_ART } from "../npcArt";
import { npcPose, type NpcFrame } from "../npcAnim";
import { BODY_ART } from "../workerArt";
import { animPose, initWorkerAnim, taskMotion, type WorkerAnim, type WorkerInput } from "../workerAnim";
import { Pen } from "../util";
import { powered } from "../sim/actorStats";
import { lampsHeld, runeMarks } from "../sim/gear";
import type { Actor, World } from "../world/world";
import { folkSprite, POSE_RATE, SMOOTH, WALK_FRAMES, type FolkArtPose } from "../folkArt";
import { archetypeOf, folkPresent, naturalHead, isRunning, type FolkPose } from "../sim/folk";
import { atHome } from "../sim/homes";
import { peopleOf } from "../content/folk";
import { hash01, hourOf } from "../content/daycycle";
import { keeperPainter } from "../keeperArt";
import { keeperPresent } from "../sim/shops";
import type { Facing } from "../golem";
import { drawHauler, haulerPose } from "../haulerArt";
import { haulerLeg } from "../sim/haulers";
import { drawSlime, slimePose } from "../slimeArt";
import { drawSkeleton, skeletonPose } from "../skeletonArt";
import { goblinPose, goblinSprite } from "../goblinArt";
import { drawAnimal, animalPose } from "../wildlifeArt";
import { beastPose, drawBeast, ewePose, strideOf } from "../beastArt";
import { drawRig, rigPose } from "../rigArt";
import { mountOf, seatOf } from "../sim/riding";
import { carriesLight } from "../sim/travel";
import { bodyMask, paintedMask, raisedMask, spriteMask, type ShadowMask } from "./shadows";
import { gfx } from "./gfx";
import { GUARD_FIGHT } from "../content/combat";
import { drawGuardGolem, guardGolemPose } from "../golemGuardArt";

const QUARTER: Record<Facing, [Facing, Facing]> = { up: ["left", "right"], down: ["right", "left"], left: ["down", "up"], right: ["up", "down"] };

/**
 * What the host eases per actor (game.ts: NpcLook). `worker` is a worker body's animation sequencer (workerAnim.ts,
 * stepped by the host; made at rest on first draw when absent).
 */
interface Look extends NpcFrame { worker?: WorkerAnim }

/** Working: powered, with a task in hand or an order running. Powered with neither is idle, and looks dormant. */
export const actorActive = (a: Actor) => powered(a) && (!!a.task || a.job?.status === "running");

/** What a worker body's animator is told each frame, the look of the core in its socket included. */
export const workerInput = (a: Actor): WorkerInput => ({ powered: powered(a), active: actorActive(a), moving: a.moving, hasCore: !!a.powerCore, gem: coreLook(a.powerCore) });

/** The picture of a working beast, whichever painter has its kind. */
const paintBeast = (p: Pen, x: number, y: number, a: Actor, t: number) => (a.beast!.kind === "ewe" ? drawAnimal(p, x, y, ewePose(a, t)) : drawBeast(p, x, y, beastPose(a, t)));

/**
 * How far off the ground whoever is riding is drawn (px): the height of the seat they are in, and what the stride of the
 * beast under it adds just now. They are no part of its picture, and it is none of theirs (docs/sim/riding.md).
 */
export function riderLift(w: World, a: Actor, t: number): number {
  const m = mountOf(w, a), s = m && seatOf(m);
  if (!m || !s) return 0;
  return s.up + (a.facing === "up" ? s.far ?? 0 : 0) + (m.beast && m.beast.kind !== "ewe" ? strideOf(beastPose(m, t)) : 0);
}

export function drawActor(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, w: World, a: Actor, camX: number, camY: number, t: number, look: Look) {
  if (a.offstage) return;
  // (whoever rides is drawn from the ground their mount stands on: the two never slip a pixel against each other)
  const m = mountOf(w, a), up = m ? riderLift(w, a, t) : 0;
  const d = actorDef(a), x = Math.round(a.x - camX), y = Math.round((m ?? a).y - camY) - up;
  if (d.art.key === "folk") { drawFolk(sc, ec, w, a, x, y, t, !!m); return; }
  if (d.art.key === "keeper") { drawKeeper(sc, ec, a, x, y, t); return; }
  if (a.animal) {
    if (a.animal.state === "gone") return;
    const pose = animalPose(a, t);
    if (gfx.painted) { sc.fillStyle = "rgba(0,0,0,0.32)"; sc.fillRect(x - 9, y - 1, 18, 2); sc.fillRect(x - 6, y - 2, 12, 4); }
    drawAnimal(new Pen(sc, false), x, y, pose);
    drawAnimal(new Pen(ec, true), x, y, pose);
    return;
  }
  if (a.beast) {
    if (gfx.painted) { sc.fillStyle = "rgba(0,0,0,0.32)"; sc.fillRect(x - 12, y - 1, 24, 2); sc.fillRect(x - 9, y - 2, 18, 4); }
    paintBeast(new Pen(sc, false), x, y, a, t);
    paintBeast(new Pen(ec, true), x, y, a, t);
    return;
  }
  if (a.rig) {
    if (gfx.painted) { sc.fillStyle = "rgba(0,0,0,0.38)"; sc.fillRect(x - 19, y - 2, 38, 3); sc.fillRect(x - 15, y - 4, 30, 5); }
    const pose = rigPose(a);
    drawRig(new Pen(sc, false), x, y, pose);
    drawRig(new Pen(ec, true), x, y, pose);
    return;
  }
  if (a.slime) {
    if (gfx.painted) { sc.fillStyle = "rgba(0,0,0,0.32)"; sc.fillRect(x - 7, y - 1, 14, 2); sc.fillRect(x - 5, y - 2, 10, 4); }
    const pose = slimePose(a.slime, a.facing, t, a.definition === "rock_slime");
    drawSlime(new Pen(sc, false), x, y, pose);
    drawSlime(new Pen(ec, true), x, y, pose);
    return;
  }
  if (a.skeleton) {
    if (gfx.painted) { sc.fillStyle = "rgba(0,0,0,0.4)"; sc.fillRect(x - 6, y - 1, 12, 2); sc.fillRect(x - 4, y - 2, 8, 4); }
    const pose = skeletonPose(a.skeleton, a.facing, a.phase, a.moving, t);
    drawSkeleton(new Pen(sc, false), x, y, pose);
    drawSkeleton(new Pen(ec, true), x, y, pose);
    return;
  }
  // (its shadow is the shadow pass's: actorShadowMask; the painted blob only with Graphics > Painted ground shadows)
  if (gfx.painted) {
    const hw = Math.round(d.body.box[0] / 2) + 2;
    sc.fillStyle = "rgba(0,0,0,0.45)";
    sc.fillRect(x - hw, y - 1, hw * 2, 2);
    sc.fillRect(x - hw + 3, y - 3, hw * 2 - 6, 4);
  }
  if (a.hauler) {
    const pose = haulerPose(a.hauler, haulerLeg(a).load, { facing: a.facing, phase: a.phase, moving: a.moving, t });
    drawHauler(new Pen(sc, false), x, y, pose);
    drawHauler(new Pen(ec, true), x, y, pose);
    return;
  }
  const npcArt = NPC_ART[d.art.key];
  if (npcArt) {
    const pose = npcPose(a.facing, t, look);
    npcArt(new Pen(sc, false), x, y, pose);
    npcArt(new Pen(ec, true), x, y, pose);
    return;
  }
  const active = actorActive(a);
  const task = a.task;
  const bodyArt = BODY_ART[d.art.key];
  if (bodyArt) {
    // The sim says powered / working / has a core; the sequencer (stepped by the host) turns that into a posture.
    // Walking and task motion layer on top. Going through a rune adds nothing: it stands, and view/runeTransit.ts takes it apart.
    const anim = (look.worker ??= initWorkerAnim(workerInput(a)));
    const pose = animPose(anim, {
      facing: a.facing, phase: a.phase, moving: a.moving, t, hasCore: !!a.powerCore, colors: d.art.colors,
      task: task ? taskMotion(task.kind, task.t, task.dur) : undefined,
    });
    bodyArt(new Pen(sc, false), x, y, pose);
    bodyArt(new Pen(ec, true), x, y, pose);
    return;
  }
  if (d.art.key === "golem") {
    const pose: GolemPose = {
      facing: a.facing, phase: a.phase, moving: a.moving, hasArm: a.upgrades.includes("golem.arm"),
      dormant: active ? 0 : 1, eye: active ? 1 : 0.1, core: powered(a) ? 0.8 : 0,
      raise: task?.kind === "punch" ? Math.sin(task.t / task.dur * Math.PI * 2) : 0,
      reach: task ? Math.abs(Math.sin(task.t * 8)) : 0, t, back: a.gear.back, runes: runeMarks(w, a), lamps: lampsHeld(a),
    };
    drawGolem(new Pen(sc, false), x, y, pose);
    drawGolem(new Pen(ec, true), x, y, pose);
    return;
  }
  for (const emit of [false, true]) drawFixtureHuman(new Pen(emit ? ec : sc, emit), x, y, a);
}

/**
 * Test fixture only (the `npc_worker` row, art key "human"): intentionally
 * plain. No builder spawns one, no NPCS row names it and no migration creates
 * one (tests/rollout.test.ts), so no production path can show it.
 */
function drawFixtureHuman(p: Pen, x: number, y: number, a: Actor) {
  const stride = a.moving ? Math.round(Math.sin(a.phase) * 2) : 0;
  p.ox = x; p.oy = y;
  p.o(-4, -20, 8, 7, "#b79b7d"); p.o(-5, -13, 10, 9, "#63796a");
  p.r(-4 + stride, -4, 3, 4, "#594a41"); p.r(1 - stride, -4, 3, 4, "#594a41");
}

const isGoblin = (a: Actor) => peopleOf(a.person?.archetype) === "goblin";

/** The watch carries a lit lantern on its rounds after dark, and so does whoever goes in front of a party on the road. */
export function folkLantern(w: World, a: Actor): boolean {
  if (!a.person || !a.life) return false;
  if (a.journey) return carriesLight(w, a);
  if (archetypeOf(a).garb !== "watch") return false;
  const h = hourOf(w.day), dark = h < 5.6 || h > 19.8;
  return dark && (a.life.act === "patrol" || a.life.act === "post" || a.life.act === "lamps") && a.area === a.person.origin;
}

/** Which frame of the spear thrust: 0 drawn back, 1 thrust home, 2 on guard. */
function strikeFrame(L: NonNullable<Actor["life"]>): number {
  const t = L.fight?.swing ?? -1, { windup } = L.fight?.advance ? GUARD_FIGHT.advance : GUARD_FIGHT;
  if (t < 0) return 2;
  if (L.fight?.advance) return t < windup - 0.08 ? 0 : t < windup - 0.03 ? 2 : t < windup + 0.12 ? 1 : 2;
  return t < windup - 0.06 ? 0 : t < windup + 0.18 ? 1 : 2;
}

/** What a soldier does with the spear in hand. */
const UNDER_ARMS: ReadonlySet<FolkPose> = new Set<FolkPose>(["stand", "walk", "ride", "rein", "strike", "chat", "shake", "nod", "point"]);

const guardPose = (a: Actor, t: number) => guardGolemPose({
  facing: a.facing, phase: a.life!.phase, moving: a.moving, t, swing: a.life!.fight?.swing ?? -1, punching: !!a.life!.fight?.advance,
});

/** The pose a townsperson is drawn in this frame: the sim's posture plus presentation timing (step, motion, blink). */
export function folkArtPose(w: World, a: Actor, t: number): FolkArtPose {
  const L = a.life!, off = hash01(a.id, 3) * 10;
  // at a run, whether they are after the golem or getting away from it; the watch run with the spear levelled
  const sprint = isRunning(a) && !archetypeOf(a).construct, charge = sprint && !!L.fight;
  const rate = POSE_RATE[L.pose] ?? 0;
  // `rate` counts the ends of a motion a second; a smooth one passes through a middle frame on the way
  const n = SMOOTH.has(L.pose) ? 2 : 1;
  let frame = L.pose === "walk" ? Math.floor(L.phase * 2) % WALK_FRAMES : rate ? Math.floor((t * rate + off) * n) % (2 * n) : 0;
  if (L.pose === "strike" || charge) frame = strikeFrame(L);
  if (L.pose === "drink" || L.pose === "sup") frame = (t + off) % 5 < 1.3 ? 1 : 0;
  return {
    // a shake of the head is the head turning a quarter turn each way in turn
    facing: a.facing, head: L.pose === "shake" ? QUARTER[a.facing][frame & 1] : naturalHead(a.facing, L.head), pose: charge ? "strike" : L.pose, frame, carry: L.carry,
    runFrame: sprint ? Math.floor(L.phase * 1.3) % WALK_FRAMES : undefined,
    lantern: folkLantern(w, a), pole: L.act === "lamps" && !L.fight, blink: L.pose !== "lie" && (t + off) % 3.9 < 0.13,
    ...(archetypeOf(a).garb === "watch" && atHome(w, a) && !L.fight ? { offDuty: true } : {}),
    // (soldiers on the road lay their spears by when they sit down to eat or see to the horses)
    ...(a.journey && archetypeOf(a).garb === "soldier" && !L.fight && !sprint && !UNDER_ARMS.has(L.pose) ? { offDuty: true } : {}),
  };
}

/**
 * The silhouette an actor throws its shadows with (view/shadows.ts), or null where it is not drawn (a townsperson
 * indoors, a shopkeeper out of hours). Painted bodies are not sprites: a rounded column the size of the body stands in.
 */
export function actorShadowMask(w: World, a: Actor): ShadowMask | null {
  const d = actorDef(a), m = mountOf(w, a);
  if (a.offstage) return null;
  // (of somebody in a saddle the mount has the legs)
  if (m && seatOf(m)) return raisedMask(bodyMask(10, 16), seatOf(m)!.up);
  if (a.beast) return a.beast.kind === "ewe" ? bodyMask(16, 13) : bodyMask(a.facing === "up" || a.facing === "down" ? 12 : 24, d.body.height);
  if (a.rig) return bodyMask(a.rig.what === "handcart" ? 20 : a.facing === "up" || a.facing === "down" ? 26 : 36, a.rig.what === "tent" && a.rig.full < 2 ? 6 : d.body.height);
  if (d.art.key === "folk") return a.person && a.life && folkPresent(a) && a.life.pose !== "lie" ? (archetypeOf(a).construct ? bodyMask(16, 27) : isGoblin(a) ? bodyMask(10, a.person.archetype === "goblin_boss" ? 21 : 17) : bodyMask(10, 23)) : null;
  if (d.art.key === "keeper") return a.keeper && keeperPresent(a) ? bodyMask(11, 23) : null;
  if (a.animal) return a.animal.state === "gone" || a.animal.state === "dead" ? null : bodyMask(16, a.animal.species === "deer" ? 18 : 13);
  if (a.slime) return bodyMask(14, 11);
  if (a.skeleton) return bodyMask(10, 23); // (a townsperson's build)
  const wide = Math.max(8, Math.round(d.body.box[0]) + 2);
  return bodyMask(wide, Math.max(16, Math.min(30, Math.round(wide * 1.5))));
}

/**
 * The exact silhouette of an actor in this frame's pose (Graphics > Exact actor shadows), or null where it is not
 * drawn: a townsperson's sprite (cached with the sprite), the painters' outline otherwise (view/shadows.ts:
 * paintedMask, cached by pose). The poses are worked out as drawActor works them out.
 */
export function actorSilhouette(w: World, a: Actor, t: number, look: Look): ShadowMask | null {
  if (a.offstage) return null;
  const up = a.riding ? riderLift(w, a, t) : 0, m = standing(w, a, t, look);
  return m && up ? raisedMask(m, up) : m;
}
/** The same as if they stood on the ground themselves. */
function standing(w: World, a: Actor, t: number, look: Look): ShadowMask | null {
  const d = actorDef(a);
  if (a.beast) return paintedMask((p, x, y) => paintBeast(p, x, y, a, t));
  if (a.rig) { const pose = rigPose(a); return paintedMask((p, x, y) => drawRig(p, x, y, pose)); }
  if (d.art.key === "folk") {
    if (!a.person || !a.life || !folkPresent(a) || a.life.pose === "lie") return null;
    if (isGoblin(a)) return spriteMask(goblinSprite(a.person.archetype, a.person.look, goblinPose(a, t)));
    const pose = folkArtPose(w, a, t), arch = archetypeOf(a);
    if (arch.construct) { const g = guardPose(a, t); return paintedMask((p, x, y) => drawGuardGolem(p, x, y, g)); }
    return spriteMask(folkSprite(arch.garb, arch.age, a.person.look, pose));
  }
  if (d.art.key === "keeper") {
    if (!a.keeper || !keeperPresent(a)) return null;
    const paint = keeperPainter(a.keeper.shop), pose = { facing: a.facing, state: a.keeper.state, moving: a.moving, phase: a.phase, t, name: a.keeper.name };
    return paintedMask((p, x, y) => paint(p, x, y, pose));
  }
  if (a.animal) {
    if (a.animal.state === "gone" || a.animal.state === "dead") return null;
    const pose = animalPose(a, t);
    return paintedMask((p, x, y) => drawAnimal(p, x, y, pose));
  }
  if (a.slime) {
    const pose = slimePose(a.slime, a.facing, t, a.definition === "rock_slime");
    return paintedMask((p, x, y) => drawSlime(p, x, y, pose));
  }
  if (a.skeleton) {
    const pose = skeletonPose(a.skeleton, a.facing, a.phase, a.moving, t);
    return paintedMask((p, x, y) => drawSkeleton(p, x, y, pose));
  }
  if (a.hauler) {
    const pose = haulerPose(a.hauler, haulerLeg(a).load, { facing: a.facing, phase: a.phase, moving: a.moving, t });
    return paintedMask((p, x, y) => drawHauler(p, x, y, pose));
  }
  const npcArt = NPC_ART[d.art.key];
  if (npcArt) {
    const pose = npcPose(a.facing, t, look);
    return paintedMask((p, x, y) => npcArt(p, x, y, pose));
  }
  const bodyArt = BODY_ART[d.art.key];
  if (bodyArt) {
    if (!look.worker) return actorShadowMask(w, a);
    const task = a.task;
    const pose = animPose(look.worker, {
      facing: a.facing, phase: a.phase, moving: a.moving, t, hasCore: !!a.powerCore,
      task: task ? taskMotion(task.kind, task.t, task.dur) : undefined,
    });
    return paintedMask((p, x, y) => bodyArt(p, x, y, pose));
  }
  if (d.art.key === "golem") {
    const active = actorActive(a), task = a.task;
    const pose: GolemPose = {
      facing: a.facing, phase: a.phase, moving: a.moving, hasArm: a.upgrades.includes("golem.arm"),
      dormant: active ? 0 : 1, eye: active ? 1 : 0.1, core: powered(a) ? 0.8 : 0,
      raise: task?.kind === "punch" ? Math.sin(task.t / task.dur * Math.PI * 2) : 0,
      reach: task ? Math.abs(Math.sin(task.t * 8)) : 0, t, back: a.gear.back, runes: runeMarks(w, a), lamps: lampsHeld(a),
    };
    return paintedMask((p, x, y) => drawGolem(p, x, y, pose));
  }
  return actorShadowMask(w, a);
}

/** A shopkeeper (keeperArt.ts): a soft shadow, then the shop's painter into both passes. Out of hours, nothing. */
function drawKeeper(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, a: Actor, x: number, y: number, t: number) {
  if (!a.keeper || !keeperPresent(a)) return;
  if (gfx.painted) { sc.fillStyle = "rgba(0,0,0,0.32)"; sc.fillRect(x - 6, y - 1, 12, 2); sc.fillRect(x - 4, y - 2, 8, 4); }
  const paint = keeperPainter(a.keeper.shop), pose = { facing: a.facing, state: a.keeper.state, moving: a.moving, phase: a.phase, t, name: a.keeper.name };
  paint(new Pen(sc, false), x, y, pose);
  paint(new Pen(ec, true), x, y, pose);
}

/** A townsperson (folkArt.ts): a soft shadow (not under somebody `up` on something), then the cached sprite into both passes. Indoors, nothing. */
function drawFolk(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, w: World, a: Actor, x: number, y: number, t: number, up: boolean) {
  if (!a.person || !a.life || !folkPresent(a)) return;
  if (isGoblin(a)) {
    const g = goblinPose(a, t), s = goblinSprite(a.person.archetype, a.person.look, g);
    if (gfx.painted && !up && g.act !== "lie") { sc.fillStyle = "rgba(0,0,0,0.32)"; sc.fillRect(x - 5, y - 1, 10, 2); sc.fillRect(x - 3, y - 2, 6, 4); }
    sc.drawImage(s.a, x - s.ax, y - s.ay);
    ec.drawImage(s.e, x - s.ax, y - s.ay);
    return;
  }
  const pose = folkArtPose(w, a, t), arch = archetypeOf(a);
  if (gfx.painted && !up && pose.pose !== "lie") {
    sc.fillStyle = "rgba(0,0,0,0.32)";
    sc.fillRect(x - 5, y - 1, 11, 2); sc.fillRect(x - 3, y - 2, 7, 4);
  }
  if (arch.construct) {
    const g = guardPose(a, t);
    drawGuardGolem(new Pen(sc, false), x, y, g);
    drawGuardGolem(new Pen(ec, true), x, y, g);
    return;
  }
  const s = folkSprite(arch.garb, arch.age, a.person.look, pose);
  // the thrust carries the body a few px forward with it
  const lunge = pose.pose === "strike" && pose.frame === 1 && !a.life.fight?.advance ? 3 : 0;
  x += a.facing === "left" ? -lunge : a.facing === "right" ? lunge : 0;
  y += a.facing === "up" ? -lunge : a.facing === "down" ? lunge : 0;
  sc.drawImage(s.a, x - s.ax, y - s.ay);
  ec.drawImage(s.e, x - s.ax, y - s.ay);
}
