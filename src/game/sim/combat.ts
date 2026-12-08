// The golem's health (sim). It never regenerates. No DOM.
import { GOLEM_MAX_HP } from "../content/combat";
import { emit, player, type Actor, type World } from "../world/world";

/** Health left. Absent on the actor (every world and save before it was hurt) means full. */
export const golemHp = (a: Actor) => a.hp ?? GOLEM_MAX_HP;
export const golemDead = (a: Actor) => golemHp(a) <= 0;

/** Take `amount` off the golem; `from` is where the blow came from. At 0 it stops whatever it was doing. */
export function damageGolem(w: World, amount: number, from: { x: number; y: number }) {
  const pl = player(w);
  if (golemDead(pl)) return;
  pl.hp = Math.max(0, golemHp(pl) - amount);
  emit(w, { t: "golemHurt", actor: pl.id, amount, x: from.x, y: from.y });
  if (pl.hp > 0) return;
  pl.task = null; pl.queue = []; pl.job = null; pl.mode = "normal";
  pl.vx = 0; pl.vy = 0; pl.moving = false;
  emit(w, { t: "golemDied", actor: pl.id });
}
