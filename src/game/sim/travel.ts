// Everybody on the roads who is near enough to be seen (sim). No DOM, no Math.random.
//
// The timetable (sim/journeys.ts) says where every party in the Empire is at any hour. This is what happens when the golem
// comes near one: it is CALLED, made into people, beasts and wagons and set down where it has got to, and goes on from there
// on its own feet. When the golem is well away it is let go again, and the timetable has it back. So a party met on the road
// has come from where it says it has, is seen again further on, and is at home when it is home.
//
//   on the road   the whole line goes along its rail by the party's own CLOCK, which is the calendar's until something holds
//                 them up: somebody talking to the golem or frightened by it, a wagon with a golem standing in front of the
//                 horses, another wagon ahead. They wait for each other, and make up the time afterwards.
//   at a stop     each of them does what the scene says (sim/camps.ts): walks there, and does it.
//
// The people are townsfolk like any other (kind "folk": sim/folk.ts has what they see, feel and say), with `Actor.journey` to say
// whose the rest of their day is. Beasts and wagons are bodies of their own, and whoever is up on one is put there by
// sim/riding.ts. Regulars are the same people every time; whoever dies on the road is not on it again.
//
// `World.travel` holds the parties that are out (saved, v63). Null: the roads are empty. It is the host's to turn on
// (`enableTravel`), as the level of detail is (sim/lod.ts).
// Docs: docs/sim/travel.md.
import { DAY_SECONDS, hash01, hourOf, sunLevel } from "../content/daycycle";
import { MUTTERS } from "../content/talk";
import { OVERWORLD_ID } from "../content/places";
import { CARGO, STAYS, type BeastId, type LoadArt, type MemberDef, type PartyDef, type RigId } from "../content/travel";
import type { Facing } from "../golem";
import type { Area } from "../world/area";
import { actorNamed, presenceChanged } from "../world/presence";
import { along, nearestAlong, type Rail } from "../world/roads";
import { emit, getArea, makeActor, player, type Actor, type World } from "../world/world";
import { doorOut, houseUnder } from "../world/houses";
import { spotIn, spotsIn, zoneGap, zonesOf } from "../world/zones";
import { pullIn } from "../wayside";
import { beatAt, sceneOf, type Beat, type Ground, type Scene } from "./camps";
import { boxFree, nearestFree } from "./collision";
import { slainFlag } from "./combat";
import { ATTEND, archetypeOf, claimed, dial, faceTo, folkPresent, gazeAt, makeFolk, noticeGolem, pickExchange, sayLine, sayTime, walk, type FolkPose } from "./folk";
import { haulerColor } from "./haulers";
import { boundFor, clockAt, crewOf, journeyOf, journeysAt, keepsAtHome, lengthOf, pitchFor, pitchOn, placeName, segAt, spanOf, whereAt, type Journey } from "./journeys";
import { facingOf, heading, laneOf, lineUp, roomAt, swing, teamAt, turnOf, unitsOf, type Standing, type Unit } from "./lineup";
import { lodDue, lodTier } from "./lod";
import { carry, dismount, mount, mountOf, seatOf, stepUp } from "./riding";

// ---------------------------------------------------------------- what is kept
/** Somebody's horse, mule, ox, cow or ewe. */
export interface Beast {
  kind: BeastId;
  /** Its colouring, and that of its cloth. */
  coat: number; cloth: number;
  tack: "bare" | "halter" | "saddle" | "harness" | "pack";
  load?: LoadArt;
  /** The Throne's. */
  throne?: boolean;
  state: "stand" | "graze" | "rest" | "shy";
  /** The side it shows when it is drawn from the side. */
  side: "left" | "right";
  /** How fast it is going (px/s). */
  speed: number;
  /** Seconds left of a fright. */
  fright?: number;
}
/** What goes on wheels behind them; or a tent they have put up. */
export interface Rig {
  what: RigId | "tent";
  /** Which paint and canvas. */
  look: number;
  load?: LoadArt;
  /** How much of its load is on it (thirds); how much of a tent is up. */
  full: number;
  throne?: boolean;
  /** Nothing in front of it. */
  parked?: boolean;
  lamp?: boolean;
  /** Somebody is in it. */
  inside?: boolean;
  /** Which way it is turned (sim/lineup.ts: 0 is to the right, a quarter is down). */
  turn: number;
}
export interface RoadTalk { a: string; b?: string; lines: [who: 0 | 1, text: string][]; ex?: string; n: number; wait: number }
export interface PartyState {
  /** Which journey (sim/journeys.ts). */
  key: string;
  /** Its own clock (s): behind the calendar's while it is late. */
  t: number;
  /** Actor ids, by place in the party. Empty: dead. */
  ids: string[];
  /** How far to the right of its line each unit is going, by the first of it. */
  aside: Record<number, number>;
  /** Seconds it has been kept waiting, by the golem standing in front of it or by somebody slower; and seconds left of going round them. */
  held: number; round: number;
  /** It is on the road, not at a stop. */
  going?: boolean;
  /** Somebody is not where they ought to be; there is no way by on the road. */
  astray?: boolean; shut?: boolean;
  /** The standing places of the town its people are at: the one each was to go to, and the one they have (null: none was free). By place in the party. */
  places: Record<number, { want: string; id: string | null }>;
  /** Up to when its cries have been made. */
  cried: number;
  /** The fire it is keeping. */
  fire?: string;
  /** Who carries a lantern for the rest of them, on the road after dark. */
  light?: string;
  talk: RoadTalk | null;
  /** Seconds until somebody says something. */
  quiet: number;
  /** Parties it has passed the time of day with. */
  met: string[];
}
/** What a traveller who has gone out of sight remembers. */
type Memory = Pick<Actor, "recall" | "hp" | "coins"> & { talks: number; said?: string };
export interface TravelState {
  out: PartyState[];
  /** When to look round for more of them (World.time), and where the golem was the last time. */
  next: number; x: number; y: number;
  /** The calendar's clock last time: what tells a jump of it from the passing of time. */
  clock: number;
  /** By journey: places in the party of those who have died on it. */
  lost: Record<string, number[]>;
  /** Journeys nobody is left of. */
  gone: string[];
  kept: Record<string, Memory>;
  /** Parties stopping in a town are out whenever the golem is near the town. Absent: a save from before they were, which wants a look round at once. */
  towns?: true;
}

export const BEAST_KIND = "beast", RIG_KIND = "rig";
/** On a journey, and one of the party that is on it. */
export const isTraveler = (a: Actor) => !!a.journey;
export const partyOf = (w: World, a: Actor): PartyState | undefined => (a.journey ? w.travel?.out.find((P) => P.key === a.journey) : undefined);

/** There are people on the roads from now on. */
export function enableTravel(w: World): TravelState {
  return (w.travel ??= { out: [], next: 0, x: 0, y: 0, clock: clockAt(w.day), lost: {}, gone: [], kept: {}, towns: true });
}

/** A party is called when it is this near the golem, and let go when it is this far off (px, and its own length): see `within`. */
const NEAR = { x: 640, y: 480 }, FAR = { x: 880, y: 700 };
/** Seconds between looks round for parties. */
const LOOK = 0.5;
/** A calendar that moves by more than this in a step has been moved (s). */
const JUMP = 20;
/** How many travellers' memories are kept. */
const KEEP = 60;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (k: number) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };
const roll = (w: World, P: PartyState, salt: string) => hash01(`${w.seed}:${P.key}:${salt}`, Math.floor(w.time * 10));

