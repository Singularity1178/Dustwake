// Mess: what lies on a floor and can be cleaned off it (data). What is done with it is sim/mess.ts, where it is kept
// world/messes.ts, and the rules docs/sim/mess.md. Pure: no DOM, no World.
//
// THREE CLASSES, by where a mess comes from, and that is what decides whether it comes back:
//
//   ruin     what happened to the place: pages across a library's floor, grit off its vault, the bones of whoever was
//            there. It is laid by the area's builder, nothing in play ever makes more of it, and once cleaned it is gone.
//   enemy    what creatures leave behind them: blood, slime, footprints. NOTHING MAKES ANY YET, and there are no rows for
//            it. Whatever is to (a slime that is hit, a skeleton on the march) needs a row here and calls sim/mess.ts: spill.
//   normal   what any place gathers that nobody cleans: dust, dirt, webs (GATHER below).
//
// A mess is painted as a decal. The builder's are the decals it lays, so a decal kind with a row here is a mess wherever
// MESS_PLACES says the floor can be cleaned, and only a picture anywhere else. Cracks, holes, fallen timbers, rugs,
// gutters and whatever else belongs to the floor have no row: they are not ON it.
import type { DecalDef } from "../map";
import { DUNGEON_RECT, UNDER1_ID } from "./levels";

export type MessClass = "ruin" | "enemy" | "normal";
/** [x0, y0, x1, y1], px. */
export type MessBox = readonly [number, number, number, number];

/** One way a mess looks. */
export interface MessLook {
  /** The decal it is painted as (art/decals.ts, art/halls/decals.ts, art/mess.ts). */
  decal: string;
  /** Only these variants (`v`) of it. Absent: all. */
  v?: readonly number[];
  /** What it covers, from its own point. Or it is `sized`. (A test holds both to what is really painted.) */
  box?: MessBox;
  /** The decal says how big it is (its `w` and `h`, or these where it says nothing), round its point or down and right of it. */
  sized?: readonly [from: "middle" | "corner", w: number, h: number];
}

export interface MessDef {
  cls: MessClass;
  looks: readonly MessLook[];
  /** Strokes it takes to clean one away. Of what is `sized`: for every 600 square px of it. */
  work: number;
  /** Props that are this kind of mess too (something that lies there, but is drawn standing). Not while there is anything to be had from one. */
  props?: readonly string[];
}

export const MESSES = {
  // ---------------------------------------------------------------- what happened to the place
  grit: { cls: "ruin", work: 0.25, looks: [{ decal: "debris", box: [0, 0, 8, 8] }, { decal: "stones", box: [-7, -5, 12, 9] }] },
  rubble: { cls: "ruin", work: 1.2, looks: [{ decal: "h_rubble", sized: ["middle", 32, 20] }] },
  masonry: { cls: "ruin", work: 3, looks: [{ decal: "h_block", box: [-10, -6, 12, 8] }] },
  earth: { cls: "ruin", work: 1.2, looks: [{ decal: "earthspill", sized: ["middle", 40, 20] }] },
  pages: { cls: "ruin", work: 0.5, looks: [{ decal: "h_page", box: [-1, 0, 9, 7] }, { decal: "paper", box: [0, 0, 4, 5] }] },
  books: { cls: "ruin", work: 1.5, looks: [{ decal: "h_books", box: [-11, -8, 11, 9] }, { decal: "books", box: [0, 0, 9, 5] }] },
  crockery: { cls: "ruin", work: 1, looks: [{ decal: "h_shards", box: [-9, -7, 11, 7] }] },
  cloth: { cls: "ruin", work: 1.5, looks: [{ decal: "h_banner", box: [-2, -2, 26, 15] }], props: ["sack_burst"] },
  bones: { cls: "ruin", work: 1, looks: [{ decal: "bones", box: [-7, -5, 9, 7] }], props: ["skeleton"] },
  arms: { cls: "ruin", work: 1, looks: [{ decal: "weapon", box: [-4, -3, 8, 9] }, { decal: "h_arrow", box: [-7, -7, 11, 11] }] },
  iron: { cls: "ruin", work: 1.5, looks: [{ decal: "h_chain", box: [0, -3, 21, 7] }, { decal: "bars_broken", box: [1, 1, 13, 15] }] },
  coins: { cls: "ruin", work: 0.5, looks: [{ decal: "coins", box: [0, 0, 5, 3] }] },
  straw: { cls: "ruin", work: 1.2, looks: [{ decal: "h_straw", sized: ["middle", 28, 18] }] },
  ash: { cls: "ruin", work: 1, looks: [{ decal: "h_ash", box: [-9, -5, 9, 5] }] },
  wax: { cls: "ruin", work: 1, looks: [{ decal: "h_wax", box: [-6, -4, 6, 6] }] },
  chalk: { cls: "ruin", work: 0.5, looks: [{ decal: "chalk", box: [0, -1, 6, 4] }] },
  scrapes: { cls: "ruin", work: 1, looks: [{ decal: "h_drag", sized: ["corner", 30, 8] }, { decal: "h_clean", sized: ["corner", 20, 12] }] },
  /** What has soaked in: damp, soot, algae, rust, old blood, grease, flour. (6 is where feet have worn the floor pale, and 4 is dust.) */
  stain: { cls: "ruin", work: 1, looks: [{ decal: "h_grime", v: [0, 1, 2, 3, 5, 7, 8], sized: ["middle", 32, 20] }] },
  water: { cls: "ruin", work: 1, looks: [{ decal: "puddle", sized: ["corner", 30, 12] }] },
  growth: {
    cls: "ruin", work: 1, props: ["fungushusk"],
    looks: [{ decal: "h_sprout", box: [-9, -9, 9, 5] }, { decal: "roots", box: [-8, 0, 8, 9] }, { decal: "rootfall", box: [-9, 0, 9, 22] }],
  },
  moss: { cls: "ruin", work: 0.25, looks: [{ decal: "moss", box: [0, 0, 6, 5] }, { decal: "leaves", box: [-9, -7, 10, 8] }] },
  wreckage: { cls: "ruin", work: 2, looks: [], props: ["chair_fallen"] },
  // ---------------------------------------------------------------- what any place gathers
  web: { cls: "normal", work: 1, looks: [{ decal: "cobweb", box: [0, 0, 16, 16] }, { decal: "h_web", sized: ["corner", 28, 22] }] },
  dust: { cls: "normal", work: 1, looks: [{ decal: "mess_dust", sized: ["middle", 24, 14] }, { decal: "h_grime", v: [4], sized: ["middle", 32, 20] }] },
  dirt: { cls: "normal", work: 1.2, looks: [{ decal: "mess_dirt", sized: ["middle", 20, 12] }] },
} as const satisfies Record<string, MessDef>;

