// Schedules: named days of 24 hours that a worker can be put on. Like the work priority lists (world/workLists.ts) they
// belong to the world and are known by name. Pure data (no DOM): what a schedule is, how to look one up, and how they
// are saved. Everything that changes them is in sim/schedules.ts.
import { DEFAULT_OPTION, DEFAULT_SCHEDULE, HOURS, isScheduleOption, type ScheduleOption } from "../content/schedule";

/** One hour: `first`, and `then` what it turns to when the first can't go on. Null: the hour holds one option only. */
export interface HourBlock { first: ScheduleOption; then: ScheduleOption | null }

export interface Schedule {
  /** Never reused, even after the schedule is deleted. */
  id: number;
  name: string;
  /** HOURS blocks, midnight first. */
  hours: HourBlock[];
}

/** A world's schedules (World.schedules). Saved (v30). */
export interface Schedules {
  /** Oldest first. Never empty. */
  list: Schedule[];
  nextId: number;
}

export const plainBlock = (): HourBlock => ({ first: DEFAULT_OPTION, then: null });
export const plainDay = (): HourBlock[] => Array.from({ length: HOURS }, plainBlock);
export const newSchedules = (): Schedules => ({ list: [{ id: 1, name: DEFAULT_SCHEDULE, hours: plainDay() }], nextId: 2 });

export const scheduleWithId = (s: Schedules, id: unknown): Schedule | undefined => s.list.find((x) => x.id === id);
/** The schedule `id` names, or the first when it names none (never chosen, or deleted). */
export const scheduleOr = (s: Schedules, id: unknown): Schedule => scheduleWithId(s, id) ?? s.list[0];

export type SchedulesSave = Schedules;
const copy = (x: Schedule): Schedule => ({ id: x.id, name: x.name, hours: x.hours.map((h) => ({ ...h })) });
export const schedulesToJson = (s: Schedules): SchedulesSave => ({ list: s.list.map(copy), nextId: s.nextId });

/** A saved block; anything this version doesn't know reads as the default, and a repeat is dropped. */
function blockFromJson(h: Partial<HourBlock> | undefined): HourBlock {
  const first = isScheduleOption(h?.first) ? h.first : DEFAULT_OPTION;
  return { first, then: isScheduleOption(h?.then) && h.then !== first ? h.then : null };
}

export function schedulesFromJson(s: SchedulesSave | undefined): Schedules {
  if (!s?.list?.length) return newSchedules();
  const list = s.list.map((x) => ({ id: x.id, name: x.name, hours: Array.from({ length: HOURS }, (_, i) => blockFromJson(x.hours?.[i])) }));
  return { list, nextId: Math.max(s.nextId ?? 1, ...list.map((x) => x.id + 1)) };
}