export function tickTravel(w: World, dt: number) {
  const T = w.travel, pl = player(w);
  if (!T || !pl) return;
  const clock = clockAt(w.day), jumped = Math.abs(clock - T.clock) > dt + JUMP, here = pl.area === OVERWORLD_ID;
  T.clock = clock;
  if (!here || jumped) { for (const P of [...T.out]) letGo(w, P); T.next = 0; }
  if (!here) return;
  if (!T.towns || w.time >= T.next || Math.hypot(pl.x - T.x, pl.y - T.y) > 160) { T.next = w.time + LOOK; T.x = pl.x; T.y = pl.y; T.towns = true; lookRound(w, T, pl, clock); }
  for (const P of [...T.out]) {
    // (in view at every step; the rest on the near beat: sim/lod.ts)
    const cast = P.ids.flatMap((id) => actorNamed(w, id) ?? []), lead = cast[0], seen = cast.some((a) => lodTier(w, a, pl) === "active");
    const due = !w.lod || seen || !lead ? dt : lodDue(w, lead, "near", dt, true);
    if (due > 0) step(w, T, P, due, seen);
  }
  hail(w, T, pl);
}

// ---------------------------------------------------------------- coming into sight and going out of it
/**
 * Is a party that is at `at` on its journey this near the golem? On the road and at a halt they are all where its head is.
 * In a town they are all over it (at the stalls, the board, the inn) while the wagon stands in a yard at the far end: there
 * it is the town that has to be near, or they would come out of nothing in the middle of a street the golem is in.
 */
function within(w: World, pl: Actor, j: Journey, at: { i: number; x: number; y: number }, R: { x: number; y: number }): boolean {
  const len = lengthOf(j.party), s = j.segs[at.i];
  if (Math.abs(at.x - pl.x) <= R.x + len && Math.abs(at.y - pl.y) <= R.y + len) return true;
  if (s.kind !== "stay" || s.hidden) return false;
  const id = STAYS[s.place]?.zone, z = id && zonesOf(getArea(w, OVERWORLD_ID)).find((q) => q.id === id);
  if (!z) return false;
  const g = zoneGap(z, pl.x, pl.y);
  return g.dx <= R.x && g.dy <= R.y;
}

function lookRound(w: World, T: TravelState, pl: Actor, clock: number) {
  for (const P of [...T.out]) {
    const j = journeyOf(w.seed, P.key);
    if (!j) { letGo(w, P); continue; }
    const at = whereAt(w.seed, j, P.t), s = j.segs[at.i], over = P.t >= j.t1 - 0.01;
    const cast = P.ids.flatMap((id) => actorNamed(w, id) ?? []), shown = cast.some((a) => !a.offstage && Math.abs(a.x - pl.x) < 400 && Math.abs(a.y - pl.y) < 290);
    if (!shown && !within(w, pl, j, at, FAR)) letGo(w, P);
    else if (s.kind === "stay" && s.hidden) letGo(w, P);
    else if (over) {
      // what is kept at a place stands there until it goes out again: the next journey has it now, as it is
      const next = keepsAtHome(j.trip) ? journeyOf(w.seed, `${j.trip.id}.${j.n + 1}`) : null;
      if (next && P.ids.some((id) => id)) { const t = P.t; letGo(w, P); call(w, T, next, Math.max(next.t0, t)); } else if (!shown) letGo(w, P);
    }
  }
  const busy = new Set(T.out.flatMap((P) => { const j = journeyOf(w.seed, P.key); return j ? [crewOf(w.seed, j)] : []; }));
  for (const j of journeysAt(w.seed, clock)) {
    const at = whereAt(w.seed, j, clock), s = j.segs[at.i];
    if ((s.kind === "stay" && s.hidden) || !within(w, pl, j, at, NEAR) || T.gone.includes(j.key) || busy.has(crewOf(w.seed, j))) continue;
    call(w, T, j, clock);
  }
  // (what is over is forgotten)
  const past = (key: string) => { const j = journeyOf(w.seed, key); return (!j || j.t1 < clock - DAY_SECONDS) && !T.out.some((P) => P.key === key); };
  for (const key of Object.keys(T.lost)) if (past(key)) delete T.lost[key];
  if (T.gone.some(past)) T.gone = T.gone.filter((k) => !past(k));
}

/** The beasts and wagons of the Throne's own: whoever wears its colours has them on everything. */
const thrones = (j: Journey) => j.party.members.some((m) => m.is === "person" && (m.who === "soldier" || m.who === "courier"));
const tackOf = (p: PartyDef, slot: number): Beast["tack"] => {
  const m = p.members[slot] as MemberDef & { is: "beast" };
  return m.pulls !== undefined ? "harness" : m.pack ? "pack" : p.members.some((q) => q.is === "person" && q.on === slot) ? "saddle" : m.kind === "horse" || m.kind === "mule" || m.kind === "ox" ? "halter" : "bare";
};

/** Make a party out of its journey, and set it down where it is at `t`. */
function call(w: World, T: TravelState, j: Journey, t: number): PartyState {
  const crew = crewOf(w.seed, j), lost = T.lost[j.key] ?? [], M = j.party.members, throne = thrones(j), taken = new Set<string>(), area = getArea(w, OVERWORLD_ID);
  const h = (slot: number, salt: number) => hash01(`${w.seed}:trv.${crew}.${slot}`, salt);
  let person = -1;
  const ids = M.map((m, slot) => {
    if (m.is === "person") person++;
    if (lost.includes(slot)) return "";
    let id = `trv.${crew}.${slot}`, a: Actor;
    if (m.is === "person") {
      // (somebody else has the work of a regular who has died)
      for (let g = 1; w.flags.has(slainFlag(id)); g++) id = `trv.${crew}.${slot}.g${g}`;
      a = makeFolk(w, { id, area: OVERWORLD_ID, archetype: j.trip.who?.[person] ?? m.who, home: "" }, taken);
      const L = a.life!, K = T.kept[id];
      L.act = "travel"; L.state = "do"; L.seen = w.time;
      if (K) { if (K.recall) a.recall = K.recall; if (K.hp !== undefined) a.hp = K.hp; if (K.coins !== undefined) a.coins = K.coins; L.talks = K.talks; L.lastSay = K.said; }
    } else {
      a = makeActor(id, m.is === "golem" ? "labour_golem" : m.kind, OVERWORLD_ID, area.start.x, area.start.y);
      if (m.is === "beast") {
        const pair = m.pulls !== undefined && m.abreast ? M.findIndex((q) => q.is === "beast" && q.pulls === m.pulls) : slot;
        // (a pair is matched, near enough)
        a.kind = BEAST_KIND;
        a.beast = { kind: m.kind, coat: Math.floor(h(h(slot, 3) < 0.7 ? pair : slot, 4) * 60), cloth: Math.floor(h(pair, 5) * 4), tack: tackOf(j.party, slot), ...(throne && { throne }), state: "stand", side: "right", speed: 0 };
      } else if (m.is === "rig") { a.kind = RIG_KIND; a.rig = { what: m.kind, look: Math.floor(h(slot, 6) * 4), full: 0, ...(throne && { throne }), turn: 0 }; }
      else { a.kind = "hauler"; a.hauler = { color: haulerColor(w.seed + Math.floor(h(slot, 7) * 1e6), slot % 7), state: "walk", carry: false, t: 0, up: 1, path: [], seen: w.time, led: true }; }
    }
    a.journey = j.key;
    w.actors.push(a);
    return a.id;
  });
  presenceChanged();
  const P: PartyState = { key: j.key, t, ids, aside: {}, places: {}, held: 0, round: 0, cried: t, talk: null, quiet: 4 + hash01(j.key, 9) * 14, met: [] };
  T.out.push(P);
  step(w, T, P, 0, false, true);
  return P;
}

