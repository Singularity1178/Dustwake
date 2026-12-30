// What people do about the golem once it is out of sight, and once it is over: the watch running on, asking people
// (sim/asking.ts), going through doors (sim/doors.ts) and looking behind them (sim/search.ts), knowing it again; and
// everyone else getting clear, hiding, fetching help, and remembering (sim/memory.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fightOf, GOLEM_MAX_HP, PURSUIT } from "../src/game/content/combat";
import { ASK, COMMON_LINES, REACT, REACTION_PROFILES } from "../src/game/content/reactions";
import { ARCHETYPES } from "../src/game/content/folk";
import { LINE_MAX, EXCHANGES } from "../src/game/content/talk";
import { SHOPS } from "../src/game/content/shops";
import { VILLAGES } from "../src/game/content/villages";
import { T } from "../src/game/content/tiles";
import { clearFlag, createWorld, getArea, player, setFlag, type Actor, type World } from "../src/game/world/world";
import { NPC_AWAKE, npcFlag } from "../src/game/content/flags";
import { NPCS } from "../src/game/content/npcs";
import { golemHp } from "../src/game/sim/combat";
import { advanceDayTo } from "../src/game/sim/daytime";
import { keeperOf, keeperTalk } from "../src/game/sim/shops";
import { folkTalk, isRunning, turnHostile } from "../src/game/sim/folk";
import { huntPace, newHunt } from "../src/game/sim/pursuit";
import { testimony } from "../src/game/sim/asking";
import { bear, grudge, lastSaw, noteSighting, wayName } from "../src/game/sim/memory";
import { doorstep } from "../src/game/sim/doors";
import { roomOf } from "../src/game/world/rooms";
import { doorMid, doorOut, houseById, housesOf } from "../src/game/world/houses";
import { isHome } from "../src/game/content/homes";
import { barred } from "../src/game/sim/homes";
import { consider, seesGolem, witness } from "../src/game/sim/reactions";
import { serialize, deserialize } from "../src/game/world/save";
import { folkArtPose } from "../src/game/view/actors";
import { events, frame, frames, punchAt, slamDown } from "./helpers";
import { navGrid, sweptFree } from "../src/game/sim/navigation";
import { OVER } from "./support/places";
import { AT, chaser, dist, fixed, placeInside, said, shopDoor, shopWayOut, stage, until, walkOut, type Stage } from "./support/stage";

const speed = (a: Actor) => Math.hypot(a.vx, a.vy);
const RUN = fightOf("watch").chase, WALK = ARCHETYPES.watch.speed;
/** Somewhere nobody on this stage can see it or come on it by chance. */
const vanish = (t: Stage) => t.put(AT.x - 700, AT.y);
/** Did `who` say one of the lines for `step` among these? */
const spoke = (lines: ReturnType<typeof said>, who: Actor, step: string) => {
  const own = (REACTION_PROFILES[ARCHETYPES[who.person?.archetype ?? "resident"].reactions].lines ?? {}) as Record<string, string[]>;
  const pool = [...(own[step] ?? []), ...((COMMON_LINES as Record<string, string[]>)[step] ?? [])];
  const like = pool.map((l) => new RegExp(`^${l.replace(/[.?*+^$()|[\]\\]/g, "\\$&").replace(/\{[A-Z]+\}/g, ".+")}$`));
  return lines.some((e) => e.folk === who.id && like.some((r) => r.test(e.line)));
};
/** Say who has seen what, without anyone having to act it out: `a` saw the golem at a point, going some way, `ago` seconds back. */
function saw(t: Stage, a: Actor, at: { x: number; y: number }, v: { x: number; y: number }) {
  const keep = { x: t.pl.x, y: t.pl.y, vx: t.pl.vx, vy: t.pl.vy };
  Object.assign(t.pl, { x: at.x, y: at.y, vx: v.x, vy: v.y });
  noteSighting(t.w, a);
  Object.assign(t.pl, keep);
}

/** Every shop door in the street, as a hunt remembers the ones it has been behind. (Homes are knocked at.) */
const doorsOf = (t: Stage) => housesOf(getArea(t.w, OVER)).filter((h) => !isHome(h.id)).map((h) => `in:${h.id}`);
/** Is this person in that shop? Or out in the street? */
const isIn = (t: Stage, a: Actor, shop: string) => roomOf(t.w, a) === `town_${shop}`;
const inStreet = (t: Stage, a: Actor) => roomOf(t.w, a) === OVER;

