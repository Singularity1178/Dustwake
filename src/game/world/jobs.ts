// Saved orders and locomotion state. Handlers and derived nav grids are not saved.
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export interface Point { x: number; y: number }
export interface PropRef { area: string; prop: string }
export interface Destination extends Point { area: string; range: number }
export interface JobOrder { kind: string; args: Record<string, Json> }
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
  idle?: "noWork" | "noSource" | "packFull";
  skip?: string[];
  sig?: string;
  /** A spot the order has picked for itself and is making for (a place in a zone, where a followed body was). Saved. */
  aim?: Point & { area: string };
  nav: Navigation | null;
  retryAt: number;
  failures: number;
  reason: string | null;
}