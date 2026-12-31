// People at home (sim): what they do in their own rooms by the hour, and how they come to know the golem is in one.
// No DOM, no Math.random: every choice is a hash of the world seed, the person or the house, and the day.
//
// The routine says a person is at home (content/folk.ts: a `sleep` or an `indoors` block); this says what they are doing
// there. Like a visit to a shop (sim/shops.ts) it is worked out from the clock, not kept: a stretch at home (coming in to
// going out, over midnight if it runs that way) is laid out as a list of steps, each a thing done at a place in the room
// (content/homes.ts: HOME_DEEDS). So it needs no catching up, and walking in at any hour finds the house as it would be:
// abed at two, washing at five, the pot on and somebody laying the table at eight. sim/folk.ts walks them through it.
//
// Being found in there is content/reactions.ts's `trespass`, raised by looking (sim/awareness.ts) for whoever is awake
// and has the golem in view. What is here is everything short of that: a latch or a heavy tread heard behind them, and
// how long somebody asleep stays asleep with a stone golem walking round the bed. None of that is saved.
import { hash01, hourOf, sunLevel, wrapHour } from "../content/daycycle";
import { ARCHETYPES, type RoutineBlock } from "../content/folk";
import { HOMES, HOME_DEEDS, HOME_HOURS, TRADE_POSES, homeAt, isHome, type Home, type HomeDeedId } from "../content/homes";
import { HOME_EARS } from "../content/reactions";
import { MUTTERS } from "../content/talk";
import type { House, HouseDoor, Spot } from "../map";
import { TS } from "../content/tiles";
import type { Area } from "../world/area";
import { doorStands, doorsOf, frontDoor, houseUnder, housesOf, roomAt } from "../world/houses";
import { actorsInRoom, roomOf } from "../world/rooms";
import { spotsIn } from "../world/zones";
import { actorById, emit, getArea, player, type Actor, type World } from "../world/world";
import type { Box } from "./reach";
import { STALE, blocksOf, claimed, dial, isFolk, shiftOf, type FolkPose } from "./folk";
import { consider, hear, seesGolem } from "./reactions";
import { excused } from "./justice";
import { REACTORS } from "./reactors";
import { clearLine } from "./senses";

// ---------------------------------------------------------------- whose home
/** The home behind this person's front door. Undefined for a camp bed, a room over a shop, or a made thing. */
export const homeOf = (a: Actor): Home | undefined => (a.person && !ARCHETYPES[a.person.archetype]?.construct ? homeAt(a.person.zone, a.person.home) : undefined);
export const homeRoom = (a: Actor): string | null => homeOf(a)?.id ?? null;
/** In their own house (not in somebody else's, nor in a shop, nor out on its step). */
export const atHome = (w: World, a: Actor) => { const own = homeRoom(a); return !!own && roomOf(w, a) === own; };
/** Whoever is in the house `room` and lives there. */
const inHouse = (w: World, area: Area, room: string) => actorsInRoom(w, area, room).filter((a) => isFolk(a) && homeRoom(a) === room);
const asleep = (a: Actor) => a.life!.pose === "lie";