// ------------------------------------------------------------------ data
test("every line with a place or a way filled in still fits a bubble, and the talk of an uproar takes turns", () => {
  const places = [...Object.keys(SHOPS).map((s) => (SHOPS as Record<string, { id: string }>)[s].id), ...VILLAGES.map((v) => v.name)];
  assert.ok(places.length > 6);
  const t = stage(), longest = housesOf(getArea(t.w, OVER)).map((h) => h.name ?? "").reduce((a, b) => (b.length > a.length ? b : a), "");
  assert.ok(longest.length > 10, longest);
  for (const lines of [COMMON_LINES, ...Object.values(REACTION_PROFILES).map((p) => p.lines ?? {})]) {
    for (const line of Object.values(lines).flat()) assert.ok(line!.replace("{PLACE}", longest).replace("{WAY}", "NORTH").length <= LINE_MAX, line);
  }
  assert.ok(EXCHANGES.filter((e) => e.ctx.includes("uproar")).length >= 8);
});

// ------------------------------------------------------------------ pace
test("losing sight of it, they run on: at a full run while the news is fresh, a jog as it goes stale, a brisk walk late in a search", () => {
  const H = newHunt({ x: 0, y: 0 }, true, RUN), pace = (over: Partial<typeof H>) => huntPace({ ...H, ...over }, RUN, WALK);
  assert.equal(pace({ unseen: 0 }), RUN);
  assert.equal(pace({ unseen: 2, news: 2 }), RUN, "two seconds is nothing");
  assert.equal(pace({ unseen: PURSUIT.run, news: PURSUIT.run }), RUN);
  const jog = pace({ unseen: 60, news: 60 });
  assert.ok(jog < RUN && jog > WALK * 2, `a jog: ${jog}`);
  assert.equal(pace({ unseen: 60, news: 0 }), RUN, "a fresh word of it sets them running again");
  const early = pace({ unseen: 8, news: 8, phase: "search", spent: 0 }), late = pace({ unseen: 40, news: 40, phase: "search", spent: PURSUIT.tire });
  assert.ok(early > late && late > WALK, `${early} ${late}`);
});

test("in play: out of sight for two seconds they are still sprinting, on past the corner, and never drop straight to a walk", () => {
  const t = stage(), g = chaser(t, 120);
  frames(t.w, 20);
  t.pl.vx = -48; // heading west when last seen
  frames(t.w, 1);
  const last = { x: t.pl.x, y: t.pl.y };
  vanish(t);
  let was = speed(g), drop = 0, ran = 0, past = Infinity;
  for (let i = 0; i < 60 * 3; i++) {
    frames(t.w, 1);
    if (g.moving && was > 0 && g.life!.fight?.phase !== "there") drop = Math.max(drop, was - speed(g));
    if (g.moving && speed(g) > 60) ran++;
    if (i === 60 * 1) assert.ok(isRunning(g) && folkArtPose(t.w, g, t.w.time).runFrame !== undefined, "drawn at a run");
    past = Math.min(past, g.x - last.x);
    was = g.moving ? speed(g) : 0;
  }
  assert.ok(ran > 60 * 1.6, `at a run for ${(ran / 60).toFixed(1)} s`);
  assert.ok(past < -20, `went on the way it was going, past where it was last seen: ${past.toFixed(0)}`);
  assert.equal(golemHp(t.pl), GOLEM_MAX_HP);
});

test("one who was only told of it runs there too", () => {
  const t = stage(), g = t.add("watch", -300, 0, "left");
  vanish(t); t.put(AT.x + 400, AT.y);
  turnHostile(t.w, g, { x: AT.x, y: AT.y });
  frames(t.w, 30);
  assert.ok(speed(g) > 60, `${speed(g)}`);
});

test("on the move with nothing in sight they glance down each side; at a stop they look where there is something to see", () => {
  const t = stage(), g = chaser(t, 200);
  frames(t.w, 5);
  vanish(t);
  const heads = new Set<string>();
  until(t, 6, () => { if (g.moving && g.life!.head) heads.add(g.life!.head); return heads.size >= 2; });
  assert.ok(heads.size >= 2, [...heads].join());
  const looks = new Set<string>();
  until(t, 8, () => { if (!g.moving && g.life!.fight?.looking) looks.add(g.facing); return false; });
  assert.ok(looks.size >= 2, [...looks].join());
});

