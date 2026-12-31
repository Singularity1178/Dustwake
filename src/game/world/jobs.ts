// Saved orders and locomotion state. Handlers and derived nav grids are not saved.
import type { ItemId } from "../content/items";
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export interface Point { x: number; y: number }
export interface PropRef { area: string; prop: string }
export interface Destination extends Point { area: string; range: number }
export interface JobOrder { kind: string; args: Record<string, Json> }
/** Somewhere to get `n` of a material: a storage prop, or a loose stack lying about (one of the two is named). */
export interface Supply { area: string; prop?: string; loose?: string; item: ItemId; n: number }
export interface Navigation {
  goal: string;
  path: Point[];
  blockedFor: number;
  recoveries: number;
  yielding: boolean;
  replanIn: number;
}
export interface Job extends JobOrder {
  id: number;
  phase: string;
  status: "running" | "paused" | "blocked" | "done";
  completed: number;
  waiting: boolean;
  transit: boolean;
  result: boolean | null;
  target: PropRef | null;
  /** Loose stacks this order's harvesting dropped and it has yet to pick up (sim/jobs.ts: collectLoot). Saved. */
  loot?: { area: string; id: string }[];
  /** Auto-Work (sim/jobs.ts): the work type it is at, why it stands idle, what it failed at and is leaving alone, and the order of work it last saw. */
  work?: string;
  idle?: "noWork" | "noSource" | "packFull" | "noMaterials";
  skip?: string[];
  /** World time at which what it is leaving alone is given another try. */
  skipUntil?: number;
  sig?: string;
  /**
   * Constructing (sim/constructing.ts): the blueprint or marked thing it is seeing to, what it is on its way to fetch
   * for it, and the materials it has picked up for building (put in storage once there is no more use for them).
   */
  site?: PropRef;
  /** ...and where to stand at it, for what can be got at from several sides (a built wall: sim/construct.ts: workSpots). */
  siteAt?: Point;
  fetch?: Supply;
  carry?: ItemId[];
  /** A spot the order has picked for itself and is making for (a place in a zone, where a followed body was). Saved. */
  aim?: Point & { area: string };
  nav: Navigation | null;
  retryAt: number;
  failures: number;
  reason: string | null;
}