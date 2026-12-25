// Peoples who live in the kingdom's country and are no part of it (sim). No DOM. Whose somebody is, how they stand
// towards the golem, and how many are left of a camp. sim/goblins.ts is what the goblins do about it.
//
// The one question everything asks is `stanceOf`. It starts as the tribe's own (content/goblins.ts: TRIBES) and can be
// changed for the whole tribe by a flag: nothing sets that yet, but it is where a peace would go, and with it they are
// neighbours like any other, living by the routines they always had.
//
// None of them are the empire's people: its law, its gossip and its opinion of the golem (sim/reactions.ts, sim/renown.ts,
// sim/justice.ts) leave them out, which is `isTribal`.
import { GOBLIN_CENSUS, TRIBES, type Stance, type TribeDef } from "../content/goblins";
import { slainFlag } from "./combat";
import type { Actor, World } from "../world/world";
import { actorsIn } from "../world/presence";
import { OVERWORLD_ID } from "../content/places";

export const tribeOf = (a: Actor): TribeDef | undefined => TRIBES[a.person?.tribe ?? ""];
export const isTribal = (a: Actor): boolean => !!a.person?.tribe;

/** World flag: the golem and this tribe have made their peace. */
export const peaceFlag = (tribe: string) => `tribe.${tribe}.peace`;
/** How somebody of a tribe stands towards the golem now. Null: they are of none. */
export function stanceOf(w: World, a: Actor): Stance | null {
  const t = tribeOf(a);
  return !t ? null : w.flags.has(peaceFlag(t.id)) ? "peaceful" : t.stance;
}
export const isHostile = (w: World, a: Actor): boolean => stanceOf(w, a) === "hostile";

/** World flag: this one ran for it and will not be back. (One that died has sim/combat.ts: slainFlag.) */
export const fledFlag = (id: string) => `${id}.fled`;

/** Whoever is left of a camp. */
export const campFolk = (w: World, site: string): Actor[] => actorsIn(w, OVERWORLD_ID).filter((a) => a.person?.zone === site && isTribal(a));
/** How many of a camp are dead or gone for good, out of how many there were. */
export function campGone(w: World, site: string): { gone: number; of: number } {
  const crew = CREWS[site] ?? [];
  return { gone: crew.filter((id) => lost(w, id)).length, of: crew.length };
}
/** Is this one dead, or gone for good? */
const lost = (w: World, id: string): boolean => w.flags.has(slainFlag(id)) || w.flags.has(fledFlag(id));
/** Who is in each camp to begin with. */
const CREWS: Record<string, string[]> = {};
for (const r of GOBLIN_CENSUS) (CREWS[r.zone!] ??= []).push(r.id);
export const campCleared = (w: World, site: string): boolean => { const { gone, of } = campGone(w, site); return of > 0 && gone >= of; };
