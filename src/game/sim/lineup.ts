// How a party goes along its line: who goes with whom, which side of the road they keep, and where each of them is when
// the head of it is so many px along (pure geometry; no World). sim/journeys.ts says how far along that is, sim/camps.ts
// where they go from there when they stop, and sim/travel.ts moves them.
//
// A party is made of UNITS, each a length of it that turns as one:
//
//   team    a wagon, what pulls it and whoever is up on it. Its middle is halfway between the wheels and the beasts.
//   mount   a beast and its rider.
//   beast   one that is led, or one of a herd.
//   golem   one of a file on its way to be hired.
//   foot    somebody walking.
//
// A team is drawn from the side, from in front or from behind, so it is laid out along one of the four ways and swings
// from one to the next as its road turns (`turn`: 0 is to the right, a quarter down).
//
// PEOPLE KEEP TO THE LEFT. Wagons that meet pass each other, and anybody quicker has the middle of the road to go by on.
// Docs: docs/sim/travel.md.
import { HITCH, type PartyDef, type RigId } from "../content/travel";
import type { Facing } from "../golem";
import { along, type Rail } from "../world/roads";
import { pullersOf, teamBack } from "./journeys";

export interface Unit {
  kind: "team" | "mount" | "beast" | "golem" | "foot";
  /** How far its middle is behind the party's head, and to the right of where the party keeps (px). */
  back: number; side: number;
  /** By their places in the party: the vehicle, what pulls it or carries them (the beast itself, the golem, the walker), and who is up. */
  rig?: number; pull: number[]; riders: number[];
}
export interface Standing { x: number; y: number; facing: Facing }

/** How far to the left of the middle of the road (negative) they keep (px). */
export function laneOf(p: PartyDef): number {
  if (p.members.some((m) => m.is === "rig")) return -14;
  if (p.members.some((m) => m.is === "beast" && m.herd)) return p.members.some((m) => m.is === "beast" && !m.herd) ? -4 : -8;
  return p.members.every((m) => m.is === "beast" || (m.is === "person" && m.on !== undefined)) ? 0 : -11;
}

const units = new Map<string, Unit[]>();
/**
 * The units of a party, in no order. `lost`: who is not there any more. A wagon whose driver is dead is driven by
 * somebody who was walking, if anybody was.
 */
export function unitsOf(id: string, p: PartyDef, lost: readonly number[] = []): readonly Unit[] {
  const key = lost.length ? `${id}:${[...lost].sort((a, b) => a - b).join(",")}` : id, had = units.get(key);
  if (had) return had;
  const out: Unit[] = [], placed = new Set<number>(lost), M = p.members;
  const walkers = M.flatMap((m, i) => (m.is === "person" && m.on === undefined && !placed.has(i) ? [i] : []));
  const take = (i: number) => { placed.add(i); return i; };
  M.forEach((m, r) => {
    if (m.is !== "rig") return;
    const pull = pullersOf(p, r), hand = pull.every((i) => M[i].is === "person");
    const up = M.flatMap((q, i) => (q.is === "person" && q.on === r && !placed.has(i) ? [i] : []));
    // (somebody has to have the reins, or the handles; an ox has its driver walking at its head, and nobody up)
    const spare = () => walkers.find((i) => !placed.has(i)), drives = (i: number) => { const q = M[i]; return q.is === "person" && q.on === r && !q.inside; };
    if (hand) { const i = pull.find((q) => !placed.has(q)) ?? spare(); pull.length = 0; if (i !== undefined) pull.push(take(i)); }
    else if (M.some((_, i) => drives(i)) && !up.some(drives)) { const i = spare(); if (i !== undefined) up.unshift(i); }
    up.forEach(take); pull.forEach(take); take(r);
    out.push({ kind: "team", back: teamBack(p, r), side: 0, rig: r, pull, riders: up });
  });
  M.forEach((m, i) => {
    if (placed.has(i) || m.is === "rig" || (m.is === "person" && m.on !== undefined)) return;
    const riders = M.flatMap((q, k) => (q.is === "person" && q.on === i && !placed.has(k) ? [k] : []));
    riders.forEach(take);
    out.push({ kind: m.is === "beast" ? (riders.length ? "mount" : "beast") : m.is === "golem" ? "golem" : "foot", back: m.back, side: m.side, pull: [take(i)], riders });
  });
  // (whoever had something to ride that is not there any more walks where it was)
  M.forEach((m, i) => { if (!placed.has(i) && m.is === "person") out.push({ kind: "foot", back: M[m.on ?? i].back, side: 0, pull: [take(i)], riders: [] }); });
  if (units.size > 400) units.clear();
  units.set(key, out);
  return out;
}

