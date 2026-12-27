// Goblins (sim/goblins.ts, sim/tribes.ts, content/goblins.ts): people of another sort, who live by routines like any
// townsfolk and are no part of the empire. Hostile, for now: what they do about the golem, how it ends, and what the guild
// pays for it. Where their camps stand is tests/goblinCamps.test.ts; the rule that they are NPCs is docs/sim/npcs-and-creatures.md.
import test from "node:test";
import assert from "node:assert/strict";
import { GOBLIN, GOBLIN_CENSUS, GOBLIN_FIGHTS, TRIBES } from "../src/game/content/goblins";
import { WILD_SITES, siteApproach, siteCentre, siteCrew, wildSite } from "../src/game/content/wildSites";
import { JOBS, PINS } from "../src/game/content/guild";
import { questDef } from "../src/game/content/quests";
import { FLAGS } from "../src/game/content/flags";
import { OVERWORLD_ID } from "../src/game/content/places";
import { createWorld, getArea, player, setFlag, type Actor, type SimEvent, type World } from "../src/game/world/world";
import { deserialize, migrate, serialize } from "../src/game/world/save";
import { stepPlayer, stepWorld } from "../src/game/sim/step";
import { teleportTo } from "../src/game/sim/debug";
import { advanceDayTo } from "../src/game/sim/daytime";
import { damageNpc, golemHp, slainFlag } from "../src/game/sim/combat";
import { ATTACKS } from "../src/game/content/combat";
import { enableLod } from "../src/game/sim/lod";
import { clearedFlag, struckGoblin } from "../src/game/sim/goblins";
import { campCleared, campFolk, campGone, fledFlag, isHostile, isTribal, peaceFlag, stanceOf } from "../src/game/sim/tribes";
import { npcInteractables } from "../src/game/sim/interact";
import { settlementOf } from "../src/game/sim/renown";
import { goalProgress, questReady, takeQuest } from "../src/game/sim/quests";
import { stockBoard } from "../src/game/sim/guild";
import { archetypeOf, isFolk } from "../src/game/sim/folk";

const DT = 1 / 60, SMALL = "camp_mudear", BIG = "camp_redthorn", IDLE = { ix: 0, iy: 0, use: false };
const hyp = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const drain = (w: World): SimEvent[] => { const e = w.events; w.events = []; return e; };
/** The world at an hour, with the golem `far` tiles past the edge of a camp's clearing, on the side the way in is. */
function camp(site = SMALL, hour = 13, far = 26, o: { peace?: boolean; seed?: number; back?: boolean } = {}) {
  const w = createWorld(o.seed ?? 7), s = wildSite(site)!, c = siteCentre(s), way = siteApproach(s), pl = player(w), k = (s.radius + far) * 16;
  for (const f of [FLAGS.golemEye, FLAGS.tutorialDone, FLAGS.golemArm]) setFlag(w, f);
  if (o.peace) w.flags.add(peaceFlag(s.tribe));
  getArea(w, OVERWORLD_ID);
  assert.ok(teleportTo(w, pl, OVERWORLD_ID, c.x + way.x * k, c.y + way.y * k));
  enableLod(w); advanceDayTo(w, hour);
  const all = () => campFolk(w, site), step = (n = 1) => { for (let i = 0; i < n; i++) { stepPlayer(w, DT, IDLE); stepWorld(w, DT); } };
  step(2); drain(w);
  return { w, pl, s, c, all, step, put: (x: number, y: number) => assert.ok(teleportTo(w, pl, OVERWORLD_ID, x, y)) };
}
const raiding = (l: Actor[]) => l.filter((a) => a.life!.raid);
const fighters = (l: Actor[]) => l.filter((a) => GOBLIN_FIGHTS[a.person!.archetype].how !== "none");
const kill = (w: World, a: Actor) => { while (!damageNpc(w, a, ATTACKS.golemSlam).dead); };

// ---------------------------------------------------------------- who they are
test("goblins are people: NPCs with a name, a look and a day of their own, made once; and none of the empire's", () => {
  const { w } = camp(), all = w.actors.filter(isTribal);
  assert.equal(all.length, WILD_SITES.reduce((n, s) => n + siteCrew(s), 0));
  assert.deepEqual(all.map((a) => a.id).sort(), GOBLIN_CENSUS.map((r) => r.id).sort());
  for (const a of all) {
    assert.ok(isFolk(a) && a.person && a.life && !a.skeleton && !a.slime && !a.animal, `${a.id} is an NPC, not a creature`);
    assert.equal(a.definition, "goblin"); assert.equal(archetypeOf(a).people, "goblin");
    assert.ok(a.person.name && !/ /.test(a.person.name), `${a.person.name}: one name`);
    assert.ok(TRIBES[a.person.tribe!] && settlementOf(a) === null, "of a tribe, and of no settlement");
    assert.equal(stanceOf(w, a), "hostile");
  }
  for (const s of WILD_SITES) { const names = campFolk(w, s.id).map((a) => a.person!.name); assert.equal(new Set(names).size, names.length, `${s.id}: ${names}`); }
  assert.ok(w.actors.filter((a) => a.person && !isTribal(a)).every((a) => stanceOf(w, a) === null && !isHostile(w, a)));
});

