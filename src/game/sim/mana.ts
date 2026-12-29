// The mana works of an area (content/mana.ts), and how they run. Two halves:
//
//   what is joined to what   `manaWorks(area)`, read off the props that stand there: every stretch of whole line and what
//                            it comes up to is one network (`ManaNet`). Nothing about it is stored, so breaking up a fall
//                            that lies on a line, repairing a piece or building a new collector changes the answer by
//                            itself. It is worked out afresh whenever the area's layout, or the state of a buildable in
//                            it, changes, and not otherwise.
//   what goes round          `stepMana(area, dt)`, every tick. Makers put mana in, users take it out. What is over goes
//                            into the stores; what is short comes out of them; and with those empty everybody gets the
//                            same share of what they want. The one thing kept is what is in each store (`PropInst.mana`).
//
// Nothing here knows what a thing is for: whoever cares asks `manaShare` how much of what it draws a thing gets. No DOM.
import { MANA, isStore, kindsThat, worth } from "../content/mana";
import { isBroken } from "../content/durability";
import { TS, T } from "../content/tiles";
import type { Area, PropInst } from "../world/area";
import { propTile } from "./build";

/** The ways out of a tile, as bits: north 1, east 2, south 4, west 8. */
export const WAYS = [{ bit: 1, dx: 0, dy: -1 }, { bit: 2, dx: 1, dy: 0 }, { bit: 4, dx: 0, dy: 1 }, { bit: 8, dx: -1, dy: 0 }] as const;

export interface ManaLine {
  prop: PropInst;
  /** The sides it joins something on: another piece, or anything else with a row in MANA. */
  ways: number;
  /** Mana passes: the piece is not broken, and no fall lies on it. */
  sound: boolean;
  /** Mana is in it: whole line runs to it from something that makes some. */
  live: boolean;
  /** Of `ways`, those mana leaves it by (a live piece); or those it comes in by, only to leak away (a parted one). */
  flow: number;
  /** A parted piece that a trickle of good mana comes up to (`strong` on the net that feeds it). */
  seepStrong?: boolean;
  /** The network it is part of. Null: it passes nothing. */
  net: ManaNet | null;
}
/** Anything on the works that is not line, with what it is good for as it stands (its row in MANA by what is left of it). */
export interface ManaPart {
  prop: PropInst;
  makes: number; draws: number; holds: number;
  /** The network it is on. Null: no whole line comes up to it. */
  net: ManaNet | null;
  /** A store: how many others stand close round it, and which side of its clump it is on (-1 west, 1 east). */
  near: number; side: -1 | 1;
}
/** Whole line, and all it comes up to. */
export interface ManaNet {
  lines: ManaLine[];
  makers: ManaPart[];
  /** Tanks among them (they hold something as well). */
  users: ManaPart[];
  stores: ManaPart[];
  /** Mana a second all its makers put in. */
  made: number;
  /** One of its makers at least is in good order (WELL). If not, what is in its line is a trickle. */
  strong: boolean;
}
export interface ManaWorks {
  /** Both by prop id. */
  lines: ReadonlyMap<string, ManaLine>;
  parts: ReadonlyMap<string, ManaPart>;
  nets: readonly ManaNet[];
}

/** Is it something a line joins on to? */
export const joinsLine = (kind: string) => kind in MANA;
/** Stores this near (px) stand in one clump: a line that comes up to any of them comes up to all. */
const CLUMP = 1.8 * TS;
/** And those this near are right round one: how many there are says how deep in the clump it stands. */
const CLOSE = 2.3 * TS;
/** A maker is in good order with this much of it left. */
const WELL = 0.7;
/** What runs out of a parted line is next to nothing beside what anything draws; but it is what shows which way the mana goes when nothing draws any. */
const LEAK = 1e-3;
/** Less than this is as good as none: shares and stores come out of long sums. */
const HAIR = 1e-6;

const NOTHING: ManaWorks = { lines: new Map(), parts: new Map(), nets: [] };

const cache = new WeakMap<Area, { rev: number; works: ManaWorks }>();
export function manaWorks(area: Area): ManaWorks {
  const c = cache.get(area), rev = area.layoutRevision + area.wearRevision; // (both only ever grow)
  if (c && c.rev === rev) return c.works;
  const works = survey(area);
  cache.set(area, { rev, works });
  return works;
}

// ---------------------------------------------------------------- what is joined to what
/** A link from one node of the survey to another, and the way it leaves its tile by (0: none that shows). */
interface Link { to: number; bit: number }