/** The golem is nowhere near them: the timetable has them again. */
function letGo(w: World, P: PartyState) {
  const T = w.travel!, mine = w.actors.filter((a) => a.journey === P.key);
  for (const a of mine) {
    if (!a.life || !(a.recall || a.hp !== undefined || a.life.talks)) continue;
    delete T.kept[a.id];
    T.kept[a.id] = { ...(a.recall && { recall: a.recall }), ...(a.hp !== undefined && { hp: a.hp }), ...(a.coins !== undefined && { coins: a.coins }), talks: a.life.talks, ...(a.life.lastSay && { said: a.life.lastSay }) };
    const ids = Object.keys(T.kept);
    if (ids.length > KEEP) delete T.kept[ids[0]];
  }
  if (!P.ids.some((id) => mine.some((a) => a.id === id && a.life))) T.gone.push(P.key);
  T.out = T.out.filter((q) => q !== P);
  tendFire(w, P, undefined);
  w.actors = w.actors.filter((a) => a.journey !== P.key);
  presenceChanged();
}

/** A save made when the roads were laid out otherwise: whoever is on a journey there is not any more is let go (world/save.ts). */
export function sweepTravelers(w: World) {
  const T = w.travel, out = new Set<string>();
  if (T) { T.out = T.out.filter((P) => journeyOf(w.seed, P.key)?.party.members.length === P.ids.length); for (const P of T.out) out.add(P.key); }
  if (w.actors.some((a) => a.journey && !out.has(a.journey))) { w.actors = w.actors.filter((a) => !a.journey || out.has(a.journey)); presenceChanged(); }
}

/** The fire a party is keeping is lit, and the one it has left is out (unless somebody else is at it). */
function tendFire(w: World, P: PartyState, id: string | undefined) {
  if (P.fire === id) return;
  const area = getArea(w, OVERWORLD_ID), was = P.fire;
  if (id) P.fire = id; else delete P.fire;
  if (was && !w.travel!.out.some((q) => q !== P && q.fire === was) && area.prop(was)?.lit) area.setPropState(was, { lit: false });
  if (id && area.prop(id) && !area.prop(id)!.lit) area.setPropState(id, { lit: true });
}

// ---------------------------------------------------------------- one party, one step
/** Everything a step needs to know about a party. */
interface Going { w: World; area: Area; P: PartyState; j: Journey; i: number; cast: (Actor | undefined)[]; units: readonly Unit[]; lost: readonly number[]; people: Actor[]; dt: number; snap: boolean; seen: boolean }

const BOX = { rig: [15, 6], beast: [10, 5], foot: [8, 4] } as const;
const boxOf = (u: Unit) => (u.kind === "team" ? BOX.rig : u.kind === "foot" ? BOX.foot : BOX.beast);
const firstOf = (u: Unit) => u.rig ?? u.pull[0] ?? u.riders[0];

function step(w: World, T: TravelState, P: PartyState, dt: number, seen: boolean, snap = false) {
  const j = journeyOf(w.seed, P.key);
  if (!j) return;
  const M = j.party.members, cast = P.ids.map((id) => (id ? actorNamed(w, id) : undefined));
  // ---- who has died since
  M.forEach((_, slot) => { if (P.ids[slot] && !cast[slot]) { P.ids[slot] = ""; (T.lost[P.key] ??= []).push(slot); P.talk = null; } });
  const lost = T.lost[P.key] ?? [], people = cast.filter((a): a is Actor => !!a?.life), clock = clockAt(w.day);
  const g: Going = { w, area: getArea(w, OVERWORLD_ID), P, j, i: segAt(j, P.t), cast, units: unitsOf(j.trip.party, j.party, lost), lost, people, dt, snap, seen };
  // ---- the time it is for them: everybody's, unless they are waiting for something
  const rate = snap ? 0 : !people.length ? 0 : j.segs[g.i].kind === "road" ? pace(g) : 1;
  P.t = Math.min(clock, P.t + dt * rate * (clock - P.t > 1 ? 1.15 : 1));
  g.i = segAt(j, P.t);
  const s = j.segs[g.i];
  for (const a of people) tend(g, a);
  if (s.kind === "road") { clearTents(w, P); march(g, rate); } else perform(g);
  if (!snap) talk(g);
}

/** What goes on in somebody whatever they are at: they see the golem, they have been spoken to. */
function tend(g: Going, a: Actor) {
  const { w, dt } = g, L = a.life!;
  L.seen = w.time;
  L.act = "travel";
  L.glance = Math.max(0, L.glance - dt); L.cool = Math.max(0, L.cool - dt); L.chatCool = Math.max(0, L.chatCool - dt);
  if (a.reaction || a.offstage || g.snap) return;
  if (L.glance <= 0 && !g.P.talk) L.head = null;
  if (L.attend > 0) {
    L.attend = Math.max(0, L.attend - dt);
    const pl = player(w);
    L.head = gazeAt(a.facing, pl.x - a.x, pl.y - a.y);
    a.moving = false; a.vx = 0; a.vy = 0;
    if (L.attend <= ATTEND.look && L.pose === "chat") L.pose = "stand";
    return;
  }
  // (only the head turns: what the rest of them is doing is settled)
  const was = L.state;
  L.state = "walk";
  noticeGolem(w, a, g.area);
  L.state = was;
}

// ---------------------------------------------------------------- along the road
/** How far to the right of its line a unit would like to be, `q` px along. */
function wish(g: Going, u: Unit, q: number, i = g.i): number {
  const { j } = g, s = j.segs[i], rail = s.route.rail, before = j.segs[i - 1], after = j.segs[i + 1], path = j.trip.path;
  const lane = laneOf(j.party);
  let o = lane + u.side;
  // out of a street's end they begin on the side they stood on, and go over to their own as they go
  const [a] = spanOf(g.w.seed, j, i);
  if (before?.kind === "stay" && !before.hidden) o = lane * (2 * smooth((q - (a - u.back)) / 52) - 1) + u.side;
  // in and out at a wayhouse's door, by the middle of it
  const from = !before || (before.kind === "stay" && before.hidden), to = after ? after.kind === "stay" && after.hidden : !(path[path.length - 1].at.startsWith("westwake"));
  if (from) o *= smooth((q - 34) / 70);
  if (to) o *= smooth((rail.len - q - 34) / 70);
  // and off the road to a fire, and back on to it
  for (const [k, n] of [[i - 1, before], [i + 1, after]] as const) {
    if (n?.kind !== "halt") continue;
    const at = pitchOn(s.route, pitchFor(g.w.seed, j, k).pitch, n.u0), by = pullIn(q - at.u);
    if (by > 0) o += (at.off + u.side - o) * by;
  }
  return o;
}
/** ...and how far over there is room for it to be. Null: no way by. */
function asideAt(g: Going, u: Unit, q: number, i = g.i): number | null {
  const s = g.j.segs[i], rail = s.route.rail, o = wish(g, u, q, i), box = boxOf(u);
  // (the door of a wayhouse is a hole in something solid)
  if (q < 110 || q > rail.len - 110) { const before = g.j.segs[i - 1], after = g.j.segs[i + 1]; if ((q < 110 && (!before || (before.kind === "stay" && before.hidden))) || (q > rail.len - 110 && (!after || (after.kind === "stay" && after.hidden)))) return o; }
  return roomAt(rail, q, o, (x, y) => boxFree(g.area, x, y, [], box));
}

/** What is in somebody's way, seen from where they are: how far ahead it is and how far to the right. */
const from = (p: { x: number; y: number; dx: number; dy: number }, o: { x: number; y: number }) => ({ ahead: (o.x - p.x) * p.dx + (o.y - p.y) * p.dy, right: (o.x - p.x) * -p.dy + (o.y - p.y) * p.dx });
/**
 * The golem in front of a wagon: it is called out to after the first of these, and gone round after the second (s); and for
 * so long they are going round. Where there is no way round (a bridge) it is called out to again every `again`, and after
 * `shove` they come on all the same.
 */
const PATIENCE = { call: 1.1, round: 3.6, going: 4, again: 6, shove: 24, queue: 14 };
/** How much room they leave it (px), how far before it they draw up, and how far to the side they go for each px along as they go round. */
const BERTH = { team: 31, mount: 22, foot: 17, stop: 36, slant: 1.25 };
const berthOf = (u: Unit) => (u.kind === "team" ? BERTH.team : u.kind === "foot" ? BERTH.foot : BERTH.mount);

