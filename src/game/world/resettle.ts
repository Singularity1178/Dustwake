// v62, on loading an older save: whatever was on the ground that was laid afresh is found a place on it. A migration can say
// where a thing would like to be (legacy/roomsInside.ts); this has the ground, with the houses standing on it, and puts
// it there or as near as there is room. Runs once, for a save from before v62, after its areas are restored (world/save.ts).
//
//   what the player built   where it could be built (sim/build.ts: siteFor), in the same room, or out of doors, and not where
//                           it would shut anybody in. With no such place at all its materials and what is in it lie by the door.
//   whoever is not at home here (the golem, workers, beasts), bodies, dropped stacks: free floor that can be walked to.
//   people, shopkeepers and the hauling golems: where the hour says, as if nobody had been by for a while.
//   the player's zones      whole, on ground that can be zoned.
import { OVERWORLD_ID } from "../content/places";
import { CENSUS } from "../content/folk";
import { propDef } from "../content/props";
import { RECIPES, isBarePlan, isBlueprint, placeRule } from "../content/build";
import { T, TS } from "../content/tiles";
import { STEP } from "../content/facing";
import { recipeAnchor, siteFor } from "../sim/build";
import { boxFree } from "../sim/collision";
import { enlist, isFolk, startOver } from "../sim/folk";
import { populateHaulers } from "../sim/haulers";
import { manTheCell } from "../sim/justice";
import { SHAFTS, openShaft, shaftId } from "../sim/shafts";
import { populateKeepers } from "../sim/shops";
import { zoneable } from "../sim/zoning";
import type { Area, PropInst } from "./area";
import { doorIn, doorOut, houseAt, houseOn, houseUnder, housesOf, isInner, type House } from "./houses";
import { remade, type Resettle } from "./legacy/roomsInside";
import { cellKey, cellX, cellY, type PlayerZone } from "./playerZones";
import { presenceChanged } from "./presence";
import type { Actor, World } from "./world";
import { spotsIn } from "./zones";

type Point = { x: number; y: number };
type Built = Resettle["props"][number];
/** Puts one saved prop up in an area (world/save.ts). */
type PutUp = (area: Area, p: Built) => void;

/** How far from where it would like to be a thing is put (tiles). */
const FAR = 24;
const BODY = [10, 5] as const;
const tileOf = (p: Point): [number, number] => [Math.floor(p.x / TS), Math.floor((p.y - 0.01) / TS)];

export function resettle(w: World, found: Resettle, putUp: PutUp) {
  const area = w.areas.get(OVERWORLD_ID);
  if (!area) return;
  people(w, area);
  ladders(w, area);
  for (const p of found.props) if (!place(w, area, p, putUp)) breakUp(area, p);
  const floors = new Map<House, Point[]>();
  /** Free floor near a point: in the same house, where that can be got to from its door, else out of doors. */
  const near = (p: Point): Point => {
    const h = houseUnder(area, p.x, p.y);
    if (h) {
      let on = floors.get(h);
      if (!on) floors.set(h, (on = walkable(area, h)));
      if (on.length) return on.some((q) => Math.abs(q.x - p.x) < 5 && Math.abs(q.y - p.y) < 5) && boxFree(area, p.x, p.y) ? p : on.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a));
      return outside(area, doorOut(h)) ?? doorOut(h);
    }
    return outside(area, p) ?? area.base.start;
  };
  const here = (p: Point) => remade(...tileOf(p));
  for (const a of w.actors) {
    // (whoever is on a journey is where the road has them: sim/travel.ts)
    if (a.area !== area.id || !here(a) || isFolk(a) || a.keeper || a.hauler || a.journey) continue;
    const p = near(a);
    Object.assign(a, { x: p.x, y: p.y, vx: 0, vy: 0, moving: false });
  }
  for (const c of w.corpses) if (c.area === area.id && here(c)) Object.assign(c, near(c));
  for (const l of found.loose) { const p = near(l); area.addLoose(l.item, l.n ?? 1, p.x, p.y, l.id); }
  if (w.custody && w.custody.area === area.id) manTheCell(w);
  zones(w, area);
  orders(w, area, near);
  presenceChanged();
}

