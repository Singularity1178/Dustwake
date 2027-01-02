// Who a slam reaches among the NPCs, and what it does to them (sim). Slimes, skeletons and animals have their own reach (sim/slimes.ts, sim/skeletons.ts, sim/wildlife.ts). No DOM.
import { golemBlow } from "../content/combat";
import { joltHauler } from "./haulers";
import { rebuke } from "./rebuke";
import type { Area } from "../world/area";
import { emit, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import { damageNpc } from "./combat";
import { folkPresent } from "./folk";
import { struckGoblin } from "./goblins";
import { keeperPresent } from "./shops";
import { clearReach } from "./senses";
import { strikeProperty } from "./travel";
import { isTribal } from "./tribes";

/**
 * Hurt everyone within `within` px of where `by`'s fists landed: the same reach at which they feel it
 * (sim/reactions.ts), and a wall between keeps the fists off them. Returns how many died, and where one of the labour
 * golems was struck, if one was: it is no person, but it is somebody's. Goblins are hurt with the rest and counted
 * apart (`raiders`): to the empire they are nobody (sim/tribes.ts). A traveller's horse or wagon is somebody's too
 * (`livestock`, `property`, wherever it is: `owned`), and comes to no harm.
 */
export function strikeNpcs(w: World, by: Actor, area: Area, at: { x: number; y: number }, within: number): { hit: number; killed: number; raiders: number; property?: { x: number; y: number }; livestock?: { x: number; y: number }; owned?: boolean } {
  const reached = actorsIn(w, area.id).filter((a) =>
    a !== by && a.id !== w.playerId && !a.slime && !a.skeleton && !a.animal && a.area === area.id && folkPresent(a) && keeperPresent(a)
    && Math.hypot(a.x - at.x, a.y - at.y) <= within && clearReach(area, by.x, by.y, a.x, a.y));
  let killed = 0, raiders = 0, property: { x: number; y: number } | undefined, livestock: { x: number; y: number } | undefined, owned = false;
  for (const a of reached) {
    if (a.beast || a.rig) {
      if (a.beast) livestock = { x: a.x, y: a.y }; else property = { x: a.x, y: a.y };
      owned = true;
      strikeProperty(w, a);
      emit(w, { t: "npcHit", actor: by.id, npc: a.id, x: a.x, y: a.y, immune: true, dead: false });
      continue;
    }
    const { taken, dead } = damageNpc(w, a, golemBlow(by));
    if (a.hauler) { property = { x: a.x, y: a.y }; if (!dead) joltHauler(a, by); }
    else if (isTribal(a)) { raiders++; if (!dead) struckGoblin(w, a, by); }
    else if (dead) killed++;
    if (a.npc && !dead) rebuke(w, a, by);
    emit(w, { t: "npcHit", actor: by.id, npc: a.id, x: a.x, y: a.y, immune: taken === 0, dead });
  }
  return { hit: reached.length - raiders, killed, raiders, property, ...(livestock && { livestock }), ...(owned && { owned }) };
}