/** Where the golem is by the line they go along: how far ahead of `q` on it, and how far to the right. */
function golemOn(rail: Rail, q: number, pl: { x: number; y: number }): { ahead: number; right: number } {
  const n = nearestAlong(rail, pl, Math.max(0, q - 90), Math.min(rail.len, q + 150)), p = along(rail, n.u);
  return { ahead: n.u - q, right: (pl.x - p.x) * -p.dy + (pl.y - p.y) * p.dx };
}
/** How far to the right of the line a unit gets by it: on the side that is nearer to where it is now, if there is room there all the way past. Null: on neither. */
function wayBy(g: Going, u: Unit, rail: Rail, q: number, at: { ahead: number; right: number }, had: number): number | null {
  const need = berthOf(u), box = boxOf(u), free = (x: number, y: number) => boxFree(g.area, x, y, [], box);
  for (const k of [at.right + need, at.right - need].sort((a, b) => Math.abs(a - had) - Math.abs(b - had))) if ([0.5, 1, 1.5].every((m) => { const r = roomAt(rail, q + Math.max(0, at.ahead) * m, k, free); return r !== null && Math.abs(r - at.right) >= need - 7; })) return k;
  return null;
}

/** How fast they are getting on, 1 being as they mean to. */
function pace(g: Going): number {
  const { w, P, j, i, units, cast, people, dt } = g, s = j.segs[i], rail = s.route.rail, pl = player(w);
  P.round = Math.max(0, P.round - dt);
  if (people.some((a) => a.reaction || (a.life!.attend > 0 && !a.offstage)) || cast.some((a) => (a?.beast?.fright ?? 0) > 0)) return 0;
  if (P.astray || P.shut) return 0;
  const [a, b] = spanOf(w.seed, j, i), head = a + (b - a) * clamp((P.t - s.t0) / (s.t1 - s.t0), 0, 1), v = (b - a) / (s.t1 - s.t0);
  let rate = 1, golem = false, way = true;
  // (who else is going along a road; not whoever has stopped by it)
  const others = P.round > 0 ? [] : w.travel!.out.filter((q) => q !== P && q.going).flatMap((q) => q.ids.flatMap((id) => { const o = actorNamed(w, id); return o && (o.beast || o.rig || o.hauler) && !o.offstage ? [o] : []; }));
  for (const u of units) {
    const q = head - u.back;
    if (q < 0 || q > rail.len || u.kind === "foot" || u.kind === "golem") continue;
    const p = along(rail, q), o = P.aside[firstOf(u)] ?? 0, me = { x: p.x - p.dy * o, y: p.y + p.dx * o, dx: p.dx, dy: p.dy }, nose = u.kind === "team" ? 44 : 17, wide = u.kind === "team" ? 17 : 12;
    if ((!pl.sprinting || u.kind === "team") && u.kind !== "beast") {
      const f = from(me, pl), infront = f.ahead > 0 && Math.abs(f.right) < wide + 3;
      if (infront && P.round <= 0 && f.ahead < nose + BERTH.stop) { golem = true; if (wayBy(g, u, rail, q, golemOn(rail, q, pl), o) === null) way = false; }
      // (going round it, they do not go over its feet)
      else if (infront && P.round > 0 && f.ahead < nose + 9) rate = Math.min(rate, 0.2);
    }
    // (nobody drives through the back of another wagon; anything coming the other way is on its own side)
    for (const x of others) {
      const f = from(me, x), same = x.facing === heading(null, p.dx, p.dy);
      if (!same || f.ahead <= 0 || f.ahead > nose + 46 || Math.abs(f.right) > 11) continue;
      const go = (x.vx * p.dx + x.vy * p.dy) / v;
      rate = Math.min(rate, f.ahead < nose + 24 ? Math.max(0, go * 0.9) : Math.max(go, (f.ahead - nose - 24) / 22));
    }
  }
  if (golem) {
    const was = P.held;
    P.held += dt;
    if (Math.floor((was - PATIENCE.call) / PATIENCE.again) < Math.floor((P.held - PATIENCE.call) / PATIENCE.again)) { const a = people.find((q) => q.riding && !q.offstage) ?? people[0]; cry(g, a, "road_way", true); }
    if (P.held >= (way ? PATIENCE.round : PATIENCE.shove)) { P.held = 0; P.round = PATIENCE.going; }
    return 0;
  }
  // (nobody waits behind somebody else for ever)
  if (rate > 0.05) P.held = Math.max(0, P.held - dt * 0.5);
  else if ((P.held += dt) > PATIENCE.queue) { P.held = 0; P.round = PATIENCE.going; }
  return clamp(rate, 0, 1);
}

/** Over to one side of the golem, if it is where they are going: a wagon or a rider once they have waited for it to move, anybody else at once. Null: it is not in their way. */
function roundGolem(g: Going, u: Unit, rail: Rail, q: number, o: number, had: number): number | null {
  const { w, P } = g, team = u.kind === "team", waits = team || u.kind === "mount";
  if (waits && P.round <= 0) return null;
  const at = golemOn(rail, q, player(w));
  if (at.ahead < (team ? -52 : -22) || at.ahead > (team ? 112 : 62) || Math.abs(at.right - o) >= berthOf(u)) return null;
  const by = wayBy(g, u, rail, q, at, had);
  // (and they are at it until the last of them is past)
  if (by !== null && waits) P.round = Math.max(P.round, 1);
  return by;
}

/** Whoever is on foot keeps out from between somebody else's horses and wheels: how far to the right of the line they get clear of them. Null: none are near. */
function makeWay(g: Going, u: Unit, rail: Rail, q: number, o: number, had: number): number | null {
  const p = along(rail, q);
  let lo = Infinity, hi = -Infinity;
  for (const Q of g.w.travel!.out) if (Q !== g.P && Q.going) for (const id of Q.ids) {
    const x = actorNamed(g.w, id);
    if (!x || x.offstage || !(x.beast || x.rig) || Math.abs(x.x - p.x) > 90 || Math.abs(x.y - p.y) > 90) continue;
    const at = golemOn(rail, q, x), half = x.rig ? 24 : 20;
    if (at.ahead < -70 || at.ahead > 46) continue;
    lo = Math.min(lo, at.right - half); hi = Math.max(hi, at.right + half);
  }
  if (o <= lo || o >= hi) return null;
  const box = boxOf(u), free = (x: number, y: number) => boxFree(g.area, x, y, [], box);
  for (const k of [lo, hi].sort((a, b) => Math.abs(a - had) - Math.abs(b - had))) { const r = roomAt(rail, q, k, free); if (r !== null && (r <= lo + 4 || r >= hi - 4)) return r; }
  return null;
}

/** The first of them with a hand to spare: on foot before on horseback, and not a child, nor a soldier who has reins and a spear already. */
function lanternBearer(people: Actor[]): Actor | undefined {
  const can = people.filter((a) => !a.offstage && archetypeOf(a).age !== "young");
  return can.find((a) => !a.riding) ?? can.find((a) => archetypeOf(a).garb !== "soldier");
}
/** Is `a` the one with the lantern (view/actors.ts)? */
export const carriesLight = (w: World, a: Actor): boolean => partyOf(w, a)?.light === a.id && !a.offstage;