test("left alone they live their lives: abed by day but for the lookouts, up and about by night, and no thought of the golem", () => {
  const { w, all, step } = camp(SMALL, 12, 26, { peace: true });
  step(60 * 20);
  const doing = () => all().map((a) => `${a.person!.archetype.slice(7)}:${a.life!.act}/${a.life!.pose}`).join(" ");
  assert.ok(all().filter((a) => a.life!.pose === "lie").length >= all().length / 2, doing());
  assert.equal(all().filter((a) => a.life!.act === "post").length, 2, doing());
  advanceDayTo(w, 22); step(60 * 40);
  assert.ok(all().filter((a) => a.life!.pose === "lie").length <= 2, doing());
  assert.ok(all().some((a) => a.life!.act === "post"), doing());
  assert.equal(raiding(all()).length, 0);
});

test("the seam for later: with a tribe at peace the golem walks into their camp and may speak to them; hostile, there is no talking to them", () => {
  const p = camp(SMALL, 22, 4, { peace: true });
  p.put(p.c.x, p.c.y + 40); p.step(60 * 8);
  assert.equal(raiding(p.all()).length, 0); assert.equal(golemHp(p.pl), 100);
  const talk = (w: World) => npcInteractables(w, getArea(w, OVERWORLD_ID)).filter((i) => i.actorId?.startsWith("gob.mudear"));
  assert.ok(talk(p.w).length > 0);
  p.w.flags.delete(peaceFlag("mudear"));
  assert.equal(talk(p.w).length, 0);
  p.step(60 * 3); assert.ok(raiding(p.all()).length > 0, "and it is war again");
  assert.ok(p.w.actors.filter((a) => a.person?.tribe === "redthorn").every((a) => !a.life!.raid), "another tribe has no part in it");
});

// ---------------------------------------------------------------- the fight
test("one that sees the golem yells, and the camp gets up: those who fight come for it, the gatherers run", () => {
  const { w, c, all, step, put } = camp();
  put(c.x, c.y + 40); step(60 * 4);
  const said = drain(w).filter((e) => e.t === "folkSay" && e.urgent);
  assert.ok(said.length > 0, "somebody shouts");
  assert.equal(raiding(all()).length, all().length, all().map((a) => a.life!.raid?.phase ?? a.life!.act).join(" "));
  for (const a of all()) assert.ok(fighters([a]).length ? a.life!.raid!.phase === "chase" : ["scared", "lie"].includes(a.life!.raid!.phase), `${a.id}: ${a.life!.raid!.phase}`);
});

test("they crowd in a few at a time, and give warning of a blow; the golem standing still is hurt by it", () => {
  for (const [site, most] of [[SMALL, GOBLIN.press], [BIG, GOBLIN.pressMany]] as const) {
    const { w, pl, c, all, step, put } = camp(site);
    put(c.x, c.y + 40);
    let clubs = 0, stones = 0;
    for (let t = 0; t < 60 * 14; t++) {
      step(); pl.hp = 100;
      const near = all().filter((a) => a.life!.raid && GOBLIN_FIGHTS[a.person!.archetype].how === "club" && a.life!.raid.swing >= 0);
      assert.ok(near.length <= most, `${site}: ${near.length} at once`);
      for (const e of drain(w)) if (e.t === "golemHurt") { if (e.amount === ATTACKS.goblinStone.damage) stones++; else clubs++; }
    }
    assert.ok(clubs >= 3 && stones >= 1, `${site}: ${clubs} blows and ${stones} stones`);
  }
  for (const f of Object.values(GOBLIN_FIGHTS)) assert.ok(f.how === "none" || f.windup >= 0.4, "time to see it coming");
});

