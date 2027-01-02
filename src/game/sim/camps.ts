// What a party does where it stops (sim; no World: sim/travel.ts plays it).
//
// A stop is a SCENE, worked out whole as they come to it: who they are, how long they have, where the fire and the logs are
// (wayside.ts) or what the town has for them (content/travel.ts: STAYS). Everyone and everything in it has a list of BEATS:
// from this moment on, be there, doing that. Whoever is watching sees them walk over and do it; whoever comes along in the
// middle of the night finds them where the last beat put them. It is the same scene however often it is asked for, so none
// of it is saved.
//
//   at noon     down off the wagon, something to eat on the logs, the beasts at grass in their harness.
//   a night     unhitch, water and tie the beasts; a fire, and wood for it; tents, if they have any; supper, and talk over
//               it; then bed, and somebody awake. In the morning all of that the other way round.
//   in a place  the load comes off, the beasts are seen to, and the day is theirs: the stalls, the board, the inn. Whoever is
//               home goes in at their own door.
// Docs: docs/sim/travel.md.
import { DAY_SECONDS, hash01 } from "../content/daycycle";
import { homeAt } from "../content/homes";
import { STAYS, type MemberDef, type StayDef } from "../content/travel";
import type { Facing } from "../golem";
import type { Spot } from "../map";
import { berth, keepsAtHome, pitchFor, type HaltSeg, type Journey, type StaySeg } from "./journeys";
import { unitsOf, type Standing, type Unit } from "./lineup";
import type { FolkPose } from "./folk";

export interface Beat {
  /** From when (the party's own clock, s). */
  at: number;
  x: number; y: number; look: Facing;
  /** Somebody: how they are there. */
  pose?: FolkPose;
  /** ...up on a beast or a bench: whose place in the party. */
  on?: number;
  /** ...out of sight once they are there: in a tent, up the stairs of an inn, in at a door. */
  away?: true;
  /** ...with their arms full. */
  carry?: true;
  /** ...one of the town's places, and the zone or the house it is one of. Any other whose id begins with `or` will do, if somebody has it. */
  spot?: string; room?: string; or?: string;
  /** A beast: what it does. `loose`: out of harness, unsaddled. */
  state?: "stand" | "graze" | "rest"; loose?: true;
  /** A wagon: how much is on it (thirds). */
  full?: number;
  /** A wagon with nothing in front of it; a golem that has sat down. */
  parked?: true;
}
export interface TentPlan { x: number; y: number; /** How much of it is up, from when. */ beats: { at: number; full: 0 | 1 | 2 | 3 }[]; /** Packed away again. */ gone: number }
export interface Scene {
  /** By place in the party. */
  beats: readonly (readonly Beat[])[];
  tents: readonly TentPlan[];
  fire: { id: string; from: number; to: number } | null;
  /** When they talk, and as where. */
  talk: { from: number; to: number; where: "rest" | "fire" } | null;
  /** What is called out, by whom and when (content/roadfolk.ts: ROAD_MUTTERS). */
  cries: { at: number; slot: number; pool: string }[];
}
/** What a scene asks of the ground it is on. */
export interface Ground {
  /** Room for a beast to stand. */
  free(x: number, y: number): boolean;
  /** Room for a person to. */
  foot(x: number, y: number): boolean;
  /** How far off the middle of the road they came by (px). */
  off(x: number, y: number): number;
  /** The places of a zone, or of a house. */
  spots(zone: string): readonly Spot[];
  /** The doorstep of the house (x, y) is in. Null: it is out of doors. */
  step(x: number, y: number): { x: number; y: number } | null;
  /** Where each of them is as they come to the stop, and as they go on from it. Null: they do not. */
  stand(end: "in" | "out"): ReadonlyMap<number, Standing> | null;
  /** Setting out from home with what is kept there: where the last journey left it. */
  left(): ReadonlyMap<number, Standing> | null;
}

/** What a beat at `t` is: the last that has begun. */
export function beatAt<B extends { at: number }>(list: readonly B[], t: number): B {
  let i = list.length - 1;
  while (i > 0 && list[i].at > t) i--;
  return list[i];
}

const HOUR = DAY_SECONDS / 24;
/**
 * How fast they are reckoned to get along, as the crow flies, when it is worked out who is where by when (px/s): a little
 * slower than anybody walks by a fire in a field, and slower again where there are streets to go round by and doors to open.
 */
const STRIDE = { field: 12.5, street: 11 };
/** In bed by this hour, or as soon as they have eaten; up this long before they set off (s). */
const BED = 21.2, UP = 66;
/** They spend about this long carrying things to a wagon before they set off, or as long as one armful takes (s). */
const LOADING = 66;
/** At an inn from this hour, and up its stairs from this one until this one. */
const INN = { in: 18.4, up: 21.6, down: 5.9 };

/** Somebody (or something), and what it has been told to do so far. */
class Hand {
  readonly beats: Beat[] = [];
  x: number; y: number; look: Facing;
  get facing() { return this.look; }
  constructor(readonly slot: number, public at: number, s: Standing, readonly walk: (p: { x: number; y: number }, q: { x: number; y: number }) => number, first: Partial<Beat> = {}) {
    this.x = s.x; this.y = s.y; this.look = s.facing;
    this.beats.push({ at, x: s.x, y: s.y, look: s.facing, ...first });
  }
  /** Over there, and that for `secs`. */
  go(p: { x: number; y: number }, look: Facing, secs: number, o: Partial<Beat>): this {
    this.beats.push({ at: this.at, x: p.x, y: p.y, look, ...o });
    this.at += this.to(p) + secs;
    this.x = p.x; this.y = p.y; this.look = look;
    return this;
  }
  /** How long it takes to get to `p`, or from there to `q` (s). */
  to(p: { x: number; y: number }, q: { x: number; y: number } = this) { return this.walk(p, q); }
  /** The same place, something else. */
  stay(secs: number, o: Partial<Beat>): this { return this.go(this, this.look, secs, o); }
  until(t: number): this { this.at = Math.max(this.at, t); return this; }
}
const as = (pose: FolkPose, o: Partial<Beat> = {}): Partial<Beat> => ({ pose, ...o });
const toward = (from: { x: number; y: number }, to: { x: number; y: number }): Facing =>
  Math.abs(to.x - from.x) > Math.abs(to.y - from.y) ? (to.x > from.x ? "right" : "left") : to.y > from.y ? "down" : "up";
