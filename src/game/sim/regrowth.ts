// Trees come back (sim; data in content/regrowth.ts, docs/world/regrowth.md).
//
// The only places a tree grows are the places the builder planted one: its "slot". A slot whose tree is a stump or is
// gone is on its way back (Area.growth: stage and due day, saved). So a wood recovers to what it started as and can
// never outgrow it, and it grows on a footprint the land was laid out round.
//
// Nothing here walks the props of an area each tick. Felling (or anything else that takes a tree) notes the slot on the
// area (Area.vacated); this dates it. After that only the earliest due day is compared until something is due.
//
// Growth runs on world.day, not world.time, so a time skip (sim/daytime.ts) counts; and it runs in every loaded area,
// near the player or not.
import { hash01 } from "../content/daycycle";
import { actorDef } from "../content/actors";
import { propDef } from "../content/props";
import { FS, T, TS, isGroundFS } from "../content/tiles";
import { REGROWTH, SPROUT_KIND, YOUNG_KIND, growthId, isGrowthKind, type Growth, type GrowthStage } from "../content/regrowth";
import { emit, type Actor, type World } from "../world/world";
import { houseUnder } from "../world/houses";
import type { Area, PropInst } from "../world/area";
import { zoneOnTile } from "../world/playerZones";
import { boxFree, propBlocks } from "./collision";
import type { Box } from "./reach";

/** Days the tree in slot `id` spends at `stage`, having begun it on `day`: the same for the same world, tree and day. */
export function growthDays(w: World, area: Area, id: string, stage: GrowthStage, day: number): number {
  const [lo, hi] = REGROWTH.days[stage];
  return lo + (hi - lo) * hash01(`${w.seed}/${area.id}/${id}/${Math.floor(day)}`, stage);
}

/** Date what has just been felled, and move on whatever is due. (stepWorld, every tick.) */
export function tickRegrowth(w: World) {
  for (const area of w.areas.values()) {
    if (area.vacated.size) {
      for (const id of [...area.vacated].sort()) area.setGrowth(id, { stage: 0, due: w.day + growthDays(w, area, id, 0, w.day) });
    }
    if (w.day < area.growthDue) continue;
    // (in a fixed order, not the map's, which a save and load would change: one tree can stand in the next one's way)
    const due = [...area.growth].filter(([, g]) => g.due <= w.day).sort((p, q) => p[1].due - q[1].due || (p[0] < q[0] ? -1 : 1));
    for (const [id, g] of due.slice(0, REGROWTH.perTick)) advance(w, area, id, g);
  }
}

/** One step for one slot, or a wait if there is no room for it. */
function advance(w: World, area: Area, id: string, g: Growth) {
  const slot = area.treeSlot(id)!, next = (g.stage + 1) as GrowthStage | 3;
  if (!roomToGrow(w, area, id, next)) { area.setGrowth(id, { stage: g.stage, due: w.day + REGROWTH.retry }); return; }
  // what stood there goes: the stump (rotted away, if nobody broke it up), or the smaller tree
  area.removeProp(g.stage === 0 ? id : growthId(id, g.stage));
  if (next === 3) { area.restoreSlot(id); return; }
  area.addProp(next === 1 ? SPROUT_KIND : YOUNG_KIND, slot.x, slot.y, { v: slot.v }, growthId(id, next));
  // (counted from when it was due, not from now, so a skip over several stages lands where the days would have)
  area.setGrowth(id, { stage: next, due: g.due + growthDays(w, area, id, next, g.due) });
}

/** The ground the full tree in a slot takes, px. */
function footprint(area: Area, id: string): Box {
  const p = area.treeSlot(id)!, [bw, bh] = propDef(p.kind).box!;
  return [p.x - bw / 2, p.y - bh, p.x + bw / 2, p.y];
}
const overlaps = (a: Box, b: Box) => a[2] > b[0] && a[0] < b[2] && a[3] > b[1] && a[1] < b[3];
const grow = (b: Box, n: number): Box => [b[0] - n, b[1] - n, b[2] + n, b[3] + n];
/** Room left round a body or a dropped stack. */
const CLEAR = 4;

