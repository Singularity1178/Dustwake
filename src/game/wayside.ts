// What stands beside the roads for whoever travels them (a pure, deterministic builder step: no DOM, stable ids).
//
//   halts       every five or six minutes' walk, a bit of ground off the road where people stop for the night: a ring of
//               blackened stones, logs to sit on, a post to tie a horse to. Cold and empty until somebody is there
//               (sim/travel.ts lights the fire and pitches the tents). A PITCH is one party's camp; a halt is one to three
//               of them. Every third halt is a stage: it has a trough and a stone as well.
//   wayhouses   a journey to a place that is not built yet has to stop somewhere: one on each plot (world/roads.ts:
//               RoadEnd). They are stand-ins and go with the plot when the place is built (docs/world/kingdom.md).
//   gatehouses  across each of the three roads out of the Empire, where the country beyond begins.
//
// Out in the Empire the halts are found: wherever the ground is open beside the road. In the home land, which is full of
// things, they are put by hand (HOME). Nothing here can be gathered, on purpose: a source of anything out there would be
// work the golem could be sent to (kingdom.ts).
// Docs: docs/sim/travel.md.
import { PLOTS, plotRect } from "./content/kingdom";
import { OVERWORLD_W } from "./content/places";
import { propDef } from "./content/props";
import { FS, T, TS } from "./content/tiles";
import { hash2 } from "./core/rng";
import { kingdomLand } from "./kingdom";
import { vnoise } from "./surface";
import { along, isRoadFS, nearestAlong, roadNet, type Pt, type RoadEdge } from "./world/roads";
import type { AreaData, PropDef } from "./map";

/** What the ids of everything here begin with. (`way/` is the old west road's own: wildland.ts.) */
export const WAYSIDE = "wayside/";

export type Look = "down" | "up" | "left" | "right";
export interface Place extends Pt { look: Look }
export interface Pitch {
  /** Its things' ids begin with it. */
  id: string;
  /** The road it is by, how far along that, and how far off the middle of it a wagon stands (px; right of the way the road is drawn is positive). */
  edge: string; u: number; off: number;
  /** The fire. */
  x: number; y: number;
  fire: string;
  seats: Place[]; tents: Pt[]; beds: Pt[]; ties: Place[];
}
export interface Halt { id: string; edge: string; u: number; stage: boolean; pitches: Pitch[] }

/** How far off the middle of the road a wagon stands, and how far off it the fire is (px). */
export const STAND_OFF = 54, FIRE_OFF = 142;
/** From this far either side of a halt whoever is stopping there has begun to pull off the road; this near, they are on the stand (px). */
const PULL = 150, STAND = 56;
/** How much of the way over to the stand somebody is, `s` px along the road from it. */
export function pullIn(s: number): number {
  const k = Math.max(0, Math.min(1, (PULL - Math.abs(s)) / (PULL - STAND)));
  return k * k * (3 - 2 * k);
}

// A camp's places, from its fire (px). The logs are at the first two seats.
const SEATS: readonly (readonly [number, number, Look])[] = [[-30, 13, "right"], [30, 13, "left"], [-17, -14, "down"], [17, -14, "down"], [-13, 27, "up"], [13, 27, "up"], [-43, -3, "right"], [43, -3, "left"]];
const TENTS: readonly (readonly [number, number])[] = [[-24, -50], [24, -50], [-66, -30], [66, -30], [-72, 10], [72, 10]];
const BEDS: readonly (readonly [number, number])[] = [[-36, 44], [36, 44], [-58, 34], [58, 34], [-14, 52], [14, 52]];
const TIES: readonly (readonly [number, number])[] = [[104, -6], [104, 18], [104, 42], [140, -6], [140, 18], [140, 42]];
/** A tent or a horse needs to be this far from the middle of the road (px): off the stand and everything that draws up on it. */
const OFF_ROAD = 88;
/** Nothing put down here is nearer than this to the middle of any road: a wagon goes by (px). A camp's fire is further, and has as much as this to the next camp's. */
const BY_ROAD = 44, CAMP_ROAD = 130, CAMPS_APART = 290;