/** At the head of a beast, or beside a wagon's bench: a step off it, on the side nearer the bottom of the screen (k 1) or the top. */
const beside = (s: Standing, k: 1 | -1 = 1): Standing => {
  const side = s.facing === "left" || s.facing === "right", f = s.facing === "right" ? 1 : -1;
  return side ? { x: s.x + 12 * f, y: s.y + 9 * k, facing: k > 0 ? "up" : "down" } : { x: s.x + 15 * k, y: s.y, facing: k > 0 ? "left" : "right" };
};
/** The same, on the other side where something stands on this one. */
const besideFree = (g: Ground, s: Standing): Standing => ([1, -1] as const).map((k) => beside(s, k)).find((p) => g.foot(p.x, p.y)) ?? beside(s);
/** Where whoever sees to a beast stands: before its head, or on whichever side of it there is room. */
const atHead = (g: Ground, b: { x: number; y: number; look: Facing }): { x: number; y: number } => {
  const f = b.look === "left" ? -19 : 19, near = [[f, 2], [f, 8], [f, -5], [f * 0.5, 11], [-f, 2], [-f * 0.5, 11], [0, 14]].map(([dx, dy]) => ({ x: b.x + dx, y: b.y + dy }));
  return near.find((p) => g.foot(p.x, p.y)) ?? near[0];
};
/** Behind a wagon, where its load goes on and comes off. */
const tail = (s: Standing): Standing => {
  const side = s.facing === "left" || s.facing === "right", f = s.facing === "right" ? 1 : -1;
  return side ? { x: s.x - 27 * f, y: s.y + 1, facing: s.facing } : { x: s.x, y: s.y + (s.facing === "up" ? 12 : -13), facing: s.facing };
};

/** Everything a scene is made from. */
interface Cast {
  g: Ground; seed: number; j: Journey; i: number; t0: number; t1: number;
  hands: Map<number, Hand>;
  people: Hand[];
  /** Who can be given something to do: not whoever came in the carriage, unless nobody else is left. */
  able: Hand[];
  /** Beasts that belong together, and whose they are to see to. */
  groups: { beasts: Hand[]; unit: Unit; by: Hand | undefined }[];
  units: readonly Unit[];
  member(slot: number): MemberDef;
  /** A number 0..1, always the same for the same question. */
  roll(slot: number, n: number): number;
  cries: Scene["cries"];
}

function castOf(g: Ground, seed: number, j: Journey, i: number, lost: readonly number[], start: ReadonlyMap<number, Standing>, first: (slot: number, s: Standing) => [Standing, Partial<Beat>]): Cast {
  const { t0, t1 } = j.segs[i], units = unitsOf(j.trip.party, j.party, lost), M = j.party.members, hands = new Map<number, Hand>();
  const stride = j.segs[i].kind === "halt" ? STRIDE.field : STRIDE.street, far = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
  // (in and out by the door, whichever way that faces)
  const walk = (p: { x: number; y: number }, q: { x: number; y: number }) => { const a = g.step(p.x, p.y), b = g.step(q.x, q.y); return (a?.x === b?.x && a?.y === b?.y ? far(p, q) : (a ? far(p, a) : 0) + far(a ?? p, b ?? q) + (b ? far(b, q) : 0)) / stride; };
  M.forEach((_, slot) => { const s = start.get(slot); if (!s || lost.includes(slot)) return; const [at, o] = first(slot, s); hands.set(slot, new Hand(slot, t0, at, walk, o)); });
  const people = [...hands.values()].filter((h) => M[h.slot].is === "person"), feet = people.filter((h) => units.some((u) => u.kind === "foot" && u.pull[0] === h.slot));
  const inside = (h: Hand) => { const m = M[h.slot]; return m.is === "person" && !!m.inside; };
  const groups: Cast["groups"] = [];
  const led: Unit[] = [];
  for (const unit of units) {
    const beasts = unit.pull.filter((s) => M[s].is === "beast" && hands.has(s)).map((s) => hands.get(s)!);
    if (!beasts.length || beasts.some((b) => { const m = M[b.slot]; return m.is === "beast" && m.herd; })) continue;
    if (unit.kind === "beast") { led.push(unit); continue; }
    const up = unit.riders.map((s) => hands.get(s)).find((h) => h && !inside(h));
    groups.push({ beasts, unit, by: up ?? [...feet].sort((a, b) => Math.abs(a.y - beasts[0].y) + Math.abs(a.x - beasts[0].x) - Math.abs(b.y - beasts[0].y) - Math.abs(b.x - beasts[0].x))[0] });
  }
  // (two that are led by somebody on foot are led together)
  for (let k = 0; k < led.length; k += 2) groups.push({ beasts: led.slice(k, k + 2).map((u) => hands.get(u.pull[0])!), unit: led[k], by: feet[(k / 2) % Math.max(1, feet.length)] ?? people[0] });
  const able = people.filter((h) => !inside(h));
  const id = `${seed}:${j.key}/${i}`;
  return { g, seed, j, i, t0, t1, hands, people, able: able.length ? able : people, groups, units, member: (s) => M[s], roll: (s, n) => hash01(`${id}/${s}`, n), cries: [] };
}
const done = (c: Cast, o: Omit<Scene, "beats" | "cries">): Scene => ({ ...o, beats: c.j.party.members.map((_, s) => c.hands.get(s)?.beats ?? []), cries: c.cries.sort((a, b) => a.at - b.at) });

