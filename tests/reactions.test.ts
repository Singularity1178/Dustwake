// NPC reactivity (content/reactions.ts, sim/senses.ts, sim/reactions.ts, and townsfolk's part in sim/folk.ts):
// line of sight, what is made of a slam and of harvesting, reporting to the watch, and the watch passing it on.
import { fightOf, GOLEM_MAX_HP, PURSUIT } from "../src/game/content/combat";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, getArea, player, type Actor, type World } from "../src/game/world/world";
import { presenceChanged } from "../src/game/world/presence";
import { serialize, deserialize } from "../src/game/world/save";
import { teleportTo } from "../src/game/sim/debug";
import { advanceDayTo } from "../src/game/sim/daytime";
import { assignDuty, isFolk, archetypeOf, turnHostile } from "../src/game/sim/folk";
import { consider, earshot, hear, seesGolem, witness } from "../src/game/sim/reactions";
import { clearLine, inSight } from "../src/game/sim/senses";
import { REACTORS } from "../src/game/sim/reactors";
import { COMMON_LINES, REACT, REACTION_PROFILES, RESPONSE, SOUNDS, STIMULI, type Outcome, type ReactionStep, type Stimulus } from "../src/game/content/reactions";
import { ARCHETYPES } from "../src/game/content/folk";
import { LINE_MAX } from "../src/game/content/talk";
import { stopOf } from "../src/game/sim/justice";
import { keeperOf } from "../src/game/sim/shops";
import { spotIn } from "../src/game/world/zones";
import { golemHp } from "../src/game/sim/combat";
import { folkArtPose } from "../src/game/view/actors";
import { T } from "../src/game/content/tiles";
import type { Area } from "../src/game/world/area";
import type { Facing } from "../src/game/golem";
import { events, frames, punchAt, slamDown } from "./helpers";
import { OVER, RUINS, TOWN_AT, townStart } from "./support/places";

/** A clear stretch of Westwake's high street, west of the East Gate. */
const AT = { x: TOWN_AT.x + 1500, y: TOWN_AT.y + 684 };
/** A town tree with open ground on its west side. */
const TREE = "westwake/towntree@89,50";

interface Stage { w: World; pl: Actor; add(archetype: string, dx: number, dy: number, facing: Facing): Actor; put(x: number, y: number, facing?: Facing): void }

/**
 * Westwake at noon with only the golem in it (facing east). `add` stands someone relative to it, to stay there,
 * eyes front (a "browse" pose: someone standing idle looks about, and sees a different way each time).
 */
function stage(): Stage {
  const w = createWorld(7), s = townStart(w), pl = player(w);
  assert.ok(teleportTo(w, pl, OVER, s.x, s.y));
  getArea(w, OVER);
  advanceDayTo(w, 12);
  const pool = w.actors.filter(isFolk);
  w.actors = w.actors.filter((a) => !isFolk(a));
  presenceChanged();
  const put = (x: number, y: number, facing: Facing = "right") => { Object.assign(pl, { x, y, facing, vx: 0, vy: 0 }); };
  put(AT.x, AT.y);
  return {
    w, pl, put,
    add(archetype, dx, dy, facing) {
      const a = pool.find((x) => x.person!.archetype === archetype && !w.actors.includes(x));
      assert.ok(a, `someone of ${archetype}`);
      const x = pl.x + dx, y = pl.y + dy;
      a.area = OVER; a.x = x; a.y = y; a.facing = facing;
      assignDuty(a, { act: "post", area: OVER, x, y, facing, until: w.day + 5 });
      Object.assign(a.life!, { plan: "duty", act: "post", state: "do", goal: { x, y, facing }, spot: null, path: [], wait: 1e9, pose: "browse", head: null, glance: 0, cool: 1e9, chat: null, attend: 0, chatCool: 1e9, seen: w.time });
      w.actors.push(a);
      presenceChanged();
      return a;
    },
  };
}

/** Run `f` with a profile's answer to a stimulus fixed to one chain of steps. */
function fixed(profile: string, stimulus: Stimulus, steps: ReactionStep[], f: () => void) {
  const row = REACTION_PROFILES[profile].on, was: Outcome[] | undefined = row[stimulus];
  row[stimulus] = [{ weight: 1, steps }];
  try { f(); } finally { if (was) row[stimulus] = was; else delete row[stimulus]; }
}
const said = (w: World) => events(w).flatMap((e) => (e.t === "folkSay" ? [e] : []));
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

// ------------------------------------------------------------------ data
test("every archetype has a reaction profile; every line fits a bubble; only the watch warns or attacks", () => {
  for (const a of Object.values(ARCHETYPES)) assert.ok(REACTION_PROFILES[a.reactions], `${a.id}: ${a.reactions}`);
  for (const [id, p] of Object.entries(REACTION_PROFILES)) {
    for (const [s, row] of Object.entries(p.on)) {
      assert.ok(STIMULI[s as Stimulus], `${id}: ${s}`);
      assert.ok(row!.reduce((n, o) => n + o.weight, 0) > 0, `${id}.${s}`);
      if (!p.authority) assert.ok(row!.every((o) => !o.steps.includes("warn") && !o.steps.includes("attack")), `${id}.${s}`);
    }
  }
  const pools = [COMMON_LINES, ...Object.values(REACTION_PROFILES).map((p) => p.lines ?? {})];
  for (const pool of pools) for (const line of Object.values(pool).flat()) {
    assert.ok(line.length <= LINE_MAX, line);
    assert.equal(line, line.toUpperCase(), line);
  }
});

