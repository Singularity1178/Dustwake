// The mana works of an area, read off what stands in it (content/mana.ts): which way every piece of line runs, where
// mana is in it, which collectors reach the reserve, how fast the reserve gains and how much it could hold.
//
// Nothing here is stored or saved. The parts are props, so breaking up a fall that lies on a line, repairing a piece or
// building a new collector changes the answer by itself: it is worked out afresh whenever the area's layout
// or the state of a buildable in it changes, and not otherwise. What the reserve has gained is not kept yet; `rate` and `holds` are what will drive it. No DOM.
import { CHARGERS, COLLECTORS, MANA_LINES, RESERVE_CRYSTALS, worth } from "../content/mana";
import { isBroken } from "../content/durability";
import { TS, T } from "../content/tiles";
import type { Area, PropInst } from "../world/area";
import { propTile } from "./build";

/** The ways out of a tile, as bits: north 1, east 2, south 4, west 8. */
export const WAYS = [{ bit: 1, dx: 0, dy: -1 }, { bit: 2, dx: 1, dy: 0 }, { bit: 4, dx: 0, dy: 1 }, { bit: 8, dx: -1, dy: 0 }] as const;

export interface ManaLine {
  prop: PropInst;
  /** The sides it joins something on: another piece, a collector, a crystal, the gauge. */
  ways: number;
  /** Mana passes: the piece is not broken, and no fall lies on it. */
  sound: boolean;
  /** Mana is in it: whole line runs to it from a collector that still gathers. */
  live: boolean;
  /** Of the collectors that feed it, one at least gathers well (GATHERS_WELL); if not, what is in it is a trickle. */
  strong: boolean;
  /** Of `ways`, those mana leaves it by (a live piece); or those it comes in by, only to leak away (a parted one). */
  flow: number;
  /** Pieces of whole line between it and the reserve; Infinity if it does not reach. */
  toReserve: number;
  /** On a branch that only leads to a charger: pieces between it and the charger. Infinity on any other piece. */
  toCharger: number;
}
export interface ManaCollector { prop: PropInst; rate: number; /** Whole line runs from it to the reserve. */ joined: boolean }
export interface ManaCrystal { prop: PropInst; holds: number; /** How many others stand close round it, and which side of its clump it is on (-1 west, 1 east). */ near: number; side: -1 | 1; joined: boolean }
export interface ManaNet {
  /** By prop id. */
  lines: ReadonlyMap<string, ManaLine>;
  collectors: readonly ManaCollector[];
  crystals: ReadonlyMap<string, ManaCrystal>;
  /** Mana a second reaching the reserve. */
  rate: number;
  /** Mana its crystals could hold between them. */
  holds: number;
}

const NOTHING: ManaNet = { lines: new Map(), collectors: [], crystals: new Map(), rate: 0, holds: 0 };
/** Things that are no part of the flow to the reserve, but that a line runs up to. */
const FIXTURES = ["managauge", ...Object.keys(CHARGERS)];
/** Is it something a line joins on to? */
export const joinsLine = (kind: string) => kind in MANA_LINES || kind in COLLECTORS || kind in RESERVE_CRYSTALS || FIXTURES.includes(kind);
/** Crystals this near (px) stand in one clump. */
const CLUMP = 1.8 * TS;
/** And those this near are right round one: how many there are says how deep in the clump it stands. */
const CLOSE = 2.3 * TS;

/** A collector fills its line with this share of the best rate there is, or better; with less, what is in the line is a trickle. */
const GATHERS_WELL = 0.7;

const cache = new WeakMap<Area, { rev: number; net: ManaNet }>();
export function manaNet(area: Area): ManaNet {
  const c = cache.get(area), rev = area.layoutRevision + area.wearRevision; // (both only ever grow)
  if (c && c.rev === rev) return c.net;
  const net = work(area);
  cache.set(area, { rev, net });
  return net;
}

const all = (area: Area, kinds: Record<string, unknown>) => Object.keys(kinds).flatMap((k) => [...area.propsOfKind(k)]);