/** How they are when they come to a stop: up on what they came on, or on their feet. */
const arriving = (c: readonly MemberDef[], loaded: boolean) => (slot: number, s: Standing): [Standing, Partial<Beat>] => {
  const m = c[slot];
  if (m.is === "person") return [s, m.on === undefined ? as("stand") : as("ride", { on: m.on, ...(m.inside && { away: true }) })];
  return [s, m.is === "beast" ? { state: "stand" } : m.is === "rig" ? { full: loaded ? 3 : 0 } : {}];
};
/** Down off whatever they came on, one after the other. */
function getDown(c: Cast) {
  c.people.forEach((h, k) => {
    const m = c.member(h.slot) as MemberDef & { is: "person" }, mount = h.beats[0].on;
    h.until(c.t0 + 1.2 + k * 0.7 + (m.inside ? 2.4 : 0));
    if (mount !== undefined) { const s = beside({ x: h.x, y: h.y, facing: h.look }, k % 2 ? -1 : 1); h.go(s, s.facing, 0.8, as("stand")); }
  });
}
/** Back to where they go from by `t`, and up. */
function getUp(c: Cast, out: ReadonlyMap<number, Standing>, t: number) {
  c.people.forEach((h, k) => {
    const m = c.member(h.slot) as MemberDef & { is: "person" }, s = out.get(h.slot)!, u = c.units.find((q) => q.riders.includes(h.slot)), at = u ? beside(s, k % 2 ? -1 : 1) : s;
    h.until(t - h.to(at) - 1.5 - k * 0.5).go(at, u ? at.facing : s.facing, 0.6, as("stand"));
    if (u) h.until(t - 0.4 * (c.people.length - k)).go(s, s.facing, 0, as("ride", { on: u.rig ?? u.pull[0], ...(m.inside && { away: true }) }));
  });
}

// ---------------------------------------------------------------- at noon, or for as long as it takes to change a horse
function rest(c: Cast, seats: readonly Standing[], out: ReadonlyMap<number, Standing>): Scene {
  const { t0, t1 } = c, back = t1 - 12;
  getDown(c);
  for (const g of c.groups) {
    // (a bucket of water first)
    if (g.by) { const at = besideFree(c.g, g.beasts[0]); g.by.go(at, at.facing, 4, as("feed")); }
    for (const b of g.beasts) b.until(t0 + 3 + c.roll(b.slot, 1) * 4).stay(0, { state: "graze" }).until(back).stay(0, { state: "stand" });
  }
  graze(c, out, t0 + 2, back - 2);
  c.people.forEach((h, k) => {
    const s = seats[k];
    if (s) h.go(s, s.facing, 1.5, as("sit")); else h.stay(2, as("stretch"));
    for (let n = 0; h.at < back - 4; n++) h.stay(7 + c.roll(h.slot, 10 + n) * 7, as(s ? (["eat", "sup", "sit"] as const)[n % 3] : (["drink", "stand", "stretch"] as const)[n % 3]));
  });
  sitGolems(c, t0 + 2.5, t1 - 9);
  getUp(c, out, t1 - 3);
  if (c.able[0]) { c.cries.push({ at: t0 + 0.4, slot: c.able[0].slot, pool: "road_halt" }, { at: t1 - 0.5, slot: c.able[0].slot, pool: "road_off" }); }
  return done(c, { tents: [], fire: null, talk: { from: t0 + 8, to: t1 - 14, where: "rest" } });
}

