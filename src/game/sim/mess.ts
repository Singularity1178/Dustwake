// Mess (sim; the kinds and the numbers are content/mess.ts, what an area holds of it world/messes.ts, the rules
// docs/sim/mess.md). No DOM.
//
//   clean    `startCleaning`: an actor sets to, and everything within its reach goes, nearest first, a stroke at a time
//            (the `clean` task, one stroke after another as in sim/durability.ts). Walking off or striking leaves the rest.
//   gather   `tickMess`: rooms nobody cleans come to dust, dirt and webs, by the calendar (world.day), so a time skip
//            counts, and in every loaded area, whoever is there. It draws on no rng of the world's.
//   spill    the one way in for anything in play that makes a mess. Nothing but `gather` does yet: what enemies leave
//            behind them will.
//
// Nothing here says anything to the player. There is no mark on a mess and no word when there is none to clean.
import { hash01 } from "../content/daycycle";
import { CLEAN, GATHER, NO_FLOOR, messBox, type MessKind } from "../content/mess";
import { T, TS, isSolidT, isWallMassT } from "../content/tiles";
import type { Target, TaskSpec } from "../content/tasks";
import type { DecalDef, Room } from "../map";
import type { Area } from "../world/area";
import type { Mess } from "../world/messes";
import { areaOf, emit, type Actor, type World } from "../world/world";
import { harvestPower, powered } from "./actorStats";
import { lineOfSight } from "./navigation";
import { beginTask, enqueueTask, faceTo } from "./tasks";

// ---------------------------------------------------------------- cleaning
/** The point of a mess nearest to (x, y). */
const nearest = (m: Mess, x: number, y: number) => ({ x: Math.max(m.box[0], Math.min(m.box[2], x)), y: Math.max(m.box[1], Math.min(m.box[3], y)) });

/**
 * The messes `a` can clean from where it stands, nearest first (ties by id). Not through a wall, and not what is wholly
 * under a fall of stone: what sticks out from under one can be got at by that end.
 */
export function cleanable(area: Area, a: Actor): Mess[] {
  const x = a.x, y = a.y - 3, R = CLEAN.reach, found: { m: Mess; d: number }[] = [];
  for (const m of area.mess.in(x - R, y - R, x + R, y + R)) {
    const at = nearest(m, x, y), d = Math.hypot(at.x - x, at.y - y);
    if (d <= R && [at, m].some((p) => !isSolidT(area.tileAtPx(p.x, p.y)) && lineOfSight(area, a, p))) found.push({ m, d });
  }
  return found.sort((p, q) => p.d - q.d || (p.m.id < q.m.id ? -1 : 1)).map((f) => f.m);
}

const stroke = (a: Actor): TaskSpec => { const dur = CLEAN.stroke / Math.max(0.1, harvestPower(a)); return { kind: "clean", dur, effect: { op: "clean" } }; };
const aimAt = (a: Actor, m: Mess, work = 0): Target => ({ kind: "mess", ...nearest(m, a.x, a.y - 3), messId: m.id, ...(work ? { work } : {}) });

export const isCleaning = (a: Actor) => a.task?.kind === "clean" || a.queue.some((t) => t.kind === "clean");
/** Leave off: what has been cleaned stays so. */
export function stopCleaning(a: Actor) {
  if (a.task?.kind === "clean") a.task = null;
  a.queue = a.queue.filter((t) => t.kind !== "clean");
}

/** `a` sets to cleaning what lies round it. False: there is nothing there to clean, and it does nothing at all. */
export function startCleaning(w: World, a: Actor): boolean {
  if (a.task || a.queue.length || !powered(a)) return false;
  const m = cleanable(areaOf(w, a), a)[0];
  if (!m) return false;
  faceTo(a, m.x, m.y);
  beginTask(a, stroke(a), aimAt(a, m));
  return true;
}

/** The `clean` effect: one stroke. What it was on goes first, then whatever else of what is round it a stroke is enough for; and on to the next stroke, if anything is left. */
export function applyClean(w: World, a: Actor, area: Area, target?: Target): boolean {
  const list = cleanable(area, a), on = list.findIndex((m) => m.id === target?.messId);
  if (on > 0) list.unshift(...list.splice(on, 1));
  let worth = 1, done = on >= 0 ? target?.work ?? 0 : 0, n = 0;
  for (let m = list[0]; m; m = list[0]) {
    if (m.work - done > worth + 1e-9) { done += worth; break; }
    worth -= m.work - done; done = 0; n++;
    list.shift();
    area.mess.clean(m);
    rested(w, area, m);
    emit(w, { t: "messCleaned", actor: a.id, kind: m.kind, cls: m.cls, x: m.x, y: m.y });
  }
  if (list.length) { faceTo(a, list[0].x, list[0].y); enqueueTask(a, stroke(a), aimAt(a, list[0], done)); }
  return n > 0;
}

// ---------------------------------------------------------------- making it
/** A mess of `kind`, painted as `d`, lies there from now on. False: that floor is not one that gets dirty, or one just like it is there already. */
export function spill(area: Area, kind: MessKind, d: DecalDef): boolean {
  const b = messBox(d), x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2;
  return !!area.mess.placeAt(Math.floor(x / TS), Math.floor(y / TS)) && !isSolidT(area.tileAtPx(x, y)) && area.mess.add({ ...d, mess: kind });
}

