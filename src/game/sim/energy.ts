// The golem's energy (sim). Numbers are content/energy.ts and the magical items' rows (ItemDef.mana). No DOM.
//
// `Actor.energy` is what a body with an energy store (ActorDef.energy: the maintainer) carries; absent means none, so
// nothing is saved until the golem has had some. It holds:
//   mana   the energy stored, 0..ENERGY.max
//   feed   magical items waiting in the pack's CORE slot (one kind, up to a stack)
//   burn   the unit being absorbed right now, and the seconds it has left
//
// Energy comes from two places. A trickle, always (ENERGY.passive). And the unit being absorbed: while one is, the
// gain rate is raised by its `rate`; when its `secs` are up the next unit comes out of the slot. Energy goes to two
// places: mending the golem, by itself, whenever it is hurt (ENERGY.healRate a second: tickEnergy) and carving runes
// (sim/crafting.ts).
// Nothing is gained, or absorbed, while the store is full: the item waits in the slot instead of being wasted.
import { ENERGY } from "../content/energy";
import { GOLEM_MAX_HP } from "../content/combat";
import { actorDef } from "../content/actors";
import { ITEMS, maxStack, type ItemId } from "../content/items";
import { emit, type Actor, type World } from "../world/world";
import { giveItem } from "./inventory";

export interface EnergyState {
  mana: number;
  feed: { item: ItemId; n: number } | null;
  burn: { item: ItemId; left: number } | null;
}

/** Does this body have an energy store? */
export const hasEnergy = (a: Actor) => !!actorDef(a).energy;

const blank = (): EnergyState => ({ mana: 0, feed: null, burn: null });
/** The state to change: made the first time it is needed. */
const state = (a: Actor): EnergyState => (a.energy ??= blank());

/** Energy stored right now (0 for a body with none). */
export const manaOf = (a: Actor) => a.energy?.mana ?? 0;
/** Whole points of it, as shown. */
export const manaShown = (a: Actor) => Math.floor(manaOf(a));
/** What is waiting in the CORE slot, and what is being absorbed (for the screen). */
export const feedOf = (a: Actor) => a.energy?.feed ?? null;
export const burnOf = (a: Actor) => a.energy?.burn ?? null;

/** Energy per second the golem is gaining right now: the trickle plus the unit being absorbed. */
export function energyRate(a: Actor): number {
  if (!hasEnergy(a)) return 0;
  const b = a.energy?.burn;
  return ENERGY.passive + (b ? ITEMS[b.item].mana?.rate ?? 0 : 0);
}

/** Hurt, and still standing: what the core mends. (`Actor.hp` absent is full health.) */
const mendable = (a: Actor) => a.hp !== undefined && a.hp > 0 && a.hp < GOLEM_MAX_HP - 1e-9;

/**
 * Energy per second the golem is losing right now: the core mending it (ENERGY.healRate while it is hurt and has
 * energy). With an empty store it can only mend with what trickles in, so that is all it loses.
 */
export function energyDrain(a: Actor): number {
  if (!hasEnergy(a) || !mendable(a)) return 0;
  return manaOf(a) > 1e-9 ? ENERGY.healRate : Math.min(ENERGY.healRate, energyRate(a));
}

/** Energy per second, gained less lost: what the Core menu shows beside "Energy" (negative while mending outpaces the gain). */
export const energyNet = (a: Actor) => energyRate(a) - energyDrain(a);

/** Mend the golem for `secs` seconds of the core's spending: ENERGY.healRate a second, only what the store holds, no more than the wound. */
function mend(a: Actor, e: EnergyState, secs: number) {
  if (!mendable(a)) return;
  const spend = Math.min(ENERGY.healRate * secs, e.mana, (GOLEM_MAX_HP - a.hp!) * ENERGY.healCost);
  if (!(spend > 0)) return;
  e.mana = Math.max(0, e.mana - spend);
  a.hp = a.hp! + spend / ENERGY.healCost;
  if (GOLEM_MAX_HP - a.hp < 1e-9) a.hp = GOLEM_MAX_HP; // no sliver of a point left over
}