/**
 * Stopping places in the home land, by hand: where the fire is, in overworld tiles. What the country grows is cleared from
 * them, but nothing of the old strip is ever moved: `stays` is what of it stands there, and a place on top of it is left out.
 */
const HOME: readonly { id: string; stage: boolean; fires: readonly (readonly [number, number])[]; stays?: readonly (readonly [number, number])[] }[] = [
  // outside the East Gate, where the track to the ruins leaves the Throne Road: whoever will not pay for a bed in Westwake
  { id: "eastgate", stage: true, fires: [[1991.4, 1151.75]], stays: [[1989.3, 1150], [1993.8, 1149.9], [1993.5, 1148], [1992.5, 1155], [1999.3, 1149.9]] },
  { id: "honey", stage: false, fires: [[1973.2, 1071.5], [1990.9, 1069]] },
  { id: "brook", stage: false, fires: [[1990.9, 1276.5], [1973.2, 1292]] },
  { id: "downs", stage: false, fires: [[1829, 1169.6], [1826, 1151.4]], stays: [[1837.3, 1169]] },
];
/** One halt to this many tiles of road, and none this near a plot. */
const EVERY = 84, CLEAR_OF_PLOTS = 26;

const pitchOn = (id: string, e: RoadEdge, u: number, side: 1 | -1, free: (x: number, y: number, half: number) => boolean, at?: Pt): Pitch => {
  const p = along(e.rail, u), nx = -p.dy * side, ny = p.dx * side, x = Math.round(at?.x ?? p.x + nx * FIRE_OFF), y = Math.round(at?.y ?? p.y + ny * FIRE_OFF);
  /** How far off the middle of the road a place lies. */
  const off = (dx: number, dy: number) => (x + dx - p.x) * nx + (y + dy - p.y) * ny;
  const ok = (dx: number, dy: number, half: number) => off(dx, dy) >= OFF_ROAD && free(x + dx, y + dy, half);
  const flank = TIES.filter(([dx, dy]) => ok(dx, dy, 12)).length >= TIES.filter(([dx, dy]) => ok(-dx, dy, 12)).length ? 1 : -1;
  return {
    id, edge: e.id, u, off: STAND_OFF * side, x, y, fire: `${id}/fire`,
    seats: SEATS.filter(([dx, dy]) => free(x + dx, y + dy, 8)).map(([dx, dy, look]) => ({ x: x + dx, y: y + dy, look })),
    tents: TENTS.filter(([dx, dy]) => ok(dx, dy, 20)).map(([dx, dy]) => ({ x: x + dx, y: y + dy })),
    beds: BEDS.filter(([dx, dy]) => free(x + dx, y + dy, 8)).map(([dx, dy]) => ({ x: x + dx, y: y + dy })),
    ties: TIES.filter(([dx, dy]) => ok(dx * flank, dy, 12)).map(([dx, dy]) => ({ x: x + dx * flank, y: y + dy, look: flank > 0 ? "left" : "right" })),
  };
};