function survey(area: Area): ManaWorks {
  const standing = (kinds: string[]) => kinds.flatMap((k) => [...area.propsOfKind(k)]);
  const pieces = standing(kindsThat((r) => r.carries)), things = standing(kindsThat((r) => !r.carries));
  if (!pieces.length && !things.length) return NOTHING;
  const W = area.w, at = (p: PropInst) => { const t = propTile(p); return t.ty * W + t.tx; };

  // ---- the line, a node to a piece, and the shape of each: joined to whatever is on the four tiles beside it
  const lines = pieces.map((prop): ManaLine => {
    const { tx, ty } = propTile(prop);
    return { prop, ways: 0, sound: !isBroken(prop) && area.tile(tx, ty) !== T.RUBBLE, live: false, flow: 0, net: null };
  });
  const tiles = pieces.map(at), node = new Map(tiles.map((t, i) => [t, i])), thingAt = new Set(things.map(at));
  const next = (t: number, w: (typeof WAYS)[number]) => t + w.dy * W + w.dx;
  const links: Link[][] = lines.map(() => []);
  lines.forEach((l, i) => {
    for (const w of WAYS) {
      const j = node.get(next(tiles[i], w));
      if (j !== undefined || thingAt.has(next(tiles[i], w))) l.ways |= w.bit;
      if (j !== undefined && l.sound && lines[j].sound) links[i].push({ to: j, bit: w.bit });
    }
  });

  // ---- everything else, a node to a thing; the stores of a clump are one between them
  const parts = things.map((prop): ManaPart => {
    const r = MANA[prop.kind], k = worth(prop);
    return { prop, makes: (r.makes ?? 0) * k, draws: (r.draws ?? 0) * k, holds: (r.holds ?? 0) * k, net: null, near: 0, side: 1 };
  });
  const groups: ManaPart[][] = [], taken = new Set<ManaPart>();
  for (const first of parts) {
    if (taken.has(first)) continue;
    const g = [first];
    taken.add(first); groups.push(g);
    if (!isStore(first.prop.kind)) continue;
    const apart = (a: ManaPart, b: ManaPart) => Math.hypot(a.prop.x - b.prop.x, a.prop.y - b.prop.y);
    for (let k = 0; k < g.length; k++) for (const s of parts) if (!taken.has(s) && isStore(s.prop.kind) && apart(s, g[k]) <= CLUMP) { taken.add(s); g.push(s); }
    const middle = g.reduce((n, s) => n + s.prop.x, 0) / g.length;
    for (const s of g) {
      s.side = s.prop.x < middle ? -1 : 1;
      s.near = g.reduce((n, o) => n + (o !== s && apart(o, s) <= CLOSE ? 1 : 0), 0);
    }
  }
  groups.forEach((g, k) => {
    const me = lines.length + k, { prop } = g[0], reach = MANA[prop.kind].reach, home = at(prop);
    links.push([]);
    const taps: Link[] = [];
    if (reach) {
      // (it has no edge on the tiles, so the pieces that come up to it are turned to face its middle)
      lines.forEach((l, i) => {
        const x = (tiles[i] % W) * TS + TS / 2, y = Math.floor(tiles[i] / W) * TS + TS / 2, dx = prop.x - x, dy = prop.y - y;
        if (Math.hypot(dx, dy) > reach) return;
        const bit = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 2 : 8) : dy > 0 ? 4 : 1;
        l.ways |= bit;
        if (l.sound) taps.push({ to: i, bit });
      });
    } else if (isStore(prop.kind)) {
      const round = new Set(g.map((s) => at(s.prop)));
      for (const t of round) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const n = node.get(t + j * W + i);
        if (n !== undefined && lines[n].sound && !taps.some((l) => l.to === n)) taps.push({ to: n, bit: WAYS.find((w) => round.has(next(tiles[n], w)))?.bit ?? 0 });
      }
    } else for (const [t, bit] of [[home, 0], ...WAYS.map((w) => [next(home, w), w.bit === 1 ? 4 : w.bit === 4 ? 1 : w.bit === 2 ? 8 : 2])]) {
      const n = node.get(t);
      if (n !== undefined && lines[n].sound) taps.push({ to: n, bit });
    }
    // (broken, it is no bridge between two lines: it only stands at the end of one)
    for (const l of isBroken(prop) && g.length === 1 ? taps.slice(0, 1) : taps) { links[l.to].push({ to: me, bit: l.bit }); links[me].push({ to: l.to, bit: 0 }); }
  });

  // ---- the networks. Each is walked outward from a maker, if it has one, so what is over always runs away from that.
  const nets: ManaNet[] = [], depth: number[] = [];
  const groupAt = (n: number) => groups[n - lines.length] as ManaPart[] | undefined;
  const makersFirst = groups.map((g, k) => ({ n: lines.length + k, makes: g.some((p) => p.makes > 0) })).filter((g) => g.makes).map((g) => g.n);
  for (const root of [...makersFirst, ...lines.keys()]) {
    if (depth[root] !== undefined || !(links[root].length || lines[root]?.sound)) continue;
    const order = [root], up = new Map<number, number>();
    depth[root] = 0;
    for (let k = 0; k < order.length; k++) for (const l of links[order[k]]) if (depth[l.to] === undefined) { depth[l.to] = depth[order[k]] + 1; up.set(l.to, order[k]); order.push(l.to); }
    const net: ManaNet = { lines: order.filter((n) => n < lines.length).map((n) => lines[n]), makers: [], users: [], stores: [], made: 0, strong: false };
    for (const n of order) for (const p of groupAt(n) ?? []) {
      p.net = net;
      const r = MANA[p.prop.kind];
      if (r.makes) { net.makers.push(p); net.made += p.makes; if (p.makes >= r.makes * WELL) net.strong = true; }
      if (r.draws) net.users.push(p); else if (r.holds) net.stores.push(p);
    }
    for (const l of net.lines) { l.net = net; l.live = net.made > 0; }
    nets.push(net);
    if (net.made > 0) direct(net, order, up);
  }
  // a parted piece: what comes up to it is lost there
  lines.forEach((l, i) => { if (!l.sound) for (const w of WAYS) { const j = node.get(next(tiles[i], w)); if (j !== undefined && lines[j].live) { l.flow |= w.bit; if (lines[j].net?.strong) l.seepStrong = true; } } });
  return { lines: new Map(lines.map((l) => [l.prop.id, l])), parts: new Map(parts.map((p) => [p.prop.id, p])), nets };

  /**
   * Which way the mana runs in every piece, as it does with everything on the net wanting what it can: what each thing
   * puts in and takes out, added up from the ends inward, is what passes between a piece and the one before it.
   */
  function direct(net: ManaNet, order: number[], up: Map<number, number>) {
    const leaks = (n: number) => !!lines[n] && WAYS.some((w) => { const j = node.get(next(tiles[n], w)); return j !== undefined && !lines[j].sound; });
    const sum = (list: ManaPart[], of: "makes" | "draws" | "holds") => list.reduce((n, p) => n + p[of], 0);
    const wanted = sum(net.users, "draws") + LEAK * order.filter(leaks).length, holds = sum(net.stores, "holds");
    const over = Math.max(0, net.made - wanted), kept = holds > 0 ? over : 0;
    const making = Math.min(1, (wanted + kept) / net.made), getting = wanted > 0 ? Math.min(1, net.made / wanted) : 0;
    const passes = new Map<number, number>(order.map((n) => {
      const g = groupAt(n);
      if (!g) return [n, leaks(n) ? -LEAK * getting : 0];
      // (one that is dead puts in a grain, so that its own bit of line still runs away from it and not to it)
      const grain = g.some((p) => MANA[p.prop.kind].makes && !p.makes) ? 1e-6 : 0;
      return [n, grain + sum(g, "makes") * making - sum(g, "draws") * getting - (kept ? (g.reduce((m, p) => m + (isStore(p.prop.kind) ? p.holds : 0), 0) / holds) * kept : 0)];
    }));
    for (let k = order.length - 1; k > 0; k--) { const p = up.get(order[k])!; passes.set(p, passes.get(p)! + passes.get(order[k])!); }
    // Where nothing need pass (round a loop), it is shown running to the nearest store, or with none away from the maker.
    const stores = kept ? order.filter((n) => groupAt(n)?.some((p) => isStore(p.prop.kind))) : [], far = new Map(stores.map((n) => [n, 0]));
    for (let k = 0; k < stores.length; k++) for (const l of links[stores[k]]) if (!far.has(l.to)) { far.set(l.to, far.get(stores[k])! + 1); stores.push(l.to); }
    const before = (n: number, m: number) => { const d = far.size ? far.get(m)! - far.get(n)! : depth[n] - depth[m]; return d < 0 || (!d && n < m); };
    for (const n of order) for (const l of links[n]) {
      if (!l.bit) continue;
      const line = lines[n];
      // (what `n` hands on along this link)
      const out = up.get(l.to) === n ? -passes.get(l.to)! : up.get(n) === l.to ? passes.get(n)! : 0;
      if (Math.abs(out) > 1e-9 ? out > 0 : before(n, l.to)) line.flow |= l.bit;
    }
  }
}