/** How far apart a herd stands at grass (px): each of them has its own patch, and keeps to it. */
const PATCH = { x: 46, y: 23, stray: { x: 11, y: 5 } };
/** A herd is kept this far off the middle of a road, if there is anywhere else for it: other people have to get by (px). */
const VERGE = 46;
/** A patch of ground for each of a herd, out from the middle of where it is: the nearest there is room on, each the one nearest to it. */
function patches(c: Cast, herd: readonly Hand[]): Map<Hand, { x: number; y: number }> {
  const mid = { x: herd.reduce((n, h) => n + h.x, 0) / herd.length, y: herd.reduce((n, h) => n + h.y, 0) / herd.length }, free: { x: number; y: number }[] = [];
  // (rows a beast's depth apart, every other one half a length over, and none of it too regular)
  const cells: { x: number; y: number }[] = [];
  for (let r = -6; r <= 6; r++) for (let n = -6; n <= 6; n++) cells.push({ x: (n + (r & 1 ? 0.5 : 0)) * PATCH.x + (c.roll(r, 90 + n) - 0.5) * 9, y: r * PATCH.y + (c.roll(r, 110 + n) - 0.5) * 5 });
  cells.sort((a, b) => Math.hypot(a.x, a.y * 1.5) - Math.hypot(b.x, b.y * 1.5));
  const at = cells.map((p) => ({ x: Math.round(mid.x + p.x), y: Math.round(mid.y + p.y) })), verge = (q: { x: number; y: number }) => c.g.off(q.x, q.y) >= VERGE;
  // (all on the side of the road they have been driven to)
  const side = at.find((q) => verge(q) && c.g.free(q.x, q.y)), near = (q: { x: number; y: number }) => verge(q) && !!side && [0.25, 0.5, 0.75].every((k) => c.g.off(side.x + (q.x - side.x) * k, side.y + (q.y - side.y) * k) >= VERGE - 8);
  for (const q of [...at.filter(near), ...at.filter((p) => !near(p))]) { if (free.length === herd.length) break; if (c.g.free(q.x, q.y)) free.push(q); }
  const own = new Map<Hand, { x: number; y: number }>();
  for (const h of herd) {
    let k = 0;
    free.forEach((p, i) => { if (Math.hypot(p.x - h.x, p.y - h.y) < Math.hypot(free[k].x - h.x, free[k].y - h.y)) k = i; });
    own.set(h, free.length ? free.splice(k, 1)[0] : { x: h.x, y: h.y });
  }
  return own;
}
/** A herd spreads out to graze where it stops, lies down for the night, and is got together again. */
function graze(c: Cast, out: ReadonlyMap<number, Standing>, from: number, to: number, sleep?: { bed: number; up: number }) {
  const herd = [...c.hands.values()].filter((h) => { const m = c.member(h.slot); return m.is === "beast" && !!m.herd; }), own = patches(c, herd);
  for (const h of herd) {
    const home = own.get(h)!;
    h.until(from + c.roll(h.slot, 2) * 5);
    for (let n = 0; h.at < to - 8; n++) {
      const night = sleep && h.at > sleep.bed - 40 && h.at < sleep.up;
      let p: { x: number; y: number } = n ? h : home;
      for (let k = 0; k < 4 && n && !night; k++) {
        const q = { x: Math.round(home.x + (c.roll(h.slot, 20 + n * 17 + k) * 2 - 1) * PATCH.stray.x), y: Math.round(home.y + (c.roll(h.slot, 21 + n * 17 + k) * 2 - 1) * PATCH.stray.y) };
        if (c.g.free(q.x, q.y)) { p = q; break; }
      }
      h.go(p, p.x < h.x ? "left" : "right", 0, { state: night ? "rest" : "graze", ...(sleep && { loose: true }) });
      h.until(night ? Math.min(sleep.up + c.roll(h.slot, 5) * 12, to - 8) : h.at + 12 + c.roll(h.slot, 24 + n * 17) * 26);
    }
    const s = out.get(h.slot)!;
    h.at = Math.min(h.at, to);
    h.go(s, s.facing, 0, { state: "stand" });
  }
}
/** Golems that have nowhere to walk to sink down where they are. */
function sitGolems(c: Cast, from: number, to: number) {
  for (const h of c.hands.values()) if (c.member(h.slot).is === "golem") h.until(from + (h.slot % 5) * 0.5).stay(0, { parked: true }).until(to - (h.slot % 5) * 0.4).stay(0, {});
}

