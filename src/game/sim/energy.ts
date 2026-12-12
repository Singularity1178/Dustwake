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
// places: mending the golem when it is hurt (sim/combat.ts: damageGolem) and carving runes (sim/crafting.ts).
// Nothing is gained, or absorbed, while the store is full: the item waits in the slot instead of being wasted.
import { ENERGY } from "../content/energy";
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
export const manaFull = (a: Actor) => manaOf(a) >= ENERGY.max;
/** What is waiting in the CORE slot, and what is being absorbed (for the screen). */
export const feedOf = (a: Actor) => a.energy?.feed ?? null;
export const burnOf = (a: Actor) => a.energy?.burn ?? null;

/** Energy per second the golem is gaining right now: the trickle plus the unit being absorbed. */
export function energyRate(a: Actor): number {
  if (!hasEnergy(a)) return 0;
  const b = a.energy?.burn;
  return ENERGY.passive + (b ? ITEMS[b.item].mana?.rate ?? 0 : 0);
}

/** Advance the golem's energy by `dt` seconds of world time (stepWorld). A fallen golem gains nothing. */
export function tickEnergy(a: Actor, dt: number) {
  if (!hasEnergy(a) || (a.hp ?? 1) <= 0 || !(dt > 0)) return;
  const e = state(a);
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

/**
 * Spend up to `missing` points of health's worth of energy and say how many were mended: whole points only, as many
 * as the store pays for.
 */
export function mendWithEnergy(a: Actor, missing: number): number {
  const e = a.energy;
  if (!e || !(missing >= 1)) return 0;
  const hp = Math.min(Math.floor(missing), Math.floor(e.mana / ENERGY.healCost + 1e-9));
  if (hp <= 0) return 0;
  e.mana = Math.max(0, e.mana - hp * ENERGY.healCost);
  return hp;
}

/** Take `n` energy out of the store if it is all there; nothing changes if it is not. */
export function spendEnergy(a: Actor, n: number): boolean {
  if (!(n > 0)) return true;
  const e = a.energy;
  if (!e || e.mana + 1e-9 < n) return false;
  e.mana = Math.max(0, e.mana - n);
  return true;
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
