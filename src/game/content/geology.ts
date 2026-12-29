// What is in the rock (data, and the pure functions that lay it there). Pure; no DOM, no World.
//
// Underground, a wall is not an edge of the map: it is rock, and a pick goes into it (sim/mining.ts). Most of it is plain
// stone. Here and there it holds something: a LODE, which is one tile of rock with iron, a gem or a mana crystal in it.
// A lode is a mark on the wall tile itself (`tvar`: LodeDef.tv), put there by whoever builds the area, so what a wall
// gives, how hard it is and how it is painted (art/deep.ts) are one fact read in three places, and a save needs nothing.
//
// Two ways lodes get there: `scatter` strews veins through a whole level by the table below, the same ones every time;
// `vein` puts one just where a builder wants it (the old quarry's faces: deep.ts).
import type { ItemId } from "./items";
import { T } from "./tiles";
import { hash2, mulberry } from "../core/rng";

export type LodeId = "iron" | "mana" | "quartz" | "agate" | "garnet" | "amethyst" | "sapphire" | "emerald" | "diamond";

export interface LodeDef {
  /** The mark on the wall tile (`AreaData.tvar`). Never reuse one: old saves do not hold them, but builders do. */
  tv: number;
  /** What a look at the rock calls it. */
  name: string;
  /** What the tile gives when it is opened, all of it at once. */
  gives: { item: ItemId; n: number };
  /** Work to open it (a plain pick head does 2 a blow, a fine one 3: content/tools.ts). */
  work: number;
  /** How it lies in the rock, for the painter: seams, set stones, or crystals standing out of it. */
  lies: "seam" | "stones" | "crystal";
  /** Its colours: shade, body, and the lit edge. */
  look: readonly [string, string, string];
}

export const LODES: Readonly<Record<LodeId, LodeDef>> = {
  iron: { tv: 32, name: "IRON SEAM", gives: { item: "iron_ore", n: 2 }, work: 8, lies: "seam", look: ["#5a2c1a", "#a2532c", "#e79355"] },
  // Grows only where mana has soaked down into the rock from above, so nothing strews it (docs/world/quarry.md).
  mana: { tv: 33, name: "MANA CRYSTAL", gives: { item: "mana_crystal", n: 1 }, work: 6, lies: "crystal", look: ["#4a2d86", "#8d5fe0", "#d9c2ff"] },
  // common stones
  quartz: { tv: 34, name: "QUARTZ", gives: { item: "quartz", n: 1 }, work: 8, lies: "crystal", look: ["#8088a0", "#c4cad8", "#ffffff"] },
  agate: { tv: 35, name: "AGATE", gives: { item: "agate", n: 1 }, work: 8, lies: "stones", look: ["#7a4420", "#d0803a", "#f6cf98"] },
  garnet: { tv: 36, name: "GARNET", gives: { item: "garnet", n: 1 }, work: 8, lies: "stones", look: ["#5c1610", "#b03418", "#f08058"] },
  amethyst: { tv: 37, name: "AMETHYST", gives: { item: "amethyst", n: 1 }, work: 8, lies: "crystal", look: ["#4c1f74", "#9a48dc", "#e0b4ff"] },
  // rare ones, in harder rock. No ruby: those come from the Hill Kings (docs/world/golem-cores.md).
  sapphire: { tv: 38, name: "SAPPHIRE", gives: { item: "sapphire", n: 1 }, work: 14, lies: "stones", look: ["#14286e", "#2c60ff", "#a8c4ff"] },
  emerald: { tv: 39, name: "EMERALD", gives: { item: "emerald", n: 1 }, work: 14, lies: "stones", look: ["#0c5230", "#20c464", "#a4ffcc"] },
  diamond: { tv: 40, name: "DIAMOND", gives: { item: "diamond", n: 1 }, work: 18, lies: "stones", look: ["#5c98a8", "#b4f0ff", "#ffffff"] },
};
export const LODE_IDS = Object.keys(LODES) as LodeId[];
const BY_TV = new Map(LODE_IDS.map((id) => [LODES[id].tv, id]));
/** The lode a wall tile's `tvar` marks, if it marks one. */
export const lodeAt = (tv: number | undefined): LodeId | undefined => (tv === undefined ? undefined : BY_TV.get(tv));

/** Plain rock: the work to open a tile of it, and what it gives. Dressed masonry is harder, and gives no more. */
export const ROCK = { work: 6, masonry: 10, gives: { item: "stone" as ItemId, n: 1 } } as const;

// ---------------------------------------------------------------- laying it there
interface Ground { w: number; h: number; grid: Uint8Array; tvar: Uint8Array }

/**
 * One vein: about `n` tiles of a lode in one piece, grown from (tx, ty) by a wandering walk. It marks only rock that holds
 * nothing yet, so veins never eat each other, and open ground is passed over. Returns how many tiles it marked.
 */
export function vein(g: Ground, lode: LodeId, tx: number, ty: number, n: number, rng: () => number): number {
  const tv = LODES[lode].tv;
  let x = tx, y = ty, made = 0;
  // (a vein leans one way, and the walk is given room to cross itself)
  const lean = rng() < 0.5;
  for (let step = 0; step < n * 5 && made < n; step++) {
    if (x > 1 && y > 1 && x < g.w - 2 && y < g.h - 2) {
      const i = y * g.w + x;
      if (g.grid[i] === T.WALL && !g.tvar[i]) { g.tvar[i] = tv; made++; }
    }
    const along = rng() < 0.65, fwd = rng() < 0.7 ? 1 : -1;
    if (along === lean) x += fwd; else y += fwd;
  }
  return made;
}

/** How the common ground is seeded: at most one vein to a cell, `share` of the cells holding each kind, `size` tiles long. */
export const VEIN_CELL = 12;
export const STREWN: readonly { lode: LodeId; share: number; size: readonly [number, number] }[] = [
  { lode: "iron", share: 0.38, size: [5, 10] },
  { lode: "quartz", share: 0.09, size: [2, 4] },
  { lode: "agate", share: 0.07, size: [2, 3] },
  { lode: "garnet", share: 0.06, size: [2, 3] },
  { lode: "amethyst", share: 0.05, size: [2, 3] },
  { lode: "sapphire", share: 0.012, size: [1, 2] },
  { lode: "emerald", share: 0.01, size: [1, 2] },
  { lode: "diamond", share: 0.005, size: [1, 1] },
];

/** Strew veins through all of a level's rock: a pure function of the seed and the place, a cell at a time. */
export function scatter(g: Ground, seed: number) {
  for (let cy = 0; cy < Math.floor(g.h / VEIN_CELL); cy++) for (let cx = 0; cx < Math.floor(g.w / VEIN_CELL); cx++) {
    let roll = hash2(cx, cy, seed);
    const row = STREWN.find((r) => (roll -= r.share) < 0);
    if (!row) continue;
    const rng = mulberry((cx * 73856093) ^ (cy * 19349663) ^ seed), [least, most] = row.size;
    vein(g, row.lode, cx * VEIN_CELL + Math.floor(rng() * VEIN_CELL), cy * VEIN_CELL + Math.floor(rng() * VEIN_CELL), least + Math.floor(rng() * (most - least + 1)), rng);
  }
}