// ---------------------------------------------------------------- a night by the road
function night(c: Cast, out: ReadonlyMap<number, Standing>): Scene {
  const { t0, t1 } = c, { pitch, rank } = pitchFor(c.seed, c.j, c.i), f = { x: pitch.x, y: pitch.y };
  /** The k-th of a camp's places. Whoever shares a fire with somebody else begins at the other end of the list. */
  const nth = <T>(list: readonly T[], k: number): T | undefined => list[rank % 2 ? list.length - 1 - k : k];
  const evening = (Math.floor((t0 / HOUR - 12) / 24) * 24 + 12 + (BED - 12)) * HOUR, bed = Math.max(evening, t0 + 105), up = t1 - UP;
  getDown(c);
  // ---- the beasts: out of harness, over to the post, and something to eat
  let tied = 0;
  for (const g of c.groups) {
    const h = g.by, rig = g.unit.rig === undefined ? undefined : c.hands.get(g.unit.rig);
    if (h) { const at = besideFree(c.g, g.beasts[0]); h.go(at, at.facing, 3, as("browse")); } else continue;
    rig?.until(h.at).stay(0, { full: rig.beats[0].full, parked: true });
    g.beasts.forEach((b, k) => {
      const q = nth(pitch.ties, tied++), at = q ? { x: q.x, y: q.y, facing: q.look } : spare(c, rig ?? b, tied);
      b.until(h.at + k * 0.5).go(at, at.facing, 0, { state: "stand", loose: true });
      b.until(b.at + 3 + c.roll(b.slot, 3) * 8).stay(0, { state: "graze", loose: true }).until(bed + c.roll(b.slot, 4) * 50).stay(0, { state: "rest", loose: true }).until(up - 4 + c.roll(b.slot, 5) * 10).stay(0, { state: "stand", loose: true });
    });
    const b = g.beasts[0], at = atHead(c.g, b);
    h.go(at, toward(at, b), 5, as("feed"));
  }
  graze(c, out, t0 + 2, t1 - 20, { bed, up });
  sitGolems(c, t0 + 3, t1 - 16);
  // ---- the fire, and wood for it; the tents. Whoever is free first does what comes next
  const next = () => c.able.reduce((p, h) => (h.at < p.at ? h : p));
  let fire: Scene["fire"] = null;
  const hearth = { x: f.x + (rank % 2 ? 7 : -7), y: f.y + 15 };
  if (c.able.length) {
    const h = next();
    h.go({ x: f.x + 4, y: f.y + 16 }, "up", 5.5, as("crouch"));
    fire = { id: pitch.fire, from: h.at, to: t1 - 17 };
    c.cries.push({ at: h.at + 0.6, slot: h.slot, pool: "road_fire" });
    h.stay(2.5, as("warm"));
    const w = next(), far = nth(pitch.beds, 2) ?? hearth, out_ = { x: far.x + (far.x - f.x) * 0.7, y: far.y + 12 };
    if (c.able.length > 1 && c.g.free(out_.x, out_.y)) w.go(out_, far.x < f.x ? "left" : "right", 3, as("crouch")).go(hearth, "up", 2, as("crouch", { carry: true }));
  }
  const tents: TentPlan[] = [];
  const mouths: Standing[] = [];
  for (let k = 0; k < c.j.party.tents && c.able.length; k++) {
    const q = nth(pitch.tents, k), h = next();
    if (!q || rank > 1) break;
    const side = q.x > f.x ? -1 : 1, at = { x: q.x + 18 * side, y: q.y + 2 }, look: Facing = side > 0 ? "left" : "right";
    h.go(at, look, 0, as("crouch"));
    const a = h.at, beats: TentPlan["beats"] = [{ at: a, full: 0 }, { at: a + 3, full: 1 }, { at: a + 8, full: 2 }, { at: a + 12, full: 3 }];
    h.stay(3, as("crouch")).stay(9.5, as("hammer"));
    tents.push({ x: q.x, y: q.y, beats, gone: t1 });
    mouths.push({ x: q.x, y: q.y + 4, facing: "up" });
  }
  // ---- supper, and the evening
  const sup = Math.max(...c.people.map((h) => h.at), t0 + 40) + 4, supped = sup + 46, seats = new Map<Hand, Standing>();
  /** On their feet: with their hands to the fire, or beside where they sit. */
  const warmAt = (q: Standing): Standing => { const d = Math.hypot(q.x - f.x, q.y - f.y) || 1, k = Math.min(1, 19 / d), at = { x: f.x + (q.x - f.x) * k, y: f.y + (q.y - f.y) * k }; return { ...at, facing: toward(at, f) }; };
  const upAt = (q: Standing): Standing => ({ x: q.x + (q.x < f.x ? -11 : 11), y: q.y + 5, facing: q.facing });
  c.people.forEach((h, k) => {
    const log = nth(pitch.seats, k), rug = nth(pitch.beds, k - pitch.seats.length), seat: Standing = log ? { x: log.x, y: log.y, facing: log.look } : rug ? { ...rug, facing: toward(rug, f) } : { ...hearth, facing: "up" };
    const plays = c.j.trip.who?.[c.people.indexOf(h)] === "minstrel" || (c.member(h.slot) as { who?: string }).who === "minstrel", b = bed + k * 3;
    seats.set(h, seat);
    if (k % 3 === 1 && h.at < sup - 9) { const at = warmAt(seat); h.go(at, at.facing, sup - h.at - 5, as("warm")); }
    h.go(seat, seat.facing, 0, as("sit"));
    for (let n = 0; h.at < b - 6; n++) {
      const r = c.roll(h.slot, 40 + n), left = b - h.at;
      if (h.at < sup) h.stay(Math.min(sup - h.at + 0.1, left), as("sit"));
      else if (h.at < supped) h.stay(Math.min(8 + r * 9, left), as((["eat", "sup", "eat", "sit"] as const)[n % 4]));
      else if (plays) h.stay(Math.min(r < 0.3 ? 9 : 24 + r * 30, left), as(r < 0.3 ? "sit" : "play"));
      else if (r < 0.14 && left > 30) h.go(upAt(seat), seat.facing, 3, as("stretch")).go(seat, seat.facing, 4, as("sit"));
      else if (r > 0.84 && left > 40) { const at = warmAt(seat); h.go(at, at.facing, 9 + r * 8, as("warm")).go(seat, seat.facing, 3, as("sit")); }
      else if (r < 0.26 && left > 50 && c.groups.some((g) => g.by === h)) { const t = c.groups.find((g) => g.by === h)!.beasts[0], at = atHead(c.g, t); h.go(at, toward(at, t), 6, as("feed")).go(seat, seat.facing, 4, as("sit")); }
      else h.stay(Math.min(14 + r * 28, left), as(r < 0.6 ? "sit" : "sup"));
    }
  });
  // ---- bed: two to a tent, the rest round the fire; with three or more of them, somebody awake by turns
  const turns = c.able.length >= 3 ? c.able.slice(0, 4) : [], long = (up - bed) / Math.max(1, turns.length);
  let rough = 0;
  // (whoever came inside the carriage has the first of the tents)
  [...c.people].sort((a, b) => Number(c.able.includes(a)) - Number(c.able.includes(b))).forEach((h, k) => {
    const m = mouths[Math.floor(k / 2)], p = nth(pitch.beds, m ? 0 : rough++), at: Standing = m ?? (p ? { ...p, facing: p.x < f.x ? "left" : "right" } : { x: h.x, y: h.y, facing: h.look });
    const sleep = (o: number) => h.go(at, at.facing, o, m ? as("stand", { away: true }) : as("lie"));
    const turn = turns.indexOf(h), seat = seats.get(h)!, wake = up + k * 2.5;
    if (turn > 0) sleep(0).until(bed + turn * long).go(upAt(seat), seat.facing, 2, as("stretch"));
    if (turn >= 0) {
      // (by the fire, about the camp, and by the fire again)
      for (let n = 0, to = bed + (turn + 1) * long; h.at < to - 12; n++) {
        const q = [warmAt(seat), upAt(seat), seat][n % 3];
        h.go(q, q.facing, 0, as((["warm", "stand", "sit"] as const)[n % 3])).until(Math.min(h.at + 20 + c.roll(h.slot, 80 + n) * 30, to));
      }
      c.cries.push({ at: bed + (turn + 0.45) * long, slot: h.slot, pool: "road_watch" });
    }
    if (turn < turns.length - 1 || turn < 0) sleep(0).until(wake);
    h.until(wake).go({ x: at.x + (at.x < f.x ? 5 : -5), y: at.y + (m ? 9 : 4) }, "down", 2.6, as("stretch"));
  });
  // ---- and in the morning it is all packed up again
  tents.forEach((t, k) => {
    const h = next(), side = t.x > f.x ? -1 : 1;
    h.until(t1 - 50).go({ x: t.x + 18 * side, y: t.y + 2 }, side > 0 ? "left" : "right", 0, as("crouch"));
    t.beats.push({ at: h.at + 2, full: 2 }, { at: h.at + 5, full: 1 }, { at: h.at + 8, full: 0 }); t.gone = h.at + 10.5;
    h.stay(11, as("crouch")).stay(0, as("stand"));
    if (!k) c.cries.push({ at: up + 6, slot: h.slot, pool: "road_up" });
  });
  for (const g of c.groups) {
    const h = g.by, b = g.beasts[0], rig = g.unit.rig === undefined ? undefined : c.hands.get(g.unit.rig), to = out.get(b.slot)!;
    if (!h) continue;
    h.until(t1 - 22 - h.to(b, to) - h.to(b)).go(atHead(c.g, b), toward(atHead(c.g, b), b), 2, as("browse"));
    bring(c.g, g.beasts, h, rig, out);
  }
  if (fire && c.able.length) { const h = next(); h.until(t1 - 23).go({ x: f.x + 4, y: f.y + 16 }, "up", 4, as("dig")); fire.to = Math.min(fire.to, h.at - 1); }
  for (const h of c.people) if (h.at < t1 - 30) { const q = nth(pitch.seats, c.people.indexOf(h)); if (q) h.go(q, q.look, t1 - 26 - h.at, as("sup")); }
  getUp(c, out, t1 - 4);
  if (c.able[0]) c.cries.push({ at: t0 + 0.4, slot: c.able[0].slot, pool: "road_halt" }, { at: t1 - 0.5, slot: c.able[0].slot, pool: "road_off" });
  return done(c, { tents, fire, talk: { from: sup - 6, to: bed - 6, where: "fire" } });
}

