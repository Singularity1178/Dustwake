// Which kinds of actor react to the golem (sim/reactions.ts), and how each one's body does it. A module of its own,
// importing nothing at run time, so a kind can register as its module loads whatever the import order.
import type { Facing } from "../golem";
import type { Actor, World } from "../world/world";

/** What someone is told of where the golem is: the spot, the way it was going if anyone saw, and their place in a party. */
export interface Lead { x: number; y: number; dx?: number; dy?: number; slot?: number; party?: number }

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
  run(w: World, a: Actor, to: { x: number; y: number }, dt: number): "arrived" | "moving" | "stuck";
  /** Over, with nothing more to do: back to their day. `moved`: they left where they were. */
  end(w: World, a: Actor, moved: boolean): void;
  /**
   * Turn on the golem (profiles with "attack"). With a `lead` they were only told of it, and must go there and find it;
   * without one they have just seen (or felt) it for themselves.
   */
  attack?(w: World, a: Actor, lead?: Lead): void;
  /** Already after the golem: where they think it is. */
  lead?(a: Actor): Lead | null;
  /** Holding a post they will not leave for a distant noise. */
  posted?(a: Actor): boolean;
  /** Giving chase right now: they have it in view, or lost it a moment ago. */
  hunting?(a: Actor): boolean;
  /** Never leaves their place (a keeper behind a counter): they look and speak, and that is all. */
  rooted?: boolean;
  /** Being simulated: not someone left waiting where they were last seen. Absent: always. */
  live?(w: World, a: Actor): boolean;
  /** Is `guard` one that `from` would go to? */
  answers?(w: World, guard: Actor, from: Actor): boolean;
}

export const REACTORS = new Map<string, Reactor>();
/** Let actors of `kind` react to the golem. */
export const registerReactor = (kind: string, r: Reactor) => { REACTORS.set(kind, r); };