function march(g: Going, rate: number) {
  const { w, P, j, i, units, cast, dt, snap } = g, s = j.segs[i], rail = s.route.rail, [a, b] = spanOf(w.seed, j, i);
  const head = a + (b - a) * clamp((P.t - s.t0) / (s.t1 - s.t0), 0, 1), v = (b - a) / (s.t1 - s.t0), before = j.segs[i - 1], open = before?.kind === "stay" && !before.hidden;
  const load = j.trip.path[s.leg]?.load, art = load && CARGO[load].art, dark = sunLevel(hourOf(w.day)) < 0.45;
  tendFire(w, P, undefined);
  P.cried = P.t;
  // (a wagon has its own)
  const bearer = dark && !cast.some((a) => a?.rig) ? lanternBearer(g.people) : undefined;
  if (bearer) P.light = bearer.id; else delete P.light;
  let astray = false, shut = false;
  P.places = {};
  for (const u of units) {
    // (out of a street's end they stand until the line has come past them)
    const at = head - u.back, q = open ? Math.max(0, at) : at, out = q < 0 || (q > rail.len && !open && !lastOpen(j, i)), p = along(rail, q), id = firstOf(u);
    const room = asideAt(g, u, q);
    if (room === null) shut = true;
    const had = P.aside[id] ?? room ?? 0, by = room === null || snap ? null : roundGolem(g, u, rail, q, room, had) ?? (u.kind === "foot" ? makeWay(g, u, rail, q, room, had) : null), want = by ?? room ?? had;
    const side = by !== null && u.kind !== "foot" ? BERTH.slant * v * Math.max(rate, 0.4) * dt : 0.62 * v * rate * dt, o = snap ? want : had + clamp(want - had, -side, side);
    P.aside[id] = o;
    const x = p.x - p.dy * o, y = p.y + p.dx * o;
    if (u.rig !== undefined) {
      const rig = cast[u.rig];
      if (!rig) continue;
      const R = rig.rig!, face = heading(snap ? null : facingOf(R.turn), p.dx, p.dy);
      R.turn = snap ? turnOf(face) : swing(R.turn, face, dt);
      R.full = load ? 3 : 0; if (art) R.load = art; else delete R.load;
      R.parked = false; R.lamp = dark; R.inside = u.riders.some((r) => { const m = j.party.members[r]; return m.is === "person" && !!m.inside && !!cast[r]; });
      for (const { slot, at: to } of teamAt(j.party, u, x, y, R.turn, p.dx ? p.dy / Math.abs(p.dx) : 0)) {
        const m = cast[slot];
        if (!m) continue;
        if (m.life) { if (!led(g, m, to, out, v)) astray = true; continue; }
        if (!put(m, to, dt, v, snap, out)) astray = true;
        if (m.beast) dress(g, m, slot, art);
      }
    } else {
      const m = cast[u.pull[0]];
      if (!m) continue;
      const to: Standing = { x, y, facing: heading(snap ? null : m.facing, p.dx, p.dy) };
      if (m.life) { if (!led(g, m, to, out, v)) astray = true; continue; }
      const rider = u.riders.map((r) => cast[r]).find((r) => r?.riding === m.id);
      // (a frightened rider's horse goes where the rider does: sim/folk.ts has them both)
      if (rider?.reaction) { follow(m, rider, dt); continue; }
      if (!put(m, to, dt, v, snap, out)) astray = true;
      if (m.beast) dress(g, m, u.pull[0], art);
      if (m.hauler) { m.hauler.state = "walk"; m.hauler.up = Math.min(1, m.hauler.up + dt / 1.2); }
    }
    for (const r of u.riders) {
      const a = cast[r], m = cast[u.rig ?? u.pull[0]], def = j.party.members[r];
      if (a && m && !aboard(g, a, m, def.is === "person" && !!def.inside, out)) astray = true;
    }
  }
  P.astray = astray; P.shut = shut; P.going = true;
}
/** Does this stretch end somewhere that can be seen? */
const lastOpen = (j: Journey, i: number) => { const n = j.segs[i + 1]; return !!n && !(n.kind === "stay" && n.hidden); };

/** Put a beast, a wagon or a golem where its place in the line is now: it is carried along with the line, and never jumps. False: it is some way off it. */
function put(a: Actor, to: Standing, dt: number, v: number, snap: boolean, out: boolean): boolean {
  const dx = to.x - a.x, dy = to.y - a.y, d = Math.hypot(dx, dy), k = snap || d < 1e-6 ? 1 : Math.min(1, (Math.min(v * 2.2 + 26, v + 56) * dt) / d);
  const x0 = a.x, y0 = a.y;
  a.x += dx * k; a.y += dy * k; a.facing = to.facing;
  if (out) a.offstage = true; else delete a.offstage;
  moved(a, a.x - x0, a.y - y0, snap ? 0 : dt);
  return d * (1 - k) < 24;
}
/** It has gone (dx, dy) in `dt`: its legs and its wheels have to show it. */
function moved(a: Actor, dx: number, dy: number, dt: number) {
  const d = Math.hypot(dx, dy), v = dt > 0 ? d / dt : 0;
  a.moving = v > 1.5;
  a.vx = a.moving ? dx / dt : 0; a.vy = a.moving ? dy / dt : 0;
  a.phase += a.beast ? d * 0.22 : a.hauler ? d * 0.3 : d;
  if (a.life) a.life.phase += d * 0.26;
  if (a.beast) { a.beast.speed = v; if (a.facing === "left" || a.facing === "right") a.beast.side = a.facing; if (a.moving) a.beast.state = "stand"; }
}
/** What a beast has on, on the road. */
function dress(g: Going, a: Actor, slot: number, art: LoadArt | undefined) {
  const B = a.beast!;
  B.tack = tackOf(g.j.party, slot);
  if (B.tack === "pack" && art) B.load = art; else delete B.load;
  if (!a.moving && B.state !== "shy") B.state = "stand";
  frighten(a, g.dt);
}
/** A fright goes off. True: it has not yet. */
function frighten(a: Actor, dt: number): boolean {
  const B = a.beast!;
  if (!B.fright) return false;
  B.fright -= dt; B.state = "shy"; a.moving = false; a.vx = 0; a.vy = 0;
  if (B.fright <= 0) { delete B.fright; B.state = "stand"; }
  return true;
}
/** A horse whose rider has other ideas goes with them. */
function follow(m: Actor, rider: Actor, dt: number) {
  const s = seatOf(m)!, x0 = m.x, y0 = m.y;
  m.facing = rider.facing;
  m.x = rider.x - (rider.facing === "right" ? s.ahead : rider.facing === "left" ? -s.ahead : 0); m.y = rider.y;
  moved(m, m.x - x0, m.y - y0, dt);
  carry(rider, m);
}

const clearWay = (area: Area, a: { x: number; y: number }, b: { x: number; y: number }) => { for (let k = 1; k <= 5; k++) if (!boxFree(area, a.x + ((b.x - a.x) * k) / 5, a.y + ((b.y - a.y) * k) / 5, [], BOX.foot)) return false; return true; };
/** Somebody going along on foot with the rest. False: they are not where they should be, and have to be waited for. */
function led(g: Going, a: Actor, to: Standing, out: boolean, v: number): boolean {
  const { dt, snap } = g, L = a.life!;
  if (a.riding) dismount(g.w, a);
  if (out || snap) { a.x = to.x; a.y = to.y; a.facing = to.facing; if (out) a.offstage = true; else delete a.offstage; L.pose = "stand"; L.state = "walk"; a.moving = false; return true; }
  if (a.offstage) { a.x = to.x; a.y = to.y; delete a.offstage; }
  if (a.reaction || L.attend > 0) return true; // (the line has stopped for them already)
  const dx = to.x - a.x, dy = to.y - a.y, d = Math.hypot(dx, dy);
  // (a little behind, with nothing in between: a few quick steps. Further off they walk back to the others, who wait)
  if (d > 15 && !(d < 46 && clearWay(g.area, a, to))) { goTo(g, a, to, dt); return d < 30; }
  const k = d < 1e-6 ? 0 : Math.min(1, ((v * 1.9 + 9) * dt) / d);
  a.x += dx * k; a.y += dy * k;
  L.goal = null; L.path = []; L.state = "walk"; L.carry = false; L.spot = null;
  moved(a, dx * k, dy * k, dt);
  L.pose = a.moving ? "walk" : "stand";
  if (a.moving || d < 1) a.facing = to.facing;
  return true;
}
/** Near enough to `m` to put a foot up on it. */
const atStep = (a: Actor, m: Actor) => { const s = stepUp(m); return Math.hypot(a.x - s.x, a.y - s.y) < 15; };
/** Somebody who rides: up where they belong, or on the way to it. False: not up yet. */
function aboard(g: Going, a: Actor, m: Actor, inside: boolean, out: boolean): boolean {
  const L = a.life!;
  if (a.riding !== m.id) {
    if (a.reaction || L.attend > 0) return false;
    if (!g.snap && !out && !a.offstage && !atStep(a, m)) { goTo(g, a, stepUp(m), g.dt); return false; }
    mount(a, m);
  }
  carry(a, m);
  L.goal = null; L.path = []; L.state = "walk"; L.spot = null;
  if (out || inside) a.offstage = true; else delete a.offstage;
  return true;
}

