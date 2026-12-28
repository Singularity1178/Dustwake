// The teleportation rune network (data). Each node is a rune site: a prop with
// a stable id in some area, plus the flag that says whether it is lit. Links
// are declared once and are bidirectional unless `oneWay`. Arrival positions
// are derived from the destination rune's prop (plus an offset), never
// hard-coded coordinates, so moving a rune in its builder just works.
import type { Facing } from "../golem";

export interface RuneNode {
  id: string;
  area: string;
  /** Prop id of the rune site in that area. */
  prop: string;
  /** Flag set while this rune is active (rune.<id>.active). */
  flag: string;
  /** Where an arriving traveller is placed, relative to the rune prop, and which way they face. */
  arrive: { dx: number; dy: number; facing: Facing };
  name: string;
}

export interface RuneLink {
  a: string;
  b: string;
  /** Travel only a -> b. */
  oneWay?: boolean;
  /**
   * Arriving at `b` from `a` wakes it if it is dormant (the surface rune is written on the first crossing).
   * Never the other way: `a` is lit by whatever lights it (the halls' circle by its mana, sim/ritual.ts), and while `a` is dark
   * nothing answers `b` (sim/runes.ts: runeState).
   */
  awakens?: boolean;
}

/** One way out of a rune: the far node, the link it runs along, and whether going this way wakes a dormant far node. */
export interface RuneHop { node: RuneNode; link: RuneLink; wakes: boolean }

export const RUNE_NODES: Record<string, RuneNode> = {
  // The tutorial's translocation circle. Arrivals stand on its middle, over the
  // seated aether core, as on any rune (the stand-on first jump is one-shot, so
  // arriving can't re-trigger it).
  dungeon: { id: "dungeon", area: "dungeon", prop: "rune.dungeon", flag: "rune.dungeon.active", arrive: { dx: 0, dy: 4, facing: "down" }, name: "TRANSLOCATION ROOM" },
  surface: { id: "surface", area: "surface", prop: "rune.surface", flag: "rune.surface.active", arrive: { dx: 0, dy: 4, facing: "down" }, name: "THE SURFACE" },
};

export const RUNE_LINKS: RuneLink[] = [{ a: "dungeon", b: "surface", awakens: true }];

/** The rune node whose prop is `propId` in `area`, if any. */
export function runeAt(area: string, propId: string): RuneNode | undefined {
  for (const n of Object.values(RUNE_NODES)) if (n.area === area && n.prop === propId) return n;
  return undefined;
}

/** Where travelling from `id` leads, through which link, and whether that way wakes the far end (a -> b of an `awakens` link only). */
export function runeDestinations(id: string): RuneHop[] {
  const out: RuneHop[] = [];
  for (const link of RUNE_LINKS) {
    if (link.a === id && RUNE_NODES[link.b]) out.push({ node: RUNE_NODES[link.b], link, wakes: !!link.awakens });
    if (link.b === id && !link.oneWay && RUNE_NODES[link.a]) out.push({ node: RUNE_NODES[link.a], link, wakes: false });
  }
  return out;
}
export const runeDestination = (id: string, to?: string) => runeDestinations(id).find((d) => !to || d.node.id === to) ?? null;