/**
 * May slot `id` go on to `stage` (1 sapling, 2 young tree, 3 the tree) now? Never on anything but open natural ground
 * under the sky; never where the player has built, zoned or left something, or somebody stands; and from a young tree
 * on, when it has a trunk to walk into, never where that would shut a way through.
 */
export function roomToGrow(w: World, area: Area, id: string, stage: number): boolean {
  if (!area.base.outdoor) return false;
  const p = area.treeSlot(id)!, box = footprint(area, id);
  if (houseUnder(area, p.x, p.y)) return false;
  // the ground it is rooted in: earth of some kind, not a road, a floor, paving or water
  const rx = Math.floor(p.x / TS), ry = Math.floor((p.y - 1) / TS), style = area.style[ry * area.w + rx];
  if (area.tile(rx, ry) !== T.FLOOR || !isGroundFS(style) || style === FS.ROAD) return false;
  for (let ty = Math.floor(box[1] / TS); ty <= Math.floor((box[3] - 0.01) / TS); ty++)
    for (let tx = Math.floor(box[0] / TS); tx <= Math.floor((box[2] - 0.01) / TS); tx++) {
      // ground somebody has changed since the land was made, and the player's own zones
      if (area.grid[ty * area.w + tx] !== area.base.grid[ty * area.w + tx] || zoneOnTile(w.zoning, area.id, tx, ty)) return false;
    }
  // things put there during play: each claims its tile and its footprint (the builder's own things grew up with the tree)
  const m = area.propMargin + TS;
  for (const q of area.propsIn(p.x - m, p.y - m, p.x + m, p.y + m)) {
    if (!q.dyn || isGrowthKind(q.kind) || propDef(q.kind).wallMounted) continue;
    const tx = Math.floor(q.x / TS) * TS, ty = Math.floor((q.y - 1) / TS) * TS;
    if (overlaps([tx, ty, tx + TS, ty + TS], box) || (q.box && overlaps(q.box, box))) return false;
  }
  // where people stand to do something (and the bed or chair they go on to), and the roads and doorways out
  for (const s of area.base.spots ?? []) for (const at of s.on ? [s, s.on] : [s])
    if (overlaps(box, [at.x - BODY_W / 2, at.y - BODY_H, at.x + BODY_W / 2, at.y])) return false;
  for (const o of area.base.portals ?? []) if (overlaps(box, [o.x, o.y, o.x + o.w, o.y + o.h])) return false;
  const near = grow(box, CLEAR);
  for (const a of w.actors) {
    if (a.area !== area.id) continue;
    const [bw, bh] = actorDef(a).body.box;
    if (overlaps(near, [a.x - bw / 2, a.y - bh, a.x + bw / 2, a.y])) return false;
  }
  for (const c of w.corpses) if (c.area === area.id && overlaps(near, [c.x - 1, c.y - 1, c.x + 1, c.y + 1])) return false;
  for (const l of area.loose) if (!l.taken && overlaps(near, [l.x - 1, l.y - 1, l.x + 1, l.y + 1])) return false;
  return stage < 2 || !closesAWay(w, area, box);
}

/** A golem's footing (content/actors.ts): the biggest that has to get by. */
const BODY_W = 10, BODY_H = 5;
/** How far round the trunk (px) the ways are looked at. */
const AROUND = 24;
/** A pocket of fewer footings than this, going nowhere, is a nook and not a way. */
const NOOK = 8;

/**
 * Would a trunk on `box` cut one walkable piece of the ground round it into two? Every place a golem could stand
 * within AROUND, a px apart, is joined to its neighbours, without the trunk and with it. A piece that falls apart into
 * two that each lead somewhere (to the edge of what is looked at, or to where somebody is, or big enough to matter)
 * means a way was shut or somebody shut in. Since any route through the trunk's ground can then go round it within
 * this window, nothing further off can be cut either.
 */
