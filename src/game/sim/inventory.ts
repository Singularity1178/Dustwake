// Actor inventories: an ordered array of slots ({item, n} or null). Capacity is
// derived from world/actor state (content/inventory.ts), never stored. All
// functions here are pure sim (no DOM) and work for any actor.
import { propDef } from "../content/props";
import { actorDef } from "../content/actors";
import { maxStack, type ItemId } from "../content/items";
import { TS, isSolidT } from "../content/tiles";
import { emit, areaOf, type Actor, type Slot, type World } from "../world/world";
import type { Area, Toss } from "../world/area";
import { meets } from "./requirements";
import { actorBoxes } from "./collision";
import type { Box } from "./reach";
import { insertItems, roomIn, type InventoryOwner } from "./inventoryOps";
import { rememberItem } from "./discovery";
export { countItem, hasItem, heldItems, removeItems } from "./inventoryOps";

/** Slot count for this actor right now: the highest satisfied tier. */
export function capacity(w: World, a: Actor): number {
  const def = actorDef(a).inventory;
  let n = def.slots;
  for (const t of def.tiers ?? []) if (t.slots > n && meets(w, a, t.requires)) n = t.slots;
  return n;
}

/** A stack of one item (what an inventory slot holds). */
export type Stack = { item: ItemId; n: number };

/** Slots these stacks need when packed tight: units of one item merge, up to its stack size per slot. */
export function slotsNeeded(stacks: readonly Stack[]): number {
  const units = new Map<ItemId, number>();
  for (const s of stacks) units.set(s.item, (units.get(s.item) ?? 0) + s.n);
  let k = 0;
  for (const [id, n] of units) k += Math.ceil(n / maxStack(id));
  return k;
}

/** Pour stacks into slots: matching stacks with room first, then empty slots (as addItems does). False if anything is left over. */
function pour(slots: Slot[], stacks: readonly Stack[]): boolean {
  for (const st of stacks) {
    const max = maxStack(st.item);
    let n = st.n;
    for (let i = 0; i < slots.length && n > 0; i++) {
      const s = slots[i];
      if (s && s.item === st.item && s.n < max) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
    }
    for (let i = 0; i < slots.length && n > 0; i++) {
      if (slots[i]) continue;
      const k = Math.min(n, max);
      slots[i] = { item: st.item, n: k };
      n -= k;
    }
    if (n > 0) return false;
  }
  return true;
}

/**
 * Fit the actor's pack, plus `extra`, into exactly `cap` slots without
 * dropping anything (taking gear off uses it). Gentle first: slots inside
 * `cap` stay where they are, and stacks beyond it, then `extra`, pour into
 * matching stacks and empty slots. Only if that isn't enough is the pack
 * compacted (same items merged, in order of first appearance). If even that
 * can't hold everything it returns false and changes nothing.
 */
export function repackInto(a: InventoryOwner, cap: number, extra: readonly Stack[] = []): boolean {
  const inv = a.inventory;
  const held: Stack[] = inv.flatMap((s) => (s ? [{ item: s.item, n: s.n }] : []));
  if (slotsNeeded([...held, ...extra]) > cap) return false;
  let next: Slot[] = Array.from({ length: cap }, (_, i) => (inv[i] ? { ...inv[i]! } : null));
  const beyond: Stack[] = inv.slice(cap).flatMap((s) => (s ? [{ item: s.item, n: s.n }] : []));
  if (!pour(next, [...beyond, ...extra])) {
    next = Array.from({ length: cap }, () => null);
    pour(next, [...held, ...extra]);
  }
  inv.length = 0;
  inv.push(...next);
  return true;
}

/**
 * Make the slot array match capacity. Growth only appends empty slots, so
 * nothing moves. If capacity shrinks (it shouldn't in play, but debug keys and
 * old saves can do it) items beyond capacity are first packed into free room
 * within capacity and anything that still doesn't fit is dropped into the
 * world next to the actor. Items never vanish.
 */
export function reconcileCapacity(w: World, a: Actor) {
  const cap = capacity(w, a);
  const inv = a.inventory;
  while (inv.length < cap) inv.push(null);
  if (inv.length === cap) return;
  const extra = inv.splice(cap);
  for (const s of extra) {
    if (!s) continue;
    const left = addItems(w, a, s.item, s.n);
    if (left > 0) {
      const area = areaOf(w, a);
      const spot = dropSpot(area, a, actorBoxes(w, area.id, a.id));
      const x = spot ? spot.x : a.x, y = spot ? spot.y : a.y;
      spawnLoose(area, s.item, left, x, y, tossFrom(w, a));
      emit(w, { t: "itemDropped", actor: a.id, item: s.item, n: left, x, y, reason: "overflow" });
    }
  }
}