export type MessKind = keyof typeof MESSES;
export const MESS_KINDS = Object.keys(MESSES) as MessKind[];
export const messDef = (k: MessKind): MessDef => MESSES[k];

const LOOKS = new Map<string, { kind: MessKind; look: MessLook }[]>();
const PROPS = new Map<string, MessKind>();
for (const kind of MESS_KINDS) {
  const d = messDef(kind);
  for (const look of d.looks) { const at = LOOKS.get(look.decal); if (at) at.push({ kind, look }); else LOOKS.set(look.decal, [{ kind, look }]); }
  for (const p of d.props ?? []) PROPS.set(p, kind);
}
const lookOf = (d: DecalDef) => LOOKS.get(d.kind)?.find((l) => !l.look.v || l.look.v.includes(d.v));

/** What kind of mess a decal is a picture of. Undefined: none, it is part of the floor. */
export const messOfDecal = (d: DecalDef): MessKind | undefined => lookOf(d)?.kind;
/** What kind of mess a prop is. */
export const messOfProp = (kind: string): MessKind | undefined => PROPS.get(kind);

/** What a mess painted as `d` covers (area px). */
export function messBox(d: DecalDef): MessBox {
  const look = lookOf(d)?.look;
  if (look?.sized) {
    const [from, w0, h0] = look.sized, w = d.w ?? w0, h = d.h ?? h0;
    return from === "middle" ? [d.x - w / 2, d.y - h / 2, d.x + w / 2, d.y + h / 2] : [d.x, d.y, d.x + w, d.y + h];
  }
  const b = look?.box ?? [-4, -4, 4, 4];
  return [d.x + b[0], d.y + b[1], d.x + b[2], d.y + b[3]];
}
/** Strokes to clean away a mess of `kind` painted as `d`. However big it is, never more than WORK_MOST. */
export function messWork(kind: MessKind, d: DecalDef): number {
  const look = lookOf(d)?.look, per = messDef(kind).work;
  if (!look?.sized) return per;
  const [x0, y0, x1, y1] = messBox(d);
  return Math.max(0.5, Math.min(WORK_MOST, (per * (x1 - x0) * (y1 - y0)) / 600));
}
const WORK_MOST = 6;

// ---------------------------------------------------------------- where
/** Somewhere whose floors can be cleaned. Everywhere else what lies about is only painted on. */
export interface MessPlace {
  area: string;
  /** The part of the area it is, in its tiles. */
  rect: { x: number; y: number; w: number; h: number };
  /**
   * It has lain so long that nothing more settles on it: a room of it gathers normal mess only once somebody has cleaned
   * there. Absent: its rooms gather from the first day.
   */
  settled?: boolean;
}
/**
 * The dungeon, for now. Another place is another row: what the builder strewed there that has a row above can be cleaned from
 * then on, and its rooms (AreaData.rooms) gather dust.
 */
export const MESS_PLACES: readonly MessPlace[] = [{ area: UNDER1_ID, rect: DUNGEON_RECT, settled: true }];

// ---------------------------------------------------------------- cleaning
export const CLEAN = {
  /** How far from its feet the golem cleans, px: everything this near goes, nearest first, until it is done or walks off. */
  reach: 24,
  /** Seconds a stroke takes, and when in it what it is worth comes off. */
  stroke: 0.32, fire: 0.6,
} as const;

// ---------------------------------------------------------------- what gathers
export const GATHER = {
  /** Days between one mess and the next in a room of 100 tiles, [least, most]. A bigger room takes less: it has more floor to gather on. */
  days: [1.2, 2.4],
  /** Days a room stays as it is after any of it has been cleaned: one that is kept up never gets dirty. */
  rest: [2, 3],
  /** As dirty as it gets: a mess to so many tiles of floor. Whatever lies there counts, a ruin's own too. */
  tiles: 10,
  /** Most messes made in one tick, and places tried for each. */
  perTick: 4, tries: 12,
  /** What it is, by how often. */
  what: [["dust", 5], ["dirt", 3], ["web", 3]] as const satisfies readonly (readonly [MessKind, number])[],
} as const;
/** What is part of the floor and has no floor under it: nothing settles on these. */
export const NO_FLOOR: ReadonlySet<string> = new Set(["h_hole", "h_drain", "h_gutter"]);