function findHalts(): Halt[] {
  const land = kingdomLand(), net = roadNet(), W = OVERWORLD_W, out: Halt[] = [];
  const written = new Set<number>();
  for (const d of land.labels) for (let y = Math.floor(d.y / TS) - 1; y <= Math.floor((d.y + 5 * d.w!) / TS) + 1; y++) for (let x = Math.floor(d.x / TS) - 1; x <= Math.floor((d.x + 3 * d.w!) / TS) + 1; x++) written.add(y * W + x);
  const open = (x: number, y: number) => { const i = Math.floor(y / TS) * W + Math.floor(x / TS); return land.grid[i] === T.FLOOR && !isRoadFS(land.style[i]) && !written.has(i); };
  const plots = PLOTS.map(plotRect);
  const inTown = (p: Pt) => plots.some((r) => p.x / TS > r.x - CLEAR_OF_PLOTS && p.x / TS < r.x + r.w + CLEAR_OF_PLOTS && p.y / TS > r.y - CLEAR_OF_PLOTS && p.y / TS < r.y + r.h + CLEAR_OF_PLOTS);
  const highway = net.edges.filter((e) => e.cls === "throne" || e.cls === "paved" || e.cls === "gravel");
  // ---- by hand
  for (const h of HOME) {
    const pitches = h.fires.map(([tx, ty], k) => {
      const f = { x: tx * TS, y: ty * TS }, on = net.edges.filter((e) => e.road === "throne_home" || e.road === "high").map((e) => ({ e, ...nearestAlong(e.rail, f) })).sort((a, b) => a.d - b.d)[0], p = along(on.e.rail, on.u);
      return pitchOn(`${WAYSIDE}${h.id}.${k + 1}`, on.e, on.u, (f.x - p.x) * -p.dy + (f.y - p.y) * p.dx > 0 ? 1 : -1, (x, y) => !h.stays?.some(([sx, sy]) => Math.abs(x - sx * TS) < 16 && y - sy * TS > -14 && y - sy * TS < 12), f);
    });
    out.push({ id: `${WAYSIDE}${h.id}`, edge: pitches[0].edge, u: pitches[0].u, stage: h.stage, pitches });
  }
  // ---- found: the whole of a camp on open ground, and room to pull in and out of it
  const fits = (e: RoadEdge, u: number, side: 1 | -1) => {
    const p = along(e.rail, u), nx = -p.dy * side, ny = p.dx * side, fx = p.x + nx * FIRE_OFF, fy = p.y + ny * FIRE_OFF;
    for (let y = -72; y <= 64; y += 12) for (let x = -92; x <= 92; x += 12) if (!open(fx + x, fy + y) && (fx + x - p.x) * nx + (fy + y - p.y) * ny > 30) return false;
    for (let s = -PULL; s <= PULL; s += 8) { const q = along(e.rail, u + s), o = STAND_OFF * side * pullIn(s); for (const m of [-14, 0, 14]) { const i = Math.floor((q.y + q.dx * (o + m)) / TS) * W + Math.floor((q.x - q.dy * (o + m)) / TS); if (land.grid[i] !== T.FLOOR) return false; } }
    return true;
  };
  // (where two roads run side by side there is one camp between them, not one on top of the other)
  const others = (e: RoadEdge, p: Pt, r: number) => net.edges.filter((o) => o !== e && nearestAlong(o.rail, p).d < r);
  const fireAt = (e: RoadEdge, u: number, side: 1 | -1): Pt => { const p = along(e.rail, u); return { x: p.x - p.dy * side * FIRE_OFF, y: p.y + p.dx * side * FIRE_OFF }; };
  let count = 0;
  for (const e of highway) {
    if (e.road === "throne_home") continue;
    const tiles = e.rail.len / TS, n = Math.max(1, Math.round(tiles / EVERY));
    for (let k = 0; k < n; k++) {
      const mid = (k + 0.5) * e.rail.len / n, id = `${WAYSIDE}${e.id}.${k + 1}`, pitches: Pitch[] = [];
      const stage = count % 3 === 1, want = stage ? 3 : 2;
      for (let d = 0; d <= 30 && pitches.length < want; d += 3) for (const m of d ? [1, -1] : [1]) for (const side of hash2(count, k, 811) < 0.5 ? [1, -1] as const : [-1, 1] as const) {
        const u = mid + d * m * TS, f = fireAt(e, u, side);
        if (pitches.length >= want || u < PULL + 8 || u > e.rail.len - PULL - 8 || inTown(along(e.rail, u))) continue;
        if ([...out.flatMap((h) => h.pitches), ...pitches].some((q) => Math.hypot(q.x - f.x, q.y - f.y) < CAMPS_APART) || !fits(e, u, side)) continue;
        // (its own road too, which may come round a bend to it)
        const near = [e, ...others(e, f, CAMPS_APART)];
        if (near.some((o) => nearestAlong(o.rail, f).d < CAMP_ROAD)) continue;
        pitches.push(pitchOn(`${id}.${pitches.length + 1}`, e, u, side, (x, y, half) => [-half, 0, half].every((o) => open(x + o, y + 2) && open(x + o, y - 10)) && near.every((o) => nearestAlong(o.rail, { x, y }).d >= BY_ROAD)));
      }
      if (!pitches.length) continue;
      count++;
      out.push({ id, edge: e.id, u: pitches[0].u, stage, pitches });
    }
  }
  return out;
}
let found: Halt[] | null = null;
/** Every halt on the Empire's roads. */
export const halts = (): readonly Halt[] => (found ??= findHalts());