/** Store up to n units. Fills existing stacks first, then empty slots. Returns units that did not fit. */
export function addItems(w: World, a: Actor, id: ItemId, n: number): number {
  const left = insertItems(a.inventory, capacity(w, a), id, n);
  if (left < n) rememberItem(w, a, id);
  return left;
}

/** How many units of `id` would fit right now. */
export function roomFor(w: World, a: Actor, id: ItemId): number {
  return roomIn(a.inventory, capacity(w, a), id);
}

/**
 * Give items to an actor. Whatever doesn't fit (full pack) is dropped on the
 * ground next to the actor as a loose item, so nothing is ever lost.
 */
export function giveItem(w: World, a: Actor, id: ItemId, n = 1) {
  rememberItem(w, a, id);
  const left = addItems(w, a, id, n);
  if (left < n) emit(w, { t: "itemGained", actor: a.id, item: id, stored: true, n: n - left });
  if (left > 0) {
    const area = areaOf(w, a);
    const spot = dropSpot(area, a, actorBoxes(w, area.id, a.id));
    const x = spot ? spot.x : a.x, y = spot ? spot.y : a.y;
    spawnLoose(area, id, left, x, y, tossFrom(w, a));
    emit(w, { t: "packFull", actor: a.id, item: id });
    emit(w, { t: "itemDropped", actor: a.id, item: id, n: left, x, y, reason: "full" });
  }
}

// ---------------------------------------------------------------- placement
/** Candidate offsets as [forward, sideways] relative to the actor's facing, in preference order. */
const DROP_ORDER: [number, number][] = [
  [1, 0], [0, 0], [1, -1], [1, 1], [0, -1], [0, 1], [-1, 0], [-1, -1], [-1, 1],
  [2, 0], [2, -1], [2, 1], [0, -2], [0, 2], [-2, 0], [2, -2], [2, 2], [-2, -1], [-2, 1],
];

export function tileFree(area: Area, tx: number, ty: number, bodies: readonly Box[]) {
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return false;
  if (isSolidT(area.grid[ty * area.w + tx])) return false;
  const cx = tx * TS + 8, cy = ty * TS + 11;
  // (a blueprint's ground counts as taken, begun or not: nothing is dropped where something is to be built)
  if (area.blockedBy(cx - 3, cy - 3, cx + 3, cy + 3, (p) => !p.taken && !(propDef(p.kind).openBox && !p.open) && !(propDef(p.kind).shutBox && p.open))) return false;
  for (const b of bodies) if (cx > b[0] - 3 && cx < b[2] + 3 && cy > b[1] - 3 && cy < b[3] + 3) return false;
  return true;
}

/**
 * Where an actor's dropped item lands: the tile in front of it if free, else
 * its own tile, then the nearest free tile around it in a fixed order relative
 * to facing. Fully deterministic (no randomness). Null if boxed in.
 */
export function dropSpot(area: Area, a: Actor, bodies: readonly Box[] = []): { x: number; y: number; tx: number; ty: number } | null {
  const fx = a.facing === "left" ? -1 : a.facing === "right" ? 1 : 0;
  const fy = a.facing === "up" ? -1 : a.facing === "down" ? 1 : 0;
  const gx = Math.floor(a.x / TS), gy = Math.floor((a.y - 3) / TS);
  for (const [f, s] of DROP_ORDER) {
    const tx = gx + f * fx - s * fy, ty = gy + f * fy + s * fx;
    if (tileFree(area, tx, ty, bodies)) return { x: tx * TS + 8, y: ty * TS + 11, tx, ty };
  }
  return null;
}

/** A drop thrown now from `from`, `z` px up (by default, about where an actor holds things). */
export const tossFrom = (w: World, from: { x: number; y: number }, z = 12): Toss => ({ x: from.x, y: from.y, z, at: w.time });

/**
 * Put a loose stack in the world, merging into a same-item stack already on that spot. With `toss` it is seen to fly
 * there. Returns the ids of the stacks it went into.
 */
export function spawnLoose(area: Area, item: ItemId, n: number, x: number, y: number, toss?: Toss): string[] {
  const max = maxStack(item), ids: string[] = [];
  for (const l of area.loose) {
    if (n <= 0) break;
    if (l.taken || l.item !== item || l.x !== x || l.y !== y) continue;
    const k = Math.min(n, max - (l.n ?? 1));
    if (k <= 0) continue;
    area.setLooseCount(l.id, (l.n ?? 1) + k);
    if (toss) l.toss = { ...toss, merged: true };
    ids.push(l.id);
    n -= k;
  }
  while (n > 0) {
    const k = Math.min(n, max), l = area.addLoose(item, k, x, y);
    if (toss) l.toss = { ...toss };
    ids.push(l.id);
    n -= k;
  }
  return ids;
}

export type { Slot };