/** "NELL HALE'S COTTAGE": what the golem is told it has walked into. */
export function homeLabel(w: World, room: string): string {
  const h = HOMES[room];
  if (!h) return "";
  if (h.kind === "barracks") return h.label;
  const names = h.people.map((id) => actorById(w, id)?.person?.name).filter((n): n is string => !!n);
  const what = h.trade === "baker" ? "BAKERY" : h.label.replace(/^SOMEONE'S /, "");
  if (!names.length) return `AN EMPTY ${what}`;
  const own = (n: string) => (n.endsWith("S") ? `${n}'` : `${n}'S`);
  return names.length === 1 ? `${own(names[0])} ${what}` : `${names[0].split(" ")[0]} AND ${own(names[1])} ${what}`;
}

// ---------------------------------------------------------------- a stretch at home
/** One thing done at home. Hours are the person's own, counted from midnight of the day the stretch began (so past 24 is the next morning). */
export interface HomeStep { key: string; deed: HomeDeedId; from: number; to: number; /** Before the night's sleep, in it, or up again. */ phase: "before" | "night" | "after" }
interface Stretch { from: number; to: number; sleep: [number, number] | null }

const indoors = (b: RoutineBlock) => b.act === "sleep" || b.act === "indoors";

/** A person's stretches at home over their day: unbroken runs of sleeping and staying in, one that crosses midnight kept whole. */
export function stretchesOf(blocks: readonly RoutineBlock[]): Stretch[] {
  const out: Stretch[] = [];
  for (const b of blocks) {
    if (!indoors(b)) continue;
    const last = out[out.length - 1];
    let s: Stretch;
    if (last && Math.abs(last.to - b.from) < 1e-6) { last.to = b.to; s = last; } else out.push((s = { from: b.from, to: b.to, sleep: null }));
    if (b.act === "sleep") s.sleep = [s.sleep?.[0] ?? b.from, b.to];
  }
  const first = out[0], last = out[out.length - 1];
  if (out.length > 1 && first.from === 0 && last.to >= 24 - 1e-6) {
    const up = (h: number) => h + 24;
    last.to = up(first.to);
    if (first.sleep) last.sleep = [last.sleep?.[0] ?? up(first.sleep[0]), up(first.sleep[1])];
    out.shift();
  }
  return out;
}

const laid = new Map<string, HomeStep[]>();

/** What a person does with one stretch at home, begun on their own day `day`. Pure, and kept. */
function layOut(w: World, a: Actor, home: Home, s: Stretch, day: number): HomeStep[] {
  const p = a.person!, key = `${w.seed}|${a.id}|${day}|${s.from.toFixed(2)}|${s.to.toFixed(2)}|${p.archetype}|${p.routine}|${p.traits.join()}`;
  const hit = laid.get(key);
  if (hit) return hit;
  if (laid.size > 3000) laid.clear();
  const T = HOME_HOURS, spots = spotsIn(getArea(w, p.origin), home.id), shift = shiftOf(w, a, day);
  const H = (salt: number) => hash01(`${w.seed}:${a.id}:home:${day}:${s.from.toFixed(1)}`, salt), house = (salt: number) => hash01(`${w.seed}:${home.id}:${day}`, salt);
  const has = (id: HomeDeedId) => HOME_DEEDS[id].at.some((q) => spots.some((x) => x.id.startsWith(q)));
  const out: HomeStep[] = [];
  let t = s.from, phase: HomeStep["phase"] = "before", last: HomeDeedId | null = null, n = 0;
  const add = (deed: HomeDeedId, to: number) => { if (to <= t + 0.03) return; out.push({ key: `${day}:${s.from.toFixed(1)}:${out.length}`, deed, from: t, to, phase }); t = to; last = deed; };
  /** Free time until `to`: one thing after another, never the same twice running. */
  const idle = (to: number) => {
    // (too little time to start on anything: they linger at what they were doing)
    if (to - t < 0.22 && out.length) { out[out.length - 1].to = to; t = to; return; }
    while (to - t > 0.04) {
      const rows = (Object.keys(HOME_DEEDS) as HomeDeedId[]).filter((d) => d !== last && HOME_DEEDS[d].leisure && has(d))
        .map((d) => [d, [p.archetype, ...p.traits].reduce((m, x) => m * (HOME_DEEDS[d].likes?.[x] ?? 1), HOME_DEEDS[d].leisure!)] as const);
      let k = H(100 + n * 2) * rows.reduce((sum, [, m]) => sum + m, 0), pick: HomeDeedId = rows[0]?.[0] ?? "tidy";
      for (const [d, m] of rows) { pick = d; k -= m; if (k < 0) break; }
      const len = (T.free[0] + H(101 + n * 2) * (T.free[1] - T.free[0])) * Math.min(1.4, Math.max(0.7, dial(p, "linger")));
      n++;
      add(pick, to - (t + len) < T.free[0] * 0.6 ? to : t + len); // (no scrap of time left over too short to use)
    }
  };
  /** A meal as near the house's own hour for it as fits between now and `to`: whoever cooks today cooks, the rest please themselves till it is ready. */
  const meal = (at: number, to: number) => {
    const eat = Math.min(T.meal, (to - t) * 0.5), start = Math.max(t, Math.min(at - shift, to - eat - 0.05)), cooks = home.people[Math.floor(house(3) * home.people.length)] === a.id || home.people.length > 3;
    const pot = Math.max(t, start - T.cook);
    if (cooks && has("cook") && start - pot > 0.12) { idle(pot); add("cook", start); } else idle(start);
    add("eat", t + eat);
  };

  // when they turn in, and when they are up
  let bed = s.to, rise = s.to;
  if (s.sleep) {
    const [z0, z1] = s.sleep, h = wrapHour(s.from);
    bed = z0; rise = z1;
    if (z0 - s.from < 0.01) bed = z0 + (h >= 15 && h < T.late ? Math.min(T.evening, (z1 - z0) * 0.25) : Math.min(0.7, (z1 - z0) * 0.12));
    else {
      const old = ARCHETYPES[p.archetype].age === "old", want = T.bed + H(1) * T.bedOver + (old ? T.oldBed : 0) + (p.traits.includes("night_owl") ? T.owlBed : 0);
      if (want > s.from + 1 && want < z0) bed = want;
    }
    if (s.to - z1 < 0.01) rise = z1 - Math.min(T.morning, (z1 - bed) * 0.25);
  }

  // up and about, before bed (or for the whole of a stretch with no bed in it)
  const lunch = 12 + house(1) * 0.3, supper = 20.2 + house(2) * 0.5, clock = (h: number) => wrapHour(h + shift);
  const end = s.sleep ? bed - (bed - t > 0.6 ? T.wash : 0) : bed - T.boots;
  if (end - t > 0.9 && clock(end) > T.lunch[0] && clock(t) < T.lunch[1]) meal(lunch, end);
  else if (end - t > 0.9 && clock(end) > T.supper[0] + 1 && clock(t) < T.supper[1]) meal(supper, end);
  else if (s.sleep && end - t > 0.25 && !(clock(t) >= T.late || clock(t) < 4)) add("eat", t + Math.min(T.meal, (end - t) * 0.8)); // in from a night's watch
  idle(end);
  if (s.sleep) {
    add("wash", bed);
    phase = "night"; add("sleep", rise);
    // and up again: a wash, a bite, boots on and out
    phase = "after";
    const off = s.to - T.boots, short = off - t < 0.55;
    if (!short) add("wash", t + T.wash);
    if (off - t > 1.3 && has("cook")) add("cook", t + T.cook * 0.7);
    add("eat", short ? off : Math.min(off, t + T.meal * 0.85));
    idle(off);
  }
  add("boots", s.to);
  laid.set(key, out);
  return out;
}

/** What someone whose routine has them at home is doing there at calendar time `dayValue`. Null: they are not at home by it, or have none of this kind. */
export function homeStepAt(w: World, a: Actor, dayValue = w.day): HomeStep | null {
  const home = homeOf(a);
  if (!home) return null;
  const local = dayValue - shiftOf(w, a, Math.floor(dayValue)) / 24, day = Math.floor(local), hour = (local - day) * 24;
  for (const s of stretchesOf(blocksOf(a))) for (const [t, d] of [[hour, day], [hour + 24, day - 1]]) {
    if (t < s.from || t >= s.to) continue;
    const steps = layOut(w, a, home, s, d);
    return steps.find((x) => t < x.to) ?? steps[steps.length - 1] ?? null;
  }
  return null;
}

// ---------------------------------------------------------------- where, and in what pose
/**
 * The place in the room for what they are at: their own bed, their own chair if it is free, else the first of its kind
 * nobody holds. Every bed is somebody's, so a lodger (somebody who lives here and is not of the household: the census
 * gives each house its people, but a person's `home` is only a door) sleeps in a chair, not in with whoever is in the first bed.
 */
export function homePlace(w: World, a: Actor, area: Area): Spot | null {
  const st = homeStepAt(w, a), home = homeOf(a), L = a.life!;
  if (!st || !home) return null;
  const mine = home.people.indexOf(a.id), held = claimed(w, a, home.id), spots = spotsIn(area, home.id), deed = HOME_DEEDS[st.deed];
  if (st.deed === "sleep") {
    if (mine >= 0) return spots.find((s) => s.id === `bed.${mine}`) ?? null;
    return spots.find((s) => s.id === L.on) ?? spots.find((s) => s.id.startsWith("seat.") && !held.has(s.id)) ?? null;
  }
  for (const prefix of deed.at) {
    const list = spots.filter((s) => s.id.startsWith(prefix) && !held.has(s.id));
    if (!list.length) continue;
    if (!deed.roam) return list.find((s) => s.id === `${prefix}.${mine}`) ?? list[0];
    const others = list.filter((s) => s.id !== L.spot);
    return others[Math.floor(hash01(`${w.seed}:${a.id}:sweep`, L.visit) * others.length)] ?? list[0];
  }
  return null;
}

/** The pose of this beat and how long it is held. */
export function homeStop(w: World, a: Actor, r: number): { pose: FolkPose; wait: number } {
  const st = homeStepAt(w, a), home = homeOf(a), L = a.life!;
  if (!st || !home || !L.spot) return { pose: "stand", wait: 2 + r * 2 };
  if (st.deed === "sleep") return { pose: L.spot.startsWith("bed.") ? "lie" : "sit", wait: 9999 }; // (a lodger nods in a chair)
  const deed = HOME_DEEDS[st.deed], poses = st.deed === "trade" ? TRADE_POSES[home.trade] : deed.poses;
  return { pose: poses[(L.beat ?? 0) % poses.length], wait: (deed.beat[0] + r * (deed.beat[1] - deed.beat[0])) * Math.sqrt(dial(a.person!, "linger")) };
}
/** Does this beat end with them moving on to another of its places? */
export const homeRoams = (w: World, a: Actor) => { const st = homeStepAt(w, a); return !!st && !!HOME_DEEDS[st.deed].roam; };
/** The pool of things they might say to themselves over it. */
export const homeMutter = (w: World, a: Actor): string | undefined => { const st = homeStepAt(w, a); return st ? HOME_DEEDS[st.deed].mutter : undefined; };

// ---------------------------------------------------------------- lamps and the fire, for the host
/** Somebody is in and up. */
const upIn = (w: World, area: Area, room: string) => inHouse(w, area, room).some((a) => !asleep(a));
/** Are the candles lit in this house: dark outside, and somebody up to need them. The last to bed blows them out. */
export const lampsOf = (w: World, area: Area, room: string) => sunLevel(hourOf(w.day)) < 0.55 && upIn(w, area, room);
/** Is the fire up: somebody is in and up. Otherwise it is raked over, and only the embers show. */
export const fireOf = (w: World, area: Area, room: string) => upIn(w, area, room);

// ---------------------------------------------------------------- bolted doors
const bolts = new WeakMap<World, Map<string, number>>();
const boltsOf = (w: World) => { let m = bolts.get(w); if (!m) bolts.set(w, (m = new Map())); return m; };
/** Somebody has seen the golem out of this house, and shot the bolt behind it. */
export const boltDoor = (w: World, room: string, seconds: number) => { boltsOf(w).set(room, w.time + seconds); };
/**
 * Is a door of this house (its front one) barred to the golem: bolted behind it, or with somebody hiding on the other side? (Everyone else is
 * let in, and there is nothing to keep it from drawing the bolt from the inside.) A door that has been broken down bars nobody.
 */
export function barred(w: World, area: Area, h: House, d: HouseDoor = frontDoor(h)): boolean {
  if (!isHome(h.id) || !doorStands(area, h, d)) return false;
  const pl = player(w);
  if (houseUnder(area, pl.x, pl.y) === h) return false;
  return (boltsOf(w).get(h.id) ?? -1) > w.time || actorsInRoom(w, area, h.id).some((a) => a.life?.duty?.label === "hiding");
}
/** The barred doors the golem is up against, as boxes it cannot walk into (sim/step.ts). */
export function boltedDoors(w: World, area: Area, pl: Actor): Box[] {
  if (!area.base.houses?.length) return [];
  const out: Box[] = [];
  for (const h of housesOf(area)) for (const d of doorsOf(h)) {
    const x0 = d.x * TS, x1 = (d.x + d.w) * TS, y0 = d.y * TS, y1 = y0 + TS;
    if (pl.x < x0 - 24 || pl.x > x1 + 24 || pl.y < y0 - 24 || pl.y > y1 + 28 || !barred(w, area, h, d)) continue;
    out.push([x0, y0, x1, y1]);
  }
  return out;
}
/** The golem pushes on a door that is barred: it says so, once in a while. */
export function tryDoor(w: World, a: Actor) {
  const m = boltsOf(w), at = m.get("tried") ?? -1e9;
  m.set("tried", w.time);
  if (w.time - at > 1.2) { emit(w, { t: "cue", cue: "clank", x: a.x, y: a.y, actor: a.id }); emit(w, { t: "message", text: "BOLTED. SOMEBODY IS HOLDING THEIR BREATH ON THE OTHER SIDE" }); }
}

// ---------------------------------------------------------------- the golem in the house
interface Visit { room: string; at: number; ears: number; mumbled: Set<string> }
const visits = new WeakMap<World, Visit>();

/** How much it takes to wake someone tonight: what they are like, and how the night is going. */
function depth(w: World, a: Actor): number {
  const [lo, hi] = HOME_EARS.wake, p = a.person!;
  return (lo + (hi - lo) * hash01(`${w.seed}:${a.id}:deep:${Math.floor(w.day)}`, 5)) * [p.archetype, ...p.traits].reduce((m, x) => m * (HOME_EARS.sleeps[x] ?? 1), 1);
}

/** Up, whatever woke them: out of bed and on their feet beside it, looking for what it was. */
export function wake(w: World, a: Actor, at?: { x: number; y: number }) {
  const r = REACTORS.get(a.kind);
  if (!isFolk(a) || !asleep(a) || !r?.rouseFrom) return;
  r.rouseFrom(w, a, at);
  emit(w, { t: "folkChat", folk: a.id, icon: "bang" });
}

/** Everyone abed in the house `room` (the one `at` is in) within `reach` px of a crash at `at` is woken by it (a wall takes some of it). */
export function wakeAll(w: World, area: Area, at: { x: number; y: number }, reach: number, room = roomAt(area, at.x, at.y)) {
  if (!isHome(room)) return;
  for (const a of inHouse(w, area, room)) {
    const d = Math.hypot(a.x - at.x, a.y - at.y) * (clearLine(area, a.x, a.y, at.x, at.y) ? 1 : 1.6);
    if (asleep(a) && d <= reach) wake(w, a, at);
  }
}

/** stepWorld calls this before anyone looks about them (sim/awareness.ts). */
export function tickHomes(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  let v = visits.get(w);
  const room = roomOf(w, pl);
  if (!isHome(room) || excused(w)) { if (v) visits.delete(w); return; }
  const area = getArea(w, pl.area), arrived = v?.room !== room;
  if (arrived) visits.set(w, (v = { room, at: w.time, ears: 0, mumbled: new Set() }));
  const go = Math.hypot(pl.vx, pl.vy) > 6 && pl.moving, E = HOME_EARS, tread = !go ? 0 : pl.sprinting ? E.run : E.walk;
  v!.ears += dt;
  const listen = v!.ears >= E.every;
  if (listen) v!.ears = 0;
  for (const a of actorsInRoom(w, area, room)) {
    if (!isFolk(a)) continue;
    const L = a.life!, d = Math.hypot(a.x - pl.x, a.y - pl.y) * (clearLine(area, a.x, a.y, pl.x, pl.y) ? 1 : 1.7);
    if (asleep(a)) {
      if (arrived) L.stir = E.latchStir * Math.max(0, 1 - d / E.latch);
      const near = tread ? Math.max(0, 1 - d / tread) : 0;
      L.stir = near ? (L.stir ?? 0) + near * dt * (pl.sprinting ? E.runs : 1) : Math.max(0, (L.stir ?? 0) - dt * E.settle);
      const deep = depth(w, a);
      if (L.stir >= deep) { L.stir = 0; wake(w, a, pl); }
      else if (L.stir >= deep * 0.5 && !v!.mumbled.has(a.id)) {
        // turning over: the only warning there is
        v!.mumbled.add(a.id);
        const pool = MUTTERS.home_stir;
        emit(w, { t: "folkSay", folk: a.id, line: pool[Math.floor(hash01(`${w.seed}:${a.id}:${Math.floor(w.time)}`, 6) * pool.length)] });
      }
      continue;
    }
    // awake, with their back to it: the latch, and then the floorboards
    if ((arrived || (listen && tread)) && !seesGolem(w, a)) hear(w, a, pl, arrived ? E.latch : tread);
  }
}

/**
 * One of those in a house has the golem in view (sim/awareness.ts, each look about). It is their home, or one they know
 * it has no business in: what they do about it is their profile's `trespass` row.
 */
export function finds(w: World, a: Actor) {
  // (unless it was put there: sim/justice.ts)
  const room = roomOf(w, a);
  if (isHome(room) && room === roomOf(w, player(w)) && !excused(w)) consider(w, a, ["trespass"]);
}

/** Does anyone in this house know the golem is in it: telling it so, running from it, or after it? */
export const knownIn = (w: World, area: Area, room: string) =>
  actorsInRoom(w, area, room).some((a) => (a.life?.fight?.unseen === 0 || (!!a.reaction && a.reaction.stimulus !== "noise" && a.reaction.stimulus !== "asked")));

/** Somebody up and in behind a street door, to come to it if it is knocked at: one of the house, or anybody hiding there. Null: nobody is, or they are all abed. */
export function answersAt(w: World, area: Area, room: string): Actor | null {
  const up = (a: Actor) => {
    if (w.time - a.life!.seen > STALE) REACTORS.get(a.kind)?.rouse?.(w, a);
    return roomOf(w, a) === room && !asleep(a) && !a.reaction && !a.life!.fight;
  };
  for (const id of HOMES[room]?.people ?? []) { const a = actorById(w, id); if (a?.life && a.area === area.id && up(a)) return a; }
  return actorsInRoom(w, area, room).find((a) => isFolk(a) && a.life!.duty?.label === "hiding" && up(a)) ?? null;
}
