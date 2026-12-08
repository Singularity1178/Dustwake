// Everything that changes the schedules (world/schedules.ts), and which of them a body is on. Pure sim.
//
// Nothing here changes what a body does: no order or task reads its schedule yet (docs/sim/schedules.md).
import { DEFAULT_OPTION, HOURS, optionDef, type ScheduleOption } from "../content/schedule";
import { plainBlock, plainDay, scheduleOr, scheduleWithId, type HourBlock, type Schedule } from "../world/schedules";
import { WORK_NAME_MAX } from "../world/workLists";
import type { Actor, World } from "../world/world";
import { worldHour } from "./daytime";

export const SCHEDULE_NAME_MAX = WORK_NAME_MAX;

/** A name no schedule has yet: "Schedule 2", "Schedule 3"... */
function freshName(w: World): string {
  for (let n = w.schedules.list.length + 1; ; n++) {
    const name = `Schedule ${n}`;
    if (!w.schedules.list.some((s) => s.name.toLowerCase() === name.toLowerCase())) return name;
  }
}

/** A new schedule, every hour Anything. */
export function addSchedule(w: World): Schedule {
  const s: Schedule = { id: w.schedules.nextId++, name: freshName(w), hours: plainDay() };
  w.schedules.list.push(s);
  return s;
}

/** Delete a schedule. The last one stays. Bodies that were on it move to the first of those left. */
export function deleteSchedule(w: World, id: number): boolean {
  if (w.schedules.list.length < 2 || !scheduleWithId(w.schedules, id)) return false;
  w.schedules.list = w.schedules.list.filter((s) => s.id !== id);
  for (const a of w.actors) if (a.schedule === id) a.schedule = w.schedules.list[0].id;
  return true;
}

/** Give a schedule another name. An empty one is refused: the old name stays. */
export function renameSchedule(w: World, id: number, name: string): boolean {
  const s = scheduleWithId(w.schedules, id), clean = name.replace(/\s+/g, " ").trim().slice(0, SCHEDULE_NAME_MAX).trim();
  if (!s || !clean) return false;
  s.name = clean;
  return true;
}

// ---------------------------------------------------------------- painting
const isPlain = (b: HourBlock) => b.first === DEFAULT_OPTION && !b.then;

/**
 * Paint an hour with `o`. An untouched hour becomes `o` alone; an hour with one option gains `o` as its second; one
 * with two has its second replaced. Painting what the hour already holds does nothing.
 */
export function paintedBlock(b: HourBlock, o: ScheduleOption): HourBlock {
  if (b.first === o || b.then === o) return b;
  return isPlain(b) ? { first: o, then: null } : { first: b.first, then: o };
}
/** Erase one step: the second option goes first; an hour with one goes back to Anything. */
export const erasedBlock = (b: HourBlock): HourBlock => (b.then ? { first: b.first, then: null } : isPlain(b) ? b : plainBlock());
/** Swap which comes first. An hour with one option has nothing to swap. */
export const flippedBlock = (b: HourBlock): HourBlock => (b.then ? { first: b.then, then: b.first } : b);

/** What a click does to an hour: paint it with an option, erase it, or flip its order. */
export type HourEdit = { op: "paint"; option: ScheduleOption } | { op: "erase" } | { op: "flip" };

/** Apply `edit` to hour `hour` of schedule `id`. Returns whether the hour changed. */
export function editHour(w: World, id: number, hour: number, edit: HourEdit): boolean {
  const s = scheduleWithId(w.schedules, id);
  if (!s || !Number.isInteger(hour) || hour < 0 || hour >= HOURS) return false;
  const before = s.hours[hour];
  const after = edit.op === "paint" ? paintedBlock(before, edit.option) : edit.op === "erase" ? erasedBlock(before) : flippedBlock(before);
  if (after === before) return false;
  s.hours[hour] = after;
  return true;
}

// ---------------------------------------------------------------- reading
/** The schedule `a` is on. */
export const scheduleOfActor = (w: World, a: Actor): Schedule => scheduleOr(w.schedules, a.schedule);
/** The block of `a`'s schedule for the hour the world clock reads. */
export const blockNow = (w: World, a: Actor): HourBlock => scheduleOfActor(w, a).hours[Math.floor(worldHour(w)) % HOURS];

/** "Work", or "Work, then Rest". */
export const blockText = (b: HourBlock) => (b.then ? `${optionDef(b.first).name}, then ${optionDef(b.then).name}` : optionDef(b.first).name);

/** "07:00". */
export const hourLabel = (h: number) => `${String(h % HOURS).padStart(2, "0")}:00`;

/** The day as runs of like hours, "00-06 Rest/Work", leaving out the hours that are plain Anything. */
export function dayRuns(s: Schedule): string[] {
  const key = (b: HourBlock) => (b.then ? `${optionDef(b.first).name}/${optionDef(b.then).name}` : optionDef(b.first).name);
  const out: string[] = [];
  for (let from = 0; from < HOURS;) {
    let to = from + 1;
    while (to < HOURS && key(s.hours[to]) === key(s.hours[from])) to++;
    if (!isPlain(s.hours[from])) out.push(`${String(from).padStart(2, "0")}-${String(to).padStart(2, "0")} ${key(s.hours[from])}`);
    from = to;
  }
  return out;
}