// ---------------------------------------------------------------- which way they face
const QUARTER = Math.PI / 2;
/** The facing nearest to a turn (0 is right, a quarter is down). */
export const facingOf = (turn: number): Facing => (["right", "down", "left", "up"] as const)[((Math.round(turn / QUARTER) % 4) + 4) % 4];
export const turnOf = (f: Facing): number => ({ right: 0, down: QUARTER, left: 2 * QUARTER, up: 3 * QUARTER })[f];
/** The way to face going (dx, dy): as now, until it is plainly another (a road that runs slantwise does not set heads turning). */
export function heading(now: Facing | null, dx: number, dy: number): Facing {
  const side = now === null ? Math.abs(dx) >= Math.abs(dy) : now === "left" || now === "right" ? Math.abs(dx) * 1.3 >= Math.abs(dy) : Math.abs(dx) > Math.abs(dy) * 1.3;
  return side ? (dx < 0 ? "left" : "right") : dy < 0 ? "up" : "down";
}
/** A team swings round at this rate (radians/s). Right about, it comes round by the front. */
const SWING = 2.1;
export function swing(turn: number, to: Facing, dt: number): number {
  let d = (((turnOf(to) - turn) % (4 * QUARTER)) + 6 * QUARTER) % (4 * QUARTER) - 2 * QUARTER;
  if (Math.abs(Math.abs(d) - 2 * QUARTER) < 0.01) d = Math.cos(turn) > 0 ? 2 * QUARTER : -2 * QUARTER;
  return Math.abs(d) <= SWING * dt ? turnOf(to) : turn + Math.sign(d) * SWING * dt;
}

// ---------------------------------------------------------------- where each of them is
/** Two beasts side by side are this far apart up and down the screen, and across it (px). */
const PAIR = { side: 3.5, end: 8 };
/**
 * A team with its middle at (x, y): where the wheels are and where each beast is, by their places in the party. `slope`:
 * how much its road falls for each px it goes across the screen.
 */
export function teamAt(p: PartyDef, u: Unit, x: number, y: number, turn: number, slope = 0): { slot: number; at: Standing }[] {
  const rig = p.members[u.rig!] as { kind: RigId }, H = HITCH[rig.kind], c = Math.cos(turn), s = Math.sin(turn), facing = facingOf(turn);
  const ox = (H.side / 2) * c, oy = (H.end / 2) * s + Math.max(-4, Math.min(4, slope * 25)) * Math.abs(c) * Math.sign(c || 1);
  const out = [{ slot: u.rig!, at: { x: x - ox, y: y - oy, facing } }];
  for (const i of u.pull) {
    const m = p.members[i], k = m.is === "beast" ? m.abreast ?? 0 : 0;
    out.push({ slot: i, at: { x: x + ox - s * PAIR.end * k + (k < 0 ? 3 * c : 0), y: y + oy - (k < 0 ? PAIR.side * Math.abs(c) : 0), facing } });
  }
  return out;
}

/** From a little behind somebody to a little ahead of them (px): what has to be clear for them to be there, and to have got over in time. */
const ROUND = [-16, 0, 16, 32];
/**
 * How far to the right of `rail` somebody can go at `q` px along it: where they would like to (`want`), or as near to that
 * as there is room for, the middle of the road first. Null: there is no way by.
 */
export function roomAt(rail: Rail, q: number, want: number, free: (x: number, y: number) => boolean): number | null {
  const ps = ROUND.map((s) => along(rail, q + s)), ok = (o: number) => ps.every((p) => free(p.x - p.dy * o, p.y + p.dx * o));
  if (ok(want)) return want;
  const in_ = want > 0 ? -1 : 1;
  for (let d = 4; d <= 84; d += 4) for (const m of [in_, -in_]) { const o = want + m * d; if (Math.abs(o) <= 72 && ok(o)) return o; }
  return null;
}

/**
 * Where everybody is, standing or going with the party's head `u` px along `rail`. `aside`: how far to the right of the
 * line a unit is there. Riders are where what they ride is (sim/riding.ts puts them in the seat).
 */
export function lineUp(p: PartyDef, list: readonly Unit[], rail: Rail, u: number, aside: (u: number, unit: Unit) => number): Map<number, Standing> {
  const out = new Map<number, Standing>();
  for (const unit of list) {
    const q = Math.max(0, u - unit.back), at = along(rail, q), o = aside(q, unit), x = at.x - at.dy * o, y = at.y + at.dx * o, facing = heading(null, at.dx, at.dy);
    if (unit.rig === undefined) out.set(unit.pull[0], { x, y, facing });
    else for (const { slot, at: s } of teamAt(p, unit, x, y, turnOf(facing), at.dx ? at.dy / Math.abs(at.dx) : 0)) out.set(slot, s);
    for (const r of unit.riders) out.set(r, out.get(unit.rig ?? unit.pull[0])!);
  }
  return out;
}
