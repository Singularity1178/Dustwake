// Westwake's labour golems (sim), made from content/haulers.ts. No DOM, no Math.random.
//
// A hauler is an Actor of kind "hauler" (definition `labour_golem`) carrying `hauler`: its clay colour (rolled once
// from the world seed, saved) and where it is in its round (saved, so a load resumes mid-stride).
//
// In the working hours it works its round (content/haulers.ts): walk to the next load, heave it up, carry it over, set
// it down, on to the one after. At the end of the day it stops at the slate to be counted, walks to its stand and
// sinks down on it. Two never crowd one pile: the second waits a little way off until the first is done there. Like townsfolk it is soft (sim/collision.ts: actorBox gives none), so it
// can never block a street; it stops rather than walk into the maintainer. Only the player's area is stepped, and
// one not stepped for a while is set down where the hour says.
import { HAULERS, HAUL_HOURS, HAUL_SPEED, HEAVE_S, TALLY_S, TALLY_SPOT, type HaulLeg, type HaulerRow } from "../content/haulers";
import { DAY_SECONDS, hash01, hourOf } from "../content/daycycle";
import { OVERWORLD_ID, ZONE } from "../content/places";
import { actorById, getArea, makeActor, player, type Actor, type World } from "../world/world";
import { spotIn } from "../world/zones";
import { actorsIn, actorsWho } from "../world/presence";
import { navGrid, planPath, smooth, sweptFree } from "./navigation";
import { groundSpeed } from "./terrain";
import { lodDue, lodTier, stepIn } from "./lod";
import { faceTo, STALE } from "./folk";
import { slainFlag } from "./combat";

export interface Hauler {
  /** Clay colour, "#rrggbb". */
  color: string;
  state: "parked" | "walk" | "lift" | "set" | "tally";
  /** A load is up (overhead). */
  carry: boolean;
  /** Which load of its round it is on (none in a save from before the rounds: the first). */
  leg?: number;
  /** Counted at the slate since it last worked. */
  counted?: boolean;
  /** Seconds into a lift, a set-down or a count. */
  t: number;
  /** Posture 0 sunk on its stand .. 1 standing. */
  up: number;
  path: { x: number; y: number }[];
  /** World time it was last stepped in place. */
  seen: number;
  /** Struck: seconds left standing there with its eye on whatever did it. */
  daze?: number;
  /** Not one of Westwake's: walking with a handler to whoever has hired it (sim/travel.ts moves it). */
  led?: boolean;
}

export const HAULER_KIND = "hauler";
export const HAULER_DEF = "labour_golem";
/** Seconds to rise from the stand, or to sink onto it. */
const RISE_S = 1.2;
const NEVER = -1e9;

export const isHauler = (a: Actor) => a.kind === HAULER_KIND && !!a.hauler && !a.journey;
export const haulerRow = (a: Actor): HaulerRow => HAULERS.find((r) => r.id === a.id)!;
/** The load it is carrying, or going for. */
export const haulerLeg = (a: Actor): HaulLeg => { const r = (haulerRow(a) ?? HAULERS[0]).round; return r[(a.hauler!.leg ?? 0) % r.length]; };
const LOADS: Record<HaulLeg["load"], string> = { stone: "stone", timber: "timber", crate: "a crate", barrel: "a cask", sack: "a sack" };
/** What it is doing, in words (view/hudHi.ts). */
export function haulerDoing(w: World, a: Actor): string {
  const H = a.hauler!, leg = haulerLeg(a);
  if (H.state === "parked") return "standing idle";
  if (H.state === "tally") return "being counted";
  if (H.carry || H.state === "lift") return `hauling ${LOADS[leg.load]} to ${leg.dest}`;
  return !onShift(hourOf(w.day)) ? "done for the day" : `fetching ${LOADS[leg.load]}`;
}
export const onShift = (hour: number) => hour >= HAUL_HOURS.from && hour < HAUL_HOURS.to;