// ------------------------------------------------------------------ asking
test("a guard who has lost it goes up to someone and asks; they stop, turn, point, and he runs the way they say", () => {
  const t = stage(), g = chaser(t, 60);
  frames(t.w, 10);
  const by = t.add("resident", 40, 22, "up");
  // (out of the guard's sight round behind him, it went by them going east)
  vanish(t);
  t.w.time += 2; g.life!.fight!.news = 3; g.life!.fight!.unseen = 3;
  saw(t, by, { x: AT.x + 60, y: AT.y }, { x: 80, y: 0 });
  by.recall = { calledAt: t.w.time }; // (keeps it to themselves until they are asked)
  events(t.w);
  fixedHelpful("villager", 1, () => {
    assert.ok(until(t, 12, () => !!g.life!.fight?.ask), "goes to ask");
    assert.equal(g.life!.fight!.ask!.who, by.id);
    assert.ok(until(t, 6, () => by.reaction?.steps[0] === "answer"), "they wait for him");
    assert.ok(until(t, 6, () => !!by.reaction?.told), "and answer");
    assert.ok(dist(g, by) <= ASK.reach + 12, `face to face: ${dist(g, by)}`);
    assert.equal(by.life!.pose, "point");
    assert.equal(by.facing, "right", "pointing east");
    assert.ok(until(t, 3, () => !g.life!.fight?.ask && g.life!.fight?.phase === "go"), "off again");
  });
  const lines = said(t.w);
  assert.ok(spoke(lines, g, "ask"), lines.map((l) => l.line).join(" / "));
  assert.ok(lines.some((l) => l.folk === by.id && l.line.includes("EAST")), "says which way");
  assert.ok(g.life!.fight!.at.x > AT.x + 40 && g.life!.fight!.dx > 0.9, "and that is the lead he takes");
  assert.equal(g.life!.fight!.news < 1, true);
  frames(t.w, 40);
  assert.ok(speed(g) > 60, "at a run");
});

/** Run `f` with a profile as ready to help as this. */
function fixedHelpful(profile: string, helpful: number, f: () => void) {
  const p = REACTION_PROFILES[profile], was = p.helpful;
  p.helpful = helpful;
  try { f(); } finally { p.helpful = was; }
}

test("nobody tells the watch anything they did not see", () => {
  const t = stage(), by = t.add("resident", -60, 0, "left");
  assert.ok(!seesGolem(t.w, by));
  fixedHelpful("villager", 1, () => {
    assert.deepEqual([testimony(t.w, by, 10).lead, testimony(t.w, by, 10).step], [null, "tell.none"], "saw nothing");
    saw(t, by, { x: AT.x - 40, y: AT.y }, { x: 0, y: 60 });
    frames(t.w, 60 * 3);
    assert.equal(testimony(t.w, by, 1).step, "tell.stale", "no newer than what the guard knows himself");
    const way = testimony(t.w, by, 10);
    assert.equal(way.step, "tell.way");
    assert.deepEqual(way.fill, { WAY: "SOUTH" });
    assert.ok(way.lead!.y > AT.y, "reckoned on along the way it was going");
    frames(t.w, 60 * (ASK.memory + 1));
    assert.equal(testimony(t.w, by, 1e6).lead, null, "too long ago to be worth telling");
    by.facing = "right";
    assert.equal(testimony(t.w, by, 10).step, "tell.here", "it is in plain view");
  });
  fixedHelpful("villager", 0, () => {
    assert.equal(testimony(t.w, by, 10).step, "tell.wont", "some will not say");
    bear(t.w, by, "struck");
    assert.equal(testimony(t.w, by, 10).step, "tell.here", "but whoever it has hurt always will");
  });
  assert.deepEqual([wayName(1, 0.2), wayName(-1, 0), wayName(0, 1), wayName(0.1, -1)], ["EAST", "WEST", "SOUTH", "NORTH"]);
});

test("somebody who has just seen it calls out to a guard casting about, without being asked", () => {
  const t = stage(), g = chaser(t, 40);
  frames(t.w, 5);
  // (facing west, where it has gone; the guard with his back to it)
  const by = t.add("resident", 90, 14, "left");
  by.recall = { askedAt: 1e9 }; // (nobody asks them)
  vanish(t);
  g.life!.fight!.checked = doorsOf(t); // (he has tried the shops)
  fixedHelpful("villager", 1, () => {
    assert.ok(until(t, 10, () => (g.life!.fight?.news ?? 0) > 2));
    assert.equal(g.area, OVER);
    Object.assign(g, { x: AT.x - 100, y: AT.y });
    by.x = g.x + 44; by.y = g.y; by.life!.goal = { x: by.x, y: by.y, facing: "left" };
    Object.assign(by.life!.duty!, { x: by.x, y: by.y });
    saw(t, by, { x: g.x - 60, y: g.y }, { x: -90, y: 0 });
    events(t.w);
    assert.ok(until(t, 2, () => !!by.recall?.calledAt), "calls out");
  });
  assert.ok(said(t.w).some((l) => l.folk === by.id && l.line.includes("WEST")));
  assert.ok(g.life!.fight!.news < 1 && g.life!.fight!.dx < -0.9);
});