// ------------------------------------------------------------------ sight
test("sight: a cone ahead, a small circle all round, a limit of range, and nothing through walls or house fronts", () => {
  const s = { range: 100, fov: 120, near: 20 };
  const open = { tileAtPx: () => T.FLOOR } as unknown as Area, eye = { x: 200, y: 200 };
  const see = (dx: number, dy: number, facing: Facing = "right", area = open) => inSight(area, eye, facing, s, eye.x + dx, eye.y + dy);
  assert.ok(see(80, 0), "ahead");
  assert.ok(see(50, 60), "inside the cone, off to a side");
  assert.ok(!see(10, 60), "outside the cone");
  assert.ok(!see(-60, 0), "behind");
  assert.ok(see(-18, 0), "behind but right at their shoulder");
  assert.ok(!see(120, 0), "too far");
  assert.ok(see(-60, 0, "left"), "turned round");
  for (const t of [T.WALL, T.FRONT, T.THICKET]) {
    const walled = { tileAtPx: (x: number) => (x >= 232 && x < 248 ? t : T.FLOOR) } as unknown as Area;
    assert.ok(!see(80, 0, "right", walled), `tile ${t} hides`);
    assert.ok(!clearLine(walled, 200, 200, 280, 200));
  }
  const barred = { tileAtPx: (x: number) => (x >= 232 && x < 248 ? T.BARS : T.FLOOR) } as unknown as Area;
  assert.ok(see(80, 0, "right", barred), "bars do not");
});

// ------------------------------------------------------------------ the slam
test("a slam nearby: who sees it may stop and stare, then carries on; who has their back turned only hears it", () => {
  fixed("villager", "slam", ["stare"], () => {
    const t = stage();
    const watching = t.add("resident", 70, 0, "left");
    const away = t.add("resident", 70, 16, "right");
    assert.ok(seesGolem(t.w, watching) && !seesGolem(t.w, away));
    events(t.w);
    slamDown(t.w);
    assert.equal(watching.reaction?.stimulus, "slam");
    assert.equal(watching.facing, "left");
    assert.equal(away.reaction?.stimulus, "noise");
    const x = watching.x;
    frames(t.w, 60 * (REACT.stare + 0.5));
    assert.ok(!watching.reaction, "over");
    assert.equal(watching.x, x, "never left the spot");
  });
});

test("a walking villager stops to look, then goes on the way they were going", () => {
  fixed("villager", "slam", ["stare"], () => {
    const t = stage();
    const a = t.add("resident", 120, 0, "left");
    assignDuty(a, { act: "post", area: OVER, x: AT.x + 64, y: AT.y, facing: "left", until: t.w.day + 5 });
    Object.assign(a.life!, { state: "walk", goal: { x: AT.x + 64, y: AT.y, facing: "left" }, path: [], dawdled: true });
    frames(t.w, 20);
    assert.ok(a.moving);
    slamDown(t.w);
    const x = a.x;
    frames(t.w, 30);
    assert.equal(a.x, x, "stopped");
    frames(t.w, 60 * 6);
    assert.ok(a.x < x - 5, "walking again");
  });
});

test("hit by the slam, they run from the golem, back turned or not", () => {
  fixed("villager", "struck", ["flee"], () => {
    const t = stage();
    const a = t.add("resident", 22, 0, "right");
    const before = dist(a, t.pl);
    punchAt(t.w);
    assert.equal(a.reaction?.stimulus, "struck");
    let far = 0;
    for (let i = 0; i < 60 * 5; i++) { frames(t.w, 1); far = Math.max(far, dist(a, t.pl)); }
    assert.ok(far > before + 40, `${far}`);
    assert.ok(!a.reaction);
  });
});

test("punching the air among people troubles nobody; the same blow landing on something does, and so does a slam", () => {
  const t = stage();
  const g = t.add("watch", 80, 0, "left"), by = t.add("resident", 40, 20, "left"), away = t.add("resident", 70, 16, "right");
  for (let i = 0; i < 3; i++) punchAt(t.w);
  for (const a of [g, by, away]) assert.ok(!a.reaction && !a.recall, "seen or heard, it is nothing to them");
  assert.ok(!g.life!.fight);
  slamDown(t.w);
  assert.equal(g.reaction?.stimulus, "disturbance");
  assert.deepEqual(g.reaction?.steps, ["warn"]);
  const u = stage();
  const guard = u.add("watch", 80, 0, "left");
  u.add("resident", 22, 0, "left");
  punchAt(u.w);
  assert.ok(guard.life!.fight, "somebody was hit");
});

// ------------------------------------------------------------------ harvesting
/** Stand the golem west of the town tree, facing it. */
function atTree(t: Stage) {
  const tree = getArea(t.w, OVER).prop(TREE)!;
  assert.ok(tree && !tree.taken);
  t.put(tree.x - 14, tree.y, "right");
  return tree;
}

