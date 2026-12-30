// Getting at the golem through a wall (docs/world/buildings.md): what the watch, goblins and skeletons do when it is in a
// house and there is no way in to it, or only a very long one. They break in, as it can (sim/breaking.ts). Townsfolk
// never do. Pure sim.
//
// Whoever is hunting asks `breach` each step, with where they believe it is. Now and then (BREACH.every) that weighs the
// way round against the way through; while the way through is the better one it walks them to the wall and swings at it,
// and the hunt goes on as it would have when there is a hole to go through.
import { TS } from "../content/tiles";
import { roomAt } from "../world/houses";
import { areaOf, type Actor, type World } from "../world/world";
import type { Area } from "../world/area";
import { breakInto, fabricAt } from "./breaking";
import { nearestFree } from "./collision";
import { findPath, navGrid, sweptFree } from "./navigation";

type Point = { x: number; y: number };
export const BREACH = {
  /** How far off (tiles) somebody thinks of going through a wall, and the ground looked at round the two of them. */
  reach: 18, margin: 6,
  /** The way round has to be this many times the straight line before a wall is worth the trouble. */
  round: 3,
  /** Seconds between two thoughts about it, and how long they keep at one house before they give it up for a while. */
  every: 1.3, patience: 45, rest: 12,
} as const;

/** What somebody is at with a wall. Saved with the actor (World.actors). */
export interface Breach {
  /** When to think again (World.time), and when to have had enough. */
  next: number; until: number;
  /** The tile they are breaking, and where they stand to it. Null: nothing just now. */
  at: { tx: number; ty: number } | null; from: Point;
  /** Another of them is at it already: this one stands by. */
  wait: boolean;
  swing: number; struck: boolean; cool: number;
}