/** Somewhere near to put a beast that there is no post for: by the wagon it came with, or where it is. */
function spare(c: Cast, by: { x: number; y: number }, n: number): Standing {
  for (const [dx, dy] of [[-16, 30], [20, 32], [-52, 16], [54, 18], [0, -30], [-44, -22], [46, -24], [-80, 4], [82, 6]].slice(n % 3)) if (c.g.free(by.x + dx, by.y + dy)) return { x: by.x + dx, y: by.y + dy, facing: dx < 0 ? "right" : "left" };
  return { x: by.x, y: by.y + 14, facing: "left" };
}
/** `h` leads the beasts back to where they go from, and puts them to. */
function bring(g: Ground, beasts: readonly Hand[], h: Hand, rig: Hand | undefined, out: ReadonlyMap<number, Standing>) {
  const at = h.at;
  for (const b of beasts) { const s = out.get(b.slot)!; b.at = Math.max(at, b.beats[b.beats.length - 1].at + 0.1); b.go(s, s.facing, 0, { state: "stand", loose: true }); }
  const s = besideFree(g, out.get(beasts[0].slot)!);
  h.go(s, s.facing, 3.4, as("browse"));
  for (const b of beasts) b.until(h.at - 1).stay(0, { state: "stand" });
  // (and the wagon is turned round to go the way they are going)
  if (rig) { const r = out.get(rig.slot)!, full = rig.beats[rig.beats.length - 1].full; rig.at = Math.max(rig.at, h.at - 3.4); rig.go(r, r.facing, 0, { full }); }
}

// ---------------------------------------------------------------- in a town or a village
/** What is done at a place, by how its id begins. */
const MANNERS: readonly (readonly [string, readonly FolkPose[]])[] = [
  ["stall.", ["browse", "browse", "pay", "browse"]], ["idle.board", ["read", "point", "read", "nod"]], ["idle.crown", ["drink", "stand", "drink"]], ["idle.lowwest", ["lean", "stretch"]],
  ["idle.well", ["stand", "drink", "stretch"]], ["seat.", ["eat", "sup", "sit", "sup"]], ["idle.hearth", ["warm", "stand"]],
];
const mannerAt = (id: string): readonly FolkPose[] => MANNERS.find(([p]) => id.startsWith(p))?.[1] ?? ["stand", "stretch", "stand"];