// ------------------------------------------------------------------ doors
test("a guard who sees it go into a shop comes in after it by the door, a few seconds behind; and follows it out again", () => {
  const t = stage(), door = shopDoor(t.w, "armory"), at = doorstep(door);
  t.put(at.x, at.y + 6);
  const g = t.add("watch", 90, 10, "left");
  turnHostile(t.w, g);
  frames(t.w, 5);
  events(t.w);
  walkOut(t, door);
  assert.ok(inStreet(t, g), "still in the street");
  assert.ok(g.life!.fight!.door === door.id || g.life!.fight!.unseen === 0, "saw where it went (or sees it yet, through the open door)");
  // the golem gets clear of the door and waits
  t.put(t.pl.x, t.pl.y - 60, "down");
  let s = 0;
  while (inStreet(t, g) && s < 60 * 8) { frames(t.w, 1); s++; }
  assert.ok(isIn(t, g, "armory"), "comes in");
  assert.ok(s > 40, `on foot, not at once: ${(s / 60).toFixed(1)} s`);
  assert.ok(events(t.w).some((e) => e.t === "door" && e.open && e.house === "town_armory"), "through the door (and heard)");
  assert.ok(until(t, 6, () => golemHp(t.pl) < GOLEM_MAX_HP), "and goes for it in there");
  // out again
  walkOut(t, shopWayOut(t.w, "armory"));
  assert.ok(isIn(t, g, "armory"));
  t.put(t.pl.x + 40, t.pl.y + 10);
  assert.ok(until(t, 8, () => inStreet(t, g)), "and out after it");
  assert.ok(until(t, 6, () => g.life!.fight?.unseen === 0), "the chase is on again in the street");
});

test("one who did not see it go in does not know; one who asks somebody who did, does", () => {
  const t = stage(), door = shopDoor(t.w, "armory"), at = doorstep(door);
  t.put(at.x, at.y + 4);
  const by = t.add("resident", -50, 26, "right"), g = t.add("watch", -230, 26, "left");
  by.recall = { calledAt: 1e9 };
  assert.ok(seesGolem(t.w, by) && !seesGolem(t.w, g));
  walkOut(t, door);
  assert.equal(lastSaw(t.w, by)?.door, door.id);
  assert.equal(lastSaw(t.w, g), undefined);
  t.put(t.pl.x, t.pl.y - 50);
  // the guard was told of trouble out in the street, and comes to look
  turnHostile(t.w, g, { x: at.x - 60, y: at.y + 30 });
  assert.equal(g.life!.fight!.door, null);
  events(t.w);
  fixedHelpful("villager", 1, () => assert.ok(until(t, 20, () => isIn(t, g, "armory")), "finds his way in"));
  assert.ok(until(t, 3, () => g.life!.fight?.unseen === 0), "and there it is");
});

test("a search looks behind the nearest doors, and finds it hiding in the shop", () => {
  const t = stage(), door = shopDoor(t.w, "armory"), at = doorstep(door);
  const g = chaser(t, 60);
  frames(t.w, 5);
  placeInside(t, "armory"); // gone, and nobody saw where
  t.put(t.pl.x, t.pl.y - 30);
  assert.ok(until(t, 45, () => isIn(t, g, "armory")), "looks inside");
  assert.ok(until(t, 3, () => g.life!.fight?.unseen === 0), "found");
  assert.ok(dist(at, AT) < PURSUIT.doorsWithin);
});

test("with two in there already, the next one keeps the door, and has it when it runs out", () => {
  const t = stage(), door = shopDoor(t.w, "armory"), at = doorstep(door);
  t.put(at.x, at.y + 6);
  const guards = [t.add("watch", 60, 16, "left"), t.add("watch", 84, 20, "left"), t.add("watch", 150, 18, "left")];
  for (const g of guards) turnHostile(t.w, g);
  frames(t.w, 2);
  walkOut(t, door);
  t.put(t.pl.x, t.pl.y - 56, "down");
  t.pl.hp = 1e6; // (it is the door this is about)
  events(t.w);
  assert.ok(until(t, 12, () => guards.some((g) => g.life!.fight?.phase === "hold")), guards.map((g) => `${roomOf(t.w, g)}:${g.life!.fight?.phase}`).join());
  const keeper = guards.find((g) => g.life!.fight?.phase === "hold")!;
  assert.equal(guards.filter((g) => isIn(t, g, "armory")).length, 2);
  assert.ok(inStreet(t, keeper));
  assert.ok(until(t, 4, () => dist(keeper, at) < 34 && !keeper.moving && keeper.facing === "up"), "stands at it, watching it");
  walkOut(t, shopWayOut(t.w, "armory"));
  assert.ok(until(t, 1, () => keeper.life!.fight?.unseen === 0), "and is on it the moment it is out");
});