// ---------------------------------------------------------------- people
function people(w: World, area: Area) {
  // whoever works in a hall belonged to the hall, and was made when somebody first went in; now they are the village's
  enlist(w, CENSUS.filter((r) => r.room && !w.flags.has(`census.${r.room}`)).map((r) => r.id));
  for (const r of CENSUS) if (r.room) w.flags.delete(`census.${r.room}`);
  const rows = new Map(CENSUS.map((r) => [r.id, r])), homes = new Set(housesOf(area).map((h) => h.zone));
  for (const a of w.actors) {
    const row = isFolk(a) ? rows.get(a.id) : undefined;
    if (row?.zone && homes.has(row.zone)) startOver(w, a, row);
  }
  // keepers and the hauling golems have nothing of their own to lose but what is on them
  const was = new Map(w.actors.filter((a) => a.keeper || a.hauler).map((a) => [a.id, a]));
  w.actors = w.actors.filter((a) => !was.has(a.id));
  populateKeepers(w, area.id); populateHaulers(w, area.id);
  for (const a of w.actors) {
    const o = was.get(a.id);
    if (!o) continue;
    for (const k of ["name", "hp", "coins", "inventory", "gear", "recall"] as const) if (o[k] !== undefined) Object.assign(a, { [k]: o[k] });
    if (a.keeper && o.keeper) Object.assign(a.keeper, { name: o.keeper.name, talks: o.keeper.talks, n: o.keeper.n, ...(o.keeper.till && { till: o.keeper.till }) });
  }
}

// ---------------------------------------------------------------- the ground
/** Everywhere on a house's floor that can be walked to from its door, 8 px apart. */
function walkable(area: Area, h: House): Point[] {
  const at = doorIn(h), seen = new Set<string>(), out: Point[] = [], todo: Point[] = [at];
  while (todo.length) {
    const p = todo.pop()!, k = `${p.x},${p.y}`;
    if (seen.has(k) || !boxFree(area, p.x, p.y, [], BODY) || houseAt(area, p.x, p.y) !== h) continue;
    seen.add(k); out.push(p);
    for (const [dx, dy] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) todo.push({ x: p.x + dx, y: p.y + dy });
  }
  return out;
}

/** The nearest free ground out of doors. */
function outside(area: Area, p: Point): Point | null {
  const ok = (x: number, y: number) => !houseUnder(area, x, y) && boxFree(area, x, y, [], BODY);
  if (ok(p.x, p.y)) return p;
  for (let r = 1; r <= FAR * 2; r++) for (let i = -r; i <= r; i++)
    for (const [dx, dy] of [[i, r], [i, -r], [r, i], [-r, i]]) if (ok(p.x + dx * 8, p.y + dy * 8)) return { x: p.x + dx * 8, y: p.y + dy * 8 };
  return null;
}

// ---------------------------------------------------------------- what the player built
/** Tiles round one, the nearest first. */
function* round(tx: number, ty: number, far: number): Generator<[number, number]> {
  yield [tx, ty];
  for (let r = 1; r <= far; r++) {
    const ring: [number, number][] = [];
    for (let i = -r; i <= r; i++) ring.push([i, -r], [i, r]);
    for (let i = 1 - r; i < r; i++) ring.push([-r, i], [r, i]);
    ring.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    for (const [dx, dy] of ring) yield [tx + dx, ty + dy];
  }
}

