// Coin changing hands (sim). What it is worth is content/money.ts. No DOM.
import { emit, type Actor, type World } from "../world/world";

/** What `a` has on it, in copper. */
export const coinsOf = (a: Actor): number => a.coins ?? 0;

export function gainCoins(w: World, a: Actor, copper: number) {
  const n = Math.max(0, Math.floor(copper));
  if (!n) return;
  a.coins = coinsOf(a) + n;
  emit(w, { t: "coins", actor: a.id, n });
}

export const canAfford = (a: Actor, copper: number): boolean => coinsOf(a) >= copper;

/** Hand over `copper`. False, and nothing changes, if there is not that much. */
export function spendCoins(w: World, a: Actor, copper: number): boolean {
  if (copper < 0 || !canAfford(a, copper)) return false;
  a.coins = coinsOf(a) - copper;
  if (copper) emit(w, { t: "coins", actor: a.id, n: -copper });
  return true;
}