// ---------------------------------------------------------------- at a stop
const scenes = new WeakMap<Area, Map<string, Scene>>();
function sceneAt(g: Going): Scene {
  const { w, area, j, i, lost } = g, id = `${w.seed}/${j.key}/${i}/${lost.join()}`;
  let m = scenes.get(area);
  if (!m) scenes.set(area, (m = new Map()));
  let s = m.get(id);
  if (!s) { if (m.size > 80) m.clear(); m.set(id, (s = sceneOf(groundOf(g), w.seed, j, i, lost))); }
  return s;
}
function groundOf(g: Going): Ground {
  const { w, area, j, i, units } = g;
  return {
    free: (x, y) => boxFree(area, x, y, [], [18, 7]),
    foot: (x, y) => boxFree(area, x, y, [], [8, 4]),
    off: (x, y) => Math.min(...[j.segs[i - 1], j.segs[i + 1]].map((s) => (s?.kind === "road" ? nearestAlong(s.route.rail, { x, y }).d : Infinity))),
    spots: (zone) => spotsIn(area, zone),
    step: (x, y) => { const h = houseUnder(area, x, y); return h ? doorOut(h) : null; },
    stand(end) {
      const k = end === "in" ? i - 1 : i + 1, s = j.segs[k];
      if (s?.kind !== "road") return null;
      const [a, b] = spanOf(w.seed, j, k);
      return lineUp(j.party, units, s.route.rail, end === "in" ? b : a, (q, u) => asideAt(g, u, q, k) ?? wish(g, u, q, k));
    },
    left() {
      const was = keepsAtHome(j.trip) ? journeyOf(w.seed, `${j.trip.id}.${j.n - 1}`) : null;
      if (!was || i) return null;
      const last = was.segs.length - 1, { beats } = sceneOf(groundOf({ ...g, j: was, i: last, units: unitsOf(was.trip.party, was.party) }), w.seed, was, last, []);
      return new Map(beats.flatMap((l, slot) => { const b = l[l.length - 1]; return b && was.party.members[slot].is !== "person" ? [[slot, { x: b.x, y: b.y, facing: b.look }] as const] : []; }));
    },
  };
}

function perform(g: Going) {
  const { w, P, j, cast, snap, dt } = g, sc = sceneAt(g), load = j.trip.path[j.segs[g.i].leg]?.load;
  P.aside = {}; P.going = false; P.astray = false; P.shut = false; P.held = 0; P.round = 0; delete P.light;
  cast.forEach((a, slot) => {
    const list = sc.beats[slot];
    if (!a || !list.length) return;
    const b = beatAt(list, P.t);
    if (a.rig) {
      const R = a.rig, d = Math.hypot(b.x - a.x, b.y - a.y), k = snap || d < 0.01 ? 1 : Math.min(1, (14 * dt) / d), x0 = a.x, y0 = a.y;
      R.turn = snap ? turnOf(b.look) : swing(R.turn, b.look, dt);
      a.x += (b.x - a.x) * k; a.y += (b.y - a.y) * k; a.facing = facingOf(R.turn);
      R.full = b.full ?? 0; R.parked = !!b.parked; R.lamp = false;
      if (R.full) { const art = loadHere(g); if (art) R.load = art; } else if (!load) delete R.load;
      R.inside = g.people.some((q) => q.riding === a.id && q.offstage);
      delete a.offstage;
      moved(a, a.x - x0, a.y - y0, snap ? 0 : dt);
    } else if (a.beast) beastDoes(g, a, slot, b);
    else if (a.hauler) {
      const H = a.hauler, d = Math.hypot(b.x - a.x, b.y - a.y), k = snap || d < 0.01 ? 1 : Math.min(1, (14 * dt) / d), x0 = a.x, y0 = a.y;
      a.x += (b.x - a.x) * k; a.y += (b.y - a.y) * k; a.facing = b.look;
      H.state = b.parked ? "parked" : "walk"; H.up = snap ? (b.parked ? 0 : 1) : clamp(H.up + (b.parked ? -dt : dt) / 1.2, 0, 1);
      delete a.offstage;
      moved(a, a.x - x0, a.y - y0, snap ? 0 : dt);
    } else if (a.life) personDoes(g, a, slot, b);
  });
  tents(g, sc);
  tendFire(w, P, sc.fire && P.t >= sc.fire.from && P.t < sc.fire.to ? sc.fire.id : undefined);
  for (const c of sc.cries) if (c.at > P.cried && c.at <= P.t && cast[c.slot]) cry(g, cast[c.slot]!, c.pool, false);
  P.cried = P.t;
}
/** What there is on a wagon that is standing: what it came with, until what it goes on with is loaded. */
function loadHere(g: Going): LoadArt | undefined {
  const { j, i, P } = g, s = j.segs[i], came = j.segs[i - 1] && j.trip.path[j.segs[i - 1].leg]?.load, goes = j.trip.path[s.leg]?.load;
  const id = s.kind === "halt" ? goes : P.t > s.t1 - 64 ? goes : came ?? goes;
  return id && CARGO[id].art;
}

function beastDoes(g: Going, a: Actor, slot: number, b: Beat) {
  const { snap, dt } = g, B = a.beast!;
  if (frighten(a, dt)) return;
  B.tack = b.loose && B.kind !== "cow" && B.kind !== "ewe" ? "halter" : tackOf(g.j.party, slot);
  const art = b.loose ? undefined : loadHere(g);
  if (B.tack === "pack" && art) B.load = art; else delete B.load;
  if (snap) { a.x = b.x; a.y = b.y; }
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d > 0.7) {
    if (b.away && a.offstage) { a.x = b.x; a.y = b.y; return; }
    delete a.offstage;
    amble(g, a, b);
    return;
  }
  if (b.away) a.offstage = true; else delete a.offstage;
  a.moving = false; a.vx = 0; a.vy = 0; B.speed = 0;
  a.facing = b.look; if (b.look === "left" || b.look === "right") B.side = b.look;
  B.state = b.state ?? "stand";
}
/** How fast a beast is walked across a camp (px/s). */
const AMBLE = 20;
/** A beast walks over to (x, y): straight there, or round whatever is in the way. */
function amble(g: Going, a: Actor, to: { x: number; y: number }) {
  const dx = to.x - a.x, dy = to.y - a.y, d = Math.hypot(dx, dy), s = Math.min(d, AMBLE * g.dt), x0 = a.x, y0 = a.y, at = Math.atan2(dy, dx), box = BOX.beast;
  const turns = d < 12 ? [0] : [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9], t = turns.find((k) => boxFree(g.area, a.x + Math.cos(at + k) * Math.min(d, 9), a.y + Math.sin(at + k) * Math.min(d, 9), [], box)) ?? 0;
  a.x += Math.cos(at + t) * s; a.y += Math.sin(at + t) * s;
  a.facing = heading(a.facing, a.x - x0, a.y - y0);
  moved(a, a.x - x0, a.y - y0, g.dt);
}