// ---------------------------------------------------------------- what goes round
/** What is in a part now. */
export const heldIn = (p: ManaPart) => Math.min(p.holds, p.prop.mana ?? 0);
/** What it wants now: a tank that is full wants nothing. */
const wants = (p: ManaPart) => (MANA[p.prop.kind].holds && heldIn(p) >= p.holds - HAIR ? 0 : p.draws);

export interface ManaFlow {
  /** Mana a second its makers put in, and its users want. */
  made: number; wanted: number;
  /** How much of what it wants each user gets, 0..1. */
  share: number;
  /** What all its stores together gain a second, or give (negative); and what is in them, of how much there is room for. */
  gain: number; held: number; holds: number;
}
/** How a network is running at this moment. */
export function flowOf(net: ManaNet): ManaFlow {
  let wanted = 0, held = 0, holds = 0;
  for (const u of net.users) wanted += wants(u);
  for (const s of net.stores) { held += heldIn(s); holds += s.holds; }
  const over = net.made - wanted, f = { made: net.made, wanted, held, holds };
  if (over >= -HAIR) return { ...f, share: 1, gain: holds - held > HAIR ? Math.max(0, over) : 0 };
  return held > HAIR ? { ...f, share: 1, gain: over } : { ...f, share: net.made / wanted, gain: 0 };
}