// ---------------------------------------------------------------- on the ground
/** What the country grows, and the marks of it: cleared from a pitch (the rule goblinCamp.ts goes by). */
const COUNTRY = /^(northland|southland|westland|eastland|wolds)\//;
const GROWTH = new Set(["shade", "roots", "leaves", "tuft", "flowers", "wildflowers", "mosspatch", "weeds", "puddle"]);

/** Lay the halts, the wayhouses and the gatehouses on the finished overworld. */
export function layWayside(d: AreaData): AreaData {
  const all = halts().flatMap((h) => h.pitches.map((p) => ({ h, p })));
  clear(d, all.filter(({ h }) => HOME.some((o) => `${WAYSIDE}${o.id}` === h.id)).map(({ p }) => p));
  for (const { h, p } of all) pitch(d, h, p);
  const put = (kind: string, id: string, x: number, y: number, o: Partial<PropDef> = {}) => {
    d.props.push({ v: 0, ...o, id, kind, x, y });
    const L = propDef(kind).light;
    if (L?.when === "always") d.lights.push({ x: x + L.dx, y: y + L.dy, rad: L.rad, col: L.col, int: L.int, flick: L.flick, owner: id });
  };
  for (const e of roadNet().ends.values()) {
    const id = `${WAYSIDE}${e.place}`, inn = e.kind === "house";
    put(inn ? "wayhouse" : "roadgate", id, e.x, e.y, { v: e.mouth === "north" ? 1 : 0 });
    // (the dark inside its mouth lies on the ground, under whoever goes in)
    if (e.mouth === "south") put("waymouth", `${id}/in`, e.x, e.y);
    if (!inn) continue;
    // (either side of its front, whichever no road goes by, the way in included)
    const near = roadNet().edges.filter((r) => nearestAlong(r.rail, e).d < 200), sides = [-1, 1].filter((s) => [4, 22].every((y) => near.every((r) => nearestAlong(r.rail, { x: e.x + 64 * s, y: e.y + y }).d >= BY_ROAD - 8)));
    if (sides[0]) { put("trough", `${id}/trough`, e.x + 64 * sides[0], e.y + 6); put("hitchpost", `${id}/post`, e.x + 64 * sides[0], e.y + 22); }
    if (sides[1]) put("haybale", `${id}/hay`, e.x + 62 * sides[1], e.y + 4);
    for (let y = -1; y < 4; y++) for (let x = -4; x < 4; x++) { const i = (e.y / TS + y) * d.w + e.x / TS + x; if (d.grid[i] === T.FLOOR && d.style[i] !== FS.ROAD) d.style[i] = Math.abs(x + 0.5) < 2 || y < 1 ? FS.EARTH : vnoise(x + e.x, y + e.y, 3, 821) < 0.6 ? FS.DIRT : d.style[i]; }
  }
  return d;
}

/** Take the growth off the ground of the pitches in the home land. */
function clear(d: AreaData, pitches: readonly Pitch[]) {
  const net = roadNet();
  const on = pitches.map((p) => ({ p, road: along(net.edges.find((e) => e.id === p.edge)!.rail, p.u) }));
  const inside = (x: number, y: number, pad: number) => on.some(({ p, road }) => {
    // (the camp, ragged at the edge; and the strip of verge a wagon pulls in along)
    const edge = 0.9 + 0.3 * vnoise(Math.floor(x / TS), Math.floor(y / TS), 4, 823) + pad;
    if (Math.hypot((x - p.x) / 100, (y - p.y + 6) / 76) < edge) return true;
    if (p.ties.some((t) => Math.abs(x - t.x) < 26 && Math.abs(y - t.y + 6) < 20)) return true;
    const s = (x - road.x) * road.dx + (y - road.y) * road.dy, o = ((x - road.x) * -road.dy + (y - road.y) * road.dx) * Math.sign(p.off);
    return Math.abs(s) < PULL && o > 0 && o < STAND_OFF + 26;
  });
  d.props = d.props.filter((p) => !COUNTRY.test(p.id) || !inside(p.x, p.y, 0));
  d.decals = d.decals.filter((c) => !GROWTH.has(c.kind) || !inside(c.x, c.y, 0));
}