function town(c: Cast, s: StaySeg, def: StayDef, into: ReadonlyMap<number, Standing> | null, out: ReadonlyMap<number, Standing> | null): Scene {
  const { t0, t1, j, g } = c, own = !j.trip.strangers && j.trip.path[0].at === s.place, px = (p: readonly [number, number]) => ({ x: p[0], y: p[1] });
  const hour = (t: number) => (t / HOUR) % 24;
  const beds = g.spots(def.zone).filter((p) => p.id.startsWith("door.") && homeAt(def.zone, p.id)), inn = def.inn;
  /** In at whose door: their own, where they live; else the inn, or whoever takes them in. */
  const indoors = (h: Hand, n: number): { at: Standing; o: Partial<Beat> } | null => {
    if (inn && !own) { const p = g.spots(inn).find((q) => q.id === "idle.stairs"); if (p) return { at: { x: p.x, y: p.y, facing: p.facing }, o: { spot: p.id, room: inn, away: true } }; }
    const door = beds[Math.floor(hash01(own ? `${j.trip.id}/${h.slot}` : `${j.key}/${c.i}/${n}`, 31) * beds.length)], home = door && homeAt(def.zone, door.id), p = home && g.spots(home.id).find((q) => q.id === "door");
    return p ? { at: { x: p.x, y: p.y, facing: "up" }, o: { away: true } } : null;
  };
  const load = (leg: number) => j.trip.path[leg]?.load;
  const rigs = c.units.filter((u) => u.rig !== undefined && c.hands.has(u.rig)).map((u) => c.hands.get(u.rig!)!);
  /** Where the load comes out of and goes into: the yard, or the door nearest to the wagon. */
  const store = (r: Hand, k: number) => {
    if (def.goods) return { x: def.goods[0] + (k % 3) * 9, y: def.goods[1] };
    return g.spots(def.zone).filter((p) => p.id.startsWith("door.")).sort((p, q) => Math.hypot(p.x - r.x, p.y - r.y) - Math.hypot(q.x - r.x, q.y - r.y))[0];
  };
  /** An armful at a time between there and the wagon, and back: how often, and how long each takes. */
  const armfuls = (h: Hand, r: Hand, q: { x: number; y: number }, secs: number) => { const way = h.to(tail(r), q), each = 2 * way + 3; return { way, each, n: Math.max(1, Math.min(3, Math.floor(secs / each))) }; };
  /** ...and off it goes; `full`: when each was put down or taken up. */
  const carry = (h: Hand, k: number, on: boolean, secs: number, full: Map<Hand, number[]>) => {
    const r = rigs[k % rigs.length], at = tail(r), q = store(r, k);
    if (!q) return;
    const { n } = armfuls(h, r, q, secs), times = full.get(r) ?? [];
    full.set(r, times);
    for (let m = 0; m < n; m++) {
      if (on) { h.go(q, "up", 1.6, as("crouch")).go(at, toward(at, r), 1.4, as("crouch", { carry: true })); times.push(h.at); }
      else { h.go(at, toward(at, r), 1.6, as("crouch")); times.push(h.at); h.go(q, "up", 1.4, as("crouch", { carry: true })); }
    }
  };
  /** Thirds of a load on or off, as the armfuls come and go. */
  const shift = (r: Hand, times: number[], on: boolean) => times.sort((a, b) => a - b).forEach((t, k) => { r.at = Math.max(t, r.at); r.stay(0, { full: on ? Math.ceil((3 * (k + 1)) / times.length) : Math.floor((3 * (times.length - k - 1)) / times.length), parked: true }); });

  // ---- coming in
  if (into) {
    getDown(c);
    let n = berth(c.seed, j, c.i, "ties");
    for (const q of c.groups) {
      const h = q.by, rig = q.unit.rig === undefined ? undefined : c.hands.get(q.unit.rig);
      if (!h) continue;
      const b0 = besideFree(g, q.beasts[0]);
      h.go(b0, b0.facing, 2.6, as("browse"));
      rig?.until(h.at).stay(0, { full: rig.beats[0].full, parked: true });
      q.beasts.forEach((b, k) => {
        const tie = def.ties[n++], at: Standing = tie ? { ...px(tie), facing: k % 2 ? "left" : "right" } : spare(c, rig ?? b, n);
        b.until(h.at + k * 0.5).go(at, at.facing, 0, { state: "stand", loose: true });
        idle(c, b, t1);
      });
      const b = q.beasts[0], at = atHead(g, b);
      h.go(at, toward(at, b), 4, as("feed"));
    }
    for (const r of rigs) if (!r.beats[r.beats.length - 1].parked) r.until(t0 + 2).stay(0, { full: r.beats[0].full, parked: true });
    const full = new Map<Hand, number[]>();
    if (load(c.j.segs[c.i - 1]?.leg ?? 0) && rigs.length) { c.able.slice(0, 3).forEach((h, k) => carry(h, k, false, 120, full)); for (const [r, times] of full) shift(r, times, false); }
  }
  // ---- and then the time is theirs, until there is a wagon to be loaded and horses to be put to it
  const goods = !!out && !!load(s.leg) && rigs.length > 0;
  /** Where each has to be back, and by when: everything they have to do from then on is reckoned back from when they go. */
  const due = (h: Hand, k: number): { p: { x: number; y: number }; at: number } | null => {
    const home = out?.get(h.slot), q = c.groups.find((g) => g.by === h), b = q?.beasts[0], m = c.able.indexOf(h), r = goods && m >= 0 && m < 3 ? rigs[m % rigs.length] : undefined, door = r && store(r, m);
    if (!out || !home) return null;
    /** The beasts fetched and put to, from `p`. */
    const team = (p: { x: number; y: number }) => (b ? h.to(p, b) + h.to(b, out.get(b.slot)!) + 24 : 12 + k);
    if (r && door) { const a = armfuls(h, r, door, LOADING); return { p: door, at: t1 - team(tail(r)) - a.n * a.each + a.way }; }
    return b ? { p: b, at: t1 - team(b) - k } : { p: home, at: t1 - 12 - k };
  };
  const haunts = g.spots(def.zone).filter((p) => def.haunts.some((q) => p.id.startsWith(q)) && !p.id.endsWith(".keeper")), tables = inn ? g.spots(inn).filter((p) => p.id.startsWith("seat.")) : [];
  c.people.forEach((h, k) => {
    const goal = due(h, k), home = goal?.p, end = goal?.at ?? t1;
    const inside = indoors(h, k);
    for (let n = 0; h.at < end - 3; n++) {
      const t = h.at, hr = hour(t), r = c.roll(h.slot, 50 + n), back = home ? h.to(home) : 0;
      if (end - t < back + 6) { h.until(end - back); break; }
      // (home is home; and nobody is about in the small hours)
      if (s.last || hr >= INN.up || hr < INN.down || (own && hr >= 20) || (!inn && !own && r < 0.45)) {
        if (!inside || (home && t + h.to(inside.at) + h.to(inside.at, home) > end)) { h.stay(Math.min(20, end - back - t), as("lean")); continue; }
        const dark = hr >= 20 || hr < INN.down, morning = (Math.floor(t / DAY_SECONDS) + (hr >= 12 ? 1 : 0)) * DAY_SECONDS + (INN.down + r * 0.5) * HOUR, far = home ? h.to(inside.at, home) : 0;
        h.go(inside.at, inside.at.facing, 0, as("stand", inside.o));
        h.until(Math.max(h.at, Math.min(end - far, s.last ? end : dark ? morning : h.at + 40 + r * 60)));
        if (s.last) break;
        continue;
      }
      const at = inn && (hr >= INN.in || (hr > 11.6 && hr < 13.4 && r < 0.6)) ? tables : haunts, p = at[Math.floor(c.roll(h.slot, 51 + n * 3) * at.length)];
      if (!p) { h.stay(Math.min(20, end - t), as("lean")); continue; }
      const poses = mannerAt(p.id), stay = at === tables ? 40 + r * 50 : 20 + r * 26, o = { spot: p.id, or: p.id.split(".")[0] + ".", room: at === tables ? inn! : def.zone };
      h.go(p, p.facing, 0, as(poses[0], o));
      if (home && h.at + h.to(p, home) > end) { h.beats.pop(); h.x = h.beats[h.beats.length - 1].x; h.y = h.beats[h.beats.length - 1].y; h.at = Math.max(t, end - back); break; }
      const to = Math.min(h.at + stay, end - (home ? h.to(p, home) : 0));
      for (let m = 0; h.at < to - 1; m++) h.stay(Math.min(3.5 + c.roll(h.slot, 52 + n * 3 + m) * 5, to - h.at), as(poses[m % poses.length], o));
    }
  });
  // ---- going on
  if (out) {
    const full = new Map<Hand, number[]>();
    if (goods) {
      c.able.slice(0, 3).forEach((h, k) => {
        const g = due(h, c.people.indexOf(h));
        // (no time to walk there and back: somebody from the store has done it)
        if (!g || h.at + h.to(g.p) > g.at + 8) return;
        h.go(g.p, "up", 0, as("stand")).until(g.at);
        carry(h, k, true, LOADING, full);
      });
      for (const [r, times] of full) shift(r, times, true);
      for (const r of rigs) if (!full.has(r)) r.until(t1 - 20).stay(0, { full: 3, parked: true });
    }
    for (const q of c.groups) {
      const h = q.by, b = q.beasts[0], rig = q.unit.rig === undefined ? undefined : c.hands.get(q.unit.rig);
      if (!h) continue;
      const to = out.get(b.slot)!;
      h.until(t1 - 20 - h.to(b, to) - h.to(b)).go(atHead(g, b), toward(atHead(g, b), b), 1.6, as("browse"));
      bring(g, q.beasts, h, rig, out);
    }
    for (const r of rigs) if (r.beats[r.beats.length - 1].parked) { const q = out.get(r.slot)!; r.until(t1 - 8).go(q, q.facing, 0, { full: r.beats[r.beats.length - 1].full }); }
    graze(c, out, t0, t1 - 14);
    sitGolems(c, t0 + 2, t1 - 12);
    getUp(c, out, t1 - 5);
    if (c.able[0]) c.cries.push({ at: t1 - 0.5, slot: c.able[0].slot, pool: "road_off" });
  } else sitGolems(c, t0 + 2, t1);
  return done(c, { tents: [], fire: null, talk: null });
}
/** A beast at a post, by day and by night. */
function idle(c: Cast, b: Hand, t1: number) {
  for (let n = 0; b.at < t1 - 30; n++) {
    const hr = (b.at / HOUR) % 24, dark = hr >= 21 || hr < 5.5, r = c.roll(b.slot, 60 + n);
    b.stay(dark ? 60 + r * 90 : 14 + r * 30, { state: dark || r < 0.2 ? "rest" : r < 0.6 ? "graze" : "stand", loose: true });
  }
}

