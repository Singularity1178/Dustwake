// Mana chargers (content/mana.ts: CHARGERS): a store of energy that a golem can fill its core from, and put energy by in.
//
// What is in one is a number and the world time it was true at (`PropInst.charge`), and what it has drawn from the line
// since is worked out when somebody asks. So nothing ticks, it fills just the same while the golem is elsewhere, and
// one that has never been used needs nothing saved: no `charge` means full, as a new game finds it. How much it can hold and
// draw goes by how much of it is left (content/mana.ts: worth), so damage spills what no longer fits, and a repair makes
// room and no more (`settleCharge`). No DOM.
import { CHARGERS, worth } from "../content/mana";
import { isBroken } from "../content/durability";
import { ENERGY } from "../content/energy";
import { propReach } from "../content/props";
import type { Area, PropInst } from "../world/area";
import type { Actor, World } from "../world/world";
import { capable } from "../content/actors";
import { hasEnergy, manaOf, stockEnergy } from "./energy";
import { golemDead } from "./combat";

export interface ChargerState { mana: number; holds: number; /** Energy a second it is gaining now (0 once full). */ rate: number }

/** What is in a charger right now. Null: it is no charger. */
export function chargerState(w: World, p: PropInst | undefined): ChargerState | null {
  const def = p && CHARGERS[p.kind];
  if (!def) return null;
  const k = worth(p), holds = def.holds * k, rate = def.rate * k;
  const c = p.charge, mana = c ? Math.min(holds, c.mana + rate * Math.max(0, w.time - c.at)) : holds;
  return { mana, holds, rate: mana < holds ? rate : 0 };
}

/** Note down what is in a charger, as of now, once its damage has changed: `was` is what was in it before. */
export function settleCharge(w: World, area: Area, p: PropInst, was: ChargerState) {
  const s = chargerState(w, p)!;
  area.setCharge(p.id, was.mana >= s.holds - HAIR && s.holds > 0 ? null : { mana: Math.min(was.mana, s.holds), at: w.time });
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
  if (!area || !p || !s || isBroken(p) || golemDead(a) || Math.hypot(a.x - p.x, a.y - p.y) > propReach(p.kind) + 16) return "gone";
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