function work(area: Area): ManaNet {
  const pieces = all(area, MANA_LINES), gathering = all(area, COLLECTORS), stones = all(area, RESERVE_CRYSTALS);
  if (!pieces.length && !gathering.length && !stones.length) return NOTHING;
  const at = (p: PropInst) => { const t = propTile(p); return t.ty * area.w + t.tx; };
  const byTile = new Map<number, ManaLine>(), lines = new Map<string, ManaLine>();
  for (const prop of pieces) {
    const { tx, ty } = propTile(prop);
    const l: ManaLine = { prop, ways: 0, sound: !isBroken(prop) && area.tile(tx, ty) !== T.RUBBLE, live: false, strong: false, flow: 0, toReserve: Infinity, toCharger: Infinity };
    byTile.set(ty * area.w + tx, l); lines.set(prop.id, l);
  }
  const collectorAt = new Set(gathering.map(at)), crystalAt = new Set(stones.map(at)), fixtureAt = new Set(FIXTURES.flatMap((k) => area.propsOfKind(k).map(at)));
  const next = (i: number, w: (typeof WAYS)[number]) => i + w.dy * area.w + w.dx;
  for (const [i, l] of byTile) for (const w of WAYS) {
    const j = next(i, w);
    if (byTile.has(j) || collectorAt.has(j) || crystalAt.has(j) || fixtureAt.has(j)) l.ways |= w.bit;
  }

  // ---- the reserve: its crystals, clump by clump, and the pieces of whole line that come up to each
  const crystals = new Map<string, ManaCrystal>(), clumped = new Set<PropInst>();
  let holds = 0;
  const reached: number[] = [];
  for (const first of stones) {
    if (clumped.has(first)) continue;
    const clump = [first];
    clumped.add(first);
    for (let k = 0; k < clump.length; k++) for (const s of stones) {
      if (!clumped.has(s) && Math.hypot(s.x - clump[k].x, s.y - clump[k].y) <= CLUMP) { clumped.add(s); clump.push(s); }
    }
    const touching = new Set<number>();
    for (const s of clump) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const t = at(s) + j * area.w + i;
      if (byTile.get(t)?.sound) touching.add(t);
    }
    reached.push(...touching);
    const middle = clump.reduce((n, s) => n + s.x, 0) / clump.length;
    for (const s of clump) {
      const c: ManaCrystal = { prop: s, holds: RESERVE_CRYSTALS[s.kind].holds * worth(s), joined: touching.size > 0, side: s.x < middle ? -1 : 1,
        near: clump.reduce((n, o) => n + (o !== s && Math.hypot(o.x - s.x, o.y - s.y) <= CLOSE ? 1 : 0), 0) };
      crystals.set(s.id, c);
      if (c.joined) holds += c.holds;
    }
  }

  /** Spread over whole line from some pieces, nearest first. */
  const spread = (from: Iterable<number>, seen: (l: ManaLine, steps: number) => boolean) => {
    let front = [...from].filter((i) => { const l = byTile.get(i); return !!l?.sound && seen(l, 0); });
    for (let steps = 1; front.length; steps++) {
      const out: number[] = [];
      for (const i of front) for (const w of WAYS) { const j = next(i, w), l = byTile.get(j); if (l?.sound && seen(l, steps)) out.push(j); }
      front = out;
    }
  };
  spread(reached, (l, n) => { if (l.toReserve <= n) return false; l.toReserve = n; return true; });

  // ---- the collectors, and where their mana gets to
  /** The pieces a collector feeds: any on its own tile or beside it. */
  const taps = (p: PropInst) => [at(p), ...WAYS.map((w) => next(at(p), w))].filter((i) => byTile.get(i)?.sound);
  let rate = 0;
  const collectors = gathering.map((prop): ManaCollector => {
    const joined = taps(prop).some((i) => byTile.get(i)!.toReserve < Infinity), r = COLLECTORS[prop.kind].rate * worth(prop);
    if (joined) rate += r;
    return { prop, rate: r, joined };
  });
  const from = new Map<ManaLine, number>();
  spread(collectors.filter((c) => c.rate > 0).flatMap((c) => taps(c.prop)), (l, n) => { if (l.live) return false; l.live = true; from.set(l, n); return true; });

  const best = Math.max(...Object.values(COLLECTORS).map((c) => c.rate));
  spread(collectors.filter((c) => c.rate >= best * GATHERS_WELL).flatMap((c) => taps(c.prop)), (l) => { if (l.strong) return false; l.strong = true; return true; });

  // ---- the branches that only lead to a charger: from it, back along the line to where that parts from the rest
  const chargerAt = new Set(Object.keys(CHARGERS).flatMap((k) => area.propsOfKind(k).map(at)));
  for (const c of chargerAt) for (const w of WAYS) {
    let i = next(c, w), l = byTile.get(i);
    for (let n = 0; l?.sound && l.toCharger === Infinity; n++) {
      const ways = WAYS.filter((v) => l!.ways & v.bit).map((v) => next(i, v));
      if (ways.length > 2 || ways.some((j) => collectorAt.has(j) || crystalAt.has(j))) break;
      l.toCharger = n;
      const on = ways.find((j) => byTile.has(j) && byTile.get(j)!.toCharger === Infinity);
      if (on === undefined) break;
      i = on; l = byTile.get(i);
    }
  }

  // ---- which way it runs: to a charger, along its own branch; else down to the reserve, or, where the line is cut off from it, on away from the collector
  const level = (l: ManaLine) => (l.toReserve < Infinity ? l.toReserve : 1e6 - (from.get(l) ?? 0));
  for (const [i, l] of byTile) for (const w of WAYS) {
    if (!(l.ways & w.bit)) continue;
    const j = next(i, w), o = byTile.get(j);
    if (!l.sound) { if (o?.live) l.flow |= w.bit; }
    else if (l.live && l.toCharger < Infinity) { if (o ? o.toCharger < l.toCharger : chargerAt.has(j)) l.flow |= w.bit; }
    else if (l.live && o && o.toCharger < Infinity) l.flow |= w.bit;
    else if (l.live && (o ? !o.live || level(o) < level(l) : !collectorAt.has(j))) l.flow |= w.bit;
  }
  return { lines, collectors, crystals, rate, holds };
}