/** Who is breaking in: how they get about and what their blow is worth. */
export interface Breaker {
  /** px/s, and what one blow does in blows of a bare fist (content/houseWalls.ts). */
  pace: number; work: number;
  windup: number; swing: number; cooldown: number;
  walk: (to: Point) => "arrived" | "moving" | "stuck";
  face: (at: Point) => void;
  /** Seconds into a blow (-1: none), for whatever draws it. */
  show: (t: number) => void;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** They have something else to do. */
export function endBreach(a: Actor, by?: Breaker) {
  if (a.breach?.at && a.breach.swing >= 0) by?.show(-1);
  delete a.breach;
}

/** One step of getting through a wall to `to`. False: there is nothing to break, so get there as usual. */
export function breach(w: World, a: Actor, to: Point, by: Breaker, dt: number): boolean {
  const area = areaOf(w, a);
  if (!area.base.houses?.length) return false;
  let B = a.breach;
  // (in the same house by now, or both out in the open. A doorway with something across it inside is still out)
  if (roomAt(area, a.x, a.y) === roomAt(area, to.x, to.y)) { if (B) endBreach(a, by); return false; }
  if (B && B.swing >= 0) { blow(w, a, area, B, by, dt); return true; }
  if (!B || w.time >= B.next) {
    if (B && w.time >= B.until) { by.show(-1); a.breach = { ...B, at: null, next: w.time + BREACH.rest, until: w.time + BREACH.rest + BREACH.patience }; return false; }
    const way = through(w, a, area, to, by);
    B = a.breach = { until: w.time + BREACH.patience, struck: false, cool: 0, ...B, next: w.time + BREACH.every, at: way?.at ?? null, from: way?.from ?? { x: a.x, y: a.y }, wait: false, swing: -1 };
    if (way) standBy(w, a, area, B, way.back);
  }
  if (!B.at) return false;
  if (!fabricAt(area, B.at.tx, B.at.ty)) { B.at = null; B.next = w.time; return false; }
  if (dist(a, B.from) > 2.5) {
    const went = by.walk(B.from);
    if (went === "moving") return true;
    if (went === "stuck" && dist(a, B.from) > 10) { B.at = null; B.next = w.time + BREACH.rest; return false; }
  }
  a.moving = false; a.vx = 0; a.vy = 0;
  by.face({ x: B.at.tx * TS + 8, y: B.at.ty * TS + 8 });
  B.cool = Math.max(0, B.cool - dt);
  if (!B.wait && B.cool <= 0) { B.swing = 0; B.struck = false; by.show(0); }
  return true;
}

function blow(w: World, a: Actor, area: Area, B: Breach, by: Breaker, dt: number) {
  a.moving = false; a.vx = 0; a.vy = 0;
  B.swing += dt;
  if (!B.struck && B.swing >= by.windup) { B.struck = true; if (B.at) breakInto(w, a, area, B.at, by.work); }
  if (B.swing >= by.swing) { B.swing = -1; B.cool = by.cooldown; }
  by.show(B.swing);
}

/** One at a time: with somebody at that wall already, the next stands a little way back and waits for the hole. */
function standBy(w: World, a: Actor, area: Area, B: Breach, back: Point) {
  const at = B.at!, ahead = w.actors.filter((o) => o !== a && o.area === a.area && o.breach?.at && !o.breach.wait && w.time < o.breach.until && Math.abs(o.breach.at.tx - at.tx) + Math.abs(o.breach.at.ty - at.ty) <= 3);
  if (!ahead.length) return;
  const n = w.actors.filter((o) => o !== a && o.area === a.area && o.breach?.at && o.breach.wait && dist(o.breach.from, B.from) < 48).length;
  const side = (n % 2 ? 1 : -1) * (8 + 7 * Math.floor(n / 2));
  const free = navGrid(area, a).free, p = { x: B.from.x + back.x * 20 - back.y * side, y: B.from.y + back.y * 20 + back.x * side };
  B.wait = true;
  B.at = { ...ahead[0].breach!.at! };
  B.from = free(p.x, p.y) ? p : nearestFree(area, p.x, p.y, [], [8, 4]) ?? { x: a.x, y: a.y };
}

/** The wall to break to get to `to`, if that is better than going round. */
function through(w: World, a: Actor, area: Area, to: Point, by: Breaker): { at: { tx: number; ty: number }; from: Point; back: Point } | null {
  const straight = dist(a, to);
  if (straight > BREACH.reach * TS) return null;
  const round = findPath(w, a, { x: to.x, y: to.y, range: 3 }, false);
  let len = Infinity;
  if (round) { len = 0; let p: Point = a; for (const q of round) { len += dist(p, q); p = q; } }
  if (len <= Math.max(straight, TS) * BREACH.round) return null;
  const way = cheapest(area, a, to, by);
  return way && way.cost * TS < len ? way : null;
}

/** The cheapest way over the tiles round about with walls to be had at the price of breaking them, as far as the first wall on it. `cost`: tiles walked, or the time of it. */
function cheapest(area: Area, a: Actor, to: Point, by: Breaker): { at: { tx: number; ty: number }; from: Point; back: Point; cost: number } | null {
  const tile = (p: Point) => [Math.floor(p.x / TS), Math.floor((p.y - 1) / TS)] as const;
  const [ax, ay] = tile(a), [gx, gy] = tile(to), M = BREACH.margin;
  const x0 = Math.max(0, Math.min(ax, gx) - M), y0 = Math.max(0, Math.min(ay, gy) - M), x1 = Math.min(area.w - 1, Math.max(ax, gx) + M), y1 = Math.min(area.h - 1, Math.max(ay, gy) + M);
  const W = x1 - x0 + 1, H = y1 - y0 + 1, free = navGrid(area, a).free, blowTiles = ((by.swing + by.cooldown) * by.pace) / TS;
  // Where they would stand on a tile (null: they cannot), and what a wall costs to come through (0: it is none. A door is
  // none either: it opens for them, and with something behind it a hole there is no use).
  const stands = new Map<number, Point | null>(), wall = (tx: number, ty: number) => {
    const f = fabricAt(area, tx, ty);
    return f && f.what !== "door" ? 1 + Math.ceil((f.work - (area.tileDmg.get(ty * area.w + tx) ?? 0)) / by.work) * blowTiles : 0;
  };
  const standOn = (tx: number, ty: number): Point | null => {
    const k = ty * area.w + tx, was = stands.get(k);
    if (was !== undefined) return was;
    let p: Point | null = null;
    if (tx === gx && ty === gy) p = { x: to.x, y: to.y };
    else for (const dy of [11, 8, 14]) if (free(tx * TS + 8, ty * TS + dy)) { p = { x: tx * TS + 8, y: ty * TS + dy }; break; }
    stands.set(k, p);
    return p;
  };
  const price = (fx: number, fy: number, tx: number, ty: number): number => {
    const through = wall(tx, ty);
    if (through) return through;
    const p = standOn(tx, ty);
    if (!p) return Infinity;
    const q = wall(fx, fy) ? null : fx === ax && fy === ay ? a : standOn(fx, fy);
    return !q || sweptFree(q, p, free) ? 1 : Infinity;
  };
  const best = new Float64Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
  const start = (ay - y0) * W + ax - x0, goal = (gy - y0) * W + gx - x0;
  best[start] = 0;
  // (few enough tiles, and few enough of them open at a time, for a plain list)
  const open = [start];
  while (open.length) {
    let b = 0;
    for (let i = 1; i < open.length; i++) if (best[open[i]] < best[open[b]] || (best[open[i]] === best[open[b]] && open[i] < open[b])) b = i;
    const k = open[b];
    open[b] = open[open.length - 1]; open.pop();
    if (done[k]) continue;
    done[k] = 1;
    if (k === goal) break;
    const cx = k % W, cy = (k - cx) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy, n = ny * W + nx;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || done[n]) continue;
      const g = best[k] + price(cx + x0, cy + y0, nx + x0, ny + y0);
      if (g < best[n]) { best[n] = g; from[n] = k; open.push(n); }
    }
  }
  if (!Number.isFinite(best[goal])) return null;
  let hit = -1;
  for (let k = goal; k !== -1 && k !== start; k = from[k]) { const tx = (k % W) + x0, ty = Math.floor(k / W) + y0, f = fabricAt(area, tx, ty); if (f && f.what !== "door") hit = k; }
  if (hit < 0) return null;
  const tx = (hit % W) + x0, ty = Math.floor(hit / W) + y0, p = from[hit], px = (p % W) + x0, py = Math.floor(p / W) + y0, bx = px - tx, by_ = py - ty;
  // (as near the wall as the body stands)
  const x = px * TS + 8 - bx * 2, y = by_ > 0 ? py * TS + 7 : by_ < 0 ? py * TS + 14 : py * TS + 11;
  const stand = free(x, y) ? { x, y } : nearestFree(area, x, y, [], [8, 4]);
  return stand && { at: { tx, ty }, from: stand, back: { x: bx, y: by_ }, cost: best[goal] };
}