test("a search knocks at a house where somebody is in; they come to the door, say what they saw, and go back inside", () => {
  const t = stage(), area = getArea(t.w, OVER), h = houseById(area, "home_westwake_townhouse_e")!, home = doorOut(h);
  assert.ok(dist(home, AT) < 400);
  const sit = { x: (h.x + h.w - 3) * 16 + 8, y: (h.y + h.h - 3) * 16 + 10 }, b = t.addAt("resident", OVER, sit.x, sit.y, "up");
  const inside = () => roomOf(t.w, b) === h.id;
  b.life!.duty!.label = "hiding"; // (it is not their own house)
  assert.ok(inside());
  const g = t.addAt("watch", OVER, home.x - 40, home.y + 30, "left");
  vanish(t);
  saw(t, b, { x: home.x + 60, y: home.y + 30 }, { x: 90, y: 0 });
  turnHostile(t.w, g, { x: home.x - 30, y: home.y + 30 });
  g.life!.fight!.checked = doorsOf(t);
  events(t.w);
  fixedHelpful("villager", 1, () => {
    assert.ok(until(t, 45, () => t.w.events.some((e) => e.t === "knock")), "knocks");
    assert.ok(until(t, 9, () => dist(b, doorMid(h)) < 10), "comes to the door");
    assert.ok(until(t, 6, () => !!b.reaction?.told), "answers");
    assert.ok(roomOf(t.w, g) === OVER, "on the step: he was not asked in");
  });
  const lines = said(t.w);
  assert.ok(spoke(lines, g, "knock") && spoke(lines, g, "ask"), lines.map((l) => l.line).join(" / "));
  assert.ok(until(t, 12, () => inside() && !b.reaction && dist(b, sit) < 16), "and back to where they were");
});

test("nothing in the shop: they look round it and come back out, and nobody gives up in there", () => {
  const t = stage(), door = shopDoor(t.w, "armory"), at = doorstep(door);
  const g = t.addAt("watch", OVER, at.x + 40, at.y + 20, "left");
  vanish(t); t.put(AT.x - 900, AT.y);
  turnHostile(t.w, g, { x: at.x, y: at.y, door: door.id });
  let inside = false, gave: string | null = null;
  events(t.w);
  until(t, 100, () => { inside ||= isIn(t, g, "armory"); if (!g.life!.fight) gave = roomOf(t.w, g); return !!gave; });
  assert.ok(inside, "went in");
  assert.equal(gave, OVER, "and gave it up out in the street");
});

test("a chase far out of town is let go", () => {
  const t = stage(), g = chaser(t, 60);
  const zone = getArea(t.w, OVER).base.zones!.find((z) => z.id === "westwake")!;
  g.x = (zone.x + zone.w) * 16 + PURSUIT.leash[1] + 30; t.put(g.x + 80, g.y);
  frames(t.w, 2);
  assert.ok(!g.life!.fight);
  assert.ok(said(t.w).some((l) => COMMON_LINES.beyond!.includes(l.line)));
});

// ------------------------------------------------------------------ how bad it was
test("the worse the thing, the longer they search for it", () => {
  const spent = [1, 2, 3].map((level) => {
    const t = stage(), g = t.add("watch", 60, 0, "left");
    turnHostile(t.w, g, undefined, level);
    assert.equal(g.life!.fight!.level, level);
    vanish(t);
    let secs = 0;
    while (g.life!.fight && secs < 200) { frames(t.w, 60); secs++; }
    return secs;
  });
  assert.ok(spent[0] < spent[1] && spent[1] < spent[2], spent.join(" < "));
});

test("the worse the thing, the further out of town they follow it", () => {
  for (const [level, past, on] of [[1, PURSUIT.leash[1] + 30, false], [2, PURSUIT.leash[1] + 30, true], [2, PURSUIT.leash[2] + 30, false], [3, PURSUIT.leash[2] + 30, true]] as const) {
    const t = stage(), g = t.add("watch", 60, 0, "left");
    turnHostile(t.w, g, undefined, level);
    const zone = getArea(t.w, OVER).base.zones!.find((z) => z.id === "westwake")!;
    g.x = (zone.x + zone.w) * 16 + past; t.put(g.x + 80, g.y);
    frames(t.w, 2);
    assert.equal(!!g.life!.fight, on, `level ${level}, ${past} px out`);
  }
});

test("hurting somebody in the middle of a chase makes it a worse one", () => {
  const t = stage(), g = chaser(t, 60);
  assert.equal(g.life!.fight!.level, 1);
  t.add("resident", 0, -14, "down");
  t.put(t.pl.x, t.pl.y, "up");
  frames(t.w, 2);
  punchAt(t.w);
  assert.equal(g.life!.fight!.level, 2);
});

// ------------------------------------------------------------------ trouble indoors
test("somebody hit in a shop runs out into the street, fetches one of the watch, and he comes in", () => {
  fixed("villager", "struck", ["flee", "report"], () => {
    const t = stage(), door = shopDoor(t.w, "armory"), at = doorstep(door);
    const g = t.addAt("watch", OVER, at.x - 320, at.y + 30, "left"); // (further than a scream in there carries)
    placeInside(t, "armory");
    t.w.actors = t.w.actors.filter((a) => a.kind !== "keeper"); // (nobody else to shout for help)
    t.put(t.pl.x + 34, t.pl.y - 20, "left"); // (between the counter and the door, and not in the way of it)
    const a = t.addAt("resident", OVER, t.pl.x - 14, t.pl.y, "left");
    a.hp = 40;
    frames(t.w, 2);
    punchAt(t.w);
    assert.equal(a.reaction?.stimulus, "struck");
    assert.ok(until(t, 10, () => inStreet(t, a)), "out of the door");
    assert.ok(until(t, 25, () => !!g.life!.fight), "found one of the watch");
    assert.equal(g.life!.fight!.door, door.id, "and told him where");
    assert.ok(until(t, 15, () => isIn(t, g, "armory")), "who comes in after it");
    assert.ok(until(t, 5, () => g.life!.fight?.unseen === 0));
  });
});