function place(w: World, area: Area, p: Built, putUp: PutUp): boolean {
  const recipe = p.recipe && RECIPES[p.recipe] ? p.recipe : null, hung = recipe ? placeRule(RECIPES[recipe]) === "wall" : !!propDef(p.kind).wallMounted, [px, py] = tileOf(p);
  const [tx, ty] = hung ? [Math.floor(p.x / TS), Math.floor((p.y - 1) / TS)] : [px, py], h = houseOn(area, tx, ty);
  const fits = (x: number, y: number) => (recipe ? siteFor(w, area, recipe, x, y).ok : !hung && boxFree(area, x * TS + 8, y * TS + 14, [], [14, 12]));
  const at = (x: number, y: number) => (recipe ? recipeAnchor(recipe, x, y, area) : { x: x * TS + 8, y: y * TS + 14 });
  const attempt = (x: number, y: number) => {
    const o = houseOn(area, x, y);
    if (h ? o !== h || (!hung && !isInner(h, x, y)) : !!o && !hung) return false;
    if (!fits(x, y)) return false;
    const q = { ...p, ...at(x, y) };
    if (!hung && propDef(p.kind).box && !isBarePlan(q)) {
      if (!h && houseDoors(area, x, y)) return false;
      const before = h ? walkable(area, h) : [];
      putUp(area, q);
      if (!h) return true;
      // (not across the only way through a room, or in front of a bed; and where it can be got at itself)
      const after = walkable(area, h), far = (on: Point[], o: Point) => Math.min(...on.map((v) => Math.hypot(v.x - o.x, v.y - o.y)));
      const shut = after.length < before.length - 12 || far(after, q) > 16 || spotsIn(area, h.id).some((o) => far(before, o) < 8 && far(after, o) >= 8);
      if (shut) area.removeProp(p.id);
      return !shut;
    }
    putUp(area, q);
    return true;
  };
  for (const [x, y] of round(tx, ty, h ? Math.max(h.w, h.h) : FAR)) if (attempt(x, y)) return true;
  if (!h) return false;
  // no room in the room: before its door
  const out = tileOf(doorOut(h));
  return place(w, area, { ...p, x: out[0] * TS + 8, y: out[1] * TS + 30 }, putUp);
}

/** Is a tile on the step of somebody's door? */
const houseDoors = (area: Area, tx: number, ty: number) =>
  housesOf(area).some((h) => ty >= h.y + h.h && ty < h.y + h.h + 2 && tx >= h.door.x - 1 && tx <= h.door.x + h.door.w
    || !!h.more?.some((d) => { const [dx, dy] = STEP[d.side]; return Math.abs(tx - d.x - dx) <= 1 && Math.abs(ty - d.y - dy) <= 1; }));

/** Nowhere for it: what it was made of, and what was in it, on the ground. */
function breakUp(area: Area, p: Built) {
  const at = outside(area, p) ?? area.base.start, plan = isBlueprint(p);
  [...(plan ? [] : p.refund ?? RECIPES[p.recipe]?.cost ?? []), ...(p.placed ?? []), ...(p.inventory ?? [])].forEach((c: { item: never; n: number } | null, i: number) => { if (c) area.addLoose(c.item, c.n, at.x + (i % 5) * 3 - 6, at.y, `${p.id}/${i}`); });
}

/** The top of a ladder stays over its foot; where that is a wall now, or something of somebody's, it comes up beside it. */
function ladders(w: World, area: Area) {
  for (const p of area.props.filter((q) => q.dyn && SHAFTS[q.kind] && remade(...tileOf(q)))) {
    const [tx, ty] = tileOf(p), room = (x: number, y: number) => area.tile(x, y) === T.FLOOR && boxFree(area, x * TS + 8, y * TS + 14, [], [14, 12]);
    area.removeProp(p.id);
    let to = [tx, ty] as [number, number];
    for (const q of round(tx, ty, FAR)) if (room(...q) && room(q[0], q[1] + 1)) { to = q; break; }
    moveLadder(w, area, p, to);
  }
}
function moveLadder(w: World, area: Area, p: PropInst, [tx, ty]: [number, number]) {
  const [fx, fy] = tileOf(p), at = { x: p.x + (tx - fx) * TS, y: p.y + (ty - fy) * TS };
  const made = area.addProp(p.kind, at.x, at.y, { ...(p.recipe ? { recipe: p.recipe } : {}), ...(p.refund ? { refund: p.refund } : {}) }, shaftId(SHAFTS[p.kind], tx, ty));
  openShaft(w, area, made);
  if (tx === fx && ty === fy) return;
  // (and down there a passage from the new foot of it to the old)
  for (const below of w.areas.values()) {
    const foot = below === area ? undefined : below.props.find((q) => q.dyn && SHAFTS[q.kind] && tileOf(q)[0] === fx && tileOf(q)[1] === fy);
    if (!foot) continue;
    below.removeProp(foot.id);
    for (let x = Math.min(tx, fx); x <= Math.max(tx, fx); x++) if (below.tile(x, fy + 1) === T.WALL) below.setTile(x, fy + 1, T.FLOOR);
    for (let y = Math.min(ty, fy) + 1; y <= Math.max(ty, fy) + 1; y++) if (below.tile(tx, y) === T.WALL) below.setTile(tx, y, T.FLOOR);
  }
}