test("a stone comes down where the golem was when it was thrown: one that keeps walking is missed", () => {
  const still = camp(), hit = { stood: 0, walked: 0, thrown: 0 };
  still.put(still.c.x, still.c.y + 30);
  for (let t = 0; t < 60 * 20; t++) { still.step(); still.pl.hp = 100; for (const e of drain(still.w)) if (e.t === "stoneLanded") { hit.thrown++; if (e.hit) hit.stood++; } }
  assert.ok(hit.thrown >= 4 && hit.stood >= hit.thrown * 0.6, `standing still: ${hit.stood} of ${hit.thrown}`);
  const moving = camp(); moving.put(moving.c.x - 40, moving.c.y + 40);
  let n = 0;
  for (let t = 0; t < 60 * 20; t++) {
    stepPlayer(moving.w, DT, { ix: Math.floor(t / 80) % 2 ? -1 : 1, iy: 0, use: false }); stepWorld(moving.w, DT); moving.pl.hp = 100;
    for (const e of drain(moving.w)) if (e.t === "stoneLanded") { n++; if (e.hit) hit.walked++; }
  }
  assert.ok(n >= 3 && hit.walked < n * 0.5, `walking: ${hit.walked} of ${n}`);
});

test("bones on a string: walked through, they rattle, and somebody comes to look", () => {
  const { w, pl, all, step, put } = camp(SMALL, 13);
  const area = getArea(w, OVERWORLD_ID), bones = area.props.filter((p) => p.kind === "goblin_rattle" && p.id.startsWith(SMALL));
  const free = bones.find((p) => { try { put(p.x - 40, p.y - 2); return Math.abs(pl.y - p.y) < 6 && pl.x < p.x - 20; } catch { return false; } })!;
  assert.ok(free, "one that can be walked through");
  for (const a of all()) a.life!.raid = null;
  drain(w);
  let rattled = 0;
  for (let t = 0; t < 60 * 2; t++) { stepPlayer(w, DT, { ix: 1, iy: 0, use: false }); stepWorld(w, DT); rattled += drain(w).filter((e) => e.t === "rattle").length; }
  assert.ok(rattled >= 1 && rattled <= 2, `${rattled}`);
  step(60); assert.ok(raiding(all()).length >= 2, "they heard it");
});

test("chased off, or having lost it, they go home and carry on; they do not follow it across the country", () => {
  const { c, all, step, put } = camp();
  put(c.x, c.y + 40); step(60 * 3); assert.ok(raiding(all()).length > 4);
  const s = wildSite(SMALL)!, way = siteApproach(s);
  put(c.x + way.x * 900, c.y + way.y * 900);
  for (let t = 0; t < 90 && raiding(all()).length; t++) step(60);
  assert.equal(raiding(all()).length, 0, all().map((a) => a.life!.raid?.phase).join(" "));
  assert.ok(all().every((a) => hyp(a, c) < GOBLIN.leash + 400)); assert.equal(all().length, siteCrew(s), "nobody is lost by it");
});

test("struck, one is knocked back and out of its blow; the boss is not to be put off by a punch", () => {
  const { w, pl, c, all, step, put } = camp();
  put(c.x, c.y + 40); step(60 * 3);
  const raider = all().find((a) => a.person!.archetype === "goblin_raider")!, boss = all().find((a) => a.person!.archetype === "goblin_boss")!;
  for (const a of [raider, boss]) { a.life!.raid!.swing = 0.1; struckGoblin(w, a, pl); }
  assert.ok(raider.life!.raid!.hurt > 0 && raider.life!.raid!.swing < 0);
  assert.ok(boss.life!.raid!.hurt <= 0 && boss.life!.raid!.swing >= 0);
});

