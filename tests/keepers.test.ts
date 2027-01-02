// Who keeps the shops, and where they are when they do not: a home and a bed in the town, a day made round the shop's
// hours, the walk between the two, and a save from when they went nowhere (sim/shops.ts, content/folk.ts: keeperDay).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
import { frames } from "./helpers";
import { OVER, WESTWAKE } from "./support/places";
import { goInto, isIn } from "./support/rooms";
import { actorById, createWorld, getArea, player, type Actor, type World } from "../src/game/world/world";
import { roomOf } from "../src/game/world/rooms";
import { spotIn } from "../src/game/world/zones";
import { deserialize, migrate, serialize, SAVE_VERSION } from "../src/game/world/save";
import { ARCHETYPES, CENSUS, ROUTINES } from "../src/game/content/folk";
import { HOMES } from "../src/game/content/homes";
import { SHOPS } from "../src/game/content/shops";
import { ESTABLISHMENTS, interiorId, type Establishment } from "../src/game/content/town";
import { hourOf } from "../src/game/content/daycycle";
import { advanceDayTo } from "../src/game/sim/daytime";
import { teleportTo } from "../src/game/sim/debug";
import { enableLod } from "../src/game/sim/lod";
import { stepWorld } from "../src/game/sim/step";
import { blocksOf, folkPresent, isFolk, planAt } from "../src/game/sim/folk";
import { homeRoom } from "../src/game/sim/homes";
import { npcInteractables } from "../src/game/sim/interact";
import { isKeeper, keeperId, shopOpen, shopOpenAt } from "../src/game/sim/shops";
import { buy, dealRefusal } from "../src/game/sim/trade";
import { scriptIdOf } from "../src/game/sim/dialogue";

const keeper = (w: World, e: Establishment) => actorById(w, keeperId(e))!;
const json = <T>(x: T): T => JSON.parse(JSON.stringify(x));
/** The golem at the cross-roads in the middle of the town, at an hour. */
function town(hour: number, seed = 7, lod = true): World {
  const w = createWorld(seed), s = spotIn(getArea(w, OVER), "idle.cross.s", WESTWAKE)!;
  if (lod) enableLod(w);
  assert.ok(teleportTo(w, player(w), OVER, s.x, s.y));
  advanceDayTo(w, hour); run(w, 0.5);
  return w;
}
/** Later: everybody where the hour says, as coming upon them at that hour finds them. */
function later(w: World, hour: number) { advanceDayTo(w, hour); for (const a of w.actors) if (a.life) a.life.seen = -1e9; run(w, 0.5); }
function run(w: World, seconds: number, each?: () => void) { for (let t = 0; t < seconds - 1e-9; t += 0.1) { stepWorld(w, 0.1); each?.(); w.events = []; } }
function until(w: World, hour: number, done: () => boolean): boolean { const end = Math.floor(w.day) + hour / 24; while (w.day < end && !done()) run(w, 0.1); return done(); }

test("whoever keeps a shop is one of the townsfolk: a trade, a home in the town with a bed in it, and a day with the shop's hours in it", () => {
  const w = town(3), homes = new Set<string>();
  for (const e of ESTABLISHMENTS) {
    const a = keeper(w, e), row = CENSUS.find((r) => r.keeps === e)!;
    assert.ok(a.person && a.life && a.keeper!.name === a.person.name, e);
    assert.equal(a.person.zone, WESTWAKE); assert.equal(ARCHETYPES[a.person.archetype].title, SHOPS[e].keeper.title);
    homes.add(a.person.home);
    const home = homeRoom(a);
    // (the innkeeper sleeps over the taproom, and the guild's clerk has a room there)
    if (!home) assert.equal(a.person.home, "door.tavern");
    else { assert.ok(home && HOMES[home].people.includes(row.id), `${e}: ${home}`); assert.ok(spotIn(getArea(w, OVER), `bed.${HOMES[home].people.indexOf(row.id)}`, home)); }
    assert.equal(ROUTINES[a.person.routine].blocks.filter((b) => b.act === "sleep").length > 0, true);
  }
  assert.deepEqual(ESTABLISHMENTS.filter((e) => !homeRoom(keeper(w, e))).sort(), ["guild", "tavern"]);
  assert.equal(homes.size, ESTABLISHMENTS.length - 1);
});