export function closesAWay(w: World, area: Area, box: Box): boolean {
  // the usual case, out in the open: nothing anywhere near enough for a gap beside the trunk to matter
  const ring: Box = [box[0] - BODY_W - 1, box[1] - BODY_H - 1, box[2] + BODY_W + 1, box[3] + BODY_H + 1];
  if (!area.blockedBy(ring[0], ring[1], ring[2], ring[3], (q) => propBlocks(q) && !(isGrowthKind(q.kind) && overlaps(q.box!, box))) && allFloor(area, ring)) return false;
  const x0 = Math.floor((box[0] + box[2]) / 2) - AROUND, y0 = Math.floor(box[3]) - AROUND, n = AROUND * 2 + 1;
  const open = new Uint8Array(n * n), after = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i, y = y0 + j, k = j * n + i;
    open[k] = boxFree(area, x, y) ? 1 : 0;
    after[k] = open[k] && !overlaps([x - BODY_W / 2, y - BODY_H, x + BODY_W / 2, y], box) ? 1 : 0;
  }
  const someone = new Set<number>();
  for (const a of w.actors) {
    const i = Math.round(a.x) - x0, j = Math.round(a.y) - y0;
    if (a.area === area.id && i >= 0 && j >= 0 && i < n && j < n) someone.add(j * n + i);
  }
  const seen = new Uint8Array(n * n), stack: number[] = [];
  /** Walk the piece of `map` holding `from`; true if it leads somewhere. */
  const walk = (map: Uint8Array, from: number) => {
    let size = 0, leads = false;
    seen[from] = 1; stack.push(from);
    while (stack.length) {
      const k = stack.pop()!, i = k % n, j = (k / n) | 0;
      size++;
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1 || someone.has(k)) leads = true;
      for (const t of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, j > 0 ? k - n : -1, j < n - 1 ? k + n : -1]) {
        if (t >= 0 && map[t] && !seen[t]) { seen[t] = 1; stack.push(t); }
      }
    }
    return leads || size >= NOOK;
  };
  // the pieces as the ground is now, then what each of them is left in once the trunk stands
  const piece = new Int32Array(n * n);
  let pieces = 0;
  for (let k = 0; k < n * n; k++) {
    if (!open[k] || piece[k]) continue;
    piece[k] = ++pieces; stack.push(k);
    while (stack.length) {
      const c = stack.pop()!, i = c % n, j = (c / n) | 0;
      for (const t of [i > 0 ? c - 1 : -1, i < n - 1 ? c + 1 : -1, j > 0 ? c - n : -1, j < n - 1 ? c + n : -1]) {
        if (t >= 0 && open[t] && !piece[t]) { piece[t] = pieces; stack.push(t); }
      }
    }
  }
  const ways = new Set<number>();
  for (let k = 0; k < n * n; k++) {
    if (!after[k] || seen[k] || !walk(after, k)) continue;
    if (ways.has(piece[k])) return true;
    ways.add(piece[k]);
  }
  return false;
}
function allFloor(area: Area, b: Box): boolean {
  for (let ty = Math.floor(b[1] / TS); ty <= Math.floor(b[3] / TS); ty++)
    for (let tx = Math.floor(b[0] / TS); tx <= Math.floor(b[2] / TS); tx++) if (area.tile(tx, ty) !== T.FLOOR) return false;
  return true;
}

/** The saplings and young trees a blow at (x, y) reaches, by footprint (a sapling has none: by where it stands). */
export function growthReach(area: Area, x: number, y: number, radius: number): PropInst[] {
  const reach = Math.abs(radius) + area.propMargin;
  return area.propsIn(x - reach, y - reach, x + reach, y + reach).filter((p) => {
    if (!isGrowthKind(p.kind)) return false;
    const b = p.box ?? [p.x, p.y, p.x, p.y];
    return Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])) <= radius;
  });
}

/**
 * A blow on a sapling or a young tree flattens it. It gives nothing, and the spot starts over from bare ground, so
 * clearing one puts the tree off and never does away with it.
 */
export function clearGrowth(w: World, a: Actor, area: Area, p: PropInst) {
  const id = p.id.slice(0, p.id.lastIndexOf("~"));
  area.removeProp(p.id);
  if (area.treeSlot(id)) area.setGrowth(id, { stage: 0, due: w.day + growthDays(w, area, id, 0, w.day) });
  // (heard and seen as a stump giving way: chips of wood from low down, no crown)
  emit(w, { t: "harvestHit", actor: a.id, prop: p.id, kind: "stump", x: p.x, y: p.y, depleted: true, stump: true });
}
