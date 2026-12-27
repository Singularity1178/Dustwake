// What the golem has laid eyes on, tile by tile (pure; no DOM). Saved (v56).
//
// Not world/discovery.ts, which is about places an order may name (areas and zones). This is the finer record the
// discovery fog is drawn from (view/discoveryFog.ts): 1 for a tile that has been seen, 0 for one that never has.
// sim/explore.ts is what writes it.
import { rleDecode, rleEncode } from "./rle";

/** Area id -> one byte a tile, row by row, over the area's grid. */
export type Explored = Map<string, Uint8Array>;

/** An area's record, made (all unseen) on first asking, or again if the area is not the size it was. */
export function exploredGrid(d: Explored, area: string, cells: number): Uint8Array {
  let g = d.get(area);
  if (!g || g.length !== cells) d.set(area, (g = new Uint8Array(cells)));
  return g;
}

/** For a save: run-length coded, keys sorted. */
export function exploredToJson(d: Explored): Record<string, { n: number; rle: string }> {
  const out: Record<string, { n: number; rle: string }> = {};
  for (const id of [...d.keys()].sort()) out[id] = { n: d.get(id)!.length, rle: rleEncode(d.get(id)!) };
  return out;
}
export function exploredFromJson(raw: unknown): Explored {
  const out: Explored = new Map();
  if (raw && typeof raw === "object") for (const [id, v] of Object.entries(raw as Record<string, { n: number; rle: string }>)) out.set(id, rleDecode(v.rle, v.n));
  return out;
}
