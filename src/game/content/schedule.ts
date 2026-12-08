// What an hour of a schedule can hold (data): the buttons under the Work menu's Schedule grid (view/scheduleUi.ts).
// Schedules themselves are world/schedules.ts. None of these changes what a body does yet (docs/sim/schedules.md).

export type ScheduleOption = "rest" | "anything" | "work";

export interface ScheduleOptionDef {
  id: ScheduleOption;
  /** Mixed case: shown as written. */
  name: string;
  color: string;
}

/** Left to right, as the buttons stand. */
export const SCHEDULE_OPTIONS: readonly ScheduleOptionDef[] = [
  { id: "rest", name: "Rest", color: "#4f6fc4" },
  { id: "anything", name: "Anything", color: "#5c5666" },
  { id: "work", name: "Work", color: "#d89c38" },
];

/** What an hour holds until it is painted, and what erasing leaves. */
export const DEFAULT_OPTION: ScheduleOption = "anything";
export const DEFAULT_SCHEDULE = "Standard";
export const HOURS = 24;

export const optionDef = (id: ScheduleOption): ScheduleOptionDef => SCHEDULE_OPTIONS.find((o) => o.id === id)!;
export const isScheduleOption = (x: unknown): x is ScheduleOption => SCHEDULE_OPTIONS.some((o) => o.id === x);
