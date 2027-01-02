// A stage for the tests of what people do about the golem: Westwake at noon with nobody in it but the golem and
// whoever a test puts there, standing still with their eyes front until something happens.
import assert from "node:assert/strict";
import { createWorld, enterArea, getArea, player, type Actor, type World } from "../../src/game/world/world";
import { presenceChanged } from "../../src/game/world/presence";
import { teleportTo } from "../../src/game/sim/debug";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { assignDuty, isFolk, turnHostile } from "../../src/game/sim/folk";
import { doorstep, wayIn, wayOut, type Way } from "../../src/game/sim/doors";
import { doorIn, doorMid, houseById } from "../../src/game/world/houses";
import { roomOf } from "../../src/game/world/rooms";
import { REACTION_PROFILES, type Outcome, type ReactionStep, type Stimulus } from "../../src/game/content/reactions";
import type { House } from "../../src/game/map";
import type { Facing } from "../../src/game/golem";
import { events, frame, frames } from "../helpers";
import { OVER, TOWN_AT, townStart } from "./places";

/** A clear stretch of Westwake's high street, west of the East Gate. (The Gilded Buckler's door is just west of it.) */
export const AT = { x: TOWN_AT.x + 1500, y: TOWN_AT.y + 684 };

export interface Stage {
  w: World; pl: Actor;
  /** Stand someone relative to the golem, to stay there with their eyes front. */
  add(archetype: string, dx: number, dy: number, facing: Facing): Actor;
  /** Stand someone at a place in any area. */
  addAt(archetype: string, area: string, x: number, y: number, facing: Facing): Actor;
  put(x: number, y: number, facing?: Facing): void;
  /** Whoever keeps a shop here, for `placeInside` to bring in. */
  keepers: Actor[];
}

/**
 * Westwake at noon with only the golem in it (facing east). `add` stands someone relative to it, to stay there,
 * eyes front (a "browse" pose: someone standing idle looks about, and sees a different way each time).
 */
export function stage(): Stage {
  const w = createWorld(7), s = townStart(w), pl = player(w);
  assert.ok(teleportTo(w, pl, OVER, s.x, s.y));
  getArea(w, OVER);
  advanceDayTo(w, 12);
  const pool = w.actors.filter(isFolk);
  w.actors = w.actors.filter((a) => !isFolk(a));
  presenceChanged();
  const put = (x: number, y: number, facing: Facing = "right") => { Object.assign(pl, { x, y, facing, vx: 0, vy: 0 }); };
  put(AT.x, AT.y);
  const addAt: Stage["addAt"] = (archetype, area, x, y, facing) => {
    const a = pool.find((p) => p.person!.archetype === archetype && !w.actors.includes(p));
    assert.ok(a, `someone of ${archetype}`);
    a.area = area; a.x = x; a.y = y; a.facing = facing;
    assignDuty(a, { act: "post", area, x, y, facing, until: w.day + 5 });
    Object.assign(a.life!, { plan: "duty", act: "post", state: "do", goal: { x, y, facing }, spot: null, path: [], wait: 1e9, pose: "browse", head: null, glance: 0, cool: 1e9, chat: null, attend: 0, chatCool: 1e9, seen: w.time });
    w.actors.push(a);
    presenceChanged();
    return a;
  };
  return { w, pl, put, keepers: pool.filter((a) => a.keeper), addAt, add: (archetype, dx, dy, facing) => addAt(archetype, pl.area, pl.x + dx, pl.y + dy, facing) };
}

/** Run `f` with a profile's answer to a stimulus fixed to one chain of steps. */
export function fixed(profile: string, stimulus: Stimulus, steps: ReactionStep[], f: () => void) {
  const row = REACTION_PROFILES[profile].on, was: Outcome[] | undefined = row[stimulus];
  row[stimulus] = [{ weight: 1, steps }];
  try { f(); } finally { if (was) row[stimulus] = was; else delete row[stimulus]; }
}

export const said = (w: World) => events(w).flatMap((e) => (e.t === "folkSay" ? [e] : []));
export const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** A guard already after the golem, coming at it from the east. */
export function chaser(t: Stage, dx = 60, dy = 0, archetype = "watch") {
  const g = t.add(archetype, dx, dy, "left");
  turnHostile(t.w, g);
  assert.ok(g.life!.fight);
  return g;
}

/** Step until `done`, for at most `seconds`. */
export function until(t: Stage, seconds: number, done: () => boolean): boolean {
  for (let i = 0; i < seconds * 60 && !done(); i++) frames(t.w, 1);
  return done();
}

// ---------------------------------------------------------------- doors
/** The house a shop is kept in. */
export const shopHouse = (w: World, shop: string): House => houseById(getArea(w, OVER), `town_${shop}`)!;
/** The street door of a shop, going in; and the same door from inside it, going out. */
export const shopDoor = (w: World, shop: string): Way => wayIn(shopHouse(w, shop));
export const shopWayOut = (w: World, shop: string): Way => wayOut(getArea(w, OVER), `town_${shop}`)!;

/** The golem at a door, walking through it as a player would: by pushing on. */
export function walkOut(t: Stage, door: Way) {
  const from = roomOf(t.w, t.pl), at = doorstep(door), push = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[door.dir];
  t.put(at.x, at.y, door.dir);
  for (let i = 0; i < 90 && roomOf(t.w, t.pl) === from; i++) frame(t.w, { ix: push[0], iy: push[1], use: false });
  assert.notEqual(roomOf(t.w, t.pl), from, "through the door");
  // (and clear of the doorway)
  const h = door.house;
  for (let i = 0; h && i < 40 && Math.abs(t.pl.y - doorMid(h).y) < 14; i++) frame(t.w, { ix: push[0], iy: push[1], use: false });
}

/** The golem set down in a shop, just inside its door, without anybody having seen it go in. */
export function placeInside(t: Stage, shop: string): House {
  const h = shopHouse(t.w, shop), at = doorIn(h), k = t.keepers.find((a) => a.keeper!.shop === shop);
  // (the keeper is somebody who lives in the town, and the stage has nobody in it: they are where the hour has them)
  if (k && !t.w.actors.includes(k)) { t.w.actors.push(k); presenceChanged(); }
  enterArea(t.w, t.pl, OVER, at.x, at.y - 24);
  frames(t.w, 2);
  return h;
}