// ---------------------------------------------------------------- how it ends
test("with enough of them down the rest run for good: the camp is cleared, said once, and stays empty after a load", () => {
  const { w, pl, c, all, step, put } = camp();
  put(c.x, c.y + 40); step(60 * 3);
  assert.ok(takeQuest(w, pl, "job.x", "camp_mudear")); const q = w.quests[0];
  const boss = all().find((a) => a.person!.archetype === "goblin_boss")!, down = [boss, ...fighters(all()).filter((a) => a !== boss).slice(0, 2)];
  for (const a of down) kill(w, a);
  assert.deepEqual(goalProgress(w, pl, q, 0), { have: 3, need: siteCrew(wildSite(SMALL)!), met: false }, "the log counts them");
  pl.hp = 100; step(30);
  assert.ok(all().length && all().every((a) => a.life!.raid?.phase === "rout"), all().map((a) => a.life!.raid?.phase).join(" "));
  const heard: SimEvent[] = [];
  for (let t = 0; t < 60 && all().length; t++) { step(60); heard.push(...drain(w)); }
  step(5); heard.push(...drain(w));
  assert.equal(all().length, 0, `still here: ${all().map((a) => `${a.id} ${Math.round(hyp(a, pl))}`)}`);
  assert.deepEqual(heard.filter((e) => e.t === "campCleared").map((e) => (e as { site: string }).site), [SMALL]);
  assert.ok(campCleared(w, SMALL) && w.flags.has(clearedFlag(SMALL)) && !campCleared(w, BIG));
  assert.deepEqual(campGone(w, SMALL), { gone: 8, of: 8 });
  assert.equal([...w.flags].filter((f) => f.startsWith("gob.mudear.") && (f.endsWith(".fled") || f === slainFlag(f.replace(/\.[a-z]+$/, "")))).length, 8);
  assert.ok(questReady(w, pl, q) && heard.some((e) => e.t === "questReady"), "and the job is done, tents and all");
  // nobody makes them again
  const w2 = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.equal(campFolk(w2, SMALL).length, 0); assert.ok(campCleared(w2, SMALL));
  for (let i = 0; i < 120; i++) stepWorld(w2, DT);
  assert.ok(!w2.events.some((e) => e.t === "campCleared"), "nor is it said twice");
});

test("the guild asks for each camp until it is empty, and never again; a stranger's killing of goblins is no crime", () => {
  const { w, pl, c, all, step, put } = camp();
  const up = () => { w.guild.board = []; w.day += 1; stockBoard(w); return w.guild.board.map((l) => l.quest); };
  const jobs = JOBS.filter((j) => j.goals.some((g) => g.kind === "clear")).map((j) => j.id);
  assert.equal(jobs.length, WILD_SITES.length);
  let board = up(); for (const j of jobs) assert.ok(board.includes(j), j);
  put(c.x, c.y + 40); step(60 * 2);
  for (const a of all()) kill(w, a);
  step(60);
  assert.ok(campCleared(w, SMALL));
  board = up(); assert.ok(!board.includes("camp_mudear") && board.includes("camp_redthorn")); assert.equal(board.length, PINS.length);
  assert.ok(questDef("camp_redthorn")!.reward.coins > questDef("camp_mudear")!.reward.coins, "the far one pays more");
  assert.deepEqual(Object.keys(w.renown).filter((z) => Object.keys(w.renown[z].facts).length), [], "nobody has heard any ill of it");
  assert.ok(!w.actors.some((a) => a.life?.fight) && !w.custody);
  assert.equal(w.corpses.filter((x) => x.plan === "goblin").length, 8, "and they lie where they fell");
  assert.ok(w.corpses.some((x) => x.gear.head === "dented_pot") && w.corpses.filter((x) => x.gear.armR === "goblin_club").length === 4);
  assert.ok(pl);
});

// ---------------------------------------------------------------- saving
test("a fight goes on after a load just where it was", () => {
  const { w, c, all, step, put } = camp();
  put(c.x, c.y + 40); step(60 * 5);
  const w2 = deserialize(JSON.parse(JSON.stringify(serialize(w))));
  assert.deepEqual(campFolk(w2, SMALL).map((a) => [a.id, a.life!.raid?.phase]), all().map((a) => [a.id, a.life!.raid?.phase]));
  enableLod(w2);
  for (let i = 0; i < 60; i++) { stepPlayer(w2, DT, IDLE); stepWorld(w2, DT); }
  assert.ok(raiding(campFolk(w2, SMALL)).length >= 6);
});

test("a save from before goblins gains them, their camps, and room on the board for the jobs", () => {
  const w = createWorld(7); getArea(w, OVERWORLD_ID); stockBoard(w);
  const s = JSON.parse(JSON.stringify(serialize(w)));
  const plain = JOBS.filter((j) => !j.urgent).map((j) => j.id);
  const old = { ...s, version: 50, actors: s.actors.filter((a: Actor) => !a.person?.tribe), flags: s.flags.filter((f: string) => !f.startsWith("census.camp_")), guild: { ...s.guild, board: PINS.map((_, pin) => ({ id: `job.${pin}`, quest: plain[pin], pin })) } };
  assert.equal((migrate(old) as { version: number }).version, 54);
  const back = deserialize(old);
  for (const c of WILD_SITES) assert.equal(campFolk(back, c.id).length, siteCrew(c), c.id);
  back.day += 1; stockBoard(back);
  for (const j of JOBS.filter((x) => x.urgent)) assert.ok(back.guild.board.some((l) => l.quest === j.id), j.id);
  assert.ok(!back.flags.has(fledFlag("gob.mudear.boss.1")));
});
