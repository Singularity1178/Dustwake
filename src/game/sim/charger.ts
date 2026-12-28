// Mana chargers (content/mana.ts: a user that holds something, a tank): a golem can fill its core from one, and put
// energy by in it.
//
// A charger is on the mana works like anything else (sim/mana.ts): it fills off its line, as fast as it draws when there
// is enough to go round and slower when there is not, and not at all with its line cut. How much it can hold and draw
// goes by how much of it is left, so damage spills what no longer fits, and a repair makes room and no more. No DOM.
import { isBroken } from "../content/durability";
import { ENERGY } from "../content/energy";
import { propDef, propReach } from "../content/props";
import type { Area, PropInst } from "../world/area";
import type { Actor, World } from "../world/world";
import { capable } from "../content/actors";
import { hasEnergy, manaOf, stockEnergy } from "./energy";
import { golemDead } from "./combat";
import { manaReading } from "./mana";

export interface ChargerState { mana: number; holds: number; /** Energy a second it is gaining now (0 once full, or with none coming). */ rate: number }

/** What is in a charger right now. Null: it is no charger. */
export function chargerState(area: Area, p: PropInst | undefined): ChargerState | null {
  if (!p || propDef(p.kind).use !== "charger") return null;
  const r = manaReading(area, p.id);
  return r && { mana: r.held, holds: r.holds, rate: r.gain };
}

export type ChargeWay = "take" | "give";
export type ChargeResult = "ok" | "gone" | "noCore" | "coreFull" | "coreEmpty" | "chargerFull" | "chargerEmpty";
export const CHARGE_TEXT: Record<Exclude<ChargeResult, "ok">, string> = {
  gone: "THE CHARGER IS TOO FAR AWAY", noCore: "NO CORE TO CHARGE", coreFull: "YOUR CORE IS FULL", coreEmpty: "YOUR CORE HAS NO ENERGY TO GIVE",
  chargerFull: "THE CHARGER IS FULL", chargerEmpty: "THE CHARGER IS EMPTY",
};

/** Less than this is as good as none: a core or a charger that shows as full is not topped up by a hair. */
const HAIR = 1e-6;

/**
 * Move up to `n` energy between the golem's core and the charger `propId`: as much as the one has and the other takes.
 * Nothing is lost on the way. Refused, with the reason and no change, if none can move.
 */
export function useCharger(w: World, a: Actor, propId: string, way: ChargeWay, n = Infinity): ChargeResult {
  const area = w.areas.get(a.area), p = area?.prop(propId), s = area ? chargerState(area, p) : null;
  if (!area || !p || !s || isBroken(p) || golemDead(a) || Math.hypot(a.x - p.x, a.y - p.y) > propReach(p.kind) + 16) return "gone";
  if (!hasEnergy(a) || !capable(a, "craft")) return "noCore";
  const core = manaOf(a), take = way === "take";
  if (take ? s.mana <= HAIR : core <= HAIR) return take ? "chargerEmpty" : "coreEmpty";
  const room = take ? ENERGY.max - core : s.holds - s.mana;
  if (room <= HAIR) return take ? "coreFull" : "chargerFull";
  const moved = Math.min(n, room, take ? s.mana : core);
  if (!(moved > 0)) return "ok";
  stockEnergy(a, take ? moved : -moved);
  area.setMana(p.id, s.mana + (take ? -moved : moved));
  return "ok";
}