// ---------------------------------------------------------------- what gathers
/** The rooms of an area whose floors get dirty. */
export const messRooms = (area: Area): readonly Room[] => (area.mess.places.length ? area.rooms.filter((r) => area.mess.placeAt(r.x, r.y)) : []);
const roomAt = (area: Area, x: number, y: number) => { const tx = Math.floor(x / TS), ty = Math.floor(y / TS); return messRooms(area).find((r) => tx >= r.x && ty >= r.y && tx < r.x + r.w && ty < r.y + r.h); };
const floorOf = (area: Area, r: Room) => { const out: { tx: number; ty: number }[] = []; for (let ty = r.y; ty < r.y + r.h; ty++) for (let tx = r.x; tx < r.x + r.w; tx++) if (area.tile(tx, ty) === T.FLOOR) out.push({ tx, ty }); return out; };
/** What lies in a room, leaving out what is under something. */
export const messIn = (area: Area, r: Room): Mess[] => area.mess.in(r.x * TS, r.y * TS, (r.x + r.w) * TS - 1, (r.y + r.h) * TS - 1)
  .filter((m) => { const tx = Math.floor(m.x / TS), ty = Math.floor(m.y / TS); return tx >= r.x && ty >= r.y && tx < r.x + r.w && ty < r.y + r.h && !isSolidT(area.tile(tx, ty)); });

/** A draw that is the same for the same world, room and day. */
const draw = (w: World, area: Area, r: Room, day: number, salt: number) => hash01(`${w.seed}/${area.id}/room${r.num}/${day}`, salt);
const between = ([lo, hi]: readonly [number, number], k: number) => lo + (hi - lo) * k;
/** Days till the next mess in a room of `tiles` of floor. */
const wait = (w: World, area: Area, r: Room, tiles: number, day: number) => (between(GATHER.days, draw(w, area, r, day, 0)) * 100) / Math.max(20, tiles);

/** Somebody has cleaned there: the room keeps for a while. */
function rested(w: World, area: Area, m: Mess) {
  const r = roomAt(area, m.x, m.y);
  if (r) area.mess.setDue(r.num, Math.max(area.mess.due.get(r.num) ?? 0, w.day + between(GATHER.rest, draw(w, area, r, Math.floor(w.day), 1))));
}

/** What has gathered since. (stepWorld, every tick.) */
export function tickMess(w: World) {
  for (const area of w.areas.values()) {
    const M = area.mess;
    if (w.day < M.next) continue;
    let n: number = GATHER.perTick;
    for (const r of messRooms(area)) {
      if (!M.due.has(r.num)) { if (!M.placeAt(r.x, r.y)!.settled) M.setDue(r.num, w.day + wait(w, area, r, floorOf(area, r).length, w.day)); continue; }
      for (let due = M.due.get(r.num)!; due <= w.day && n > 0; due = M.due.get(r.num)!, n--) {
        const floor = floorOf(area, r), full = messIn(area, r).length >= Math.max(3, Math.floor(floor.length / GATHER.tiles));
        const went = !full && gather(w, area, r, floor, due);
        // (counted from when it was due, so that a skip over many days leaves what the days would have; but a room with no place for more only waits)
        M.setDue(r.num, (went ? due : w.day) + wait(w, area, r, floor.length, due));
      }
    }
    M.reckon();
  }
}

/** One more mess in a room. */
function gather(w: World, area: Area, r: Room, floor: readonly { tx: number; ty: number }[], day: number): boolean {
  if (!floor.length) return false;
  const all = GATHER.what.reduce((s, [, n]) => s + n, 0), k = (salt: number) => draw(w, area, r, day, salt);
  let pick = k(2) * all, kind: MessKind = "dust";
  for (const [what, n] of GATHER.what) { if (pick < n) { kind = what; break; } pick -= n; }
  // a web hangs where a wall behind meets one beside; a room with no corner left for one gathers dust instead
  if (kind === "web") {
    const wall = (tx: number, ty: number) => isWallMassT(area.tile(tx, ty));
    const corners = floor.filter((t) => wall(t.tx, t.ty - 1) && (wall(t.tx - 1, t.ty) || wall(t.tx + 1, t.ty)) && !taken(area, t.tx, t.ty));
    if (corners.length) { const t = corners[Math.floor(k(3) * corners.length)]; return spill(area, "web", { kind: "cobweb", x: t.tx * TS, y: t.ty * TS, v: wall(t.tx - 1, t.ty) ? 0 : 1 }); }
    kind = "dust";
  }
  for (let i = 0; i < GATHER.tries; i++) {
    const t = floor[Math.floor(k(10 + i * 5) * floor.length)];
    if (taken(area, t.tx, t.ty)) continue;
    const at = { x: t.tx * TS + 4 + Math.floor(k(11 + i * 5) * 9), y: t.ty * TS + 4 + Math.floor(k(12 + i * 5) * 9), v: Math.floor(k(13 + i * 5) * 4) }, size = k(14 + i * 5);
    return spill(area, kind, kind === "dirt" ? { kind: "mess_dirt", ...at, w: 14 + Math.floor(size * 12), h: 9 + Math.floor(size * 6) } : { kind: "mess_dust", ...at, w: 18 + Math.floor(size * 16), h: 11 + Math.floor(size * 8) });
  }
  return false;
}
/** Is there mess on that tile already, or something standing on it, or a hole in it? */
function taken(area: Area, tx: number, ty: number): boolean {
  const x = tx * TS, y = ty * TS;
  return area.mess.in(x + 2, y + 2, x + TS - 3, y + TS - 3).length > 0 || area.blockedBy(x + 2, y + 2, x + TS - 2, y + TS - 2, () => true)
    || area.decals.some((d) => NO_FLOOR.has(d.kind) && x + TS > d.x - 8 && y + TS > d.y - 8 && x < d.x + (d.w ?? 8) && y < d.y + (d.h ?? 8));
}