/** How much of the mana it draws a thing is getting, 0..1. Nothing, with no whole line to it. */
export function manaShare(area: Area, propId: string): number {
  const net = manaWorks(area).parts.get(propId)?.net;
  return net ? flowOf(net).share : 0;
}

/**
 * Let the works of an area run for `dt` seconds. As exact for an hour at once as for a tick (sim/lod.ts: an area is
 * caught up with when the golem comes back to it): it goes from one thing filling up or running dry to the next.
 */
export function stepMana(area: Area, dt: number) {
  for (const net of manaWorks(area).nets) {
    const tanks = net.users.filter((u) => u.holds > 0);
    if (!net.stores.length && !tanks.length) continue;
    // (a tank fills once and stays full, and after that the stores only fill or only empty: it is soon over)
    for (let left = dt, turns = tanks.length + 3; left > 0 && turns > 0; turns--) {
      const f = flowOf(net), filling = f.share > 0 ? tanks.filter((u) => wants(u) > 0) : [];
      if (!f.gain && !filling.length) break;
      let t = left;
      if (f.gain > 0) t = Math.min(t, (f.holds - f.held) / f.gain);
      if (f.gain < 0) t = Math.min(t, f.held / -f.gain);
      for (const u of filling) t = Math.min(t, (u.holds - heldIn(u)) / (u.draws * f.share));
      for (const u of filling) put(area, u, heldIn(u) + u.draws * f.share * t);
      // into each store by the room it has, out of each by what is in it: they are full, and empty, all at once
      if (f.gain) for (const s of net.stores) { const has = heldIn(s); put(area, s, has + f.gain * t * (f.gain > 0 ? (s.holds - has) / (f.holds - f.held) : has / f.held)); }
      left -= t;
    }
  }
}
const put = (area: Area, p: ManaPart, mana: number) => area.setMana(p.prop.id, mana > p.holds - HAIR ? p.holds : mana < 1e-9 ? 0 : mana);

// ---------------------------------------------------------------- reading it off
export interface ManaReading {
  /** Mana a second it makes; it draws when it can; it gets now. */
  makes: number; draws: number; gets: number;
  /** What is in it, of how much it has room for, and what that gains a second (negative: it is giving). */
  held: number; holds: number; gain: number;
  /** The whole of the network it is on, or null if it is on none. */
  net: ManaFlow | null;
}
/** Everything there is to say about a mana part, a piece of line included. Null: it is none. */
export function manaReading(area: Area, propId: string): ManaReading | null {
  const works = manaWorks(area), p = works.parts.get(propId), net = (p ?? works.lines.get(propId))?.net;
  if (!p && !works.lines.has(propId)) return null;
  const f = net ? flowOf(net) : null;
  if (!p) return { makes: 0, draws: 0, gets: 0, held: 0, holds: 0, gain: 0, net: f };
  const held = heldIn(p), gets = f ? wants(p) * f.share : 0;
  const gain = !p.holds || !f ? 0 : p.draws ? gets : !f.gain ? 0 : f.gain * (f.gain > 0 ? (p.holds - held) / (f.holds - f.held) : held / f.held);
  return { makes: p.makes, draws: p.draws, gets, held, holds: p.holds, gain, net: f };
}