/** Where a beat's place is for `a`: that one, or, if somebody has it, the nearest of the same sort that is free. */
function placeOf(g: Going, a: Actor, slot: number, b: Beat): { x: number; y: number; look: Facing } {
  const L = a.life!, had = g.P.places[slot];
  if (!b.spot || !b.room) { L.spot = null; delete g.P.places[slot]; return b; }
  let id = had?.want === b.spot ? had.id : undefined;
  if (id === undefined) {
    const held = claimed(g.w, a, b.room), near = (s: { x: number; y: number }) => Math.hypot(s.x - b.x, s.y - b.y);
    id = !held.has(b.spot) ? b.spot : spotsIn(g.area, b.room).filter((s) => b.or && s.id.startsWith(b.or) && !s.id.endsWith(".keeper") && !held.has(s.id)).sort((p, q) => near(p) - near(q))[0]?.id ?? null;
    g.P.places[slot] = { want: b.spot, id };
  }
  L.room = b.room; L.spot = id;
  const s = id ? spotIn(g.area, id, b.room) : undefined;
  // (none is free: near enough to see over somebody's shoulder)
  return s ? { x: s.x, y: s.y, look: s.facing } : { x: b.x + (hash01(a.id, 12) < 0.5 ? -13 : 13), y: b.y + 7, look: b.look };
}

function personDoes(g: Going, a: Actor, slot: number, b: Beat) {
  const { w, cast, snap, dt } = g, L = a.life!;
  if (a.reaction || L.attend > 0) { const m = a.reaction && mountOf(w, a); if (m) follow(m, a, dt); return; }
  if (b.on !== undefined) {
    const m = cast[b.on];
    if (!m) return;
    if (a.riding === m.id || snap || atStep(a, m) || a.offstage) { if (a.riding !== m.id) mount(a, m); carry(a, m); L.state = "do"; L.goal = null; if (b.away) a.offstage = true; else delete a.offstage; }
    else goTo(g, a, stepUp(m), dt);
    return;
  }
  if (a.riding) { delete a.offstage; dismount(w, a, b); }
  const to = placeOf(g, a, slot, b);
  if (snap || (a.offstage && b.away)) { a.x = to.x; a.y = to.y; }
  else if (a.offstage) delete a.offstage;
  L.carry = !!b.carry;
  if (!goTo(g, a, to, dt)) return;
  if (b.away) a.offstage = true; else delete a.offstage;
  a.moving = false; a.vx = 0; a.vy = 0; a.facing = to.look;
  L.state = "do"; L.goal = null; L.path = []; L.carry = false; L.pose = b.pose ?? "stand";
}

/** Somebody walks to (x, y): by the way anybody would (sim/folk.ts), and the last step on to whatever it is. True: there. */
function goTo(g: Going, a: Actor, to: { x: number; y: number }, dt: number): boolean {
  const { w, area } = g, L = a.life!, dx = to.x - a.x, dy = to.y - a.y, d = Math.hypot(dx, dy), v = archetypeOf(a).speed * dial(a.person!, "speed");
  if (d < 0.8) { a.x = to.x; a.y = to.y; return true; }
  L.wait = Math.max(0, L.wait - dt);
  if (d < 14 || L.wait > 0) {
    const s = Math.min(d, v * 0.85 * dt);
    a.x += (dx / d) * s; a.y += (dy / d) * s;
    a.facing = faceTo(dx, dy); L.pose = "walk"; L.state = "walk"; L.goal = null; L.path = [];
    moved(a, (dx / d) * s, (dy / d) * s, dt);
    return false;
  }
  if (!L.goal || Math.hypot(L.goal.x - to.x, L.goal.y - to.y) > 13) { const n = nearestFree(area, to.x, to.y, [], BOX.foot) ?? to; L.goal = { x: n.x, y: n.y, facing: faceTo(dx, dy) }; L.path = []; }
  L.state = "walk"; L.dawdled = true; a.moving = false;
  const r = walk(w, a, area, dt);
  // (no way there, or none that gets anywhere: straight at it, for a moment)
  if (r === "stuck" || (r === "arrived" && Math.hypot(to.x - a.x, to.y - a.y) >= 14)) L.wait = 1.2;
  return false;
}

// ---------------------------------------------------------------- tents
const tentId = (P: PartyState, k: number) => `trv.${P.key}.tent${k}`;
function tents(g: Going, sc: Scene) {
  const { w, P } = g;
  sc.tents.forEach((t, k) => {
    const id = tentId(P, k), up = P.t >= t.beats[0].at && P.t < t.gone, had = actorNamed(w, id);
    if (!up) { if (had) clearTents(w, P, id); return; }
    let a = had;
    if (!a) {
      a = makeActor(id, "tent", OVERWORLD_ID, t.x, t.y);
      a.kind = RIG_KIND; a.journey = P.key;
      a.rig = { what: "tent", look: Math.floor(hash01(id, 2) * 4), full: 0, turn: 0, ...(thrones(g.j) && { throne: true }) };
      w.actors.push(a);
      presenceChanged();
    }
    a.rig!.full = beatAt(t.beats, P.t).full;
    a.rig!.inside = g.people.some((q) => q.offstage && Math.abs(q.x - t.x) < 3 && Math.abs(q.y - t.y - 4) < 3);
  });
}
function clearTents(w: World, P: PartyState, id?: string) {
  const is = (a: Actor) => a.journey === P.key && a.rig?.what === "tent" && (!id || a.id === id);
  if (!w.actors.some(is)) return;
  w.actors = w.actors.filter((a) => !is(a));
  presenceChanged();
}

// ---------------------------------------------------------------- what they say
const awake = (a: Actor | undefined): a is Actor => !!a?.life && folkPresent(a) && a.life.pose !== "lie" && !a.reaction && a.life.attend <= 0;

/** Somebody calls out, or says something to themselves (content/roadfolk.ts: ROAD_MUTTERS). */
function cry(g: Going, a: Actor | undefined, pool: string, urgent: boolean) {
  const lines = MUTTERS[pool];
  if (!awake(a) || !lines || !g.seen) return;
  let k = Math.floor(roll(g.w, g.P, `${pool}.${a.id}`) * lines.length);
  if (lines[k] === a.life!.lastSay) k = (k + 1) % lines.length;
  a.life!.lastSay = lines[k];
  emit(g.w, { t: "folkSay", folk: a.id, line: lines[k], ...(urgent && { urgent }) });
}

/** Seconds of quiet between one thing said and the next: on the road, and over a fire. */
const QUIET = { road: [14, 26], rest: [7, 10], fire: [6, 10] } as const;
/** How near two people have to be to talk (px). */
const EARSHOT = 120;

