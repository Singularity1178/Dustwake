// Health, damage and death (sim). Numbers and damage types are content/combat.ts. Nothing regenerates by itself; the golem's core spends energy to mend it, a little each second, while it is hurt (sim/energy.ts). No DOM.
//
// `Actor.hp` is the health left; absent means full. How much full is comes from the actor's body, and from the world
// seed by hash where the body gives a range, so nothing needs saving until someone is hurt. NPC health is never
// shown to the player.
import {
  BODIES, BODY_BY_ARCHETYPE, BODY_BY_DEFINITION, EFFECTIVENESS, GOLEM_MAX_HP,
  type AttackDef, type BodyDef, type DamageType,
} from "../content/combat";
import { hash01 } from "../content/daycycle";
import { emit, getArea, player, type Actor, type World } from "../world/world";
import { presenceChanged } from "../world/presence";
import { leaveBody } from "./corpses";
import { spawnLoose, tossFrom } from "./inventory";

export const bodyOf = (a: Actor): BodyDef =>
  BODIES[BODY_BY_ARCHETYPE[a.person?.archetype ?? ""] ?? BODY_BY_DEFINITION[a.definition] ?? "citizen"];

export function maxHp(w: World, a: Actor): number {
  const [lo, hi] = bodyOf(a).hp;
  return lo + Math.floor(hash01(`${w.seed}:${a.id}:hp`, 0) * (hi - lo + 1));
}
export const hpOf = (w: World, a: Actor) => a.hp ?? maxHp(w, a);

/** What `amount` of `type` damage comes to against `a`. */
export const damageTo = (a: Actor, amount: number, type: DamageType) =>
  amount * EFFECTIVENESS[bodyOf(a).affinity?.[type] ?? "normal"];

/** World flag: this actor is dead, and whatever makes its kind must not make it again. */
export const slainFlag = (id: string) => `${id}.slain`;

/**
 * Hurt an NPC (anyone but the player: damageGolem). At no health they die: they are taken out of the world, and their
 * body is left where they stood with everything on it (sim/corpses.ts). A being that leaves none drops what it carried.
 */
export function damageNpc(w: World, a: Actor, attack: AttackDef): { taken: number; dead: boolean } {
  const taken = damageTo(a, attack.damage, attack.type);
  if (taken <= 0) return { taken: 0, dead: false };
  a.hp = Math.max(0, hpOf(w, a) - taken);
  const dead = a.hp <= 0;
  if (dead) kill(w, a);
  return { taken, dead };
}

function kill(w: World, a: Actor) {
  if (bodyOf(a).noBody) {
    const area = getArea(w, a.area), x = Math.round(a.x), y = Math.round(a.y);
    for (const s of a.inventory) if (s) spawnLoose(area, s.item, s.n, x, y, tossFrom(w, a));
    for (const item of Object.values(a.gear)) if (item) spawnLoose(area, item, 1, x, y, tossFrom(w, a));
    if (a.powerCore) spawnLoose(area, a.powerCore, 1, x, y, tossFrom(w, a));
  } else leaveBody(w, a);
  w.flags.add(slainFlag(a.id));
  // (a new array, not a splice: a loop over the old one is not made to skip anybody)
  w.actors = w.actors.filter((o) => o !== a);
  presenceChanged();
}

/** The golem's health left. Absent on the actor (every world and save before it was hurt) means full. */
export const golemHp = (a: Actor) => a.hp ?? GOLEM_MAX_HP;
export const golemDead = (a: Actor) => golemHp(a) <= 0;

/**
 * Take `amount` off the golem; `from` is where the blow came from. With a `type`, what its body makes of that kind of
 * damage applies. Nothing mends it here: its core mends it a second at a time (sim/energy.ts: tickEnergy). At 0 it
 * stops whatever it was doing.
 */
export function damageGolem(w: World, amount: number, from: { x: number; y: number }, type?: DamageType) {
  const pl = player(w);
  if (golemDead(pl)) return;
  const taken = type ? damageTo(pl, amount, type) : amount;
  if (taken <= 0) return;
  pl.hp = Math.max(0, golemHp(pl) - taken);
  emit(w, { t: "golemHurt", actor: pl.id, amount: taken, x: from.x, y: from.y });
  if (pl.hp > 0) return;
  pl.task = null; delete pl.punch; pl.queue = []; pl.job = null; pl.mode = "normal";
  pl.vx = 0; pl.vy = 0; pl.moving = false;
  emit(w, { t: "golemDied", actor: pl.id });
}
