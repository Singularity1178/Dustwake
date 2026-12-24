// What people remember of the golem (sim). No DOM, no Math.random.
//
//   sightings  where each of them last had it in view, which way it was going, and any door they saw it go through. It
//              is all they have to tell when the watch ask (sim/asking.ts): nobody ever answers with something they
//              did not see.
//   grudges    how badly it has frightened them, and for how long. It is why someone who watched it break a man's arm
//              does not wish it good morning a minute later: they keep their distance, or run (stimulus "dread"), and
//              tell their neighbours (sim/folk.ts: gossip).
//
//   warrants   what one of the watch wants the golem for: they were after it themselves, or somebody told them
//              (sim/renown.ts, sim/word.ts). Nobody has one who has not been told: a town does not know a thing, people do.
//
// Grudges and warrants are saved with whoever holds them; sightings are not. Those are kept beside the World,
// not on the actors, so a calm town is exactly the same world with or without anyone looking.
import { REACT, type Stimulus } from "../content/reactions";
import { player, type Actor, type World } from "../world/world";

export interface Sighting {
  area: string; x: number; y: number;
  /** The way it was going (0, 0: standing about), and how fast (px/s). */
  dx: number; dy: number; v: number;
  /** World time. */
  t: number;
  /** The door (a portal of `area`) they saw it go through. */
  door?: string;
}

const books = new WeakMap<World, Map<string, Sighting>>();
function bookOf(w: World): Map<string, Sighting> {
  let b = books.get(w);
  if (!b) books.set(w, (b = new Map()));
  return b;
}

/** `a` has the golem in view this moment. */
export function noteSighting(w: World, a: Actor) {
  const pl = player(w), v = Math.hypot(pl.vx, pl.vy), book = bookOf(w), was = book.get(a.id);
  const going = v > 6;
  // (one that has only just stopped is remembered by the way it came: that is the way it will be thought to go on)
  const same = !going && was && was.area === pl.area && w.time - was.t < 1.5 ? was : null;
  book.set(a.id, {
    area: pl.area, x: pl.x, y: pl.y, dx: going ? pl.vx / v : same?.dx ?? 0, dy: going ? pl.vy / v : same?.dy ?? 0,
    v: going ? v : 0, t: w.time,
  });
}

/** `a` watched it leave `area` by the door `door`, at (x, y). */
export function noteDoor(w: World, a: Actor, area: string, door: string, at: { x: number; y: number }) {
  bookOf(w).set(a.id, { area, x: at.x, y: at.y, dx: 0, dy: 0, v: 0, t: w.time, door });
}

export const lastSaw = (w: World, a: Actor): Sighting | undefined => books.get(w)?.get(a.id);

/** How bad a thing was, to the watch: 1 a trespass or a warning ignored; 2 somebody hurt; 3 somebody dead. */
export const gravityOf = (s: Stimulus | undefined, grave = false): number => (grave ? 3 : s === "struck" || s === "assault" ? 2 : 1);

/** How much `a` holds against the golem just now: 0 nothing, 1 uneasy, 2 afraid, 3 terrified. */
export function grudge(w: World, a: Actor): number {
  const g = a.recall?.grudge;
  return g && w.time < g.until ? g.level : 0;
}

/** Something to remember it by (content/reactions.ts: REACT.grudge). A worse one stays; the same again lasts longer. */
export function bear(w: World, a: Actor, why: keyof typeof REACT.grudge) {
  const [level, secs] = REACT.grudge[why], now = grudge(w, a), until = w.time + secs;
  if (now > level) return;
  a.recall = { ...a.recall, grudge: { level, until: now === level ? Math.max(a.recall!.grudge!.until, until) : until } };
}

// ---------------------------------------------------------------- what the watch want it for
export interface Warrant {
  level: number;
  /** World.time until which they are after it on sight, and then only wary of it. */
  until: number; wary: number;
  /** The settlement it was done in: served or paid for there, it is done with everywhere. */
  zone: string;
  /** World.day until which nobody who knows of it offers terms: it resisted arrest. */
  resist?: number;
}
export const newWarrant = (w: World, zone: string, level: number, resist?: number): Warrant => {
  const until = w.time + REACT.wanted[level];
  return { level, until, wary: until + REACT.wary, zone, ...(resist ? { resist } : {}) };
};
/** Does `a` know that it resisted arrest, not long ago? */
export const knowsResisted = (w: World, a: Actor) => (a.recall?.resistUntil ?? -1) > w.day;
/** What `a` wants it for just now. */
export function warrantOf(w: World, a: Actor): Warrant | null {
  const M = a.recall;
  if (M?.wantedUntil === undefined || w.time >= M.wantedUntil) return null;
  return { level: M.wantedLevel ?? 1, until: M.wantedUntil, wary: M.waryUntil ?? M.wantedUntil, zone: M.wantedZone ?? "", ...(knowsResisted(w, a) ? { resist: M.resistUntil } : {}) };
}
/** Would `W` be news to `b`? */
export function isNews(w: World, W: Warrant, b: Actor): boolean {
  const V = warrantOf(w, b);
  return w.time < W.until && (!V || W.level > V.level || ((W.resist ?? -1) > w.day && !V.resist));
}
/** `b` comes to know of it. What they had already is kept, where it is worse. */
export function learnWarrant(w: World, b: Actor, W: Warrant) {
  if (w.time >= W.until) return;
  const V = warrantOf(w, b);
  b.recall = {
    ...b.recall, wantedLevel: Math.max(W.level, V?.level ?? 0), wantedUntil: Math.max(W.until, V?.until ?? 0), waryUntil: Math.max(W.wary, b.recall?.waryUntil ?? 0),
    wantedZone: V && V.level > W.level ? V.zone : W.zone, resistUntil: Math.max(W.resist ?? -1, b.recall?.resistUntil ?? -1),
  };
}

const WAYS = { up: "NORTH", down: "SOUTH", left: "WEST", right: "EAST" } as const;
/** A heading as people give it: the nearest point of the compass. */
export const wayName = (dx: number, dy: number): string =>
  WAYS[Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up"];
