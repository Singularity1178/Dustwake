// Which kinds of actor react to the golem (sim/reactions.ts), and how each one's body does it. A module of its own,
// importing nothing at run time, so a kind can register as its module loads whatever the import order.
import type { Facing } from "../golem";
import type { Actor, World } from "../world/world";

type Point = { x: number; y: number };

/** What someone is told of where the golem is: the spot, the way it was going if anyone saw, and their place in a party. */
export interface Lead {
  x: number; y: number; dx?: number; dy?: number;
  /** How fast it was going (px/s). */
  v?: number;
  /** A door it went through (a portal of the area whoever is told is in): what they are after is behind it. */
  door?: string;
  slot?: number; party?: number;
  /** How bad a thing it did (sim/memory.ts: gravityOf). */
  level?: number;
}

/** Said with the body: pointing the way, a shake of the head, a nod, down on the floor. */
export type Gesture = "point" | "shake" | "nod" | "crouch";

export interface Reactor {
  /** The REACTION_PROFILES row they react by. */
  profile(a: Actor): string;
  /** Out in the world, where they can be hit and be part of a crowd (asleep or busy included). */
  present(w: World, a: Actor): boolean;
  /** Can they take anything in right now? Not asleep, indoors, busy or already hostile. */
  alert(w: World, a: Actor): boolean;
  /** Where their eyes point. */
  gaze(a: Actor): Facing;
  /** Stop what they are doing. */
  begin(w: World, a: Actor): void;
  /** Turn to look at a point. */
  face(a: Actor, x: number, y: number): void;
  /** One step of running to a point. */
  run(w: World, a: Actor, to: Point, dt: number): "arrived" | "moving" | "stuck";
  /** Over, with nothing more to do: back to their day. `moved`: they left where they were. */
  end(w: World, a: Actor, moved: boolean): void;
  /** On their feet, if they were sitting down or in bed. */
  rise?(w: World, a: Actor): void;
  /** Woken by something at `at`: up and beside the bed, looking that way. */
  rouseFrom?(w: World, a: Actor, at?: Point): void;
  /** Strike a pose that says something without words. Absent: they only turn. */
  gesture?(a: Actor, pose: Gesture): void;
  /**
   * Turn on the golem (profiles with "attack"). With a `lead` they were only told of it, and must go there and find it;
   * without one they have just seen (or felt) it for themselves.
   */
  attack?(w: World, a: Actor, lead?: Lead, level?: number): void;
  /** Already after the golem, and it has now done something as bad as `level`. */
  escalate?(a: Actor, level: number): void;
  /** Is a point on ground they keep, for a thing as bad as `level`? They do not go after it past that. */
  covers?(w: World, a: Actor, at: Point, level: number): boolean;
  /** Already after the golem: where they think it is. */
  lead?(a: Actor): Lead | null;
  /** Already after the golem, with no idea where it has got to: anyone who knows better can tell them (`inform`). */
  blind?(a: Actor): boolean;
  inform?(w: World, a: Actor, lead: Lead): void;
  /** Who they are putting a question to, if anyone (sim/asking.ts). */
  asking?(a: Actor): string | null;
  /** Holding a post they will not leave for a distant noise. */
  posted?(a: Actor): boolean;
  /** Giving chase right now: they have it in view, or lost it a moment ago. */
  hunting?(a: Actor): boolean;
  /** Never leaves their place (a keeper behind a counter): they look and speak, and that is all. */
  rooted?: boolean;
  /** Being simulated: not someone left waiting where they were last seen. Absent: always. */
  live?(w: World, a: Actor): boolean;
  /** Bring someone nobody has been near for a while up to date: set them down where the hour says. */
  rouse?(w: World, a: Actor): void;
  /** Up and about behind a door in the street: where that is. Null: out, asleep, or not the sort to have one. */
  behindDoor?(a: Actor): Point | null;
  /** Somebody is knocking: they open it and stand on the step (and go back in when they are done). False: they do not. */
  openDoor?(w: World, a: Actor): boolean;
  /** Is `guard` one that `from` would go to? */
  answers?(w: World, guard: Actor, from: Actor): boolean;
  /** Somewhere to hide from what is at `from` (a doorstep), and going to ground there for `seconds`. */
  refuge?(w: World, a: Actor, from: Point): Point | null;
  shelter?(w: World, a: Actor, at: Point, seconds: number): void;
}

export const REACTORS = new Map<string, Reactor>();
/** Let actors of `kind` react to the golem. */
export const registerReactor = (kind: string, r: Reactor) => { REACTORS.set(kind, r); };

/**
 * Creatures with no profile that still have ears (deer, wolves, slimes, skeletons): told where a noise of the golem's
 * came from and how far it carries, each kind makes of it what it will in its own module.
 */
export type Listener = (w: World, area: string, at: Point, loud: number) => void;
export const LISTENERS: Listener[] = [];
export const registerListener = (f: Listener) => { LISTENERS.push(f); };