test("the keeper's shout brings the watch in off the street, as many as it calls for and no more", () => {
  const t = stage(), door = shopDoor(t.w, "smithy"), at = doorstep(door);
  advanceDayTo(t.w, 34); // (ten in the morning: at noon the smith is at lunch)
  const guards = [40, -60, 90, -110, 130].map((dx) => t.addAt("watch", OVER, at.x + dx, at.y + 14, "down"));
  placeInside(t, "smithy");
  const k = keeperOf(t.w, "town_smithy")!;
  frames(t.w, 60 * 2);
  events(t.w);
  witness(t.w, getArea(t.w, OVER), { strike: { x: k.x, y: k.y } });
  assert.ok(k.reaction, "has something to say about it");
  assert.ok(said(t.w).some((l) => l.folk === k.id && COMMON_LINES.callwatch!.includes(l.line)));
  assert.equal(guards.filter((g) => !!g.life!.fight).length, 3);
  assert.ok(until(t, 10, () => guards.some((g) => isIn(t, g, "smithy"))), "in they come");
  assert.ok(grudge(t.w, k) >= 2);
});

test("a keeper it has done harm in front of will not serve it; and wants it on its own side of the counter", () => {
  const t = stage();
  advanceDayTo(t.w, 34);
  placeInside(t, "smithy");
  const k = keeperOf(t.w, "town_smithy")!;
  frames(t.w, 60 * 2);
  events(t.w);
  t.put(k.x + 14, k.y - 4);
  frames(t.w, 2);
  assert.ok(said(t.w).some((l) => l.folk === k.id && COMMON_LINES.trespass!.includes(l.line)));
  const ask = () => { frames(t.w, 60 * 4); events(t.w); keeperTalk(t.w, t.pl, k.id); return events(t.w).flatMap((e) => (e.t === "folkSpoke" ? [e.line] : [])); };
  t.put(k.x, k.y + 30);
  assert.ok(!REACTION_PROFILES.keeper.lines!.refuse!.includes(ask()[0]), "civil enough otherwise");
  bear(t.w, k, "assault");
  assert.ok(REACTION_PROFILES.keeper.lines!.refuse!.includes(ask()[0]));
});

// ------------------------------------------------------------------ afterwards
/** One of the watch who has hunted it and given up, and the golem then well out of the way. */
function gaveUp(t: Stage) {
  const g = chaser(t, 80);
  frames(t.w, 5);
  vanish(t);
  assert.ok(until(t, 110, () => !g.life!.fight), "gave up");
  return g;
}

test("having lost it they know it again on sight; much later they only keep an eye on it", () => {
  const t = stage(), g = gaveUp(t);
  assert.ok(until(t, 10, () => !g.reaction), "got their breath back");
  // back on the high street, looking along it
  Object.assign(g, { x: AT.x, y: AT.y, facing: "left" });
  Object.assign(g.life!, { head: null, goal: { x: AT.x, y: AT.y, facing: "left" }, state: "do", wait: 1e9, pose: "browse", path: [] });
  Object.assign(g.life!.duty!, { x: AT.x, y: AT.y, facing: "left" });
  t.put(AT.x - 90, AT.y);
  events(t.w);
  assert.ok(until(t, 1, () => !!g.life!.fight), "on it again at once");
  assert.ok(spoke(said(t.w), g, "again"));

  const u = stage(), h = u.add("watch", 90, 0, "left");
  h.recall = { waryUntil: u.w.time + 1000 };
  assert.ok(until(u, 1, () => h.reaction?.steps[0] === "shadow"), "watches it");
  assert.ok(!h.life!.fight, "and no more than that");
  frames(u.w, 60);
  u.put(AT.x - 60, AT.y);
  assert.ok(until(u, 6, () => dist(h, u.pl) < REACT.shadowAt + 30), "stays with it, a few paces off");
  assert.ok(dist(h, u.pl) > REACT.shadowAt - 20);
  assert.ok(until(u, REACT.shadow + 4, () => !h.reaction), "then back to the round");
});

test("the watch pass the word: one who was never in the chase knows it too", () => {
  const t = stage(), g = gaveUp(t);
  // (beside it on whichever side is open: where it gives up may be a doorway, or hard against a house)
  const free = navGrid(getArea(t.w, g.area), g).free;
  const [dx, dy] = [[30, 0], [-30, 0], [0, 30], [0, -30]].find(([x, y]) => sweptFree(g, { x: g.x + x, y: g.y + y }, free))!;
  const other = t.addAt("watch", OVER, g.x + dx, g.y + dy, "right");
  assert.ok(until(t, 8, () => (other.recall?.wantedUntil ?? 0) > t.w.time));
});

