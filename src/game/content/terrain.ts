// What the ground is like to walk on. Data only; sim/terrain.ts reads it for a place, and docs/sim/terrain.md says why.
//
// Two numbers for each kind of going. `speed` is what a walker makes of its pace there, against 1 on paving: a slight
// drag, never a punishment. `cost` is what a step onto it counts for when a way is planned (sim/navigation.ts), and
// leans harder than the speed does: at the speed ratios alone nobody would be seen to use a road. A walker takes a
// way round on paving that is up to cost-over-cost as long as the straight one, and no longer.
import { FS } from "./tiles";

export interface Ground {
  speed: number;
  /** Whole numbers. No cost is below PAVED's: the planner's estimate of what is left counts on it. */
  cost: number;
}

export const GROUND = {
  /** Paving, metalled road, boards, every indoor floor. */
  paved: { speed: 1, cost: 10 },
  /** A way trodden on purpose: a worn path (map.ts: Trail) or an earth lane (LANE_RUN). */
  path: { speed: 0.95, cost: 11 },
  /** Bare dirt or earth that is just how the land lies there. */
  earth: { speed: 0.95, cost: 14 },
  /** Turf and moss. */
  turf: { speed: 0.9, cost: 16 },
  /** Fallen leaves under the trees. */
  litter: { speed: 0.86, cost: 17 },
  /** Wet mud. */
  mud: { speed: 0.8, cost: 20 },
} satisfies Record<string, Ground>;

/** Floor style -> going. A style not named here is a laid floor: paved. */
export const GROUND_OF: Partial<Record<number, Ground>> = {
  [FS.DIRT]: GROUND.earth,
  [FS.EARTH]: GROUND.earth,
  [FS.GRASS]: GROUND.turf,
  [FS.MOSS]: GROUND.turf,
  [FS.LEAF]: GROUND.litter,
  [FS.MUD]: GROUND.mud,
};

/** The least a step can cost. */
export const MIN_COST = GROUND.paved.cost;

/**
 * An earth lane and a bare patch are painted with the same floor styles. A lane is long and straight: earth that runs
 * unbroken for this many tiles along a row or a column is taken for one (Westwake's back lane, its alleys, the haul
 * road), where the noise that scatters bare patches about a meadow does not reach so far.
 */
export const LANE_RUN = 8;

/** A tile is on a worn path when its centre is within the path's half width (at least `min` px), and `more` px besides, of its line. */
export const TRAIL_REACH = { min: 8, more: 4 };