function hslHex(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/**
 * The clay colour of the i-th golem of a world: a random hue, kept a good way round the wheel from the others' so no
 * two come out alike, in a range that still reads as a body at night.
 */
export function haulerColor(seed: number, i: number): string {
  const r = (salt: number) => hash01(`${seed}:hauler.color`, salt);
  const hue = (r(0) + (i + (r(1 + i * 3) - 0.5) * 0.5) / HAULERS.length + 1) % 1;
  return hslHex(hue, 0.35 + r(2 + i * 3) * 0.35, 0.38 + r(3 + i * 3) * 0.2);
}

const spotOf = (w: World, id: string) => spotIn(getArea(w, OVERWORLD_ID), id, ZONE.westwake)!;

/** Make the labour golems when their area is first instantiated (or for a save from before them). Idempotent. */
export function populateHaulers(w: World, area: string) {
  if (area !== OVERWORLD_ID) return;
  HAULERS.forEach((row, i) => {
    if (actorById(w, row.id) || w.flags.has(slainFlag(row.id))) return;
    const at = spotOf(w, row.stand);
    const a = makeActor(row.id, HAULER_DEF, area, at.x, at.y);
    a.kind = HAULER_KIND;
    a.facing = at.facing;
    a.hauler = { color: haulerColor(w.seed, i), state: "parked", carry: false, leg: 0, t: 0, up: 0, path: [], seen: NEVER };
    w.actors.push(a);
  });
}

/** Seconds a blow stops one for. */
const DAZE_S = 2.4;
/**
 * A blow it has survived. It is no person and takes no offence, but it is not a post either: it stops, puts down what
 * it is carrying, turns its eye on whatever did that, and after a moment goes back to work.
 */
export function joltHauler(a: Actor, by: { x: number; y: number }) {
  const H = a.hauler!;
  if (H.state === "parked") return;
  H.daze = DAZE_S; H.path = [];
  if (H.state === "walk" && H.carry) { H.state = "set"; H.t = 0; }
  a.facing = faceTo(by.x - a.x, by.y - a.y);
  a.moving = false; a.vx = 0; a.vy = 0;
}

/** About how long each load of a round takes (s): the walk to it, the walk with it (streets have corners), and the heaving. */
function legTimes(w: World, row: HaulerRow): { fetch: number; bring: number }[] {
  const walk = (a: string, b: string, v: number) => { const p = spotOf(w, a), q = spotOf(w, b); return (Math.abs(p.x - q.x) + Math.abs(p.y - q.y)) / v + HEAVE_S; };
  return row.round.map((leg, i) => ({
    fetch: walk(row.round[(i || row.round.length) - 1].to, leg.from, HAUL_SPEED.empty), bring: walk(leg.from, leg.to, HAUL_SPEED.laden),
  }));
}

/** Set a golem down where the hour says: on its stand at night, by day at whichever end of whichever load it would have got to. */
function settle(w: World, a: Actor) {
  const H = a.hauler!, row = haulerRow(a), hour = hourOf(w.day);
  // (at the very start of the day they are still on the stands, and walk out from there)
  const out = onShift(hour) && hour >= HAUL_HOURS.from + 0.2;
  H.leg = 0;
  let delivering = false;
  if (out) {
    const times = legTimes(w, row), whole = times.reduce((n, t) => n + t.fetch + t.bring, 0);
    let left = ((hour - HAUL_HOURS.from) / 24 * DAY_SECONDS) % whole;
    while (H.leg < times.length - 1 && left >= times[H.leg].fetch + times[H.leg].bring) { left -= times[H.leg].fetch + times[H.leg].bring; H.leg++; }
    delivering = left >= times[H.leg].fetch;
  }
  const leg = haulerLeg(a), at = spotOf(w, !out ? row.stand : delivering ? leg.to : leg.from);
  a.x = at.x; a.y = at.y; a.facing = at.facing; a.moving = false; a.vx = 0; a.vy = 0;
  H.path = []; H.t = 0; H.carry = delivering; H.counted = !out;
  H.state = !out ? "parked" : delivering ? "set" : "lift";
  H.up = out ? 1 : 0;
}

/** Is another of them busy at the place this one is about to step up to? */
const taken = (w: World, a: Actor, goal: { x: number; y: number }) => actorsIn(w, a.area).some((b) =>
  b !== a && isHauler(b) && (b.hauler!.state === "lift" || b.hauler!.state === "set" || b.hauler!.state === "tally") && Math.hypot(b.x - goal.x, b.y - goal.y) < 14);
/** How far off it waits its turn (px). */
const QUEUE = 26;

function tickHauler(w: World, a: Actor, dt: number) {
  const H = a.hauler!, row = haulerRow(a), working = onShift(hourOf(w.day));
  a.moving = false; a.vx = 0; a.vy = 0;
  if (H.state === "parked") {
    if (working) H.state = "walk";
    else {
      H.up = Math.max(0, H.up - dt / RISE_S);
      // pushed off it in the night: up again, and back onto it
      const at = spotOf(w, row.stand);
      if (Math.hypot(at.x - a.x, at.y - a.y) >= 2) { H.state = "walk"; H.counted = true; }
      return;
    }
  }
  if (H.up < 1) { H.up = Math.min(1, H.up + dt / RISE_S); return; }
  if (H.daze) { H.daze = Math.max(0, H.daze - dt); if (H.state === "walk") return; }
  if (H.state !== "walk") {
    H.t += dt;
    if (H.t < (H.state === "tally" ? TALLY_S : HEAVE_S)) return;
    if (H.state === "tally") H.counted = true;
    // set down where it was meant to go: on to the next. (Put down anywhere else, at a blow: it goes back for another of the same)
    else if (H.state === "set" && near(a, spotOf(w, haulerLeg(a).to))) H.leg = ((H.leg ?? 0) + 1) % row.round.length;
    H.carry = H.state === "lift"; H.state = "walk"; H.t = 0;
    return;
  }
  if (working) H.counted = false;
  const leg = haulerLeg(a), then = H.carry ? "set" : working ? "lift" : H.counted ? "parked" : "tally";
  const goal = spotOf(w, then === "set" ? leg.to : then === "lift" ? leg.from : then === "tally" ? TALLY_SPOT : row.stand);
  const d = Math.hypot(goal.x - a.x, goal.y - a.y);
  if (d < 2) {
    a.x = goal.x; a.y = goal.y; a.facing = goal.facing; H.path = [];
    H.state = then; H.t = 0;
    // a fresh day starts at the top of the round
    if (then === "parked") H.leg = 0;
    return;
  }
  if (d < QUEUE && then !== "parked" && taken(w, a, goal)) { a.facing = faceTo(goal.x - a.x, goal.y - a.y); return; }
  walk(w, a, goal, dt);
}

/** Set down where it was meant to be? (Pushed about a little while it heaved still counts.) */
const near = (a: Actor, p: { x: number; y: number }) => Math.hypot(a.x - p.x, a.y - p.y) < 24;

function walk(w: World, a: Actor, goal: { x: number; y: number }, dt: number) {
  const H = a.hauler!, area = getArea(w, a.area), grid = navGrid(area, a);
  // the end of the shift (or a new day) can change where it is going while a path is in hand
  const end = H.path[H.path.length - 1] as { x: number; y: number; gx?: number; gy?: number } | undefined;
  if (end && (end.gx !== goal.x || end.gy !== goal.y)) H.path = [];
  if (!H.path.length) {
    const planned = planPath(w, a, { x: goal.x, y: goal.y, range: 2 }, false);
    if (!planned) return;
    const pts = smooth({ x: a.x, y: a.y }, planned.partial ? planned.path : [...planned.path, { x: goal.x, y: goal.y }], grid.free);
    H.path = pts.map((p) => ({ x: p.x, y: p.y, gx: goal.x, gy: goal.y }));
  }
  const pl = player(w), start = { x: a.x, y: a.y };
  let budget = (H.carry ? HAUL_SPEED.laden : HAUL_SPEED.empty) * dt;
  while (H.path.length && budget > 0.001) {
    const p = H.path[0], dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy);
    if (d < 0.001) { H.path.shift(); continue; }
    // the maintainer is in the way: stand and wait
    const ox = pl.x - a.x, oy = pl.y - a.y;
    if (pl.area === a.area && Math.hypot(ox, oy) < 14 && ox * dx + oy * dy > 0) break;
    const pace = groundSpeed(area, a.x, a.y), step = Math.min(d, budget * pace, 2);
    const next = { x: a.x + dx / d * step, y: a.y + dy / d * step };
    if (!sweptFree(a, next, grid.free)) { H.path = []; break; }
    a.x = next.x; a.y = next.y;
    budget -= step / pace;
    a.facing = faceTo(dx, dy);
  }
  const moved = Math.hypot(a.x - start.x, a.y - start.y);
  if (moved > 0.001) { a.moving = true; a.vx = (a.x - start.x) / dt; a.vy = (a.y - start.y) / dt; a.phase += moved * 0.3; }
}

/** Advance the labour golems (stepWorld calls this): only those in the player's area. */
export function tickHaulers(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  for (const a of actorsWho(w, isHauler)) {
    if (a.area !== pl.area) continue;
    const tier = w.lod ? lodTier(w, a, pl) : "active";
    if (tier === "far") { w.lod!.counts.far++; continue; }
    const H = a.hauler!;
    if (w.time - H.seen > STALE) settle(w, a);
    H.seen = w.time;
    if (!w.lod) { tickHauler(w, a, dt); continue; }
    const due = lodDue(w, a, tier, dt, true);
    if (due > 0) stepIn(w, due, (s) => tickHauler(w, a, s));
  }
}

/** LOD catch-up (sim/step.ts: CATCH_UP): set down by the hour before anything is drawn. */
export function haulerCatchUp(w: World, area: { id: string }) {
  const pl = player(w);
  for (const a of actorsIn(w, area.id)) {
    if (!isHauler(a) || a.area !== area.id) continue;
    if (w.lod && pl && lodTier(w, a, pl) === "far") continue;
    if (w.time - a.hauler!.seen > STALE) { settle(w, a); a.hauler!.seen = w.time; }
  }
}
