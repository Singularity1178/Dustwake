// What people remember of the golem (sim). No DOM, no Math.random.
//
//   sightings  where each of them last had it in view, which way it was going, and any door they saw it go through. It
//              is all they have to tell when the watch ask (sim/asking.ts): nobody ever answers with something they
//              did not see.
//   grudges    how badly it has frightened them, and for how long. It is why someone who watched it break a man's arm
//              does not wish it good morning a minute later: they keep their distance, or run (stimulus "dread"), and
//              tell their neighbours (sim/folk.ts: gossip).
//
// None of it is saved: a load starts afresh, as it does for a chase or a warning. Sightings are kept beside the World,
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

const WAYS = { up: "NORTH", down: "SOUTH", left: "WEST", right: "EAST" } as const;
/** A heading as people give it: the nearest point of the compass. */
export const wayName = (dx: number, dy: number): string =>
  WAYS[Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up"];
