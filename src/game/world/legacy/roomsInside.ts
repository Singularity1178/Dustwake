// v62: every room is inside its building, on the surface (docs/world/buildings.md). Until v61 a house was a solid block
// with a door to an area of its own; Westwake, the west road and the villages were laid afresh for it. This takes a v61
// save's word for where things are and says where that is now. It reads only what is frozen here and in v61.ts and v62.ts.
//
//   in a room      the same place in the same room, which is smaller: a tenth of the way along is a tenth of the way along.
//   by a building  as far from the same side of the same building.
//   on the west road, the High Street, the square: as far along it.
//   anywhere else: where it was. (Nothing else on the surface moved.)
//
// That is where a thing would like to be; whether there is room for it there only the ground itself can say, once it is
// laid (world/resettle.ts). So whatever the player had built or left there waits in `resettle` until then.
import { V61_HOUSES, V61_REMADE, V61_ROOMS, V61_SITES } from "./v61";
import { V62_HOUSES } from "./v62";
import { rleDecode } from "../rle";

const SURFACE = "surface", TS = 16, W = 3136;
/** How far below eye level the fittings of a north wall hang (px above the floor). */
const HUNG = 6;
/** Sites whose props have the names of others now: what a save says of those by name is about things that are gone. */
const RENAMED = ["westwake/", "bracken/", "dale/", "marshend/"];
const GROWING = ["sprout", "youngtree"];

type Quad = readonly [number, number, number, number];
interface Room { was: Quad; now: Quad }
const HOUSE = new Map(V62_HOUSES.map((r) => [`${r[0]}/${r[1]}`, r]));
/** The floor of each room: in the tiles of the area it was, and on the surface. */
const ROOMS = new Map<string, Room>(V61_ROOMS.map(([area, zone, building, x, y, w, h]) => {
  const n = HOUSE.get(`${zone}/${building}`)!;
  return [area, { was: [x, y, w, h], now: [n[2] + 1, n[3] + 1, n[4] - 2, n[5] - 2] }];
}));
/** v61's areas that are rooms now. */
export const V61_ROOM_IDS: ReadonlySet<string> = new Set(ROOMS.keys());

const within = ([x, y, w, h]: Quad, tx: number, ty: number) => tx >= x && ty >= y && tx < x + w && ty < y + h;
/** Is a tile of the surface on ground that was laid afresh? */
export const remade = (tx: number, ty: number) => V61_REMADE.some((r) => within(r, tx, ty));

/** Along the High Street: the same crossings then and now (tile columns), and its rows, which did not move. */
const STREET = { y0: 1159, y1: 1161, at: [[1882, 1858], [1885, 1861], [1889, 1865], [1919, 1900], [1939, 1920], [1968, 1968], [1978, 1978]] } as const;
/** The market square: its old ground, and how far west it lies now. */
const SQUARE = { rect: [1919, 1156, 21, 11] as Quad, dx: -19 };
/** How near a building a thing has to be to be reckoned by it (tiles). */
const BY = 9;

/** How far (whole tiles) whatever was on a tile of the surface has moved. */
export function movedBy(tx: number, ty: number): [number, number] {
  const site = Object.entries(V61_SITES).find(([, r]) => within(r, tx, ty))?.[0];
  if (!site) return [0, 0];
  if (site === "westroad") return [-24, 0];
  if (site === "westwake" && ty >= STREET.y0 && ty <= STREET.y1) {
    const k = Math.max(1, STREET.at.findIndex(([x], i) => i > 0 && tx < x)), [x0, n0] = STREET.at[k - 1], [x1, n1] = STREET.at[k];
    return [Math.round(n0 + ((tx - x0) * (n1 - n0)) / (x1 - x0)) - tx, 0];
  }
  if (site === "westwake" && within(SQUARE.rect, tx, ty)) return [SQUARE.dx, 0];
  let best: (typeof V61_HOUSES)[number] | null = null, least = BY;
  for (const h of V61_HOUSES) {
    if (h[0] !== site) continue;
    const d = Math.max(h[2] - tx, tx - (h[2] + h[4] - 1), h[3] - ty, ty - (h[3] + h[5] - 1), 0);
    if (d < least) { best = h; least = d; }
  }
  if (!best) return [0, 0];
  const [, , x, y, w, h, door] = best, n = HOUSE.get(`${best[0]}/${best[1]}`)!, [, , nx, ny, nw, nh, ndoor] = n;
  // (as far from the side of it that it was on; before the front, as far along from the door)
  const dx = tx < x ? nx - x : tx >= x + w ? nx + nw - (x + w) : door >= 0 && ndoor >= 0 ? Math.round(nx + ndoor - (x + door)) : Math.round(nx + nw / 2 - (x + w / 2));
  return [dx, ty < y ? ny - y : ny + nh - (y + h)];
}

