// Goblin camps set down on the finished overworld (a pure, deterministic builder step: no DOM, stable ids).
//
// A camp is not a site of its own in the compositor's sense (overworld.ts): it lies inside country that is already laid
// out, so it is pitched afterwards, the way the villages' lanes are cut (wildland.ts: finishLand). Trees and bushes go
// from the clearing, the ground is trodden bare towards the fire, and what the goblins live in is stood round it. The
// ground becomes a zone of its own, which comes before the country's in the list, so that it is the one found there
// (world/zones.ts), and wakes whole when the golem nears it.
//
// LAYOUT. Everything is said as (angle, distance) from the fire, the angle measured from the way in, so one builder pitches
// any camp whichever way it faces: the boss at the back, hovels down the sides, and to the front the stakes, the lookouts
// and a line of bones on string that nobody walks through quietly.
import { propDef } from "./content/props";
import { COUNTRY_ORIGIN } from "./content/places";
import { FS, T, TS } from "./content/tiles";
import { WILD_SITES, siteApproach, siteCentre, siteCrew, siteRect, type WildSite } from "./content/wildSites";
import { TRIBES } from "./content/goblins";
import { hash2 } from "./core/rng";
import { vnoise } from "./surface";
import type { AreaData, PropDef, Spot } from "./map";

/** What the country grows that nobody would pitch a hovel among. */
const COUNTRY = /^(northland|southland|westland|eastland|wolds)\//;
const GROWTH = new Set(["shade", "roots", "leaves", "tuft", "flowers", "wildflowers", "mosspatch", "weeds", "puddle"]);

export function pitchCamps(d: AreaData): AreaData {
  for (const s of WILD_SITES) if (s.kind === "goblin_camp") pitch(d, s);
  return d;
}