/**
 * Advance the golem's energy by `dt` seconds of world time (stepWorld): what is gained, then what the core spends
 * mending it. A fallen golem gains nothing. While it is hurt the two alternate in steps of at most a quarter second,
 * so a long step spends what came in during it too (and the size of the step hardly matters).
 */
export function tickEnergy(a: Actor, dt: number) {
  if (!hasEnergy(a) || (a.hp ?? 1) <= 0 || !(dt > 0)) return;
  const e = state(a);
  let left = dt;
  while (mendable(a) && left > 1e-9) {
    const step = Math.min(left, 0.25);
    gain(e, step);
    mend(a, e, step);
    left -= step;
  }
  if (left > 1e-9) gain(e, left);
}

/** Take in `dt` seconds of the trickle and of whatever is being absorbed (the store caps it). */
function gain(e: EnergyState, dt: number) {
  let left = dt;
  // each pass spends time on one unit (or on the trickle alone), so a long step with a full slot still ends
  for (let guard = 0; guard < 512 && left > 1e-9 && e.mana < ENERGY.max; guard++) {
    if (!e.burn && e.feed) {
      const { item } = e.feed;
      if (--e.feed.n <= 0) e.feed = null;
      const m = ITEMS[item]?.mana;
      if (m) e.burn = { item, left: m.secs };
      continue;
    }
    const m = e.burn && ITEMS[e.burn.item]?.mana;
    if (e.burn && !m) { e.burn = null; continue; } // an item that no longer holds any magic: nothing to absorb
    const rate = ENERGY.passive + (m ? m.rate : 0);
    const span = Math.min(left, e.burn ? e.burn.left : left, (ENERGY.max - e.mana) / rate);
    e.mana = Math.min(ENERGY.max, e.mana + rate * span);
    left -= span;
    if (e.burn && (e.burn.left -= span) <= 1e-9) e.burn = null;
  }
  if (e.mana > ENERGY.max) e.mana = ENERGY.max;
}

/** Take `n` energy out of the store if it is all there; nothing changes if it is not. */
export function spendEnergy(a: Actor, n: number): boolean {
  if (!(n > 0)) return true;
  const e = a.energy;
  if (!e || e.mana + 1e-9 < n) return false;
  e.mana = Math.max(0, e.mana - n);
  return true;
}

/** Put energy straight into the store, or (negative) take it out (sim/charger.ts), within what it holds. */
export function stockEnergy(a: Actor, n: number) {
  const e = state(a);
  e.mana = Math.min(ENERGY.max, Math.max(0, e.mana + n));
}

export type FeedResult = "ok" | "empty" | "notMagic" | "noCore" | "occupied" | "full";

/**
 * Put the magical stack in pack slot `slot` into the CORE slot (pack open, world paused): as much of it as the slot
 * takes, one kind at a time. The golem absorbs it a unit at a time from there (tickEnergy). Refused, with a message
 * and no change, if it holds no magic, the slot holds something else, or the slot is full.
 */
export function feedFromSlot(w: World, a: Actor, slot: number): FeedResult {
  if (!hasEnergy(a)) return "noCore";
  const s = a.inventory[slot];
  if (!s) return "empty";
  if (!ITEMS[s.item].mana) { emit(w, { t: "message", text: "THERE IS NO MAGIC IN IT TO ABSORB" }); return "notMagic"; }
  const e = state(a);
  if (e.feed && e.feed.item !== s.item) { emit(w, { t: "message", text: "THE SLOT HOLDS SOMETHING ELSE" }); return "occupied"; }
  const room = maxStack(s.item) - (e.feed?.n ?? 0);
  if (room <= 0) { emit(w, { t: "message", text: "THE SLOT IS FULL" }); return "full"; }
  const n = Math.min(room, s.n);
  s.n -= n;
  if (s.n <= 0) a.inventory[slot] = null;
  if (e.feed) e.feed.n += n; else e.feed = { item: s.item, n };
  return "ok";
}

/** Take back what is waiting in the CORE slot (not the unit already being absorbed) into the pack; a full pack drops the rest, as for any pickup. */
export function takeFeed(w: World, a: Actor): "ok" | "empty" {
  const f = a.energy?.feed;
  if (!f) return "empty";
  a.energy!.feed = null;
  giveItem(w, a, f.item, f.n);
  return "ok";
}