// ---------------------------------------------------------------- zones and orders
function zones(w: World, area: Area) {
  const taken = new Set<number>(), mine = w.zoning.zones.filter((z) => z.area === area.id && [...z.cells].some((k) => remade(cellX(k), cellY(k))));
  for (const z of w.zoning.zones) if (z.area === area.id && !mine.includes(z)) for (const k of z.cells) taken.add(k);
  for (const z of mine) {
    const cells = [...z.cells], mid = cells[cells.length >> 1], h = houseOn(area, cellX(mid), cellY(mid));
    const fit = (dx: number, dy: number) => cells.map((k) => [cellX(k) + dx, cellY(k) + dy] as const).filter(([x, y]) => {
      const o = houseOn(area, x, y);
      return zoneable(w, area.id, x, y) && !taken.has(cellKey(x, y)) && (h ? o === h && isInner(h, x, y) : !o);
    });
    let best = fit(0, 0);
    if (best.length < cells.length) for (const [dx, dy] of round(0, 0, 8)) { const q = fit(dx, dy); if (q.length > best.length) best = q; if (best.length === cells.length) break; }
    z.cells = onePiece(new Set(best.map(([x, y]) => cellKey(x, y))));
    for (const k of z.cells) taken.add(k);
  }
  w.zoning.zones = w.zoning.zones.filter((z: PlayerZone) => z.cells.size > 0);
}
/** The largest piece of a set of tiles that is joined edge to edge. */
function onePiece(cells: Set<number>): Set<number> {
  const left = new Set(cells);
  let best = new Set<number>();
  for (const k0 of cells) {
    if (!left.delete(k0)) continue;
    const piece = new Set([k0]), todo = [k0];
    while (todo.length) { const k = todo.pop()!; for (const n of [k - 1, k + 1, cellKey(cellX(k), cellY(k) + 1), k - cellKey(0, 1)]) if (left.delete(n)) { piece.add(n); todo.push(n); } }
    if (piece.size > best.size) best = piece;
  }
  return new Set([...best].sort((a, b) => a - b));
}

/** What anybody was at or on the way to that is not there any more: they think again. */
function orders(w: World, area: Area, near: (p: Point) => Point) {
  const there = (r: { area: string; prop?: string; loose?: string } | null | undefined) => {
    const a = r && w.areas.get(r.area);
    return !a || (r.prop ? !!a.prop(r.prop) : r.loose ? !!a.looseItem(r.loose) : true);
  };
  for (const a of w.actors) {
    const lost = (t: Actor["task"]) => { const id = (t?.target as { id?: unknown } | undefined)?.id, g = w.areas.get(t?.area ?? a.area); return typeof id === "string" && !!g && !g.prop(id) && !g.looseItem(id) && !w.actors.some((o) => o.id === id) && !w.corpses.some((c) => c.id === id); };
    if (lost(a.task)) a.task = null;
    if (a.queue.some(lost)) a.queue = a.queue.filter((t) => !lost(t));
    const j = a.job;
    if (!j) continue;
    if (!there(j.target)) j.target = null;
    if (!there(j.site)) { delete j.site; delete j.fetch; }
    if (!there(j.fetch)) delete j.fetch;
    const g = j.args as { area?: unknown; x?: unknown; y?: unknown };
    if (g.area === area.id && typeof g.x === "number" && typeof g.y === "number" && remade(...tileOf(g as Point))) Object.assign(g, near(g as Point));
    if (j.aim && j.aim.area === area.id && remade(...tileOf(j.aim))) delete j.aim;
  }
}
