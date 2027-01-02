// How somebody stands towards the golem, as golem vision marks it (sim). No DOM. It is asked each time, of things that
// change: a worker golem is nobody's until it is woken, a guard is hostile while it is after the golem, and a tribe that
// has made its peace is not (sim/tribes.ts).
import { ALLIES } from "../content/npcs";
import type { Regard } from "../content/vision";
import type { Actor, World } from "../world/world";
import { canManage } from "./power";
import { isHostile } from "./tribes";

/** An animal, somebody's horse or cow among them, a slime, a skeleton: what it is for good, and nobody (docs/sim/npcs-and-creatures.md). */
export const isCreature = (a: Actor): boolean => !!(a.slime || a.skeleton || a.animal || a.beast);

/** The golem's own people: its workers once they are awake, and the guardian, awake or not. */
export function isAlly(w: World, a: Actor): boolean {
  const side = ALLIES[a.definition];
  return side === "always" || (side === "woken" && canManage(w, a));
}

export function regardOf(w: World, a: Actor): Regard {
  // (what attacks on sight does so for good; the rest of the creatures mean the golem nothing)
  if (isCreature(a)) return a.skeleton ? "hostile" : "neutral";
  if (isHostile(w, a) || a.life?.fight) return "hostile";
  return isAlly(w, a) ? "friendly" : "neutral";
}