/** What a party does at its `i`-th segment, which is a stop. `lost`: who is not there any more. */
export function sceneOf(g: Ground, seed: number, j: Journey, i: number, lost: readonly number[]): Scene {
  const s = j.segs[i] as HaltSeg | StaySeg, into = g.stand("in"), out = g.stand("out"), M = j.party.members, from = into ?? out!;
  const loaded = !!j.trip.path[(into && s.kind === "stay" ? j.segs[i - 1]?.leg : s.leg) ?? 0]?.load && !!into;
  const def = s.kind === "stay" ? STAYS[s.place] : undefined;
  // (whoever is only now getting ready comes out of a door, and what they have led out of a stable)
  const doors = (zone: string, slot: number) => { const own = g.spots(zone).filter((p) => p.id.startsWith("door.") && homeAt(zone, p.id)); return own[Math.floor(hash01(`${j.trip.id}/${slot}`, 31) * own.length)]; };
  const atGrass = keepsAtHome(j.trip), left = !into && atGrass ? g.left() : null;
  const waking = (slot: number, at: Standing): [Standing, Partial<Beat>] => {
    const m = M[slot];
    if (m.is === "rig") return [left?.get(slot) ?? at, { full: 0, parked: true }];
    if (m.is === "golem") return [at, { parked: true }];
    const within = (room: string | undefined, id: string) => { const p = room && g.spots(room).find((q) => q.id === id); return p ? { x: p.x, y: p.y, facing: "down" as Facing } : null; };
    if (m.is === "beast") {
      // (what is kept in the open is standing there; anything else is led out of its stable)
      const p = !atGrass && within(def!.zone, def!.byre ?? "");
      return p ? [p, { state: "stand", loose: true, away: true }] : [left?.get(slot) ?? at, { state: "stand", loose: true }];
    }
    const own = !j.trip.strangers, door = own || !def!.inn ? doors(def!.zone, slot) : undefined, p = within(door ? homeAt(def!.zone, door.id)?.id : def!.inn, door ? "door" : "idle.stairs");
    return p ? [p, as("stand", { away: true })] : [at, as("stand")];
  };
  const c = castOf(g, seed, j, i, lost, from, into ? arriving(M, loaded) : waking);
  // (a cart that is kept at home has had its horse at grass beside it since it last came back)
  if (left) for (const q of c.groups) for (const b of q.beasts) idle(c, b, s.t1);
  if (s.kind === "halt") return s.night ? night(c, out!) : rest(c, pitchSeats(seed, j, i), out!);
  if (into && out && s.t1 - s.t0 < 100) return { ...rest(c, [], out), talk: null };
  return def ? town(c, s, def, into, out) : rest(c, [], out ?? into!);
}
function pitchSeats(seed: number, j: Journey, i: number): Standing[] {
  const { pitch, rank } = pitchFor(seed, j, i), seats = pitch.seats.map((q) => ({ x: q.x, y: q.y, facing: q.look }));
  return rank % 2 ? seats.reverse() : seats;
}