/** A tile of a room's floor -> the surface. */
function roomTile(r: Room, tx: number, ty: number): [number, number] {
  const along = (v: number, was: number, wide: number, now: number, wideNow: number) =>
    now + Math.min(wideNow - 1, Math.floor(((Math.min(wide - 1, Math.max(0, v - was)) + 0.5) * wideNow) / wide));
  return [along(tx, r.was[0], r.was[2], r.now[0], r.now[2]), along(ty, r.was[1], r.was[3], r.now[1], r.now[3])];
}

/** Where a px point of v61's is now. `area`: the area it was in, whatever that was. */
export function placedNow(area: string, x: number, y: number): { x: number; y: number } {
  const tx = Math.floor(x / TS), ty = Math.floor((y - 0.01) / TS), r = ROOMS.get(area);
  if (r) {
    const [nx, ny] = roomTile(r, tx, ty);
    if (ty < r.was[1]) return { x: nx * TS + 8, y: r.now[1] * TS - HUNG }; // (on the wall)
    return { x: x + (nx - tx) * TS, y: y + (ny - ty) * TS };
  }
  if (area !== SURFACE) return { x, y };
  const [dx, dy] = movedBy(tx, ty);
  return { x: x + dx * TS, y: y + dy * TS };
}

/** Things made in play are numbered by area, so a room's get names of their own on the surface. The builder's keep theirs. */
const own = (room: string, id: string) => (/#|^drop\d+$/.test(id) ? `${room}/${id}` : id);
const AREA_KEYS = ["area", "fromArea", "toArea"];

/** What has to be found a place once the ground is there (world/resettle.ts), as an area would save it, where it would like to be. */
export interface Resettle { props: any[]; loose: any[] }

export function toRoomsInside(s: any, ground: () => Uint8Array): any {
  /** Everything under `v` that says where it is, by its own `area` or by that of whatever it is part of. */
  const deep = (v: any, here: string | null): any => {
    if (Array.isArray(v)) return v.map((e) => deep(e, here));
    if (!v || typeof v !== "object") return v;
    const at = typeof v.area === "string" ? v.area : here, room = at !== null && ROOMS.has(at) ? at : null, o: any = {};
    for (const [k, e] of Object.entries(v)) o[k] = AREA_KEYS.includes(k) && typeof e === "string" && ROOMS.has(e) ? SURFACE : deep(e, at);
    if (room) for (const k of ["prop", "loose", "id"]) if (typeof v[k] === "string") o[k] = own(room, v[k]);
    if (at === null || (!room && at !== SURFACE)) return o;
    if (typeof v.x === "number" && typeof v.y === "number") Object.assign(o, placedNow(at, v.x, v.y));
    if (typeof v.tx === "number" && typeof v.ty === "number") {
      if (room) [o.tx, o.ty] = roomTile(ROOMS.get(room)!, v.tx, v.ty);
      else { const [dx, dy] = movedBy(v.tx, v.ty); o.tx = v.tx + dx; o.ty = v.ty + dy; }
    }
    return o;
  };
  const areas: Record<string, any> = {}, resettle: Resettle = { props: [], loose: [] };
  for (const [id, d] of Object.entries<any>(s.areas ?? {})) if (!ROOMS.has(id)) areas[id] = d;

  // what was in the builder's own chests and barrels there, which are gone or others now: on the ground where they stood
  const spill = (area: string, id: string, st: any) => {
    const m = /@(-?[\d.]+),(-?[\d.]+)/.exec(id), site = V61_SITES[id.split("/")[0]];
    if (!m) return;
    const ox = area === SURFACE ? site?.[0] ?? 0 : 0, oy = area === SURFACE ? site?.[1] ?? 0 : 0;
    const p = placedNow(area, (ox + Number(m[1])) * TS + 8, (oy + Number(m[2])) * TS + 12);
    (st.inventory ?? []).forEach((q: any, i: number) => { if (q) resettle.loose.push({ id: `${area}/${id}/${i}`, item: q.item, n: q.n, ...p }); });
  };
  for (const [room, d] of Object.entries<any>(s.areas ?? {})) {
    if (!ROOMS.has(room)) continue;
    for (const [id, st] of Object.entries<any>(d.props ?? {})) spill(room, id, st);
    for (const p of d.propsAdded ?? []) resettle.props.push({ ...p, id: own(room, p.id), ...placedNow(room, p.x, p.y) });
    for (const l of d.looseAdded ?? []) resettle.loose.push({ ...l, id: own(room, l.id), ...placedNow(room, l.x, l.y) });
  }

  const d = areas[SURFACE] ?? (s.areas && Object.keys(s.areas).some((id) => ROOMS.has(id))
    ? { tiles: [], props: {}, looseTaken: [], looseAdded: [], looseSeq: 0, propsAdded: [], propSeq: 0, propsRemoved: [], decalsAdded: [], ritual: null } : null);
  if (d) {
    const { gridRle, tileDmg, growth, ...rest } = d, kept = (i: number) => !remade(i % W, Math.floor(i / W)), gone = (id: string) => RENAMED.some((q) => id.startsWith(q));
    const on = (p: any) => remade(Math.floor(p.x / TS), Math.floor((p.y - 0.01) / TS));
    const tiles: [number, number][] = (d.tiles ?? []).filter(([i]: [number, number]) => kept(i));
    // (a whole saved grid, for the many edits in it, becomes the list of them)
    if (gridRle) { const base = ground(), g = rleDecode(gridRle, base.length); for (let i = 0; i < g.length; i++) if (g[i] !== base[i] && kept(i)) tiles.push([i, g[i]]); }
    const props: Record<string, any> = {};
    for (const [id, st] of Object.entries<any>(d.props ?? {})) if (gone(id)) spill(SURFACE, id, st); else props[id] = st;
    const propsAdded: any[] = [];
    for (const p of d.propsAdded ?? []) {
      // (an end of a ladder is known by its tile, and so is the other end of it: it stays there, and what is in its way does not)
      if (!on(p) || /^shaft/.test(p.id)) propsAdded.push(p);
      else if (!GROWING.includes(p.kind)) resettle.props.push({ ...p, ...placedNow(SURFACE, p.x, p.y) });
      else if (!gone(p.id)) propsAdded.push({ ...p, ...placedNow(SURFACE, p.x, p.y) });
    }
    const looseAdded: any[] = [];
    for (const l of d.looseAdded ?? []) if (on(l)) resettle.loose.push({ ...l, ...placedNow(SURFACE, l.x, l.y) }); else looseAdded.push(l);
    const dmg = (tileDmg ?? []).filter(([i]: [number, number]) => kept(i)), growing = (growth ?? []).filter(([id]: [string]) => !gone(id));
    areas[SURFACE] = {
      ...rest, tiles, props, propsAdded, looseAdded,
      propsRemoved: (d.propsRemoved ?? []).filter((id: string) => !gone(id)),
      decalsAdded: (d.decalsAdded ?? []).filter((q: any) => !on(q)),
      ...(dmg.length ? { tileDmg: dmg } : {}), ...(growing.length ? { growth: growing } : {}),
    };
  }

  // a zone the player painted goes whole: with the room it was in, or with the middle of it
  const zones = (s.zoning?.zones ?? []).map((z: any) => {
    const room = ROOMS.get(z.area);
    if (!room && z.area !== SURFACE) return z;
    const rows: [number, number, number][] = [];
    for (let k = 0; k + 2 < z.runs.length; k += 3) rows.push([z.runs[k], z.runs[k + 1], z.runs[k + 2]]);
    const x0 = Math.min(...rows.map((r) => r[1])), x1 = Math.max(...rows.map((r) => r[1] + r[2])), y0 = Math.min(...rows.map((r) => r[0])), y1 = Math.max(...rows.map((r) => r[0])) + 1;
    if (!room) {
      const [dx, dy] = movedBy(Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2));
      return { ...z, runs: rows.flatMap(([y, x, n]) => [y + dy, x + dx, n]) };
    }
    const slide = (lo: number, hi: number, was: number, wide: number, now: number, wideNow: number) =>
      now - lo + (wide > hi - lo ? Math.max(0, Math.round(((lo - was) * (wideNow - (hi - lo))) / (wide - (hi - lo)))) : 0);
    const dx = slide(x0, x1, room.was[0], room.was[2], room.now[0], room.now[2]), dy = slide(y0, y1, room.was[1], room.was[3], room.now[1], room.now[3]);
    return { ...z, area: SURFACE, runs: rows.flatMap(([y, x, n]) => [y + dy, x + dx, n]) };
  });

  // a public room that has been in is a place on the surface that is known (nobody's home ever is)
  const discovered: Record<string, string[]> = {}, inside: string[] = [];
  for (const [id, list] of Object.entries<any>(s.discovered ?? {})) if (!ROOMS.has(id)) discovered[id] = list; else if (!id.startsWith("home_")) inside.push(id);
  if (inside.length) discovered[SURFACE] = [...new Set([...(discovered[SURFACE] ?? []), ...inside])].sort();
  const explored = Object.fromEntries(Object.entries(s.explored ?? {}).filter(([id]) => !ROOMS.has(id)));

  const actors = (s.actors ?? []).map((a: any) => {
    const o = deep(a, null);
    if (o.job) o.job.nav = null; // (the way it was walking started from where it was: plan again)
    return o;
  });
  return {
    ...s, version: 62, actors, areas, explored,
    ...(s.discovered ? { discovered } : {}),
    ...(s.zoning ? { zoning: { ...s.zoning, zones } } : {}),
    corpses: deep(s.corpses ?? [], null), scheduled: deep(s.scheduled ?? [], null), specs: deep(s.specs ?? [], null),
    custody: s.custody && ROOMS.has(s.custody.area) ? { ...s.custody, area: SURFACE } : s.custody ?? null,
    arrest: { stop: null, halt: null },
    resettle,
  };
}