function pitch(d: AreaData, h: Halt, p: Pitch) {
  const e = roadNet().edges.find((q) => q.id === p.edge)!, last = p === h.pitches[h.pitches.length - 1];
  // ---- the ground: bare by the fire, trodden round it, and worn where wagons have stood
  for (let ty = Math.floor((p.y - 90) / TS); ty <= Math.floor((p.y + 74) / TS); ty++) for (let tx = Math.floor((p.x - 110) / TS); tx <= Math.floor((p.x + 110) / TS); tx++) {
    const i = ty * d.w + tx, r = Math.hypot((tx * TS + 8 - p.x) / 1.25, ty * TS + 8 - p.y), n = vnoise(tx, ty, 3, 825);
    if (d.grid[i] !== T.FLOOR || d.style[i] === FS.ROAD || d.style[i] === FS.WOOD) continue;
    if (r < 22 + 14 * n) d.style[i] = FS.EARTH; else if (r < 36 + 34 * n) d.style[i] = FS.DIRT;
  }
  for (let s = -PULL; s <= PULL; s += 8) for (let o = 24; o <= STAND_OFF + 14; o += 8) {
    const q = along(e.rail, p.u + s), k = o * Math.sign(p.off), tx = Math.floor((q.x - q.dy * k) / TS), ty = Math.floor((q.y + q.dx * k) / TS), i = ty * d.w + tx;
    if (d.grid[i] === T.FLOOR && d.style[i] !== FS.ROAD && d.style[i] !== FS.WOOD && vnoise(tx, ty, 3, 827) < 0.85 * pullIn(s * 1.15)) d.style[i] = FS.DIRT;
  }
  // ---- what stands there
  const put = (kind: string, name: string, x: number, y: number, v = 0) => { const q: PropDef = { id: `${p.id}/${name}`, kind, x: Math.round(x), y: Math.round(y), v }; d.props.push(q); return q; };
  const fire = put("haltfire", "fire", p.x, p.y), L = propDef(fire.kind).light!;
  d.lights.push({ x: p.x + L.dx, y: p.y + L.dy, rad: L.rad, col: L.col, int: L.int, flick: L.flick, owner: fire.id });
  d.decals.push({ kind: "scorch", x: p.x, y: p.y - 2, v: 0, w: 30, h: 16 });
  for (const [k, s] of p.seats.slice(0, 2).entries()) put("seatlog", `log.${k + 1}`, s.x, s.y - 1);
  const tie = p.ties[0];
  if (tie) put("hitchpost", "post", tie.x, tie.y - 11);
  if (!h.stage || !last) return;
  // (the stone is by the road, and the trough on the near side of the camp: the two things a stranger looks for)
  const side = Math.sign(p.off), at = (s: number, o: number) => { const q = along(e.rail, p.u + s); return { x: q.x - q.dy * o * side, y: q.y + q.dx * o * side }; };
  const stone = at(-PULL - 4, 44);
  if (d.grid[Math.floor(stone.y / TS) * d.w + Math.floor(stone.x / TS)] === T.FLOOR) put("haltstone", "stone", stone.x, stone.y);
  const dry = ([dx, dy]: readonly [number, number]) => { const x = p.x + dx, y = p.y + dy, i = Math.floor((y - 3) / TS) * d.w; return [-12, 0, 12].every((o) => d.grid[i + Math.floor((x + o) / TS)] === T.FLOOR) && nearestAlong(e.rail, { x, y }, p.u - 300, p.u + 300).d >= OFF_ROAD; };
  const flank = tie ? Math.sign(tie.x - p.x) : 1, by = ([[-66, 46], [-104, 22], [-104, -12], [66, 46]] as const).map(([x, y]) => [x * flank, y] as const).find(dry);
  if (by) put("trough", "trough", p.x + by[0], p.y + by[1]);
}