function pitch(d: AreaData, s: WildSite) {
  const C = siteCentre(s), rect = siteRect(s), way = siteApproach(s), R = s.radius * TS, tint = TRIBES[s.tribe].banner;
  const cx = COUNTRY_ORIGIN.x + s.at[0], cy = COUNTRY_ORIGIN.y + s.at[1], seed = s.at[0] * 7 + s.at[1] * 13;
  /** A point `deg` round from the way in, `r` px from the fire. */
  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
    return { x: C.x + (way.x * c - way.y * n) * r, y: C.y + (way.x * n + way.y * c) * r * 0.92 };
  };
  /** How far the clearing reaches at a tile: ragged, not a circle. */
  const edge = (tx: number, ty: number) => s.radius - 1.5 + 2.4 * vnoise(tx, ty, 4, 611);
  const away = (tx: number, ty: number) => Math.hypot(tx - cx, (ty - cy) / 0.92);

  // ---- the clearing
  const cleared = (x: number, y: number, pad = 0) => { const tx = Math.floor(x / TS), ty = Math.floor((y - 1) / TS); return away(tx, ty) < edge(tx, ty) + pad; };
  d.props = d.props.filter((p) => !COUNTRY.test(p.id) || !cleared(p.x, p.y));
  d.decals = d.decals.filter((c) => !GROWTH.has(c.kind) || !cleared(c.x, c.y, 0.5));
  for (let ty = rect.y; ty < rect.y + rect.h; ty++) for (let tx = rect.x; tx < rect.x + rect.w; tx++) {
    const i = ty * d.w + tx, r = away(tx, ty), k = r / edge(tx, ty), n = vnoise(tx, ty, 3, 613);
    if (k > 1.05) continue;
    d.grid[i] = d.plan[i] = T.FLOOR;
    if (k < 0.42 + 0.2 * n) d.style[i] = FS.EARTH;
    else if (k < 0.74 + 0.4 * n) d.style[i] = FS.DIRT;
  }

  // ---- what stands in it. Nothing blocking is set down without a free tile all round, so no corner of it can be shut off.
  const occ = new Set<number>(), key = (tx: number, ty: number) => ty * d.w + tx;
  const foot = (kind: string, x: number, y: number) => {
    const b = propDef(kind).box;
    return b ? { x0: Math.floor((x - b[0] / 2) / TS), x1: Math.floor((x + b[0] / 2 - 0.01) / TS), y0: Math.floor((y - b[1]) / TS), y1: Math.floor((y - 0.01) / TS) } : null;
  };
  const fill = (kind: string, x: number, y: number) => { const f = foot(kind, x, y); if (f) for (let ty = f.y0; ty <= f.y1; ty++) for (let tx = f.x0; tx <= f.x1; tx++) occ.add(key(tx, ty)); };
  const reach = R + 34 * TS;
  for (const p of d.props) if (Math.abs(p.x - C.x) < reach && Math.abs(p.y - C.y) < reach) fill(p.kind, p.x, p.y);
  const fits = (kind: string, x: number, y: number) => {
    const f = foot(kind, x, y) ?? { x0: Math.floor(x / TS), x1: Math.floor(x / TS), y0: Math.floor((y - 1) / TS), y1: Math.floor((y - 1) / TS) };
    const pad = propDef(kind).box ? 1 : 0;
    for (let ty = f.y0 - pad; ty <= f.y1 + pad; ty++) for (let tx = f.x0 - pad; tx <= f.x1 + pad; tx++) if (d.grid[key(tx, ty)] !== T.FLOOR || occ.has(key(tx, ty))) return false;
    return true;
  };
  const made = new Map<string, number>();
  const put = (kind: string, p: { x: number; y: number }, o: Partial<PropDef> = {}, slack = 40): PropDef | null => {
    for (let r = 0; r <= slack; r += 4) for (const [dx, dy] of r ? [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]] : [[0, 0]]) {
      const x = Math.round(p.x + dx), y = Math.round(p.y + dy);
      if (!fits(kind, x, y)) continue;
      const n = (made.get(kind) ?? 0) + 1; made.set(kind, n);
      const made1: PropDef = { v: 0, ...o, id: `${s.id}/${kind}.${n}`, kind, x, y };
      d.props.push(made1); fill(kind, x, y);
      const L = propDef(kind).light;
      if (L && (L.when === "always" || made1.lit)) d.lights.push({ x: x + L.dx, y: y + L.dy, rad: L.rad, col: L.col, int: L.int, flick: L.flick, owner: made1.id });
      return made1;
    }
    return null;
  };
  const crew = siteCrew(s), big = s.radius >= 12;
  const H = (k: number, salt: number) => hash2(k, seed, 617 + salt);

  put("goblin_fire", C, { lit: true });
  d.decals.push({ kind: "scorch", x: C.x, y: C.y - 2, v: 0, w: 34, h: 20 });
  put("goblin_hall", at(180, R * 0.6), { v: tint });
  put("goblin_totem", at(180 - (big ? 26 : 38), R * 0.42), { v: tint });
  const hoard = put("goblin_hoard", at(180 + (big ? 24 : 36), R * 0.62));
  put("goblin_pen", at(big ? -118 : -112, R * 0.66));
  put("goblin_racks", at(big ? 112 : 104, R * 0.4));
  // hovels down both sides, a burrow among them where the ground is dug
  const homes: PropDef[] = [];
  const side = big ? [58, 84, 110, 138, -52, -80, -146] : [66, 118, -62];
  side.forEach((deg, i) => { const h = put(i % 3 === 2 ? "goblin_burrow" : "goblin_tent", at(deg, R * (0.66 + 0.08 * H(i, 1))), { v: Math.floor(H(i, 2) * 3) }); if (h) homes.push(h); });
  // the front: stakes either side of the way in, and a perch behind each
  for (const m of [-1, 1]) {
    put("goblin_stakes", at(m * 24, R * 0.93)); if (big) put("goblin_stakes", at(m * 42, R * 0.93));
    put("goblin_perch", at(m * (big ? 33 : 34), R * 0.74), { v: m < 0 ? 0 : 1 });
  }
  put("seatlog", at(70, 42)); put("seatlog", at(-80, 44));

  // ---- where they sleep: a heap of rags and bracken each, by the hovels
  const spots: Spot[] = [];
  const spot = (id: string, kind: Spot["kind"], x: number, y: number, facing: Spot["facing"]) => { spots.push({ id, kind, x: Math.round(x), y: Math.round(y), facing, zone: s.id }); };
  const facing = (x: number, y: number, tx: number, ty: number): Spot["facing"] => (Math.abs(tx - x) > Math.abs(ty - y) ? (tx > x ? "right" : "left") : ty > y ? "down" : "up");
  const beds: PropDef[] = [];
  for (let i = 0; beds.length < crew && i < crew * 4; i++) {
    const h = homes[i % homes.length], k = Math.floor(i / homes.length), out = Math.atan2(C.y - h.y, C.x - h.x) + (k % 2 ? 1 : -1) * (0.5 + 0.55 * (k >> 1));
    const b = put("goblin_nest", { x: h.x + Math.cos(out) * 34, y: h.y + 6 + Math.sin(out) * 30 }, { v: Math.floor(H(i, 3) * 4) }, 24);
    if (!b) continue;
    // (a nest is flat, but nobody lies down on top of anybody else)
    for (const [tx, ty] of [[0, 0], [0, -1]]) occ.add(key(Math.floor(b.x / TS) + tx, Math.floor((b.y - 1) / TS) + ty));
    beds.push(b); spot(`bed.${beds.length}`, "bed", b.x, b.y + 2, "down");
  }

  // ---- standing places: the nearest free tile, with nothing solid beside it
  const taken = new Set<number>();
  const stand = (id: string, kind: Spot["kind"], p: { x: number; y: number }, look?: Spot["facing"], far = 5) => {
    const tx = Math.floor(p.x / TS), ty = Math.floor(p.y / TS);
    for (let r = 0; r <= far; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = tx + dx, y = ty + dy;
      if (taken.has(key(x, y)) || ![-1, 0, 1].every((i) => d.grid[key(x + i, y)] === T.FLOOR && !occ.has(key(x + i, y))) || occ.has(key(x, y - 1))) continue;
      taken.add(key(x, y));
      const X = x * TS + 8, Y = y * TS + 12;
      spot(id, kind, X, Y, look ?? facing(X, Y, C.x, C.y));
      return;
    }
  };
  for (let i = 0; i < crew + 2; i++) { const ring = i % 2, n = Math.ceil((crew + 2) / 2); stand(`camp.${i + 1}`, "camp", at(360 * ((i >> 1) + ring * 0.5) / n, ring ? 64 : 42)); }
  // the lookouts' places, by the perches and looking out along the way in
  const out = facing(0, 0, way.x, way.y);
  [-30, 30, ...(big ? [-62, 62] : [])].forEach((deg, i) => stand(`post.${i + 1}`, "post", at(deg, R * 0.88), out));
  // the hunting and the gathering nearest home, all round
  const grounds = big ? 10 : 7;
  for (let i = 0; i < grounds; i++) {
    stand(`hunt.${i + 1}`, "hunt", at(360 * i / grounds + 12, R + 40));
    stand(`forage.${i + 1}`, "forage", at(360 * (i + 0.5) / grounds + 12, R + 24));
  }
  (d.spots ??= []).push(...spots);

  // ---- the alarm: bones and tin on a string, across the front and here and there round the rest. There are gaps.
  for (const deg of big ? [-34, -12, 14, 38, 74, -78, 150, -150] : [-26, 4, 34, 92, -96]) put("goblin_rattle", at(deg, R + 26 + 10 * H(deg, 4)), { v: Math.abs(deg) % 2 });
  // ---- what is lying about
  for (let i = 0; i < (big ? 9 : 5); i++) put("goblin_bones", at(360 * H(i, 5), R * (0.3 + 0.6 * H(i, 6))), { v: i % 3 }, 16);
  // ---- signs on the way in, for whoever has the sense to read them: outside the camp's own ground
  [[8, -6], [15, 7], [23, -3]].forEach(([far, off], i) => { put("goblin_marker", at(off * 2.2, R + far * TS), { v: i }); put(i === 1 ? "goblin_snare" : "goblin_bones", at(off * 2.2 + 9, R + (far + 2) * TS), { v: i }); });
  // bushes and saplings left standing round it: it is not seen until it is close
  for (let i = 0; i < s.radius * 7; i++) {
    const deg = 360 * H(i, 7), front = Math.abs(((deg + 180) % 360) - 180) < 38;
    if (!front) put(H(i, 8) < 0.55 ? "bush" : "tree", at(deg, R + 6 + 64 * H(i, 9)), { v: Math.floor(H(i, 10) * 3) }, 0);
  }
  // ---- the pick of what they have carried off, by the heap it came from
  if (hoard) {
    const goods = TRIBES[s.tribe].hoard;
    goods.forEach(([item, n], i) => {
      const a = (Math.PI * (i + 0.5)) / goods.length;
      d.loose.push({ id: `${s.id}/loot.${i + 1}`, item, n, x: Math.round(hoard.x + Math.cos(a) * 26), y: Math.round(hoard.y + 5 + Math.sin(a) * 9) });
    });
  }

  const front = at(0, R + 20);
  d.zones!.splice(Math.max(0, d.zones!.findIndex((z) => z.id === "northland")), 0, {
    id: s.id, name: s.name, label: s.name, kind: "wild", wake: "whole", ids: `${s.id}/`,
    ...rect, ox: rect.x * TS, oy: rect.y * TS, anchor: { x: Math.round(front.x), y: Math.round(front.y) },
  });
}