test("the hours are kept, whoever it is: due at the counter all the while the shop is to be open, and off it soon after", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const w = createWorld(seed); getArea(w, OVER);
    for (const e of ESTABLISHMENTS) {
      const a = keeper(w, e), day = Math.floor(w.day) + 1;
      let away = 0;
      for (let h = 0; h < 24; h += 0.1) {
        const due = planAt(w, a, day + h / 24).act === "keep";
        if (shopOpenAt(SHOPS[e], h)) assert.ok(due, `${seed} ${e} at ${h.toFixed(1)}`); else if (!due) away += 0.1;
      }
      assert.ok(away > 5.5, `${e}: ${away.toFixed(1)} hours to themselves`);
      assert.equal(blocksOf(a)[0].from, 0);
    }
  }
});

test("at two in the morning they are in their beds, and a shop walked into has nobody in it, and says so", () => {
  const w = town(2.5);
  for (const e of ESTABLISHMENTS) {
    const a = keeper(w, e);
    assert.ok(isFolk(a) && !isKeeper(a) && !shopOpen(w, e), e);
    if (!homeRoom(a)) { assert.ok(!folkPresent(a) || a.life!.state === "walk", "upstairs, or on the way"); continue; }
    assert.equal(roomOf(w, a), homeRoom(a), e);
    assert.equal(a.life!.pose, "lie", e);
  }
  const told: string[] = [];
  goInto(w, interiorId("smithy"));
  run(w, 0.3, () => { for (const e of w.events) if (e.t === "message") told.push(e.text); });
  assert.deepEqual(told, [SHOPS.smithy.closedNote]);
  assert.ok(!npcInteractables(w, getArea(w, OVER)).some((i) => i.actorId === keeperId("smithy") && isIn(w, keeper(w, "smithy"), interiorId("smithy"))));
});

test("of a morning the smith walks in from home and opens up in time; at noon goes out for a bite, is back by the hour, and goes off when the day is done", () => {
  const w = town(5.7), a = keeper(w, "smithy"), shop = interiorId("smithy");
  assert.equal(roomOf(w, a), homeRoom(a));
  let street = false, most = 0, at = { x: a.x, y: a.y };
  const walk = (to: number, done: () => boolean) => until(w, to, () => { most = Math.max(most, Math.hypot(a.x - at.x, a.y - at.y)); at = { x: a.x, y: a.y }; street ||= roomOf(w, a) === OVER; return done(); });
  assert.ok(walk(7.1, () => isKeeper(a)), `open at seven, not ${hourOf(w.day).toFixed(2)}`);
  assert.ok(street, "by way of the street");
  assert.ok(most < 24, `on foot all the way (${most.toFixed(1)} px at once)`);
  assert.ok(isIn(w, a, shop) && shopOpen(w, "smithy"));
  later(w, 11.9); assert.ok(isKeeper(a));
  assert.ok(walk(12.1, () => !isKeeper(a)), "shut at noon");
  assert.ok(walk(12.9, () => roomOf(w, a) === interiorId("tavern")), "over at the tavern");
  assert.ok(walk(13.6, () => isKeeper(a)), "and back");
  later(w, 17.9); assert.ok(isKeeper(a));
  street = false;
  assert.ok(walk(18.1, () => !isKeeper(a))); assert.ok(walk(18.8, () => roomOf(w, a) === OVER), "out of the door");
  // and the night finds them at home
  later(w, 23.5);
  assert.equal(roomOf(w, a), homeRoom(a)); assert.ok(a.life!.pose === "lie");
});

