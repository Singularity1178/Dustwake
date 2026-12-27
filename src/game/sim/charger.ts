// Mana chargers (content/mana.ts: CHARGERS): a store of energy that a golem can fill its core from, and put energy by in.
//
// What is in one is a number and the world time it was true at (`PropInst.charge`), and what it has drawn from the line
// since is worked out when somebody asks. So nothing ticks, it fills just the same while the golem is elsewhere, and
// one that has never been used needs nothing saved: no `charge` means full, as a new game finds it. No DOM.
import { CHARGERS } from "../content/mana";
import { ENERGY } from "../content/energy";
import { propReach } from "../content/props";
import type { PropInst } from "../world/area";
import type { Actor, World } from "../world/world";
import { capable } from "../content/actors";
import { hasEnergy, manaOf, stockEnergy } from "./energy";
import { golemDead } from "./combat";

export interface ChargerState { mana: number; holds: number; /** Energy a second it is gaining now (0 once full). */ rate: number }

/** What is in a charger right now. Null: it is no charger. */
export function chargerState(w: World, p: PropInst | undefined): ChargerState | null {
  const def = p && CHARGERS[p.kind];
  if (!def) return null;
  const c = p.charge, mana = c ? Math.min(def.holds, c.mana + def.rate * Math.max(0, w.time - c.at)) : def.holds;
  return { mana, holds: def.holds, rate: mana < def.holds ? def.rate : 0 };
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
  const area = w.areas.get(a.area), p = area?.prop(propId), s = chargerState(w, p);
  if (!area || !p || !s || golemDead(a) || Math.hypot(a.x - p.x, a.y - p.y) > propReach(p.kind) + 16) return "gone";
  if (!hasEnergy(a) || !capable(a, "craft")) return "noCore";
  const core = manaOf(a), take = way === "take";
  if (take ? s.mana <= HAIR : core <= HAIR) return take ? "chargerEmpty" : "coreEmpty";
  const room = take ? ENERGY.max - core : s.holds - s.mana;
  if (room <= HAIR) return take ? "coreFull" : "chargerFull";
  const moved = Math.min(n, room, take ? s.mana : core);
  if (!(moved > 0)) return "ok";
  stockEnergy(a, take ? moved : -moved);
  const left = s.mana + (take ? -moved : moved);
  area.setCharge(p.id, left >= s.holds - HAIR ? null : { mana: left, at: w.time });
  return "ok";
}