function talk(g: Going) {
  const { w, P, j, i, people, dt, seen } = g, s = j.segs[i], K = P.talk;
  if (K) {
    K.wait -= dt;
    if (K.wait <= 0) speak(w, P);
    return;
  }
  const where = s.kind === "road" ? "road" : sceneAt(g).talk;
  if (!where || (where !== "road" && (P.t < where.from || P.t > where.to))) return;
  P.quiet -= dt;
  if (P.quiet > 0) return;
  const ctx = where === "road" ? "road" : where.where, [least, more] = QUIET[ctx], r = (salt: string) => roll(w, P, salt);
  P.quiet = least + more * r("quiet");
  // (nobody is near enough to hear it)
  if (!seen) return;
  const about = people.filter(awake), a = about[Math.floor(r("who") * about.length)], dark = sunLevel(hourOf(w.day)) < 0.3;
  if (!a) return;
  const why = j.trip.path[s.leg]?.why, near = about.filter((b) => b !== a && Math.hypot(a.x - b.x, a.y - b.y) < EARSHOT), b = near[Math.floor(r("to") * near.length)];
  const line = why?.[Math.floor(r("why") * why.length)];
  if (!b) {
    const pools = ctx === "fire" ? ["road_fire"] : ctx === "rest" ? ["road_noon"] : [dark ? "road_night" : "road", ...(j.party.members.some((m) => m.is === "beast") ? ["road_beast"] : [])];
    if (line && line !== a.life!.lastSay && r("say") < 0.45) P.talk = { a: a.id, lines: [[0, line]], n: 0, wait: 0 };
    else cry(g, a, pools[Math.floor(r("pool") * pools.length)], false);
    return;
  }
  if (line && line !== a.life!.lastSay && r("say") < 0.45) { P.talk = { a: a.id, b: b.id, lines: [[0, line], [1, "@re"]], n: 0, wait: 0 }; return; }
  const ex = pickExchange(w, a, b, ctx);
  if (ex) P.talk = { a: a.id, b: b.id, lines: ex.lines.map(([who, text]) => [who === "a" ? 0 : 1, text]), ex: ex.id, n: 0, wait: 0 };
}
/** The next line of what is being said. */
function speak(w: World, P: PartyState) {
  const K = P.talk!, a = actorNamed(w, K.a), b = K.b ? actorNamed(w, K.b) : undefined, ln = K.lines[K.n++];
  if (!ln || !awake(a) || (K.b && !awake(b))) {
    if (K.ex) for (const x of [a, b]) if (x?.life) x.life.lastEx = K.ex;
    P.talk = null;
    return;
  }
  const sp = ln[0] && b ? b : a, to = sp === a ? b : a, line = to ? sayLine(w, sp, to, ln[1], a, b ?? a) : ln[1];
  if (!to) sp.life!.lastSay = line;
  K.wait = sayTime(line) + 0.35;
  // (whoever is spoken to looks round, and so does whoever speaks)
  if (to) for (const [x, y] of [[sp, to], [to, sp]]) { const L = x.life!; L.head = gazeAt(x.facing, y.x - x.x, y.y - x.y); L.glance = Math.max(L.glance, K.wait); }
  emit(w, { t: "folkSay", folk: sp.id, ...(to && { to: to.id }), line });
}

/** Two parties that meet pass the time of day, once; and the post calls out to whatever is in front of it. */
function hail(w: World, T: TravelState, pl: Actor) {
  const face = (P: PartyState) => P.ids.map((id) => actorNamed(w, id)).find((a): a is Actor => awake(a) && Math.abs(a.x - pl.x) < 330 && Math.abs(a.y - pl.y) < 200);
  for (const P of T.out) {
    const a = P.talk ? undefined : face(P), j = a && journeyOf(w.seed, P.key);
    if (!a || !j || !a.moving) continue;
    if (j.party.through) {
      const f = Math.hypot(a.vx, a.vy) || 1, d = from({ x: a.x, y: a.y, dx: a.vx / f, dy: a.vy / f }, pl);
      if (!P.met.includes("golem") && d.ahead > 0 && d.ahead < 190 && Math.abs(d.right) < 30) { P.met.push("golem"); const line = MUTTERS.road_post[Math.floor(roll(w, P, "post") * MUTTERS.road_post.length)]; emit(w, { t: "folkSay", folk: a.id, line, urgent: true }); }
      continue;
    }
    for (const Q of T.out) {
      if (Q === P || Q.talk || P.met.includes(Q.key) || Q.met.includes(P.key)) continue;
      const b = face(Q);
      if (!b || !b.moving || Math.hypot(a.x - b.x, a.y - b.y) > 105 || a.vx * b.vx + a.vy * b.vy > 0) continue;
      P.met.push(Q.key); Q.met.push(P.key);
      const ex = pickExchange(w, a, b, "hail", 3);
      if (ex) P.talk = { a: a.id, b: b.id, lines: ex.lines.map(([who, text]) => [who === "a" ? 0 : 1, text]), ex: ex.id, n: 0, wait: 0 };
      break;
    }
  }
}

// ---------------------------------------------------------------- what is done to them
/**
 * The golem has struck somebody's horse or wagon (sim/strike.ts). A beast is not hurt: it shies, and whoever has it has
 * their hands full; a wagon gets a knock. Whoever owns it has something to say about either.
 */
export function strikeProperty(w: World, a: Actor) {
  const P = partyOf(w, a);
  if (a.beast) { a.beast.fright = 1.8 + hash01(a.id, Math.floor(w.time)) * 1.2; a.beast.state = "shy"; a.moving = false; a.vx = 0; a.vy = 0; }
  if (!P || P.talk) return;
  const who = P.ids.map((id) => actorNamed(w, id)).filter(awake).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0];
  const lines = MUTTERS[a.beast ? "road_shy" : "road_knock"];
  if (who) emit(w, { t: "folkSay", folk: who.id, line: lines[Math.floor(roll(w, P, "knock") * lines.length)], urgent: true });
}

// ---------------------------------------------------------------- in words
const titled = (s: string) => s.toLowerCase().replace(/(^|[\s-])[a-z]/g, (c) => c.toUpperCase());
const POSED: Partial<Record<FolkPose, string>> = { eat: "at supper", sup: "at supper", play: "playing something", lie: "asleep", hammer: "pitching a tent", warm: "warming their hands", feed: "feeding the beasts", browse: "looking over the stalls", drink: "having a drink", read: "reading the board" };
/** What is on a wagon or a pack beast, in words. */
export function carrying(w: World, a: Actor): string | undefined {
  if (!(a.rig ? a.rig.full : a.beast?.tack === "pack" && a.beast.load)) return undefined;
  const P = partyOf(w, a), j = P && journeyOf(w.seed, P.key), load = j && boundFor(j, P.t).load;
  return load ? CARGO[load].name : undefined;
}

/** What a traveller is doing, or what somebody's horse or wagon is for (view/hudHi.ts). */
export function travelDoing(w: World, a: Actor): string {
  const P = partyOf(w, a), j = P && journeyOf(w.seed, P.key);
  if (!P || !j) return "";
  const s = j.segs[segAt(j, P.t)], { to, load, home } = boundFor(j, P.t), where = titled(placeName(to)), goods = load ? CARGO[load].name : "";
  if (a.rig?.what === "tent") return a.rig.inside ? "somebody is asleep in it" : "pitched for the night";
  if (a.rig) return a.rig.full && goods ? `loaded with ${goods}` : "empty";
  if (a.beast) return a.beast.state === "shy" ? "frightened" : s.kind !== "road" ? (a.beast.state === "graze" ? "grazing" : a.beast.state === "rest" ? "resting" : "waiting") : a.beast.tack === "harness" ? "pulling" : a.beast.tack === "pack" && goods ? `carrying ${goods}` : `on the way to ${where}`;
  if (a.hauler) return s.kind === "road" ? `walking to ${where}` : "waiting to be told to walk on";
  if (s.kind === "halt" && a.life) return POSED[a.life.pose] ?? (s.night ? "camped for the night" : "resting on the way");
  if (s.kind === "stay" && a.life) return POSED[a.life.pose] ?? (s.last ? "back from the road" : `stopping in ${titled(placeName(s.place))}`);
  const way = home ? `on the way home to ${where}` : `on the road to ${where}`;
  return j.trip.purpose ? `${way}: ${j.trip.purpose}` : goods ? `${way} with ${goods}` : way;
}
/** Where the nearest party is that is out on the road, or in camp (sim/debug.ts). */
export function nearestParty(w: World, from_: { x: number; y: number }, camp: boolean): { x: number; y: number; key: string } | null {
  const clock = clockAt(w.day);
  let best: { x: number; y: number; key: string } | null = null, d = Infinity;
  for (const j of journeysAt(w.seed, clock)) {
    const at = whereAt(w.seed, j, clock), s = j.segs[at.i], is = camp ? s.kind === "halt" : s.kind === "road", r = Math.hypot(at.x - from_.x, at.y - from_.y);
    if (is && r < d) { d = r; best = { x: at.x, y: at.y, key: j.key }; }
  }
  return best;
}