test("away from the counter a shopkeeper is anybody: they can be spoken to where they are, but there is nothing to buy of them", () => {
  const w = town(18.7), a = keeper(w, "armory"), pl = player(w);
  assert.ok(isFolk(a) && folkPresent(a));
  enter(w, a);
  const it = npcInteractables(w, getArea(w, OVER)).find((i) => i.actorId === a.id);
  assert.equal(it?.kind, "folk");
  assert.notEqual(scriptIdOf(w, a.id), "shopkeeper");
  pl.coins = 1e6;
  assert.ok(dealRefusal(w, pl, a)); assert.ok(!buy(w, pl, a.id, "dirt", 1).ok); assert.equal(pl.coins, 1e6);
  // and at the counter, there is
  goInto(w, interiorId("armory")); later(w, 10);
  assert.ok(isKeeper(a)); assert.equal(scriptIdOf(w, a.id), "shopkeeper");
});
function enter(w: World, a: Actor) { const pl = player(w); pl.area = a.area; pl.x = a.x; pl.y = a.y + 12; run(w, 0.1); }

test("a save with a shopkeeper half-way home carries on as the game it was made from does", () => {
  const w = town(17.95, 7, false), a = keeper(w, "tailor");
  assert.ok(until(w, 19, () => !isKeeper(a) && roomOf(w, a) === OVER));
  const back = deserialize(json(serialize(w)));
  run(w, 15); run(back, 15);
  // (anybody on the move may be a tick's walk out after a load, whoever they are)
  for (const e of ESTABLISHMENTS) {
    const x = keeper(back, e), y = keeper(w, e), as = (k: Actor) => [k.kind, k.person, k.life!.plan, k.life!.act, k.life!.state, k.life!.spot, roomOf(k === x ? back : w, k)];
    assert.deepEqual(json(as(x)), json(as(y)), e);
    assert.ok(Math.hypot(x.x - y.x, x.y - y.y) < 6, `${e}: ${Math.hypot(x.x - y.x, x.y - y.y).toFixed(1)} px out`);
  }
});

test("a save from before (v64) keeps its shopkeepers, and gives them somewhere to go: their names as they were, the same homes as in a new game, and nobody left in a wall by the beds moved in", () => {
  const w = town(3), s = json(serialize(w)) as any;
  const home = HOMES[homeRoom(keeper(w, "smithy"))!], lodger = home.people.find((id) => id !== keeperId("smithy"))!;
  s.version = 64;
  for (const a of s.actors) if (a.keeper) {
    const at = spotIn(getArea(w, OVER), "keeper", interiorId(a.keeper.shop))!;
    delete a.person; delete a.life; delete a.keeper.till;
    Object.assign(a, { kind: "keeper", definition: "shopkeeper", x: at.x, y: at.y }); Object.assign(a.keeper, { state: "away", seen: 12 });
  }
  s.actors.find((a: any) => a.id === keeperId("smithy")).keeper.name = "OLD NAME";
  // (the golem is in the smith's house, where the smith's bed has come)
  const bed = spotIn(getArea(w, OVER), `bed.${home.people.indexOf(keeperId("smithy"))}`, home.id)!, pl = s.actors.find((a: any) => a.id === s.playerId);
  Object.assign(pl, { x: bed.x, y: bed.y });
  assert.equal((migrate(json(s)) as { version: number }).version, SAVE_VERSION);
  const up = deserialize(s); enableLod(up);
  assert.equal(keeper(up, "smithy").person!.name, "OLD NAME");
  for (const e of ESTABLISHMENTS) {
    assert.equal(up.actors.filter((a) => a.keeper?.shop === e).length, 1);
    assert.equal(keeper(up, e).person!.home, keeper(w, e).person!.home); assert.ok(!("seen" in keeper(up, e).keeper!));
  }
  run(up, 0.5);
  for (const e of ESTABLISHMENTS) if (homeRoom(keeper(up, e))) assert.equal(roomOf(up, keeper(up, e)), homeRoom(keeper(up, e)), `${e} has gone home`);
  const g = player(up), l = actorById(up, lodger)!;
  const x0 = g.x, y0 = g.y; let moved = 0;
  for (const [ix, iy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { frames(up, 40, { ix, iy, use: false }); moved = Math.max(moved, Math.hypot(g.x - x0, g.y - y0)); }
  assert.ok(moved > 4, "the golem is not stuck in the bed");
  assert.ok(roomOf(up, l) === home.id && l.life!.spot?.startsWith("bed."), `${lodger} is in bed`);
});