test("whoever it has hit keeps clear of it afterwards, and will not talk to it", () => {
  const t = stage(), a = t.add("resident", 90, 0, "left");
  bear(t.w, a, "struck");
  t.put(AT.x + 20, AT.y);
  assert.ok(until(t, 1, () => a.reaction?.stimulus === "dread" || a.reaction?.stimulus === undefined && dist(a, t.pl) > 70), "sees it coming");
  assert.ok(until(t, 5, () => dist(a, t.pl) > 80), `${dist(a, t.pl)}`);
  const u = stage(), b = u.add("resident", 24, 0, "right");
  events(u.w);
  folkTalk(u.w, u.pl, b.id);
  const kind = events(u.w).flatMap((e) => (e.t === "folkSpoke" ? [e.line] : []));
  assert.ok(kind.length === 1 && !COMMON_LINES.refuse!.includes(kind[0]), "a stranger is civil");
  Object.assign(b.life!, { attend: 0 });
  bear(u.w, b, "assault");
  folkTalk(u.w, u.pl, b.id);
  const cold = events(u.w).flatMap((e) => (e.t === "folkSpoke" ? [e.line] : []));
  assert.ok(COMMON_LINES.refuse!.includes(cold[0]), cold.join());
});

test("a grudge fades, a worse one is not made lighter by a lesser, and it survives a load", () => {
  const t = stage(), a = t.add("resident", 90, 0, "right");
  assert.equal(grudge(t.w, a), 0);
  bear(t.w, a, "struck"); bear(t.w, a, "chase");
  assert.equal(grudge(t.w, a), 3);
  t.w.time += REACT.grudge.struck[1] + 1;
  assert.equal(grudge(t.w, a), 0);
  bear(t.w, a, "chase");
  assert.equal(grudge(t.w, a), 1);
  const back = deserialize(serialize(t.w));
  assert.deepEqual(back.actors.find((x) => x.id === a.id)!.recall, a.recall);
});

test("one who hides runs to a house, is not to be found while it lasts, and comes out of that door later", () => {
  fixed("villager", "struck", ["flee", "hide"], () => {
    const t = stage(), a = t.add("resident", 22, 0, "right");
    a.life!.duty = null;
    punchAt(t.w);
    const area = getArea(t.w, OVER), hid = () => a.life!.duty?.label === "hiding";
    assert.ok(until(t, 25, hid), `${a.life!.state} ${a.reaction?.steps}`);
    assert.ok(until(t, 8, () => roomOf(t.w, a) !== OVER && !a.moving), "in at the door, and to a corner");
    const room = roomOf(t.w, a), h = houseById(area, room)!;
    assert.ok(isHome(room), "not a shop: anyone can walk in there");
    assert.ok(barred(t.w, area, h), "and it is bolted against the golem");
    t.put(AT.x - 700, AT.y);
    frames(t.w, 60 * 12);
    assert.equal(roomOf(t.w, a), room, "stays in");
    assert.ok(until(t, REACT.hide[1], () => !hid()), "and has had enough of it in the end");
  });
});

test("cornered, they go down on the floor instead of carrying on with their day", () => {
  fixed("villager", "struck", ["flee"], () => {
    const t = stage(), a = t.add("resident", 22, 0, "left"), area = getArea(t.w, OVER);
    const was = area.tileAtPx;
    consider(t.w, a, ["struck"]);
    // walled in on every side but the golem's
    area.tileAtPx = (x, y) => (Math.abs(x - (AT.x + 22)) < 14 && Math.abs(y - AT.y) < 12 ? was.call(area, x, y) : T.WALL);
    try {
      a.reaction!.to = null;
      frames(t.w, 3);
      assert.ok(["cower", "flee"].includes(a.reaction?.steps[0] ?? ""), `${a.reaction?.steps}`);
    } finally { area.tileAtPx = was; }
  });
});

test("word gets round: somebody told of it by a neighbour is uneasy too, and they talk of nothing else", () => {
  const t = stage();
  const a = t.add("resident", 300, 0, "left"), b = t.add("labourer", 324, 0, "right");
  for (const x of [a, b]) Object.assign(x.life!, { act: "socialize", chatCool: 0, wait: 1e9, pose: "stand" });
  bear(t.w, a, "assault");
  // (the plan is a duty, but they are out to talk)
  for (const x of [a, b]) x.life!.duty!.act = "socialize";
  events(t.w);
  let topic: string | undefined;
  until(t, 60, () => { topic ??= a.life!.chat?.ex; return grudge(t.w, b) > 0; });
  assert.equal(grudge(t.w, b), 1, `talked of ${topic}`);
});