test("harvesting a town tree: a villager who sees it wants to know what it is doing; one who does not, does not", () => {
  fixed("villager", "harvest", ["confront"], () => {
    const t = stage(), tree = atTree(t);
    const sees = t.add("resident", -60, 0, "right");
    const blind = t.add("resident", -60, 6, "left");
    events(t.w);
    punchAt(t.w);
    assert.ok(tree.dmg > 0, "the blow landed on the tree");
    assert.equal(sees.reaction?.stimulus, "harvest");
    assert.equal(blind.reaction?.stimulus, "noise", "heard, not seen");
    assert.ok(said(t.w).some((e) => e.folk === sees.id && e.urgent && /WHAT('S| IS) IT DOING/.test(e.line)));
  });
});

test("wood cut outside the town is nobody's: no complaint", () => {
  const t = stage();
  const A = getArea(t.w, OVER);
  const wild = A.prop("tree@87,49") ?? A.props.find((p) => p.kind === "tree" && p.x > 3000)!;
  t.put(wild.x - 14, wild.y, "right");
  const a = t.add("resident", -70, 0, "right"), g = t.add("watch", -70, 8, "right");
  witness(t.w, A, { harvested: [wild] });
  assert.ok(!a.reaction && !g.reaction && !g.recall?.warnedAt);
});

// ------------------------------------------------------------------ the watch
test("a guard warns for harvesting, and turns on the golem if it carries on", () => {
  const t = stage();
  atTree(t);
  const g = t.add("watch", -60, 0, "right");
  events(t.w);
  punchAt(t.w);
  assert.deepEqual(g.reaction?.steps, ["warn"]);
  assert.ok(!g.life!.fight, "a warning first");
  assert.ok(said(t.w).some((e) => e.folk === g.id && /WESTWAKE|LAST WARNING/.test(e.line)));
  frames(t.w, 60);
  punchAt(t.w);
  assert.ok(g.life!.fight, "it carried on");
});

test("a guard warns for a slam among people, and turns if there is another; a lone slam only gets a look", () => {
  const t = stage();
  const g = t.add("watch", 80, 0, "left");
  slamDown(t.w);
  assert.equal(g.reaction?.stimulus, "slam", "nobody near the fists");
  assert.ok(!g.recall?.warnedAt && !g.life!.fight);
  frames(t.w, 60 * (REACT.shrug + 3));
  t.add("hunter", 40, 20, "right"); // someone close to where it lands, looking elsewhere
  slamDown(t.w);
  assert.equal(g.reaction?.stimulus, "disturbance");
  assert.ok(!g.life!.fight);
  frames(t.w, 60);
  slamDown(t.w);
  assert.ok(g.life!.fight);
});

test("a warning is forgotten in time", () => {
  const t = stage();
  atTree(t);
  const g = t.add("watch", -60, 0, "right");
  punchAt(t.w);
  frames(t.w, 60 * (REACT.warnMemory + 2));
  punchAt(t.w);
  assert.deepEqual(g.reaction?.steps, ["warn"]);
  assert.ok(!g.life!.fight);
});

test("hitting someone where a guard can see it, or hitting the guard, needs no warning", () => {
  const t = stage();
  const victim = t.add("resident", 22, 0, "left");
  const g = t.add("watch", 90, 8, "left");
  const blind = t.add("watch", -90, 0, "left"); // back turned: they only hear it (until the hue and cry brings them round)
  // (what the blow itself tells them, before any hue and cry)
  frames(t.w, 1, { ix: 0, iy: 0, use: false, attack: true });
  for (let i = 0; i < 60 && victim.hp === undefined; i++) frames(t.w, 1);
  assert.equal(victim.reaction?.stimulus, "struck");
  assert.ok(g.life!.fight);
  assert.ok(!blind.life!.fight, "he saw nothing");
  assert.ok(blind.reaction?.urgent && blind.reaction.steps.includes("investigate"), "but he heard somebody cry out, and comes running");
  const u = stage();
  const hit = u.add("watch", 22, 0, "right");
  punchAt(u.w);
  assert.ok(hit.life!.fight, "hit from behind");
});

// ------------------------------------------------------------------ reporting
test("told of somebody hurt, a guard comes for the golem from far off", () => {
  fixed("villager", "assault", ["report"], () => {
    const t = stage();
    const a = t.add("resident", -60, 0, "right");
    // further west than the golem can be shaken off, and facing away
    const g = t.add("watch", -280, 0, "left");
    assert.ok(!seesGolem(t.w, g));
    events(t.w);
    consider(t.w, a, ["assault"]); // (without the scream, which would fetch them by itself)
    assert.equal(a.reaction?.steps[0], "report");
    assert.ok(!g.life!.fight);
    let told = false;
    for (let i = 0; i < 60 * 20 && !told; i++) { frames(t.w, 1); told = !!g.life!.fight; }
    assert.ok(told, "the news arrived");
    assert.ok(dist(a, g) <= REACT.tell + 2, "face to face");
    assert.ok(dist(g, t.pl) > REACTION_PROFILES.watch.sight.range, "from further off than they can see");
    assert.ok(said(t.w).some((e) => e.folk === a.id && e.to === g.id));
    for (let i = 0; i < 60 * 30 && !stopOf(t.w); i++) frames(t.w, 1);
    assert.equal(stopOf(t.w)?.captor, g.id, "and the guard got there, and took it");
    assert.equal(golemHp(t.pl), GOLEM_MAX_HP, "without a blow (sim/justice.ts)");
  });
});

test("told of a felled tree, a guard comes to say what one who saw it would have said, and fights only if that is ignored", () => {
  fixed("villager", "harvest", ["report"], () => {
    const t = stage();
    atTree(t);
    t.add("resident", -60, 0, "right");
    const g = t.add("watch", -280, 0, "left");
    events(t.w);
    punchAt(t.w);
    assert.ok(until(t, 20, () => !!g.reaction?.called), "the news arrived");
    assert.deepEqual(g.reaction?.steps, ["attend"]);
    assert.ok(said(t.w).some((e) => e.folk === g.id && COMMON_LINES.call!.includes(e.line)));
    assert.ok(until(t, 30, () => g.reaction?.steps[0] === "warn"), "came, and warned it");
    assert.ok(dist(g, t.pl) <= REACT.speak + 2);
    assert.ok(!g.life!.fight && golemHp(t.pl) === GOLEM_MAX_HP);
    frames(t.w, 60 * 2);
    punchAt(t.w);
    assert.ok(until(t, 5, () => !!g.life!.fight), "warned, and it carried on");
  });
});

test("told of a felled tree by the time the golem is somewhere else, a guard who comes across it cautions it", () => {
  fixed("villager", "harvest", ["report"], () => {
    const t = stage();
    const a = t.add("resident", -200, 0, "right"), g = t.add("watch", -230, 0, "right");
    // (it was at a tree a good way off, and is now in the street in front of them)
    const at = { x: t.pl.x - 60, y: t.pl.y }, tree = { x: t.pl.x + 160, y: t.pl.y };
    consider(t.w, a, ["harvest"], tree);
    t.put(at.x, at.y);
    assert.ok(until(t, 20, () => g.reaction?.steps[0] === "caution"));
    frames(t.w, 60 * 5);
    assert.ok(!g.life!.fight && golemHp(t.pl) === GOLEM_MAX_HP);
    assert.ok(g.recall!.warnedUntil! > t.w.time, "and it counts as a warning");
  });
});

test("one warning from the watch does for all in earshot of it, and one chance to heed it", () => {
  const t = stage();
  atTree(t);
  const a = t.add("watch", -60, 0, "right"), b = t.add("watch", -80, 10, "right");
  events(t.w);
  punchAt(t.w);
  assert.equal(said(t.w).filter((e) => REACTION_PROFILES.watch.lines!["warn.harvest"]!.includes(e.line)).length, 1, "said once");
  frames(t.w, 60 * 4);
  assert.ok(!a.life!.fight && !b.life!.fight);
  punchAt(t.w);
  assert.ok(until(t, 2, () => !!a.life!.fight && !!b.life!.fight), "and both know it was ignored");
});

test("a guard come to a scream finds the golem with whoever it hit: they point, and nobody asks it about the noise", () => {
  const t = stage();
  const victim = t.add("resident", 30, 0, "right"), g = t.add("watch", -60, 0, "right");
  consider(t.w, victim, ["struck"]);
  hear(t.w, g, victim, SOUNDS.cry, true);
  assert.ok(until(t, 3, () => !!g.life!.fight));
  assert.equal(g.life!.fight!.level, 2);
});

test("fleeing first, then reporting; with no guard to find they give it up", () => {
  fixed("villager", "struck", ["flee", "report"], () => {
    const t = stage();
    const a = t.add("resident", 22, 0, "left");
    punchAt(t.w);
    assert.deepEqual(a.reaction?.steps, ["flee", "report"]);
    let far = 0;
    for (let i = 0; i < 60 * (REACT.fleeMax + REACT.recover + 1); i++) { frames(t.w, 1); far = Math.max(far, dist(a, t.pl)); }
    assert.ok(!a.reaction);
    assert.ok(far > 50, `${far}`);
  });
});

test("a guard who saw it and warned does not turn hostile on being told of the same thing", () => {
  fixed("villager", "harvest", ["report"], () => {
    const t = stage();
    atTree(t);
    const a = t.add("resident", -70, 0, "right");
    const g = t.add("watch", -90, 0, "right");
    events(t.w);
    punchAt(t.w);
    assert.deepEqual(g.reaction?.steps, ["warn"]);
    frames(t.w, 60 * 5);
    assert.ok(!a.reaction, "told");
    assert.ok(!g.life!.fight);
    assert.ok(said(t.w).some((e) => e.folk === g.id && /I SAW/.test(e.line)));
  });
});

test("a guard on the way to the golem may tell another within earshot, who comes too", () => {
  const run = (chance: number, gap: number) => {
    const was = REACT.spread, look = REACT.look;
    REACT.spread = chance;
    REACT.look = 1e9; // word of mouth alone: nobody looks or listens about them
    try {
      const t = stage();
      const first = t.add("watch", -220, 0, "right");
      // beside the way there, with their back to it all
      const other = t.add("watch", -190, -gap, "up");
      consider(t.w, first, ["struck"]);
      assert.ok(first.life!.fight);
      events(t.w);
      frames(t.w, 60 * 3);
      return { other, first, lines: said(t.w) };
    } finally { REACT.spread = was; REACT.look = look; }
  };
  const heard = run(1, 20);
  assert.ok(heard.other.life!.fight);
  assert.ok(heard.lines.some((e) => e.folk === heard.first.id && e.to === heard.other.id));
  assert.ok(!run(0, 20).other.life!.fight, "may, not must");
  assert.ok(!run(1, 130).other.life!.fight, "out of earshot");
});

test("one chance each: a guard not told is not asked again on the same chase", () => {
  const was = REACT.spread;
  REACT.spread = 0;
  try {
    const t = stage();
    const first = t.add("watch", -150, 0, "right"), other = t.add("watch", -140, -20, "up");
    consider(t.w, first, ["struck"]);
    frames(t.w, 60);
    assert.deepEqual(first.life!.fight!.told, [other.id]);
  } finally { REACT.spread = was; }
});

// ------------------------------------------------------------------ kinds, repeats, saves
test("different kinds of people take the same thing differently", () => {
  const t = stage();
  atTree(t);
  const hunter = t.add("hunter", -50, 0, "right"), guard = t.add("watch", -70, 0, "right");
  assert.equal(archetypeOf(hunter).reactions, "woodsfolk");
  fixed("woodsfolk", "slam", ["flee"], () => punchAt(t.w));
  assert.deepEqual(guard.reaction?.steps, ["warn"]);
  assert.equal(hunter.reaction?.stimulus, "slam", "the woodsfolk care nothing for the tree, only the noise");
});

test("having shrugged something off, they are not asked again at the next blow", () => {
  fixed("villager", "slam", [], () => {
    const t = stage();
    const a = t.add("resident", 70, 0, "left");
    slamDown(t.w);
    assert.ok(!a.reaction && a.recall?.until);
    fixed("villager", "slam", ["stare"], () => {
      punchAt(t.w);
      assert.ok(!a.reaction);
    });
    fixed("villager", "harvest", ["confront"], () => {
      consider(t.w, a, ["harvest"]);
      assert.ok(a.reaction, "something worse still gets through");
    });
  });
});

test("a load changes nothing for them: still mid-reaction, the warning remembered (a save from before v47 starts afresh)", () => {
  fixed("villager", "struck", ["flee", "report"], () => {
    const t = stage();
    atTree(t);
    const g = t.add("watch", -60, 0, "right");
    const a = t.add("resident", -40, 0, "right");
    punchAt(t.w);
    consider(t.w, a, ["struck"]);
    assert.ok(a.reaction && g.recall?.warnedAt !== undefined);
    const save = JSON.parse(JSON.stringify(serialize(t.w))), back = deserialize(save), old = deserialize({ ...save, version: 46 });
    for (const id of [a.id, g.id]) {
      const was = save.actors.find((y: Actor) => y.id === id)!, x = back.actors.find((y) => y.id === id)!, o = old.actors.find((y) => y.id === id)!;
      assert.deepEqual([x.reaction, x.recall], [was.reaction, was.recall], id);
      assert.ok(!o.reaction && !o.recall && !o.life!.fight, id);
    }
    frames(back, 120); // (and it is taken up from there)
  });
});

test("nobody in the woods has a watch to run to", () => {
  const t = stage();
  const a = t.add("hunter", 22, 0, "left");
  a.person!.zone = RUINS;
  t.add("watch", 70, 40, "down");
  fixed("woodsfolk", "struck", ["report"], () => {
    consider(t.w, a, ["struck"]);
    frames(t.w, 2);
    assert.deepEqual(a.reaction?.steps, ["flee", "recover"], "nobody to tell: they get clear of it instead");
  });
});

// ------------------------------------------------------------------ hearing
/** Where a made-up noise comes from, relative to the golem (which stays out of everyone's way). */
const NOISE = { x: AT.x, y: AT.y };
/** Someone this share of a sound's reach west of the noise, back to it, with the golem far off east. */
function listener(t: Stage, archetype: string, share: number, sound = SOUNDS.thud) {
  const profile = REACTION_PROFILES[ARCHETYPES[archetype as keyof typeof ARCHETYPES].reactions];
  const a = t.add(archetype, -share * sound * profile.hearing, 0, "left");
  return a;
}
/** The same noise `n` times, a second apart. */
function racket(t: Stage, who: Actor[], n: number) {
  for (let i = 0; i < n; i++) { for (const a of who) hear(t.w, a, NOISE, SOUNDS.thud); frames(t.w, 60); }
}
/** Take the golem well away from the noise. */
const stepAway = (t: Stage) => t.put(AT.x + 600, AT.y);

test("a close noise: they walk over to where it came from, look about, and go back to their day", () => {
  const t = stage();
  const a = listener(t, "resident", 0.4);
  stepAway(t);
  events(t.w);
  hear(t.w, a, NOISE, SOUNDS.thud);
  assert.deepEqual(a.reaction?.steps, ["listen", "investigate", "search"]);
  let near = Infinity;
  for (let i = 0; i < 60 * 30 && a.reaction; i++) { frames(t.w, 1); near = Math.min(near, dist(a, NOISE)); }
  assert.ok(near <= REACT.arrive + 2, `${near}`);
  assert.ok(!a.reaction, "over");
  assert.ok(said(t.w).some((e) => e.folk === a.id && COMMON_LINES.search!.includes(e.line)));
});

test("a far noise is only wondered at; heard again and again, those nearer go and those further tell the watch", () => {
  const t = stage();
  const walker = listener(t, "resident", 0.65);
  const teller = listener(t, "resident", 0.95);
  const g = t.add("watch", -330, 10, "left"); // out of earshot
  stepAway(t);
  assert.ok(earshot(t.w, g, NOISE, SOUNDS.thud) > 1);
  events(t.w);
  racket(t, [walker, teller], 1);
  assert.deepEqual(walker.reaction?.steps, ["listen"]);
  assert.deepEqual(teller.reaction?.steps, ["listen"]);
  assert.ok(said(t.w).some((e) => COMMON_LINES.listen!.includes(e.line)));
  racket(t, [walker, teller], REACT.persist - 1);
  assert.ok(walker.reaction?.steps.includes("investigate"));
  assert.deepEqual(teller.reaction?.steps, ["report"]);
  let sent = false;
  for (let i = 0; i < 60 * 30 && !sent; i++) { frames(t.w, 1); sent = !!g.reaction; }
  assert.ok(sent, "the guard was told");
  assert.deepEqual(g.reaction?.steps, ["investigate", "search"]);
  assert.ok(!g.life!.fight, "a noise is no cause to attack");
  let near = Infinity;
  for (let i = 0; i < 60 * 30 && g.reaction; i++) { frames(t.w, 1); near = Math.min(near, dist(g, NOISE)); }
  assert.ok(near <= REACT.arrive + 2, `the guard checked it out: ${near}`);
});

test("sounds long apart do not add up; past earshot nothing is heard; a wall muffles", () => {
  const t = stage();
  const a = listener(t, "resident", 0.9);
  const deaf = listener(t, "resident", 1.1);
  stepAway(t);
  for (let i = 0; i < REACT.persist + 1; i++) {
    hear(t.w, a, NOISE, SOUNDS.thud); hear(t.w, deaf, NOISE, SOUNDS.thud);
    assert.deepEqual(a.reaction?.steps, ["listen"]);
    frames(t.w, 60 * (REACT.noiseMemory + 1));
  }
  assert.ok(!deaf.reaction && !deaf.recall);
  const A = getArea(t.w, OVER), open = earshot(t.w, a, NOISE, SOUNDS.thud), was = A.tileAtPx;
  A.tileAtPx = () => T.WALL;
  try { assert.ok(Math.abs(earshot(t.w, a, NOISE, SOUNDS.thud) - open / REACT.muffle) < 1e-9); } finally { A.tileAtPx = was; }
});

test("going to a noise and finding the golem there, they ask it; the watch does not attack for that", () => {
  const t = stage();
  const g = t.add("watch", -110, 0, "left");
  events(t.w);
  hear(t.w, g, t.pl, SOUNDS.thud);
  for (let i = 0; i < 60 * 8 && g.reaction?.steps[0] !== "question"; i++) frames(t.w, 1);
  assert.equal(g.reaction?.steps[0], "question");
  frames(t.w, 60 * (REACT.question + 1));
  assert.ok(!g.reaction && !g.life!.fight);
  assert.ok(said(t.w).some((e) => e.folk === g.id && COMMON_LINES.question!.includes(e.line)));
});

test("a sentry leaves the gate for a close noise only; who has just watched the golem is not puzzled by it", () => {
  const t = stage();
  const far = listener(t, "watch", 0.65), close = listener(t, "watch", 0.4);
  const knows = listener(t, "resident", 0.4);
  stepAway(t);
  far.life!.post = close.life!.post = "watch.test";
  knows.recall = { level: 1, until: t.w.time + REACT.shrug };
  for (let i = 0; i < REACT.persist; i++) { for (const a of [far, close, knows]) hear(t.w, a, NOISE, SOUNDS.thud); frames(t.w, 50); }
  assert.deepEqual(far.reaction?.steps, ["listen"]);
  assert.ok(close.reaction?.steps.includes("investigate") || close.reaction?.steps.includes("search"));
  assert.ok(!knows.reaction);
});

// ------------------------------------------------------------------ awareness of each other (sim/awareness.ts)
/** A guard already after the golem, coming at it from the east. */
function chaser(t: Stage, dx = 60, dy = 0) {
  const g = t.add("watch", dx, dy, "left");
  turnHostile(t.w, g);
  assert.ok(g.life!.fight);
  return g;
}
/** Step until `done`, for at most `seconds`. */
function until(t: Stage, seconds: number, done: () => boolean): boolean {
  for (let i = 0; i < seconds * 60 && !done(); i++) frames(t.w, 1);
  return done();
}

test("a calm street: the golem just being there stirs nobody", () => {
  const t = stage();
  const a = t.add("resident", -60, 0, "right"), g = t.add("watch", -90, 10, "right");
  frames(t.w, 60 * 5);
  assert.ok(!a.reaction && !g.reaction && !g.life!.fight);
});

test("someone who sees the watch after the golem gets clear of it", () => {
  const t = stage();
  chaser(t);
  const a = t.add("resident", -40, 0, "right");
  assert.ok(seesGolem(t.w, a));
  assert.ok(until(t, 1, () => a.reaction?.stimulus === "chase"), "noticed");
  assert.equal(a.reaction!.steps[0], "flee", "too close for anything else");
  assert.ok(until(t, 5, () => dist(a, t.pl) > 70), `${dist(a, t.pl)}`);
});

test("from a safe distance they watch the chase go by", () => {
  fixed("villager", "chase", ["stare"], () => {
    const t = stage();
    chaser(t);
    const a = t.add("resident", -90, 0, "right"), x = a.x;
    assert.ok(seesGolem(t.w, a));
    events(t.w);
    frames(t.w, 30);
    assert.equal(a.reaction?.stimulus, "chase");
    assert.equal(a.x, x);
    assert.ok(events(t.w).some((e) => (e.t === "folkSay" || e.t === "folkChat") && e.folk === a.id), "a word or a look");
  });
});

test("one of the watch who sees the golem being chased joins in, unwarned", () => {
  const t = stage();
  chaser(t);
  const g = t.add("watch", -130, 0, "right");
  assert.ok(until(t, 1, () => !!g.life!.fight));
});

test("one of the watch who sees only a comrade giving chase follows", () => {
  const t = stage();
  const first = chaser(t, 150);
  // west of the guard, looking at them, with the golem behind the onlooker's back
  const g = t.add("watch", 100, 0, "right");
  assert.ok(!seesGolem(t.w, g));
  assert.ok(until(t, 1, () => !!g.life!.fight), `${first.x}`);
});

test("one of the watch who only hears the chase runs to it, sees it and joins", () => {
  const t = stage();
  chaser(t, 40);
  const g = t.add("watch", -200, 0, "left");
  assert.ok(!seesGolem(t.w, g));
  events(t.w);
  assert.ok(until(t, 6, () => !!g.reaction), "heard the shouting");
  assert.ok(g.reaction!.urgent && g.reaction!.steps.includes("investigate"));
  assert.ok(until(t, 15, () => !!g.life!.fight), "came and saw");
});

test("townsfolk who hear a chase wonder what it is", () => {
  const t = stage();
  chaser(t, 40);
  const a = t.add("resident", -170, 0, "left");
  assert.ok(until(t, 2, () => !!a.reaction));
  assert.equal(a.reaction!.stimulus, "noise");
});

test("a sentry does not leave the gate for a chase far off", () => {
  const t = stage();
  chaser(t, 40);
  const g = t.add("watch", -170, 0, "right");
  assert.ok(seesGolem(t.w, g));
  // (the stage's stand-in duty drops a post each tick, so say who is standing one)
  const folk = REACTORS.get("folk")!, was = folk.posted;
  folk.posted = (a) => a === g;
  try {
    frames(t.w, 60);
    assert.ok(!g.life!.fight);
    // close by, the gate is left after all
    g.x = AT.x - 60; g.facing = "right";
    assert.ok(until(t, 2, () => !!g.life!.fight));
  } finally { folk.posted = was; }
});

test("somebody running in fright: the watch go to find out why, others look back the way they came", () => {
  fixed("villager", "struck", ["flee"], () => {
    const t = stage();
    const a = t.add("resident", 22, 0, "right");
    // both east of the runner's way, facing it, with the golem out of their view (too far)
    const g = t.add("watch", 240, 0, "left"), b = t.add("resident", 190, 16, "left");
    assert.ok(!seesGolem(t.w, g) && !seesGolem(t.w, b));
    consider(t.w, a, ["struck"]);
    assert.ok(until(t, 2, () => !!g.reaction && !!b.reaction), "both noticed");
    assert.ok(g.reaction!.steps.includes("investigate"));
    assert.ok(dist(g.reaction!.at!, AT) < 40, "towards where the golem was");
    assert.deepEqual(b.reaction!.steps, ["listen"]);
  });
});

// ------------------------------------------------------------------ losing it (sim/pursuit.ts)
/** Put the golem somewhere no guard on this stage can see or reach by chance. */
const vanish = (t: Stage) => t.put(AT.x - 700, AT.y);
/** Track how near `g` has come to a point while `f` runs. */
function nearest(t: Stage, g: Actor, at: { x: number; y: number }, seconds: number, done: () => boolean) {
  let near = Infinity;
  until(t, seconds, () => { near = Math.min(near, dist(g, at)); return done(); });
  return near;
}

for (const [kind, damage, planted] of [["watch", 8, 5], ["guard_golem", 18, 30]] as const) {
  test(`${kind} advances through contact, hits once and switches to the planted attack up close`, () => {
    const scene = stage(), guard = scene.add(kind, -90, 0, "right"), { w, pl } = scene;
    turnHostile(w, guard);
    assert.ok(until(scene, 4, () => !!guard.life!.fight?.advance));
    const start = guard.x, phase = guard.life!.phase;
    assert.ok(guard.moving && golemHp(pl) === GOLEM_MAX_HP);
    assert.ok(until(scene, 1, () => golemHp(pl) < GOLEM_MAX_HP));
    assert.ok(guard.moving && guard.x > start + 10 && guard.life!.phase > phase);
    if (kind === "watch") {
      const pose = folkArtPose(w, guard, w.time);
      assert.ok(pose.runFrame !== undefined && pose.frame === 1);
    }
    assert.ok(until(scene, 1, () => !guard.life!.fight?.advance));
    assert.ok(guard.life!.fight!.cool > 0);
    assert.deepEqual(events(w).filter(event => event.t === "golemHurt").map(event => event.amount), [damage]);
    assert.ok(until(scene, 3, () => w.events.some(event => event.t === "golemHurt")));
    assert.equal(guard.moving, false);
    assert.equal(w.events.find(event => event.t === "golemHurt")?.amount, planted);
  });

  test(`${kind} commits to its line and misses a sidestep`, () => {
    const scene = stage(), guard = scene.add(kind, -90, 0, "right");
    turnHostile(scene.w, guard);
    assert.ok(until(scene, 4, () => !!guard.life!.fight?.advance));
    const rush = fightOf(kind).advance;
    scene.put(AT.x - 6, AT.y + rush.width + 1);
    assert.ok(until(scene, 1, () => guard.life!.fight!.struck));
    assert.ok(dist(guard, scene.pl) <= rush.reach);
    assert.equal(guard.y, AT.y);
    assert.equal(golemHp(scene.pl), GOLEM_MAX_HP);
  });
}

test("the watch runs down a retreating player without stopping to thrust", () => {
  const scene = stage(), guard = chaser(scene, 56);
  for (let tick = 0; tick < 180 && golemHp(scene.pl) === GOLEM_MAX_HP; tick++) {
    frames(scene.w, 1, { ix: -1, iy: 0, use: false });
  }
  assert.ok(scene.pl.moving && guard.moving && guard.life!.fight?.advance);
  assert.equal(scene.w.events.find(event => event.t === "golemHurt")?.amount, 8);
});

test("losing sight breaks off a thrust but not the run; a search slows to a brisk walk in time, and sight sets them running again", () => {
  const scene = stage(), guard = chaser(scene, 100);
  const speed = () => Math.hypot(guard.vx, guard.vy);
  const running = () => folkArtPose(scene.w, guard, scene.w.time).runFrame !== undefined;
  frames(scene.w, 2);
  assert.ok(speed() > 60 && running());
  assert.ok(until(scene, 2, () => !!guard.life!.fight?.advance));
  scene.pl.vx = -48; frames(scene.w, 1); // (making off west when last seen)
  vanish(scene);
  frames(scene.w, 2);
  assert.ok(!guard.life!.fight!.advance, "nothing to thrust at");
  assert.ok(speed() > 60 && running(), `still at a run: ${speed()}`);
  assert.ok(until(scene, 20, () => guard.life!.fight?.phase === "search" && guard.moving && !guard.life!.fight.door));
  assert.ok(speed() < fightOf("watch").chase - 10 && speed() > ARCHETYPES.watch.speed * 1.5, `a jog to begin with: ${speed()}`);
  assert.ok(until(scene, PURSUIT.tire + 20, () => guard.life!.fight?.phase === "search" && guard.moving && guard.life!.fight.spent > PURSUIT.tire && speed() > 1));
  assert.ok(speed() <= ARCHETYPES.watch.speed * PURSUIT.plod + 1 && !running(), `then a brisk walk: ${speed()}`);
  assert.equal(golemHp(scene.pl), GOLEM_MAX_HP);
  scene.put(guard.x - 90, guard.y); guard.facing = "left"; guard.life!.head = null;
  frames(scene.w, 2);
  assert.ok(speed() > 60 && running());
});

test("a guard that loses sight makes for where it was last seen, not where it went, searches, and gives up", () => {
  const t = stage();
  const g = chaser(t, 120);
  frames(t.w, 30);
  const last = { x: t.pl.x, y: t.pl.y };
  vanish(t);
  events(t.w);
  let searched = false;
  const near = nearest(t, g, last, 90, () => { searched ||= g.life!.fight?.phase === "search"; return !g.life!.fight; });
  assert.ok(near <= 20, `went to the spot: ${near}`);
  assert.ok(searched, "looked round about");
  assert.ok(!g.life!.fight, "gave it up");
  assert.ok(dist(g, t.pl) > 300, "and never knew where it had gone");
  assert.ok(said(t.w).some((e) => e.folk === g.id && COMMON_LINES.gaveup!.includes(e.line)));
});

test("they guess on along the way it was going", () => {
  const t = stage();
  const g = chaser(t, 120);
  frames(t.w, 30);
  t.pl.vx = -48; t.pl.vy = 0; // heading west when last seen
  frames(t.w, 1);
  const lead = { ...g.life!.fight! };
  assert.equal(lead.dx, -1);
  vanish(t);
  assert.ok(until(t, 30, () => g.life!.fight?.phase === "follow"));
  assert.ok(g.life!.fight!.to!.x < lead.at.x - 30, "further on west");
});

test("found again while searching, the chase is on", () => {
  const t = stage();
  const g = chaser(t, 100);
  frames(t.w, 30);
  vanish(t);
  assert.ok(until(t, 40, () => g.life!.fight?.phase === "search"));
  t.put(g.x - 20, g.y);
  assert.ok(until(t, 4, () => g.life!.fight?.unseen === 0));
  assert.ok(until(t, 5, () => golemHp(t.pl) < GOLEM_MAX_HP));
});

test("one who has it in view calls it out to a comrade who has not", () => {
  const t = stage();
  const spotter = chaser(t, 60);
  const other = t.add("watch", 220, 0, "right");
  turnHostile(t.w, other, { x: AT.x + 500, y: AT.y });
  frames(t.w, 2);
  assert.equal(spotter.life!.fight!.unseen, 0);
  assert.ok(dist(other.life!.fight!.at, t.pl) < 2);
});

test("told of an assault, several go to the spot reported, though the golem has left it; a lesser thing sends one", () => {
  const run = (stimulus: "struck" | "harvest") => {
    const t = stage();
    const a = t.add("resident", -200, 0, "right");
    const guards = [t.add("watch", -230, 0, "left"), t.add("watch", -260, 10, "left"), t.add("watch", -290, -10, "left"), t.add("watch", -320, 0, "left")];
    const look = REACT.look, spread = REACT.spread;
    REACT.look = 1e9; REACT.spread = 0;
    try {
      const spot = { x: t.pl.x, y: t.pl.y };
      fixed("villager", stimulus, ["report"], () => consider(t.w, a, [stimulus]));
      vanish(t);
      assert.ok(until(t, 20, () => guards.some((g) => !!g.life!.fight || !!g.reaction?.called)), "told");
      const out = guards.filter((g) => !!g.life!.fight || !!g.reaction?.called);
      for (const g of out) assert.equal(!!g.life!.fight, stimulus === "struck");
      for (const g of out) assert.ok(dist(g.life!.fight?.at ?? g.reaction!.from!, spot) < 2, "the spot, not the golem");
      return out.length;
    } finally { REACT.look = look; REACT.spread = spread; }
  };
  assert.equal(run("struck"), RESPONSE.struck, "to fight");
  assert.equal(run("harvest"), 1, "to have a word");
});

test("someone who cannot see the golem does not know where it has gone", () => {
  fixed("villager", "slam", ["stare"], () => {
    const t = stage();
    const a = t.add("resident", 70, 0, "left");
    slamDown(t.w);
    assert.equal(a.facing, "left");
    t.put(a.x + 400, a.y);
    frames(t.w, 2);
    assert.equal(a.facing, "left", "still looking where it was");
  });
});

test("a shopkeeper has something to say about a slam in the shop, and stays at the counter", () => {
  const w = createWorld(7), pl = player(w);
  const area = getArea(w, OVER), k = keeperOf(w, "town_smithy")!;
  advanceDayTo(w, 10);
  const s = spotIn(area, "keeper", "town_smithy")!;
  w.actors = w.actors.filter((a) => !isFolk(a) || a === k); presenceChanged(); // (no customers, and nobody passing)
  assert.ok(teleportTo(w, pl, OVER, s.x, s.y + 40));
  frames(w, 60 * 2);
  const at = { x: k.x, y: k.y };
  fixed("keeper", "slam", ["confront"], () => fixed("keeper", "disturbance", ["confront"], () => {
    events(w);
    witness(w, area, { strike: { x: pl.x, y: pl.y } });
    assert.ok(k.reaction, "noticed");
    assert.ok(said(w).some((e) => e.folk === k.id));
    frames(w, 60 * 5);
    assert.ok(!k.reaction, "over");
    assert.equal(k.y, at.y);
  }));
});

// ------------------------------------------------------------------ searching as one (sim/search.ts)
/** `n` guards after the golem, bunched up, who then all lose it. Returns them and the team they form. */
function lostBy(t: Stage, n: number) {
  const guards = Array.from({ length: n }, (_, i) => chaser(t, 60 + i * 12));
  frames(t.w, 20);
  vanish(t);
  assert.ok(until(t, 30, () => guards.every((g) => g.life!.fight?.phase === "search")), "all searching");
  return { guards, team: guards[0].life!.fight!.team! };
}

test("those who lose it together search as one, and more of them cover more ground", () => {
  const size = (n: number) => {
    const t = stage();
    const { guards, team } = lostBy(t, n);
    assert.ok(guards.every((g) => g.life!.fight!.team === team), "one team");
    frames(t.w, 2);
    return { spots: team.spots.length, reach: Math.max(...team.spots.map((s) => dist(s, team.centre))) };
  };
  const one = size(1), five = size(5);
  assert.ok(five.spots >= 5 * PURSUIT.spotsEach && five.spots > one.spots, `${one.spots} ${five.spots}`);
  assert.ok(five.reach > one.reach + 40, `${one.reach} ${five.reach}`);
});

test("each takes their own share of it, and they spread out", () => {
  const t = stage();
  const { guards, team } = lostBy(t, 4);
  frames(t.w, 2);
  for (const g of guards) assert.ok(team.spots.some((s) => s.by === g.id), "a share each");
  frames(t.w, 60 * 4);
  const out = guards.filter((g) => !!g.life!.fight);
  const gaps = out.map((g) => Math.min(...out.filter((o) => o !== g).map((o) => dist(o, g))));
  assert.ok(gaps.reduce((a, b) => a + b, 0) / gaps.length > 48, `${gaps}`);
  const going = out.map((g) => g.life!.fight!.spot).filter(Boolean);
  assert.equal(new Set(going).size, going.length, "no two after the same spot");
});

test("a group says each thing once, not one after another", () => {
  const t = stage();
  events(t.w);
  lostBy(t, 5);
  until(t, 120, () => t.w.actors.every((a) => !a.life?.fight));
  const lines = said(t.w).map((e) => e.line);
  for (const kind of ["lost", "gaveup"] as const) {
    const n = lines.filter((l) => COMMON_LINES[kind]!.includes(l)).length;
    assert.ok(n >= 1 && n <= 2, `${kind}: ${n}`);
  }
});