test("someone who sees another person hit does something about it, whoever they are", () => {
  for (const kind of ["resident", "labourer", "apprentice", "elder", "adventurer"]) for (let k = 0; k < 4; k++) {
    const t = stage();
    const victim = t.add("hunter", 22, 0, "right"), a = t.add(kind, 68 + k * 7, 6, "left");
    victim.hp = 1000;
    assert.ok(seesGolem(t.w, a), kind);
    punchAt(t.w);
    assert.equal(a.reaction?.stimulus, "assault", kind);
    assert.ok(grudge(t.w, a) >= 2, `${kind} will remember it`);
  }
});

test("the golem tearing past turns heads", () => {
  const t = stage();
  fixed("villager", "rush", ["stare"], () => {
    const a = t.add("resident", 60, 14, "left");
    t.pl.energy = { feed: null, burn: null, mana: 50 };
    for (let i = 0; i < 60 && !a.reaction; i++) frame(t.w, { ix: 1, iy: 0, use: false, sprint: true });
    assert.equal(a.reaction?.stimulus, "rush");
  });
});

// ------------------------------------------------------------------ what is not a person
test("smashing one of the town's labour golems is no small thing: it stops and looks, people say so, and the watch warn, then come for it", () => {
  const t = stage();
  const h = t.w.actors.find((a) => a.kind === "hauler")!;
  Object.assign(h, { x: AT.x + 22, y: AT.y }); Object.assign(h.hauler!, { state: "walk", carry: true, up: 1, path: [], seen: 1e9 });
  const g = t.add("watch", 100, 0, "left"), a = t.add("labourer", 84, 14, "left");
  fixed("labourer", "harvest", ["confront"], () => {
    punchAt(t.w);
    assert.ok(h.hauler!.daze! > 0 && h.facing === "left", "stopped, with its eye on the golem");
    const x = h.x;
    frames(t.w, 30);
    assert.equal(h.x, x);
    assert.equal(a.reaction?.stimulus, "property");
    assert.deepEqual(g.reaction?.steps, ["warn"]);
    frames(t.w, 60 * 2);
    Object.assign(h, { x: AT.x + 22, y: AT.y });
    punchAt(t.w);
    assert.ok(g.life!.fight, "he was warned");
  });
});

test("nobody just hit runs past the golem to reach a guard on the other side of it", () => {
  fixed("villager", "struck", ["report"], () => {
    const t = stage(), a = t.add("resident", 22, 0, "left");
    const g = t.add("watch", -170, 0, "left");
    g.recall = { deafUntil: 1e9 };
    punchAt(t.w);
    let near = Infinity;
    const way: string[] = [];
    for (let i = 0; i < 60 * 12; i++) { frames(t.w, 1); near = Math.min(near, dist(a, t.pl)); if (i % 20 === 0) way.push(`${a.reaction?.steps[0]}@${dist(a, t.pl).toFixed(0)}`); }
    assert.ok(near > 16, `never nearer than it was hit: ${near.toFixed(0)}: ${way.join(" ")}`);
  });
});

test("the Treasury Guardian is no piece of furniture: struck, or with things breaking round it, it says so", () => {
  const w = createWorld(7), pl = player(w), n = w.actors.find((a) => a.npc === "guardian")!;
  setFlag(w, npcFlag(n.id, NPC_AWAKE));
  const words = () => events(w).flatMap((e) => (e.t === "folkSay" && e.folk === n.id ? [e.line] : []));
  Object.assign(pl, { x: n.x, y: n.y + 18, facing: "up" });
  events(w);
  punchAt(w);
  assert.ok(NPCS.guardian.struck!.includes(words()[0]));
  frames(w, 60 * 26);
  Object.assign(pl, { x: n.x, y: n.y + 60, facing: "down" });
  slamDown(w);
  assert.ok(NPCS.guardian.disturbed!.includes(words()[0]));
  clearFlag(w, npcFlag(n.id, NPC_AWAKE));
  frames(w, 60 * 26);
  Object.assign(pl, { x: n.x, y: n.y + 18, facing: "up" });
  events(w);
  punchAt(w);
  assert.deepEqual(words(), [], "asleep, it says nothing");
});

test("the same world plays a chase through a town out the same way twice", () => {
  const play = (): World => {
    const t = stage();
    for (const [k, dx] of [["resident", -60], ["labourer", 120], ["elder", 160]] as const) t.add(k, dx, 24, "left").life!.duty = null;
    const g = chaser(t, 100);
    chaser(t, 130, 10);
    frames(t.w, 30);
    vanish(t);
    frames(t.w, 60 * 25);
    void g;
    return t.w;
  };
  const pose = (w: World) => w.actors.filter((a) => a.id !== player(w).id && a.life).map((a) => [a.id, a.area, a.x, a.y, a.life!.fight?.phase ?? "", a.reaction?.steps ?? []]);
  assert.deepEqual(pose(play()), pose(play()));
});
